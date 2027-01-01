"""FinTrack: changes left in the repository's inbox folder, and the corrections of the review of 24 December 2026,
in Chromium at the size of the owner's phone with its safe areas. GitHub is the local stand-in (ghmock.py)."""
import datetime, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
from clock import starts_at
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT, GPORT = 8776, 8792
URL, MOCK = "http://localhost:%d/" % PORT, "http://127.0.0.1:%d" % GPORT
today = datetime.date.today(); TODAY = today.isoformat(); MON = today.strftime("%B"); KEY = TODAY[:7]
tomorrow = (today + datetime.timedelta(days=1)).isoformat()
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
VERSION = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()).group(1)
ONLY = set(os.environ.get("ONLY", "").split(",")) - {""}
fails, errors, ran = [], [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond: fails.append(name); print("FAIL", name, "::", str(detail)[:700])
def ctx(b, w=402, h=874, scheme="light", api=MOCK, init=None, insets=True, motion="reduce"):
    c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True, user_agent=IPHONE, accept_downloads=True, reduced_motion=motion)
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
    if api: c.add_init_script("try { localStorage.setItem('fintrack.ghApi', JSON.stringify('%s')); } catch (e) {}" % api)
    if insets: c.add_init_script("addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = ':root{--safe-t:59px!important;--safe-b:34px!important}'; document.head.append(s); });")
    if init: c.add_init_script(init)
    p = c.new_page()
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" and not str((m.location or {}).get("url", "")).startswith(MOCK) and "ERR_" not in m.text else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    return c, p
def go(p, wait=900, url=None): p.goto(url or URL, wait_until="load"); p.wait_for_timeout(wait)
OPEN = "indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs');"
DOCS = "() => new Promise((res) => { const r = " + OPEN + " r.onsuccess = () => { const t = r.result.transaction('docs'), s = t.objectStore('docs'), out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); res(out); }; }; })"
PLANT = "(docs) => new Promise((res, rej) => { const r = " + OPEN + " r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'); s.clear(); for (const k in docs) s.put(docs[k], k); t.oncomplete = () => { r.result.close(); res(true); }; t.onerror = () => rej(t.error); }; })"
POINTS = "() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onsuccess = () => { const t = r.result.transaction('points'), q = t.objectStore('points').getAll(); t.oncomplete = () => { r.result.close(); res(q.result); }; }; })"
def docs(p): return p.evaluate(DOCS)
def points(p): return p.evaluate(POINTS)
def plant(p, d, ls=None):
    p.goto(URL + "sw.js"); p.evaluate(PLANT, d)
    if ls: p.evaluate("(o) => { for (const k in o) localStorage.setItem('fintrack.' + k, JSON.stringify(o[k])); }", ls)
def lsget(p, k): return p.evaluate("(k) => { const v = localStorage.getItem('fintrack.' + k); return v == null ? null : JSON.parse(v); }", k)
def text(p, sel): return p.inner_text(sel).strip()
def tab(p, n): p.evaluate("(n) => document.querySelector('#tabs [data-tab=\"' + n + '\"]').click()", n); p.wait_for_timeout(450)
def toast(p): return p.inner_text("#toastMsg") if p.locator("#toast.on").count() else ""
def notice(p): return text(p, "#notice") if p.locator("#notice:visible").count() else ""
def until(fn, secs=10):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.2)
    return False
def named(p, name):
    ok = p.evaluate("(n) => { const e = [...document.querySelectorAll('#stack .wcard')].find((x) => x.querySelector('.wc-name').textContent === n); if (e) e.click(); return !!e; }", name)
    assert ok, name
    p.wait_for_timeout(700)
def done(p): p.click("#wDone"); p.wait_for_timeout(500)
def seg(p, v, sel="#formBody"): p.click('%s .seg button[data-v="%s"]' % (sel, v)); p.wait_for_timeout(150)
def save(p, wait=700): p.click("#fSave"); p.wait_for_timeout(wait)
def shut(p): p.evaluate("() => { const s = document.querySelector('.sheet.on [data-close]'); if (s) s.click(); }"); p.wait_for_timeout(500)
def keys(p, digits):
    for ch in digits: p.click('#keys [data-k="%s"]' % ch)
def box(p, sel): return p.evaluate("(s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }; }", sel)
# ----- the stand-in for GitHub -----
REPO = "tester/fintrack-data"
def gset(**kw): return json.load(urllib.request.urlopen(urllib.request.Request(MOCK + "/__set", data=json.dumps(kw).encode(), method="POST", headers={"Content-Type": "application/json"})))
def gstate(): return json.load(urllib.request.urlopen(MOCK + "/__state"))
def files(): return gstate()["repos"][REPO]["files"]
def commits(): return gstate()["repos"][REPO]["commits"]
def leave(name, obj): gset(touch={"repo": REPO, "path": "inbox/" + name, "text": obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False), "message": "Left " + name})
def inbox(): return sorted(f for f in files() if f.startswith("inbox/"))
def held(): return {k: v for f, b in files().items() if f.startswith("data/") for k, v in json.loads(b)["docs"].items()}
def connect(p):
    p.click("#openSet"); p.wait_for_timeout(500); p.click("#ghConnect"); p.wait_for_timeout(500); p.fill("#ghRepo", REPO); p.fill("#ghKey", "good-key"); p.click("#fSave"); p.wait_for_timeout(600)
    assert until(lambda: held() == docs(p), 12), "the first copy"
    shut(p)
