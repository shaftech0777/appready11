import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';

type DocTab = 'endpoints' | 'schema' | 'openapi';

const ENDPOINTS = [
  ['GET', '/api/v1/health', 'Health check, rule engine version, and optional integration status'],
  ['GET', '/api/v1/dashboard', 'Dashboard KPI summary and recent assessments'],
  ['POST', '/api/v1/applications', 'Create mobile application profile (Zod validated)'],
  ['GET', '/api/v1/applications', 'List workspace applications'],
  ['GET', '/api/v1/applications/:id', 'Fetch application with latest questionnaire, repositories, and assessments'],
  ['PATCH', '/api/v1/applications/:id', 'Update application metadata'],
  ['DELETE', '/api/v1/applications/:id', 'Delete application and associated local records'],
  ['GET', '/api/v1/questionnaires', 'Retrieve dynamic conditional questionnaire definition'],
  ['POST', '/api/v1/questionnaires/submit', 'Validate and save conditional questionnaire answers'],
  ['GET', '/api/v1/samples', 'List synthetic Android, iOS, and Flutter sample projects'],
  ['GET', '/api/v1/samples/:sampleId/zip', 'Download sample project as real .zip archive'],
  ['POST', '/api/v1/repositories/sample', 'Attach a synthetic sample project to an application'],
  ['POST', '/api/v1/repositories/upload', 'Upload & safely inspect a .zip source archive (15 MB max)'],
  ['POST', '/api/v1/repositories/github', 'Fetch & inspect a public GitHub repo (SSRF guarded)'],
  ['PATCH', '/api/v1/repositories/:id/platform', 'Override detected framework/platform classification'],
  ['POST', '/api/v1/assessments', 'Enqueue async assessment pipeline (returns HTTP 202)'],
  ['GET', '/api/v1/assessments', 'List assessments with optional ?applicationId filter'],
  ['GET', '/api/v1/assessments/:id/status', 'Poll background job steps & explicit status transitions'],
  ['GET', '/api/v1/assessments/:id/results', 'Fetch complete findings, evidence, risk summary, and AI notes'],
  ['POST', '/api/v1/assessments/:id/explain', 'Generate optional Gemini explanation (or deterministic fallback)'],
  ['GET', '/api/v1/reports/:id', 'Retrieve structured assessment report JSON'],
  ['GET', '/api/v1/reports/:id/pdf', 'Generate and download PDF assessment report'],
  ['GET', '/api/v1/policies', 'Retrieve Google Play, Apple, and internal policy references'],
  ['GET', '/api/v1/rules', 'Retrieve deterministic compliance rule inventory'],
];

export function DocsView() {
  const [tab, setTab] = useState<DocTab>('endpoints');
  const [schemaSql, setSchemaSql] = useState('');
  const [openApi, setOpenApi] = useState('');

  useEffect(() => {
    if (tab === 'schema' && !schemaSql) {
      void api.getSchemaSql().then(setSchemaSql).catch(() => setSchemaSql('Unable to load SQL schema file.'));
    }
    if (tab === 'openapi' && !openApi) {
      void api.getOpenApiYaml().then(setOpenApi).catch(() => setOpenApi('Unable to load OpenAPI spec.'));
    }
  }, [tab, schemaSql, openApi]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          API &amp; Database Documentation
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Versioned REST API contract under <span className="font-mono text-xs">/api/v1</span>, Supabase PostgreSQL migration DDL with RLS, and OpenAPI 3.1 specification.
        </p>
      </div>

      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
        {(
          [
            { id: 'endpoints', label: 'REST Endpoints' },
            { id: 'schema', label: 'PostgreSQL Schema (SQL)' },
            { id: 'openapi', label: 'OpenAPI 3.1 Spec' },
          ] as Array<{ id: DocTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'endpoints' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 w-24">Method</th>
                <th className="py-3 px-4">Endpoint</th>
                <th className="py-3 px-4">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {ENDPOINTS.map(([method, endpoint, purpose]) => (
                <tr key={`${method}-${endpoint}`}>
                  <td className="py-2.5 px-4 font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                    {method}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {endpoint}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">{purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'schema' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-5 overflow-x-auto">
          <pre className="font-mono text-xs leading-relaxed whitespace-pre">{schemaSql || 'Loading...'}</pre>
        </div>
      )}

      {tab === 'openapi' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-5 overflow-x-auto">
          <pre className="font-mono text-xs leading-relaxed whitespace-pre">{openApi || 'Loading...'}</pre>
        </div>
      )}
    </div>
  );
}
