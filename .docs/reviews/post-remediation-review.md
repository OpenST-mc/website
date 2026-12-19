# Post-remediation regression review

Date: 2026-12-18

Scope: authorization checks, modal interactions, and state ownership in
the uncommitted style and React Doctor remediation. Existing user changes
were preserved. No dependencies or quality rules were changed in this
review.

## Findings and fixes

### Required (P2): temporary permission failures poisoned session caches

Locations: `workers/src/lib/github.js` and
`workers/src/routes/auth.js`.

An unsuccessful repository lookup correctly produced `isAdmin: false`,
but that fallback was cached for 600 seconds. A subsequent lookup with
the same token remained non-administrator after GitHub recovered. The
HTTP-status remediation also exposed this behavior for plain-text error
responses, which previously failed during JSON parsing.

Both session resolution and OAuth cache priming now cache only successful
repository lookups. Failed lookups still deny administrator access and
are retried on the next request. Explicitly verified `push: false` results
retain their normal cache lifetime.

Regression coverage: `test/session-permission-cache.test.ts` exercises
both entry points, recovery from HTTP 503, and caching of verified
negative results. Both recovery cases failed before the fix. Inverting
the new cache condition caused three tests to fail; source was restored.

### Required (P2): the download acceleration track stopped responding

Location: `src/components/DetailModal.tsx`.

The visible switch track had been moved out of a native label. Clicking
the track therefore did not activate its visually hidden checkbox. The
whole control now uses a native label, with its accessible name linked
to the visible title. Its contents use valid phrasing elements.

Regression coverage: Playwright clicks the visible track twice and then
uses Space on the checkbox. The pointer assertion failed before the fix.

### Required (P2): history navigation left modal state and focus behind

Locations: `src/pages/archive/+Page.tsx`,
`src/components/ImageZoom.tsx`, and `src/hooks/useDialog.ts`.

Navigating Back with image zoom open removed the details but left the
image dialog and body scroll lock behind. This history-state gap already
existed before the remediation and remained in the reviewed changes.
Closing both native layers also exposed a focus-order problem: the
details attempted to focus the card while the image dialog still made
that card inert.

History changes and detail dismissal now clear zoom state. The image
component owns and restores the previous overflow value on unmount.
Dialog layers transfer their return-focus target when a covered layer is
removed, and only the top layer handles keyboard events.

Regression coverage checks Back/Forward, absence of orphan dialogs,
scroll restoration, card focus, nested Escape/Tab behavior, and removal
of a covered layer while its upper layer remains open. Browser history
and focus assertions failed before the respective fixes. Removing the
top-layer keyboard guard also made the new unit test fail.

## Other reviewed behavior

- Administrator writes still require the authenticated server session,
  a GitHub token, and fresh repository push permission at the Edge proxy.
  Tests cover rejected sessions and revoked repository permission.
- Worker writes retain signed proxy or upload-grant authentication,
  administrator authorization, and optimistic revision checks.
- Favorites retain stable-ID conversion, ambiguous legacy names, storage
  subscriptions, and in-memory operation after storage-write failure.
- Catalog and health requests retain cancellation and stale-result
  guards. Markdown remains sanitized at the rendering boundary.
- No orphaned implementation was introduced by these fixes.

## Final verification

- Unit/integration tests: 42 files, 271 tests passed.
- Browser tests: 45 passed using installed Chrome against a fresh preview
  of the final production build, including the new history and switch
  scenarios and the existing 320/768/1024/1440 px layout tests.
- React Doctor: zero diagnostics; warning blocking and inline-disable
  neutralization retained. Remote scoring remains skipped by the
  existing `doctor:check` command.
- Formatting, lint/style guard, TypeScript, emoji guard, path checks,
  production build/SSG assertions, and Worker dry run passed.
- Owned-source comment scan: zero Chinese comments.
- `git diff --check`: passed.

Authorization tests use controlled upstream responses rather than live
accounts. No production writes or deployments were performed. The
existing axe color-contrast exception was not changed; other applicable
axe checks passed. Chrome DevTools MCP was unavailable, so browser
verification used the project's Playwright suite, DOM assertions, and
screenshots.
