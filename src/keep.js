// ---------- keeping the records safe: restore points, the copy on GitHub, monthly subscriptions ----------

// A one-off form in the form sheet. `build` returns its content; a message goes in the element with id "fErr".
// Opened from Settings (or from another such form that was), its close button leads back there; opened from the
// list of monthly subscriptions, back to that list. A caller that knows better passes `from` itself.
function panel(title, build, from) {
  if (from === undefined) from = S.sheet === "set" || (S.sheet === "form" && S.form && S.form.from === "set") ? "set"
    : S.sheet === "form" && S.form && (S.form.recs || S.form.from === "recs") ? "recs" : null;
  S.form = { mode: "panel", from };
  $("formTitle").textContent = title;
  const body = $("formBody");
  body.oninput = () => formErr("");
  fill(body, build());
  openSheet("form");
}
const errLine = () => h("p", { class: "err", id: "fErr", role: "alert" });
// Back to Settings as it was left, with any type names still being edited.
function backToSettings() { if (!S.typeEdit) return openSettings(); paintSettings(); openSheet("set"); }
// One choice among chips, changed in place so that what is typed in the form stays.
function chipPick(items, value, set, label, id) {
  return h("div", { class: "pick", id, role: "group", "aria-label": label }, items.map((x) => h("button", { class: "chip", type: "button", "aria-pressed": String(value === x.id), "data-v": x.id,
    onclick: (e) => { set(x.id); for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); } }, x.dot ? h("i", { class: "mdot", style: x.dot }) : null, x.name)));
}
// "today 19:42", "yesterday 08:10", "Mon 14 Dec 09:00"
function whenLabel(ms) {
  const d = new Date(ms), day = C.dayLabel(C.ymd(d), todayStr());
  return (day === "Today" || day === "Yesterday" ? day.toLowerCase() : day) + " " + C.pad(d.getHours()) + ":" + C.pad(d.getMinutes());
}

// ----- restore points -----
// Whole copies of the records, kept on this device in a database of their own, so the main one is never touched.
// They guard against a bad update, a wrong restore or a removal. They do not guard against losing the phone.
const KEEP_POINTS = 14, KEEP_UPDATES = 3;
// Which points go when a new one is added: all but the newest 14, and of those taken before an update all but the newest 3.
// An id starts with its time, then "u" for a point taken before an update.
function pointsToDrop(ids) {
  const isUp = (id) => String(id).charAt(15) === "u", ups = ids.filter(isUp), rest = ids.filter((id) => !isUp(id));
  return [...ups.slice(0, Math.max(0, ups.length - KEEP_UPDATES)), ...rest.slice(0, Math.max(0, rest.length - KEEP_POINTS))];
}
const points = (() => {
  let dbp = null;
  const mem = [];   // the preview keeps them in memory only
  const open = () => dbp || (dbp = new Promise((resolve) => {
    let req;
    try { req = indexedDB.open("fintrack-points", 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("points")) req.result.createObjectStore("points", { keyPath: "id" }); };
    req.onerror = req.onblocked = () => resolve(null);
    req.onsuccess = () => resolve(req.result);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      let out = null;
      try { const tx = db.transaction("points", mode); fn(tx.objectStore("points"), (v) => { out = v; }); tx.oncomplete = () => resolve(out); tx.onerror = tx.onabort = () => resolve(null); } catch { resolve(null); }
    });
  };
  const meta = (p) => ({ id: p.id, at: p.at, day: p.day, kind: p.kind, reason: p.reason, version: p.version, count: p.count });
  return {
    async add(kind, reason) {
      if (S.dead || !store) return false;
      const docs = store.all(), count = Object.keys(docs).length;
      if (!count) return false;
      const p = { id: String(Date.now()).padStart(15, "0") + (kind === "update" ? "u" : "p") + Math.random().toString(36).slice(2, 6), at: Date.now(), day: todayStr(), kind, reason, version: VERSION, count, docs };
      if (DEMO) { mem.push(p); for (const id of pointsToDrop(mem.map((x) => x.id))) mem.splice(mem.findIndex((x) => x.id === id), 1); return p.id; }
      const ok = await run("readwrite", (st, done) => { st.put(p).onsuccess = () => done(true); });
      if (ok) await run("readwrite", (st) => { st.getAllKeys().onsuccess = (e) => { for (const k of pointsToDrop(e.target.result)) st.delete(k); }; });
      return ok ? p.id : false;
    },
    async list() {
      if (DEMO) return mem.map(meta).reverse();
      const all = await run("readonly", (st, done) => { st.getAll().onsuccess = (e) => done(e.target.result); });
      return (all || []).map(meta).reverse();
    },
    async get(id) {
      if (DEMO) { const p = mem.find((x) => x.id === id); return p ? p.docs : null; }
      const p = await run("readonly", (st, done) => { st.get(id).onsuccess = (e) => done(e.target.result); });
      return p && p.docs && typeof p.docs === "object" ? p.docs : null;
    },
  };
})();
// At start: one point before a new version touches anything, and one for the day.
async function pointsAtStart() {
  if (S.dead) return;
  let updated = false;
  if (!DEMO) {
    const seen = ls.get("ver", null);
    if (seen !== VERSION) {
      // records with no version on file were written by an earlier build that did not keep one
      if (store.mem.size) updated = await points.add("update", "Before the update to " + VERSION);
      ls.set("ver", VERSION);
    }
  }
  if (!updated) await pointsDaily();
}
// One point a day, at the first start or return of the day.
async function pointsDaily() {
  if (S.dead || !store) return;
  const list = await points.list(), today = todayStr();
  if (!list.some((p) => p.day === today)) await points.add("day", "Start of the day");
}
async function goBackTo(id) {
  const docs = await points.get(id);
  if (!docs) { closeSheet(); toast("That restore point is no longer there"); return; }
  await points.add("restore", "Before going back to an earlier point");
  await store.replaceAll(docs);
  await ensureDefaults();
  closeSheet(); toast("Records put back");
}
async function paintPoints() {
  const box = $("snapBox");
  if (!box) return;
  box.hidden = S.dead;
  const list = await points.list();
  fill(box, h("h3", {}, "Restore points"),
    h("p", { class: "cap", id: "snapCap" }, "Kept on this phone before each update, restore and removal, and once a day. The last " + KEEP_POINTS + " stay, and the last " + KEEP_UPDATES + " from before an update. They do not replace a copy outside the phone."),
    list.length ? h("div", { class: "group", id: "snapList" }, list.map((p) => h("button", { class: "row", type: "button", onclick: () => askPoint(p) },
      h("span", { class: "badge" }, icon("clock")),
      h("span", { class: "nm" }, h("span", { class: "t1" }, whenLabel(p.at).replace(/^./, (c) => c.toUpperCase())), h("span", { class: "t2" }, h("span", {}, p.reason))),
      h("span", { class: "amt" }, String(p.count), h("small", { class: "cost" }, p.count === 1 ? "record" : "records"))))) : h("p", { class: "cap", id: "snapNone" }, "None yet. The first is kept once there are records."));
}
function askPoint(p) {
  panel("Restore point", () => [
    h("dl", { class: "dl" }, h("dt", {}, "Kept"), h("dd", {}, whenLabel(p.at)), h("dt", {}, "Why"), h("dd", {}, p.reason), h("dt", {}, "Holds"), h("dd", {}, p.count + (p.count === 1 ? " record" : " records")), h("dt", {}, "Written by"), h("dd", {}, "FinTrack " + p.version)),
    h("p", { class: "cap" }, "Going back replaces the records on this phone with this point. The records as they are now are kept as a restore point first."),
    errLine(), confirmBtn("Go back to this point", () => goBackTo(p.id), "clock")]);
}

