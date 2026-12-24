"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): monthly subscriptions, restore points and the copy on GitHub.
The GitHub side is the local stand-in (ghmock.py), which only lets through what GitHub's own cross-origin rules allow."""
import datetime, json, os, subprocess, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT, GPORT = os.environ.get("APP_ROOT", APP), 8776, 8792
URL = "http://localhost:%d/" % PORT
MOCK = "http://127.0.0.1:%d" % GPORT
OUT = os.path.join(MADE, "shots")
VERSION = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()).group(1)
today = datetime.date.today(); MON = today.strftime("%B"); KEY = today.strftime("%Y-%m")
fails = []
def check(name, cond, detail=""):
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)[:500]))
    if not cond: fails.append(name)
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.9)
def gset(**kw): return json.load(urllib.request.urlopen(urllib.request.Request(MOCK + "/__set", data=json.dumps(kw).encode(), method="POST")))
def gstate(): return json.load(urllib.request.urlopen(MOCK + "/__state"))
def repo(name="tester/fintrack-data"): return gstate()["repos"][name]
def held(name="tester/fintrack-data"):
    out = {f: json.loads(b)["docs"] for f, b in repo(name)["files"].items() if f.startswith("data/")}
    return {f: v for f, v in out.items() if v or f == "data/base.json"}
def split(dd):
    out = {"data/base.json": {}}
    for k, v in dd.items(): out.setdefault("data/tx/%s.json" % v["date"][:7] if k.startswith("tx") else "data/base.json", {})[k] = v
    return out
def writes(name="tester/fintrack-data"): return [c for c in repo(name)["commits"] if any(x.startswith("data/") for x in c["paths"])]
def until(fn, secs=10):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.25)
    return False

