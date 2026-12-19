import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApplicationRecord,
  AssessmentRecord,
  QuestionnaireSubmission,
  RepositorySubmission,
  SourceFileRecord,
  UserProfile,
} from '../shared/types.ts';
import { QUESTIONNAIRE_VERSION } from '../shared/questionnaire.ts';
import { runSourceAnalysis } from './analyzers/cross-platform-analyzer.ts';
import { detectProjectPlatform } from './platform-detector.ts';
import {
  calculateRiskSummary,
  evaluateComplianceRules,
  RULE_ENGINE_VERSION,
} from './rule-engine.ts';
import { getSampleProject } from './sample-projects.ts';

interface StoredState {
  profile: UserProfile;
  applications: ApplicationRecord[];
  questionnaireSubmissions: QuestionnaireSubmission[];
  repositorySubmissions: Array<RepositorySubmission & { extractedFiles: SourceFileRecord[] }>;
  assessments: AssessmentRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'appready-store.json');

let memoryState: StoredState | null = null;

function createSeededState(): StoredState {
  const now = new Date();
  const profile: UserProfile = {
    id: 'demo-user-01',
    email: 'developer@appready.local',
    displayName: 'Demo Developer',
    role: 'demo_guest',
    createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 24 * 7).toISOString(),
  };

  const applications: ApplicationRecord[] = [];
  const questionnaireSubmissions: QuestionnaireSubmission[] = [];
  const repositorySubmissions: Array<RepositorySubmission & { extractedFiles: SourceFileRecord[] }> = [];
  const assessments: AssessmentRecord[] = [];

  const seeds: Array<{ sampleId: string; hoursAgo: number; bundleId: string; category: string }> = [
    { sampleId: 'android-fieldpulse', hoursAgo: 18, bundleId: 'com.sample.fieldpulse', category: 'Productivity & Utilities' },
    { sampleId: 'ios-quietnote', hoursAgo: 9, bundleId: 'com.sample.quietnote', category: 'Health & Fitness' },
    { sampleId: 'flutter-clean', hoursAgo: 3, bundleId: 'com.sample.ledgermini', category: 'Productivity & Utilities' },
  ];

  for (const seed of seeds) {
    const bundle = getSampleProject(seed.sampleId);
    if (!bundle) continue;

    const appId = `app-${seed.sampleId}`;
    const qSubId = `qsub-${seed.sampleId}`;
    const repoId = `repo-${seed.sampleId}`;
    const assessId = `asm-${seed.sampleId}`;
    const createdAt = new Date(now.getTime() - seed.hoursAgo * 3600 * 1000).toISOString();
    const completedAt = new Date(now.getTime() - seed.hoursAgo * 3600 * 1000 + 2400).toISOString();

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

    // Run the REAL deterministic analyzers & rule engine — zero fake results!
    const evidence = runSourceAnalysis(appId, repoId, bundle.option.platform, bundle.files);
    const findings = evaluateComplianceRules({
      applicationId: appId,
      targetPlatform: bundle.option.platform,
      answers: bundle.defaultAnswers,
      evidence,
      hasSourceCode: true,
    });
    const missingInformation = evidence
      .filter((e) => e.sourceType === 'missing_information')
      .map((e) => e.value);
    const riskSummary = calculateRiskSummary(findings, true);

    applications.push({
      id: appId,
      ownerId: profile.id,
      name: bundle.option.name,
      bundleId: seed.bundleId,
      description: bundle.option.description,
      category: seed.category,
      targetPlatform: bundle.option.platform,
      isDemoSample: true,
      latestRiskLevel: riskSummary.level,
      latestAssessmentId: assessId,
      questionnaireCompletedAt: createdAt,
      createdAt,
      updatedAt: completedAt,
    });

    questionnaireSubmissions.push({
      id: qSubId,
      applicationId: appId,
      version: QUESTIONNAIRE_VERSION,
      answers: bundle.defaultAnswers,
      submittedAt: createdAt,
    });

    repositorySubmissions.push({
      id: repoId,
      applicationId: appId,
      ownerId: profile.id,
      sourceType: 'sample_project',
      label: bundle.option.name,
      fileCount: bundle.files.length,
      inspectedFileCount: bundle.files.length,
      skippedFileCount: 0,
      inventory,
      platformDetection,
      warnings: ['Synthetic sample project included for demonstration purposes.'],
      extractedFiles: bundle.files,
      createdAt,
    });

    assessments.push({
      id: assessId,
      applicationId: appId,
      ownerId: profile.id,
      applicationName: bundle.option.name,
      targetPlatform: bundle.option.platform,
      submissionId: repoId,
      submissionLabel: bundle.option.name,
      detectedFramework: platformDetection.detectedFramework,
      questionnaireSubmissionId: qSubId,
      ruleEngineVersion: RULE_ENGINE_VERSION,
      jobStatus: 'COMPLETED',
      jobSteps: [
        { status: 'PENDING', label: 'Submission received', timestamp: createdAt },
        { status: 'VALIDATING', label: 'Input and archive validated', timestamp: createdAt },
        { status: 'QUEUED', label: 'Queued for static analysis', timestamp: createdAt },
        { status: 'ANALYZING', label: `Extracted ${evidence.length} evidence items`, timestamp: completedAt },
        { status: 'EVALUATING', label: `Evaluated ${findings.length} deterministic rules`, timestamp: completedAt },
        { status: 'GENERATING_REPORT', label: 'Compiled readiness summary', timestamp: completedAt },
        { status: 'COMPLETED', label: 'Assessment completed', timestamp: completedAt },
      ],
      isDemoSample: true,
      evidence,
      findings,
      missingInformation,
      riskSummary,
      aiExplanation: null,
      createdAt,
      completedAt,
    });
  }

  return {
    profile,
    applications,
    questionnaireSubmissions,
    repositorySubmissions,
    assessments,
  };
}

function loadState(): StoredState {
  if (memoryState) return memoryState;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoredState;
      if (parsed && Array.isArray(parsed.applications) && Array.isArray(parsed.assessments)) {
        memoryState = parsed;
        return memoryState;
      }
    }
  } catch {
    // Recreate cleanly if corrupt
  }
  memoryState = createSeededState();
  persistState(memoryState);
  return memoryState;
}

function persistState(state: StoredState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Keep operating in-memory if filesystem is read-only
  }
}

export function getStore(): StoredState {
  return loadState();
}

export function saveStore(): void {
  if (memoryState) {
    persistState(memoryState);
  }
}

export function resetDemoStore(): StoredState {
  memoryState = createSeededState();
  persistState(memoryState);
  return memoryState;
}

export function stripExtractedFiles(
  sub: RepositorySubmission & { extractedFiles: SourceFileRecord[] },
): RepositorySubmission {
  const { extractedFiles: _omitted, ...publicSub } = sub;
  return publicSub;
}
