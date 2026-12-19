import crypto from 'node:crypto';
import type { EvidenceItem, SourceFileRecord } from '../../shared/types.ts';

function findLineNumber(content: string, index: number): number {
  if (index < 0) return 1;
  return content.slice(0, index).split('\n').length;
}

const KNOWN_IOS_SDKS: Array<{ pattern: RegExp; label: string; category: string }> = [
  { pattern: /FirebaseAnalytics|Firebase\/Analytics/i, label: 'Firebase Analytics', category: 'analytics' },
  { pattern: /FirebaseCrashlytics|Firebase\/Crashlytics/i, label: 'Firebase Crashlytics', category: 'crash_reporting' },
  { pattern: /Google-Mobile-Ads-SDK|GoogleMobileAds/i, label: 'Google Mobile Ads (AdMob)', category: 'advertising' },
  { pattern: /FBSDKCoreKit|facebook-ios-sdk/i, label: 'Meta / Facebook iOS SDK', category: 'tracking_social' },
  { pattern: /AppsFlyerFramework|AppsFlyerLib/i, label: 'AppsFlyer Attribution SDK', category: 'tracking_attribution' },
  { pattern: /Adjust\b|AdjustSdk/i, label: 'Adjust Attribution SDK', category: 'tracking_attribution' },
  { pattern: /Sentry\b|sentry-cocoa/i, label: 'Sentry Cocoa SDK', category: 'crash_reporting' },
  { pattern: /Stripe\b|StripePaymentSheet/i, label: 'Stripe iOS SDK', category: 'payments' },
];

const USAGE_DESCRIPTION_KEYS = [
  'NSCameraUsageDescription',
  'NSMicrophoneUsageDescription',
  'NSLocationWhenInUseUsageDescription',
  'NSLocationAlwaysAndWhenInUseUsageDescription',
  'NSPhotoLibraryUsageDescription',
  'NSContactsUsageDescription',
  'NSUserTrackingUsageDescription',
];

function extractPlistStringValue(content: string, key: string): { value: string; lineNumber: number } | null {
  const re = new RegExp(`<key>\\s*${key}\\s*<\\/key>\\s*<string>([\\s\\S]*?)<\\/string>`, 'i');
  const m = re.exec(content);
  if (!m) return null;
  return { value: m[1].trim(), lineNumber: findLineNumber(content, m.index) };
}

function extractPlistBoolValue(content: string, key: string): { value: boolean; lineNumber: number } | null {
  const re = new RegExp(`<key>\\s*${key}\\s*<\\/key>\\s*<(true|false)\\s*\\/>`, 'i');
  const m = re.exec(content);
  if (!m) return null;
  return { value: m[1].toLowerCase() === 'true', lineNumber: findLineNumber(content, m.index) };
}

