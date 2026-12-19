import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { OFFICIAL_POLICY_REFERENCES } from './shared/policies.ts';
import {
  QUESTIONNAIRE_QUESTIONS,
  QUESTIONNAIRE_VERSION,
  getVisibleQuestions,
  validateQuestionnaireAnswers,
} from './shared/questionnaire.ts';
import type { DashboardSummary } from './shared/types.ts';
import {
  aiExplainSchema,
  createApplicationSchema,
  createAssessmentSchema,
  demoProfileSchema,
  githubSubmissionSchema,
  sampleSubmissionSchema,
  submitQuestionnaireSchema,
  updateApplicationSchema,
  updatePlatformOverrideSchema,
} from './shared/validation.ts';
import { enqueueAssessmentJob } from './server/assessment-pipeline.ts';
import { generateAiExplanation } from './server/gemini-explainer.ts';
import { fetchPublicGitHubRepository } from './server/github-ingestion.ts';
import { generateAssessmentPdfBuffer } from './server/pdf-generator.ts';
import { detectProjectPlatform } from './server/platform-detector.ts';
import { getPublicRuleInventory, RULE_ENGINE_VERSION } from './server/rule-engine.ts';
import {
  buildSampleZipBuffer,
  getSampleProject,
  listSampleProjects,
} from './server/sample-projects.ts';
import {
  getStore,
  resetDemoStore,
  saveStore,
  stripExtractedFiles,
} from './server/store.ts';
import { safelyExtractZip, ZIP_LIMITS } from './server/zip-security.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Upload middleware strictly enforces memory buffer and size cap
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: ZIP_LIMITS.MAX_ARCHIVE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const extOk = file.originalname.toLowerCase().endsWith('.zip');
    const mimeOk =
      file.mimetype === 'application/zip' ||
      file.mimetype === 'application/x-zip-compressed' ||
      file.mimetype === 'application/octet-stream';
    if (!extOk && !mimeOk) {
      cb(new Error('Only .zip archives are accepted.'));
      return;
    }
    cb(null, true);
  },
});

// Basic in-memory rate limiter for expensive routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function simpleRateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (entry.count >= maxPerMinute) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

function sendZodError(
  res: Response,
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
) {
  res.status(400).json({
    error: 'Validation failed',
    details: issues.map((i) => ({
      field: i.path.map((p) => String(p)).join('.') || 'body',
      message: i.message,
    })),
  });
}

// ---------- HEALTH & WORKSPACE ----------
app.get('/api/v1/health', (_req, res) => {
  res.json({
    status: 'ok',
    storageMode: 'local_workspace',
    ruleEngineVersion: RULE_ENGINE_VERSION,
    questionnaireVersion: QUESTIONNAIRE_VERSION,
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    ),
    githubTokenConfigured: Boolean(process.env.GITHUB_TOKEN?.trim()),
  });
});

app.get('/api/v1/dashboard', (_req, res) => {
  const store = getStore();
  const completed = store.assessments.filter((a) => a.jobStatus === 'COMPLETED');
  const requiringReviewCount = completed.filter(
    (a) => (a.riskSummary?.counts.NEEDS_REVIEW ?? 0) > 0,
  ).length;
  const highOrCriticalRiskCount = store.applications.filter(
    (a) => a.latestRiskLevel === 'HIGH' || a.latestRiskLevel === 'CRITICAL',
  ).length;

  const summary: DashboardSummary = {
    totalApplications: store.applications.length,
    completedAssessments: completed.length,
    requiringReviewCount,
    highOrCriticalRiskCount,
    recentAssessments: store.assessments.slice(0, 8).map((a) => ({
      id: a.id,
      applicationId: a.applicationId,
      applicationName: a.applicationName,
      targetPlatform: a.targetPlatform,
      detectedFramework: a.detectedFramework,
      jobStatus: a.jobStatus,
      riskLevel: a.riskSummary?.level ?? null,
      counts: a.riskSummary?.counts ?? null,
      isDemoSample: a.isDemoSample,
      createdAt: a.createdAt,
      completedAt: a.completedAt,
    })),
    storageMode: 'local_workspace',
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    ),
    githubTokenConfigured: Boolean(process.env.GITHUB_TOKEN?.trim()),
  };
  res.json(summary);
});

