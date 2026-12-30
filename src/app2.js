// ---------- rendering ----------
let raf = 0;
function invalidate() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
// A card's identity colour for dots, bar segments and chip marks; the steps live in the stylesheet, one set per mode.
const mcolor = (m) => "--c:" + (m && C.CARD_COLORS.includes(m.color) ? "var(--m-" + m.color + ")" : "var(--mute)");
const cgrad = (color) => "c-" + (C.CARD_COLORS.includes(color) ? color : "navy");
// The same amount in the other currency, quiet and in brackets under the main one. Shown on spending and on balances only:
// never on transfers, withdrawals or payments, whose amounts on both sides are known and whose cost is worked out from them.
const otherCur = (cur) => (cur === "EUR" ? "SAR" : "EUR");
// v is already in currency `cur`; nothing is shown when it could not be converted
const altSpan = (v, cur, whole, id) => (v == null || !isFinite(v) ? null : h("span", { class: "alt", id }, "(" + C.fmt(v, cur, whole) + ")"));
// a balance or sum held in `from`, in the other currency at today's rate
const altFrom = (v, from, whole, id) => altSpan(C.convert(v, from, otherCur(from), S.rate), otherCur(from), whole, id);
const heroAlt = (span) => (span ? h("p", { class: "hero-alt" }, span) : null);

const thisYear = () => +todayStr().slice(0, 4);
// the year of the first expense, the furthest back the Year view goes
const firstYear = () => { const f = firstDate(); return f ? Math.min(+f.slice(0, 4), thisYear()) : thisYear(); };

function render() {
  const monthly = S.tab === "month" || S.tab === "list", yearly = S.tab === "trends" && S.trendView === "year" && S.txs.length > 0;
  if (yearly) S.year = Math.max(firstYear(), Math.min(thisYear(), S.year));
  $("title").textContent = monthly ? C.monthName(S.month) : S.tab === "trends" ? "Trends" : "Wallet";
  $("titleSub").textContent = monthly ? S.month.slice(0, 4) : yearly ? String(S.year) : "";
  $("prevM").hidden = $("nextM").hidden = !monthly && !yearly;
  $("prevM").setAttribute("aria-label", yearly ? "Previous year" : "Previous month");
  $("nextM").setAttribute("aria-label", yearly ? "Next year" : "Next month");
  $("prevM").disabled = yearly && S.year <= firstYear();
  $("nextM").disabled = yearly ? S.year >= thisYear() : S.month >= C.monthKey(todayStr());
  $("openSet").hidden = S.tab === "wallet";
  $("wAdd").hidden = S.tab !== "wallet" || !!W.sel;
  $("wDone").hidden = S.tab !== "wallet" || !W.sel;
  for (const b of $("tabs").querySelectorAll("[data-tab]")) { if (b.dataset.tab === S.tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
  for (const v of ["month", "list", "trends", "wallet"]) $("v-" + v).hidden = v !== S.tab;
  renderNotice();
  if (!S.ready) return;
  if (S.tab === "month") renderMonth();
  else if (S.tab === "list") renderList();
  else if (S.tab === "trends") renderTrends();
  else renderWallet();
}
function fitHero(el, text) {
  el.textContent = text;
  el.classList.toggle("long", text.length > 8 && text.length <= 11);
  el.classList.toggle("xlong", text.length > 11);
}
function table(head, rows) {
  return h("table", {}, h("thead", {}, h("tr", {}, head.map((c) => h("th", { scope: "col" }, c)))), h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c))))));
}
const section = (title, right) => h("div", { class: "h2" }, h("h2", {}, title), right || null);
// `own` is set on a card's own page, where naming the card on every row would only repeat the title.
function txRow(t, today, dated, own) {
  const ty = typeOf(norm(t.type)), m = methodOf(t.method);
  const main = t.note || ty.name;
  // an expense added by a subscription says "Monthly" where others name their type (the icon already shows the type)
  const bits = [dated ? C.dayLabel(t.date, today) : null, t.rec ? "Monthly" : t.note ? ty.name : null].filter(Boolean);
  const back = m ? C.txCashback(t, m, S.rate) : 0;
  const sub = h("span", { class: "t2" }, bits.length ? h("span", { class: "what" }, bits.join(", ")) : null, m && !own ? [h("i", { class: "mdot", style: mcolor(m) }), h("span", { class: "how" }, m.name)] : null);
  return h("button", { class: "row" + (S.flash === t.id ? " flash" : ""), type: "button", onclick: () => openAdd(t),
    "aria-label": main + ", " + C.fmt(t.amount, t.currency) + (bits.length ? ", " + bits.join(", ") : "") + (m ? ", paid with " + m.name : "") + (back > 0 ? ", " + C.fmt(back, m.currency) + " cashback" : "") + ". Edit." },
    h("span", { class: "badge" }, icon(ty.icon)),
    h("span", { class: "nm" }, h("span", { class: "t1" }, main), sub),
    h("span", { class: "amt" }, C.fmt(t.amount, t.currency), altSpan(C.txValue(t, otherCur(t.currency), S.rate), otherCur(t.currency)), back > 0 ? h("small", {}, "+" + C.fmt(back, m.currency) + " back") : null));
}

