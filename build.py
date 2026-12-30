"""Puts the parts of the app together into dist/: the single page, its service worker, the manifest and the icons.

  python3 build.py            -> dist/, ready to be tested (test/run.py)
  python3 build.py next       -> the same, and copies page, manifest and icons to next/, the preview
  python3 build.py live       -> the same, and copies them and the service worker to the root, which is the live app

The version is the one in src/app1.js; the service worker takes it from there."""
import json, pathlib, re, shutil, sys
root = pathlib.Path(__file__).resolve().parent
src, dist, to = root / "src", root / "dist", sys.argv[1] if len(sys.argv) > 1 else ""
assert to in ("", "next", "live"), "next, live, or nothing"
r = lambda n: (src / n).read_text(encoding="utf-8")
version = re.search(r'const VERSION = "([^"]+)";', r("app1.js")).group(1)
page = r("head.html") + "<style>\n" + r("style.css") + "</style>\n</head>\n<body>\n" + r("body.html") + "<script>\n" + r("core.js") + "</script>\n<script type=\"module\">\n" + "".join(r(n) for n in ("app1.js", "app2.js", "app3.js", "keep.js", "app4.js")) + "</script>\n</body>\n</html>\n"
dist.mkdir(exist_ok=True)
(dist / "index.html").write_text(page, encoding="utf-8")
(dist / "sw.js").write_text(r("sw.js").replace("@VERSION@", version), encoding="utf-8")
shutil.copy(src / "fintrack.webmanifest", dist); shutil.rmtree(dist / "icons", ignore_errors=True); shutil.copytree(src / "icons", dist / "icons")
(dist / "manifest.webmanifest").unlink(missing_ok=True)
def put(at, names, manifest=None):
    """Copies the page and what it needs to `at`, and takes away the icons and the manifest of earlier versions there."""
    for n in names: shutil.copy(dist / n, at)
    shutil.rmtree(at / "icons", ignore_errors=True); shutil.copytree(dist / "icons", at / "icons")
    (at / "manifest.webmanifest").unlink(missing_ok=True)
    m = json.loads((dist / "fintrack.webmanifest").read_text(encoding="utf-8")); m.update(manifest or {})
    (at / "fintrack.webmanifest").write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")
if to: put(root / "next", ["index.html"], {"name": "FinTrack preview", "short_name": "FT preview", "description": "Preview of the next FinTrack, with demo records."})
if to == "live": put(root, ["index.html", "sw.js"])
print("built", version, len(page), "characters", "-> " + to if to else "")