o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver"))
d.set_script_timeout(20)
try:
    d.set_window_size(430, 900)
    js = d.execute_script
    def q(sel): return d.find_element(By.CSS_SELECTOR, sel)
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : null", sel)
    def vis(sel): return js("const e=document.querySelector(arguments[0]); return !!e && !e.hidden && e.getClientRects().length>0", sel)
    def count(sel): return js("return document.querySelectorAll(arguments[0]).length", sel)
    def still(el, limit=4.0):
        end, last = time.time() + limit, None
        while time.time() < end:
            r = js("const r = arguments[0].getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]", el)
            if r == last: return
            last = r; time.sleep(0.08)
    def tap(sel, wait=0.5):
        js("document.querySelector(arguments[0]).scrollIntoView({block:'center'})", sel); e = q(sel); still(e); e.click(); time.sleep(wait)
    def tap_el(e, wait=0.5): js("arguments[0].scrollIntoView({block:'center'})", e); still(e); e.click(); time.sleep(wait)
    def by_text(sel, t): return js("return [...document.querySelectorAll(arguments[0])].find(b => b.innerText.includes(arguments[1]))", sel, t)
    def go(url=None):
        d.get(url or URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.7)
    def docs():
        return d.execute_async_script("""const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onerror = () => done({error: String(r.error)}); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); done(out); }; };""")
    def points():
        return d.execute_async_script("""const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onerror = () => done([]); r.onsuccess = () => { const t = r.result.transaction('points'); const g = t.objectStore('points').getAll(); t.oncomplete = () => { r.result.close(); done(g.result); }; };""")
    def shot(name): time.sleep(0.5); d.save_screenshot("%s/wk-%s.png" % (OUT, name))
    def keys(s):
        for k in s: tap('#keys [data-k="%s"]' % k, 0.05)
    def toast(): return text("#toastMsg") if js("return document.querySelector('#toast').classList.contains('on')") else ""
    def sheet(): return js("return (document.querySelector('.sheet.on') || {}).id || ''")
    def settings():
        if sheet() != "sh-set": tap("#openSet", 0.8)
    def subs():   # the list of monthly subscriptions, opened from the row at the top of the Expenses tab
        close(); tap('[data-tab="list"]', 0.6); tap("#lRecs", 0.8)
    def entry(): return (text("#lRecs") or "").replace("\n", " | ")
    def close():
        for _ in range(3):
            s = sheet()
            if not s: return
            tap("#%s [data-close]" % s, 0.7)
    def add(amount, type_name):
        tap("#addBtn", 0.6); keys(amount); tap_el(by_text("#addTypes .type", type_name), 0.7)
    def fill(sel, value):
        js("document.querySelector(arguments[0]).scrollIntoView({block:'center'})", sel); e = q(sel); e.clear(); e.send_keys(value)
    def confirm(wait=1.2):
        tap("#sh-form .btn.danger", 0.3); tap("#sh-form .btn.danger", wait)
    def rows(sel): return js("return [...document.querySelectorAll(arguments[0] + ' .row')].map((e) => e.innerText.replace(/\\n/g, ' | '))", sel)
    def lsget(k): return js("const v = localStorage.getItem('fintrack.' + arguments[0]); return v == null ? null : JSON.parse(v)", k)
    def synced(secs=10): return until(lambda: held() == split(docs()), secs)

    print("engine:", js("return navigator.userAgent"))
    d.get(URL + "manifest.webmanifest"); js("localStorage.setItem('fintrack.ghApi', JSON.stringify(arguments[0]))", MOCK)
    # Before the app (and its offline helper) is loaded: the two kinds of request the app makes, as this engine sends them.
    probe = lambda init: d.execute_async_script("const done = arguments[arguments.length - 1]; fetch(arguments[0], " + init + ").then((r) => done('status ' + r.status), (e) => done('error ' + e))", MOCK + "/repos/tester/fintrack-data?_=1")
    r1 = probe("{ referrerPolicy: 'no-referrer', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer good-key' } }")
    time.sleep(5.5)   # past the time the engine may reuse the first permission
    r2 = d.execute_async_script("const done = arguments[arguments.length - 1]; fetch(arguments[0], { method: 'PUT', referrerPolicy: 'no-referrer', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer good-key', 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'probe', content: 'e30K' }) }).then((r) => done('status ' + r.status), (e) => done('error ' + e))", MOCK + "/repos/tester/second/contents/probe.json")
    st = gstate(); asked = [x["asked"] for x in st["log"] if x["method"] == "OPTIONS"]
    check("this engine asks permission first, and only for headers GitHub allows", r1 == "status 200" and r2 == "status 201" and st["refused"] == [] and asked == [["authorization"], ["authorization", "content-type"]], (r1, r2, asked, st["refused"]))
    gset(reset=True)
    go()
    check("starts empty", text("#mTotal") == "SR 0" and lsget("ver") == VERSION, (text("#mTotal"), lsget("ver")))
    check("this engine can name a file the way git does", d.execute_async_script("const done = arguments[arguments.length - 1]; crypto.subtle.digest('SHA-1', new TextEncoder().encode('blob 0\\0')).then((b) => done([...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')), (e) => done(String(e)))") == "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391")

    # ----- monthly subscriptions -----
    tap('[data-tab="list"]', 0.6)
    check("the Expenses tab offers subscriptions", entry() == "Subscriptions | None yet", entry())
    settings(); check("settings no longer hold subscriptions", count("#recBox") == 0 and "subscription" not in (text("#sh-set .shbody") or "").lower())
    subs(); check("the list opens from the Expenses tab", sheet() == "sh-form" and text("#formTitle") == "Monthly subscriptions", (sheet(), text("#formTitle")))
    tap("#recAdd", 0.8)
    check("subscription form opens with today's day", q("#rcDay").get_attribute("value") == str(today.day) and text('#rcType [aria-pressed="true"]') == "Subscriptions", q("#rcDay").get_attribute("value"))
    fill("#rcName", "Music"); fill("#rcAmt", "21.99"); shot("1-subscription-form"); tap("#fSave", 1.0)
    dd = docs(); rec = [v for k, v in dd.items() if k.startswith("recurring/")]; tx = [v for k, v in dd.items() if k.startswith("tx")]
    check("subscription saved and its expense added today", len(rec) == 1 and rec[0]["last"] == KEY and len(tx) == 1 and tx[0]["amount"] == 21.99 and tx[0]["date"] == today.isoformat() and tx[0]["rec"] and toast() == "Added Music, SR 21.99", (rec, tx, toast()))
    check("saved, back in the list, listed with its day", sheet() == "sh-form" and [x.strip(" |") for x in rows("#recList")] == ["Music | Day %d, Bank account | SR 21.99 | (\u20ac5.47)" % today.day], (sheet(), rows("#recList")))
    shot("2-subscriptions"); close()
    check("the Expenses row counts it", entry() == "Subscriptions | Monthly, 1 active | SR 21.99 | (\u20ac5.47)", entry())
    shot("2b-expenses"); tap('[data-tab="month"]', 0.6)
    check("month total and the monthly mark", text("#mTotal") == "SR 22" and "Monthly" in rows("#mLatest")[0], (text("#mTotal"), rows("#mLatest")))
    go(); check("not added twice", len([1 for k in docs() if k.startswith("tx")]) == 1)

    # ----- restore points -----
    pts = points()
    check("a point is kept at the next start of the day", len(pts) == 1 and pts[0]["reason"] == "Start of the day" and pts[0]["docs"] == docs(), [(x["reason"], x["count"]) for x in pts])
    add("45", "Groceries"); before = docs()
    settings(); tap("#snapList .row", 0.8)
    check("a point says what it holds", "Start of the day" in text("#formBody") and "FinTrack " + VERSION in text("#formBody"), text("#formBody"))
    shot("3-restore-point"); confirm()
    check("went back to the point", docs() == pts[0]["docs"] and toast() == "Records put back" and text("#mTotal") == "SR 22", (toast(), text("#mTotal")))
    check("what was there is kept too", points()[-1]["reason"] == "Before going back to an earlier point" and points()[-1]["docs"] == before, [x["reason"] for x in points()])

    # ----- the copy on GitHub -----
    settings(); tap("#ghConnect", 0.8); fill("#ghRepo", "tester/public-repo"); fill("#ghKey", "good-key"); tap("#fSave", 1.2)
    check("a public repository is refused", text("#fErr") == "That repository is public. Records are only copied to a private one." and lsget("gh") is None, text("#fErr"))
    fill("#ghRepo", "tester/fintrack-data"); fill("#ghKey", "wrong-key"); tap("#fSave", 1.2)
    check("a wrong key is refused", text("#fErr") == "GitHub did not accept the access key.", text("#fErr"))
    fill("#ghKey", "good-key"); shot("4-connect"); tap("#fSave", 3.2)
    check("connected, first copy saved", toast() == "Connected. First copy saved." and sheet() == "sh-set" and held() == split(docs()), (toast(), sheet(), text("#fErr")))
    st = gstate()
    check("no request was refused", st["refused"] == [], st["refused"])
    check("requests carry only the key, the kind of answer, the body's type and what the browser adds by itself", all(set(x["headers"]) <= {"host", "accept", "authorization", "content-type", "content-length", "origin", "user-agent", "accept-encoding", "accept-language", "connection", "sec-fetch-dest", "sec-fetch-mode", "sec-fetch-site", "priority"} for x in st["log"] if x["method"] != "OPTIONS"), sorted({h for x in st["log"] if x["method"] != "OPTIONS" for h in x["headers"]}))
    check("the first copy's notes", [x["message"] for x in writes()] == ["First copy: %s %d expenses, part 1 of 2 [FinTrack %s]" % (MON, today.year, VERSION), "First copy: accounts and settings, part 2 of 2 [FinTrack %s]" % VERSION], [x["message"] for x in writes()])
    check("the box shows it is up to date", text("#ghRepoName") == "tester/fintrack-data (private)" and (text("#ghStat") or "").startswith("Up to date. Last copy: today "), text("#ghBox"))
    shot("5-connected"); close()
    n0 = len(writes()); add("30", "Transport")
    check("a new expense is copied by itself, as one small write", synced() and len(writes()) == n0 + 1 and writes()[-1]["paths"] == ["data/tx/%s.json" % KEY], [x["paths"] for x in writes()[n0:]])
    # an answer that breaks off: the next try recognises its own write
    n0 = len(writes()); gset(lose=1); add("7", "Other"); time.sleep(2.6)
    check("answer broken off: written, but the phone could not know", len(writes()) == n0 + 1 and lsget("ghState")["err"] == "offline", (len(writes()) - n0, lsget("ghState")["err"]))
    settings(); tap("#ghNow", 1.6)
    check("the next try recognises its own write", toast() == "Copied to GitHub" and len(writes()) == n0 + 1 and not lsget("ghState").get("conflict") and lsget("ghState")["tried"] == {}, (toast(), len(writes()) - n0, lsget("ghState")))
    # earlier versions
    tap("#ghOlder", 1.2); vers = rows("#ghVerList")
    check("earlier versions listed, newest first", len(vers) == 3 and "latest" in vers[0] and "First copy: accounts and settings" in vers[2], vers)
    shot("6-versions"); snap = docs()
    tap_el(d.find_elements(By.CSS_SELECTOR, "#ghVerList .row")[1], 0.8); confirm(1.8)
    check("went back to an earlier version", len([1 for k in docs() if k.startswith("tx")]) == 2 and toast() == "Records put back" and points()[-1]["docs"] == snap, (len(docs()), toast()))
    check("GitHub follows", synced() and writes()[-1]["message"].startswith("Went back to the copy of "), writes()[-1]["message"])
    # changed somewhere else
    gset(touch={"repo": "tester/fintrack-data", "path": "data/tx/%s.json" % KEY, "text": '{"app":"FinTrack","format":1,"docs":{\n"tx%d/zz":{"amount":500,"createdAt":5,"currency":"SAR","date":"%s","note":"From elsewhere","rate":4.02,"type":"other"}\n}}\n' % (today.year, today.isoformat())})
    n0 = len(writes()); add("11", "Other"); time.sleep(2.8)
    check("changed elsewhere: nothing overwritten, the month screen asks", len(writes()) == n0 and lsget("ghState")["conflict"] is True and text("#noticeMsg") == "The copy on GitHub was changed somewhere else. Choose which records to keep.", (len(writes()) - n0, text("#noticeMsg")))
    tap("#noticeBtn", 1.6)
    check("both sets are shown", text("#formTitle") == "Two sets of records" and (text("#ghTheirs") or "").startswith("1 expense") and text("#ghMine") == "3 expenses", text("#formBody"))
    shot("7-two-sets"); mine = docs(); tap("#ghUseMine", 2.2)
    check("keeping the phone's records", held() == split(mine) and docs() == mine and toast() == "This phone's records are now the copy" and not vis("#notice"), (toast(), vis("#notice")))
    # the key stops working, a new one is entered
    close(); gset(mode="auth"); add("21", "Other"); time.sleep(2.6)
    check("key refused: the month screen says so", (text("#noticeMsg") or "").startswith("GitHub no longer accepts the access key") and text("#noticeBtn") == "Fix", text("#noticeMsg"))
    tap("#noticeBtn", 0.9); tap("#ghRekey", 0.8); gset(mode="ok"); fill("#ghKey", "second-key"); tap("#fSave", 2.6)
    check("new key saved and what waited is copied", toast() == "New key saved. The copy is up to date." and synced(3) and lsget("gh")["token"] == "second-key", (toast(), lsget("gh")))
    pile = json.dumps(docs()) + json.dumps(points()) + json.dumps(repo()["files"])
    check("the key is in no record, restore point or file of the copy", "second-key" not in pile and "good-key" not in pile)
    # disconnect
    tap("#ghOff", 0.8); confirm()
    check("disconnected: the key is forgotten", lsget("gh") is None and lsget("ghState") is None and vis("#ghConnect"), lsget("gh"))
    close()
    go(URL + "?demo"); settings()
    check("preview: the GitHub note and a restore point", "Not in the preview" in (text("#ghDemo") or "") and count("#snapList .row") == 1, (text("#ghDemo"), count("#snapList .row")))
    shot("8-preview-settings")
    subs(); check("preview: three subscriptions", count("#recList .row") == 3, count("#recList .row"))
    shot("9-preview-subscriptions")
finally:
    try: d.quit()
    except Exception: pass
    for pr in (server, mock):
        try: pr.terminate()
        except Exception: pass
print("%d checks failed" % len(fails))
sys.exit(1 if fails else 0)
