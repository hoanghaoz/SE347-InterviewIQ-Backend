# Admin console

Three admin-only pages: LLM token usage and estimated cost, the shared question
bank (CRUD), and a read-only user list. The work started test-first: the specs
listed at the bottom were written before any implementation.

## Roles

- `UserRole.ADMIN` already existed (schema, JWT `role` claim, `RolesGuard`) but no
  route was admin-only. Every new admin route uses `@Auth([CommonUserRole.ADMIN])`.
- Registration always creates `USER`. The first admin is promoted from the command
  line: `npm run admin:promote -- <email>` (never through the seed, which wipes
  every table). The new role reaches the browser at the next token refresh or login.
- The frontend hides admin links from non-admins and shows the 404 page on admin
  URLs. This is UX only: the backend guard is the real check.

## Data model (migration `20261219120000_add_admin_console`, additive only)

| Table                        | Purpose                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `system_question_bank_items` | Shared bank. `content_hash` is unique (same normalization as the personal bank). `created_by_id` → `users.id`, `ON DELETE SET NULL`.       |
| `llm_usage_logs`             | One row per `ILlmProvider` call after fallback: provider, model, purpose, input/output tokens, latency, success. Never prompts or outputs. |

Rollback: `DROP TABLE llm_usage_logs; DROP TABLE system_question_bank_items;`
(no existing table changes).

## LLM usage recording

`LlmModule` binds `ILlmProvider` to `UsageRecordingLlmProvider`, a decorator around
the existing fallback provider. After every call it records one `LlmUsageEntry`
through `ILlmUsageRecorder` (Prisma implementation). Recording failures are logged
and swallowed: the business call never fails because of telemetry. The playground
calls vendors directly (`LLM_PROVIDER_LOOKUP`) and is not recorded.

### Who made the call

Each entry carries `userPublicId`, read from an `AsyncLocalStorage` context
(`shared/llm/llm-caller-context.ts`). The global `LlmCallerInterceptor` (registered by
`LlmModule`) fills it from `request.user.sub`, which `JwtAuthGuard` sets before
interceptors run. The scoring worker has no HTTP request, so it wraps its
`evaluateSession` call in `runWithLlmCaller(job.data.userId, ...)`. The recorder looks
the internal id up and stores `llm_usage_logs.user_id`; an unknown user or no context
stores NULL (rows from before this feature are NULL too, as is a row whose user was
deleted: FK `ON DELETE SET NULL`).

Cost = `input × inputUsdPerMillion / 1e6 + output × outputUsdPerMillion / 1e6`, from
the static table `LLM_PRICES` in `modules/llm-usage/domain/llm-pricing.ts`. A model
missing from the table is reported as unpriced (`unpricedCalls`), never guessed.
The figure is an estimate; the vendor invoice is the source of truth.

## API

All responses use `ApiSuccessResponse<T>`; pages are `PageResult<T>`.

| Method | Path                                                                         | Role        | Notes                                                                                                         |
| ------ | ---------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/admin/llm-usage/summary?days=30&userPublicId`                          | ADMIN       | `days` 1–90, whole UTC days, today included. Totals, by purpose, by provider/model, zero-filled daily series. |
| GET    | `/api/admin/llm-usage/logs?pageNumber&pageSize&purpose&success&userPublicId` | ADMIN       | Newest first, cost and caller per call.                                                                       |
| GET    | `/api/admin/system-questions?pageNumber&pageSize&domain&difficulty&search`   | ADMIN       | Includes `createdByEmail`.                                                                                    |
| POST   | `/api/admin/system-questions`                                                | ADMIN       | `{content, domain, difficulty}`. 409 on duplicate content.                                                    |
| PATCH  | `/api/admin/system-questions/:itemPublicId`                                  | ADMIN       | Any subset; 400 when empty, 404 unknown id, 409 duplicate.                                                    |
| DELETE | `/api/admin/system-questions/:itemPublicId`                                  | ADMIN       | 404 unknown id. Sessions that already copied the question keep it.                                            |
| GET    | `/api/question-bank/system?...`                                              | USER, ADMIN | Shared bank for the question picker, without admin info.                                                      |
| POST   | `/api/interview-session/:id/questions/from-bank`                             | USER, ADMIN | New optional `source: PERSONAL \| SYSTEM` (default `PERSONAL`, old clients unchanged).                        |
| GET    | `/api/admin/users?pageNumber&pageSize&search&role`                           | ADMIN       | `search` matches email or full name. Includes CV and interview counts. Read-only.                             |

## Frontend

Routes `/admin/users`, `/admin/llm-usage`, `/admin/question-bank` inside
`ProtectedRoute` → `AdminRoute`. The question picker of the interview room gets a
"Ngân hàng chung" tab that reads `/question-bank/system` and sends
`source: 'SYSTEM'`.

## Ownership to confirm with the team

This feature touches code owned by other tracks: `shared/llm` (Luồng 2), Prisma
schema and migrations (Luồng 5), `question-bank` and auth roles, `MainLayout` and
the question picker (frontend). Review before merging; the migration must be
applied to production with `prisma migrate deploy` before the backend deploy.

## Test-first specs

Backend: `src/admin-routes.spec.ts`, `shared/llm/usage-recording-llm.provider.spec.ts`,
`modules/llm-usage/domain/llm-pricing.spec.ts`,
`modules/llm-usage/application/services/llm-usage.service.spec.ts`,
`modules/question-bank/application/services/system-question-bank.service.spec.ts`,
`modules/question-bank/application/services/question-bank.service.spec.ts` (source SYSTEM),
`modules/admin-users/application/services/admin-user.service.spec.ts`.

Frontend: `routes/AdminRoute.test.tsx`, `services/adminService.test.ts`,
`services/systemQuestionBankService.test.ts`.
