// ---------- wallet ----------
// Loans and payment methods as a stack of cards. A tap brings a card to the top and opens what belongs to it;
// the open card can be dragged down, or the pile under it tapped, to put it back.
const W = { sel: null, cards: new Map(), order: [], accts: new Map(), w: 0, h: 0, x: 0, drag: null, noClick: false, shown: undefined, release: null };
const PEEK = 62, PILE = 9;
// How far apart the edges in the pile under an open card lie: closer when there are many, so what belongs to the card stays in reach.
const pileGap = () => Math.min(PILE, 36 / Math.max(1, W.order.length - 2));

function accounts() {
  const key = C.monthKey(todayStr());
  const cb = C.cashbackMonth(S.txs, S.mmap, key, S.display, S.rate);
  const list = [];
  for (const m of S.methods) {
    let spent = 0, count = 0;
    for (const t of S.txs) if (t.method === m.id && C.monthKey(t.date) === key) { spent += C.convert(t.amount, t.currency, m.currency, t.rate || S.rate) || 0; count++; }
    const a = { id: m.id, kind: m.kind, name: m.name, color: m.color, currency: m.currency, m, spent, count, cb: cb.by.get(m.id) || null };
    if (m.kind === "credit") { const d = cardTimeline(m); a.tl = d.tl; a.skipped = d.skipped; }
    else { const f = heldOf(m); if (f) { a.tl = f.tl; a.skipped = f.skipped; a.held = f; } }   // cash on hand, or a bank account's balance
    list.push(a);
  }
  for (const d of S.debts) list.push({ id: d.id, kind: "loan", name: d.name, color: d.color, currency: d.currency, debt: d, tl: C.timeline(d, S.entries) });
  return list;
}
function cardFace(a) {
  const mon = C.monthName(C.monthKey(todayStr()));
  let amount, kind, lab, big, tag = null, prog = null;
  if (a.kind === "loan") {
    const paid = Math.max(0, a.debt.original - a.tl.balance), share = a.debt.original > 0 ? paid / a.debt.original : 0;
    amount = C.fmt(a.tl.balance, a.currency, true); kind = "Loan, left to pay"; lab = "Paid so far"; big = C.fmt(paid, a.currency, true); tag = Math.round(share * 100) + "%";
    prog = h("div", { class: "wc-prog" }, h("i", { style: "width:" + Math.max(0, Math.min(100, share * 100)) + "%" }));
  } else if (a.kind === "credit") {
    amount = C.fmt(a.tl.balance, a.currency, true); kind = "Credit card, owed"; lab = "Spent in " + mon; big = C.fmt(a.spent, a.currency, true);
  } else if (a.held) {
    amount = C.fmt(a.tl.balance, a.currency, true); kind = a.kind === "cash" ? "Cash, on hand" : "Bank account, balance"; lab = "Spent in " + mon; big = C.fmt(a.spent, a.currency, true);
  } else {
    // nothing set yet: what was spent stays at the foot of the card, never where the others show what they hold
    amount = null; kind = KIND_NAME[a.kind]; lab = "Spent in " + mon; big = C.fmt(a.spent, a.currency, true);
  }
  if (a.cb && a.cb.earned > 0.004) tag = "+" + C.fmt(a.cb.earned, a.currency) + " back";
  // the amount on the card's top line, in the other currency at today's rate
  const other = otherCur(a.currency), av = a.skipped || amount == null ? null : C.convert(a.tl.balance, a.currency, other, S.rate);
  return h("div", { class: "wc" },
    h("div", {}, h("div", { class: "wc-top" }, h("span", { class: "wc-name" }, a.name), h("span", { class: "wc-amt" + (amount == null ? " none" : "") }, amount == null ? "No balance yet" : amount)),
      h("div", { class: "wc-kind" }, h("span", {}, kind), av == null ? null : h("span", { class: "wc-alt" }, "(" + C.fmt(av, other, true) + ")"))),
    h("div", { class: "wc-mid" }, a.kind === "cash" || a.kind === "loan" ? icon(a.kind === "cash" ? "cash" : "flag") : h("span", { class: "wc-chip" })),
    h("div", {}, h("div", { class: "wc-bot" }, h("div", {}, h("div", { class: "wc-lab" }, lab), h("div", { class: "wc-big" }, big)), tag ? h("span", { class: "wc-tag" }, tag) : null), prog));
}
function cardLabel(a) {
  if (a.kind === "loan") return a.name + ", loan, " + C.fmt(a.tl.balance, a.currency, true) + " left to pay";
  if (a.kind === "credit") return a.name + ", credit card, " + C.fmt(a.tl.balance, a.currency, true) + " owed";
  if (a.held) return a.name + (a.kind === "cash" ? ", cash, " : ", bank account, ") + C.fmt(a.tl.balance, a.currency, true) + (a.kind === "cash" ? " on hand" : " balance");
  return a.name + ", " + KIND_NAME[a.kind].toLowerCase() + ", no balance yet, " + C.fmt(a.spent, a.currency, true) + " spent this month";
}
function targets() {
  const t = new Map();
  let j = 0;
  W.order.forEach((id, i) => {
    if (!W.sel) t.set(id, { y: i * PEEK, s: 1, z: i });
    else if (id === W.sel) t.set(id, { y: 0, s: 1, z: 100 });
    else t.set(id, { y: W.h + 14 + j * pileGap(), s: 0.94, z: j++ });
  });
  return t;
}
function stackHeight() {
  const n = W.order.length;
  if (!n) return 0;
  return W.sel ? W.h + (n > 1 ? 14 + (n - 2) * pileGap() + 30 : 0) + 4 : (n - 1) * PEEK + W.h + 4;
}
function makeCard(id) {
  const el = h("button", { class: "wcard", type: "button" });
  const c = { id, el, y: new Spring(0), s: new Spring(1, 0.0015), z: 0 };
  c.apply = () => { el.style.transform = "translate3d(" + W.x + "px," + c.y.x.toFixed(2) + "px,0) scale(" + c.s.x.toFixed(4) + ")"; };
  c.item = { springs: [c.y, c.s], apply: c.apply, onRest: null };
  el.addEventListener("click", () => {
    if (W.noClick) { W.noClick = false; return; }
    if (W.sel == null) selectCard(id); else if (W.sel !== id) clearSel();
  });
  el.addEventListener("pointerdown", (e) => {
    if (W.sel !== id || W.drag || e.button > 0) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* still draggable while the finger stays on it */ }
    Anim.drop(c.item);
    W.drag = { id, pid: e.pointerId, y0: e.clientY, base: c.y.x, moved: false, tr: tracker() };
    W.drag.tr.add(e.clientY, e.timeStamp);
  });
  el.addEventListener("pointermove", (e) => {
    const d = W.drag;
    if (!d || d.pid !== e.pointerId) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 8) return;
    d.moved = true; d.tr.add(e.clientY, e.timeStamp);
    const raw = d.base + dy;
    c.y.x = raw >= 0 ? raw : -rubber(-raw, W.h); c.y.v = 0; c.apply();
    // The pile rises toward the stack as the card comes down: one finger drives everything.
    const p = Math.max(0, Math.min(1, c.y.x / (W.h * 0.9)));
    let j = 0;
    W.order.forEach((oid, i) => {
      if (oid === id) return;
      const o = W.cards.get(oid);
      Anim.drop(o.item);
      const y0 = W.h + 14 + j * pileGap(); o.y.x = y0 + (i * PEEK - y0) * p * 0.35; o.s.x = 0.94 + 0.06 * p * 0.35; o.y.v = o.s.v = 0; o.apply(); j++;
    });
  });
  const end = (e) => {
    const d = W.drag;
    if (!d || d.pid !== e.pointerId) return;
    W.drag = null;
    if (!d.moved) return;
    W.noClick = true; setTimeout(() => { W.noClick = false; }, 60);
    const vy = e.type === "pointercancel" ? 0 : d.tr.velocity(e.timeStamp);
    if (c.y.x + project(vy) > W.h * 0.5 || vy > 900) clearSel(vy);
    else { W.release = { id, vy, back: true }; layoutWallet(); }
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  return c;
}
function selectCard(id) {
  if (!W.cards.has(id) || W.sel === id) return;
  W.sel = id; haptic();
  const main = $("main");
  if (main.scrollTop > 0) main.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
  invalidate();
}
function clearSel(vy) {
  if (!W.sel) return;
  W.release = { id: W.sel, vy: vy || 0, back: false };
  W.sel = null;
  invalidate();
}
// Sends every card toward its place. Springs start from where each card is now, so a tap mid-flight just redirects them.
function layoutWallet() {
  const t = targets(), rel = W.release, snap = W.snap;
  W.release = null; W.snap = false;
  for (const [id, c] of W.cards) {
    const to = t.get(id);
    if (!to) continue;
    const thrown = rel && rel.id === id;
    c.y.to = to.y; c.s.to = to.s;
    c.y.tune(thrown && !rel.back && Math.abs(rel.vy) > 200 ? 0.82 : 1, thrown && rel.back ? 0.3 : 0.42);
    c.s.tune(1, 0.42);
    if (thrown) c.y.v = rel.vy;
    if (snap) { c.y.snap(); c.s.snap(); c.z = to.z; c.el.style.zIndex = to.z; c.apply(); }
    c.el.classList.toggle("sel", id === W.sel);
    c.el.classList.toggle("piled", !!W.sel && id !== W.sel);
    c.el.setAttribute("aria-expanded", String(id === W.sel));
    if (to.z >= c.z) { c.z = to.z; c.el.style.zIndex = to.z; c.item.onRest = null; }
    else c.item.onRest = () => { c.z = to.z; c.el.style.zIndex = to.z; };
    Anim.add(c.item);
  }
  const st = $("stack");
  st.style.height = stackHeight() + "px";
  st.classList.toggle("focus", !!W.sel);
}

