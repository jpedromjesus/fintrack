"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): the debt plan with its slider, a payment with its interest, and every balance on one sheet, on the real date."""
import datetime, json, os, subprocess, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT, GPORT = os.environ.get("APP_ROOT", APP), 8803, 8804
URL, MOCK, REPO = "http://localhost:%d/" % PORT, "http://127.0.0.1:%d" % GPORT, "tester/fintrack-data"
OUT = os.path.join(MADE, "shots")
TODAY = datetime.date.today(); TOMORROW = str(TODAY + datetime.timedelta(days=1)); T0 = 1797900000000
fails, ran = [], []
def check(name, cond, detail=""):
    ran.append(name); print("ok  " if cond else "FAIL", name, "" if cond else str(detail)[:500])
    if not cond: fails.append(name)
def gset(**kw): return json.load(urllib.request.urlopen(urllib.request.Request(MOCK + "/__set", data=json.dumps(kw).encode(), method="POST", headers={"Content-Type": "application/json"})))
def gstate(): return json.load(urllib.request.urlopen(MOCK + "/__state"))
def files(): return gstate()["repos"][REPO]["files"]
def held(): return {k: v for f, b in files().items() if f.startswith("data/") for k, v in json.loads(b)["docs"].items()}
def until(fn, secs=12):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.25)
    return False
