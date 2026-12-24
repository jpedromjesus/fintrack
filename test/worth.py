"""FinTrack: the Net worth page in the Wallet, end to end in Chromium at phone size, on a Riyadh clock set to 15 March 2027.
Every balance below is worked out by hand at 4 riyals to the euro:

                    31 January          28 February         15 February         today (15 March)
  Saudi account     14,400              19,200               9,200              19,200
  Portuguese acc.   500 eur (2,000)     900 eur (3,600)     900 eur (3,600)     600 eur (2,400)
  Cash              200                 200                 200                 200
  have              16,600              23,000              13,000              21,800
  Loan              20,000 eur (80,000) 19,500 eur (78,000) 19,500 eur (78,000) 19,200 eur (76,800)
  Credit card       590                 590                 590                 970
  owe               80,590              78,590              78,590              77,770
  net               -63,990             -55,590             -65,590             -55,970
"""
import datetime, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT = 8798
URL = "http://localhost:%d/" % PORT
OUT = os.path.join(MADE, "shots")
os.makedirs(OUT, exist_ok=True)
UTC = datetime.timezone.utc
T = datetime.datetime(2027, 3, 15, 9, 0, tzinfo=UTC)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
M = "\u2212"
fails, errors, ran = [], [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:600])

SET = {"rate": 4.0, "rateDate": "2027-03-15", "rateFrom": "auto"}
def bal(who, date, amount, n): return {"debtId": who, "kind": "balance", "amount": 0, "date": date, "balanceAfter": amount, "createdAt": n}
RECORDS = {
    "meta/settings": SET,
    "methods/cash": {"kind": "cash", "name": "Cash", "color": "emerald", "currency": "SAR", "createdAt": 1},
    "methods/debit": {"kind": "debit", "name": "Saudi account", "color": "steel", "currency": "SAR", "createdAt": 2},
    "methods/pt": {"kind": "debit", "name": "Portuguese account", "color": "copper", "currency": "EUR", "createdAt": 3},
    "methods/sav": {"kind": "debit", "name": "Savings", "color": "plum", "currency": "SAR", "createdAt": 4},
    "methods/card": {"kind": "credit", "name": "Credit card", "color": "navy", "currency": "SAR", "cbBase": 2.5, "cbHigh": 5, "cbTypes": ["groceries"], "startBalance": 1000, "startDate": "2027-01-01", "createdAt": 5},
    "debts/loan": {"name": "Personal loan", "currency": "EUR", "color": "graphite", "original": 20000, "startBalance": 20000, "startDate": "2027-01-01", "createdAt": 6},
    "debtlog/k0": bal("cash", "2027-01-01", 300, 10), "debtlog/b0": bal("debit", "2027-01-01", 5000, 11), "debtlog/p0": bal("pt", "2027-02-10", 500, 12),
    "tx2027/a": {"amount": 200, "currency": "SAR", "type": "groceries", "note": "", "date": "2027-01-10", "rate": 4.0, "createdAt": 20, "method": "card", "cb": 5},
    "tx2027/b": {"amount": 100, "currency": "SAR", "type": "eatout", "note": "", "date": "2027-01-20", "rate": 4.0, "createdAt": 21, "method": "cash", "cb": 0},
    "tx2027/c": {"amount": 1000, "currency": "SAR", "type": "housing", "note": "", "date": "2027-02-05", "rate": 4.0, "createdAt": 22, "method": "debit", "cb": 0},
    "tx2027/d": {"amount": 400, "currency": "SAR", "type": "groceries", "note": "", "date": "2027-03-02", "rate": 4.0, "createdAt": 23, "method": "card", "cb": 5},
    "moves/s1": {"kind": "transfer", "from": "", "to": "debit", "amount": 10000, "currency": "SAR", "got": 10000, "gotCurrency": "SAR", "rate": 4.0, "date": "2027-01-25", "note": "Salary", "createdAt": 30},
    "moves/t1": {"kind": "transfer", "from": "debit", "to": "pt", "amount": 4200, "currency": "SAR", "got": 1000, "gotCurrency": "EUR", "rate": 4.0, "date": "2027-02-12", "note": "", "createdAt": 31},
    "moves/s2": {"kind": "transfer", "from": "", "to": "debit", "amount": 10000, "currency": "SAR", "got": 10000, "gotCurrency": "SAR", "rate": 4.0, "date": "2027-02-25", "note": "Salary", "createdAt": 32},
    "debtlog/c1": {"debtId": "card", "kind": "payment", "amount": 600, "date": "2027-01-28", "balanceAfter": None, "from": "debit", "rate": 4.0, "createdAt": 40},
    "debtlog/l1": {"debtId": "loan", "kind": "payment", "amount": 600, "date": "2027-02-15", "balanceAfter": 19500, "from": "pt", "rate": 4.0, "createdAt": 41},
    "debtlog/l2": {"debtId": "loan", "kind": "payment", "amount": 300, "date": "2027-03-10", "balanceAfter": None, "from": "pt", "rate": 4.0, "createdAt": 42},
}
PLANT = """(docs) => new Promise((res, rej) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); res(true); }; t.onerror = () => rej(t.error); }; })"""

