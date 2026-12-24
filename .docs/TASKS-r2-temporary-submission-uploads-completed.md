# Tasks: R2 temporary submission uploads

Spec approved on 2026-12-20: `.docs/SPEC-r2-temporary-submission-uploads.md`.
Plan and tasks approved on 2026-12-20: `tasks/plan.md`. Tasks 1-7 are implemented; remote setup and full validation have the blockers below.
Previous completed tasks are preserved in `.docs/TASKS-litematic-downloads-completed.md`.

For every behavioral slice: write and run a failing test, implement minimally, then verify.
Keep files under 800 lines and each task within about five files. Preserve unrelated work.
Only the separately authorized Worker deployment, scoped lifecycle change, and download challenge correction were performed remotely.
Preserve unrelated remote storage and existing secrets.

## Task 1: Isolated R2 storage behavior

- [x] Complete task 1.

Description: Create the temporary object boundary and an isolated in-memory test bucket.

Acceptance:

- [x] File round-trip preserves bytes, media type, safe filenames, unique names, and shared seven-day expiry.
- [x] Missing binding, storage failures, and partial writes cannot produce success or overwrite another attempt.
- [x] Expired, missing, or invalid expiry metadata never exposes file bytes.

Verify: `pnpm test -- test/workers/worker-storage.test.ts`; `pnpm run check:types`.
Dependencies: none. Scope: medium, three files.
Files: `workers/src/lib/submission-storage.js`, `test/helpers/r2.ts`, `test/workers/worker-storage.test.ts`.

## Task 2: Temporary download route

- [x] Complete task 2.

Description: Add GET/HEAD temporary downloads without changing historical Telegram URLs.

Acceptance:

- [x] GET streams exact bytes; HEAD matches headers/status without a body, including errors.
- [x] Invalid paths/methods, expiry boundaries, missing files, and read failures have explicit uncached responses.
- [x] CORS advertises HEAD with existing allowed origins; historical download tests pass.

Verify: `pnpm test -- test/workers/worker-download.test.ts test/workers/worker-routes.test.ts test/http/upstream-errors.test.ts`.
Dependencies: 1. Scope: medium, four files.
Files: `workers/src/routes/temporary.js`, `workers/src/index.js`, `workers/src/lib/http.js`,
`test/workers/worker-download.test.ts`.

### Checkpoint: Storage and downloads

- [x] Focused storage, expiry, historical download, and type checks pass; review diffs and report evidence.

## Task 3: Archive uploads to R2

- [x] Complete task 3.

Description: Replace archive Telegram writes, retaining authenticated browser-to-Worker upload behavior.

Acceptance:

- [x] ZIP and preview are both stored and returned with links/shared expiry, including ZIPs over 20 MiB.
- [x] Invalid files, unauthorized/rejected/rate-limited requests, and oversized actual multipart bodies perform no writes.
- [x] Missing binding and partial write failures return errors; archive upload makes no Telegram request.

Verify: `pnpm test -- test/workers/worker-upload.test.ts test/workers/worker-review.test.ts test/auth/upload-token.test.ts`;
`pnpm run check:types`.
Dependencies: 2. Scope: medium, four files.
Files: `workers/src/routes/public.js`, `test/workers/worker-upload.test.ts`, `test/workers/worker-review.test.ts`,
`api/upload-token.ts`.

## Task 4: Wiki packages to R2

- [x] Complete task 4.

Description: Replace Wiki Telegram writes and generate temporary review resources in Wiki issues.

Acceptance:

- [x] Preserve authentication, custom body, issue authorship/labels, and actual multipart size enforcement.
- [x] Issues/responses include ZIP link and expiry; validate upstream issue URL before success.
- [x] Failures never claim success or delete indeterminate issue resources; no new Telegram upload remains.

Verify: `pnpm test -- test/workers/worker-wiki.test.ts test/workers/worker-upload.test.ts test/workers/worker-review.test.ts`.
Dependencies: 3. Scope: medium, three files.
Files: `workers/src/routes/public.js`, `test/workers/worker-wiki.test.ts`, `test/workers/worker-upload.test.ts`.

