"""FinTrack: monthly subscriptions, restore points and the copy on GitHub, end to end in Chromium at phone size.
The GitHub side is a local stand-in (ghmock.py) that answers as GitHub's documentation says GitHub does."""
import datetime, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
from PIL import Image
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT, GPORT = 8774, 8790
URL = "http://localhost:%d/" % PORT
MOCK = "http://127.0.0.1:%d" % GPORT
OUT = os.path.join(MADE, "shots")
os.makedirs(OUT, exist_ok=True)
VERSION = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()).group(1)
today = datetime.date.today()
KEY = today.strftime("%Y-%m")
MON = today.strftime("%B")
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
fails, errors, shots, ran = [], [], [], []
ONLY = set(os.environ.get("ONLY", "").split(",")) - {""}

def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:600])

def ctx(browser, gh=True, w=393, hgt=852, scheme="light"):
    c = browser.new_context(viewport={"width": w, "height": hgt}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True, user_agent=IPHONE, accept_downloads=True)
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
    if gh: c.add_init_script("try { localStorage.setItem('fintrack.ghApi', JSON.stringify('%s')); } catch (e) {}" % MOCK)
    p = c.new_page()
    # an answer such as 404 or 409 from the stand-in is part of the flow, not an error of the page
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" and not str((m.location or {}).get("url", "")).startswith(MOCK) and "ERR_INTERNET_DISCONNECTED" not in m.text and "ERR_EMPTY_RESPONSE" not in m.text and "ERR_CONNECTION" not in m.text else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    return c, p
def go(p, url=None): p.goto(url or URL, wait_until="load"); p.wait_for_timeout(500)
def shot(p, name, wait=350): p.wait_for_timeout(wait); path = "%s/k-%s.png" % (OUT, name); p.screenshot(path=path); shots.append(path)
def keys(p, digits):
    for ch in digits: p.click('#keys [data-k="%s"]' % ch)
DOCS = """() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); res(out); }; }; })"""
def docs(p): return p.evaluate(DOCS)
PLANT = """(docs) => new Promise((res, rej) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); res(true); }; t.onerror = () => rej(t.error); }; })"""
def plant(p, d):
    p.goto(URL + "sw.js"); p.evaluate(PLANT, d)
POINTS = """() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onsuccess = () => { const t = r.result.transaction('points'); const q = t.objectStore('points').getAll(); t.oncomplete = () => { r.result.close(); res(q.result); }; }; })"""
def points(p): return p.evaluate(POINTS)
def txs(d): return {k: v for k, v in d.items() if k.startswith("tx")}
def recs(d): return {k: v for k, v in d.items() if k.startswith("recurring/")}
def tab(p, name): p.click('[data-tab="%s"]' % name); p.wait_for_timeout(350)
def add(p, amount, type_name, method=None):
    p.click("#addBtn"); p.wait_for_timeout(450); keys(p, amount)
    if method: p.locator("#addMethods .mchip", has_text=method).click(); p.wait_for_timeout(120)
    p.locator("#addTypes .type", has_text=type_name).click(); p.wait_for_timeout(500)
def text(p, sel): return p.inner_text(sel).strip()
def named(p, name):
    i = p.evaluate("(n) => [...document.querySelectorAll('#stack .wcard')].findIndex((e) => e.querySelector('.wc-name').textContent === n)", name)
    assert i >= 0, name
    p.locator("#stack .wcard").nth(i).click(position={"x": 120, "y": 22}); p.wait_for_timeout(900)
def label(p, name):
    return p.evaluate("(n) => { const e = [...document.querySelectorAll('#stack .wcard')].find((x) => x.querySelector('.wc-name').textContent === n); return e ? e.getAttribute('aria-label') : null; }", name)
def toast(p): return p.inner_text("#toastMsg") if p.locator("#toast.on").count() else ""
def sheet(p): return p.evaluate("(document.querySelector('.sheet.on') || {}).id || ''")
def settings(p):
    if sheet(p) != "sh-set": p.click("#openSet"); p.wait_for_timeout(600)
def subs(p):
    """The list of monthly subscriptions, opened from the row at the top of the Expenses tab."""
    close(p); tab(p, "list"); p.click("#lRecs"); p.wait_for_timeout(600)
def entry(p): return text(p, "#lRecs").replace("\n", " | ")
def close(p):
    for _ in range(3):
        s = sheet(p)
        if not s: return
        p.click("#%s [data-close]" % s); p.wait_for_timeout(550)
def confirm(p, wait=900): p.click("#sh-form .btn.danger"); p.wait_for_timeout(150); p.click("#sh-form .btn.danger"); p.wait_for_timeout(wait)
def rows(p, sel): return [x.replace("\n", " | ") for x in p.locator(sel + " .row").all_inner_texts()]
def until(fn, secs=10, step=0.25):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(step)
    return False

