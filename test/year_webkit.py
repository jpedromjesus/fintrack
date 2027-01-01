"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): the Year view in Trends, on the real date, looking back at 2026.
Records are planted in late 2025 and in 2026, every expense at 4 riyals to the euro."""
import os, subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT = os.environ.get("APP_ROOT", APP), 8786
URL = "http://localhost:%d/" % PORT
OUT = os.path.join(MADE, "shots")
fails, ran = [], []
def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:500])
def tx(i, date, amount, typ, cur="SAR"):
    return ("tx%s/w%02d" % (date[:4], i), {"amount": amount, "currency": cur, "type": typ, "note": "", "date": date, "rate": 4.0, "createdAt": 1000 + i})
RECORDS = dict([("meta/settings", {"rate": 4.0, "rateDate": "2026-12-18"}),
                tx(1, "2025-11-01", 400, "groceries"), tx(2, "2025-12-05", 600, "housing"),
                tx(3, "2026-01-03", 1000, "housing"), tx(4, "2026-02-14", 25, "eatout", "EUR"), tx(5, "2026-12-01", 152, "groceries")])

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver"))
d.set_script_timeout(20)
try:
    d.set_window_size(430, 900)
    js = d.execute_script
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : null", sel)
    def tap(sel, wait=0.7): js("const e = document.querySelector(arguments[0]); e.scrollIntoView({block:'center'}); e.click()", sel); time.sleep(wait)
    def tapseg(label): js("[...document.querySelectorAll('#tSeg button')].find((b) => b.textContent === arguments[0]).click()", label); time.sleep(0.7)
    def types(): return js("return [...document.querySelectorAll('#yTypes .row')].map((e) => [e.querySelector('.t1').textContent, e.querySelector('.t2').textContent, e.querySelector('.amt').firstChild.textContent, (e.querySelector('.amt .alt') || {}).textContent || null])")
    d.get(URL + "sw.js")
    d.execute_async_script("const done = arguments[arguments.length-1]; let n = 0; for (const name of ['fintrack', 'fintrack-points']) { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => { if (++n === 2) done(true); }; }")
    js("localStorage.clear(); localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-21a'))")
    d.execute_async_script("""const docs = arguments[0], done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); done(true); }; };""", RECORDS)
    d.get(URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.8)
    tap('#tabs [data-tab="trends"]'); tapseg("Year")
    while int(text("#titleSub")) > 2026: tap("#prevM")
    check("W1 the header names 2026, with year arrows", text("#title") == "Trends" and text("#titleSub") == "2026" and js("return document.querySelector('#prevM').getAttribute('aria-label')") == "Previous year" and js("return document.querySelector('#nextM').disabled") is False, (text("#titleSub"),))
    check("W2 the year, with euros in brackets", text("#v-trends .plate .lab") == "Spent in 2026" and text("#yTotal") == "SR 1,252" and text("#yTotalAlt") == "(\u20ac313)", (text("#v-trends .plate .lab"), text("#yTotal"), text("#yTotalAlt")))
    check("W3 the average a month over its twelve months", text("#yReadR") == "SR 104 (\u20ac26)", text("#yReadR"))
    check("W4 each type with its share", types() == [["Housing", "80% of the year", "SR 1,000", "(\u20ac250)"], ["Groceries", "12% of the year", "SR 152", "(\u20ac38)"], ["Eating out", "8% of the year", "SR 100", "(\u20ac25)"]], types())
    d.save_screenshot(OUT + "/wk-year.png")
    tap("#prevM")
    check("W5 the year before, and no earlier one", text("#titleSub") == "2025" and text("#yTotal") == "SR 1,000" and text("#yTotalAlt") == "(\u20ac250)" and text("#yReadR") == "SR 500 (\u20ac125)" and js("return document.querySelector('#prevM').disabled") is True, (text("#titleSub"), text("#yTotal"), text("#yReadR")))
    js("[...document.querySelectorAll('#yTypes .row')].find((e) => e.textContent.includes('Groceries')).click()"); time.sleep(0.7)
    check("W6 a type opens month by month", js("return [...document.querySelectorAll('#tSeg button')].find((b) => b.getAttribute('aria-pressed') === 'true').textContent") == "Months" and "Groceries" in (text('#tChips .chip[aria-pressed="true"]') or ""), text('#tChips .chip[aria-pressed="true"]'))
finally:
    d.quit(); server.terminate()

print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
