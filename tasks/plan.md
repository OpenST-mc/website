# Implementation Plan: R2 temporary submission uploads

## Status and scope

Specification approved on 2026-12-20: `.docs/SPEC-r2-temporary-submission-uploads.md`.
The user approved this plan and `tasks/todo.md` on 2026-12-20.
Additional approved verification: measure 50 MiB multipart memory and test the exact expiry with a controlled clock.
Migrate archive and Wiki storage to R2 with strict seven-day download expiry and temporary review issue links.
Preserve authentication, the 50 MiB serialized multipart limit, historical Telegram downloads, and published archives.
Remote bucket creation and credential changes remain outside this plan.
The user separately authorized the scoped seven-day lifecycle rule and Worker deployment; both are complete.

The previous completed Litematic plan and tasks are preserved in:

- `.docs/PLAN-litematic-downloads-completed.md`
- `.docs/TASKS-litematic-downloads-completed.md`

## Architecture decisions

### Storage boundary

- Use a native Worker R2 binding, `SUBMISSION_BUCKET`, without an S3 client or new runtime dependencies.
- Generate a server-side UUID per attempt. Store objects under `submissions/tmp/<uuid>/` with fixed names:
  `archive.zip` or normalized `preview.png`, `preview.jpg`, `preview.jpeg`, and `preview.webp`.
- Serve `/tmp/submissions/<uuid>/<objectName>` on the existing API origin.
  Map only these exact paths to the temporary prefix; never expose bucket listing or arbitrary object keys.
- Archive submissions store ZIP and preview; Wiki submissions store ZIP only. Preserve existing package bytes.
  Write validated File/Blob objects to avoid R2 unknown-length stream incompatibilities and unnecessary extra copies.
- Calculate one seven-day UTC ISO `expiresAt` after validation, immediately before starting the writes.
  Store it as custom metadata alongside a safe download filename and authoritative media type.
- Await all required writes before success. Rejected or absent put results are failures.
  Partial uploads retain their expiry and lifecycle cleanup; do not introduce immediate deletion or a cleanup queue.
- After measuring concurrent multipart retention, admit one upload per isolate until its request completes or fails.
  Overlapping archive/Wiki requests are drained without buffering and return 503 with `Retry-After: 1`.
- Missing binding returns 503; R2 read/write failures return generic 502 responses with CORS headers.
  Never fall back to Telegram or include storage internals in error messages.

### Download boundary

- GET streams R2 object bodies; HEAD reads metadata only. Validate the method and exact path before storage access.
- Check stored expiry for every request. Missing/invalid expiry metadata, expired objects, and missing objects return 410.
- Use `Cache-Control: no-store` for temporary success and error responses.
  Include authoritative Content-Type, Content-Length, safe Content-Disposition, and `X-Content-Type-Options: nosniff`.
- HEAD responses, including errors, contain no body. Unsupported methods return 405 with `Allow: GET, HEAD, OPTIONS`.
- Keep existing global OPTIONS handling. Advertise HEAD in shared CORS methods without broadening allowed origins.
- Preserve the existing `/dl/` route and its Telegram configuration for historical links.
  Remove obsolete Telegram upload helpers only after both upload consumers migrate.

### HTTP contracts

Existing POST paths and multipart field names remain unchanged.

| Endpoint                                    | Input                                                             | Successful output                                                      |
| ------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `POST /api/archive-upload`                  | Existing auth; multipart `name`, `zip`, `preview`                 | `success: true`, `downloadUrl`, `previewUrl`, `expiresAt`              |
| `POST /api/wiki/submit-archive`             | Existing auth; multipart `file`, `title`, `path`, optional `body` | `success: true`, `issueNumber`, `html_url`, `downloadUrl`, `expiresAt` |
| `GET /tmp/submissions/<uuid>/<objectName>`  | Possession of an unexpired link                                   | Stored bytes                                                           |
| `HEAD /tmp/submissions/<uuid>/<objectName>` | Same path                                                         | Matching status/headers without body                                   |

