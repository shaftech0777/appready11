import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  FileText,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { BrandMark, BrandWordmark } from '../components/BrandMark.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const FEATURES = [
  {
    icon: FileCode2,
    title: 'Static Source Inspection',
    description:
      'Analyze AndroidManifest.xml, Gradle files, libs.versions.toml, Info.plist, PrivacyInfo.xcprivacy, and entitlements safely without executing uploaded code.',
  },
  {
    icon: ShieldCheck,
    title: 'Deterministic Rule Engine',
    description:
      'Every check maps cleanly to store policy references or technical security standards with explicit PASS, FAIL, NEEDS_REVIEW, or NOT_APPLICABLE outcomes.',
  },
  {
    icon: Sparkles,
    title: 'Separate AI Explanations',
    description:
      'Optional Gemini Helium summaries explain findings in plain English while leaving deterministic rule verdicts, severity levels, and evidence untouched.',
  },
  {
    icon: FileText,
    title: 'Evidence-Backed PDF Reports',
    description:
      'Download paginated compliance reports featuring risk summaries, rule versions, policy links, file paths, and remediation steps ready for release reviews.',
  },
  {
    icon: Workflow,
    title: 'Dynamic Conditional Questionnaire',
    description:
      'Answer only questions relevant to your target store and capabilities—combining self-declared disclosures with direct source-code evidence.',
  },
  {
    icon: Lock,
    title: 'Safe Archive & GitHub Ingestion',
    description:
      'Built-in ZIP traversal/depth/ratio defenses and SSRF-protected public GitHub fetching keep source inspection safe and isolated server-side.',
  },
];

const WORKFLOW_STEPS = [
  { num: '01', title: 'Create Application', detail: 'Define metadata, category, and target store (Google Play, App Store, or both).' },
  { num: '02', title: 'Complete Questionnaire', detail: 'Answer conditional privacy, account deletion, payments, and permissions checks.' },
  { num: '03', title: 'Submit Source Code', detail: 'Upload a .zip archive, paste a public GitHub repo URL, or inspect a sample project.' },
  { num: '04', title: 'Review Findings & PDF', detail: 'Inspect categorized store policy & security findings and download your report.' },
];

const FAQS = [
  {
    q: 'Does AppReady AI guarantee Google Play or Apple App Store approval?',
    a: 'No. AppReady AI provides pre-submission readiness assessments and risk guidance based on available evidence. Final review decisions always belong to Google and Apple.',
  },
  {
    q: 'Is my uploaded source code executed on your servers?',
    a: 'Never. ZIP archives and public GitHub repositories are strictly parsed as static text/XML/plist files in memory with path-traversal, nesting-depth, and size safety guards.',
  },
  {
    q: 'Which mobile frameworks are supported?',
    a: 'AppReady AI detects and inspects Native Android (Kotlin/Java/Gradle), Native iOS (Swift/Obj-C/Xcode), Flutter, and React Native projects.',
  },
  {
    q: 'What happens if evidence is missing for a check?',
    a: 'Whenever a manifest or declaration is unavailable, AppReady AI explicitly marks the rule as NEEDS_REVIEW instead of assuming compliance or failure.',
  },
  {
    q: 'Can Gemini AI change a rule verdict?',
    a: 'No. Gemini Helium only generates plain-language explanations and next steps for existing deterministic findings. If unavailable, structured deterministic explanations are shown.',
  },
];

