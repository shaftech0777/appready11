import type {
  QuestionnaireAnswers,
  QuestionnaireQuestion,
  TargetPlatform,
} from './types.ts';

export const QUESTIONNAIRE_VERSION = '2026.1';

/**
 * Dynamic compliance questionnaire definition.
 * AppReady internal survey / terms questions are intentionally excluded.
 */
export const QUESTIONNAIRE_QUESTIONS: QuestionnaireQuestion[] = [
  {
    id: 'app_category',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Application Basics',
    prompt: 'Which primary category best describes this application?',
    helpText: 'Category determines whether heightened privacy, payment, or audience rules apply.',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'productivity', label: 'Productivity & Utilities' },
      { value: 'health_fitness', label: 'Health & Fitness' },
      { value: 'finance', label: 'Finance & Banking' },
      { value: 'social_ugc', label: 'Social & Community' },
      { value: 'commerce', label: 'Shopping & Commerce' },
      { value: 'education', label: 'Education & Kids' },
      { value: 'media_content', label: 'Media & Entertainment' },
      { value: 'other', label: 'Other Category' },
    ],
  },
  {
    id: 'has_user_accounts',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Accounts & Access',
    prompt: 'Does the app allow users to create an account or sign in?',
    helpText: 'Includes email/password, phone OTP, or third-party SSO sign-in.',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
  },
  {
    id: 'supports_account_deletion',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Accounts & Access',
    prompt: 'Can users initiate account and data deletion directly from inside the app?',
    helpText: 'Both Google Play and Apple App Store require discoverable in-app deletion flows when accounts can be created.',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    condition: { questionId: 'has_user_accounts', operator: 'equals', value: 'yes' },
    options: [
      { value: 'in_app_and_web', label: 'Yes — in-app and web deletion request' },
      { value: 'in_app_only', label: 'Yes — in-app only' },
      { value: 'email_only', label: 'Only by emailing support' },
      { value: 'not_implemented', label: 'Not implemented yet' },
    ],
  },
  {
    id: 'collects_personal_data',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Privacy & Data',
    prompt: 'Does the app collect or transmit any personal information off the device?',
    helpText: 'Includes names, emails, device identifiers, diagnostics, or usage analytics sent to a server.',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
  },
  {
    id: 'personal_data_types',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Privacy & Data',
    prompt: 'Which types of data does your app or its integrated SDKs collect?',
    type: 'multiple_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    condition: { questionId: 'collects_personal_data', operator: 'equals', value: 'yes' },
    options: [
      { value: 'contact_info', label: 'Name, email, or phone number' },
      { value: 'location', label: 'Approximate or precise location' },
      { value: 'health_data', label: 'Health, fitness, or biometric data' },
      { value: 'financial_info', label: 'Payment or financial account data' },
      { value: 'user_content', label: 'Photos, videos, audio, or messages' },
      { value: 'identifiers', label: 'Advertising ID or device identifiers' },
      { value: 'diagnostics', label: 'Crash logs or performance analytics' },
    ],
  },
  {
    id: 'has_privacy_policy_url',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Privacy & Data',
    prompt: 'Do you maintain a publicly accessible privacy policy URL linked in both the store listing and inside the app?',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'both_store_and_app', label: 'Yes — linked in store listing and in-app' },
      { value: 'store_only', label: 'Store listing only (not linked in app)' },
      { value: 'draft_only', label: 'Still drafting it' },
      { value: 'no', label: 'No privacy policy yet' },
    ],
  },
  {
    id: 'shares_data_third_parties',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Privacy & Data',
    prompt: 'Is any collected user data shared with third parties (analytics, ad networks, or external partners)?',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
    condition: { questionId: 'collects_personal_data', operator: 'equals', value: 'yes' },
  },
  {
    id: 'uses_location',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Permissions',
    prompt: 'Does the app request access to device location?',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'none', label: 'No location access' },
      { value: 'foreground_only', label: 'While using the app (foreground)' },
      { value: 'background', label: 'Background location access' },
    ],
  },
  {
    id: 'background_location_justification',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Permissions',
    prompt: 'Briefly explain why background location is essential to a core user-facing feature.',
    type: 'text',
    required: true,
    platforms: ['android', 'ios', 'both'],
    placeholder: 'e.g., Turn-by-turn navigation or real-time delivery courier tracking',
    condition: { questionId: 'uses_location', operator: 'equals', value: 'background' },
  },
  {
    id: 'uses_camera_or_mic',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Permissions',
    prompt: 'Does the app access the camera or microphone?',
    type: 'multiple_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'none', label: 'Neither' },
      { value: 'camera', label: 'Camera' },
      { value: 'microphone', label: 'Microphone' },
    ],
  },
  {
    id: 'monetization_model',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Payments & Ads',
    prompt: 'Does the app process payments, digital purchases, or subscriptions?',
    type: 'multiple_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'free_no_payments', label: 'Free — no payments' },
      { value: 'digital_iap', label: 'Digital goods or subscriptions via Store IAP' },
      { value: 'external_digital', label: 'Digital goods via external checkout' },
      { value: 'physical_goods', label: 'Physical goods or real-world services' },
    ],
  },
  {
    id: 'contains_ads',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Payments & Ads',
    prompt: 'Does the app display third-party advertisements?',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
  },
  {
    id: 'ios_att_prompt',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Payments & Ads',
    prompt: 'On iOS, does the app request App Tracking Transparency (ATT) consent before tracking across apps or websites?',
    type: 'single_choice',
    required: true,
    platforms: ['ios', 'both'],
    condition: { questionId: 'contains_ads', operator: 'equals', value: 'yes' },
    options: [
      { value: 'yes', label: 'Yes — ATT prompt implemented' },
      { value: 'no_tracking', label: 'No cross-app tracking performed' },
      { value: 'missing', label: 'Not yet implemented' },
    ],
  },
  {
    id: 'has_ugc',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Content & Safety',
    prompt: 'Can users post, upload, comment, or share user-generated content (UGC)?',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
  },
  {
    id: 'ugc_moderation',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Content & Safety',
    prompt: 'Which safety controls exist for user-generated content?',
    type: 'multiple_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    condition: { questionId: 'has_ugc', operator: 'equals', value: 'yes' },
    options: [
      { value: 'report_button', label: 'In-app content reporting' },
      { value: 'block_users', label: 'User blocking controls' },
      { value: 'automated_filter', label: 'Automated moderation filtering' },
      { value: 'none', label: 'None implemented yet' },
    ],
  },
  {
    id: 'targets_children',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Audience & SDKs',
    prompt: 'Is this application targeted at children under 13 (or includes children as a primary audience)?',
    type: 'yes_no',
    required: true,
    platforms: ['android', 'ios', 'both'],
  },
  {
    id: 'uses_third_party_sdks',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Audience & SDKs',
    prompt: 'Have you audited third-party SDKs (analytics, ads, crash reporting, auth) for their data collection disclosures?',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'yes_documented', label: 'Yes — SDK disclosures documented' },
      { value: 'partial', label: 'Partially reviewed' },
      { value: 'no', label: 'Not reviewed yet' },
    ],
  },
  {
    id: 'uses_https_only',
    version: QUESTIONNAIRE_VERSION,
    stepGroup: 'Security Practices',
    prompt: 'Does all backend network communication use encrypted HTTPS/TLS connections?',
    type: 'single_choice',
    required: true,
    platforms: ['android', 'ios', 'both'],
    options: [
      { value: 'yes', label: 'Yes — HTTPS/TLS enforced everywhere' },
      { value: 'dev_http', label: 'HTTP allowed for local development only' },
      { value: 'mixed', label: 'Some production endpoints use HTTP' },
    ],
  },
];

