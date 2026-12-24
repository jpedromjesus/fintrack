"""FinTrack 2 in WebKit (WebKitGTK, the engine family Safari uses): storage, cashback, wallet gestures, restore, offline start, cash, bank accounts, transfers."""
import datetime, json, os, subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT = os.environ.get("APP_ROOT", APP), 8773
URL = "http://localhost:%d/" % PORT + os.environ.get("APP_PATH", "")
OUT = os.path.join(MADE, "shots")
today = datetime.date.today(); MON = today.strftime("%B")
fails = []
def check(name, cond, detail=""):
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)))
    if not cond: fails.append(name)
def serve():
    p = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8); return p
server = serve()
o = Options(); o.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"; o.add_argument("--automation")
d = webdriver.WebKitGTK(options=o, service=Service(executable_path="/usr/bin/WebKitWebDriver"))
d.set_script_timeout(20)
try:
    d.set_window_size(430, 900)
    js = d.execute_script
    def q(sel): return d.find_element(By.CSS_SELECTOR, sel)
    def text(sel): return js("const e = document.querySelector(arguments[0]); return e ? e.innerText.trim() : null", sel)
    def vis(sel): return js("const e=document.querySelector(arguments[0]); return !!e && !e.hidden && e.getClientRects().length>0", sel)
    def still(el, limit=4.0):
        """Wait until the element has stopped moving (sheets and cards animate into place) before it is tapped."""
        end, last = time.time() + limit, None
        while time.time() < end:
            r = js("const r = arguments[0].getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]", el)
            if r == last: return
            last = r; time.sleep(0.08)
    def tap(sel, wait=0.4): e = q(sel); still(e); e.click(); time.sleep(wait)
    def by_text(sel, t): return js("return [...document.querySelectorAll(arguments[0])].find(b => b.innerText.includes(arguments[1]))", sel, t)
    def go(url=None):
        d.get(url or URL); WebDriverWait(d, 15).until(lambda _: js("return !!document.querySelector('#mTotal')")); time.sleep(0.6)
    def docs():
        return d.execute_async_script("""const done = arguments[arguments.length-1]; const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onerror = () => done({error: String(r.error)}); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); done(out); }; };""")
    def shot(name): time.sleep(0.5); d.save_screenshot("%s/w-%s.png" % (OUT, name))
    def keys(s):
        for k in s: tap('#keys [data-k="%s"]' % k, 0.05)
    def toast(): return text("#toastMsg") if js("return document.querySelector('#toast').classList.contains('on')") else ""
    def card_top(i):
        el = d.find_elements(By.CSS_SELECTOR, "#stack .wcard")[i]; h = el.size["height"]
        ActionChains(d).move_to_element_with_offset(el, -40, -h / 2 + 22).click().perform(); time.sleep(1.0)

    print("engine:", js("return navigator.userAgent"))
    go()
    check("starts", text("#title") == MON and text("#mTotal") == "SR 0", (text("#title"), text("#mTotal")))
    dd = docs()
    check("first-run records", set(dd.keys()) == {"meta/settings", "methods/cash", "methods/debit"}, dd)
    check("styles this engine needs", js("const s = getComputedStyle(document.querySelector('#app')); return s.overflow === 'clip' || s.overflowX === 'clip'") and js("return CSS.supports('height','100dvh') && CSS.supports('color','color-mix(in srgb, red 50%, blue)')"))
    tap("#addBtn", 0.6); keys("45.5"); by_text("#addTypes .type", "Groceries").click(); time.sleep(0.6)
    t = [v for k, v in docs().items() if k.startswith("tx")]
    check("expense stored with its method", len(t) == 1 and t[0]["amount"] == 45.5 and t[0]["method"] == "debit", t)
    go(); check("survives a reload", text("#mTotal") == "SR 46", text("#mTotal"))

    # a credit card with cashback, through the form
    tap('[data-tab="wallet"]'); tap("#wAdd", 0.7)
    q("#afName").send_keys("Main card"); q("#afBal").send_keys("1000"); js("document.querySelector('#afCb').click()"); q("#afBase").send_keys("2.5"); q("#afHigh").send_keys("5")
    by_text("#afTypes .chip", "Groceries").click(); time.sleep(0.1)
    js("document.querySelector('#fSave').scrollIntoView({block:'center'})"); tap("#fSave", 0.8)
    dd = docs(); mk = [k for k in dd if k.startswith("methods/") and k not in ("methods/cash", "methods/debit")]
    check("card stored", len(mk) == 1 and dd[mk[0]]["cbHigh"] == 5 and dd[mk[0]]["cbTypes"] == ["groceries"] and dd[mk[0]]["startBalance"] == 1000, dd.get(mk[0]) if mk else dd)
    check("three cards in the stack", len(d.find_elements(By.CSS_SELECTOR, "#stack .wcard")) == 3 and text("#wOwed") == "SR 1,000", text("#wOwed"))
    tap("#addBtn", 0.6); keys("200"); by_text("#addMethods .mchip", "Main card").click(); time.sleep(0.2)
    check("cashback pill", text("#addCb") == "Cashback by type", text("#addCb"))
    shot("1-add-on-card")
    by_text("#addTypes .type", "Groceries").click(); time.sleep(0.7)
    check("toast with cashback", toast() == "Saved SR 200 in Groceries, SR 10 back", toast())
    # 1,000 + 200 - 10 cashback, which the bank credits onto the card
    check("owed rose, less the cashback", text("#wOwed") == "SR 1,190" and text("#wCb") == "SR 10", (text("#wOwed"), text("#wCb")))
    shot("2-wallet")

    # the stack: open a card, drag it, put it back
    card_top(2)
    check("card opens", text("#cOwed") == "SR 1,190" and vis("#wDone"), text("#cOwed"))
    shot("3-card-open")
    sel = q("#stack .wcard.sel"); y0 = sel.location["y"]
    ActionChains(d).move_to_element_with_offset(sel, 0, 0).click_and_hold().move_by_offset(0, 12).move_by_offset(0, 18).pause(0.25).perform(); time.sleep(0.1)
    check("card tracks the pointer", abs(q("#stack .wcard.sel").location["y"] - (y0 + 30)) <= 3, (y0, q("#stack .wcard.sel").location["y"]))
    ActionChains(d).release().perform(); time.sleep(0.9)
    check("short drag springs back", abs(q("#stack .wcard.sel").location["y"] - y0) <= 2 and vis("#wDone"), q("#stack .wcard.sel").location["y"])
    sel = q("#stack .wcard.sel")
    ActionChains(d).move_to_element_with_offset(sel, 0, 0).click_and_hold().move_by_offset(0, 60).move_by_offset(0, 60).move_by_offset(0, 60).pause(0.25).release().perform(); time.sleep(1.0)
    check("long drag puts the card back", vis("#wAdd") and not d.find_elements(By.CSS_SELECTOR, "#stack .wcard.sel"))
    ys = [e.location["y"] for e in d.find_elements(By.CSS_SELECTOR, "#stack .wcard")]
    check("stack back in order", all(abs((ys[i + 1] - ys[i]) - 62) <= 2 for i in range(len(ys) - 1)), ys)

    # change the cashback of the saved expense
    card_top(2); row = by_text("#cLatest .row", "Groceries"); js("arguments[0].scrollIntoView({block:'center'})", row); time.sleep(0.2); row.click(); time.sleep(0.8)
    check("edit shows cashback choices", vis("#cbEdit") and text("#cbCap") == "SR 10 at 5%", text("#cbCap"))
    by_text("#cbEdit .seg button", "Amount").click(); time.sleep(0.2); q("#cbFixIn").send_keys("7.25"); time.sleep(0.1)
    js("document.activeElement.blur()"); time.sleep(0.3)
    r = js("return {app: document.querySelector('#app').scrollTop, win: window.scrollY}"); check("frame stays put after typing", r["app"] == 0 and r["win"] == 0, r)
    js("document.querySelector('#saveTx').scrollIntoView({block:'center'})"); tap("#saveTx", 0.8)
    t = [v for k, v in docs().items() if k.startswith("tx") and v["amount"] == 200][0]
    check("typed cashback saved", t.get("cbFix") == 7.25, t)
    check("card cashback follows", text("#cCb") == "SR 7.25", text("#cCb"))
    js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9)

    # sheets follow the pointer from their handle
    tap("#addBtn", 0.7); top0 = q("#sh-add").location["y"]
    ActionChains(d).move_to_element_with_offset(q("#sh-add .grab"), -60, 0).click_and_hold().move_by_offset(0, 20).move_by_offset(0, 40).pause(0.25).perform(); time.sleep(0.1)
    check("sheet tracks the pointer", abs(q("#sh-add").location["y"] - (top0 + 60)) <= 3, (top0, q("#sh-add").location["y"]))
    ActionChains(d).release().perform(); time.sleep(0.9)
    check("sheet springs back", abs(q("#sh-add").location["y"] - top0) <= 2)
    ActionChains(d).move_to_element_with_offset(q("#sh-add .grab"), -60, 0).click_and_hold().move_by_offset(0, 150).move_by_offset(0, 150).move_by_offset(0, 150).pause(0.25).release().perform(); time.sleep(1.0)
    check("sheet closes after a long drag", js("const s = document.querySelector('#sh-add'); return s.inert && !s.classList.contains('on')"))

    # restore a backup made by this version, then start with the server stopped
    tap('[data-tab="month"]'); tap("#openSet", 0.8)
    q("#restoreFile").send_keys(os.path.join(MADE, "backup-v2.json")); time.sleep(0.6)
    check("restore summary", "3 payment methods" in (text("#restoreMsg") or ""), text("#restoreMsg"))
    js("document.querySelector('#restoreYes').scrollIntoView({block:'center'})"); tap("#restoreYes", 0.9)
    want = json.load(open(os.path.join(MADE, "backup-v2.json")))["docs"]
    check("restore wrote every record", docs() == want, len(docs()))
    # the backup from the flow test: 1,000 + 430 + 30 - 15 cashback (capped) - 500 paid
    check("month after restore", text("#mCardAmt") == "SR 945" and text("#mDebtAmt") == "\u20ac15,828", (text("#mCardAmt"), text("#mDebtAmt")))
    shot("4-month-restored")
    tap('[data-tab="list"]'); shot("5-list"); tap('[data-tab="trends"]'); check("trends", "so far" in text("#tReadL"), text("#tReadL")); shot("6-trends")
    tap('[data-tab="wallet"]'); card_top(3); check("loan opens", text("#dLeft") == "\u20ac15,828", text("#dLeft")); shot("7-loan"); tap("#wDone", 0.9)
    for sel in ['[data-tab="wallet"]', "#addBtn"]:
        r = js("document.querySelector(arguments[0]).scrollIntoView({block:'center'}); const t = document.querySelector('#tabs').getBoundingClientRect(); return {app: document.querySelector('#app').scrollTop, shell: document.querySelector('#shell').scrollTop, win: window.scrollY, gap: Math.round(innerHeight - t.bottom)}", sel)
        check("frame stays put " + sel, r["app"] == 0 and r["shell"] == 0 and r["win"] == 0 and r["gap"] == 10, r)
    ready = d.execute_async_script("const done = arguments[arguments.length-1]; if (!('serviceWorker' in navigator)) done('unsupported'); else Promise.race([navigator.serviceWorker.ready.then(r => 'ready:' + (r.active ? r.active.state : '?')), new Promise(r => setTimeout(() => r('timeout'), 12000))]).then(done, e => done('error:' + e));")
    check("service worker ready", str(ready).startswith("ready"), ready)
    go(); check("worker controls the page", js("return !!navigator.serviceWorker.controller"))
    server.terminate(); server.wait(); time.sleep(0.5)
    n0 = len(docs()); go()
    check("opens with the server stopped", text("#title") == MON and text("#mCardAmt") == "SR 945", (text("#title"), text("#mCardAmt")))
    tap("#addBtn", 0.6); keys("19"); by_text("#addMethods .mchip", "Cash").click(); by_text("#addTypes .type", "Transport").click(); time.sleep(0.6)
    check("saves offline", len(docs()) == n0 + 1, (n0, len(docs())))
    shot("8-offline")
    server = serve()
    # cash on hand: set an amount, pay in cash, withdraw with one tap, edit the amount (the restored backup has Cash and Bank account)
    go(); total0 = text("#mTotal")
    def named_top(name):
        i = js("return [...document.querySelectorAll('#stack .wcard')].findIndex((e) => e.querySelector('.wc-name').textContent === arguments[0])", name); card_top(i)
    def moves(): return {k: v for k, v in docs().items() if k.startswith("moves/")}
    tap('[data-tab="wallet"]', 0.8); named_top("Cash")
    tap("#kSet", 0.8); q("#dfAfter").send_keys("300"); js("document.querySelector('#fSave').scrollIntoView({block:'center'})"); tap("#fSave", 0.9)
    base = js("const m = /[0-9,.]+/.exec(document.querySelector('#kHand').innerText); return m ? parseFloat(m[0].replace(/,/g, '')) : null")
    check("cash amount set", text("#kHand") == "SR 300", text("#kHand"))
    tap("#wDone", 0.9); tap("#addBtn", 0.6); keys("40"); by_text("#addMethods .mchip", "Cash").click(); time.sleep(0.2); el = by_text("#addTypes .type", "Groceries"); still(el); el.click(); time.sleep(0.7)
    tap("#addBtn", 0.6); keys("500"); by_text("#addMethods .mchip", "Bank account").click(); time.sleep(0.2); tap("#addDraw", 0.8)
    mv = list(moves().values())
    check("withdrawal saved with one tap", toast() == "Withdrew SR 500 from Bank account" and len(mv) == 1 and mv[0]["from"] == "debit" and mv[0]["to"] == "cash" and mv[0]["amount"] == 500, (toast(), mv))
    tap('[data-tab="month"]', 0.6)
    check("cash on hand follows payments and withdrawals", text("#mCashAmt") == "SR 760" and text("#mCashSub") == "SR 500 withdrawn in " + MON, (text("#mCashAmt"), text("#mCashSub")))
    tap('[data-tab="wallet"]', 0.8); named_top("Cash")
    check("cash page", text("#kHand") == "SR 760" and js("return document.querySelectorAll('#kHist .row').length") == 2, text("#kHand"))
    shot("10-cash-page")
    tap("#kSet", 0.8); q("#dfAfter").send_keys("700"); js("document.querySelector('#fSave').scrollIntoView({block:'center'})"); tap("#fSave", 0.9)
    check("edited amount with the gap kept", text("#kHand") == "SR 700" and "SR 60 less than expected" in (text("#kHist") or ""), text("#kHist"))
    js("document.querySelector('#kDraw').scrollIntoView({block:'center'})"); tap("#kDraw", 0.8); q("#wfAmt").send_keys("150"); js("document.querySelector('#fSave').scrollIntoView({block:'center'})"); tap("#fSave", 0.9)
    check("withdrawal from the cash page", text("#kHand") == "SR 850", text("#kHand"))
    check("frame stays put after the cash forms", js("return document.querySelector('#app').scrollTop === 0 && document.querySelector('#shell').scrollTop === 0 && window.scrollY === 0"))
    js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9)
    # bank accounts: a balance typed in, a transfer across currencies with its cost, a card payment that names the account (saved rate here: 4.1)
    def save(): js("document.querySelector('#fSave').scrollIntoView({block:'center'})"); tap("#fSave", 0.9)
    def pressed(sel): return text(sel + ' [aria-pressed="true"]')
    named_top("Bank account")
    check("bank account starts without a balance", text("#bBal") == "Not set yet" and text("#bSet") == "Set balance", (text("#bBal"), text("#bSet")))
    tap("#bSet", 0.8); q("#dfAfter").send_keys("8000"); save()
    check("bank balance set", text("#bBal") == "SR 8,000" and toast() == "Balance saved" and text("#bSet") == "Edit balance", (text("#bBal"), toast()))
    js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9)
    tap("#wAdd", 0.8); by_text("#formBody .seg button", "Bank").click(); time.sleep(0.25); q("#afName").send_keys("Euro account"); by_text("#formBody .seg button", "Euros").click(); time.sleep(0.25); q("#afBal").send_keys("200"); save()
    check("a second account in euros", toast() == "Account added" and len(d.find_elements(By.CSS_SELECTOR, "#stack .wcard")) == 5, toast())
    tap("#addBtn", 0.6); keys("2200"); tap("#addMove", 0.9)
    check("transfer form from the add sheet", text("#formTitle") == "New transfer" and pressed("#tfFrom") == "Bank account" and pressed("#tfTo") == "Euro account" and q("#tfAmt").get_attribute("value") == "2200", (text("#formTitle"), pressed("#tfFrom"), pressed("#tfTo")))
    q("#tfGot").send_keys("530"); time.sleep(0.3)
    check("cost against the saved rate as it is typed", text("#tfCost") == "You paid 4.151 riyals per euro; the saved rate is 4.1. Cost: SR 27 (1.23%).", text("#tfCost"))
    shot("11-transfer-form"); save()
    tr = [v for v in moves().values() if v.get("kind") == "transfer"]
    check("transfer saved", toast() == "Moved SR 2,200 from Bank account to Euro account" and len(tr) == 1 and tr[0]["amount"] == 2200 and tr[0]["got"] == 530 and tr[0]["gotCurrency"] == "EUR", (toast(), tr))
    tap('[data-tab="wallet"]', 0.8); named_top("Bank account")
    check("bank page after the transfer", text("#bBal") == "SR 5,800" and "Transfer out" in (text("#bHist") or "") and "to Euro account" in (text("#bHist") or "") and "cost SR 27" in (text("#bHist") or ""), (text("#bBal"), text("#bHist")))
    shot("12-bank-page"); js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9)
    named_top("Euro account"); check("euro account received it", text("#bBal") == "\u20ac730", text("#bBal")); tap("#wDone", 0.9)
    named_top("Main card"); js("document.querySelector('#cPay').scrollIntoView({block:'center'})"); tap("#cPay", 0.8)
    check("card payment offers the account it comes from", pressed("#dfFrom") == "Bank account", pressed("#dfFrom"))
    q("#dfAmt").send_keys("300"); save()
    check("card paid from the account", toast() == "Paid SR 300 from Bank account" and text("#cOwed") == "SR 645", (toast(), text("#cOwed")))
    js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9); named_top("Bank account")
    check("the payment comes off the account", text("#bBal") == "SR 5,500" and "to Main card" in (text("#bHist") or ""), (text("#bBal"), text("#bHist")))
    check("frame stays put after the account forms", js("return document.querySelector('#app').scrollTop === 0 && document.querySelector('#shell').scrollTop === 0 && window.scrollY === 0"))
    js("document.querySelector('#main').scrollTo(0, 0)"); tap("#wDone", 0.9)
    go(URL + "?demo"); check("preview loads demo records", "Preview with demo records" in text("#noticeMsg") and text("#mTotal") != "SR 0", text("#mTotal")); shot("9-demo")
    check("preview shows cash on hand", (text("#mCashAmt") or "").startswith("SR "), text("#mCashAmt"))
    check("preview shows the bank accounts", (text("#mBankAmt") or "").startswith("SR ") and "Euro account" in (text("#mBankSub") or ""), text("#mBankSub"))
finally:
    try: d.quit()
    except Exception: pass
    try: server.terminate()
    except Exception: pass
print("%d checks failed" % len(fails))
sys.exit(1 if fails else 0)
