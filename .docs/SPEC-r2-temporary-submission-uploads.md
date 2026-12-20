# Spec: R2 temporary submission uploads

## Status

Approved by the user on 2026-12-20, including the scope and defaults below.
Implementation plan and task breakdown were also approved on 2026-12-20.
The user additionally requested measured 50 MiB multipart memory and controlled-clock testing at exact expiry.
R2 replaces the earlier GitHub-hosted storage proposal. That separate local draft remains unmodified and outside this migration.
This specification alone does not authorize infrastructure changes or deployment. The later lifecycle, Worker, edge-rule,
and frontend changes were separately authorized and verified; see [operational results](r2-submission-storage.md).

## Objective

Replace Telegram file storage for new archive and Wiki submissions with temporary Cloudflare R2 storage.
Contributors continue submitting through the website, and reviewers receive GitHub issues with temporary download links.
Files remain accessible for seven days after upload. The existing published archive and administrator workflows remain intact.

## Confirmed Requirements and Proposed Defaults

Confirmed by the user:

- Use Cloudflare R2 object storage.
- Retain temporary files for seven days, then clean them up automatically.

Proposed defaults:

- Migrate both Telegram upload consumers: archive submissions and Wiki submission packages.
- Preserve the archive ZIP contents and separately uploaded preview image.
- Preserve the current 50 MiB total serialized multipart limit, including fields and boundary overhead.
- Keep uploads between the browser and Worker; do not send file bytes through Vercel functions.
- Use a private R2 bucket accessible through a Worker binding, without browser-visible storage credentials.
- Serve new temporary URLs through the existing API domain using a route distinct from historical `/dl/` URLs.
- Keep historical Telegram downloads functional without migrating old files.
- Retain existing GitHub issue destinations, authorship, labels, and metadata.
- Download links in issues remain accessible to people who possess the links during their lifetime.
  The private bucket does not make issue-linked files confidential.

## Required Behavior

### Upload and storage

1. Keep the existing authenticated archive-upload authorization, Wiki authentication, origin checks, and rate limits.
2. Validate multipart field types, required files, supported formats, and actual received bytes before storage writes.
   Reject requests over the multipart limit even when Content-Length is absent or inaccurate.
3. Store the archive ZIP and standalone preview for archive submissions, and the ZIP for Wiki submissions.
   Preserve the client-generated package structure, original source filename, normalized preview name, and `info.json`.
4. Generate collision-resistant object keys independent of display names and user-supplied path characters.
   Keep temporary files within a dedicated storage prefix.
5. Give objects from one attempt a shared expiry seven days after upload, recorded in trusted storage metadata.
6. Report upload success only after every required object has been stored successfully.
   Return valid temporary download links and a machine-readable expiry time.
7. Missing bindings and failed writes must return explicit errors with CORS headers.
   Never silently fall back to Telegram or report success for a partial write.
8. A failed attempt must not overwrite or delete another submission's files.
   Any partially written objects remain subject to the same seven-day cleanup policy.
9. Remove the Telegram 20 MiB download distinction: valid uploads below and above that size receive temporary links.
10. Bound live multipart retention per isolate after profiling large requests; overloaded uploads may return a
    retryable 503 without storing files. Preserve the 50 MiB request limit and existing authorization protections.

### Downloads and expiry

1. Read files through the Worker binding and stream downloads instead of buffering entire R2 objects in memory.
2. Support GET and HEAD with appropriate media types, length, safe download filenames, and CORS behavior.
   Reject other methods on the temporary download route.
3. Check trusted expiry metadata on every request. At or after expiry, return HTTP 410 without serving file bytes.
   Objects already removed by storage cleanup must return an explicit unavailable response.
4. Prevent browser or shared caching from serving temporary files beyond expiry.
5. Expose only the supported temporary object namespace; reject malformed paths and traversal attempts.
   Do not add a public object-listing endpoint or accept client-selected buckets.
6. Document a lifecycle rule limited to the temporary prefix that expires objects after seven days.
   Cloudflare normally removes expired objects within another 24 hours; application-level access ends at seven days.
7. Preserve historical `/dl/` routing and its Telegram success and error behavior.
   Telegram configuration remains necessary for historical links.

### Issues and contributor experience

1. Archive issues contain the ZIP link, preview link, and clear seven-day expiry text.
2. Wiki issues contain the temporary ZIP link and expiry text while preserving custom submission text.
3. Remove Telegram review-group instructions and unsupported acceleration claims from new submission content.
4. Require valid upload URLs and expiry metadata before creating an issue; do not use Telegram file-id fallbacks.
5. Show submission completion only after upload and issue creation succeed and the expected issue URL is valid.
6. Preserve the contributor's form on failure and show an actionable error.
   Never automatically repeat a non-idempotent issue-creation request after an indeterminate response.
7. If issue creation fails, uploaded files retain their original expiry and are cleaned up automatically.
   Do not delete files after an indeterminate issue result, which may already reference them.

## Tech Stack

- React 19.3.1, TypeScript 6.0.2, Vike 0.5.1, and Auth.js 0.41.3.
- Cloudflare Workers, Wrangler 4.173.1, R2 Worker bindings, and native Fetch/FormData APIs.
- Existing JSZip packaging, Vite Plus tests and quality tools, and Playwright browser tests.
- No new runtime dependency is expected.

