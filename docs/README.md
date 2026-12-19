# AppReady AI — Hackathon MVP

AppReady AI helps mobile developers evaluate submission readiness for **Google Play** and **Apple App Store** using dynamic conditional questionnaires, static Android and iOS source-code inspection, a deterministic TypeScript rule engine, optional Groq AI explanations, and downloadable PDF reports.

> **Disclaimer:** AppReady AI provides pre-submission readiness guidance only. It is not affiliated with Google or Apple, does not provide legal advice, and never guarantees store approval.

## Architecture Overview

```
React 19 + Vite + Tailwind v4 (SPA)
        │  REST /api/v1/*
Express TypeScript Backend (server.ts)
        ├── Zod Request Validation (shared/validation.ts)
        ├── ZIP Safety Guard & In-Memory Extractor (server/zip-security.ts)
        ├── Public GitHub Fetcher with SSRF Guards (server/github-ingestion.ts)
        ├── Multi-Signal Platform Detector (server/platform-detector.ts)
        ├── Static Analyzers
        │     ├── Android Analyzer (AndroidManifest.xml, Gradle, Kotlin/Java)
        │     ├── iOS Analyzer (Info.plist, PrivacyInfo.xcprivacy, Entitlements, Podfile)
        │     └── Cross-Platform Orchestrator (Flutter / React Native)
        ├── Deterministic Rule Engine & Risk Classifier (server/rule-engine.ts)
        ├── Optional Groq AI Explainer (api.groq.com, openai/gpt-oss-20b)
        ├── PDF Generator (jsPDF)
        └── Dual Persistence (Supabase PostgreSQL + Local JSON Demo Store)
```

## Database ERD (Future Supabase Migration)

Complete DDL + Row Level Security policies are provided in `docs/supabase-schema.sql`:

- `profiles` 1—* `applications`
- `applications` 1—* `application_platforms`
- `applications` 1—* `questionnaire_answers`
- `applications` 1—* `repository_submissions`
- `applications` 1—* `scan_jobs` 1—* `scan_findings`
- `applications` 1—* `assessments` 1—* `assessment_findings`
- `assessments` 1—* `reports`
- `policies` 1—* `policy_versions`, `policy_sources`

## Local Development & Verification

```bash
npm install
npm run dev      # Starts Express API + Vite frontend on http://localhost:3000
npm test         # Runs Vitest suite covering parsers, ZIP safety, rule engine, and PDF generation
npm run lint     # Runs TypeScript type checking
npm run build    # Builds production frontend assets
```

## Environment Variables

Copy `.env.example` to `.env`:

- `GROQ_API_KEY` *(optional)* — Server-side only key for plain-language Groq AI explanations. When unset, deterministic fallback explanations are shown.
- `GROQ_MODEL` *(optional)* — Defaults to `openai/gpt-oss-20b` (supports strict JSON schema output). Other Groq models automatically fall back to `json_object` mode with Zod validation.
- `GROQ_ENABLED` *(optional)* — Defaults to `true`. Set to `false` to disable external Groq API calls.
- `GITHUB_TOKEN` *(optional)* — Raises GitHub API rate limits for public repo inspection.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — Required when `DATABASE_MODE=supabase`. Run `docs/supabase-schema.sql` followed by `docs/migrations/001_backend_stabilization.sql` in the Supabase SQL Editor.

## Known Limitations

- Persistence currently uses a clearly labeled local server-side JSON store (`data/appready-store.json`) rather than a live Supabase PostgreSQL instance.
- GitHub integration supports public repositories only; private repositories require OAuth.
- Static parsing inspects configuration/manifests and selected source indicators — it cannot verify runtime UI flows, backend data handling, or live privacy policy URLs.
- Background job processing runs asynchronously in-process for the hackathon MVP and can be swapped with a durable queue later.

## Hackathon Demo Steps

1. Open **AppReady AI** and click **Open Workspace**.
2. Inspect the pre-seeded **FieldPulse Tracker (Sample Android)**, **QuietNote Journal (Sample iOS)**, and **LedgerMini (Clean Flutter Sample)** assessments.
3. Click **New Assessment**, create an app, complete the conditional bubble questionnaire, load a sample project (or download and re-upload its `.zip` archive), and run the live assessment.
4. Click **Explain Findings** for optional Groq AI summaries (or deterministic fallback).
5. Click **Download PDF Report** to export the evidence-based compliance report.
