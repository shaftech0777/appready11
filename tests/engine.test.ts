import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  getVisibleQuestions,
  validateQuestionnaireAnswers,
} from '../shared/questionnaire.ts';
import {
  createApplicationSchema,
  githubSubmissionSchema,
} from '../shared/validation.ts';
import { runSourceAnalysis } from '../server/analyzers/cross-platform-analyzer.ts';
import { generateAiExplanation } from '../server/gemini-explainer.ts';
import { parseAndValidateGitHubUrl } from '../server/github-ingestion.ts';
import { generateAssessmentPdfBuffer } from '../server/pdf-generator.ts';
import { detectProjectPlatform } from '../server/platform-detector.ts';
import {
  calculateRiskSummary,
  evaluateComplianceRules,
} from '../server/rule-engine.ts';
import { getSampleProject } from '../server/sample-projects.ts';
import { isUnsafeArchivePath, safelyExtractZip } from '../server/zip-security.ts';

describe('Dynamic Questionnaire Conditional Logic', () => {
  it('hides conditional follow-ups until triggered', () => {
    const withoutAccounts = getVisibleQuestions('both', { has_user_accounts: 'no' });
    expect(withoutAccounts.some((q) => q.id === 'supports_account_deletion')).toBe(false);

    const withAccounts = getVisibleQuestions('both', { has_user_accounts: 'yes' });
    expect(withAccounts.some((q) => q.id === 'supports_account_deletion')).toBe(true);
  });

  it('shows ATT prompt question on iOS when ads are enabled, not on Android only', () => {
    const iosQuestions = getVisibleQuestions('ios', { contains_ads: 'yes' });
    expect(iosQuestions.some((q) => q.id === 'ios_att_prompt')).toBe(true);

    const androidQuestions = getVisibleQuestions('android', { contains_ads: 'yes' });
    expect(androidQuestions.some((q) => q.id === 'ios_att_prompt')).toBe(false);
  });

  it('flags missing required visible questions', () => {
    const check = validateQuestionnaireAnswers('android', {
      app_category: 'productivity',
      has_user_accounts: 'yes',
    });
    expect(check.valid).toBe(false);
    expect(check.missingQuestionIds).toContain('supports_account_deletion');
  });
});

