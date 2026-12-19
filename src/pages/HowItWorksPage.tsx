import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  FileCode2,
  FileText,
  FolderPlus,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const STEPS = [
  {
    num: '01',
    icon: FolderPlus,
    title: 'Create an application profile',
    description:
      'Enter your app name, optional bundle/package ID, category, description, and target distribution store (Google Play, Apple App Store, or both).',
  },
  {
    num: '02',
    icon: ClipboardList,
    title: 'Complete the dynamic questionnaire',
    description:
      'Answer conditional questions fetched directly from the backend API covering privacy disclosures, data collection, accounts, payments, and permissions.',
  },
  {
    num: '03',
    icon: FileCode2,
    title: 'Upload a ZIP archive or connect GitHub',
    description:
      'Submit a mobile source archive (max 15 MB) or paste a public GitHub repository URL. You can also load built-in synthetic sample projects to explore the workflow.',
  },
  {
    num: '04',
    icon: SearchCheck,
    title: 'Analyze source and configuration safely',
    description:
      'The server detects your framework and extracts structured evidence from manifests, Gradle configs, plists, privacy manifests, and entitlements without running code.',
  },
  {
    num: '05',
    icon: ShieldCheck,
    title: 'Evaluate deterministic compliance rules',
    description:
      'Each applicable rule emits PASS, FAIL, NEEDS_REVIEW, or NOT_APPLICABLE along with severity, confidence, and evidence references.',
  },
  {
    num: '06',
    icon: CheckCircle2,
    title: 'Review findings & optional AI explanations',
    description:
      'Filter findings by platform, severity, status, or finding kind. Request Groq AI plain-language guidance separately without altering rule verdicts.',
  },
  {
    num: '07',
    icon: FileText,
    title: 'Download your readiness PDF report',
    description:
      'Export a structured, authenticated PDF report with clickable official documentation URLs, policy snapshot versions, and prioritized next steps.',
  },
];

export function HowItWorksPage() {
  return (
    <PublicLayout>
      <section className="max-w-4xl mx-auto px-5 sm:px-8 pt-14 pb-12">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
            How AppReady AI works
          </h1>
          <p className="mt-3 text-slate-300 leading-relaxed">
            A transparent, seven-stage readiness workflow matching the exact backend assessment pipeline.
          </p>
        </div>

        <ol className="relative space-y-5 sm:space-y-6 before:absolute before:left-[19px] sm:before:left-[27px] before:top-4 before:bottom-4 before:w-px before:bg-gradient-to-b before:from-[#00F0FF]/50 before:via-[#00E676]/40 before:to-transparent">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <li key={step.num} className="relative pl-14 sm:pl-20">
                <div className="absolute left-0 top-1 w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl surface-card-glow flex items-center justify-center text-[#00E5FF]">
                  <Icon className="w-4 h-4 sm:w-6 sm:h-6" />
                </div>
                <div className="surface-card rounded-2xl p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 text-xs font-mono text-[#00E676] tabular-nums">
                    <span>Step {step.num}</span>
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-white mt-1.5">{step.title}</h2>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">{step.description}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-14 text-center">
          <Link to="/applications/new" className="btn-brand rounded-full px-8 py-3.5 text-sm sm:text-base font-bold inline-flex items-center gap-2">
            Start Your First Assessment
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
