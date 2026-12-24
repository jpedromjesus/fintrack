"""FinTrack: the Year view in Trends, end to end in Chromium at phone size, on a Riyadh clock set to 15 March 2027.
Records are planted across November 2026 to March 2027, every expense at 4 riyals to the euro, so every figure is known."""
import datetime, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT = os.environ.get("APP_ROOT", APP)
PORT = 8789
URL = "http://localhost:%d/" % PORT
OUT = os.path.join(MADE, "shots")
os.makedirs(OUT, exist_ok=True)
UTC = datetime.timezone.utc
T = datetime.datetime(2027, 3, 15, 9, 0, tzinfo=UTC)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
fails, errors, ran = [], [], []

def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:500])

def tx(i, date, amount, typ, cur="SAR"):
    return ("tx%s/y%02d" % (date[:4], i), {"amount": amount, "currency": cur, "type": typ, "note": "", "date": date, "rate": 4.0, "createdAt": 1000 + i})
RECORDS = dict([
    ("meta/settings", {"rate": 4.0, "rateDate": "2027-03-15", "rateFrom": "auto"}),
    tx(1, "2026-11-01", 400, "groceries"), tx(2, "2026-11-20", 200, "eatout"), tx(3, "2026-12-05", 600, "housing"), tx(4, "2026-12-18", 50, "travel", "EUR"),
    tx(5, "2027-01-03", 1000, "housing"), tx(6, "2027-01-10", 300, "groceries"),
    tx(7, "2027-02-02", 1000, "housing"), tx(8, "2027-02-14", 25, "eatout", "EUR"), tx(9, "2027-02-20", 200, "groceries"),
    tx(10, "2027-03-01", 1000, "housing"), tx(11, "2027-03-10", 152, "groceries"),
])
PLANT = """(docs) => new Promise((res, rej) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); res(true); }; t.onerror = () => rej(t.error); }; })"""

