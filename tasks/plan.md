# Plan: Litematic build and download compatibility

Approved scope: .docs/SPEC-litematic-downloads.md (user confirmed implementation).

## Design

Go exports complete reachable revision/path maps and original-byte assets keyed by SHA-256.
The website prepares those assets before import, resolves current/history API downloads from the generated manifest,
and publishes assets via static routing that preserves filenames without request-time decompression.
No external storage, new runtime dependencies, image processing or history rewrite is required.

## Dependency order and verification

1. Go history materialization: test mixed raw/stored revisions, edits, rename/deletion, ZIP exception and shallow/corrupt failures.
2. Website build preparation: prepare complete submodule history, Go/Precomp and restored content; exclude caches and internals.
3. API and static downloads: current aliases/raw option, historical rev/path validation, filenames, GET/HEAD and counters.
4. Verification: full website gates, HTTP byte/hash comparisons for fixtures and every real unique historical blob.
5. Archive activation: only after successful download checks, wire archive CI, enable local required filters, normalize and verify originals.

Each step is committed after relevant tests pass. No pushing or production deployment is authorized.

## Risks

- Missing history: explicitly unshallow and reject incomplete history in Go.
- Build tool availability: bootstrap a pinned, hash-verified Go release on supported Linux builds if absent.
- Corrupt stored data: fail the build; never publish an undecoded fallback.
- Route/header parity: use the same static download contract in local HTTP tests and Vercel configuration.
- Existing work: use this isolated worktree; preserve the original website checkout and its unrelated specs.

## Checkpoints

- Foundation: Go fixture tests pass and history export is deterministic.
- Integration: website build/tests and HTTP downloads pass before changing archive filters.
- Complete: archive filter/index/working bytes verified; generated assets and images absent from commits.
