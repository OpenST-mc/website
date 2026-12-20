# Spec: Litematic build and download compatibility

## Status

Approved by the user for implementation before enabling archive filters.
One capability: serve original litematic bytes from a repository using reversible storage, across current and historical revisions.
This spec does not authorize deployment, pushing branches, rewriting history, or changes to image handling.

## Objective

Adapt the website build and download pipeline to archive's Go-based OSTLTM01 storage.
Users must receive the exact original file bytes for both current and historical litematic revisions.
Only after those checks pass may the archive working repository enable its local required Git filter and normalize tracked litematics.

## Confirmed scope and assumptions

- Keep Go as the binary processing implementation, using its standard library and pinned Precomp 0.4.7.
- Preserve OSTLTM01 and the existing golden compatibility fixture.
- Keep image sources, image generation and image download behavior unchanged.
- Keep the existing current-download URL and download-count semantics.
- Historical downloads mean revisions reachable from the archive commit pinned by a website build; arbitrary external refs are excluded.
- The current website checkout has no historical archive download endpoint or history browser. Add historical download parameters, without adding a history browsing UI.
- Build outputs may contain restored historical files. These are generated publication artifacts, not a second tracked binary history, LFS storage, or a new storage service.
- Preserve the existing world ZIP whose filename ends in .litematic, byte for byte.
- Work in a separate website worktree; preserve the original website checkout's content pointer and unrelated untracked specs.

## Observed behavior

- api/download.js redirects current downloads to GitHub raw or its CDN proxy, pinned to the generated function index revision.
- data/build.ts imports content metadata; scripts/build-static.ts copies content while excluding .git paths only.
- Neither path currently restores OSTLTM01; copying .cache would also publish native tools and temporary files.
- GitHub raw does not execute clean/smudge. A download must never expose an OSTLTM01 blob as an original projection.
- The local archive has 44 commits and 10 commits touching litematics at the time of this spec. Test coverage must not assume these counts are permanent.

## Download contract

- GET /api/download?id=<stable-id-or-existing-alias> continues to download the current archive entry.
- HEAD resolves the same resource without increasing counters or returning a body.
- Current litematic downloads resolve to generated original-byte assets instead of GitHub raw.
- Existing raw=1 remains a direct-original option for litematics; it must not bypass restoration and expose the stored Git blob.
- Add historical litematic download support through /api/download?rev=<full-commit-id>&path=<repository-relative-path>.
- Historical revision IDs must be present in the generated reachable-history manifest. Paths must match manifest entries exactly, use / separators, and reject traversal, control characters and absolute paths.
- Historical downloads use the historical filename and bytes even after rename, replacement or deletion in a later revision.
- Return an explicit 400/404 for invalid or unavailable history; never substitute the latest version or redirect to an undecoded blob.
- Existing non-litematic archive downloads and their counters retain their existing contract.
- Stable download assets carry the original SHA-256 and length, use binary content types, preserve download filenames, and support GET/HEAD through the hosting layer.
- HTTP tests follow the complete redirect chain and compare actual body bytes, rather than only asserting Location headers.

## Build contract

- The Go tooling exports originals from the pinned archive commit and its reachable litematic history, handling legacy gzip, OSTLTM01 and the ZIP exception.
- Deduplicate restored historical assets by original SHA-256; a rename or storage-only change must not duplicate content.
- Generate a revision/path-to-original-asset manifest, including historical files no longer present in the current tree.
- Obtain sufficient Git history explicitly. Incomplete history or restoration/hash failures fail the build; do not silently omit historical versions.
- Restore current content before metadata import and static copying. Metadata hashes continue to describe original bytes.
- Exclude .cache, native executables, Git internals and unpublished manifests from static publication.
- Keep generated assets and manifests outside tracked source, except intentional API metadata required by the existing build conventions.
- Provide reproducible Go/Precomp preparation for local, CI and Vercel builds; do not assume an unverified global tool installation.
- Downloads are served as prepared assets. Neither Vercel request handlers nor Cloudflare Workers need to spawn Go or Precomp at request time.
- A clean build can be repeated after materialization without accidentally committing restored files without filters.

## Tech stack and structure

