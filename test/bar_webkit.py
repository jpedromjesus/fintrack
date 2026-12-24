"""The tab bar in WebKit, the engine of his iPhone: the strips above, beside and beneath it hold only the page's colour, wherever the page is scrolled."""
import datetime, os, subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

ROOT, PORT = os.environ.get("APP_ROOT", APP), 8800
URL = "http://localhost:%d/" % PORT
OUT = os.path.join(MADE, "shots")
fails, ran = [], []
def check(name, cond, detail=""):
    ran.append(name)
    if not cond:
        fails.append(name + (" :: " + str(detail) if detail != "" else "")); print("FAIL", name, str(detail)[:500])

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
    import io
    from PIL import Image
    d.get(URL + "?demo"); time.sleep(1.6)
    js("const s = document.createElement('style'); s.textContent = ':root{--safe-t:59px!important;--safe-b:34px!important;--paper:#0a1017!important;--surface:#151e29!important;--ink:#e9eef3!important;--bar:#1c2734!important}.tabs{box-shadow:none!important}'; document.head.append(s)"); time.sleep(0.4)
    paper = (10, 16, 23); bad = []; seen = 0
    L, T, R, B, W, HH = js("const b = document.querySelector('#tabs').getBoundingClientRect(), a = document.querySelector('#app').getBoundingClientRect(); return [b.left - a.left, b.top, b.right - a.left, b.bottom, a.left, innerHeight]")
    check("W1 the bar is solid and sits 22 points above the edge", HH - B == 22 and B - T == 64 and js("const s = getComputedStyle(document.querySelector('#tabs')); return (s.backdropFilter || s.webkitBackdropFilter || 'none')") == "none", (L, T, R, B, HH))
    aw = js("return document.querySelector('#app').getBoundingClientRect().width")
    for tab in ("month", "list", "wallet"):
        js("document.querySelector('#tabs [data-tab=\"' + arguments[0] + '\"]').click()", tab); time.sleep(0.8)
        room = js("const m = document.querySelector('#main'); return m.scrollHeight - m.clientHeight")
        for y in sorted({0, room, *range(0, min(int(room), 400), 57)}):
            js("document.querySelector('#main').scrollTop = arguments[0]", y); time.sleep(0.12)
            im = Image.open(io.BytesIO(d.get_screenshot_as_png())).convert("RGB"); k = im.size[0] / js("return innerWidth"); seen += 1
            for name, (a, b, c, e) in {"above": (0, T - 7, aw, T - 1), "left": (0, T, 12, HH), "right": (aw - 12, T, aw, HH), "beneath": (0, B + 1, aw, HH)}.items():
                px = im.crop([round(v * k) for v in (W + a, b, W + c, e)]).tobytes(); worst = max(max(abs(px[i + j] - paper[j]) for j in range(3)) for i in range(0, len(px), 3))
                if worst > 5: bad.append((tab, y, name, worst))
    check("W2 nothing is sliced, beside or beneath, at %d scroll positions" % seen, not bad and seen > 15, bad[:5])
    d.save_screenshot(OUT + "/wk-bar.png")
finally:
    d.quit(); server.terminate()

print("%d checks, %d failed" % (len(ran), len(fails)))
for f in fails: print(" -", f[:300])
sys.exit(1 if fails else 0)
