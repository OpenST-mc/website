# PR #45 and #51 rebase review

Date: 2026-12-19

## Reviewed bases and scope

- PRs #48, #49 and #50 were merged in order. The resulting main commit is
  `9fd0f3cb682fc0f75ea26c80679a2a2b3b643ebc`.
- PR #45 was rebased onto latest main
  `981078fdbb3c09bef20455c8305d41cadfdaba8b`, including #44's tsrs
  type-checker change. Its reviewed final commit is
  `e67aa8e993e138230d5f8d12235de75a60c17006`.
- PR #51 remains stacked on #45 and contains the directory reorganization
  and this review record. Neither #45 nor #51 was merged.

## Verdict

No unresolved Critical or Required findings remain in the reviewed
snapshots. The review covered correctness, readability, architecture,
security boundaries and performance. Dependency versions and quality
gates were preserved.

## Integration findings resolved

- Retained the shared PNG/JPG/JPEG/WebP preview allowlist and validation
  in the packer, submission hook and editor hook. Moved file pickers keep
  the explicit accept list. Updated an accessibility test's old picker
  selector while retaining its keyboard activation assertions.
- Combined the health page's successful-HTTP and opaque-response states
  with #45's unmount cancellation and stale-result isolation. The CDN
  fallback uses the same combined cancellation signal. Added tests for
  all-service failure, partial failure, opaque responses, fallback
  cancellation, local offline transitions and the rendered offline badge.
- Restored the original LOCAL OFFLINE badge after a conflict-resolution
  identifier rename affected its text. The new UI regression failed
  before the correction and passed afterward.
- Kept the obsolete Worker signature paths, multipart editor uploads and
  old-site fixtures removed by #50. Current submission, Wiki, upload-grant
  and optimistic revision behavior remains covered by the Worker tests.
- Corrected a newly added Worker-route test import after its file moved.
  Removed directory documentation for the deleted legacy fixtures.

## Directory migration review

Recorded 116 relocations and compared 142 implementation snapshots,
including consumers outside src. Of these, 132 matched after normalizing
module paths and scanning without whitespace or comments. The remaining
ten were inspected for expected asset-relative URLs, import formatting,
fixture path strings, test-root traversal, worker entry paths, Vike client
configuration and build-output entry names.

Seven Vike route files remain thin re-exports. Browser entries, Worker and
Edge imports, CSS discovery, recursive test discovery and static resource
URLs were checked. No feature behavior was intentionally added by #51.

## Verification

Both final source snapshots passed:

- Formatting, lint and style guard, TypeScript, emoji and path checks.
- 271 Vitest tests across 42 files and nine Node URL tests.
- Production build, ten prerendered documents, static resources and CSP
  assertions.
- 47 Playwright tests against a freshly started production preview.
- Worker bundle dry run and React Doctor with zero diagnostics.

Browser verification used installed Chrome and a temporary configuration
that changes only the browser channel, preview port and server working
directory. Assertions, timeouts and retry settings were retained.

Negative verification:

- Reversing the permission-cache success condition caused three tests to
  fail. The source was restored and the regression suite passed.
- An incorrect standalone-client expectation was rejected by the build
  checker. The checker was restored and passed again.

The original workspace's uncommitted changes were preserved. No Worker
deployment was triggered. Remote CI results are tracked separately in
each PR's Checks tab.
