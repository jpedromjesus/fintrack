"""Puts the parts of the app together into dist/: the single page, its service worker, the manifest and the icons.

  python3 build.py            -> dist/, ready to be tested (test/run.py)
  python3 build.py next       -> the same, and copies the page to next/, the preview
  python3 build.py live       -> the same, and copies page and service worker to the root, which is the live app

The version is the one in src/app1.js; the service worker takes it from there."""
import pathlib, re, shutil, sys
root = pathlib.Path(__file__).resolve().parent
src, dist, to = root / "src", root / "dist", sys.argv[1] if len(sys.argv) > 1 else ""
assert to in ("", "next", "live"), "next, live, or nothing"
r = lambda n: (src / n).read_text(encoding="utf-8")
version = re.search(r'const VERSION = "([^"]+)";', r("app1.js")).group(1)
page = r("head.html") + "<style>\n" + r("style.css") + "</style>\n</head>\n<body>\n" + r("body.html") + "<script>\n" + r("core.js") + "</script>\n<script type=\"module\">\n" + "".join(r(n) for n in ("app1.js", "app2.js", "app3.js", "keep.js", "app4.js")) + "</script>\n</body>\n</html>\n"
dist.mkdir(exist_ok=True)
(dist / "index.html").write_text(page, encoding="utf-8")
(dist / "sw.js").write_text(r("sw.js").replace("@VERSION@", version), encoding="utf-8")
shutil.copy(root / "manifest.webmanifest", dist); shutil.copytree(root / "icons", dist / "icons", dirs_exist_ok=True)
if to: shutil.copy(dist / "index.html", root / "next" / "index.html")
if to == "live": shutil.copy(dist / "index.html", root); shutil.copy(dist / "sw.js", root)
print("built", version, len(page), "characters", "-> " + to if to else "")
