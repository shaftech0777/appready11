import type { PolicyReference } from './types.ts';

/**
 * Policy Reference Registry.
 * Strictly avoids inventing official Google or Apple policy IDs, quotes, or effective dates.
 * Only official portal URLs are cited; exact clause versions should be verified directly
 * against Google Play Console Policy Center or Apple Developer documentation.
 */
export const OFFICIAL_POLICY_REFERENCES: PolicyReference[] = [
  {
    id: 'gp-user-data-privacy',
    store: 'google_play',
    title: 'Google Play — User Data & Privacy Policy',
    category: 'Privacy & Data',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Requires transparent disclosure of personal and sensitive user data collection, sharing, and an accessible privacy policy linked in both Play Console and inside the app.',
    applicableConditions: 'All Android apps distributed through Google Play.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Mapped to official Play Console Help Center root; exact policy text not scraped automatically.',
  },
  {
    id: 'gp-account-deletion',
    store: 'google_play',
    title: 'Google Play — Account Deletion Requirements',
    category: 'Accounts & Access',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Apps that allow users to create accounts must provide a discoverable path for users to request deletion of their account and associated data from within the app and externally.',
    applicableConditions: 'Android apps offering account creation.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Mapped to official Play Console Help Center; confirm exact exemptions directly with Google Play.',
  },
  {
    id: 'gp-permissions-sensitive',
    store: 'google_play',
    title: 'Google Play — Sensitive Permissions & APIs',
    category: 'Permissions',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Restricted and sensitive permissions (such as background location, camera, microphone, contacts, SMS) require direct user-facing necessity and clear prominent disclosure.',
    applicableConditions: 'Android apps declaring sensitive runtime or restricted manifest permissions.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Confirm current declaration forms inside Google Play Console.',
  },
  {
    id: 'gp-target-api-level',
    store: 'google_play',
    title: 'Google Play — Target API Level Readiness',
    category: 'Build & Compatibility',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Google Play updates minimum targetSdkVersion requirements periodically for new app submissions and updates.',
    applicableConditions: 'Android Gradle build configurations declaring compileSdk / targetSdk.',
    verificationStatus: 'UNVERIFIED_MAPPING',
    lastVerifiedDate: null,
    policyVersionNote: 'Threshold year changes annually; verify current required API level in Play Console before submission.',
  },
  {
    id: 'gp-network-security',
    store: 'google_play',
    title: 'Google Play — App Security & Transport Protection',
    category: 'Security',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Apps should transmit sensitive data securely over encrypted connections (HTTPS/TLS) and avoid shipping debuggable configurations or unintended exported components.',
    applicableConditions: 'Android manifest, network security config, and WebView usage.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Technical baseline derived from Android security configuration indicators.',
  },
  {
    id: 'gp-monetization-ugc-families',
    store: 'google_play',
    title: 'Google Play — Monetization, UGC & Families',
    category: 'Content & Safety',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'Covers billing compliance for digital goods, user-generated content moderation (reporting/blocking), and heightened protections for apps targeting children.',
    applicableConditions: 'Apps offering digital purchases, UGC, ads, or targeting children.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Verify regional billing exceptions and Families Self-Certified SDK list in Play Console.',
  },
  {
    id: 'apple-app-privacy-manifest',
    store: 'apple_app_store',
    title: 'Apple App Store — Privacy Manifests & Data Disclosures',
    category: 'Privacy & Data',
    officialUrl: 'https://developer.apple.com/app-store/review/guidelines/',
    requirementSummary:
      'Apps and included third-party SDKs should disclose data collection practices accurately and maintain a PrivacyInfo.xcprivacy manifest when using applicable APIs or tracking.',
    applicableConditions: 'iOS applications and bundled third-party SDKs.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Mapped to official App Review Guidelines portal; static checks cannot verify full App Store Connect privacy nutrition labels.',
  },
  {
    id: 'apple-usage-descriptions',
    store: 'apple_app_store',
    title: 'Apple App Store — Purpose Strings (NSUsageDescription)',
    category: 'Permissions',
    officialUrl: 'https://developer.apple.com/app-store/review/guidelines/',
    requirementSummary:
      'Access to protected resources (camera, microphone, location, photos, contacts) requires clear, specific purpose strings in Info.plist explaining why the app needs access.',
    applicableConditions: 'iOS apps accessing protected device hardware or user data.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Mapped to official App Review Guidelines portal.',
  },
  {
    id: 'apple-account-deletion',
    store: 'apple_app_store',
    title: 'Apple App Store — Account Deletion Support',
    category: 'Accounts & Access',
    officialUrl: 'https://developer.apple.com/app-store/review/guidelines/',
    requirementSummary:
      'Apps that support account creation must let users initiate deletion of their account directly within the app rather than only directing them to email support.',
    applicableConditions: 'iOS apps supporting user account creation.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Mapped to official App Review Guidelines portal.',
  },
  {
    id: 'apple-ats-security',
    store: 'apple_app_store',
    title: 'Apple App Store — App Transport Security (ATS)',
    category: 'Security',
    officialUrl: 'https://developer.apple.com/app-store/review/guidelines/',
    requirementSummary:
      'Disabling App Transport Security globally via NSAllowsArbitraryLoads weakens transport encryption and should be avoided or narrowly justified.',
    applicableConditions: 'iOS Info.plist NSAppTransportSecurity declarations.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Static inspection flags broad ATS exceptions for manual review.',
  },
  {
    id: 'apple-att-payments-ugc',
    store: 'apple_app_store',
    title: 'Apple App Store — Tracking, Payments & UGC Safety',
    category: 'Content & Safety',
    officialUrl: 'https://developer.apple.com/app-store/review/guidelines/',
    requirementSummary:
      'Addresses App Tracking Transparency (ATT) consent, Store in-app purchase rules for digital goods, and required moderation controls for user-generated content.',
    applicableConditions: 'iOS apps displaying ads/tracking, digital monetization, or UGC.',
    verificationStatus: 'OFFICIAL_URL_MAPPED',
    lastVerifiedDate: null,
    policyVersionNote: 'Confirm region-specific storefront rules directly in Apple Developer docs.',
  },
  {
    id: 'appready-internal-disclaimer',
    store: 'appready_internal',
    title: 'AppReady AI — Assessment Scope & Disclaimer',
    category: 'Internal Standard',
    officialUrl: 'https://support.google.com/googleplay/android-developer/',
    requirementSummary:
      'AppReady AI provides deterministic pre-submission readiness assessments based solely on supplied answers and static configuration evidence. It never guarantees store approval or constitutes legal advice.',
    applicableConditions: 'Applies to all AppReady AI assessments and exported reports.',
    verificationStatus: 'INTERNAL_STANDARD',
    lastVerifiedDate: null,
    policyVersionNote: 'Internal product governance notice — separate from official Google and Apple policies.',
  },
];

export const POLICY_BY_ID: Record<string, PolicyReference> = Object.fromEntries(
  OFFICIAL_POLICY_REFERENCES.map((p) => [p.id, p]),
);

export const APPREADY_DISCLAIMER =
  'Readiness Assessment Notice: AppReady AI evaluates developer-provided answers and static source-code evidence against deterministic pre-submission checks. It is not affiliated with Google or Apple, does not provide legal advice, and never guarantees Google Play or Apple App Store approval.';
