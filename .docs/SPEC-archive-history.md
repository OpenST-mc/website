# Spec: 稿件更改历史与历史文件下载

## Status

Implemented with functional, browser, build-cost and deployment-size acceptance verified.
The user approved the scope, implementation plan and numerical budgets.
Measured evidence and reproducible verification entrypoints are recorded in `tasks/todo.md`.
One capability: inspect primary archive file-content history and download its historical original files.
Pure moves, renames and external manuscript metadata changes do not create file versions.
During implementation the user additionally approved authoritative `.meta.json.id` with inferred legacy-client-ID continuity.
No deployment, push, history rewrite or submodule checkout change is authorized.
Implementation decisions and acceptance tests are in `tasks/plan.md` and `tasks/todo.md`.

## Objective and assumptions

- Every existing manuscript detail dialog has its own change-history section, identified by stable `sub_id`.
- Git history is the source of truth; editors do not maintain a second changelog.
- History records primary archive original-byte changes, not manuscript metadata or filesystem moves.
- Compare original file SHA-256 and size; ignore path, filename, description, author, tags and preview-only edits.
- A move or rename accompanied by changed original bytes remains a real file version.
- Historical downloads cover the submission's primary archive file, not just `.litematic`.
- A download delivers the complete original file at that revision, not a patch or stored OSTLTM01 bytes.
- Show file-content changes and a GitHub diff link; an embedded block-level litematic diff viewer is outside scope.
- Preserve the existing detail dialog, latest-version download, deep links, favorites and download counters.

## Observed implementation

- `src/features/archive/components/DetailModal.tsx` shows current metadata and `/api/download?id=...` only.
- `api/download.js` already supports historical litematic downloads using `rev` and `path`.
- `data/download-contract.js` validates those parameters against the prepared reachable-history manifest.
- `scripts/prepare-archive.ts` invokes archive's Go preparation tool and imports its original-byte manifest.
- `.docs/SPEC-litematic-downloads.md` explicitly excluded a history UI; this feature extends that scope.
- The current `content` checkout is `5319ab35c09f23a9b4cd60ad88ebf6a911a527c6`,
  while website HEAD records `320382e08ee11fdee3d88142a30bd41a3674037d`.
  The checkout lacks `cmd/litematic` and `go.mod`; the recorded commit is not available in its local object database.
  Preserve this user-owned checkout. Resolve compatible archive tooling before end-to-end implementation verification,
  using an isolated checkout if needed rather than silently switching `content`.

## User-visible contract

1. In each detail dialog, expose a collapsible “更改历史” section, newest first.
2. Each record shows commit time, subject, abbreviated commit ID, file-content change and a GitHub diff link.
   Distinguish the Git contributor from the manuscript author; do not expose contributor email addresses.
3. A revision with a primary archive file offers “下载此版本”, preserving its historical filename and bytes.
   Metadata-only and move-only revisions have no timeline row, but exact revision downloads still resolve.
4. A revision without a primary archive file explicitly says there is no downloadable file; never substitute latest bytes.
5. Follow the submission across folder/category/file renames and filename/type changes without mixing submissions.
6. Ignore metadata, previews, moves, renames, generated indexes and storage-only changes with identical original bytes.
   Keep the first attached file version, content edits, removal and restoration; never invent a version without a file.
   A manuscript that has never had a primary file has a valid empty file history.
7. Loading, empty and failed-history states are distinct. History failure does not disable current downloads.
   Switching or closing dialogs must not display a late response from a different manuscript.
8. The history list works on mobile and with keyboard navigation, retaining dialog focus and Escape behavior.

## Data and download boundaries

- Generate history at build time from commits reachable from the archive revision pinned by that build.
  Do not call GitHub's commits API on every detail-dialog open or create a history database.
- Associate revisions using stable metadata IDs and explicit continuity rules, not directory basenames alone.
  Pre-ID continuity is an inference, not proof: copies and replacements can be indistinguishable in Git.
  Mark inferred identity in history output and the UI; fail when the documented evidence rules are not satisfied.
  A stale client-supplied `info.json.id` cannot override or veto authoritative `.meta.json.id`.
  Different authoritative IDs, duplicate IDs and ambiguous moves remain strict failures.
- Inspect diffs to identify affected manuscripts; do not attach the repository-wide commit list to every manuscript.
  Include a merge's actual effect without duplicating already represented ancestor changes.
- Emit per-manuscript history assets and fetch only the opened manuscript's history.
  Keep revision/path lookup metadata private to build and API consumers where appropriate.