// ----- what is owed -----
// A credit card whose rate and monthly payment are known is being paid off like a loan, and counts as debt with them.
const carried = (m) => m.kind === "credit" && !!m.terms;
const owesDebt = () => S.debts.length > 0 || S.methods.some(carried);
function debtData() {
  const tls = S.debts.map((debt) => ({ debt, tl: C.timeline(debt, S.entries) }));
  for (const m of S.methods) if (carried(m)) { const { tl } = cardTimeline(m); tls.push({ debt: { ...m, card: true, original: Math.max(...tl.points.map((p) => p.balance)) }, tl }); }
  if (!tls.length) return null;
  const cur = tls.every((x) => x.debt.currency === tls[0].debt.currency) ? tls[0].debt.currency : S.display;
  let original = 0, balance = 0, missing = 0;
  for (const { debt, tl } of tls) {
    const o = C.convert(debt.original, debt.currency, cur, S.rate), b = C.convert(tl.balance, debt.currency, cur, S.rate);
    if (o == null || b == null) { missing++; continue; }
    original += o; balance += b;
  }
  if (!(original > 0)) return null;
  return { cur, tls, original, balance, missing, proj: C.projection(tls, todayStr(), cur, S.rate) };
}
// What was paid on them in one month, in the currency they are shown in.
function paidOnDebts(D, key) {
  let paid = 0;
  for (const { debt, tl } of D.tls) for (const p of tl.points) if (p.kind === "payment" && C.monthKey(p.date) === key) paid += C.convert(p.amount, debt.currency, D.cur, S.rate) || 0;
  return paid;
}
// What `total` a month (else the amount being tried, else the kept plan, else only the monthly payments) does to these debts.
// `list` holds the debts it can count, `missing` the ones whose rate is not known.
function planData(total) {
  const D = debtData();
  if (!D) return null;
  const today = todayStr(), key = C.monthKey(today), cur = D.cur, list = [], missing = [], conv = (v, c) => C.convert(v, c, cur, S.rate);
  let paid = 0, now = 0;
  for (const { debt, tl } of D.tls) {
    const t = debt.terms, balance = conv(tl.balance, debt.currency);
    if (!t || balance == null) { if (tl.balance > 0.004) missing.push(debt); continue; }
    list.push({ id: debt.id, debt, balance, terms: { ...t, pay: t.pay == null ? null : conv(t.pay, debt.currency) }, since: C.interestFrom(tl.points, t) });
    now += balance * (t.rate / 1200) * (t.days ? 365 / 360 : 1) * (1 + t.tax / 100);
    for (const p of tl.points) if (p.kind === "payment" && C.monthKey(p.date) === key) paid += conv(p.amount, debt.currency);
  }
  const kept = S.plan ? conv(S.plan.total, S.plan.currency) : null, want = total !== undefined ? total : S.planTry != null ? S.planTry : kept;
  return { ...C.debtPlan(list, today, want, paid), D, cur, list, missing, paid, want, kept, owed: list.reduce((x, d) => x + d.balance, 0), monthly: now };
}
const cardTimeline = (m) => { const ch = C.cardCharges(S.txs, m, S.rate), dr = C.cardDraws(S.moves, m, S.rate); return { tl: C.timeline(m, S.entries, ch.list.concat(dr.list)), skipped: ch.skipped + dr.skipped }; };
// Money held: cash wallets ("cash") and bank accounts ("debit"). One counts once its amount has been set or money moved into it.
const heldOf = (m) => C.accountFlow(S.txs, S.moves, S.entries, S.pays, m, S.rate);
function heldData(kind) {
  const list = [];
  for (const m of S.methods) if (m.kind === kind) { const f = heldOf(m); if (f) list.push({ m, ...f }); }
  if (!list.length) return null;
  const cur = list.every((x) => x.m.currency === list[0].m.currency) ? list[0].m.currency : S.display;
  let total = 0, missing = 0;
  for (const x of list) { const v = C.convert(x.tl.balance, x.m.currency, cur, S.rate); if (v == null) missing++; else total += v; }
  return { cur, list, total, missing };
}
// What moved in one month on a balance history: the sum and count of the points that pass `test`.
function monthFlow(tl, key, test) {
  let sum = 0, n = 0;
  for (const p of tl.points) if (test(p) && C.monthKey(p.date) === key) { sum += p.amount; n++; }
  return { sum, n };
}
// Left an account other than by spending: a withdrawal, a transfer, a payment on a card or loan.
const movedOut = (p) => p.kind === "wout" || p.kind === "tout" || p.kind === "pout";
// Cash taken out: a withdrawal, or a transfer into the wallet from a bank account.
const drawn = (p) => p.kind === "in" || (p.kind === "tin" && !!methodOf(p.other) && methodOf(p.other).kind === "debit");
// The same over several accounts, in one currency.
function groupFlow(H, key, test) {
  let sum = 0, n = 0;
  for (const x of H.list) { const f = monthFlow(x.tl, key, test), v = C.convert(f.sum, x.m.currency, H.cur, S.rate); if (v != null) { sum += v; n += f.n; } }
  return { sum, n };
}
// What transfers lost on the way in one year (fees, exchange rate), in the display currency. Gains against the saved rate are not netted off.
function lostIn(year) {
  let sum = 0, n = 0;
  for (const v of S.moves) if (v.date.slice(0, 4) === year) { const c = C.moveCost(v, S.rate); if (c && c.cost > 0.004) { const a = C.convert(c.cost, c.currency, S.display, v.rate || S.rate); if (a != null) { sum += a; n++; } } }
  return { sum, n };
}
function cardsData() {
  const cards = S.methods.filter((m) => m.kind === "credit" && !m.terms);   // the others count as debt
  if (!cards.length) return null;
  const cur = cards.every((m) => m.currency === cards[0].currency) ? cards[0].currency : S.display;
  let owed = 0, missing = 0;
  const list = cards.map((m) => { const d = cardTimeline(m), v = C.convert(d.tl.balance, m.currency, cur, S.rate); if (v == null) missing++; else owed += v; return { m, ...d }; });
  return { cur, list, owed, missing };
}
// Everything owed, loans and cards together, in the display currency.
function owedTotal() {
  const D = debtData(), K = cardsData(), cur = S.display;
  let total = 0, missing = 0, any = false;
  if (D) { any = true; const v = C.convert(D.balance, D.cur, cur, S.rate); if (v == null) missing++; else total += v; missing += D.missing; }
  if (K) { any = true; const v = C.convert(K.owed, K.cur, cur, S.rate); if (v == null) missing++; else total += v; missing += K.missing; }
  return any ? { total, missing, cur } : null;
}