// The Wallet has three views: the accounts as a stack of cards, what they all add up to, and the way out of debt. `id` opens one account.
function showWallet(view, id) {
  S.walletView = view; W.sel = id || null; W.shown = undefined; W.snap = true;
  $("main").scrollTop = 0;
  invalidate();
}
function openAccounts() { S.walletView = "accounts"; go("wallet"); }
function openPlan() { S.walletView = "plan"; W.sel = null; W.shown = undefined; go("wallet"); }

function renderWallet() {
  const any = S.methods.length + S.debts.length > 0, view = any && (S.walletView === "worth" || (S.walletView === "plan" && owesDebt())) ? S.walletView : "accounts";
  // the switch folds away while an account is open, so that its buttons stay clear of the tab bar; Done brings it back
  const sw = $("wSwitch");
  sw.hidden = !any; sw.inert = !!W.sel; sw.classList.toggle("shut", !!W.sel);
  fill($("wSeg"), [["accounts", "Accounts"], ["worth", "Net worth"], owesDebt() ? ["plan", "Debt plan"] : null].filter(Boolean).map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === view),
    onclick: () => { if (v !== view) showWallet(v); } }, t)));
  $("stack").hidden = $("wBelow").hidden = view !== "accounts";
  $("wWorth").hidden = view !== "worth"; $("wPlan").hidden = view !== "plan";
  if (view === "worth") { renderWorth(); return; }
  if (view === "plan") { renderPlan(); return; }
  const st = $("stack"), accts = accounts();
  W.accts = new Map(accts.map((a) => [a.id, a]));
  W.order = accts.map((a) => a.id);
  if (W.sel && !W.accts.has(W.sel)) W.sel = null;
  const full = st.clientWidth;
  if (full) { W.w = Math.min(full, 430); W.h = Math.round(W.w / 1.586); W.x = Math.round((full - W.w) / 2); }
  for (const [id, c] of [...W.cards]) if (!W.accts.has(id)) { Anim.drop(c.item); c.el.remove(); W.cards.delete(id); }
  const t = targets();
  for (const a of accts) {
    let c = W.cards.get(a.id);
    if (!c) {
      c = makeCard(a.id);
      const to = t.get(a.id);
      c.y.x = c.y.to = to.y; c.s.x = c.s.to = to.s; c.z = to.z; c.el.style.zIndex = to.z;
      W.cards.set(a.id, c); st.append(c.el);
    }
    c.el.className = "wcard " + cgrad(a.color) + (a.id === W.sel ? " sel" : "") + (W.sel && a.id !== W.sel ? " piled" : "");
    c.el.style.width = W.w + "px"; c.el.style.height = W.h + "px";
    c.el.setAttribute("aria-label", cardLabel(a) + (W.sel === a.id ? "" : ". Open."));
    c.el.replaceChildren(cardFace(a));
    c.apply();
  }
  layoutWallet();
  const below = $("wBelow"), shown = W.sel || "";
  const swap = W.shown !== undefined && W.shown !== shown;
  W.shown = shown;
  if (swap) below.classList.add("out");
  fill(below, W.sel ? detail(W.accts.get(W.sel)) : overview(accts));
  below.querySelectorAll("[data-chart]").forEach((el) => el._draw && el._draw());
  if (swap) requestAnimationFrame(() => requestAnimationFrame(() => below.classList.remove("out")));
}