def change(title, changes): return {"app": "FinTrack", "format": 1, "kind": "changes", "title": title, "changes": changes}

T0 = 1797900000000
X1 = "tx%s/x1" % TODAY[:4]   # the one expense planted is of today, so it is in the month that the app opens on
SET = {"rate": 4.02, "rateFrom": "2026-12-18"}
LOAN = {"name": "Loan", "currency": "EUR", "color": "plum", "startBalance": 7000, "original": 7000, "startDate": "2026-12-20", "createdAt": T0 + 5}
BANK = {"kind": "credit", "name": "Second bank", "color": "navy", "currency": "EUR", "startBalance": 0, "startDate": "2026-12-20", "cbBase": 0, "cbHigh": 0, "cbTypes": [], "cbCap": None, "createdAt": T0 + 3}
BASE = {"meta/settings": SET, "methods/m1": {"kind": "debit", "name": "Main account", "color": "navy", "currency": "SAR", "createdAt": T0 + 1}, "methods/m2": {"kind": "cash", "name": "Wallet cash", "color": "graphite", "currency": "SAR", "createdAt": T0 + 2},
        "methods/m3": BANK, "debts/d1": LOAN, X1: {"amount": 40, "currency": "SAR", "type": "groceries", "note": "", "date": TODAY, "method": "m1", "rate": 4.02, "createdAt": T0 + 9}}
