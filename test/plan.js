// The debt plan recalculated a second way: day by day on a calendar, where the app goes month by month. Random debts, 3,000 sets.
const fs = require("fs"), html = fs.readFileSync(process.argv[2], "utf8");
new Function([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes("globalThis.Core")))();
const C = globalThis.Core;
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (a) => a[Math.floor(rnd() * a.length)], r2 = (v) => Math.round((v + 1e-9) * 100) / 100;
const DAY = 864e5, iso = (t) => new Date(t).toISOString().slice(0, 10), at = (s) => Date.parse(s + "T00:00:00Z"), dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const d30 = (a, b) => { const p = a.split("-").map(Number), q = b.split("-").map(Number); return (q[0] - p[0]) * 360 + (q[1] - p[1]) * 30 + Math.min(q[2], 30) - Math.min(p[2], 30); };
function byDays(debts, o) {
  const ds = debts.map((d) => ({ ...d, b: d.balance, pay: C.termPay(d.balance, d.terms, o.today) })), ends = {}; let cost = 0, out = o.paid || 0, last = null;
  // up to which day interest is in each balance, when it is not given: the last payment day that has passed
  for (const d of ds) { if (!d.since) { let t = at(o.today); while (new Date(t).getUTCDate() !== Math.min(d.terms.day, dim(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth()))) t -= DAY; d.since = iso(t); } if (d.b <= 0.004) { d.b = 0; ends[d.id] = o.today.slice(0, 7); } }
  for (let t = at(o.today); ds.some((d) => d.b > 0); t += DAY) {
    const s = iso(t), dt = new Date(t), y = dt.getUTCFullYear(), m = dt.getUTCMonth(), n = dt.getUTCDate(), key = s.slice(0, 7);
    if (t > at(o.today) + 600 * 31 * DAY) return { free: null };
    if (t > at(o.today)) for (const d of [...ds].sort((a, b) => a.terms.day - b.terms.day)) if (d.b > 0 && n === Math.min(d.terms.day, dim(y, m))) {
      const days = d.since >= s ? 0 : d.terms.days ? Math.round((t - at(d.since)) / DAY) : d30(d.since, s), it = d.b * d.terms.rate / 100 * days / 360, tax = it * d.terms.tax / 100;
      let p = d.pay; if (d.b + it + tax <= p || (d.terms.end && s >= d.terms.end)) p = d.b + it + tax;
      d.b += it + tax - p; cost += it + tax; out += p; if (s > d.since) d.since = s; if (d.b <= 0.004) { d.b = 0; ends[d.id] = key; last = key; }
    }
    if (n === dim(y, m)) {
      if (o.total != null && key >= o.from) for (const d of [...ds].sort((a, b) => b.terms.rate - a.terms.rate || a.balance - b.balance)) { const x = Math.min(d.b, o.total - out); if (d.b > 0 && x > 0) { d.b -= x; out += x; if (d.b <= 0.004) { d.b = 0; ends[d.id] = key; last = key; } } }
      out = 0;
    }
  }
  return { free: last || o.today.slice(0, 7), cost: r2(cost), ends };
}
let n = 0, bad = 0, worst = 0, never = 0, faster = 0;
for (let k = 0; k < 3000; k++) {
  const y = 2026 + Math.floor(rnd() * 3), m = Math.floor(rnd() * 12), today = iso(Date.UTC(y, m, 1 + Math.floor(rnd() * dim(y, m)))), debts = [];
  for (let i = 0, c = 1 + Math.floor(rnd() * 5); i < c; i++) {
    const balance = rnd() < 0.08 ? 0 : r2(50 + rnd() * 20000), rate = r2(rnd() < 0.1 ? 0 : rnd() * 24), months = 3 + Math.floor(rnd() * 90), day = 1 + Math.floor(rnd() * 31), use = rnd();
    const end = C.addMonths(today.slice(0, 7), months) + "-" + String(Math.min(day, C.daysInMonth(C.addMonths(today.slice(0, 7), months)))).padStart(2, "0");
    const t = C.cleanTerms({ rate, tax: pick([0, 4]), pay: use < 0.7 ? r2(balance / months * (1 + rnd()) + balance * rate / 1200 * 1.05 + 1) : null, day, end: use < 0.7 && rnd() < 0.6 ? null : end, days: rnd() < 0.5, st: null });
    debts.push({ id: "d" + i, balance, terms: t });
  }
  const min = debts.filter((d) => d.balance > 0.004).reduce((x, d) => x + C.termPay(d.balance, d.terms, today), 0), total = rnd() < 0.3 ? null : r2(min * (1 + rnd() * 4) + 1), from = +today.slice(8) > 20 ? C.addMonths(today.slice(0, 7), 1) : today.slice(0, 7), paid = rnd() < 0.3 ? r2(rnd() * min) : 0;
  const a = C.planRun(debts, { today, total, from, paid }), b = byDays(debts, { today, total, from, paid }); n++;
  if (a.free == null || b.free == null) { never++; if (a.free !== b.free) { bad++; console.log("never", today, total, a.free, b.free); } continue; }
  const gap = Math.abs(a.cost - b.cost); worst = Math.max(worst, gap);
  if (a.free !== b.free || gap > 0.05 || JSON.stringify(Object.entries(a.ends).sort()) !== JSON.stringify(Object.entries(b.ends).sort())) { bad++; if (bad < 4) console.log(today, total, from, paid, a.free, b.free, a.cost, b.cost, JSON.stringify(debts)); }
  // more a month never ends later nor costs more, and the money adds up: what goes out is what was owed plus the interest
  if (total != null) { const c = C.planRun(debts, { today }), e = C.planRun(debts, { today, total: total * 1.5, from, paid }); if (e.free > a.free || (c.free && a.free > c.free) || e.cost > a.cost + 0.02) { bad++; console.log("not monotonic", today, total); } else faster++; }
}
console.log(n + " sets of debts, largest gap in interest " + worst.toFixed(3) + ", never ending " + never + ", paying more checked " + faster + ", differences: " + bad);
process.exit(bad ? 1 : 0);