const kv = (k, v, c, id) => h("div", {}, h("p", { class: "k" }, k), h("p", { class: "v", id: id || null }, v), c ? h("p", { class: "c" }, c) : null);
const balsBtn = (id, style) => h("button", { class: "btn wide", type: "button", id, style, onclick: () => openForm("bals") }, icon("pencil"), "Update balances");
function overview(accts) {
  const key = C.monthKey(todayStr()), cur = S.display;
  if (!accts.length) return [h("div", { class: "empty", id: "wEmpty" }, h("p", {}, "Add the cards you pay with and any loan you are paying off. Each one becomes a card here."), h("button", { class: "btn primary", type: "button", onclick: () => openForm("acct") }, "Add a card or loan"))];
  const owed = owedTotal(), cb = C.cashbackMonth(S.txs, S.mmap, key, cur, S.rate), D = debtData(), out = [];
  out.push(h("div", { class: "stats two" },
    h("div", { class: "stat" }, h("p", { class: "k" }, "Owed in total"), h("p", { class: "v", id: "wOwed" }, owed ? C.fmt(owed.total, cur, true) : "\u2013"),
      owed && !owed.missing ? h("p", { class: "stat-alt" }, altFrom(owed.total, cur, true, "wOwedAlt")) : null,
      h("p", { class: "c" }, !owed ? "No loan or credit card yet" : owed.missing ? "Set the euro rate to count everything" : "Loans and credit cards")),
    h("div", { class: "stat" }, h("p", { class: "k" }, "Cashback in " + C.monthName(key)), h("p", { class: "v", id: "wCb", style: cb.total > 0.004 ? "color:var(--good)" : "" }, C.fmt(cb.total, cur)), h("p", { class: "c" }, cb.by.size ? "Earned on " + cb.by.size + (cb.by.size === 1 ? " card" : " cards") : "Nothing earned yet"))));
  if (accts.length > 1) out.push(balsBtn("wBals", "margin-top:14px"));
  const P = D ? planData(S.plan ? C.convert(S.plan.total, S.plan.currency, D.cur, S.rate) : null) : null;
  if (P && P.list.length && !P.missing.length && P.owed > 0.004) {
    out.push(h("button", { class: "plate tap", type: "button", id: "wPlanBox", style: "margin-top:14px", onclick: () => showWallet("plan") }, h("span", { class: "lab" }, "Debt-free in"),
      h("span", { class: "hero", style: "font-size:34px", id: "wEta" }, P.plan.free ? C.monthLabel(P.plan.free) : "Never at this pace"),
      h("span", { class: "cap", style: "margin-top:6px" }, P.more ? "On your plan of " + C.fmt(P.want, P.cur, true) + " a month." : "Paying only the instalments, " + C.fmt(P.min, P.cur, true) + " a month. See what more would do.")));
  } else if (D && D.proj) {
    const p = D.proj;
    out.push(h("div", { class: "plate", style: "margin-top:14px" }, h("p", { class: "lab" }, "Debt-free at this pace"),
      h("p", { class: "hero", style: "font-size:34px", id: "wEta" }, p.done ? "Paid off" : p.eta ? C.monthLabel(p.eta) : "No date yet"),
      h("p", { class: "cap", style: "margin-top:6px" }, p.done ? "Nothing left to pay on the loans." : p.eta ? "About " + C.fmt(p.pace, D.cur, true) + " a month comes off the loans. An estimate." : p.pace != null ? "The loan balance has not gone down lately." : "Log a loan payment to get an estimate.")));
  }
  const year = key.slice(0, 4), lost = lostIn(year);
  if (lost.n) out.push(h("div", { class: "plate", style: "margin-top:14px", id: "wLostBox" }, h("p", { class: "lab" }, "Lost on transfers in " + year),
    h("p", { class: "hero", style: "font-size:28px", id: "wLost" }, C.fmt(lost.sum, cur)),
    h("p", { class: "cap", style: "margin-top:6px" }, "Fees and exchange rate on " + lost.n + (lost.n === 1 ? " transfer" : " transfers") + ". Shown here only, not counted as spending.")));
  out.push(h("p", { class: "cap", style: "margin:14px 2px 0;text-align:center" }, "Tap a card to open it."));
  return out;
}

