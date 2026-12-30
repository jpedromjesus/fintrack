"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): the first icon hands its connection to a new one, which
starts empty and loads the records from the copy. One browser plays both, emptied in between. Records are made up."""
import datetime, json, os, subprocess, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out")
ROOT, PORT, GPORT = os.environ.get("APP_ROOT", APP), 8798, 8799
URL, MOCK, OUT = "http://localhost:%d/" % PORT, "http://127.0.0.1:%d" % GPORT, os.path.join(MADE, "shots"); os.makedirs(OUT, exist_ok=True)
D = datetime.date.today().isoformat(); fails = []
def check(name, cond, detail=""):
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)[:500]))
    if not cond: fails.append(name)
BASE = {"meta/settings": {"rate": 4.05, "rateDate": D}, "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1}, "methods/main": {"kind": "debit", "name": "Main bank", "currency": "SAR", "createdAt": 2},
        "debts/loan": {"name": "Loan", "currency": "EUR", "startBalance": 1000, "startDate": D, "createdAt": 5},
        "tx%s/a1" % D[:4]: {"amount": 81, "currency": "SAR", "type": "groceries", "note": "Shop", "date": D, "rate": 4.05, "createdAt": 6, "method": "main", "cb": 0}}
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(HERE, "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.9)
def remote():
    st, out = json.load(urllib.request.urlopen(MOCK + "/__state")), {}
    for f, body in st["repos"]["tester/fintrack-data"]["files"].items():
        if f.startswith("data/"): out.update(json.loads(body)["docs"])
    return out
def until(fn, secs=10):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.25)
    return False
o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver")); d.set_script_timeout(20)
try:
    d.set_window_size(430, 900); js = d.execute_script
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : null", sel)
    def sheet(): return js("return (document.querySelector('.sheet.on') || {}).id || ''")
    def tap(sel, wait=0.8): js("document.querySelector(arguments[0]).scrollIntoView({block:'center'})", sel); time.sleep(0.4); d.find_element(By.CSS_SELECTOR, sel).click(); time.sleep(wait)
    def fill(sel, v): e = d.find_element(By.CSS_SELECTOR, sel); e.clear(); e.send_keys(v)
    def go(): d.get(URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.8)
    IDB = "const done = arguments[arguments.length-1], arg = arguments[0]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onerror = () => done('error'); r.onsuccess = () => { const db = r.result, t = db.transaction('docs', 'readwrite'), s = t.objectStore('docs'); %s };"
    def plant(x): return d.execute_async_script(IDB % "s.clear(); for (const k in arg) s.put(arg[k], k); t.oncomplete = () => { db.close(); done(true); };", x)
    def docs(): return d.execute_async_script(IDB % "const out = {}, q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) { db.close(); return done(out); } out[c.key] = c.value; c.continue(); };", None)
    def shot(n): time.sleep(0.5); d.save_screenshot("%s/wm-%s.png" % (OUT, n))
    print("engine:", js("return navigator.userAgent"))
    # the first icon
    d.get(URL + "sw.js"); js("localStorage.clear(); localStorage.setItem('fintrack.ghApi', JSON.stringify(arguments[0])); localStorage.setItem('fintrack.display', '\"EUR\"')", MOCK); plant(BASE)
    go(); tap("#openSet"); tap("#ghConnect"); fill("#ghRepo", "tester/fintrack-data"); fill("#ghKey", "good-key"); tap("#fSave", 0.5)
    check("the first icon is connected", until(lambda: sheet() == "sh-set" and remote() == docs()), (sheet(), text("#fErr")))
    line = js("return Core.linkLine('tester/fintrack-data', 'good-key', { display: 'EUR' })")
    time.sleep(0.6); tap("#ghMove"); check("its page for a new icon", text("#formTitle") == "New icon or phone" and text("#ghMoveCopy") == "Copy" and js("return document.querySelectorAll('#formBody .steps li').length") == 3, text("#formBody")); shot("1-copy")
    tap("#ghMoveCopy", 0.6); said = text("#ghMoveCopy"), text("#fErr")
    check("a tap copies, or says that it did not", said in (("Copied. Now open the new FinTrack", ""), ("Copy", "Nothing was copied. Tap Copy again.")), said); print("     this engine:", said)
    # the new one: the same browser with nothing in it
    d.get(URL + "sw.js"); js("localStorage.clear(); localStorage.setItem('fintrack.ghApi', JSON.stringify(arguments[0]))", MOCK); plant({}); go()
    check("the new icon starts empty and offers to bring the records", text("#mTotal") == "SR 0" and text("#mBring") == "Bring my records from another FinTrack", text("#mEmpty")); shot("2-empty")
    tap("#mBring", 1.5); said = text("#formTitle"), text("#fErr"); print("     this engine:", said)
    if said[0] != "Your records are here":
        check("reading the clipboard refused: the form says what to do", said[0] == "Connect a repository" and said[1].startswith(("Nothing was pasted.", "What was pasted is not from FinTrack.")), said)
        fill("#ghKey", line); tap("#fSave", 0.5)
    check("the records are here", until(lambda: text("#formTitle") == "Your records are here") and docs() == remote() and (text("#ghGot") or "").replace("\n\n", "\n").split("\n") == ["Accounts and cards", "2", "Debts", "1", "Expenses", "1"], (text("#formTitle"), text("#fErr"), text("#ghGot"))); shot("3-here")
    tap("#ghGotOk"); check("in the currency the first one showed", sheet() == "" and text("#mTotal") == "\u20ac20", (sheet(), text("#mTotal")))
    go(); check("and at the next start", text("#mTotal") == "\u20ac20" and text("#mBring") is None, text("#mTotal"))
finally:
    d.quit(); server.terminate(); mock.terminate()
print("%d failed" % len(fails)); sys.exit(1 if fails else 0)
