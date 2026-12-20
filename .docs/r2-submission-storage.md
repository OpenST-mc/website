# R2 submission storage

## Runtime contract

New archive submissions write ZIP and preview files to private R2 storage; Wiki submissions write their ZIP.
GitHub issues reference temporary links on the API Worker. Object keys use `submissions/tmp/<uuid>/`.
The Worker binding is `SUBMISSION_BUCKET`. No storage credentials are sent to the browser.
The archive package, authorization, and 50 MiB total serialized multipart limit remain unchanged.
Historical `/dl/` links continue using Telegram and still require the existing Telegram bot configuration.

Temporary paths are `/tmp/submissions/<uuid>/archive.zip` and `/tmp/submissions/<uuid>/preview.png`.
Anyone holding the link can read a resource before expiry. The bucket itself must remain private.
Do not enable `r2.dev` access, attach a public bucket domain, or add routes that bypass expiry checks.

Each attempt has a shared UTC `expiresAt` stored as object metadata.
GET and HEAD return 410 when `now >= expiresAt`, including exactly at expiry, or if the object is already removed.
Responses use `Cache-Control: no-store`; expired file bytes are never served.
New issue text and the website disclose the seven-day lifetime.

## Required production setup

The user confirmed the existing production bucket name as `openst` on 2026-12-20.
`wrangler.jsonc` now declares the following native binding. The bucket was not created by this change,
and the scoped lifecycle rule was applied and read back through Wrangler after separate user authorization.
The production deployment also verified private bucket access and the native binding:

```jsonc
{
  "r2_buckets": [
    {
      "binding": "SUBMISSION_BUCKET",
      "bucket_name": "openst",
    },
  ],
}
```

Local Wrangler development must use local R2 storage; do not enable remote development bindings by default.
Existing `WORKER_PROXY_SECRET`, GitHub authorization, and historical Telegram settings remain server-side.
Native R2 Worker bindings need no additional S3 access key.

The following lifecycle rule is enabled in `openst` and was verified by reading the remote rules back:

| Setting | Value |
| --- | --- |
| Rule name | `expire-temporary-submissions` |
| Status | Enabled |
| Object prefix | `submissions/tmp/` |
| Action | Delete objects seven days after creation |

The pre-existing enabled `Default Multipart Abort Rule` remains unchanged: all prefixes, abort incomplete
multipart uploads after seven days. The verified bucket now has these two rules.

Preserve existing lifecycle rules. Do not replace the full lifecycle configuration or delete unrelated data.
Writing expiry metadata alone does not configure automatic storage deletion: the bucket lifecycle rule is required.
Cloudflare normally removes expired objects within another 24 hours; large migrations may take longer.
Application access still ends at the exact seven-day deadline, independent of physical cleanup timing.

The user separately authorized the lifecycle change and Worker deployment, both completed on 2026-12-20.
Read-back verified the binding and both lifecycle rules. Public `r2.dev` access is disabled and the bucket has no public
custom domain. The Worker contract was deployed before the website. The frontend was subsequently published through
the existing Vercel Git integration after separate user authorization.
No bucket creation, credential provisioning, or direct object-deletion command was performed.
Without the binding, uploads and temporary downloads return 503 instead of falling back to Telegram.

## Production verification

Worker version `0c557b4c-14ac-4f56-8213-96c427dd011b` is deployed at 100% traffic.
Real R2 writes through the storage helper, byte-exact reads and downloads, GET/HEAD headers, and expired-object 410 checks
passed through the official Worker endpoint. Browser PNG display and ZIP download passed on the custom API domain.
After separate user authorization, the matching custom challenge rule was corrected to exclude only GET/HEAD/OPTIONS
under `/tmp/submissions/` ending in `/archive.zip` or `/preview.png`, `.jpg`, `.jpeg`, `.webp`.
All 16 live checks passed, including anonymous automated downloads, byte equality, expiry, and protected control paths.
Other rule expressions, actions, and ordering were preserved. See the [WAF correction record](reviews/r2-download-waf-2026-12-20.md).
Authenticated upload was initially deferred without a local production credential. After deployment, the user manually
submitted successfully; review Issue #129 contains the R2 links and expiry. Read-only verification confirmed real ZIP/JPG
GET/HEAD responses and byte equality between the packaged and standalone preview.
See the [manual acceptance evidence](reviews/r2-manual-submission-2026-12-20.json); no credential was extracted.
See the [deployment record](reviews/r2-worker-deployment-2026-12-20.md) for results, limits, and rollback details.
The frontend release at commit `15b839896220213bc4507922c09ea93a6a79b7b3` is live on `https://openstmc.com/upload`.
Its complete build, 291 tests, submission E2E, GitHub CI, React Doctor, and CodeQL passed. Production browser inspection
confirmed the new seven-day notice and no console errors or warnings; real R2 ZIP/PNG downloads also passed afterward.
See the [frontend release record](reviews/r2-frontend-release-2026-12-20.md) for the verification scope and rollback plan.

