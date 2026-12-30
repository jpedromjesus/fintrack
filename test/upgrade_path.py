"""FinTrack: the preview of the new build beside the live one, then the live address moved to the new build,
served under /fintrack/ as GitHub Pages serves it. Chromium at phone size. The live files are taken from the published
repository as they are now; the new ones from dist/."""
import glob, hashlib, json, os, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
import re
HERE = os.path.dirname(os.path.abspath(__file__)); APP, MADE = os.path.join(os.path.dirname(HERE), "dist"), os.path.join(HERE, "out"); os.makedirs(os.path.join(MADE, "shots", "alt"), exist_ok=True)

LIVE, NEW = os.environ.get("LIVE_ROOT", os.path.dirname(HERE)), APP
SITE, PORT = "/tmp/site-upgrade", 8783
BASE = "http://localhost:%d/fintrack/" % PORT
OLD_V, NEW_V = re.search(r'const VERSION = "([^"]+)"', open(os.path.join(LIVE, "index.html"), encoding="utf-8").read()).group(1), re.search(r'const VERSION = "([^"]+)"', open(os.path.join(NEW, "index.html"), encoding="utf-8").read()).group(1)
if OLD_V == NEW_V: print("the live version and the one in dist/ are the same: nothing to try"); sys.exit(0)
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
fails, ran, errors = [], [], []
def check(name, cond, detail=""):
    ran.append(name); print(("ok   " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)[:500]))
    if not cond: fails.append(name)

app = SITE + "/fintrack"
if os.path.isdir(SITE): shutil.rmtree(SITE)
os.makedirs(app)
for f in ["index.html", "sw.js", ".nojekyll"] + [os.path.basename(x) for x in glob.glob(LIVE + "/*.webmanifest")]: shutil.copy(LIVE + "/" + f, app + "/" + f)
shutil.copytree(LIVE + "/icons", app + "/icons")
os.makedirs(app + "/next")
shutil.copy(NEW + "/index.html", app + "/next/index.html"); shutil.copytree(NEW + "/icons", app + "/next/icons")
m = json.load(open(NEW + "/fintrack.webmanifest")); m["name"] = "FinTrack preview"; m["short_name"] = "FT preview"
json.dump(m, open(app + "/next/fintrack.webmanifest", "w"), indent=2)
def go_live_new():   # as build.py does it: the icons and the manifest of the earlier version go
    for f in ("index.html", "sw.js"): shutil.copy(NEW + "/" + f, app + "/" + f)
    for f in glob.glob(app + "/*.webmanifest"): os.remove(f)
    shutil.copy(NEW + "/fintrack.webmanifest", app); shutil.rmtree(app + "/icons"); shutil.copytree(NEW + "/icons", app + "/icons")
def sha(path): return hashlib.sha256(open(path, "rb").read()).hexdigest()
# What the page would put on a Home Screen: the picture its link names, and the ones in its manifest, as the browser gets them.
FACE = """async () => {
  const hash = async (u) => { const r = await fetch(u); return r.ok ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('') : r.status; };
  const at = (rel) => document.querySelector('link[rel="' + rel + '"]').href, m = at('manifest'), out = { touch: at('apple-touch-icon').split('/').pop() };
  out.touchSha = await hash(at('apple-touch-icon')); const j = await (await fetch(m)).json(); out.name = j.name; out.icons = {};
  for (const i of j.icons) out.icons[i.src.split('/').pop()] = await hash(new URL(i.src, m).href);
  return out; }"""

DOCS = """() => new Promise((res) => { const r = indexedDB.open('fintrack', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => { const t = r.result.transaction('docs'); const s = t.objectStore('docs'); const out = {}; s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = () => { r.result.close(); res(out); }; }; })"""
POINTS = """() => new Promise((res) => { const r = indexedDB.open('fintrack-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('points', { keyPath: 'id' }); r.onsuccess = () => { const t = r.result.transaction('points'); const q = t.objectStore('points').getAll(); t.oncomplete = () => { r.result.close(); res(q.result); }; }; })"""
SAVED = """async (vs) => { const out = {}; const reg = await navigator.serviceWorker.getRegistration(); for (const k of await caches.keys()) { const c = await caches.open(k); const r = await c.match(new URL('./', reg.scope).href); const t = r ? await r.text() : ''; out[k] = vs.filter((v) => t.includes('const VERSION = "' + v + '"')); } return out; }"""

