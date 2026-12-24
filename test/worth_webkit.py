"""FinTrack in WebKit (WebKitGTK, the engine family Safari uses): the Net worth page in the Wallet, on the real date.
Records are planted around today, at 4 riyals to the euro, so every figure is known: a bank account of 5,000 and a loan of 2,000 eur two
months ago (-3,000), 500 spent on the 1st of last month (-3,500), 250 eur paid on the 1st of this month with 10 eur of interest (-3,540)."""
import datetime, os, subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT = os.environ.get("APP_ROOT", APP), 8799
URL = "http://localhost:%d/" % PORT
OUT = os.path.join(MADE, "shots")
fails, ran = [], []
def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:500])
NOW = datetime.date.today()
def month(back):
    n = NOW.year * 12 + NOW.month - 1 - back
    return datetime.date(n // 12, n % 12 + 1, 1)
M2, M1, M0 = month(2), month(1), month(0)
RECORDS = {
    "meta/settings": {"rate": 4.0, "rateDate": str(NOW)},
    "methods/debit": {"kind": "debit", "name": "Bank account", "color": "steel", "currency": "SAR", "createdAt": 1},
    "methods/cash": {"kind": "cash", "name": "Cash", "color": "emerald", "currency": "SAR", "createdAt": 2},
    "debts/loan": {"name": "Personal loan", "currency": "EUR", "color": "graphite", "original": 2000, "startBalance": 2000, "startDate": str(M2), "createdAt": 3},
    "debtlog/b0": {"debtId": "debit", "kind": "balance", "amount": 0, "date": str(M2), "balanceAfter": 5000, "createdAt": 4},
    "tx%d/a" % M1.year: {"amount": 500, "currency": "SAR", "type": "housing", "note": "", "date": str(M1), "rate": 4.0, "createdAt": 5, "method": "debit", "cb": 0},
    "debtlog/l1": {"debtId": "loan", "kind": "payment", "amount": 250, "date": str(M0), "balanceAfter": 1760, "from": "debit", "rate": 4.0, "createdAt": 6},
}
M = "\u2212"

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
    def tapseg(label): js("[...document.querySelectorAll('#wSeg button')].find((b) => b.textContent === arguments[0]).click()", label); time.sleep(0.7)
    d.get(URL + "manifest.webmanifest")
    d.execute_async_script("const done = arguments[arguments.length-1]; let n = 0; for (const name of ['fintrack', 'fintrack-points']) { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => { if (++n === 2) done(true); }; }")
    js("localStorage.clear(); localStorage.setItem('fintrack.ver', JSON.stringify('2026-12-21a'))")
    d.execute_async_script("""const docs = arguments[0], done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'); for (const k in docs) t.objectStore('docs').put(docs[k], k); t.oncomplete = () => { r.result.close(); done(true); }; };""", RECORDS)
    d.get(URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.8)
    tap('#tabs [data-tab="wallet"]')
    check("K1 the Wallet opens on the accounts, with the switch above them", js("return !document.querySelector('#stack').hidden && document.querySelector('#wWorth').hidden && document.querySelectorAll('#wSeg button').length === 3") is True)
    tapseg("Net worth")
    check("K2 the net figure, below zero, with euros in brackets", text("#nNet") == M + "SR 3,540" and text("#nNetAlt") == "(" + M + "\u20ac885)", (text("#nNet"), text("#nNetAlt")))
    day = min(NOW.day, (M0 - datetime.timedelta(days=1)).day)
    check("K3 against the same day a month ago", text("#nDelta") == "Down SR 40 since %d %s" % (day, M1.strftime("%B")), text("#nDelta"))
    check("K4 what he has and what he owes", text("#n-have .sum") == "SR 3,500" and text("#n-owe .sum") == "SR 7,040" and "Set amount" in (text('#n-have [data-unset="cash"]') or ""), (text("#n-have .sum"), text("#n-owe .sum")))
    bars = js("return [...document.querySelectorAll('#nChart path.bar')].map((e) => { const b = e.getBBox(); return [e.classList.contains('soft'), b.y, b.height]; })"); axis = js("return +document.querySelector('#nChart line.axis').getAttribute('y1')")
    check("K5 three bars hang from zero, today's pale", len(bars) == 3 and all(abs(b[1] - axis) < 0.6 for b in bars) and [b[0] for b in bars] == [False, False, True] and bars[0][2] < bars[1][2] < bars[2][2], (bars, axis))
    check("K6 the average change a month", text("#nReadL") == "Average change a month" and text("#nReadR") == "Down SR 500", (text("#nReadL"), text("#nReadR")))
    fit = js("return [document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth, [...document.querySelectorAll('#wWorth *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length]")
    check("K7 nothing runs off the screen", fit[0] <= 1 and fit[1] == 0, fit)
    d.save_screenshot(OUT + "/wk-worth.png")
    tap("#n-loans")
    check("K8 the loan row opens the loan", text("#dLeft") == "\u20ac1,760" and js("return document.querySelector('#wWorth').hidden") is True, text("#dLeft"))
finally:
    d.quit(); server.terminate()

print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
