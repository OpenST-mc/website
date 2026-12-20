# R2 migration source finalization

## Scope

The user authorized committing and pushing the remaining R2 Worker code and migration documentation while preserving
the original workspace's current content submodule state.

The local main branch was first synchronized with the already-published frontend commit
`15b839896220213bc4507922c09ea93a6a79b7b3`. All ten affected working files matched that commit's Git blobs and the index
was empty before synchronization. Only branch/index metadata advanced; no working file or submodule checkout changed.
The separate GitHub-hosted storage draft remains local and is excluded from these commits.

## Commit organization

- `8127b11`: R2 storage with shared seven-day expiry, bounded multipart/upload helpers, and storage tests.
- `1748236`: integrated archive/Wiki upload migration, streamed GET/HEAD downloads, R2 binding, and route regressions.
- `678ee11`: reproducible local workerd memory measurement script and its original results.
- `d26caec`: approved R2 specification, completed task records, previous task archives, and operating instructions.
- `df2f86f`: production Worker, temporary download, and scoped edge-rule verification evidence.
- The final documentation commit records frontend deployment, the user's real submission acceptance, and this summary.

The route entry point and upload handlers share a changed parameter contract and are kept in one integration commit.
An attempted download-only split failed ten legacy upload/review tests because it retained the old handlers. That split
was not committed; grouping the dependent changes restored all 337 tests. No deployed runtime code was changed to
accommodate commit organization.

## Verification

Verification used the independent worktree with the parent's pinned content commit
`320382e08ee11fdee3d88142a30bd41a3674037d`, leaving the original checkout untouched.

- Storage-only increment: 9 tests passed.
- Full Worker/frontend combination: 337 tests in 51 files passed with the original root global setup.
- Full application build passed, including real archive preparation, SSG, static assets, and build guards.
- Worker dry run passed: 111.26 KiB uncompressed, 28.07 KiB gzip, with `SUBMISSION_BUCKET(openst)`.
- Application/data-runtime type checks, lint, formatting, style, emoji, and path guards passed.
- The memory script passed syntax/lint/format/style checks. Its unchanged code's earlier real 50 MiB measurements
  and complete byte verification are retained, with sampling and production-isolate limits documented.
- The unchanged frontend's previously passing complete-site submission E2E and successful CI remain applicable.
  The user's real production submission and its ZIP/JPG GET/HEAD and preview-byte checks are recorded separately.
- Explicit staging and staged-content checks exclude the content gitlink, environment files, generated build/cache
  output, and recognized credential formats. No dependency or lockfile change is included.

The build retains the existing warning for a minified resource chunk over 500 KiB. No threshold or quality gate changed.
This source finalization does not run the manual Worker deployment workflow or mutate cloud security/storage settings.
Normal Git-hosted frontend/CI automation may run when the resulting commits reach main.

## Preserved content state

The original content checkout stays at `5319ab35c09f23a9b4cd60ad88ebf6a911a527c6` with its original clean inner working tree.
The parent repository continues to pin `320382e08ee11fdee3d88142a30bd41a3674037d`; the local gitlink difference is intentional
and is not staged or committed. Compare both the submodule HEAD and inner status, not just the parent `M content` marker.

## Related evidence

- [R2 operating instructions](../r2-submission-storage.md)
- [Worker deployment and rollback](r2-worker-deployment-2026-12-20.md)
- [Scoped download challenge correction](r2-download-waf-2026-12-20.md)
- [Frontend release and rollback](r2-frontend-release-2026-12-20.md)
- [User manual acceptance](r2-manual-submission-2026-12-20.json)