describe('Input & URL Security Validation', () => {
  it('validates application creation payloads with Zod', () => {
    const ok = createApplicationSchema.safeParse({
      name: 'PulseTrack',
      bundleId: 'com.pulsetrack.app',
      description: 'Tracks daily field service inspections.',
      category: 'Productivity & Utilities',
      targetPlatform: 'both',
    });
    expect(ok.success).toBe(true);

    const bad = createApplicationSchema.safeParse({
      name: 'A',
      description: 'short',
      category: 'X',
      targetPlatform: 'windows',
    });
    expect(bad.success).toBe(false);
  });

  it('blocks non-GitHub and SSRF-style URLs', () => {
    expect(() => parseAndValidateGitHubUrl('http://127.0.0.1:8080/org/repo')).toThrow();
    expect(() => parseAndValidateGitHubUrl('https://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => parseAndValidateGitHubUrl('https://evil.example/owner/repo')).toThrow();
    expect(githubSubmissionSchema.safeParse({ applicationId: 'a1', githubUrl: 'http://localhost/foo/bar' }).success).toBe(false);

    const valid = parseAndValidateGitHubUrl('https://github.com/flutter/samples');
    expect(valid.canonicalUrl).toBe('https://github.com/flutter/samples');
  });
});

describe('ZIP Safety & Platform Detection', () => {
  it('rejects path traversal entries and non-ZIP files', async () => {
    expect(isUnsafeArchivePath('../etc/passwd')).toBe(true);
    expect(isUnsafeArchivePath('/abs/path/AndroidManifest.xml')).toBe(true);
    expect(isUnsafeArchivePath('app/src/main/AndroidManifest.xml')).toBe(false);

    await expect(safelyExtractZip(Buffer.from('not a zip file'))).rejects.toThrow();

    const badZip = new JSZip();
    badZip.file('AA/evil.xml', '<manifest/>');
    const badBuf = await badZip.generateAsync({ type: 'nodebuffer' });
    // Overwrite 'AA/' in raw ZIP headers with '../' to simulate a real crafted path-traversal archive
    const patched = Buffer.from(badBuf);
    let pos = 0;
    while (pos < patched.length) {
      const found = patched.indexOf(Buffer.from('AA/evil.xml', 'utf8'), pos);
      if (found < 0) break;
      Buffer.from('../evil.xml', 'utf8').copy(patched, found);
      pos = found + 11;
    }
    await expect(safelyExtractZip(patched)).rejects.toThrow(/Unsafe archive entry/);
  });

  it('extracts valid Android ZIP and detects framework accurately', async () => {
    const sample = getSampleProject('android-fieldpulse')!;
    const zip = new JSZip();
    for (const f of sample.files) zip.file(f.path, f.content);
    const buf = await zip.generateAsync({ type: 'nodebuffer' });

    const extracted = await safelyExtractZip(buf);
    expect(extracted.inspectedFileCount).toBeGreaterThanOrEqual(3);

    const detection = detectProjectPlatform(extracted.inventory, extracted.files);
    expect(detection.detectedFramework).toBe('android_native');
    expect(detection.confidence).toBe('HIGH');
  });

  it('detects Flutter cross-platform sample accurately', () => {
    const sample = getSampleProject('flutter-clean')!;
    const inventory = sample.files.map((f) => ({
      path: f.path,
      sizeBytes: f.content.length,
      kind: 'config' as const,
      platform: 'shared' as const,
    }));
    const detection = detectProjectPlatform(inventory, sample.files);
    expect(detection.detectedFramework).toBe('flutter');
    expect(detection.detectedPlatforms).toContain('android');
    expect(detection.detectedPlatforms).toContain('ios');
  });
});

describe('Android, iOS Analyzers & Deterministic Rule Engine', () => {
  it('detects confirmed issues in Android sample project', () => {
    const sample = getSampleProject('android-fieldpulse')!;
    const evidence = runSourceAnalysis('app-1', 'sub-1', 'android', sample.files);
    const findings = evaluateComplianceRules({
      applicationId: 'app-1',
      targetPlatform: 'android',
      answers: sample.defaultAnswers,
      evidence,
      hasSourceCode: true,
    });

    const debugFinding = findings.find((f) => f.ruleId === 'AND-DEBUGGABLE-001');
    const cleartextFinding = findings.find((f) => f.ruleId === 'AND-CLEARTEXT-001');
    const risk = calculateRiskSummary(findings, true);

    expect(debugFinding?.status).toBe('FAIL');
    expect(cleartextFinding?.status).toBe('FAIL');
    expect(risk.level).toBe('CRITICAL');
  });

  it('detects missing privacy manifest and ATS issue in iOS sample project', () => {
    const sample = getSampleProject('ios-quietnote')!;
    const evidence = runSourceAnalysis('app-2', 'sub-2', 'ios', sample.files);
    const findings = evaluateComplianceRules({
      applicationId: 'app-2',
      targetPlatform: 'ios',
      answers: sample.defaultAnswers,
      evidence,
      hasSourceCode: true,
    });

    expect(findings.find((f) => f.ruleId === 'IOS-PRIVACY-MANIFEST-001')?.status).toBe('NEEDS_REVIEW');
    expect(findings.find((f) => f.ruleId === 'IOS-ATS-001')?.status).toBe('FAIL');
    expect(findings.find((f) => f.ruleId === 'IOS-USAGE-DESCRIPTIONS-001')?.status).toBe('FAIL');
  });

  it('evaluates clean Flutter sample with LOW risk', () => {
    const sample = getSampleProject('flutter-clean')!;
    const evidence = runSourceAnalysis('app-3', 'sub-3', 'both', sample.files);
    const findings = evaluateComplianceRules({
      applicationId: 'app-3',
      targetPlatform: 'both',
      answers: sample.defaultAnswers,
      evidence,
      hasSourceCode: true,
    });
    const risk = calculateRiskSummary(findings, true);
    expect(risk.counts.FAIL).toBe(0);
    expect(risk.level).toBe('LOW');
  });

  it('returns NEEDS_REVIEW and INSUFFICIENT_EVIDENCE when source files are missing', () => {
    const evidence = runSourceAnalysis('app-4', 'sub-4', 'both', []);
    const findings = evaluateComplianceRules({
      applicationId: 'app-4',
      targetPlatform: 'both',
      answers: {},
      evidence,
      hasSourceCode: false,
    });
    const risk = calculateRiskSummary(findings, false);

    expect(findings.every((f) => f.status !== 'PASS')).toBe(true);
    expect(risk.level).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('falls back deterministically without GEMINI_API_KEY and generates valid PDF buffer', async () => {
    const sample = getSampleProject('android-fieldpulse')!;
    const evidence = runSourceAnalysis('app-5', 'sub-5', 'android', sample.files);
    const findings = evaluateComplianceRules({
      applicationId: 'app-5',
      targetPlatform: 'android',
      answers: sample.defaultAnswers,
      evidence,
      hasSourceCode: true,
    });
    const riskSummary = calculateRiskSummary(findings, true);

    const savedKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const assessment = {
      id: 'asm-test',
      applicationId: 'app-5',
      applicationName: sample.option.name,
      targetPlatform: 'android' as const,
      submissionId: 'sub-5',
      submissionLabel: 'sample',
      detectedFramework: 'android_native' as const,
      questionnaireSubmissionId: null,
      ruleEngineVersion: '1.2.0',
      jobStatus: 'COMPLETED' as const,
      jobSteps: [],
      isDemoSample: true,
      evidence,
      findings,
      missingInformation: [],
      riskSummary,
      aiExplanation: null,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    const explanation = await generateAiExplanation(assessment, 'all');
    if (savedKey) process.env.GEMINI_API_KEY = savedKey;

    expect(explanation.source).toBe('deterministic_fallback');
    expect(explanation.priorityActions.length).toBeGreaterThan(0);

    const pdfBuf = generateAssessmentPdfBuffer({ ...assessment, aiExplanation: explanation });
    expect(pdfBuf.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(pdfBuf.byteLength).toBeGreaterThan(1500);
  });
});
