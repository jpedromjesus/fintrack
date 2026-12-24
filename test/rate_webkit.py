"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): the euro rate fetched by itself.
The rate service is the local stand-in fxmock.py on another origin, so WebKit applies its cross-origin rules as Safari would."""
import datetime, json, os, subprocess, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT, FPORT = os.environ.get("APP_ROOT", APP), 8778, 8796
URL = "http://localhost:%d/" % PORT
FX = "http://127.0.0.1:%d" % FPORT
OUT = os.path.join(MADE, "shots")
D = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
LOCAL = datetime.date.today().isoformat()
START = {"rate": 4.02, "rateDate": "2026-12-18"}
OFFLINE = "Couldn't reach the rate service. Check the connection and try again."
fails, ran = [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:600])
def fset(**kw):
    req = urllib.request.Request(FX + "/__set", data=json.dumps(kw).encode(), method="POST", headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
def flog(): return json.load(urllib.request.urlopen(FX + "/__state"))["log"]
def until(fn, secs=8):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.25)
    return False

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
fx = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "fxmock.py"), str(FPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver"))
d.set_script_timeout(20)
try:
    d.set_window_size(430, 900)
    js = d.execute_script
    def go(url=None):
        d.get(url or URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.7)
    def docs():
        return d.execute_async_script("""const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onerror = () => done({error: String(r.error)}); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); done(out); }; };""")
    def st(): return docs().get("meta/settings")
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : null", sel)
    def toast(): return text("#toastMsg") if js("return document.querySelector('#toast').classList.contains('on')") else ""
    def settings():
        if js("return (document.querySelector('.sheet.on') || {}).id || ''") != "sh-set": js("document.querySelector('#openSet').click()"); time.sleep(0.8)
    def tap(sel, wait=0.9): js("const e = document.querySelector(arguments[0]); e.scrollIntoView({block:'center'}); e.click()", sel); time.sleep(wait)
    def hook():
        # a fresh start each time: no records, no settings, only the address of the stand-in
        d.get(URL + "manifest.webmanifest")
        d.execute_async_script("const done = arguments[arguments.length-1]; let n = 0; for (const name of ['fintrack', 'fintrack-points']) { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => { if (++n === 2) done(true); }; }")
        js("localStorage.clear(); localStorage.setItem('fintrack.rateApi', JSON.stringify(arguments[0]))", FX)

    # a fresh start asks the service on another origin and takes the day's rate
    fset(reset=True, rate=4.016)
    hook(); go()
    until(lambda: (st() or {}).get("rateFrom") == "auto")
    check("W first start takes the day's rate", st() == {"rate": 4.016, "rateDate": D, "rateFrom": "auto"}, st())
    log = flog()
    check("W one plain request, no preflight", len([x for x in log if x["method"] == "GET"]) == 1 and not any(x["method"] == "OPTIONS" for x in log), log)
    settings()
    check("W Settings shows the rate and its source", js("return document.querySelector('#rateIn').value") == "4.016" and text("#rateCap").startswith("Rate of ") and "from Frankfurter (central bank rates)" in text("#rateCap"), (js("return document.querySelector('#rateIn').value"), text("#rateCap")))
    d.save_screenshot(OUT + "/wk-rate-settings.png")
    # a typed rate, then Update now
    js("const i = document.querySelector('#rateIn'); i.value = '4.1'; i.dispatchEvent(new Event('input', {bubbles: true}))"); tap("#rateSave", 0.6)
    check("W a typed rate is marked as typed", st() == {"rate": 4.1, "rateDate": LOCAL, "rateFrom": "typed"}, st())
    time.sleep(3.3); tap("#rateNow")
    check("W Update now replaces it", toast() == "Euro rate updated: 4.016" and st() == {"rate": 4.016, "rateDate": D, "rateFrom": "auto"}, (toast(), st()))
    time.sleep(3.3); tap("#rateNow")
    check("W Update now with nothing new says so", toast() == "The euro rate is up to date: 4.016", toast())
    # a dropped connection, an answer that is not a rate, a service without open CORS
    fset(mode="drop"); time.sleep(3.3); tap("#rateNow", 1.5)
    check("W no answer: says it can't reach the service", toast() == OFFLINE and st()["rate"] == 4.016, (toast(), st()))
    fset(mode="garbage"); time.sleep(3.3); tap("#rateNow")
    check("W a page instead of a rate changes nothing", toast() == "The rate service sent no usable rate. The saved rate stays." and st()["rate"] == 4.016, (toast(), st()))
    fset(mode="nocors"); time.sleep(3.3); tap("#rateNow")
    check("W a service without open CORS counts as unreachable", toast() == OFFLINE and st()["rate"] == 4.016, (toast(), st()))
    check("W the button is ready again", js("return !document.querySelector('#rateNow').disabled") and text("#rateNow") == "Update now", text("#rateNow"))
    # no connection at start, then the connection returns
    fset(reset=True, rate=4.016, mode="drop")
    hook(); go(); time.sleep(2.0)
    check("W no connection at start: the built-in rate stays", st() == START, st())
    fset(mode="ok"); js("window.dispatchEvent(new Event('online'))")
    until(lambda: (st() or {}).get("rateFrom") == "auto")
    check("W the connection's return brings the rate", st() == {"rate": 4.016, "rateDate": D, "rateFrom": "auto"}, st())
    # the preview asks too and keeps nothing
    fset(reset=True, rate=4.016)
    hook(); go(URL + "?demo"); time.sleep(1.5); settings()
    check("W the preview shows the day's rate and keeps nothing", js("return document.querySelector('#rateIn').value") == "4.016" and js("return localStorage.getItem('fintrack.rateAt')") is None, (js("return document.querySelector('#rateIn').value"), js("return localStorage.getItem('fintrack.rateAt')")))
finally:
    d.quit(); server.terminate(); fx.terminate()

print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
