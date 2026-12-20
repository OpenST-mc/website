# R2 Worker production deployment

## Authorized scope

The user authorized deploying `openst-api` and verifying real R2 uploads and temporary downloads.
Deploy the existing repository Worker configuration with `SUBMISSION_BUCKET` bound to `openst`.
Preserve dashboard-managed variables, existing secrets, historical Telegram downloads, and unrelated bucket objects.
Use only uniquely identified smoke-test objects under `submissions/tmp/`; their existing lifecycle rule handles cleanup.
Do not publish the frontend or change authentication to facilitate verification.

## Pre-deployment evidence

- 133 focused tests passed in 15 files with the existing isolated R2 test configuration.
- Application types, lint, and style checks passed. The root site's content-generation issue remains unchanged;
  it does not participate in the independent Worker package build.
- Native pnpm audit against the committed lockfile: 0 informational/low/moderate/high/critical findings.
- Wrangler dry-run packaging passed: approximately 110.63 KiB uncompressed, 28.03 KiB gzip.
- Production health before deployment: HTTP 200, status `Operational`.
- Existing production secret names verified without accessing their values, including `WORKER_PROXY_SECRET`.
- Existing production bindings contain only the expected variables and secrets; no unrelated storage binding is removed.
- `openst` public `r2.dev` access is disabled and it has no public custom domain.
- Both the default multipart-abort rule and `expire-temporary-submissions` remain enabled.

## Rollback plan

Previous active version: `b226bc05-8670-4527-b0fe-5efb74f553d3` (100% deployment on 2026-12-19).
Previous deployment: `51b8b7f9-108f-4f2b-b370-cf632e7f83d1`.

```bash
pnpm exec wrangler rollback b226bc05-8670-4527-b0fe-5efb74f553d3 --name openst-api --yes --message "Rollback R2 deployment after failed smoke verification"
```

Rollback triggers: production health failure, unexpected storage failures on valid requests, corrupted download bytes,
or loss of authorization protection. Missing local test credentials alone is not evidence of a deployment regression.
Rolling back restores the older Telegram upload implementation; newly created temporary R2 links would be unavailable
until an R2-capable Worker version is restored. Stored R2 objects must not be deleted during rollback.

## Deployment and smoke results

Deployed successfully at 2026-12-20T20:58:45Z and verified at 100% traffic:

- Version: `0c557b4c-14ac-4f56-8213-96c427dd011b`.
- Deployment: `3a481531-254a-41cd-add7-ed2ee9d883e0`.
- Production domain: <https://api.openstmc.com>.
- Official Worker endpoint: <https://openst-api.weizhihan3.workers.dev>.
- Read-back confirmed `SUBMISSION_BUCKET(openst)` and all existing variable/secret bindings were preserved.
- Production health returned 200. No frontend publication, secret rotation, or firewall change was performed.

Using Wrangler's authenticated remote R2 binding, the repository's actual storage helper wrote a real ZIP (318 bytes)
and PNG (68 bytes) to private production R2. Direct R2 read-back and deployed Worker GET responses matched every byte.
Worker GET/HEAD returned 200, correct content headers, `no-store`, `nosniff`, and the expected CORS headers.
An expired fixture still present in R2 returned 410 for both GET and HEAD. Missing authorization on the public upload
endpoint returned 401; its preflight returned 200.

The custom domain displayed the PNG in a browser after automatic Cloudflare verification and downloaded the ZIP.
The downloaded ZIP matched the R2 bytes exactly and its contents were decoded and verified.
Non-browser automated requests to the custom domain still received Cloudflare's managed challenge (403).
Equivalent Worker endpoint checks passed. Firewall settings were left unchanged; automated custom-domain downloads
are therefore not verified as operational without a challenge.

Authenticated production HTTP upload success was explicitly deferred by the user, who chose not to provide an existing
credential locally. Remote R2 writes validate storage and deployed downloads, not the protected HTTP upload success path.
No authentication bypass was introduced and no GitHub issue was created.

The three isolated smoke objects remain subject to the existing seven-day lifecycle:

- `submissions/tmp/aa94f98e-9fc8-4077-8f79-21bfd42875d2/archive.zip`.
- `submissions/tmp/aa94f98e-9fc8-4077-8f79-21bfd42875d2/preview.png`.
- `submissions/tmp/72d097a0-879a-4734-b170-8b7cbfbfe8f4/archive.zip` (expired metadata fixture).

The first pair shares `expiresAt: 2026-12-27T21:02:23.024Z`.
No direct object-deletion command was run. See [machine-readable smoke results](r2-production-smoke-2026-12-20.json).

## Subsequent download challenge correction

After the user separately authorized a targeted correction, the matched custom rule's expression was updated with a
method- and filename-scoped temporary-download exclusion. Anonymous custom-domain downloads and protected controls
then passed all 16 live checks. Other rule expressions, actions, and ordering were preserved. The challenge observations
above describe the original deployment checks, before this follow-up change.
See the [WAF correction record](r2-download-waf-2026-12-20.md) for the exact clause, evidence, and rollback procedure.
