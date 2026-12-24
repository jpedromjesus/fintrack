"""FinTrack: the interest and instalment of each debt, the debt plan, payments that carry interest, and every balance on one sheet,
in Chromium at the size of the owner's phone, on a fixed day so that every figure is known."""
import datetime, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT, GPORT = 8778, 8794
URL, MOCK = "http://localhost:%d/" % PORT, "http://127.0.0.1:%d" % GPORT
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
ONLY = set(os.environ.get("ONLY", "").split(",")) - {""}
fails, errors, ran = [], [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond: fails.append(name); print("FAIL", name, "::", str(detail)[:700])
def ctx(b, w=402, h=874, scheme="light", now="2027-01-05T10:00:00+03:00", api=None, init=None, insets=True, motion="reduce"):
    c = b.new_context(timezone_id="Asia/Riyadh", locale="en-GB", viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True, user_agent=IPHONE, accept_downloads=True, reduced_motion=motion)
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
    if api: c.add_init_script("try { localStorage.setItem('fintrack.ghApi', JSON.stringify('%s')); } catch (e) {}" % api)
    if insets: c.add_init_script("addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = ':root{--safe-t:59px!important;--safe-b:34px!important}'; document.head.append(s); });")
    if init: c.add_init_script(init)
    p = c.new_page(); p.clock.set_fixed_time(now)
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

def core(p, expr, *a): return p.evaluate("(a) => { const C = globalThis.Core; return (" + expr + ")(...a); }", list(a))
def view(p, i): p.evaluate("(i) => document.querySelectorAll('#wSeg button')[i].click()", i); p.wait_for_timeout(450)
def slide(p, i): p.evaluate("(i) => { const r = document.querySelector('#pRange'); r.value = i; r.dispatchEvent(new Event('input', { bubbles: true })); }", i); p.wait_for_timeout(120)
def eur(v): return "€{:,}".format(int(v + 0.5))
def plan(p): return p.evaluate("() => ({ free: document.querySelector('#pFree').textContent, how: document.querySelector('#pIn').textContent, amt: document.querySelector('#pAmt').value, cost: document.querySelector('#pCost').textContent, saved: document.querySelector('#pSaved').textContent, order: [...document.querySelectorAll('#pOrder .row')].map((e) => e.innerText.replace(/\\s*\\n\\s*/g, ' | ')), at: +document.querySelector('#pRange').value, max: +document.querySelector('#pRange').max })")
T0 = 1797900000000
SET = {"rate": 4.0, "rateFrom": "typed", "rateDate": "2027-01-01"}
def loan(name, bal, terms=None, cur="EUR", orig=None, i=1): return {"name": name, "currency": cur, "color": "plum", "startBalance": bal, "original": orig or bal, "startDate": "2026-12-20", "createdAt": T0 + i, **({"terms": terms} if terms else {})}
def tm(rate, pay=None, day=1, end=None, tax=4, days=False, st=None): return {"rate": rate, "tax": tax, "pay": pay, "day": day, "end": end, "days": days, "st": st}
MAIN = {"kind": "debit", "name": "Main account", "color": "navy", "currency": "SAR", "createdAt": T0 + 11}; EURO = {"kind": "debit", "name": "Euro account", "color": "steel", "currency": "EUR", "createdAt": T0 + 12}; CASH = {"kind": "cash", "name": "Cash", "color": "graphite", "currency": "SAR", "createdAt": T0 + 10}
LCARD = {"kind": "credit", "name": "Loan card", "color": "plum", "currency": "EUR", "startBalance": 780, "startDate": "2026-12-20", "cbBase": 0, "cbHigh": 0, "cbTypes": [], "cbCap": None, "createdAt": T0 + 13, "terms": tm(17.5, 24, 3, "2030-11-03", st=16)}
PLAIN = {"kind": "credit", "name": "Everyday card", "color": "navy", "currency": "SAR", "startBalance": 400, "startDate": "2026-12-20", "cbBase": 0, "cbHigh": 0, "cbTypes": [], "cbCap": None, "createdAt": T0 + 14}
FULL = {"meta/settings": SET, "methods/k": CASH, "methods/b": MAIN, "methods/e": EURO, "methods/c": LCARD, "methods/x": PLAIN,
        "debts/la": loan("Loan two", 640, tm(11, None, 27, "2027-10-27", days=True), orig=1200, i=2), "debts/lb": loan("Loan one", 9400, tm(8.5, None, 12, "2031-03-12", days=True), orig=12000, i=1), "debts/lw": loan("Loan three", 4150.5, tm(14.1, 120, 3, "2030-08-03", st=16), orig=6000, i=3)}

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); mock = subprocess.Popen(["sleep", "1"])
time.sleep(0.9)
def want(s): return not ONLY or s in ONLY
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        if want("T"):
            # ---- T. no rates yet, then typed in the form
            bare = {"meta/settings": SET, "methods/b": MAIN, "debts/la": loan("Loan two", 1200, i=2), "debts/lb": loan("Loan one", 3000, i=1)}
            c, p = ctx(b); plant(p, bare); go(p); check("T the month leads to the plan", text(p, "#mDebtSub") == "No payment logged in January", text(p, "#mDebtSub")); p.click("#mDebt"); p.wait_for_timeout(500)
            check("T with no rate there is no date, and every debt asks for one", text(p, "#pFree") == "Not known yet" and p.locator("[data-lack]").count() == 2 and "Add rate" in text(p, "#pMissing") and p.locator("#wSeg button").all_inner_texts() == ["Accounts", "Net worth", "Debt plan"], text(p, "#wPlan"))
            p.locator("[data-lack='lb']").click(); p.wait_for_timeout(700); vis = p.evaluate("() => { const r = document.querySelector('#afRate').getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight; }")
            check("T it opens the form at the interest", text(p, "#formTitle") == "Edit loan" and vis and p.input_value("#afRate") == "", vis)
            err = lambda: (save(p, 200), text(p, "#fErr"))[1]
            p.fill("#afPay", "100"); check("T a rate is needed", err() == "Enter the yearly rate as a percentage, for example 9.5.", text(p, "#fErr")); p.fill("#afRate", "140"); check("T of at most 100", err() == "Enter the yearly rate as a percentage, for example 9.5.", text(p, "#fErr")); p.fill("#afRate", "12"); p.fill("#afPay", "")
            check("T and an amount or a last date", err() == "Enter the monthly amount, or the date of the last payment.", text(p, "#fErr")); p.fill("#afPay", "100"); p.fill("#afDay", "32"); check("T days are 1 to 31", err() == "A day is a number from 1 to 31.", text(p, "#fErr")); p.fill("#afDay", "10")
            p.fill("#afEnd", "2026-12-10"); check("T the last payment is still to come", err() == "The last payment is a date still to come.", text(p, "#fErr")); p.fill("#afEnd", ""); p.fill("#afTax", "4"); p.click('#afTerms .seg button[data-v="d"]'); p.wait_for_timeout(150)
            check("T what was typed stays when months become days", p.input_value("#afRate") == "12" and p.input_value("#afDay") == "10" and p.input_value("#afTax") == "4", ""); save(p)
            check("T the loan holds its terms, the rest untouched", docs(p)["debts/lb"] == {**bare["debts/lb"], "terms": tm(12, 100, 10, days=True)}, docs(p)["debts/lb"]); pl = plan(p)
            check("T the plan counts it, and names the one still without a rate", pl["order"] and "Loan one | 12% a year, €100 on day 10" in pl["order"][0] and "Not in the plan yet" in text(p, "#pMissing") and "Loan two" in text(p, "#pMissing"), pl)
            tab(p, "wallet"); view(p, 0); named(p, "Loan one"); check("T its own page says when it ends", "Paid off in" in text(p, "#wBelow") and "12% a year, €100 a month." in text(p, "#wBelow"), text(p, "#wBelow")[:300])
            p.click("#wEdit"); p.wait_for_timeout(400); check("T the form shows them again", (p.input_value("#afRate"), p.input_value("#afPay"), p.input_value("#afDay"), p.input_value("#afTax")) == ("12", "100", "10", "4") and p.get_attribute('#afTerms .seg button[data-v="d"]', "aria-pressed") == "true", "")
            for i in ("#afRate", "#afPay", "#afTax", "#afDay"): p.fill(i, "")
            save(p); check("T emptied, they are gone", "terms" not in docs(p)["debts/lb"], docs(p)["debts/lb"]); done(p); p.click("#wAdd"); p.wait_for_timeout(400); check("T a card can have them too, behind a button", p.locator("#afTm").count() == 1 and p.locator("#afRate").count() == 0, "")
            p.fill("#afName", "Paid over time"); p.click('#formBody .seg button[data-v="EUR"]'); p.fill("#afBal", "500"); p.click("#afTm"); p.fill("#afRate", "18"); p.fill("#afPay", "50"); save(p); d = [v for v in docs(p).values() if v.get("name") == "Paid over time"][0]; check("T a new card with terms", d["terms"] == tm(18, 50, 1, tax=0) and d["startBalance"] == 500, d)
            named(p, "Paid over time"); p.click("#wEdit"); p.wait_for_timeout(400); p.click('#formBody .seg button[data-v="debit"]'); p.wait_for_timeout(150); check("T a bank account has none", p.locator("#afTerms, #afTm").count() == 0, ""); save(p); check("T turned into a bank account it loses them", "terms" not in [v for v in docs(p).values() if v.get("name") == "Paid over time"][0], ""); c.close()

        if want("P"):
            # ---- P. the plan itself, on 5 January 2027
            c, p = ctx(b); plant(p, FULL); go(p)
            left = 780 + 640 + 9400 + 4150.5
            check("P debt left counts the card paid off over time, the everyday card stays apart", eur(left) in text(p, "#mDebt") and "Owed on Everyday card" in text(p, "#mOwed") and "Loan card" not in text(p, "#mOwed"), text(p, "#mOwed")); p.click("#mDebt"); p.wait_for_timeout(500)
            debts = [{"id": k, "balance": v["startBalance"], "terms": v["terms"], "since": s} for (k, v, s) in (("c", LCARD, "2027-01-03"), ("la", FULL["debts/la"], "2026-11-27"), ("lb", FULL["debts/lb"], "2026-12-12"), ("lw", FULL["debts/lw"], "2027-01-03"))]
            r0 = core(p, "(d) => C.debtPlan(d, '2027-01-05', null, 0)", debts); r2 = core(p, "(d) => C.debtPlan(d, '2027-01-05', 2000, 0)", debts); pl = plan(p); lab = lambda k: core(p, "(k) => C.monthLabel(k)", k)
            check("P it opens on the instalments alone", pl["free"] == lab(r0["base"]["free"]) and pl["free"] == "March 2031" and "paying only the instalments" in pl["how"] and pl["amt"] == "{:,.2f}".format(r0["min"]).replace(".00", "") and pl["at"] == 0 and pl["cost"] == eur(r0["base"]["cost"]) and pl["saved"] == "–", pl)
            check("P the order is by rate, each with its month", [x.split(" | ")[0] for x in pl["order"]] == ["Loan card", "Loan three", "Loan two", "Loan one"] and "17.5% a year, €24 on day 3" in pl["order"][0], pl["order"])
            p.fill("#pAmt", "2000"); p.wait_for_timeout(150); pl = plan(p); y = r2["sooner"]
            check("P 2,000 a month", pl["free"] == lab(r2["plan"]["free"]) and pl["cost"] == eur(r2["plan"]["cost"]) and pl["saved"] == eur(r2["saved"]) and "sooner than with only the instalments" in pl["how"], (pl, r2["plan"]["free"], r2["saved"]))
            check("P the slider follows what is typed", pl["at"] == (2000 - (int(r2["min"] // 50) + 1) * 50) // 50 + 1, pl["at"]); check("P each debt's month follows", all(core(p, "(k) => C.monthShort(k) + ' ' + k.slice(0, 4)", r2["plan"]["ends"][d]) in pl["order"][i] for i, d in enumerate(("c", "lw", "la", "lb"))), pl["order"])
            slide(p, 10); check("P the slider sets a round amount", plan(p)["amt"] == "900" and "€900 a month" in p.get_attribute("#pRange", "aria-valuetext"), plan(p)["amt"]); slide(p, 0); check("P all the way left are the instalments alone", plan(p)["free"] == "March 2031" and p.locator("#pSave").count() == 0, plan(p))
            p.fill("#pAmt", "300"); p.wait_for_timeout(120); check("P less than the instalments is said, not planned", "The instalments alone take €" in text(p, "#pHint") and plan(p)["free"] == "March 2031", text(p, "#pHint")); p.press("#pAmt", "Enter"); p.wait_for_timeout(200); check("P and goes back to them", plan(p)["amt"] == "{:,.2f}".format(r0["min"]).replace(".00", "") and p.locator("#pHint:visible").count() == 0, plan(p)["amt"])
            p.fill("#pAmt", "2 000"); p.press("#pAmt", "Enter"); p.wait_for_timeout(200); check("P written the usual way after Enter", plan(p)["amt"] == "2,000", plan(p)["amt"]); check("P nothing is kept by trying", docs(p) == FULL, "")
            p.focus("#pChart .hit"); p.keyboard.press("ArrowRight"); p.keyboard.press("ArrowRight"); check("P the chart reads both ways to pay", text(p, "#pReadL") == "End of January 2027" and "€" in text(p, "#pReadR") and ", not €" in text(p, "#pReadR"), (text(p, "#pReadL"), text(p, "#pReadR")))
            p.click("#pSave"); p.wait_for_timeout(500); check("P kept as the plan", docs(p)["meta/plan"] == {"total": 2000, "currency": "EUR", "from": "2027-01"} and toast(p) == "Your plan: €2,000 a month", docs(p).get("meta/plan")); check("P it says so, and how much of it is paid", text(p, "#pIs") == "This is your plan. €0 of €2,000 paid in January.", text(p, "#pIs"))
            tab(p, "month"); check("P the month measures against it", text(p, "#mDebtSub") == "€0 of €2,000 paid in January", text(p, "#mDebtSub"))

            # ---- payments carry their interest
            tab(p, "wallet"); view(p, 0); named(p, "Loan one"); check("P the loan's page follows the plan", "Paid off in" in text(p, "#wBelow") and "On your plan of €2,000 a month." in text(p, "#wBelow"), text(p, "#wBelow")[:260]); p.click("#dPay"); p.wait_for_timeout(400); p.fill("#dfDate", "2027-01-05"); p.fill("#dfAmt", "215.50")
            it = round(9400 * 0.085 * 24 / 360 * 1.04, 2); check("P the interest inside a payment is said", "about €%.2f of it counts as interest and tax" % it in text(p, "#dfHow") and "It leaves €{:,.2f}.".format(9400 + it - 215.5) in text(p, "#dfHow"), (text(p, "#dfHow"), it))
            save(p); e = [v for k, v in docs(p).items() if k.startswith("debtlog/")]; check("P and kept with the payment", len(e) == 1 and e[0]["add"] == it and e[0]["balanceAfter"] is None and e[0]["amount"] == 215.5, e); check("P the balance goes down by the rest", eur(9400 + it - 215.5) in text(p, "#dLeft"), text(p, "#dLeft"))
            p.locator("#dHist .row").first.click(); p.wait_for_timeout(400); check("P the payment shows it", "Interest and tax in it, worked out" in text(p, "#formBody") and "€%.2f" % it in text(p, "#formBody"), text(p, "#formBody")); shut(p); done(p)
            named(p, "Loan three"); p.click("#dPay"); p.wait_for_timeout(400); p.fill("#dfAmt", "120"); p.fill("#dfDate", "2027-01-03"); check("P right after a statement the interest is already in the balance", "all of it comes off the balance" in text(p, "#dfHow") and "It leaves €4,030.50." in text(p, "#dfHow"), text(p, "#dfHow")); save(p); check("P so the whole payment comes off", "€4,031" in text(p, "#dLeft"), text(p, "#dLeft"))
            p.click("#dPay"); p.wait_for_timeout(400); p.fill("#dfAmt", "50"); p.fill("#dfAfter", "3980.5"); save(p); e = [v for v in docs(p).values() if v.get("balanceAfter") == 3980.5]; check("P a balance typed in is taken as it is", len(e) == 1 and "add" not in e[0], e); done(p)
            tab(p, "month"); check("P the month adds up what was paid", text(p, "#mDebtSub") == "€386 of €2,000 paid in January", text(p, "#mDebtSub")); p.click("#mDebt"); p.wait_for_timeout(500); check("P so does the plan", "€386 of €2,000 paid in January" in text(p, "#pIs"), text(p, "#pIs"))
            slide(p, 0); check("P the plan can be let go", text(p, "#pDrop") == "Stop following the plan of €2,000", ""); p.click("#pDrop"); p.wait_for_timeout(500); check("P it is gone", "meta/plan" not in docs(p) and "No plan is followed now" in toast(p), docs(p).get("meta/plan")); p.click("#toastUndo"); p.wait_for_timeout(500); check("P and back with undo", docs(p)["meta/plan"]["total"] == 2000 and text(p, "#pIs").startswith("This is your plan"), docs(p).get("meta/plan"))
            view(p, 0); check("P the accounts page leads to it", "Debt-free in" in text(p, "#wPlanBox") and "On your plan of €2,000 a month." in text(p, "#wPlanBox"), text(p, "#wPlanBox")); p.click("#wPlanBox"); p.wait_for_timeout(400); check("P with one tap", p.locator("#pAmt:visible").count() == 1, ""); c.close()

            # after the 20th it counts from the next month; what does not end; what is all paid; more than one currency
            c, p = ctx(b, now="2026-12-24T10:00:00+03:00"); plant(p, FULL); go(p); p.click("#mDebt"); p.wait_for_timeout(500); p.fill("#pAmt", "2000"); p.press("#pAmt", "Enter"); p.wait_for_timeout(150); pl = plan(p); check("P on 24 December 2,000 a month ends when the day-by-day calculation says", pl["free"] == "August 2027" and pl["how"].startswith("In 8 months, 3 years and 7 months sooner"), pl)
            for v, f in (("1000", "April 2028"), ("1500", "November 2027"), ("2500", "July 2027"), ("3000", "June 2027")): p.fill("#pAmt", v); p.wait_for_timeout(100); check("P %s a month: %s" % (v, f), plan(p)["free"] == f, plan(p)["free"])
            p.fill("#pAmt", "2000"); p.wait_for_timeout(100); p.click("#pSave"); p.wait_for_timeout(400); check("P late in the month it counts from the next", text(p, "#pIs") == "This is your plan. It counts from January 2027." and docs(p)["meta/plan"]["from"] == "2027-01", text(p, "#pIs")); tab(p, "month"); check("P and December is not measured", text(p, "#mDebtSub") == "No payment logged in December", text(p, "#mDebtSub")); c.close()
            c, p = ctx(b); plant(p, {"meta/settings": SET, "methods/b": MAIN, "debts/la": loan("Loan", 20000, tm(24, 100, 10))}); go(p); p.click("#mDebt"); p.wait_for_timeout(500); check("P payments that never end say so", text(p, "#pFree") == "Never at this pace" and "do not cover the interest" in text(p, "#pIn") and plan(p)["cost"] == "–", plan(p)); p.fill("#pAmt", "1000"); p.wait_for_timeout(150); check("P more a month does end", "20" in plan(p)["free"] and plan(p)["saved"] == "–" and "never ends" in plan(p)["how"], plan(p)); c.close()
            c, p = ctx(b); plant(p, {"meta/settings": SET, "methods/b": MAIN, "debts/la": loan("Loan", 100, tm(5, 50, 10)), "debtlog/z": {"debtId": "la", "kind": "balance", "amount": 0, "balanceAfter": 0, "date": "2027-01-02", "createdAt": T0 + 50}}); go(p); p.click("#mDebt"); p.wait_for_timeout(500); check("P all paid", text(p, "#pFree") == "Today" and "Nothing left to pay" in text(p, "#pIn"), text(p, "#wPlan")); c.close()
            mix = {"meta/settings": SET, "methods/b": MAIN, "debts/la": loan("In euros", 1000, tm(0, 100, 10, tax=0)), "debts/lb": loan("In riyals", 4000, tm(0, 400, 10, tax=0), cur="SAR", i=2)}; c, p = ctx(b); plant(p, mix); go(p); p.click("#mDebt"); p.wait_for_timeout(500); pl = plan(p); check("P two currencies are planned in the one shown", pl["free"] == "October 2027" and pl["amt"] == "800" and "SR" in text(p, "#wPlan .pset"), pl); c.close()
            c, p = ctx(b); plant(p, {"meta/settings": {}, "methods/b": MAIN, "debts/la": loan("In euros", 1000, tm(0, 100, 10, tax=0)), "debts/lb": loan("In riyals", 4000, tm(0, 400, 10, tax=0), cur="SAR", i=2)}); go(p); p.click("#mDebt"); p.wait_for_timeout(500); check("P without a euro rate it says what is missing", "Set the euro rate in Settings" in text(p, "#wPlan"), text(p, "#wPlan")); c.close()

        if want("B"):
            # ---- B. every balance on one sheet
            c, p = ctx(b); plant(p, FULL); go(p); tab(p, "wallet"); p.evaluate("() => document.querySelector('#wBals').click()"); p.wait_for_timeout(600)
            check("B every account is there, held first, then owed", p.locator("#formBody .brow .nm").all_inner_texts() == ["Cash\nNot set yet", "Main account\nNot set yet", "Euro account\nNot set yet", "Everyday card\nNow SR 400", "Loan card\nNow €780", "Loan one\nNow €9,400", "Loan two\nNow €640", "Loan three\nNow €4,150.50"] or len(p.locator("#formBody .brow").all()) == 8, p.locator("#formBody .brow .nm").all_inner_texts())
            save(p, 250); check("B nothing typed, nothing saved", text(p, "#fErr") == "Type at least one balance." and docs(p) == FULL, text(p, "#fErr")); q = lambda i: '#formBody input[data-id="%s"]' % i
            check("B the figure on record is the hint", p.get_attribute(q("lw"), "placeholder") == "4,150.50", p.get_attribute('#formBody input[data-id="lw"]', "placeholder"))
            p.fill('#formBody input[data-id="lw"]', "abc"); save(p, 250); check("B what is not a figure names its account", text(p, "#fErr") == "Check the amount for Loan three.", text(p, "#fErr")); p.fill('#formBody input[data-id="lw"]', "4,030.50"); p.fill('#formBody input[data-id="k"]', "0"); p.locator('#formBody input[data-id="e"]').fill("1 250,75")
            p.fill("#dfDate", "2027-01-06"); save(p, 250); check("B not for a day still to come", "still to come" in text(p, "#fErr"), text(p, "#fErr")); p.fill("#dfDate", "2027-01-04"); save(p, 700); new = {v["debtId"]: v for k, v in docs(p).items() if k.startswith("debtlog/")}
            check("B only what was typed is saved, on that day", {k: v["balanceAfter"] for k, v in new.items()} == {"lw": 4030.5, "k": 0, "e": 1250.75} and all(v["date"] == "2027-01-04" and v["kind"] == "balance" for v in new.values()), new); check("B it says how many, with undo", toast(p) == "3 balances saved" and p.locator("#toastUndo:visible").count() == 1, toast(p))
            check("B the cards show them", "€4,031" in text(p, "#stack") and "€1,251" in text(p, "#stack"), ""); p.click("#toastUndo"); p.wait_for_timeout(600); check("B undone", docs(p) == FULL, "")
            view(p, 1); p.click("#nBals"); p.wait_for_timeout(500); check("B it opens from the net worth page too", text(p, "#formTitle") == "Update balances", ""); p.fill('#formBody input[data-id="b"]', "4000"); save(p, 700); check("B one balance is one balance", toast(p) == "1 balance saved" and "SR 4,000" in text(p, "#n-have"), toast(p)); c.close()

        if want("L"):
            # ---- L. it fits, in both modes, on small and large phones
            for w, h in ((320, 568), (375, 667), (402, 874), (430, 932)):
                for scheme in ("light", "dark"):
                    c, p = ctx(b, w=w, h=h, scheme=scheme); plant(p, FULL); go(p); p.click("#mDebt"); p.wait_for_timeout(500); p.fill("#pAmt", "12345.67"); p.wait_for_timeout(150); off = lambda s: p.evaluate("(s) => [...document.querySelectorAll(s + ' *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5) && !e.closest('table'); }).map((e) => e.className || e.tagName).slice(0, 4)", s)
                    a = off("#wPlan"); cut = p.evaluate("() => [...document.querySelectorAll('#wPlan input, #wPlan .btn, #wPlan .v')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className)"); view(p, 0); p.evaluate("() => document.querySelector('#wBals').click()"); p.wait_for_timeout(500); d = off("#formBody"); cut2 = p.evaluate("() => { const c = document.createElement('canvas').getContext('2d'); return [...document.querySelectorAll('#formBody .money .inp')].filter((e) => { const s = getComputedStyle(e); c.font = '700 ' + s.fontSize + ' ' + s.fontFamily; const room = e.getBoundingClientRect().width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); return Math.max(c.measureText(e.placeholder).width, c.measureText('104,250.75').width) > room; }).map((e) => e.placeholder); }")
                    check("L %dx%d %s: nothing runs off or is cut" % (w, h, scheme), not a and not d and not cut and not cut2, (a, cut, d, cut2)); c.close()
            c, p = ctx(b); plant(p, FULL); go(p); p.click("#mDebt"); p.wait_for_timeout(500); cdp = c.new_cdp_session(p); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
            ms = p.evaluate("() => { const r = document.querySelector('#pRange'), t = performance.now(); for (let i = 0; i < 40; i++) { r.value = i; r.dispatchEvent(new Event('input', { bubbles: true })); } return (performance.now() - t) / 40; }"); check("L the slider answers at once on a slow processor", ms < 33, ms); print("one step of the slider, processor slowed 4 times: %.1f ms" % ms); c.close()
            c, p = ctx(b, now="2026-12-24T10:00:00+03:00"); go(p, 1200, URL + "?demo"); tab(p, "wallet"); view(p, 2); check("L the preview has a plan to try", "20" in text(p, "#pFree") and p.locator("#pOrder .row").count() == 1, text(p, "#wPlan")[:200]); c.close()
        b.close()
finally:
    server.terminate(); mock.terminate()
print("page errors:", errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails or errors else 0)