- archive/cmd/litematic/: Go codec, history export/materialization and tests.
- archive/.github/workflows/: verify restored input before archive metadata generation; normalize controlled raw uploads when filters are enabled.
- website/scripts/ and website/data/: build orchestration and generated download metadata.
- website/api/download.js: current and historical download resolution, preserving counters.
- website/scripts/build-static.ts: publication filtering and prepared-asset copying.
- website/test/archive/ and website/e2e/: API, filesystem/build and real HTTP download checks.
- website/.github/workflows/ and website/vercel.json: required build preparation and validation.
- Generated original downloads: ignored build output; never manually edit generated artifacts.

## Code style

Follow both repositories' AGENTS.md rules and existing formatting.
Go uses gofmt and explicit error returns; binary processing stays in Go.
Website integration follows its existing ESM/TypeScript conventions, lowerCamelCase and documented exported APIs.
Comments and identifiers remain English. Do not bypass types or weaken existing gates.

```go
original, err := a.decode(blob)
if err != nil {
    return fmt.Errorf("restore historical projection: %w", err)
}
```

## Commands and verification

Current executable baselines; the approved implementation plan will name added Go subcommands and targeted test files.

```sh
# In archive: prepare the pinned native tool without configuring filters.
go run ./cmd/litematic install
go test ./...
go vet ./...
go run ./cmd/litematic verify

# In website: existing build and quality gates.
pnpm install --frozen-lockfile
pnpm run build
pnpm run check:types
pnpm run format:check
pnpm run lint
pnpm run check:emoji
pnpm run worker:check
pnpm run test
pnpm run check:paths
pnpm run test:e2e
```

Use a temporary Git repository for conversion and history fixtures, and a local HTTP server to verify downloadable bodies.
Do not run the publishing script as a test because it can push main.

## Testing strategy and acceptance criteria

1. Test first against fixtures containing at least two small block edits, a rename, deletion, a raw gzip revision, an OSTLTM01 revision, and the world-ZIP exception.
2. Restore each fixture's current and historical downloads byte for byte, verifying original SHA-256, byte length and filename.
3. Exercise stable IDs, aliases, raw=1, Unicode/space filenames, GET, HEAD, unavailable revisions, traversal and malformed paths.
4. Verify decoding failures stop publication and never fall back to serving stored bytes; a missing history entry never returns the current file.
5. Verify repeated builds, deduplication and exclusion of .cache/executables/Git internals.
6. Run the website's applicable existing quality gates without weakening them. Report any environmental blockers or skipped checks explicitly.
7. On the real archive, verify all current litematics and every unique reachable historical litematic blob, including original hashes after HTTP download.
8. Verify image sources and derivatives have no changes and that image generation behavior is unaffected.
9. Only after fixture and real-data download checks pass, enable the local required filter and add the .litematic-only attributes rule; normalize tracked litematics and prove the working tree still contains originals.
10. Verify the archive metadata build consumes restored originals and controlled uploads of raw litematics are normalized consistently; restore/verify failures must block the archive release.
11. Preserve old commits. Save changes on local codex branches with reviewable commits and record the precise tested archive and website revisions.

## Boundaries and rollout

- Always: preserve original bytes and metadata hashes; keep test history isolated; run checks before commits; document failures and rollback.
- Already authorized: adapt build/download integration and related CI preparation; after verification enable the local litematic filter and normalize current tracked projections.
- Ask first: deploy/push production changes, add external storage/services or secrets, rewrite history, or expand image/UI scope.
- Never: expose OSTLTM01 as a playable litematic, publish cache binaries, manually alter generated artifacts, discard unrelated work, or bypass failed verification.
- Production order: publish compatible tooling, deploy the compatible website and confirm current/history HTTP downloads, then publish archive storage conversion. Do not push converted archive blobs ahead of compatible consumers.
- Local verification and local filter activation do not by themselves prove the production website has been deployed.
- Rollback: before publication, remove the local filter/attributes and restore the pre-conversion index with originals while preserving unrelated changes. Production rollback must keep compatible download assets available for already published stored commits.

## Open questions

No additional product choice is required for this proposed scope. Review the historical download URL contract and the build-time materialization approach.
Production publishing remains a separate explicit action after reviewable changes and verification are complete.