// ----- net worth -----
// The parts of it, in the order they are listed, each with the colour it has when its accounts name none.
const WORTH = {
  bank: { side: "have", name: "In the bank", color: "steel" }, cash: { side: "have", name: "Cash", color: "emerald" },
  loans: { side: "owe", name: "Loans", color: "graphite" }, cards: { side: "owe", name: "Credit cards", color: "navy" },
};
// Each part wears the colour most of its accounts have, so that it reads as the same thing as the cards in the stack. When the
// second part of a side would wear the colour of the first, it is drawn paler.
function worthLook(items) {
  const look = {};
  for (const g in WORTH) {
    const n = new Map();
    for (const it of items) if (it.group === g) n.set(it.color, (n.get(it.color) || 0) + 1);
    const best = [...n].sort((a, b) => b[1] - a[1])[0];
    look[g] = { color: best ? best[0] : WORTH[g].color, any: n.size > 0 };
  }
  for (const [a, b] of [["bank", "cash"], ["loans", "cards"]]) look[b].pale = look[a].any && look[b].any && look[a].color === look[b].color;
  return look;
}
// Every balance FinTrack follows, as histories the core can add up. An account whose amount was never set cannot be counted
// and is listed apart.
function worthItems() {
  const items = [], unset = [];
  for (const m of S.methods) {
    const own = { id: m.id, name: m.name, currency: m.currency, color: m.color };
    if (m.kind === "credit") { const d = cardTimeline(m); items.push({ ...own, side: "owe", group: "cards", start: m.startBalance, since: m.startDate, points: d.tl.points, balance: d.tl.balance, skipped: d.skipped }); continue; }
    const f = heldOf(m);
    if (!f) { unset.push(m); continue; }
    const first = f.tl.points[1];   // the first amount set by hand was there before; money moved into a new account was not
    items.push({ ...own, side: "have", group: m.kind === "cash" ? "cash" : "bank", start: first && first.kind === "balance" ? first.balance : 0, since: f.since, points: f.tl.points, balance: f.tl.balance, skipped: f.skipped });
  }
  for (const d of S.debts) { const tl = C.timeline(d, S.entries); items.push({ id: d.id, name: d.name, currency: d.currency, color: d.color, side: "owe", group: "loans", start: d.startBalance, since: d.startDate, points: tl.points, balance: tl.balance, skipped: 0 }); }
  return { items, unset };
}
function renderWorth() {
  const today = todayStr(), cur = S.display, other = otherCur(cur), { items, unset } = worthItems();
  const now = C.netAt(items, null, cur, S.rate), nowO = C.netAt(items, null, other, S.rate), known = items.length > 0;
  const whole = !now.missing && !items.some((it) => it.skipped), altOk = !now.missing && !nowO.missing;
  const ser = whole ? C.netSeries(items, today, cur, S.rate, 12) : [], n = ser.length;
  const names = (list) => list.map((x) => x.name).join(", ").replace(/, ([^,]*)$/, " and $1"), look = worthLook(items);

  // the headline, and how it moved since the same day a month ago: a salary comes once a month, so comparing with the end of
  // the last month would read as a loss on every day before the next one
  const hero = h("p", { class: "hero", id: "nNet" });
  if (known) fitHero(hero, C.fmt(now.net, cur, true)); else { hero.textContent = "Not known yet"; hero.style.cssText = "font-size:30px;color:var(--ink3)"; }
  const moved = (v) => (Math.abs(v) < 1 ? "Level" : (v > 0 ? "Up " : "Down ") + C.fmt(Math.abs(v), cur, true));
  const back = C.addMonths(C.monthKey(today), -1), then = back + "-" + C.pad(Math.min(+today.slice(8, 10), C.daysInMonth(back)));
  let delta = null;
  if (whole && items.some((it) => it.since <= then)) {
    const d = now.net - C.netAt(items, then, cur, S.rate).net, tail = +then.slice(8, 10) + " " + C.monthName(then);
    // more is better here, unlike with spending, so the arrow's colours are the other way round
    delta = h("p", { class: "delta", id: "nDelta" }, Math.abs(d) < 1 ? null : icon(d > 0 ? "up" : "down", d > 0 ? "down" : "up"), moved(d) + (Math.abs(d) < 1 ? " with " : " since ") + tail);
  }
  const out = [h("div", { class: "plate" }, h("p", { class: "lab" }, "Net worth"), hero, known && altOk ? heroAlt(altSpan(nowO.net, other, true, "nNetAlt")) : null, delta,
    h("p", { class: "cap", style: "margin-top:8px", id: "nCap" }, known ? "What you have minus what you owe" + (unset.length ? ", without " + names(unset) + "." : ".") : "It is worked out from what you have and what you owe. Set the amounts below to see it."),
    whole ? null : h("p", { class: "note", id: "nSkip" }, "Something in another currency is not counted. Set the euro rate in Settings."))];

  if (S.methods.length + S.debts.length > 1) out.push(balsBtn("nBals"));

  // what is held and what is owed, as two bars on one scale
  const top = Math.max(now.have, now.owe, 0.01);
  const side = (which, title) => {
    const parts = Object.keys(WORTH).filter((g) => WORTH[g].side === which && items.some((it) => it.group === g)), shown = parts.filter((g) => (now.by.get(g) || 0) > 0);
    const rows = parts.map((g) => {
      const w = WORTH[g], mine = items.filter((it) => it.group === g), one = mine.length === 1 ? mine[0] : null;
      const sub = one ? (one.name === w.name ? null : one.name) : mine.map((it) => it.name + " " + C.fmt(it.balance, it.currency, true)).join(", ");
      return h("button", { class: "mrow", type: "button", id: "n-" + g, onclick: () => showWallet("accounts", one ? one.id : null) },
        h("i", { class: "dot" + (look[g].pale ? " pale" : ""), style: mcolor(look[g]) }), h("span", { class: "nm" }, w.name, sub ? h("small", {}, sub) : null),
        h("span", { class: "amt" }, C.fmt(now.by.get(g) || 0, cur, true), altOk ? altSpan(nowO.by.get(g) || 0, other, true) : null));
    });
    const add = which === "have" ? unset.map((m) => h("button", { class: "mrow", type: "button", "data-unset": m.id, onclick: () => openForm("bal", { owner: m.id }) },
      h("i", { class: "dot none" }), h("span", { class: "nm" }, m.name, h("small", {}, "Not counted yet")), h("span", { class: "amt act" }, m.kind === "cash" ? "Set amount" : "Set balance")))
      : parts.length ? [] : [h("button", { class: "mrow", type: "button", id: "nAddLoan", onclick: () => openForm("acct", { kind: "loan" }) },
        h("i", { class: "dot none" }), h("span", { class: "nm" }, "Loan or credit card", h("small", {}, "None here yet")), h("span", { class: "amt act" }, "Add"))];
    return h("div", { class: "plate", id: "n-" + which },
      h("div", { class: "whead" }, h("p", { class: "lab" }, title), h("p", { class: "sum" }, parts.length ? C.fmt(now[which], cur, true) : "\u2013")),
      shown.length ? h("div", { class: "scale", role: "img", "aria-label": shown.map((g) => WORTH[g].name + " " + C.fmt(now.by.get(g), cur, true)).join(", ") },
        h("div", { class: "split", style: "width:" + Math.max(2, Math.min(100, (now[which] / top) * 100)) + "%" }, shown.map((g) => h("i", { class: look[g].pale ? "pale" : null, style: mcolor(look[g]) + ";flex:" + now.by.get(g) })))) : null,
      h("div", { class: "mlist" }, rows, add));
  };
  out.push(side("have", "What you have"), side("owe", "What you owe"));

  // month by month; the running month is drawn pale, since it has not ended
  let chart = null;
  const label = (i) => (i === n - 1 ? "Today" : "End of " + C.monthLabel(ser[i].key));
  const readL = h("span", { id: "nReadL" }), readR = h("b", { id: "nReadR" });
  const readout = (i) => {
    // the average counts from one month's end to another, so where today falls between two salaries does not matter
    if (i == null && n > 2) { readL.textContent = "Average change a month"; readR.textContent = moved((ser[n - 2].net - ser[0].net) / (n - 2)); }
    else { if (i == null) i = 0; readL.textContent = label(i); readR.textContent = C.fmt(ser[i].net, cur, true); }
  };
  if (n > 1) {
    readout(null);
    chart = h("div", { class: "chart", id: "nChart" });
    const later = items.some((it) => C.monthKey(it.since) > ser[0].key);
    out.push(h("div", { class: "plate" }, h("p", { class: "lab" }, "Net worth by month"), h("div", { class: "read", style: "margin-top:6px" }, readL, readR), chart,
      h("p", { class: "cap", style: "margin-top:8px", id: "nHow" }, "Each bar is the end of a month; the pale one is today. Euros count at today's rate." + (later ? " An account added along the way counts from the start with its first balance." : "")),
      h("details", { class: "tbl" }, h("summary", {}, "Show months as a table"), h("div", { id: "nTbl" }, table(["End of", "Have", "Owe", "Net worth"], ser.map((s, i) => [i === n - 1 ? "Today" : C.monthShort(s.key) + " " + s.key.slice(0, 4), C.fmt(s.have, cur, true), C.fmt(s.owe, cur, true), C.fmt(s.net, cur, true)]))))));
  } else if (known && whole) out.push(h("p", { class: "cap", id: "nSoon", style: "margin:0 2px;text-align:center" }, "From next month, this page also shows how it moves month by month."));
  fill($("wWorth"), out);
  if (chart) drawBars(chart, { values: ser.map((s) => s.net), labels: ser.map((s, i) => (n > 8 && (n - 1 - i) % 2 ? "" : C.monthShort(s.key))), sel: null, height: 170, ticks: 3, soft: new Set([n - 1]),
    label: "Net worth at the end of each month. Use the arrow keys to read each month.", aria: (i) => label(i) + ": " + C.fmt(ser[i].net, cur, true), onSel: readout });
}

