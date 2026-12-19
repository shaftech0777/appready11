import type {
  DetectedFramework,
  FileInventoryItem,
  PlatformDetectionResult,
  SourceFileRecord,
} from '../shared/types.ts';

export function detectProjectPlatform(
  inventory: FileInventoryItem[],
  files: SourceFileRecord[],
): PlatformDetectionResult {
  const paths = inventory.map((item) => item.path.toLowerCase());
  const signals: string[] = [];

  const hasAndroidManifest = paths.some((p) => p.endsWith('androidmanifest.xml'));
  const hasGradleBuild = paths.some(
    (p) => p.endsWith('build.gradle') || p.endsWith('build.gradle.kts') || p.endsWith('settings.gradle') || p.endsWith('settings.gradle.kts'),
  );
  const hasAndroidCode = paths.some((p) => p.endsWith('.kt') || p.endsWith('.java'));

  const hasInfoPlist = paths.some((p) => p.endsWith('info.plist'));
  const hasXcodeProject = paths.some((p) => p.includes('.xcodeproj') || p.includes('.xcworkspace'));
  const hasPodfileOrSpm = paths.some((p) => p.endsWith('podfile') || p.endsWith('package.swift'));
  const hasPrivacyManifest = paths.some((p) => p.endsWith('privacyinfo.xcprivacy'));
  const hasEntitlements = paths.some((p) => p.endsWith('.entitlements'));
  const hasIosCode = paths.some((p) => p.endsWith('.swift') || p.endsWith('.m') || p.endsWith('.mm'));

  const pubspec = files.find((f) => f.path.toLowerCase().endsWith('pubspec.yaml'));
  const hasFlutter =
    Boolean(pubspec && /flutter\s*:/i.test(pubspec.content)) ||
    paths.some((p) => p.endsWith('pubspec.yaml'));

  const packageJson = files.find((f) => f.path.toLowerCase() === 'package.json' || f.path.toLowerCase().endsWith('/package.json'));
  const hasReactNative = Boolean(
    packageJson &&
      (packageJson.content.includes('"react-native"') || packageJson.content.includes('"expo"')),
  );

  let androidScore = 0;
  if (hasAndroidManifest) {
    androidScore += 3;
    signals.push('Found AndroidManifest.xml');
  }
  if (hasGradleBuild) {
    androidScore += 2;
    signals.push('Found Gradle build configuration');
  }
  if (hasAndroidCode) {
    androidScore += 1;
    signals.push('Found Kotlin/Java source files');
  }

  let iosScore = 0;
  if (hasInfoPlist) {
    iosScore += 3;
    signals.push('Found Info.plist');
  }
  if (hasXcodeProject) {
    iosScore += 2;
    signals.push('Found Xcode project/workspace');
  }
  if (hasPodfileOrSpm) {
    iosScore += 2;
    signals.push('Found Podfile or Package.swift');
  }
  if (hasPrivacyManifest) {
    iosScore += 2;
    signals.push('Found PrivacyInfo.xcprivacy');
  }
  if (hasEntitlements) {
    iosScore += 1;
    signals.push('Found iOS entitlements file');
  }
  if (hasIosCode) {
    iosScore += 1;
    signals.push('Found Swift/Objective-C source files');
  }

  if (hasFlutter) {
    signals.push('Found Flutter pubspec.yaml indicator');
  }
  if (hasReactNative) {
    signals.push('Found React Native / Expo dependency in package.json');
  }

  const detectedPlatforms: Array<'android' | 'ios'> = [];
  if (androidScore >= 2) detectedPlatforms.push('android');
  if (iosScore >= 2) detectedPlatforms.push('ios');

  let detectedFramework: DetectedFramework = 'unknown';
  let confidence: PlatformDetectionResult['confidence'] = 'LOW';

  if (hasFlutter) {
    detectedFramework = 'flutter';
    confidence = androidScore >= 2 || iosScore >= 2 ? 'HIGH' : 'MEDIUM';
  } else if (hasReactNative) {
    detectedFramework = 'react_native';
    confidence = androidScore >= 2 || iosScore >= 2 ? 'HIGH' : 'MEDIUM';
  } else if (androidScore >= 2 && iosScore >= 2) {
    detectedFramework = 'multi_platform';
    confidence = 'HIGH';
  } else if (androidScore >= 3) {
    detectedFramework = 'android_native';
    confidence = 'HIGH';
  } else if (androidScore === 2) {
    detectedFramework = 'android_native';
    confidence = 'MEDIUM';
  } else if (iosScore >= 3) {
    detectedFramework = 'ios_native';
    confidence = 'HIGH';
  } else if (iosScore === 2) {
    detectedFramework = 'ios_native';
    confidence = 'MEDIUM';
  }

  const summary =
    detectedFramework === 'unknown'
      ? 'Insufficient platform configuration files detected to classify framework reliably.'
      : `Detected ${detectedFramework.replace('_', ' ')} structure (${detectedPlatforms.join(' + ') || 'shared config'}) from ${signals.length} signal${signals.length === 1 ? '' : 's'}.`;

  return {
    detectedFramework,
    detectedPlatforms,
    confidence,
    signals,
    summary,
  };
}
