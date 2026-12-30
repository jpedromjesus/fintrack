"""Runs every test on the build in dist/ and says what passed.

  python3 build.py && python3 test/run.py              all of them, about 15 minutes
  python3 test/run.py plan core.test                   only the ones named

Needed: Node, Python with playwright (Chromium), selenium and Pillow; for the *_webkit tests also WebKitGTK with its driver and xvfb.
Pictures and exports go to test/out/, which is not kept in the repository."""
import os, shutil, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); PAGE = os.path.join(os.path.dirname(HERE), "dist", "index.html"); LOGS = os.path.join(HERE, "out", "logs"); os.makedirs(LOGS, exist_ok=True)
# flows comes first: it writes the backup files that keep and webkit restore
ALL = ["core.test.js", "ledger.js", "plan.js", "flows.py", "year.py", "worth.py", "bar.py", "alt_tour.py", "upgrade_path.py", "plan.py", "keep.py", "corrections.py", "widget.py", "move.py", "rate.py",
       "webkit.py", "keep_webkit.py", "rate_webkit.py", "year_webkit.py", "worth_webkit.py", "bar_webkit.py", "corrections_webkit.py", "plan_webkit.py", "move_webkit.py"]
want = [t for t in ALL if not sys.argv[1:] or t in sys.argv[1:] or os.path.splitext(t)[0] in sys.argv[1:]]
engine = os.path.exists("/usr/bin/WebKitWebDriver") and shutil.which("xvfb-run")
bad = 0
for t in want:
    if "webkit" in t and not engine: print("%-24s left out: no WebKitGTK driver here" % t); continue
    cmd = ["node", os.path.join(HERE, t), PAGE] if t.endswith(".js") else (["xvfb-run", "-a"] if "webkit" in t else []) + [sys.executable, os.path.join(HERE, t)]
    t0 = time.time(); r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); open(os.path.join(LOGS, t + ".log"), "w").write(r.stdout)
    said = [l for l in r.stdout.split("\n") if "fail" in l.lower() or "differences" in l or "same:" in l]; bad += r.returncode != 0
    print("%-24s %-7s %4d s  %s" % (t, "ok" if r.returncode == 0 else "FAILED", time.time() - t0, said[-1].strip()[:110] if said else ""), flush=True)
print("all passed" if not bad else "%d failed; see test/out/logs" % bad); sys.exit(1 if bad else 0)