app.get('/api/v1/profile', (_req, res) => {
  const store = getStore();
  res.json({ profile: store.profile, storageMode: 'local_workspace' });
});

app.patch('/api/v1/profile', (req, res) => {
  const parsed = demoProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  store.profile = {
    ...store.profile,
    displayName: parsed.data.displayName,
    email: parsed.data.email,
  };
  saveStore();
  res.json({ profile: store.profile });
});

app.post('/api/v1/workspace/reset', (_req, res) => {
  const fresh = resetDemoStore();
  res.json({
    reset: true,
    applicationCount: fresh.applications.length,
    assessmentCount: fresh.assessments.length,
  });
});

// ---------- APPLICATIONS ----------
app.post('/api/v1/applications', (req, res) => {
  const parsed = createApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const now = new Date().toISOString();
  const record = {
    id: `app-${crypto.randomBytes(5).toString('hex')}`,
    ownerId: store.profile.id,
    name: parsed.data.name,
    bundleId: parsed.data.bundleId || undefined,
    description: parsed.data.description,
    category: parsed.data.category,
    targetPlatform: parsed.data.targetPlatform,
    isDemoSample: false,
    createdAt: now,
    updatedAt: now,
  };
  store.applications.unshift(record);
  saveStore();
  res.status(201).json({ application: record });
});

app.get('/api/v1/applications', (_req, res) => {
  const store = getStore();
  res.json({ applications: store.applications, total: store.applications.length });
});