function renderMonth() {
  const today = todayStr(), curKey = C.monthKey(today), key = S.month, isCur = key === curKey, txs = S.txs, cur = S.display;
  const day = isCur ? +today.slice(8, 10) : 0;
  const sum = C.summarize(txs, key, cur, S.rate, 0, norm);
  const cmp = isCur ? C.summarize(txs, key, cur, S.rate, day, norm) : sum;
  const prevKey = C.addMonths(key, -1);
  const prev = C.summarize(txs, prevKey, cur, S.rate, day, norm);
  const hasPrev = prev.count > 0 && fullMonth(prevKey);
  const out = [];
  // the month in the other currency, each expense at its own day's rate, as the totals would read with the other currency chosen
  const other = otherCur(cur), sumO = C.summarize(txs, key, other, S.rate, 0, norm), altOk = !sum.skipped && !sumO.skipped;

  // headline plate
  const total = h("p", { class: "hero", id: "mTotal" });
  fitHero(total, C.fmt(sum.total, cur, true));
  const totalAlt = altOk && sum.count > 0 ? heroAlt(altSpan(sumO.total, other, true, "mTotalAlt")) : null;
  let delta = null;
  if (hasPrev && sum.count > 0) {
    const diff = cmp.total - prev.total, tail = C.monthName(prevKey) + (isCur ? " by day " + day : "");
    delta = Math.abs(diff) < 1 ? h("p", { class: "delta", id: "mDelta" }, "Level with " + tail)
      : h("p", { class: "delta", id: "mDelta" }, icon(diff > 0 ? "up" : "down", diff > 0 ? "up" : "down"), C.fmt(Math.abs(diff), cur, true) + (diff > 0 ? " more than " : " less than ") + tail);
  }
  const cb = C.cashbackMonth(txs, S.mmap, key, cur, S.rate);
  const cbLine = cb.total > 0.004 ? h("p", { class: "delta", id: "mCb", style: "color:var(--good)" }, icon("swap"), C.fmt(cb.total, cur) + " cashback earned") : null;
  const skip = sum.skipped ? h("p", { class: "note", id: "mSkip" }, sum.skipped + (sum.skipped === 1 ? " expense in another currency is" : " expenses in another currency are") + " left out of this total. Set the euro rate in Settings.") : null;
  const days = sum.byDay.length;
  const dayStr = (i) => key + "-" + C.pad(i + 1);
  const dayText = (i) => (sum.cntDay[i] ? C.fmt(sum.byDay[i], cur) + " in " + sum.cntDay[i] + (sum.cntDay[i] === 1 ? " expense" : " expenses") : "Nothing spent");
  const readL = h("span", { id: "mReadL" }), readR = h("b", { id: "mReadR" });
  const readout = (i) => {
    S.daySel = i;
    if (i == null) { readL.textContent = isCur ? "Average per day so far" : "Average per day"; readR.textContent = C.fmt(cmp.total / (isCur ? day : days), cur, true); }
    else { readL.textContent = C.dayLabel(dayStr(i), today); readR.textContent = dayText(i); }
  };
  if (S.daySel != null && S.daySel >= days) S.daySel = null;
  readout(S.daySel);
  const chart = h("div", { class: "chart", id: "mChart" });
  const dayRows = [];
  sum.byDay.forEach((v, i) => { if (sum.cntDay[i]) dayRows.push([C.dayLabel(dayStr(i), today), C.fmt(v, cur)]); });
  out.push(h("div", { class: "plate" }, h("p", { class: "lab" }, "Spent in " + C.monthName(key)), total, totalAlt, delta, cbLine, skip,
    h("div", { class: "read" }, readL, readR), chart,
    h("details", { class: "tbl" }, h("summary", {}, "Show days as a table"), h("div", { id: "mTbl" }, dayRows.length ? table(["Day", "Spent"], dayRows) : h("p", { class: "cap" }, "No expenses in this month.")))));

  // by type, largest first
  const types = [...sum.byType.entries()].sort((a, b) => b[1] - a[1]), few = types.length > 6 && !S.typesAll ? types.slice(0, 5) : types;
  const max = types.length ? types[0][1] : 0;
  if (sum.count === 0) {
    out.push(h("div", { class: "empty", id: "mEmpty" }, h("p", {}, "No expenses in " + C.monthName(key) + (isCur ? " yet." : ".")), isCur ? h("button", { class: "btn primary", type: "button", onclick: () => openAdd() }, "Add an expense") : null,
      isCur && canBring() ? h("button", { class: "link", type: "button", id: "mBring", onclick: ghBring }, "Bring my records from another FinTrack") : null));
  } else {
    out.push(section("By type"), hasPrev ? h("p", { class: "cap", style: "margin:-8px 2px 0" }, "Arrows compare with " + C.monthName(prevKey) + (isCur ? " up to day " + day + "." : ".")) : null,
      h("div", { class: "group", id: "mTypes" }, few.map(([id, v]) => {
        const t = typeOf(id);
        const diff = hasPrev ? (cmp.byType.get(id) || 0) - (prev.byType.get(id) || 0) : 0;
        const sub = Math.abs(diff) >= 1 ? h("span", { class: "t2" }, icon(diff > 0 ? "up" : "down", diff > 0 ? "up" : "down"), h("span", {}, C.fmt(Math.abs(diff), cur, true) + (diff > 0 ? " more" : " less"))) : null;
        return h("button", { class: "row", type: "button", onclick: () => { S.listType = id; S.listMethod = "all"; go("list"); } },
          h("span", { class: "badge" }, icon(t.icon)), h("span", { class: "nm" }, h("span", { class: "t1" }, t.name), sub), h("span", { class: "amt" }, C.fmt(v, cur, true), altOk ? altSpan(sumO.byType.get(id) || 0, other, true) : null),
          h("span", { class: "bar", style: "width:" + (max > 0 ? Math.max(1, (v / max) * 100) : 0) + "%" }));
      })),
      types.length > 6 ? h("button", { class: "link", type: "button", id: "mTypesAll", style: "justify-self:start", onclick: () => { S.typesAll = !S.typesAll; invalidate(); } }, S.typesAll ? "Show the first five" : "Show all " + types.length + " types") : null);
  }

  // how it was paid
  const paid = [...sum.byMethod.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (paid.length > 1) {
    out.push(h("div", { class: "plate", id: "mPaid" }, h("p", { class: "lab" }, "Paid with"),
      h("div", { class: "split", role: "img", "aria-label": "Share of the month by payment method" }, paid.map(([id, v]) => h("i", { style: mcolor(methodOf(id)) + ";flex:" + Math.max(v, sum.total * 0.012) }))),
      h("div", { class: "mlist", id: "mMethods" }, paid.map(([id, v]) => {
        const m = methodOf(id), c = id && cb.by.get(id);
        return h("button", { class: "mrow", type: "button", onclick: () => { S.listMethod = id || "none"; S.listType = "all"; go("list"); } },
          h("i", { class: "dot", style: mcolor(m) }),
          h("span", { class: "nm" }, m ? m.name : id ? "Removed card" : "Not set", h("small", {}, Math.round((v / sum.total) * 100) + "% of the month", c ? [", ", h("b", {}, "+" + C.fmt(c.earned, m.currency) + " back" + (c.capped ? " (capped)" : ""))] : null)),
          h("span", { class: "amt" }, C.fmt(v, cur, true), altOk ? altSpan(sumO.byMethod.get(id), other, true) : null));
      }))));
  }

  // what is owed
  const D = debtData(), K = cardsData(), owed = [];
  if (D) {
    const paidIn = paidOnDebts(D, key);
    const aim = S.plan && D.balance > 0.004 && (!S.plan.from || S.plan.from <= key) ? C.convert(S.plan.total, S.plan.currency, D.cur, S.rate) : null;   // the plan kept, once it counts
    owed.push(h("button", { class: "row", type: "button", id: "mDebt", onclick: openPlan }, h("span", { class: "badge" }, icon("flag")),
      h("span", { class: "nm" }, h("span", { class: "t1" }, "Debt left"), h("span", { class: "t2", id: "mDebtSub" }, h("span", {}, aim ? C.fmt(paidIn, D.cur, true) + " of " + C.fmt(aim, D.cur, true) + " paid in " + C.monthName(key) : paidIn > 0 ? C.fmt(paidIn, D.cur, true) + " paid in " + C.monthName(key) : "No payment logged in " + C.monthName(key)))),
      h("span", { class: "amt" }, h("span", { id: "mDebtAmt" }, C.fmt(D.balance, D.cur, true)), D.missing ? null : altFrom(D.balance, D.cur, true)),
      D.balance < D.original * 0.995 ? h("span", { class: "bar", style: "width:" + Math.max(0, Math.min(100, (1 - D.balance / D.original) * 100)) + "%" }) : null));
  }
  if (K) {
    let cardPaid = 0;
    for (const { m, tl } of K.list) for (const p of tl.points) if (p.kind === "payment" && C.monthKey(p.date) === key) cardPaid += C.convert(p.amount, m.currency, K.cur, S.rate) || 0;
    owed.push(h("button", { class: "row", type: "button", id: "mCards", onclick: openAccounts }, h("span", { class: "badge" }, icon("card")),
      h("span", { class: "nm" }, h("span", { class: "t1" }, K.list.length === 1 ? "Owed on " + K.list[0].m.name : "Owed on cards"), h("span", { class: "t2", id: "mCardSub" }, h("span", {}, K.missing ? "Set the euro rate to count every card" : cardPaid > 0 ? C.fmt(cardPaid, K.cur, true) + " paid in " + C.monthName(key) : "No payment logged in " + C.monthName(key)))),
      h("span", { class: "amt" }, h("span", { id: "mCardAmt" }, C.fmt(K.owed, K.cur, true)), K.missing ? null : altFrom(K.owed, K.cur, true))));
  }
  const BK = heldData("debit");
  if (BK) {
    const mv = groupFlow(BK, key, movedOut);
    // several accounts: say what each holds, since a transfer between them is not money that left the bank
    const each = BK.list.length > 1 ? BK.list.map((x) => x.m.name + " " + C.fmt(x.tl.balance, x.m.currency, true)).join(", ") : null;
    owed.push(h("button", { class: "row", type: "button", id: "mBank", onclick: openAccounts }, h("span", { class: "badge" }, icon("bank")),
      h("span", { class: "nm" }, h("span", { class: "t1" }, "In the bank"), h("span", { class: "t2", id: "mBankSub" }, h("span", {}, BK.missing ? "Set the euro rate to count every account" : each ? each : mv.n ? C.fmt(mv.sum, BK.cur, true) + " moved out in " + C.monthName(key) : "Nothing moved out in " + C.monthName(key)))),
      h("span", { class: "amt" }, h("span", { id: "mBankAmt" }, C.fmt(BK.total, BK.cur, true)), BK.missing ? null : altFrom(BK.total, BK.cur, true))));
  }
  const KH = heldData("cash");
  if (KH) {
    const dr = groupFlow(KH, key, drawn);
    owed.push(h("button", { class: "row", type: "button", id: "mCash", onclick: openAccounts }, h("span", { class: "badge" }, icon("cash")),
      h("span", { class: "nm" }, h("span", { class: "t1" }, "Cash on hand"), h("span", { class: "t2", id: "mCashSub" }, h("span", {}, KH.missing ? "Set the euro rate to count every wallet" : dr.n ? C.fmt(dr.sum, KH.cur, true) + " withdrawn in " + C.monthName(key) : "Nothing withdrawn in " + C.monthName(key)))),
      h("span", { class: "amt" }, h("span", { id: "mCashAmt" }, C.fmt(KH.total, KH.cur, true)), KH.missing ? null : altFrom(KH.total, KH.cur, true))));
  }
  if (owed.length) out.push(h("div", { class: "group wrap", id: "mOwed" }, owed));

  // the last few, at the end
  if (sum.count > 0) {
    const latest = txs.filter((t) => C.monthKey(t.date) === key).slice(0, 5);
    out.push(section("Latest", h("button", { class: "link", type: "button", onclick: () => { S.listType = "all"; S.listMethod = "all"; go("list"); } }, "All expenses")),
      h("div", { class: "group", id: "mLatest" }, latest.map((t) => txRow(t, today, true))));
  }
  fill($("v-month"), out);
  drawBars(chart, {
    values: sum.byDay, labels: sum.byDay.map((_, i) => (i % 7 === 0 ? String(i + 1) : "")), sel: S.daySel, height: 128, ticks: 2,
    label: "Spending per day in " + C.monthLabel(key) + ". Use the arrow keys to read each day.",
    aria: (i) => C.dayLabel(dayStr(i), today) + ": " + dayText(i), onSel: readout,
  });
}

function renderList() {
  const today = todayStr(), key = S.month, cur = S.display;
  const inMonth = S.txs.filter((t) => C.monthKey(t.date) === key);
  if (S.listMethod !== "all" && S.listMethod !== "none" && !methodOf(S.listMethod)) S.listMethod = "all";
  const byMethod = S.listMethod === "all" ? inMonth : inMonth.filter((t) => (S.listMethod === "none" ? !methodOf(t.method) : t.method === S.listMethod));
  const present = new Set(byMethod.map((t) => norm(t.type)));
  const chip = (id, name) => h("button", { class: "chip", type: "button", "aria-pressed": String(S.listType === id), onclick: () => { S.listType = id; invalidate(); } }, name);
  const mSel = methodOf(S.listMethod);
  const mChip = S.listMethod === "all" ? null : h("button", { class: "chip", type: "button", "aria-pressed": "true", "aria-label": "Showing " + (mSel ? mSel.name : "expenses with no payment method") + ". Tap to show all.", onclick: () => { S.listMethod = "all"; invalidate(); } },
    h("i", { class: "mdot", style: mcolor(mSel) }), mSel ? mSel.name : "Not set", " \u00d7");
  const allName = S.listMethod === "all" ? "All" : "All types";
  const rows = S.listType === "all" ? byMethod : byMethod.filter((t) => norm(t.type) === S.listType);
  let total = 0, skipped = 0, totalO = 0, skippedO = 0;
  for (const t of rows) { const v = C.txValue(t, cur, S.rate); if (v == null) skipped++; else total += v; const o = C.txValue(t, otherCur(cur), S.rate); if (o == null) skippedO++; else totalO += o; }
  const scope = (S.listType === "all" ? "" : typeOf(S.listType).name + " ") + (rows.length === 1 ? "expense" : "expenses");
  // monthly subscriptions sit here, with the expenses they add: one row that opens their list
  const out = [S.dead ? null : recEntry(), h("div", { class: "chips", id: "lChips" }, mChip, chip("all", allName), S.types.filter((t) => present.has(t.id) || t.id === S.listType).map((t) => chip(t.id, t.name))),
    h("p", { class: "cap", id: "lSum", style: "margin:0 2px" }, rows.length ? rows.length + " " + scope + ", " + C.fmt(total, cur) + (skipped ? " (" + skipped + " not converted)" : "") : "No " + scope + " in " + C.monthLabel(key) + ".",
      rows.length && !skipped && !skippedO ? [" ", altSpan(totalO, otherCur(cur))] : null)];
  let last = null, group = null;
  for (const t of rows) {
    if (t.date !== last) {
      last = t.date;
      let dayTotal = 0;
      for (const x of rows) if (x.date === t.date) dayTotal += C.txValue(x, cur, S.rate) || 0;
      group = h("div", { class: "group" });
      out.push(h("div", { class: "grp", style: "padding-bottom:0;margin-bottom:-6px" }, h("span", {}, C.dayLabel(t.date, today)), h("span", {}, C.fmt(dayTotal, cur))), group);
    }
    group.append(txRow(t, today, false));
  }
  fill($("v-list"), out);
}

// Months: the last 6 to 12 months, month by month. Year: one calendar year, picked with the arrows in the header.
const trendSeg = () => h("div", { class: "seg", id: "tSeg", role: "group", "aria-label": "Show trends by" },
  [["months", "Months"], ["year", "Year"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(S.trendView === v), onclick: () => { if (S.trendView !== v) { S.trendView = v; invalidate(); } } }, t)));

