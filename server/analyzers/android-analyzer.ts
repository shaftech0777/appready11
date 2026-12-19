import crypto from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { EvidenceItem, SourceFileRecord } from '../../shared/types.ts';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  allowBooleanAttributes: true,
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
});

function findLineNumber(content: string, needle: string): number {
  const idx = content.indexOf(needle);
  if (idx < 0) return 1;
  return content.slice(0, idx).split('\n').length;
}

function findLineNumberRegex(content: string, index: number): number {
  if (index < 0) return 1;
  return content.slice(0, index).split('\n').length;
}

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

const KNOWN_ANDROID_SDKS: Array<{ pattern: RegExp; label: string; category: string }> = [
  { pattern: /com\.google\.firebase:firebase-analytics|firebase-analytics/i, label: 'Firebase Analytics', category: 'analytics' },
  { pattern: /com\.google\.firebase:firebase-crashlytics|firebase-crashlytics/i, label: 'Firebase Crashlytics', category: 'crash_reporting' },
  { pattern: /com\.google\.android\.gms:play-services-ads|play-services-ads/i, label: 'Google Mobile Ads (AdMob)', category: 'advertising' },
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
    const isValidXml = XMLValidator.validate(content) === true;

    if (!isValidXml) {
      makeItem({
        category: 'missing_file',
        filePath: manifest.path,
        lineNumber: 1,
        key: 'android_manifest_malformed',
        value: 'AndroidManifest.xml could not be parsed as valid XML',
        sourceType: 'missing_information',
        confidence: 'HIGH',
        context: 'Malformed XML prevents reliable static verification of manifest attributes.',
      });
      continue;
    }

    const parsed = xmlParser.parse(content) as { manifest?: Record<string, unknown> };
    const root = parsed.manifest ?? {};

    // Structured permissions extraction
    for (const permNode of toArray(root['uses-permission'] as Record<string, unknown> | Array<Record<string, unknown>>)) {
      const perm = String(permNode['@_android:name'] || '');
      if (!perm) continue;
      makeItem({
        category: 'permissions',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, perm),
        key: SENSITIVE_PERMISSIONS.has(perm) ? 'sensitive_permission' : 'permission',
        value: perm,
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: `<uses-permission android:name="${perm}" />`,
      });
    }

    const appNode = (root.application ?? {}) as Record<string, unknown>;
    if (appNode['@_android:debuggable'] !== undefined) {
      const val = String(appNode['@_android:debuggable']).toLowerCase();
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, 'android:debuggable'),
        key: 'android_debuggable',
        value: val,
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: `android:debuggable="${val}" (Note: manifest alone does not verify final Gradle release build merge.)`,
      });
    }

    if (appNode['@_android:usesCleartextTraffic'] !== undefined) {
      const val = String(appNode['@_android:usesCleartextTraffic']).toLowerCase();
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, 'android:usesCleartextTraffic'),
        key: 'uses_cleartext_traffic',
        value: val,
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: `android:usesCleartextTraffic="${val}"`,
      });
    }

    if (appNode['@_android:allowBackup'] !== undefined) {
      const val = String(appNode['@_android:allowBackup']).toLowerCase();
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, 'android:allowBackup'),
        key: 'allow_backup',
        value: val,
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: `android:allowBackup="${val}"`,
      });
    }

    if (appNode['@_android:networkSecurityConfig']) {
      const ref = String(appNode['@_android:networkSecurityConfig']);
      makeItem({
        category: 'security',
        filePath: manifest.path,
        lineNumber: findLineNumber(content, 'android:networkSecurityConfig'),
        key: 'network_security_config_ref',
        value: ref,
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }

    // Exported components
    for (const tag of ['activity', 'service', 'receiver'] as const) {
      for (const comp of toArray(appNode[tag] as Record<string, unknown> | Array<Record<string, unknown>>)) {
        const exported = String(comp['@_android:exported'] || '').toLowerCase();
        if (exported === 'true') {
          const compName = String(comp['@_android:name'] || tag);
          makeItem({
            category: 'manifest',
            filePath: manifest.path,
            lineNumber: findLineNumber(content, compName),
            key: 'exported_component',
            value: `${tag}:${compName}`,
            sourceType: 'direct_config',
            confidence: 'HIGH',
            context: `android:exported="true" on ${tag} (${compName})`,
          });
        }
      }
    }
  }

  // Structured network_security_config.xml parsing
  const nscFiles = files.filter((f) => f.path.toLowerCase().includes('network_security_config') && f.path.toLowerCase().endsWith('.xml'));
  for (const nsc of nscFiles) {
    if (XMLValidator.validate(nsc.content) === true) {
      const parsed = xmlParser.parse(nsc.content) as {
        'network-security-config'?: { 'base-config'?: Record<string, unknown> };
      };
      const baseCfg = parsed['network-security-config']?.['base-config'];
      if (baseCfg?.['@_cleartextTrafficPermitted'] !== undefined) {
        const val = String(baseCfg['@_cleartextTrafficPermitted']).toLowerCase();
        makeItem({
          category: 'security',
          filePath: nsc.path,
          lineNumber: findLineNumber(nsc.content, 'cleartextTrafficPermitted'),
          key: 'nsc_cleartext_permitted',
          value: val,
          sourceType: 'direct_config',
          confidence: 'HIGH',
          context: `base-config cleartextTrafficPermitted="${val}"`,
        });
      }
    }
  }

  // Gradle build files + Gradle version catalog (libs.versions.toml)
  const gradleFiles = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return (
      lower.endsWith('build.gradle') ||
      lower.endsWith('build.gradle.kts') ||
      lower.endsWith('libs.versions.toml')
    );
  });

  if (gradleFiles.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'android_gradle_missing',
      value: 'No build.gradle, build.gradle.kts, or libs.versions.toml found',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Required to verify targetSdkVersion, minSdkVersion, and third-party dependencies.',
    });
  }

  for (const gradle of gradleFiles) {
    const content = gradle.content;

    const targetMatch = /targetSdk(?:Version)?\s*[= (]\s*["']?(\d{2})["']?/i.exec(content);
    if (targetMatch) {
      makeItem({
        category: 'manifest',
        filePath: gradle.path,
        lineNumber: findLineNumberRegex(content, targetMatch.index),
        key: 'target_sdk_version',
        value: targetMatch[1],
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: targetMatch[0].trim(),
      });
    }

    const minMatch = /minSdk(?:Version)?\s*[= (]\s*["']?(\d{2})["']?/i.exec(content);
    if (minMatch) {
      makeItem({
        category: 'manifest',
        filePath: gradle.path,
        lineNumber: findLineNumberRegex(content, minMatch.index),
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
          lineNumber: findLineNumberRegex(content, m.index),
          key: `sdk_${sdk.category}`,
          value: sdk.label,
          sourceType: 'detected_dependency',
          confidence: 'HIGH',
          context: m[0],
        });
      }
    }
  }

  // Kotlin / Java source-code indicators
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
        lineNumber: findLineNumberRegex(src.content, jsMatch.index),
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
        lineNumber: findLineNumberRegex(src.content, fileAccessMatch.index),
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
        lineNumber: findLineNumberRegex(src.content, httpMatch.index),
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
