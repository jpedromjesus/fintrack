"""A local stand-in for the few GitHub REST endpoints FinTrack uses, for the tests.

It answers the way GitHub's documentation says GitHub does: the same status codes, the same shapes, and the
same cross-origin (CORS) rules, including a preflight that only allows the request headers GitHub lists.
State lives in memory. The /__state and /__set addresses are for the tests and are not part of GitHub.

  python3 ghmock.py 8790
"""
import base64, datetime, hashlib, json, socket, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

# docs.github.com: "Using CORS and JSONP to make cross-origin requests"
ALLOW_HEADERS = ["authorization", "content-type", "if-match", "if-modified-since", "if-none-match", "if-unmodified-since", "x-requested-with"]
ALLOW_METHODS = "GET, POST, PATCH, PUT, DELETE"
# as GitHub's answers carried it on 19 December 2026 (wider than the documentation's example)
EXPOSE = "ETag, Link, Location, Retry-After, X-GitHub-OTP, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Used, X-RateLimit-Resource, X-RateLimit-Reset, X-OAuth-Scopes, X-Accepted-OAuth-Scopes, X-Poll-Interval, X-GitHub-Media-Type, X-GitHub-SSO, X-GitHub-Request-Id, Deprecation, Sunset, Warning"
SAFE = {"accept", "accept-language", "content-language"}   # a browser sends these without asking

LOCK = threading.Lock()
KEYS = {"good-key": {"write": True}, "second-key": {"write": True}, "read-key": {"write": False}}


