"""FinTrack: from one icon to another. iOS gives each icon a store of its own, so a FinTrack added again starts empty; the first
one hands it the connection by way of the clipboard and it loads the records from the copy. Two browser contexts stand for the
two icons (separate stores, one clipboard). The GitHub side is the local stand-in (ghmock.py). Records are made up."""
import datetime, json, os, re, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out")
ROOT, PORT, GPORT = os.environ.get("APP_ROOT", APP), 8796, 8797
URL, MOCK, OUT = "http://localhost:%d/" % PORT, "http://127.0.0.1:%d" % GPORT, os.path.join(MADE, "shots"); os.makedirs(OUT, exist_ok=True)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
today = datetime.date.today(); D = today.isoformat()
fails, errors, ran = [], [], []
def check(name, cond, detail=""):
    ran.append(name)
    if not cond: fails.append(name); print("FAIL", name, "::", str(detail)[:600])

BASE = {"meta/settings": {"rate": 4.05, "rateDate": D},
        "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1}, "methods/main": {"kind": "debit", "name": "Main bank", "currency": "SAR", "createdAt": 2},
        "methods/home": {"kind": "debit", "name": "Home bank", "currency": "EUR", "createdAt": 3}, "methods/card": {"kind": "credit", "name": "Card", "currency": "SAR", "createdAt": 4},
        "debts/loan": {"name": "Loan", "currency": "EUR", "startBalance": 1000, "startDate": D, "createdAt": 5},
        "tx%s/a1" % D[:4]: {"amount": 81, "currency": "SAR", "type": "groceries", "note": "Shop", "date": D, "rate": 4.05, "createdAt": 6, "method": "main", "cb": 0},
        "tx%s/a2" % D[:4]: {"amount": 40.5, "currency": "SAR", "type": "eatout", "note": "", "date": D, "rate": 4.05, "createdAt": 7, "method": "card", "cb": 0}}
IDB = "new Promise((res, rej) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onerror = () => rej(r.error); r.onsuccess = () => res(r.result); })"
PLANT = "async (docs) => { const db = await " + IDB + "; await new Promise((ok) => { const t = db.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = ok; }); db.close(); }"
DOCS = "async () => { const db = await " + IDB + "; const out = {}; await new Promise((ok) => { const q = db.transaction('docs').objectStore('docs').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return ok(); out[c.key] = c.value; c.continue(); }; }); db.close(); return out; }"
def gset(**kw): return json.load(urllib.request.urlopen(urllib.request.Request(MOCK + "/__set", data=json.dumps(kw).encode(), method="POST")))
def gstate(): return json.load(urllib.request.urlopen(MOCK + "/__state"))
def commits(): return gstate()["repos"]["tester/fintrack-data"]["commits"]
def remote():
    out = {}
    for f, body in gstate()["repos"]["tester/fintrack-data"]["files"].items():
        if f.startswith("data/"): out.update(json.loads(body)["docs"])
    return out
def until(fn, secs=10):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.2)
    return False
def ctx(b, app=True, w=393, h=852, scheme="light", clip=True):
    c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True, user_agent=IPHONE)
    if clip: c.grant_permissions(["clipboard-read", "clipboard-write"], origin="http://localhost:%d" % PORT)
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return %s; }, configurable: true }); try { localStorage.setItem('fintrack.ghApi', JSON.stringify('%s')); } catch (e) {}" % ("true" if app else "false", MOCK))
    p = c.new_page()
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" and not str((m.location or {}).get("url", "")).startswith(MOCK) and "ERR_INTERNET_DISCONNECTED" not in m.text else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    return c, p
def go(p): p.goto(URL, wait_until="load"); p.wait_for_timeout(600)
def docs(p): return p.evaluate(DOCS)
def ls(p, k): return p.evaluate("(k) => JSON.parse(localStorage.getItem('fintrack.' + k))", k)
def text(p, sel): return p.inner_text(sel).strip() if p.locator(sel).count() else None
def sheet(p): return p.evaluate("(document.querySelector('.sheet.on') || {}).id || ''")
def shot(p, n): p.wait_for_timeout(450); p.screenshot(path="%s/m-%s.png" % (OUT, n))
def settings(p):
    if sheet(p) == "sh-form": p.click("#sh-form [data-close]"); p.wait_for_timeout(600)
    if sheet(p) != "sh-set": p.click("#openSet"); p.wait_for_timeout(600)
def shut(p):
    for _ in range(3):
        s = sheet(p)
        if not s: return
        p.click("#%s [data-close]" % s); p.wait_for_timeout(550)
def copy(p, say="Copied. Now open the new FinTrack"):
    settings(p); p.click("#ghMove"); p.wait_for_timeout(600); p.click("#ghMoveCopy"); p.wait_for_timeout(250); return text(p, "#ghMoveCopy") == say
