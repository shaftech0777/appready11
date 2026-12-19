# AppReady AI — Frontend ↔ Backend Integration Contract

API Base URL: `/api/v1` (local dev: `http://localhost:3000/api/v1`)

> **Important:** AppReady AI provides pre-submission readiness assessments, **not** official store approval or legal certification.

## 1. Authentication & Modes

| Mode (`DATABASE_MODE`) | Behavior |
|---|---|
| `demo` | Local JSON workspace (`data/appready-store.json`). Requests are automatically scoped to `demo-user-01`. |
| `supabase` | Production mode. Every protected endpoint requires a valid Supabase JWT in `Authorization: Bearer <access_token>`. Missing or invalid tokens return `401 UNAUTHORIZED`. Cross-user access returns `403 FORBIDDEN`. |

Never send `ownerId` or `userId` in request bodies; ownership is always resolved server-side from the authenticated session.

## 2. Standard Headers & Envelope

- `Content-Type: application/json` (except multipart ZIP upload)
- `Authorization: Bearer <supabase_jwt>` (required in `supabase` mode)
- `X-Request-Id: <optional-correlation-id>` (echoed in response headers and `meta.requestId`)

### Success Responses
Existing flat keys (e.g., `application`, `applications`, `assessment`, `total`) are preserved for backward compatibility alongside `success: true` and `meta`:

```json
{
  "success": true,
  "applications": [],
  "total": 3,
  "meta": {
    "page": 1,
    "limit": 25,
    "totalPages": 1,
    "requestId": "9c21d1a2-..."
  }
}
```

### Error Responses
```json
{
  "success": false,
  "error": "Human-readable error message",
  "errorCode": "VALIDATION_ERROR",
  "details": [{ "field": "name", "message": "Required" }],
  "meta": { "requestId": "9c21d1a2-..." }
}
```

Error codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `UNPROCESSABLE_ENTITY` (422), `RATE_LIMITED` (429), `DEPENDENCY_UNAVAILABLE` (503), `INTERNAL_ERROR` (500).

## 3. Core Endpoints

| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/health` | No | Liveness, versions, `databaseMode`, `groqConfigured`, `groqStatus`, `groqModel` |
| `GET` | `/ready` | No | Persistence readiness (`200` or `503`) |
| `GET` | `/auth/me` | Yes | Current user profile |
| `POST` | `/auth/logout` | Optional | Best-effort server JWT revocation |
| `GET` | `/dashboard` | Yes | Aggregated workspace metrics including `pendingAssessments` |
| `GET/PATCH` | `/profile` | Yes | Read/update display name and email |
| `POST` | `/workspace/reset` | Yes | `demo` + non-production only (`403` otherwise) |
| `GET/POST` | `/applications` | Yes | Paginated list (`page`, `limit`, `sort`, `order`, `search`) / create |
| `GET/PATCH/DELETE` | `/applications/:id` | Yes | Details / update / cascade delete |
| `GET` | `/applications/:id/questionnaire` | Yes | Platform-filtered questions + saved history |
| `GET` | `/questionnaires?platform=both` | No | Dynamic questionnaire schema |
| `POST` | `/questionnaires/submit` | Yes | Validate & persist answers |
| `GET` | `/samples` | No | List synthetic sample projects |
| `GET` | `/samples/:sampleId/zip` | No | Download sample ZIP |
| `POST` | `/repositories/sample` | Yes | Attach sample project |
| `POST` | `/repositories/upload` | Yes | Multipart `.zip` upload (`archive` field, max 15 MB) |
| `POST` | `/repositories/github` | Yes | Public GitHub repo URL inspection |
| `GET` | `/repositories/:id` | Yes | Metadata only (`extractedFiles` stripped) |
| `PATCH` | `/repositories/:id/platform` | Yes | Override detected platform |
| `POST` | `/assessments` | Yes | Enqueue durable job (`202` new, `200` deduplicated active job) |
| `GET` | `/assessments` | Yes | Paginated list (`applicationId`, `page`, `limit`, `order`) |
| `GET` | `/assessments/:id` | Yes | Full assessment record |
| `GET` | `/assessments/:id/status` | Yes | Poll job status & steps |
| `GET` | `/assessments/:id/results` | Yes | Complete findings, evidence & risk summary |
| `GET` | `/assessments/:id/findings` | Yes | Filter (`status`, `severity`, `platform`, `findingKind`) + paginate |
| `POST` | `/assessments/:id/explain` | Yes | Optional Groq AI explanation with deterministic fallback |
| `GET` | `/reports/:id` | Yes | Report JSON + PDF generation metadata history |
| `GET` | `/reports/:id/pdf` | Yes | Download PDF (`X-Content-Type-Options: nosniff`, `private, no-store`) |
| `GET` | `/policies`, `/policies/:id`, `/rules` | No | Official policy references & deterministic rule inventory |

## 4. Assessment Job Lifecycle & Polling

States:
`PENDING` → `VALIDATING` → `QUEUED` → `ANALYZING` → `EVALUATING` → *(optional)* `GENERATING_EXPLANATIONS` → `GENERATING_REPORT` → `COMPLETED` | `FAILED`.

Poll `GET /api/v1/assessments/:id/status` every 1.5–2 seconds until `jobStatus` is `COMPLETED` or `FAILED`.

Submitting identical `{ applicationId, submissionId, includeAiExplanation }` while an active job already exists returns HTTP `200` with `deduplicated: true` and the existing `assessmentId` / `jobId`.

## 5. Finding Classification & AI Guarantee

- `findingKind`: `'store_policy' | 'technical_security' | 'informational'`
- `status`: `'PASS' | 'FAIL' | 'NEEDS_REVIEW' | 'NOT_APPLICABLE'`
- Groq AI explanations (default model: `openai/gpt-oss-20b`) only summarize existing deterministic findings. Missing keys, timeouts, rate limits, malformed JSON, or schema mismatches fall back cleanly to `source: 'deterministic_fallback'` without changing rule verdicts. Historic database rows may still carry `source: 'gemini'`.

## 6. Quick Examples

### cURL — ZIP Upload
```bash
curl -X POST http://localhost:3000/api/v1/repositories/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "applicationId=$APP_ID" \
  -F "archive=@./my-app.zip"
```

### cURL — Filtered Findings
```bash
curl "http://localhost:3000/api/v1/assessments/$ASM_ID/findings?status=FAIL&findingKind=store_policy&page=1&limit=20" \
  -H "Authorization: Bearer $TOKEN"
```

### TypeScript — Start & Poll Assessment
```ts
const headers = {
  'Content-Type': 'application/json',
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

const startRes = await fetch('/api/v1/assessments', {
  method: 'POST',
  headers,
  body: JSON.stringify({ applicationId, submissionId, includeAiExplanation: true }),
});
const { assessmentId } = await startRes.json();

let status = 'PENDING';
while (status !== 'COMPLETED' && status !== 'FAILED') {
  await new Promise((r) => setTimeout(r, 1500));
  const poll = await fetch(`/api/v1/assessments/${assessmentId}/status`, { headers }).then((r) => r.json());
  status = poll.jobStatus;
}
```