function renderTrends() {
  const today = todayStr(), curKey = C.monthKey(today), txs = S.txs, cur = S.display, day = +today.slice(8, 10);
  if (!txs.length) { fill($("v-trends"), h("div", { class: "empty", id: "tEmpty" }, h("p", {}, "Trends appear once there are expenses to compare."), h("button", { class: "btn primary", type: "button", onclick: () => openAdd() }, "Add an expense"))); return; }
  if (S.trendView === "year") { renderYear(); return; }
  let first = curKey;
  for (const t of txs) { const k = C.monthKey(t.date); if (k < first) first = k; }
  const n = Math.max(6, Math.min(12, C.monthsBetween(first, curKey) + 1));
  const ser = C.series(txs, curKey, n, cur, S.rate, norm);
  const seen = new Set();
  for (const s of ser) for (const id of s.byType.keys()) seen.add(id);
  if (S.trendType !== "all" && !S.typeIds.has(S.trendType)) S.trendType = "all";
  const type = S.trendType, isAll = type === "all", tName = isAll ? "" : typeOf(type).name;
  const chip = (id, name) => h("button", { class: "chip", type: "button", "aria-pressed": String(type === id), onclick: () => { S.trendType = id; invalidate(); } }, name);
  const totals = ser.map((s) => s.total);
  const vals = isAll ? totals : ser.map((s) => s.byType.get(type) || 0);
  const full = [], soft = new Set([n - 1]), f0 = firstDate();
  for (let i = 0; i < n - 1; i++) { if (fullMonth(ser[i].key)) full.push(vals[i]); else if (ser[i].key === first) soft.add(i); }
  const avg = full.length ? full.reduce((a, b) => a + b, 0) / full.length : null;
  // the same figures in the other currency, each expense at its own day's rate
  const other = otherCur(cur), serO = C.series(txs, curKey, n, other, S.rate, norm), altOk = ser.every((s) => !s.skipped) && serO.every((s) => !s.skipped);
  const valsO = isAll ? serO.map((s) => s.total) : serO.map((s) => s.byType.get(type) || 0), fullO = [];
  for (let i = 0; i < n - 1; i++) if (fullMonth(ser[i].key)) fullO.push(valsO[i]);
  const avgO = fullO.length ? fullO.reduce((a, b) => a + b, 0) / fullO.length : null;
  const monthText = (i) => C.monthLabel(ser[i].key) + (i === n - 1 ? " so far" : soft.has(i) ? ", from day " + +f0.slice(8, 10) : "");
  const valueText = (i) => (isAll ? C.fmt(totals[i], cur, true) : C.fmt(vals[i], cur, true) + " of " + C.fmt(totals[i], cur, true));
  const readL = h("span", { id: "tReadL" }), readR = h("b", { id: "tReadR" });
  const readout = (i) => { const k = i == null ? n - 1 : i; readL.textContent = monthText(k); readR.textContent = valueText(k); };
  readout(null);
  const chart = h("div", { class: "chart", id: "tChart" });
  const legend = [];
  if (!isAll) legend.push(h("span", {}, h("i", { class: "sw" }), tName), h("span", {}, h("i", { class: "sw m" }), "All spending"));
  legend.push(h("span", {}, h("i", { class: "sw s" }), "Month recorded only in part"));
  const stat = (k, v, c, a) => h("div", { class: "stat" }, h("p", { class: "k" }, k), h("p", { class: "v" }, v), altOk && a != null ? h("p", { class: "stat-alt" }, altSpan(a, other, true)) : null, h("p", { class: "c" }, c));
  fill($("v-trends"), trendSeg(),
    h("div", { class: "chips", id: "tChips" }, chip("all", "All types"), S.types.filter((t) => seen.has(t.id) || t.id === type).map((t) => chip(t.id, t.name))),
    h("div", { class: "plate" }, h("p", { class: "lab" }, isAll ? "Spending per month" : tName + " per month"), h("div", { class: "read", style: "margin-top:6px" }, readL, readR), chart,
      h("div", { class: "legend", id: "tLegend" }, legend),
      h("details", { class: "tbl" }, h("summary", {}, "Show months as a table"), h("div", { id: "tTbl" }, table(isAll ? ["Month", "Spent"] : ["Month", tName, "All spending"], ser.map((s, i) => (isAll ? [monthText(i), C.fmt(totals[i], cur)] : [monthText(i), C.fmt(vals[i], cur), C.fmt(totals[i], cur)])))))),
    h("div", { class: "stats", id: "tStats" },
      stat(C.monthName(curKey), C.fmt(vals[n - 1], cur, true), "so far", valsO[n - 1]),
      stat("Monthly average", avg == null ? "\u2013" : C.fmt(avg, cur, true), avg == null ? "after the first full month" : "over " + full.length + (full.length === 1 ? " full month" : " full months"), avgO),
      stat("Daily average", C.fmt(vals[n - 1] / day, cur, true), "this month", valsO[n - 1] / day)));
  drawBars(chart, {
    values: vals, under: isAll ? null : totals, labels: ser.map((s, i) => (n > 8 && (n - 1 - i) % 2 ? "" : C.monthShort(s.key))), sel: null, height: 190, ticks: 3,
    soft, ref: avg != null && full.length >= 2 && avg > 0 ? { value: avg, name: "Average", label: C.fmt(avg, cur, true) } : null,
    label: (isAll ? "Spending" : tName) + " per month over the last " + n + " months. Use the arrow keys to read each month.",
    aria: (i) => monthText(i) + ": " + valueText(i), onSel: readout,
  });
}