# ----- the stand-in for GitHub -----
def gset(**kw):
    req = urllib.request.Request(MOCK + "/__set", data=json.dumps(kw).encode(), method="POST", headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
def gstate(): return json.load(urllib.request.urlopen(MOCK + "/__state"))
def repo(name="tester/fintrack-data"): return gstate()["repos"][name]
def remote(name="tester/fintrack-data"):
    out = {}
    for path, body in repo(name)["files"].items():
        if path.startswith("data/"): out.update(json.loads(body)["docs"])
    return out
def writes(name="tester/fintrack-data"): return [c for c in repo(name)["commits"] if any(x.startswith("data/") for x in c["paths"])]
def puts(): return [x for x in gstate()["log"] if x["method"] == "PUT"]
def connect(p, name="tester/fintrack-data", key="good-key", wait=2600):
    settings(p); p.click("#ghConnect" if p.locator("#ghConnect").count() else "#ghRekey"); p.wait_for_timeout(600)
    p.fill("#ghRepo", name); p.fill("#ghKey", key); p.click("#fSave"); p.wait_for_timeout(wait)
def split(d):
    """The files the copy should consist of for these records: one for each month of expenses, one for the rest."""
    out = {"data/base.json": {}}
    for k, v in d.items():
        f = "data/tx/%s.json" % v["date"][:7] if k.startswith("tx") else "data/base.json"
        out.setdefault(f, {})[k] = v
    return out
def held(name="tester/fintrack-data"):
    """What GitHub holds, file by file, leaving out files with no records."""
    out = {f: json.loads(b)["docs"] for f, b in repo(name)["files"].items() if f.startswith("data/")}
    return {f: v for f, v in out.items() if v or f == "data/base.json"}
def synced(p, name="tester/fintrack-data", secs=10): return until(lambda: held(name) == split(docs(p)), secs)
def lsget(p, k): return p.evaluate("(k) => { const v = localStorage.getItem('fintrack.' + k); return v == null ? null : JSON.parse(v); }", k)
def want(section): return not ONLY or section in ONLY

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(__file__), "ghmock.py"), str(GPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.9)
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        if want("R"):
            # ---- R. monthly subscriptions, kept in the Expenses tab
            c, p = ctx(browser, gh=False); go(p)
            tab(p, "list")
            check("R the Expenses tab offers subscriptions before there are any", entry(p) == "Subscriptions | None yet" and p.locator("#v-list > .group:first-child #lRecs").count() == 1, entry(p))
            settings(p)
            check("R settings no longer hold subscriptions", p.locator("#recBox, #sh-set #recAdd, #sh-set #recList").count() == 0 and "subscription" not in text(p, "#sh-set .shbody").lower(), text(p, "#sh-set .shbody")[:300])
            subs(p)
            check("R the list explains subscriptions before there are any", sheet(p) == "sh-form" and text(p, "#formTitle") == "Monthly subscriptions" and "Things charged every month" in text(p, "#recCap") and p.locator("#recList").count() == 0 and p.is_visible("#recAdd"), (sheet(p), text(p, "#formBody")))
            shot(p, "r0-subscriptions-empty")
            p.click("#recAdd"); p.wait_for_timeout(600)
            check("R new form: day of today, riyals, the bank account, the subscriptions type, this month", p.input_value("#rcDay") == str(today.day) and p.locator('#rcCur [aria-pressed="true"]').inner_text() == "Riyals"
                  and p.locator('#rcMethod [aria-pressed="true"]').inner_text().strip() == "Bank account" and p.locator('#rcType [aria-pressed="true"]').inner_text() == "Subscriptions" and p.locator('#rcStart [aria-pressed="true"]').inner_text() == "This month", text(p, "#formBody")[:300])
            check("R the form says when the first expense comes", ("First expense: %d %s %d. It is added as soon as you save." % (today.day, MON, today.year)) == text(p, "#rcFirst"), text(p, "#rcFirst"))
            p.click("#fSave"); p.wait_for_timeout(200); check("R a name is needed", text(p, "#fErr") == "Give it a name.", text(p, "#fErr"))
            p.fill("#rcName", "Music"); check("R typing clears the message", text(p, "#fErr") == "")
            p.click("#fSave"); p.wait_for_timeout(200); check("R an amount is needed", text(p, "#fErr") == "Enter what it costs a month.", text(p, "#fErr"))
            p.fill("#rcAmt", "21,99")
            for bad in ("0", "32", "x", ""):
                p.fill("#rcDay", bad); p.click("#fSave"); p.wait_for_timeout(150)
                check("R day %r is refused" % bad, text(p, "#fErr") == "Enter the day of the month, from 1 to 31.", text(p, "#fErr"))
            check("R nothing saved while the form has errors", recs(docs(p)) == {})
            p.fill("#rcDay", str(today.day)); shot(p, "r1-new-subscription")
            p.click("#fSave"); p.wait_for_timeout(900)
            d = docs(p); rid = next(iter(recs(d))).split("/")[1] if recs(d) else None; r = recs(d).get("recurring/%s" % rid, {})
            check("R saved, back in the list", sheet(p) == "sh-form" and text(p, "#formTitle") == "Monthly subscriptions" and len(recs(d)) == 1, (sheet(p), text(p, "#formTitle"), recs(d)))
            check("R the subscription record", {k: r.get(k) for k in ("name", "amount", "currency", "day", "type", "method", "start", "end", "last")} ==
                  {"name": "Music", "amount": 21.99, "currency": "SAR", "day": today.day, "type": "subs", "method": "debit", "start": KEY, "end": None, "last": KEY}, r)
            mine = [v for v in txs(d).values() if v.get("rec") == rid]
            check("R its expense was added for today", len(mine) == 1 and {k: mine[0].get(k) for k in ("amount", "currency", "type", "note", "date", "method", "cb")} ==
                  {"amount": 21.99, "currency": "SAR", "type": "subs", "note": "Music", "date": today.isoformat(), "method": "debit", "cb": 0}, mine)
            check("R the toast names what was added", toast(p) == "Added Music, SR 21.99", toast(p))
            check("R listed with its day and how it is paid", rows(p, "#recList") == ["Music | Day %d, Bank account | SR 21.99 | (\u20ac5.47)" % today.day] and text(p, "#recCap").startswith("SR 21.99 a month."), (rows(p, "#recList"), text(p, "#recCap")))
            shot(p, "r2-subscriptions-list"); p.click("#sh-form [data-close]"); p.wait_for_timeout(600)
            check("R closing the list closes the sheet, in the Expenses tab", sheet(p) == "" and p.is_visible("#v-list"), sheet(p))
            check("R the Expenses row counts it, with what it costs a month", entry(p) == "Subscriptions | Monthly, 1 active | SR 21.99 | (\u20ac5.47)", entry(p))
            check("R its expense is listed below", p.locator("#v-list .row:not(#lRecs)", has_text="Music").count() == 1 and "Monthly" in p.locator("#v-list .row:not(#lRecs)").first.inner_text(), p.locator("#v-list .row").all_inner_texts())
            shot(p, "r2b-expenses-tab"); tab(p, "month")
            check("R the month total includes it", text(p, "#mTotal") == "SR 22", text(p, "#mTotal"))
            check("R its row says monthly", "Monthly" in rows(p, "#mLatest")[0] and "Music" in rows(p, "#mLatest")[0], rows(p, "#mLatest"))
            go(p); check("R not added twice on the next start", len([v for v in txs(docs(p)).values() if v.get("rec") == rid]) == 1 and toast(p) == "")
            # editing the expense keeps its link; deleting it does not bring it back
            p.locator("#mLatest .row").first.click(); p.wait_for_timeout(600); p.fill("#addNote", "Music plan"); p.click("#saveTx"); p.wait_for_timeout(600)
            e = [v for v in txs(docs(p)).values() if v.get("rec") == rid]
            check("R an edited expense keeps the link to its subscription", len(e) == 1 and e[0]["note"] == "Music plan" and len(txs(docs(p))) == 1, txs(docs(p)))
            p.locator("#mLatest .row").first.click(); p.wait_for_timeout(600); p.click("#delTx"); p.wait_for_timeout(150); p.click("#delTx"); p.wait_for_timeout(600)
            go(p); check("R a deleted expense does not come back", txs(docs(p)) == {}, txs(docs(p)))
            # one for later this month, one that starts next month, one in euros
            subs(p)
            if today.day < 28:
                p.click("#recAdd"); p.wait_for_timeout(600); p.fill("#rcName", "Phone plan"); p.fill("#rcAmt", "115"); p.fill("#rcDay", str(today.day + 1)); p.wait_for_timeout(100)
                tomorrow = today + datetime.timedelta(days=1)
                check("R a later day: the form gives the date, nothing is added yet", text(p, "#rcFirst") == "First expense: %d %s %d." % (tomorrow.day, tomorrow.strftime("%B"), tomorrow.year), text(p, "#rcFirst"))
                p.click("#fSave"); p.wait_for_timeout(800)
                r2 = [v for v in recs(docs(p)).values() if v["name"] == "Phone plan"]
                check("R later this month: saved, not yet added", len(r2) == 1 and r2[0]["last"] is None and txs(docs(p)) == {} and toast(p) == "Subscription saved", (r2, toast(p)))
            p.click("#recAdd"); p.wait_for_timeout(600); p.fill("#rcName", "Cloud storage"); p.fill("#rcAmt", "2.99"); p.click('#rcCur [data-v="EUR"]'); p.fill("#rcDay", "1"); p.click('#rcStart [data-v="next"]'); p.wait_for_timeout(150)
            nxt = (today.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
            check("R next month: the form gives the date", text(p, "#rcFirst") == "First expense: 1 %s %d." % (nxt.strftime("%B"), nxt.year), text(p, "#rcFirst"))
            p.click("#fSave"); p.wait_for_timeout(800)
            r3 = [v for v in recs(docs(p)).values() if v["name"] == "Cloud storage"]
            check("R next month: saved in euros with its start", len(r3) == 1 and r3[0]["currency"] == "EUR" and r3[0]["start"] == nxt.strftime("%Y-%m") and r3[0]["last"] is None and txs(docs(p)) == {}, r3)
            check("R the list says from when", any("from %s %d" % (nxt.strftime("%B"), nxt.year) in x and "\u20ac2.99" in x for x in rows(p, "#recList")), rows(p, "#recList"))
            check("R the monthly total counts only what runs this month", text(p, "#recCap").startswith("SR %s a month." % ("136.99" if today.day < 28 else "21.99")), text(p, "#recCap"))
            # change one: the amount of what is still to come
            p.locator("#recList .row", has_text="Music").click(); p.wait_for_timeout(600)
            check("R the edit form shows the subscription", p.input_value("#rcName") == "Music" and p.input_value("#rcAmt") == "21.99" and "Running since %s %d" % (MON, today.year) in text(p, "#rcInfo") and p.locator("#rcStart").count() == 0, text(p, "#formBody")[:200])
            p.fill("#rcAmt", "24.99"); p.click("#fSave"); p.wait_for_timeout(800)
            r = docs(p)["recurring/%s" % rid]
            check("R changed: the new amount, the same history", r["amount"] == 24.99 and r["last"] == KEY and r["start"] == KEY and toast(p) == "Saved changes", (r, toast(p)))
            # the X of a subscription's form leads back to the list
            p.locator("#recList .row", has_text="Music").click(); p.wait_for_timeout(600); p.click("#sh-form [data-close]"); p.wait_for_timeout(600)
            check("R closing a subscription's form returns to the list", sheet(p) == "sh-form" and text(p, "#formTitle") == "Monthly subscriptions" and p.locator("#recList").count() == 1, (sheet(p), text(p, "#formTitle")))
            # stop it after this month
            p.locator("#recList .row", has_text="Music").click(); p.wait_for_timeout(600); p.locator("#sh-form .btn.danger", has_text="Stop after").click(); p.wait_for_timeout(150); p.locator("#sh-form .btn.danger", has_text="Tap again").click(); p.wait_for_timeout(800)
            r = docs(p)["recurring/%s" % rid]
            check("R stopped: ends with this month", toast(p) == "Stops after %s" % MON and r["end"] == KEY and any("Music" in x and "until %s %d" % (MON, today.year) in x for x in rows(p, "#recList")), (r, rows(p, "#recList")))
            p.locator("#recList .row", has_text="Music").click(); p.wait_for_timeout(600)
            check("R a stopped one offers only to be deleted", p.locator("#sh-form .btn.danger").count() == 1 and "Delete" in p.locator("#sh-form .btn.danger").inner_text(), p.locator("#sh-form .btn.danger").all_inner_texts())
            confirm(p)
            check("R deleted: gone from the list and the records", "recurring/%s" % rid not in docs(p) and not any("Music" in x for x in rows(p, "#recList")) and toast(p) == "Subscription deleted. Its expenses stay.", (rows(p, "#recList"), toast(p)))
            close(p)
            want_n = 1 if today.day < 28 else 0   # Phone plan runs this month; Cloud storage starts next month
            check("R the Expenses row counts only what runs this month", entry(p) == ("Subscriptions | Monthly, 1 active | SR 115 | (\u20ac28.61)" if want_n else "Subscriptions | None active this month"), entry(p))
            c.close()

            # the months that follow, with the phone's date moved forward
            def at(browser, when):
                c, p = ctx(browser, gh=False); p.clock.set_fixed_time(when); return c, p
            c, p = at(browser, datetime.datetime(2027, 1, 20, 9, 0))
            plant(p, {"meta/settings": {"rate": 4.0, "rateDate": "2027-01-01"}, "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1},
                      "methods/debit": {"kind": "debit", "name": "Bank account", "currency": "SAR", "createdAt": 2},
                      "methods/card": {"kind": "credit", "name": "Credit card", "currency": "SAR", "cbBase": 2.5, "cbHigh": 5, "cbTypes": ["groceries"], "startBalance": 0, "startDate": "2026-09-01", "createdAt": 3},
                      "recurring/a": {"name": "Music", "amount": 20, "currency": "SAR", "day": 5, "type": "subs", "method": "card", "start": "2026-10", "end": None, "last": None, "createdAt": 4},
                      "recurring/b": {"name": "Gym", "amount": 300, "currency": "SAR", "day": 31, "type": "health", "method": "debit", "start": "2026-11", "end": None, "last": "2026-11", "createdAt": 5},
                      "recurring/c": {"name": "Ended", "amount": 50, "currency": "SAR", "day": 1, "type": "subs", "method": "gone", "start": "2026-10", "end": "2026-11", "last": None, "createdAt": 6},
                      "recurring/d": {"name": "Cloud", "amount": 3, "currency": "EUR", "day": 25, "type": "subs", "method": "card", "start": "2026-12", "end": None, "last": "2026-12", "createdAt": 7}})
            go(p); d = docs(p)
            by = lambda rid: sorted((v["date"], v["amount"], v.get("method"), v.get("cb")) for v in txs(d).values() if v.get("rec") == rid)
            check("R catch-up: every month missed, on its day, with the card's cashback", by("a") == [("2026-10-05", 20, "card", 2.5), ("2026-11-05", 20, "card", 2.5), ("2026-12-05", 20, "card", 2.5), ("2027-01-05", 20, "card", 2.5)], by("a"))
            check("R day 31 falls on the last day of December, and January is not due yet", by("b") == [("2026-12-31", 300, "debit", 0)], by("b"))
            check("R an ended one adds only its months, without the removed payment method", by("c") == [("2026-10-01", 50, None, None), ("2026-11-01", 50, None, None)], by("c"))
            check("R one whose day has not come adds nothing", by("d") == [], by("d"))
            check("R each remembers the last month added", [d["recurring/" + k]["last"] for k in "abcd"] == ["2027-01", "2026-12", "2026-11", "2026-12"], [d["recurring/" + k]["last"] for k in "abcd"])
            check("R the toast counts them", toast(p) == "Added 7 subscription expenses", toast(p))
            check("R expenses of last year are filed under last year", sum(1 for k in txs(d) if k.startswith("tx2026/")) == 6 and sum(1 for k in txs(d) if k.startswith("tx2027/")) == 1, sorted(txs(d)))
            tab(p, "wallet")
            # four months of SR 20, less 2.5% cashback (SR 0.50 each), which the bank credits onto the card: 80 - 2 = 78
            check("R the credit card owes what was charged to it, less its cashback", "SR 78 owed" in (label(p, "Credit card") or ""), label(p, "Credit card"))
            c.close()
            c, p = at(browser, datetime.datetime(2027, 1, 20, 9, 0))
            c.add_init_script("addEventListener('load', () => { for (let i = 0; i < 60; i++) setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), i * 4); });")
            plant(p, {"meta/settings": {"rate": 4.0, "rateDate": "2027-01-01"}, "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1}, "methods/debit": {"kind": "debit", "name": "Bank account", "currency": "SAR", "createdAt": 2},
                      "recurring/a": {"name": "Music", "amount": 20, "currency": "SAR", "day": 5, "type": "subs", "method": "debit", "start": "2026-11", "end": None, "last": None, "createdAt": 4}})
            go(p); p.wait_for_timeout(600)
            check("R returning to the app while it starts adds nothing twice", sorted(v["date"] for v in txs(docs(p)).values()) == ["2026-11-05", "2026-12-05", "2027-01-05"], sorted(v["date"] for v in txs(docs(p)).values()))
            c.close()
            c, p = at(browser, datetime.datetime(2027, 2, 28, 22, 0))
            plant(p, {"meta/settings": {"rate": 4.0, "rateDate": "2027-01-01"}, "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1}, "methods/debit": {"kind": "debit", "name": "Bank account", "currency": "SAR", "createdAt": 2},
                      "recurring/b": {"name": "Gym", "amount": 300, "currency": "SAR", "day": 31, "type": "health", "method": "debit", "start": "2026-11", "end": None, "last": "2027-01", "createdAt": 5}})
            go(p); d = docs(p)
            check("R day 31 in February is the 28th", sorted(v["date"] for v in txs(d).values()) == ["2027-02-28"] and d["recurring/b"]["last"] == "2027-02", sorted(v["date"] for v in txs(d).values()))
            subs(p); p.click("#recAdd"); p.wait_for_timeout(600); p.fill("#rcDay", "31"); p.wait_for_timeout(100)
            check("R the form shows the short month's date", text(p, "#rcFirst") == "First expense: 28 February 2027. It is added as soon as you save.", text(p, "#rcFirst"))
            c.close()

            # backup file and narrow phone
            c, p = ctx(browser, gh=False); go(p); subs(p)
            p.click("#recAdd"); p.wait_for_timeout(600); p.fill("#rcName", "Music"); p.fill("#rcAmt", "21.99"); p.click("#fSave"); p.wait_for_timeout(900)
            before = docs(p); close(p); settings(p)
            with p.expect_download() as dl: p.click("#backupBtn")
            path = dl.value.path(); out = json.load(open(path))
            check("R the backup file carries subscriptions", any(k.startswith("recurring/") for k in out["docs"]) and out["docs"] == before, sorted(out["docs"]))
            p.wait_for_timeout(400); subs(p); p.locator("#recList .row").first.click(); p.wait_for_timeout(600)
            p.locator("#sh-form .btn.danger", has_text="Delete").click(); p.wait_for_timeout(150); p.locator("#sh-form .btn.danger", has_text="Tap again").click(); p.wait_for_timeout(900)
            check("R deleted: the list is empty again", sheet(p) == "sh-form" and p.locator("#recList").count() == 0, rows(p, "#recList"))
            close(p); check("R the Expenses row says none again", entry(p) == "Subscriptions | None yet", entry(p))
            settings(p); p.set_input_files("#restoreFile", path); p.wait_for_timeout(300); p.click("#restoreYes"); p.wait_for_timeout(700)
            check("R restoring the file brings them back", docs(p) == before, sorted(docs(p)))
            close(p); check("R the Expenses row follows the restored records", entry(p) == "Subscriptions | Monthly, 1 active | SR 21.99 | (\u20ac5.47)", entry(p))
            c.close()
            c, p = ctx(browser, gh=False, w=360, hgt=640); go(p, URL + "?demo"); tab(p, "list")
            fit = p.evaluate("""() => { const r = document.querySelector('#lRecs'), m = document.querySelector('#main'); return { side: m.scrollWidth - m.clientWidth, cut: [...r.querySelectorAll('.t1, .t2, .amt')].filter(e => e.scrollWidth > e.clientWidth + 0.5).map(e => e.textContent), right: Math.round(r.getBoundingClientRect().right), w: innerWidth }; }""")
            check("R the Expenses row fits a narrow phone", fit["side"] <= 1 and fit["cut"] == [] and fit["right"] <= fit["w"], fit)
            check("R preview: the Expenses row shows the demo subscriptions", entry(p).startswith("Subscriptions | Monthly, 3 active | SR "), entry(p))
            shot(p, "r3a-expenses-narrow")
            subs(p)
            check("R preview lists three demo subscriptions with their total", len(rows(p, "#recList")) == 3 and " a month." in text(p, "#recCap") and all(n in " ".join(rows(p, "#recList")) for n in ("Music", "Phone plan", "Cloud storage")), rows(p, "#recList"))
            check("R preview starts without adding anything", toast(p) == "")
            fit = p.evaluate("""() => { const b = document.querySelector('#sh-form .shbody'); return { side: b.scrollWidth - b.clientWidth, cut: [...document.querySelectorAll('#recList .t1')].filter(e => e.scrollWidth > e.clientWidth).map(e => e.textContent) }; }""")
            check("R the list fits a narrow phone", fit["side"] <= 1 and fit["cut"] == [], fit)
            shot(p, "r3b-list-narrow")
            p.click("#recAdd"); p.wait_for_timeout(600)
            fit = p.evaluate("""() => { const b = document.querySelector('#sh-form .shbody'); return { side: b.scrollWidth - b.clientWidth, small: [...b.querySelectorAll('input')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id), top: Math.round(document.querySelector('#sh-form').getBoundingClientRect().top) }; }""")
            check("R the form fits a narrow phone", fit["side"] <= 1 and fit["small"] == [] and fit["top"] >= 0, fit)
            shot(p, "r3-form-narrow")
            p.fill("#rcName", "Podcast"); p.fill("#rcAmt", "12"); p.click("#fSave"); p.wait_for_timeout(900)
            check("R preview adds one in memory", len(rows(p, "#recList")) == 4 and toast(p) == "Added Podcast, SR 12", (rows(p, "#recList"), toast(p)))
            close(p); tab(p, "list")
            if today.day < 28: p.click("#prevM"); p.wait_for_timeout(500)   # early in a month not all of them have come yet
            check("R preview: demo expenses of a subscription say monthly", p.locator("#v-list .row:not(#lRecs)", has_text="Monthly").count() >= 3, p.locator("#v-list .row:not(#lRecs)", has_text="Monthly").count())
            check("R preview: the Expenses row now counts four", entry(p).startswith("Subscriptions | Monthly, 4 active | SR "), entry(p))
            go(p, URL + "?demo"); subs(p); check("R preview resets on reload", len(rows(p, "#recList")) == 3)
            c.close()

        if want("S"):
            # ---- S. restore points on the phone
            c, p = ctx(browser, gh=False); go(p); settings(p)
            check("S a first start has nothing to keep", p.is_visible("#snapNone") and points(p) == [] and "Kept on this phone before each update" in text(p, "#snapCap"), text(p, "#snapBox"))
            check("S the version is remembered", lsget(p, "ver") == VERSION, lsget(p, "ver"))
            close(p); add(p, "45", "Groceries"); add(p, "30", "Transport", method="Cash")
            first = docs(p)
            go(p); pts = points(p)
            check("S the next start of a day keeps a point", len(pts) == 1 and pts[0]["reason"] == "Start of the day" and pts[0]["docs"] == first and pts[0]["count"] == len(first) and pts[0]["version"] == VERSION and pts[0]["day"] == today.isoformat(), [(x["reason"], x["count"]) for x in pts])
            go(p); check("S one a day, not one a start", len(points(p)) == 1)
            settings(p)
            check("S listed with its time and size", len(rows(p, "#snapList")) == 1 and "Start of the day" in rows(p, "#snapList")[0] and ("%d | records" % len(first)) in rows(p, "#snapList")[0] and rows(p, "#snapList")[0].startswith("Today "), rows(p, "#snapList"))
            close(p); add(p, "99", "Leisure")
            # removing an account keeps a point first
            tab(p, "wallet"); named(p, "Cash"); p.click("#wEdit"); p.wait_for_timeout(600); confirm(p)
            pts = points(p); mid = [x for x in pts if x["reason"] == "Before removing Cash"]
            check("S removing an account keeps a point first", len(mid) == 1 and "methods/cash" in mid[0]["docs"] and "methods/cash" not in docs(p) and len(txs(mid[0]["docs"])) == 3, [x["reason"] for x in pts])
            # restoring a file keeps a point first
            tab(p, "month"); settings(p); now = docs(p)
            p.set_input_files("#restoreFile", os.path.join(MADE, "backup-v2.json")); p.wait_for_timeout(300); p.click("#restoreYes"); p.wait_for_timeout(700)
            pts = points(p); pre = [x for x in pts if x["reason"] == "Before restoring a backup file"]
            check("S restoring a file keeps a point first", len(pre) == 1 and pre[0]["docs"] == now and docs(p) != now, [x["reason"] for x in pts])
            # going back to a point
            settings(p); listed = rows(p, "#snapList")
            check("S newest first", ["Before restoring a backup file" in listed[0], "Before removing Cash" in listed[1], "Start of the day" in listed[2]] == [True, True, True], listed)
            shot(p, "s1-restore-points")
            p.locator("#snapList .row", has_text="Before removing Cash").click(); p.wait_for_timeout(600)
            check("S a point says what it holds", all(x in text(p, "#formBody") for x in ("Before removing Cash", "%d records" % len(mid[0]["docs"]), "FinTrack " + VERSION, "kept as a restore point first")), text(p, "#formBody"))
            shot(p, "s2-one-point")
            p.click("#sh-form .btn.danger"); p.wait_for_timeout(200)
            check("S going back needs a second tap", docs(p) != mid[0]["docs"] and "Tap again" in p.locator("#sh-form .btn.danger").inner_text())
            p.click("#sh-form .btn.danger"); p.wait_for_timeout(900)
            pts = points(p)
            check("S went back: the records are those of the point", docs(p) == mid[0]["docs"] and toast(p) == "Records put back" and sheet(p) == "", (toast(p), sheet(p)))
            check("S and what was there is kept as a point too", [x["reason"] for x in pts][-1] == "Before going back to an earlier point" and len(pts) == 4, [x["reason"] for x in pts])
            check("S the month shows them again", text(p, "#mTotal") == "SR 174", text(p, "#mTotal"))
            check("S a point holds records only", all(all(k.split("/")[0] in ("meta", "methods", "debts", "debtlog", "moves", "recurring") or k.startswith("tx") for k in x["docs"]) and set(x.keys()) == {"id", "at", "day", "kind", "reason", "version", "count", "docs"} for x in pts))
            c.close()

            # an update: the point is taken before the new version writes anything
            seed = {k: v for k, v in json.load(open(os.path.join(HERE, "fixtures", "backup-in.json")))["docs"].items() if not k.startswith("junk/") and "bad id" not in k}
            c, p = ctx(browser, gh=False); plant(p, seed); go(p)
            pts = points(p); d = docs(p)
            check("S records of the first version: a point before anything is added", len(pts) == 1 and pts[0]["reason"] == "Before the update to " + VERSION and pts[0]["docs"] == seed and pts[0]["kind"] == "update", [(x["reason"], len(x["docs"])) for x in pts])
            check("S and then the new version adds what it needs", set(d) == set(seed) | {"methods/cash", "methods/debit"}, len(d))
            go(p); check("S no second update point on the next start", [x["kind"] for x in points(p)] == ["update"], [x["kind"] for x in points(p)])
            p.evaluate("localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-01z'))"); go(p)
            pts = points(p)
            check("S a later update keeps one again", [x["kind"] for x in pts] == ["update", "update"] and pts[1]["docs"] == d and lsget(p, "ver") == VERSION, [x["kind"] for x in pts])
            # only the last 14 stay
            p.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onsuccess = () => { const t = r.result.transaction('points', 'readwrite'), s = t.objectStore('points'); s.clear();
                for (let i = 0; i < 20; i++) s.put({ id: String(1000 + i).padStart(15, '0') + 'aaaa', at: 1000 + i, day: '2026-11-' + String(i + 1).padStart(2, '0'), kind: 'day', reason: 'Start of the day', version: 'old', count: 1, docs: { 'meta/settings': { rate: 4 } } });
                t.oncomplete = () => { r.result.close(); res(true); }; }; })""")
            go(p); pts = points(p)
            check("S only the last 14 stay", len(pts) == 14 and pts[-1]["day"] == today.isoformat() and pts[0]["day"] == "2026-11-08", [x["day"] for x in pts])
            settings(p); check("S the list shows all 14", len(rows(p, "#snapList")) == 14)
            check("S a point of an earlier day is dated, with a capital and its year", all(x.startswith("Thu 1 Jan 1970 ") for x in rows(p, "#snapList")[1:]) and rows(p, "#snapList")[0].startswith("Today "), rows(p, "#snapList")[:2])
            p.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onsuccess = () => { const t = r.result.transaction('points', 'readwrite'), s = t.objectStore('points'); s.clear();
                for (let i = 0; i < 5; i++) s.put({ id: String(500 + i).padStart(15, '0') + 'uaaaa', at: 500 + i, day: '2026-10-0' + (i + 1), kind: 'update', reason: 'Before the update to v' + i, version: 'old', count: 1, docs: { 'meta/settings': { rate: 4 } } });
                for (let i = 0; i < 20; i++) s.put({ id: String(1000 + i).padStart(15, '0') + 'paaaa', at: 1000 + i, day: '2026-11-' + String(i + 1).padStart(2, '0'), kind: 'day', reason: 'Start of the day', version: 'old', count: 1, docs: { 'meta/settings': { rate: 4 } } });
                t.oncomplete = () => { r.result.close(); res(true); }; }; })""")
            go(p); pts = points(p)
            check("S points from before an update outlive the daily ones: the last 3 stay", [x["reason"] for x in pts if x["kind"] == "update"] == ["Before the update to v2", "Before the update to v3", "Before the update to v4"] and len([x for x in pts if x["kind"] != "update"]) == 14, [x["reason"] for x in pts])
            settings(p); check("S the caption says so", "The last 14 stay, and the last 3 from before an update." in text(p, "#snapCap"), text(p, "#snapCap"))
            dbs = p.evaluate("indexedDB.databases().then((l) => l.map((x) => x.name + ':' + x.version).sort())")
            check("S the points have a database of their own; the records' database is untouched", dbs == ["fintrack-points:1", "fintrack:1"], dbs)
            c.close()
            c, p = ctx(browser, gh=False); go(p, URL + "?demo"); settings(p)
            check("S preview keeps its point in memory", len(rows(p, "#snapList")) == 1 and "Start of the day" in rows(p, "#snapList")[0], rows(p, "#snapList"))
            close(p); before = text(p, "#mTotal"); add(p, "40", "Groceries"); settings(p)
            p.locator("#snapList .row").first.click(); p.wait_for_timeout(600); confirm(p)
            check("S preview: going back works in memory", text(p, "#mTotal") == before and toast(p) == "Records put back", (before, text(p, "#mTotal"), toast(p)))
            dbs = p.evaluate("indexedDB.databases().then((l) => l.map((x) => x.name))")
            check("S preview stores nothing on the device", dbs == [] and p.evaluate("Object.keys(localStorage).filter((k) => k !== 'fintrack.ghApi')") == [], (dbs, p.evaluate("Object.keys(localStorage)")))
            c.close()

        if want("T"):
            # ---- T. the copy on GitHub
            gset(reset=True)
            c, p = ctx(browser); go(p); add(p, "45", "Groceries"); settings(p)
            check("T not connected: the box explains and offers to connect", "private GitHub repository" in text(p, "#ghAbout") and p.is_visible("#ghConnect") and "stored on this device only" in text(p, "#backupCap"), text(p, "#ghBox"))
            check("T nothing is sent before a repository is connected", gstate()["log"] == [], gstate()["log"])
            p.click("#ghConnect"); p.wait_for_timeout(600)
            check("T the key field hides what is typed and is not remembered by the keyboard", p.get_attribute("#ghKey", "type") == "password" and p.get_attribute("#ghKey", "autocomplete") == "off" and p.get_attribute("#ghRepo", "autocapitalize") == "off")
            p.click("#fSave"); p.wait_for_timeout(200); check("T the repository is needed", text(p, "#fErr") == "Write the repository as name/repository.", text(p, "#fErr"))
            p.fill("#ghRepo", "tester/fintrack-data"); p.click("#fSave"); p.wait_for_timeout(200); check("T the key is needed", text(p, "#fErr") == "Paste the access key.", text(p, "#fErr"))
            check("T still nothing sent", gstate()["log"] == [])
            n_log = len(gstate()["log"]); p.fill("#ghKey", "good-key\u200f\u0645"); p.click("#fSave"); p.wait_for_timeout(300)
            check("T a key with a stray character is caught before anything is sent", text(p, "#fErr") == "That does not look like an access key. Copy it again from GitHub." and len(gstate()["log"]) == n_log, text(p, "#fErr"))
            p.fill("#ghKey", "wrong-key"); p.click("#fSave"); p.wait_for_timeout(900)
            check("T a wrong key is refused", text(p, "#fErr") == "GitHub did not accept the access key." and lsget(p, "gh") is None, text(p, "#fErr"))
            p.fill("#ghRepo", "tester/nowhere"); p.fill("#ghKey", "good-key"); p.click("#fSave"); p.wait_for_timeout(900)
            check("T an unknown repository is refused", text(p, "#fErr").startswith("GitHub finds no such repository") and lsget(p, "gh") is None, text(p, "#fErr"))
            p.fill("#ghRepo", "tester/public-repo"); p.click("#fSave"); p.wait_for_timeout(900)
            check("T a public repository is refused", text(p, "#fErr") == "That repository is public. Records are only copied to a private one." and lsget(p, "gh") is None, text(p, "#fErr"))
            check("T and nothing was written to it", list(repo("tester/public-repo")["files"]) == ["README.md"] and puts() == [], repo("tester/public-repo")["files"].keys())
            p.fill("#ghRepo", "tester/fintrack-data"); p.fill("#ghKey", "read-key"); p.click("#fSave"); p.wait_for_timeout(1500)
            check("T a key that may only read is refused, and not kept", text(p, "#fErr").startswith("The key is not allowed to do that.") and lsget(p, "gh") is None and lsget(p, "ghState") is None and list(repo()["files"]) == ["README.md"], (text(p, "#fErr"), lsget(p, "gh")))
            shot(p, "t1-connect-refused")
            check("T a refused connection leaves no notice on the month screen", not p.is_visible("#notice"), text(p, "#noticeMsg"))
            p.fill("#ghRepo", "https://github.com/tester/fintrack-data.git"); p.fill("#ghKey", " good-key "); p.click("#fSave"); p.wait_for_timeout(3200)
            check("T connected, first copy saved", toast(p) == "Connected. First copy saved." and sheet(p) == "sh-set" and lsget(p, "gh") == {"repo": "tester/fintrack-data", "token": "good-key"}, (toast(p), sheet(p), text(p, "#fErr") if p.locator("#fErr").count() else ""))
            d = docs(p); r = repo()
            check("T GitHub holds one file for the month's expenses and one for the rest", sorted(x for x in r["files"] if x.startswith("data/")) == ["data/base.json", "data/tx/%s.json" % KEY], sorted(r["files"]))
            check("T the copy reads back to exactly the records on the phone", held() == split(d), (len(remote()), len(d)))
            check("T each file is one record a line", r["files"]["data/tx/%s.json" % KEY].count("\n") == 3 and r["files"]["data/base.json"].count("\n") == len([k for k in d if not k.startswith("tx")]) + 2, r["files"]["data/base.json"])
            w = writes()
            check("T the first copy is noted as such, in parts, with the app's version", [x["message"] for x in w] == ["First copy: %s %d expenses, part 1 of 2 [FinTrack %s]" % (MON, today.year, VERSION), "First copy: accounts and settings, part 2 of 2 [FinTrack %s]" % VERSION], [x["message"] for x in w])
            log = gstate()["log"]
            check("T the browser's preflight was allowed every time", gstate()["refused"] == [] and any(x["method"] == "OPTIONS" for x in log), gstate()["refused"])
            check("T only the documented headers are asked for", sorted({h for x in log if x["method"] == "OPTIONS" for h in x["asked"]}) in (["authorization"], ["authorization", "content-type"]), sorted({h for x in log if x["method"] == "OPTIONS" for h in x["asked"]}))
            check("T the key travels in the header, never in an address", all("good-key" not in x["path"] and "token" not in x["path"].lower() for x in log) and all(x["auth"].startswith("Bearer ") for x in log if x["method"] != "OPTIONS"))
            gets = [x["path"] for x in log if x["method"] == "GET"]
            check("T every read has an address of its own, so no stale answer is used", len(set(gets)) == len(gets) and all("_=" in x for x in gets), gets[:4])
            sent = sorted({h for x in log if x["method"] != "OPTIONS" for h in x["headers"]})
            check("T requests carry the key, the kind of answer and the type of the body, and no caching headers", "authorization" in sent and "accept" in sent and "content-type" in sent and "cache-control" not in sent and "pragma" not in sent and "referer" not in sent, sent)
            check("T the box shows the repository and that it is up to date", text(p, "#ghRepoName") == "tester/fintrack-data (private)" and text(p, "#ghStat").startswith("Up to date. Last copy: today ") and "apart from the copy on GitHub" in text(p, "#backupCap"), text(p, "#ghBox"))
            shot(p, "t2-connected")

            # every change is copied, as a small file
            close(p); gset(clearlog=True); n0 = len(writes())
            add(p, "30", "Transport", method="Cash")
            check("T a new expense reaches GitHub by itself", synced(p), (len(remote()), len(docs(p))))
            w = writes()[n0:]
            check("T as one version that touches only the month's file", [(x["message"], x["paths"]) for x in w] == [("%s %d expenses [FinTrack %s]" % (MON, today.year, VERSION), ["data/tx/%s.json" % KEY])], [(x["message"], x["paths"]) for x in w])
            check("T with one request", len(puts()) == 1, [x["path"] for x in puts()])
            # words in other scripts survive the trip, and the phone still recognises its own file
            p.click("#addBtn"); p.wait_for_timeout(450); keys(p, "15"); p.fill("#addNote", "\u0642\u0647\u0648\u0629 \u2615 Caf\u00e9"); p.locator("#addTypes .type", has_text="Eating out").click(); p.wait_for_timeout(500)
            check("T a note in Arabic with an emoji is copied as written", synced(p) and "\u0642\u0647\u0648\u0629 \u2615 Caf\u00e9" in repo()["files"]["data/tx/%s.json" % KEY], repo()["files"]["data/tx/%s.json" % KEY][-300:])
            p.locator("#mLatest .row", has_text="Caf\u00e9").click(); p.wait_for_timeout(600); p.click("#delTx"); p.wait_for_timeout(150); p.click("#delTx")
            check("T and the next change is written on top of it without questions", synced(p) and not lsget(p, "ghState").get("conflict"), lsget(p, "ghState"))
            # an expense moved to another month changes two files, shown as one version
            n0 = len(writes()); last = (today.replace(day=1) - datetime.timedelta(days=1))
            p.locator("#mLatest .row").first.click(); p.wait_for_timeout(600); p.fill("#addDate", last.isoformat()); p.click("#saveTx"); p.wait_for_timeout(600)
            check("T an expense moved to last month is copied", synced(p))
            w = writes()[n0:]
            check("T both months are written, as parts of one set", sorted(x["paths"][0] for x in w) == sorted(["data/tx/%s.json" % KEY, "data/tx/%s.json" % last.strftime("%Y-%m")]) and [(", part %d of 2" % (i + 1)) in x["message"] for i, x in enumerate(w)] == [True, True], [x["message"] for x in w])
            settings(p); p.click("#ghOlder"); p.wait_for_timeout(900)
            vers = rows(p, "#ghVerList")
            check("T earlier versions: newest first, a set counts once", len(vers) == 5 and "latest" in vers[0] and "part" not in " ".join(vers) and "First copy: accounts and settings" in vers[4] and vers[0].startswith("Today "), vers)
            shot(p, "t3-versions")
            snap_now = docs(p)
            # go back to the version after the second expense (before the move)
            p.locator("#ghVerList .row").nth(1).click(); p.wait_for_timeout(600)
            check("T a version says when, what changed and which app wrote it", all(x in text(p, "#formBody") for x in ("Copied", "today", "%s %d expenses" % (MON, today.year), "FinTrack " + VERSION, "becomes the newest copy on GitHub")), text(p, "#formBody"))
            n0 = len(writes()); confirm(p, wait=1500)
            d = docs(p)
            check("T went back: both expenses are in this month again", sorted(v["date"][:7] for v in txs(d).values()) == [KEY, KEY] and toast(p) == "Records put back", (sorted(v["date"] for v in txs(d).values()), toast(p)))
            check("T what was there is a restore point on the phone", [x["reason"] for x in points(p)][-1] == "Before going back to a version from GitHub" and points(p)[-1]["docs"] == snap_now, [x["reason"] for x in points(p)])
            check("T and GitHub follows, as new versions", synced(p) and all(x["message"].startswith("Went back to the copy of %d %s %d: " % (today.day, MON, today.year)) for x in writes()[n0:]) and len(writes()[n0:]) == 2, [x["message"] for x in writes()[n0:]])
            check("T the emptied month stays as a file with no records", json.loads(repo()["files"]["data/tx/%s.json" % last.strftime("%Y-%m")])["docs"] == {}, repo()["files"]["data/tx/%s.json" % last.strftime("%Y-%m")])

            # without a connection: waits, then catches up
            c.set_offline(True); add(p, "12", "Other"); p.wait_for_timeout(2200); settings(p)
            check("T offline: it says it waits", text(p, "#ghStat").startswith("Waiting for a connection. Last copy: today "), text(p, "#ghStat"))
            check("T offline: the expense is saved on the phone all the same", len(txs(docs(p))) == 3 and remote() != docs(p))
            shot(p, "t4-waiting"); close(p)
            c.set_offline(False); p.evaluate("window.dispatchEvent(new Event('online'))")
            check("T back online: it catches up by itself", synced(p), (len(remote()), len(docs(p))))
            settings(p); check("T and says so", until(lambda: text(p, "#ghStat").startswith("Up to date."), 4), text(p, "#ghStat")); close(p)

            # an answer that never arrives: the write happened, the phone did not hear about it
            n0 = len(writes()); gset(lose=1); add(p, "7", "Other"); p.wait_for_timeout(2500)
            check("T answer broken off: GitHub has the write, the phone still thinks it has to copy", len(writes()) == n0 + 1 and held() == split(docs(p)) and lsget(p, "ghState")["err"] == "offline", (len(writes()) - n0, lsget(p, "ghState")["err"]))
            settings(p); check("T it says it waits, not that anything is wrong", text(p, "#ghStat").startswith("Waiting for a connection."), text(p, "#ghStat"))
            p.click("#ghNow"); p.wait_for_timeout(1500)
            st = lsget(p, "ghState")
            check("T answer broken off: the next try recognises its own write", not st.get("conflict") and st["err"] is None and len(writes()) == n0 + 1 and toast(p) == "Copied to GitHub" and st["tried"] == {}, (st.get("conflict"), st["err"], len(writes()) - n0, toast(p)))
            close(p)
            n0 = len(writes()); gset(lose=1); add(p, "8", "Other"); p.wait_for_timeout(2500); add(p, "9", "Other")
            check("T answer broken off, then another change: written on top of its own write", synced(p) and not lsget(p, "ghState").get("conflict") and len(writes()) == n0 + 2, (len(writes()) - n0, lsget(p, "ghState").get("conflict")))
            n0 = len(writes()); gset(drop=1); add(p, "10", "Other"); p.wait_for_timeout(2500); settings(p); p.click("#ghNow"); p.wait_for_timeout(1500); close(p)
            check("T line dead before any answer: one write, no question", held() == split(docs(p)) and not lsget(p, "ghState").get("conflict") and len(writes()) == n0 + 1 and lsget(p, "ghState")["err"] is None, (len(writes()) - n0, lsget(p, "ghState")))

            # the copy changed somewhere else: nothing is overwritten, the owner chooses
            other = {"tx%d/zz" % today.year: {"amount": 500, "currency": "SAR", "type": "other", "note": "From elsewhere", "date": today.isoformat(), "rate": 4.02, "createdAt": 5}}
            gset(touch={"repo": "tester/fintrack-data", "path": "data/tx/%s.json" % KEY, "text": '{"app":"FinTrack","format":1,"docs":{\n' + ",\n".join(json.dumps(k) + ":" + json.dumps(v) for k, v in other.items()) + "\n}}\n"})
            theirs = remote(); mine = None
            n0 = len(writes()); add(p, "11", "Other"); p.wait_for_timeout(2600); mine = docs(p)
            check("T changed elsewhere: nothing is overwritten", len(writes()) == n0 and remote() == theirs and lsget(p, "ghState")["conflict"] is True, (len(writes()) - n0, lsget(p, "ghState").get("conflict")))
            check("T the month screen says so and offers to choose", p.is_visible("#notice") and text(p, "#noticeMsg") == "The copy on GitHub was changed somewhere else. Choose which records to keep." and text(p, "#noticeBtn") == "Choose", text(p, "#noticeMsg"))
            shot(p, "t5-conflict-notice")
            add(p, "13", "Other"); p.wait_for_timeout(2200); mine = docs(p)
            check("T while it waits for the choice nothing is written", len(writes()) == n0)
            p.click("#noticeBtn"); p.wait_for_timeout(1500)
            check("T the choice shows both sets", sheet(p) == "sh-form" and text(p, "#ghTheirs").startswith("1 expense, last changed today ") and text(p, "#ghMine") == "%d expenses" % len(txs(mine)) and "primary" in p.get_attribute("#ghUseMine", "class") and "primary" not in p.get_attribute("#ghUseTheirs", "class"), text(p, "#formBody"))
            shot(p, "t6-two-sets")
            p.click("#ghUseMine"); p.wait_for_timeout(1800)
            check("T keep this phone's: GitHub now holds them", remote() == mine and docs(p) == mine and not lsget(p, "ghState").get("conflict") and toast(p) == "This phone's records are now the copy" and not p.is_visible("#notice"), (len(remote()), len(mine), toast(p)))
            check("T noted as a replacement", writes()[-1]["message"].startswith("Records from this phone replace the copy: "), writes()[-1]["message"])
            close(p)
            gset(touch={"repo": "tester/fintrack-data", "path": "data/tx/%s.json" % KEY, "text": '{"app":"FinTrack","format":1,"docs":{\n' + ",\n".join(json.dumps(k) + ":" + json.dumps(v) for k, v in other.items()) + "\n}}\n"})
            theirs = remote(); add(p, "14", "Other"); p.wait_for_timeout(2600); mine = docs(p); npts = len(points(p))
            settings(p)
            check("T settings say it too, with a button to choose", text(p, "#ghStat").startswith("The copy on GitHub was changed somewhere else.") and p.is_visible("#ghChoose") and p.is_disabled("#ghNow"), text(p, "#ghBox"))
            p.click("#ghChoose"); p.wait_for_timeout(1500); p.click("#ghUseTheirs"); p.wait_for_timeout(1500)
            check("T load GitHub's: the phone now holds them", docs(p) == theirs and remote() == theirs and toast(p) == "Loaded the records from GitHub" and not lsget(p, "ghState").get("conflict"), (len(docs(p)), len(theirs), toast(p)))
            check("T and the phone's own are kept as a restore point", len(points(p)) == npts + 1 and points(p)[-1]["reason"] == "Before loading the copy from GitHub" and points(p)[-1]["docs"] == mine)
            close(p); check("T the month shows the loaded records", text(p, "#mTotal") == "SR 500", text(p, "#mTotal"))

            # the key stops working
            gset(mode="auth"); add(p, "21", "Other"); p.wait_for_timeout(2500)
            check("T key refused: the month screen says so", p.is_visible("#notice") and text(p, "#noticeMsg").startswith("GitHub no longer accepts the access key, so your records are not being copied. Last copy: today ") and text(p, "#noticeBtn") == "Fix", text(p, "#noticeMsg"))
            shot(p, "t7-key-notice")
            p.click("#noticeBtn"); p.wait_for_timeout(700)
            check("T fix opens settings with a button for a new key", sheet(p) == "sh-set" and p.is_visible("#ghRekey") and "no longer accepts the access key" in text(p, "#ghStat"), text(p, "#ghBox"))
            p.click("#ghRekey"); p.wait_for_timeout(600)
            check("T the form keeps the repository and asks only for the key", p.input_value("#ghRepo") == "tester/fintrack-data" and p.input_value("#ghKey") == "" and text(p, "#formTitle") == "New access key" and p.get_attribute("#ghRepo", "readonly") is not None and "disconnect first" in text(p, "#formBody"))
            gset(mode="ok"); p.fill("#ghKey", "second-key"); p.click("#fSave"); p.wait_for_timeout(2500)
            check("T new key: saved, and what waited is copied without questions", toast(p) == "New key saved. The copy is up to date." and lsget(p, "gh")["token"] == "second-key" and remote() == docs(p) and sheet(p) == "sh-set", (toast(p), len(remote()), len(docs(p))))
            close(p); check("T the notice is gone", not p.is_visible("#notice"))

            # GitHub asks to slow down
            gset(mode="busy", clearlog=True); add(p, "22", "Other"); p.wait_for_timeout(4500)
            st = lsget(p, "ghState"); calls = [x for x in gstate()["log"] if x["method"] != "OPTIONS"]
            check("T asked to slow down: it waits at least a minute before the next try", st["err"] == "busy" and st["until"] - int(time.time() * 1000) > 50000 and len(calls) <= 2, (st["err"], len(calls)))
            settings(p); check("T and says so", text(p, "#ghStat").startswith("GitHub asked to slow down; it will be tried again."), text(p, "#ghStat"))
            gset(mode="ok"); p.click("#ghNow"); p.wait_for_timeout(1800)
            check("T copy now goes at once when asked by hand", remote() == docs(p) and toast(p) == "Copied to GitHub" and lsget(p, "ghState")["until"] is None, toast(p))
            close(p)
            gset(mode="busy_after"); add(p, "26", "Other"); p.wait_for_timeout(2600); st = lsget(p, "ghState"); left = st["until"] - int(time.time() * 1000)
            check("T told how long to wait: it waits that long", st["err"] == "busy" and 110000 < left < 125000, (st["err"], left))
            gset(mode="limit"); settings(p); p.click("#ghNow"); p.wait_for_timeout(1500); st = lsget(p, "ghState"); left = st["until"] - int(time.time() * 1000)
            check("T hourly allowance used up: it waits until GitHub says it starts again", st["err"] == "busy" and 580000 < left < 605000 and toast(p).startswith("Not copied. GitHub asked to slow down"), (st["err"], left, toast(p)))
            gset(mode="ok"); p.click("#ghNow"); p.wait_for_timeout(1800); check("T and then carries on", held() == split(docs(p)) and lsget(p, "ghState")["until"] is None); close(p)

            # made public later: copying stops until it is private again
            gset(private=False, repo="tester/fintrack-data"); go(p); n0 = len(writes()); add(p, "23", "Other"); p.wait_for_timeout(2600)
            check("T made public: nothing more is written", len(writes()) == n0 and lsget(p, "ghState")["err"] == "public", (len(writes()) - n0, lsget(p, "ghState")["err"]))
            check("T and the month screen says why", p.is_visible("#notice") and "That repository is public. Records are only copied to a private one." in text(p, "#noticeMsg"), text(p, "#noticeMsg"))
            gset(private=True, repo="tester/fintrack-data"); settings(p); p.click("#ghNow"); p.wait_for_timeout(1800)
            check("T private again: copying resumes", remote() == docs(p) and toast(p) == "Copied to GitHub", toast(p)); close(p)

            # changes that fail for days are raised on the month screen
            gset(mode="down"); add(p, "24", "Other"); p.wait_for_timeout(2500)
            check("T a failure is quiet at first", not p.is_visible("#notice") and lsget(p, "ghState")["err"] == "http", (text(p, "#noticeMsg"), lsget(p, "ghState")["err"]))
            p.evaluate("(() => { const s = JSON.parse(localStorage.getItem('fintrack.ghState')); s.since = Date.now() - 3 * 864e5; s.at = Date.now() - 4 * 864e5; localStorage.setItem('fintrack.ghState', JSON.stringify(s)); })()"); go(p)
            import re
            check("T after two days it is raised, with the day of the last copy", p.is_visible("#notice") and re.match(r"^Changes have not reached GitHub for more than two days\. Last copy: (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}( \d{4})? \d\d:\d\d\.$", text(p, "#noticeMsg")) is not None and text(p, "#noticeBtn") == "Copy now", text(p, "#noticeMsg"))
            gset(mode="ok"); p.click("#noticeBtn"); p.wait_for_timeout(1800)
            check("T copy now from the notice", remote() == docs(p) and not p.is_visible("#notice") and toast(p) == "Copied to GitHub", toast(p))

            # restoring a backup file while connected: GitHub follows, months that are gone are emptied
            settings(p); p.set_input_files("#restoreFile", os.path.join(MADE, "backup-v2.json")); p.wait_for_timeout(300); p.click("#restoreYes"); p.wait_for_timeout(700)
            check("T a restored file is copied in full", synced(p, secs=40), (len(remote()), len(docs(p))))
            gone = [f for f, body in repo()["files"].items() if f.startswith("data/tx/") and json.loads(body)["docs"] == {}]
            check("T months no longer on the phone are emptied on GitHub", len(gone) >= 0 and remote() == docs(p), gone)

            # nothing secret anywhere but the phone's settings
            pile = json.dumps(docs(p)) + json.dumps(points(p)) + json.dumps(repo()["files"]) + json.dumps([c["message"] for c in repo()["commits"]])
            check("T the key is in no record, no restore point, no file of the copy and no version note", "second-key" not in pile and "good-key" not in pile)
            with p.expect_download() as dl: settings(p); p.click("#backupBtn")
            check("T nor in a backup file", "second-key" not in open(dl.value.path()).read() and "token" not in open(dl.value.path()).read())
            check("T it is kept in one place", p.evaluate("Object.keys(localStorage).filter((k) => (localStorage.getItem(k) || '').includes('second-key'))") == ["fintrack.gh"])
            first_docs = docs(p); c1, p1 = c, p

            # a second phone (or this one after it was erased): it loads the copy
            c, p = ctx(browser); go(p); connect(p, key="good-key", wait=3500)
            check("T a new phone is asked, with loading as the main choice", sheet(p) == "sh-form" and text(p, "#formTitle") == "Two sets of records" and text(p, "#ghMine") == "Nothing entered yet" and text(p, "#ghTheirs").startswith("%d expenses" % len(txs(first_docs))) and "primary" in p.get_attribute("#ghUseTheirs", "class"), text(p, "#formBody") if p.locator("#formBody").count() else "")
            check("T nothing was written by connecting", lsget(p, "ghState")["conflict"] is True and remote() == first_docs)
            shot(p, "t8-new-phone")
            n0 = len(writes()); p.click("#sh-form .btn.danger"); p.wait_for_timeout(1200)
            check("T replacing the copy with an empty phone needs a second tap", len(writes()) == n0 and remote() == first_docs and "Tap again" in p.locator("#sh-form .btn.danger").inner_text() and p.locator("#ghUseMine").count() == 0, p.locator("#sh-form .btn.danger").inner_text())
            p.wait_for_timeout(4200)
            p.click("#ghUseTheirs"); p.wait_for_timeout(1800)
            check("T the new phone holds the same records", docs(p) == first_docs and remote() == first_docs and toast(p) == "Loaded the records from GitHub", (len(docs(p)), len(first_docs), toast(p)))
            close(p); n0 = len(writes()); add(p, "5", "Other")
            check("T and its changes are copied from then on", synced(p) and len(writes()) == n0 + 1, len(writes()) - n0)
            # disconnect, then connect again: the copy already matches
            settings(p); p.click("#ghOff"); p.wait_for_timeout(600)
            check("T disconnect says what stays on GitHub", "stay on GitHub as they are" in text(p, "#formBody"), text(p, "#formBody"))
            confirm(p)
            check("T disconnected: the key is forgotten", lsget(p, "gh") is None and lsget(p, "ghState") is None and p.is_visible("#ghConnect") and toast(p) == "Disconnected", (lsget(p, "gh"), toast(p)))
            close(p); gset(clearlog=True); add(p, "6", "Other"); p.wait_for_timeout(2500)
            check("T after that nothing is sent", gstate()["log"] == [], gstate()["log"])
            n0 = len(writes()); connect(p, key="good-key", wait=3500)
            check("T connecting again asks, since the phone has one more expense", sheet(p) == "sh-form" and text(p, "#formTitle") == "Two sets of records", sheet(p))
            p.click("#ghUseMine"); p.wait_for_timeout(2500)
            check("T keeping the phone's writes only the file that differs", remote() == docs(p) and len(writes()) == n0 + 1, len(writes()) - n0)
            settings(p); p.click("#ghOff"); p.wait_for_timeout(600); confirm(p); n0 = len(writes()); connect(p, key="good-key", wait=3000)
            check("T connecting when both match needs no question and writes nothing", toast(p) == "Connected. GitHub already holds these records." and sheet(p) == "sh-set" and len(writes()) == n0 and not lsget(p, "ghState").get("conflict"), (toast(p), sheet(p), len(writes()) - n0))
            c.close(); c1.close()

            # a repository with nothing in it at all (made without a README)
            gset(reset=True); c, p = ctx(browser); go(p); add(p, "45", "Groceries"); connect(p, name="tester/empty", wait=3200)
            check("T an empty repository takes the first copy", toast(p) == "Connected. First copy saved." and held("tester/empty") == split(docs(p)), (toast(p), text(p, "#fErr") if p.locator("#fErr").count() else ""))
            p.click("#ghOlder"); p.wait_for_timeout(900); check("T and lists it as a version", len(rows(p, "#ghVerList")) == 1, rows(p, "#ghVerList"))
            c.close()
            # a copy someone edited by hand into something unreadable: it can be replaced, never loaded
            gset(reset=True); c, p = ctx(browser); go(p); add(p, "45", "Groceries"); connect(p); close(p)
            gset(touch={"repo": "tester/fintrack-data", "path": "data/tx/%s.json" % KEY, "text": "not records at all"})
            add(p, "46", "Groceries"); p.wait_for_timeout(2600)
            check("T an unreadable copy is flagged like any change from elsewhere", lsget(p, "ghState")["conflict"] is True and text(p, "#noticeBtn") == "Choose", lsget(p, "ghState"))
            p.click("#noticeBtn"); p.wait_for_timeout(1500)
            check("T it says the copy cannot be read and offers only to replace it", text(p, "#formTitle") == "The copy cannot be read" and "is not a FinTrack copy" in text(p, "#ghChooseErr") and p.locator("#ghUseTheirs").count() == 0 and "Replace it with this phone's records" in p.locator("#sh-form .btn.danger").inner_text(), text(p, "#formBody"))
            confirm(p, wait=2500)
            check("T replaced: GitHub holds the phone's records again", held() == split(docs(p)) and not lsget(p, "ghState").get("conflict") and toast(p) == "This phone's records are now the copy", (toast(p), lsget(p, "ghState").get("conflict")))
            # a file too large for GitHub's usual answer is read as plain text
            first_docs = docs(p); c.close(); gset(big=120)
            c, p = ctx(browser); go(p); connect(p, wait=3500); p.click("#ghUseTheirs"); p.wait_for_timeout(1800)
            raws = [x for x in gstate()["log"] if "raw" in x.get("accept", "")]
            check("T a large file is fetched as plain text and loads the same", docs(p) == first_docs and len(raws) >= 2, (len(docs(p)), len(first_docs), len(raws)))
            c.close()

            # a long history: many small files, and one small request for each new expense
            gset(reset=True)
            big = {"meta/settings": {"rate": 4.02, "rateDate": "2026-01-01"}, "methods/cash": {"kind": "cash", "name": "Cash", "currency": "SAR", "createdAt": 1}, "methods/debit": {"kind": "debit", "name": "Bank account", "currency": "SAR", "createdAt": 2}}
            day = today - datetime.timedelta(days=400); n = 0
            while day <= today:
                for k in range(2):
                    big["tx%d/h%d" % (day.year, n)] = {"amount": 10 + (n % 90), "currency": "SAR", "type": "groceries", "note": "Shop %d" % (n % 7), "date": day.isoformat(), "rate": 4.02, "createdAt": 1000 + n, "method": "debit", "cb": 0}; n += 1
                day += datetime.timedelta(days=1)
            c, p = ctx(browser); plant(p, big); go(p); gset(clearlog=True)
            settings(p); p.click("#ghConnect"); p.wait_for_timeout(600); p.fill("#ghRepo", "tester/fintrack-data"); p.fill("#ghKey", "good-key"); p.click("#fSave"); p.wait_for_timeout(2500)
            check("T a long first copy shows that it is working", p.is_disabled("#fSave") and text(p, "#fSave") == "Copying\u2026", text(p, "#fSave") if p.locator("#fSave").count() else sheet(p))
            check("T the long first copy completes", until(lambda: sheet(p) == "sh-set", 40) and synced(p, secs=5), (sheet(p), len(remote()), len(docs(p))))
            files = [f for f in repo()["files"] if f.startswith("data/")]
            check("T one file for each month", len(files) == len({v["date"][:7] for k, v in big.items() if k.startswith("tx")}) + 1, len(files))
            close(p); gset(clearlog=True); add(p, "33", "Other"); check("T then one more expense", synced(p))
            one = puts(); total = sum(len(b) for f, b in repo()["files"].items() if f.startswith("data/"))
            check("T one new expense sends one small request, not the whole history", len(one) == 1 and one[0]["bytes"] < total / 5, (len(one), one[0]["bytes"] if one else None, total))
            check("T the preflights of the long copy were all allowed", gstate()["refused"] == [])
            settings(p); p.click("#ghOlder"); p.wait_for_timeout(1200)
            check("T the version list holds the first copy as one entry and the new expense", len(rows(p, "#ghVerList")) == 2 and "First copy: accounts and settings" in rows(p, "#ghVerList")[1], rows(p, "#ghVerList"))
            c.close()

            # many versions: the list pages
            gset(reset=True); c, p = ctx(browser); go(p); connect(p)
            close(p)
            for i in range(3): add(p, str(40 + i), "Other"); synced(p)
            settings(p); p.click("#ghOlder"); p.wait_for_timeout(1000)
            check("T a short history has no button for more", p.locator("#ghVerMore").count() == 0 and len(rows(p, "#ghVerList")) == 4, len(rows(p, "#ghVerList")))
            for i in range(60): gset(touch={"repo": "tester/fintrack-data", "path": "data/tx/2020-01.json", "text": '{"app":"FinTrack","format":1,"docs":{\n"tx2020/o":{"amount":%d,"date":"2020-01-05"}\n}}\n' % (i + 1), "message": "Outside change %d" % (i + 1)})
            p.click("#sh-form [data-close]"); p.wait_for_timeout(600); p.click("#ghOlder"); p.wait_for_timeout(1200)
            check("T a long history shows the newest 50 and offers more", len(rows(p, "#ghVerList")) == 50 and p.is_visible("#ghVerMore") and "Outside change 60" in rows(p, "#ghVerList")[0] and "latest" in rows(p, "#ghVerList")[0], (len(rows(p, "#ghVerList")), rows(p, "#ghVerList")[:1]))
            p.click("#ghVerMore"); p.wait_for_timeout(1200)
            check("T show older adds the rest, and the button goes when there is no more", len(rows(p, "#ghVerList")) == 64 and p.locator("#ghVerMore").count() == 0 and "First copy: accounts and settings" in rows(p, "#ghVerList")[-1] and sheet(p) == "sh-form", (len(rows(p, "#ghVerList")), p.locator("#ghVerMore").count()))
            c.close()

            # the preview never talks to GitHub
            gset(reset=True); c, p = ctx(browser); go(p, URL + "?demo"); settings(p)
            check("T preview: the box explains, with no button", "Not in the preview" in text(p, "#ghDemo") and p.locator("#ghConnect").count() == 0, text(p, "#ghBox"))
            close(p); add(p, "40", "Groceries"); p.wait_for_timeout(2000)
            check("T preview: nothing is sent", gstate()["log"] == [])
            c.close()
        browser.close()
finally:
    server.terminate(); mock.terminate()

print("console errors:", errors[:6])
print("%d checks run, by section: %s" % (len(ran), ", ".join("%s %d" % (k, sum(1 for r in ran if r.split(" ")[0] == k)) for k in sorted({r.split(" ")[0] for r in ran}))))
print("%d checks failed" % len(fails))
for f in fails: print("  -", f[:500])
if shots:
    ims = [Image.open(s).convert("RGB") for s in shots]; h = 800
    for n in range(0, len(ims), 6):
        part = [im.resize((im.width * h // im.height, h)) for im in ims[n:n + 6]]
        sh = Image.new("RGB", (sum(t.width for t in part) + 12 * (len(part) - 1), h), (90, 96, 104)); x = 0
        for t in part: sh.paste(t, (x, 0)); x += t.width + 12
        sh.save("%s/k-sheet%d.png" % (OUT, n // 6))
    print("sheets:", (len(ims) + 5) // 6)
sys.exit(1 if fails or errors else 0)
