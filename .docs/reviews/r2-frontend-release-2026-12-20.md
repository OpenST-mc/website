# R2 submission frontend deployment

## Authorized scope and release candidate

The user authorized deploying the frontend and verifying the submission page's R2 temporary links.
Only the approved frontend migration, its tests, and its release notes are included in this release.
Worker deployment, Cloudflare security rules, credentials, and the original content checkout are preserved.

- Repository: `OpenST-mc/website`.
- Baseline main commit: `daed7002de6156f6aa3f069b34ebed038389a340`.
- Candidate: `15b839896220213bc4507922c09ea93a6a79b7b3`.
- Deployment tag: `deploy/r2-frontend-2026-12-20`.
- Release branch: `codex/r2-frontend-release`.
- Worktree: `C:/Users/weizh/.codex/worktrees/r2-frontend/openst-web` (attached to this chat).
- Content pinned by the parent project: `320382e08ee11fdee3d88142a30bd41a3674037d`.
- Original workspace content remains at `5319ab35c09f23a9b4cd60ad88ebf6a911a527c6`.

The original content checkout lacks the Go build module required by this parent project.
An independent worktree restored the already-pinned content commit rather than changing the user's checkout.
Its standard Go preparation generated the real current and historical projection files and download manifest.
No generated manifest was fabricated and no quality gate was disabled.

## Verification before deployment

- Full configured build passed, including archive preparation, vendor generation, SSG, static assets, and `check:build`.
- Full candidate test suite: 291 tests in 46 files passed with the original root test setup.
- Application/data-runtime types, lint, formatting, style, emoji, and path guards passed.
- Native lockfile dependency audit found zero vulnerabilities across 736 dependencies.
- Existing submission E2E passed in installed Chrome against the actual complete build.
  It verified packed ZIP contents, login flow, size rejection before upload, failed-upload retry, preserved inputs,
  keyboard submission, temporary ZIP/preview links and seven-day text in issue data, canonical completion URL,
  and no browser page errors. Authentication and write responses were intercepted; no real issue was created.
- The real frontend parser accepted the existing real R2 fixture's resource URLs and expiry.
  Anonymous custom-domain downloads returned 200, correct CORS, ZIP 318 bytes and PNG 68 bytes, without a challenge.
- Browser inspection confirmed the built login page renders correctly without console errors or warnings.
- Baseline production page rendered the authenticated submission form without console errors or warnings.
  It did not yet contain the new seven-day notice. A plain Node request received 429; browser access succeeded.

The build retains an existing warning for a minified resource chunk over 500 kB. The threshold was not changed.
No production credential was extracted or rotated. At release time, authenticated real upload success was deferred by
the user's earlier choice; mocked write-flow verification and real download verification were recorded separately.

See [preflight machine-readable results](r2-frontend-preflight-2026-12-20.json).

## Deployment mechanism and rollback

GitHub's current main status identifies the existing Vercel project as `open-st/website`.
The current Vercel browser account cannot open that project, but the existing GitHub account has repository admin/push
permission. The branch has no effective required rules. The already-configured Git integration accepts the candidate
branch and started a preview deployment; no new hosting project or deployment credential was created.

Preview deployment: `DwmTxAWsHBMirdEXxh3PHPMBzWnD`.
The candidate was pushed to its independent branch first. Production publication must follow a successful preview,
and must verify that remote main still matches the baseline before advancing it without force.

If the frontend release causes submission failures or page errors, revert only the candidate commit on top of current
main and push the normal fast-forward revert through the same deployment integration. Do not force-push or reset shared
history. Keep the R2 Worker and bucket objects intact: an older frontend still receives the ZIP download URL from R2.
Verify the reverted production page before considering rollback complete.

## Release status

Preview deployment succeeded at 2026-12-20T22:16:42Z according to GitHub's Vercel status.
The preview browser check reached Vercel's team access protection and could not inspect the page; protection was preserved.
The complete local build's submission E2E is the pre-publication browser verification.

Remote main was rechecked against the baseline and advanced normally to the candidate commit without force.
Production deployment `5PbR9UxBQqXJcjtwvcjoaXxwyjJJ` succeeded at 2026-12-20T22:19:15Z.
The deployed page is [the production submission portal](https://openstmc.com/upload).

After reloading the production page in Chrome, the authenticated form rendered normally and displayed the exact new
seven-day temporary-file notice. Submission remained disabled before the required inputs were supplied.
The loaded upload entry was `/assets/entries/src_pages_upload.CyJTejEf.js`; there were no browser console errors or warnings.
Post-deployment anonymous R2 ZIP and PNG reads again returned 200, their expected 318/68 bytes, correct CORS, and no challenge.

GitHub CI passed both `Build + E2E` and `Format / Lint / Emoji / Worker / Types / Unit / Paths`.
React Doctor, CodeQL, and the repository's existing Pages deployment also succeeded.
See the [successful CI run](https://github.com/OpenST-mc/website/actions/runs/50687509706).

The agent created no real submission or GitHub issue during release verification. The subsequent user-performed
production submission is recorded below separately from the intercepted-write submission E2E.

## User manual production acceptance

The user reported manually testing submission after deployment. A read-only check found their new review
[Issue #129](https://github.com/OpenST-mc/Submissions/issues/129), created at 2026-12-20T22:23:36Z.
It includes the expected R2 ZIP and JPG preview links, seven-day notice, and expiry `2026-12-27T22:23:35.104Z`.
The real frontend resource parser accepts that exact link pair and expiry.

Both resources returned 200 for anonymous GET and HEAD without a Cloudflare challenge, with correct content type,
length, CORS, `no-store`, and `nosniff`. The ZIP is valid (1,747,607 bytes); its embedded preview matches the standalone
JPG (1,736,431 bytes) byte for byte. Its metadata points to that preview.

This verifies the result of the user's real production submission through issue creation and R2 downloads.
The agent did not access a token/request trace or create, modify, close, or comment on the issue.
See [manual acceptance evidence](r2-manual-submission-2026-12-20.json).