## Commands

Run from the repository root. These are future verification targets, not checks already performed.

```bash
pnpm run dev
pnpm run worker:dev
pnpm test -- test/workers/worker-upload.test.ts test/workers/worker-review.test.ts test/workers/worker-routes.test.ts
pnpm test -- test/contracts/schema.test.ts test/auth/upload-token.test.ts test/http/upstream-errors.test.ts test/files/upload.test.ts
pnpm exec playwright test e2e/submission.spec.ts
pnpm run check:types
pnpm run lint
pnpm run format:check
pnpm run check:emoji
pnpm run worker:check
pnpm run build
```

Run new focused R2 tests by their explicit paths once those files exist.
Worker packaging validation is a dry run; production deployment is outside this specification's authorization.

## Project Structure

- `.docs/`: specifications and operational configuration documentation.
- `workers/src/routes/public.js`: existing uploads, historical downloads, Wiki issues, and public routes.
- `workers/src/lib/`, `workers/src/index.js`: storage helpers and route dispatch.
- `wrangler.jsonc`: non-secret R2 binding configuration.
- `src/features/submission/`: submission progress, generated issue text, and failure handling.
- `src/lib/contracts/{types,schema}.ts`: typed upload results and runtime validation.
- `api/upload-token.ts`: existing upload authorization and associated documentation.
- `test/workers/`, `test/contracts/`, `test/http/`, `test/auth/`: focused regression coverage.
- `e2e/submission.spec.ts`: contributor workflow verification.

## Code Style

Follow AGENTS.md: lowerCamelCase values, PascalCase types, English identifiers and intent comments,
nonempty JSDoc for exported declarations, existing two-space indentation, single quotes, and semicolons.
Preserve external protocol field names and localized user text.
Keep files at most 800 lines, formatting at 120 columns, and ordinary comments at 70 columns.
Do not introduce emojis beyond the existing permitted input default, type suppressions, or `as any`.

Existing validation style:

```ts
/** Validate publishable preview formats within a byte limit. */
export function validatePreviewFile(file: File, maxBytes = maxUploadBytes): string | null {
  return validateUploadFile(file, { extensions: previewExtensions, label: '预览图', maxBytes });
}
```

## Testing Strategy

Follow test-driven development using existing Vite Plus tests and an isolated R2 test double or local R2 storage.
Cover externally visible behavior without accessing production buckets or changing existing coverage gates.

- Archive and Wiki upload success, retrievable file bytes, correct preview media type, and issue content.
- Packages on either side of the old 20 MiB boundary, multipart size boundaries, and missing/inaccurate Content-Length.
- Invalid files, unauthorized requests, rejected origins, and rate limits perform no storage writes.
- Missing binding, failed storage reads/writes, partial writes, and issue-creation errors never present false success.
- Duplicate names, unsafe characters, invalid paths, and guessed keys cannot overwrite files or escape the namespace.
- Downloads immediately before expiry succeed; downloads exactly at and after seven days return 410.
- Missing objects, GET/HEAD behavior, download headers, and expiry-safe caching.
- New submissions make no Telegram requests; historical Telegram downloads retain regression coverage.
- Browser submission success and draft preservation on errors with controlled local services.

Run focused tests and applicable static, Worker packaging, and application build checks after implementation.
Report failures, skipped checks, and the limits of mocked interoperability testing explicitly.

## Boundaries

- Always: preserve authentication, byte limits, package contents, historical links, unrelated workflows, and quality gates;
  keep credentials server-side; document private bucket binding and the scoped lifecycle rule.
- Ask first: deploy, provision or modify remote resources, apply lifecycle rules, remove existing remote files,
  add dependencies, change CI, or change the upload size limit.
- Never: commit secrets, publish the entire bucket, weaken validation, manually edit generated artifacts,
  delete unrelated objects, or claim the infrastructure is configured without verification.

## Success Criteria

- New archive and Wiki files use R2 temporary storage and create useful review issues without Telegram uploads.
- Both archive files and previews have working temporary links and a clearly stated seven-day expiry.
- Every temporary download stops serving file bytes at expiry regardless of storage deletion delay.
- A documented prefix-scoped lifecycle policy automatically removes expired objects once applied by the operator.
- Existing historical downloads and published archive/admin behavior retain regression coverage.
- Failures never claim success, lose the form, expose credentials, or overwrite unrelated files.
- Applicable implementation checks pass, and any unverified infrastructure setup is reported explicitly.

## Approval Items

1. Approve migrating both archive and Wiki Telegram upload flows, retaining historical Telegram download support.
2. Approve private R2 storage with temporary Worker URLs accessible to link holders.
3. Approve strict seven-day link expiry plus R2 lifecycle deletion, which can run later than link expiry.
4. The user confirmed existing bucket `openst` on 2026-12-20; `wrangler.jsonc` declares its `SUBMISSION_BUCKET` binding.
   Remote private access and lifecycle configuration still require verification before deployment.
   No credentials are needed in chat to review or implement this specification.

## Sources

- [R2 from Workers](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/): private Worker bindings.
- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/): object metadata and streaming.
- [R2 object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/): prefix-scoped expiration
  and asynchronous removal, typically within 24 hours after expiry.
