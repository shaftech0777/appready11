import crypto from 'node:crypto';
import type { EvidenceItem, SourceFileRecord } from '../../shared/types.ts';

function findLineNumber(content: string, index: number): number {
  if (index < 0) return 1;
  return content.slice(0, index).split('\n').length;
}

const KNOWN_ANDROID_SDKS: Array<{ pattern: RegExp; label: string; category: string }> = [
  { pattern: /com\.google\.firebase:firebase-analytics/i, label: 'Firebase Analytics', category: 'analytics' },
  { pattern: /com\.google\.firebase:firebase-crashlytics/i, label: 'Firebase Crashlytics', category: 'crash_reporting' },
  { pattern: /com\.google\.android\.gms:play-services-ads/i, label: 'Google Mobile Ads (AdMob)', category: 'advertising' },
  { pattern: /com\.facebook\.android:facebook-(?:android-sdk|core)/i, label: 'Meta / Facebook SDK', category: 'tracking_social' },
  { pattern: /com\.appsflyer:af-android-sdk/i, label: 'AppsFlyer Attribution SDK', category: 'tracking_attribution' },
  { pattern: /com\.adjust\.sdk:adjust-android/i, label: 'Adjust Attribution SDK', category: 'tracking_attribution' },
  { pattern: /io\.sentry:sentry-android/i, label: 'Sentry Crash Reporting', category: 'crash_reporting' },
  { pattern: /com\.android\.billingclient:billing/i, label: 'Google Play Billing Library', category: 'payments' },
  { pattern: /com\.stripe:stripe-android/i, label: 'Stripe Android SDK', category: 'payments' },
];

const SENSITIVE_PERMISSIONS = new Set([
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.READ_CONTACTS',
  'android.permission.READ_CALENDAR',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_SMS',
  'android.permission.READ_CALL_LOG',
  'com.google.android.gms.permission.AD_ID',
]);