// ----- the copy on GitHub -----
// The records as files in a private repository of the owner's: one for each month of expenses and one for the rest,
// each written again when it changes. GitHub keeps every earlier version. The access key is typed on this phone,
// stays in its settings, and is never part of the records, a backup file or the copy.
const GH_GAP = 1000;   // GitHub asks for a pause between writes
const Gh = { busy: null, inbox: null, sent: [], looked: 0, timer: 0, why: null, tick: 0, checked: false, rev: 0, cache: null, step: null };
const EMPTY_MARK = C.textMark(C.EMPTY_FILE);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// On a developer's own machine the tests point this at a stand-in. Anywhere else it is GitHub and nothing but.
function ghBase() {
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") { const t = ls.get("ghApi", null); if (typeof t === "string" && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(t)) return t; }
  return "https://api.github.com";
}
const ghConf = () => { if (DEMO) return null; const c = ls.get("gh", null); return c && typeof c.repo === "string" && typeof c.token === "string" && c.repo && c.token ? c : null; };
const ghState = () => { const s = ls.get("ghState", null); return s && typeof s === "object" ? s : {}; };
const ghSet = (patch) => { const st = { ...ghState(), ...patch }; ls.set("ghState", st); return st; };
// The files of the copy as they should be now, each with a fingerprint; worked out once for each change of the records.
function ghLocal() {
  if (Gh.cache && Gh.cache.rev === Gh.rev) return Gh.cache;
  const texts = C.splitDocs(store.all()), marks = {};
  for (const f in texts) marks[f] = C.textMark(texts[f]);
  return (Gh.cache = { rev: Gh.rev, texts, marks });
}
// What has to be written: files whose text differs from what GitHub holds, and files GitHub holds that are now empty.
// Files that gained records go before files that lost some, so an expense moved to another month is never in neither;
// the file of accounts and settings goes last, so the last write of a set completes it.
function ghPlan() {
  const have = ghState().files || {}, loc = ghLocal(), plan = [];
  const lost = (f, text) => (have[f] && parseInt(have[f].mark, 10) > text.length ? 1 : 0);   // a fingerprint starts with the length of its text
  for (const f of Object.keys(loc.texts)) if (!have[f] || have[f].mark !== loc.marks[f]) plan.push({ path: f, text: loc.texts[f], mark: loc.marks[f], lost: lost(f, loc.texts[f]) });
  for (const f of Object.keys(have)) if (!(f in loc.texts) && have[f].mark !== EMPTY_MARK) plan.push({ path: f, text: C.EMPTY_FILE, mark: EMPTY_MARK, lost: 1 });
  return plan.sort((x, y) => (x.path === C.BASE_FILE) - (y.path === C.BASE_FILE) || x.lost - y.lost || (x.path < y.path ? -1 : 1));
}
const ghNeedsCopy = () => { if (!ghConf() || S.dead || !store) return false; return !ghState().conflict && ghPlan().length > 0; };
function b64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
// The name git gives a file with this text. GitHub answers with the same name, which tells this phone's own writes from anyone else's.
async function blobSha(text) {
  try {
    const enc = new TextEncoder(), body = enc.encode(text), head = enc.encode("blob " + body.length + "\0"), all = new Uint8Array(head.length + body.length);
    all.set(head); all.set(body, head.length);
    return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}
// One request to GitHub. The only headers it sets are the key, the kind of answer wanted and, with a body, its type:
// the ones GitHub lets a web page send. A read gets a number added to its address, so the answer is never a stale one
// the browser kept (GitHub lets its answers be kept for a minute).
let ghSeq = 0;
async function ghCall(conf, path, opt) {
  const o = opt || {}, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), o.slow ? 60000 : 20000), read = !o.method || o.method === "GET";
  let res;
  try {
    res = await fetch(ghBase() + "/repos/" + conf.repo + path + (read ? (path.includes("?") ? "&" : "?") + "_=" + Date.now().toString(36) + (ghSeq++).toString(36) : ""), { method: o.method || "GET", signal: ctl.signal, referrerPolicy: "no-referrer",
      headers: { Accept: o.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", Authorization: "Bearer " + conf.token, ...(o.body ? { "Content-Type": "application/json" } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined });
  } catch { throw { code: "offline" }; } finally { clearTimeout(timer); }
  if (res.status === 401) throw { code: "auth" };
  if (res.status === 429 || res.status === 403) {
    // GitHub asking to slow down says for how long, or when the hourly allowance starts again
    const head = (n) => { try { return res.headers.get(n); } catch { return null; } };
    const after = Number(head("retry-after")), left = head("x-ratelimit-remaining"), reset = Number(head("x-ratelimit-reset"));
    let said = "";
    try { said = String((await res.json()).message || ""); } catch { said = ""; }
    if (res.status === 403 && left !== "0" && !(after > 0) && !/rate limit|abuse/i.test(said)) throw { code: "denied" };
    throw { code: "busy", wait: after > 0 ? after * 1000 : left === "0" && reset > 0 ? Math.max(0, reset * 1000 - Date.now()) : null };
  }
  return res;
}
const GH_SAYS = {
  offline: "Couldn't reach GitHub. Check the connection and try again.",
  auth: "GitHub did not accept the access key.",
  missing: "GitHub finds no such repository with this key. Check the name, and that the key covers it.",
  public: "That repository is public. Records are only copied to a private one.",
  denied: "The key is not allowed to do that. It needs the permission Contents: Read and write, on this repository.",
  busy: "GitHub asked to slow down. Try again in a few minutes.",
  bad: "What GitHub holds in the data folder there is not a FinTrack copy.",
};
const ghSays = (e) => GH_SAYS[e && e.code] || "GitHub answered with an error" + (e && e.status ? " (" + e.status + ")" : "") + ". Try again.";
const ghFail = (r) => ({ code: "http", status: r.status });
// The body of an answer. One that breaks off on the way counts as no connection.
async function ghBody(r, asText) { try { return asText ? await r.text() : await r.json(); } catch { throw { code: "offline" }; } }
const refQ = (ref) => (ref ? "?ref=" + encodeURIComponent(ref) : "");
// The repository must exist, be reachable with the key, and be private.
async function ghCheck(conf) {
  const r = await ghCall(conf, "");
  if (r.status === 404) throw { code: "missing" };
  if (!r.ok) throw ghFail(r);
  const j = await ghBody(r);
  if (!j || j.private !== true) throw { code: "public" };
}
// One folder of the repository: { name: { sha, type } }, or null when it is not there.
async function ghList(conf, dir, ref) {
  const r = await ghCall(conf, "/contents/" + dir + refQ(ref));
  if (r.status === 404) return null;
  if (!r.ok) throw ghFail(r);
  const list = await ghBody(r), out = {};
  if (Array.isArray(list)) for (const x of list) if (x && typeof x.name === "string" && typeof x.sha === "string") out[x.name] = { sha: x.sha, type: x.type };
  return out;
}
// Every file of the copy with the name git gives it: { path: sha }, or null when GitHub holds no copy.
async function ghIndex(conf, ref) {
  const top = await ghList(conf, "data", ref);
  if (!top) return null;
  const out = {};
  if (top["base.json"] && top["base.json"].type === "file") out[C.BASE_FILE] = top["base.json"].sha;
  if (top.tx && top.tx.type === "dir") { const tx = (await ghList(conf, "data/tx", ref)) || {}; for (const n of Object.keys(tx)) if (/^\d{4}-\d{2}\.json$/.test(n) && tx[n].type === "file") out["data/tx/" + n] = tx[n].sha; }
  return Object.keys(out).length ? out : null;
}
// The text of one file. GitHub sends it inside its answer, encoded; a file over 1 MB comes as plain text on a second request.
async function ghRead(conf, path, ref) {
  const r = await ghCall(conf, "/contents/" + path + refQ(ref), { slow: true });
  if (!r.ok) throw ghFail(r);
  const j = await ghBody(r);
  if (j && j.encoding === "base64" && typeof j.content === "string") {
    try { const bin = atob(j.content.replace(/\s+/g, "")), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); } catch { throw { code: "bad" }; }
  }
  const raw = await ghCall(conf, "/contents/" + path + refQ(ref), { raw: true, slow: true });
  if (!raw.ok) throw ghFail(raw);
  return ghBody(raw, true);
}
// The records GitHub holds (at an earlier version when `ref` is given), read the way a backup file is read:
// { docs, files: { path: { sha, mark } }, tx }, or null when there is no copy.
async function ghPull(conf, ref, step) {
  const index = await ghIndex(conf, ref);
  if (!index) return null;
  const docs = {}, files = {}, paths = Object.keys(index).sort();
  for (let i = 0; i < paths.length; i++) {
    if (step) step(i + 1, paths.length);
    const text = await ghRead(conf, paths[i], ref), b = readBackup(text);
    if (!b) throw { code: "bad" };
    // a record found in two files (a set of writes that was cut short) counts where it belongs
    for (const k of Object.keys(b.docs)) if (!(k in docs) || C.fileOf(k, b.docs[k]) === paths[i]) docs[k] = b.docs[k];
    files[paths[i]] = { sha: index[paths[i]], mark: C.textMark(text) };
  }
  return { docs, files, tx: Object.keys(docs).filter((k) => k.startsWith("tx")).length };
}
// The versions GitHub has kept, newest first. A set of files written together counts once, at its last write.
async function ghVersions(conf, page, per) {
  const size = per || 50, r = await ghCall(conf, "/commits?path=data&per_page=" + size + "&page=" + (page || 1));
  if (r.status === 409) return { list: [], more: false };   // a repository with nothing in it yet has no history
  if (!r.ok) throw ghFail(r);
  const raw = await ghBody(r), arr = Array.isArray(raw) ? raw : [], list = [];
  for (const c of arr) {
    const sha = String((c && c.sha) || ""), first = String((c && c.commit && c.commit.message) || "").split("\n")[0].slice(0, 160);
    if (!/^[0-9a-f]{7,64}$/.test(sha)) continue;
    const part = /, part (\d+) of (\d+)/.exec(first);
    if (part && +part[1] < +part[2]) continue;
    const tag = /^(.*?)(?: \[FinTrack ([^\]]{1,24})\])?$/.exec(first);
    list.push({ sha, at: Date.parse(c.commit && c.commit.committer ? c.commit.committer.date : ""), msg: tag[1].replace(/, part \d+ of \d+/, ""), by: tag[2] || "" });
  }
  return { list, more: arr.length === size };
}
// The line under the note of each version: the month in figures, for a widget, which can read notes but not the records.
function monthLine() {
  try {
    const key = C.monthKey(todayStr()), D = debtData();
    return "\n\n" + C.monthNote(C.summarize(S.txs, key, S.display, S.rate, 0, norm), S.display, D && { paid: paidOnDebts(D, key), cur: D.cur }, S.rate, ls.get("sentSeen", 0), S.methods);
  } catch (e) { console.error(e); return ""; }   // a copy never waits for it
}
// Writes to GitHub every file that differs from what it holds. One run at a time; resolves to whether GitHub is now up to date.
function ghPush(force) {
  const conf = ghConf();
  if (!conf || S.dead || !store) return Promise.resolve(false);
  if (Gh.busy) return Gh.busy;
  if (Gh.inbox) return Gh.inbox.then(() => ghPush(force));   // GitHub wants one write at a time
  Gh.busy = (async () => {
    let ok = false;
    try {
      await 0;   // so that this run is on record as the one in progress before it can end
      const st = ghState();
      if (st.conflict) return false;
      if (!force && st.until && Date.now() < st.until) return false;   // GitHub asked to slow down
      const plan = ghPlan();
      if (!plan.length) { if (!st.at || st.err) ghSet({ at: st.at || Date.now(), err: null, errStatus: null, since: null }); return (ok = true); }
      if (force || !Gh.checked) { await ghCheck(conf); Gh.checked = true; }   // still there, and still private
      const why = Gh.why, files = { ...(st.files || {}) }, tried = { ...(st.tried || {}) };
      for (let i = 0; i < plan.length; i++) {
        const f = plan[i];
        if (i) await sleep(GH_GAP);
        Gh.step = [i + 1, plan.length]; ghPaint();
        const mine = await blobSha(f.text), was = tried[f.path] || [], base = files[f.path] ? files[f.path].sha : null;
        if (mine) { tried[f.path] = [...was.filter((x) => x !== mine), mine].slice(-6); ghSet({ tried }); }
        const message = (why ? why + ": " : "") + C.copyLabel(f.path) + (plan.length > 1 ? ", part " + (i + 1) + " of " + plan.length : "") + " [FinTrack " + VERSION + "]" + monthLine();
        const put = (sha) => ghCall(conf, "/contents/" + f.path, { method: "PUT", slow: true, body: { message, content: b64(f.text), ...(sha ? { sha } : {}) } });
        let r = await put(base), sha = null;
        if (r.status === 409 || r.status === 422 || r.status === 404) {
          // GitHub's file is not the one this phone last wrote, or it is gone
          if (r.status === 404) await ghCheck(conf);
          const cut = f.path.lastIndexOf("/"), list = await ghList(conf, f.path.slice(0, cut)), there = list && list[f.path.slice(cut + 1)] ? list[f.path.slice(cut + 1)].sha : null;
          if (there && there === mine) sha = there;               // an earlier try of this very text did arrive
          else if (!there) r = await put(null);                   // gone: write it anew
          else if (there === base) throw ghFail(r);               // the same file, refused all the same: try again later
          else if (was.includes(there)) r = await put(there);     // an earlier try of this phone arrived: write on top of it
          else { ghSet({ conflict: true, err: null, errStatus: null }); return false; }   // changed somewhere else: the owner chooses
        }
        if (!sha) {
          if (!r.ok) throw ghFail(r);
          const j = await ghBody(r);
          sha = j && j.content && typeof j.content.sha === "string" ? j.content.sha : null;
          if (!sha) throw ghFail(r);
        }
        files[f.path] = { sha, mark: f.mark }; delete tried[f.path];
        ghSet({ files, tried });
      }
      if (Gh.why === why) Gh.why = null;
      ghSet({ at: Date.now(), err: null, errStatus: null, since: null, until: null, backoff: null, conflict: false });
      return (ok = true);
    } catch (e) {
      const code = (e && e.code) || "http", st = ghState(), patch = { err: code, errStatus: (e && e.status) || null, since: st.since || Date.now() };
      if (code === "busy") {   // wait as long as GitHub said; with no word from it, a minute, then twice as long each time, up to half an hour
        patch.backoff = Math.min(Math.max((st.backoff || 30000) * 2, 60000), 30 * 60000);
        patch.until = Date.now() + (e.wait != null ? Math.min(Math.max(e.wait, 5000), 3600000) + 1000 : patch.backoff);
      }
      if (code === "public" || code === "missing") Gh.checked = false;
      ghSet(patch);
      return false;
    } finally {
      Gh.busy = null; Gh.step = null;
      ghPaint(); renderNotice();
      if (ok && ghNeedsCopy()) ghSoon(600);   // something changed while the copy was on its way
    }
  })();
  return Gh.busy;
}
function ghSoon(ms) {
  if (!ghConf()) return;
  clearTimeout(Gh.timer);
  Gh.timer = setTimeout(() => { if (ghNeedsCopy()) ghPush(); }, ms == null ? 1200 : ms);
}
function ghStart() {
  if (DEMO || S.dead) return;
  store.onChange(() => { Gh.rev++; ghSoon(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (ghNeedsCopy()) ghPush(); } else { inboxTake(); ghSoon(400); } });
  addEventListener("online", () => { inboxTake(); ghSoon(400); });
  Gh.tick = setInterval(() => { if (!document.hidden && ghNeedsCopy()) ghPush(); }, 60000);
  inboxTake();
  ghSoon(500);
}
// ----- changes left in the repository -----
// The folder "inbox" of the same private repository is the way in for changes prepared elsewhere, such as in a chat with
// Claude. Each file there is taken in once: a restore point first, then the whole change or none of it, then the file is
// removed. The month screen says what was done until that is acknowledged, and offers to undo it.
const IN_DIR = "inbox";
async function inboxTake() {
  const conf = ghConf();
  if (!conf || S.dead || !store || Gh.inbox || ghState().conflict || Date.now() - Gh.looked < 15000) return;
  Gh.looked = Date.now();
  while (Gh.busy) await Gh.busy;
  if (Gh.inbox) return;
  const turn = (f) => (Gh.inbox = f(conf).catch((e) => { if (!(e && e.code)) console.error(e); }).finally(() => { Gh.inbox = null; }));
  await turn(inboxRun);
  // the files of expenses go only after the copy holds them, so that each is always in one place or the other
  if (Gh.sent.length) { if (ghNeedsCopy()) await ghPush(); while (Gh.busy) await Gh.busy; if (!ghNeedsCopy() && !Gh.inbox) await turn(sentClear); }
  if (ghNeedsCopy()) ghSoon(600);
}
async function inboxRun(conf) {
  Gh.sent = [];
  const asked = Date.now(), dir = await ghList(conf, IN_DIR);
  let odd = null;
  if (dir) await changesRun(conf, dir).catch((e) => { odd = e; });   // a change that is stuck does not hold up the expenses
  if (dir && dir.expenses && dir.expenses.type === "dir") await sentRun(conf);
  ls.set("sentSeen", asked);   // every expense that was in the folder by then is among the records
  if (odd) throw odd;
}
async function changesRun(conf, dir) {
  const names = Object.keys(dir).filter((n) => dir[n].type === "file" && /^[\w.-]{1,100}\.json$/.test(n)).sort(), title = {};
  for (const name of names) {
    const { sha } = dir[name], done = ls.get("inboxDone", []);
    title[name] = name;
    if (done.includes(sha)) continue;   // taken in before, only not removed yet
    const c = C.cleanChange(await ghRead(conf, IN_DIR + "/" + name));
    let note = null;
    if (!c) note = { title: name, bad: true };
    else {
      title[name] = c.title;
      let plan = C.changePlan(c, store.get);
      if (plan.apply.length) {
        const point = await points.add("change", "Before: " + c.title);
        if (!point) return;   // no way back, no change: it stays in the inbox for the next time
        plan = C.changePlan(c, store.get);   // the records may have moved while the point was written
        if (plan.apply.length) { await store.batch(plan.apply); note = { title: c.title, paths: plan.apply.map(([p]) => p), point }; }
      }
      if (plan.clash.length) note = { title: c.title, clash: true };
    }
    ls.set("inboxDone", [...done, sha].slice(-60));
    if (note) { ls.set("inboxNotes", [...ls.get("inboxNotes", []), note].slice(-10)); renderNotice(); }
  }
  for (const name of names) {
    const r = await ghCall(conf, "/contents/" + IN_DIR + "/" + name, { method: "DELETE", body: { message: "Taken in: " + title[name] + " [FinTrack " + VERSION + "]", sha: dir[name].sha } });
    if (!r.ok && r.status !== 404) throw ghFail(r);
    ls.set("inboxDone", ls.get("inboxDone", []).filter((x) => x !== dir[name].sha));   // gone: the same file put there again counts again
    await sleep(GH_GAP);
  }
}
// ----- expenses from a widget -----
// The folder "expenses" inside the inbox holds one small file for each expense written down outside the app. Each becomes an
// expense like any other, with today's rate and the cashback of its card, and needs no restore point: it can be changed or
// deleted like the rest, and the message that says it was added can take it back.
const SENT_DIR = IN_DIR + "/expenses";
// What pays for an expense that does not say: the account of the latest one in the same currency, cash aside, or else the
// first account in that currency.
function usualMethod(cur) {
  const card = (m) => !!m && m.kind !== "cash", late = S.txs.find((t) => !t.rec && t.currency === cur && card(methodOf(t.method))), last = methodOf(ls.get("method", null));
  return late ? methodOf(late.method) : card(last) && last.currency === cur ? last : S.methods.find((m) => card(m) && m.currency === cur) || methodOf(defaultMethod());
}
async function sentRun(conf) {
  const dir = (await ghList(conf, SENT_DIR)) || {}, names = Object.keys(dir).filter((n) => dir[n].type === "file" && C.SENT_FILE.test(n)).sort();
  const done = ls.get("sentDone", []), fresh = names.filter((n) => !done.includes(n)), sent = [], bad = [], changes = [];
  for (let i = 0; i < fresh.length; i += 6) {   // a few at a time: reading does not need to wait its turn
    const some = fresh.slice(i, i + 6), texts = await Promise.all(some.map((n) => ghRead(conf, SENT_DIR + "/" + n)));
    some.forEach((n, k) => { const e = C.cleanSent(n.slice(0, -5), texts[k]); if (e) sent.push(e); else bad.push(n); });
  }
  const known = new Set(S.txs.map((t) => t.id)), today = todayStr();
  for (const e of sent) {
    if (known.has(e.id)) continue;   // the same expense, sent again because its answer was lost
    const ty = C.meant(S.types, e.type), type = ty ? ty.id : "other", date = e.date > today ? today : e.date;
    const m = e.method ? C.paidBy(S.methods, e.method, e.methodCurrency) : usualMethod(e.currency), left = e.method && !m ? "Paid by " + (e.method === "credit" ? "credit card" : e.method) : "";   // an account FinTrack does not have: left open, and said in the note
    const data = { amount: e.amount, currency: e.currency, type, note: e.note || [ty ? "" : e.type, left].filter(Boolean).join(", ").slice(0, 60), date, rate: S.rate || null, createdAt: e.at || Date.now() };
    if (m) { data.method = m.id; data.cb = C.cbDefault(m, type); }
    changes.push(["tx" + date.slice(0, 4) + "/" + e.id, data]);
  }
  if (changes.length) await store.batch(changes);
  ls.set("sentDone", [...done, ...fresh].slice(-500));
  if (bad.length) { ls.set("inboxNotes", [...ls.get("inboxNotes", []), ...bad.map((title) => ({ title, bad: true }))].slice(-10)); renderNotice(); }
  Gh.sent = names.map((n) => [n, dir[n].sha]);
  if (changes.length) sentSay(changes);
}
function sentSay(changes) {
  const sums = {}, one = changes.length === 1 ? changes[0][1] : null;
  for (const [, d] of changes) sums[d.currency] = (sums[d.currency] || 0) + d.amount;
  const total = Object.keys(sums).sort().reverse().map((c) => C.fmt(C.round2(sums[c]), c).replace(" ", "\u00a0")).join(" and ");   // riyals first; an amount never breaks over two lines
  toast(one ? "Added from your widget: " + total + " in " + typeOf(one.type).name + (one.method ? "" : ", with no account yet") : "Added " + changes.length + " expenses from your widget: " + total, () => store.batch(changes.map(([p]) => [p, undefined])).catch(saveFailed));
}
// Removes the files of the expenses taken in, all in one commit.
async function sentClear(conf) {
  const gone = Gh.sent, n = gone.length, message = "Taken in: " + n + (n === 1 ? " expense" : " expenses") + " [FinTrack " + VERSION + "]";
  Gh.sent = [];
  if (n > 1) return ghDrop(conf, gone.map(([name]) => SENT_DIR + "/" + name), message);
  const r = await ghCall(conf, "/contents/" + SENT_DIR + "/" + gone[0][0], { method: "DELETE", body: { message, sha: gone[0][1] } });
  if (!r.ok && r.status !== 404) throw ghFail(r);
}
// Several files removed in one commit, written on top of the newest one. When something else was written meanwhile, such as one
// more expense, GitHub refuses it and nothing is removed: the next look does it.
async function ghDrop(conf, paths, message) {
  const ask = async (path, body, method) => { const r = await ghCall(conf, path, body ? { method: method || "POST", body } : {}); if (!r.ok) throw ghFail(r); return ghBody(r); };
  const branch = encodeURI(String((await ask("")).default_branch)), head = (await ask("/git/ref/heads/" + branch)).object.sha, base = (await ask("/git/commits/" + head)).tree.sha;
  const tree = await ask("/git/trees", { base_tree: base, tree: paths.map((path) => ({ path, mode: "100644", type: "blob", sha: null })) });
  const made = await ask("/git/commits", { message, tree: tree.sha, parents: [head] });
  await ask("/git/refs/heads/" + branch, { sha: made.sha, force: false }, "PATCH");
}
// What the month screen says about the changes not acknowledged yet, the newest first, so that undoing one after another
// walks back the way they came; or null.
function inboxSays() {
  const n = DEMO ? null : ls.get("inboxNotes", []).slice(-1)[0];
  if (!n) return null;
  const next = () => { ls.set("inboxNotes", ls.get("inboxNotes", []).slice(0, -1)); renderNotice(); };
  if (n.bad) return { text: "A file in the inbox of your repository could not be read, so nothing was changed: " + n.title + ".", act: ["OK", next] };
  if (n.clash) return { text: "A change left in your repository did not fit your records as they are now, so nothing was changed: " + n.title + ".", act: ["OK", next] };
  return { text: "Changed from your repository: " + n.title + ". " + n.paths.length + (n.paths.length === 1 ? " record." : " records."), act: ["OK", next],
    alt: n.point ? ["Undo", async () => {
      try {
        const docs = await points.get(n.point);
        if (!docs) { toast("That restore point is no longer there"); return; }
        await points.add("restore", "Before undoing: " + n.title);
        await store.batch(n.paths.map((p) => [p, docs[p]]));   // a record the change had added goes away again
        next(); toast("Undone");
      } catch (e) { saveFailed(e); }
    }] : null };
}
// What to say about the copy: { text, tone } or null when no repository is connected.
function ghStatus() {
  if (!ghConf()) return null;
  const st = ghState(), last = st.at ? "Last copy: " + whenLabel(st.at) + "." : "No copy yet.";
  if (st.conflict) return { tone: "bad", text: "The copy on GitHub was changed somewhere else. Choose which records to keep." };
  if (Gh.busy) return { tone: "", text: Gh.step && Gh.step[1] > 1 ? "Copying " + Gh.step[0] + " of " + Gh.step[1] + "\u2026" : "Copying\u2026" };
  if (st.err === "auth") return { tone: "bad", text: "GitHub no longer accepts the access key, so nothing is being copied. " + last };
  if (st.err === "denied" || st.err === "missing" || st.err === "public") return { tone: "bad", text: GH_SAYS[st.err] + " " + last };
  if (ghNeedsCopy()) return { tone: "", text: (st.err === "offline" ? "Waiting for a connection. " : st.err === "busy" ? "GitHub asked to slow down; it will be tried again. " : st.err ? "The last try failed; it will be tried again. " : "Changes are waiting to be copied. ") + last };
  return { tone: "ok", text: "Up to date. " + last };
}
function ghPaint(force) {
  const box = $("ghBox");
  if (!box || (!force && S.sheet !== "set")) return;
  box.hidden = S.dead;
  const conf = ghConf(), s = ghStatus(), st = ghState();
  const about = "A copy of your records in a private GitHub repository of yours, written again after every change. GitHub keeps every earlier version.";
  if (DEMO) { fill(box, h("h3", {}, "Copy on GitHub"), h("p", { class: "cap" }, about), h("p", { class: "cap", id: "ghDemo" }, "Not in the preview: it has no records of its own to copy.")); return; }
  if (!conf) {
    fill(box, h("h3", {}, "Copy on GitHub"), h("p", { class: "cap", id: "ghAbout" }, about + " Turning it on sends your records from this phone to that repository."),
      h("button", { class: "btn wide", type: "button", id: "ghConnect", onclick: ghAskConnect }, "Connect a repository"));
    return;
  }
  fill(box, h("h3", {}, "Copy on GitHub"),
    h("p", { class: "cap", id: "ghRepoName" }, conf.repo + " (private)"),
    h("p", { class: "cap" + (s.tone === "bad" ? " bad" : ""), id: "ghStat", role: "status" }, s.text),
    h("p", { class: "cap" }, "Expenses from a widget and changes left in its inbox folder are taken in when FinTrack opens, the changes with a restore point first."),
    st.conflict ? h("button", { class: "btn primary wide", type: "button", id: "ghChoose", onclick: () => ghAskChoose() }, "Choose which to keep") : null,
    !st.conflict && (st.err === "auth" || st.err === "denied") ? h("button", { class: "btn primary wide", type: "button", id: "ghRekey", onclick: ghAskConnect }, "Enter a new key") : null,
    h("div", { class: "acts" }, h("button", { class: "btn", type: "button", id: "ghNow", disabled: !!st.conflict, onclick: async () => { const ok = await ghPush(true); toast(ok ? "Copied to GitHub" : "Not copied. " + (ghStatus() || { text: "" }).text); } }, "Copy now"),
      h("button", { class: "btn", type: "button", id: "ghOlder", onclick: ghAskVersions }, "Earlier versions")),
    st.conflict || ["auth", "denied", "missing", "public"].includes(st.err) ? null : h("button", { class: "link", type: "button", id: "ghMove", onclick: ghAskMove }, "New icon or phone"),
    h("button", { class: "link", type: "button", id: "ghOff", onclick: ghAskOff }, "Disconnect"));
}
// ----- from one FinTrack to another -----
// Text on the clipboard. Some browsers refuse the first way, so the older one is there behind it.
async function toClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the older way */ }
  const t = h("textarea", { readOnly: true, value: text, "aria-hidden": "true", style: "position:fixed;left:0;top:0;opacity:0" });
  let ok = false;
  document.body.append(t);
  try { t.select(); t.setSelectionRange(0, text.length); ok = document.execCommand("copy"); } catch { /* neither way */ }
  t.remove();
  return ok;
}
// The side that has the records: it copies its connection, once the repository holds everything entered here.
function ghAskMove() {
  const line = () => {
    const c = ghConf(), prefs = {};
    for (const k of C.LINK_PREFS) prefs[k] = ls.get(k, null);
    return C.linkLine(c.repo, c.token, prefs);
  };
  const act = async (e) => {
    const b = e.currentTarget;
    if (await toClipboard(line())) { b.textContent = "Copied. Now open the new FinTrack"; formErr(""); } else formErr("Nothing was copied. Tap Copy again.");
  };
  const ready = async () => {
    const b = $("ghMoveCopy");
    b.disabled = true; formErr("");
    if (ghNeedsCopy()) { b.textContent = "Copying the last changes\u2026"; await ghPush(true); }
    if (!b.isConnected) return;
    const late = !ghConf() || ghNeedsCopy();
    b.disabled = false; b.textContent = late ? "Try again" : "Copy"; b.onclick = late ? ready : act;
    if (late) formErr("Your last changes are not on GitHub yet, so the new FinTrack would not get them. " + (ghStatus() || { text: "" }).text);
  };
  panel("New icon or phone", () => [
    h("p", { class: "cap" }, "A FinTrack you have just added to the Home Screen, here or on another phone, starts empty. This gives it your connection, and it loads these records from GitHub."),
    h("ol", { class: "steps" }, h("li", {}, "Tap Copy."), h("li", {}, "Open the new FinTrack, tap Bring my records, then Paste."), h("li", {}, "Once your records are there, delete the old icon.")),
    h("p", { class: "cap" }, "What is copied holds your access key, so paste it only into FinTrack."),
    errLine(),
    h("button", { class: "btn primary wide", type: "button", id: "ghMoveCopy", disabled: true }, "Copy")]);
  ready();
}
// The side that starts empty: nothing entered, no copy connected, and opened as an app, since what Safari keeps stays in Safari.
const isFresh = () => !S.txs.length && !S.entries.length && !S.moves.length && !S.debts.length && !S.recs.length;
function canBring() { return !DEMO && !S.dead && !S.install && !ghConf() && isFresh(); }
// The iPhone asks before a page may read the clipboard, right where the finger was.
async function ghBring() {
  let text = "";
  try { text = await navigator.clipboard.readText(); } catch { /* refused, or nothing there */ }
  const link = C.readLink(text);
  if (S.sheet !== "form" || !$("ghKey")) ghAskConnect();
  if (!link) return formErr((text ? "What was pasted is not from FinTrack." : "Nothing was pasted.") + " In your other FinTrack open Settings, New icon or phone, tap Copy, then come back and tap Paste.");
  $("ghRepo").value = link.repo; $("ghKey").value = link.key;
  return ghConnect(link);
}
async function ghBrought(theirs, link) {
  for (const k in link.prefs) ls.set(k, link.prefs[k]);
  S.display = ls.get("display", "SAR") === "EUR" ? "EUR" : "SAR";
  await ghLoad(theirs);
  const n = (label, v) => [h("dt", {}, label), h("dd", {}, String(v))];
  panel("Your records are here", () => [
    h("dl", { class: "dl", id: "ghGot" }, n("Accounts and cards", S.methods.length), n("Debts", S.debts.length), n("Expenses", S.txs.length)),
    h("p", { class: "cap" }, "This FinTrack is connected and copies by itself from now on. You can delete the old icon."),
    errLine(),
    h("button", { class: "btn primary wide", type: "button", id: "ghGotOk", onclick: () => { toClipboard("FinTrack"); closeSheet(); } }, "Done")], null);   // the tap also takes the key off the clipboard
}
// Puts the records of the copy on this phone in place of its own, which are kept as a restore point.
async function ghLoad(theirs) {
  await points.add("restore", "Before loading the copy from GitHub");
  await store.replaceAll(theirs.docs);
  ghSet({ files: theirs.files, conflict: false, err: null, errStatus: null, at: Date.now() });
  await ensureDefaults();
  ghSoon(300); renderNotice();
}
function ghAskConnect() {
  const conf = ghConf();
  panel(conf ? "New access key" : "Connect a repository", () => [
    conf ? null : h("button", { class: "btn wide", type: "button", id: "ghPaste", onclick: ghBring }, "Paste from my other FinTrack"),
    conf ? null : h("p", { class: "cap" }, "In the other one: Settings, New icon or phone, Copy. Without another one, fill these in:"),
    field("Repository", h("input", { id: "ghRepo", class: "inp", type: "text", value: conf ? conf.repo : "", readOnly: !!conf, placeholder: "name/fintrack-data", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: false, maxLength: 140 }), conf ? "To copy to another repository, disconnect first." : "The private repository that will hold the copy, written as name/repository."),
    field("Access key", h("input", { id: "ghKey", class: "inp", type: "password", value: "", placeholder: "Paste the key", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: false, maxLength: 4000 }), "A fine-grained key limited to that one repository, with Contents: Read and write. You make it on github.com: Settings, Developer settings, Personal access tokens, Fine-grained tokens. It stays in this phone's settings and is never part of a backup or of the copy."),
    errLine(), h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: () => ghConnect() }, "Connect")]);
}
async function ghConnect(given) {
  const link = given || (ghConf() ? null : C.readLink($("ghKey").value));   // the line can also be pasted by hand into the field of the key
  if (link) { $("ghRepo").value = link.repo; $("ghKey").value = link.key; }
  const repo = $("ghRepo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, ""), token = $("ghKey").value.trim(), b = $("fSave");
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(repo)) return formErr("Write the repository as name/repository.");
  if (!token) return formErr("Paste the access key.");
  if (!/^[\x21-\x7e]{8,400}$/.test(token)) return formErr("That does not look like an access key. Copy it again from GitHub.");
  const conf = { repo, token }, old = ghConf(), fail = (e) => { b.disabled = false; b.textContent = "Connect"; formErr(ghSays(e)); };
  b.disabled = true; b.textContent = "Checking\u2026";
  try { await ghCheck(conf); } catch (e) { return fail(e); }
  if (old && old.repo.toLowerCase() === repo.toLowerCase()) {
    // a new key for the repository already in use: what this phone knows about the copy still holds
    ls.set("gh", conf); ghSet({ err: null, errStatus: null, until: null, backoff: null }); Gh.checked = true;
    const done = await ghPush(true);
    backToSettings(); toast(done ? "New key saved. The copy is up to date." : "New key saved. " + (ghStatus() || { text: "" }).text); renderNotice();
    return;
  }
  let theirs = null;
  try { theirs = await ghPull(conf, null, (n, of) => { b.textContent = "Reading " + n + " of " + of + "\u2026"; }); } catch (e) { return fail(e); }
  ls.set("gh", conf); Gh.checked = true;
  if (theirs) {
    // GitHub already holds a copy: nothing is written until it is known to match, or the owner has chosen which records to keep
    if (C.docsMark(theirs.docs) === C.docsMark(store.all())) { ls.set("ghState", { files: theirs.files, at: Date.now() }); ghSoon(300); backToSettings(); toast("Connected. GitHub already holds these records."); return; }
    if (link && isFresh()) {   // handed over by the other FinTrack, and nothing here to lose: no question to ask
      ls.set("ghState", { files: theirs.files, conflict: true });   // until they are loaded, nothing of this empty phone is copied over them
      try { return await ghBrought(theirs, link); } catch { return ghAskChoose(theirs); }
    }
    ls.set("ghState", { files: theirs.files, conflict: true });
    return ghAskChoose(theirs);
  }
  ls.set("ghState", { files: {} });
  Gh.why = "First copy"; b.textContent = "Copying\u2026";
  if (await ghPush(true)) { backToSettings(); toast("Connected. First copy saved."); return; }
  const st = ghState();
  if ((st.err === "denied" || st.err === "auth" || st.err === "missing" || st.err === "public") && !Object.keys(st.files || {}).length) { ls.del("gh"); ls.del("ghState"); Gh.why = null; Gh.checked = false; renderNotice(); return fail({ code: st.err }); }   // nothing was written: the form says why
  backToSettings(); toast("Connected. The first copy will finish when GitHub can be reached.");
}
// GitHub holds records this phone did not write: the owner picks which set goes on.
async function ghAskChoose(given) {
  const conf = ghConf();
  if (!conf) return;
  let theirs = given || null, fail = null, when = NaN;
  if (!theirs) { try { theirs = await ghPull(conf); } catch (e) { fail = e; } }
  if (!fail && !theirs) { ghSet({ conflict: false, files: {} }); ghSoon(200); backToSettings(); return; }   // nothing there after all
  if (!fail && C.docsMark(theirs.docs) === C.docsMark(store.all())) { ghSet({ files: theirs.files, conflict: false, err: null, errStatus: null, at: Date.now() }); ghSoon(200); backToSettings(); toast("The copy on GitHub matches this phone"); renderNotice(); return; }
  if (!fail) { try { const v = await ghVersions(conf, 1, 1); when = v.list.length ? v.list[0].at : NaN; } catch { when = NaN; } }
  const mine = S.txs.length, fresh = isFresh();
  // GitHub's files as they are now become the base: whatever differs on this phone is written over them
  const useMine = async (files) => {
    ghSet({ files, conflict: false, err: null, errStatus: null }); Gh.why = "Records from this phone replace the copy";
    if (await ghPush(true)) { backToSettings(); toast("This phone's records are now the copy"); renderNotice(); return true; }
    formErr((ghStatus() || { text: "Not copied." }).text); return false;
  };
  if (fail && fail.code === "bad") {
    // the copy cannot be read as records, so there is nothing to load: it can be replaced, or left alone
    panel("The copy cannot be read", () => [
      h("p", { class: "cap", id: "ghChooseErr" }, GH_SAYS.bad + " It may have been edited by hand. Its earlier versions are still on GitHub."),
      errLine(), confirmBtn("Replace it with this phone's records", async () => {
        let index = null;
        try { index = await ghIndex(conf); } catch (e) { formErr(ghSays(e)); return false; }
        const files = {}; for (const f of Object.keys(index || {})) files[f] = { sha: index[f], mark: "?" };
        return useMine(files);
      }, "cloud")]);
    return;
  }
  panel("Two sets of records", () => fail ? [h("p", { class: "cap", id: "ghChooseErr" }, ghSays(fail)), errLine(), h("button", { class: "btn wide", type: "button", onclick: () => ghAskChoose() }, "Try again")] : [
    h("dl", { class: "dl" }, h("dt", {}, "On GitHub"), h("dd", { id: "ghTheirs" }, theirs.tx + (theirs.tx === 1 ? " expense" : " expenses") + (isFinite(when) ? ", last changed " + whenLabel(when) : "")),
      h("dt", {}, "On this phone"), h("dd", { id: "ghMine" }, fresh ? "Nothing entered yet" : mine + (mine === 1 ? " expense" : " expenses"))),
    h("p", { class: "cap" }, "Pick the set that goes on. The other is not lost: this phone's records are kept as a restore point, and GitHub keeps its earlier versions."),
    errLine(),
    h("button", { class: "btn wide" + (fresh ? " primary" : ""), type: "button", id: "ghUseTheirs", onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        await ghLoad(theirs);
        backToSettings(); toast("Loaded the records from GitHub");
      } catch (x) { btn.disabled = false; formErr(x && x.code === "quota_exceeded" ? "Storage on this device is full." : "Couldn't load them. Try again."); }
    } }, "Load GitHub's records onto this phone"),
    fresh ? confirmBtn("Replace GitHub's copy with this empty phone", () => useMine(theirs.files), "cloud")
      : h("button", { class: "btn wide primary", type: "button", id: "ghUseMine", onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; if (!(await useMine(theirs.files))) btn.disabled = false; } }, "Keep this phone's records")]);
}
async function ghAskVersions() {
  const conf = ghConf();
  if (!conf) return;
  const items = [];
  let page = 0, more = false, fail = null;
  const load = async () => { try { const v = await ghVersions(conf, ++page); items.push(...v.list); more = v.more; fail = null; } catch (e) { fail = e; page--; } };
  const row = (v, i) => h("button", { class: "row", type: "button", onclick: () => ghAskVersion(v, i === 0) },
    h("span", { class: "badge" }, icon("cloud")),
    h("span", { class: "nm" }, h("span", { class: "t1" }, isFinite(v.at) ? whenLabel(v.at).replace(/^./, (c) => c.toUpperCase()) : "Unknown time"), h("span", { class: "t2" }, h("span", {}, v.msg))),
    i === 0 ? h("span", { class: "amt" }, h("small", { class: "cost" }, "latest")) : null);
  const show = () => panel("Earlier versions", () => fail && !items.length ? [h("p", { class: "cap", id: "ghVerErr" }, ghSays(fail)), errLine()] : !items.length ? [h("p", { class: "cap", id: "ghVerNone" }, "GitHub holds no version yet."), errLine()] : [
    h("p", { class: "cap" }, "The copies GitHub has kept, newest first. Going back to one replaces the records on this phone; they are kept as a restore point first."),
    h("div", { class: "group", id: "ghVerList" }, items.map(row)),
    errLine(),
    more ? h("button", { class: "btn wide", type: "button", id: "ghVerMore", onclick: async (e) => { e.currentTarget.disabled = true; await load(); show(); if (fail) formErr(ghSays(fail)); } }, "Show older") : null]);
  panel("Earlier versions", () => [h("p", { class: "cap", id: "ghVerWait", role: "status" }, "Reading the list from GitHub\u2026"), errLine()]);
  await load();
  if (S.sheet === "form" && $("ghVerWait")) show();   // still on that screen
}
function ghAskVersion(v, latest) {
  panel("Version on GitHub", () => [
    h("dl", { class: "dl" }, h("dt", {}, "Copied"), h("dd", {}, isFinite(v.at) ? whenLabel(v.at) : "Unknown time"), h("dt", {}, "What changed"), h("dd", {}, v.msg), v.by ? h("dt", {}, "Written by") : null, v.by ? h("dd", {}, "FinTrack " + v.by) : null),
    h("p", { class: "cap" }, "Going back replaces the records on this phone with the copy as it was then" + (latest ? "" : ", and that becomes the newest copy on GitHub") + ". The records as they are now are kept as a restore point first."),
    errLine(), confirmBtn("Go back to this version", async () => {
      let b = null;
      try { b = await ghPull(ghConf(), v.sha); } catch (e) { formErr(ghSays(e)); return false; }
      if (!b) { formErr("That version holds no records."); return false; }
      await points.add("restore", "Before going back to a version from GitHub");
      Gh.why = "Went back to the copy of " + (isFinite(v.at) ? C.dateLong(C.ymd(new Date(v.at))) : "an earlier day");
      await store.replaceAll(b.docs); await ensureDefaults();
      closeSheet(); toast("Records put back");
    }, "clock")]);
}
function ghAskOff() {
  panel("Disconnect", () => [
    h("p", { class: "cap" }, "FinTrack forgets the access key and stops copying. The copy and its versions stay on GitHub as they are; delete the repository there if you want them gone."),
    errLine(), confirmBtn("Disconnect from GitHub", async () => { clearTimeout(Gh.timer); ls.del("gh"); ls.del("ghState"); Gh.why = null; Gh.checked = false; backToSettings(); toast("Disconnected"); renderNotice(); }, null)]);
}

