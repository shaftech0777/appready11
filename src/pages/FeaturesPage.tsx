import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  FileCode2,
  FileText,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const CAPABILITIES = [
  {
    icon: FileCode2,
    title: 'Android & iOS Static Source Analysis',
    detail:
      'Parses AndroidManifest.xml, network_security_config.xml, build.gradle, libs.versions.toml, Info.plist, PrivacyInfo.xcprivacy, and entitlements using structured XML/plist parsers. Explicitly flags malformed XML and unsupported binary plists (bplist00) as requiring review.',
  },
  {
    icon: Cpu,
    title: 'Multi-Signal Platform & Framework Detection',
    detail:
      'Identifies Native Android, Native iOS, Flutter, and React Native structures from file inventories and manifest signals—while allowing manual override when monorepos contain multiple targets.',
  },
  {
    icon: ShieldCheck,
    title: 'Store Policy Checks',
    detail:
      'Separates Google Play and Apple App Store policy checks (account deletion, privacy policies, tracking transparency, permissions, SDK declarations) from internal engineering standards.',
  },
  {
    icon: ShieldAlert,
    title: 'Technical Security Checks',
    detail:
      'Inspects cleartext traffic settings, exported components, debug flags, insecure storage indicators, and HTTP transport exceptions without executing any uploaded code.',
  },
  {
    icon: Sparkles,
    title: 'Evidence-Based Risk Classification',
    detail:
      'Classifies each assessment into LOW, MODERATE, HIGH, CRITICAL, or INSUFFICIENT_EVIDENCE using deterministic severities and coverage transparency—never invented approval probabilities.',
  },
  {
    icon: Sparkles,
    title: 'Groq AI Plain-Language Explanations',
    detail:
      'Generates readable executive summaries, why-it-matters context, platform preparation notes, and practical remediation steps strictly from deterministic findings. Falls back cleanly to rule-engine summaries when unavailable.',
  },
  {
    icon: FileText,
    title: 'Paginated PDF Readiness Reports',
    detail:
      'Produces downloadable PDF reports via authenticated endpoints containing policy references, clickable official links, finding kinds, evidence locations, rule versions, and page numbering.',
  },
  {
    icon: History,
    title: 'Assessment History & Repeat Scans',
    detail:
      'Track every run per application with pagination, filtering, and stored risk summaries so teams can verify fixes across release candidates.',
  },
  {
    icon: Lock,
    title: 'Hardened Archive & GitHub Ingestion',
    detail:
      'Defends against path traversal (including raw central-directory headers), ZIP bombs, symlinks, excessive nesting, SSRF to private IPs, and unbounded archive downloads.',
  },
];

export function FeaturesPage() {
  return (
    <PublicLayout>
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-14 pb-12">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
            Platform capabilities
          </h1>
          <p className="mt-3 text-base text-slate-300 leading-relaxed">
            AppReady AI combines static configuration parsing, conditional questionnaires, and deterministic rules so developers catch potential submission risks early.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <article key={cap.title} className="surface-card rounded-2xl p-6 flex flex-col">
                <div className="w-10 h-10 rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center text-[#00E5FF] mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-display text-lg font-semibold text-white">{cap.title}</h2>
                <p className="mt-2 text-sm text-slate-300/90 leading-relaxed">{cap.detail}</p>
              </article>
            );
          })}
        </div>

        <div className="mt-14 surface-card-glow rounded-3xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Ready to evaluate your app?</h2>
            <p className="mt-1 text-sm text-slate-300">Run a full assessment from questionnaire to downloadable PDF.</p>
          </div>
          <Link to="/applications/new" className="btn-brand rounded-full px-7 py-3 text-sm font-bold inline-flex items-center gap-2">
            Start Assessment
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