// One calendar year: the total, the average a month, the twelve months as bars, and each type with its share of the year.
// Every figure also in the other currency, each expense at its own day's rate (the same rule as the month).
function renderYear() {
  const today = todayStr(), curKey = C.monthKey(today), y = S.year, isCur = y === thisYear(), cur = S.display, other = otherCur(cur);
  const keys = Array.from({ length: 12 }, (_, i) => y + "-" + C.pad(i + 1));
  const sums = keys.map((k) => C.summarize(S.txs, k, cur, S.rate, 0, norm)), sumsO = keys.map((k) => C.summarize(S.txs, k, other, S.rate, 0, norm));
  const add = (list, f) => list.reduce((a, s) => a + f(s), 0);
  const total = add(sums, (s) => s.total), totalO = add(sumsO, (s) => s.total), count = add(sums, (s) => s.count), skipped = add(sums, (s) => s.skipped);
  const altOk = !skipped && !add(sumsO, (s) => s.skipped);
  const byType = new Map(), byTypeO = new Map();
  for (const s of sums) for (const [id, v] of s.byType) byType.set(id, (byType.get(id) || 0) + v);
  for (const s of sumsO) for (const [id, v] of s.byType) byTypeO.set(id, (byTypeO.get(id) || 0) + v);
  // the average counts months that are over and were recorded from their start
  const full = keys.map((k, i) => (k < curKey && fullMonth(k) ? i : -1)).filter((i) => i >= 0);
  const avg = full.length && count ? add(full, (i) => sums[i].total) / full.length : null, avgO = full.length && count ? add(full, (i) => sumsO[i].total) / full.length : null;
  const f0 = firstDate(), firstKey = f0 ? C.monthKey(f0) : null, part = (k) => k === curKey || (k === firstKey && !fullMonth(k));
  const soft = new Set(keys.map((k, i) => (part(k) ? i : -1)).filter((i) => i >= 0));
  const monthText = (i) => C.monthLabel(keys[i]) + (keys[i] === curKey ? " so far" : part(keys[i]) ? ", from day " + +f0.slice(8, 10) : "");
  const readL = h("span", { id: "yReadL" }), readR = h("b", { id: "yReadR" });
  const readout = (i) => {
    if (i == null) {
      readL.textContent = isCur ? "Average a month so far" : "Average a month";
      readR.replaceChildren(...(avg == null ? ["\u2013"] : [C.fmt(avg, cur, true), altOk ? " " : "", altOk ? altSpan(avgO, other, true) : ""]));
    } else {
      readL.textContent = monthText(i);
      readR.replaceChildren(...(keys[i] > curKey ? ["Not yet"] : [C.fmt(sums[i].total, cur, true), altOk && sums[i].count ? " " : "", altOk && sums[i].count ? altSpan(sumsO[i].total, other, true) : ""]));
    }
  };
  readout(null);
  const hero = h("p", { class: "hero", id: "yTotal" });
  fitHero(hero, C.fmt(total, cur, true));
  const chart = h("div", { class: "chart", id: "yChart" });
  const done = keys.map((k, i) => (k <= curKey ? [monthText(i), C.fmt(sums[i].total, cur)] : null)).filter(Boolean);
  const types = [...byType.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), max = types.length ? types[0][1] : 0;
  const share = (v) => { const p = (v / total) * 100; return p > 0 && p < 1 ? "Under 1%" : Math.round(p) + "%"; };
  fill($("v-trends"), trendSeg(),
    h("div", { class: "plate" }, h("p", { class: "lab" }, "Spent in " + y + (isCur ? " so far" : "")), hero,
      altOk && count > 0 ? heroAlt(altSpan(totalO, other, true, "yTotalAlt")) : null,
      skipped ? h("p", { class: "note", id: "ySkip" }, skipped + (skipped === 1 ? " expense in another currency is" : " expenses in another currency are") + " left out of this total. Set the euro rate in Settings.") : null,
      h("div", { class: "read", style: "margin-top:10px" }, readL, readR), chart,
      soft.size ? h("div", { class: "legend", id: "yLegend" }, h("span", {}, h("i", { class: "sw s" }), "Month recorded only in part")) : null,
      h("details", { class: "tbl" }, h("summary", {}, "Show months as a table"), h("div", { id: "yTbl" }, table(["Month", "Spent"], done)))),
    count === 0 ? h("div", { class: "empty", id: "yEmpty" }, h("p", {}, "No expenses in " + y + (isCur ? " yet." : ".")))
      : [section("By type"), h("p", { class: "cap", style: "margin:-8px 2px 0" }, "Tap a type to see it month by month."),
        h("div", { class: "group", id: "yTypes" }, types.map(([id, v]) => {
          const t = typeOf(id);
          return h("button", { class: "row", type: "button", onclick: () => { S.trendType = id; S.trendView = "months"; invalidate(); } },
            h("span", { class: "badge" }, icon(t.icon)),
            h("span", { class: "nm" }, h("span", { class: "t1" }, t.name), h("span", { class: "t2" }, h("span", {}, share(v) + " of the year"))),
            h("span", { class: "amt" }, C.fmt(v, cur, true), altOk ? altSpan(byTypeO.get(id) || 0, other, true) : null),
            h("span", { class: "bar", style: "width:" + (max > 0 ? Math.max(1, (v / max) * 100) : 0) + "%" }));
        }))]);
  drawBars(chart, {
    values: sums.map((s) => s.total), labels: keys.map((k, i) => (i % 2 ? "" : C.monthShort(k))), sel: null, height: 170, ticks: 3, soft,
    ref: avg != null && full.length >= 2 && avg > 0 ? { value: avg, name: "Average", label: C.fmt(avg, cur, true) } : null,
    label: "Spending per month in " + y + ". Use the arrow keys to read each month.",
    aria: (i) => monthText(i) + ": " + (keys[i] > curKey ? "not yet" : C.fmt(sums[i].total, cur, true)), onSel: readout,
  });
}