### Checkpoint: Submission storage

- [x] Both upload paths and authorization regressions pass; review diffs and report evidence.

## Task 5: Website contract and reviewer links

- [x] Complete task 5.

Description: Require complete temporary upload responses and include their resources in archive issues.

Acceptance:

- [x] Typed/runtime contract requires success, matching API-origin temporary ZIP/preview URLs, and future expiry.
- [x] Remove file-id fallback, Telegram instructions, and acceleration text; issue contains both resources and expiry.
- [x] Browser test checks unchanged ZIP contents, preserved draft after upload failure, and final issue link.

Verify: `pnpm test -- test/contracts/schema.test.ts`; `pnpm run check:types`;
`pnpm run build` before `pnpm exec playwright test e2e/submission.spec.ts`.
Dependencies: 3 and 4. Scope: medium, five files.
Files: `src/lib/contracts/types.ts`, `src/lib/contracts/schema.ts`,
`src/features/submission/hooks/useSubmission.ts`, `test/contracts/schema.test.ts`, `e2e/submission.spec.ts`.

## Task 6: Contributor recovery behavior

- [x] Complete task 6.

Description: Verify malformed-result and issue-failure states preserve the draft and never show false completion.

Acceptance:

- [x] Missing links, invalid expiry, malformed issue URLs, and issue errors retain fields/files and show useful errors.
- [x] Completion requires an issue URL in the expected repository; timed-out writes are not retried automatically.
- [x] Preserve presentation/accessibility; explain checking existing issues after indeterminate creation results.

Verify: `pnpm test -- test/ui/submission.test.tsx test/ui/accessibility.test.tsx test/ui/ssr-safety.test.ts`;
repeat focused E2E only after relevant UI source changes.
Dependencies: 5. Scope: medium, up to four files.
Files: `src/features/submission/hooks/useSubmission.ts`, `test/ui/submission.test.tsx`, `e2e/submission.spec.ts`,
and `src/features/submission/components/SubmissionView.tsx` only if necessary.

### Checkpoint: Website flow

- [x] Contract, success/failure states, browser network outcomes, and existing accessibility checks pass.
- [x] Review diffs and report evidence before operational preparation.

## Task 7: Local configuration and lifecycle instructions

- [x] Complete task 7.

Description: Prepare native binding configuration and operator setup instructions without changing Cloudflare resources.

Acceptance:

- [x] Bind `SUBMISSION_BUCKET` to user-confirmed `openst`; keep local development local.
- [x] Document a private bucket and seven-day lifecycle limited to `submissions/tmp/`, preserving other rules.
- [x] Distinguish strict link expiry from delayed deletion; identify actual production setup as requiring verification.

Verify: `pnpm run worker:check`; local Wrangler R2 write/read/expiry smoke check where the installed runtime permits it.
Dependencies: 2, 4, and 6. Scope: medium, three files.
Files: `wrangler.jsonc`, `README.md`, `.docs/r2-submission-storage.md`.

## Task 8: Final validation

- [x] Complete task 8.

Description: Verify both upload consumers, downloads, the website, and release packaging against the approved spec.

Acceptance:

- [x] Full tests, applicable static gates, application build, Worker dry run, and focused browser tests pass.
- [x] Final diff matches approved scope; unrelated content changes and the GitHub draft remain untouched.
- [x] Record check results and skipped/failed live interoperability checks; report pending operator configuration accurately.

Verify: `pnpm test`; `pnpm run check:types`; `pnpm run lint`; `pnpm run format:check`;
`pnpm run check:emoji`; `pnpm run worker:check`; `pnpm run build`;
`pnpm exec playwright test e2e/submission.spec.ts`.
Reuse successful checks only if relevant source is unchanged; do not skip failed gates.
Dependencies: 7. Scope: small, status documentation unless a failed check needs a focused correction.
Files: `tasks/todo.md`, `tasks/plan.md`, `.docs/r2-submission-storage.md` if verification notes are needed.