app.get('/api/v1/applications/:id', (req, res) => {
  const store = getStore();
  const application = store.applications.find((a) => a.id === req.params.id);
  if (!application) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  const questionnaire = [...store.questionnaireSubmissions]
    .filter((q) => q.applicationId === application.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0] ?? null;
  const repositories = store.repositorySubmissions
    .filter((r) => r.applicationId === application.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(stripExtractedFiles);
  const assessments = store.assessments
    .filter((a) => a.applicationId === application.id)
    .map(({ evidence: _ev, findings: _f, ...rest }) => ({
      ...rest,
      findingCount: _f.length,
      evidenceCount: _ev.length,
    }));
  res.json({ application, questionnaire, repositories, assessments });
});

app.patch('/api/v1/applications/:id', (req, res) => {
  const parsed = updateApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const idx = store.applications.findIndex((a) => a.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  store.applications[idx] = {
    ...store.applications[idx],
    ...parsed.data,
    bundleId: parsed.data.bundleId === '' ? undefined : (parsed.data.bundleId ?? store.applications[idx].bundleId),
    updatedAt: new Date().toISOString(),
  };
  saveStore();
  res.json({ application: store.applications[idx] });
});

app.delete('/api/v1/applications/:id', (req, res) => {
  const store = getStore();
  const exists = store.applications.some((a) => a.id === req.params.id);
  if (!exists) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  store.applications = store.applications.filter((a) => a.id !== req.params.id);
  store.questionnaireSubmissions = store.questionnaireSubmissions.filter((q) => q.applicationId !== req.params.id);
  store.repositorySubmissions = store.repositorySubmissions.filter((r) => r.applicationId !== req.params.id);
  store.assessments = store.assessments.filter((a) => a.applicationId !== req.params.id);
  saveStore();
  res.json({ deleted: true });
});

// ---------- QUESTIONNAIRES ----------
app.get('/api/v1/questionnaires', (req, res) => {
  const platform = String(req.query.platform || 'both');
  const filtered =
    platform === 'android' || platform === 'ios' || platform === 'both'
      ? QUESTIONNAIRE_QUESTIONS.filter((q) => q.platforms.includes(platform))
      : QUESTIONNAIRE_QUESTIONS;
  res.json({
    version: QUESTIONNAIRE_VERSION,
    questions: filtered,
    total: filtered.length,
  });
});

app.post('/api/v1/questionnaires/submit', (req, res) => {
  const parsed = submitQuestionnaireSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const application = store.applications.find((a) => a.id === parsed.data.applicationId);
  if (!application) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  const check = validateQuestionnaireAnswers(application.targetPlatform, parsed.data.answers);
  if (!check.valid) {
    const visible = getVisibleQuestions(application.targetPlatform, parsed.data.answers);
    const missingPrompts = visible
      .filter((q) => check.missingQuestionIds.includes(q.id))
      .map((q) => q.prompt);
    res.status(400).json({
      error: 'Please answer all required questions before saving.',
      missingQuestionIds: check.missingQuestionIds,
      missingPrompts,
    });
    return;
  }

  const now = new Date().toISOString();
  const submission = {
    id: `qsub-${crypto.randomBytes(5).toString('hex')}`,
    applicationId: application.id,
    version: QUESTIONNAIRE_VERSION,
    answers: parsed.data.answers,
    submittedAt: now,
  };
  store.questionnaireSubmissions.unshift(submission);
  application.questionnaireCompletedAt = now;
  application.updatedAt = now;
  saveStore();
  res.status(201).json({ submission });
});

// ---------- SAMPLES ----------
app.get('/api/v1/samples', (_req, res) => {
  res.json({ samples: listSampleProjects() });
});

app.get('/api/v1/samples/:sampleId/zip', async (req, res) => {
  const built = await buildSampleZipBuffer(req.params.sampleId);
  if (!built) {
    res.status(404).json({ error: 'Sample project not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${built.fileName}"`);
  res.send(built.buffer);
});

app.post('/api/v1/repositories/sample', (req, res) => {
  const parsed = sampleSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const application = store.applications.find((a) => a.id === parsed.data.applicationId);
  if (!application) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  const bundle = getSampleProject(parsed.data.sampleId);
  if (!bundle) {
    res.status(404).json({ error: 'Sample project not found.' });
    return;
  }

  const inventory = bundle.files.map((f) => ({
    path: f.path,
    sizeBytes: Buffer.byteLength(f.content, 'utf8'),
    kind: (f.path.toLowerCase().includes('manifest') || f.path.toLowerCase().endsWith('info.plist') || f.path.toLowerCase().endsWith('.xcprivacy')
      ? 'manifest'
      : f.path.toLowerCase().includes('gradle') || f.path.toLowerCase().endsWith('podfile') || f.path.toLowerCase().endsWith('pubspec.yaml')
        ? 'dependency'
        : 'source') as 'manifest' | 'dependency' | 'source',
    platform: (f.path.toLowerCase().includes('android') || f.path.toLowerCase().endsWith('.kt') || f.path.toLowerCase().endsWith('.kts')
      ? 'android'
      : f.path.toLowerCase().includes('ios') || f.path.toLowerCase().endsWith('.plist') || f.path.toLowerCase().endsWith('.swift') || f.path.toLowerCase().endsWith('podfile')
        ? 'ios'
        : 'shared') as 'android' | 'ios' | 'shared',
  }));
  const platformDetection = detectProjectPlatform(inventory, bundle.files);

  const sub = {
    id: `repo-${crypto.randomBytes(5).toString('hex')}`,
    applicationId: application.id,
    sourceType: 'sample_project' as const,
    label: bundle.option.name,
    fileCount: bundle.files.length,
    inspectedFileCount: bundle.files.length,
    skippedFileCount: 0,
    inventory,
    platformDetection,
    warnings: ['Synthetic sample project loaded for demonstration.'],
    extractedFiles: bundle.files,
    createdAt: new Date().toISOString(),
  };

  store.repositorySubmissions.unshift(sub);
  saveStore();
  res.status(201).json({
    repository: stripExtractedFiles(sub),
    suggestedAnswers: bundle.defaultAnswers,
  });
});

// ---------- REPOSITORIES: ZIP UPLOAD ----------
app.post('/api/v1/repositories/upload', simpleRateLimit(15), (req, res) => {
  upload.single('archive')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'ZIP upload failed.';
      res.status(400).json({ error: msg });
      return;
    }

    const applicationId = String(req.body?.applicationId || '').trim();
    if (!applicationId) {
      res.status(400).json({ error: 'applicationId is required.' });
      return;
    }
    const store = getStore();
    const application = store.applications.find((a) => a.id === applicationId);
    if (!application) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'No ZIP file received. Attach a file using the "archive" field.' });
      return;
    }

    try {
      const safeName = path.basename(req.file.originalname || 'source.zip').replace(/[^\w.\- ]/g, '_');
      const extracted = await safelyExtractZip(req.file.buffer, { stripSingleRootDir: true });
      const platformDetection = detectProjectPlatform(extracted.inventory, extracted.files);

      const sub = {
        id: `repo-${crypto.randomBytes(5).toString('hex')}`,
        applicationId: application.id,
        sourceType: 'zip_upload' as const,
        label: safeName,
        originalFileName: safeName,
        archiveSizeBytes: req.file.buffer.byteLength,
        fileCount: extracted.fileCount,
        inspectedFileCount: extracted.inspectedFileCount,
        skippedFileCount: extracted.skippedFileCount,
        inventory: extracted.inventory,
        platformDetection,
        warnings: extracted.warnings,
        extractedFiles: extracted.files,
        createdAt: new Date().toISOString(),
      };

      store.repositorySubmissions.unshift(sub);
      saveStore();
      res.status(201).json({ repository: stripExtractedFiles(sub) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'ZIP archive rejected during safety validation.',
      });
    }
  });
});