def clip(p): return p.evaluate("navigator.clipboard.readText()")
def total(p): return text(p, "#mTotal")
def add(p, amount, name):
    p.click("#addBtn"); p.wait_for_timeout(450)
    for ch in amount: p.click('#keys [data-k="%s"]' % ch)
    p.locator("#addTypes .type", has_text=name).click(); p.wait_for_timeout(500)

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(HERE, "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.9)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        # 1. the first icon: records, a connection, and the few choices it keeps apart from the records
        ca, a = ctx(b); a.goto(URL + "sw.js"); a.evaluate(PLANT, BASE)
        a.evaluate("() => { const s = { display: 'EUR', cur: 'EUR', method: 'home', drawFrom: 'main', moveFrom: 'main', moveTo: 'home' }; for (const k in s) localStorage.setItem('fintrack.' + k, JSON.stringify(s[k])); }")
        go(a); settings(a)
        check("1 no hand-over before there is a connection", a.locator("#ghMove").count() == 0 and a.is_visible("#ghConnect"))
        a.click("#ghConnect"); a.wait_for_timeout(600)
        check("1 the form offers the other FinTrack first, then the two fields", a.locator("#formBody > *").nth(0).get_attribute("id") == "ghPaste" and text(a, "#ghPaste") == "Paste from my other FinTrack" and a.is_visible("#ghRepo") and a.is_visible("#ghKey"), text(a, "#formBody"))
        shot(a, "0-connect")
        a.fill("#ghRepo", "tester/fintrack-data"); a.fill("#ghKey", "good-key"); a.click("#fSave")
        check("1 connected by hand as before", until(lambda: sheet(a) == "sh-set" and remote() == docs(a)), (sheet(a), text(a, "#fErr")))
        a.wait_for_timeout(600)
        check("1 now the hand-over is offered in Settings", text(a, "#ghMove") == "New icon or phone")
        a.locator("#ghMove").scroll_into_view_if_needed(); shot(a, "1-settings")

        # 2. the first icon copies its connection
        n0 = len(commits()); a.click("#ghMove"); a.wait_for_timeout(700)
        check("2 it says what will happen, in three steps, and that a key is in it", text(a, "#formTitle") == "New icon or phone" and a.locator("#formBody .steps li").count() == 3 and "access key" in text(a, "#formBody") and text(a, "#ghMoveCopy") == "Copy" and a.is_enabled("#ghMoveCopy") and text(a, "#fErr") == "", text(a, "#formBody"))
        shot(a, "2-copy")
        a.click("#ghMoveCopy"); a.wait_for_timeout(300); line = clip(a)
        check("2 the line is on the clipboard", re.fullmatch(r"fintrack-connection:[A-Za-z0-9_-]+", line) is not None and "good-key" not in line and text(a, "#ghMoveCopy") == "Copied. Now open the new FinTrack", line[:60])
        check("2 the line shows up nowhere on the screen", "fintrack-connection" not in a.inner_text("body"))
        shot(a, "3-copied")

        # 3. the new icon: empty, one tap, and everything is there
        cb, p = ctx(b); go(p)
        check("3 the new icon starts empty and offers to bring the records", text(p, "#mBring") == "Bring my records from another FinTrack" and not [k for k in docs(p) if k.startswith(("tx", "debts/"))], text(p, "#mEmpty"))
        shot(p, "4-empty")
        p.click("#mBring")
        check("3 it says that they are here, and how many", until(lambda: text(p, "#formTitle") == "Your records are here") and text(p, "#ghGot").split("\n") == ["Accounts and cards", "4", "Debts", "1", "Expenses", "2"], (text(p, "#formTitle"), text(p, "#ghGot"), text(p, "#fErr")))
        shot(p, "5-here")
        check("3 the same records, to the last field", docs(p) == docs(a) == remote(), set(docs(p)) ^ set(docs(a)))
        check("3 the same connection, up to date, and nothing was written to the copy", ls(p, "gh") == {"repo": "tester/fintrack-data", "token": "good-key"} and not ls(p, "ghState").get("conflict") and len(commits()) == n0, (ls(p, "ghState"), len(commits()), n0))
        check("3 the choices came along", [ls(p, k) for k in ("display", "cur", "method", "drawFrom", "moveFrom", "moveTo")] == ["EUR", "EUR", "home", "main", "main", "home"])
        check("3 and the screen already shows euros", total(p) == total(a) == "\u20ac30", (total(p), total(a)))
        p.click("#ghGotOk"); p.wait_for_timeout(700)
        check("3 Done closes it and takes the key off the clipboard", sheet(p) == "" and clip(p) == "FinTrack" and p.locator("#mBring").count() == 0, (sheet(p), clip(p)[:30]))
        shot(p, "6-month")
        pile = json.dumps(docs(p)) + json.dumps(gstate()["repos"]["tester/fintrack-data"]["files"]) + json.dumps([x["message"] for x in commits()])
        check("3 the key is in no record, no file of the copy and no note", "good-key" not in pile and line[20:60] not in pile)
        check("3 it is kept in one place", p.evaluate("Object.keys(localStorage).filter((k) => (localStorage.getItem(k) || '').includes('good-key') || (localStorage.getItem(k) || '').includes('fintrack-connection'))") == ["fintrack.gh"])
        go(p); check("3 the next start is an ordinary one", total(p) == "\u20ac30" and p.locator("#mBring").count() == 0 and p.is_hidden("#notice"), (total(p), text(p, "#noticeMsg")))
        add(p, "5", "Other"); check("3 what is added there is copied from then on", until(lambda: remote() == docs(p) and len(commits()) == n0 + 1), len(commits()) - n0)
        note = commits()[-1]["note"]
        check("3 with the accounts in its note, for a widget", [x["id"] for x in json.loads(note)["accounts"]] == ["cash", "main", "home", "card"], note[:300])
        cb.close()

        # 4. what can go wrong on the new icon
        n0 = len(commits())
        cb, p = ctx(b); go(p); p.evaluate("navigator.clipboard.writeText('a shopping list')"); p.click("#mBring"); p.wait_for_timeout(700)
        check("4 other text: the form opens and says what to do", text(p, "#formTitle") == "Connect a repository" and text(p, "#fErr").startswith("What was pasted is not from FinTrack. In your other FinTrack open Settings, New icon or phone, tap Copy") and p.input_value("#ghKey") == "", text(p, "#fErr"))
        shot(p, "7-not-ours")
        p.evaluate("navigator.clipboard.writeText('')"); p.click("#ghPaste"); p.wait_for_timeout(300)
        check("4 nothing on the clipboard", text(p, "#fErr").startswith("Nothing was pasted."), text(p, "#fErr"))
        p.evaluate("(t) => navigator.clipboard.writeText(t)", line.replace(line[20:], "eyJyZXBvIjoidGVzdGVyL2ZpbnRyYWNrLWRhdGEiLCJrZXkiOiJ3cm9uZy1rZXkifQ")); p.click("#ghPaste")
        check("4 a key GitHub does not accept is said, and nothing is connected", until(lambda: "GitHub" in (text(p, "#fErr") or "")) and ls(p, "gh") is None and p.is_enabled("#fSave"), text(p, "#fErr"))
        # the line pasted by hand into the field of the key does the same
        p.fill("#ghKey", line); p.click("#fSave")
        check("4 pasted by hand into the key field it works too", until(lambda: text(p, "#formTitle") == "Your records are here") and docs(p) == remote(), (text(p, "#formTitle"), text(p, "#fErr")))
        check("4 still nothing written", len(commits()) == n0); cb.close()
        cb, p = ctx(b); go(p); p.evaluate("() => { navigator.clipboard.readText = () => Promise.reject(new DOMException('no', 'NotAllowedError')); }"); p.click("#mBring"); p.wait_for_timeout(700)
        check("4 Paste not allowed: said the same way, with the fields there", text(p, "#fErr").startswith("Nothing was pasted.") and p.is_visible("#ghKey"), text(p, "#fErr")); cb.close()
        cb, p = ctx(b); go(p); add(p, "7", "Other"); p.wait_for_timeout(300)
        check("4 with something entered it is no longer offered on the month screen", p.locator("#mBring").count() == 0)
        settings(p); p.click("#ghConnect"); p.wait_for_timeout(600); p.evaluate("(t) => navigator.clipboard.writeText(t)", line); p.click("#ghPaste")
        check("4 and the hand-over asks which records to keep", until(lambda: text(p, "#formTitle") == "Two sets of records") and p.is_visible("#ghUseTheirs") and p.is_visible("#ghUseMine") and len(commits()) == n0, text(p, "#formTitle")); cb.close()
        cb, p = ctx(b, app=False); go(p)
        check("4 in Safari it is not offered: what Safari keeps stays there", p.locator("#mBring").count() == 0 and "Add to Home Screen" in text(p, "#noticeMsg")); cb.close()
        cb, p = ctx(b); go(p); p.click("#prevM"); p.wait_for_timeout(400)
        check("4 nor on an earlier month", p.locator("#mBring").count() == 0 and p.is_visible("#mEmpty")); cb.close()

        # 5. what can go wrong on the first icon
        go(a)
        check("5 the first icon sees that the copy moved on without it only when it writes", ls(a, "ghState").get("conflict") in (None, False))
        ca.close()
        gset(reset=True); ca, a = ctx(b); a.goto(URL + "sw.js"); a.evaluate(PLANT, BASE); go(a); settings(a); a.click("#ghConnect"); a.wait_for_timeout(600); a.fill("#ghRepo", "tester/fintrack-data"); a.fill("#ghKey", "good-key"); a.click("#fSave")
        until(lambda: sheet(a) == "sh-set" and remote() == docs(a)); a.wait_for_timeout(500); shut(a)
        ca.set_offline(True); add(a, "9", "Other"); a.wait_for_timeout(1800); settings(a); a.click("#ghMove")
        check("5 with a change that is not on GitHub yet nothing is handed over", until(lambda: text(a, "#ghMoveCopy") == "Try again") and "not on GitHub yet" in text(a, "#fErr"), (text(a, "#ghMoveCopy"), text(a, "#fErr")))
        shot(a, "8-not-yet")
        ca.set_offline(False); a.click("#ghMoveCopy") if text(a, "#ghMoveCopy") == "Try again" else None
        check("5 once it is, Copy is there", until(lambda: text(a, "#ghMoveCopy") == "Copy" and a.is_enabled("#ghMoveCopy")) and remote() == docs(a) and text(a, "#fErr") == "", (text(a, "#ghMoveCopy"), text(a, "#fErr")))
        a.click("#ghMoveCopy"); a.wait_for_timeout(300); check("5 and copies", clip(a).startswith("fintrack-connection:") and text(a, "#ghMoveCopy").startswith("Copied"))
        a.evaluate("() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); document.execCommand = () => false; }"); settings(a); a.click("#ghMove"); a.wait_for_timeout(600); a.click("#ghMoveCopy"); a.wait_for_timeout(300)
        check("5 a refusal is said and can be tried again", text(a, "#fErr") == "Nothing was copied. Tap Copy again." and text(a, "#ghMoveCopy") == "Copy", text(a, "#fErr"))
        go(a); gset(mode="auth"); shut(a); add(a, "3", "Other"); until(lambda: ls(a, "ghState").get("err") == "auth"); settings(a); a.wait_for_timeout(300)
        check("5 with a key that GitHub refuses there is nothing to hand over", ls(a, "ghState").get("err") == "auth" and a.locator("#ghMove").count() == 0 and a.is_visible("#ghRekey"), (ls(a, "ghState").get("err"), a.locator("#ghMove").count()))
        ca.close()

        # 6. narrow phones, dark, large text: nothing is cut
        gset(reset=True); ca, a = ctx(b); a.goto(URL + "sw.js"); a.evaluate(PLANT, BASE); go(a); settings(a); a.click("#ghConnect"); a.wait_for_timeout(600); a.fill("#ghRepo", "tester/fintrack-data"); a.fill("#ghKey", "good-key"); a.click("#fSave"); until(lambda: sheet(a) == "sh-set" and remote() == docs(a)); a.wait_for_timeout(400); copy(a); line = clip(a); ca.close()
        CUT = "() => [...document.querySelectorAll(document.querySelector('.sheet.on') ? '.sheet.on *' : '#v-month *')].filter((e) => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).overflowX !== 'visible' && !e.closest('.chart') && !['auto','scroll'].includes(getComputedStyle(e).overflowX)).map((e) => e.className + ':' + e.textContent.slice(0, 40))"
        for w, h, scheme in ((320, 640, "light"), (393, 852, "dark"), (430, 932, "dark")):
            cb, p = ctx(b, w=w, h=h, scheme=scheme); go(p); shot(p, "9-empty-%d-%s" % (w, scheme))
            wide = p.evaluate("document.documentElement.scrollWidth"); check("6 the empty screen fits %d" % w, wide <= w and p.evaluate(CUT) == [], (wide, p.evaluate(CUT)))
            p.evaluate("(t) => navigator.clipboard.writeText(t)", line); p.click("#mBring"); until(lambda: text(p, "#formTitle") == "Your records are here"); shot(p, "9-here-%d-%s" % (w, scheme)); check("6 the answer fits %d" % w, p.evaluate(CUT) == [], p.evaluate(CUT))
            p.click("#ghGotOk"); p.wait_for_timeout(600); settings(p); p.click("#ghMove"); p.wait_for_timeout(700); shot(p, "9-copy-%d-%s" % (w, scheme)); check("6 the first icon's page fits %d" % w, p.evaluate(CUT) == [], p.evaluate(CUT)); cb.close()
        b.close()
finally:
    server.terminate(); mock.terminate()
check("no errors in the page", not errors, errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails else 0)
