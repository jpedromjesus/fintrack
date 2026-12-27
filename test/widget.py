"""FinTrack: expenses written down by a widget on the Home Screen. Each is a small file in the folder inbox/expenses of the
private repository; the app takes them in when it opens. In Chromium at the size of the owner's phone. GitHub is the local
stand-in (ghmock.py)."""
import datetime, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT, GPORT, OLD_PORT = 8778, 8794, 8779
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
    p.goto(URL + "manifest.webmanifest"); p.evaluate(PLANT, d)
    if ls: p.evaluate("(o) => { for (const k in o) localStorage.setItem('fintrack.' + k, JSON.stringify(o[k])); }", ls)
def lsget(p, k): return p.evaluate("(k) => { const v = localStorage.getItem('fintrack.' + k); return v == null ? null : JSON.parse(v); }", k)
def text(p, sel): return p.inner_text(sel).strip()
def tab(p, n): p.evaluate("(n) => document.querySelector('#tabs [data-tab=\"' + n + '\"]').click()", n); p.wait_for_timeout(450)
def toast(p): return p.inner_text("#toastMsg").replace("\u00a0", " ") if p.locator("#toast.on").count() else ""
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
def slip(eid, text): gset(touch={"repo": REPO, "path": "inbox/expenses/%s.json" % eid, "text": text if isinstance(text, str) else json.dumps(text, ensure_ascii=False), "message": "Expense from the widget"})
def note(amount, **kw): return {"app": "FinTrack", "format": 1, "kind": "expense", "amount": amount, "currency": "SAR", "date": TODAY, "type": "groceries", "at": T0 + 1000, **kw}
def txs(p): return {k.split("/")[1]: v for k, v in docs(p).items() if k.startswith("tx")}
def back(p): p.evaluate("() => { const n = Date.now; Date.now = () => n() + 20000; document.dispatchEvent(new Event('visibilitychange')); }")

