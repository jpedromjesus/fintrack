"""FinTrack: the euro rate fetched by itself, end to end in Chromium at phone size, on a Riyadh clock.
The rate service is a local stand-in (fxmock.py) that answers as Frankfurter answered on 20 December 2026, with open CORS.
The GitHub side, for the one case that checks the copy, is the stand-in ghmock.py."""
import datetime, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT, FPORT, GPORT = 8777, 8794, 8795
URL = "http://localhost:%d/" % PORT
FX = "http://127.0.0.1:%d" % FPORT
GH = "http://127.0.0.1:%d" % GPORT
OUT = os.path.join(MADE, "shots")
os.makedirs(OUT, exist_ok=True)
VERSION = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()).group(1)
UTC = datetime.timezone.utc
T1 = datetime.datetime(2026, 12, 21, 9, 0, tzinfo=UTC)      # 12:00 in Riyadh, Monday
T2 = datetime.datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
T3 = datetime.datetime(2026, 12, 23, 9, 0, tzinfo=UTC)
D1, D2, D3 = "2026-12-21", "2026-12-22", "2026-12-23"
ms = lambda t: int(t.timestamp() * 1000)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
START = {"rate": 4.02, "rateDate": "2026-12-18"}
OFFLINE = "Couldn't reach the rate service. Check the connection and try again."
NOUSE = "The rate service sent no usable rate. The saved rate stays."
fails, errors, ran = [], [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:600])

def post(base, path, body):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), method="POST", headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
def fset(**kw): return post(FX, "/__set", kw)
def flog(): return json.load(urllib.request.urlopen(FX + "/__state"))["log"]
def gets(): return [x for x in flog() if x["method"] == "GET"]
def gstate(): return json.load(urllib.request.urlopen(GH + "/__state"))

def ctx(browser, fx=True, gh=False, scheme="light"):
    c = browser.new_context(viewport={"width": 393, "height": 852}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True,
                            user_agent=IPHONE, timezone_id="Asia/Riyadh", locale="en-GB")
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
    if fx: c.add_init_script("try { localStorage.setItem('fintrack.rateApi', JSON.stringify('%s')); } catch (e) {}" % FX)
    if gh: c.add_init_script("try { localStorage.setItem('fintrack.ghApi', JSON.stringify('%s')); } catch (e) {}" % GH)
    p = c.new_page()
    # failed requests to the stand-ins are part of the cases, not errors of the page
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" and not str((m.location or {}).get("url", "")).startswith((FX, GH)) and "ERR_" not in m.text and "CORS" not in m.text and "Access-Control" not in m.text else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    return c, p
def go(p, url=None, wait=900): p.goto(url or URL, wait_until="load"); p.wait_for_timeout(wait)
DOCS = """() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); res(out); }; }; })"""
def docs(p): return p.evaluate(DOCS)
PLANT = """(docs) => new Promise((res, rej) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); res(true); }; t.onerror = () => rej(t.error); }; })"""
POINTS = """() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onsuccess = () => { const t = r.result.transaction('points'); const q = t.objectStore('points').getAll(); t.oncomplete = () => { r.result.close(); res(q.result); }; }; })"""
def settings_of(p): return docs(p).get("meta/settings")
def lsget(p, k): return p.evaluate("(k) => { const v = localStorage.getItem('fintrack.' + k); return v == null ? null : JSON.parse(v); }", k)
def toast(p): return p.inner_text("#toastMsg") if p.locator("#toast.on").count() else ""
def sheet(p): return p.evaluate("(document.querySelector('.sheet.on') || {}).id || ''")
def settings(p):
    if sheet(p) != "sh-set": p.click("#openSet"); p.wait_for_timeout(600)
def close(p):
    for _ in range(3):
        s = sheet(p)
        if not s: return
        p.click("#%s [data-close]" % s); p.wait_for_timeout(550)
def text(p, sel): return p.inner_text(sel).strip()
def keys(p, digits):
    for ch in digits: p.click('#keys [data-k="%s"]' % ch)
def add(p, amount, type_name):
    close(p); p.click("#addBtn"); p.wait_for_timeout(450); keys(p, amount)
    p.locator("#addTypes .type", has_text=type_name).click(); p.wait_for_timeout(500)
def txs(d): return sorted((v for k, v in d.items() if k.startswith("tx")), key=lambda t: t["createdAt"])
def now_btn(p): p.locator("#rateNow").scroll_into_view_if_needed(); p.click("#rateNow")
def until(fn, secs=8, step=0.2):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(step)
    return False
