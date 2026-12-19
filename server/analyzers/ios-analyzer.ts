import crypto from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { EvidenceItem, SourceFileRecord } from '../../shared/types.ts';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  preserveOrder: true,
  parseTagValue: false,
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

function isBinaryPlist(content: string): boolean {
  return content.startsWith('bplist00') || content.startsWith('bplist');
}

type OrderedNode = Record<string, unknown>;

function nodeTagName(node: OrderedNode): string | null {
  for (const key of Object.keys(node)) {
    if (key !== ':@') return key;
  }
  return null;
}

function nodeText(node: OrderedNode, tag: string): string {
  const children = node[tag];
  if (!Array.isArray(children)) return '';
  for (const c of children as OrderedNode[]) {
    if (typeof c['#text'] === 'string') return c['#text'].trim();
  }
  return '';
}

function parsePlistDict(dictChildren: OrderedNode[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < dictChildren.length; i++) {
    const entry = dictChildren[i];
    if (nodeTagName(entry) !== 'key') continue;
    const keyName = nodeText(entry, 'key');
    const valNode = dictChildren[i + 1];
    if (!valNode) break;
    const valTag = nodeTagName(valNode);
    if (valTag === 'string') {
      out[keyName] = nodeText(valNode, 'string');
    } else if (valTag === 'true') {
      out[keyName] = true;
    } else if (valTag === 'false') {
      out[keyName] = false;
    } else if (valTag === 'dict' && Array.isArray(valNode.dict)) {
      out[keyName] = parsePlistDict(valNode.dict as OrderedNode[]);
    } else if (valTag === 'array' && Array.isArray(valNode.array)) {
      out[keyName] = (valNode.array as OrderedNode[]).map((el) => {
        const elTag = nodeTagName(el);
        if (elTag === 'string') return nodeText(el, 'string');
        if (elTag === 'dict' && Array.isArray(el.dict)) return parsePlistDict(el.dict as OrderedNode[]);
        return null;
      }).filter((x) => x !== null);
    }
  }
  return out;
}

