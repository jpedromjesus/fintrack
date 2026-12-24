const C = globalThis.Core;
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const VERSION = "2026-12-24b";
// Riyals per euro (mid-market) on 18 December 2026. Written only at the very first start; the day's rate from the rate
// service replaces it as soon as there is a connection (see "the euro rate, fetched by itself" in app4.js).
const START_RATE = { rate: 4.02, rateDate: "2026-12-18" };
// The preview copy runs on made-up records held in memory, so it can be tried without touching real ones.
const PREVIEW_DIR = /\/(next|preview)\/(index\.html)?$/.test(location.pathname);   // a preview copy published beside the app
const DEMO = PREVIEW_DIR || new URLSearchParams(location.search).has("demo");
// A preview copy names itself, so it cannot be mistaken for the app if someone adds it to a Home Screen.
if (PREVIEW_DIR) { document.title = "FinTrack preview"; const t = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (t) t.content = "FT preview"; }
const todayStr = () => C.ymd(new Date());
const reduceMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

// Icons are fixed markup of this page, never stored data.
const ICONS = {
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 7V4h4v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pencil: '<path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L8 19zM14.5 6.5l3 3"/>',
  swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  card: '<path d="M4 8.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10.5h16M15.5 15h1.5"/>',
  cash: '<path d="M3.5 7.5h17v9h-17zM7 7.5a3.5 3.5 0 0 1-3.5 3.5M17 7.5a3.5 3.5 0 0 0 3.5 3.5M7 16.5A3.5 3.5 0 0 0 3.5 13M17 16.5a3.5 3.5 0 0 1 3.5-3.5"/><circle cx="12" cy="12" r="2.2"/>',
  flag: '<path d="M6 21V4M6 5h12l-2.5 4 2.5 4H6"/>',
  bank: '<path d="M4 9.5L12 4l8 5.5M5 10h14M6.5 10.5v6M10.2 10.5v6M13.8 10.5v6M17.5 10.5v6M4.5 17h15M3.5 20h17"/>',
  move: '<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>',
  cloud: '<path d="M7.5 18.5a4.2 4.2 0 0 1-.6-8.4 5.5 5.5 0 0 1 10.6 1.3 3.6 3.6 0 0 1-.5 7.1zM12 15.5v-5M9.8 12.6l2.2-2.2 2.2 2.2"/>',
  clock: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v3h3M12 8v4.3l2.8 1.7"/>',
  basket: '<path d="M3.5 9.5h17l-1.8 9.5H5.3zM8 9.5l3-5.5M16 9.5l-3-5.5M9.5 13v3M14.5 13v3"/>',
  fork: '<path d="M7 3v8M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 3c-2.2 1.6-3 4.6-3 8.5h3M17 3v18"/>',
  car: '<path d="M4 17v-5l2-5h12l2 5v5zM4 12h16M7 17v2M17 17v2"/><circle cx="7.5" cy="14.5" r=".6"/><circle cx="16.5" cy="14.5" r=".6"/>',
  house: '<path d="M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5M10 20v-6h4v6"/>',
  repeat: '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/>',
  shirt: '<path d="M9 4L4 6.5l1.5 4.5L8 10v10h8V10l2.5 1L20 6.5 15 4a3 3 0 0 1-6 0z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  plane: '<path d="M21 3L3 10.5l7 2.5 2.5 7zM10 13L21 3"/>',
  ticket: '<path d="M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3zM14.5 7v2M14.5 11v2M14.5 15v2"/>',
  dots: '<circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  bag: '<path d="M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1"/>',
  gift: '<path d="M4 9h16v4H4zM5.5 13v7h13v-7M12 9v11M12 9S10.5 4.5 8.5 4.5a2.25 2.25 0 0 0 0 4.5zM12 9s1.5-4.5 3.5-4.5a2.25 2.25 0 0 1 0 4.5z"/>',
  cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 4v2M12 4v2"/>',
  phone: '<path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"/>',
  book: '<path d="M5 4h9a4 4 0 0 1 4 4v12H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10"/>',
  paw: '<path d="M12 12.5c-2.6 0-5 2.4-5 4.7 0 1.4 1.1 2.3 2.5 2.3 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.4 0 2.5-.9 2.5-2.3 0-2.3-2.4-4.7-5-4.7z"/><circle cx="6.5" cy="9.5" r="1.2"/><circle cx="10" cy="6" r="1.2"/><circle cx="14" cy="6" r="1.2"/><circle cx="17.5" cy="9.5" r="1.2"/>',
  fuel: '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M7.5 7.5h4v3.5h-4zM14 11h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
};
const TYPE_ICONS = ["basket", "fork", "car", "house", "repeat", "shirt", "heart", "plane", "ticket", "bag", "gift", "cup", "phone", "book", "paw", "fuel", "dots"];
// Mid tones of the card colours, for small marks beside a card's name.
const KIND_NAME = { credit: "Credit card", debit: "Bank account", cash: "Cash", loan: "Loan" };   // "debit" is a bank account and its card