`expiresAt` is a UTC ISO timestamp shared by an attempt's objects. Upload responses are not cacheable.
The archive client requires `success: true`, valid future expiry, and ZIP/preview URLs from the configured API origin,
using expected paths and the same upload UUID. Remove `filePath` and its fallback in the same migration slice.
Use the existing `{ error: string }` envelope for new storage/download errors.

| Condition                                            | Status           | Expected behavior                 |
| ---------------------------------------------------- | ---------------- | --------------------------------- |
| Invalid multipart/files or temporary path            | 400              | Reject input before writes        |
| Missing/rejected authorization                       | Existing 401/403 | No writes                         |
| Unsupported temporary-download method                | 405              | Advertise allowed methods         |
| Expired, missing, or invalid-metadata temporary file | 410              | No file bytes or caching          |
| Actual multipart body over 50 MiB                    | 413              | Do not trust Content-Length alone |
| Rate limited                                         | Existing 429     | No writes                         |
| Storage read/write failure                           | 502              | Generic CORS-enabled error        |
| Missing storage binding                              | 503              | Explicit error; no fallback       |

State-changing requests are unsafe to retry automatically. Neither uploads nor issue creation get write retries.
No idempotency key is accepted or implied by this change.

### Contributor and reviewer behavior

- Keep current components, styles, form fields, package metadata, and Markdown presentation.
- Archive issues include ZIP and preview links, seven-day validity, and the exact UTC expiry.
  Wiki issues include their ZIP link and expiry while retaining supplied custom text and existing authorship/labels.
- Require a valid issue URL in `OpenST-mc/Submissions/issues/<number>` before showing completion.
  Validate Wiki upstream issue fields before returning success as well.
- Preserve fields and selected files after errors; explain upload, malformed-response, and issue failures.
  For unknown issue outcomes, instruct the contributor to check existing submissions before retrying.
- Issue failure leaves stored objects under their original expiry.
  Do not delete files after an indeterminate issue result, which may already reference them.

### Configuration and lifecycle

- Bind `SUBMISSION_BUCKET` to `openst` in Wrangler, using the existing bucket name confirmed by the user on 2026-12-20.
  Keep development R2 bindings local by default. Remote bucket settings still require operator verification.
- Document a private bucket and a lifecycle rule deleting objects under `submissions/tmp/` after seven days.
  Preserve unrelated lifecycle rules; custom expiry metadata alone does not configure automatic deletion.
- Application access ends at expiry even if asynchronous lifecycle deletion runs later.
- Do not claim production readiness until an operator verifies the actual binding and lifecycle rule.

## Dependency order and task index

1. Isolated R2 storage and expiry behavior.
2. Temporary download route, depending on 1.
3. Authenticated archive upload migration, depending on 2.
4. Wiki package and issue resource migration, depending on 3.
5. Website upload contract and review links, depending on 3 and 4.
6. Contributor recovery and completion verification, depending on 5.
7. Binding configuration and operator instructions, depending on 2, 4, and 6.
8. Final regression, browser, packaging, and build checks, depending on 7.

Acceptance criteria, affected files, and per-task commands are in `tasks/todo.md`.
Use failing tests first, minimal implementation second, then focused checks.
Keep slices compilable and update affected tests with their behavior changes; do not deploy intermediate slices.
Report verification evidence after tasks 2, 4, and 6. Pause if a checkpoint fails or a decision changes approved scope.
Work sequentially; no sub-agent work is needed. Save local atomic commits only after relevant checks pass.

## Risks and mitigations

| Risk                                    | Mitigation                                                              |
| --------------------------------------- | ----------------------------------------------------------------------- |
| Lifecycle deletion lags link expiry     | Check stored expiry on every request and disable caching                |
| Lifecycle not configured remotely       | Operator checklist; explicitly report remote setup as pending           |
| R2 stream writes require known length   | Write validated File/Blob objects; stream downloads                     |
| Partial two-file upload                 | Require all writes for success; partial objects share lifecycle cleanup |
| Issue timeout after successful creation | No automatic retry/deletion; explain checking existing issues           |
| Historical download regression          | Separate route and retained legacy tests                                |
| In-memory fake hides runtime behavior   | Worker dry run and local R2 smoke check; report skipped runtime checks  |
| Unrelated work exists                   | Preserve content submodule changes and earlier GitHub draft             |