export function evaluateCondition(
  question: QuestionnaireQuestion,
  answers: QuestionnaireAnswers,
): boolean {
  if (!question.condition) return true;
  const current = answers[question.condition.questionId];
  if (current === undefined || current === null || current === '') return false;

  const { operator, value } = question.condition;
  if (operator === 'equals') {
    return String(current) === String(value);
  }
  if (operator === 'not_equals') {
    return String(current) !== String(value);
  }
  if (operator === 'includes') {
    if (Array.isArray(current)) return current.includes(String(value));
    return String(current) === String(value);
  }
  if (operator === 'in' && Array.isArray(value)) {
    return value.includes(String(current));
  }
  return false;
}

export function getVisibleQuestions(
  platform: TargetPlatform,
  answers: QuestionnaireAnswers,
): QuestionnaireQuestion[] {
  return QUESTIONNAIRE_QUESTIONS.filter(
    (q) => q.platforms.includes(platform) && evaluateCondition(q, answers),
  );
}

export function validateQuestionnaireAnswers(
  platform: TargetPlatform,
  answers: QuestionnaireAnswers,
): { valid: boolean; missingQuestionIds: string[] } {
  const visible = getVisibleQuestions(platform, answers);
  const missingQuestionIds: string[] = [];

  for (const q of visible) {
    if (!q.required) continue;
    const val = answers[q.id];
    if (val === undefined || val === null) {
      missingQuestionIds.push(q.id);
    } else if (typeof val === 'string' && val.trim().length === 0) {
      missingQuestionIds.push(q.id);
    } else if (Array.isArray(val) && val.length === 0) {
      missingQuestionIds.push(q.id);
    }
  }

  return {
    valid: missingQuestionIds.length === 0,
    missingQuestionIds,
  };
}