CARD = {"kind": "credit", "name": "Loan card", "color": "plum", "currency": "EUR", "cbBase": 0, "cbHigh": 0, "cbTypes": [], "cbCap": None, "startBalance": 610, "startDate": "2026-12-20", "createdAt": T0 + 20}
SPLIT = change("Loan split in two", [{"path": "debts/d1", "was": LOAN, "set": {**LOAN, "name": "Loan one", "startBalance": 4200, "original": 9500}}, {"path": "methods/m9", "was": None, "set": CARD}, {"path": "methods/m3", "was": BANK, "set": {**BANK, "kind": "debit"}}])
AFTER = {**BASE, "debts/d1": SPLIT["changes"][0]["set"], "methods/m9": CARD, "methods/m3": {**BANK, "kind": "debit"}}

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.9)
def want(s): return not ONLY or s in ONLY
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        if want("I"):
            # ---- I. changes left in the repository
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p)
            check("I with no inbox folder nothing happens", docs(p) == BASE and notice(p) == "" and lsget(p, "inboxNotes") is None, notice(p))
            leave("2026-12-24-split.json", SPLIT); n0 = len(points(p)); go(p)
            check("I the change is in the records after opening", until(lambda: docs(p) == AFTER), {k: v for k, v in docs(p).items() if AFTER.get(k) != v})
            check("I and it says so", until(lambda: "Changed from your repository: Loan split in two. 3 records." in notice(p)) and "OK" in notice(p) and "Undo" in notice(p), notice(p))
            pts = points(p); check("I with a restore point of the records before it", len(pts) == n0 + 1 and pts[-1]["reason"] == "Before: Loan split in two" and pts[-1]["kind"] == "change" and pts[-1]["docs"] == BASE, [(x["reason"], x["kind"]) for x in pts])
            check("I the file is taken out of the inbox", until(lambda: inbox() == []) and commits()[-1 if commits()[-1]["paths"][0].startswith("inbox") else -2]["message"] == "Taken in: Loan split in two [FinTrack %s]" % VERSION, [(x["message"], x["paths"]) for x in commits()[-3:]])
            check("I and the copy on GitHub follows", until(lambda: held() == AFTER) and lsget(p, "gh")["conflict"] is False if "conflict" in (lsget(p, "gh") or {}) else until(lambda: held() == AFTER), lsget(p, "gh"))
            check("I nothing stays marked for later", until(lambda: lsget(p, "inboxDone") == []), lsget(p, "inboxDone"))
            check("I the month shows the new figures", "Owed on Loan card" in text(p, "#mOwed") and "€4,200" in text(p, "#mOwed"), text(p, "#mOwed"))
            go(p); check("I the message stays until it is acknowledged", "Loan split in two" in notice(p), notice(p))
            p.click("#notice button:has-text('Undo')"); check("I undo puts the records back", until(lambda: docs(p) == BASE) and toast(p) == "Undone", toast(p))
            check("I with the changed records kept as a point first", points(p)[-1]["reason"] == "Before undoing: Loan split in two" and points(p)[-1]["docs"] == AFTER, points(p)[-1]["reason"])
            check("I the message is gone, and GitHub follows", notice(p) == "" and until(lambda: held() == BASE), notice(p))
            go(p); check("I it does not come back", docs(p) == BASE and notice(p) == "", notice(p))
            leave("again.json", SPLIT); go(p); check("I the same change left again is taken in again", until(lambda: docs(p) == AFTER) and until(lambda: inbox() == []), inbox())
            until(lambda: "Loan split" in notice(p)); p.click("#notice button:has-text('OK')"); p.wait_for_timeout(200)
            check("I OK puts the message away and keeps the change", notice(p) == "" and docs(p) == AFTER and lsget(p, "inboxNotes") == [], notice(p))
            leave("same.json", SPLIT); n0 = len(points(p)); go(p)
            check("I records that are already so: nothing to say, no point, the file goes", until(lambda: inbox() == []) and notice(p) == "" and len(points(p)) == n0 and docs(p) == AFTER, (notice(p), len(points(p)), n0))
            until(lambda: held() == AFTER)
            leave("late.json", change("Rename the loan", [{"path": "debts/d1", "was": LOAN, "set": {**LOAN, "name": "Other"}}, {"path": X1, "was": BASE[X1], "set": None}])); go(p)
            check("I a change that no longer fits writes nothing at all", until(lambda: "did not fit your records" in notice(p)) and docs(p) == AFTER and "Undo" not in notice(p) and "Rename the loan" in notice(p), notice(p))
            check("I and its file goes too", until(lambda: inbox() == []), inbox()); p.click("#notice button:has-text('OK')"); p.wait_for_timeout(200)
            leave("bad.json", "{ not json"); leave("odd.json", change("Odd", [{"path": "../x", "set": {}}])); go(p)
            check("I a file that cannot be read says so", until(lambda: len(lsget(p, "inboxNotes")) == 2) and "could not be read" in notice(p) and "odd.json" in notice(p) and docs(p) == AFTER, notice(p))
            p.click("#notice button:has-text('OK')"); p.wait_for_timeout(200); check("I one message at a time, the newest first", "bad.json" in notice(p), notice(p)); p.click("#notice button:has-text('OK')"); p.wait_for_timeout(200); check("I then none", notice(p) == "" and until(lambda: inbox() == []), notice(p))
            leave("notes.md", "for people"); leave("sub/x.json", SPLIT); leave("b.json", change("Second", [{"path": "debts/d1", "was": AFTER["debts/d1"], "set": {**AFTER["debts/d1"], "name": "Loan B"}}])); leave("a.json", change("First", [{"path": X1, "was": BASE[X1], "set": None}])); go(p)
            check("I two files, both taken in, in the order of their names", until(lambda: docs(p)["debts/d1"]["name"] == "Loan B" and X1 not in docs(p)) and [x["title"] for x in lsget(p, "inboxNotes")] == ["First", "Second"], lsget(p, "inboxNotes"))
            check("I what is not a change file is left alone", until(lambda: inbox() == ["inbox/notes.md", "inbox/sub/x.json"]), inbox())
            check("I one record is counted as one", until(lambda: notice(p).startswith("Changed from your repository: Second. 1 record.")), notice(p))
            p.click("#notice button:has-text('Undo')"); p.wait_for_timeout(700); check("I undoing the newest leaves the one before", docs(p)["debts/d1"] == AFTER["debts/d1"] and X1 not in docs(p) and "First" in notice(p), notice(p))
            p.click("#notice button:has-text('Undo')"); p.wait_for_timeout(700); check("I and undoing that one too brings everything back", docs(p) == AFTER and notice(p) == "", notice(p))
            p.click('#tabs [data-tab="wallet"]'); p.wait_for_timeout(500); named(p, "Loan one"); p.click("#wEdit"); p.wait_for_timeout(400); p.fill("#afName", "Loan B"); save(p); done(p); tab(p, "month"); until(lambda: held() == docs(p))
            # a file that cannot be removed is taken in only once
            now = docs(p)["debts/d1"]; gset(mode="deny_delete"); leave("stuck.json", change("Stuck", [{"path": "debts/d1", "was": now, "set": {**now, "name": "Loan C"}}])); go(p)
            check("I taken in though the file cannot be removed", until(lambda: docs(p)["debts/d1"]["name"] == "Loan C") and "inbox/stuck.json" in inbox(), inbox())
            until(lambda: "Stuck" in notice(p)); p.click("#notice button:has-text('Undo')"); p.wait_for_timeout(800); go(p, 1800)
            check("I and not a second time after undoing it", docs(p)["debts/d1"]["name"] == "Loan B" and notice(p) == "" and "inbox/stuck.json" in inbox(), (docs(p)["debts/d1"]["name"], notice(p)))
            gset(mode="ok"); go(p); check("I it goes once it can be removed", until(lambda: "inbox/stuck.json" not in inbox()) and docs(p)["debts/d1"]["name"] == "Loan B", inbox())
            # coming back to the app looks again, but not more than once in a while
            until(lambda: held() == docs(p)); now = docs(p)["debts/d1"]; gset(clearlog=True); leave("back.json", change("While open", [{"path": "debts/d1", "was": now, "set": {**now, "name": "Loan D"}}]))
            p.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(900); early = docs(p)["debts/d1"]["name"]
            p.evaluate("() => { const n = Date.now; Date.now = () => n() + 20000; }"); p.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
            check("I coming back takes it in without a restart", until(lambda: docs(p)["debts/d1"]["name"] == "Loan D"), (early, docs(p)["debts/d1"]["name"]))
            check("I GitHub refused no request header", gstate()["refused"] == [], gstate()["refused"]); c.close()

            # no key, a conflict, no connection, no restore point: nothing is taken in
            gset(reset=True); leave("x.json", SPLIT); c, p = ctx(b); plant(p, BASE); go(p, 1500)
            check("I without a repository nothing is asked", docs(p) == BASE and not [x for x in gstate()["log"] if x["method"] != "OPTIONS"], gstate()["log"][:2]); connect(p)
            gset(touch={"repo": REPO, "path": "data/base.json", "text": files()["data/base.json"] + "\n"}); tab(p, "wallet")
            named(p, "Main account"); p.click("#wEdit"); p.wait_for_timeout(400); p.fill("#afName", "Main one"); save(p); until(lambda: (lsget(p, "gh") or {}).get("conflict")); before = docs(p); go(p, 1500)
            check("I while two copies disagree nothing is taken in", docs(p) == before and inbox() == ["inbox/x.json"], (inbox(), lsget(p, "gh"))); c.close()
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p); leave("x.json", SPLIT); gset(mode="down"); go(p, 1500); check("I GitHub out of reach: nothing changes", docs(p) == BASE and notice(p) == "", notice(p))
            gset(mode="ok"); p.evaluate("() => { const n = Date.now; Date.now = () => n() + 20000; dispatchEvent(new Event('online')); }"); check("I and it is taken in when the connection is back", until(lambda: docs(p) == AFTER), ""); c.close()
            gset(reset=True); c, p = ctx(b, init="window.__noPoints = localStorage.getItem('np') === '1'; { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { if (n === 'fintrack-points' && window.__noPoints) throw new DOMException('no', 'QuotaExceededError'); return o.call(this, n, v); }; }")
            plant(p, BASE); go(p); connect(p); leave("x.json", SPLIT); p.evaluate("() => localStorage.setItem('np', '1')"); go(p, 1800); check("I no restore point, no change", docs(p) == BASE and inbox() == ["inbox/x.json"] and notice(p) == "", (inbox(), notice(p)))
            p.evaluate("() => localStorage.removeItem('np')"); go(p); check("I later, with one, it is taken in", until(lambda: docs(p) == AFTER), ""); c.close()
            c, p = ctx(b); gset(reset=True); leave("x.json", SPLIT); go(p, 1500, URL + "?demo"); check("I demo records never look for changes", not [x for x in gstate()["log"] if x["method"] != "OPTIONS"], gstate()["log"][:2]); c.close()
            c, p = ctx(b); gset(reset=True); plant(p, BASE); go(p); connect(p); p.click("#openSet"); p.wait_for_timeout(500); check("I the settings say that changes are taken in", "inbox folder are taken in" in text(p, "#sh-set"), ""); c.close()

        if want("A"):
            # ---- A. the two ways of paying are given once
            c, p = ctx(b, api=None); go(p); first = docs(p); names = sorted(v["name"] for k, v in first.items() if k.startswith("methods/"))
            check("A a new phone starts with cash and a bank account", names == ["Bank account", "Cash"], names)
            tab(p, "wallet")
            for n in ("Cash", "Bank account"):
                named(p, n); p.click("#wEdit"); p.wait_for_timeout(400); p.click("#sh-form .btn.danger"); p.wait_for_timeout(150); p.click("#sh-form .btn.danger"); p.wait_for_timeout(700)
            check("A both removed", not [k for k in docs(p) if k.startswith("methods/")], docs(p)); go(p)
            check("A and they stay removed after opening again", not [k for k in docs(p) if k.startswith("methods/")], docs(p))
            p.click("#addBtn"); p.wait_for_timeout(400); check("A with none, an expense can still be written down", "Add a payment method" in text(p, "#addMethods"), text(p, "#addMethods")); keys(p, "12"); p.locator("#addTypes .type", has_text="Groceries").click(); p.wait_for_timeout(700)
            check("A and it counts", text(p, "#mTotal") == "SR 12", text(p, "#mTotal")); c.close()
            c, p = ctx(b, api=None); plant(p, BASE); go(p); check("A records from before: the two are not added", docs(p) == BASE and lsget(p, "seeded") is True, lsget(p, "seeded")); c.close()
            only = {k: v for k, v in BASE.items() if not k.startswith("methods/")}
            c, p = ctx(b, api=None); go(p); old = "/tmp/fintrack-old-backup.json"; json.dump({"app": "FinTrack", "format": 2, "docs": {"meta/settings": SET, "debts/d1": LOAN}}, open(old, "w"))
            p.click("#openSet"); p.wait_for_timeout(500); p.set_input_files("#restoreFile", old); p.wait_for_timeout(700); body = text(p, "#restoreMsg"); p.click("#restoreYes")
            p.wait_for_timeout(900); check("A a backup from before there were any gets the two", sorted(v["name"] for k, v in docs(p).items() if k.startswith("methods/")) == ["Bank account", "Cash"] and "debts/d1" in docs(p), (sorted(docs(p)), body)); c.close()

        if want("B"):
            # ---- B. what can be done with an account is in reach, whatever the number of accounts
            for w, h, n in ((402, 874, 1), (402, 874, 2), (402, 874, 4), (402, 874, 8), (402, 874, 14), (375, 667, 8), (393, 852, 8)):
                d = {"meta/settings": SET, "debts/d1": LOAN}
                for i in range(n): d["methods/m%d" % i] = {"kind": ["debit", "cash", "credit"][i % 3], "name": "Account %d" % i, "color": "navy", "currency": "SAR", "startBalance": 0, "startDate": "2026-12-20", "createdAt": T0 + i}
                c, p = ctx(b, w=w, h=h, api=None); plant(p, d); go(p); tab(p, "wallet"); worst = []
                fade = p.evaluate("() => { const s = document.querySelector('.shell'), t = document.querySelector('#tabs').getBoundingClientRect(); return t.top - 46; }")
                for nm in ["Loan"] + ["Account %d" % i for i in range(min(n, 3))]:
                    named(p, nm); bx = p.evaluate("() => [...document.querySelectorAll('#wBelow .acts .btn')].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.top), Math.round(r.bottom), document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e || e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))]; })")
                    if len(bx) < 1 or any(not x[3] for x in bx) or (h > 700 and any(x[2] > fade for x in bx)): worst.append((nm, bx, round(fade)))
                    first = p.evaluate("() => { const a = document.querySelector('#wBelow .acts'); return a && a.parentElement.querySelector(':scope > *') === a; }")
                    if not first: worst.append((nm, "not first"))
                    done(p)
                check("B %dx%d with %d accounts: the buttons are first, whole and not covered" % (w, h, n), not worst, worst); c.close()

        if want("C"):
            # ---- C. what an account is, and its currency, can change while nothing has moved
            c, p = ctx(b, api=None); plant(p, BASE); go(p); tab(p, "wallet"); named(p, "Second bank"); p.click("#wEdit"); p.wait_for_timeout(400)
            check("C an account with no movements offers both", p.locator('#formBody .seg button[data-v="debit"]').count() == 1 and p.locator('#formBody .seg button[data-v="EUR"]').count() == 1 and p.locator('#formBody .seg button[data-v="loan"]').count() == 0 and p.locator("#afFixed").count() == 0, text(p, "#formBody"))
            seg(p, "debit"); check("C a card turned into a bank account asks for no debt", p.locator("#afBal").count() == 0 and text(p, "#formTitle") == "Edit account", text(p, "#formBody")); save(p)
            d = docs(p)["methods/m3"]; check("C it is a bank account now, the rest as it was", d["kind"] == "debit" and d["name"] == "Second bank" and d["currency"] == "EUR" and d["createdAt"] == BANK["createdAt"] and d["startDate"] == TODAY, d)
            check("C and it no longer counts as a debt", "No balance yet" in text(p, "#stack"), ""); p.click("#wEdit"); p.wait_for_timeout(400); seg(p, "credit")
            check("C turned into a card it asks what is owed, in its currency", "Owed on it today, in euros" in text(p, "#formBody"), text(p, "#formBody")); p.fill("#afBal", "abc"); save(p, 300); check("C what is not a figure is not taken for zero", "Check the amount owed today, or leave it empty." in text(p, "#fErr"), text(p, "#fErr"))
            p.fill("#afBal", "250,50"); seg(p, "SAR"); check("C what was typed stays when the currency changes", p.input_value("#afBal") == "250,50" and "in riyals" in text(p, "#formBody"), p.input_value("#afBal")); save(p)
            d = docs(p)["methods/m3"]; check("C saved as a card with what is owed", (d["kind"], d["currency"], d["startBalance"], d["startDate"]) == ("credit", "SAR", 250.5, TODAY), d)
            done(p); named(p, "Main account"); p.click("#wEdit"); p.wait_for_timeout(400); check("C with movements neither is offered, and it says why", p.locator("#formBody .seg").count() == 0 and "In riyals. What it is and its currency can't change once there are movements." == text(p, "#afFixed"), text(p, "#formBody"))
            p.fill("#afName", "Main one"); save(p); check("C its name can", docs(p)["methods/m1"] == {**BASE["methods/m1"], "name": "Main one", "cbBase": 0, "cbHigh": 0, "cbTypes": [], "cbCap": None} or docs(p)["methods/m1"]["name"] == "Main one", docs(p)["methods/m1"]); done(p)
            named(p, "Wallet cash"); p.click("#wEdit"); p.wait_for_timeout(400); seg(p, "EUR"); save(p); check("C cash can change currency", docs(p)["methods/m2"]["currency"] == "EUR" and docs(p)["methods/m2"]["kind"] == "cash", docs(p)["methods/m2"]); done(p)
            named(p, "Loan"); p.click("#wEdit"); p.wait_for_timeout(400); check("C a loan: its currency and what it started with", p.locator('#formBody .seg button[data-v="SAR"]').count() == 1 and p.input_value("#afOrig") == "" and p.locator('#formBody .seg button[data-v="cash"]').count() == 0, p.input_value("#afOrig"))
            p.fill("#afOrig", "6500"); save(p, 300); check("C not less than the balance it was added with", "can't be smaller than the balance it was added with, €7,000." in text(p, "#fErr"), text(p, "#fErr"))
            p.fill("#afOrig", "9 000"); save(p); d = docs(p)["debts/d1"]; check("C the original amount is corrected, the balance is not touched", d == {**LOAN, "original": 9000}, d)
            p.click("#wEdit"); p.wait_for_timeout(400); check("C and shown next time", p.input_value("#afOrig") == "9000", p.input_value("#afOrig")); p.fill("#afOrig", ""); save(p); check("C emptied, it is the balance it was added with", docs(p)["debts/d1"]["original"] == 7000, docs(p)["debts/d1"])
            p.click("#dPay"); p.wait_for_timeout(400); p.fill("#dfAmt", "100"); save(p); p.click("#wEdit"); p.wait_for_timeout(400)
            check("C after a payment the currency is fixed, the original amount is not", p.locator("#formBody .seg").count() == 0 and "In euros. The currency can't change once there are movements." == text(p, "#afFixed") and p.locator("#afOrig").count() == 1, text(p, "#formBody")); shut(p); c.close()

        if want("D"):
            # ---- D. dates still to come
            c, p = ctx(b, api=None); plant(p, BASE); go(p); SAY = "That date is still to come. Check the day and the year."
            p.click("#addBtn"); p.wait_for_timeout(400); check("D the date of an expense goes no further than today", p.get_attribute("#addDate", "max") == TODAY, p.get_attribute("#addDate", "max"))
            keys(p, "50"); p.fill("#addDate", tomorrow); p.locator("#addTypes .type", has_text="Groceries").click(); p.wait_for_timeout(500)
            check("D an expense dated tomorrow is not taken", text(p, "#typeHint") == SAY and docs(p) == BASE, text(p, "#typeHint")); p.fill("#addDate", TODAY); p.locator("#addTypes .type", has_text="Groceries").click(); p.wait_for_timeout(700)
            new = [k for k in docs(p) if k.startswith("tx") and k not in BASE]; check("D with today's date it is", len(new) == 1 and docs(p)[new[0]]["date"] == TODAY, new); before = docs(p)
            tab(p, "wallet"); named(p, "Loan"); p.click("#dPay"); p.wait_for_timeout(400); p.fill("#dfAmt", "10"); p.fill("#dfDate", tomorrow); save(p, 300); check("D a payment", text(p, "#fErr") == SAY, text(p, "#fErr")); shut(p)
            p.click("#dBal"); p.wait_for_timeout(400); p.fill("#formBody input[inputmode]", "6000"); p.fill("#formBody input[type=date]", tomorrow); save(p, 300); check("D a balance", text(p, "#fErr") == SAY, text(p, "#fErr")); shut(p); done(p)
            named(p, "Main account"); p.click("#bMove"); p.wait_for_timeout(400); maxes = p.evaluate("() => [...document.querySelectorAll('#formBody input[type=date]')].map((e) => e.max)"); p.fill("#tfAmt", "10"); p.fill("#tfDate", tomorrow); save(p, 300); check("D a transfer", text(p, "#fErr") == SAY and maxes == [TODAY], (text(p, "#fErr"), maxes)); shut(p); done(p)
            named(p, "Wallet cash"); p.click("#kDraw"); p.wait_for_timeout(400); p.fill("#wfAmt", "10"); p.fill("#wfDate", tomorrow); save(p, 300); check("D a withdrawal", text(p, "#fErr") == SAY, text(p, "#fErr")); shut(p)
            check("D none of them was written", docs(p) == before, ""); c.close()
            if tomorrow[:7] == TODAY[:7]:   # on the last day of a month tomorrow is in a month the app does not open yet
                AHEAD = "tx%s/x1" % tomorrow[:4]; far = {**{k: v for k, v in BASE.items() if k != X1}, AHEAD: {**BASE[X1], "date": tomorrow}}; c, p = ctx(b, api=None); plant(p, far); go(p); tab(p, "list")
                if p.locator("#v-list .row", has_text="40").count() == 0: p.evaluate("() => { const n = document.querySelector('#nextM, [aria-label=\"Next month\"]'); if (n) n.click(); }"); p.wait_for_timeout(400)
                if p.locator("#v-list .row", has_text="40").count(): p.locator("#v-list .row", has_text="40").first.click(); p.wait_for_timeout(500); p.fill("#addNote", "kept"); p.click("#saveTx"); p.wait_for_timeout(700)
                check("D one already dated ahead can be saved as it is", docs(p)[AHEAD].get("note") == "kept" and docs(p)[AHEAD]["date"] == tomorrow, docs(p)[AHEAD]); c.close()

        if want("E"):
            # ---- E. the header is solid, and what scrolls dissolves under it
            from PIL import Image, ImageChops
            import io
            for scheme in ("light", "dark"):
                c, p = ctx(b, scheme=scheme, api=None); go(p, 1100, URL + "?demo")
                shot = lambda: Image.open(io.BytesIO(p.screenshot())).convert("RGB")
                top = p.evaluate("() => Math.round(document.querySelector('.top').getBoundingClientRect().bottom)")
                p.evaluate("() => { document.querySelector('#main').scrollTop = 0; }"); p.wait_for_timeout(300); a = shot(); worst = 0
                for y in (90, 330, 700, 1100):
                    p.evaluate("(y) => { document.querySelector('#main').scrollTop = y; }", y); p.wait_for_timeout(350); z = shot(); d = ImageChops.difference(a.crop((0, 0, 804, top * 2 - 2)), z.crop((0, 0, 804, top * 2 - 2))); worst = max(worst, max(x[1] for x in d.getextrema()))
                st = p.evaluate("() => { const s = getComputedStyle(document.querySelector('.top'), '::before'); return [s.backdropFilter || s.webkitBackdropFilter, s.pointerEvents, s.opacity]; }")
                check("E %s: nothing shows through the header, at any place of the page" % scheme, worst <= 3, worst); check("E %s: no blur, and it takes no taps" % scheme, st == ["none", "none", "1"], st); c.close()

        if want("F"):
            # ---- F. an account with no balance says so
            c, p = ctx(b, api=None); plant(p, BASE); go(p); tab(p, "wallet")
            face = lambda n: p.evaluate("(n) => { const e = [...document.querySelectorAll('#stack .wcard')].find((x) => x.querySelector('.wc-name').textContent === n); return [e.innerText.replace(/\\s*\\n\\s*/g, ' | '), e.getAttribute('aria-label')]; }", n)
            check("F it does not say SR 0", face("Main account")[0].startswith("Main account | No balance yet") and face("Main account")[1].startswith("Main account, bank account, no balance yet, SR 40 spent this month.") and "Spent in %s | SR 40" % MON in face("Main account")[0], face("Main account"))
            named(p, "Main account"); p.click("#bSet"); p.wait_for_timeout(400); p.fill("#formBody input[inputmode]", "0"); save(p); check("F once set to zero it says zero", "SR 0" in face("Main account")[0].split(" | ")[1], face("Main account")); done(p)

            # ---- G. the net worth page in the colours of the cards
            named(p, "Second bank"); p.click("#wEdit"); p.wait_for_timeout(400); seg(p, "credit"); shut(p); done(p); p.evaluate("() => document.querySelectorAll('#wSeg button')[1].click()"); p.wait_for_timeout(500)
            col = p.evaluate("() => { const q = (s) => [...document.querySelectorAll(s)].map((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).opacity, e.className]); return { dots: q('#v-wallet .dot'), bars: q('#v-wallet .split i') }; }")
            want_ = p.evaluate("() => { const e = document.createElement('i'); e.className = 'dot'; document.querySelector('#v-wallet').append(e); const out = {}; for (const [k, v] of Object.entries({ navy: '', plum: '', graphite: '' })) { e.style.cssText = ''; out[k] = null; } e.remove(); return out; }")
            check("G no two parts of a side look the same", len(col["bars"]) >= 1 and len({(x[0], x[1]) for x in col["bars"]}) == len(col["bars"]) or len(col["bars"]) == 1, col); c.close()
            twin = {**BASE, "methods/m9": CARD, "debtlog/b1": {"debtId": "m1", "kind": "balance", "balanceAfter": 500, "date": TODAY, "createdAt": T0 + 30}, "debtlog/b2": {"debtId": "m2", "kind": "balance", "balanceAfter": 100, "date": TODAY, "createdAt": T0 + 31}}
            twin["methods/m3"] = {**BANK, "kind": "debit"}; c, p = ctx(b, api=None); plant(p, twin); go(p); tab(p, "wallet"); p.evaluate("() => document.querySelectorAll('#wSeg button')[1].click()"); p.wait_for_timeout(500)
            col = p.evaluate("() => [...document.querySelectorAll('#v-wallet .split')].map((s) => [...s.querySelectorAll('i')].map((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).opacity]))")
            check("G loans and a card of one colour: the second is paler", len(col) == 2 and len(col[1]) == 2 and col[1][0][0] == col[1][1][0] and col[1][0][1] == "1" and col[1][1][1] == "0.5", col); check("G a bank account and cash of different colours: neither is", len(col[0]) == 2 and col[0][0][0] != col[0][1][0] and [x[1] for x in col[0]] == ["1", "1"], col)
            check("G the accounts not counted are named with an and", "without Second bank." in text(p, "#v-wallet"), text(p, "#v-wallet")[:300]); c.close()
            many = {"meta/settings": SET, "debts/d1": LOAN, **{"methods/m%d" % i: {"kind": "debit", "name": "Bank %s" % "ABC"[i], "color": "navy", "currency": "SAR", "createdAt": T0 + i} for i in range(3)}}
            c, p = ctx(b, api=None); plant(p, many); go(p); tab(p, "wallet"); p.evaluate("() => document.querySelectorAll('#wSeg button')[1].click()"); p.wait_for_timeout(500); check("G three of them: A, B and C", "without Bank A, Bank B and Bank C." in text(p, "#v-wallet"), text(p, "#v-wallet")[:300]); c.close()

            # ---- H. the form for an account: short, and it names the currency
            c, p = ctx(b, api=None); plant(p, BASE); go(p); tab(p, "wallet"); p.click("#wAdd"); p.wait_for_timeout(500)
            check("H cashback waits behind a button", p.locator("#afBase").count() == 0 and text(p, "#afCb") == "Add cashback", ""); p.fill("#afName", "Everyday"); p.click("#afCb"); p.wait_for_timeout(200); check("H and opens without losing what was typed", p.locator("#afBase").count() == 1 and p.input_value("#afName") == "Everyday" and p.locator("#afCb").count() == 0, "")
            seg(p, "loan"); check("H a loan has none", p.locator("#afCb, #afBase").count() == 0 and "Balance today, in euros" in text(p, "#formBody"), text(p, "#formBody")); seg(p, "SAR"); check("H and names its currency", "Balance today, in riyals" in text(p, "#formBody"), ""); seg(p, "cash"); check("H cash has none", p.locator("#afCb, #afBase").count() == 0, ""); shut(p); c.close()

        if want("M"):
            # ---- M. the month: by type first, long names whole, no empty bars
            c, p = ctx(b, api=None, init=starts_at(2026, 12, 28, 12)); go(p, 1100, URL + "?demo"); ys = {k: p.evaluate("(s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; }", k) for k in ("#mTotal", "#mTypes", "#mPaid", "#mOwed", "#mLatest")}
            check("M the order: total, by type, paid with, balances, latest", list(ys.values()) == sorted(ys.values()) and None not in ys.values(), ys)
            check("M the first five types, and the rest one tap away", p.locator("#mTypes .row").count() == 5 and text(p, "#mTypesAll").startswith("Show all "), text(p, "#mTypesAll")); n = int(text(p, "#mTypesAll").split()[2]); y0 = p.evaluate("() => document.querySelector('#main').scrollTop"); p.click("#mTypesAll"); p.wait_for_timeout(300)
            check("M all of them", p.locator("#mTypes .row").count() == n and text(p, "#mTypesAll") == "Show the first five", p.locator("#mTypes .row").count()); p.click("#mTypesAll"); p.wait_for_timeout(300); check("M and back", p.locator("#mTypes .row").count() == 5, "")
            aria = p.evaluate("() => [...document.querySelectorAll('[role=slider]')].map((e) => [e.getAttribute('aria-valuenow'), e.getAttribute('aria-valuetext'), e.getAttribute('aria-valuemin'), e.getAttribute('aria-valuemax')])"); check("M a chart says where its reading stands", aria and all(x[0] is not None and x[1] and float(x[2]) <= float(x[0]) <= float(x[3]) for x in aria), aria)
            tab(p, "trends"); aria = p.evaluate("() => [...document.querySelectorAll('#v-trends [role=slider]')].map((e) => [e.getAttribute('aria-valuenow'), e.getAttribute('aria-valuetext'), e.getAttribute('aria-valuemin'), e.getAttribute('aria-valuemax')])"); check("M the charts in Trends too", aria and all(x[0] is not None and x[1] and float(x[2]) <= float(x[0]) <= float(x[3]) for x in aria), aria); c.close()
            long = {**BASE, "methods/m9": {**CARD, "name": "A rather long name for a card"}, "methods/m3": {**BANK, "kind": "debit", "name": "Second bank with a name"}, "debtlog/b1": {"debtId": "m1", "kind": "balance", "balanceAfter": 500, "date": TODAY, "createdAt": T0 + 30}, "debtlog/b2": {"debtId": "m3", "kind": "balance", "balanceAfter": 100, "date": TODAY, "createdAt": T0 + 31}}
            c, p = ctx(b, api=None); plant(p, long); go(p); cut = p.evaluate("() => [...document.querySelectorAll('#mOwed .t1, #mOwed .t2 span')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent)")
            check("M long names are not cut", cut == [] and "A rather long name for a card" in text(p, "#mOwed"), cut); check("M with nothing paid off there is no bar", p.locator("#mDebt .bar").count() == 0, "")
            few = [k for k in ("groceries", "eating", "transport")]; check("M with few types there is no button", p.locator("#mTypesAll").count() == 0, ""); c.close()
        b.close()
finally:
    server.terminate(); mock.terminate()
print("page errors:", errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails or errors else 0)
