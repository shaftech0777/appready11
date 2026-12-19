# AppReady AI — Backend Architecture Audit

**Date:** 2026-12-19  
**Scope:** Existing AppReady AI backend (`server.ts`, `server/`, `shared/`, `docs/`, `tests/`)  
**Frontend Policy:** Existing React UI under `src/` is preserved without visual redesign or unrelated modifications.

## 1. Existing Architecture Summary

| Layer | Current File(s) | Status |
| --- | --- | --- |
| Entry & Routing | `server.ts` (Express 4 + Vite middleware) | Operational, lacks centralized auth, request IDs, structured logging, readiness check, pagination, and envelope standardization |
| Shared Contracts | `shared/types.ts`, `shared/validation.ts`, `shared/questionnaire.ts`, `shared/policies.ts` | Clean TypeScript contracts; missing `GENERATING_EXPLANATIONS` status, `findingCategory` separation (store policy vs technical security vs informational), and pagination schemas |
| Persistence | `server/store.ts` (local JSON file `data/appready-store.json`) | Demo-only; no repository interfaces, no `DATABASE_MODE=demo\|supabase` guard, no Supabase PostgreSQL client |
| Auth & Ownership | None enforced on API routes | Missing Supabase Auth JWT verification, `req.user` middleware, per-resource ownership checks (`401`/`403`), and protection on destructive routes (`POST /api/v1/workspace/reset`, `DELETE /api/v1/applications/:id`) |
| ZIP Ingestion | `server/zip-security.ts` | Good magic-byte, entry-count, size, symlink, raw local header path traversal, and compression ratio checks; missing explicit nesting-depth limit and central-directory traversal header check |
| GitHub Ingestion | `server/github-ingestion.ts` | Good `github.com` allowlist and manual redirect host check; missing DNS/private-IP resolution guard, streaming hard byte limit during download (currently uses `arrayBuffer()` after checking `content-length`), and finer error classification |
| Platform Detection | `server/platform-detector.ts` | Good multi-signal detection for Android, iOS, Flutter, React Native, multi-platform, and unknown |
| Static Analyzers | `server/analyzers/android-analyzer.ts`, `ios-analyzer.ts`, `cross-platform-analyzer.ts` | Uses regex parsing for XML/plist; missing `fast-xml-parser` structured XML parsing, binary plist (`bplist00`) explicit unsupported detection, Gradle version catalog (`libs.versions.toml`) inspection, and `NSPrivacyTrackingDomains` extraction |
| Rule Engine & Risk | `server/rule-engine.ts` | Deterministic 16-rule engine with transparent risk classification; needs explicit finding classification (`store_policy` vs `technical_security` vs `informational`), strict separation of Android vs iOS evidence, and more granular official store links / unverified flags |
| Groq AI Integration | `server/groq-explainer.ts` | Native `fetch` to `https://api.groq.com/openai/v1/chat/completions` with configurable `GROQ_MODEL` (default `openai/gpt-oss-20b`), `GROQ_ENABLED`, strict `json_schema` mode with `json_object` fallback, Zod validation, timeout, bounded retry with exponential backoff, SHA-256 cache, token usage tracking, hallucinated-ID stripping, and deterministic fallback |
| Background Jobs | `server/assessment-pipeline.ts` | In-process `setTimeout` async runner; loses queued jobs on restart, lacks duplicate job prevention, job locking/claiming, retry backoff, and `GENERATING_EXPLANATIONS` stage |
| PDF Reports | `server/pdf-generator.ts` | Generates multi-page PDF via `jsPDF`; lacks page numbering footer, clickable link annotations (`doc.textWithLink`), rule/policy version metadata table, and ownership protection |
| Docs & Schema | `docs/supabase-schema.sql`, `docs/openapi.yaml`, `docs/README.md` | Needs incremental safe migration (`docs/migrations/001_backend_stabilization.sql`) adding `assessment_jobs`, `assessment_explanations`, `questionnaire_submissions`, `assessment_reports`, composite indexes, and complete RLS policies |

## 2. Prioritized Stabilization Plan

1. **Configuration & Structured Logging (`server/config.ts`, `server/logger.ts`)**: Strict env validation (`DATABASE_MODE=demo|supabase`, `GROQ_MODEL=openai/gpt-oss-20b`, `GROQ_ENABLED`, `STORAGE_BUCKET`, `CORS_ORIGINS`, `LOG_LEVEL`), fail-fast on invalid production Supabase config (never silently fall back to JSON in `supabase` mode), request IDs, and secret-safe JSON logging (redacts `GROQ_API_KEY` and `gsk_*` strings).
2. **Repository Layer & Supabase Integration (`server/repositories/*`)**: Clean interfaces (`ApplicationRepository`, `QuestionnaireRepository`, `RepositorySubmissionRepository`, `AssessmentRepository`, `PolicyRepository`, `ReportRepository`, `UserRepository`, `JobQueueRepository`) with `demo` JSON adapter and real `@supabase/supabase-js` server adapter.
3. **Authentication & Ownership Middleware (`server/middleware/auth.ts`)**: Verified Supabase JWT extraction in `supabase` mode, explicit demo session context in `demo` mode, `401`/`403` enforcement on every user-owned resource, and protection of destructive routes (`workspace/reset` disabled outside demo mode or restricted to admin).
4. **Groq AI Hardening (`server/groq-explainer.ts`)**: Configurable model/enabled flags, timeout via `AbortController`, bounded exponential backoff on `429`/`5xx`/network/parse errors, prompt version hash (`2026.2.0`), in-memory explanation cache, token usage tracking, and mocked unit test suite (`tests/groq-explainer.test.ts`) covering every failure mode.
5. **Durable Background Jobs (`server/job-queue.ts`, `server/assessment-pipeline.ts`)**: Idempotent job deduplication, claim locks with lease expiry, retry limits with exponential backoff, restart recovery on boot (for pending/running jobs in both demo persistent store and PostgreSQL `assessment_jobs` table), and explicit `GENERATING_EXPLANATIONS` step.
6. **ZIP & GitHub Security (`server/zip-security.ts`, `server/github-ingestion.ts`)**: Central-directory + local header traversal checks, archive nesting-depth cap, DNS private-IP SSRF guard (`dns.lookup` checking RFC1918/loopback/link-local/IPv6 ULA), and streaming byte-counted GitHub zipball downloader enforcing hard limits *during* download.
7. **Analyzers & Compliance Accuracy**: `fast-xml-parser` for `AndroidManifest.xml`, `network_security_config.xml`, `Info.plist`, `.entitlements`, and `PrivacyInfo.xcprivacy`; explicit `bplist00` binary plist detection; `libs.versions.toml` Gradle catalog inspection; `NSPrivacyTrackingDomains` extraction; explicit `findingType` (`store_policy` / `technical_security` / `informational`) and strict platform evidence isolation.
8. **PDF, API Stabilization & Contracts**: Page numbering + clickable URLs in PDF reports, `/api/v1/health` + `/api/v1/ready`, `/api/v1/auth/me`, `/api/v1/auth/logout`, `/api/v1/applications/:id/questionnaire`, `/api/v1/repositories/:id`, `/api/v1/assessments/:id/findings`, pagination/filtering, CORS allowlist, incremental SQL migration, updated `docs/openapi.yaml`, and `docs/FRONTEND_BACKEND_CONTRACT.md`.

## 3. Repository Delivery Note

This container workspace is not initialized with a Git remote pointing to `github.com/shaftech0777/appready11` (`.git` directory is absent). All backend stabilization work is implemented and verified directly in this workspace so it can be synced or committed cleanly to the `backend/stabilization` branch once connected to Git.
