# Litematic download verification

Verified locally on Windows/amd64 with Go 1.27.0.

## Revisions and rollout checkpoints

- Website compatibility implementation: bff9690, branch codex/litematic-downloads.
- Its initial raw-compatible content pin is 130eafe; this is the website commit suitable for compatibility-first deployment.
- Archive tooling/CI checkpoint before conversion: 3273171.
- Archive filter activation and normalized content: 3ee2a0ae811f58ba3a67a30e7d47e9189313b042, branch codex/litematic-storage.
- The final website content pin advances to that converted archive commit after verification.
- Initial local verification preceded publication of the feature branches. Draft PRs now hold the changes; no main update or production deployment has been performed. Deploy compatibility before publishing converted archive main.

## Results

- Archive: required local clean/smudge filter enabled; 82 gzip projections stored as OSTLTM01; the world ZIP is unchanged.
- All 83 current working files match their original pre-conversion SHA-256 and length.
- Go tests and go vet passed, including frozen-byte compatibility, corruption, missing native tool, real Git checkout/export, mixed historical storage, edits, rename/deletion and shallow-history rejection.
- The metadata build fixture started with OSTLTM01 and confirmed prebuild restored it before .meta.json recorded the original gzip SHA-256.
- Website pnpm run build passed against both raw and converted content.
- On the converted content, pnpm run test passed: 46 files, 280 tests.
- On the converted content, pnpm run test:e2e passed: 49 Chromium tests.
- HTTP tests followed complete API redirects and checked every current projection and every unique reachable historical Git blob.
- Converted content covers 49 reachable commits, 166 litematic Git blobs and 84 distinct original-byte assets.
- Historical and current responses matched original hashes/lengths and preserved filenames; aliases, raw=1, HEAD, invalid paths and unavailable revisions were checked.
- The converted consumer checkout initially had no Git filter configuration. Build preparation alone restored its projections and supported all downloads.
- format:check, lint/style guard, check:types, check:emoji, check:paths and worker:check passed.
- Final publication checks verified copied asset bytes and excluded caches, native tools and Git internals.
- The existing archive scripts/build.js implementation and every tracked image file are unchanged from the starting archive base f493d635.
- The original website checkout retained its existing content modification and its two unrelated untracked specs.

## Remaining platform verification

- Linux/amd64 standalone Go cross-build passed.
- Ubuntu 24.04 WSL2 / Go 1.27.0 / CGO_ENABLED=0: native Go tests, go vet, frozen storage compatibility, native Precomp, preparation of 49 revisions / 166 blobs, all 83 current projections and standalone binary verification passed.
- Archive Windows and Ubuntu Actions passed: https://github.com/OpenST-mc/archive/actions/runs/50558760385.
- The website's Linux Go bootstrap fallback branch was not executed locally. The same pinned Go archive was downloaded and SHA-256 verified for WSL tests.
- Draft review and live website Linux CI: https://github.com/OpenST-mc/website/pull/53; archive review: https://github.com/OpenST-mc/archive/pull/2.
- The automatic Vercel PR preview build passed. Unauthenticated download probes redirect to Vercel login, so preview download bytes were not asserted. Production has not been deployed.
- Existing dependency/tool banners and the large-chunk build warning remained; no quality gate was disabled.

## Vercel function startup regression (2026-12-20)

The preview build succeeded, but /api/download crashed before entering the handler. An isolated build with @vercel/node 42.0.1 reproduced ERR_MODULE_NOT_FOUND: the builder emitted data/download-contract.js while the JavaScript entry still imported data/download-contract.ts.

The shared runtime module is now JavaScript with TypeScript declarations. A scoped strict checkJs configuration checks its implementation, and a subprocess regression test starts the actual API with TypeScript stripping disabled. This test failed before the fix and passes afterward.

- The official Vercel builder's nodejs24.x output now imports successfully.
- Local HTTP calls into that isolated function package checked all 83 current projections and 166 distinct historical blobs, plus aliases, raw=1, HEAD and invalid requests. Targets matched all 84 original-byte static assets by SHA-256 and length.
- Full build, 281 tests, 49 Chromium tests, formatting, lint, strict types, emoji and path checks passed.
- These packaged-function checks ran locally. The protected Vercel preview still requires an authenticated download check after redeployment; build success alone does not establish that its runtime works.

## Local development

Build preparation deliberately does not configure Git filters. A restored consumer checkout can therefore appear dirty.
Developers who edit the archive submodule can run go run ./cmd/litematic setup from content to install its local filter.
The verification worktree does so only after proving the unconfigured build/download path works. Its index was then refreshed and git write-tree was checked against HEAD: the stored tree is unchanged and the development checkout is clean.

## Clean-checkout CI regression

The first website quality job exposed a missing generated catalog during test import. Per-suite data preparation could finish after another suite imported the catalog. A clean local run without archive/data/database.json reproduced the failure. Vitest global setup now prepares the archive once before any test module loads; redundant per-suite generation was removed. All 280 tests pass from that clean state, with no tests or quality rules disabled.