// ---------- REPOSITORIES: PUBLIC GITHUB ----------
app.post('/api/v1/repositories/github', simpleRateLimit(10), async (req, res) => {
  const parsed = githubSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }

  const store = getStore();
  const application = store.applications.find((a) => a.id === parsed.data.applicationId);
  if (!application) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  try {
    const result = await fetchPublicGitHubRepository(
      parsed.data.githubUrl,
      parsed.data.branch || undefined,
    );
    const platformDetection = detectProjectPlatform(result.inventory, result.files);

    const sub = {
      id: `repo-${crypto.randomBytes(5).toString('hex')}`,
      applicationId: application.id,
      sourceType: 'github_public' as const,
      label: result.canonicalUrl.replace('https://github.com/', ''),
      githubUrl: result.canonicalUrl,
      defaultBranch: result.defaultBranch,
      commitSha: result.commitSha,
      archiveSizeBytes: result.archiveSizeBytes,
      fileCount: result.fileCount,
      inspectedFileCount: result.inspectedFileCount,
      skippedFileCount: result.skippedFileCount,
      inventory: result.inventory,
      platformDetection,
      warnings: result.warnings,
      extractedFiles: result.files,
      createdAt: new Date().toISOString(),
    };

    store.repositorySubmissions.unshift(sub);
    saveStore();
    res.status(201).json({ repository: stripExtractedFiles(sub) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to inspect GitHub repository.',
    });
  }
});

app.patch('/api/v1/repositories/:id/platform', (req, res) => {
  const parsed = updatePlatformOverrideSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const sub = store.repositorySubmissions.find((r) => r.id === req.params.id);
  if (!sub) {
    res.status(404).json({ error: 'Repository submission not found.' });
    return;
  }
  sub.platformDetection.userOverridePlatform = parsed.data.platform;
  saveStore();
  res.json({ repository: stripExtractedFiles(sub) });
});

// ---------- ASSESSMENTS ----------
app.post('/api/v1/assessments', simpleRateLimit(20), (req, res) => {
  const parsed = createAssessmentSchema.safeParse(req.body);
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  try {
    const job = enqueueAssessmentJob({
      applicationId: parsed.data.applicationId,
      submissionId: parsed.data.submissionId,
      includeAiExplanation: parsed.data.includeAiExplanation,
    });
    res.status(202).json({
      assessmentId: job.id,
      status: job.jobStatus,
      assessment: job,
    });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Unable to start assessment.' });
  }
});

