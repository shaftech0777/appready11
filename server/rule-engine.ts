import crypto from 'node:crypto';
import { POLICY_BY_ID } from '../shared/policies.ts';
import type {
  AssessmentFinding,
  ComplianceRuleMetadata,
  ComplianceStatus,
  ConfidenceLevel,
  EvidenceItem,
  QuestionnaireAnswers,
  RiskLevel,
  RiskSummary,
  SeverityLevel,
  TargetPlatform,
} from '../shared/types.ts';

export const RULE_ENGINE_VERSION = '1.2.0';

interface RuleContext {
  applicationId: string;
  targetPlatform: TargetPlatform;
  answers: QuestionnaireAnswers;
  evidence: EvidenceItem[];
  hasSourceCode: boolean;
}

interface RuleEvaluationResult {
  status: ComplianceStatus;
  severity?: SeverityLevel;
  confidence: ConfidenceLevel;
  reason: string;
  matchedEvidence: EvidenceItem[];
}

interface DeterministicRule extends ComplianceRuleMetadata {
  evaluate: (ctx: RuleContext) => RuleEvaluationResult;
}

function toLocations(items: EvidenceItem[]): AssessmentFinding['evidenceLocations'] {
  return items.slice(0, 6).map((item) => ({
    filePath: item.filePath,
    lineNumber: item.lineNumber,
    label: `${item.key}: ${item.value}`,
    sourceType: item.sourceType,
  }));
}

function isPlatformActive(rulePlatform: ComplianceRuleMetadata['platform'], target: TargetPlatform): boolean {
  if (rulePlatform === 'cross_platform') return true;
  return target === 'both' || target === rulePlatform;
}

