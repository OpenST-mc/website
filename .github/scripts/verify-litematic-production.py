import datetime
import hashlib
import json
import pathlib
import urllib.error
import urllib.parse
import urllib.request

plan = json.loads(pathlib.Path(".github/scripts/litematic-production-plan.json").read_text(encoding="utf-8"))
origin = plan["origin"]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

opener = urllib.request.build_opener(NoRedirect())
def request(url, method="GET"):
    try:
        return opener.open(urllib.request.Request(url, method=method, headers={
            "User-Agent": "OpenST-production-rollout-verification"
        }), timeout=45)
    except urllib.error.HTTPError as error:
        return error

report = {"phase": plan["phase"], "origin": origin, "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
          "success": False, "checks": []}
try:
    health = request(origin + "/health")
    report["health"] = {"status": health.status, "mitigated": health.headers.get("x-vercel-mitigated")}
    assert health.status == 200, ("Production health request", report["health"])
    health.close()
    cases = list(plan["cases"])
    if plan["revision"]:
        cases.append(dict(cases[0], kind="synced_revision",
                          query={"rev": plan["revision"], "path": cases[0]["relative"]}))
    for case in cases:
        api = request(origin + "/api/download?" + urllib.parse.urlencode(case["query"]))
        assert api.status == 302, (case["kind"], "API status", api.status, api.headers.get("x-vercel-mitigated"))
        target = urllib.parse.urljoin(origin, api.headers.get("location", ""))
        api.close()
        expected = case["expected"]
        filename = case["relative"].rsplit("/", 1)[-1]
        parts = urllib.parse.urlsplit(target)
        assert parts.netloc == urllib.parse.urlsplit(origin).netloc, ("Unexpected origin", target)
        assert parts.path.startswith("/downloads/" + expected["sha256"] + "/"), ("Unexpected target", target)
        assert urllib.parse.unquote(parts.path.rsplit("/", 1)[-1]) == filename
        asset = request(target)
        assert asset.status == 200, ("Asset status", asset.status, asset.headers.get("x-vercel-mitigated"))
        disposition = asset.headers.get("content-disposition", "")
        assert "filename*=UTF-8''" in disposition, ("Missing filename", disposition)
        assert urllib.parse.unquote(disposition.split("filename*=UTF-8''", 1)[1]) == filename
        body = asset.read()
        assert len(body) == expected["size"] and hashlib.sha256(body).hexdigest() == expected["sha256"]
        assert asset.headers.get("x-content-sha256") == expected["sha256"]
        assert not body.startswith(b"OSTLTM01")
        asset.close()
        head = request(target, "HEAD")
        assert head.status == 200 and head.read() == b""
        head.close()
        result = {"kind": case["kind"], "query": case["query"], "filename": filename, **expected,
                  "api_status": 302, "asset_status": 200, "head_status": 200}
        report["checks"].append(result)
        print(json.dumps(result, ensure_ascii=False), flush=True)
    report["success"] = True
except Exception as error:
    report["error"] = repr(error)
    raise
finally:
    pathlib.Path("production-download-results.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False), flush=True)
