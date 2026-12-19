import { useState } from 'react';
import { BookOpen, Code2, Copy, Check } from 'lucide-react';
import { api } from '../lib/api.ts';

const DOC_SECTIONS = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    content:
      'Create an account (or open the demo workspace when DATABASE_MODE=demo), create an application profile, complete the dynamic questionnaire, submit source code, and launch an assessment. AppReady AI evaluates readiness before store submission—it never guarantees approval by Google or Apple.',
  },
  {
    id: 'applications',
    title: 'Creating an Application',
    content:
      'Applications hold your app metadata, optional bundle/package ID, category, target platform (Android, iOS, or Both), questionnaire history, repository submissions, and assessment runs.',
  },
  {
    id: 'source-submission',
    title: 'Source Submission',
    content:
      'Submit a .zip source archive (up to 15 MB), provide a public https://github.com/owner/repo URL, or attach one of the built-in synthetic sample projects. Archives are statically inspected without executing code and protected against path traversal, symlinks, ZIP bombs, and private-network SSRF.',
  },
  {
    id: 'assessments',
    title: 'Assessments & Polling',
    content:
      'Assessments run asynchronously through a durable job lifecycle: PENDING → VALIDATING → QUEUED → ANALYZING → EVALUATING → optional GENERATING_EXPLANATIONS → GENERATING_REPORT → COMPLETED or FAILED. Duplicate requests for identical active inputs return the active job instead of creating duplicates.',
  },
  {
    id: 'findings',
    title: 'Understanding Findings',
    content:
      'Each rule outputs PASS, FAIL, NEEDS_REVIEW, or NOT_APPLICABLE, categorized as store_policy, technical_security, or informational. When files or declarations are missing, rules return NEEDS_REVIEW instead of assuming compliance. Gemini Helium explanations remain separate and never overwrite deterministic verdicts.',
  },
  {
    id: 'reports',
    title: 'PDF Reports',
    content:
      'Reports are downloadable through GET /api/v1/reports/:id/pdf using your authenticated Bearer token. Each report includes page numbers, clickable official policy links, rule engine/policy snapshot versions, risk breakdown, and evidence paths.',
  },
  {
    id: 'auth',
    title: 'Authentication & Accounts',
    content:
      'In Supabase mode, registration, login, email verification, password reset, and persistent sessions are handled exclusively by Supabase Auth using public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Protected API calls send Authorization: Bearer <access_token> and verify identity through /api/v1/auth/me.',
  },
  {
    id: 'platforms',
    title: 'Supported Platforms',
    content:
      'Supported frameworks include Native Android (Kotlin/Java/Gradle/libs.versions.toml), Native iOS (Swift/Obj-C/Info.plist/PrivacyInfo.xcprivacy/Entitlements), Flutter, and React Native.',
  },
  {
    id: 'limitations',
    title: 'Known Limitations',
    content:
      'Static analysis inspects configuration files and selected source indicators only—it cannot verify server-side privacy behavior, live hosted privacy policy URLs, or runtime UI consent prompts. Private GitHub repositories require uploading a .zip archive. Binary Apple plists (bplist00) are flagged for manual review.',
  },
];

export function DocumentationContent() {
  const [activeDoc, setActiveDoc] = useState(DOC_SECTIONS[0].id);
  const [specView, setSpecView] = useState<'none' | 'openapi' | 'schema'>('none');
  const [specContent, setSpecContent] = useState('');
  const [copied, setCopied] = useState(false);

  const loadSpec = async (kind: 'openapi' | 'schema') => {
    setSpecView(kind);
    setSpecContent('Loading...');
    try {
      const text = kind === 'openapi' ? await api.getOpenApiYaml() : await api.getSchemaSql();
      setSpecContent(text);
    } catch {
      setSpecContent('Unable to load specification from backend.');
    }
  };

  const copySpec = async () => {
    if (!specContent) return;
    await navigator.clipboard.writeText(specContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const current = DOC_SECTIONS.find((s) => s.id === activeDoc) ?? DOC_SECTIONS[0];

  return (
    <div className="space-y-6 animate-surface">
      <div>
        <h1 className="font-display text-3xl font-bold text-white tracking-tight">Documentation</h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Practical guide to workflows, findings, authentication, and backend API specifications.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 space-y-2">
          <div className="surface-card rounded-2xl p-3 space-y-1">
            {DOC_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  setActiveDoc(sec.id);
                  setSpecView('none');
                }}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  specView === 'none' && activeDoc === sec.id
                    ? 'bg-[#00E5FF]/15 text-[#00F0FF]'
                    : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                }`}
              >
                {sec.title}
              </button>
            ))}
          </div>

          <div className="surface-card rounded-2xl p-3 space-y-1">
            <div className="px-3.5 py-1.5 text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5" />
              Backend specs
            </div>
            <button
              type="button"
              onClick={() => void loadSpec('openapi')}
              className={`w-full text-left px-3.5 py-2 rounded-xl text-sm font-medium cursor-pointer transition-colors ${
                specView === 'openapi' ? 'bg-[#00E676]/15 text-[#00E676]' : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
              }`}
            >
              OpenAPI 3.1 Spec
            </button>
            <button
              type="button"
              onClick={() => void loadSpec('schema')}
              className={`w-full text-left px-3.5 py-2 rounded-xl text-sm font-medium cursor-pointer transition-colors ${
                specView === 'schema' ? 'bg-[#00E676]/15 text-[#00E676]' : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
              }`}
            >
              Supabase SQL Schema
            </button>
          </div>
        </aside>

        <article className="lg:col-span-8 surface-card rounded-2xl p-6 sm:p-8">
          {specView === 'none' ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#00E5FF]">
                <BookOpen className="w-4 h-4" />
                Guide
              </div>
              <h2 className="font-display text-2xl font-bold text-white">{current.title}</h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{current.content}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-white">
                  {specView === 'openapi' ? 'OpenAPI 3.1 Specification' : 'Supabase PostgreSQL Schema'}
                </h2>
                <button
                  type="button"
                  onClick={() => void copySpec()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:text-[#00E676] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="surface-inset rounded-xl p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[540px] leading-relaxed">
                {specContent}
              </pre>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