export const COMPLIANCE_RULES: DeterministicRule[] = [
  // CROSS-PLATFORM RULES
  {
    id: 'XP-PRIVACY-POLICY-001',
    version: '1.0.0',
    name: 'Privacy Policy Accessibility',
    platform: 'cross_platform',
    category: 'Privacy & Data',
    description: 'Verifies that apps have a publicly accessible privacy policy linked both in the store listing and inside the app.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-user-data-privacy',
    remediationGuidance: 'Host a clear privacy policy covering collected data types, third-party sharing, and retention. Link it in both store metadata and inside the app settings menu.',
    requiredEvidenceNote: 'Questionnaire declaration for privacy policy placement.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const answer = String(ctx.answers.has_privacy_policy_url || '');
      if (!answer) {
        return {
          status: 'NEEDS_REVIEW',
          confidence: 'LOW',
          reason: 'Privacy policy availability has not been declared in the compliance questionnaire.',
          matchedEvidence: [],
        };
      }
      if (answer === 'both_store_and_app') {
        return {
          status: 'PASS',
          severity: 'INFORMATIONAL',
          confidence: 'MEDIUM',
          reason: 'Developer declared the privacy policy is linked in both the store listing and inside the app. Verify the live URL responds with HTTP 200 before submission.',
          matchedEvidence: [],
        };
      }
      if (answer === 'store_only') {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason: 'Privacy policy is only declared in the store listing. Both Google Play and Apple recommend making the policy accessible inside the app UI as well.',
          matchedEvidence: [],
        };
      }
      return {
        status: 'FAIL',
        severity: 'HIGH',
        confidence: 'HIGH',
        reason: 'No active privacy policy is linked yet, which blocks readiness for both Google Play and Apple App Store submissions.',
        matchedEvidence: [],
      };
    },
  },
  {
    id: 'XP-ACCOUNT-DELETION-001',
    version: '1.0.0',
    name: 'In-App Account Deletion Flow',
    platform: 'cross_platform',
    category: 'Accounts & Access',
    description: 'Checks whether apps that support account creation allow users to initiate account deletion from inside the app.',
    defaultSeverity: 'CRITICAL',
    policyReferenceId: 'gp-account-deletion',
    remediationGuidance: 'Implement a discoverable in-app option to delete the user account and associated data, plus a web deletion request URL for Google Play Console declarations.',
    requiredEvidenceNote: 'Questionnaire answers for user accounts and account deletion.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const hasAccounts = String(ctx.answers.has_user_accounts || '');
      if (!hasAccounts) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'Account creation status was not provided in the questionnaire.',
          matchedEvidence: [],
        };
      }
      if (hasAccounts === 'no') {
        return {
          status: 'NOT_APPLICABLE',
          severity: 'INFORMATIONAL',
          confidence: 'HIGH',
          reason: 'Developer declared that the app does not offer user account creation.',
          matchedEvidence: [],
        };
      }
      const deletion = String(ctx.answers.supports_account_deletion || '');
      if (deletion === 'in_app_and_web') {
        return {
          status: 'PASS',
          severity: 'INFORMATIONAL',
          confidence: 'HIGH',
          reason: 'Developer declared both in-app and web-based account deletion flows are available.',
          matchedEvidence: [],
        };
      }
      if (deletion === 'in_app_only') {
        return {
          status: ctx.targetPlatform === 'ios' ? 'PASS' : 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason:
            ctx.targetPlatform === 'ios'
              ? 'In-app account deletion is declared for iOS.'
              : 'In-app deletion is declared, but Google Play also expects a web-accessible deletion link in Play Console.',
          matchedEvidence: [],
        };
      }
      if (!deletion) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'LOW',
          reason: 'App supports user accounts, but the account deletion method was not specified.',
          matchedEvidence: [],
        };
      }
      return {
        status: 'FAIL',
        severity: 'CRITICAL',
        confidence: 'HIGH',
        reason: `Account creation is enabled, but deletion is declared as "${deletion.replace(/_/g, ' ')}" rather than an in-app deletion flow.`,
        matchedEvidence: [],
      };
    },
  },
  {
    id: 'XP-SDK-DISCLOSURE-001',
    version: '1.0.0',
    name: 'Third-Party SDK Data Disclosure',
    platform: 'cross_platform',
    category: 'Privacy & Data',
    description: 'Cross-checks detected analytics, advertising, or attribution SDKs against declared SDK review status.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-user-data-privacy',
    remediationGuidance: 'Audit every analytics, ads, crash reporting, and attribution SDK dependency and mirror their collected data types in Play Data Safety and Apple App Privacy labels.',
    requiredEvidenceNote: 'Gradle, Podfile, Package.swift, pubspec.yaml, or package.json dependencies + questionnaire SDK audit answer.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const sdks = ctx.evidence.filter((e) => e.category === 'sdk_dependency');
      const auditAnswer = String(ctx.answers.uses_third_party_sdks || '');
      if (sdks.length === 0 && !auditAnswer) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'No third-party SDK dependencies were detected and the SDK audit question was not answered.',
          matchedEvidence: [],
        };
      }
      if (sdks.length === 0 && auditAnswer === 'yes_documented') {
        return {
          status: 'PASS',
          severity: 'INFORMATIONAL',
          confidence: 'MEDIUM',
          reason: 'No tracked analytics/ad SDKs detected in inspected manifests and developer confirmed SDK disclosures are documented.',
          matchedEvidence: [],
        };
      }
      if (sdks.length > 0 && auditAnswer !== 'yes_documented') {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: `Detected ${sdks.length} third-party SDK indicator(s) (${sdks.map((s) => s.value).slice(0, 3).join(', ')}), and SDK data disclosures are not marked fully documented.`,
          matchedEvidence: sdks,
        };
      }
      if (sdks.length > 0 && auditAnswer === 'yes_documented') {
        return {
          status: 'PASS',
          severity: 'INFORMATIONAL',
          confidence: 'MEDIUM',
          reason: `Detected ${sdks.length} third-party SDK(s); developer declared disclosures are documented. Double-check transitive SDK dependencies before submission.`,
          matchedEvidence: sdks,
        };
      }
      return {
        status: 'NEEDS_REVIEW',
        severity: 'MEDIUM',
        confidence: 'LOW',
        reason: 'SDK audit is incomplete; confirm all bundled libraries are accurately disclosed.',
        matchedEvidence: sdks,
      };
    },
  },
  {
    id: 'XP-UGC-MODERATION-001',
    version: '1.0.0',
    name: 'User-Generated Content Safety Controls',
    platform: 'cross_platform',
    category: 'Content & Safety',
    description: 'Verifies reporting and blocking mechanisms when an app allows user-generated content.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-monetization-ugc-families',
    remediationGuidance: 'Add in-app content reporting, user blocking, and clear moderation terms of use for any social or UGC features.',
    requiredEvidenceNote: 'Questionnaire answers for UGC and moderation controls.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const hasUgc = String(ctx.answers.has_ugc || '');
      if (!hasUgc) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'UGC capability was not declared in the questionnaire.',
          matchedEvidence: [],
        };
      }
      if (hasUgc === 'no') {
        return {
          status: 'NOT_APPLICABLE',
          severity: 'INFORMATIONAL',
          confidence: 'HIGH',
          reason: 'Developer declared the app does not allow user-generated content.',
          matchedEvidence: [],
        };
      }
      const controls = Array.isArray(ctx.answers.ugc_moderation) ? ctx.answers.ugc_moderation : [];
      if (controls.length === 0 || controls.includes('none')) {
        return {
          status: 'FAIL',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'User-generated content is enabled without reporting or blocking safety controls declared.',
          matchedEvidence: [],
        };
      }
      const hasReport = controls.includes('report_button');
      const hasBlock = controls.includes('block_users');
      if (hasReport && hasBlock) {
        return {
          status: 'PASS',
          severity: 'INFORMATIONAL',
          confidence: 'MEDIUM',
          reason: 'Both in-app reporting and user blocking controls are declared for UGC.',
          matchedEvidence: [],
        };
      }
      return {
        status: 'NEEDS_REVIEW',
        severity: 'MEDIUM',
        confidence: 'MEDIUM',
        reason: 'Partial UGC safety controls declared. Both reporting objectionable content and blocking abusive users are strongly expected during store review.',
        matchedEvidence: [],
      };
    },
  },
  {
    id: 'XP-PAYMENTS-001',
    version: '1.0.0',
    name: 'Digital Goods Payment Channel',
    platform: 'cross_platform',
    category: 'Payments & Ads',
    description: 'Flags external checkout declarations for digital goods that may conflict with store billing rules.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'apple-att-payments-ugc',
    remediationGuidance: 'Use official Store In-App Purchase / Google Play Billing APIs for digital goods unless you qualify for a documented regional or category exemption.',
    requiredEvidenceNote: 'Questionnaire monetization answer and detected payment SDKs.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const models = Array.isArray(ctx.answers.monetization_model) ? ctx.answers.monetization_model : [];
      const paymentSdks = ctx.evidence.filter((e) => e.key === 'sdk_payments');
      if (models.length === 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'Monetization model was not specified in the questionnaire.',
          matchedEvidence: paymentSdks,
        };
      }
      if (models.includes('external_digital')) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'MEDIUM',
          reason: 'App declares external checkout for digital goods. Verify applicability of store billing exemptions for your target storefronts and categories.',
          matchedEvidence: paymentSdks,
        };
      }
      if (models.includes('free_no_payments') && paymentSdks.length > 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason: 'App is declared free with no payments, yet payment SDK dependencies were detected in project configuration.',
          matchedEvidence: paymentSdks,
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: 'Declared monetization flow does not indicate unreviewed external digital checkout.',
        matchedEvidence: paymentSdks,
      };
    },
  },
  {
    id: 'XP-CHILDREN-AUDIENCE-001',
    version: '1.0.0',
    name: 'Children Audience & Advertising Safeguards',
    platform: 'cross_platform',
    category: 'Content & Safety',
    description: 'Highlights heightened privacy and ad SDK obligations when targeting children under 13.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-monetization-ugc-families',
    remediationGuidance: 'If children are included in your target audience, remove non-certified ad/tracking SDKs, verify parental gates, and review Families / Kids Category policies.',
    requiredEvidenceNote: 'Questionnaire children audience answer and detected advertising/tracking SDKs.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const targetsKids = String(ctx.answers.targets_children || '');
      if (!targetsKids) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'Target audience age declaration was not answered.',
          matchedEvidence: [],
        };
      }
      if (targetsKids === 'no') {
        return {
          status: 'NOT_APPLICABLE',
          severity: 'INFORMATIONAL',
          confidence: 'HIGH',
          reason: 'Developer declared the app does not target children under 13.',
          matchedEvidence: [],
        };
      }
      const adOrTrack = ctx.evidence.filter(
        (e) =>
          e.key === 'sdk_advertising' ||
          e.key === 'sdk_tracking_attribution' ||
          e.key === 'sdk_tracking_social',
      );
      if (adOrTrack.length > 0 || ctx.answers.contains_ads === 'yes') {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'CRITICAL',
          confidence: 'HIGH',
          reason: 'App targets children and declares ads or includes advertising/attribution SDKs. Manual verification against Families / Kids Category rules is required.',
          matchedEvidence: adOrTrack,
        };
      }
      return {
        status: 'NEEDS_REVIEW',
        severity: 'MEDIUM',
        confidence: 'MEDIUM',
        reason: 'App targets children. Confirm age-gating, neutral age screens, and minimal data collection practices before submission.',
        matchedEvidence: [],
      };
    },
  },

  // ANDROID RULES
  {
    id: 'AND-DEBUGGABLE-001',
    version: '1.0.0',
    name: 'Release Debuggable Flag Disabled',
    platform: 'android',
    category: 'Security',
    description: 'Detects android:debuggable="true" explicitly set in AndroidManifest.xml.',
    defaultSeverity: 'CRITICAL',
    policyReferenceId: 'gp-network-security',
    remediationGuidance: 'Remove android:debuggable="true" from AndroidManifest.xml so Gradle manages debuggable builds automatically and release APKs/AABs remain non-debuggable.',
    requiredEvidenceNote: 'AndroidManifest.xml inspection.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'android_manifest_missing');
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'AndroidManifest.xml was not found in the submitted source archive; debuggable flag could not be verified.',
          matchedEvidence: [missing],
        };
      }
      const flag = ctx.evidence.find((e) => e.key === 'android_debuggable');
      if (flag && flag.value === 'true') {
        return {
          status: 'FAIL',
          severity: 'CRITICAL',
          confidence: 'HIGH',
          reason: 'AndroidManifest.xml explicitly sets android:debuggable="true". Production builds must never be debuggable.',
          matchedEvidence: [flag],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'HIGH',
        reason: 'No explicit android:debuggable="true" attribute was found in the inspected AndroidManifest.xml.',
        matchedEvidence: flag ? [flag] : [],
      };
    },
  },
  {
    id: 'AND-CLEARTEXT-001',
    version: '1.0.0',
    name: 'Encrypted Transport & Cleartext Traffic',
    platform: 'android',
    category: 'Security',
    description: 'Flags android:usesCleartextTraffic="true", permissive network security configs, or non-HTTPS literals.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-network-security',
    remediationGuidance: 'Disable cleartext traffic in production builds (android:usesCleartextTraffic="false") and enforce HTTPS/TLS in network_security_config.xml.',
    requiredEvidenceNote: 'AndroidManifest.xml and network_security_config.xml.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'android_manifest_missing');
      const cleartextFlag = ctx.evidence.find((e) => e.key === 'uses_cleartext_traffic' && e.value === 'true');
      const nscClear = ctx.evidence.find((e) => e.key === 'nsc_cleartext_permitted' && e.value === 'true');
      const httpLiterals = ctx.evidence.filter((e) => e.key === 'cleartext_url_literal');

      if (cleartextFlag || nscClear) {
        return {
          status: 'FAIL',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'Unencrypted HTTP cleartext traffic is explicitly permitted in Android configuration.',
          matchedEvidence: [cleartextFlag, nscClear].filter((x): x is EvidenceItem => Boolean(x)),
        };
      }
      if (httpLiterals.length > 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason: `Detected ${httpLiterals.length} non-HTTPS URL literal(s) in Kotlin/Java source files. Verify they are not used for production API traffic.`,
          matchedEvidence: httpLiterals,
        };
      }
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'AndroidManifest.xml was missing, so cleartext network policy could not be statically confirmed.',
          matchedEvidence: [missing],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'HIGH',
        reason: 'No cleartext traffic exception was found in inspected Android configuration files.',
        matchedEvidence: ctx.evidence.filter((e) => e.key === 'uses_cleartext_traffic'),
      };
    },
  },
  {
    id: 'AND-SENSITIVE-PERMS-001',
    version: '1.0.0',
    name: 'Sensitive Android Permissions Review',
    platform: 'android',
    category: 'Permissions',
    description: 'Identifies sensitive or restricted Android permissions. Presence alone triggers review rather than automatic violation.',
    defaultSeverity: 'MEDIUM',
    policyReferenceId: 'gp-permissions-sensitive',
    remediationGuidance: 'Remove unused permissions. For required sensitive permissions (location, camera, mic, SMS, contacts), provide clear prominent disclosure and complete Play Console declarations.',
    requiredEvidenceNote: 'AndroidManifest.xml <uses-permission> declarations.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'android_manifest_missing');
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'AndroidManifest.xml is missing; declared permissions could not be inspected.',
          matchedEvidence: [missing],
        };
      }
      const sensitive = ctx.evidence.filter((e) => e.key === 'sensitive_permission');
      const hasBgLoc = sensitive.find((e) => e.value.includes('ACCESS_BACKGROUND_LOCATION'));
      if (hasBgLoc && !String(ctx.answers.background_location_justification || '').trim()) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'ACCESS_BACKGROUND_LOCATION is declared in AndroidManifest.xml without a core-feature justification in the questionnaire.',
          matchedEvidence: [hasBgLoc, ...sensitive.filter((e) => e.id !== hasBgLoc.id)],
        };
      }
      if (sensitive.length > 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'HIGH',
          reason: `Detected ${sensitive.length} sensitive permission(s). Permissions alone are not violations, but each requires clear runtime rationale and Play Console declaration.`,
          matchedEvidence: sensitive,
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'HIGH',
        reason: 'No sensitive or restricted Android permissions were detected in inspected manifests.',
        matchedEvidence: [],
      };
    },
  },
  {
    id: 'AND-EXPORTED-COMPONENTS-001',
    version: '1.0.0',
    name: 'Exported Component Surface Area',
    platform: 'android',
    category: 'Security',
    description: 'Reviews activities, services, and receivers marked android:exported="true".',
    defaultSeverity: 'MEDIUM',
    policyReferenceId: 'gp-network-security',
    remediationGuidance: 'Confirm every exported component is strictly intentional and guarded by appropriate permissions; set android:exported="false" for internal-only components.',
    requiredEvidenceNote: 'AndroidManifest.xml component tags.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'android_manifest_missing');
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'AndroidManifest.xml was missing; exported components could not be verified.',
          matchedEvidence: [missing],
        };
      }
      const exported = ctx.evidence.filter((e) => e.key === 'exported_component');
      if (exported.length > 1) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason: `Found ${exported.length} components with android:exported="true". Confirm only launcher or intentionally shared entry points are exported.`,
          matchedEvidence: exported,
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: exported.length === 1
          ? 'Only one exported component was found (typically the main launcher activity).'
          : 'No additional exported components were flagged.',
        matchedEvidence: exported,
      };
    },
  },
  {
    id: 'AND-TARGET-SDK-001',
    version: '1.0.0',
    name: 'Android targetSdk Configuration Presence',
    platform: 'android',
    category: 'Build & Compatibility',
    description: 'Checks whether targetSdkVersion is declared and flags older SDK levels for verification against current Play Console requirements.',
    defaultSeverity: 'MEDIUM',
    policyReferenceId: 'gp-target-api-level',
    remediationGuidance: 'Declare targetSdk in your app module build.gradle(.kts) and verify it meets Google Play’s current active API level requirement inside Play Console.',
    requiredEvidenceNote: 'build.gradle or build.gradle.kts targetSdk declaration.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const targetEv = ctx.evidence.find((e) => e.key === 'target_sdk_version');
      if (!targetEv) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'targetSdk / targetSdkVersion was not detected in submitted Gradle files. Confirm it meets current Google Play Console requirements.',
          matchedEvidence: ctx.evidence.filter((e) => e.key === 'android_gradle_missing'),
        };
      }
      const num = Number(targetEv.value);
      if (Number.isFinite(num) && num < 34) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: `Detected targetSdk ${num}. Older target API levels frequently trigger Google Play submission blocks — verify the active requirement in Play Console.`,
          matchedEvidence: [targetEv],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: `Detected targetSdk ${num}. Always confirm against the active Google Play Console target API deadline.`,
        matchedEvidence: [targetEv],
      };
    },
  },
  {
    id: 'AND-WEBVIEW-001',
    version: '1.0.0',
    name: 'WebView Security Settings Review',
    platform: 'android',
    category: 'Security',
    description: 'Flags WebView configurations enabling JavaScript and local file access together.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'gp-network-security',
    remediationGuidance: 'Keep allowFileAccess disabled unless explicitly needed, restrict loaded URLs to trusted HTTPS origins, and avoid exposing sensitive JS bridges.',
    requiredEvidenceNote: 'Kotlin/Java source files using WebView APIs.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const js = ctx.evidence.filter((e) => e.key === 'webview_js_enabled');
      const fileAcc = ctx.evidence.filter((e) => e.key === 'webview_file_access');
      if (js.length > 0 && fileAcc.length > 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'MEDIUM',
          reason: 'Detected both WebView JavaScript execution and file access enabled. Review carefully for untrusted content exposure.',
          matchedEvidence: [...js, ...fileAcc],
        };
      }
      if (js.length > 0) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'MEDIUM',
          reason: 'WebView JavaScript is enabled. Ensure only trusted HTTPS origins are loaded.',
          matchedEvidence: js,
        };
      }
      if (!ctx.hasSourceCode) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'LOW',
          confidence: 'LOW',
          reason: 'No source code submitted to inspect WebView usage.',
          matchedEvidence: [],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: 'No risky WebView JavaScript + file access indicators detected in inspected Kotlin/Java files.',
        matchedEvidence: [],
      };
    },
  },

  // IOS RULES
  {
    id: 'IOS-PRIVACY-MANIFEST-001',
    version: '1.0.0',
    name: 'iOS Privacy Manifest Presence',
    platform: 'ios',
    category: 'Privacy & Data',
    description: 'Checks whether PrivacyInfo.xcprivacy is included in the project archive.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'apple-app-privacy-manifest',
    remediationGuidance: 'Add PrivacyInfo.xcprivacy declaring any Required Reason APIs, tracking domains, and collected data types. Verify third-party SDKs also ship their privacy manifests.',
    requiredEvidenceNote: 'Presence and contents of PrivacyInfo.xcprivacy.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const present = ctx.evidence.find((e) => e.key === 'privacy_manifest_present');
      if (!present) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'PrivacyInfo.xcprivacy was not found in the submitted archive. Static checks cannot verify Required Reason API or tracking disclosures.',
          matchedEvidence: ctx.evidence.filter((e) => e.key === 'ios_privacy_manifest_missing'),
        };
      }
      const apiDecl = ctx.evidence.find((e) => e.key === 'required_reason_apis_declared');
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: apiDecl
          ? 'PrivacyInfo.xcprivacy is present with Required Reason API declarations. Confirm completeness manually in Xcode before upload.'
          : 'PrivacyInfo.xcprivacy is present. Confirm it lists all applicable Required Reason APIs and tracking flags.',
        matchedEvidence: [present, ...(apiDecl ? [apiDecl] : [])],
      };
    },
  },
  {
    id: 'IOS-ATS-001',
    version: '1.0.0',
    name: 'App Transport Security (ATS) Configuration',
    platform: 'ios',
    category: 'Security',
    description: 'Checks Info.plist for broad NSAllowsArbitraryLoads exceptions disabling ATS encryption checks.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'apple-ats-security',
    remediationGuidance: 'Remove global NSAllowsArbitraryLoads=true and enforce HTTPS/TLS. Use narrow per-domain exceptions only when strictly justified.',
    requiredEvidenceNote: 'Info.plist NSAppTransportSecurity entries.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'ios_info_plist_missing');
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'Info.plist was not found in the submitted archive; ATS settings could not be verified.',
          matchedEvidence: [missing],
        };
      }
      const ats = ctx.evidence.find((e) => e.key === 'ns_allows_arbitrary_loads');
      if (ats && ats.value === 'true') {
        return {
          status: 'FAIL',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'Info.plist sets NSAllowsArbitraryLoads to true, globally weakening App Transport Security.',
          matchedEvidence: [ats],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'HIGH',
        reason: 'No global NSAllowsArbitraryLoads exception was found in Info.plist.',
        matchedEvidence: ats ? [ats] : [],
      };
    },
  },
  {
    id: 'IOS-USAGE-DESCRIPTIONS-001',
    version: '1.0.0',
    name: 'Protected Resource Purpose Strings',
    platform: 'ios',
    category: 'Permissions',
    description: 'Cross-checks camera, location, and microphone API usage or questionnaire declarations against Info.plist NSUsageDescription strings.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'apple-usage-descriptions',
    remediationGuidance: 'Provide specific, user-friendly NS*UsageDescription entries in Info.plist explaining exactly how the app uses each protected resource.',
    requiredEvidenceNote: 'Info.plist NS*UsageDescription keys + Swift/Obj-C usage indicators + questionnaire answers.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const missing = ctx.evidence.find((e) => e.key === 'ios_info_plist_missing');
      if (missing) {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'LOW',
          reason: 'Info.plist was missing; purpose strings could not be inspected.',
          matchedEvidence: [missing],
        };
      }
      const gaps: string[] = [];
      const matched: EvidenceItem[] = [];
      const checkKey = (key: string, label: string) => {
        const found = ctx.evidence.find((e) => e.key === key);
        if (!found) {
          gaps.push(`Missing ${key} (${label})`);
        } else {
          matched.push(found);
          if (found.value === '(empty purpose string)' || found.value.length < 12) {
            gaps.push(`${key} is too short or empty`);
          }
        }
      };

      const camList = Array.isArray(ctx.answers.uses_camera_or_mic) ? ctx.answers.uses_camera_or_mic : [];
      if (camList.includes('camera') || ctx.evidence.some((e) => e.key === 'camera_api_usage')) {
        checkKey('NSCameraUsageDescription', 'camera access');
      }
      if (camList.includes('microphone')) {
        checkKey('NSMicrophoneUsageDescription', 'microphone access');
      }
      if (
        String(ctx.answers.uses_location || '') !== 'none' &&
        (String(ctx.answers.uses_location || '').length > 0 || ctx.evidence.some((e) => e.key === 'location_api_usage'))
      ) {
        checkKey('NSLocationWhenInUseUsageDescription', 'location access');
      }

      if (gaps.length > 0) {
        return {
          status: 'FAIL',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: `Info.plist purpose string issues detected: ${gaps.join('; ')}.`,
          matchedEvidence: matched,
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: 'MEDIUM',
        reason: matched.length > 0
          ? `Found ${matched.length} non-empty NSUsageDescription string(s) matching declared hardware access.`
          : 'No missing required NSUsageDescription strings were identified.',
        matchedEvidence: matched,
      };
    },
  },
  {
    id: 'IOS-ATT-TRACKING-001',
    version: '1.0.0',
    name: 'App Tracking Transparency (ATT) Declaration',
    platform: 'ios',
    category: 'Privacy & Data',
    description: 'Verifies NSUserTrackingUsageDescription when ads or tracking SDKs are declared on iOS.',
    defaultSeverity: 'HIGH',
    policyReferenceId: 'apple-att-payments-ugc',
    remediationGuidance: 'If the app tracks users across apps or websites, add NSUserTrackingUsageDescription to Info.plist and call ATTrackingManager.requestTrackingAuthorization before tracking.',
    requiredEvidenceNote: 'Info.plist tracking usage key, ads questionnaire answer, and Swift ATT call indicators.',
    lastReviewedDate: null,
    evaluate: (ctx) => {
      const hasAds = String(ctx.answers.contains_ads || '') === 'yes';
      const trackingSdks = ctx.evidence.filter(
        (e) => e.key === 'sdk_advertising' || e.key === 'sdk_tracking_attribution' || e.key === 'sdk_tracking_social',
      );
      if (!hasAds && trackingSdks.length === 0) {
        return {
          status: 'NOT_APPLICABLE',
          severity: 'INFORMATIONAL',
          confidence: 'MEDIUM',
          reason: 'No ads or cross-app attribution SDKs were declared or detected for iOS.',
          matchedEvidence: [],
        };
      }
      const attKey = ctx.evidence.find((e) => e.key === 'NSUserTrackingUsageDescription');
      const attCall = ctx.evidence.find((e) => e.key === 'att_request_found');
      const attAnswer = String(ctx.answers.ios_att_prompt || '');

      if (attAnswer === 'no_tracking') {
        return {
          status: 'NEEDS_REVIEW',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          reason: 'Developer declared no cross-app tracking despite ads or tracking SDK indicators. Double-check SDK default tracking settings.',
          matchedEvidence: trackingSdks,
        };
      }
      if (!attKey || attAnswer === 'missing') {
        return {
          status: 'FAIL',
          severity: 'HIGH',
          confidence: 'HIGH',
          reason: 'Advertising or tracking SDK indicators exist on iOS, but NSUserTrackingUsageDescription / ATT consent flow appears missing.',
          matchedEvidence: [...trackingSdks, ...(attKey ? [attKey] : [])],
        };
      }
      return {
        status: 'PASS',
        severity: 'INFORMATIONAL',
        confidence: attCall ? 'HIGH' : 'MEDIUM',
        reason: 'NSUserTrackingUsageDescription is present and ATT prompt usage is declared.',
        matchedEvidence: [attKey, ...(attCall ? [attCall] : []), ...trackingSdks],
      };
    },
  },
];

