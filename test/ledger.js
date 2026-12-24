// An independent second calculation of every balance, compared with the app's own on thousands of random sets of records.
const fs = require("fs");
const html = fs.readFileSync(process.argv[2] || "dist/index.html", "utf8");
const src = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes("globalThis.Core")); new Function(src)(); const C = globalThis.Core;
let seed = 7; const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (a) => a[Math.floor(R() * a.length)], cents = (x) => Math.round(x * 100) / 100;
const day = (i) => { const d = new Date(Date.UTC(2026, 11, 22 + i)); return d.toISOString().slice(0, 10); };
const TODAY = day(119), RATE = 4.0153, to = (v, a, b, r) => (a === b ? v : a === "SAR" ? v / r : v * r);
let worlds = 0, compared = 0, bad = [], worst = 0;
for (let w = 0; w < 4000; w++) {
  let clock = 1000; const stamp = () => (clock += 1 + Math.floor(R() * 5));
  const M = [["b1", "debit", "SAR"], ["b2", "debit", "EUR"], ["k", "cash", "SAR"], ["c1", "credit", pick(["SAR", "EUR"])]].map(([id, kind, currency]) => C.cleanMethod(id, { kind, name: id, currency, startBalance: kind === "credit" ? cents(R() * 3000) : 0, startDate: day(0), createdAt: stamp(), cbBase: kind === "credit" ? 2.5 : 0, cbHigh: kind === "credit" ? 5 : 0, cbTypes: ["groceries"], cbCap: kind === "credit" && R() < 0.4 ? pick([15, 40, 100]) : null }));
  const D = ["l1", "l2"].map((id) => { const s = cents(500 + R() * 9000); return C.cleanDebt(id, { name: id, currency: "EUR", original: s, startBalance: s, startDate: day(0), createdAt: stamp() }); });
  const tx = [], mv = [], en = [], n = 5 + Math.floor(R() * 60), rate = () => cents(390 + R() * 30) / 100;
  for (let i = 0; i < n; i++) {
    const date = day(Math.floor(R() * 119)), at = stamp(), k = R(), cur = pick(["SAR", "SAR", "EUR"]);
    if (k < 0.55) { const m = pick([...M, null]), ty = pick(["groceries", "eatout", "travel"]); tx.push(C.cleanTx("t" + i, { amount: cents(1 + R() * 400), currency: cur, type: ty, note: "", date, rate: rate(), createdAt: at, method: m ? m.id : "", cb: m ? C.cbDefault(m, ty) : 0, ...(m && m.kind === "credit" && R() < 0.1 ? { cbFix: cents(R() * 30) } : {}) })); }
    else if (k < 0.63) mv.push(C.cleanMove("m" + i, { kind: "withdrawal", from: pick(["b1", "b2", ""]), to: "k", amount: cents(50 + R() * 900), currency: "SAR", rate: rate(), date, createdAt: at }));
    else if (k < 0.78) { const [f, t] = pick([["b1", "b2"], ["b2", "b1"], ["", "b1"], ["", "b2"], ["b1", ""], ["b2", ""], ["b1", "k"]]), cf = f === "b2" ? "EUR" : "SAR", ct = t === "b2" ? "EUR" : "SAR", both = f && t, a = cents(20 + R() * 3000), r = rate(), c0 = both ? cf : f ? cf : ct; mv.push(C.cleanMove("m" + i, { kind: "transfer", from: f, to: t, amount: a, currency: c0, got: both ? cents(to(a, cf, ct, r) * (0.98 + R() * 0.02)) : a, gotCurrency: both ? ct : c0, rate: r, date, createdAt: at })); }
    else if (k < 0.9) { const o = pick(["l1", "l2", "c1"]); en.push(C.cleanEntry("e" + i, { debtId: o, kind: "payment", amount: cents(20 + R() * 700), date, balanceAfter: R() < 0.3 ? cents(R() * 5000) : null, add: R() < 0.4 ? cents(R() * 90) : 0, from: pick(["", "b1", "b2", "k"]), rate: rate(), createdAt: at })); }
    else en.push(C.cleanEntry("e" + i, { debtId: pick(["b1", "b2", "k", "c1", "l1", "l2"]), kind: "balance", amount: 0, date, balanceAfter: cents(R() * 9000), createdAt: at }));
  }
  const txs = tx.filter(Boolean), moves = mv.filter(Boolean), ents = en.filter(Boolean), late = (e, d, c) => e.date > d || (e.date === d && e.createdAt >= c);
  const curOf = Object.fromEntries([...M, ...D].map((x) => [x.id, x.currency])), pays = ents.filter((e) => e.kind === "payment" && e.from).map((e) => ({ id: e.id, from: e.from, to: e.debtId, amount: e.amount, currency: curOf[e.debtId], rate: e.rate, date: e.date, createdAt: e.createdAt }));
  // the second calculation: one ledger, every record posted to every place it touches, walked once in time order
  const all = [...txs.map((x) => ({ t: "tx", ...x })), ...moves.map((x) => ({ t: "mv", ...x })), ...ents.map((x) => ({ t: "en", ...x }))].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  const bal = {}, capUsed = {}; for (const m of M) bal[m.id] = m.kind === "credit" ? m.startBalance : null; for (const d of D) bal[d.id] = d.startBalance;
  const add = (id, v) => { if (bal[id] != null) bal[id] = cents(bal[id] + v); };
  for (const e of all) {
    if (e.t === "tx" && e.method) {
      const m = M.find((x) => x.id === e.method), v = cents(to(e.amount, e.currency, m.currency, e.rate));
      if (m.kind !== "credit") add(m.id, -v);
      else if (late(e, m.startDate, m.createdAt)) { let cb = Math.min(e.cbFix != null ? e.cbFix : e.cb > 0 ? cents((to(e.amount, e.currency, m.currency, e.rate) * e.cb) / 100) : 0, to(e.amount, e.currency, m.currency, e.rate)); const key = e.date.slice(0, 7); if (m.cbCap != null) { const u = capUsed[key] || 0; cb = Math.max(0, Math.min(cb, cents(m.cbCap - u))); capUsed[key] = cents(u + cb); } add(m.id, cents(to(e.amount, e.currency, m.currency, e.rate) - cb)); }
    } else if (e.t === "mv") {
      const got = e.kind === "transfer" ? [e.got, e.gotCurrency] : [e.amount, e.currency];
      if (e.from) add(e.from, -cents(to(e.amount, e.currency, curOf[e.from], e.rate)));
      if (e.to) { if (bal[e.to] == null) bal[e.to] = 0; add(e.to, cents(to(got[0], got[1], curOf[e.to], e.rate))); }
    } else if (e.t === "en") {
      if (e.kind === "balance") bal[e.debtId] = e.balanceAfter;
      else { if (e.from) add(e.from, -cents(to(e.amount, curOf[e.debtId], curOf[e.from], e.rate || RATE))); bal[e.debtId] = e.balanceAfter != null ? e.balanceAfter : Math.max(0, cents(bal[e.debtId] - e.amount + (e.add || 0))); }
    }
  }
  const app = {};
  for (const m of M) if (m.kind === "credit") { const ch = C.cardCharges(txs, m, RATE), dr = C.cardDraws(moves, m, RATE); app[m.id] = C.timeline(m, ents, ch.list.concat(dr.list)).balance; } else { const f = C.accountFlow(txs, moves, ents, pays, m, RATE); app[m.id] = f ? f.tl.balance : null; }
  for (const d of D) app[d.id] = C.timeline(d, ents).balance;
  for (const id of Object.keys(bal)) { compared++; const g = app[id], x = bal[id], gap = g == null || x == null ? (g === x ? 0 : 1e9) : Math.abs(g - x); worst = Math.max(worst, gap === 1e9 ? 0 : gap); if (gap > 0.011) bad.push([w, id, g, x]); }
  worlds++;
}
console.log(worlds, "sets of records,", compared, "balances compared, largest gap", worst.toFixed(3), ", differences:", bad.length, JSON.stringify(bad.slice(0, 5)));