- Missing Git history, ambiguous mapping or missing restoration data fails generation rather than publishing partial history.
- Keep `/api/download?id=<id>` and existing `/api/download?rev=<commit>&path=<path>` working.
- Add `/api/download?id=<id>&rev=<full-commit-id>` for history UI downloads.
  Resolve the historical filename/path server-side from the checked manuscript history.
  Reject ambiguous `id` plus `path` requests and malformed or unpublished revisions.
- Historical litematics reuse prepared original-byte assets and existing restoration checks.
  Ordinary Git-stored files may resolve to an exact allowlisted commit/path on the existing archive origin;
  do not duplicate them merely to implement history browsing.
- Respect the existing acceleration choice where the selected file uses a supported raw/CDN origin.
  `raw=1` must never expose encoded litematic storage.
- Keep historical-download counting behavior unchanged; GET/HEAD resolution agrees and HEAD never increments counters.
- Invalid parameters return 400; absent manuscripts, historical entries or files return 404.
  Never fall back to another revision. Never accept caller-supplied arbitrary upstream URLs.

## Tech stack and project structure

- React 19, TypeScript and existing Vike/Vite static publication.
- Git CLI during build; existing Go archive tooling for litematic restoration, not request-time decoding.
- `data/`: history generation/validation and generated private download lookups.
- `scripts/`: build preparation, static publication and development-route integration.
- `api/download.js`: current and historical download resolution.
- `src/features/archive/`: history section and lazy loading in the existing detail dialog.
- `test/archive/`, `test/ui/`, `e2e/`: isolated history, API/download and browser coverage.
- Follow existing generated-output conventions; never hand-edit generated catalog or manifest files.

## Code style

Use existing ESM, lowerCamelCase variables, PascalCase types/components and documented exports.
Preserve localized UI text. No type suppressions, new runtime dependencies or weakened gates.

```ts
/** Identify a manuscript's published historical download. */
export interface HistoricalDownload {
  revision: string;
  filename: string;
}
```

## Commands and testing strategy

Use small temporary Git repositories for history fixtures and local HTTP requests for download bytes.
Run focused tests after implementation; do not use production services as test storage.
Existing commands relevant to this capability:

```sh
pnpm exec vp test run test/archive/download-contract.test.ts test/archive/archive-functions.test.ts test/archive/download-http.test.ts
pnpm exec vp test run test/ui/components.test.tsx
pnpm run check:types
pnpm exec vp fmt --check .docs/SPEC-archive-history.md
pnpm exec playwright test e2e/archive.spec.ts e2e/downloads.spec.ts
```

The approved implementation plan must name any new focused history tests and file-scoped lint/format checks.
Run real-browser verification on the actual detail dialog, including a mobile viewport and failed-history recovery.

## Success criteria

- Two different manuscripts show independent histories, including when one commit affects both.
- Cover first attachment, file-content edits, removal/restoration, revert, merge and incomplete Git history.
- Verify that metadata, previews and byte-identical renames/category moves add no rows, while move-plus-edit does.
- Files renamed or deleted later still download from their historical revisions with the correct filename and bytes.
- Verify original litematic downloads, a non-litematic archive and unchanged-file revisions through HTTP redirects.
- Exercise Unicode/space filenames, malformed revisions, traversal, missing revisions/files, GET and HEAD.
- Verify late responses, history-load failure/retry, keyboard operation and mobile scrolling in the detail dialog.
- Preserve existing current-download, deep-link and dialog-navigation tests.
- Meet the build-time, memory, private-index and packaged-function budgets in `tasks/plan.md` section 6.
  Record cold/warm conditions, workload dimensions, tool versions and actual function tracing output.
  Budget failures block the candidate; dropping history, changing merge semantics or raising limits is not an optimization.
- Compute generation G from the explicit logical artifact inventory and policy versions in plan section 3.4.
  Transport compression, build metrics and unrelated website changes must not alter G.

## Boundaries

- Always: preserve original bytes, stable IDs, existing quality gates and unrelated working-tree changes.
- Ask first: deploy/push, change the user's content checkout, rewrite archive history, add storage services or dependencies.
- Never: expose encoded litematic blobs, fabricate summaries, mix manuscript identities or silently omit unavailable history.

## Review gate

The proposed functional scope is accepted in principle: per-manuscript change summaries with GitHub diff links,
plus complete historical downloads for all primary archive file types, without an embedded litematic diff viewer.
Review the proposed numerical budgets in `tasks/plan.md` section 6 and their tasks in `tasks/todo.md`.
Principle approval does not mean the proposed thresholds have been measured or that production deployment is authorized.
The completed R2 plan and tasks are preserved in `.docs/PLAN-r2-temporary-submission-uploads-completed.md`
and `.docs/TASKS-r2-temporary-submission-uploads-completed.md`.