def ctx(browser, display="SAR", scheme="light", width=393, records=RECORDS):
    c = browser.new_context(viewport={"width": width, "height": 852}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True,
                            user_agent=IPHONE, timezone_id="Asia/Riyadh", locale="en-GB")
    c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true }); try { localStorage.setItem('fintrack.display', JSON.stringify('%s')); localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-21a')); } catch (e) {}" % display)
    p = c.new_page()
    p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
    p.clock.set_fixed_time(T)
    p.goto(URL + "manifest.webmanifest"); p.evaluate(PLANT, records)
    p.goto(URL, wait_until="load"); p.wait_for_timeout(900)
    return c, p
def text(p, sel): return p.inner_text(sel).strip() if p.locator(sel).count() else None
def tab(p, t): p.click('#tabs [data-tab="%s"]' % t); p.wait_for_timeout(600)
def seg(p, label): p.locator("#tSeg button", has_text=label).click(); p.wait_for_timeout(600)
def pressed(p): return p.eval_on_selector_all("#tSeg button", "els => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.textContent)")
def head(p): return (text(p, "#title"), text(p, "#titleSub"), p.is_visible("#prevM"), p.is_visible("#nextM"), p.is_disabled("#prevM"), p.is_disabled("#nextM"))
def types(p): return p.eval_on_selector_all("#yTypes .row", "els => els.map((e) => [e.querySelector('.t1').textContent, e.querySelector('.t2').textContent, e.querySelector('.amt').firstChild.textContent, (e.querySelector('.amt .alt') || {}).textContent || null])")
def tbl(p): return p.eval_on_selector_all("#yTbl tbody tr", "els => els.map((e) => [...e.children].map((c) => c.textContent))")
def shot(p, name): p.wait_for_timeout(300); p.screenshot(path="%s/y-%s.png" % (OUT, name))

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        c, p = ctx(browser)
        tab(p, "trends")
        check("Y1 Trends opens on Months, as before", pressed(p) == ["Months"] and head(p)[:4] == ("Trends", "", False, False) and p.is_visible("#tChips"), (pressed(p), head(p)))
        seg(p, "Year")
        check("Y2 Year: the header names the year, with arrows; no later year", pressed(p) == ["Year"] and head(p) == ("Trends", "2027", True, True, False, True), head(p))
        check("Y2 the arrows are named for years", p.get_attribute("#prevM", "aria-label") == "Previous year" and p.get_attribute("#nextM", "aria-label") == "Next year", (p.get_attribute("#prevM", "aria-label"), p.get_attribute("#nextM", "aria-label")))
        check("Y3 the year so far, with euros in brackets", text(p, "#v-trends .plate .lab") == "Spent in 2027 so far" and text(p, "#yTotal") == "SR 3,752" and text(p, "#yTotalAlt") == "(\u20ac938)", (text(p, "#v-trends .plate .lab"), text(p, "#yTotal"), text(p, "#yTotalAlt")))
        check("Y4 the average a month counts January and February, the months that are over", text(p, "#yReadL") == "Average a month so far" and text(p, "#yReadR") == "SR 1,300 (\u20ac325)", (text(p, "#yReadL"), text(p, "#yReadR")))
        check("Y5 the months as a table: up to this month", tbl(p) == [["January 2027", "SR 1,300"], ["February 2027", "SR 1,300"], ["March 2027 so far", "SR 1,152"]], tbl(p))
        check("Y5 March is marked as recorded only in part", p.is_visible("#yLegend") and "only in part" in text(p, "#yLegend"), text(p, "#yLegend"))
        check("Y6 each type with its share of the year and its euros", types(p) == [["Housing", "80% of the year", "SR 3,000", "(\u20ac750)"], ["Groceries", "17% of the year", "SR 652", "(\u20ac163)"], ["Eating out", "3% of the year", "SR 100", "(\u20ac25)"]], types(p))
        check("Y7 nothing the Months view shows is left over", p.locator("#tChips").count() == 0 and p.locator("#tStats").count() == 0, "")
        shot(p, "year-light")
        p.evaluate("document.querySelector('#yChart').scrollIntoView({block: 'center'})"); p.wait_for_timeout(300)
        p.focus("#yChart [role=slider]") if p.locator("#yChart [role=slider]").count() else None
        p.keyboard.press("ArrowRight") if p.locator("#yChart [role=slider]").count() else None
        p.wait_for_timeout(300)
        rl = text(p, "#yReadL")
        check("Y8 reading a month on the chart shows that month", rl in ("January 2027", "February 2027", "March 2027 so far", "December 2027", "April 2027"), rl)
        p.locator("#yTypes .row", has_text="Groceries").click(); p.wait_for_timeout(700)
        check("Y9 tapping a type opens it month by month", pressed(p) == ["Months"] and "Groceries" in p.locator('#tChips .chip[aria-pressed="true"]').inner_text() and head(p)[1:4] == ("", False, False), (pressed(p), head(p)))
        seg(p, "Year")
        check("Y10 back on Year, still 2027", text(p, "#titleSub") == "2027" and text(p, "#yTotal") == "SR 3,752", text(p, "#titleSub"))
        p.click("#prevM"); p.wait_for_timeout(600)
        check("Y11 the year before: a whole year, its average and no earlier year", head(p) == ("Trends", "2026", True, True, True, False) and text(p, "#v-trends .plate .lab") == "Spent in 2026" and text(p, "#yTotal") == "SR 1,400" and text(p, "#yTotalAlt") == "(\u20ac350)", (head(p), text(p, "#v-trends .plate .lab"), text(p, "#yTotal"), text(p, "#yTotalAlt")))
        check("Y11 its average counts November and December", text(p, "#yReadL") == "Average a month" and text(p, "#yReadR") == "SR 700 (\u20ac175)", (text(p, "#yReadL"), text(p, "#yReadR")))
        t26 = types(p)
        check("Y11 its types and shares", [x[0] for x in t26[:2]] == ["Housing", "Groceries"] and sorted(x[0] for x in t26[2:]) == ["Eating out", "Travel"] and t26[0][1:] == ["43% of the year", "SR 600", "(\u20ac150)"] and all(x[1] == "14% of the year" for x in t26[2:]), t26)
        check("Y11 the table lists all twelve months", len(tbl(p)) == 12 and tbl(p)[10] == ["November 2026", "SR 600"] and tbl(p)[11] == ["December 2026", "SR 800"], tbl(p)[-3:])
        check("Y11 no month marked in part (November starts on its first day)", p.locator("#yLegend").count() == 0, "")
        p.click("#prevM", force=True); p.wait_for_timeout(400)
        check("Y12 it does not go before the first year", text(p, "#titleSub") == "2026", text(p, "#titleSub"))
        p.click("#nextM"); p.wait_for_timeout(500)
        check("Y12 forward again to 2027, and no further", head(p)[1] == "2027" and head(p)[5] is True, head(p))
        p.click("#nextM", force=True); p.wait_for_timeout(400)
        check("Y12 next is ignored at this year", text(p, "#titleSub") == "2027", text(p, "#titleSub"))
        tab(p, "month")
        check("Y13 the Month tab keeps its month arrows", head(p)[:2] == ("March", "2027") and p.get_attribute("#prevM", "aria-label") == "Previous month", (head(p), p.get_attribute("#prevM", "aria-label")))
        p.click("#prevM"); p.wait_for_timeout(500)
        check("Y13 and they still step months", text(p, "#title") == "February", text(p, "#title"))
        tab(p, "trends")
        check("Y14 Trends remembers Year while the app is open", pressed(p) == ["Year"] and text(p, "#titleSub") == "2027", (pressed(p), text(p, "#titleSub")))
        c.close()

        # euros as the display currency
        c, p = ctx(browser, display="EUR"); tab(p, "trends"); seg(p, "Year")
        check("Y15 euros chosen: the brackets swap", text(p, "#yTotal") == "\u20ac938" and text(p, "#yTotalAlt") == "(SR 3,752)" and text(p, "#yReadR") == "\u20ac325 (SR 1,300)", (text(p, "#yTotal"), text(p, "#yTotalAlt"), text(p, "#yReadR")))
        check("Y15 and on each type", types(p)[0] == ["Housing", "80% of the year", "\u20ac750", "(SR 3,000)"], types(p)[:1])
        c.close()

        # a new year with nothing in it yet
        old = {k: v for k, v in RECORDS.items() if not k.startswith("tx2027")}
        c, p = ctx(browser, records=old); tab(p, "trends"); seg(p, "Year")
        check("Y16 a year with nothing yet says so, with no brackets", text(p, "#yTotal") == "SR 0" and p.locator("#yTotalAlt").count() == 0 and text(p, "#yEmpty") == "No expenses in 2027 yet." and text(p, "#yReadR") == "\u2013", (text(p, "#yTotal"), text(p, "#yEmpty"), text(p, "#yReadR")))
        p.click("#prevM"); p.wait_for_timeout(500)
        check("Y16 the year before is one tap back", text(p, "#yTotal") == "SR 1,400", text(p, "#yTotal"))
        c.close()

        # no expenses at all: the same invitation as before, no switch
        c, p = ctx(browser, records={"meta/settings": {"rate": 4.0, "rateDate": "2027-03-15", "rateFrom": "auto"}}); tab(p, "trends")
        check("Y17 with no expenses, Trends invites the first one", p.is_visible("#tEmpty") and p.locator("#tSeg").count() == 0 and not p.is_visible("#prevM"), "")
        c.close()

        # look: dark, and a narrow phone
        c, p = ctx(browser, scheme="dark"); tab(p, "trends"); seg(p, "Year"); shot(p, "year-dark"); c.close()
        c, p = ctx(browser, width=360); tab(p, "trends"); seg(p, "Year"); shot(p, "year-narrow")
        cut = p.evaluate("() => [...document.querySelectorAll('#yTypes .amt, #yTotal, #yReadR, #tSeg button')].filter((e) => e.scrollWidth > e.clientWidth + 1).length")
        check("Y18 nothing cut off on a narrow phone", cut == 0, cut)
        c.close()
        browser.close()
finally:
    server.terminate()

check("no errors in the page", not errors, errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