export function evaluateComplianceRules(ctx: RuleContext): AssessmentFinding[] {
  const evaluatedAt = new Date().toISOString();
  const applicableRules = COMPLIANCE_RULES.filter((rule) =>
    isPlatformActive(rule.platform, ctx.targetPlatform),
  );

  return applicableRules.map((rule) => {
    // Strictly prevent Android evidence from contaminating iOS rules and vice versa
    const scopedEvidence =
      rule.platform === 'cross_platform'
        ? ctx.evidence
        : ctx.evidence.filter((e) => e.platform === rule.platform);

    const result = rule.evaluate({ ...ctx, evidence: scopedEvidence });
    const policy = POLICY_BY_ID[rule.policyReferenceId] ?? POLICY_BY_ID['appready-internal-disclaimer'];
    const findingKind =
      rule.findingKind ??
      (rule.category === 'Security' || rule.category === 'Build & Compatibility'
        ? 'technical_security'
        : result.status === 'NOT_APPLICABLE'
          ? 'informational'
          : 'store_policy');

    return {
      id: `fnd-${rule.id.toLowerCase()}-${crypto.randomBytes(2).toString('hex')}`,
      ruleId: rule.id,
      ruleVersion: rule.version,
      applicationId: ctx.applicationId,
      platform: rule.platform,
      findingKind,
      category: rule.category,
      title: rule.name,
      description: rule.description,
      status: result.status,
      severity: result.severity ?? rule.defaultSeverity,
      confidence: result.confidence,
      reason: result.reason,
      evidenceIds: result.matchedEvidence.map((e) => e.id),
      evidenceLocations: toLocations(result.matchedEvidence),
      policyReference: policy,
      remediationGuidance: rule.remediationGuidance,
      evaluatedAt,
    };
  });
}

