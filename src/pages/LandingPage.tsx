import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  FileCode2,
  FileText,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const FEATURES = [
  {
    icon: FileCode2,
    title: 'Static source inspection',
    detail:
      'Parses Android manifests, Gradle files, iOS Info.plist, PrivacyInfo.xcprivacy, and entitlements without executing code.',
  },
  {
    icon: ShieldCheck,
    title: 'Deterministic rule engine',
    detail:
      'Classifies each check as Pass, Fail, Needs Review, or Not Applicable using explicit evidence from your app and answers.',
  },
  {
    icon: Sparkles,
    title: 'Optional AI explanations',
    detail:
      'Groq-assisted summaries explain existing findings in plain English without ever altering rule verdicts.',
  },
  {
    icon: FileText,
    title: 'Exportable PDF reports',
    detail:
      'Download clean readiness reports with risk breakdowns, official policy references, and prioritized remediation steps.',
  },
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Create app profile',
    detail: 'Choose Google Play, Apple App Store, or both.',
  },
  {
    num: '02',
    title: 'Answer questionnaire',
    detail: 'Complete conditional checks on privacy, accounts, and permissions.',
  },
  {
    num: '03',
    title: 'Submit source code',
    detail: 'Upload a ZIP archive or paste a public GitHub repository URL.',
  },
  {
    num: '04',
    title: 'Review & export PDF',
    detail: 'Inspect evidence-backed findings and download your report.',
  },
];

const HOME_FAQS = [
  {
    q: 'Does AppReady AI guarantee store approval?',
    a: 'No. It provides pre-submission readiness guidance only. Final review decisions belong to Google Play and Apple App Store.',
  },
  {
    q: 'Can AI change compliance verdicts?',
    a: 'Never. The deterministic rule engine decides Pass, Fail, Needs Review, and Not Applicable. Groq AI only summarizes existing results.',
  },
  {
    q: 'Is uploaded source code executed?',
    a: 'No. Archives and public GitHub repositories are inspected statically under strict size, nesting, and path-safety limits.',
  },
];

export function LandingPage() {
  const { authMode, isAuthenticated } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const startHref = authMode === 'demo' || isAuthenticated ? '/applications/new' : '/register';

  return (
    <PublicLayout>
      {/* 1. Compact Professional Hero */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 pt-10 pb-12 sm:pt-16 sm:pb-16">
        <div className="max-w-2xl space-y-5 animate-surface">
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
            Catch mobile store review risks{' '}
            <span className="text-brand-gradient">before you submit.</span>
          </h1>

          <p className="text-sm sm:text-lg text-slate-300 leading-relaxed">
            AppReady AI evaluates Android and iOS apps for Google Play and Apple App Store readiness using dynamic questionnaires, static configuration analysis, and evidence-backed PDF reports.
          </p>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 pt-1">
            <Link
              to={startHref}
              className="btn-brand inline-flex items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-bold whitespace-nowrap"
            >
              Start Assessment
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/how-it-works"
              className="btn-outline-brand inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold whitespace-nowrap"
            >
              How It Works
            </Link>
          </div>

          <p className="text-xs text-slate-400 pt-1">
            Supports Google Play &amp; Apple App Store · Native, Flutter &amp; React Native · Pre-submission guidance only
          </p>
        </div>
      </section>

      {/* 2. Brief Overview + 4 Core Features */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14 border-t border-slate-500/15">
        <div className="max-w-xl mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            What AppReady AI does
          </h2>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Every finding links directly to inspected configuration evidence or questionnaire disclosures, so teams fix real issues first and leave uncertain items clearly marked for manual verification.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="surface-card rounded-2xl p-5 sm:p-6 space-y-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center text-[#00E5FF]">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="font-display text-base sm:text-lg font-semibold text-white">{item.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{item.detail}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. Simple How It Works */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14 border-t border-slate-500/15">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            How it works
          </h2>
          <Link
            to="/how-it-works"
            className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676] inline-flex items-center gap-1"
          >
            Full workflow
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {WORKFLOW_STEPS.map((step) => (
            <div key={step.num} className="border-t border-slate-500/25 pt-4 space-y-1.5">
              <div className="font-mono text-xs font-semibold text-[#00E5FF] tabular-nums">{step.num}</div>
              <h3 className="font-display text-base font-semibold text-white">{step.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{step.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Supported Platforms */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14 border-t border-slate-500/15">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Supported platforms
          </h2>
          <Link
            to="/platforms"
            className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676] inline-flex items-center gap-1"
          >
            Platform details
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="surface-card rounded-2xl p-5 sm:p-6 flex items-start gap-3.5">
            <Smartphone className="w-5 h-5 text-[#00E676] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">Google Play Store</h3>
              <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                Checks AndroidManifest.xml, Gradle SDK targets, network security flags, and Data Safety readiness for Native Android, Flutter, and React Native apps.
              </p>
            </div>
          </div>
          <div className="surface-card rounded-2xl p-5 sm:p-6 flex items-start gap-3.5">
            <Smartphone className="w-5 h-5 text-[#00E5FF] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">Apple App Store</h3>
              <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                Checks Info.plist usage descriptions, App Transport Security, PrivacyInfo.xcprivacy declarations, and review readiness for Native iOS, Flutter, and React Native apps.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Short FAQ */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14 border-t border-slate-500/15">
        <div className="max-w-3xl">
          <div className="flex items-end justify-between gap-4 mb-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              FAQ
            </h2>
            <Link
              to="/faq"
              className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676] whitespace-nowrap"
            >
              All questions
            </Link>
          </div>

          <div className="divide-y divide-slate-500/20 border-t border-b border-slate-500/20">
            {HOME_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="font-medium text-white text-sm sm:text-base">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#00E5FF] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-sm text-slate-300 leading-relaxed pr-6">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Quiet Closing CTA */}
      <section className="max-w-5xl mx-auto px-5 sm:px-8 pt-4 pb-6">
        <div className="surface-card rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Ready to check your next release?
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Create an account and generate an evidence-based readiness report.
            </p>
          </div>
          <Link
            to={startHref}
            className="btn-brand rounded-full px-7 py-3 text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            Get Started
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