## Failure behavior and memory

Archive upload succeeds only after both required objects are stored.
Partial writes and files whose issue creation fails retain their original expiry and lifecycle cleanup.
Do not delete objects after an indeterminate issue result: the issue may have been created successfully.
The website preserves drafts, never automatically retries writes, and explains checking existing issues after errors.

Multipart parsing uses a byte-counted stream directly, avoiding a complete intermediate multipart Blob.
File/Blob writes still retain parsed files and are not a zero-copy guarantee.
Storage writes run sequentially. One upload is admitted per Worker isolate until it completes or fails.
An overlapping archive or Wiki upload gets 503 with `Retry-After: 1` and needs an explicit retry.
Rejected requests are drained without retaining bytes so the HTTP error response can finish cleanly.
This concurrency bound is per isolate, not a global queue or a replacement for existing rate limits.

## Reproducible local measurement

On Windows, with the existing repository dependencies installed:

```bash
node scripts/check-worker-upload-memory.mjs
```

This builds the real Worker and upload authorization helper, starts isolated Miniflare/workerd with local R2,
and uploads exact 50 MiB serialized multipart bodies in 64 KiB network chunks.
It tests a single request and two concurrent attempts, then uploads/downloads another archive part and checks every byte.
The synthetic ZIP part is 52,428,498 repeated bytes, not a compressed package; multipart headers, fields, and a preview
make up the remaining bytes. Separate Worker/browser tests verify real JSZip packages and their metadata.
No production endpoint or storage is contacted. Output is saved under `.vitest/r2/`.

The script samples `Runtime.getHeapUsage` at approximately 5 ms intervals through workerd's inspector.
Combined peak means the maximum of `usedSize + embedderHeapUsedSize + backingStorageSize` at the same sample,
not the sum of independent component maxima. Sampling can miss short-lived native allocations.
Windows process working-set high-water includes the whole workerd process, R2 emulation, helper isolates,
and native allocations; it is not a production isolate budget.

Measurements on 2026-12-20, Node 24.22.1, Miniflare 5.20261208.1, workerd 1.20261208.1:

| Configuration | Outcomes | Backing storage sampled maximum | Combined simultaneous sampled peak | Whole-process working-set high-water |
| --- | --- | --- | --- | --- |
| Original Blob-first parser, one 50 MiB request | 200 | 100.1 MiB | Not recorded | 408.1 MiB |
| Direct parser before concurrency protection, two requests | 200, 200 | 101.4 MiB | Not recorded | 413.0 MiB |
| Direct parser with protection, one request | 200 | 51.0 MiB | 54.5 MiB | 297.0 MiB |
| Direct parser with protection, two attempts | 200, 503 | 53.6 MiB | 59.9 MiB | 302.8 MiB |

Original and direct single-request backing-storage results were repeated in fresh runtimes:
approximately 100 MiB versus 51 MiB. This reduction justified retaining the direct parser.
The concurrent unprotected result motivated bounding live multipart buffers per isolate.
Do not add independent component maxima or compare whole-process RSS against Cloudflare's per-isolate limit.
These are local sampled measurements and byte-correctness checks, not a production peak guarantee.
When multipart behavior or runtime dependencies change, repeat on the target runtime and inspect production memory/error telemetry.

## Verification

```bash
pnpm test -- test/workers/worker-storage.test.ts test/workers/worker-download.test.ts
pnpm test -- test/workers/worker-upload.test.ts test/workers/worker-upload-validation.test.ts test/workers/worker-upload-concurrency.test.ts
pnpm test -- test/workers/worker-review.test.ts test/workers/worker-wiki.test.ts
pnpm test -- test/contracts/schema.test.ts test/ui/submission.test.tsx
pnpm run worker:check
pnpm run build
pnpm exec playwright test e2e/submission.spec.ts
```

Controlled-clock tests cover successful access one millisecond before expiry and 410 at exactly expiry and afterward.
The main test setup also builds archive content. If the selected content submodule lacks its required Go tool,
the main suite/build is blocked before tests; report that separately from isolated focused verification.
Do not remove the archive setup or alter quality gates to make this change appear green.

Final combined-source verification on 2026-12-21 used an independent worktree with the parent's pinned content commit:
337 tests in 51 files, full application build, Worker dry run, and applicable static checks passed.
The original workspace's selected content revision and inner working-tree state were preserved.

## References

- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [Object lifecycle behavior](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
- [Workers memory limits](https://developers.cloudflare.com/workers/platform/limits/#memory)