function icon(name, cls) {
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("class", "ic" + (cls ? " " + cls : ""));
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = Object.hasOwn(ICONS, name) ? ICONS[name] : ICONS.dots;
  return el;
}
// Small element builder. Every stored or typed value reaches the page as a text node or a property, never as markup.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.startsWith("aria")) el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
function sv(tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
  if (text != null) el.textContent = text;
  return el;
}
const ls = {
  get(k, d) { try { const v = localStorage.getItem("fintrack." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (DEMO) return; try { localStorage.setItem("fintrack." + k, JSON.stringify(v)); } catch { /* a convenience only */ } },
  del(k) { if (DEMO) return; try { localStorage.removeItem("fintrack." + k); } catch { /* nothing to remove */ } },
};
// A light tap under the finger where the phone offers one. Not every phone does, so nothing depends on it.
function haptic() {
  try {
    if (navigator.vibrate) { navigator.vibrate(8); return; }
    const label = document.createElement("label"), input = document.createElement("input");
    label.setAttribute("aria-hidden", "true"); label.style.display = "none";
    input.type = "checkbox"; input.setAttribute("switch", "");
    label.append(input); document.head.append(label); label.click(); label.remove();
  } catch { /* optional */ }
}

// ---------- springs ----------
// Motion a finger can interrupt: each value moves from where it is, at the speed it has, toward its target.
// `z` is the damping ratio (1 settles without overshoot) and `response` the natural period in seconds.
class Spring {
  constructor(x, eps) { this.x = x; this.v = 0; this.to = x; this.z = 1; this.w = (2 * Math.PI) / 0.4; this.eps = eps || 0.4; }
  tune(z, response) { this.z = z; this.w = (2 * Math.PI) / response; return this; }
  step(dt) {
    const x0 = this.x - this.to, v0 = this.v, w = this.w, z = this.z;
    if (z >= 1) {
      const e = Math.exp(-w * dt), c = v0 + w * x0;
      this.x = this.to + (x0 + c * dt) * e;
      this.v = (c - w * (x0 + c * dt)) * e;
    } else {
      const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), co = Math.cos(wd * dt), si = Math.sin(wd * dt), b = (v0 + z * w * x0) / wd;
      this.x = this.to + e * (x0 * co + b * si);
      this.v = e * (v0 * co - (x0 * wd + z * w * b) * si);
    }
  }
  get rest() { return Math.abs(this.x - this.to) < this.eps && Math.abs(this.v) < this.eps * 20; }
  snap() { this.x = this.to; this.v = 0; }
}
const Anim = {
  items: new Set(), raf: 0, last: 0,
  // item: { springs: [Spring], apply(), onRest? }
  add(item) {
    if (reduceMotion()) { for (const s of item.springs) s.snap(); item.apply(); if (item.onRest) { const f = item.onRest; item.onRest = null; f(); } return; }
    this.items.add(item);
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.tick(t)); }
  },
  drop(item) { this.items.delete(item); },
  tick(now) {
    const dt = Math.min(0.064, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    for (const item of [...this.items]) {
      let rest = true;
      for (const s of item.springs) { if (!s.rest) { s.step(dt); if (!s.rest) rest = false; } }
      if (rest) { for (const s of item.springs) s.snap(); this.items.delete(item); }
      item.apply();
      if (rest && item.onRest) { const f = item.onRest; item.onRest = null; f(); }
    }
    this.raf = this.items.size ? requestAnimationFrame((t) => this.tick(t)) : 0;
  },
};
// Where a flick would come to rest, the way a scroll decelerates. Velocity in px per second.
const project = (v, rate = 0.998) => ((v / 1000) * rate) / (1 - rate);
// Past an edge the element follows less and less.
const rubber = (over, dim, k = 0.55) => (over * dim * k) / (dim + k * Math.abs(over));
// Finger speed from the last few moves.
function tracker() {
  const pts = [];
  return {
    add(y, t) { pts.push([y, t]); while (pts.length > 6 || (pts.length > 2 && t - pts[0][1] > 120)) pts.shift(); },
    // A finger that rested before lifting has no speed, whatever it did earlier.
    velocity(now) { if (pts.length < 2) return 0; const a = pts[0], b = pts[pts.length - 1], dt = b[1] - a[1]; return now - b[1] > 90 || !(dt > 0) ? 0 : ((b[0] - a[0]) / dt) * 1000; },
  };
}

