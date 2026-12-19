import JSZip from 'jszip';
import type {
  QuestionnaireAnswers,
  SampleProjectOption,
  SourceFileRecord,
} from '../shared/types.ts';

export interface SampleProjectBundle {
  option: SampleProjectOption;
  files: SourceFileRecord[];
  defaultAnswers: QuestionnaireAnswers;
}

const SAMPLE_BUNDLES: SampleProjectBundle[] = [
  {
    option: {
      id: 'android-fieldpulse',
      name: 'FieldPulse Tracker (Sample Android)',
      platform: 'android',
      framework: 'android_native',
      description: 'Synthetic Android field-service app demonstrating real manifest, Gradle, permission, cleartext, and debuggable findings.',
      expectedHighlights: ['android:debuggable="true"', 'usesCleartextTraffic="true"', 'ACCESS_BACKGROUND_LOCATION', 'Firebase Analytics + AdMob'],
      fileCount: 4,
    },
    defaultAnswers: {
      app_category: 'productivity',
      has_user_accounts: 'yes',
      supports_account_deletion: 'email_only',
      collects_personal_data: 'yes',
      personal_data_types: ['contact_info', 'location', 'diagnostics'],
      has_privacy_policy_url: 'store_only',
      shares_data_third_parties: 'yes',
      uses_location: 'background',
      background_location_justification: '',
      uses_camera_or_mic: ['camera'],
      monetization_model: ['free_no_payments'],
      contains_ads: 'yes',
      has_ugc: 'no',
      targets_children: 'no',
      uses_third_party_sdks: 'partial',
      uses_https_only: 'mixed',
    },
    files: [
      {
        path: 'app/src/main/AndroidManifest.xml',
        content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.sample.fieldpulse">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
  <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
  <uses-permission android:name="android.permission.CAMERA" />
  <uses-permission android:name="com.google.android.gms.permission.AD_ID" />

  <application
    android:label="FieldPulse Tracker"
    android:debuggable="true"
    android:allowBackup="true"
    android:usesCleartextTraffic="true">
    <activity android:name=".MainActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
    <receiver android:name=".SyncReceiver" android:exported="true" />
  </application>
</manifest>
`,
      },
      {
        path: 'app/build.gradle.kts',
        content: `plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
}

android {
  namespace = "com.sample.fieldpulse"
  compileSdk = 34

  defaultConfig {
    applicationId = "com.sample.fieldpulse"
    minSdk = 24
    targetSdk = 33
    versionCode = 12
    versionName = "1.2.0"
  }
}

dependencies {
  implementation("com.google.firebase:firebase-analytics:21.5.0")
  implementation("com.google.android.gms:play-services-ads:22.6.0")
}
`,
      },
      {
        path: 'settings.gradle.kts',
        content: `rootProject.name = "FieldPulseTracker"\ninclude(":app")\n`,
      },
      {
        path: 'app/src/main/java/com/sample/fieldpulse/SyncClient.kt',
        content: `package com.sample.fieldpulse

class SyncClient {
  private val legacyEndpoint = "http://api.fieldpulse.example/v1/sync"
  fun configureWebView(settings: WebSettings) {
    settings.javaScriptEnabled = true
    settings.allowFileAccess = true
  }
}
`,
      },
    ],
  },
  {
    option: {
      id: 'ios-quietnote',
      name: 'QuietNote Journal (Sample iOS)',
      platform: 'ios',
      framework: 'ios_native',
      description: 'Synthetic Swift iOS app missing PrivacyInfo.xcprivacy, permissive ATS flag, and incomplete purpose strings.',
      expectedHighlights: ['Missing PrivacyInfo.xcprivacy', 'NSAllowsArbitraryLoads = true', 'Missing NSMicrophoneUsageDescription', 'ATT key absent'],
      fileCount: 4,
    },
    defaultAnswers: {
      app_category: 'health_fitness',
      has_user_accounts: 'yes',
      supports_account_deletion: 'in_app_and_web',
      collects_personal_data: 'yes',
      personal_data_types: ['contact_info', 'user_content', 'identifiers'],
      has_privacy_policy_url: 'both_store_and_app',
      shares_data_third_parties: 'yes',
      uses_location: 'none',
      uses_camera_or_mic: ['camera', 'microphone'],
      monetization_model: ['digital_iap'],
      contains_ads: 'yes',
      ios_att_prompt: 'missing',
      has_ugc: 'no',
      targets_children: 'no',
      uses_third_party_sdks: 'partial',
      uses_https_only: 'yes',
    },
    files: [
      {
        path: 'QuietNote.xcodeproj/project.pbxproj',
        content: `// !$*UTF8*$!\n{ archiveVersion = 1; }\n`,
      },
      {
        path: 'QuietNote/Info.plist',
        content: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>QuietNote</string>
  <key>NSCameraUsageDescription</key>
  <string>Capture photos to attach directly inside your private journal entries.</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</dict>
</plist>
`,
      },
      {
        path: 'Podfile',
        content: `platform :ios, '15.0'
target 'QuietNote' do
  pod 'FirebaseAnalytics', '~> 10.20'
  pod 'Google-Mobile-Ads-SDK', '~> 10.14'
end
`,
      },
      {
        path: 'QuietNote/JournalCamera.swift',
        content: `import AVFoundation
class JournalCamera {
  func checkAccess() {
    let status = AVCaptureDevice.authorizationStatus(for: .video)
    print(status)
  }
}
`,
      },
    ],
  },
  {
    option: {
      id: 'flutter-clean',
      name: 'LedgerMini (Clean Flutter Sample)',
      platform: 'both',
      framework: 'flutter',
      description: 'Well-configured cross-platform Flutter sample with HTTPS enforcement, PrivacyInfo.xcprivacy, and clear readiness posture.',
      expectedHighlights: ['Clean AndroidManifest', 'targetSdk = 35', 'PrivacyInfo.xcprivacy present', 'No tracking SDKs'],
      fileCount: 5,
    },
    defaultAnswers: {
      app_category: 'productivity',
      has_user_accounts: 'no',
      collects_personal_data: 'no',
      has_privacy_policy_url: 'both_store_and_app',
      uses_location: 'none',
      uses_camera_or_mic: ['none'],
      monetization_model: ['free_no_payments'],
      contains_ads: 'no',
      has_ugc: 'no',
      targets_children: 'no',
      uses_third_party_sdks: 'yes_documented',
      uses_https_only: 'yes',
    },
    files: [
      {
        path: 'pubspec.yaml',
        content: `name: ledger_mini
description: Clean offline-first expense notebook sample.
dependencies:
  flutter:
    sdk: flutter
  path_provider: ^2.1.2
`,
      },
      {
        path: 'android/app/src/main/AndroidManifest.xml',
        content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.sample.ledgermini">
  <uses-permission android:name="android.permission.INTERNET" />
  <application android:label="LedgerMini" android:usesCleartextTraffic="false" android:allowBackup="false">
    <activity android:name=".MainActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>
`,
      },
      {
        path: 'android/app/build.gradle',
        content: `android {
  compileSdkVersion 35
  defaultConfig {
    applicationId "com.sample.ledgermini"
    minSdkVersion 24
    targetSdkVersion 35
  }
}
`,
      },
      {
        path: 'ios/Runner/Info.plist',
        content: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>LedgerMini</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <false/>
  </dict>
</dict>
</plist>
`,
      },
      {
        path: 'ios/Runner/PrivacyInfo.xcprivacy',
        content: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key>
  <false/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key>
      <string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
    </dict>
  </array>
</dict>
</plist>
`,
      },
    ],
  },
];

export function listSampleProjects(): SampleProjectOption[] {
  return SAMPLE_BUNDLES.map((b) => b.option);
}

export function getSampleProject(sampleId: string): SampleProjectBundle | undefined {
  return SAMPLE_BUNDLES.find((b) => b.option.id === sampleId);
}

export async function buildSampleZipBuffer(sampleId: string): Promise<{ buffer: Buffer; fileName: string } | null> {
  const bundle = getSampleProject(sampleId);
  if (!bundle) return null;
  const zip = new JSZip();
  for (const file of bundle.files) {
    zip.file(file.path, file.content);
  }
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer, fileName: `${bundle.option.id}.zip` };
}
