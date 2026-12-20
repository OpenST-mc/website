# Litematic builds and downloads

The archive stores some projections as OSTLTM01. Download clients must receive original gzip bytes.
Website builds invoke the archive's standard-library Go tool and pinned Precomp 0.4.7 before metadata import.
Image processing is unchanged.

## Build contract

- Local builds require Go 1.24+. CI supplies Go 1.27.
- Vercel runs scripts/build-vercel.sh. If Go is absent, Linux builds bootstrap Go 1.27.0 from the official release archive and verify SHA-256.
- scripts/prepare-archive.ts obtains complete Git history when the submodule is shallow and runs go run ./cmd/litematic prepare.
- The Go command restores current content, exports every reachable litematic Git blob, verifies original bytes, and rejects local projection changes that differ from the pinned revision.
- Assets are deduplicated by original SHA-256 under content/.cache/litematic/downloads/assets.
- The private generated data/litematic-downloads.json maps exact commit/path pairs to original assets.
- Static publication copies only referenced assets to dist/client/archive-downloads and excludes cache directories, Git internals and native tools from content.
- check:build verifies original hashes and sizes after publication copying, including legacy content preview paths.
- No build command configures the submodule's Git filters. A materialized submodule may appear dirty because its working files are restored originals; never commit them without the archive's required filter.
- For local submodule editing, run go run ./cmd/litematic setup from content after materialization. This is separate from build preparation.

## Downloads

- Current: /api/download?id=SUB_ID_OR_ALIAS
- Historical: /api/download?rev=FULL_COMMIT_ID&path=REPOSITORY_RELATIVE_LITEMATIC
- Encode query values with URLSearchParams; paths use forward slashes.
- Only revisions reachable from the pinned archive commit are available.
- Current litematic raw=1 also returns a prepared original asset. It never bypasses restoration.
- GET follows a 302 to /downloads/SHA256/ENCODED_FILENAME, rewritten to the deduplicated static asset.
- HEAD resolves the same resource without a body or counter increment. Current GET counters retain their existing deduplication behavior; historical requests do not count as a current submission download.
- Static responses provide binary content type, original filename, SHA-256 and immutable caching.
- Invalid paths or revisions return 400; valid but unpublished historical files return 404. There is no latest-version fallback.
- ZIP/RAR downloads retain their existing behavior. The .litematic world-ZIP exception remains exact.
- No Go or Precomp binary is needed by a request handler or Cloudflare Worker.

## Verification

Run pnpm run build before E2E tests.
pnpm run test follows actual redirects and verifies every current litematic and every unique historical blob.
pnpm run test:e2e verifies downloads from the published output, including a real Chromium download and its filename.
The existing format, lint, types, emoji, paths and Worker dry-run gates remain required.

## Publication order

1. Publish archive tooling without the storage conversion and pin that compatible tool revision in website.
2. Deploy website compatibility and verify current/history downloads on that deployment.
3. Publish archive attributes and the initial storage conversion only after compatible consumers are live.
4. Update the website content pin to the converted archive revision and verify downloads again.

A local filter activation is not a production deployment. Do not push converted archive main before compatible consumers are deployed.
No deployment or push is performed by the implementation's local verification.

## Rollback

Keep the compatible website and historical assets available for any already published OSTLTM01 commit.
Reverting the website to raw-blob redirects while stored commits remain published is unsafe.
A failed restore or incomplete history must stop publication.