// ---------- on-device storage ----------
// Every record is one entry, keyed by its path ("tx2026/abc", "methods/x", "debts/y", "debtlog/z", "meta/settings").
// A write is stored first and shown after, so what is on screen is what was saved.
function openIdb() {
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open("fintrack", 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("docs")) req.result.createObjectStore("docs"); };
    req.onerror = req.onblocked = () => resolve(null);
    req.onsuccess = () => {
      const idb = req.result, mem = new Map();
      try {
        const tx = idb.transaction("docs", "readonly"), st = tx.objectStore("docs");
        let keys = [], vals = [];
        st.getAllKeys().onsuccess = (e) => { keys = e.target.result; };
        st.getAll().onsuccess = (e) => { vals = e.target.result; };
        tx.oncomplete = () => { keys.forEach((k, i) => mem.set(k, vals[i])); resolve({ idb, mem }); };
        tx.onerror = tx.onabort = () => resolve(null);
      } catch { resolve(null); }
    };
  });
}
function makeStore(idb, mem) {
  const subs = new Set();
  const plain = (d) => JSON.parse(JSON.stringify(d));
  const commit = (changes) => new Promise((resolve, reject) => {
    const apply = () => { for (const [p, d] of changes) { if (d === undefined) mem.delete(p); else mem.set(p, d); } for (const fn of [...subs]) { try { fn(); } catch (e) { console.error(e); } } resolve(); };
    if (!idb) { apply(); return; }
    let tx;
    try { tx = idb.transaction("docs", "readwrite"); } catch (e) { reject({ code: "unavailable", message: String(e) }); return; }
    const st = tx.objectStore("docs");
    for (const [p, d] of changes) { if (d === undefined) st.delete(p); else st.put(d, p); }
    tx.oncomplete = apply;
    tx.onerror = tx.onabort = () => reject({ code: tx.error && tx.error.name === "QuotaExceededError" ? "quota_exceeded" : "unavailable", message: String(tx.error || "write failed") });
  });
  return {
    mem,
    get: (path) => mem.get(path),
    set: (path, data) => commit([[path, plain(data)]]),
    patch: (path, data) => (mem.has(path) ? commit([[path, { ...mem.get(path), ...plain(data) }]]) : Promise.reject({ code: "invalid_argument", message: "no such record" })),
    del: (path) => commit([[path, undefined]]),
    batch: (changes) => commit(changes.map(([p, d]) => [p, d === undefined ? undefined : plain(d)])),
    all: () => Object.fromEntries(mem),
    replaceAll: (docs) => commit([...[...mem.keys()].filter((k) => !Object.hasOwn(docs, k)).map((k) => [k, undefined]), ...Object.entries(docs).map(([k, v]) => [k, plain(v)])]),
    onChange: (fn) => subs.add(fn),
    id: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  };
}

// ---------- state ----------
const S = {
  tab: "month", month: C.monthKey(todayStr()), display: ls.get("display", "SAR") === "EUR" ? "EUR" : "SAR",
  txs: [], methods: [], mmap: new Map(), debts: [], entries: [], moves: [], pays: [], recs: [], rate: null, rateDate: null, plan: null, planTry: null,
  types: C.DEFAULT_TYPES, typeIds: new Set(C.DEFAULT_TYPES.map((t) => t.id)),
  listType: "all", listMethod: "all", trendType: "all", daySel: null, trendView: "months", year: +todayStr().slice(0, 4), walletView: "accounts", typesAll: false,
  sheet: null, draft: null, form: null, typeEdit: null, iconFor: null, flash: null, delArmed: false, pendingRestore: null,
  dead: false, install: false, ready: false,
};
let store = null;

