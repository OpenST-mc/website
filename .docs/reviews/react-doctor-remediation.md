# React Doctor remediation

Date: 2026-12-18

The baseline contained 65 diagnostics: 3 errors and 62 warnings. The
full audit now reports zero diagnostics. No rule configurations,
inline suppressions, baseline filters, or source exclusions were added.

## Changes

| Area | Resolution |
| --- | --- |
| Authentication | Reject unsuccessful OAuth token and profile responses. Read repository permissions only from successful responses. Parse independent successful responses concurrently. |
| Proxy responses | Stream upstream bodies with their original status and media type, including error responses, instead of buffering unchecked bodies as text. |
| Telegram downloads | Return a gateway error before interpreting unsuccessful metadata responses. Preserve the existing unavailable-file result for explicit Telegram rejections. |
| Commit safety | Update dialog callbacks after commit. Read health report data through its callback dependencies. Abort health probes on unmount and ignore cancelled results. |
| Favorites | Use a storage subscription with an explicit server snapshot. Persist once per user action, outside React state updater functions; retain legacy name migration and in-memory operation when storage writes fail. |
| Accessibility | Use native modal dialogs, retain focus restoration and topmost Escape handling, give Markdown images native zoom buttons, associate persistent visible field labels, and make preview selection a native button. |
| Resource ownership | Pair each object URL with cleanup for replacement, unmount, successful downloads, and failed download clicks. Reset packer processing state in finally. |
| Rendering and layout | Keep browser initialization out of server module evaluation. Use explicit transition properties and passive touch handling. Bound fields within narrow viewports. |
| Search | Compile hierarchical tag requirements before iterating records and use Set/Map membership. Deduplicate flattened tag controls. |
| File discovery | Bound parallel directory reads to eight while retaining deterministic results. The generated archive database remained byte-for-byte identical. |
| Component structure | Separate archive results and pagination, catalog loading, favorites storage, submission processing, editor processing, and their focused views. Keep Markdown sanitization at its rendering boundary. |

The filter benchmark used 8,200 records and ten iterations: approximately
20.03 ms before and 7.72 ms after, with identical returned records. These
are local measurements, not a browser performance guarantee.

## Verification

- `pnpm run doctor:check`: zero errors and warnings, with inline
  suppressions neutralized and warnings treated as failures.
- `pnpm run format:check`, `lint`, `check:types`, `check:emoji`, and
  `check:paths`: passed.
- `pnpm run test`: 41 files and 265 tests passed.
- `pnpm run build`: passed, including SSG and output assertions.
- `pnpm run worker:check`: passed; dry run only.
- Browser verification: all 43 tests passed using the installed Chrome,
  including nested-dialog focus restoration and 320/768/1024/1440 px
  form layouts. Existing assertions and timeouts were retained.
- The permissions regression test failed when the HTTP-status guard was
  deliberately removed, then passed with the original fix restored.

Vitest uses at most four workers to avoid contention between jsdom
startup and the configuration loader. Existing timeouts and assertions
were retained.

`doctor:check` skips the remote score service, which was unreachable.
It runs all local diagnostic rules and does not respect inline rule
disables. The existing score-oriented `doctor` command remains intact.

The preview process was restarted after the final build. Reusing the
previous process had served a cached entry-script URL with HTTP 404;
the fresh process served its entry scripts with HTTP 200. The final
browser run used that fresh process.
