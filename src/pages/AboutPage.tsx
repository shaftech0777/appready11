import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

export function AboutPage() {
  return (
    <PublicLayout>
      <article className="max-w-4xl mx-auto px-5 sm:px-8 pt-12 pb-16 space-y-12">
        <header className="space-y-4 max-w-2xl">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-white tracking-tight [text-wrap:balance]">
            Built around verifiable evidence, not guesswork
          </h1>
          <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
            AppReady AI helps mobile developers and release teams identify likely Google Play and Apple App Store readiness issues before submitting a build for official review.
          </p>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-8 border-t border-slate-500/15 pt-10">
          <div className="space-y-3">
            <h2 className="font-display text-xl font-semibold text-white">Why deterministic rules come first</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Compliance checks should be reproducible. Every Pass, Fail, Needs Review, or Not Applicable status in AppReady AI comes from a versioned deterministic rule engine inspecting declared questionnaire answers and extracted configuration evidence.
            </p>
          </div>
          <div className="space-y-3">
            <h2 className="font-display text-xl font-semibold text-white">How AI assists the report</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              When configured on the backend, Groq AI translates those fixed rule findings into plain-language summaries, risk context, platform submission tips, and remediation steps. It cannot alter verdicts, invent policy citations, or hide missing evidence.
            </p>
          </div>
        </section>

        <section className="surface-card rounded-2xl p-7 space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">Scope &amp; explicit limitations</h2>
          <ul className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <li>AppReady AI is an independent pre-submission readiness tool, not affiliated with Google LLC or Apple Inc.</li>
            <li>Assessments do not certify compliance, replace legal advice, or guarantee store approval.</li>
            <li>Automated inspection focuses on static project configuration files and questionnaire disclosures; backend APIs, runtime UX, and third-party SDK server behavior still require manual review.</li>
          </ul>
        </section>

        <div className="flex flex-wrap items-center gap-4 border-t border-slate-500/15 pt-8">
          <Link
            to="/register"
            className="btn-brand rounded-full px-7 py-3 text-sm font-bold inline-flex items-center gap-2"
          >
            Create Account
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/documentation"
            className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676]"
          >
            Read technical documentation
          </Link>
        </div>
      </article>
    </PublicLayout>
  );
}