// Reads every stored record into the lists the screens use.
function reindex() {
  const txs = [], methods = [], debts = [], entries = [], moves = [], recs = [];
  let settings = null, types = null, plan = null;
  for (const [path, data] of store.mem) {
    const cut = path.indexOf("/"), col = path.slice(0, cut), id = path.slice(cut + 1);
    if (/^tx\d{4}$/.test(col)) { const t = C.cleanTx(id, data); if (t) { t.year = col.slice(2); txs.push(t); } }
    else if (col === "methods") { const m = C.cleanMethod(id, data); if (m) methods.push(m); }
    else if (col === "debts") { const d = C.cleanDebt(id, data); if (d) debts.push(d); }
    else if (col === "debtlog") { const e = C.cleanEntry(id, data); if (e) entries.push(e); }
    else if (col === "moves") { const v = C.cleanMove(id, data); if (v) moves.push(v); }
    else if (col === "recurring") { const r = C.cleanRecurring(id, data); if (r) recs.push(r); }
    else if (path === "meta/settings") settings = data;
    else if (path === "meta/types") types = data;
    else if (path === "meta/plan") plan = data;
  }
  txs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  const rank = { cash: 0, debit: 1, credit: 2 };
  methods.sort((a, b) => rank[a.kind] - rank[b.kind] || a.createdAt - b.createdAt);
  debts.sort((a, b) => a.createdAt - b.createdAt);
  recs.sort((a, b) => a.day - b.day || a.createdAt - b.createdAt);
  S.txs = txs; S.methods = methods; S.mmap = new Map(methods.map((m) => [m.id, m])); S.debts = debts; S.entries = entries; S.moves = moves; S.recs = recs;
  // payments on a card or loan that name the account they were paid from, each in the currency of what was paid
  S.pays = [];
  for (const e of entries) if (e.kind === "payment" && e.from) { const o = S.mmap.get(e.debtId) || debts.find((d) => d.id === e.debtId); if (o) S.pays.push({ id: e.id, from: e.from, to: e.debtId, amount: e.amount, currency: o.currency, rate: e.rate || null, date: e.date, createdAt: e.createdAt }); }
  S.rate = settings && Number(settings.rate) > 0 ? Number(settings.rate) : null;
  S.rateDate = settings && C.isYmd(settings.rateDate) ? settings.rateDate : null;
  // the total a month that was kept as the plan to be free of debt, and the month it counts from
  S.plan = plan && Number(plan.total) > 0 ? { total: Number(plan.total), currency: plan.currency === "SAR" ? "SAR" : "EUR", from: /^\d{4}-\d{2}$/.test(plan.from) ? plan.from : null } : null;
  S.types = (types && C.cleanTypes(types.list)) || C.DEFAULT_TYPES;
  S.typeIds = new Set(S.types.map((t) => t.id));
}
const norm = (id) => (S.typeIds.has(id) ? id : "other");
const typeOf = (id) => S.types.find((t) => t.id === id) || S.types.find((t) => t.id === "other") || C.DEFAULT_TYPES[C.DEFAULT_TYPES.length - 1];
const methodOf = (id) => (id ? S.mmap.get(id) || null : null);
// The earliest recorded day. A first month that starts after day 3 counts as tracked in part.
function firstDate() { return S.txs.length ? S.txs[S.txs.length - 1].date : null; }
function fullMonth(key) { const f = firstDate(); return !!f && (key > C.monthKey(f) || (key === C.monthKey(f) && +f.slice(8, 10) <= 3)); }
function stripTx(t) {
  const o = { amount: t.amount, currency: t.currency, type: t.type, note: t.note, date: t.date, rate: t.rate, createdAt: t.createdAt };
  if (t.method) { o.method = t.method; o.cb = t.cb; if (t.cbFix != null) o.cbFix = t.cbFix; }
  if (t.rec) o.rec = t.rec;
  return o;
}
const txPath = (t) => "tx" + t.year + "/" + t.id;
function saveFailed(e) {
  console.error(e);
  toast(e && e.code === "quota_exceeded" ? "Storage on this device is full. Nothing was saved." : "Couldn't save. Try again.");
}