function parseXmlPlist(content: string): { ok: true; data: Record<string, unknown> } | { ok: false; reason: 'binary' | 'malformed' } {
  if (isBinaryPlist(content)) return { ok: false, reason: 'binary' };
  if (XMLValidator.validate(content) !== true) return { ok: false, reason: 'malformed' };
  const parsed = xmlParser.parse(content) as OrderedNode[];
  const plistNode = parsed.find((n) => nodeTagName(n) === 'plist');
  if (!plistNode || !Array.isArray(plistNode.plist)) return { ok: false, reason: 'malformed' };
  const dictNode = (plistNode.plist as OrderedNode[]).find((n) => nodeTagName(n) === 'dict');
  if (!dictNode || !Array.isArray(dictNode.dict)) return { ok: false, reason: 'malformed' };
  return { ok: true, data: parsePlistDict(dictNode.dict as OrderedNode[]) };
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
    const parsed = parseXmlPlist(plist.content);
    if (!parsed.ok) {
      makeItem({
        category: 'missing_file',
        filePath: plist.path,
        lineNumber: 1,
        key: parsed.reason === 'binary' ? 'ios_binary_plist_unsupported' : 'ios_info_plist_malformed',
        value:
          parsed.reason === 'binary'
            ? 'Binary plist (bplist00) format is unsupported for static XML inspection'
            : 'Info.plist could not be parsed as valid XML plist',
        sourceType: 'missing_information',
        confidence: 'HIGH',
        context:
          parsed.reason === 'binary'
            ? 'Convert binary Info.plist to XML with plutil before uploading.'
            : 'Malformed plist XML prevents reliable static verification.',
      });
      continue;
    }

    for (const key of USAGE_DESCRIPTION_KEYS) {
      if (key in parsed.data) {
        const strVal = String(parsed.data[key] ?? '').trim();
        makeItem({
          category: 'permissions',
          filePath: plist.path,
          lineNumber: findLineNumber(plist.content, key),
          key,
          value: strVal || '(empty purpose string)',
          sourceType: 'direct_config',
          confidence: 'HIGH',
          context: `<key>${key}</key>`,
        });
      }
    }

    const atsDict = parsed.data.NSAppTransportSecurity as Record<string, unknown> | undefined;
    if (atsDict && typeof atsDict.NSAllowsArbitraryLoads === 'boolean') {
      makeItem({
        category: 'security',
        filePath: plist.path,
        lineNumber: findLineNumber(plist.content, 'NSAllowsArbitraryLoads'),
        key: 'ns_allows_arbitrary_loads',
        value: String(atsDict.NSAllowsArbitraryLoads),
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: 'NSAppTransportSecurity / NSAllowsArbitraryLoads',
      });
    }
  }

  // PrivacyInfo.xcprivacy structured parsing
  const privacyManifests = files.filter((f) => f.path.toLowerCase().endsWith('privacyinfo.xcprivacy'));
  if (privacyManifests.length === 0) {
    makeItem({
      category: 'missing_file',
      key: 'ios_privacy_manifest_missing',
      value: 'PrivacyInfo.xcprivacy not found',
      sourceType: 'missing_information',
      confidence: 'HIGH',
      context: 'Static check could not find PrivacyInfo.xcprivacy. Note: presence/absence alone does not prove violation without checking Required Reason APIs.',
    });
  } else {
    for (const pm of privacyManifests) {
      const parsed = parseXmlPlist(pm.content);
      if (!parsed.ok) {
        makeItem({
          category: 'missing_file',
          filePath: pm.path,
          lineNumber: 1,
          key: parsed.reason === 'binary' ? 'ios_binary_plist_unsupported' : 'ios_privacy_manifest_malformed',
          value:
            parsed.reason === 'binary'
              ? 'PrivacyInfo.xcprivacy uses unsupported binary plist format'
              : 'PrivacyInfo.xcprivacy could not be parsed as valid XML plist',
          sourceType: 'missing_information',
          confidence: 'HIGH',
        });
        continue;
      }

      makeItem({
        category: 'privacy_manifest',
        filePath: pm.path,
        lineNumber: 1,
        key: 'privacy_manifest_present',
        value: 'present',
        sourceType: 'direct_config',
        confidence: 'HIGH',
        context: 'PrivacyInfo.xcprivacy located and parsed as XML plist.',
      });

      if (typeof parsed.data.NSPrivacyTracking === 'boolean') {
        makeItem({
          category: 'privacy_manifest',
          filePath: pm.path,
          lineNumber: findLineNumber(pm.content, 'NSPrivacyTracking'),
          key: 'ns_privacy_tracking',
          value: String(parsed.data.NSPrivacyTracking),
          sourceType: 'direct_config',
          confidence: 'HIGH',
        });
      }

      if (Array.isArray(parsed.data.NSPrivacyTrackingDomains) && parsed.data.NSPrivacyTrackingDomains.length > 0) {
        makeItem({
          category: 'privacy_manifest',
          filePath: pm.path,
          lineNumber: findLineNumber(pm.content, 'NSPrivacyTrackingDomains'),
          key: 'ns_privacy_tracking_domains',
          value: parsed.data.NSPrivacyTrackingDomains.join(', '),
          sourceType: 'direct_config',
          confidence: 'HIGH',
        });
      }

      if (Array.isArray(parsed.data.NSPrivacyAccessedAPITypes)) {
        const apiNames = parsed.data.NSPrivacyAccessedAPITypes
          .map((item) =>
            item && typeof item === 'object'
              ? String((item as Record<string, unknown>).NSPrivacyAccessedAPIType || '')
              : '',
          )
          .filter(Boolean);
        if (apiNames.length > 0) {
          makeItem({
            category: 'privacy_manifest',
            filePath: pm.path,
            lineNumber: findLineNumber(pm.content, 'NSPrivacyAccessedAPITypes'),
            key: 'required_reason_apis_declared',
            value: Array.from(new Set(apiNames)).join(', '),
            sourceType: 'direct_config',
            confidence: 'HIGH',
          });
        }
      }
    }
  }

  // Entitlements structured parsing
  const entitlementFiles = files.filter((f) => f.path.toLowerCase().endsWith('.entitlements'));
  for (const ent of entitlementFiles) {
    const parsed = parseXmlPlist(ent.content);
    if (!parsed.ok) continue;
    if ('com.apple.developer.associated-domains' in parsed.data) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, 'associated-domains'),
        key: 'entitlement_associated_domains',
        value: 'configured',
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }
    if ('aps-environment' in parsed.data) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, 'aps-environment'),
        key: 'entitlement_push_notifications',
        value: String(parsed.data['aps-environment']),
        sourceType: 'direct_config',
        confidence: 'HIGH',
      });
    }
    if ('com.apple.developer.applesignin' in parsed.data) {
      makeItem({
        category: 'entitlements',
        filePath: ent.path,
        lineNumber: findLineNumber(ent.content, 'applesignin'),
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
          lineNumber: findLineNumberRegex(dep.content, m.index),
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
        lineNumber: findLineNumberRegex(src.content, src.content.search(/ATTrackingManager/i)),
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
        lineNumber: findLineNumberRegex(src.content, src.content.search(/AVCaptureDevice|UIImagePickerController/i)),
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
        lineNumber: findLineNumberRegex(src.content, src.content.search(/CLLocationManager/i)),
        key: 'location_api_usage',
        value: 'true',
        sourceType: 'inferred_indicator',
        confidence: 'MEDIUM',
      });
    }
  }

  return evidence;
}
