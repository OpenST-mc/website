# Litematic download verification

Verified locally on Windows/amd64 with Go 1.27.0.

## Revisions and rollout checkpoints

- Website compatibility implementation: bff9690, branch codex/litematic-downloads.
- Its initial raw-compatible content pin is 130eafe; this is the website commit suitable for compatibility-first deployment.
- Archive tooling/CI checkpoint before conversion: 3273171.
- Archive filter activation and normalized content: 3ee2a0ae811f58ba3a67a30e7d47e9189313b042, branch codex/litematic-storage.
- The final website content pin advances to that converted archive commit after verification.
- No branches were pushed and no deployment was performed. Deploy compatibility before publishing converted archive main.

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
- Linux native Precomp execution and the Linux Go bootstrap download/extraction branch were not executed locally.
- Windows/Linux storage CI is configured but has not run remotely; repository changes remain local.
- Vercel production behavior has not been tested on a deployment. Local routing/browser tests and configuration checks passed.
- Existing dependency/tool banners and the large-chunk build warning remained; no quality gate was disabled.

## Local development

Build preparation deliberately does not configure Git filters. A restored consumer checkout can therefore appear dirty.
Developers who edit the archive submodule can run go run ./cmd/litematic setup from content to install its local filter.
The verification worktree does so only after proving the unconfigured build/download path works. Its index was then refreshed and git write-tree was checked against HEAD: the stored tree is unchanged and the development checkout is clean.