server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", SITE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        c = b.new_context(viewport={"width": 393, "height": 852}, device_scale_factor=2, has_touch=True, is_mobile=True, user_agent=IPHONE)
        c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get() { return true; }, configurable: true });")
        p = c.new_page()
        p.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_INTERNET_DISCONNECTED" not in m.text else None)
        p.on("pageerror", lambda e: errors.append("uncaught: " + str(e)))
        def go(url=BASE, wait=900): p.goto(url, wait_until="load"); p.wait_for_timeout(wait)
        def ver(): p.click("#openSet"); p.wait_for_timeout(600); t = p.inner_text("#verCap"); p.click("#sh-set [data-close]"); p.wait_for_timeout(500); return t

        # 1. the live app as it is now, with one expense
        go(); p.evaluate("() => navigator.serviceWorker.ready"); go()
        p.click("#addBtn"); p.wait_for_timeout(450)
        for ch in "45": p.click('#keys [data-k="%s"]' % ch)
        p.locator("#addTypes .type", has_text="Groceries").click(); p.wait_for_timeout(600)
        go()
        check("1 live app is %s with the expense" % OLD_V, ver() == "FinTrack %s, running on its own." % OLD_V and p.inner_text("#mTotal") == "SR 45", p.inner_text("#mTotal"))
        before = p.evaluate(DOCS)
        check("1 its offline copy is %s" % OLD_V, p.evaluate(SAVED, [OLD_V, NEW_V]) == {"fintrack-" + OLD_V: [OLD_V]}, p.evaluate(SAVED, [OLD_V, NEW_V]))

        # 2. the preview beside it leaves it alone
        go(BASE + "next/", 1500)
        check("2 the preview is %s with demo records" % NEW_V, ver() == "FinTrack %s, preview with demo records." % NEW_V, "")
        go()
        check("2 afterwards the live app and its records are unchanged", ver() == "FinTrack %s, running on its own." % OLD_V and p.evaluate(DOCS) == before, "")
        check("2 and its offline copy is still %s" % OLD_V, p.evaluate(SAVED, [OLD_V, NEW_V]) == {"fintrack-" + OLD_V: [OLD_V]}, p.evaluate(SAVED, [OLD_V, NEW_V]))

        # 3. the live address moves to the new build
        go_live_new()
        go(BASE, 1500)
        check("3 the next start opens %s" % NEW_V, ver() == "FinTrack %s, running on its own." % NEW_V, "")
        after = p.evaluate(DOCS)
        face, pics = p.evaluate(FACE), ["fintrack-192.png", "fintrack-512.png", "fintrack-maskable-512.png"]
        check("3 even with the earlier worker still answering, the Home Screen would get the new icon", face == {"touch": "fintrack-512.png", "touchSha": sha(NEW + "/icons/fintrack-512.png"), "name": "FinTrack", "icons": {n: sha(NEW + "/icons/" + n) for n in pics}}, face)
        check("3 every record is kept", all(after.get(k) == v for k, v in before.items()), sorted(set(before) ^ set(after)))
        check("3 the expense is still there", p.inner_text("#mTotal") == "SR 45", p.inner_text("#mTotal"))
        pts = p.evaluate(POINTS)
        up = [x for x in pts if x["kind"] == "update" and x["reason"] == "Before the update to " + NEW_V]
        check("3 a restore point holds the records as %s left them" % OLD_V, len(up) == 1 and up[0]["docs"] == before, [(x["kind"], x["reason"]) for x in pts])
        p.evaluate("() => navigator.serviceWorker.ready"); p.wait_for_timeout(1500); go()
        check("3 only the new offline copy remains", p.evaluate(SAVED, [OLD_V, NEW_V]) == {"fintrack-" + NEW_V: [NEW_V]}, p.evaluate(SAVED, [OLD_V, NEW_V]))

        # 4. offline start, and the preview beside the new build
        c.set_offline(True); go()
        check("4 offline start is %s with the expense" % NEW_V, p.inner_text("#mTotal") == "SR 45" and ver() == "FinTrack %s, running on its own." % NEW_V, p.inner_text("body")[:160])
        c.set_offline(False)
        go(BASE + "next/", 3000); go()
        check("4 the preview does not touch the new build's offline copy or records", p.evaluate(SAVED, [OLD_V, NEW_V]) == {"fintrack-" + NEW_V: [NEW_V]} and all(p.evaluate(DOCS).get(k) == v for k, v in before.items()), "")
        st = p.evaluate(DOCS).get("meta/settings")
        check("4 run from this computer, the rate is not asked by itself", st == before.get("meta/settings"), (st, before.get("meta/settings")))
        b.close()
finally:
    server.terminate()

check("no errors in the page", not errors, errors[:5])
print("%d checks, %d failed" % (len(ran), len(fails)))
sys.exit(1 if fails else 0)