def ctx(browser, display="SAR", scheme="light", width=393, records=RECORDS, height=852):
    c = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True,
                            user_agent=IPHONE, timezone_id="Asia/Riyadh", locale="en-GB")
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true }); try { localStorage.setItem('fintrack.display', JSON.stringify('%s')); localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-21b')); } catch (e) {}" % display)
    p = c.new_page()
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    p.clock.set_fixed_time(T)
    if records is not None: p.goto(URL + "manifest.webmanifest"); p.evaluate(PLANT, records)
    p.goto(URL, wait_until="load"); p.wait_for_timeout(900)
    return c, p
def text(p, sel): return p.inner_text(sel).strip() if p.locator(sel).count() else None
def tab(p, t): p.click('#tabs [data-tab="%s"]' % t); p.wait_for_timeout(600)
def seg(p, label): p.locator("#wSeg button", has_text=label).click(); p.wait_for_timeout(600)
def pressed(p): return p.eval_on_selector_all("#wSeg button", "els => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.textContent)")
def worth(p): tab(p, "wallet"); seg(p, "Net worth")
def sheet(p): return p.evaluate("(document.querySelector('.sheet.on') || {}).id || ''")
def lines(p, sel): return p.eval_on_selector_all(sel, """els => els.map((e) => [e.querySelector('.nm').firstChild.textContent, (e.querySelector('.nm small') || {}).textContent || null, e.querySelector('.amt').firstChild.textContent, (e.querySelector('.amt .alt') || {}).textContent || null])""")
def tbl(p): return p.eval_on_selector_all("#nTbl tbody tr", "els => els.map((e) => [...e.children].map((c) => c.textContent))")
def docs(p): return p.evaluate("""() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const t = r.result.transaction('docs'), s = t.objectStore('docs'), o = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { o[c.key] = c.value; c.continue(); } else { r.result.close(); res(o); } }; }; })""")
def shot(p, name): p.wait_for_timeout(300); p.screenshot(path="%s/n-%s.png" % (OUT, name))
# nothing wider than its box, and nothing cut short
FIT = """() => { const m = document.querySelector('#main'), w = document.querySelector('#wWorth'), cut = [...w.querySelectorAll('.hero, .sum, .amt, .lab, .nm, .read span, .read b, .btn, .hero-alt')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent.slice(0, 40)); return { side: m.scrollWidth - m.clientWidth, cut, out: [...w.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length }; }"""

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        c, p = ctx(browser)
        before = docs(p)
        tab(p, "wallet")
        check("N1 the Wallet opens on the accounts, as before", pressed(p) == ["Accounts"] and p.is_visible("#stack") and p.is_visible("#wOwed") and not p.is_visible("#wWorth"), pressed(p))
        seg(p, "Net worth")
        check("N2 Net worth takes the place of the accounts", pressed(p) == ["Net worth"] and p.is_visible("#wWorth") and not p.is_visible("#stack") and not p.is_visible("#wBelow") and text(p, "#title") == "Wallet" and p.is_visible("#wAdd"), pressed(p))
        check("N3 what he has minus what he owes, below zero, with euros in brackets", text(p, "#nNet") == M + "SR 55,970" and text(p, "#nNetAlt") == "(" + M + "\u20ac13,993)", (text(p, "#nNet"), text(p, "#nNetAlt")))
        check("N4 against the same day a month ago, so a salary does not weigh on it", text(p, "#nDelta") == "Up SR 9,620 since 15 February", text(p, "#nDelta"))
        check("N4 going up is shown as good", p.eval_on_selector("#nDelta .ic", "e => getComputedStyle(e).color === getComputedStyle(document.querySelector('#wWorth')).getPropertyValue('--good') || e.classList.contains('down')"), "")
        check("N5 it says which account is not counted", text(p, "#nCap") == "What you have minus what you owe, without Savings.", text(p, "#nCap"))
        check("N6 what he has: total, each part with its accounts, and the one without a balance", text(p, "#n-have .sum") == "SR 21,800" and lines(p, "#n-have .mrow") == [["In the bank", "Saudi account SR 19,200, Portuguese account \u20ac600", "SR 21,600", "(\u20ac5,400)"], ["Cash", None, "SR 200", "(\u20ac50)"], ["Savings", "Not counted yet", "Set balance", None]], (text(p, "#n-have .sum"), lines(p, "#n-have .mrow")))
        check("N7 what he owes: loans and cards", text(p, "#n-owe .sum") == "SR 77,770" and lines(p, "#n-owe .mrow") == [["Loans", "Personal loan", "SR 76,800", "(\u20ac19,200)"], ["Credit cards", "Credit card", "SR 970", "(\u20ac243)"]], (text(p, "#n-owe .sum"), lines(p, "#n-owe .mrow")))
        w = p.eval_on_selector_all("#wWorth .scale", "els => els.map((e) => e.firstElementChild.getBoundingClientRect().width / e.getBoundingClientRect().width)")
        check("N8 the two bars are on one scale", len(w) == 2 and abs(w[0] - 21800 / 77770) < 0.01 and abs(w[1] - 1) < 0.001, w)
        part = p.eval_on_selector_all("#n-owe .split i", "els => els.map((e) => e.getBoundingClientRect().width)")
        check("N8 a bar's parts keep their shares", len(part) == 2 and abs(part[0] / sum(part) - 76800 / 77770) < 0.02, part)
        check("N9 month by month: each month's end, then today", p.locator("#nTbl").count() == 1 and tbl(p) == [["Jan 2027", "SR 16,600", "SR 80,590", M + "SR 63,990"], ["Feb 2027", "SR 23,000", "SR 78,590", M + "SR 55,590"], ["Today", "SR 21,800", "SR 77,770", M + "SR 55,970"]], tbl(p))
        check("N10 the average change a month goes from month end to month end", (text(p, "#nReadL"), text(p, "#nReadR")) == ("Average change a month", "Up SR 8,400"), (text(p, "#nReadL"), text(p, "#nReadR")))
        check("N10 it says how the account added in February is counted", "An account added along the way counts from the start with its first balance." in text(p, "#nHow"), text(p, "#nHow"))
        bars = p.eval_on_selector_all("#nChart path.bar", "els => els.map((e) => [e.classList.contains('soft'), e.getBBox().y, e.getBBox().height])")
        axis = p.eval_on_selector("#nChart line.axis", "e => +e.getAttribute('y1')")
        check("N11 three bars hang from zero, today's pale", len(bars) == 3 and all(abs(b[1] - axis) < 0.6 for b in bars) and [b[0] for b in bars] == [False, False, True] and bars[0][2] > bars[2][2] > bars[1][2], (bars, axis))
        check("N11 the scale is marked below zero", p.eval_on_selector_all("#nChart text", "els => els.map((e) => e.textContent)")[:5] and M in "".join(p.eval_on_selector_all("#nChart text", "els => els.map((e) => e.textContent)")), p.eval_on_selector_all("#nChart text", "els => els.map((e) => e.textContent)"))
        shot(p, "worth-light")
        p.focus("#nChart [role=slider]"); p.keyboard.press("ArrowRight"); p.wait_for_timeout(200)
        check("N12 reading a bar shows that month's end", (text(p, "#nReadL"), text(p, "#nReadR")) == ("End of January 2027", M + "SR 63,990"), (text(p, "#nReadL"), text(p, "#nReadR")))
        p.keyboard.press("End"); p.keyboard.press("ArrowRight"); p.keyboard.press("ArrowRight"); p.wait_for_timeout(200)
        check("N12 the last bar reads as today", (text(p, "#nReadL"), text(p, "#nReadR")) == ("Today", M + "SR 55,970"), (text(p, "#nReadL"), text(p, "#nReadR")))
        check("N13 looking changes no record", docs(p) == before, "")

        # from a part to its account and back
        p.click("#n-loans"); p.wait_for_timeout(700)
        check("N14 the loan row opens the loan", pressed(p) == ["Accounts"] and p.is_visible("#dLeft") and text(p, "#dLeft") == "\u20ac19,200" and p.is_visible("#wDone"), (pressed(p), text(p, "#dLeft")))
        p.click("#wDone"); p.wait_for_timeout(700)
        check("N14 Done returns to all accounts", p.is_visible("#stack") and p.is_visible("#wOwed") and not p.is_visible("#wDone"), "")
        p.locator(".wcard", has_text="Saudi account").first.click(position={"x": 60, "y": 20}); p.wait_for_timeout(700)
        gap = lambda: p.evaluate("() => [document.querySelector('#wSwitch').getBoundingClientRect().height, document.querySelector('#stack').getBoundingClientRect().top - document.querySelector('#top').getBoundingClientRect().bottom, document.querySelector('#wSwitch').inert]")
        g = gap()
        check("N15 while an account is open the switch is folded away and leaves no gap", text(p, "#bBal") == "SR 19,200" and g[0] < 0.5 and g[1] < 8 and g[2] is True, (text(p, "#bBal"), g))
        act = p.evaluate("() => document.querySelector('#bMove').getBoundingClientRect().bottom < document.querySelector('#tabs').getBoundingClientRect().top")
        check("N15 its buttons stay clear of the tab bar", act is True, act)
        p.click("#wDone"); p.wait_for_timeout(700); g = gap()
        check("N15 Done brings the switch back", p.is_visible("#wOwed") and not p.is_visible("#wDone") and g[0] > 40 and g[2] is False and pressed(p) == ["Accounts"], (g, pressed(p)))
        seg(p, "Net worth"); p.click("#n-bank"); p.wait_for_timeout(700)
        check("N16 a part with several accounts opens the stack", pressed(p) == ["Accounts"] and p.is_visible("#wOwed") and not p.is_visible("#wDone"), pressed(p))
        seg(p, "Net worth"); tab(p, "month"); tab(p, "wallet")
        check("N17 the Wallet keeps the view while the app is open", pressed(p) == ["Net worth"] and p.is_visible("#nNet"), pressed(p))
        tab(p, "month"); p.click("#mDebt"); p.wait_for_timeout(700)
        check("N17 the debt on the Month screen opens the plan", pressed(p) == ["Debt plan"] and p.is_visible("#pFree"), pressed(p))
        tab(p, "month"); p.click("#mBank"); p.wait_for_timeout(700)
        check("N17 any other balance there opens the accounts", pressed(p) == ["Accounts"] and p.is_visible("#stack"), pressed(p))

        # an account without a balance is set from here
        seg(p, "Net worth"); p.click('#n-have [data-unset="sav"]'); p.wait_for_timeout(700)
        check("N18 Set balance opens that account's form", sheet(p) == "sh-form" and text(p, "#formTitle") == "Balance", (sheet(p), text(p, "#formTitle")))
        p.fill("#dfAfter", "1000"); p.click("#fSave"); p.wait_for_timeout(900)
        check("N18 the page counts it at once", sheet(p) == "" and text(p, "#nNet") == M + "SR 54,970" and text(p, "#n-have .sum") == "SR 22,800" and p.locator("[data-unset]").count() == 0 and text(p, "#nCap") == "What you have minus what you owe.", (text(p, "#nNet"), text(p, "#n-have .sum"), text(p, "#nCap")))
        check("N19 adding it did not read as getting richer", text(p, "#nDelta") == "Up SR 9,620 since 15 February" and tbl(p)[0] == ["Jan 2027", "SR 17,600", "SR 80,590", M + "SR 62,990"], (text(p, "#nDelta"), tbl(p)[0]))
        c.close()

        # in euros
        c, p = ctx(browser, display="EUR"); worth(p)
        check("N20 in euros, with riyals in brackets", text(p, "#nNet") == M + "\u20ac13,993" and text(p, "#nNetAlt") == "(" + M + "SR 55,970)" and text(p, "#n-owe .sum") == "\u20ac19,443", (text(p, "#nNet"), text(p, "#nNetAlt"), text(p, "#n-owe .sum")))
        c.close()

        # a phone where nothing has been set, which is how a first start looks
        c, p = ctx(browser, records=None, scheme="dark"); worth(p)
        check("N21 nothing set yet: it says so and lists what to set", text(p, "#nNet") == "Not known yet" and lines(p, "#n-have .mrow") == [["Cash", "Not counted yet", "Set amount", None], ["Bank account", "Not counted yet", "Set balance", None]] and lines(p, "#n-owe .mrow") == [["Loan or credit card", "None here yet", "Add", None]], (text(p, "#nNet"), lines(p, "#n-have .mrow"), lines(p, "#n-owe .mrow")))
        check("N21 no change and no chart are claimed", p.locator("#nDelta").count() == 0 and p.locator("#nChart").count() == 0 and p.locator("#nSoon").count() == 0, "")
        shot(p, "worth-first")
        p.locator('#n-have [data-unset="debit"]').click(); p.wait_for_timeout(600); p.fill("#dfAfter", "5000"); p.click("#fSave"); p.wait_for_timeout(900)
        check("N22 one balance is enough for a first figure", text(p, "#nNet") == "SR 5,000" and text(p, "#nCap") == "What you have minus what you owe, without Cash." and p.is_visible("#nSoon"), (text(p, "#nNet"), text(p, "#nCap")))
        p.click("#nAddLoan"); p.wait_for_timeout(600)
        check("N23 Add offers a loan first, in euros", sheet(p) == "sh-form" and p.eval_on_selector_all('#formBody .seg [aria-pressed="true"]', "els => els.map((e) => e.textContent)") == ["Loan", "Euros"], p.eval_on_selector_all('#formBody .seg [aria-pressed="true"]', "els => els.map((e) => e.textContent)"))
        p.fill("#afName", "Loan in Portugal"); p.fill("#afBal", "20000"); p.click("#fSave"); p.wait_for_timeout(900)
        rate = p.evaluate("() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onsuccess = () => { const q = r.result.transaction('docs').objectStore('docs').get('meta/settings'); q.onsuccess = () => { r.result.close(); res(q.result.rate); }; }; })")
        want = M + "SR " + format(int(20000 * rate - 5000 + 0.5), ",")
        check("N23 the loan turns the figure round", text(p, "#nNet") == want and p.locator("#nAddLoan").count() == 0, (text(p, "#nNet"), want))
        c.close()

        # no euro rate: the euro accounts cannot be counted, and nothing is passed off as the whole
        noRate = {k: v for k, v in RECORDS.items() if k != "meta/settings"}; noRate["meta/settings"] = {"rate": None}
        c, p = ctx(browser, records=noRate); worth(p)
        check("N24 without a euro rate it says that something is left out", p.is_visible("#nSkip") and p.locator("#nNetAlt").count() == 0 and p.locator("#nChart").count() == 0 and p.locator("#nDelta").count() == 0, text(p, "#wWorth")[:200])
        c.close()

        # all debts paid and money left: above zero
        rich = {k: v for k, v in RECORDS.items() if not k.startswith(("debts/", "debtlog/l"))}
        c, p = ctx(browser, records=rich); worth(p)
        bars = p.eval_on_selector_all("#nChart path.bar", "els => els.map((e) => e.getBBox().y + e.getBBox().height)")
        axis = p.eval_on_selector("#nChart line.axis", "e => +e.getAttribute('y1')")
        # the euro account keeps what the loan payments took from it: 1,500 eur; 16,600 - 590, 25,400 - 590, 25,400 - 970
        check("N25 above zero the bars stand on the baseline", text(p, "#nNet") == "SR 24,430" and all(abs(b - axis) < 0.6 for b in bars) and [r[3] for r in tbl(p)] == ["SR 16,010", "SR 24,810", "SR 24,430"], (text(p, "#nNet"), bars, axis, tbl(p)))
        c.close()

        # small phone, dark, both sizes of figure
        for width, scheme in ((360, "light"), (393, "dark"), (320, "light")):
            c, p = ctx(browser, width=width, scheme=scheme, height=700); worth(p)
            f = p.evaluate(FIT)
            check("N26 nothing is cut off at %d points, %s" % (width, scheme), f["side"] <= 1 and f["cut"] == [] and f["out"] == 0, f)
            p.evaluate("document.querySelector('#nChart').scrollIntoView({block: 'center'})"); shot(p, "worth-%d-%s" % (width, scheme))
            c.close()
        big = dict(RECORDS); big["debts/loan"] = dict(RECORDS["debts/loan"], original=520000, startBalance=520000); big["debtlog/l1"] = dict(RECORDS["debtlog/l1"], balanceAfter=519500)
        c, p = ctx(browser, width=360, records=big, height=700); worth(p)
        f = p.evaluate(FIT)
        check("N27 a figure in the millions still fits a small phone", text(p, "#nNet") == M + "SR 2,055,970" and f["side"] <= 1 and f["cut"] == [] and f["out"] == 0, (text(p, "#nNet"), f))
        c.close()

        # the preview's demo records
        c = browser.new_context(viewport={"width": 393, "height": 852}, device_scale_factor=2, has_touch=True, is_mobile=True, user_agent=IPHONE)
        c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
        p = c.new_page(); p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
        p.goto(URL + "?demo", wait_until="load"); p.wait_for_timeout(900); tab(p, "wallet")
        num = lambda s: int("".join(ch for ch in s if ch.isdigit())) * (-1 if s.startswith(M) else 1)
        owed = num(text(p, "#wOwed")); seg(p, "Net worth")
        have, owe, net = num(text(p, "#n-have .sum")), num(text(p, "#n-owe .sum")), num(text(p, "#nNet"))
        check("N28 demo: what is owed is the same figure as on the accounts, and the sum holds", owe == owed and abs(have - owe - net) <= 1, (owed, have, owe, net))
        check("N28 demo: several months to look at", p.locator("#nChart path.bar").count() >= 4 and p.is_visible("#nDelta"), p.locator("#nChart path.bar").count())
        c.close(); browser.close()
finally:
    server.terminate()

check("no page errors", errors == [], errors[:4])
print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:400])
sys.exit(1 if fails else 0)
