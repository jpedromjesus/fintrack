"""Look at the bracketed second currency in the preview build, and check its numbers and where it must not appear."""
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
from clock import starts_at
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT = APP, 8787
URL = "http://localhost:%d/?demo" % PORT
OUT = os.path.join(MADE, "shots", "alt")
os.makedirs(OUT, exist_ok=True)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
fails, ran, errors = [], [], []
def check(name, cond, detail=""):
    ran.append(name); print(("ok   " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)[:400]))
    if not cond: fails.append(name)
num = lambda s: float(re.sub(r"[^\d.]", "", s)) if s and re.search(r"\d", s) else None
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        def page(display, scheme="light", width=393):
            c = b.new_context(viewport={"width": width, "height": 852}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True, user_agent=IPHONE)
            c.add_init_script(starts_at(2026, 12, 28, 12))   # late in a month, so that the demo records of a whole month are there
            c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true }); try { localStorage.setItem('fintrack.display', JSON.stringify('%s')); } catch (e) {}" % display)
            p = c.new_page(); p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None); p.on("pageerror", lambda e: errors.append(str(e)))
            p.goto(URL, wait_until="load"); p.wait_for_timeout(1200); return c, p
        def tab(p, t): p.click('#tabs [data-tab="%s"]' % t); p.wait_for_timeout(700)
        def shot(p, name, full=False): p.wait_for_timeout(300); p.screenshot(path="%s/%s.png" % (OUT, name), full_page=full)
        def txt(p, sel): return p.inner_text(sel).strip() if p.locator(sel).count() else None
        def card(p, name):
            p.evaluate("(n) => { const e = [...document.querySelectorAll('#stack .wcard')].find((x) => x.querySelector('.wc-name').textContent === n); e.click(); }", name); p.wait_for_timeout(900)

        # riyals as the display currency
        c, p = page("SAR")
        sar = {"total": txt(p, "#mTotal"), "alt": txt(p, "#mTotalAlt"), "types": p.eval_on_selector_all("#mTypes .row .amt", "els => els.map((e) => e.innerText)"),
               "debt": txt(p, "#mDebtAmt"), "bank": txt(p, "#mBankAmt")}
        shot(p, "1-month-sar"); p.mouse.wheel(0, 700); shot(p, "2-month-sar-rows"); p.mouse.wheel(0, 900); shot(p, "3-month-sar-latest")
        check("hero: euros in brackets under riyals", sar["alt"] and sar["alt"].startswith("(\u20ac") and sar["alt"].endswith(")"), sar["alt"])
        check("by type rows carry the euro amount", all("\n(\u20ac" in x for x in sar["types"]), sar["types"])
        check("latest expenses carry the other currency", all(p.locator(".alt", has=None).count() > 0 for _ in [0]) and all(r.count(")") >= 1 for r in p.eval_on_selector_all("#mLatest .row .amt", "els => els.map((e) => e.innerText)")), p.eval_on_selector_all("#mLatest .row .amt", "els => els.map((e) => e.innerText)"))
        euro_row = p.eval_on_selector_all("#mLatest .row .amt", "els => els.map((e) => e.innerText)")
        check("a euro expense shows riyals in brackets", any(x.startswith("\u20ac") and "(SR " in x for x in euro_row), euro_row)
        tab(p, "list"); shot(p, "4-expenses-sar")
        check("Expenses: the total line ends with the euro amount", re.search(r"\(\u20ac[\d,.]+\)$", txt(p, "#lSum") or "") is not None, txt(p, "#lSum"))
        tab(p, "trends"); p.mouse.wheel(0, 600); shot(p, "5-trends-sar")
        check("Trends: each figure has its euro amount", p.locator("#tStats .stat-alt").count() == 3, p.locator("#tStats .stat-alt").count())
        tab(p, "wallet"); shot(p, "6-wallet-sar")
        check("Wallet: owed in total has its euro amount", (txt(p, "#wOwedAlt") or "").startswith("(\u20ac"), txt(p, "#wOwedAlt"))
        check("Wallet: every card shows the other currency", p.locator("#stack .wc-alt").count() == p.locator("#stack .wcard").count(), (p.locator("#stack .wc-alt").count(), p.locator("#stack .wcard").count()))
        names = p.eval_on_selector_all("#stack .wc-name", "els => els.map((e) => e.textContent)")
        loan = next((n for n in names if "loan" in n.lower() or "debt" in n.lower()), None)
        for n in names:
            card(p, n)
            if p.locator("#dLeft").count():
                shot(p, "7-loan-page"); p.mouse.wheel(0, 900); shot(p, "7b-loan-history")
                check("Loan page: what is left, in riyals in brackets", (txt(p, "#dSub") or "").startswith("(SR "), txt(p, "#dSub"))
                check("Loan page: payments carry no bracket", p.locator("#dHist .row .alt, #wBelow .row .alt").count() == 0 or all("Payment" not in r for r in p.eval_on_selector_all(".row:has(.alt)", "els => els.map((e) => e.innerText)")), "")
            elif p.locator("#cOwed").count():
                shot(p, "8-card-page")
                check("Card page: owed today, in euros in brackets", (txt(p, "#cOwedAlt") or "").startswith("(\u20ac"), txt(p, "#cOwedAlt"))
            elif p.locator("#bBal").count() and txt(p, "#bBal") != "Not set yet":
                shot(p, "9-bank-page"); p.mouse.wheel(0, 900); shot(p, "9b-bank-history")
                rows = p.eval_on_selector_all("#bHist .row", "els => els.map((e) => ({t: e.innerText, alt: !!e.querySelector('.alt')}))")
                check("Bank page (%s): balance with the other currency" % n, (txt(p, "#bBalAlt") or "").startswith("("), txt(p, "#bBalAlt"))
                moving = [r for r in rows if any(w in r["t"] for w in ("Transfer", "withdrawal", "Withdrawal", "Payment"))]
                check("Bank page (%s): transfers, withdrawals and payments carry no bracket" % n, moving and not any(r["alt"] for r in moving), moving[:3])
            elif p.locator("#kHand").count() and txt(p, "#kHand") != "Not set yet":
                shot(p, "10-cash-page")
                rows = p.eval_on_selector_all("#kHist .row", "els => els.map((e) => ({t: e.innerText, alt: !!e.querySelector('.alt')}))")
                moving = [r for r in rows if "ithdrawal" in r["t"] or "Transfer" in r["t"]]
                check("Cash page: withdrawals carry no bracket", not any(r["alt"] for r in moving), moving[:3])
            p.click("#wDone"); p.wait_for_timeout(700)
        tab(p, "list")
        check("Expenses tab: the subscriptions row carries the other currency", (txt(p, "#lRecs .amt") or "").count("(") == 1, txt(p, "#lRecs .amt"))
        p.click("#lRecs"); p.wait_for_timeout(700); shot(p, "11-subscriptions")
        check("Subscriptions carry the other currency", all("(" in x for x in p.eval_on_selector_all("#recList .row .amt", "els => els.map((e) => e.innerText)")), p.eval_on_selector_all("#recList .row .amt", "els => els.map((e) => e.innerText)"))
        c.close()

        # euros as the display currency: the brackets swap, and match the riyal screen
        c, p = page("EUR")
        eur = {"total": txt(p, "#mTotal"), "alt": txt(p, "#mTotalAlt"), "types": p.eval_on_selector_all("#mTypes .row .amt", "els => els.map((e) => e.innerText)")}
        shot(p, "12-month-eur"); p.mouse.wheel(0, 700); shot(p, "13-month-eur-rows")
        check("euros chosen: riyals in brackets", eur["alt"] and eur["alt"].startswith("(SR "), eur["alt"])
        check("the bracket on riyals equals the total with euros chosen", sar["alt"] == "(" + eur["total"] + ")", (sar["alt"], eur["total"]))
        check("the bracket on euros equals the total with riyals chosen", eur["alt"] == "(" + sar["total"] + ")", (eur["alt"], sar["total"]))
        pairs = list(zip(sar["types"], eur["types"]))
        check("by type, both ways agree", all(a.split("\n")[1] == "(" + b.split("\n")[0] + ")" and b.split("\n")[1] == "(" + a.split("\n")[0] + ")" for a, b in pairs), pairs[:3])
        c.close()

        # dark and a narrow phone
        c, p = page("SAR", "dark"); shot(p, "14-month-dark"); p.mouse.wheel(0, 700); shot(p, "15-month-dark-rows"); tab(p, "wallet"); shot(p, "16-wallet-dark"); c.close()
        c, p = page("SAR", "light", 360); p.mouse.wheel(0, 1500); shot(p, "17-narrow-latest")
        cut = p.evaluate("() => [...document.querySelectorAll('.row .amt, .mrow .amt')].filter((e) => e.scrollWidth > e.clientWidth + 1).length")
        check("narrow phone: no amount cut off", cut == 0, cut)
        c.close()
        b.close()
finally:
    server.terminate()
check("no errors in the page", not errors, errors[:3])
print("%d checks, %d failed" % (len(ran), len(fails)))