def blob_sha(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


class Repo:
    def __init__(self, private=True, readme=True):
        self.private = private
        self.files = {}
        self.commits = []
        if readme:
            self.commit({"README.md": b"# data\n"}, "Initial commit")

    def commit(self, changes, message):
        for path, data in changes.items():
            if data is None:   # a file removed; a folder with nothing left in it is gone with it, as in git
                self.files.pop(path, None)
            else:
                self.files[path] = data
        n = len(self.commits)
        sha = hashlib.sha1(("%d|%s|%s" % (n, message, json.dumps(sorted((p, blob_sha(d)) for p, d in self.files.items())))).encode()).hexdigest()
        when = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.commits.append({"sha": sha, "message": message, "date": when, "paths": sorted(changes), "tree": dict(self.files)})
        return sha

    def tree(self, ref):
        if not ref:
            return self.files
        for c in self.commits:
            if c["sha"] == ref or c["sha"].startswith(ref):
                return c["tree"]
        return None


def fresh():
    return {"repos": {"tester/fintrack-data": Repo(), "tester/second": Repo(), "tester/public-repo": Repo(private=False), "tester/empty": Repo(readme=False), "yourname/fintrack-data": Repo()},
            "mode": "ok", "lose": 0, "drop": 0, "big": 1024 * 1024, "log": [], "refused": [], "trees": {}, "drafts": {}, "race": None}


STATE = fresh()


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Expose-Headers", EXPOSE)

    def send(self, status, body, ctype="application/json; charset=utf-8", extra=None):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, max-age=60, s-maxage=60")
        if not (extra and "x-ratelimit-remaining" in extra):
            self.send_header("x-ratelimit-remaining", "4990")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    # ----- the preflight a browser sends before a request with a key in its headers -----
    def do_OPTIONS(self):
        asked = [h.strip().lower() for h in (self.headers.get("Access-Control-Request-Headers") or "").split(",") if h.strip()]
        bad = [h for h in asked if h not in ALLOW_HEADERS and h not in SAFE]
        with LOCK:
            STATE["log"].append({"method": "OPTIONS", "path": self.path, "asked": asked})
            if bad:
                STATE["refused"].append({"path": self.path, "headers": bad})
        self.send_response(204)
        if not bad:   # GitHub answers with its fixed list; a header outside it makes the browser stop the request
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", ", ".join(ALLOW_HEADERS))
            self.send_header("Access-Control-Allow-Methods", ALLOW_METHODS)
            self.send_header("Access-Control-Expose-Headers", EXPOSE)
            self.send_header("Access-Control-Max-Age", "5")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self.route("GET")

    def do_PUT(self):
        self.route("PUT")

    def do_POST(self):
        self.route("POST")

    def do_DELETE(self):
        self.route("DELETE")

    def do_PATCH(self):
        self.route("PATCH")

    def route(self, method):
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        path = unquote(url.path)
        raw = self.body()
        # ----- for the tests -----
        if path == "/__state":
            with LOCK:
                out = {"mode": STATE["mode"], "log": STATE["log"], "refused": STATE["refused"],
                       "repos": {n: {"private": r.private, "files": {p: d.decode() for p, d in r.files.items()},
                                     "commits": [{"sha": c["sha"], "message": c["message"].split("\n")[0], "note": c["message"].partition("\n\n")[2], "date": c["date"], "paths": c["paths"]} for c in r.commits]} for n, r in STATE["repos"].items()}}
            return self.send(200, out)
        if path == "/__set":
            j = json.loads(raw or b"{}")
            with LOCK:
                if j.get("reset"):
                    STATE.clear(); STATE.update(fresh())
                if "mode" in j:
                    STATE["mode"] = j["mode"]
                if "lose" in j:
                    STATE["lose"] = int(j["lose"])
                if "drop" in j:
                    STATE["drop"] = int(j["drop"])
                if "big" in j:
                    STATE["big"] = int(j["big"])
                if "private" in j:
                    STATE["repos"][j["repo"]].private = bool(j["private"])
                if "touch" in j:   # someone else changes a file of the copy
                    t = j["touch"]; STATE["repos"][t["repo"]].commit({t["path"]: t["text"].encode()}, t.get("message", "Edited on github.com"))
                if "race" in j:   # someone else writes this just before the next commit would become the newest
                    STATE["race"] = j["race"]
                if j.get("clearlog"):
                    STATE["log"] = []; STATE["refused"] = []
            return self.send(200, {"ok": True})
        # ----- GitHub -----
        auth = self.headers.get("Authorization") or ""
        with LOCK:
            STATE["log"].append({"method": method, "path": self.path, "auth": auth, "accept": self.headers.get("Accept") or "", "headers": sorted(k.lower() for k in self.headers.keys()), "bytes": len(raw)})
            mode = STATE["mode"]
        if mode == "down":
            return self.send(502, {"message": "Server Error"})
        if mode == "busy":
            return self.send(403, {"message": "You have exceeded a secondary rate limit. Please wait a few minutes before you try again."})
        if mode == "busy_after":   # the same, with how long to wait
            return self.send(429, {"message": "You have exceeded a secondary rate limit."}, extra={"Retry-After": "120"})
        if mode == "limit":   # the hourly allowance is used up
            return self.send(403, {"message": "API rate limit exceeded for user."}, extra={"x-ratelimit-remaining": "0", "x-ratelimit-reset": str(int(time.time()) + 600)})
        key = KEYS.get(auth[7:]) if auth.startswith("Bearer ") else None
        if not key or mode == "auth":
            return self.send(401, {"message": "Bad credentials"})
        parts = path.strip("/").split("/")
        if len(parts) < 3 or parts[0] != "repos":
            return self.send(404, {"message": "Not Found"})
        name = parts[1] + "/" + parts[2]
        with LOCK:
            repo = STATE["repos"].get(name)
            if not repo or mode == "gone":
                return self.send(404, {"message": "Not Found"})
            rest = parts[3:]
            if not rest and method == "GET":
                return self.send(200, {"full_name": name, "private": repo.private, "visibility": "private" if repo.private else "public", "default_branch": "main",
                                       "permissions": {"admin": False, "push": key["write"], "pull": True}})
            if rest[:1] == ["commits"] and method == "GET":
                if not repo.commits:
                    return self.send(409, {"message": "Git Repository is empty."})
                under = q.get("path", "").strip("/")
                hits = [c for c in reversed(repo.commits) if not under or any(p == under or p.startswith(under + "/") for p in c["paths"])]
                per = max(1, min(100, int(q.get("per_page", 30)))); page = max(1, int(q.get("page", 1)))
                return self.send(200, [{"sha": c["sha"], "commit": {"message": c["message"], "committer": {"name": "tester", "date": c["date"]}, "author": {"name": "tester", "date": c["date"]}}}
                                       for c in hits[(page - 1) * per: page * per]])
            if rest[:1] == ["git"]:   # docs.github.com: the "Git database" requests, as far as a commit that removes files needs them
                try:
                    j = json.loads(raw) if raw else {}
                except Exception:
                    return self.send(400, {"message": "Problems parsing JSON"})
                head = repo.commits[-1]["sha"] if repo.commits else None
                if method == "GET" and rest[1:] == ["ref", "heads", "main"]:
                    return self.send(200, {"ref": "refs/heads/main", "object": {"type": "commit", "sha": head}}) if head else self.send(409, {"message": "Git Repository is empty."})
                if method == "GET" and rest[1:2] == ["commits"] and len(rest) == 3:
                    return self.send(200, {"sha": rest[2], "tree": {"sha": "tree-" + rest[2]}}) if repo.tree(rest[2]) is not None else self.send(404, {"message": "Not Found"})
                if method != "GET" and (not key["write"] or mode in ("deny_write", "deny_delete")):
                    return self.send(403, {"message": "Resource not accessible by personal access token"})
                if method == "POST" and rest[1:] == ["trees"]:
                    base = repo.tree(str(j.get("base_tree", ""))[5:]) if str(j.get("base_tree", "")).startswith("tree-") else None
                    if base is None or not j.get("tree"):
                        return self.send(422, {"message": "Invalid tree info"})
                    gone = []
                    for e in j["tree"]:
                        if e.get("mode") != "100644" or e.get("type") != "blob" or e.get("sha", "x") is not None or e.get("path") not in base:
                            return self.send(422, {"message": "GitRPC::BadObjectState"})   # what GitHub says to removing a file that is not there
                        gone.append(e["path"])
                    sha = hashlib.sha1(json.dumps([j["base_tree"], gone]).encode()).hexdigest()
                    STATE["trees"][sha] = gone
                    return self.send(201, {"sha": sha})
                if method == "POST" and rest[1:] == ["commits"]:
                    if j.get("tree") not in STATE["trees"] or not j.get("message") or not j.get("parents"):
                        return self.send(422, {"message": "Invalid request."})
                    sha = hashlib.sha1(json.dumps([j["tree"], j["parents"], j["message"]]).encode()).hexdigest()
                    STATE["drafts"][sha] = (j["parents"][0], STATE["trees"][j["tree"]], str(j["message"]))
                    return self.send(201, {"sha": sha})
                if method == "PATCH" and rest[1:] == ["refs", "heads", "main"]:
                    if STATE["race"]:
                        t, STATE["race"] = STATE["race"], None
                        repo.commit({t["path"]: t["text"].encode()}, "Written meanwhile")
                    parent, gone, message = STATE["drafts"].get(j.get("sha"), (None, None, None))
                    if parent is None:
                        return self.send(422, {"message": "Object does not exist"})
                    if parent != repo.commits[-1]["sha"]:
                        return self.send(422, {"message": "Update is not a fast forward"})
                    repo.commit({p: None for p in gone}, message)
                    repo.commits[-1]["sha"] = j["sha"]
                    return self.send(200, {"ref": "refs/heads/main", "object": {"type": "commit", "sha": j["sha"]}})
                return self.send(404, {"message": "Not Found"})
            if rest[:1] == ["contents"]:
                fpath = "/".join(rest[1:])
                if method == "GET":
                    tree = repo.tree(q.get("ref"))
                    if tree is None:
                        return self.send(404, {"message": "No commit found for the ref " + q.get("ref", "")})
                    if fpath in tree:
                        data = tree[fpath]
                        if "raw" in (self.headers.get("Accept") or ""):
                            return self.send(200, data, "application/vnd.github.raw+json; charset=utf-8")
                        if len(data) > STATE["big"]:   # GitHub leaves the content out of this answer for a file over 1 MB
                            return self.send(200, {"name": fpath.split("/")[-1], "path": fpath, "sha": blob_sha(data), "size": len(data), "type": "file", "encoding": "none", "content": ""})
                        b64 = base64.b64encode(data).decode()
                        return self.send(200, {"name": fpath.split("/")[-1], "path": fpath, "sha": blob_sha(data), "size": len(data), "type": "file", "encoding": "base64",
                                               "content": "\n".join(b64[i:i + 60] for i in range(0, len(b64), 60)) + "\n"})
                    kids = {}
                    for p, d in tree.items():
                        if p.startswith(fpath + "/") or not fpath:
                            head = p[len(fpath) + 1:] if fpath else p
                            first = head.split("/")[0]
                            if "/" in head:
                                kids[first] = {"name": first, "path": (fpath + "/" if fpath else "") + first, "sha": hashlib.sha1(("tree " + fpath + "/" + first).encode()).hexdigest(), "size": 0, "type": "dir"}
                            else:
                                kids[first] = {"name": first, "path": p, "sha": blob_sha(d), "size": len(d), "type": "file"}
                    if not kids:
                        return self.send(404, {"message": "This repository is empty." if not repo.commits else "Not Found"})
                    return self.send(200, [kids[k] for k in sorted(kids)])
                if method == "PUT":
                    if not key["write"] or mode == "deny_write":
                        return self.send(403, {"message": "Resource not accessible by personal access token"})
                    try:
                        j = json.loads(raw)
                        data = base64.b64decode(j["content"], validate=False)
                        message = str(j["message"])
                    except Exception:
                        return self.send(422, {"message": "Invalid request."})
                    have = repo.files.get(fpath)
                    given = j.get("sha")
                    if have is not None and not given:
                        return self.send(422, {"message": 'Invalid request.\n\n"sha" wasn\'t supplied.'})
                    if have is not None and given != blob_sha(have):
                        return self.send(409, {"message": "%s does not match %s" % (fpath, given)})
                    if have is None and given:
                        return self.send(404, {"message": "Not Found"})
                    csha = repo.commit({fpath: data}, message)
                    if STATE["lose"] > 0:   # the write happened, but its answer breaks off on the way
                        STATE["lose"] -= 1
                        self.send_response(200 if have is not None else 201)
                        self.cors()
                        self.send_header("Content-Type", "application/json; charset=utf-8")
                        self.send_header("Content-Length", "400")
                        self.end_headers()
                        self.wfile.write(b'{"content": {"na')
                        self.wfile.flush()
                        self.close_connection = True
                        return
                    if STATE["drop"] > 0:   # the write happened, and the line goes dead before any answer
                        STATE["drop"] -= 1
                        try:
                            self.connection.shutdown(socket.SHUT_RDWR)
                        except OSError:
                            pass
                        self.close_connection = True
                        return
                    return self.send(200 if have is not None else 201, {"content": {"name": fpath.split("/")[-1], "path": fpath, "sha": blob_sha(data)}, "commit": {"sha": csha, "message": message}})
                if method == "DELETE":   # docs.github.com: "Delete a file", with the message and the sha of the file in the body
                    if not key["write"] or mode in ("deny_write", "deny_delete"):
                        return self.send(403, {"message": "Resource not accessible by personal access token"})
                    try:
                        j = json.loads(raw)
                        message, given = str(j["message"]), str(j["sha"])
                    except Exception:
                        return self.send(422, {"message": "Invalid request."})
                    have = repo.files.get(fpath)
                    if have is None:
                        return self.send(404, {"message": "Not Found"})
                    if given != blob_sha(have):
                        return self.send(409, {"message": "%s does not match %s" % (fpath, given)})
                    csha = repo.commit({fpath: None}, message)
                    return self.send(200, {"content": None, "commit": {"sha": csha, "message": message}})
        return self.send(404, {"message": "Not Found"})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
