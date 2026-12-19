import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { OFFICIAL_POLICY_REFERENCES } from './shared/policies.ts';
import {
  getVisibleQuestions,
  QUESTIONNAIRE_QUESTIONS,
  QUESTIONNAIRE_VERSION,
  validateQuestionnaireAnswers,
} from './shared/questionnaire.ts';
import type { DashboardSummary } from './shared/types.ts';
import {
  aiExplainSchema,
  createApplicationSchema,
  createAssessmentSchema,
  demoProfileSchema,
  findingsFilterSchema,
  githubSubmissionSchema,
  paginationQuerySchema,
  safeIdParamSchema,
  sampleSubmissionSchema,
  submitQuestionnaireSchema,
  updateApplicationSchema,
  updatePlatformOverrideSchema,
} from './shared/validation.ts';
import {
  enqueueAssessmentJob,
  getWorkerStatus,
  startDurableJobWorker,
  stopDurableJobWorker,
} from './server/assessment-pipeline.ts';
import { getConfig } from './server/config.ts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  RateLimitError,
  ValidationError,
} from './server/errors.ts';
import { generateEntityId } from './server/ids.ts';
import { generateAiExplanation } from './server/groq-explainer.ts';
import { fetchPublicGitHubRepository } from './server/github-ingestion.ts';
import { logger } from './server/logger.ts';
import {
  assertResourceOwnership,
  authenticateRequest,
  type AuthenticatedRequest,
  extractBearerToken,
  requireAuthUser,
} from './server/middleware/auth.ts';
import { generateAssessmentPdfBuffer } from './server/pdf-generator.ts';
import { detectProjectPlatform } from './server/platform-detector.ts';
import { getRepositories } from './server/repositories/index.ts';
import { getSupabaseAdminClient } from './server/repositories/supabase-client.ts';
import { getPublicRuleInventory, RULE_ENGINE_VERSION } from './server/rule-engine.ts';
import {
  buildSampleZipBuffer,
  getSampleProject,
  listSampleProjects,
} from './server/sample-projects.ts';
import { resetDemoStore, stripExtractedFiles } from './server/store.ts';
import { safelyExtractZip, ZIP_LIMITS } from './server/zip-security.ts';

const POLICY_SNAPSHOT_VERSION = '2026.1';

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
      cb(new ValidationError('Only .zip archives are accepted.'));
      return;
    }
    cb(null, true);
  },
});

function formatZodIssues(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
) {
  return issues.map((i) => ({
    field: i.path.map((p) => String(p)).join('.') || 'body',
    message: i.message,
  }));
}

function validateIdParam(raw: string, label = 'identifier'): string {
  const parsed = safeIdParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(`Invalid ${label} format.`, formatZodIssues(parsed.error.issues));
  }
  return parsed.data;
}

function getRequestId(req: Request): string {
  return (req as AuthenticatedRequest).requestId || 'unknown';
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

// Simple bounded in-memory rate limiter for expensive routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function simpleRateLimit(maxPerMinute: number) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    // Opportunistic cleanup so the map cannot grow unboundedly
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets) {
        if (now > v.resetAt) rateBuckets.delete(k);
      }
    }
    const key = `${req.ip || 'local'}:${req.baseUrl}${req.path}`;
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (entry.count >= maxPerMinute) {
      next(new RateLimitError());
      return;
    }
    entry.count += 1;
    next();
  };
}

function storageModeLabel(mode: 'demo' | 'supabase'): string {
  return mode === 'supabase' ? 'supabase' : 'local_workspace';
}