export function analyzeIosSources(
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
      id: `ev-ios-${crypto.randomBytes(4).toString('hex')}`,
      applicationId,
      submissionId,
      platform: 'ios',
      collectedAt,
      ...item,
    });
  };

  const infoPlists = files.filter((f) => f.path.toLowerCase().endsWith('info.plist'));
  if (infoPlists.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'ios_info_plist_missing',
      value: 'Info.plist not found in submitted archive',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Required to verify NSUsageDescription purpose strings and App Transport Security settings.',
    });
  }

  for (const plist of infoPlists) {
    const content = plist.content;

    for (const key of USAGE_DESCRIPTION_KEYS) {
      const found = extractPlistStringValue(content, key);
      if (found) {
        makeItem({
          category: 'permissions',
          filePath: plist.path,
          lineNumber: found.lineNumber,
          key,
          value: found.value || '(empty purpose string)',
          sourceType: 'direct_config',
          confidence: 'HIGH',
          context: `<key>${key}</key>`,
        });
      }
    }

    const atsArbitrary = extractPlistBoolValue(content, 'NSAllowsArbitraryLoads');
    if (atsArbitrary) {
      makeItem({
        category: 'security',
        filePath: plist.path,
        lineNumber: atsArbitrary.lineNumber,
        key: 'ns_allows_arbitrary_loads',
        value: String(atsArbitrary.value),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: 'NSAppTransportSecurity / NSAllowsArbitraryLoads',
      });
    }
  }

  // Privacy manifest (PrivacyInfo.xcprivacy)
  const privacyManifests = files.filter((f) => f.path.toLowerCase().endsWith('privacyinfo.xcprivacy'));
  if (privacyManifests.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'ios_privacy_manifest_missing',
      value: 'PrivacyInfo.xcprivacy not found',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Static check could not find PrivacyInfo.xcprivacy. Note: Required Reason APIs and tracking declarations cannot be confirmed.',
    });
  } else {
    for (const pm of privacyManifests) {
      makeItem({
        category: 'privacy_manifest',
        filePath: pm.path,
        lineNumber: 1,
        key: 'privacy_manifest_present',
        value: 'present',
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: 'PrivacyInfo.xcprivacy located in project archive.',
      });

      const trackingFlag = extractPlistBoolValue(pm.content, 'NSPrivacyTracking');
      if (trackingFlag) {
        makeItem({
          category: 'privacy_manifest',
          filePath: pm.path,
          lineNumber: trackingFlag.lineNumber,
          key: 'ns_privacy_tracking',
          value: String(trackingFlag.value),
          sourceType: 'direct_config',
          confidence: 'HIGH',
        });
      }

      const apiMatches = pm.content.match(/NSPrivacyAccessedAPICategory\w+/g);
      if (apiMatches && apiMatches.length > 0) {
        makeItem({
          category: 'privacy_manifest',
          filePath: pm.path,
          lineNumber: 1,
          key: 'required_reason_apis_declared',
          value: Array.from(new Set(apiMatches)).join(', '),
          sourceType: 'direct_config',
          confidence: 'HIGH',
        });
      }
    }
  }

  // Entitlements
  const entitlementFiles = files.filter((f) => f.path.toLowerCase().endsWith('.entitlements'));
  for (const ent of entitlementFiles) {
    if (/com\.apple\.developer\.associated-domains/i.test(ent.content)) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, ent.content.search(/associated-domains/i)),
        key: 'entitlement_associated_domains',
        value: 'configured',
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }
    if (/aps-environment/i.test(ent.content)) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, ent.content.search(/aps-environment/i)),
        key: 'entitlement_push_notifications',
        value: 'configured',
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }
    if (/com\.apple\.developer\.applesignin/i.test(ent.content)) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, ent.content.search(/applesignin/i)),
        key: 'entitlement_sign_in_with_apple',
        value: 'configured',
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }
  }

  // Dependencies (Podfile / Package.swift)
  const depFiles = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith('podfile') || lower.endsWith('package.swift');
  });

  for (const dep of depFiles) {
    for (const sdk of KNOWN_IOS_SDKS) {
      const m = sdk.pattern.exec(dep.content);
      if (m) {
        makeItem({
          category: 'sdk_dependency',
          filePath: dep.path,
          lineNumber: findLineNumber(dep.content, m.index),
          key: `sdk_${sdk.category}`,
          value: sdk.label,
          sourceType: 'detected_dependency',
          confidence: 'HIGH',
          context: m[0],
        });
      }
    }
  }

  // Swift / Objective-C indicators
  const swiftFiles = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith('.swift') || lower.endsWith('.m') || lower.endsWith('.mm');
  });

  for (const src of swiftFiles) {
    if (/ATTrackingManager\.requestTrackingAuthorization/i.test(src.content)) {
      makeItem({
        category: 'privacy_manifest',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, src.content.search(/ATTrackingManager/i)),
        key: 'att_request_found',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'HIGH',
        context: 'ATTrackingManager.requestTrackingAuthorization call indicator detected.',
      });
    }
    if (/AVCaptureDevice|UIImagePickerController/i.test(src.content)) {
      makeItem({
        category: 'permissions',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, src.content.search(/AVCaptureDevice|UIImagePickerController/i)),
        key: 'camera_api_usage',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
      });
    }
    if (/CLLocationManager/i.test(src.content)) {
      makeItem({
        category: 'permissions',
        filePath: src.path,
        lineNumber: findLineNumber(src.content, src.content.search(/CLLocationManager/i)),
        key: 'location_api_usage',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
      });
    }
  }

  return evidence;
}