// ----- monthly subscriptions -----
const recData = (r) => ({ name: r.name, amount: r.amount, currency: r.currency, day: r.day, type: r.type, method: r.method, start: r.start, end: r.end, last: r.last, createdAt: r.createdAt });
// Adds the expense of every subscription whose day has come, for each month still missing.
let recBusy = false;   // two runs at once would each add the same expenses
async function postRecurring(quiet) {
  if (S.dead || !store || recBusy) return;
  const today = todayStr(), changes = [], names = [];
  let n = 0;
  for (const it of S.recs) {
    const due = C.recurringDue(it, today);
    if (!due.length) continue;
    const m = methodOf(it.method), type = norm(it.type);
    for (const d of due) {
      const data = { amount: it.amount, currency: it.currency, type, note: it.name, date: d.date, rate: S.rate || null, createdAt: Date.now() + n, rec: it.id };
      if (m) { data.method = m.id; data.cb = C.cbDefault(m, type); }
      changes.push(["tx" + d.date.slice(0, 4) + "/" + store.id() + n, data]);
      n++;
    }
    changes.push(["recurring/" + it.id, { ...recData(it), last: due[due.length - 1].key }]);
    names.push(it.name + ", " + C.fmt(it.amount, it.currency));
  }
  if (!changes.length) return;
  recBusy = true;
  try { await store.batch(changes); if (!quiet) toast(n === 1 ? "Added " + names[0] : "Added " + n + " subscription expenses"); } catch (e) { console.error(e); } finally { recBusy = false; }
}
// The row at the top of the Expenses tab that opens the subscriptions: how many run this month and what they add up to.
function recEntry() {
  const key = C.monthKey(todayStr()), cur = S.display, tot = C.recurringTotal(S.recs, key, cur, S.rate), active = tot.n + tot.missing;
  const totO = C.recurringTotal(S.recs, key, otherCur(cur), S.rate);
  const sub = !S.recs.length ? "None yet" : active ? "Monthly, " + active + " active" : "None active this month";
  return h("div", { class: "group" }, h("button", { class: "row", type: "button", id: "lRecs", onclick: () => openRecs() },
    h("span", { class: "badge" }, icon("repeat")),
    h("span", { class: "nm" }, h("span", { class: "t1" }, "Subscriptions"), h("span", { class: "t2" }, h("span", {}, sub))),
    active && !tot.missing ? h("span", { class: "amt" }, C.fmt(tot.sum, cur), totO.missing ? null : altSpan(totO.sum, otherCur(cur))) : null));
}
// The list of subscriptions, in the form sheet. Its close button closes the sheet; a subscription's form leads back here.
function openRecs() { panel("Monthly subscriptions", recBody, null); S.form.recs = true; }
function recBody() {
  const key = C.monthKey(todayStr()), tot = C.recurringTotal(S.recs, key, S.display, S.rate);
  return [h("p", { class: "cap", id: "recCap" }, S.recs.length ? (tot.n ? C.fmt(tot.sum, S.display) + " a month" + (tot.missing ? ", without " + tot.missing + " in another currency (set the euro rate)" : "") + ". " : "") + "FinTrack adds each one as an expense on its day."
      : "Things charged every month, such as a streaming plan. FinTrack adds each one as an expense on its day."),
    S.recs.length ? h("div", { class: "group", id: "recList" }, S.recs.map((r) => {
      const m = methodOf(r.method), ended = r.end && r.end < key, bits = ["Day " + r.day, m ? m.name : null, ended ? "ended " + C.monthLabel(r.end) : r.end ? "until " + C.monthLabel(r.end) : r.start > key ? "from " + C.monthLabel(r.start) : null].filter(Boolean);
      return h("button", { class: "row" + (ended ? " off" : ""), type: "button", onclick: () => askRec(r) },
        h("span", { class: "badge" }, icon(typeOf(norm(r.type)).icon)),
        h("span", { class: "nm" }, h("span", { class: "t1" }, r.name), h("span", { class: "t2" }, h("span", {}, bits.join(", ")))),
        h("span", { class: "amt" }, C.fmt(r.amount, r.currency), altFrom(r.amount, r.currency)));
    })) : null,
    h("button", { class: "btn primary wide", type: "button", id: "recAdd", onclick: () => askRec(null) }, "Add a subscription")];
}
function askRec(rec) {
  const today = todayStr(), key = C.monthKey(today), edit = !!rec, stop = edit && key < rec.start ? rec.start : key;   // one that has not started yet runs its first month
  const subs = S.types.find((t) => t.id === "subs" && !t.hidden);
  const f = { cur: edit ? rec.currency : "SAR", method: edit ? (methodOf(rec.method) ? rec.method : "") : defaultMethod(), type: edit ? norm(rec.type) : subs ? "subs" : "other", start: "this" };
  const first = () => {   // the date of the first expense, as the form stands
    const day = Math.round(Number($("rcDay").value));
    if (!(day >= 1 && day <= 31)) return null;
    const k = f.start === "next" ? C.addMonths(key, 1) : key;
    return C.recurringDate({ day }, k);
  };
  const say = () => {
    const el = $("rcFirst"); if (!el) return;
    const d = first();
    el.textContent = !d ? "" : d <= today ? "First expense: " + C.dateLong(d) + ". It is added as soon as you save." : "First expense: " + C.dateLong(d) + ".";
  };
  panel(edit ? "Subscription" : "New subscription", () => [
    field("Name", h("input", { id: "rcName", class: "inp", type: "text", maxLength: 40, autocomplete: "off", value: edit ? rec.name : "", placeholder: "What is charged" })),
    field("Amount a month", numInput("rcAmt", edit ? rec.amount : "")),
    h("div", { class: "f" }, h("span", {}, "Currency"), chipPick([{ id: "SAR", name: "Riyals" }, { id: "EUR", name: "Euros" }], f.cur, (v) => { f.cur = v; }, "Currency", "rcCur")),
    field("Day of the month", h("input", { id: "rcDay", class: "inp", type: "text", inputMode: "numeric", maxLength: 2, autocomplete: "off", value: edit ? String(rec.day) : String(+today.slice(8, 10)), oninput: say }), "From 1 to 31. In a shorter month it falls on the last day."),
    h("div", { class: "f" }, h("span", {}, "Paid with"), chipPick(S.methods.map((m) => ({ id: m.id, name: m.name, dot: mcolor(m) })).concat([{ id: "", name: "Not set" }]), f.method, (v) => { f.method = v; }, "Paid with", "rcMethod")),
    h("div", { class: "f" }, h("span", {}, "Type"), chipPick(S.types.filter((t) => !t.hidden || t.id === f.type).map((t) => ({ id: t.id, name: t.name })), f.type, (v) => { f.type = v; }, "Type", "rcType")),
    edit ? null : h("div", { class: "f" }, h("span", {}, "Starts"), chipPick([{ id: "this", name: "This month" }, { id: "next", name: "Next month" }], f.start, (v) => { f.start = v; say(); }, "Starts", "rcStart")),
    edit ? h("p", { class: "cap", id: "rcInfo" }, "Running since " + C.monthLabel(rec.start) + (rec.end ? ", until " + C.monthLabel(rec.end) : "") + ". Changes apply to the expenses still to come.") : h("p", { class: "cap", id: "rcFirst", role: "status" }),
    errLine(),
    h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: () => saveRec(rec, f) }, edit ? "Save changes" : "Save subscription"),
    edit && !(rec.end && rec.end <= stop) ? confirmBtn("Stop after " + C.monthName(stop), async () => { await store.set("recurring/" + rec.id, { ...recData(rec), end: stop }); openRecs(); toast("Stops after " + C.monthName(stop)); }, null) : null,
    edit ? confirmBtn("Delete this subscription", async () => { await store.del("recurring/" + rec.id); openRecs(); toast("Subscription deleted. Its expenses stay."); }) : null]);
  if (!edit) say();
}
function saveRec(rec, f) {
  const edit = !!rec, name = $("rcName").value.replace(/\s+/g, " ").trim(), amount = C.parseNum($("rcAmt").value, true), day = Math.round(Number($("rcDay").value)), key = C.monthKey(todayStr());
  if (!name) return formErr("Give it a name.");
  if (!(amount > 0)) return formErr("Enter what it costs a month.");
  if (!/^\d{1,2}$/.test($("rcDay").value.trim()) || !(day >= 1 && day <= 31)) return formErr("Enter the day of the month, from 1 to 31.");
  const data = edit ? { ...recData(rec), name: name.slice(0, 40), amount: C.round2(amount), currency: f.cur, day, type: f.type, method: f.method }
    : { name: name.slice(0, 40), amount: C.round2(amount), currency: f.cur, day, type: f.type, method: f.method, start: f.start === "next" ? C.addMonths(key, 1) : key, end: null, last: null, createdAt: Date.now() };
  submit(async () => { await store.set("recurring/" + (edit ? rec.id : store.id()), data); }, "", () => { openRecs(); toast(edit ? "Saved changes" : "Subscription saved"); postRecurring(); });
}
