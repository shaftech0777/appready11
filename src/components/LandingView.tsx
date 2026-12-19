import { ArrowRight, CheckCircle2, FileCode2, FileText, ShieldCheck } from 'lucide-react';
import { APPREADY_DISCLAIMER } from '../../shared/policies.ts';

interface LandingViewProps {
  onOpenWorkspace: () => void;
  onStartNewApp: () => void;
  onViewPolicies: () => void;
  onViewDocs: () => void;
}

export function LandingView({
  onOpenWorkspace,
  onStartNewApp,
  onViewPolicies,
  onViewDocs,
}: LandingViewProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8FAFC]/90 dark:bg-[#090D16]/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            AppReady AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#workflow" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#coverage" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Coverage
            </a>
            <button
              type="button"
              onClick={onViewPolicies}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Policies
            </button>
            <button
              type="button"
              onClick={onViewDocs}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              API Docs
            </button>
          </nav>

          <button
            type="button"
            onClick={onOpenWorkspace}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Workspace
          </button>
        </div>
      </header>

      <main id="top" className="animate-surface">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-4">
                Google Play &middot; Apple App Store &middot; Static Evidence Review
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] mb-6"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Check mobile store readiness before you submit.
              </h1>
              <p className="text-base md:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl mb-8">
                Combine a conditional compliance questionnaire with static Android and iOS
                source analysis to surface missing disclosures, risky manifest flags, and
                unverified evidence in one structured report.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onStartNewApp}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start Assessment
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenWorkspace}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Sample Projects
                </button>
              </div>
              <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 max-w-lg leading-relaxed">
                Provides pre-submission readiness guidance backed by deterministic rules. Not legal advice and never guarantees store approval.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900">
                <img
                  src="/src/assets/images/hero_compliance_blueprint_1797693370234.jpg"
                  alt="Android and iOS smartphones laid across clean architectural blueprint sheets"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column factual capability strip below hero split */}
          <div className="mt-14 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">16</div>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Deterministic compliance rules across Android, iOS, and shared checks</p>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">18</div>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Conditional questionnaire items adapting to platform and data practices</p>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">4</div>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Explicit outcomes: Pass, Fail, Needs review, and Not applicable</p>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">PDF</div>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Downloadable assessment report with evidence lines and official links</p>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320]">
          <div className="max-w-7xl mx-auto px-6 py-20">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                How an assessment moves from intake to report
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
                Every status decision is computed by transparent TypeScript rules. Missing files produce Needs review instead of assumed passes, and optional Gemini explanations never override rule outcomes.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-[#F8FAFC] dark:bg-[#090D16]">
                <p className="font-mono text-xs text-blue-700 dark:text-blue-400 mb-3">01. Dynamic Intake</p>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  Conditional questionnaire
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Capture accounts, deletion flows, personal data categories, payments, ads, UGC moderation, and audience declarations.
                </p>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-[#F8FAFC] dark:bg-[#090D16]">
                <p className="font-mono text-xs text-blue-700 dark:text-blue-400 mb-3">02. Safe Source Inspection</p>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  ZIP archive or public GitHub
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Validates archive structure without executing uploaded code. Parses AndroidManifest.xml, Gradle, Info.plist, PrivacyInfo.xcprivacy, Podfile, and cross-platform manifests.
                </p>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-[#F8FAFC] dark:bg-[#090D16]">
                <p className="font-mono text-xs text-blue-700 dark:text-blue-400 mb-3">03. Evidence &amp; PDF Report</p>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  Traceable findings &amp; export
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Review findings pinned to file paths and line numbers, inspect missing information, optionally generate plain-language Gemini summaries, and download a PDF report.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Coverage Split */}
        <section id="coverage" className="border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900">
                <img
                  src="/src/assets/images/editorial_code_review_1797693370526.jpg"
                  alt="Overhead architectural still life representing precision code analysis"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-4">
                Built for both native and cross-platform teams
              </h2>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
                Inspect native Android and iOS configuration directly, alongside Flutter and React Native project structures, while preserving full evidence provenance.
              </p>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                <div className="py-4 flex items-start gap-3">
                  <FileCode2 className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Android inspection</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">Permissions, debuggable flag, cleartext traffic, exported components, targetSdk, WebView settings, and SDK dependencies.</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">iOS inspection</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">Info.plist purpose strings, App Transport Security exceptions, PrivacyInfo.xcprivacy presence, entitlements, ATT indicators, and Podfile/SPM SDKs.</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Honest policy mapping</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">Links directly to official Google Play and Apple App Store portals without inventing policy identifiers or claiming unverified effective dates.</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-3">
                  <FileText className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">PostgreSQL schema &amp; OpenAPI ready</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">Includes local demo persistence plus ready-to-apply Supabase PostgreSQL DDL with Row Level Security and OpenAPI 3.1 contracts.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-display font-bold text-slate-900 dark:text-white">AppReady AI</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">{APPREADY_DISCLAIMER}</p>
          </div>
          <div className="flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400 shrink-0">
            <button type="button" onClick={onOpenWorkspace} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">Workspace</button>
            <button type="button" onClick={onViewPolicies} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">Policies</button>
            <button type="button" onClick={onViewDocs} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">API &amp; Schema</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