// ----- the debt plan -----
const inTime = (n) => { const y = Math.floor(n / 12), m = n % 12, one = (v, w) => (v ? v + " " + w + (v === 1 ? "" : "s") : ""); return [one(y, "year"), one(m, "month")].filter(Boolean).join(" and "); };
const rateText = (v) => String(C.round2(v)) + "%";
const plainNum = (v) => { const r = C.round2(v), s = Number.isInteger(r) ? String(r) : r.toFixed(2); return s.replace(/\B(?=(\d{3})+(?!\d))/g, ","); };
// What an amount a month does to every debt whose rate is known, next to paying only what each one asks for. The amount is
// tried freely; keeping it makes it the plan, and the month screen then measures the month's payments against it.
function renderPlan() {
  const P = planData(), cur = P.cur, money = (v) => C.fmt(v, cur, true), sign = cur === "EUR" ? "\u20ac" : "SR";
  const lacking = P.missing.length ? h("div", { class: "plate", id: "pMissing" }, h("p", { class: "lab" }, P.list.length ? "Not in the plan yet" : "Your debts"),
    h("div", { class: "mlist", style: "margin-top:6px" }, P.missing.map((d) => h("button", { class: "mrow", type: "button", "data-lack": d.id, onclick: () => openForm("acct", { id: d.id, terms: true }) },
      h("i", { class: "dot none" }), h("span", { class: "nm" }, d.name, h("small", {}, d.terms ? "Set the euro rate in Settings" : "Its rate is not known")), h("span", { class: "amt act" }, d.terms ? "" : "Add rate"))))) : null;
  if (!P.list.length) return void fill($("wPlan"), h("div", { class: "plate" }, h("p", { class: "lab" }, "Debt-free in"), h("p", { class: "hero", id: "pFree", style: "font-size:30px;color:var(--ink3)" }, "Not known yet"),
    h("p", { class: "cap", style: "margin-top:8px", id: "pIn" }, "Add the yearly rate and the monthly payment of each debt. This page then works out when you are free of them, what they still cost, and what paying more each month saves.")), lacking);
  if (!(P.owed > 0.004)) return void fill($("wPlan"), h("div", { class: "plate" }, h("p", { class: "lab" }, "Debt-free"), h("p", { class: "hero", id: "pFree" }, "Today"), h("p", { class: "cap", style: "margin-top:8px", id: "pIn" }, "Nothing left to pay.")), lacking);

  // the steps of the slider: the monthly payments alone, then round amounts up to one that clears it all in a few months
  const step = cur === "EUR" ? 50 : 200, first = Math.floor(P.min / step + 1e-9) * step + step, n = Math.max(6, Math.ceil((Math.max(P.min * 4, P.owed / 4) - first) / step)) + 1;
  const amountAt = (i) => (i < 1 ? null : first + (i - 1) * step), stepOf = (v) => (v == null || v <= P.min + 0.004 ? 0 : Math.max(1, Math.min(n, Math.round((v - first) / step) + 1)));
  const el = (tag, id, cls) => h(tag, { id, class: cls || null });
  const hero = el("p", "pFree", "hero"), when = el("p", "pIn", "cap"), alt = el("span", "pAlt", "alt"), hint = h("p", { class: "cap", id: "pHint", role: "status" }), cost = el("p", "pCost", "v"), costC = el("p", "pCostC", "c"), saved = el("p", "pSaved", "v"), savedC = el("p", "pSavedC", "c");
  const amt = h("input", { id: "pAmt", class: "inp", type: "text", inputMode: "decimal", autocomplete: "off", "aria-label": "What you pay each month, in " + (cur === "EUR" ? "euros" : "riyals") });
  const range = h("input", { id: "pRange", class: "range", type: "range", min: 0, max: n, step: 1, "aria-label": "What you pay each month" }), keep = h("div", { id: "pKeep" }), order = h("div", { class: "group", id: "pOrder" }), rest = el("p", "pRest", "cap");
  const chart = h("div", { class: "chart", id: "pChart" }), readL = el("span", "pReadL"), readR = el("b", "pReadR"), tbl = h("div", { id: "pTbl" }), more = h("details", { class: "tbl" }, h("summary", {}, "Show months as a table"), tbl), legend = h("div", { class: "legend", id: "pLegend" });

  let rows = null;   // the table is only written while it is open
  more.addEventListener("toggle", () => { if (more.open && rows) rows(); });
  const paint = (total, typed) => {
    const p = planData(total), run = p.plan, base = p.base, months = run.free ? C.monthsBetween(C.monthKey(todayStr()), run.free) : null;
    fitHero(hero, run.free ? C.monthLabel(run.free) : "Never at this pace");
    when.textContent = !run.free ? "The monthly payments do not cover the interest." : (months ? "In " + inTime(months) : "This month") + (!p.more ? ", paying only the instalments." : p.sooner > 0 ? ", " + inTime(p.sooner) + " sooner than with only the instalments." : !base.free ? ". With only the instalments it never ends." : ".");
    if (!typed) amt.value = plainNum(p.more ? p.want : P.min);
    fill(alt, altFrom(p.more ? p.want : P.min, cur, true)); range.value = stepOf(p.more ? p.want : null); range.style.setProperty("--at", (range.value / n) * 100 + "%");
    range.setAttribute("aria-valuetext", (p.more ? money(p.want) + " a month" : "Only the instalments, " + money(P.min) + " a month") + (run.free ? ", debt-free in " + C.monthLabel(run.free) : ""));
    cost.textContent = run.free ? money(run.cost) : "\u2013"; costC.textContent = "now " + money(p.monthly) + " a month" + (p.list.some((d) => d.terms.tax) ? ", tax included" : "");
    saved.textContent = p.more && p.saved != null ? money(p.saved) : "\u2013"; savedC.textContent = p.more ? "against only the instalments" : "pay more a month to see it"; saved.style.color = p.more && p.saved > 0 ? "var(--good)" : "";
    // keep it, or let go of the one kept
    const same = p.kept != null && p.more && Math.abs(p.kept - p.want) < 0.01;
    fill(keep, same ? h("p", { class: "cap", id: "pIs" }, "This is your plan" + (p.from > C.monthKey(todayStr()) ? ". It counts from " + C.monthLabel(p.from) + "." : ". " + money(p.paid) + " of " + money(p.want) + " paid in " + C.monthName(p.from) + "."))
      : p.more ? h("button", { class: "btn primary wide", type: "button", id: "pSave", onclick: () => keepPlan(p) }, "Make " + money(p.want) + " a month my plan")
        : p.kept != null ? h("button", { class: "btn wide", type: "button", id: "pDrop", onclick: dropPlan }, "Stop following the plan of " + money(p.kept)) : null);
    // who gets what is left over, in that order
    const list = [...p.list].filter((d) => d.balance > 0.004).sort((a, b) => b.terms.rate - a.terms.rate || a.balance - b.balance);
    fill(order, list.map((d) => h("button", { class: "row", type: "button", "data-debt": d.id, onclick: () => showWallet("accounts", d.id) }, h("i", { class: "dot", style: mcolor(d.debt) }),
      h("span", { class: "nm" }, h("span", { class: "t1" }, d.debt.name), h("span", { class: "t2" }, h("span", {}, rateText(d.terms.rate) + " a year, " + C.fmt(C.termPay(d.balance, d.terms, todayStr()), cur) + " on day " + d.terms.day))),
      h("span", { class: "amt" }, run.ends[d.id] ? C.monthShort(run.ends[d.id]) + " " + run.ends[d.id].slice(0, 4) : "\u2013", h("small", { class: "sub" }, money(d.balance))))));
    const over = p.more ? C.round2(p.want - P.min) : 0;
    rest.textContent = list.length < 2 ? (p.more ? "What is over its instalment, " + money(over) + " at first, goes straight to it." : "") : p.more ? "The instalments go out as always. What is left of the " + money(p.want) + ", " + money(over) + " at first, goes to the first on this list until it is gone, then to the next." : "The highest rate comes first: that is where paying more saves the most.";
    // the two ways side by side
    const label = (i) => (i === 0 ? "Today" : "End of " + C.monthLabel(base.points[i].key)), at = (r, i) => (i < r.points.length ? r.points[i].owed : 0);
    const read = (i) => { if (i == null) { readL.textContent = "Today"; readR.textContent = money(P.owed); } else { readL.textContent = label(i); readR.textContent = money(at(run, i)) + (p.more ? ", not " + money(at(base, i)) : ""); } };
    read(null);
    fill(legend, p.more ? [h("span", {}, h("i", { class: "k on" }), money(p.want) + " a month"), h("span", {}, h("i", { class: "k" }), "only the instalments")] : h("span", {}, h("i", { class: "k on" }), "only the instalments"));
    drawPlan(chart, { base: base.points.map((x) => x.owed), run: p.more ? run.points.map((x) => x.owed) : null, keys: base.points.map((x) => x.key), today: C.monthKey(todayStr()), money, label, onPick: read });
    rows = () => fill(tbl, table(["End of", p.more ? money(p.want) + " a month" : "Instalments", p.more ? "Instalments" : null].filter(Boolean), base.points.slice(1).map((x, i) => [C.monthShort(x.key) + " " + x.key.slice(0, 4), money(at(run, i + 1))].concat(p.more ? [money(x.owed)] : []))));
    if (more.open) rows();
  };
  range.addEventListener("input", () => { S.planTry = amountAt(+range.value) || 0; hint.textContent = ""; paint(S.planTry || null); });
  amt.addEventListener("input", () => {
    const v = C.parseNum(amt.value, true), few = v > 0 && v < P.min - 0.004;
    hint.textContent = few ? "The instalments alone take " + C.fmt(P.min, cur) + " a month." : "";
    S.planTry = v > 0 && !few ? v : 0; paint(S.planTry || null, true);
  });
  // leaving the field only writes the amount the usual way: painting again would swap the button that is being tapped
  amt.addEventListener("change", () => { hint.textContent = ""; amt.value = plainNum(S.planTry || P.min); });
  amt.addEventListener("keydown", (e) => { if (e.key === "Enter") amt.blur(); });

  fill($("wPlan"), h("div", { class: "plate" }, h("p", { class: "lab" }, "Debt-free in"), hero, when,
      h("div", { class: "pset" }, h("label", { htmlFor: "pAmt", class: "lab" }, "Each month"), h("span", { class: "money" }, h("span", { class: "cur1" }, sign), amt), alt), range,
      h("div", { class: "pends" }, h("span", {}, money(P.min) + ", only the instalments"), h("span", {}, money(amountAt(n)))), hint,
      h("div", { class: "kv" }, h("div", {}, h("p", { class: "k" }, "Interest still to pay"), cost, costC), h("div", {}, h("p", { class: "k" }, "Interest saved"), saved, savedC)), keep),
    h("div", { style: "display:grid;gap:10px" }, section("What to clear first"), order, rest), lacking,
    h("div", { class: "plate" }, h("p", { class: "lab" }, "What you still owe"), h("div", { class: "read", style: "margin-top:6px" }, readL, readR), chart, legend, more),
    h("p", { class: "cap", id: "pNote", style: "margin:0 2px" }, "An estimate, not financial advice. It takes the balances and rates as they are today, and leaves out what a bank may charge for paying early. Tell the bank before you pay more than the instalment, so that it goes to the debt."));
  paint(S.planTry != null ? S.planTry || null : undefined);
}
async function keepPlan(p) {
  const key = C.monthKey(todayStr()), from = S.plan && S.plan.from && S.plan.from <= key ? S.plan.from : p.from;
  try { S.planTry = null; await store.set("meta/plan", { total: C.round2(p.want), currency: p.cur, from }); toast("Your plan: " + C.fmt(p.want, p.cur, true) + " a month"); } catch (e) { saveFailed(e); }
}
async function dropPlan() {
  const was = store.get("meta/plan");
  try { S.planTry = null; await store.del("meta/plan"); toast("No plan is followed now", async () => { try { await store.set("meta/plan", was); } catch (e) { saveFailed(e); } }); } catch (e) { saveFailed(e); }
}