// ---------- demo records for the preview ----------
function demoSeed() {
  const docs = new Map(), today = todayStr(), t0 = C.dayNum(today), d0 = t0 - 118, start = C.fromDayNum(d0);
  let seed = 11;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const at = (day, i) => day * 864e5 + i * 1000;
  docs.set("meta/settings", { rate: START_RATE.rate, rateDate: today });
  docs.set("methods/cash", { kind: "cash", name: "Cash", color: "emerald", currency: "SAR", createdAt: at(d0, 0) });
  docs.set("methods/debit", { kind: "debit", name: "Bank account", color: "steel", currency: "SAR", createdAt: at(d0, 1) });
  docs.set("methods/euro", { kind: "debit", name: "Euro account", color: "copper", currency: "EUR", createdAt: at(d0, 4) });
  docs.set("methods/card", { kind: "credit", name: "Credit card", color: "navy", currency: "SAR", cbBase: 2.5, cbHigh: 5, cbTypes: ["groceries", "eatout"], startBalance: 1240, startDate: start, createdAt: at(d0, 2) });
  docs.set("debts/loan", { name: "Car loan", currency: "EUR", color: "graphite", original: 12000, startBalance: 10400, startDate: start, createdAt: at(d0, 3), terms: { rate: 3.6, tax: 0, pay: 520, day: 27, end: null, days: false, st: null } });
  const plan = [["groceries", 60, 320, 0.3, "card", ["Tamimi", "Danube", "Carrefour", ""]], ["eatout", 25, 140, 0.22, "card", ["Lunch", "Coffee", "Dinner", ""]], ["transport", 15, 90, 0.14, "debit", ["Fuel", "Taxi", ""]],
    ["subs", 20, 80, 0.04, "card", [""]], ["personal", 40, 260, 0.08, "card", ["Barber", "Clothes", ""]], ["health", 30, 150, 0.04, "debit", ["Pharmacy", ""]], ["leisure", 30, 200, 0.08, "card", ["Cinema", ""]], ["other", 10, 60, 0.1, "cash", [""]]];
  let n = 0;
  const add = (day, type, amount, method, note, currency, rec) => {
    const date = C.fromDayNum(day), tx = { amount, currency: currency || "SAR", type, note, date, rate: START_RATE.rate, createdAt: at(day, 10 + n), method };
    if (method === "card") tx.cb = type === "groceries" || type === "eatout" ? 5 : 2.5;
    if (rec) tx.rec = rec;
    docs.set("tx" + date.slice(0, 4) + "/d" + n++, tx);
  };
  // three things charged every month; FinTrack has added each on its day
  const monthly = [["music", "Music", 21.99, "SAR", 5, "card"], ["phone", "Phone plan", 115, "SAR", 12, "debit"], ["cloud", "Cloud storage", 2.99, "EUR", 18, "card"]].map(([id, name, amount, currency, day, method]) => ({ id, name, amount, currency, day, method, months: [] }));
  for (let day = d0; day <= t0; day++) {
    const date = C.fromDayNum(day), dom = +date.slice(8, 10);
    if (dom === 1 && day > d0) add(day, "housing", 1800, "debit", "Rent");
    for (const sub of monthly) if (day > d0 && date === C.recurringDate(sub, date.slice(0, 7))) { add(day, "subs", sub.amount, sub.method, sub.name, sub.currency, sub.id); sub.months.push(date.slice(0, 7)); }
    const r = rnd(), count = r < 0.22 ? 0 : r < 0.62 ? 1 : r < 0.88 ? 2 : 3;
    for (let k = 0; k < count; k++) {
      let pick = rnd(), row = plan[0];
      for (const p of plan) { if (pick < p[3]) { row = p; break; } pick -= p[3]; }
      const amount = Math.round((row[1] + rnd() * (row[2] - row[1])) * 2) / 2;
      const sw = rnd(), method = sw < 0.12 ? "cash" : sw < 0.26 ? "debit" : row[4];
      const note = row[5][Math.floor(rnd() * row[5].length)];
      if (row[0] !== "subs") add(day, row[0], amount, method, note);
    }
    if (dom === 3 && day > d0 + 5) docs.set("debtlog/c" + day, { debtId: "card", kind: "payment", amount: 2600, date, balanceAfter: null, from: "debit", rate: START_RATE.rate, createdAt: at(day, 900) });
    // money in on the 25th, some of it sent on to the euro account on the 26th, the loan paid from there on the 27th
    if (dom === 25 && day > d0) docs.set("moves/s" + day, { kind: "transfer", from: "", to: "debit", amount: 12000, currency: "SAR", got: 12000, gotCurrency: "SAR", rate: START_RATE.rate, date, note: "Salary", createdAt: at(day, 898) });
    if (dom === 26 && day > d0) {
      const sent = [...docs.keys()].filter((k) => k.startsWith("moves/t")).length, loss = [0.011, 0.009, 0.013, 0.01][sent % 4];
      docs.set("moves/t" + day, { kind: "transfer", from: "debit", to: "euro", amount: 2200, currency: "SAR", got: C.round2(2200 / START_RATE.rate * (1 - loss)), gotCurrency: "EUR", rate: START_RATE.rate, date, note: "", createdAt: at(day, 899) });
    }
    if (dom === 27 && day > d0) {
      const paid = [...docs.keys()].filter((k) => k.startsWith("debtlog/l")).length;
      docs.set("debtlog/l" + day, { debtId: "loan", kind: "payment", amount: 520, date, balanceAfter: C.round2(10400 - (paid + 1) * 520 + (paid + 1) * 31), from: "euro", rate: START_RATE.rate, createdAt: at(day, 901) });
    }
  }
  add(t0 - 3, "travel", 64.9, "card", "Flight change fee", "EUR");
  for (const sub of monthly) docs.set("recurring/" + sub.id, { name: sub.name, amount: sub.amount, currency: sub.currency, day: sub.day, type: "subs", method: sub.method,
    start: sub.months[0] || C.addMonths(today.slice(0, 7), 1), end: null, last: sub.months[sub.months.length - 1] || null, createdAt: at(d0, 20 + sub.day) });
  // the two bank accounts start from a balance typed in
  docs.set("debtlog/b0", { debtId: "debit", kind: "balance", amount: 0, date: start, balanceAfter: 9400, createdAt: at(d0, 6) });
  docs.set("debtlog/e0", { debtId: "euro", kind: "balance", amount: 0, date: start, balanceAfter: 600, createdAt: at(d0, 7) });
  // cash on hand: an amount set at the start, a withdrawal from the bank account whenever it runs low, and one recount
  docs.set("debtlog/k0", { debtId: "cash", kind: "balance", amount: 0, date: start, balanceAfter: 350, createdAt: at(d0, 5) });
  const paidCash = new Map();
  for (const [p, v] of docs) if (p.startsWith("tx") && v.method === "cash") paidCash.set(v.date, (paidCash.get(v.date) || 0) + v.amount);
  let onHand = 350;
  for (let day = d0; day <= t0; day++) {
    const date = C.fromDayNum(day), out = paidCash.get(date) || 0;
    for (let k = 0; day > d0 && onHand - out < 100; k++) {
      docs.set("moves/w" + day + "_" + k, { kind: "withdrawal", from: "debit", to: "cash", amount: 500, currency: "SAR", rate: START_RATE.rate, date, createdAt: at(day, 2 + k) });
      onHand += 500;
    }
    onHand -= out;
  }
  const pick = (col, clean) => [...docs].filter(([p]) => p.startsWith(col)).map(([p, v]) => clean(p.slice(p.indexOf("/") + 1), v)).filter(Boolean);
  const txs = pick("tx", C.cleanTx), moves = pick("moves/", C.cleanMove), logged = () => pick("debtlog/", C.cleanEntry);
  const flow = C.cashFlow(txs, moves, logged(), { id: "cash", currency: "SAR" }, START_RATE.rate);
  const then = C.fromDayNum(t0 - 9), expected = C.balanceAt({ startBalance: 0 }, flow.tl.points, then);
  docs.set("debtlog/k1", { debtId: "cash", kind: "balance", amount: 0, date: then, balanceAfter: Math.max(0, C.round2(expected - 15)), createdAt: at(t0 - 9, 950) });
  // the bank account: one correction, a little under what the records expected (a fee that was never typed in)
  const owes = { card: "SAR", loan: "EUR" };
  const pays = logged().filter((e) => e.kind === "payment" && e.from).map((e) => ({ id: e.id, from: e.from, to: e.debtId, amount: e.amount, currency: owes[e.debtId], rate: e.rate || null, date: e.date, createdAt: e.createdAt }));
  const bank = C.accountFlow(txs, moves, logged(), pays, { id: "debit", currency: "SAR" }, START_RATE.rate), fixed = C.fromDayNum(t0 - 12);
  docs.set("debtlog/b1", { debtId: "debit", kind: "balance", amount: 0, date: fixed, balanceAfter: Math.max(0, C.round2(C.balanceAt({ startBalance: 0 }, bank.tl.points, fixed) - 35)), createdAt: at(t0 - 12, 951) });
  return docs;
}