/**
 * Transparent deterministic risk classification algorithm.
 * No opaque AI scores — every level is explained by exact finding counts.
 */
export function calculateRiskSummary(
  findings: AssessmentFinding[],
  hasSourceCode: boolean,
): RiskSummary {
  const counts: RiskSummary['counts'] = {
    PASS: 0,
    FAIL: 0,
    NEEDS_REVIEW: 0,
    NOT_APPLICABLE: 0,
  };
  const severityBreakdown: RiskSummary['severityBreakdown'] = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    INFORMATIONAL: 0,
  };

  for (const f of findings) {
    counts[f.status] += 1;
    if (f.status === 'FAIL' || f.status === 'NEEDS_REVIEW') {
      severityBreakdown[f.severity] += 1;
    } else {
      severityBreakdown.INFORMATIONAL += 1;
    }
  }

  const actionableFails = findings.filter((f) => f.status === 'FAIL');
  const criticalFails = actionableFails.filter((f) => f.severity === 'CRITICAL');
  const highFails = actionableFails.filter((f) => f.severity === 'HIGH');
  const needsReviewHigh = findings.filter(
    (f) => f.status === 'NEEDS_REVIEW' && (f.severity === 'CRITICAL' || f.severity === 'HIGH'),
  );

  const applicableTotal = counts.PASS + counts.FAIL + counts.NEEDS_REVIEW;
  const decidedTotal = counts.PASS + counts.FAIL;
  const coveragePercent =
    applicableTotal > 0 ? Math.round((decidedTotal / applicableTotal) * 100) : 0;

  let level: RiskLevel = 'LOW';
  const reasons: string[] = [];

  if (!hasSourceCode && counts.NEEDS_REVIEW >= Math.max(3, counts.PASS)) {
    level = 'INSUFFICIENT_EVIDENCE';
    reasons.push(
      'No source-code archive was inspected, leaving key manifest and configuration checks unresolved.',
    );
  } else if (criticalFails.length > 0) {
    level = 'CRITICAL';
    reasons.push(
      `${criticalFails.length} critical failing rule(s): ${criticalFails.map((f) => f.title).join(', ')}.`,
    );
  } else if (highFails.length >= 2) {
    level = 'HIGH';
    reasons.push(
      `${highFails.length} high-severity failing checks require remediation before store submission.`,
    );
  } else if (highFails.length === 1 || needsReviewHigh.length >= 2) {
    level = 'HIGH';
    if (highFails.length === 1) {
      reasons.push(`1 high-severity failing check: ${highFails[0].title}.`);
    }
    if (needsReviewHigh.length >= 2) {
      reasons.push(`${needsReviewHigh.length} high-priority checks require manual verification.`);
    }
  } else if (counts.FAIL > 0 || counts.NEEDS_REVIEW > 0) {
    level = 'MODERATE';
    if (counts.FAIL > 0) {
      reasons.push(`${counts.FAIL} non-critical check(s) failed deterministic inspection.`);
    }
    if (counts.NEEDS_REVIEW > 0) {
      reasons.push(`${counts.NEEDS_REVIEW} check(s) need developer verification or missing evidence.`);
    }
  } else {
    level = 'LOW';
    reasons.push('All evaluated deterministic checks passed or were not applicable.');
  }

  if (counts.NEEDS_REVIEW > 0 && level !== 'INSUFFICIENT_EVIDENCE') {
    reasons.push(`${counts.NEEDS_REVIEW} item(s) remain marked Needs Review and are not treated as passing.`);
  }

  const readinessLabels: Record<RiskLevel, string> = {
    LOW: 'Ready for Manual Pre-Submission Review',
    MODERATE: 'Minor Items Require Review',
    HIGH: 'Action Required Before Submission',
    CRITICAL: 'Critical Readiness Blockers Found',
    INSUFFICIENT_EVIDENCE: 'More Evidence Needed',
  };

  return {
    level,
    counts,
    severityBreakdown,
    coveragePercent,
    reasons,
    readinessLabel: readinessLabels[level],
    methodologyNote:
      'Deterministic rule classification: CRITICAL if any Critical check fails; HIGH if ≥2 High fails, 1 High fail, or ≥2 High Needs Review; MODERATE if any remaining Fail or Needs Review; INSUFFICIENT_EVIDENCE when source code is absent and unresolved items outweigh passes; LOW otherwise.',
  };
}

export function getPublicRuleInventory(): ComplianceRuleMetadata[] {
  return COMPLIANCE_RULES.map(({ evaluate: _unused, ...meta }) => meta);
}