function entryRow(owner, cur, p, many, today) {
  const pay = p.kind === "payment";
  const extra = p.interest == null || Math.abs(p.interest) < 0.5 ? "" : pay ? (p.interest > 0 ? ", interest and fees " + C.fmt(p.interest, cur) : ", " + C.fmt(-p.interest, cur) + " better than expected") : p.interest > 0 ? ", up " + C.fmt(p.interest, cur) : ", down " + C.fmt(-p.interest, cur);
  return h("button", { class: "row", type: "button", onclick: () => openForm("entry", { id: p.id, owner: owner.id }) },
    h("span", { class: "badge" }, icon(pay ? "down" : "swap")),
    h("span", { class: "nm" }, h("span", { class: "t1" }, pay ? "Payment" : "Balance update"), h("span", { class: "t2" }, h("span", {}, C.dayLabel(p.date, today) + (pay ? ", balance after " + C.fmt(p.balance, cur) : "") + extra))),
    h("span", { class: "amt" }, C.fmt(pay ? p.amount : p.balance, cur)));
}
// One movement on an account or wallet: a withdrawal, a transfer, or a payment on a card or loan that came out of it.
// `p` is a point of its balance history (kinds in "timeline"); the amount carries its direction.
const MINUS = "\u2212";
function flowRow(a, cur, p, today) {
  if (p.kind === "balance") return setRow(a, cur, p, today, !!a.held && p.id === a.held.firstId);
  // `under`: a second, quieter line below the amount (what a transfer cost), so it is never cut short
  const line = (ic, title, sub, amount, go, under) => h("button", { class: "row", type: "button", onclick: go },
    h("span", { class: "badge" }, icon(ic)), h("span", { class: "nm" }, h("span", { class: "t1" }, title), h("span", { class: "t2" }, h("span", {}, C.dayLabel(p.date, today) + sub))), h("span", { class: "amt" }, amount, under ? h("small", { class: "cost" }, under) : null));
  if (p.kind === "pout") { const o = owner(p.other); return line(o && o.card ? "card" : "flag", "Payment", ", to " + (o ? o.name : "a removed card or loan"), MINUS + C.fmt(p.amount, cur), () => openForm("entry", { id: p.id, owner: p.other })); }
  const v = S.moves.find((x) => x.id === p.id), other = methodOf(p.other), open = () => openForm(v && v.kind === "transfer" ? "move" : "draw", { id: p.id });
  if (p.kind === "draw") return line("cash", "Cash withdrawal", other ? ", into " + other.name : "", C.fmt(p.amount, cur), open);
  const lost = p.other ? "a removed account" : null;   // the other end was one of your accounts and is gone
  if (p.kind === "in") return line("cash", "Withdrawal", ", from " + (other ? other.name : lost || "somewhere else"), "+" + C.fmt(p.amount, cur), open);
  if (p.kind === "wout") return line("cash", "Cash withdrawal", other ? ", into " + other.name : "", MINUS + C.fmt(p.amount, cur), open);
  const inn = p.kind === "tin", c = v ? C.moveCost(v, S.rate) : null, where = other ? other.name : lost || (v && v.note ? v.note : "somewhere else");
  return line("move", inn ? "Transfer in" : "Transfer out", (inn ? ", from " : ", to ") + where, (inn ? "+" : MINUS) + C.fmt(p.amount, cur), open, c && c.cost > 0.004 ? "cost " + C.fmt(c.cost, c.currency) : null);
}
// What left an account in one month other than by spending: withdrawals, transfers, payments on a card or loan.
function movedOutOf(m, key) {
  let sum = 0, n = 0;
  for (const v of S.moves) if (v.from === m.id && C.monthKey(v.date) === key) { const side = C.moveSides(v).out, x = C.convert(side.amount, side.currency, m.currency, v.rate || S.rate); if (x != null) { sum += x; n++; } }
  for (const q of S.pays) if (q.from === m.id && C.monthKey(q.date) === key) { const x = C.convert(q.amount, q.currency, m.currency, S.rate); if (x != null) { sum += x; n++; } }
  return { sum, n };
}
// The cash on hand as set by hand, with the gap to what the records expected.
function setRow(a, cur, p, today, first) {
  const gap = first || p.interest == null || Math.abs(p.interest) < 0.5 ? null : p.interest < 0 ? C.fmt(-p.interest, cur) + " less than expected" : C.fmt(p.interest, cur) + " more than expected";
  return h("button", { class: "row", type: "button", onclick: () => openForm("entry", { id: p.id, owner: a.id }) },
    h("span", { class: "badge" }, icon("pencil")),
    h("span", { class: "nm" }, h("span", { class: "t1" }, a.kind === "debit" ? "Balance set" : "Amount set"), h("span", { class: "t2" }, h("span", {}, C.dayLabel(p.date, today)))),
    h("span", { class: "amt" }, C.fmt(p.balance, cur), gap ? h("small", { class: "cost" }, gap) : null));
}
function balanceChart(series, eta, cur, label, minSpan) {
  const today = todayStr(), now = series[series.length - 1].balance;
  const readL = h("span", {}, "Today"), readR = h("b", {}, C.fmt(now, cur, true));
  const host = h("div", { class: "chart", "data-chart": "1" });
  host._draw = () => drawBalance(host, { series, today, eta, minSpan, money: (v) => C.fmt(v, cur, true), label,
    onPick: (p) => { readL.textContent = p ? p.label : "Today"; readR.textContent = C.fmt(p ? p.value : now, cur, true); } });
  return [h("div", { class: "read", style: "margin-top:6px" }, readL, readR), host];
}
// When one debt ends, by the plan followed or, without one, by its own instalments; null when its rate is not known.
function planEnd(id) {
  const P = planData(S.plan ? C.convert(S.plan.total, S.plan.currency, (debtData() || {}).cur || "EUR", S.rate) : null), d = P && P.list.find((x) => x.id === id);
  if (!d) return null;
  const end = P.plan.ends[id];
  return { v: end ? C.monthShort(end) + " " + end.slice(0, 4) : "Never at this pace", c: P.more ? "On your plan of " + C.fmt(P.want, P.cur, true) + " a month." : rateText(d.terms.rate) + " a year, " + C.fmt(C.termPay(d.balance, d.terms, todayStr()), P.cur) + " a month." };
}
function detail(a) {
  const today = todayStr(), key = C.monthKey(today), mon = C.monthName(key), cur = a.currency, out = [];
  let acts = null;   // what can be done with it: first, right under the cards, where the thumb is and nothing covers it
  if (a.kind === "loan") {
    const { debt, tl } = a, plan = planEnd(debt.id), proj = C.projection([{ debt, tl }], today, cur, S.rate), bl = C.blocks(debt.original, tl.balance), paid = Math.max(0, debt.original - tl.balance);
    out.push(h("div", { class: "plate", style: "margin-top:14px" },
      h("p", { class: "lab" }, "Left to pay"), h("p", { class: "hero", id: "dLeft" }, C.fmt(tl.balance, cur, true)),
      heroAlt(altFrom(tl.balance, cur, true, "dSub")),
      h("div", { class: "blocks", id: "dBlocks", role: "img", "aria-label": bl.full + " of " + bl.n + " blocks cleared", style: "grid-template-columns:repeat(" + (bl.n <= 12 ? bl.n : Math.ceil(bl.n / 2)) + ",1fr)" }, bl.cells.map((f) => h("span", { class: "blk" }, h("i", { style: "width:" + f * 100 + "%" })))),
      h("p", { class: "cap", style: "margin-top:8px", id: "dCap" }, "Each block is " + C.fmt(bl.unit, cur, true) + ". " + bl.full + " of " + bl.n + " cleared."),
      h("div", { class: "kv" },
        kv("Paid so far", C.fmt(paid, cur, true), Math.round((paid / debt.original) * 100) + "% of " + C.fmt(debt.original, cur, true), "dPaid"),
        plan && !(proj && proj.done) ? kv("Paid off in", plan.v, plan.c, "dEta") : kv("Debt-free at this pace", proj && proj.done ? "Paid off" : proj && proj.eta ? C.monthLabel(proj.eta) : "No date yet",
          proj && proj.done ? "Nothing left to pay." : proj && proj.eta ? "About " + C.fmt(proj.pace, cur, true) + " a month. An estimate." : proj && proj.pace != null ? "The balance has not gone down lately." : "Log a payment to get an estimate.", "dEta"))));
    acts = (h("div", { class: "acts", style: "margin-top:14px" }, h("button", { class: "btn primary", type: "button", id: "dPay", onclick: () => openForm("pay", { owner: a.id }) }, "Log a payment"), h("button", { class: "btn", type: "button", id: "dBal", onclick: () => openForm("bal", { owner: a.id }) }, "Update balance")));
    const series = C.totalSeries([{ debt, tl }], cur, S.rate);
    if (series.length >= 2) out.push(h("div", { class: "plate", style: "margin-top:14px" }, h("p", { class: "lab" }, "Balance over time"), balanceChart(series, proj && proj.eta && !proj.done ? proj.eta : null, cur, "Loan balance over time. Use the arrow keys to read each recorded balance."),
      proj && proj.eta && !proj.done ? h("div", { class: "legend" }, h("span", {}, "Solid: recorded balance. Dotted: estimate at the current pace.")) : null));
    const hist = tl.points.filter((p) => p.kind !== "start").reverse();
    if (hist.length) out.push(h("div", { style: "margin-top:14px;display:grid;gap:10px" }, section("History"), h("div", { class: "group", id: "dHist" }, hist.slice(0, 40).map((p) => entryRow(a, cur, p, false, today)))));
  } else {
    const m = a.m, rates = C.cbRates(m), credit = a.kind === "credit", cash = a.kind === "cash", bank = a.kind === "debit", held = a.held || null;
    let year = 0;
    for (let k = key.slice(0, 4) + "-01"; k <= key; k = C.addMonths(k, 1)) { const r = C.cashbackMonth(S.txs, S.mmap, k, cur, S.rate).by.get(m.id); if (r) year += r.earned; }
    let paidIn = 0;
    if (credit) for (const p of a.tl.points) if (p.kind === "payment" && C.monthKey(p.date) === key) paidIn += p.amount;
    const cells = [kv("Spent in " + mon, C.fmt(a.spent, cur, true), a.count + (a.count === 1 ? " expense" : " expenses"), "cSpent")];
    if (credit) cells.push(kv("Paid in " + mon, C.fmt(paidIn, cur, true), paidIn > 0 ? "taken off the balance" : "No payment logged", "cPaid"));
    if (credit && m.terms) { const e = planEnd(m.id); if (e) cells.push(kv("Paid off in", e.v, e.c, "cEnd")); }
    if (cash) { const dr = held ? monthFlow(a.tl, key, drawn) : { sum: 0, n: 0 }; cells.push(kv("Withdrawn in " + mon, C.fmt(dr.sum, cur, true), dr.n ? dr.n + (dr.n === 1 ? " withdrawal" : " withdrawals") : "No withdrawal logged", "kDrawn")); }
    if (bank) { const mv = movedOutOf(m, key); cells.push(kv("Moved out in " + mon, C.fmt(mv.sum, cur, true), mv.n ? "Transfers, withdrawals, payments" : "Nothing moved out", "bMoved")); }
    if (rates.length) {
      cells.push(kv("Cashback in " + mon, C.fmt(a.cb ? a.cb.earned : 0, cur), a.cb && a.cb.capped ? "Monthly cap reached" : credit && a.cb && a.cb.earned > 0.004 ? "taken off the balance" : rates.map((r) => r + "%").join(" or ") + (m.cbCap ? ", up to " + C.fmt(m.cbCap, cur, true) + " a month" : ""), "cCb"));
      cells.push(kv("Cashback in " + key.slice(0, 4), C.fmt(year, cur), "so far this year", "cCbYear"));
    }
    const skipNote = (what) => (a.skipped ? h("p", { class: "note" }, a.skipped + (a.skipped === 1 ? " " + what + " in another currency is" : " " + what + "s in another currency are") + " not counted. Set the euro rate in Settings.") : null);
    out.push(h("div", { class: "plate", style: "margin-top:14px" },
      credit ? [h("p", { class: "lab" }, "Owed today"), h("p", { class: "hero", id: "cOwed" }, C.fmt(a.tl.balance, cur, true)), a.skipped ? null : heroAlt(altFrom(a.tl.balance, cur, true, "cOwedAlt")), skipNote("expense"),
        h("p", { class: "cap", style: "margin-top:6px", id: "cHow" }, rates.length ? "Purchases add to it less the cashback they earn, which the bank credits to the card. Payments come off it." : "Purchases add to it. Payments come off it.")] : [
        h("p", { class: "lab" }, cash ? "Cash on hand" : "Balance"),
        held ? h("p", { class: "hero", id: cash ? "kHand" : "bBal" }, C.fmt(a.tl.balance, cur, true)) : h("p", { class: "hero", id: cash ? "kHand" : "bBal", style: "font-size:30px;color:var(--ink3)" }, "Not set yet"),
        held && !a.skipped ? heroAlt(altFrom(a.tl.balance, cur, true, cash ? "kHandAlt" : "bBalAlt")) : null,
        !held ? h("p", { class: "cap", style: "margin-top:6px", id: cash ? "kHelp" : "bHelp" }, cash ? "Enter what you have on you, or log a withdrawal. From then on, what you pay in cash comes off it."
          : "Enter the balance from your banking app. From then on, what you pay from this account, withdraw or transfer comes off it. Correct it when it drifts, for example after salary day.") : null,
        held && a.tl.balance < -0.004 ? h("p", { class: "note", id: cash ? "kNeg" : "bNeg" }, cash ? "More cash went out than came in on record. Log the missing withdrawal, or edit the amount." : "More went out than the balance on record. Edit the balance to match your banking app.") : null,
        held ? skipNote("entry") : null],
      h("div", { class: "kv" }, cells)));
    if (credit) acts = (h("div", { class: "acts", style: "margin-top:14px" }, h("button", { class: "btn primary", type: "button", id: "cPay", onclick: () => openForm("pay", { owner: a.id }) }, "Pay card"), h("button", { class: "btn", type: "button", id: "cBal", onclick: () => openForm("bal", { owner: a.id }) }, "Update balance")));
    else if (cash) acts = (h("div", { class: "acts", style: "margin-top:14px" }, h("button", { class: "btn primary", type: "button", id: "kDraw", onclick: () => openForm("draw", { to: m.id }) }, "Withdraw cash"), h("button", { class: "btn", type: "button", id: "kSet", onclick: () => openForm("bal", { owner: a.id }) }, held ? "Edit amount" : "Set amount")));
    else acts = (h("div", { class: "acts", style: "margin-top:14px" }, h("button", { class: "btn primary", type: "button", id: "bMove", onclick: () => openForm("move", { from: m.id }) }, "Transfer"), h("button", { class: "btn", type: "button", id: "bSet", onclick: () => openForm("bal", { owner: a.id }) }, held ? "Edit balance" : "Set balance")));
    if (a.tl) {
      const series = [];
      for (const p of a.tl.points) { const last = series[series.length - 1], bal = credit ? p.balance : Math.max(0, p.balance); if (last && last.date === p.date) last.balance = bal; else series.push({ date: p.date, balance: bal }); }
      if (series.length >= 2 && series.some((p) => p.balance > 0)) out.push(h("div", { class: "plate", style: "margin-top:14px" }, h("p", { class: "lab" }, cash ? "Cash on hand over time" : "Balance over time"),
        balanceChart(series, null, cur, (credit ? "Card balance" : cash ? "Cash on hand" : "Account balance") + " over time. Use the arrow keys to read each day's amount.", 21)));
    }
    const mine = S.txs.filter((t) => t.method === m.id).slice(0, 5);
    if (mine.length) out.push(h("div", { style: "margin-top:14px;display:grid;gap:10px" }, section(cash ? "Latest paid in cash" : bank ? "Latest from this account" : "Latest on this card", h("button", { class: "link", type: "button", onclick: () => { S.listMethod = m.id; S.listType = "all"; S.month = C.monthKey(todayStr()); go("list"); } }, "All expenses")), h("div", { class: "group", id: "cLatest" }, mine.map((t) => txRow(t, today, true, true)))));
    if (credit) {
      const hist = a.tl.points.filter((p) => p.kind === "payment" || p.kind === "balance" || p.kind === "draw").reverse();
      if (hist.length) out.push(h("div", { style: "margin-top:14px;display:grid;gap:10px" }, section(hist.some((p) => p.kind === "draw") ? "Payments and withdrawals" : "Payments"), h("div", { class: "group", id: "cHist" }, hist.slice(0, 20).map((p) => (p.kind === "draw" ? flowRow(a, cur, p, today) : entryRow(a, cur, p, false, today))))));
    } else if (held) {
      const hist = a.tl.points.filter((p) => p.kind !== "start" && p.kind !== "out").reverse();
      if (hist.length) out.push(h("div", { style: "margin-top:14px;display:grid;gap:10px" }, section(cash ? "Withdrawals and amounts set" : "Money in and out"), h("div", { class: "group", id: cash ? "kHist" : "bHist" }, hist.slice(0, 30).map((p) => flowRow(a, cur, p, today)))));
    } else if (bank) {
      // no balance yet: still list what was taken out of it, so it can be found and corrected
      const outs = S.moves.filter((v) => v.from === m.id).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : y.createdAt - x.createdAt));
      if (outs.length) out.push(h("div", { style: "margin-top:14px;display:grid;gap:10px" }, section("Money in and out"), h("div", { class: "group", id: "bHist" }, outs.slice(0, 20).map((v) => { const side = C.moveSides(v).out; return flowRow(a, side.currency, { id: v.id, kind: v.kind === "transfer" ? "tout" : "wout", date: v.date, amount: side.amount, other: v.to }, today); }))));
    }
  }
  out.unshift(acts);
  out.push(h("button", { class: "btn wide", type: "button", id: "wEdit", style: "margin-top:14px", onclick: () => openForm("acct", { id: a.id }) }, icon("pencil"), a.kind === "loan" ? "Edit loan" : a.kind === "cash" ? "Name and colour" : a.kind === "debit" ? "Edit account" : "Edit card"));
  return out;
}