T0 = 1797900000000
YEAR = TODAY[:4]
SET = {"rate": 4.02, "rateFrom": "2026-12-18"}
CARD = {"kind": "credit", "name": "Card", "color": "plum", "currency": "SAR", "cbBase": 1, "cbHigh": 4, "cbTypes": ["groceries"], "cbCap": None, "startBalance": 0, "startDate": "2026-12-01", "createdAt": T0 + 3}
BASE = {"meta/settings": SET, "methods/m1": {"kind": "debit", "name": "Main account", "color": "navy", "currency": "SAR", "createdAt": T0 + 1}, "methods/m2": {"kind": "cash", "name": "Wallet cash", "color": "graphite", "currency": "SAR", "createdAt": T0 + 2},
        "methods/m3": CARD, "methods/m4": {"kind": "debit", "name": "Euro account", "color": "steel", "currency": "EUR", "createdAt": T0 + 4}}

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
LIVE = os.environ.get("LIVE_ROOT", os.path.dirname(HERE))
old = subprocess.Popen([sys.executable, "-m", "http.server", str(OLD_PORT), "--directory", LIVE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(HERE, "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.9)
def want(s): return not ONLY or s in ONLY
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        if want("ONE"):
            # ---- one expense, from the file to the records, the message and the copy
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p); n0 = len(points(p))
            slip("w-one-0001", note(45.5)); go(p, 200)
            check("O an expense left by the widget is in the records after opening", until(lambda: "w-one-0001" in txs(p)), txs(p))
            check("O with the account, the cashback and the rate the app would give it", txs(p)["w-one-0001"] == {"amount": 45.5, "currency": "SAR", "type": "groceries", "note": "", "date": TODAY, "rate": 4.02, "createdAt": T0 + 1000, "method": "m1", "cb": 0}, txs(p))
            check("O it says so once, with a way back", until(lambda: "Added from your widget: SR 45.50 in Groceries" in toast(p)) and p.locator("#toastUndo:visible").count() == 1, toast(p))
            check("O no restore point and no message to put away", len(points(p)) == n0 and notice(p) == "", (len(points(p)), n0, notice(p)))
            check("O the copy has it, and only then the file goes", until(lambda: inbox() == [] and "tx%s/w-one-0001" % YEAR in held()) and [x["message"].split(" [")[0] for x in commits()[-2:]] == [MON + " " + YEAR + " expenses", "Taken in: 1 expense"], [(x["message"], x["paths"]) for x in commits()[-3:]])
            p.click('#tabs [data-tab="list"]') if p.locator('#tabs [data-tab="list"]').count() else None
            go(p); check("O opening again adds nothing", len(txs(p)) == 1 and toast(p) == "", (txs(p), toast(p)))
            slip("w-one-0001", note(45.5)); go(p); check("O the same expense sent twice counts once", until(lambda: inbox() == []) and len(txs(p)) == 1 and toast(p) == "", (inbox(), txs(p)))
            p.evaluate("(y) => new Promise((res) => { localStorage.removeItem('fintrack.sentDone'); const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'), k = 'tx' + y + '/w-one-0001'; s.get(k).onsuccess = (e) => s.put({ ...e.target.result, amount: 46 }, k); t.oncomplete = () => { r.result.close(); res(true); }; }; })", YEAR)
            slip("w-one-0001", note(45.5)); go(p); check("O sent again after it was corrected in the app, the correction stays", until(lambda: inbox() == []) and txs(p)["w-one-0001"]["amount"] == 46, txs(p))
            slip("w-one-0002", note(12)); go(p, 200); until(lambda: "SR 12" in toast(p)); p.click("#toastUndo")
            check("O undo takes it out again, here and in the copy", until(lambda: list(txs(p)) == ["w-one-0001"]) and until(lambda: "tx%s/w-one-0002" % YEAR not in held() and "tx%s/w-one-0001" % YEAR in held()), list(txs(p)))
            until(lambda: inbox() == []); go(p); check("O and it stays out", list(txs(p)) == ["w-one-0001"], list(txs(p))); c.close()
        if want("MANY"):
            # ---- several at once, in two currencies, removed in one commit
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p)
            slip("w-many-01", note(20)); slip("w-many-02", note(30.25, type="Eating out", at=T0 + 2000)); slip("w-many-03", note(9.9, currency="EUR", type="transport", at=T0 + 3000)); n = len(commits()); go(p, 200)
            check("M all are taken in together", until(lambda: len(txs(p)) == 3), txs(p))
            check("M the message counts them and adds up each currency", until(lambda: toast(p) == "Added 3 expenses from your widget: SR 50.25 and \u20ac9.90"), toast(p))
            check("M a type can be given by its name", txs(p)["w-many-02"]["type"] == "eatout", txs(p)["w-many-02"])
            check("M euros go to the account in euros", txs(p)["w-many-03"]["method"] == "m4" and txs(p)["w-many-03"]["currency"] == "EUR", txs(p)["w-many-03"])
            check("M the files go in one commit, after the copy", until(lambda: inbox() == []) and [x["message"].split(" [")[0] for x in commits()[n:]] == [MON + " " + YEAR + " expenses", "Taken in: 3 expenses"] and len(commits()[-1]["paths"]) == 3, [(x["message"], x["paths"]) for x in commits()[n:]])
            check("M nothing else in the repository is touched", sorted(f for f in files() if not f.startswith("data/")) == ["README.md"], sorted(files()))
            check("M the copy is still seen as this phone's own", (lsget(p, "ghState") or {}).get("conflict") in (None, False) and held() == docs(p), lsget(p, "ghState"))
            for i in range(40): slip("w-more-%03d" % i, note(1 + i))
            n = len(commits()); go(p, 200); check("M forty of them, all in", until(lambda: len(txs(p)) == 43, 20) and "Added 40 expenses from your widget: SR 820" == toast(p), (len(txs(p)), toast(p)))
            check("M and removed together", until(lambda: inbox() == [], 15) and len(commits()) == n + 2, len(commits()) - n); c.close()
        if want("KIND"):
            # ---- the account as the widget says it: an id, or the credit card by its kind, before and after FinTrack has one
            gset(reset=True); c, p = ctx(b); plant(p, {k: v for k, v in BASE.items() if k != "methods/m3"}); go(p); connect(p)
            slip("w-kind-001", note(21, method="credit", type="eatout")); go(p); until(lambda: "w-kind-001" in txs(p)); t = txs(p)["w-kind-001"]
            check("K no credit card in FinTrack yet: no account, never another one, and the note says so", "method" not in t and "cb" not in t and t["note"] == "Paid by credit card", t)
            check("K the message says so too", until(lambda: toast(p) == "Added from your widget: SR 21 in Eating out, with no account yet"), toast(p))
            check("K the list opens with it", (p.click('[data-tab="list"]'), p.wait_for_timeout(300), "Paid by credit card" in p.inner_text("body"))[2], p.inner_text("body")[:300]); c.close()
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p)
            slip("w-kind-011", note(22, method="credit", type="groceries")); slip("w-kind-012", note(23, method="cash")); slip("w-kind-013", note(24, method="m4", currency="EUR")); slip("w-kind-014", note(25, method="credit", currency="EUR")); go(p); until(lambda: len(txs(p)) == 4); t = txs(p)
            check("K the credit card in riyals, with its cashback for the type", (t["w-kind-011"]["method"], t["w-kind-011"]["cb"], t["w-kind-011"]["note"]) == ("m3", 4, ""), t["w-kind-011"])
            check("K cash by its kind, an account in euros by its id", (t["w-kind-012"]["method"], t["w-kind-013"]["method"], t["w-kind-013"]["currency"]) == ("m2", "m4", "EUR"), (t["w-kind-012"], t["w-kind-013"]))
            check("K a card in the other currency does not stand in", "method" not in t["w-kind-014"] and t["w-kind-014"]["note"] == "Paid by credit card", t["w-kind-014"]); c.close()
            # ---- an expense in euros on a card in riyals: the widget says the card's own currency, so a euro card does not take it
            EURO = {**CARD, "name": "Old euro card", "color": "copper", "currency": "EUR", "cbHigh": 0, "cbBase": 0, "createdAt": T0}
            gset(reset=True); c, p = ctx(b); plant(p, {**BASE, "methods/m0": EURO}); go(p); connect(p)
            slip("w-kind-021", note(10, method="credit", currency="EUR", methodCurrency="SAR")); slip("w-kind-022", note(11, method="credit", currency="EUR", methodCurrency="EUR")); slip("w-kind-023", note(12, method="credit", methodCurrency="EUR")); slip("w-kind-024", note(13, method="m1", currency="EUR", methodCurrency="SAR"))
            go(p); until(lambda: len(txs(p)) == 4); t = txs(p)
            check("K euros on the card in riyals stay euros, with that card's cashback and the day's rate", (t["w-kind-021"]["method"], t["w-kind-021"]["currency"], t["w-kind-021"]["amount"], t["w-kind-021"]["cb"], t["w-kind-021"]["rate"], t["w-kind-021"]["note"]) == ("m3", "EUR", 10, 4, 4.02, ""), t["w-kind-021"])
            check("K the euro card takes what names a euro card, in either currency", (t["w-kind-022"]["method"], t["w-kind-023"]["method"], t["w-kind-023"]["currency"]) == ("m0", "m0", "SAR"), (t["w-kind-022"], t["w-kind-023"]))
            check("K an account named by its id pays in the other currency too", (t["w-kind-024"]["method"], t["w-kind-024"]["currency"]) == ("m1", "EUR"), t["w-kind-024"])
            tab(p, "wallet"); named(p, "Card"); w = p.inner_text("body").replace("\u00a0", " "); check("K the card in riyals owes the euros at the day's rate, less the cashback: 40.20 - 1.61", re.search(r"Owed today\s+SR 39\b", w) and "+SR 1.61 back" in w, w[:700]); c.close()
            gset(reset=True); c, p = ctx(b); plant(p, {**{k: v for k, v in BASE.items() if k != "methods/m3"}, "methods/m0": EURO}); go(p); connect(p)
            slip("w-kind-031", note(10, method="credit", currency="EUR", methodCurrency="SAR")); go(p); until(lambda: len(txs(p)) == 1); t = txs(p)
            check("K with only a euro card in FinTrack, the card in riyals is left open", "method" not in t["w-kind-031"] and t["w-kind-031"]["note"] == "Paid by credit card" and until(lambda: toast(p) == "Added from your widget: \u20ac10 in Groceries, with no account yet"), (t["w-kind-031"], toast(p))); c.close()
        if want("SAID"):
            # ---- what a file can say, and what is made of it
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p)
            slip("w-said-01", note(5, type="Kebab")); slip("w-said-02", note(6, type="", note="  Two   words ")); slip("w-said-03", note(7, method="card")); slip("w-said-04", note(8, method="m2")); slip("w-said-05", note(9, method="No such card"))
            slip("w-said-06", note(10, date=tomorrow)); slip("w-said-07", {k: v for k, v in note(11).items() if k not in ("type", "at")}); go(p); until(lambda: len(txs(p)) == 7); t = txs(p)
            check("S a type nobody has becomes Other, and the word is kept as the note", (t["w-said-01"]["type"], t["w-said-01"]["note"]) == ("other", "Kebab"), t["w-said-01"])
            check("S no type is Other, and a note is tidied", (t["w-said-02"]["type"], t["w-said-02"]["note"]) == ("other", "Two words"), t["w-said-02"])
            check("S a card named in the file pays, with its cashback for the type", (t["w-said-03"]["method"], t["w-said-03"]["cb"]) == ("m3", 4), t["w-said-03"])
            check("S so does cash, when the file says cash", t["w-said-04"]["method"] == "m2", t["w-said-04"])
            check("S a card FinTrack does not have is left open, and the note says which", "method" not in t["w-said-05"] and "cb" not in t["w-said-05"] and t["w-said-05"]["note"] == "Paid by No such card", t["w-said-05"])
            check("S a day still to come becomes today", t["w-said-06"]["date"] == TODAY, t["w-said-06"])
            check("S with no moment given, it is now", abs(t["w-said-07"]["createdAt"] - time.time() * 1000) < 60000, t["w-said-07"])
            until(lambda: inbox() == [])
            slip("w-bad-0001", "{ not json"); slip("w-bad-0002", note(-4)); slip("w-bad-0003", note(5, currency="USD")); slip("w-good-001", note(3)); go(p)
            check("S files that cannot be read are named and hold up nothing", until(lambda: "w-good-001" in txs(p)) and len(txs(p)) == 8 and until(lambda: "could not be read" in notice(p) and "w-bad-0003.json" in notice(p)), notice(p))
            for _ in range(3): p.click("#notice button:has-text('OK')"); p.wait_for_timeout(150)
            check("S and are removed like the rest", until(lambda: inbox() == []) and notice(p) == "", (inbox(), notice(p)))
            slip("x", note(4)); slip("sub/w-deep-001", note(4)); gset(touch={"repo": REPO, "path": "inbox/expenses/read me.md", "text": "for people"}); go(p, 1500)
            check("S names that are no expense are left alone", len(txs(p)) == 8 and len(inbox()) == 3, inbox()); c.close()
        if want("ACCOUNT"):
            # ---- the account of an expense that names none
            first = {"amount": 3, "currency": "SAR", "type": "other", "note": "", "date": TODAY, "rate": 4.02}
            cases = [("the first account in that currency", {}, None, "m1"), ("the account of the latest expense", {"tx%s/a" % YEAR: {**first, "method": "m1", "createdAt": T0 + 10}, "tx%s/b" % YEAR: {**first, "method": "m3", "createdAt": T0 + 20}}, None, "m3"),
                     ("cash is passed over", {"tx%s/a" % YEAR: {**first, "method": "m3", "createdAt": T0 + 10}, "tx%s/b" % YEAR: {**first, "method": "m2", "createdAt": T0 + 20}}, None, "m3"), ("so is a subscription", {"tx%s/a" % YEAR: {**first, "method": "m3", "createdAt": T0 + 10}, "tx%s/b" % YEAR: {**first, "method": "m1", "rec": "s1", "createdAt": T0 + 20}}, None, "m3"),
                     ("with no expense yet, the last one chosen in the app", {}, {"method": "m3"}, "m3"), ("an expense in euros paid with the riyal card sets it for euros only", {"tx%s/a" % YEAR: {**first, "currency": "EUR", "method": "m3", "createdAt": T0 + 10}}, None, "m1")]
            for label, more, ls, expect in cases:
                gset(reset=True); c, p = ctx(b); plant(p, {**BASE, **more}, ls); go(p); connect(p); slip("w-acct-001", note(5)); slip("w-acct-002", note(5, currency="EUR")); go(p, 200); until(lambda: "w-acct-002" in txs(p)); t = txs(p)
                check("A " + label, t.get("w-acct-001", {}).get("method") == expect and t.get("w-acct-002", {}).get("method") == ("m3" if "euros only" in label else "m4"), {k: v.get("method") for k, v in t.items()}); c.close()
        if want("ODD"):
            # ---- when something goes wrong on the way
            gset(reset=True); c, p = ctx(b); plant(p, BASE); go(p); connect(p); gset(mode="deny_delete"); slip("w-odd-0001", note(5)); slip("w-odd-0002", note(6)); go(p)
            check("D taken in though the files cannot be removed", until(lambda: len(txs(p)) == 2) and until(lambda: held() == docs(p)) and len(inbox()) == 2, (txs(p), inbox()))
            p.evaluate("(y) => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); t.objectStore('docs').delete('tx' + y + '/w-odd-0001'); t.oncomplete = () => { r.result.close(); res(true); }; }; })", YEAR)
            go(p, 1500); check("D one deleted in the app does not come back with its file", list(txs(p)) == ["w-odd-0002"] and len(inbox()) == 2, (list(txs(p)), inbox()))
            gset(mode="ok"); go(p); check("D the files go once they can be removed", until(lambda: inbox() == []) and list(txs(p)) == ["w-odd-0002"], inbox())
            gset(mode="deny_write"); slip("w-odd-0003", note(7)); go(p, 1800); check("D while the copy cannot be written, the file stays", "w-odd-0003" in txs(p) and len(inbox()) == 1, (list(txs(p)), inbox()))
            gset(mode="ok"); go(p); check("D and goes when the copy has it", until(lambda: inbox() == [] and "tx%s/w-odd-0003" % YEAR in held()), inbox())
            slip("w-race-001", note(1)); slip("w-race-002", note(2)); gset(race={"path": "inbox/expenses/w-race-003.json", "text": json.dumps(note(3))}); go(p, 1800)
            check("D one more expense written at that very moment: nothing is lost", len(inbox()) == 3 and "w-race-002" in txs(p) and "w-race-003" not in txs(p), (inbox(), list(txs(p))))
            back(p); check("D and the next look takes it in and clears all", until(lambda: "w-race-003" in txs(p) and inbox() == []) and len([k for k in txs(p) if k.startswith("w-race")]) == 3, (inbox(), list(txs(p))))
            gset(mode="deny_delete"); gset(touch={"repo": REPO, "path": "inbox/stuck.json", "text": json.dumps({"app": "FinTrack", "format": 1, "kind": "changes", "title": "Stuck", "changes": [{"path": "meta/plan", "set": {"total": 500, "currency": "SAR", "from": "2027-01"}}]})}); slip("w-odd-0004", note(8)); go(p)
            check("D a change that cannot be removed does not hold up an expense", until(lambda: "w-odd-0004" in txs(p)), list(txs(p))); gset(mode="ok"); go(p); until(lambda: inbox() == [])
            gset(mode="down"); slip("w-odd-0005", note(9)); go(p, 1500); check("D GitHub out of reach: nothing happens", "w-odd-0005" not in txs(p), list(txs(p)))
            gset(mode="ok"); back(p); check("D and coming back to the app takes it in", until(lambda: "w-odd-0005" in txs(p)), list(txs(p)))
            check("D GitHub refused no request header", gstate()["refused"] == [], gstate()["refused"]); c.close()
        if want("NOTE"):
            # ---- the line under the note of each version: the month in figures, for a widget to show
            said = lambda: [json.loads(x["note"]) for x in commits() if x["paths"][0].startswith("data/")]
            one = lambda **k: {"currency": "SAR", "note": "", "date": TODAY, "rate": 4.02, "createdAt": T0 + 10, **k}
            LOAN = {"name": "Loan", "currency": "EUR", "original": 5000, "startBalance": 4000, "startDate": "2026-12-01", "createdAt": T0, "color": "plum"}
            MINE = {**BASE, "debts/d1": LOAN, "debtlog/p1": {"debtId": "d1", "kind": "payment", "amount": 300, "date": TODAY, "balanceAfter": None, "createdAt": T0 + 5}, "debtlog/p0": {"debtId": "d1", "kind": "payment", "amount": 70, "date": "2026-11-15", "balanceAfter": None, "createdAt": T0 - 5},
                    "tx%s/a" % YEAR: one(amount=40.25, type="eatout"), "tx%s/b" % YEAR: one(amount=10, currency="EUR", type="groceries"), "tx%s/c" % YEAR: one(amount=5, type="gone"), "tx2026/old": one(amount=999, type="travel", date="2026-11-15"),
                    "moves/m": {"kind": "withdrawal", "from": "m1", "to": "m2", "amount": 500, "currency": "SAR", "rate": 4.02, "date": TODAY, "createdAt": T0 + 6}}
            RANK = {"cash": 0, "debit": 1, "credit": 2}; ORDER = [k[8:] for k, v in sorted(((k, v) for k, v in MINE.items() if k.startswith("methods/")), key=lambda x: (RANK[x[1]["kind"]], x[1]["createdAt"]))]
            gset(reset=True); c, p = ctx(b); plant(p, MINE); go(p); connect(p); n = said()
            check("N every version of the records says the month in figures, the same in each part", len(n) >= 2 and all(x == n[0] for x in n), n)
            check("N spending by type, an unknown one as Other; no withdrawal, no debt payment, nothing of another month", n[-1]["types"] == {"eatout": 40.25, "groceries": 40.2, "other": 5} and (n[-1]["month"], n[-1]["currency"], n[-1]["rate"]) == (KEY, "SAR", 4.02), n[-1])
            check("N the days up to today add up to the same", len(n[-1]["days"]) == today.day and round(sum(n[-1]["days"]), 2) == 85.45, n[-1])
            w = p.inner_text("body").replace("\u00a0", " "); check("N as the month screen has it, with what was paid on the debts", "SR 85" in text(p, "#mTotal").replace("\u00a0", " ") and "\u20ac300 paid in " + MON in w and (n[-1]["paid"], n[-1]["paidIn"]) == (300, "EUR"), (n[-1], w[:500]))
            t = time.time() * 1000; slip("w-note-001", note(6)); go(p, 200); until(lambda: inbox() == []); m = said()[-1]
            check("N with an expense from the folder it says that it looked after that", m["types"]["groceries"] == 46.2 and t <= m["seen"] <= time.time() * 1000, (m, t))
            gset(mode="deny_write"); slip("w-note-002", note(7)); go(p, 1500); k = lsget(p, "sentSeen"); gset(mode="ok"); go(p); until(lambda: inbox() == []); check("N while the copy could not be written nothing said so; then it has both", said()[-1]["types"]["groceries"] == 53.2 and said()[-1]["seen"] >= k > m["seen"], (said()[-1], k))
            gset(mode="down"); go(p, 1500); check("N with GitHub out of reach the moment stays", lsget(p, "sentSeen") == said()[-1]["seen"] or lsget(p, "sentSeen") >= k, (lsget(p, "sentSeen"), k)); gset(mode="ok")
            check("N the accounts that can pay, with what an expense needs of them, in the order of the add form", [x["id"] for x in m["accounts"]] == ORDER and all(set(x) == {"id", "name", "kind", "cur"} for x in m["accounts"]) and {x["id"]: (x["name"], x["kind"], x["cur"]) for x in m["accounts"]} == {k[8:]: (v["name"], v["kind"], v["currency"]) for k, v in MINE.items() if k.startswith("methods/")}, m["accounts"])
            p.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); t.objectStore('docs').put({ kind: 'credit', name: 'Second card', currency: 'SAR', color: 'copper', startBalance: 0, startDate: '2026-12-01', createdAt: 1899999999999 }, 'methods/new1'); t.oncomplete = () => { r.result.close(); res(); }; }; })"""); go(p); until(lambda: any(x["id"] == "new1" for x in said()[-1]["accounts"]))
            check("N an account added in the app is in the next note", said()[-1]["accounts"][-1] == {"id": "new1", "name": "Second card", "kind": "credit", "cur": "SAR"}, said()[-1]["accounts"])
            go(p); p.click("#openSet"); p.wait_for_timeout(600); p.click("#ghHist") if p.locator("#ghHist").count() else p.click("text=Earlier versions"); p.wait_for_timeout(1500); w = p.inner_text("body"); check("N the list of earlier versions shows the words only", MON + " " + YEAR + " expenses" in w and "fintrack" not in w and "{" not in w, w[-900:]); c.close()
            gset(reset=True); c, p = ctx(b); plant(p, {k: v for k, v in BASE.items() if k != "methods/m3"}, {"display": "EUR"}); go(p); connect(p); n = said()[-1]
            check("N in the currency chosen in the app, and nothing on debts without any", (n["currency"], n["types"], n["days"], n["paid"], n["paidIn"]) == ("EUR", {}, [], None, None), n); c.close()
        if want("OLD"):
            # ---- the version that is live, still open on the phone when the first expense arrives
            c, p = ctx(b); gset(reset=True); plant(p, BASE); go(p); connect(p); state = p.evaluate("() => Object.fromEntries(Object.entries(localStorage))"); base = docs(p); c.close()
            c, p = ctx(b); o = "http://localhost:%d/" % OLD_PORT; p.goto(o + "manifest.webmanifest"); p.evaluate(PLANT, base); p.evaluate("(s) => { for (const k in s) localStorage.setItem(k, s[k]); }", state); slip("w-old-0001", note(5)); go(p, 1800, o)
            v = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(LIVE, "index.html"), encoding="utf-8").read()).group(1)
            if v < "2026-12-27": check("V the version before this one leaves the file where it is", inbox() == ["inbox/expenses/w-old-0001.json"] and docs(p) == base and notice(p) == "", (v, inbox(), notice(p)))
            c.close(); c, p = ctx(b); go(p, 900, URL + "?demo"); gset(clearlog=True); go(p, 1200, URL + "?demo"); check("V demo records never look for expenses", not [x for x in gstate()["log"] if x["method"] != "OPTIONS"], gstate()["log"][:2]); c.close()
            c, p = ctx(b); gset(reset=True); plant(p, BASE); go(p); connect(p); p.click("#openSet"); p.wait_for_timeout(500); check("V the settings say that expenses from a widget are taken in", "Expenses from a widget and changes left in its inbox folder are taken in when FinTrack opens" in text(p, "#sh-set"), text(p, "#sh-set")[:400]); p.screenshot(path=os.path.join(MADE, "shots", "widget-settings.png")); c.close()
        if want("LOOK"):
            c, p = ctx(b, scheme="dark"); gset(reset=True); plant(p, {**BASE, "tx%s/a" % YEAR: {"amount": 88, "currency": "SAR", "type": "transport", "note": "Fuel", "date": TODAY, "rate": 4.02, "method": "m1", "createdAt": T0}}); go(p); connect(p); slip("w-look-001", note(45.5)); slip("w-look-002", note(18, type="eatout", at=T0 + 5000)); go(p, 200)
            until(lambda: "Added 2" in toast(p)); p.wait_for_timeout(500); p.screenshot(path=os.path.join(MADE, "shots", "widget-toast.png")); check("L the message fits on the screen", box(p, "#toast")["x"] >= 8 and box(p, "#toast")["r"] <= 394, box(p, "#toast")); c.close()
        check("no errors in the console", errors == [], errors[:4])
        b.close()
finally:
    for x in (server, old, mock): x.terminate()
print(len(ran) - len(fails), "passed,", len(fails), "failed"); sys.exit(1 if fails else 0)