app.get('/api/v1/assessments', (req, res) => {
  const store = getStore();
  const applicationId = typeof req.query.applicationId === 'string' ? req.query.applicationId : '';
  const list = applicationId
    ? store.assessments.filter((a) => a.applicationId === applicationId)
    : store.assessments;
  res.json({
    assessments: list.map((a) => ({
      id: a.id,
      applicationId: a.applicationId,
      applicationName: a.applicationName,
      targetPlatform: a.targetPlatform,
      submissionLabel: a.submissionLabel,
      detectedFramework: a.detectedFramework,
      ruleEngineVersion: a.ruleEngineVersion,
      jobStatus: a.jobStatus,
      riskSummary: a.riskSummary,
      isDemoSample: a.isDemoSample,
      hasAiExplanation: Boolean(a.aiExplanation),
      createdAt: a.createdAt,
      completedAt: a.completedAt,
    })),
    total: list.length,
  });
});

app.get('/api/v1/assessments/:id', (req, res) => {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  res.json({ assessment });
});

app.get('/api/v1/assessments/:id/status', (req, res) => {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  res.json({
    id: assessment.id,
    jobStatus: assessment.jobStatus,
    jobSteps: assessment.jobSteps,
    errorMessage: assessment.errorMessage,
    completedAt: assessment.completedAt,
  });
});

app.get('/api/v1/assessments/:id/results', (req, res) => {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  res.json({ assessment });
});

app.post('/api/v1/assessments/:id/explain', simpleRateLimit(12), async (req, res) => {
  const parsed = aiExplainSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendZodError(res, parsed.error.issues);
    return;
  }
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  if (assessment.jobStatus !== 'COMPLETED') {
    res.status(409).json({ error: 'Wait for the assessment to complete before requesting explanations.' });
    return;
  }
  const explanation = await generateAiExplanation(assessment, parsed.data.focus);
  assessment.aiExplanation = explanation;
  saveStore();
  res.json({ aiExplanation: explanation });
});

// ---------- REPORTS ----------
app.get('/api/v1/reports/:id', (req, res) => {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  res.json({ report: assessment });
});

app.get('/api/v1/reports/:id/pdf', (req, res) => {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === req.params.id);
  if (!assessment) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  const pdf = generateAssessmentPdfBuffer(assessment);
  const safeFile = assessment.applicationName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="appready-report-${safeFile || assessment.id}.pdf"`);
  res.send(pdf);
});

// ---------- POLICIES & RULES ----------
app.get('/api/v1/policies', (req, res) => {
  const store = typeof req.query.store === 'string' ? req.query.store : '';
  const list = store
    ? OFFICIAL_POLICY_REFERENCES.filter((p) => p.store === store)
    : OFFICIAL_POLICY_REFERENCES;
  res.json({ policies: list, total: list.length });
});

app.get('/api/v1/policies/:id', (req, res) => {
  const found = OFFICIAL_POLICY_REFERENCES.find((p) => p.id === req.params.id);
  if (!found) {
    res.status(404).json({ error: 'Policy reference not found.' });
    return;
  }
  res.json({ policy: found });
});

app.get('/api/v1/rules', (_req, res) => {
  res.json({ version: RULE_ENGINE_VERSION, rules: getPublicRuleInventory() });
});

// ---------- DOCS EXPORT ----------
app.get('/api/v1/docs/schema', (_req, res) => {
  const filePath = path.resolve(process.cwd(), 'docs', 'supabase-schema.sql');
  if (fs.existsSync(filePath)) {
    res.type('text/plain').send(fs.readFileSync(filePath, 'utf8'));
    return;
  }
  res.status(404).json({ error: 'Schema documentation not found.' });
});

app.get('/api/v1/docs/openapi', (_req, res) => {
  const filePath = path.resolve(process.cwd(), 'docs', 'openapi.yaml');
  if (fs.existsSync(filePath)) {
    res.type('text/yaml').send(fs.readFileSync(filePath, 'utf8'));
    return;
  }
  res.status(404).json({ error: 'OpenAPI specification not found.' });
});

// Unknown API routes return structured JSON 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error guard
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: msg });
});

async function bootstrap() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AppReady AI listening on http://localhost:${PORT}`);
  });
}

void bootstrap();