// ---------- charts ----------
function axes(svg, sc, y, L, R, W, bare) {
  for (const t of bare ? [0] : sc.ticks) {
    svg.append(sv("line", { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? "axis" : "grid" }));
    svg.append(sv("text", { x: L - 6, y: y(t) + 4, "text-anchor": "end" }, (t < 0 ? "\u2212" : "") + C.compact(Math.abs(t), Math.max(sc.max, -(sc.min || 0)))));
  }
}
// Columns on one baseline; values below zero hang from it. Selection is read out above the chart; a table below repeats every value.
function drawBars(host, o) {
  const W = host.clientWidth;
  if (!W) return;
  const low = Math.min(0, ...o.values), top = Math.max(0, ...o.values, ...(o.under || []), o.ref ? o.ref.value : 0);
  const H = o.height, L = low < 0 ? 46 : 38, G = 6, R = o.ref ? 66 : G, T = 14, B = 22, pw = W - L - R, ph = H - T - B, n = o.values.length;
  const sc = low < 0 ? C.niceSpan(low, top, o.ticks) : C.niceScale(top, o.ticks), min = sc.min || 0;
  const y = (v) => T + ph - ((v - min) / (sc.max - min)) * ph;
  const band = pw / n, bw = Math.max(3, Math.min(24, band * 0.62)), base = y(0);
  const svg = sv("svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "group", "aria-label": o.label });
  axes(svg, sc, y, L, G, W, !(top > 0) && !(low < 0));
  const hi = sv("rect", { class: "hi", x: L, y: T - 6, width: band, height: ph + 6, rx: 4, visibility: "hidden" });
  svg.append(hi);
  const bar = (i, v, cls) => {
    if (!(Math.abs(v) > 0)) return;
    // the rounded end is the far one: above the baseline for a positive value, below it for a negative one
    const x = L + i * band + (band - bw) / 2, yt = v > 0 ? Math.min(y(v), base - 1) : Math.max(y(v), base + 1), r = Math.min(4, bw / 2, Math.abs(base - yt)), yr = v > 0 ? yt + r : yt - r;
    svg.append(sv("path", { class: cls, d: "M" + x + "," + base + "V" + yr + "Q" + x + "," + yt + " " + (x + r) + "," + yt + "H" + (x + bw - r) + "Q" + (x + bw) + "," + yt + " " + (x + bw) + "," + yr + "V" + base + "Z" }));
  };
  for (let i = 0; i < n; i++) {
    if (o.under) bar(i, o.under[i], "bar under");
    bar(i, o.values[i], "bar" + (o.soft && o.soft.has(i) ? " soft" : ""));
    if (o.labels[i]) svg.append(sv("text", { x: L + i * band + band / 2, y: H - 6, "text-anchor": "middle" }, o.labels[i]));
  }
  if (o.ref) {
    const ry = y(o.ref.value);
    svg.append(sv("line", { x1: L, x2: W - G, y1: ry, y2: ry, class: "ref" }));
    svg.append(sv("text", { x: W - G, y: ry - 6, "text-anchor": "end", class: "halo" }, o.ref.name), sv("text", { x: W - G, y: ry + 15, "text-anchor": "end", class: "halo" }, o.ref.label));
  }
  const hit = sv("rect", { class: "hit", x: L, y: 0, width: pw, height: H, fill: "transparent", tabindex: 0, role: "slider", "aria-label": o.label, "aria-valuemin": 0, "aria-valuemax": n, "aria-valuenow": 0, "aria-valuetext": "Nothing selected" });
  let cur = o.sel;
  const apply = (i, tell) => {
    cur = i;
    if (i == null) { hi.setAttribute("visibility", "hidden"); hit.setAttribute("aria-valuenow", 0); hit.setAttribute("aria-valuetext", "Nothing selected"); }
    else { hi.setAttribute("visibility", "visible"); hi.setAttribute("x", L + i * band); hit.setAttribute("aria-valuenow", i + 1); hit.setAttribute("aria-valuetext", o.aria(i)); }
    if (tell) o.onSel(i);
  };
  const at = (e) => Math.max(0, Math.min(n - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left - L) / band)));
  hit.addEventListener("pointerdown", (e) => { const i = at(e); apply(i === cur && e.pointerType !== "mouse" ? null : i, true); });
  hit.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { const i = at(e); if (i !== cur) apply(i, true); } });
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && cur != null) apply(null, true); });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const d = e.key === "ArrowLeft" ? -1 : 1; apply(cur == null ? (d < 0 ? n - 1 : 0) : Math.max(0, Math.min(n - 1, cur + d)), true); }
    else if (e.key === "Escape" && cur != null) { e.stopPropagation(); apply(null, true); }
  });
  svg.append(hit);
  apply(cur, false);
  host.replaceChildren(svg);
}
// A balance as a stepped line. For a loan, the estimate is drawn on as a dotted run to zero.
// What is still owed, month by month: the amount being tried in front, only the instalments behind it.
function drawPlan(host, o) {
  const W = host.clientWidth;
  if (!W) return;
  const base = o.base.slice(0, 121), run = o.run ? o.run.slice(0, 121) : null, n = Math.max(1, base.length - 1, run ? run.length - 1 : 0);   // ten years are enough to see where it goes
  const H = 190, L = 40, R = 12, T = 14, B = 24, pw = W - L - R, ph = H - T - B, sc = C.niceScale(Math.max(...base), 3), bottom = T + ph;
  const x = (i) => L + (i / n) * pw, y = (v) => T + ph - (v / sc.max) * ph, name = "What is still owed, month by month. Use the arrow keys to read each month.";
  const svg = sv("svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "group", "aria-label": name });
  axes(svg, sc, y, L, R, W);
  // the years, or the months when there are few; spaced so that no two labels touch
  const long = n > 16, ticks = [], every = [1, 2, 3, 4, 6, 12, 24, 36, 60].find((k) => (long ? k >= 12 : true) && (k / n) * pw >= (long ? 40 : 32)) || 120, m0 = +o.today.slice(5, 7) - 1;
  for (let i = long ? (12 - m0) % 12 : 0; i <= n; i += every) if (x(i) < W - 16) ticks.push(i);
  for (const i of ticks) { const k = C.addMonths(o.today, i); svg.append(sv("text", { x: x(i), y: H - 6, "text-anchor": i === 0 ? "start" : "middle" }, long ? k.slice(0, 4) : C.monthShort(k))); }
  const path = (v) => v.map((q, i) => (i ? "L" : "M") + x(i).toFixed(1) + "," + y(q).toFixed(1)).join(""), front = run || base;
  svg.append(sv("path", { class: "area", d: path(front) + "L" + x(front.length - 1).toFixed(1) + "," + bottom + "L" + L + "," + bottom + "Z" }));
  if (run) { svg.append(sv("path", { class: "line back", d: path(base) })); if (base[base.length - 1] <= 0) svg.append(sv("circle", { class: "dot back", cx: x(base.length - 1), cy: bottom, r: 4 })); }
  svg.append(sv("path", { class: "line", d: path(front) })); if (front[front.length - 1] <= 0) svg.append(sv("circle", { class: "dot", cx: x(front.length - 1), cy: bottom, r: 5 }));
  const cross = sv("line", { class: "cross", y1: T - 4, y2: bottom, visibility: "hidden" }), d1 = sv("circle", { class: "dot back", r: 4, visibility: "hidden" }), d2 = sv("circle", { class: "dot", r: 5, visibility: "hidden" });
  const hit = sv("rect", { class: "hit", x: L, y: 0, width: pw, height: H, fill: "transparent", tabindex: 0, role: "slider", "aria-label": name, "aria-valuemin": 0, "aria-valuemax": n, "aria-valuenow": 0, "aria-valuetext": "Today: " + o.money(base[0]) });
  let idx = null;
  const at = (v, i) => (i < v.length ? v[i] : 0);
  const show = (i) => {
    idx = i;
    for (const e of [cross, d1, d2]) e.setAttribute("visibility", i == null || (e === d1 && !run) ? "hidden" : "visible");
    hit.setAttribute("aria-valuenow", i || 0);
    if (i == null) hit.setAttribute("aria-valuetext", "Today: " + o.money(base[0]));
    else {
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); d1.setAttribute("cx", x(i)); d1.setAttribute("cy", y(at(base, i))); d2.setAttribute("cx", x(i)); d2.setAttribute("cy", y(at(front, i)));
      hit.setAttribute("aria-valuetext", o.label(i) + ": " + o.money(at(front, i)) + (run ? ", with only the instalments " + o.money(at(base, i)) : ""));
    }
    o.onPick(i);
  };
  const indexAt = (e) => Math.round(Math.max(0, Math.min(1, (e.clientX - svg.getBoundingClientRect().left - L) / pw)) * n);
  hit.addEventListener("pointerdown", (e) => show(indexAt(e)));
  hit.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) show(indexAt(e)); });
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") show(null); });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(idx == null ? 0 : Math.max(0, Math.min(n, idx + (e.key === "ArrowLeft" ? -1 : 1)))); }
    else if (e.key === "Escape" && idx != null) { e.stopPropagation(); show(null); }
  });
  svg.append(cross, d1, d2, hit);
  host.replaceChildren(svg);
}
function drawBalance(host, o) {
  const W = host.clientWidth;
  if (!W) return;
  const H = 178, L = 40, R = 12, T = 14, B = 24, pw = W - L - R, ph = H - T - B, pts = o.series;
  const d0 = C.dayNum(pts[0].date), dNow = Math.max(C.dayNum(o.today), C.dayNum(pts[pts.length - 1].date)), now = pts[pts.length - 1].balance;
  const dEta = o.eta && now > 0 ? Math.max(dNow + 1, C.dayNum(C.lastDay(o.eta))) : null;
  const dEnd = Math.max(dNow, dEta || 0, d0 + (o.minSpan || 45));
  const sc = C.niceScale(Math.max(...pts.map((p) => p.balance)), 3);
  const x = (d) => L + ((d - d0) / (dEnd - d0)) * pw, y = (v) => T + ph - (v / sc.max) * ph, base = T + ph;
  const svg = sv("svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "group", "aria-label": o.label });
  axes(svg, sc, y, L, R, W);
  const k0 = C.monthKey(pts[0].date), span = C.monthsBetween(k0, C.monthKey(C.fromDayNum(dEnd))), step = Math.max(1, Math.ceil((span + 1) / 5));
  // Month ticks, evenly spaced. Past a year every tick carries its year. If two labels would touch, the spacing is widened
  // for the whole axis, so the ticks stay regular.
  const years = span > 11, nice = [1, 2, 3, 6, 12, 24, 36, 60, 120].filter((n) => n >= step);
  let ticks = [];
  for (const st of nice.length ? nice : [step]) {
    ticks = []; let prevRight = -1e9, clash = false;
    for (let i = 0; i <= span; i += st) {
      const k = C.addMonths(k0, i), d = Math.max(d0, C.dayNum(k + "-01")), dated = i === 0 || years || k.slice(5) === "01";
      const lw = dated ? 40 : 24, xx = x(d), left = i === 0 ? xx : xx - lw / 2, right = i === 0 ? xx + lw : xx + lw / 2;
      if (right > W - 2) break;
      if (left - prevRight < 8) { clash = true; break; }
      prevRight = right; ticks.push([xx, i === 0 ? "start" : "middle", C.monthShort(k) + (dated ? " " + k.slice(2, 4) : "")]);
    }
    if (!clash) break;
  }
  for (const [xx, anchor, label] of ticks) svg.append(sv("text", { x: xx, y: H - 6, "text-anchor": anchor }, label));
  let d = "M" + x(d0) + "," + y(pts[0].balance);
  for (let i = 1; i < pts.length; i++) d += "H" + x(C.dayNum(pts[i].date)) + "V" + y(pts[i].balance);
  d += "H" + x(dNow);
  svg.append(sv("path", { class: "area", d: d + "V" + base + "H" + x(d0) + "Z" }), sv("path", { class: "line", d }));
  if (dEta) svg.append(sv("line", { class: "proj", x1: x(dNow), y1: y(now), x2: x(dEta), y2: y(0) }));
  const cross = sv("line", { class: "cross", y1: T - 4, y2: base, visibility: "hidden" });
  svg.append(cross, sv("circle", { class: "dot", cx: x(dNow), cy: y(now), r: 5 }));
  const at = (day) => { let b = pts[0].balance; for (const p of pts) { if (C.dayNum(p.date) <= day) b = p.balance; else break; } return b; };
  const hit = sv("rect", { class: "hit", x: L, y: 0, width: pw, height: H, fill: "transparent", tabindex: 0, role: "slider", "aria-label": o.label, "aria-valuemin": 1, "aria-valuemax": pts.length, "aria-valuenow": pts.length, "aria-valuetext": "Today: " + o.money(now) });
  let idx = null;
  const show = (day) => {
    if (day == null) { cross.setAttribute("visibility", "hidden"); hit.setAttribute("aria-valuetext", "Today: " + o.money(now)); o.onPick(null); return; }
    cross.setAttribute("visibility", "visible"); cross.setAttribute("x1", x(day)); cross.setAttribute("x2", x(day));
    const est = day > dNow && dEta;
    const v = est ? now * (1 - (day - dNow) / (dEta - dNow)) : at(Math.min(day, dNow));
    const lab = est ? "Estimate for " + C.monthLabel(C.monthKey(C.fromDayNum(day))) : C.dateLong(C.fromDayNum(Math.min(day, dNow)));
    hit.setAttribute("aria-valuetext", lab + ": " + o.money(v));
    o.onPick({ label: lab, value: Math.max(0, v) });
  };
  const dayAt = (e) => Math.round(d0 + Math.max(0, Math.min(1, (e.clientX - svg.getBoundingClientRect().left - L) / pw)) * (dEnd - d0));
  hit.addEventListener("pointerdown", (e) => show(dayAt(e)));
  hit.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) show(dayAt(e)); });
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") show(null); });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); idx = idx == null ? pts.length - 1 : Math.max(0, Math.min(pts.length - 1, idx + (e.key === "ArrowLeft" ? -1 : 1))); hit.setAttribute("aria-valuenow", idx + 1); show(C.dayNum(pts[idx].date)); }
    else if (e.key === "Escape" && idx != null) { e.stopPropagation(); idx = null; show(null); }
  });
  svg.append(hit);
  host.replaceChildren(svg);
}
