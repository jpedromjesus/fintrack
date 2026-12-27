"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): a change left in the repository's inbox is taken in, said and undone,
and the corrections of 24 December 2026 that depend on the engine: header, buttons under the pile, account form, dates ahead."""
import datetime, json, os, subprocess, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT, GPORT = os.environ.get("APP_ROOT", APP), 8801, 8802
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
LOAN = {"name": "Loan", "currency": "EUR", "color": "plum", "startBalance": 7000, "original": 7000, "startDate": "2026-12-20", "createdAt": T0 + 5}
BASE = {"meta/settings": {"rate": 4.02, "rateFrom": "2026-12-18"}, "debts/d1": LOAN, "tx2026/x1": {"amount": 40, "currency": "SAR", "type": "groceries", "note": "", "date": "2026-12-20", "method": "m0", "rate": 4.02, "createdAt": T0 + 9}}
for i in range(7): BASE["methods/m%d" % i] = {"kind": "debit", "name": "Account %d" % i, "color": "navy", "currency": "SAR", "createdAt": T0 + 10 + i}
NEW = {**LOAN, "name": "Loan one", "startBalance": 4200, "original": 9500}
AFTER = {**BASE, "debts/d1": NEW}
CHANGE = {"app": "FinTrack", "format": 1, "kind": "changes", "title": "Loan corrected", "changes": [{"path": "debts/d1", "was": LOAN, "set": NEW}]}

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
    js("localStorage.clear(); localStorage.setItem('fintrack.ghApi', JSON.stringify(arguments[0]))", MOCK)
    d.execute_async_script("const docs = arguments[0], done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'); for (const k in docs) s.put(docs[k], k); t.oncomplete = () => { r.result.close(); done(true); }; }", BASE)
    go(); tap("#openSet"); tap("#ghConnect"); put("#ghRepo", REPO); put("#ghKey", "good-key"); tap("#fSave", 1.0)
    check("W1 the first copy arrives", until(lambda: held() == BASE), "")
    gset(touch={"repo": REPO, "path": "inbox/x.json", "text": json.dumps(CHANGE), "message": "Left x"})
    go(); check("W2 the change left in the repository is taken in", until(lambda: docs() == AFTER), {k: v for k, v in docs().items() if AFTER.get(k) != v})
    check("W3 it says so", until(lambda: "Changed from your repository: Loan corrected. 1 record." in text("#notice")), text("#notice"))
    check("W4 the file is removed, and the copy follows", until(lambda: not [f for f in files() if f.startswith("inbox/")]) and until(lambda: held() == AFTER), list(files()))
    d.save_screenshot(OUT + "/wk-24-notice.png")
    js("[...document.querySelectorAll('#notice button')].find((b) => b.textContent === 'Undo').click()"); check("W5 undo puts the record back, here and on GitHub", until(lambda: docs() == BASE) and until(lambda: held() == BASE) and text("#notice") == "" or js("return document.querySelector('#notice').hidden") is True, text("#notice"))
    slip = lambda n, amount: gset(touch={"repo": REPO, "path": "inbox/expenses/%s.json" % n, "text": json.dumps({"app": "FinTrack", "format": 1, "kind": "expense", "amount": amount, "currency": "SAR", "date": str(TODAY), "type": "groceries", "at": T0 + 50}), "message": "Expense from the widget"})
    sent = lambda: {k.split("/")[1]: v for k, v in docs().items() if k.startswith("tx") and "/w-" in k}
    slip("w-kit-0001", 45.5); go(); check("W5a an expense from the widget is taken in", until(lambda: sent().get("w-kit-0001", {}).get("amount") == 45.5), sent())
    check("W5b it says so, the copy has it, and its file goes", "Added from your widget" in text("#toastMsg") and until(lambda: held() == docs()) and until(lambda: not [f for f in files() if f.startswith("inbox/")]), (text("#toastMsg"), list(files())))
    slip("w-kit-0002", 5); slip("w-kit-0003", 6); go(); check("W5c two more, removed in one commit", until(lambda: len(sent()) == 3) and until(lambda: not [f for f in files() if f.startswith("inbox/")]) and until(lambda: held() == docs()) and gstate()["repos"][REPO]["commits"][-1]["message"].startswith("Taken in: 2 expenses"), [c["message"] for c in gstate()["repos"][REPO]["commits"][-3:]])
    d.save_screenshot(OUT + "/wk-27-toast.png"); d.execute_async_script("const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'); s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { if (/\\/w-/.test(c.key)) c.delete(); c.continue(); } }; t.oncomplete = () => { r.result.close(); done(true); }; }"); go(); until(lambda: held() == BASE)
    check("W6 no request header was refused", gstate()["refused"] == [], gstate()["refused"])
    tap('#tabs [data-tab="wallet"]'); named("Loan")
    b = js("const t = document.querySelector('#tabs').getBoundingClientRect().top - 46; return [t, ...[...document.querySelectorAll('#wBelow .acts .btn')].map((e) => { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [r.bottom, at === e || e.contains(at)]; })]")
    check("W7 the buttons are whole and in reach under eight accounts", len(b) == 3 and all(x[1] and x[0] <= b[0] for x in b[1:]), b); d.save_screenshot(OUT + "/wk-24-loan.png")
    tap("#dPay"); put("#dfAmt", "10"); put("#dfDate", TOMORROW); tap("#fSave", 0.4); check("W8 a payment dated tomorrow is not taken", "still to come" in text("#fErr") and docs() == BASE, text("#fErr")); js("document.querySelector('.sheet.on [data-close]').click()"); time.sleep(0.6)
    tap("#wEdit"); check("W9 a loan with no movements: currency and original amount", js("return document.querySelectorAll('#formBody .seg button[data-v=EUR]').length") == 1 and js("return !!document.querySelector('#afOrig')"), text("#formBody"))
    put("#afOrig", "9500"); tap("#fSave", 0.9); check("W10 the original amount is saved", docs()["debts/d1"]["original"] == 9500, docs()["debts/d1"]); tap("#wDone", 0.9)
    s = js("const s = getComputedStyle(document.querySelector('.top'), '::before'); return [s.webkitBackdropFilter || s.backdropFilter || 'none', s.backgroundColor, getComputedStyle(document.body).backgroundColor, s.webkitMaskImage || s.maskImage]")
    check("W11 the header is solid, in the colour of the page, and fades below", s[0] == "none" and "gradient" in s[3] and "rgba(0, 0, 0, 0)" != s[1], s)
    tap('#tabs [data-tab="month"]'); js("document.querySelector('#main').scrollTop = 200"); time.sleep(0.5); d.save_screenshot(OUT + "/wk-24-month.png")
    y = js("return ['#mTotal', '#mTypes', '#mPaid', '#mOwed', '#mLatest'].map((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; }).filter((x) => x != null)")
    check("W12 by type comes right after the total", len(y) >= 4 and y == sorted(y), y)
finally:
    d.quit(); server.terminate(); mock.terminate()
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails else 0)