export function LandingPage() {
  const { authMode, isAuthenticated } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const startHref = authMode === 'demo' || isAuthenticated ? '/applications/new' : '/register';

  return (
    <PublicLayout>
      {/* Hero section echoing the attached AppReady AI splash reference */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-14 pb-20 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 animate-surface">
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
              Build with Confidence.{' '}
              <span className="text-brand-gradient">Publish with Preparation.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Evaluate mobile applications for Google Play and Apple App Store readiness before submission. Combine conditional questionnaires, static Android and iOS inspection, deterministic compliance rules, and evidence-backed PDF reports.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to={startHref}
                className="btn-brand inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm sm:text-base font-bold"
              >
                Start Assessment
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/features"
                className="btn-outline-brand inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm sm:text-base font-semibold"
              >
                Explore Features
              </Link>
            </div>

            <div className="pt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>Google Play &amp; Apple App Store</span>
              <span aria-hidden="true">·</span>
              <span>Native, Flutter &amp; React Native</span>
              <span aria-hidden="true">·</span>
              <span>Readiness guidance, not approval guarantees</span>
            </div>
          </div>

          {/* Right focal visual echoing the reference emblem + floating glassy UI cards */}
          <div className="lg:col-span-6 relative flex items-center justify-center py-8 lg:py-4">
            <div className="relative w-full max-w-[480px] aspect-[4/3.6] flex flex-col items-center justify-center">
              {/* Top-left floating mini compliance card */}
              <div className="hidden sm:flex surface-card rounded-2xl px-4 py-3 items-center gap-3 absolute top-4 left-0 shadow-xl">
                <div className="w-9 h-9 rounded-full border-2 border-[#00E676] bg-[#00E676]/10 flex items-center justify-center text-[#00E676]">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-white">Policy Checks</div>
                  <div className="h-1.5 w-20 rounded-full bg-slate-600/70" />
                  <div className="h-1.5 w-14 rounded-full bg-[#00E5FF]/50" />
                </div>
              </div>

              {/* Top-right floating chart card */}
              <div className="hidden sm:block surface-card rounded-2xl px-4 py-3 absolute top-0 right-0 w-48 shadow-xl">
                <div className="text-[11px] font-medium text-slate-300 mb-2">Readiness Trend</div>
                <svg viewBox="0 0 140 42" className="w-full h-10" aria-hidden="true">
                  <defs>
                    <linearGradient id="hero-line" x1="0" y1="0" x2="140" y2="0" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#00B8FF" />
                      <stop offset="100%" stopColor="#00E676" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M4 34 C 24 30, 34 16, 52 22 C 70 28, 86 10, 108 12 C 122 13, 130 6, 136 5"
                    fill="none"
                    stroke="url(#hero-line)"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              {/* Central signature AppReady AI logo & wordmark */}
              <div className="relative z-10 flex flex-col items-center">
                <BrandMark className="w-40 h-36 sm:w-48 sm:h-44 drop-shadow-[0_20px_50px_rgba(0,229,255,0.28)]" />
                <BrandWordmark size="xl" className="mt-3" />
                <div className="brand-hairline w-52 mt-3" />
                <p className="text-xs sm:text-sm text-slate-300 mt-3 text-center">
                  Build with Confidence. Publish with Preparation.
                </p>
              </div>

              {/* Bottom-left floating evidence card */}
              <div className="hidden sm:flex surface-card rounded-2xl px-4 py-3 items-center gap-3 absolute bottom-6 left-2 shadow-xl">
                <Smartphone className="w-5 h-5 text-[#00E5FF]" />
                <div>
                  <div className="text-xs font-semibold text-white">AndroidManifest.xml</div>
                  <div className="text-[11px] text-slate-400">Static config inspection</div>
                </div>
              </div>

              {/* Bottom-right floating report card */}
              <div className="hidden sm:flex surface-card rounded-2xl px-4 py-3 items-center gap-3 absolute bottom-2 right-4 shadow-xl">
                <FileText className="w-5 h-5 text-[#00E676]" />
                <div>
                  <div className="text-xs font-semibold text-white">PDF Report</div>
                  <div className="text-[11px] text-slate-400">Evidence &amp; policy links</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platforms & Frameworks Strip */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-20">
        <div className="surface-card rounded-2xl px-6 py-7 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div>
            <div className="font-display font-bold text-white text-base">Native Android</div>
            <div className="text-xs text-slate-400 mt-1">Manifest, Gradle &amp; Kotlin/Java</div>
          </div>
          <div>
            <div className="font-display font-bold text-white text-base">Native iOS</div>
            <div className="text-xs text-slate-400 mt-1">Info.plist, xcprivacy &amp; Swift</div>
          </div>
          <div>
            <div className="font-display font-bold text-white text-base">Flutter</div>
            <div className="text-xs text-slate-400 mt-1">pubspec.yaml &amp; platform folders</div>
          </div>
          <div>
            <div className="font-display font-bold text-white text-base">React Native</div>
            <div className="text-xs text-slate-400 mt-1">package.json, Expo &amp; native bridges</div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-24">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Built for thorough pre-submission reviews
          </h2>
          <p className="mt-3 text-slate-300 leading-relaxed">
            Every finding traces directly to questionnaire answers or static file evidence so mobile engineering teams can prioritize fixes with clarity.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <article key={feat.title} className="surface-card rounded-2xl p-6 transition-colors hover:border-[#00E5FF]/35">
                <div className="w-10 h-10 rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center text-[#00E5FF] mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-white">{feat.title}</h3>
                <p className="mt-2 text-sm text-slate-300/90 leading-relaxed">{feat.description}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* Workflow Preview */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
              How it works
            </h2>
            <p className="mt-2 text-slate-300">Four structured steps from source upload to exportable report.</p>
          </div>
          <Link to="/how-it-works" className="text-sm font-semibold text-[#00E676] hover:text-[#00F0FF] inline-flex items-center gap-1.5">
            View full pipeline
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {WORKFLOW_STEPS.map((step) => (
            <div key={step.num} className="surface-card rounded-2xl p-6">
              <div className="font-mono text-sm font-semibold text-brand-gradient tabular-nums">{step.num}</div>
              <h3 className="font-display text-base font-semibold text-white mt-3">{step.title}</h3>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">{step.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-5 sm:px-8 pb-24">
        <h2 className="font-display text-3xl font-bold text-white text-center mb-8">
          Frequently asked questions
        </h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="surface-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-800/30 transition-colors"
                >
                  <span className="font-medium text-white text-sm sm:text-base">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#00E5FF] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-300 leading-relaxed border-t border-slate-500/15 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8">
        <div className="surface-card-glow rounded-3xl p-8 sm:p-12 text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white [text-wrap:balance]">
            Prepare your next mobile release with clear evidence
          </h2>
          <p className="mt-3 text-slate-300 max-w-xl mx-auto text-sm sm:text-base">
            Create an application profile, run deterministic compliance checks, and generate a shareable readiness report in minutes.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link to={startHref} className="btn-brand rounded-full px-8 py-3.5 text-sm sm:text-base font-bold inline-flex items-center gap-2">
              Start Assessment
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link to="/policies" className="btn-outline-brand rounded-full px-8 py-3.5 text-sm sm:text-base font-semibold">
              Explore Policies
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