### Checkpoint: Ready for review

- [x] Approved criteria verified; full checks passed using the parent project's pinned content in an independent worktree.
- [x] Production bucket, lifecycle setup, and separately authorized Worker deployment verified; live test limits recorded.
- [x] No unauthorized deployment, lifecycle mutation, or unrelated object deletion performed.

## Verification results and blockers (2026-12-20)

- Passed: 133 relevant tests in 15 files with the isolated local config; the main test configuration is unchanged.
- Passed on 2026-12-21: the complete R2 Worker/frontend combination passed 337 tests in 51 files with the original root setup,
  full application build, Worker dry run, application/data-runtime types, lint, formatting, style, emoji, and path guards.
  The original workspace's content revision and inner working-tree state were preserved.
- Passed: application/data-runtime types, lint, style guard, emoji guard, formatting, and Worker dry-run packaging.
- Passed: existing submission browser test in installed Chrome, on a harness rendering the real submission component and Toaster.
  Covered real ZIP contents, login, size rejection, failed-upload retry, keyboard activation, final issue URL, and no page errors.
- Passed: exact-expiry GET/HEAD tests detect a deliberately incorrect comparison; original source bytes were restored.
- Passed: real local R2/workerd 50 MiB uploads, complete byte read-back, and concurrent upload protection.
  Repeated simultaneous sampled memory peaks were approximately 54-60 MiB; see the operational document for measurement limits.
- Resolved: the user confirmed bucket `openst`, and `wrangler.jsonc` now declares its `SUBMISSION_BUCKET` binding.
  The separately authorized lifecycle rule has been added and verified: `expire-temporary-submissions`, enabled,
  prefix `submissions/tmp/`, expire objects after seven days. The default multipart-abort rule remains unchanged.
  Remote private access and deployed binding were verified. No remote bucket creation was performed.
- Passed: separately authorized deployment of Worker version `0c557b4c-14ac-4f56-8213-96c427dd011b`, confirmed at 100%.
  Real R2 writes through the production storage helper and byte-exact deployed downloads passed, including GET/HEAD
  headers and expired-object 410 responses. Custom-domain browser PNG display and ZIP download passed.
- Passed after the user's manual production test: new review Issue #129 contains the expected R2 resources and expiry.
  Anonymous ZIP/JPG GET and HEAD returned 200 without challenges; packaged and standalone preview bytes matched.
  No credential was extracted and the agent did not create or alter the issue.
  See the [manual acceptance evidence](../.docs/reviews/r2-manual-submission-2026-12-20.json).
- Resolved after separate user authorization: custom rule `block-1` omitted the new temporary downloads from its exclusions.
  Only GET/HEAD/OPTIONS under the temporary prefix with ZIP/preview filename suffixes were excluded from that challenge.
  All 16 live regression checks passed: anonymous downloads, byte equality, expiry, and retained controls on other paths.
  Other rule expressions, actions, enabled states, and ordering were preserved.
  See the [WAF correction record](../.docs/reviews/r2-download-waf-2026-12-20.md) for evidence and rollback details.
- Original workspace limitation: its selected content revision lacks the required Go module and generated download manifest.
  The authorized frontend release used an independent worktree with the parent project's already-pinned content commit.
  Its full build, 291 tests, actual built-site submission E2E, static checks, and dependency audit passed.
  No original content state or quality gate was changed, and no generated manifest was fabricated.
- The default Playwright browser was absent; the existing installed Chrome passed the isolated submission test instead.
- Passed: frontend production deployment of `15b839896220213bc4507922c09ea93a6a79b7b3` through the existing Git integration.
  GitHub CI, React Doctor, and CodeQL passed. Production Chrome shows the new seven-day notice without console errors.
  Real R2 ZIP/PNG downloads passed after deployment. The user subsequently created and verified a real submission.
  See the [frontend release record](../.docs/reviews/r2-frontend-release-2026-12-20.md) for verification limits and rollback.