def shot(p, name): p.wait_for_timeout(350); p.screenshot(path="%s/r-%s.png" % (OUT, name))
def vis(p): p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(900)

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
fx = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "fxmock.py"), str(FPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
gh = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        # A. first start: the built-in rate gives way to the day's rate at once
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser); p.clock.set_fixed_time(T1); go(p)
        until(lambda: (settings_of(p) or {}).get("rateFrom") == "auto")
        st = settings_of(p)
        check("A first start takes the day's rate", st == {"rate": 4.016, "rateDate": D1, "rateFrom": "auto"}, st)
        log = flog()
        check("A one plain request, no preflight", len([x for x in log if x["method"] == "GET"]) == 1 and not any(x["method"] == "OPTIONS" for x in log), log)
        hdrs = set(gets()[0]["headers"]) if gets() else set()
        check("A the request carries nothing of the person", not ({"authorization", "content-type", "cookie", "x-requested-with"} & hdrs) and gets()[0]["origin"] == URL.rstrip("/"), (hdrs, gets()[:1]))
        check("A the time of the ask is remembered", lsget(p, "rateAt") == ms(T1), lsget(p, "rateAt"))
        check("A no message at start", toast(p) == "", toast(p))
        settings(p)
        check("A Settings names the day and the source", text(p, "#rateCap") == "Rate of 21 December 2026 from Frankfurter (central bank rates). Riyals for one euro. It updates by itself when the app opens. Each expense keeps the rate of the day it was added.", text(p, "#rateCap"))
        check("A the field shows the rate", p.input_value("#rateIn") == "4.016", p.input_value("#rateIn"))
        check("A the button is there and ready", p.locator("#rateNow").is_enabled() and text(p, "#rateNow") == "Update now", text(p, "#rateNow"))
        shot(p, "settings-auto")
        add(p, "45", "Groceries")
        d = docs(p); check("A an expense takes the day's rate", txs(d)[-1]["rate"] == 4.016, txs(d))

        # B. the same day: no new request, at start or on return to the front
        fset(clearlog=True); go(p); vis(p)
        check("B the same day asks nothing more", len(gets()) == 0, flog())

        # C. the next day: a new rate replaces it; earlier expenses keep theirs
        fset(date=D2, rate=4.03, clearlog=True); p.clock.set_fixed_time(T2); go(p)
        until(lambda: settings_of(p)["rateDate"] == D2)
        check("C the next day's rate replaces it", settings_of(p) == {"rate": 4.03, "rateDate": D2, "rateFrom": "auto"}, settings_of(p))
        check("C one request", len(gets()) == 1, flog())
        add(p, "50", "Groceries")
        t = txs(docs(p)); check("C the earlier expense keeps its rate, the new one takes today's", [x["rate"] for x in t] == [4.016, 4.03], [x["rate"] for x in t])

        # D. a typed rate stays for its day; Update now replaces it at once
        settings(p); p.fill("#rateIn", "4.1"); p.click("#rateSave"); p.wait_for_timeout(400)
        check("D a typed rate is marked as typed", settings_of(p) == {"rate": 4.1, "rateDate": D2, "rateFrom": "typed"}, settings_of(p))
        check("D Settings says it was typed and what replaces it", text(p, "#rateCap").startswith("Typed on 22 December 2026. Riyals for one euro. The next day's rate from Frankfurter replaces it."), text(p, "#rateCap"))
        fset(clearlog=True); go(p); vis(p)
        check("D a rate typed today is not asked about again today", len(gets()) == 0 and settings_of(p)["rate"] == 4.1, (flog(), settings_of(p)))
        settings(p); now_btn(p); p.wait_for_timeout(700)
        check("D Update now replaces the typed rate", toast(p) == "Euro rate updated: 4.03" and settings_of(p) == {"rate": 4.03, "rateDate": D2, "rateFrom": "auto"}, (toast(p), settings_of(p)))
        check("D the field and caption follow", p.input_value("#rateIn") == "4.03" and text(p, "#rateCap").startswith("Rate of 22 December 2026 from Frankfurter"), (p.input_value("#rateIn"), text(p, "#rateCap")))
        p.wait_for_timeout(3400)
        # F. Update now when nothing changed
        now_btn(p); p.wait_for_timeout(700)
        check("F Update now with nothing new says so", toast(p) == "The euro rate is up to date: 4.03" and settings_of(p) == {"rate": 4.03, "rateDate": D2, "rateFrom": "auto"}, (toast(p), settings_of(p)))
        check("F two requests by hand", len(gets()) == 2, flog())
        # E. a typed rate gives way to the next day's rate
        p.fill("#rateIn", "4.1"); p.click("#rateSave"); p.wait_for_timeout(400)
        fset(date=D3, rate=4.025, clearlog=True); p.clock.set_fixed_time(T3); go(p)
        until(lambda: settings_of(p)["rateDate"] == D3)
        check("E the next day's rate replaces a typed one", settings_of(p) == {"rate": 4.025, "rateDate": D3, "rateFrom": "auto"}, settings_of(p))
        c.close()

        # G. records from build 2026-12-20b: the old rate gives way, the old expense keeps its rate, a restore point holds the old state
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser); p.clock.set_fixed_time(T1)
        p.goto(URL + "manifest.webmanifest")
        p.evaluate(PLANT, {"meta/settings": dict(START), "methods/cash": {"kind": "cash", "name": "Cash", "color": "emerald", "currency": "SAR", "createdAt": 1},
                           "methods/debit": {"kind": "debit", "name": "Bank account", "color": "steel", "currency": "SAR", "createdAt": 2},
                           "tx2026/old": {"amount": 45, "currency": "SAR", "type": "groceries", "note": "", "date": "2026-12-18", "rate": 4.02, "createdAt": 3}})
        p.evaluate("localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-20b'))")
        go(p)
        until(lambda: (settings_of(p) or {}).get("rateFrom") == "auto")
        d = docs(p)
        check("G the old built-in rate gives way after the update", d["meta/settings"] == {"rate": 4.016, "rateDate": D1, "rateFrom": "auto"}, d["meta/settings"])
        check("G the old expense keeps its rate", d["tx2026/old"]["rate"] == 4.02, d["tx2026/old"])
        pts = p.evaluate(POINTS)
        check("G the restore point before the update holds the old rate", any(x["kind"] == "update" and x["reason"] == "Before the update to " + VERSION and x["docs"]["meta/settings"] == START for x in pts), [(x["kind"], x["reason"]) for x in pts])
        c.close()

        # H. no connection at start: nothing changes and nothing is held back; the connection's return asks again
        fset(reset=True, date=D1, rate=4.016, mode="drop")
        c, p = ctx(browser); p.clock.set_fixed_time(T1); go(p, wait=2500)
        check("H no connection: the built-in rate stays", settings_of(p) == START, settings_of(p))
        check("H no connection: no hour's wait is set", lsget(p, "rateAt") is None, lsget(p, "rateAt"))
        check("H no message at start", toast(p) == "", toast(p))
        fset(mode="ok", clearlog=True); p.evaluate("window.dispatchEvent(new Event('online'))")
        until(lambda: settings_of(p).get("rateFrom") == "auto")
        check("H the connection's return brings the rate", settings_of(p) == {"rate": 4.016, "rateDate": D1, "rateFrom": "auto"} and len(gets()) == 1, (settings_of(p), flog()))
        c.set_offline(True); settings(p); now_btn(p); p.wait_for_timeout(600)
        check("H Update now while offline says so", toast(p) == OFFLINE, toast(p))
        check("H and the button comes back", p.locator("#rateNow").is_enabled() and text(p, "#rateNow") == "Update now", text(p, "#rateNow"))
        c.set_offline(False); c.close()

        # I. the service answers with an error: nothing changes, and it is asked again only after an hour
        fset(reset=True, date=D1, rate=4.016, mode="down")
        c, p = ctx(browser); p.clock.set_fixed_time(T1); go(p, wait=1500)
        check("I an error answer changes nothing", settings_of(p) == START, settings_of(p))
        check("I and the hour's wait starts", lsget(p, "rateAt") == ms(T1), lsget(p, "rateAt"))
        fset(clearlog=True); go(p); vis(p)
        check("I within the hour it asks nothing", len(gets()) == 0, flog())
        settings(p); now_btn(p); p.wait_for_timeout(700)
        check("I Update now names the error", toast(p) == "The rate service didn't answer (503). Try again later.", toast(p))
        fset(mode="ok", clearlog=True); p.clock.set_fixed_time(T1 + datetime.timedelta(minutes=61)); go(p)
        until(lambda: settings_of(p).get("rateFrom") == "auto")
        check("I after the hour it asks again and takes the rate", settings_of(p) == {"rate": 4.016, "rateDate": D1, "rateFrom": "auto"} and len(gets()) == 1, (settings_of(p), flog()))
        c.close()

        # J. answers that are not a usable rate; K. a service too slow; L. a service that closed its CORS
        fset(reset=True, date=D1, rate=4.016, mode="garbage")
        c, p = ctx(browser); p.clock.set_fixed_time(T1); go(p, wait=1500)
        check("J a page instead of a rate changes nothing", settings_of(p) == START, settings_of(p))
        for mode in ("garbage", "wrong", "absurd"):
            fset(mode=mode); settings(p); p.wait_for_timeout(3400); now_btn(p); p.wait_for_timeout(700)
            check("J Update now with a %s answer" % mode, toast(p) == NOUSE and settings_of(p) == START, (toast(p), settings_of(p)))
        fset(mode="slow"); p.wait_for_timeout(3400); now_btn(p); p.wait_for_timeout(300)
        check("K while asking, the button waits", not p.locator("#rateNow").is_enabled() and text(p, "#rateNow") == "Updating\u2026", text(p, "#rateNow"))
        shot(p, "settings-updating")
        p.wait_for_timeout(8200)
        check("K after 8 seconds it gives up and says so", toast(p) == OFFLINE and settings_of(p) == START, (toast(p), settings_of(p)))
        check("K the button comes back", p.locator("#rateNow").is_enabled() and text(p, "#rateNow") == "Update now", text(p, "#rateNow"))
        fset(mode="nocors"); p.wait_for_timeout(3400); now_btn(p); p.wait_for_timeout(800)
        check("L a service without open CORS counts as unreachable", toast(p) == OFFLINE and settings_of(p) == START, (toast(p), settings_of(p)))
        fset(mode="ok"); p.wait_for_timeout(3400); now_btn(p); p.wait_for_timeout(700)
        check("L once it answers again, Update now takes the rate", toast(p) == "Euro rate updated: 4.016" and settings_of(p)["rateFrom"] == "auto", (toast(p), settings_of(p)))
        c.close()

        # M. a copy run on this computer without the test address never asks by itself
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser, fx=False); p.clock.set_fixed_time(T1); go(p, wait=1500)
        check("M no address: nothing asked, nothing changed", len(gets()) == 0 and settings_of(p) == START, (flog(), settings_of(p)))
        settings(p); now_btn(p); p.wait_for_timeout(500)
        check("M no address: Update now says it can't reach the service", toast(p) == OFFLINE, toast(p))
        c.close()

        # N. the preview asks too, and keeps nothing
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser); p.clock.set_fixed_time(T1); go(p, URL + "?demo", wait=1500)
        settings(p)
        check("N the preview shows the day's rate", p.input_value("#rateIn") == "4.016" and text(p, "#rateCap").startswith("Rate of 21 December 2026 from Frankfurter"), (p.input_value("#rateIn"), text(p, "#rateCap")))
        check("N the preview stores nothing", docs(p) == {} and lsget(p, "rateAt") is None and len(gets()) == 1, (docs(p), lsget(p, "rateAt"), flog()))
        c.close()

        # Q. the copy on GitHub takes the day's rate like any other change
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser, gh=True); p.clock.set_fixed_time(T1); go(p)
        until(lambda: (settings_of(p) or {}).get("rateFrom") == "auto")
        settings(p); p.click("#ghConnect"); p.wait_for_timeout(600)
        p.fill("#ghRepo", "tester/fintrack-data"); p.fill("#ghKey", "good-key"); p.click("#fSave"); p.wait_for_timeout(2800)
        def remote_settings():
            f = gstate()["repos"]["tester/fintrack-data"]["files"].get("data/base.json")
            return json.loads(f)["docs"].get("meta/settings") if f else None
        check("Q the first copy holds the day's rate", remote_settings() == {"rate": 4.016, "rateDate": D1, "rateFrom": "auto"}, remote_settings())
        fset(date=D2, rate=4.03); p.clock.set_fixed_time(T2); go(p)
        until(lambda: remote_settings() == {"rate": 4.03, "rateDate": D2, "rateFrom": "auto"}, 10)
        check("Q the next day's rate reaches the copy", remote_settings() == {"rate": 4.03, "rateDate": D2, "rateFrom": "auto"}, remote_settings())
        last = gstate()["repos"]["tester/fintrack-data"]["commits"][-1]
        check("Q as one version for accounts and settings", "accounts and settings" in last["message"].lower() and last["paths"] == ["data/base.json"], last)
        c.close()

        # look: the section in dark mode
        fset(reset=True, date=D1, rate=4.016)
        c, p = ctx(browser, scheme="dark"); p.clock.set_fixed_time(T1); go(p, wait=1500); settings(p); shot(p, "settings-dark"); c.close()
        browser.close()
finally:
    server.terminate(); fx.terminate(); gh.terminate()

check("no errors in the page", not errors, errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
