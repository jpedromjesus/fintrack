/* Core: pure helpers with no DOM, so the money and date logic can be tested on its own. */
globalThis.Core = (() => {
  "use strict";
  const CUR = { SAR: { prefix: "SR ", name: "Saudi riyal" }, EUR: { prefix: "\u20ac", name: "euro" } };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DEFAULT_TYPES = [
    { id: "groceries", name: "Groceries", icon: "basket", hidden: false },
    { id: "eatout", name: "Eating out", icon: "fork", hidden: false },
    { id: "transport", name: "Transport", icon: "car", hidden: false },
    { id: "housing", name: "Housing", icon: "house", hidden: false },
    { id: "subs", name: "Subscriptions", icon: "repeat", hidden: false },
    { id: "personal", name: "Personal", icon: "shirt", hidden: false },
    { id: "health", name: "Health", icon: "heart", hidden: false },
    { id: "travel", name: "Travel", icon: "plane", hidden: false },
    { id: "leisure", name: "Leisure", icon: "ticket", hidden: false },
    { id: "other", name: "Other", icon: "dots", hidden: false },
  ];

  // ----- dates (plain YYYY-MM-DD strings, local calendar) -----
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const toDate = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const isYmd = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(toDate(s)) === s;
  const dayNum = (s) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
  const fromDayNum = (n) => { const d = new Date(n * 864e5); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const monthKey = (s) => s.slice(0, 7);
  const addMonths = (key, n) => { const t = +key.slice(0, 4) * 12 + +key.slice(5, 7) - 1 + n; return Math.floor(t / 12) + "-" + pad(t % 12 + 1); };
  const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  const daysInMonth = (key) => new Date(+key.slice(0, 4), +key.slice(5, 7), 0).getDate();
  const lastDay = (key) => key + "-" + pad(daysInMonth(key));
  const monthName = (key) => MONTHS[+key.slice(5, 7) - 1];
  const monthLabel = (key) => monthName(key) + " " + key.slice(0, 4);
  const monthShort = (key) => monthName(key).slice(0, 3);
  const dateLong = (s) => +s.slice(8, 10) + " " + monthName(s) + " " + s.slice(0, 4);
  function dayLabel(s, today) {
    if (s === today) return "Today";
    if (s === addDays(today, -1)) return "Yesterday";
    const d = toDate(s);
    return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3) + (s.slice(0, 4) === today.slice(0, 4) ? "" : " " + s.slice(0, 4));
  }

  // ----- money -----
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  // rate is riyals per one euro
  const convert = (amount, from, to, rate) => (from === to ? amount : !(rate > 0) ? null : from === "EUR" ? amount * rate : amount / rate);
  function fmt(n, cur, whole) {
    const v = Math.abs(n);
    const w = whole || Math.abs(v - Math.round(v)) < 0.005;
    const s = v.toLocaleString("en-US", { minimumFractionDigits: w ? 0 : 2, maximumFractionDigits: w ? 0 : 2 });
    return (n < -0.004 && s !== "0" ? "\u2212" : "") + CUR[cur].prefix + s;
  }
  function compact(v, top) {
    if (v === 0) return "0";
    if (top < 10000) return v.toLocaleString("en-US", { maximumFractionDigits: 1 });
    if (top >= 1e6) return +(v / 1e6).toFixed(1) + "M";
    return +(v / 1e3).toFixed(1) + "K";
  }
  function niceScale(max, count) {
    if (!(max > 0)) return { max: 1, step: 1, ticks: [0, 1] };
    const raw = max / (count || 3), mag = Math.pow(10, Math.floor(Math.log10(raw))), norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    const top = Math.ceil(max / step - 1e-9) * step, ticks = [];
    for (let v = 0; v <= top + step / 2; v += step) ticks.push(round2(v));
    return { max: top, step, ticks };
  }
  // A scale for values on both sides of zero. Zero is always one of its marks.
  function niceSpan(lo, hi, count) {
    lo = Math.min(0, lo); hi = Math.max(0, hi);
    const s = niceScale(hi - lo, count);
    if (!(hi > lo)) return { min: 0, ...s };
    const step = s.step, min = -Math.max(0, Math.ceil(-lo / step - 1e-9)) * step || 0, max = Math.max(0, Math.ceil(hi / step - 1e-9)) * step, ticks = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(round2(v) || 0);
    return { min, max, step, ticks };
  }
  // Typed numbers: accepts 1,234.50 and 1.234,50. For money, a lone separator followed by exactly three digits is a thousands mark.
  function parseNum(str, money) {
    let s = String(str == null ? "" : str).replace(/[^\d.,]/g, "");
    if (!s) return NaN;
    const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (lc > -1) s = s.indexOf(",") === lc && !(money && /,\d{3}$/.test(s)) ? s.replace(",", ".") : s.replace(/,/g, "");
    else if (ld > -1 && (s.indexOf(".") !== ld || (money && /\.\d{3}$/.test(s)))) s = s.replace(/\./g, "");
    const n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  // ----- keypad entry (the amount is kept as the string being typed) -----
  function keyIn(s, k) {
    if (k === "back") return s.slice(0, -1);
    if (k === ".") return s.includes(".") ? s : s === "" ? "0." : s + ".";
    if (!/^\d$/.test(k)) return s;
    const parts = s.split(".");
    if (parts.length > 1) return parts[1].length >= 2 ? s : s + k;
    if (parts[0] === "0") return k;
    if (parts[0].length >= 7) return s;
    return s + k;
  }
  function showEntry(s) {
    if (s === "") return "0";
    const parts = s.split("."), head = Number(parts[0]).toLocaleString("en-US");
    return parts.length > 1 ? head + "." + parts[1] : head;
  }
  const entryValue = (s) => round2(parseFloat(s) || 0);

  // ----- stored rows, read defensively -----
  const METHOD_KINDS = ["credit", "debit", "cash"];
  const CARD_COLORS = ["navy", "steel", "graphite", "emerald", "copper", "plum"];
  const DEFAULT_COLOR = { credit: "navy", debit: "steel", cash: "emerald", loan: "graphite" };
  const pct = (v) => { const n = Number(v); return isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 100) / 100 : 0; };
  function cleanTx(id, r) {
    if (!r || typeof r !== "object") return null;
    const amount = Number(r.amount);
    if (!isFinite(amount) || amount <= 0 || !isYmd(r.date)) return null;
    return {
      id, amount: round2(amount), currency: r.currency === "EUR" ? "EUR" : "SAR",
      type: typeof r.type === "string" && r.type ? r.type : "other",
      note: typeof r.note === "string" ? r.note.slice(0, 80) : "",
      date: r.date, rate: Number(r.rate) > 0 ? Number(r.rate) : null, createdAt: Number(r.createdAt) || 0,
      method: typeof r.method === "string" ? r.method.slice(0, 40) : "", cb: pct(r.cb),
      cbFix: r.cbFix != null && r.cbFix !== "" && isFinite(Number(r.cbFix)) && Number(r.cbFix) >= 0 ? round2(Number(r.cbFix)) : null,
      rec: typeof r.rec === "string" && r.rec ? r.rec.slice(0, 40) : "",   // the monthly subscription that added it, if one did
    };
  }
  // ----- monthly subscriptions -----
  // Something charged every month: the app adds its expense on the day. `last` is the last month it added, so that
  // deleting one expense does not bring it back.
  const isMonth = (s) => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  function cleanRecurring(id, r) {
    if (!r || typeof r !== "object") return null;
    const name = typeof r.name === "string" ? r.name.replace(/\s+/g, " ").trim().slice(0, 40) : "", amount = Number(r.amount), day = Math.round(Number(r.day));
    if (!name || !isFinite(amount) || amount <= 0 || !(day >= 1 && day <= 31) || !isMonth(r.start)) return null;
    return { id, name, amount: round2(amount), currency: r.currency === "EUR" ? "EUR" : "SAR", day, type: typeof r.type === "string" && r.type ? r.type : "subs",
      method: typeof r.method === "string" ? r.method.slice(0, 40) : "", start: r.start, end: isMonth(r.end) && r.end >= r.start ? r.end : null, last: isMonth(r.last) ? r.last : null, createdAt: Number(r.createdAt) || 0 };
  }
  // The day a subscription falls on in a month: its day, or the last day of a shorter month.
  const recurringDate = (item, key) => key + "-" + pad(Math.min(item.day, daysInMonth(key)));
  // The months a subscription still has to be added for, up to today: [{ key, date }], oldest first.
  function recurringDue(item, today) {
    const out = [], cur = monthKey(today);
    let key = item.last && item.last >= item.start ? addMonths(item.last, 1) : item.start;
    for (let n = 0; key <= cur && n < 36; n++, key = addMonths(key, 1)) {
      if (item.end && key > item.end) break;
      const date = recurringDate(item, key);
      if (date > today) break;
      out.push({ key, date });
    }
    return out;
  }
  // What the subscriptions that are running in a month add up to, in one currency (null for those that cannot be converted).
  function recurringTotal(items, key, cur, rate) {
    let sum = 0, n = 0, missing = 0;
    for (const it of items) { if (it.start > key || (it.end && it.end < key)) continue; const v = convert(it.amount, it.currency, cur, rate); if (v == null) missing++; else { sum += v; n++; } }
    return { sum: round2(sum), n, missing };
  }
  // ----- the records as text: the files of the copy kept on GitHub -----
  // A record with its fields in a fixed order, so the same record always gives the same text.
  function canon(v) {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v).sort()) o[k] = canon(v[k]); return o; }
    return v;
  }
  const line = (path, data) => JSON.stringify(path) + ":" + JSON.stringify(canon(data));
  // One record a line, in a fixed order, so two versions of a file can be compared line by line. Reads back as a backup file does.
  function packDocs(docs) {
    const keys = Object.keys(docs).sort();
    return '{"app":"FinTrack","format":1,"docs":{' + (keys.length ? "\n" + keys.map((k) => line(k, docs[k])).join(",\n") + "\n" : "") + "}}\n";
  }
  const EMPTY_FILE = packDocs({});
  const BASE_FILE = "data/base.json";
  // The copy is one file for each month of expenses and one for everything else (accounts, payments, transfers,
  // subscriptions, settings), so that adding an expense rewrites a small file, not the whole history.
  // The file a record belongs in: an expense in the file of the month of its date, anything else in the base file.
  function fileOf(path, data) {
    const m = /^tx(\d{4})\//.exec(path);
    if (!m) return BASE_FILE;
    const d = data && data.date;
    return "data/tx/" + (isYmd(d) ? d.slice(0, 7) : m[1] + "-00") + ".json";
  }
  function splitDocs(docs) {
    const parts = { [BASE_FILE]: {} };
    for (const path of Object.keys(docs)) { const file = fileOf(path, docs[path]); (parts[file] || (parts[file] = {}))[path] = docs[path]; }
    const out = {};
    for (const f of Object.keys(parts).sort()) out[f] = packDocs(parts[f]);
    return out;
  }
  // What a file of the copy holds, in words, for the note GitHub keeps with each version.
  function copyLabel(file) {
    if (file === BASE_FILE) return "accounts and settings";
    const m = /^data\/tx\/(\d{4})-(\d{2})\.json$/.exec(file);
    if (!m) return file;
    return m[2] === "00" ? "expenses of " + m[1] + " without a date" : monthLabel(m[1] + "-" + m[2]) + " expenses";
  }
  // A short fingerprint of a text, to tell whether a file changed since it was last copied.
  function textMark(s) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
    return s.length + "." + (a >>> 0).toString(36) + "." + (b >>> 0).toString(36);
  }
  // A fingerprint of a whole set of records, whatever order they or their fields come in.
  const docsMark = (docs) => { const keys = Object.keys(docs).sort(); return keys.length + ":" + textMark(keys.map((k) => line(k, docs[k])).join("\n")); };
  // ----- what a debt costs, and a plan to be free of it -----
  // The terms of a debt as the bank states them: the yearly rate in %, the tax charged on the interest in %, what is paid each
  // month (with that tax), on which day, the date of the last payment, whether interest runs by real days over a year of 360
  // (`days`) or by months of 30, and the day the bank adds the month's interest to the balance, when that is before the payment
  // day (`st`, the day of a card's statement). A rate is needed, and either the monthly payment or the date of the last one.
  function cleanTerms(r) {
    if (!r || typeof r !== "object" || r.rate == null || r.rate === "") return null;
    const rate = Number(r.rate), tax = Number(r.tax), pay = Number(r.pay), end = isYmd(r.end) ? r.end : null, day = Math.round(Number(r.day)), st = Math.round(Number(r.st));
    if (!(rate >= 0 && rate <= 100) || !(pay > 0 || end)) return null;
    return { rate, tax: tax > 0 && tax <= 100 ? tax : 0, pay: pay > 0 ? round2(pay) : null, day: day >= 1 && day <= 31 ? day : end ? +end.slice(8, 10) : 1, end, days: !!r.days, st: st >= 1 && st <= 31 ? st : null };
  }
  const dueIn = (key, day) => key + "-" + pad(Math.min(day, daysInMonth(key)));
  const span30 = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 360 + (+b.slice(5, 7) - +a.slice(5, 7)) * 30 + Math.min(+b.slice(8, 10), 30) - Math.min(+a.slice(8, 10), 30);
  // The interest on a balance from one day to another, with the tax on it.
  const interestFor = (balance, t, from, to) => (to > from ? balance * (t.rate / 100) * ((t.days ? dayNum(to) - dayNum(from) : span30(from, to)) / 360) * (1 + t.tax / 100) : 0);
  // The day up to which interest is already in the balance. A payment settles it up to its own day. A balance read from the bank
  // holds it up to the last payment day or, from the day the bank adds it on (`st`), up to the next one.
  function interestFrom(points, t) {
    let from = null;
    for (const p of points) {
      if (p.kind === "payment") { if (!from || p.date > from) from = p.date; continue; }
      if (p.kind !== "start" && p.kind !== "balance") continue;
      const k = monthKey(p.date), next = dueIn(k, t.day) > p.date ? dueIn(k, t.day) : dueIn(addMonths(k, 1), t.day), last = dueIn(addMonths(monthKey(next), -1), t.day);
      let added = null;
      if (t.st) { const nk = monthKey(next); added = dueIn(nk, t.st) < next ? dueIn(nk, t.st) : dueIn(addMonths(nk, -1), t.st); }
      from = added && p.date >= added ? next : last;
    }
    return from;
  }
  // What is paid each month. When only the last date is known: the equal amount that clears the debt by then.
  function termPay(balance, t, today) {
    if (t.pay) return t.pay;
    let n = 0;
    for (let k = monthKey(today); k <= monthKey(t.end); k = addMonths(k, 1)) if (dueIn(k, t.day) > today) n++;
    const i = (t.rate / 1200) * (t.days ? 365 / 360 : 1) * (1 + t.tax / 100);
    return round2(n < 2 ? balance * (1 + i) : i > 0 ? (balance * i) / (1 - Math.pow(1 + i, -n)) : balance / n);
  }
  // One way of paying, month by month from `today`. `debts`: [{ id, balance, terms, since }], in one currency, `since` the day up
  // to which interest is in the balance (without it, the last payment day). Every month each debt
  // takes its own payment on its day. With a `total`, what is left of it goes, from the month `from` on, to the debt with the
  // highest rate, then to the next; what was already paid this month (`paid`) counts in that total.
  // Gives { free: the month the last debt is gone, or null if never, months, cost: interest and tax still to pay, ends: { id: month },
  // points: [{ key, owed }], the first one today }.
  function planRun(debts, o) {
    const now = monthKey(o.today), ends = {}, points = [{ key: null, owed: round2(debts.reduce((x, d) => x + d.balance, 0)) }];
    const ds = debts.map((d) => {
      const day = d.terms.day, due = dueIn(now, day);
      return { id: d.id, b: d.balance, t: d.terms, pay: termPay(d.balance, d.terms, o.today), last: d.since || (due > o.today ? dueIn(addMonths(now, -1), day) : due) };
    });
    for (const d of ds) if (!(d.b > 0.004)) { d.b = 0; ends[d.id] = now; }
    const inOrder = [...ds].sort((x, y) => x.t.day - y.t.day), byRate = [...ds].sort((x, y) => y.t.rate - x.t.rate || x.b - y.b);
    let cost = 0, k = 0;
    const gone = (d, key) => { if (d.b <= 0.004) { d.b = 0; ends[d.id] = key; } };
    for (; ds.some((d) => d.b > 0) && k < 600; k++) {
      const key = addMonths(now, k);
      let out = k === 0 ? o.paid || 0 : 0;
      for (const d of inOrder) {
        const due = dueIn(key, d.t.day);
        if (!(d.b > 0) || due <= o.today) continue;
        const interest = interestFor(d.b, d.t, d.last, due), full = d.b + interest;
        const pay = full <= d.pay || (d.t.end && due >= d.t.end) ? full : d.pay;
        d.b = full - pay; if (due > d.last) d.last = due; cost += interest; out += pay; gone(d, key);
      }
      if (o.total != null && key >= (o.from || now)) for (const d of byRate) {
        const more = Math.min(o.total - out, d.b);
        if (more > 0) { d.b -= more; out += more; gone(d, key); }
      }
      points.push({ key, owed: round2(ds.reduce((x, d) => x + d.b, 0)) });
    }
    const never = ds.some((d) => d.b > 0);
    return { free: never ? null : points[points.length - 1].key || now, months: k, cost: round2(cost), ends, points };
  }
  // A plan of `total` a month next to only the monthly payments. The total counts from this month, or after the 20th from the next.
  function debtPlan(debts, today, total, paid) {
    const owing = debts.filter((d) => d.balance > 0.004), from = +today.slice(8, 10) > 20 ? addMonths(monthKey(today), 1) : monthKey(today);
    const min = round2(owing.reduce((x, d) => x + termPay(d.balance, d.terms, today), 0));
    const base = planRun(debts, { today }), plan = total != null && total > min + 0.004 ? planRun(debts, { today, total, from, paid }) : base;
    return { from, min, base, plan, more: plan !== base, saved: base.free && plan.free ? round2(base.cost - plan.cost) : null, sooner: base.free && plan.free ? monthsBetween(plan.free, base.free) : null };
  }

  // ----- handing the copy to another FinTrack -----
  // iOS gives each icon on the Home Screen a store of its own, so a FinTrack added again, there or on a new phone, starts
  // empty. One line of text carries what it needs to go on: the repository, its access key, and the few choices kept apart
  // from the records. The line is as secret as the key in it: it goes by the clipboard from one FinTrack to the other, and
  // is written nowhere else.
  const LINK_HEAD = "fintrack-connection:", LINK_PREFS = ["display", "cur", "method", "drawFrom", "moveFrom", "moveTo"];
  function linkPrefs(p) {
    const out = {};
    for (const k of LINK_PREFS) if (p && typeof p[k] === "string" && p[k].length <= 60) out[k] = p[k];
    return out;
  }
  function linkLine(repo, key, prefs) {
    const j = JSON.stringify({ repo, key, prefs: linkPrefs(prefs) }).replace(/[^\x20-\x7e]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
    return LINK_HEAD + btoa(j).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  // { repo, key, prefs }, or null for any other text.
  function readLink(text) {
    const m = /^\s*fintrack-connection:([A-Za-z0-9_-]{8,4000})\s*$/.exec(String(text == null ? "" : text));
    if (!m) return null;
    let j;
    try { j = JSON.parse(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; }
    return j && typeof j.repo === "string" && typeof j.key === "string" && j.repo && j.key ? { repo: j.repo, key: j.key, prefs: linkPrefs(j.prefs) } : null;
  }

  // ----- changes left in the repository -----
  // A file in the folder "inbox" of the owner's private repository: records to write or remove, each with what it was expected
  // to hold before. { app, format, kind: "changes", title, changes: [{ path, was, set }] }. A `set` of null removes the record;
  // a `was` of null says there should be none yet. One odd entry and the whole file is refused.
  const REC_PATH = /^(tx\d{4}|debts|debtlog|methods|moves|recurring|meta)\/[A-Za-z0-9_.~:@+-]{1,200}$/;
  function cleanChange(text) {
    let j;
    try { j = JSON.parse(text); } catch { return null; }
    const rec = (x) => !!x && typeof x === "object" && !Array.isArray(x);
    if (!rec(j) || j.app !== "FinTrack" || j.format !== 1 || j.kind !== "changes" || !Array.isArray(j.changes) || !j.changes.length || j.changes.length > 500) return null;
    const seen = new Set(), changes = [];
    for (const c of j.changes) {
      if (!rec(c) || typeof c.path !== "string" || !REC_PATH.test(c.path) || seen.has(c.path) || !(c.set === null || rec(c.set)) || !(c.was === undefined || c.was === null || rec(c.was))) return null;
      seen.add(c.path); changes.push({ path: c.path, was: c.was, set: c.set });
    }
    return { title: String(j.title || "").replace(/\s+/g, " ").trim().slice(0, 90) || "Changes", changes };
  }
  // What it comes to against the records as they are now: `apply` is what to write, `same` how many records already are as it
  // wants them, `clash` the ones that hold something it did not expect. With a clash nothing at all is to be written.
  function changePlan(c, get) {
    const apply = [], clash = [], as = (d) => (d == null ? "" : line("", d));
    let same = 0;
    for (const x of c.changes) {
      const now = get(x.path);
      if (as(now) === as(x.set)) same++;
      else if (x.was !== undefined && as(now) !== as(x.was)) clash.push(x.path);
      else apply.push([x.path, x.set === null ? undefined : x.set]);
    }
    return { apply: clash.length ? [] : apply, same, clash };
  }
  // ----- an expense written down outside the app -----
  // One small file for each, in the folder "inbox/expenses" of the same repository, named by the expense's own id; a widget on
  // the Home Screen writes them. { app, format, kind: "expense", amount, currency, date, type, method, methodCurrency, note, at }.
  // The type and the method are an id or a name, and may be missing; methodCurrency is the currency of the account that pays, when
  // it is not the expense's own; `at` is the moment it was written down.
  const SENT_FILE = /^([A-Za-z0-9_-]{6,60})\.json$/;
  function cleanSent(id, text) {
    let j;
    try { j = JSON.parse(text); } catch { return null; }
    if (!j || typeof j !== "object" || Array.isArray(j) || j.app !== "FinTrack" || j.format !== 1 || j.kind !== "expense") return null;
    const amount = typeof j.amount === "number" ? round2(j.amount) : NaN, at = Number(j.at), word = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
    if (!(amount > 0 && amount < 1e7) || (j.currency !== "SAR" && j.currency !== "EUR") || !isYmd(j.date)) return null;
    return { id, amount, currency: j.currency, date: j.date, type: word(j.type, 40), method: word(j.method, 40), methodCurrency: j.methodCurrency === "SAR" || j.methodCurrency === "EUR" ? j.methodCurrency : j.currency, note: word(j.note, 60), at: at > 0 && at < 1e14 ? Math.round(at) : 0 };
  }
  // The one of a list (types, or ways of paying) that an id or a name stands for, or null.
  const meant = (list, said) => (said ? list.find((x) => x.id === said) || list.find((x) => x.name.toLowerCase() === said.toLowerCase()) || null : null);
  // What pays for a sent expense: a way of paying by its id or name, or else the first of that kind ("credit", "debit" or
  // "cash") in that account's currency, which need not be the expense's: a card in riyals also pays in euros. None: null, and
  // the app leaves it open rather than guess.
  const paidBy = (list, said, cur) => meant(list, said) || (said ? list.find((x) => x.kind === said && x.currency === cur) : null) || null;
  // A way of paying: a credit card (which carries a balance owed), a bank account with its card ("debit"), or cash.
  function cleanMethod(id, r) {
    if (!r || typeof r !== "object") return null;
    const kind = METHOD_KINDS.includes(r.kind) ? r.kind : "debit";
    const createdAt = Number(r.createdAt) || 0;
    const startDate = isYmd(r.startDate) ? r.startDate : createdAt > 0 ? ymd(new Date(createdAt)) : null;
    if (kind === "credit" && !startDate) return null;
    const sb = Number(r.startBalance), cap = Number(r.cbCap), terms = kind === "credit" ? cleanTerms(r.terms) : null;
    return {
      id, kind, name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 30) : kind === "cash" ? "Cash" : kind === "credit" ? "Credit card" : "Bank account",
      currency: r.currency === "EUR" ? "EUR" : "SAR", color: CARD_COLORS.includes(r.color) ? r.color : DEFAULT_COLOR[kind],
      cbBase: kind === "cash" ? 0 : pct(r.cbBase), cbHigh: kind === "cash" ? 0 : pct(r.cbHigh),
      cbTypes: Array.isArray(r.cbTypes) ? [...new Set(r.cbTypes.filter((x) => typeof x === "string" && x))].slice(0, 40) : [],
      cbCap: isFinite(cap) && cap > 0 ? round2(cap) : null,
      startBalance: kind === "credit" && isFinite(sb) && sb >= 0 ? round2(sb) : 0, startDate, createdAt,
      ...(terms ? { terms } : {}),   // a card whose balance is being paid off like a loan
    };
  }
  // Money moved between the person's own accounts. It is never spending.
  //   "withdrawal": cash taken out of an account (`from`) into a cash wallet (`to`); `amount` is the cash received.
  //   "transfer":   `amount` in `currency` left `from`; `got` in `gotCurrency` reached `to` (the same figure when nothing
  //                 was lost on the way). One end may be empty: somewhere the app does not follow.
  function cleanMove(id, r) {
    if (!r || typeof r !== "object") return null;
    const kind = r.kind === "transfer" ? "transfer" : "withdrawal";
    const from = typeof r.from === "string" ? r.from.slice(0, 40) : "", to = typeof r.to === "string" ? r.to.slice(0, 40) : "";
    if (kind === "withdrawal" ? !to : (!from && !to) || from === to) return null;
    const amount = Number(r.amount);
    if (!isFinite(amount) || amount <= 0 || !isYmd(r.date)) return null;
    const currency = r.currency === "EUR" ? "EUR" : "SAR";
    const out = { id, kind, from, to, amount: round2(amount), currency, rate: Number(r.rate) > 0 ? Number(r.rate) : null, date: r.date, createdAt: Number(r.createdAt) || 0 };
    if (kind === "transfer") {
      const got = Number(r.got), given = isFinite(got) && got > 0;
      out.gotCurrency = r.gotCurrency === "EUR" || r.gotCurrency === "SAR" ? r.gotCurrency : currency;
      if (!given && out.gotCurrency !== currency) return null;   // across currencies, what arrived has to be said
      out.got = given ? round2(got) : out.amount;
      out.note = typeof r.note === "string" ? r.note.trim().slice(0, 60) : "";
    }
    return out;
  }
  // What left one side and what reached the other.
  function moveSides(v) {
    const out = { amount: v.amount, currency: v.currency };
    return { out, in: v.kind === "transfer" ? { amount: v.got, currency: v.gotCurrency } : out };
  }
  // What a transfer lost on the way, in the currency it was sent in: the fee when both sides share a currency, otherwise
  // the gap to the euro rate saved when it was made. `per` is the riyals per euro actually obtained. Null without a rate.
  function moveCost(v, rate) {
    if (v.kind !== "transfer" || !v.from || !v.to) return null;
    const back = convert(v.got, v.gotCurrency, v.currency, v.rate || rate);
    if (back == null) return null;
    const cost = round2(v.amount - back);
    return { cost, currency: v.currency, pct: cost / v.amount, per: v.gotCurrency === v.currency ? null : v.currency === "SAR" ? v.amount / v.got : v.got / v.amount };
  }
  function cleanTypes(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const seen = new Set(), out = [];
    for (const t of list) {
      if (!t || typeof t.id !== "string" || !/^[a-z0-9_-]{1,24}$/i.test(t.id) || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push({ id: t.id, name: typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 24) : "Type", icon: typeof t.icon === "string" ? t.icon : "dots", hidden: !!t.hidden && t.id !== "other" });
    }
    if (!seen.has("other")) out.push({ id: "other", name: "Other", icon: "dots", hidden: false });
    return out;
  }
  function cleanDebt(id, r) {
    if (!r || typeof r !== "object") return null;
    const startBalance = Number(r.startBalance);
    if (!isFinite(startBalance) || startBalance < 0) return null;
    const original = Number(r.original) >= startBalance ? Number(r.original) : startBalance;
    const createdAt = Number(r.createdAt) || 0;
    const startDate = isYmd(r.startDate) ? r.startDate : createdAt > 0 ? ymd(new Date(createdAt)) : null;
    if (!(original > 0) || !startDate) return null;
    const terms = cleanTerms(r.terms);
    return { id, name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : "Debt", currency: r.currency === "SAR" ? "SAR" : "EUR", color: CARD_COLORS.includes(r.color) ? r.color : DEFAULT_COLOR.loan, original: round2(original), startBalance: round2(startBalance), startDate, createdAt, ...(terms ? { terms } : {}) };
  }
  function cleanEntry(id, r) {
    if (!r || typeof r !== "object" || typeof r.debtId !== "string" || !isYmd(r.date)) return null;
    const kind = r.kind === "balance" ? "balance" : "payment";
    const amount = Number(r.amount);
    const after = r.balanceAfter == null || r.balanceAfter === "" ? null : Number(r.balanceAfter);
    if (after != null && !(after >= 0)) return null;
    if (kind === "payment" && !(amount > 0)) return null;
    if (kind === "balance" && after == null) return null;
    const out = { id, debtId: r.debtId, kind, amount: kind === "payment" ? round2(amount) : 0, date: r.date, balanceAfter: after == null ? null : round2(after), createdAt: Number(r.createdAt) || 0 };
    if (kind === "payment" && typeof r.from === "string" && r.from) {   // the account it was paid from, and the euro rate of that day
      out.from = r.from.slice(0, 40);
      if (Number(r.rate) > 0) out.rate = Number(r.rate);
    }
    if (kind === "payment" && after == null && Number(r.add) > 0) out.add = round2(Number(r.add));   // the interest worked out inside it
    return out;
  }

  // ----- spending -----
  const txValue = (t, display, rate) => convert(t.amount, t.currency, display, t.rate || rate);
  // One month, optionally only up to a day of the month. Amounts that cannot be converted are counted in `skipped`.
  function summarize(txs, key, display, rate, uptoDay, norm) {
    const days = daysInMonth(key), byDay = new Array(days).fill(0), cntDay = new Array(days).fill(0), byType = new Map(), byMethod = new Map();
    let total = 0, count = 0, skipped = 0;
    for (const t of txs) {
      if (monthKey(t.date) !== key) continue;
      const day = +t.date.slice(8, 10);
      if (uptoDay && day > uptoDay) continue;
      const v = txValue(t, display, rate);
      if (v == null) { skipped++; continue; }
      const type = norm ? norm(t.type) : t.type;
      total += v; count++; byDay[day - 1] += v; cntDay[day - 1]++;
      byType.set(type, (byType.get(type) || 0) + v);
      byMethod.set(t.method || "", (byMethod.get(t.method || "") || 0) + v);
    }
    return { key, total, count, skipped, byDay, cntDay, byType, byMethod };
  }
  // What the note of each version of the copy says about the month, for a widget that shows it: spending by type and by day as
  // the month screen adds it up, what was paid on the debts, until when expenses written down outside the app were taken in, and
  // the accounts that can pay, in the order of the add form.
  function monthNote(sum, currency, debt, rate, seen, methods) {
    const types = {}, last = sum.byDay.reduce((a, v, i) => (v > 0 ? i + 1 : a), 0);
    for (const id of [...sum.byType.keys()].sort()) { const v = round2(sum.byType.get(id)); if (v > 0) types[id] = v; }
    return JSON.stringify({ fintrack: 1, month: sum.key, currency, types, days: sum.byDay.slice(0, last).map(round2), paid: debt ? round2(debt.paid) : null, paidIn: debt ? debt.cur : null, rate: rate || null, seen: seen || 0, accounts: (methods || []).map((m) => ({ id: m.id, name: m.name, kind: m.kind, cur: m.currency })) });
  }
  function series(txs, endKey, n, display, rate, norm) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(summarize(txs, addMonths(endKey, -i), display, rate, 0, norm));
    return out;
  }

  // ----- debt -----
  // The statement balance is the truth. A payment without one is taken off the balance in full;
  // with one, the gap between the expected and the stated balance is interest and fees.
  // For a credit card, `charges` are what was spent on it ("charge") or taken out of it as cash ("draw"): each raises the balance.
  // For money held (cash, a bank account) they are what came in ("in" a withdrawal into cash, "tin" a transfer) and what went
  // out ("out" an expense, "wout" a withdrawal, "tout" a transfer, "pout" a payment on a card or loan); a "balance" entry is
  // the amount set by hand.
  const UP = new Set(["draw", "in", "tin"]), DOWN = new Set(["out", "wout", "tout", "pout"]);
  function timeline(debt, entries, charges) {
    const list = entries.filter((e) => e.debtId === debt.id).concat(charges || []).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
    let bal = debt.startBalance, paid = 0, charged = 0;
    const points = [{ kind: "start", date: debt.startDate, balance: bal }];
    for (const e of list) {
      const prev = bal;
      let interest = null;
      if (e.kind === "charge") { charged += e.gross != null ? e.gross : e.amount; bal = prev + e.amount; }
      else if (UP.has(e.kind)) bal = prev + e.amount;
      else if (DOWN.has(e.kind)) bal = prev - e.amount;
      else if (e.kind === "payment") {
        paid += e.amount;
        const expected = prev - e.amount;
        if (e.balanceAfter != null) { bal = e.balanceAfter; interest = round2(bal - expected); } else { bal = Math.max(0, expected + (e.add || 0)); if (e.add) interest = e.add; }
      } else { bal = e.balanceAfter; interest = round2(bal - prev); }
      bal = round2(bal);
      points.push({ id: e.id, kind: e.kind, date: e.date, amount: e.amount, balance: bal, interest, createdAt: e.createdAt, other: e.other });
    }
    return { points, balance: bal, paid: round2(paid), charged: round2(charged) };
  }
  // What was spent on a credit card since its balance was first entered, in the card's own currency. Each purchase adds to
  // what is owed less the cashback it earns, because the bank credits cashback onto the card itself (decided 21 December 2026).
  // With a monthly cap, purchases earn in date order until the cap is used up, so a month never takes off more than the cap.
  // `amount` is what the purchase adds to the balance, `gross` what it cost, `cb` the cashback taken off.
  function cardCharges(txs, m, rate) {
    const list = [], capLeft = new Map();
    let skipped = 0;
    const mine = txs.filter((t) => t.method === m.id && !(t.date < m.startDate || (t.date === m.startDate && t.createdAt < m.createdAt)))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
    for (const t of mine) {
      const v = convert(t.amount, t.currency, m.currency, t.rate || rate);
      if (v == null) { skipped++; continue; }
      let cb = Math.min(Math.max(0, txCashback(t, m, rate)), v);
      if (cb > 0 && m.cbCap != null) { const k = monthKey(t.date), left = capLeft.has(k) ? capLeft.get(k) : m.cbCap; cb = Math.max(0, Math.min(cb, left)); capLeft.set(k, round2(left - cb)); }
      list.push({ id: t.id, kind: "charge", date: t.date, amount: round2(v - cb), gross: round2(v), cb: round2(cb), createdAt: t.createdAt });
    }
    return { list, skipped };
  }
  // Cash taken out of a credit card since its balance was first entered, in the card's currency: it adds to what is owed.
  function cardDraws(moves, m, rate) {
    const list = [];
    let skipped = 0;
    for (const v of moves) {
      if (v.from !== m.id || v.date < m.startDate || (v.date === m.startDate && v.createdAt < m.createdAt)) continue;
      const a = convert(v.amount, v.currency, m.currency, v.rate || rate);
      if (a == null) { skipped++; continue; }
      list.push({ id: v.id, kind: "draw", date: v.date, amount: round2(a), createdAt: v.createdAt, other: v.to });
    }
    return { list, skipped };
  }
  // Money held in one place: a cash wallet or a bank account. Nothing is tracked until its amount is first set by hand or
  // money is first moved into it. From that moment what comes in adds to it, and what goes out comes off it: expenses paid
  // with it, withdrawals, transfers, and payments on a card or loan that name it (`pays`, each in its own currency).
  // Setting the amount again is the truth from then on; the gap to what was expected is kept as `interest` on that point
  // (negative: money that left without being recorded; positive: money that arrived, such as a salary). Null while untracked.
  function accountFlow(txs, moves, entries, pays, m, rate) {
    const before = (a, b) => a.date < b.date || (a.date === b.date && a.createdAt < b.createdAt);
    const sets = entries.filter((e) => e.debtId === m.id && e.kind === "balance"), ins = moves.filter((v) => v.to === m.id);
    let first = null;
    for (const e of sets.concat(ins)) if (!first || before(e, first)) first = e;
    if (!first) return null;
    const list = [];
    let skipped = 0;
    const put = (id, kind, at, amount, currency, r, other) => {
      const a = convert(amount, currency, m.currency, r || rate);
      if (a == null) skipped++; else list.push({ id, kind, date: at.date, amount: round2(a), createdAt: at.createdAt, other });
    };
    for (const v of ins) { const side = moveSides(v).in; put(v.id, v.kind === "transfer" ? "tin" : "in", v, side.amount, side.currency, v.rate, v.from); }
    for (const v of moves) if (v.from === m.id && !before(v, first)) { const side = moveSides(v).out; put(v.id, v.kind === "transfer" ? "tout" : "wout", v, side.amount, side.currency, v.rate, v.to); }
    for (const p of pays || []) if (p.from === m.id && !before(p, first)) put(p.id, "pout", p, p.amount, p.currency, p.rate, p.to);
    for (const t of txs) if (t.method === m.id && !before(t, first)) put(t.id, "out", t, t.amount, t.currency, t.rate);
    const tl = timeline({ id: m.id, startBalance: 0, startDate: first.date }, sets, list);
    return { tl, skipped, since: first.date, firstId: first.id };
  }
  const cashFlow = (txs, moves, entries, m, rate) => accountFlow(txs, moves, entries, [], m, rate);

  // ----- cashback -----
  const cbRates = (m) => { const out = []; if (m && m.cbBase > 0) out.push(m.cbBase); if (m && m.cbHigh > 0 && m.cbHigh !== m.cbBase) out.push(m.cbHigh); return out; };
  const cbDefault = (m, typeId) => (!m ? 0 : m.cbHigh > 0 && m.cbTypes.includes(typeId) ? m.cbHigh : m.cbBase);
  // What one expense earns, in the card's currency. An amount typed by hand wins over the rate.
  function txCashback(t, m, rate) {
    if (!m) return 0;
    if (t.cbFix != null) return t.cbFix;
    if (!(t.cb > 0)) return 0;
    const v = convert(t.amount, t.currency, m.currency, t.rate || rate);
    return v == null ? 0 : round2((v * t.cb) / 100);
  }
  // One month of cashback, card by card, with each card's monthly cap applied. `methods` is a Map by id.
  function cashbackMonth(txs, methods, key, display, rate) {
    const raw = new Map();
    for (const t of txs) {
      if (monthKey(t.date) !== key || !t.method) continue;
      const m = methods.get(t.method);
      if (!m) continue;
      const v = txCashback(t, m, rate);
      if (v > 0) raw.set(m.id, (raw.get(m.id) || 0) + v);
    }
    const by = new Map();
    let total = 0, missing = 0;
    for (const [id, r] of raw) {
      const m = methods.get(id), earned = m.cbCap != null ? Math.min(r, m.cbCap) : r;
      by.set(id, { raw: round2(r), earned: round2(earned), capped: m.cbCap != null && r > m.cbCap + 0.004 });
      const d = convert(earned, m.currency, display, rate);
      if (d == null) missing++; else total += d;
    }
    return { total: round2(total), by, missing };
  }
  function balanceAt(debt, points, date) {
    let b = debt.startBalance;
    for (const p of points) { if (p.kind === "start") continue; if (p.date <= date) b = p.balance; else break; }
    return b;
  }
  function totalSeries(tls, cur, rate) {
    const dates = new Set();
    for (const { debt, tl } of tls) { dates.add(debt.startDate); for (const p of tl.points) if (p.kind !== "start") dates.add(p.date); }
    const out = [];
    for (const d of [...dates].sort()) {
      let sum = 0, ok = true;
      for (const { debt, tl } of tls) { const v = convert(balanceAt(debt, tl.points, d), debt.currency, cur, rate); if (v == null) { ok = false; break; } sum += v; }
      if (ok) out.push({ date: d, balance: round2(sum) });
    }
    return out;
  }
  // ----- net worth -----
  // What someone has (bank accounts, cash) less what they owe (loans, credit cards). `items` are balance histories:
  // { side: "have" | "owe", group, currency, start, since, points, balance }. A `date` of null means now, every entry counted.
  // Before an account's own history begins, its first known balance (`start`) stands in, so that adding an account does not
  // read as having become richer or poorer that day. One euro rate, today's, is used for every date, so that a change is
  // money that moved and not the exchange rate.
  function netAt(items, date, cur, rate) {
    const by = new Map();
    let have = 0, owe = 0, missing = 0;
    for (const it of items) {
      const v = convert(date == null ? it.balance : balanceAt({ startBalance: it.start }, it.points, date), it.currency, cur, rate);
      if (v == null) { missing++; continue; }
      by.set(it.group, (by.get(it.group) || 0) + v);
      if (it.side === "owe") owe += v; else have += v;
    }
    return { have: round2(have), owe: round2(owe), net: round2(have - owe), by, missing };
  }
  // The same at the end of each month, oldest first, the running month as it stands now: at most `n` months, from the one
  // the first history began in.
  function netSeries(items, today, cur, rate, n) {
    const curKey = monthKey(today), out = [];
    if (!items.length) return out;
    let key = curKey;
    for (const it of items) if (monthKey(it.since) < key) key = monthKey(it.since);
    if (key < addMonths(curKey, 1 - n)) key = addMonths(curKey, 1 - n);
    for (; key <= curKey; key = addMonths(key, 1)) out.push({ key, ...netAt(items, key === curKey ? null : lastDay(key), cur, rate) });
    return out;
  }
  // Pace is the average monthly fall in the total balance over up to three calendar months.
  // The current month only counts once the balance has gone down in it.
  function projection(tls, today, cur, rate) {
    if (!tls.length) return null;
    const total = (date) => {
      let sum = 0;
      for (const { debt, tl } of tls) { const v = convert(date == null ? tl.balance : balanceAt(debt, tl.points, date), debt.currency, cur, rate); if (v == null) return null; sum += v; }
      return sum;
    };
    const now = total(null);
    if (now == null) return null;
    const curKey = monthKey(today);
    let first = curKey;
    for (const { debt } of tls) if (monthKey(debt.startDate) < first) first = monthKey(debt.startDate);
    const falls = [];
    for (let i = 0; i < 3; i++) {
      const k = addMonths(curKey, -i);
      if (k < first) break;
      const a = total(lastDay(addMonths(k, -1))), b = i === 0 ? now : total(lastDay(k));
      if (a == null || b == null) return null;
      falls.push(a - b);
    }
    let used = falls, curIn = true;
    if (falls.length && falls[0] <= 0.004) { used = falls.slice(1); curIn = false; }
    if (now <= 0.004) return { balance: 0, pace: null, eta: curKey, done: true };
    if (!used.length) return { balance: now, pace: null, eta: null };
    const pace = used.reduce((x, y) => x + y, 0) / used.length;
    if (!(pace > 0.004)) return { balance: now, pace, eta: null };
    const left = Math.ceil(now / pace - 1e-9);
    return { balance: now, pace, eta: addMonths(curKey, left - (curIn ? 0 : 1)), months: left };
  }
  // The countdown blocks: the smallest round unit that keeps the count at 24 or fewer.
  function blocks(original, balance) {
    const units = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];
    let unit = units[units.length - 1];
    for (const u of units) if (original / u <= 24) { unit = u; break; }
    const n = Math.max(1, Math.ceil(original / unit - 1e-9));
    const cleared = Math.max(0, Math.min(original, original - balance));
    const cells = [];
    let full = 0;
    for (let i = 0; i < n; i++) {
      const size = Math.min(unit, original - i * unit);
      const f = Math.max(0, Math.min(1, (cleared - i * unit) / size));
      if (f > 0.999) full++;
      cells.push(f);
    }
    return { unit, n, cells, full };
  }

  // ----- the euro rate from the rate service -----
  // The service (Frankfurter, GET /v2/rate/EUR/SAR) answers {date, base, quote, rate}. Taken only when it is that pair, a sane
  // number of riyals for one euro, and dated no later than the day after today (the service dates by UTC).
  function cleanRate(j, todayUtc) {
    if (!j || typeof j !== "object" || Array.isArray(j)) return null;
    if (String(j.base).toUpperCase() !== "EUR" || String(j.quote).toUpperCase() !== "SAR") return null;
    const rate = typeof j.rate === "number" ? j.rate : NaN;
    if (!(rate >= 2 && rate <= 10)) return null;
    if (!isYmd(j.date) || (isYmd(todayUtc) && j.date > addDays(todayUtc, 1))) return null;
    return { rate: Math.round(rate * 10000) / 10000, date: j.date };
  }
  // Whether a rate from the service replaces the saved one. A typed rate stays until the service has a later day, and so does a
  // rate from the service (one rate a day, so the day's expenses share it). The built-in rate, or one saved before this rule,
  // always gives way. Asked for by hand (force), any rate that differs replaces it.
  function rateTakes(saved, got, force) {
    if (!got || !(got.rate > 0) || !isYmd(got.date)) return false;
    const s = saved && typeof saved === "object" ? saved : {};
    const rate = Number(s.rate) > 0 ? Number(s.rate) : null, date = isYmd(s.rateDate) ? s.rateDate : null;
    if (s.rateFrom === "auto" && rate === got.rate && date === got.date) return false;
    if (force || !rate || !date) return true;
    if (s.rateFrom === "typed" || s.rateFrom === "auto") return got.date > date;
    return true;
  }
  // Whether asking the service can change anything: not while the saved rate, typed or fetched, is of today (UTC) or later.
  const rateDue = (saved, todayUtc) => !(saved && (saved.rateFrom === "auto" || saved.rateFrom === "typed") && isYmd(saved.rateDate) && saved.rateDate >= todayUtc);

  // ----- rows read from an image by Claude -----
  function normCur(c) {
    const s = String(c == null ? "" : c).trim().toUpperCase();
    if (["SAR", "SR", "S.R", "S.R.", "RIYAL", "RIYALS", "\u0631.\u0633", "\ufdfc"].includes(s)) return "SAR";
    if (["EUR", "\u20ac", "EURO", "EUROS"].includes(s)) return "EUR";
    return null;
  }
  function cleanScan(out, typeIds, today) {
    const list = Array.isArray(out) ? out : out && Array.isArray(out.expenses) ? out.expenses : [];
    const rows = [];
    let skipped = 0;
    for (const r of list.slice(0, 60)) {
      if (!r || typeof r !== "object") { skipped++; continue; }
      const amount = round2(Math.abs(typeof r.amount === "string" ? parseNum(r.amount, true) : Number(r.amount)));
      const currency = normCur(r.currency);
      if (!(amount > 0) || !currency) { skipped++; continue; }
      let date = isYmd(r.date) ? r.date : today;
      if (date > today) { const back = +date.slice(0, 4) - 1 + date.slice(4); date = isYmd(back) && back <= today ? back : today; }
      rows.push({ amount, currency, date, note: typeof r.note === "string" ? r.note.replace(/\s+/g, " ").trim().slice(0, 60) : "", type: typeIds.includes(r.type) ? r.type : "other" });
    }
    return { rows, skipped };
  }
  const isDup = (row, txs) => txs.some((t) => t.date === row.date && t.currency === row.currency && Math.abs(t.amount - row.amount) < 0.005);

  return { CUR, MONTHS, DEFAULT_TYPES, pad, ymd, toDate, isYmd, dayNum, fromDayNum, addDays, monthKey, addMonths, monthsBetween, daysInMonth, lastDay, monthName, monthLabel, monthShort, dateLong, dayLabel,
    LINK_PREFS, linkLine, readLink, round2, convert, fmt, compact, niceScale, niceSpan, parseNum, keyIn, showEntry, entryValue, cleanTx, cleanTypes, cleanDebt, cleanEntry, cleanMethod, cleanMove, cleanRecurring, recurringDate, recurringDue, recurringTotal, packDocs, splitDocs, cleanChange, changePlan, SENT_FILE, cleanSent, meant, paidBy, fileOf, copyLabel, textMark, docsMark, EMPTY_FILE, BASE_FILE, moveSides, moveCost, txValue, summarize, monthNote, series,
    timeline, balanceAt, totalSeries, netAt, netSeries, projection, cleanTerms, termPay, interestFor, interestFrom, planRun, debtPlan, blocks, cardCharges, cardDraws, accountFlow, cashFlow, cbRates, cbDefault, txCashback, cashbackMonth, METHOD_KINDS, CARD_COLORS, DEFAULT_COLOR, cleanRate, rateTakes, rateDue, normCur, cleanScan, isDup };
})();
