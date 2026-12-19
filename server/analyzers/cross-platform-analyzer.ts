import crypto from 'node:crypto';
import type { EvidenceItem, SourceFileRecord, TargetPlatform } from '../../shared/types.ts';
import { analyzeAndroidSources } from './android-analyzer.ts';
import { analyzeIosSources } from './ios-analyzer.ts';

export function runSourceAnalysis(
  applicationId: string,
  submissionId: string,
  targetPlatform: TargetPlatform,
  files: SourceFileRecord[],
): EvidenceItem[] {
  const evidence: EvidenceItem[] = [];
  const collectedAt = new Date().toISOString();

  // Cross-platform manifests (Flutter / React Native)
  const pubspec = files.find((f) => f.path.toLowerCase().endsWith('pubspec.yaml'));
  if (pubspec) {
    const interestingDeps = [
      { key: 'sdk_analytics', pattern: /firebase_analytics/i, label: 'Flutter firebase_analytics' },
      { key: 'sdk_advertising', pattern: /google_mobile_ads/i, label: 'Flutter google_mobile_ads' },
      { key: 'sdk_tracking_attribution', pattern: /appsflyer_sdk|adjust_sdk/i, label: 'Flutter attribution SDK' },
      { key: 'sdk_payments', pattern: /in_app_purchase|flutter_stripe/i, label: 'Flutter payment package' },
    ];
    for (const dep of interestingDeps) {
      const m = dep.pattern.exec(pubspec.content);
      if (m) {
        evidence.push({
          id: `ev-xp-${crypto.randomBytes(4).toString('hex')}`,
          applicationId,
          submissionId,
          platform: 'cross_platform',
          category: 'sdk_dependency',
          filePath: pubspec.path,
          lineNumber: pubspec.content.slice(0, m.index).split('\n').length,
          key: dep.key,
          value: dep.label,
          sourceType: 'detected_dependency',
          confidence: 'HIGH',
          collectedAt,
        });
      }
    }
  }

  const packageJson = files.find((f) => f.path.toLowerCase() === 'package.json' || f.path.toLowerCase().endsWith('/package.json'));
  if (packageJson) {
    const rnDeps = [
      { key: 'sdk_analytics', pattern: /@react-native-firebase\/analytics/i, label: 'RN Firebase Analytics' },
      { key: 'sdk_advertising', pattern: /react-native-google-mobile-ads/i, label: 'RN Google Mobile Ads' },
      { key: 'sdk_payments', pattern: /react-native-iap|@stripe\/stripe-react-native/i, label: 'RN payment library' },
      { key: 'sdk_crash_reporting', pattern: /@sentry\/react-native/i, label: 'Sentry React Native' },
    ];
    for (const dep of rnDeps) {
      const m = dep.pattern.exec(packageJson.content);
      if (m) {
        evidence.push({
          id: `ev-xp-${crypto.randomBytes(4).toString('hex')}`,
          applicationId,
          submissionId,
          platform: 'cross_platform',
          category: 'sdk_dependency',
          filePath: packageJson.path,
          lineNumber: packageJson.content.slice(0, m.index).split('\n').length,
          key: dep.key,
          value: dep.label,
          sourceType: 'detected_dependency',
          confidence: 'HIGH',
          collectedAt,
        });
      }
    }
  }

  if (targetPlatform === 'android' || targetPlatform === 'both') {
    evidence.push(...analyzeAndroidSources(applicationId, submissionId, files));
  }

  if (targetPlatform === 'ios' || targetPlatform === 'both') {
    evidence.push(...analyzeIosSources(applicationId, submissionId, files));
  }

  return evidence;
}