export function analyzeAndroidSources(
  applicationId: string,
  submissionId: string,
  files: SourceFileRecord[],
): EvidenceItem[] {
  const evidence: EvidenceItem[] = [];
  const collectedAt = new Date().toISOString();

  const makeItem = (
    item: Omit<EvidenceItem, 'id' | 'applicationId' | 'submissionId' | 'platform' | 'collectedAt'>,
  ) => {
    evidence.push({
      id: `ev-and-${crypto.randomBytes(4).toString('hex')}`,
      applicationId,
      submissionId,
      platform: 'android',
      collectedAt,
      ...item,
    });
  };

  const manifestFiles = files.filter((f) => f.path.toLowerCase().endsWith('androidmanifest.xml'));
  if (manifestFiles.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'android_manifest_missing',
      value: 'AndroidManifest.xml not found in submitted archive',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Required to inspect declared permissions, exported components, debuggable flag, and cleartext traffic settings.',
    });
  }

  for (const manifest of manifestFiles) {
    const content = manifest.content;

    // Permissions
    const permRegex = /<uses-permission[^>]*android:name\s*=\s*["']([^"']+)["'][^>]*>/gi;
    let match: RegExpExecArray | null;
    while ((match = permRegex.exec(content)) !== null) {
      const perm = match[1];
      const lineNumber = findLineNumber(content, match.index);
      makeItem({
        category: 'permissions',
        filePath: manifest.path,
        lineNumber,
        key: SENSITIVE_PERMISSIONS.has(perm) ? 'sensitive_permission' : 'permission',
        value: perm,
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: match[0].trim().slice(0, 140),
      });
    }

    // Debuggable flag
    const debugMatch = /android:debuggable\s*=\s*["'](true|false)["']/i.exec(content);
    if (debugMatch) {
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, debugMatch.index),
        key: 'android_debuggable',
        value: debugMatch[1].toLowerCase(),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: debugMatch[0],
      });
    }

    // Cleartext traffic
    const cleartextMatch = /android:usesCleartextTraffic\s*=\s*["'](true|false)["']/i.exec(content);
    if (cleartextMatch) {
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, cleartextMatch.index),
        key: 'uses_cleartext_traffic',
        value: cleartextMatch[1].toLowerCase(),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: cleartextMatch[0],
      });
    }

    // AllowBackup
    const backupMatch = /android:allowBackup\s*=\s*["'](true|false)["']/i.exec(content);
    if (backupMatch) {
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, backupMatch.index),
        key: 'allow_backup',
        value: backupMatch[1].toLowerCase(),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: backupMatch[0],
      });
    }

    // Network security config reference
    const nscMatch = /android:networkSecurityConfig\s*=\s*["']([^"']+)["']/i.exec(content);
    if (nscMatch) {
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, nscMatch.index),
        key: 'network_security_config_ref',
        value: nscMatch[1],
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: nscMatch[0],
      });
    }

    // Exported components with intent-filter
    const componentRegex = /<(activity|service|receiver)\b([\s\S]*?)>/gi;
    let compMatch: RegExpExecArray | null;
    while ((compMatch = componentRegex.exec(content)) !== null) {
      const attrs = compMatch[2];
      const nameMatch = /android:name\s*=\s*["']([^"']+)["']/i.exec(attrs);
      const exportedMatch = /android:exported\s*=\s*["'](true|false)["']/i.exec(attrs);
      if (exportedMatch && exportedMatch[1].toLowerCase() === 'true') {
        const compName = nameMatch ? nameMatch[1] : compMatch[1];
        makeItem({
          category: 'manifest',
          filePath: manifest.path,
          lineNumber: findLineNumber(content, compMatch.index),
          key: 'exported_component',
          value: `${compMatch[1]}:${compName}`,
          sourceType: 'direct_config',
          confidence: 'MEDIUM',
          context: `android:exported="true" on ${compMatch[1]} (${compName})`,
        });
      }
    }
  }

  // Network security config XML files
  const nscFiles = files.filter((f) => f.path.toLowerCase().includes('network_security_config'));
  for (const nsc of nscFiles) {
    const clearMatch = /cleartextTrafficPermitted\s*=\s*["'](true|false)["']/i.exec(nsc.content);
    if (clearMatch) {
      makeItem({
        category: 'security',
        filePath: nsc.path,
        lineNumber: findLineNumber(nsc.content, clearMatch.index),
        key: 'nsc_cleartext_permitted',
        value: clearMatch[1].toLowerCase(),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: clearMatch[0],
      });
    }
  }

  // Gradle build files
  const gradleFiles = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith('build.gradle') || lower.endsWith('build.gradle.kts');
  });

  if (gradleFiles.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'android_gradle_missing',
      value: 'No build.gradle or build.gradle.kts file found',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Required to verify targetSdkVersion, minSdkVersion, and third-party dependencies.',
    });
  }

  for (const gradle of gradleFiles) {
    const content = gradle.content;

    const targetMatch = /targetSdk(?:Version)?\s*[= (]\s*(\d{2})/i.exec(content);
    if (targetMatch) {
      makeItem({
        category: 'manifest',
        filePath: gradle.path,
        lineNumber: findLineNumber(content, targetMatch.index),
        key: 'target_sdk_version',
        value: targetMatch[1],
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: targetMatch[0].trim(),
      });
    }

    const minMatch = /minSdk(?:Version)?\s*[= (]\s*(\d{2})/i.exec(content);
    if (minMatch) {
      makeItem({
        category: 'manifest',
        filePath: gradle.path,
        lineNumber: findLineNumber(content, minMatch.index),
        key: 'min_sdk_version',
        value: minMatch[1],
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: minMatch[0].trim(),
      });
    }

    for (const sdk of KNOWN_ANDROID_SDKS) {
      const m = sdk.pattern.exec(content);
      if (m) {
        makeItem({
          category: 'sdk_dependency',
          filePath: gradle.path,
          lineNumber: findLineNumber(content, m.index),
          key: `sdk_${sdk.category}`,
          value: sdk.label,
          sourceType: 'detected_dependency',
          confidence: 'HIGH',
          context: m[0],
        });
      }
    }
  }

  // Kotlin / Java source-code indicators (WebView & account deletion clues)
  const sourceFiles = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith('.kt') || lower.endsWith('.java');
  });

  for (const src of sourceFiles) {
    const jsMatch = /javaScriptEnabled\s*=\s*true|setJavaScriptEnabled\s*\(\s*true\s*\)/i.exec(src.content);
    if (jsMatch) {
      makeItem({
        category: 'security',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, jsMatch.index),
        key: 'webview_js_enabled',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
        context: jsMatch[0],
      });
    }

    const fileAccessMatch = /allowFileAccess\s*=\s*true|setAllowFileAccess\s*\(\s*true\s*\)/i.exec(src.content);
    if (fileAccessMatch) {
      makeItem({
        category: 'security',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, fileAccessMatch.index),
        key: 'webview_file_access',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
        context: fileAccessMatch[0],
      });
    }

    const httpMatch = /["']http:\/\/(?!localhost|127\.0\.0\.1|10\.0\.2\.2)[^"']+["']/i.exec(src.content);
    if (httpMatch) {
      makeItem({
        category: 'security',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, httpMatch.index),
        key: 'cleartext_url_literal',
        value: httpMatch[0].slice(1, -1).slice(0, 90),
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
        context: 'Non-HTTPS URL literal detected in source code.',
      });
    }
  }

  return evidence;
}