export function createApp() {
  const config = getConfig();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Request correlation ID & security headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && /^[a-zA-Z0-9._-]{4,64}$/.test(incomingId)
        ? incomingId
        : crypto.randomUUID();

    (req as AuthenticatedRequest).requestId = requestId;
    res.setHeader('x-request-id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const startedAt = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        logger.info('http.request', {
          requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - startedAt,
          userId: (req as AuthenticatedRequest).authUser?.id,
        });
      }
    });
    next();
  });

  // Strict CORS allowlist (never wildcard '*' on authenticated APIs)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const rawOrigin = req.headers.origin;
    const origin = rawOrigin ? rawOrigin.replace(/\/+$/, '') : undefined;
    const allowed = Boolean(origin && config.corsOrigins.includes(origin));
    if (allowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Request-Id',
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PATCH, DELETE, OPTIONS',
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(allowed ? 204 : 403).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // ---------- HEALTH & READINESS ----------
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      status: 'ok',
      databaseMode: config.databaseMode,
      storageMode: storageModeLabel(config.databaseMode),
      ...(config.supabaseHost ? { supabaseHost: config.supabaseHost } : {}),
      ruleEngineVersion: RULE_ENGINE_VERSION,
      policySnapshotVersion: POLICY_SNAPSHOT_VERSION,
      questionnaireVersion: QUESTIONNAIRE_VERSION,
      groqConfigured: config.groqConfigured,
      groqEnabled: config.groqEnabled,
      groqStatus: config.groqStatus,
      groqModel: config.groqModel,
      requireEmailVerification: config.requireEmailVerification,
      githubTokenConfigured: Boolean(config.githubToken),
      meta: { requestId: getRequestId(_req) },
    });
  });

  app.get(
    '/api/v1/ready',
    asyncHandler(async (req, res) => {
      const repos = getRepositories();
      const readiness = await repos.checkReadiness();
      const worker = getWorkerStatus();
      const status = readiness.ok ? 200 : 503;
      res.status(status).json({
        success: readiness.ok,
        status: readiness.ok ? 'ready' : 'unavailable',
        databaseMode: repos.mode,
        ...(config.supabaseHost ? { supabaseHost: config.supabaseHost } : {}),
        detail: readiness.detail,
        workerPaused: worker.paused,
        groqConfigured: config.groqConfigured,
        groqStatus: config.groqStatus,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- AUTH ----------
  app.get(
    '/api/v1/auth/me',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const user = requireAuthUser(req);
      res.json({
        success: true,
        user,
        databaseMode: config.databaseMode,
        storageMode: storageModeLabel(config.databaseMode),
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.post(
    '/api/v1/auth/logout',
    asyncHandler(async (req, res) => {
      if (config.databaseMode === 'supabase') {
        const token = extractBearerToken(req);
        if (token) {
          try {
            const client = getSupabaseAdminClient();
            await client.auth.admin.signOut(token, 'local').catch(() => {});
          } catch {
            // Clients should always clear their local session token regardless of upstream signOut outcome
          }
        }
      }
      res.json({
        success: true,
        loggedOut: true,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- DASHBOARD & PROFILE ----------
  app.get(
    '/api/v1/dashboard',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const appsPage = await repos.applications.listByOwner(user.id, { page: 1, limit: 100 });
      const assessmentsPage = await repos.assessments.listByOwner(user.id, undefined, {
        page: 1,
        limit: 100,
        order: 'desc',
      });

      const completed = assessmentsPage.items.filter((a) => a.jobStatus === 'COMPLETED');
      const pending = assessmentsPage.items.filter(
        (a) => a.jobStatus !== 'COMPLETED' && a.jobStatus !== 'FAILED',
      );
      const requiringReviewCount = completed.filter(
        (a) => (a.riskSummary?.counts.NEEDS_REVIEW ?? 0) > 0,
      ).length;
      const highOrCriticalRiskCount = appsPage.items.filter(
        (a) => a.latestRiskLevel === 'HIGH' || a.latestRiskLevel === 'CRITICAL',
      ).length;

      const summary: DashboardSummary = {
        totalApplications: appsPage.total,
        completedAssessments: completed.length,
        pendingAssessments: pending.length,
        requiringReviewCount,
        highOrCriticalRiskCount,
        recentAssessments: assessmentsPage.items.slice(0, 8).map((a) => ({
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
        storageMode: storageModeLabel(config.databaseMode) as DashboardSummary['storageMode'],
        groqConfigured: config.groqConfigured,
        groqStatus: config.groqStatus,
        githubTokenConfigured: Boolean(config.githubToken),
      };

      res.json({
        success: true,
        ...summary,
        databaseMode: config.databaseMode,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/profile',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const user = requireAuthUser(req);
      res.json({
        success: true,
        profile: user,
        databaseMode: config.databaseMode,
        storageMode: storageModeLabel(config.databaseMode),
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.patch(
    '/api/v1/profile',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = demoProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const updated = await repos.users.upsertProfile({
        id: user.id,
        displayName: parsed.data.displayName,
        email: config.databaseMode === 'supabase' ? user.email : parsed.data.email,
        role: user.role,
      });
      res.json({
        success: true,
        profile: updated,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.post(
    '/api/v1/workspace/reset',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      if (!config.allowWorkspaceReset) {
        throw new ForbiddenError(
          'Workspace reset is disabled outside local development demo mode.',
        );
      }
      const fresh = resetDemoStore();
      res.json({
        success: true,
        reset: true,
        applicationCount: fresh.applications.length,
        assessmentCount: fresh.assessments.length,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- APPLICATIONS ----------
  app.post(
    '/api/v1/applications',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = createApplicationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const now = new Date().toISOString();
      const created = await repos.applications.create({
        id: generateEntityId('app'),
        ownerId: user.id,
        name: parsed.data.name,
        bundleId: parsed.data.bundleId || undefined,
        description: parsed.data.description,
        category: parsed.data.category,
        targetPlatform: parsed.data.targetPlatform,
        isDemoSample: false,
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({
        success: true,
        application: created,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/applications',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = paginationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new ValidationError('Invalid query parameters.', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const result = await repos.applications.listByOwner(user.id, parsed.data);
      res.json({
        success: true,
        applications: result.items,
        total: result.total,
        meta: {
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
          requestId: getRequestId(req),
        },
      });
    }),
  );

  app.get(
    '/api/v1/applications/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'applicationId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(id);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      const [questionnaire, repositories, assessmentsPage] = await Promise.all([
        repos.questionnaires.getLatestByApplication(application.id),
        repos.repositories.listByApplication(application.id),
        repos.assessments.listByOwner(user.id, application.id, { page: 1, limit: 100 }),
      ]);

      const assessments = assessmentsPage.items.map(({ evidence: _ev, findings: _f, ...rest }) => ({
        ...rest,
        findingCount: _f.length,
        evidenceCount: _ev.length,
      }));

      res.json({
        success: true,
        application,
        questionnaire,
        repositories,
        assessments,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/applications/:id/questionnaire',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'applicationId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(id);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      const submissions = await repos.questionnaires.listByApplication(application.id);
      const latest = submissions[0] ?? null;
      const questions = QUESTIONNAIRE_QUESTIONS.filter((q) =>
        q.platforms.includes(application.targetPlatform),
      );
      res.json({
        success: true,
        version: QUESTIONNAIRE_VERSION,
        applicationId: application.id,
        targetPlatform: application.targetPlatform,
        questions,
        latestSubmission: latest,
        submissions,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.patch(
    '/api/v1/applications/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'applicationId');
      const parsed = updateApplicationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const existing = await repos.applications.findById(id);
      if (!existing) throw new NotFoundError('Application not found.');
      assertResourceOwnership(existing.ownerId, user);

      const updated = await repos.applications.update(id, {
        ...parsed.data,
        bundleId: parsed.data.bundleId === '' ? undefined : parsed.data.bundleId,
        updatedAt: new Date().toISOString(),
      });
      res.json({
        success: true,
        application: updated,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.delete(
    '/api/v1/applications/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'applicationId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const existing = await repos.applications.findById(id);
      if (!existing) throw new NotFoundError('Application not found.');
      assertResourceOwnership(existing.ownerId, user);

      await repos.applications.delete(id);
      res.json({
        success: true,
        deleted: true,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- QUESTIONNAIRES ----------
  app.get('/api/v1/questionnaires', (req, res) => {
    const platform = String(req.query.platform || 'both');
    const filtered =
      platform === 'android' || platform === 'ios' || platform === 'both'
        ? QUESTIONNAIRE_QUESTIONS.filter((q) => q.platforms.includes(platform))
        : QUESTIONNAIRE_QUESTIONS;
    res.json({
      success: true,
      version: QUESTIONNAIRE_VERSION,
      questions: filtered,
      total: filtered.length,
      meta: { requestId: getRequestId(req) },
    });
  });

  app.post(
    '/api/v1/questionnaires/submit',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = submitQuestionnaireSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(parsed.data.applicationId);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      const check = validateQuestionnaireAnswers(application.targetPlatform, parsed.data.answers);
      if (!check.valid) {
        const visible = getVisibleQuestions(application.targetPlatform, parsed.data.answers);
        const missingPrompts = visible
          .filter((q) => check.missingQuestionIds.includes(q.id))
          .map((q) => q.prompt);
        res.status(400).json({
          success: false,
          error: 'Please answer all required questions before saving.',
          errorCode: 'VALIDATION_ERROR',
          missingQuestionIds: check.missingQuestionIds,
          missingPrompts,
          meta: { requestId: getRequestId(req) },
        });
        return;
      }

      const now = new Date().toISOString();
      const submission = await repos.questionnaires.saveSubmission({
        id: generateEntityId('qsub'),
        applicationId: application.id,
        ownerId: user.id,
        version: QUESTIONNAIRE_VERSION,
        answers: parsed.data.answers,
        submittedAt: now,
      });

      await repos.applications.update(application.id, {
        questionnaireCompletedAt: now,
        updatedAt: now,
      });

      res.status(201).json({
        success: true,
        submission,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- SAMPLES ----------
  app.get('/api/v1/samples', (req, res) => {
    res.json({
      success: true,
      samples: listSampleProjects(),
      meta: { requestId: getRequestId(req) },
    });
  });

  app.get(
    '/api/v1/samples/:sampleId/zip',
    asyncHandler(async (req, res) => {
      const sampleId = validateIdParam(req.params.sampleId, 'sampleId');
      const built = await buildSampleZipBuffer(sampleId);
      if (!built) throw new NotFoundError('Sample project not found.');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${built.fileName}"`);
      res.send(built.buffer);
    }),
  );

  app.post(
    '/api/v1/repositories/sample',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = sampleSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(parsed.data.applicationId);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      const bundle = getSampleProject(parsed.data.sampleId);
      if (!bundle) throw new NotFoundError('Sample project not found.');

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

      const repository = await repos.repositories.create({
        id: generateEntityId('repo'),
        applicationId: application.id,
        ownerId: user.id,
        sourceType: 'sample_project',
        label: bundle.option.name,
        fileCount: bundle.files.length,
        inspectedFileCount: bundle.files.length,
        skippedFileCount: 0,
        inventory,
        platformDetection,
        warnings: ['Synthetic sample project loaded for demonstration.'],
        extractedFiles: bundle.files,
        createdAt: new Date().toISOString(),
      });

      res.status(201).json({
        success: true,
        repository,
        suggestedAnswers: bundle.defaultAnswers,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- REPOSITORIES: ZIP UPLOAD ----------
  app.post(
    '/api/v1/repositories/upload',
    authenticateRequest,
    simpleRateLimit(15),
    (req, res, next) => {
      upload.single('archive')(req, res, async (uploadErr: unknown) => {
        if (uploadErr) {
          if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
            next(
              new PayloadTooLargeError(
                `Archive exceeds the maximum allowed size of ${Math.round(ZIP_LIMITS.MAX_ARCHIVE_BYTES / (1024 * 1024))} MB.`,
              ),
            );
            return;
          }
          if (uploadErr instanceof AppError) {
            next(uploadErr);
            return;
          }
          next(
            new ValidationError(uploadErr instanceof Error ? uploadErr.message : 'ZIP upload failed.'),
          );
          return;
        }

        try {
          const authReq = req as AuthenticatedRequest;
          const user = requireAuthUser(authReq);
          const repos = getRepositories();
          const applicationId = String(req.body?.applicationId || '').trim();
          if (!applicationId) {
            throw new ValidationError('applicationId is required.');
          }
          validateIdParam(applicationId, 'applicationId');

          const application = await repos.applications.findById(applicationId);
          if (!application) throw new NotFoundError('Application not found.');
          assertResourceOwnership(application.ownerId, user);

          if (!req.file?.buffer) {
            throw new ValidationError('No ZIP file received. Attach a file using the "archive" field.');
          }

          const safeName = path
            .basename(req.file.originalname || 'source.zip')
            .replace(/[^\w.\- ]/g, '_');
          const extracted = await safelyExtractZip(req.file.buffer, { stripSingleRootDir: true });
          const platformDetection = detectProjectPlatform(extracted.inventory, extracted.files);

          const repository = await repos.repositories.create({
            id: generateEntityId('repo'),
            applicationId: application.id,
            ownerId: user.id,
            sourceType: 'zip_upload',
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
          });

          res.status(201).json({
            success: true,
            repository,
            meta: { requestId: getRequestId(req) },
          });
        } catch (err) {
          if (err instanceof AppError) {
            next(err);
            return;
          }
          next(
            new ValidationError(
              err instanceof Error ? err.message : 'ZIP archive rejected during safety validation.',
            ),
          );
        }
      });
    },
  );

  // ---------- REPOSITORIES: PUBLIC GITHUB ----------
  app.post(
    '/api/v1/repositories/github',
    authenticateRequest,
    simpleRateLimit(10),
    asyncHandler(async (req, res) => {
      const parsed = githubSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(parsed.data.applicationId);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      let result;
      try {
        result = await fetchPublicGitHubRepository(
          parsed.data.githubUrl,
          parsed.data.branch || undefined,
        );
      } catch (err) {
        throw new ValidationError(
          err instanceof Error ? err.message : 'Failed to inspect GitHub repository.',
        );
      }

      const platformDetection = detectProjectPlatform(result.inventory, result.files);
      const repository = await repos.repositories.create({
        id: generateEntityId('repo'),
        applicationId: application.id,
        ownerId: user.id,
        sourceType: 'github_public',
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
      });

      res.status(201).json({
        success: true,
        repository,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/repositories/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'repositoryId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const sub = await repos.repositories.findById(id);
      if (!sub) throw new NotFoundError('Repository submission not found.');
      assertResourceOwnership(sub.ownerId, user);

      res.json({
        success: true,
        repository: stripExtractedFiles(sub),
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.patch(
    '/api/v1/repositories/:id/platform',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'repositoryId');
      const parsed = updatePlatformOverrideSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const existing = await repos.repositories.findById(id);
      if (!existing) throw new NotFoundError('Repository submission not found.');
      assertResourceOwnership(existing.ownerId, user);

      const updated = await repos.repositories.updatePlatformOverride(id, parsed.data.platform);
      res.json({
        success: true,
        repository: updated,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- ASSESSMENTS ----------
  app.post(
    '/api/v1/assessments',
    authenticateRequest,
    simpleRateLimit(20),
    asyncHandler(async (req, res) => {
      const parsed = createAssessmentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const application = await repos.applications.findById(parsed.data.applicationId);
      if (!application) throw new NotFoundError('Application not found.');
      assertResourceOwnership(application.ownerId, user);

      let result;
      try {
        result = await enqueueAssessmentJob({
          ownerId: user.id,
          applicationId: parsed.data.applicationId,
          submissionId: parsed.data.submissionId,
          includeAiExplanation: parsed.data.includeAiExplanation,
        });
      } catch (err) {
        throw new NotFoundError(err instanceof Error ? err.message : 'Unable to start assessment.');
      }

      res.status(result.deduplicated ? 200 : 202).json({
        success: true,
        assessmentId: result.assessment.id,
        jobId: result.job.id,
        deduplicated: result.deduplicated,
        status: result.assessment.jobStatus,
        assessment: result.assessment,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/assessments',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const parsed = paginationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new ValidationError('Invalid query parameters.', formatZodIssues(parsed.error.issues));
      }
      const applicationId =
        typeof req.query.applicationId === 'string' && req.query.applicationId.trim()
          ? validateIdParam(req.query.applicationId.trim(), 'applicationId')
          : undefined;

      const user = requireAuthUser(req);
      const repos = getRepositories();
      const result = await repos.assessments.listByOwner(user.id, applicationId, parsed.data);

      res.json({
        success: true,
        assessments: result.items.map((a) => ({
          id: a.id,
          applicationId: a.applicationId,
          applicationName: a.applicationName,
          targetPlatform: a.targetPlatform,
          submissionLabel: a.submissionLabel,
          detectedFramework: a.detectedFramework,
          ruleEngineVersion: a.ruleEngineVersion,
          policySnapshotVersion: a.policySnapshotVersion,
          jobStatus: a.jobStatus,
          riskSummary: a.riskSummary,
          isDemoSample: a.isDemoSample,
          hasAiExplanation: Boolean(a.aiExplanation),
          createdAt: a.createdAt,
          completedAt: a.completedAt,
        })),
        total: result.total,
        meta: {
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
          requestId: getRequestId(req),
        },
      });
    }),
  );

  app.get(
    '/api/v1/assessments/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'assessmentId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Assessment not found.');
      assertResourceOwnership(assessment.ownerId, user);

      res.json({
        success: true,
        assessment,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/assessments/:id/status',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'assessmentId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Assessment not found.');
      assertResourceOwnership(assessment.ownerId, user);

      res.json({
        success: true,
        id: assessment.id,
        jobStatus: assessment.jobStatus,
        jobSteps: assessment.jobSteps,
        errorMessage: assessment.errorMessage,
        completedAt: assessment.completedAt,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/assessments/:id/results',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'assessmentId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Assessment not found.');
      assertResourceOwnership(assessment.ownerId, user);

      res.json({
        success: true,
        assessment,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/assessments/:id/findings',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'assessmentId');
      const parsed = findingsFilterSchema.safeParse(req.query);
      if (!parsed.success) {
        throw new ValidationError('Invalid filter parameters.', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Assessment not found.');
      assertResourceOwnership(assessment.ownerId, user);

      let filtered = assessment.findings;
      if (parsed.data.status) filtered = filtered.filter((f) => f.status === parsed.data.status);
      if (parsed.data.severity) filtered = filtered.filter((f) => f.severity === parsed.data.severity);
      if (parsed.data.platform) filtered = filtered.filter((f) => f.platform === parsed.data.platform);
      if (parsed.data.findingKind) {
        filtered = filtered.filter((f) => f.findingKind === parsed.data.findingKind);
      }

      const total = filtered.length;
      const start = (parsed.data.page - 1) * parsed.data.limit;
      const items = filtered.slice(start, start + parsed.data.limit);

      res.json({
        success: true,
        assessmentId: assessment.id,
        findings: items,
        total,
        meta: {
          page: parsed.data.page,
          limit: parsed.data.limit,
          totalPages: Math.max(1, Math.ceil(total / parsed.data.limit)),
          requestId: getRequestId(req),
        },
      });
    }),
  );

  app.post(
    '/api/v1/assessments/:id/explain',
    authenticateRequest,
    simpleRateLimit(12),
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'assessmentId');
      const parsed = aiExplainSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new ValidationError('Validation failed', formatZodIssues(parsed.error.issues));
      }
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Assessment not found.');
      assertResourceOwnership(assessment.ownerId, user);

      if (assessment.jobStatus !== 'COMPLETED') {
        throw new ConflictError(
          'Wait for the assessment to complete before requesting explanations.',
        );
      }
      const explanation = await generateAiExplanation(assessment, parsed.data.focus);
      await repos.assessments.saveExplanation(assessment.id, explanation);

      res.json({
        success: true,
        aiExplanation: explanation,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  // ---------- REPORTS ----------
  app.get(
    '/api/v1/reports/:id',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'reportId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Report not found.');
      assertResourceOwnership(assessment.ownerId, user);

      const generatedReports = await repos.reports.listByAssessment(assessment.id);
      res.json({
        success: true,
        report: assessment,
        generatedReports,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get(
    '/api/v1/reports/:id/pdf',
    authenticateRequest,
    asyncHandler(async (req, res) => {
      const id = validateIdParam(req.params.id, 'reportId');
      const user = requireAuthUser(req);
      const repos = getRepositories();
      const assessment = await repos.assessments.findById(id);
      if (!assessment) throw new NotFoundError('Report not found.');
      assertResourceOwnership(assessment.ownerId, user);

      const pdf = generateAssessmentPdfBuffer(assessment);
      await repos.reports.recordGenerated({
        id: generateEntityId('rpt'),
        assessmentId: assessment.id,
        ownerId: user.id,
        format: 'pdf',
        sizeBytes: pdf.byteLength,
        generatedAt: new Date().toISOString(),
      });

      const safeFile = assessment.applicationName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 64);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="appready-report-${safeFile || assessment.id}.pdf"`,
      );
      res.send(pdf);
    }),
  );

  // ---------- POLICIES & RULES ----------
  app.get(
    '/api/v1/policies',
    asyncHandler(async (req, res) => {
      const storeFilter = typeof req.query.store === 'string' ? req.query.store : undefined;
      const repos = getRepositories();
      const list = await repos.policies.list(storeFilter);
      res.json({
        success: true,
        policySnapshotVersion: POLICY_SNAPSHOT_VERSION,
        policies: list,
        total: list.length,
        meta: { requestId: getRequestId(req) },
      });
    }),
  );

  app.get('/api/v1/policies/:id', (req, res) => {
    const id = validateIdParam(req.params.id, 'policyId');
    const found = OFFICIAL_POLICY_REFERENCES.find((p) => p.id === id);
    if (!found) throw new NotFoundError('Policy reference not found.');
    res.json({
      success: true,
      policy: found,
      meta: { requestId: getRequestId(req) },
    });
  });

  app.get('/api/v1/rules', (req, res) => {
    res.json({
      success: true,
      version: RULE_ENGINE_VERSION,
      policySnapshotVersion: POLICY_SNAPSHOT_VERSION,
      rules: getPublicRuleInventory(),
      meta: { requestId: getRequestId(req) },
    });
  });

  // ---------- DOCS EXPORT ----------
  app.get('/api/v1/docs/schema', (_req, res) => {
    const filePath = path.resolve(process.cwd(), 'docs', 'supabase-schema.sql');
    if (fs.existsSync(filePath)) {
      res.type('text/plain').send(fs.readFileSync(filePath, 'utf8'));
      return;
    }
    throw new NotFoundError('Schema documentation not found.');
  });

  app.get('/api/v1/docs/openapi', (_req, res) => {
    const filePath = path.resolve(process.cwd(), 'docs', 'openapi.yaml');
    if (fs.existsSync(filePath)) {
      res.type('text/yaml').send(fs.readFileSync(filePath, 'utf8'));
      return;
    }
    throw new NotFoundError('OpenAPI specification not found.');
  });

  // Unknown API routes return structured JSON 404
  app.use('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      error: 'API endpoint not found.',
      errorCode: 'NOT_FOUND',
      meta: { requestId: getRequestId(req) },
    });
  });

  // Centralized error handler (never leaks stack traces or secrets)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = getRequestId(req);

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error('api.error', { requestId, code: err.code, message: err.message });
      }
      res.status(err.statusCode).json({
        success: false,
        error: err.message,
        errorCode: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
        meta: { requestId },
      });
      return;
    }

    const rawMsg = err instanceof Error ? err.message : 'Internal server error';
    if (
      /schema is not initialized|missing table|pgrst205|pgrst204|42p01|42703|could not find the (table|function)|could not find the .* column|schema cache|does not exist/i.test(
        rawMsg,
      )
    ) {
      logger.error('api.schema_unavailable', { requestId, message: rawMsg });
      res.status(503).json({
        success: false,
        error: 'Database schema is not initialized. Run docs/supabase-complete-setup.sql (or docs/supabase-schema.sql and docs/migrations/001_backend_stabilization.sql) in the Supabase SQL Editor.',
        errorCode: 'DEPENDENCY_UNAVAILABLE',
        meta: { requestId },
      });
      return;
    }
    logger.error('api.unhandled_error', { requestId, message: rawMsg });
    res.status(500).json({
      success: false,
      error: 'An unexpected server error occurred.',
      errorCode: 'INTERNAL_ERROR',
      meta: { requestId },
    });
  });

  return app;
}

async function bootstrap() {
  // Validate env config on startup (fails fast if DATABASE_MODE=supabase is misconfigured)
  const config = getConfig();
  const app = createApp();

  if (config.nodeEnv !== 'production') {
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

  await startDurableJobWorker();

  const server = app.listen(config.port, '0.0.0.0', () => {
    if (config.nodeEnv === 'production' && config.databaseMode === 'demo') {
      logger.warn('server.demo_mode_in_production', {
        message: 'DATABASE_MODE=demo is active in production. Set DATABASE_MODE=supabase for persistent multi-user accounts.',
      });
    }
    logger.info('server.started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      databaseMode: config.databaseMode,
      ...(config.supabaseHost ? { supabaseHost: config.supabaseHost } : {}),
      groqEnabled: config.groqEnabled,
      groqConfigured: config.groqConfigured,
      groqStatus: config.groqStatus,
      groqModel: config.groqModel,
      requireEmailVerification: config.requireEmailVerification,
      allowWorkspaceReset: config.allowWorkspaceReset,
    });
  });

  const shutdown = () => {
    stopDurableJobWorker();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.on('unhandledRejection', (reason) => {
    logger.error('process.unhandled_rejection', {
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  void bootstrap();
}