TM = lambda rate, pay=None, day=1, end=None, tax=4, days=False, st=None: {"rate": rate, "tax": tax, "pay": pay, "day": day, "end": end, "days": days, "st": st}
def L(name, bal, t, i, orig=None): return {"name": name, "currency": "EUR", "color": "plum", "startBalance": bal, "original": orig or bal, "startDate": "2026-12-20", "createdAt": T0 + i, "terms": t}
Y = TODAY.year
BASE = {"meta/settings": {"rate": 4.0, "rateFrom": "typed", "rateDate": str(TODAY)}, "methods/k": {"kind": "cash", "name": "Cash", "color": "graphite", "currency": "SAR", "createdAt": T0 + 1}, "methods/m": {"kind": "debit", "name": "Main account", "color": "navy", "currency": "SAR", "createdAt": T0 + 2},
        "debts/la": L("Loan one", 9400, TM(8.5, 230, 12, days=True), 3, 12000), "debts/lb": L("Loan two", 640, TM(11, 70, 27), 4, 1200), "debts/lc": L("Loan three", 4150.5, TM(14.1, 120, 3), 5, 6000)}

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.9)
o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver"))
d.set_script_timeout(20)
DOCS = "const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs'), s = t.objectStore('docs'), out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); done(out); }; }"
try:
    d.set_window_size(430, 960)
    js = d.execute_script
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : ''", sel)
    def tap(sel, wait=0.7): js("const e = document.querySelector(arguments[0]); e.click()", sel); time.sleep(wait)
    def put(sel, v): js("const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }))", sel, v)
    def docs(): return d.execute_async_script(DOCS)
    def go(wait=1.0): d.get(URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); js("const s = document.createElement('style'); s.textContent = ':root{--safe-t:59px!important;--safe-b:34px!important}'; document.head.append(s)"); time.sleep(wait)
    def named(n): js("[...document.querySelectorAll('#stack .wcard')].find((e) => e.querySelector('.wc-name').textContent === arguments[0]).click()", n); time.sleep(1.1)
    d.get(URL + "manifest.webmanifest")
    d.execute_async_script("const done = arguments[arguments.length-1]; let n = 0; for (const name of ['fintrack', 'fintrack-points']) { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => { if (++n === 2) done(true); }; }")
    js("localStorage.clear()")
    d.execute_async_script("const docs = arguments[0], done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'); for (const k in docs) s.put(docs[k], k); t.oncomplete = () => { r.result.close(); done(true); }; }", BASE)
    go(); tap("#mDebt")
    want = lambda total: js("const C = globalThis.Core, t = new Date(), today = C.ymd(t), d = arguments[0].map((x) => { const tl = C.timeline(C.cleanDebt(x[0], x[1]), []); return { id: x[0], balance: tl.balance, terms: C.cleanTerms(x[1].terms), since: C.interestFrom(tl.points, C.cleanTerms(x[1].terms)) }; }), r = C.debtPlan(d, today, arguments[1], 0); return [C.monthLabel(r.base.free), C.monthLabel(r.plan.free), Math.round(r.plan.cost), r.min]", [[k[6:], v] for k, v in BASE.items() if k.startswith("debts/")], total)
    w = want(None); check("W1 it opens on the instalments alone", text("#pFree") == w[0] and js("return document.querySelector('#pRange').value") == "0", (text("#pFree"), w))
    js("const r = document.querySelector('#pRange'); r.value = 30; r.dispatchEvent(new Event('input', { bubbles: true }))"); time.sleep(0.4); amt = js("return document.querySelector('#pAmt').value").replace(",", ""); w = want(float(amt))
    check("W2 the slider plans a round amount", float(amt) % 50 == 0 and text("#pFree") == w[1] and text("#pCost") == "\u20ac{:,}".format(w[2]), (amt, text("#pFree"), text("#pCost"), w)); d.save_screenshot(OUT + "/wk-plan-1.png")
    b = js("const r = document.querySelector('#pRange').getBoundingClientRect(), a = document.querySelector('#pAmt').getBoundingClientRect(), p = document.querySelector('#wPlan .plate').getBoundingClientRect(); return [r.left >= p.left, r.right <= p.right, r.height, a.right <= p.right, a.width]"); check("W3 the slider and the amount are inside the card", b[0] and b[1] and b[3] and b[2] >= 36, b)
    put("#pAmt", "2000"); w = want(2000); check("W4 so does an amount typed", text("#pFree") == w[1] and js("return +document.querySelector('#pRange').value") > 1, (text("#pFree"), w))
    tap("#pSave"); check("W5 kept as the plan", docs().get("meta/plan", {}).get("total") == 2000 and text("#pIs").startswith("This is your plan"), docs().get("meta/plan"))
    js("document.querySelector('#pChart').scrollIntoView({ block: 'center' })"); time.sleep(0.4); n = js("return [document.querySelectorAll('#pChart path.line').length, document.querySelectorAll('#pOrder .row').length]"); check("W6 two lines, three debts in order", n == [2, 3] and text("#pOrder .row").startswith("Loan three"), (n, text("#pOrder .row"))); d.save_screenshot(OUT + "/wk-plan-2.png")
    js("document.querySelectorAll('#wSeg button')[0].click()"); time.sleep(0.6); named("Loan one"); tap("#dPay"); put("#dfAmt", "300"); check("W7 the interest inside a payment is said", "counts as interest and tax" in text("#dfHow") or "all of it comes off" in text("#dfHow"), text("#dfHow")); tap("#fSave", 0.9)
    e = [v for k, v in docs().items() if k.startswith("debtlog/")]; check("W8 the payment is kept", len(e) == 1 and e[0]["amount"] == 300, e); tap("#wDone", 0.9)
    tap("#wBals"); check("W9 every balance on one sheet", js("return document.querySelectorAll('#formBody .brow').length") == 5, text("#formBody")); d.save_screenshot(OUT + "/wk-bals.png")
    put('#formBody input[data-id="m"]', "4,100.50"); put('#formBody input[data-id="lb"]', "600"); tap("#fSave", 0.9); e = {v["debtId"]: v["balanceAfter"] for k, v in docs().items() if k.startswith("debtlog/") and v["kind"] == "balance"}; check("W10 the two typed are saved", e == {"m": 4100.5, "lb": 600}, e)
    off = js("return [document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth]"); check("W11 nothing runs off the screen", off[0] <= 1, off)
finally:
    d.quit(); server.terminate(); mock.terminate()
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails else 0)
