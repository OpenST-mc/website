# Temporary download challenge correction

## Scope and diagnosis

The user authorized correcting Cloudflare challenges on the custom API download domain while preserving all other rules.
Chrome's existing signed-in session was used to inspect and edit the zone configuration.

- Account: `7caf00326943f357dbf55811cd86e0ba`.
- Zone: `openstmc.com`, ID `e819cb2df8ed2fbfa3e733c9429d1fc7`.
- Ruleset: `ca0ca48783f541d89b9503a9a08c433d`.
- Matched rule: `block-1`, ID `bf96945b700e45b28df57ba601fa993d`.
- Action: Managed Challenge; enabled, first in the existing rule order.
- Security event Ray ID: `a6d1a7ac8d073ec1`.

The event identified this custom rule as the source of the challenge for a GET to the temporary ZIP path.
Its expression challenged requests on `api.openstmc.com` except existing allowlisted API paths, legacy `/dl/*`,
and the existing header condition. New `/tmp/submissions/` paths were absent from the exclusions.
The same files returned 200 through the official Worker endpoint; the expired fixture returned 410 there.

## Applied change

Only the expression of the matched rule was edited. Its original 583 characters were preserved byte for byte,
and the following clause was appended. Saving validated successfully. Reopening the rule confirmed that the persisted
998-character expression exactly matched the original expression plus this clause.

```text
and not (
  http.request.method in {"GET" "HEAD" "OPTIONS"}
  and starts_with(http.request.uri.path, "/tmp/submissions/")
  and (
    ends_with(http.request.uri.path, "/archive.zip")
    or ends_with(http.request.uri.path, "/preview.png")
    or ends_with(http.request.uri.path, "/preview.jpg")
    or ends_with(http.request.uri.path, "/preview.jpeg")
    or ends_with(http.request.uri.path, "/preview.webp")
  )
)
```

The pre-existing host condition continues to restrict this rule to `api.openstmc.com`.
This exclusion only prevents this one custom challenge rule from matching these methods and filename suffixes
under the temporary prefix. Worker UUID/path validation, object expiry, private R2 access, and CORS remain in place.
It does not skip subsequent custom rules, rate limiting, managed rules, or other security products.
The existing header condition was preserved without recording its value in this document or regression reports.

The custom rule count remains 3/5 and the rate-limiting rule count remains 1/1. Names, actions, enabled states,
and ordering were unchanged:

| Rule | ID | Action / order |
| --- | --- | --- |
| `block-1` | `bf96945b700e45b28df57ba601fa993d` | Managed Challenge / 1 |
| `block` | `f276c03d87e5406782ca5b0b9bbb386a` | Block / 2 |
| AI Crawl Control | `f6b9090a03a440e78b6a131784bc5462` | Block / 3 |
| `firewall` rate limit | `51a0f34bb7c64fb2801c017ed4b4bf36` | Block / 1 in rate-limiting phase |

No Worker deployment, application code change, credential change, bucket change, or new object write was needed.

## Verification

Identical plain Node HTTP checks were run before and after the edit, without browser cookies, secret headers,
or a forged browser user agent. Before: the ten download/preflight checks failed with 403 challenges and six controls
passed. After: all 16 checks passed. See the [machine-readable results](r2-download-waf-2026-12-20.json).

| Check | Before | After |
| --- | --- | --- |
| ZIP and PNG GET/HEAD | 403 challenge | 200, no challenge |
| Download bytes and content headers | Blocked by challenge | Exact match with official Worker endpoint |
| `no-store`, `nosniff`, expected CORS | Blocked by challenge | Verified |
| Expired object GET/HEAD | 403 challenge | 410, no-store, HEAD empty |
| Missing JPG/JPEG/WebP preview | 403 challenge | 410 |
| OPTIONS requesting HEAD | 403 challenge | 200, HEAD allowed |
| Unrelated API path | 403 challenge | 403 challenge |
| Other temporary filename (`notes.txt`) | 403 challenge | 403 challenge |
| POST to temporary ZIP | 403 challenge | 403 challenge |
| Nested `.git/archive.zip` path | 403 challenge | 403 block, no challenge |
| Unauthenticated archive upload | 401 | 401 |
| Health | 200 | 200 |

The nested `.git` control now reaches the existing subsequent block rule and is still denied.
No load test or rate-limit configuration change was performed. Authenticated HTTP upload success remains outside
this verification, as the user previously deferred supplying an existing production credential.
The prior deployment's 133 focused tests and independent Worker packaging results remain applicable to unchanged code.
Full root application tests/build remain blocked by the previously documented content setup issue; no gates were changed.

## Rollback and future releases

To roll back only this correction, edit the same rule and remove exactly the appended clause shown above.
Keep its original expression, action, enabled status, and ordering. Do not delete the rule or add a broad Skip rule.
Rollback would restore the download challenge, so reserve it for a confirmed problem caused by this exception.

After future route or edge-rule changes, use a fresh unexpired submission to repeat anonymous custom-domain GET/HEAD
and OPTIONS checks, compare ZIP/preview bytes against the stored resources, and test expired objects plus protected
control paths. Existing smoke objects are temporary and will expire under the established lifecycle rule.

Reference: [Cloudflare expression functions](https://developers.cloudflare.com/ruleset-engine/rules-language/functions/).