## Verification

```bash
pnpm test -- test/workers/worker-storage.test.ts test/workers/worker-download.test.ts
pnpm test -- test/workers/worker-upload.test.ts test/workers/worker-review.test.ts test/workers/worker-wiki.test.ts
pnpm test -- test/contracts/schema.test.ts test/ui/submission.test.tsx
pnpm test -- test/auth/upload-token.test.ts test/auth/proxy-sign.test.ts test/http/upstream-errors.test.ts test/files/upload.test.ts
pnpm test
pnpm run check:types
pnpm run lint
pnpm run format:check
pnpm run check:emoji
pnpm run worker:check
pnpm run build
pnpm exec playwright test e2e/submission.spec.ts
```

Run historical route tests during the download checkpoint too.
Browser verification uses the built site and controlled services, checks network outcomes and unexpected console errors,
and retains existing keyboard/accessibility behavior. No visual redesign is included.
Use local Wrangler R2 for a localhost write/read/expiry smoke check if supported by the installed runtime.
Do not contact production storage for local verification. Report failures and skipped checks explicitly.
Run checks after relevant changes; do not repeat successful unchanged checks.

## Open operational items

- The user confirmed `openst`, its source binding is configured, and the scoped lifecycle rule is applied and verified.
  The deployed Worker binding and private bucket settings were verified remotely.
- The user manually completed a production submission after deployment. Review Issue #129, its R2 links and expiry,
  GET/HEAD responses, and packaged/standalone preview byte equality were verified without extracting credentials.
  The scoped custom-domain challenge correction also passed all 16 live regression checks.
- No implementation-blocking product decisions remain after approval of this plan and task list.

## Verification status

- 133 focused tests passed using `.vitest/r2/r2-vitest.config.ts`; root test configuration was not changed.
- Final combined-source validation on 2026-12-21 passed all 337 tests in 51 files using the original root setup,
  plus the full application build, Worker dry run, and applicable static checks in the independent verification worktree.
- Application and data-runtime type checks, lint, style guard, emoji guard, and format checks passed.
- Worker packaging passed through Wrangler dry run; the separately authorized production deployment is complete.
- Existing submission E2E passed in installed Chrome against an isolated harness rendering the real submission component
  and Toaster, including login, ZIP contents, size checks, failed-upload retry, keyboard activation, and issue completion.
- Controlled-clock exact-expiry GET/HEAD tests caught a deliberate `>=` to `>` mutation and passed after byte-exact restore.
- Local workerd with real local R2 accepted exact 50 MiB requests and preserved every synthetic archive byte.
  Repeated guarded measurements observed approximately 54-60 MiB combined simultaneous sampled usage.
- The original workspace remains on the user's selected content revision, which lacks the required `go.mod`.
  For the separately authorized frontend release, an independent worktree restored the already-pinned content commit.
  Its full build, 291 tests, real-site submission E2E, and all GitHub CI checks passed without changing quality gates.
- The production source binding targets `openst`. Its enabled `expire-temporary-submissions` rule now expires objects
  under `submissions/tmp/` after seven days; read-back confirmed the default multipart-abort rule remains unchanged.
  Worker version `0c557b4c-14ac-4f56-8213-96c427dd011b` serves 100% of traffic. Real R2 writes, byte-exact downloads,
  browser ZIP/PNG access, and expired-object 410 checks passed. The later user manual submission also passed acceptance.
  The subsequent automated HTTP challenge was resolved; see the [WAF correction record](../.docs/reviews/r2-download-waf-2026-12-20.md).
- The verified frontend candidate was committed and deployed as `15b839896220213bc4507922c09ea93a6a79b7b3`.
  The production form displays the seven-day notice without console errors; real R2 ZIP/PNG reads passed afterward.
  The original workspace's uncommitted changes and content revision were preserved.
  See the [frontend release record](../.docs/reviews/r2-frontend-release-2026-12-20.md) for scope and rollback details.

## Sources

- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/):
  native bindings, metadata, Blob writes, known-length stream constraints, GET streams, and HEAD.
- [R2 lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/):
  prefix-scoped expiration and asynchronous deletion.
