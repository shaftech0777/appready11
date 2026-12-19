import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

const FAQ_GROUPS = [
  {
    heading: 'Readiness & Store Policies',
    items: [
      {
        q: 'Does AppReady AI guarantee Google Play or Apple App Store approval?',
        a: 'No. AppReady AI provides pre-submission readiness assessments based on declared answers and static file evidence. Official store review decisions belong exclusively to Google and Apple.',
      },
      {
        q: 'Why are some checks marked Needs Review instead of Pass or Fail?',
        a: 'Static files cannot verify runtime consent prompts, server-side retention, or live privacy policy URLs. Whenever required evidence is missing or unreadable (for example, a binary plist), the rule stays marked Needs Review so nothing is silently assumed compliant.',
      },
      {
        q: 'Are policy references official?',
        a: 'Policy references link directly to public Google Play Developer Policy and Apple App Store Review Guidelines documentation. Always verify current effective dates inside Play Console and App Store Connect before release.',
      },
    ],
  },
  {
    heading: 'Source Analysis & Security',
    items: [
      {
        q: 'Do you execute or compile my mobile app code?',
        a: 'Never. ZIP uploads and public GitHub archives are parsed strictly as static text, XML, Gradle, and plist files in memory with size, nesting-depth, compression-ratio, and path-safety checks.',
      },
      {
        q: 'Can I submit a private GitHub repository?',
        a: 'Direct GitHub URL fetching currently supports public https://github.com/owner/repo repositories only. For private projects, export a ZIP archive of the configuration files you want evaluated.',
      },
      {
        q: 'What frameworks are detected automatically?',
        a: 'AppReady AI detects Native Android (Kotlin/Java/Gradle), Native iOS (Swift/Obj-C/Xcode), Flutter, and React Native / Expo project layouts.',
      },
    ],
  },
  {
    heading: 'AI Explanations & Reports',
    items: [
      {
        q: 'How does Groq AI work inside AppReady AI?',
        a: 'After the deterministic rule engine finishes evaluating your findings, an optional backend-only Groq request generates a plain-language executive summary, risk explanations, platform preparation tips, and remediation steps grounded strictly in those findings.',
      },
      {
        q: 'Can Groq AI invent findings or change a rule verdict?',
        a: 'No. Any finding ID not present in the deterministic assessment is discarded, and rule verdicts, severities, and evidence paths are never altered by the AI layer.',
      },
      {
        q: 'What happens if the AI service is unavailable or unconfigured?',
        a: 'Your assessment still completes normally. The report clearly labels the narrative as a deterministic rule-engine summary rather than pretending it was AI-generated.',
      },
    ],
  },
];

export function FaqPage() {
  const [openKey, setOpenKey] = useState<string | null>('Readiness & Store Policies-0');

  return (
    <PublicLayout>
      <section className="max-w-3xl mx-auto px-5 sm:px-8 pt-12 pb-16 space-y-12">
        <div className="space-y-3">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-white tracking-tight">
            Frequently asked questions
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Clear answers about how AppReady AI evaluates mobile applications, handles source code, and generates reports.
          </p>
        </div>

        {FAQ_GROUPS.map((group) => (
          <section key={group.heading} className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-white">{group.heading}</h2>
            <div className="divide-y divide-slate-500/20 border-t border-b border-slate-500/20">
              {group.items.map((item, idx) => {
                const key = `${group.heading}-${idx}`;
                const isOpen = openKey === key;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenKey(isOpen ? null : key)}
                      aria-expanded={isOpen}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="font-medium text-white text-sm sm:text-base">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#00E5FF] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 text-sm text-slate-300 leading-relaxed pr-8">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        <div className="surface-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Still have a question?</h3>
            <p className="text-xs text-slate-400 mt-1">Review the technical documentation or send us a message.</p>
          </div>
          <Link
            to="/contact"
            className="btn-outline-brand rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start"
          >
            Contact
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
