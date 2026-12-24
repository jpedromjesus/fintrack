"""The tab bar: whatever scrolls dissolves before it reaches the bar, and nothing shows beside it or beneath it.
Pictures are taken in dark mode at 402 x 874 with an iPhone's safe areas (59 at the top, 34 at the bottom), and the strips around the bar
are compared with the page's colour, pixel by pixel, at many scroll positions."""
import functools, http.server, io, os, re, sys, threading
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/index.html?demo"
run = failed = 0
def check(name, ok, got=""):
    global run, failed
    run += 1
    if not ok: failed += 1; print("FAIL", name, got)
SAFE = ":root{--safe-t:59px!important;--safe-b:34px!important}"
def rgb(s): v = [float(x) for x in re.findall(r"[\d.]+", s)]; return v[:3], (v[3] if len(v) > 3 else 1)
def lum(c): f = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4; return sum(k * f(x / 255) for k, x in zip((.2126, .7152, .0722), c))
def ratio(a, b): a, b = sorted((lum(a), lum(b)), reverse=True); return (a + .05) / (b + .05)
def over(top, alpha, base): return [alpha * t + (1 - alpha) * b for t, b in zip(top, base)]
BOX = "(s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }"
with sync_playwright() as pw:
    b = pw.chromium.launch(); bad = []
    for scheme in ("dark", "light"):
        c = b.new_context(viewport={"width": 402, "height": 874}, device_scale_factor=1, color_scheme=scheme, service_workers="block"); p = c.new_page()
        errs = []; p.on("pageerror", lambda e: errs.append(str(e))); p.goto(URL); p.wait_for_timeout(800); p.add_style_tag(content=SAFE); p.wait_for_timeout(200)
        L, T, R, B = p.evaluate(BOX, "#tabs")
        check(f"B1 {scheme}: the bar sits 22 points above the edge of a phone with a home indicator", (L, R, 874 - B, B - T) == (14, 388, 22, 64), (L, T, R, B))
        st = p.evaluate("() => { const s = getComputedStyle(document.querySelector('#tabs')); return [s.backgroundColor, s.backdropFilter || s.webkitBackdropFilter || 'none']; }")
        check(f"B2 {scheme}: the bar is solid", rgb(st[0])[1] == 1 and st[1] == "none", st)
        bar = rgb(st[0])[0]; tabs = p.evaluate("() => [...document.querySelectorAll('#tabs .tab')].map((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, e.hasAttribute('aria-current')]; })")
        rs = [round(ratio(rgb(fg)[0], over(*rgb(bg), bar) if on else bar), 2) for fg, bg, on in tabs]
        check(f"B3 {scheme}: every label in it reads at 4.5 to 1 or better", min(rs) >= 4.5, rs)
        paper = rgb(p.evaluate("() => getComputedStyle(document.querySelector('.shell')).backgroundColor"))[0]
        def strips():
            """The largest difference from the page's colour just above the bar, beside it and beneath it (the bar's own soft shadow is only seen in light mode)."""
            im = Image.open(io.BytesIO(p.screenshot())).convert("RGB"); W, H = im.size
            zones = {"above": (0, int(T) - 7, W, int(T) - 1), "left": (0, int(T), 12, H), "right": (W - 12, int(T), W, H), "beneath": (0, int(B) + 1, W, H)}
            return {k: max(max(abs(px[i] - paper[i]) for i in range(3)) for px in zip(*[iter(im.crop(z).tobytes())] * 3)) for k, z in zones.items()}
        if scheme == "dark":
            seen = 0
            for tab in ("month", "list", "trends", "wallet", "worth"):
                p.click(f'#tabs [data-tab="{"wallet" if tab == "worth" else tab}"]'); p.wait_for_timeout(450)
                if tab in ("wallet", "worth"): p.evaluate("(i) => document.querySelectorAll('#wSeg button')[i].click()", int(tab == "worth")); p.wait_for_timeout(450)
                room = p.evaluate("() => { const m = document.querySelector('#main'); return m.scrollHeight - m.clientHeight; }")
                for y in sorted({0, room, *range(0, min(room, 500), 37)}):
                    p.evaluate("(y) => { document.querySelector('#main').scrollTop = y; }", y); p.wait_for_timeout(60); d = strips(); seen += 1
                    if max(d.values()) > 4: bad.append((tab, y, d))
                last = p.evaluate("() => { const s = document.querySelector('#main > section:not([hidden])'); let m = 0; for (const e of s.querySelectorAll('*')) { if (e.closest('details:not([open])') && !e.closest('summary') && e.tagName !== 'DETAILS') continue; const r = e.getBoundingClientRect(); if (r.height && r.width) m = Math.max(m, r.bottom); } return m; }")
                check(f"B4 {tab}: at the end of the page everything is clear of the fade", room == 0 or last <= T - 46 + 0.5, (last, T - 46))
            check(f"B5 nothing is sliced by the bar, beside it or beneath it, at {seen} scroll positions", not bad and seen > 30, bad[:4])
            # a card's level in the pile stays inside the pile
            p.evaluate("() => document.querySelectorAll('#wSeg button')[0].click()"); p.wait_for_timeout(500)
            hit = p.evaluate("() => { const c = [...document.querySelectorAll('#stack .wcard')].at(-1), m = document.querySelector('#main'); c.style.zIndex = 50; const t = document.querySelector('#tabs').getBoundingClientRect(); m.scrollTop += c.getBoundingClientRect().top + 60 - t.top; const e = document.elementFromPoint(201 - 70, t.top + 30); return [!!e.closest('#tabs'), !!e.closest('.wcard')]; }")
            check("B6 no card can cover the bar, however many there are", hit == [True, False], hit)
        else:
            p.click('#tabs [data-tab="month"]'); p.wait_for_timeout(400); d = strips()
            check("B5 light: nothing shows beside the bar or just above it", d["above"] <= 6 and d["left"] <= 14 and d["right"] <= 14, d)
        p.click('#tabs [data-tab="list"]'); p.wait_for_timeout(450); p.evaluate("() => { document.querySelector('#main').scrollTop = 90; }")
        thru = p.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e.closest('#main'); }", [200, T - 20])
        check(f"B7 {scheme}: a row under the fade can still be tapped", thru is True, thru)
        check(f"B8 {scheme}: no error", not errs, errs[:2]); c.close()
    # a phone with a home button has no safe area below
    c = b.new_context(viewport={"width": 375, "height": 667}, service_workers="block"); p = c.new_page(); p.goto(URL); p.wait_for_timeout(700)
    L, T, R, B = p.evaluate(BOX, "#tabs"); check("B9 a phone with a home button keeps the bar 10 points above the edge", 667 - B == 10, 667 - B)
    p.click('#tabs [data-tab="wallet"]'); p.wait_for_timeout(600)
    g = p.evaluate("() => { const c = Math.max(...[...document.querySelectorAll('#stack .wcard')].map((e) => e.getBoundingClientRect().bottom)); return document.querySelector('#wBelow').firstElementChild.getBoundingClientRect().top - c; }")
    check("B10 the figures sit close under the stack", 14 <= g <= 20, g)
    c.close(); b.close()
srv.shutdown()
print(f"{run} checks, {failed} failed"); sys.exit(1 if failed else 0)
