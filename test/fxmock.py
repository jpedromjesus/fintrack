"""A local stand-in for the one Frankfurter address FinTrack asks, for the tests.

  GET /v2/rate/EUR/SAR  ->  {"date": "2026-12-20", "base": "EUR", "quote": "SAR", "rate": 4.016}

That is the shape and the content the real service gave on 20 December 2026 (api.frankfurter.dev). Frankfurter says its
CORS is open, so every answer here carries Access-Control-Allow-Origin: *, except in the mode that tests a service
without it. The /__set and /__state addresses are for the tests only.

  python3 fxmock.py 8794
"""
import datetime, json, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOCK = threading.Lock()
STATE = {"mode": "ok", "rate": 4.016, "date": None, "log": []}


def today_utc():
    return datetime.datetime.now(datetime.timezone.utc).date().isoformat()


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, status, body, ctype="application/json", cors=True):
        data = body if isinstance(body, bytes) else (json.dumps(body) if not isinstance(body, str) else body).encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if cors:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        # a simple GET needs no preflight; one arriving here is logged so the tests can see it
        with LOCK:
            STATE["log"].append({"method": "OPTIONS", "path": self.path, "origin": self.headers.get("Origin"), "t": time.time()})
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}")
        if self.path == "/__set":
            with LOCK:
                if body.get("reset"):
                    STATE.update({"mode": "ok", "rate": 4.016, "date": None, "log": []})
                for k in ("mode", "rate", "date"):
                    if k in body:
                        STATE[k] = body[k]
                if body.get("clearlog"):
                    STATE["log"] = []
                out = {k: STATE[k] for k in ("mode", "rate", "date")}
            return self.send(200, out, cors=False)
        self.send(404, {"message": "Not found"})

    def do_GET(self):
        if self.path == "/__state":
            with LOCK:
                return self.send(200, {"mode": STATE["mode"], "log": list(STATE["log"])}, cors=False)
        if self.path.split("?")[0] != "/v2/rate/EUR/SAR":
            return self.send(404, {"message": "Not found"})
        with LOCK:
            STATE["log"].append({"method": "GET", "path": self.path, "origin": self.headers.get("Origin"),
                                 "headers": sorted(k.lower() for k in self.headers.keys()), "t": time.time()})
            mode, rate, date = STATE["mode"], STATE["rate"], STATE["date"] or today_utc()
        good = {"date": date, "base": "EUR", "quote": "SAR", "rate": rate}
        if mode == "ok":
            return self.send(200, good)
        if mode == "nocors":
            return self.send(200, good, cors=False)
        if mode == "down":
            return self.send(503, {"message": "The request deadline expired before the response could be computed"})
        if mode == "garbage":
            return self.send(200, "<html><body>Something went wrong</body></html>", ctype="text/html")
        if mode == "wrong":
            return self.send(200, {"date": date, "base": "EUR", "quote": "USD", "rate": 1.0709})
        if mode == "absurd":
            return self.send(200, {"date": date, "base": "EUR", "quote": "SAR", "rate": 40.16})
        if mode == "slow":
            time.sleep(12)
            try:
                return self.send(200, good)
            except Exception:
                return
        if mode == "drop":
            self.close_connection = True
            try:
                self.connection.shutdown(2)
            except Exception:
                pass
            return
        self.send(500, {"message": "unknown mode"})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
