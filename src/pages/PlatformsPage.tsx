import { Link } from 'react-router-dom';
import { ArrowRight, Smartphone } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const STORES = [
  {
    name: 'Google Play Store',
    accent: 'text-[#00E676]',
    focus: 'Android manifests, Gradle targets, and Data Safety readiness',
    inspected: [
      'AndroidManifest.xml permissions, exported components, backup and cleartext traffic flags',
      'build.gradle / build.gradle.kts / libs.versions.toml SDK levels (minSdk, targetSdk, compileSdk)',
      'Questionnaire alignment for Data Safety, account deletion, ads, and background location disclosures',
      'Links to official Google Play Developer Policy Center references',
    ],
  },
  {
    name: 'Apple App Store',
    accent: 'text-[#00E5FF]',
    focus: 'iOS property lists, privacy manifests, and review preparation',
    inspected: [
      'Info.plist usage-description strings, ATS (App Transport Security), and URL schemes',
      'PrivacyInfo.xcprivacy required-reason APIs and tracking domain declarations',
      'Questionnaire alignment for App Tracking Transparency, In-App Purchases, and account deletion',
      'Links to official Apple App Store Review Guidelines references',
    ],
  },
];

const FRAMEWORKS = [
  {
    name: 'Native Android',
    files: 'AndroidManifest.xml, build.gradle(.kts), gradle/libs.versions.toml',
    note: 'Direct Kotlin and Java project structures including multi-module app folders.',
  },
  {
    name: 'Native iOS',
    files: 'Info.plist, PrivacyInfo.xcprivacy, *.entitlements, Podfile',
    note: 'Swift and Objective-C Xcode projects using XML property lists (binary plists are flagged for manual review).',
  },
  {
    name: 'Flutter',
    files: 'pubspec.yaml, android/, ios/',
    note: 'Cross-platform Flutter repositories inspecting both underlying native platform directories.',
  },
  {
    name: 'React Native & Expo',
    files: 'package.json, app.json, android/, ios/',
    note: 'Detects native bridge folders and warns when managed Expo config omits generated native manifests.',
  },
];

export function PlatformsPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-5 sm:px-8 pt-10 pb-14 sm:pt-14 space-y-10 sm:space-y-12">
        <div className="max-w-2xl space-y-4">
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight [text-wrap:balance]">
            Supported platforms &amp; frameworks
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            AppReady AI isolates Android evidence from iOS rules so findings remain accurate for single-platform and cross-platform mobile repositories.
          </p>
          <div className="pt-1">
            <Link
              to="/policies"
              className="btn-brand inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold"
            >
              Explore Policy References
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-slate-500/15 pt-10">
          {STORES.map((store) => (
            <article key={store.name} className="surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Smartphone className={`w-5 h-5 shrink-0 mt-1 ${store.accent}`} />
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">{store.name}</h2>
                  <p className="text-sm text-slate-400 mt-1">{store.focus}</p>
                </div>
              </div>
              <ul className="space-y-2.5 text-sm text-slate-300 border-t border-slate-500/15 pt-4">
                {store.inspected.map((item) => (
                  <li key={item} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <section className="border-t border-slate-500/15 pt-10 space-y-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Framework detection
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              Framework signals are derived directly from files present in your archive or repository. You can also override the target platform before running an assessment.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {FRAMEWORKS.map((fw) => (
              <article key={fw.name} className="border-t border-slate-500/25 pt-4 space-y-2">
                <h3 className="font-display text-lg font-semibold text-white">{fw.name}</h3>
                <p className="text-xs font-mono text-[#00E5FF] break-words">{fw.files}</p>
                <p className="text-sm text-slate-400 leading-relaxed">{fw.note}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="surface-inset rounded-2xl p-5 text-xs text-slate-400 leading-relaxed">
          Limitations: Static inspection cannot evaluate server-side data handling, live OAuth/payment flows, app screenshots, runtime consent dialogs, or compiled binary contents. Items without sufficient evidence are reported as Needs Review rather than assumed compliant.
        </section>
      </section>
    </PublicLayout>
  );
}
