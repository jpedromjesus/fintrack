// ---------- sheets ----------
let lastFocus = null;
// A phone keyboard can leave the page nudged out of place after it closes. Put it back once no field is in use.
function settle() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "file") return;
  const app = $("app");
  if (app.scrollTop || app.scrollLeft) { app.scrollTop = 0; app.scrollLeft = 0; }
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
}
function stopFling(el) { if (el._fling) { Anim.drop(el._fling); el._fling = null; } }
function quietClose() { const el = $("sh-" + S.sheet); stopFling(el); el.classList.remove("on", "drag"); el.style.transform = ""; el.inert = true; }
function openSheet(name, focusEl) {
  if (S.sheet && S.sheet !== name) quietClose();
  S.sheet = name;
  $("toast").classList.remove("on");
  const el = $("sh-" + name), sc = $("scrim");
  stopFling(el);
  el.inert = false; el.style.transform = ""; el.classList.remove("drag"); el.classList.add("on");
  el.querySelector(".shbody").scrollTop = 0;
  sc.hidden = false; sc.style.opacity = ""; void sc.offsetWidth; sc.classList.add("on");
  $("app").classList.toggle("pushed", el.classList.contains("full"));
  $("shell").inert = true;
  if (!lastFocus) lastFocus = document.activeElement;
  const f = focusEl || el.querySelector("[data-close]");
  if (f) try { f.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
}
// `fling` carries the finger's position and speed when the sheet was thrown down, so the close continues that motion.
function closeSheet(fling) {
  if (!S.sheet) return;
  const el = $("sh-" + S.sheet), sc = $("scrim");
  S.sheet = null;
  el.inert = true;
  stopFling(el);
  if (fling && fling.y != null) {
    const sp = new Spring(fling.y);
    sp.to = el.offsetHeight + 40; sp.v = fling.vy; sp.tune(1, 0.36);
    el._fling = { springs: [sp], apply: () => { el.style.transform = "translateY(" + sp.x.toFixed(1) + "px)"; }, onRest: () => { el._fling = null; el.classList.remove("on", "drag"); el.style.transform = ""; } };
    Anim.add(el._fling);
  } else { el.classList.remove("on", "drag"); el.style.transform = ""; }
  sc.style.opacity = ""; sc.classList.remove("on");
  setTimeout(() => { if (!S.sheet) sc.hidden = true; }, 420);
  $("app").classList.remove("pushed");
  $("shell").inert = false;
  const f = lastFocus; lastFocus = null;
  if (f && f.isConnected) try { f.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
  setTimeout(settle, 80);
  invalidate();
}
// Sheets follow the finger from their handle. Let go past half way, or with a flick, and they close.
function wireGrab(zone) {
  const el = zone.closest(".sheet");
  let d = null;
  zone.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || d || !S.sheet || e.target.closest("button,input,select,label,a")) return;
    stopFling(el);
    d = { pid: e.pointerId, y0: e.clientY, y: 0, moved: false, tr: tracker(), h: el.offsetHeight };
    d.tr.add(e.clientY, e.timeStamp);
    try { zone.setPointerCapture(e.pointerId); } catch { /* still works while the finger stays on the handle */ }
  });
  zone.addEventListener("pointermove", (e) => {
    if (!d || d.pid !== e.pointerId) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 6) return;
    if (!d.moved) { d.moved = true; el.classList.add("drag"); }
    d.tr.add(e.clientY, e.timeStamp);
    d.y = dy >= 0 ? dy : -rubber(-dy, 140, 0.3);
    el.style.transform = "translateY(" + d.y.toFixed(1) + "px)";
    $("scrim").style.opacity = String(1 - Math.max(0, Math.min(1, d.y / d.h)));
  });
  const end = (e) => {
    if (!d || d.pid !== e.pointerId) return;
    const g = d;
    d = null;
    if (!g.moved) return;
    const vy = e.type === "pointercancel" ? 0 : g.tr.velocity(e.timeStamp);
    if (S.sheet && g.y > 0 && (g.y + project(vy) > g.h * 0.5 || vy > 800)) { closeSheet({ y: g.y, vy }); return; }
    const sp = new Spring(g.y);
    sp.to = 0; sp.v = vy; sp.tune(1, 0.3);
    el._fling = { springs: [sp], apply: () => { el.style.transform = "translateY(" + sp.x.toFixed(1) + "px)"; }, onRest: () => { el._fling = null; el.classList.remove("drag"); el.style.transform = ""; } };
    Anim.add(el._fling);
    $("scrim").style.opacity = "";
  };
  zone.addEventListener("pointerup", end);
  zone.addEventListener("pointercancel", end);
}
let toastT = 0;
function toast(msg, undo) {
  $("toastMsg").textContent = msg;
  const b = $("toastUndo");
  b.hidden = !undo;
  b.onclick = undo ? () => { $("toast").classList.remove("on"); undo(); } : null;
  $("toast").classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => $("toast").classList.remove("on"), undo ? 6500 : 3200);
}
function go(tab) {
  if (S.tab !== tab) { S.tab = tab; $("main").scrollTop = 0; if (tab !== "wallet") { W.sel = null; W.shown = undefined; W.snap = true; } }
  invalidate();
}

// ---------- add or edit an expense ----------
function defaultMethod() {
  const last = ls.get("method", null);
  if (last && methodOf(last)) return last;
  const m = (DEMO && S.methods.find((x) => x.kind === "credit")) || S.methods.find((x) => x.kind !== "cash") || S.methods[0];
  return m ? m.id : "";
}
function openAdd(tx, keep) {
  if (!keep) {
    S.draft = tx
      ? { id: tx.id, year: tx.year, s: String(tx.amount), cur: tx.currency, note: tx.note, date: tx.date, dateWas: tx.date, type: tx.type, rate: tx.rate, createdAt: tx.createdAt, method: methodOf(tx.method) ? tx.method : "", cb: tx.cb, cbFix: tx.cbFix, fix: tx.cbFix != null, fixText: tx.cbFix != null ? String(tx.cbFix) : "", rec: tx.rec || "" }
      : { id: null, year: null, s: "", cur: ls.get("cur", "SAR") === "EUR" ? "EUR" : "SAR", note: "", date: todayStr(), type: null, rate: null, createdAt: 0, method: defaultMethod(), force: undefined };
  }
  paintAdd();
  openSheet("add", $("keys").firstElementChild);
}
function resetDelete() { S.delArmed = false; $("delLbl").textContent = "Delete"; }
function paintAdd() {
  const d = S.draft, edit = !!d.id;
  $("addTitle").textContent = edit ? "Edit expense" : "New expense";
  $("addDate").max = todayStr(); $("addDate").value = d.date;
  $("addNote").value = d.note;
  $("editRow").hidden = !edit;
  resetDelete(); paintAmount(); paintMethods(); paintCb(); paintTypes(); hint();
}
function hint(msg) {
  const el = $("typeHint");
  el.textContent = msg || (S.draft && S.draft.id ? "Type" : "Tap a type to save");
  el.classList.toggle("warn", !!msg);
}
function paintAmount() {
  const d = S.draft, a = $("addAmt"), text = C.showEntry(d.s);
  a.textContent = text;
  a.classList.toggle("zero", d.s === "");
  a.classList.toggle("long", text.length > 7 && text.length <= 9);
  a.classList.toggle("xlong", text.length > 9);
  $("addCur").firstElementChild.textContent = d.cur === "EUR" ? "\u20ac" : "SR";
  $("addCur").setAttribute("aria-label", "Currency: " + C.CUR[d.cur].name + ". Tap to switch.");
}
function paintMethods() {
  const d = S.draft;
  fill($("addMethods"), S.methods.map((m) => h("button", { class: "mchip", type: "button", "aria-pressed": String(d.method === m.id), onclick: () => pickMethod(m.id) }, h("i", { class: cgrad(m.color) }), m.name)),
    h("button", { class: "mchip new", type: "button", onclick: () => openForm("acct", { fromAdd: true }) }, S.methods.length ? "New" : "Add a payment method"));
  // keep the chosen one in view when the row is wider than the screen (the row scrolls sideways; nothing else moves)
  const row = $("addMethods"), on = row.querySelector('[aria-pressed="true"]');
  if (on) { const a = on.offsetLeft - row.offsetLeft, pad = 16; if (a - pad < row.scrollLeft) row.scrollLeft = a - pad; else if (a + on.offsetWidth + pad > row.scrollLeft + row.clientWidth) row.scrollLeft = a + on.offsetWidth + pad - row.clientWidth; }
}
function pickMethod(id) {
  const d = S.draft;
  if (d.method === id) return;
  d.method = id;
  if (d.id) { d.cb = C.cbDefault(methodOf(id), norm(d.type)); d.fix = false; d.cbFix = null; d.fixText = ""; } else d.force = undefined;
  paintMethods(); paintCb(); paintTypes();
}
// What this draft would earn at a given rate, in the card's currency.
function draftBack(m, ratePct) {
  const v = C.convert(C.entryValue(S.draft.s), S.draft.cur, m.currency, S.draft.rate || S.rate);
  return v == null ? null : C.round2((v * ratePct) / 100);
}
function paintCb() {
  const d = S.draft, m = methodOf(d.method), rates = C.cbRates(m), pill = $("addCb"), box = $("cbEdit");
  if (!d.id) {
    box.hidden = true;
    pill.hidden = !rates.length;
    if (!rates.length) return;
    const f = d.force;
    pill.classList.toggle("off", f === 0);
    const one = f === undefined && rates.length === 1 ? rates[0] : f;
    const back = one > 0 && C.entryValue(d.s) > 0 ? draftBack(m, one) : null;
    fill(pill, icon("swap"), one === undefined ? "Cashback by type" : one === 0 ? "No cashback" : "Cashback " + one + "%" + (back != null ? ", " + C.fmt(back, m.currency) : ""));
    pill.setAttribute("aria-label", pill.textContent + ". Tap to change.");
    return;
  }
  pill.hidden = true;
  const show = !!m && (rates.length > 0 || d.cb > 0 || d.fix);
  box.hidden = !show;
  if (!show) return;
  const opts = [0, ...rates];
  if (d.cb > 0 && !opts.includes(d.cb)) opts.push(d.cb);
  const seg = h("div", { class: "seg", role: "group", "aria-label": "Cashback" },
    opts.map((r) => h("button", { type: "button", "aria-pressed": String(!d.fix && d.cb === r), onclick: () => { d.fix = false; d.cb = r; paintCb(); } }, r === 0 ? "None" : r + "%")),
    h("button", { type: "button", "aria-pressed": String(!!d.fix), onclick: () => { d.fix = true; paintCb(); const i = $("cbFixIn"); if (i) i.focus(); } }, "Amount"));
  const back = !d.fix && d.cb > 0 ? draftBack(m, d.cb) : null;
  fill(box, h("span", { class: "lab", style: "font-weight:600" }, "Cashback"), seg,
    d.fix ? h("input", { class: "inp", id: "cbFixIn", type: "text", inputMode: "decimal", autocomplete: "off", placeholder: "Amount in " + (m.currency === "EUR" ? "euros" : "riyals"), value: d.fixText || "", "aria-label": "Cashback amount", oninput: (e) => { d.fixText = e.target.value; } }) : null,
    h("p", { class: "cap", id: "cbCap" }, d.fix ? "Type what the bank gave you for this purchase." : back != null && back > 0 ? C.fmt(back, m.currency) + " at " + d.cb + "%" : d.cb > 0 ? "Set the euro rate in Settings to work this out." : "Nothing earned on this one."));
}
function paintTypes() {
  const d = S.draft, edit = !!d.id, sel = edit ? norm(d.type) : null, m = methodOf(d.method);
  const mark = (t) => (!edit && m && d.force === undefined && m.cbHigh > 0 && m.cbHigh !== m.cbBase && m.cbTypes.includes(t.id) ? h("em", {}, m.cbHigh + "%") : null);
  fill($("addTypes"), S.types.filter((t) => !t.hidden || t.id === sel).map((t) => h("button", {
    class: "type", type: "button", "aria-pressed": edit ? String(sel === t.id) : null,
    onclick: () => { if (edit) { d.type = t.id; if (!d.fix && m) d.cb = C.cbDefault(m, t.id); paintTypes(); paintCb(); } else commitAdd(t.id); },
  }, icon(t.icon), h("span", {}, t.name), mark(t))),
    // Not types: taking cash out and moving money between accounts are not spending. They sit here, outlined, so that logging them takes the same taps.
    !edit && S.methods.some((x) => x.kind === "cash") ? h("button", { class: "type draw", type: "button", id: "addDraw", "aria-label": "Withdraw cash. Not an expense.", onclick: commitDraw }, icon("cash"), h("span", {}, "Withdraw")) : null,
    !edit && moveEnds().length ? h("button", { class: "type draw", type: "button", id: "addMove", "aria-label": "Transfer between accounts. Not an expense.", onclick: commitMove }, icon("move"), h("span", {}, "Transfer")) : null);
}
function press(k) {
  const d = S.draft;
  if (!d) return;
  d.s = C.keyIn(d.s, k);
  paintAmount(); hint();
  paintCb();
}
// A date still to come is a slip of the picker: the entry would come off a balance today and show in no month until then.
// An entry already dated ahead can be saved again as it is.
const AHEAD = "That date is still to come. Check the day and the year.";
const ahead = (date, was) => date > todayStr() && date !== was;
function needAmount() {
  hint("Enter an amount first");
  const a = $("addAmt");
  a.classList.remove("shake"); void a.offsetWidth; a.classList.add("shake");
}
async function commitAdd(typeId) {
  const d = S.draft, amount = C.entryValue(d.s);
  if (!(amount > 0)) return needAmount();
  if (S.dead) return hint("This copy can't save.");
  if (ahead(d.date, d.dateWas)) return hint(AHEAD);
  const m = methodOf(d.method);
  const data = { amount, currency: d.cur, type: typeId, note: d.note.trim().slice(0, 60), date: C.isYmd(d.date) ? d.date : todayStr(), rate: S.rate || null, createdAt: Date.now() };
  if (m) { data.method = m.id; data.cb = d.force !== undefined ? d.force : C.cbDefault(m, typeId); ls.set("method", m.id); }
  ls.set("cur", d.cur);
  closeSheet();
  const id = store.id(), path = "tx" + data.date.slice(0, 4) + "/" + id;
  try {
    await store.set(path, data);
    haptic();
    S.flash = id; setTimeout(() => { S.flash = null; }, 1800);
    const back = m && data.cb > 0 ? C.txCashback(C.cleanTx(id, data), m, S.rate) : 0;
    toast("Saved " + C.fmt(amount, d.cur) + " in " + typeOf(typeId).name + (back > 0 ? ", " + C.fmt(back, m.currency) + " back" : ""), () => store.del(path).catch(saveFailed));
  } catch (e) {
    saveFailed(e);
    S.draft = d; openAdd(null, true);
  }
}
// Cash taken out of a bank account, never a credit card. Saved at once when it is clear which account: the bank account
// chosen above, or the only one there is. With several accounts, or none, the form asks.
async function commitDraw() {
  const d = S.draft, amount = C.entryValue(d.s);
  if (!(amount > 0)) return needAmount();
  if (S.dead) return hint("This copy can't save.");
  if (ahead(d.date, d.dateWas)) return hint(AHEAD);
  const wallets = S.methods.filter((x) => x.kind === "cash"), to = wallets.find((x) => x.currency === d.cur) || wallets[0], sel = methodOf(d.method), banks = S.methods.filter((x) => x.kind === "debit");
  if (!to) return hint("Add cash to your wallet first");
  const date = C.isYmd(d.date) ? d.date : todayStr(), m = sel && sel.kind === "debit" ? sel : banks.length === 1 ? banks[0] : null;
  if (!m) return openForm("draw", { to: to.id, amount: String(amount), cur: d.cur, date });
  const id = store.id(), path = "moves/" + id;
  closeSheet();
  try {
    await store.set(path, { kind: "withdrawal", from: m.id, to: to.id, amount, currency: d.cur, rate: S.rate || null, date, createdAt: Date.now() });
    haptic(); ls.set("drawFrom", m.id);
    toast("Withdrew " + C.fmt(amount, d.cur) + " from " + m.name, () => store.del(path).catch(saveFailed));
  } catch (e) {
    saveFailed(e);
    S.draft = d; openAdd(null, true);
  }
}
// A transfer always names two places, so it goes through its form, with the amount already typed carried over.
function commitMove() {
  const d = S.draft, amount = C.entryValue(d.s), sel = methodOf(d.method);
  openForm("move", { amount: amount > 0 ? String(amount) : "", date: C.isYmd(d.date) ? d.date : todayStr(), from: sel && sel.kind === "debit" ? sel.id : "" });
}
async function saveEdit() {
  const d = S.draft, amount = C.entryValue(d.s);
  if (!(amount > 0)) return needAmount();
  if (S.dead) return hint("This copy can't save.");
  if (ahead(d.date, d.dateWas)) return hint(AHEAD);
  const m = methodOf(d.method);
  const data = { amount, currency: d.cur, type: d.type || "other", note: d.note.trim().slice(0, 60), date: C.isYmd(d.date) ? d.date : todayStr(), rate: d.rate || S.rate || null, createdAt: d.createdAt || Date.now() };
  if (m) {
    data.method = m.id; data.cb = d.fix ? 0 : d.cb || 0;
    if (d.fix) { const v = C.parseNum(d.fixText, true); if (!(v >= 0)) return hint("Check the cashback amount"); data.cbFix = C.round2(v); }
  }
  if (d.rec) data.rec = d.rec;
  const year = data.date.slice(0, 4), changes = [["tx" + year + "/" + d.id, data]];
  if (year !== d.year) changes.push(["tx" + d.year + "/" + d.id, undefined]);
  closeSheet();
  try { await store.batch(changes); toast("Saved changes"); } catch (e) { saveFailed(e); }
}
async function deleteTx() {
  if (!S.delArmed) { S.delArmed = true; $("delLbl").textContent = "Tap again"; setTimeout(() => { if (S.delArmed) resetDelete(); }, 4000); return; }
  const d = S.draft, path = "tx" + d.year + "/" + d.id, old = S.txs.find((t) => t.id === d.id && t.year === d.year);
  resetDelete();
  if (S.dead) return hint("This copy can't save.");
  closeSheet();
  try { await store.del(path); toast("Expense deleted", old ? () => store.set(path, stripTx(old)).catch(saveFailed) : null); } catch (e) { saveFailed(e); }
}

// ---------- cards, loans, payments ----------
const field = (label, control, help) => h("label", { class: "f" }, h("span", {}, label), control, help ? h("small", {}, help) : null);
const numInput = (id, value, ph) => h("input", { id, class: "inp", type: "text", inputMode: "decimal", autocomplete: "off", placeholder: ph || "0", value: value == null ? "" : String(value) });
const formErr = (msg) => { const e = $("fErr"); if (e) e.textContent = msg || ""; };
// A button that acts on its second tap. `ic` names its icon: the bin unless given, none when null.
function confirmBtn(label, fn, ic) {
  const text = h("span", {}, label);
  let armed = false;
  const b = h("button", { class: "btn wide danger", type: "button", onclick: async () => {
    if (!armed) { armed = true; text.textContent = "Tap again to confirm"; setTimeout(() => { if (armed) { armed = false; text.textContent = label; } }, 4000); return; }
    armed = false; b.disabled = true;
    try { if ((await fn()) === false) { b.disabled = false; text.textContent = label; } } catch (e) { b.disabled = false; text.textContent = label; saveFailed(e); }   // false: not done, the form says why
  } }, ic === null ? null : icon(ic || "trash"), text);
  return b;
}
async function submit(fn, okMsg, after) {
  if (S.dead) return formErr("This copy can't save.");
  const b = $("fSave");
  if (b) b.disabled = true;
  try { await fn(); if (after) after(); else { closeSheet(); toast(okMsg); } } catch (e) {
    if (b) b.disabled = false;
    console.error(e);
    formErr(e && e.code === "quota_exceeded" ? "Storage on this device is full." : "Couldn't save. Try again.");
  }
}
// The loan or credit card a payment or balance belongs to.
function owner(id) {
  const m = S.mmap.get(id);
  if (m && m.kind === "credit") return { id, name: m.name, currency: m.currency, card: true };
  if (m) return { id, name: m.name, currency: m.currency, card: false, held: true, cash: m.kind === "cash" };   // money held: cash, or a bank account
  const d = S.debts.find((x) => x.id === id);
  return d ? { id, name: d.name, currency: d.currency, card: false } : null;
}
// The places money can be moved between: bank accounts first, then cash wallets. A credit card is not one of them.
const moveEnds = () => S.methods.filter((x) => x.kind === "debit").concat(S.methods.filter((x) => x.kind === "cash"));
// Whether an account, card or loan has no movements yet, so that what it is and its currency can still be changed.
const untouched = (id) => !S.txs.some((t) => t.method === id) && !S.entries.some((e) => e.debtId === id || e.from === id) && !S.moves.some((v) => v.from === id || v.to === id);
function openForm(mode, arg) {
  const a = arg || {};
  const f = S.form = { mode, arg: a };
  if (mode === "acct") {
    const m = a.id ? S.mmap.get(a.id) : null, d = a.id && !m ? S.debts.find((x) => x.id === a.id) : null;
    f.rec = m || d || null;
    f.kind = m ? m.kind : d ? "loan" : a.kind || "credit";
    f.color = f.rec ? f.rec.color : null;
    f.cur = f.rec ? f.rec.currency : null;
    f.types = new Set(m ? m.cbTypes : []);
    f.free = !f.rec || untouched(f.rec.id);
    f.cbOpen = !!m && (m.cbBase > 0 || m.cbHigh > 0);
    f.redo = false;
    const t = f.rec && f.rec.terms;
    f.tmOpen = !!t || !!a.terms;
    f.vals = { name: f.rec ? f.rec.name : "", bal: "", orig: d && d.original > d.startBalance ? String(d.original) : "", base: m && m.cbBase ? m.cbBase : "", high: m && m.cbHigh ? m.cbHigh : "", cap: m && m.cbCap ? m.cbCap : "",
      rate: t ? t.rate : "", tax: t && t.tax ? t.tax : "", pay: t && t.pay ? t.pay : "", day: t ? t.day : "", end: t && t.end ? t.end : "", days: !!(t && t.days), st: t && t.st ? t.st : "" };
  } else if (mode === "draw") {
    const v = a.id ? S.moves.find((x) => x.id === a.id) : null;
    if (a.id && !v) { S.form = null; return; }
    const banks = S.methods.filter((x) => x.kind === "debit"), wallets = S.methods.filter((x) => x.kind === "cash"), last = ls.get("drawFrom", null);
    f.rec = v || null;
    f.to = v ? v.to : a.to && methodOf(a.to) ? a.to : wallets[0] ? wallets[0].id : "";
    f.from = v ? v.from : a.from && methodOf(a.from) ? a.from : banks.some((x) => x.id === last) ? last : banks[0] ? banks[0].id : "";
    f.cur = v ? v.currency : a.cur || (methodOf(f.to) ? methodOf(f.to).currency : "SAR");
    f.vals = { amt: v ? String(v.amount) : a.amount || "", date: v ? v.date : a.date || todayStr() };
  } else if (mode === "move") {
    const v = a.id ? S.moves.find((x) => x.id === a.id) : null;
    if (a.id && !v) { S.form = null; return; }
    const ends = moveEnds(), has = (id) => ends.some((x) => x.id === id), lastFrom = ls.get("moveFrom", null), lastTo = ls.get("moveTo", null);
    f.rec = v || null;
    f.from = v ? v.from : a.from && has(a.from) ? a.from : has(lastFrom) ? lastFrom : ends[0] ? ends[0].id : "";
    f.to = v ? v.to : a.to && has(a.to) && a.to !== f.from ? a.to : has(lastTo) && lastTo !== f.from ? lastTo : (ends.find((x) => x.kind === "debit" && x.id !== f.from) || { id: "" }).id;
    f.vals = { sent: v ? String(v.amount) : a.amount || "", got: v && (v.got !== v.amount || v.gotCurrency !== v.currency) ? String(v.got) : "", tdate: v ? v.date : a.date || todayStr(), note: v ? v.note || "" : "" };
  } else if (mode === "pay") {
    const o = owner(a.owner), ends = moveEnds(), last = ls.get("payFrom:" + a.owner, null);
    f.from = ends.some((x) => x.id === last) ? last : (ends.find((x) => x.kind === "debit" && o && x.currency === o.currency) || { id: "" }).id;
  }
  paintForm();
  openSheet("form");
  if (mode === "acct" && a.terms) requestAnimationFrame(() => { const el = $("afTerms"); if (el) el.scrollIntoView({ block: "center" }); });
}
// Keeps what was typed when the form is redrawn (for example after picking another kind).
function keepVals() {
  const f = S.form;
  for (const [k, id] of [["name", "afName"], ["bal", "afBal"], ["orig", "afOrig"], ["base", "afBase"], ["high", "afHigh"], ["cap", "afCap"], ["rate", "afRate"], ["tax", "afTax"], ["pay", "afPay"], ["day", "afDay"], ["end", "afEnd"], ["st", "afSt"], ["amt", "wfAmt"], ["date", "wfDate"], ["sent", "tfAmt"], ["got", "tfGot"], ["tdate", "tfDate"], ["note", "tfNote"]]) { const el = $(id); if (el && f.vals) f.vals[k] = el.value; }
}
function paintForm() {
  const f = S.form, body = $("formBody"), title = $("formTitle"), today = todayStr();
  const err = h("p", { class: "err", id: "fErr", role: "alert" });
  body.oninput = () => formErr("");   // a message about a field goes as soon as something is typed
  if (f.mode === "acct") {
    const edit = !!f.rec, kind = f.kind, loan = kind === "loan", cur = f.cur || (loan ? "EUR" : "SAR"), color = f.color || C.DEFAULT_COLOR[kind], v = f.vals, unit = cur === "EUR" ? "euros" : "riyals", turned = edit && kind === "credit" && f.rec.kind !== "credit";
    title.textContent = edit ? (loan ? "Edit loan" : kind === "cash" ? "Edit cash" : kind === "debit" ? "Edit account" : "Edit card") : "Add to wallet";
    const seg = (items, value, set, label) => h("div", { class: "seg", role: "group", "aria-label": label }, items.map(([val, text]) => h("button", { type: "button", "aria-pressed": String(value === val), "data-v": val, onclick: () => { keepVals(); set(val); paintForm(); } }, text)));
    const used = edit && !loan ? S.txs.filter((t) => t.method === f.rec.id && t.cbFix == null).length : 0;
    fill(body,
      edit ? (f.free && !loan ? h("div", { class: "f" }, h("span", {}, "What is it?"), seg([["credit", "Credit"], ["debit", "Bank"], ["cash", "Cash"]], kind, (x) => { f.kind = x; }, "Kind")) : null)
        : h("div", { class: "f" }, h("span", {}, "What is it?"), seg([["credit", "Credit"], ["debit", "Bank"], ["cash", "Cash"], ["loan", "Loan"]], kind, (x) => { f.kind = x; f.color = null; f.cur = null; }, "Kind")),
      field("Name", h("input", { id: "afName", class: "inp", type: "text", maxLength: 30, autocomplete: "off", value: v.name, placeholder: loan ? "Personal loan" : kind === "cash" ? "Cash" : kind === "credit" ? "Credit card" : "Bank account" })),
      h("div", { class: "f" }, h("span", {}, "Colour"), h("div", { class: "swatches", role: "group", "aria-label": "Colour" }, C.CARD_COLORS.map((c) => h("button", { type: "button", class: cgrad(c), "aria-pressed": String(color === c), "aria-label": c, onclick: () => { keepVals(); f.color = c; paintForm(); } })))),
      f.free ? h("div", { class: "f" }, h("span", {}, "Currency"), seg([["SAR", "Riyals"], ["EUR", "Euros"]], cur, (x) => { f.cur = x; }, "Currency"))
        : h("p", { class: "cap", id: "afFixed" }, "In " + unit + ". " + (loan ? "The currency" : "What it is and its currency") + " can't change once there are movements."),
      (!edit || turned) && kind === "credit" ? field("Owed on it today, in " + unit, numInput("afBal", v.bal), "From your banking app. Leave empty if it is paid off. Spending on the card adds to this; paying it takes it down.") : null,
      !edit && loan ? field("Balance today, in " + unit, numInput("afBal", v.bal), "What you still owe, from your latest statement.") : null,
      !edit && kind === "cash" ? field("Cash on hand today, in " + unit + " (optional)", numInput("afBal", v.bal), "What you have on you. Cash payments then come off it and withdrawals add to it. You can edit it at any time.") : null,
      !edit && kind === "debit" ? field("Balance today, in " + unit + " (optional)", numInput("afBal", v.bal), "From your banking app. What you pay from this account, withdraw or transfer then comes off it. You can correct it at any time.") : null,
      loan ? field("Original amount (optional)", numInput("afOrig", v.orig), "If part is already paid, enter what you started with so the progress counts it.") : null,
      (loan || kind === "credit") && !f.tmOpen ? h("button", { class: "btn wide", type: "button", id: "afTm", onclick: () => { keepVals(); f.tmOpen = true; paintForm(); } }, icon("flag"), loan ? "Add interest and instalment" : "Add interest, if paid off over time") : null,
      (loan || kind === "credit") && f.tmOpen ? h("div", { class: "cbedit", id: "afTerms" }, h("span", { class: "lab", style: "font-weight:600" }, "Interest and instalment"),
        h("div", { class: "two", style: "grid-template-columns:1fr 1fr" }, field("Yearly rate, %", numInput("afRate", v.rate, "9.5")), field("Tax on interest, %", numInput("afTax", v.tax, "0"))),
        h("div", { class: "two", style: "grid-template-columns:1fr 1fr" }, field("Each month, in " + unit, numInput("afPay", v.pay)), field("On day", numInput("afDay", v.day, "1"))),
        field("Last payment (optional)", h("input", { id: "afEnd", class: "inp", type: "date", value: v.end })),
        field("Interest added on day (optional)", numInput("afSt", v.st, "The payment day"), "Only if the bank adds the month's interest to the balance earlier, with a statement."),
        h("div", { class: "f" }, h("span", {}, "Interest counted"), seg([["m", "By months"], ["d", "By days"]], v.days ? "d" : "m", (x) => { v.days = x === "d"; }, "Interest counted")),
        h("p", { class: "cap" }, "As on the bank's statement; in Portugal the rate is the TAN, and the tax on interest is 4%. Without the monthly amount, it is worked out from the last payment. Months or days change the interest by about 1%.")) : null,
      (kind === "credit" || kind === "debit") && !f.cbOpen ? h("button", { class: "btn wide", type: "button", id: "afCb", onclick: () => { keepVals(); f.cbOpen = true; paintForm(); } }, icon("swap"), "Add cashback") : null,
      (kind === "credit" || kind === "debit") && f.cbOpen ? h("div", { class: "cbedit" }, h("span", { class: "lab", style: "font-weight:600" }, "Cashback"),
        h("div", { class: "two", style: "grid-template-columns:1fr 1fr" }, field("Usual rate, %", numInput("afBase", v.base, "2.5")), field("Higher rate, %", numInput("afHigh", v.high, "5"))),
        h("div", { class: "f" }, h("span", {}, "Types that earn the higher rate"), h("div", { class: "pick", id: "afTypes" }, S.types.filter((t) => !t.hidden || f.types.has(t.id)).map((t) => h("button", { class: "chip", type: "button", "aria-pressed": String(f.types.has(t.id)), onclick: (e) => { if (f.types.has(t.id)) f.types.delete(t.id); else f.types.add(t.id); e.currentTarget.setAttribute("aria-pressed", String(f.types.has(t.id))); } }, t.name)))),
        field("Monthly cap (optional)", numInput("afCap", v.cap, "No cap"), "The most the card pays back in a month, if it has a limit."),
        used ? h("button", { class: "btn small", type: "button", id: "afRedo", "aria-pressed": String(f.redo), onclick: (e) => { f.redo = !f.redo; e.currentTarget.setAttribute("aria-pressed", String(f.redo)); e.currentTarget.lastChild.textContent = f.redo ? "Will also update " + used + (used === 1 ? " saved expense" : " saved expenses") : "Also update " + used + (used === 1 ? " saved expense" : " saved expenses"); } }, icon("swap"), "Also update " + used + (used === 1 ? " saved expense" : " saved expenses")) : null,
        h("p", { class: "cap" }, "Each expense keeps the rate it was saved with. You can change the cashback of any single expense later.")) : null,
      err, h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: saveAcct }, edit ? "Save changes" : "Add"),
      edit ? confirmBtn(loan ? "Remove this loan and its history" : "Remove this " + (kind === "cash" ? "payment method" : kind === "debit" ? "account" : "card"), () => removeAcct(f.rec.id, loan)) : null);
  } else if (f.mode === "pay" || f.mode === "bal") {
    const o = owner(f.arg.owner), pay = f.mode === "pay";
    if (!o) return closeSheet();
    const unit = o.currency === "EUR" ? "euros" : "riyals", held = o.held ? heldOf(methodOf(o.id)) : null;
    title.textContent = pay ? (o.card ? "Pay " + o.name : "Log a payment") : o.cash ? "Cash on hand" : o.held ? "Balance" : "Update balance";
    // one choice among chips, changed in place so that what is typed stays
    const choose = (items, id, label) => h("div", { class: "pick", id, role: "group", "aria-label": label }, items.map((x) => h("button", { class: "chip", type: "button", "aria-pressed": String(f.from === x.id), "data-v": x.id,
      onclick: (e) => { f.from = x.id; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); } }, x.id ? h("i", { class: "mdot", style: mcolor(x) }) : null, x.name)));
    fill(body,
      pay ? field("Amount paid, in " + unit, numInput("dfAmt")) : null,
      pay && moveEnds().length ? h("div", { class: "f" }, h("span", {}, "Paid from"), choose(moveEnds().concat([{ id: "", name: "Somewhere else" }]), "dfFrom", "Paid from")) : null,
      o.held ? field((o.cash ? "Cash you have now, in " : "Balance now, in ") + unit, numInput("dfAfter", null, held ? String(Math.max(0, held.tl.balance)) : "0"),
        held ? "The records say " + C.fmt(held.tl.balance, o.currency) + (o.cash ? ". Type what you really have; the difference is kept in the history." : ". Type what your banking app shows; the difference is kept in the history.")
          : o.cash ? "Count what you have on you. From now on, cash payments come off it and withdrawals add to it." : "From your banking app. From now on, what you pay from this account, withdraw or transfer comes off it.") : null,
      field("Date", h("input", { id: "dfDate", class: "inp", type: "date", max: today, value: today })),
      o.held ? null : pay ? field(o.card ? "Owed after this payment (optional)" : "Balance after this payment (optional)", numInput("dfAfter"), payInterest(o.id, today) ? h("span", { id: "dfHow" }) : o.card ? "From your banking app. Without it, the whole payment comes off what is owed." : "From your statement. With it, FinTrack works out interest and fees. Without it, the whole payment comes off the balance.")
          : field(o.card ? "Owed on your banking app" : "Balance on your statement", numInput("dfAfter"), o.card ? "Use this whenever the app shows a different amount, for example after cashback or a refund." : "Use this when the bank shows a new balance, for example after interest."),
      err, h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: pay ? savePay : saveBal }, pay ? "Save payment" : o.cash ? "Save amount" : "Save balance"));
    if (pay && $("dfHow")) {   // the rate is known: say how much of the payment is interest, as it is typed
      const how = () => {
        const x = payInterest(o.id, $("dfDate").value), amt = C.parseNum($("dfAmt").value, true), left = x && amt > 0 ? Math.max(0, C.round2(x.before + x.add - amt)) : null;
        $("dfHow").textContent = !x ? "" : (x.add > 0.004 ? "Left empty, about " + C.fmt(x.add, o.currency) + " of it counts as interest and tax" : "Left empty, all of it comes off the balance: its interest is already in it") + (left == null ? "." : ". It leaves " + C.fmt(left, o.currency) + ".");
        $("dfAfter").placeholder = left == null ? "0" : plainNum(left);
      };
      for (const id of ["dfAmt", "dfDate"]) $(id).addEventListener("input", how);
      how();
    }
  } else if (f.mode === "bals") {
    title.textContent = "Update balances";
    const row = (a) => { const now = a.tl ? Math.max(0, a.tl.balance) : null; return h("label", { class: "brow" }, h("i", { class: "dot", style: mcolor(a) }), h("span", { class: "nm" }, a.name, h("small", {}, now == null ? "Not set yet" : "Now " + C.fmt(now, a.currency))),
      h("span", { class: "money" }, h("span", { class: "cur1" }, a.currency === "EUR" ? "\u20ac" : "SR"), h("input", { class: "inp", type: "text", inputMode: "decimal", autocomplete: "off", "data-id": a.id, "aria-label": a.name + ", in " + (a.currency === "EUR" ? "euros" : "riyals"), placeholder: now == null ? "0" : plainNum(now) }))); };
    const part = (label, list) => (list.length ? h("div", { class: "f" }, h("span", {}, label), h("div", { class: "bals" }, list.map(row))) : null), all = accounts(), owes = (a) => a.kind === "loan" || a.kind === "credit";
    fill(body, h("p", { class: "cap" }, "Type what each bank shows. Leave empty what has not changed."), part("What you have", all.filter((a) => !owes(a))), part("What you owe", all.filter(owes)),
      field("Date", h("input", { id: "dfDate", class: "inp", type: "date", max: today, value: today })), err, h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: saveBals }, "Save balances"));
  } else if (f.mode === "entry") {
    const o = owner(f.arg.owner), e = S.entries.find((x) => x.id === f.arg.id);
    if (!o || !e) return closeSheet();
    const pay = e.kind === "payment", src = pay && e.from ? methodOf(e.from) : null;
    title.textContent = pay ? "Payment" : o.cash ? "Amount set" : o.held ? "Balance set" : "Balance update";
    const dl = h("dl", { class: "dl" }, h("dt", {}, "Date"), h("dd", {}, C.dateLong(e.date)), h("dt", {}, o.card ? "Card" : o.cash ? "Wallet" : o.held ? "Account" : "Loan"), h("dd", {}, o.name));
    if (pay) dl.append(h("dt", {}, "Amount paid"), h("dd", {}, C.fmt(e.amount, o.currency)));
    if (pay && e.from) dl.append(h("dt", {}, "Paid from"), h("dd", {}, src ? src.name : "A removed account"));
    if (e.add) dl.append(h("dt", {}, "Interest and tax in it, worked out"), h("dd", {}, C.fmt(e.add, o.currency)));
    if (e.balanceAfter != null) dl.append(h("dt", {}, pay ? "Balance after" : o.cash ? "Cash on hand" : "Balance"), h("dd", {}, C.fmt(e.balanceAfter, o.currency)));
    fill(body, dl, o.held ? h("p", { class: "cap" }, o.cash ? "To correct it, delete this entry or set a new amount." : "To correct it, delete this entry or set a new balance.") : null, err, confirmBtn("Delete this entry", async () => { await store.del("debtlog/" + e.id); closeSheet(); toast("Entry deleted"); }));
  } else if (f.mode === "draw") {
    const edit = !!f.rec, v = f.vals, banks = S.methods.filter((x) => x.kind === "debit"), wallets = S.methods.filter((x) => x.kind === "cash"), src = methodOf(f.from);
    title.textContent = edit ? "Withdrawal" : "Withdraw cash";
    const pick = (items, value, set, label, id) => h("div", { class: "pick", id, role: "group", "aria-label": label }, items.map((x) => h("button", { class: "chip", type: "button", "aria-pressed": String(value === x.id), "data-v": x.id, onclick: () => { keepVals(); set(x.id); paintForm(); } }, x.id && x.color ? h("i", { class: "mdot", style: mcolor(x) }) : null, x.name)));
    // cash comes out of a bank account; an older record can still name something else, which stays selectable for that record only
    const extra = edit && f.from && !banks.some((x) => x.id === f.from) ? [src || { id: f.from, name: "A removed account" }] : [];
    fill(body,
      field("Amount, in " + (f.cur === "EUR" ? "euros" : "riyals"), numInput("wfAmt", v.amt)),
      h("div", { class: "f" }, h("span", {}, "Taken from"), pick(banks.concat(extra, [{ id: "", name: "Somewhere else" }]), f.from, (x) => { f.from = x; }, "Taken from", "wfFrom")),
      wallets.length > 1 || (wallets.length === 1 && f.to !== wallets[0].id) ? h("div", { class: "f" }, h("span", {}, "Into"), pick(wallets, f.to, (x) => { f.to = x; if (!f.rec && !f.arg.cur) f.cur = methodOf(x).currency; }, "Into", "wfTo")) : null,
      field("Date", h("input", { id: "wfDate", class: "inp", type: "date", max: today, value: v.date })),
      h("p", { class: "cap", id: "wfNote" }, src && src.kind === "credit" ? "Not an expense. It adds to your cash on hand, and to what you owe on " + src.name + "." : src ? "Not an expense. It comes off " + src.name + " and adds to your cash on hand; what you then pay in cash is the expense." : "Not an expense. It adds to your cash on hand; what you then pay in cash is the expense."),
      err, h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: saveDraw }, edit ? "Save changes" : "Save withdrawal"),
      edit ? confirmBtn("Delete this withdrawal", async () => { await store.del("moves/" + f.rec.id); closeSheet(); toast("Withdrawal deleted"); }) : null);
  } else if (f.mode === "move") {
    const edit = !!f.rec, v = f.vals, ends = moveEnds(), src = methodOf(f.from), dst = methodOf(f.to);
    title.textContent = edit ? "Transfer" : "New transfer";
    const gone = (id) => (id && !methodOf(id) ? [{ id, name: "A removed account" }] : []);
    const pick = (items, value, set, label, id) => h("div", { class: "pick", id, role: "group", "aria-label": label }, items.map((x) => h("button", { class: "chip", type: "button", "aria-pressed": String(value === x.id), "data-v": x.id, onclick: () => { keepVals(); set(x.id); paintForm(); } }, x.id && x.color ? h("i", { class: "mdot", style: mcolor(x) }) : null, x.name)));
    const outside = [{ id: "", name: "Somewhere else" }];
    // the currency on each side: an account's own; with one end outside, the other end's
    const cOut = src ? src.currency : edit ? f.rec.currency : dst ? dst.currency : "SAR", cIn = dst ? dst.currency : edit ? f.rec.gotCurrency : cOut;
    const unit = (c) => (c === "EUR" ? "euros" : "riyals"), both = !!f.from && !!f.to, cross = both && cOut !== cIn;
    fill(body,
      h("div", { class: "f" }, h("span", {}, "From"), pick(ends.concat(gone(f.from), outside), f.from, (x) => { if (x === f.to) f.to = f.from; f.from = x; }, "From", "tfFrom")),
      h("div", { class: "f" }, h("span", {}, "To"), pick(ends.concat(gone(f.to), outside), f.to, (x) => { if (x === f.from) f.from = f.to; f.to = x; }, "To", "tfTo")),
      field(both ? "Amount sent, in " + unit(cOut) : "Amount, in " + unit(f.from ? cOut : cIn), numInput("tfAmt", v.sent)),
      both ? field(cross ? "Amount that arrived, in " + unit(cIn) : "Amount that arrived (optional)", numInput("tfGot", v.got, cross ? "0" : "The same"), cross ? null : "Fill it in only if less arrived, for example after a fee.") : null,
      both ? h("p", { class: "cap", id: "tfCost", role: "status" }) : null,
      field("Date", h("input", { id: "tfDate", class: "inp", type: "date", max: today, value: v.tdate })),
      field("Note (optional)", h("input", { id: "tfNote", class: "inp", type: "text", maxLength: 60, autocomplete: "off", value: v.note, placeholder: f.to ? "What it was for" : "Where it went" })),
      h("p", { class: "cap", id: "tfHelp" }, "Not an expense. It moves money between your accounts" + (both ? "." : f.from ? ", or out to somewhere FinTrack does not follow." : ", or in from somewhere FinTrack does not follow.")),
      err, h("button", { class: "btn primary wide", id: "fSave", type: "button", onclick: saveMove }, edit ? "Save changes" : "Save transfer"),
      edit ? confirmBtn("Delete this transfer", async () => { await store.del("moves/" + f.rec.id); closeSheet(); toast("Transfer deleted"); }) : null);
    // what the transfer cost, as the amounts are typed
    const costLine = () => {
      const el = $("tfCost"); if (!el) return;
      const sent = C.parseNum($("tfAmt").value, true), got = C.parseNum($("tfGot").value, true);
      if (!(sent > 0) || !(got > 0)) { el.textContent = cross ? "Enter both amounts to see what the transfer cost." : ""; return; }
      const c = C.moveCost({ kind: "transfer", from: "a", to: "b", amount: sent, currency: cOut, got, gotCurrency: cIn, rate: (edit && f.rec.rate) || S.rate }, S.rate);
      if (!c) { el.textContent = "Set the euro rate in Settings to see what a transfer costs."; return; }
      const per = c.per ? (cOut === "SAR" ? "You paid " : "You got ") + c.per.toFixed(3) + " riyals per euro; the saved rate is " + ((edit && f.rec.rate) || S.rate) + ". " : "";
      el.textContent = per + (c.cost > 0.004 ? "Cost: " + C.fmt(c.cost, c.currency) + " (" + (c.pct * 100).toFixed(2) + "%)." : c.cost > -0.004 ? "No cost." : c.per ? C.fmt(-c.cost, c.currency) + " better than the saved rate." : "More arrived than was sent. Check the two amounts.");
    };
    for (const id of ["tfAmt", "tfGot"]) { const el = $(id); if (el) el.addEventListener("input", costLine); }
    costLine();
  }
}
function saveMove() {
  keepVals();
  const f = S.form, v = f.vals, src = methodOf(f.from), dst = methodOf(f.to), edit = !!f.rec;
  if (!f.from && !f.to) return formErr("Pick at least one of your accounts.");
  if (f.from === f.to) return formErr("Pick two different accounts.");
  const cOut = src ? src.currency : edit ? f.rec.currency : dst ? dst.currency : "SAR", cIn = dst ? dst.currency : edit ? f.rec.gotCurrency : cOut;
  const both = !!f.from && !!f.to, sent = C.parseNum(v.sent, true), typed = String(v.got || "").trim() !== "", got = typed ? C.parseNum(v.got, true) : null;
  if (!(sent > 0)) return formErr(both ? "Enter how much was sent." : "Enter the amount.");
  if (both && cOut !== cIn && !(got > 0)) return formErr("Enter how much arrived, in " + (cIn === "EUR" ? "euros" : "riyals") + ".");
  if (both && typed && !(got > 0)) return formErr("Check the amount that arrived, or leave it empty.");
  if (both && cOut === cIn && got > sent) return formErr("More arrived than was sent. Check the two amounts.");
  if (!C.isYmd(v.tdate)) return formErr("Pick the date.");
  if (ahead(v.tdate, edit && f.rec.date)) return formErr(AHEAD);
  // with one end outside there is a single amount, in the currency of the account that is yours
  const cur = both ? cOut : f.from ? cOut : cIn;
  const data = { kind: "transfer", from: f.from || "", to: f.to || "", amount: C.round2(sent), currency: cur, got: C.round2(both && got > 0 ? got : sent), gotCurrency: both ? cIn : cur,
    rate: (edit && f.rec.rate) || S.rate || null, date: v.tdate, note: String(v.note || "").trim().slice(0, 60), createdAt: edit ? f.rec.createdAt : Date.now() };
  if (!edit) { ls.set("moveFrom", f.from || ""); ls.set("moveTo", f.to || ""); }
  const what = C.fmt(data.amount, cur);
  submit(() => store.set("moves/" + (edit ? f.rec.id : store.id()), data), edit ? "Saved changes" : both ? "Moved " + what + " from " + (src ? src.name : "an account") + " to " + (dst ? dst.name : "an account") : f.from ? "Moved " + what + " out of " + (src ? src.name : "an account") : "Added " + what + " to " + (dst ? dst.name : "an account"));
}
function saveDraw() {
  keepVals();
  const f = S.form, amt = C.parseNum(f.vals.amt, true), date = f.vals.date, src = methodOf(f.from);
  if (!(amt > 0)) return formErr("Enter how much cash you took out.");
  if (!C.isYmd(date)) return formErr("Pick the date.");
  if (ahead(date, f.rec && f.rec.date)) return formErr(AHEAD);
  // The wallet can be gone when a credit card still owes an old withdrawal; then only the card side is left to edit.
  if (!methodOf(f.to) && S.methods.some((x) => x.kind === "cash")) return formErr("Pick where the cash went.");
  const data = { kind: "withdrawal", from: f.from || "", to: f.to, amount: C.round2(amt), currency: f.cur, rate: (f.rec && f.rec.rate) || S.rate || null, date, createdAt: f.rec ? f.rec.createdAt : Date.now() };
  if (!f.rec && f.from) ls.set("drawFrom", f.from);
  submit(() => store.set("moves/" + (f.rec ? f.rec.id : store.id()), data), f.rec ? "Saved changes" : "Withdrew " + C.fmt(data.amount, f.cur) + (src ? " from " + src.name : ""));
}
// The interest and instalment typed in the form: { terms }, null when all of it is empty, or { err } with what to correct.
function readTerms(v, was) {
  const s = (x) => String(x == null ? "" : x).trim(), rate = s(v.rate), tax = s(v.tax), pay = s(v.pay), day = s(v.day), end = s(v.end), st = s(v.st), e = Number(st), aDay = (n) => Number.isInteger(n) && n >= 1 && n <= 31;
  if (!rate && !tax && !pay && !end) return { terms: null };
  const r = rate ? C.parseNum(rate, false) : NaN, x = tax ? C.parseNum(tax, false) : 0, p = pay ? C.parseNum(pay, true) : null, d = Number(day);
  if (!(r >= 0 && r <= 100)) return { err: "Enter the yearly rate as a percentage, for example 9.5." };
  if (!(x >= 0 && x <= 100)) return { err: "The tax on the interest is a percentage, for example 4." };
  if (pay && !(p > 0)) return { err: "Check the monthly amount." };
  if (!pay && !C.isYmd(end)) return { err: "Enter the monthly amount, or the date of the last payment." };
  if ((day && !aDay(d)) || (st && !aDay(e))) return { err: "A day is a number from 1 to 31." };
  if (end && end <= todayStr() && end !== (was && was.end)) return { err: "The last payment is a date still to come." };
  return { terms: { rate: r, tax: x, pay: p == null ? null : C.round2(p), day: day ? d : end ? +end.slice(8, 10) : 1, end: end || null, days: !!v.days, st: st && e !== d ? e : null } };
}
function saveAcct() {
  keepVals();
  const f = S.form, v = f.vals, kind = f.kind, loan = kind === "loan", edit = !!f.rec, today = todayStr();
  const cur = f.cur || (loan ? "EUR" : "SAR"), color = f.color || C.DEFAULT_COLOR[kind];
  const name = String(v.name).trim().slice(0, 30) || (loan ? "Loan" : KIND_NAME[kind]);
  const num = (s) => (String(s).trim() ? C.parseNum(s, true) : null);
  const cb = {};
  if (kind === "credit" || kind === "debit") {
    const base = String(v.base).trim() ? C.parseNum(v.base, false) : 0, high = String(v.high).trim() ? C.parseNum(v.high, false) : 0, cap = num(v.cap);
    if (!(base >= 0 && base <= 100) || !(high >= 0 && high <= 100)) return formErr("Cashback rates are percentages, for example 2.5.");
    if (cap != null && !(cap > 0)) return formErr("Check the monthly cap, or leave it empty.");
    Object.assign(cb, { cbBase: base, cbHigh: high, cbTypes: high > 0 ? [...f.types] : [], cbCap: cap });
  }
  const tm = (loan || kind === "credit") && f.tmOpen ? readTerms(v, f.rec && f.rec.terms) : null;
  if (tm && tm.err) return formErr(tm.err);
  const withTerms = (doc) => { if (tm) { if (tm.terms) doc.terms = tm.terms; else delete doc.terms; } return doc; };
  if (edit) {
    const id = f.rec.id;
    if (loan) {
      const orig = num(v.orig), start = f.rec.startBalance;
      if (orig != null && !(orig >= start)) return formErr("The original amount can't be smaller than the balance it was added with, " + C.fmt(start, f.rec.currency) + ".");
      return submit(() => store.set("debts/" + id, withTerms({ ...store.get("debts/" + id), name, color, original: C.round2(orig == null ? start : orig), ...(f.free ? { currency: cur } : {}) })), "Saved changes");
    }
    const owes = f.free && kind === "credit" && f.rec.kind !== "credit" ? num(v.bal) : null;   // it becomes a credit card: what is owed on it
    if (owes != null && !(owes >= 0)) return formErr("Check the amount owed today, or leave it empty.");
    return submit(async () => {
      const next = { ...store.get("methods/" + id), name, color, ...cb };
      if (f.free) {
        if (kind !== f.rec.kind) { next.kind = kind; next.startBalance = C.round2(owes || 0); next.startDate = today; if (kind === "cash") for (const k of ["cbBase", "cbHigh", "cbTypes", "cbCap"]) delete next[k]; }
        next.currency = cur;
      }
      withTerms(next);
      if (kind !== "credit") delete next.terms;
      const changes = [["methods/" + id, next]];
      if (f.redo) {
        const m = C.cleanMethod(id, changes[0][1]);
        for (const t of S.txs) if (t.method === id && t.cbFix == null) { const rate = C.cbDefault(m, norm(t.type)); if (rate !== t.cb) changes.push([txPath(t), { ...stripTx(t), method: id, cb: rate }]); }
      }
      await store.batch(changes);
    }, "Saved changes");
  }
  const id = store.id(), now = Date.now();
  if (loan) {
    const bal = num(v.bal), orig = num(v.orig) == null ? bal : num(v.orig);
    if (!(bal > 0)) return formErr("Enter what you owe today.");
    if (!(orig >= bal)) return formErr("The original amount can't be smaller than today's balance.");
    return submit(() => store.set("debts/" + id, withTerms({ name, currency: cur, color, original: C.round2(orig), startBalance: C.round2(bal), startDate: today, createdAt: now })), "Loan added");
  }
  const owed = kind === "credit" ? num(v.bal) : null, hand = kind === "cash" || kind === "debit" ? num(v.bal) : null;   // `hand`: what a wallet or account holds today
  if (owed != null && !(owed >= 0)) return formErr("Check the amount owed today, or leave it empty.");
  if (hand != null && !(hand >= 0)) return formErr(kind === "cash" ? "Check the cash on hand, or leave it empty." : "Check the balance, or leave it empty.");
  const back = S.form.arg.fromAdd;
  if (kind === "credit") ls.set("method", id);   // a new credit card becomes the one offered first
  const docs = [["methods/" + id, withTerms({ kind, name, color, currency: cur, ...cb, startBalance: C.round2(owed || 0), startDate: today, createdAt: now })]];
  if (hand != null) docs.push(["debtlog/" + store.id(), { debtId: id, kind: "balance", amount: 0, date: today, balanceAfter: C.round2(hand), createdAt: now + 1 }]);
  const done = kind === "cash" ? "Added" : kind === "debit" ? "Account added" : "Card added";
  submit(() => store.batch(docs), done, back ? () => { if (S.draft) { S.draft.method = id; S.draft.force = undefined; openAdd(null, true); toast(done); } else closeSheet(); } : null);
}
async function removeAcct(id, loan) {
  const o = owner(id), changes = [[(loan ? "debts/" : "methods/") + id, undefined]];
  for (const e of S.entries) if (e.debtId === id) {
    changes.push(["debtlog/" + e.id, undefined]);
    // A payment that came out of one of your accounts stays on that account, as money moved out, so its balance does not jump.
    if (e.kind === "payment" && e.from && methodOf(e.from) && o) changes.push(["moves/" + store.id(), { kind: "transfer", from: e.from, to: "", amount: e.amount, currency: o.currency, got: e.amount, gotCurrency: o.currency,
      rate: e.rate || S.rate || null, date: e.date, note: (o.name + " (removed)").slice(0, 60), createdAt: e.createdAt }]);
  }
  // A withdrawal or transfer goes with it only when nothing else depends on it: its other end is outside FinTrack, or gone too.
  for (const v of S.moves) if (v.from === id || v.to === id) { const other = v.from === id ? v.to : v.from; if (!other || !methodOf(other)) changes.push(["moves/" + v.id, undefined]); }
  await points.add("remove", "Before removing " + (o ? o.name : "an account"));
  await store.batch(changes);
  W.sel = null;
  closeSheet(); toast(loan ? "Loan removed" : "Removed");
}
// The interest that a payment of that day carries, for a loan or card whose rate is known; null for any other.
function payInterest(id, date) {
  const debt = S.debts.find((x) => x.id === id), m = debt ? null : methodOf(id), t = (debt || m || {}).terms;
  if (!t || !C.isYmd(date)) return null;
  const points = (debt ? C.timeline(debt, S.entries) : cardTimeline(m).tl).points.filter((p, i) => i === 0 || p.date <= date), before = points[points.length - 1].balance;
  return { before, add: C.round2(C.interestFor(before, t, C.interestFrom(points, t), date)) };
}
function savePay() {
  const f = S.form, o = owner(f.arg.owner), amt = C.parseNum($("dfAmt").value, true), date = $("dfDate").value, raw = $("dfAfter").value.trim(), after = raw ? C.parseNum(raw, true) : null;
  if (!o) return closeSheet();
  if (!(amt > 0)) return formErr("Enter the amount you paid.");
  if (!C.isYmd(date)) return formErr("Pick the payment date.");
  if (ahead(date)) return formErr(AHEAD);
  if (raw && !(after >= 0)) return formErr("Check the balance after the payment.");
  const data = { debtId: o.id, kind: "payment", amount: C.round2(amt), date, balanceAfter: after == null ? null : C.round2(after), createdAt: Date.now() };
  const within = after == null ? payInterest(o.id, date) : null;
  if (within && within.add > 0) data.add = within.add;
  const from = f.from && methodOf(f.from) ? f.from : "";
  if (from) { data.from = from; if (S.rate) data.rate = S.rate; }   // the account it came out of, which goes down by it
  ls.set("payFrom:" + o.id, from);
  submit(() => store.set("debtlog/" + store.id(), data), from ? "Paid " + C.fmt(data.amount, o.currency) + " from " + methodOf(from).name : "Payment saved");
}
function saveBals() {
  const date = $("dfDate").value, docs = [], now = Date.now();
  for (const el of $("formBody").querySelectorAll("input[data-id]")) {
    if (!el.value.trim()) continue;
    const v = C.parseNum(el.value, true), o = owner(el.dataset.id);
    if (!(v >= 0)) { el.focus(); return formErr("Check the amount for " + (o ? o.name : "this account") + "."); }
    if (o) docs.push(["debtlog/" + store.id(), { debtId: o.id, kind: "balance", amount: 0, date, balanceAfter: C.round2(v), createdAt: now + docs.length }]);
  }
  if (!docs.length) return formErr("Type at least one balance.");
  if (!C.isYmd(date)) return formErr("Pick the date.");
  if (ahead(date)) return formErr(AHEAD);
  submit(() => store.batch(docs), "", () => { closeSheet(); toast(docs.length + (docs.length === 1 ? " balance saved" : " balances saved"), async () => { try { await store.batch(docs.map(([p]) => [p, undefined])); } catch (e) { saveFailed(e); } }); });
}
function saveBal() {
  const o = owner(S.form.arg.owner), date = $("dfDate").value, after = C.parseNum($("dfAfter").value, true);
  if (!o) return closeSheet();
  if (!(after >= 0)) return formErr(o.card ? "Enter what the app shows as owed." : o.cash ? "Enter how much cash you have." : o.held ? "Enter the balance your banking app shows." : "Enter the balance on your statement.");
  if (!C.isYmd(date)) return formErr("Pick the date.");
  if (ahead(date)) return formErr(AHEAD);
  submit(() => store.set("debtlog/" + store.id(), { debtId: o.id, kind: "balance", amount: 0, date, balanceAfter: C.round2(after), createdAt: Date.now() }), o.cash ? "Cash on hand saved" : "Balance saved");
}

// ---------- settings ----------
function openSettings() {
  S.typeEdit = S.types.map((t) => ({ ...t })); S.iconFor = null;
  $("rateIn").value = S.rate ? String(S.rate) : "";
  $("rateErr").textContent = ""; $("typeErr").textContent = ""; $("newType").value = "";
  $("backupErr").textContent = ""; $("restoreBox").hidden = true; S.pendingRestore = null;
  paintSettings(); openSheet("set");
}
function paintSettings() {
  for (const b of $("dispSeg").children) b.setAttribute("aria-pressed", String(b.dataset.v === S.display));
  const lastBackup = ls.get("backupAt", null);
  $("backupBox").hidden = DEMO || S.dead;
  $("backupCap").textContent = (ghConf() ? "A file you keep yourself, apart from the copy on GitHub. " : "Your records are stored on this device only. ") + (C.isYmd(lastBackup) ? "Last backup file: " + C.dateLong(lastBackup) + "." : "No backup file yet.");
  ghPaint(true); paintPoints();
  $("verCap").textContent = "FinTrack " + VERSION + (DEMO ? ", preview with demo records." : ", running on its own.");
  paintRate();
  fill($("typeList"), S.typeEdit.map((t) => {
    const row = h("div", { class: "trow2" },
      h("button", { class: "badge", type: "button", "aria-label": "Change the icon of " + t.name, "aria-expanded": String(S.iconFor === t.id), onclick: () => { S.iconFor = S.iconFor === t.id ? null : t.id; paintSettings(); } }, icon(t.icon)),
      h("input", { class: "inp", id: "tn_" + t.id, type: "text", maxLength: 24, value: t.name, autocomplete: "off", "aria-label": "Type name", oninput: (e) => { t.name = e.target.value; } }),
      t.id === "other" ? h("span", { class: "cap" }, "Always on") : h("button", { class: "btn small", type: "button", "aria-pressed": String(!!t.hidden), onclick: () => { t.hidden = !t.hidden; paintSettings(); } }, t.hidden ? "Hidden" : "Shown"));
    if (S.iconFor === t.id) row.append(h("div", { class: "icons", role: "group", "aria-label": "Icon" }, TYPE_ICONS.map((name) => h("button", { type: "button", "aria-pressed": String(t.icon === name), "aria-label": name, onclick: () => { t.icon = name; S.iconFor = null; paintSettings(); } }, icon(name)))));
    return row;
  }));
}
async function saveRate() {
  const v = C.parseNum($("rateIn").value, false), err = $("rateErr");
  if (!(v > 0) || v > 100) { err.textContent = "Enter how many riyals one euro buys, for example 4.05."; return; }
  if (S.dead) { err.textContent = "This copy can't save."; return; }
  err.textContent = "";
  try { await store.set("meta/settings", { ...(store.get("meta/settings") || {}), rate: Math.round(v * 10000) / 10000, rateDate: todayStr(), rateFrom: "typed" }); toast("Euro rate saved"); paintSettings(); } catch (e) { saveFailed(e); }
}

// ---------- the euro rate, fetched by itself ----------
// The day's rate comes from Frankfurter (api.frankfurter.dev), a free service of central bank reference rates that needs no key
// and lets web pages read it. The riyal is pegged at 3.75 to the dollar, and the service uses that peg. FinTrack asks at start,
// when it comes back to the front and when the connection returns: not again once today's rate is saved, and at most once an
// hour after the service has answered. "Update now" asks at once. The request names only the two currencies.
const RATE_URL = "https://api.frankfurter.dev/v2/rate/EUR/SAR";
const Rate = { busy: false, at: 0 };
function rateUrl() {
  // A copy run on this computer asks only a local stand-in set by the tests; the real service is asked from the published address.
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
    const t = ls.get("rateApi", null);
    return typeof t === "string" && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(t) ? t + "/v2/rate/EUR/SAR" : null;
  }
  return RATE_URL;
}
const utcToday = () => new Date().toISOString().slice(0, 10);
async function rateFetch(url) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try {
    let r, j;
    try { r = await fetch(url, { signal: ctl.signal }); } catch { throw { code: "offline" }; }
    if (!r.ok) throw { code: "http", status: r.status };
    try { j = await r.json(); } catch (e) { throw { code: e && e.name === "SyntaxError" ? "bad" : "offline" }; }
    const got = C.cleanRate(j, utcToday());
    if (!got) throw { code: "bad" };
    return got;
  } finally { clearTimeout(timer); }
}
// force: asked for by hand. Answers { got, changed } once the service has answered, or null when there was no need to ask.
async function rateUpdate(force) {
  if (Rate.busy || S.dead || !store) return null;
  const url = rateUrl();
  if (!force) {
    if (!url || !C.rateDue(store.get("meta/settings"), utcToday())) return null;
    const last = DEMO ? Rate.at : Number(ls.get("rateAt", 0)) || 0, now = Date.now();
    if (now >= last && now - last < 36e5) return null;
  }
  if (!url) throw { code: "offline" };
  Rate.busy = true; paintRateBtn();
  try {
    let got;
    try { got = await rateFetch(url); }
    catch (e) { if (e.code !== "offline") { Rate.at = Date.now(); ls.set("rateAt", Rate.at); } throw e; }
    Rate.at = Date.now(); ls.set("rateAt", Rate.at);
    const saved = store.get("meta/settings") || {};
    if (!C.rateTakes(saved, got, force)) return { got, changed: false };
    await store.set("meta/settings", { ...saved, rate: got.rate, rateDate: got.date, rateFrom: "auto" });
    return { got, changed: true };
  } finally { Rate.busy = false; paintRateBtn(); }
}
function rateShown() {
  if (S.sheet !== "set") return;
  if (document.activeElement !== $("rateIn")) $("rateIn").value = S.rate ? String(S.rate) : "";
  paintRate();
}
function rateAuto() { rateUpdate(false).then((res) => { if (res && res.changed) rateShown(); }).catch(() => {}); }
async function rateNow() {
  if (Rate.busy) return;
  $("rateErr").textContent = "";
  let res;
  try { res = await rateUpdate(true); }
  catch (e) {
    if (e && e.code === "offline") toast("Couldn't reach the rate service. Check the connection and try again.");
    else if (e && e.code === "http") toast("The rate service didn't answer (" + e.status + "). Try again later.");
    else if (e && e.code === "bad") toast("The rate service sent no usable rate. The saved rate stays.");
    else saveFailed(e);
    return;
  }
  if (!res) return;
  rateShown();
  toast(res.changed ? "Euro rate updated: " + res.got.rate : "The euro rate is up to date: " + res.got.rate);
}
function paintRate() {
  const st = (store && store.get("meta/settings")) || {}, day = S.rateDate ? C.dateLong(S.rateDate) : "";
  const head = !S.rate ? "Not set yet. Riyals for one euro. It updates by itself when the app opens."
    : st.rateFrom === "auto" ? "Rate of " + day + " from Frankfurter (central bank rates). Riyals for one euro. It updates by itself when the app opens."
    : st.rateFrom === "typed" ? "Typed on " + day + ". Riyals for one euro. The next day's rate from Frankfurter replaces it."
    : (day ? "Set on " + day + ". " : "") + "Riyals for one euro. It updates by itself when the app opens.";
  $("rateCap").textContent = head + " Each expense keeps the rate of the day it was added.";
  paintRateBtn();
}
function paintRateBtn() { const b = $("rateNow"); if (!b) return; b.disabled = Rate.busy || S.dead; b.textContent = Rate.busy ? "Updating\u2026" : "Update now"; }
function addType() {
  const name = $("newType").value.trim(), err = $("typeErr");
  if (!name) { err.textContent = "Type a name first."; return; }
  if (S.typeEdit.length >= 24) { err.textContent = "24 types is the limit."; return; }
  err.textContent = "";
  S.typeEdit.splice(Math.max(0, S.typeEdit.length - 1), 0, { id: "t" + Date.now().toString(36), name: name.slice(0, 24), icon: "bag", hidden: false });
  $("newType").value = "";
  paintSettings();
}
async function saveTypes() {
  const err = $("typeErr");
  if (S.typeEdit.some((t) => !t.name.trim())) { err.textContent = "Every type needs a name."; return; }
  if (S.dead) { err.textContent = "This copy can't save."; return; }
  err.textContent = "";
  try { await store.set("meta/types", { list: S.typeEdit.map((t) => ({ id: t.id, name: t.name.trim().slice(0, 24), icon: t.icon, hidden: !!t.hidden })), updatedAt: Date.now() }); closeSheet(); toast("Types saved"); } catch (e) { saveFailed(e); }
}

// ---------- backup and restore ----------
async function backupNow() {
  if (DEMO || S.dead) return;
  const base = "FinTrack backup " + todayStr();
  const text = JSON.stringify({ app: "FinTrack", format: 1, exportedAt: new Date().toISOString(), docs: store.all() });
  // A phone hands the file to its share sheet (Save to Files). If it refuses a .json file there, a plain-text copy is the second try.
  let done = false;
  for (const [ext, type] of [[".json", "application/json"], [".txt", "text/plain"]]) {
    const file = new File([text], base + ext, { type });
    let can = false;
    try { can = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch { can = false; }
    if (!can) continue;
    try { await navigator.share({ files: [file] }); done = true; }
    catch (e) { if (e && e.name === "AbortError") return; }   // the share sheet was closed: nothing was saved
    break;
  }
  if (!done) {
    const file = new File([text], base + ".json", { type: "application/json" });
    const a = document.createElement("a"), url = URL.createObjectURL(file);
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  ls.set("backupAt", todayStr());
  renderNotice();
  if (S.sheet === "set") paintSettings();
  toast("Backup file created");
}
function readBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== "object" || j.app !== "FinTrack" || !j.docs || typeof j.docs !== "object" || Array.isArray(j.docs)) return null;
  const docs = {};
  let tx = 0, debts = 0, cards = 0;
  for (const path of Object.keys(j.docs)) {
    const data = j.docs[path];
    if (!/^(tx\d{4}|debts|debtlog|methods|moves|recurring|meta)\/[A-Za-z0-9_.~:@+-]{1,200}$/.test(path) || !data || typeof data !== "object" || Array.isArray(data)) continue;
    docs[path] = data;
    if (path.startsWith("tx")) tx++; else if (path.startsWith("debts/")) debts++; else if (path.startsWith("methods/")) cards++;
  }
  return { docs, tx, debts, cards, when: typeof j.exportedAt === "string" ? j.exportedAt.slice(0, 10) : null };
}
async function pickRestore(file) {
  const err = $("backupErr");
  err.textContent = ""; $("restoreBox").hidden = true; S.pendingRestore = null;
  let b = null;
  try { b = readBackup(await file.text()); } catch { b = null; }
  if (!b) { err.textContent = "That file is not a FinTrack backup."; return; }
  S.pendingRestore = b;
  const parts = [b.tx + (b.tx === 1 ? " expense" : " expenses")];
  if (b.cards) parts.push(b.cards + (b.cards === 1 ? " payment method" : " payment methods"));
  parts.push(b.debts + (b.debts === 1 ? " debt" : " debts"));
  $("restoreMsg").textContent = "Backup" + (C.isYmd(b.when) ? " from " + C.dateLong(b.when) : "") + " with " + parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] + ". Restoring replaces everything on this device now.";
  $("restoreBox").hidden = false;
  $("restoreYes").scrollIntoView({ block: "nearest" });
}
async function doRestore() {
  const b = S.pendingRestore;
  if (!b || S.dead || DEMO) return;
  try { await points.add("restore", "Before restoring a backup file"); await store.replaceAll(b.docs); await ensureDefaults(!b.cards); S.pendingRestore = null; closeSheet(); toast("Backup restored"); } catch (e) { saveFailed(e); }
}

// ---------- notices ----------
// The copy on GitHub needs the owner: the key stopped working, the copy changed elsewhere, or changes have waited for days.
function ghTrouble() {
  const conf = ghConf();
  if (!conf || S.dead) return null;
  const st = ghState(), last = st.at ? " Last copy: " + whenLabel(st.at) + "." : " Nothing has been copied yet.";
  if (st.conflict) return { text: "The copy on GitHub was changed somewhere else. Choose which records to keep.", act: ["Choose", () => ghAskChoose()] };
  if (st.err === "auth") return { text: "GitHub no longer accepts the access key, so your records are not being copied." + last, act: ["Fix", openSettings] };
  if (st.err === "denied" || st.err === "missing" || st.err === "public") return { text: "Your records are not being copied to GitHub. " + GH_SAYS[st.err] + last, act: ["Open", openSettings] };
  if (st.since && Date.now() - st.since > 2 * 864e5 && ghNeedsCopy()) return { text: "Changes have not reached GitHub for more than two days." + last, act: ["Copy now", async () => { const ok = await ghPush(true); toast(ok ? "Copied to GitHub" : "Not copied yet. It will be tried again."); }] };
  return null;
}
function backupDue() {
  if (DEMO || S.dead || S.txs.length < 15) return false;
  if (ghConf()) return false;   // the copy on GitHub does this job, and says so itself when it cannot
  const last = ls.get("backupAt", null), snooze = ls.get("backupSnooze", null), today = todayStr();
  if (C.isYmd(snooze) && C.dayNum(today) - C.dayNum(snooze) < 7) return false;
  return !C.isYmd(last) || C.dayNum(today) - C.dayNum(last) >= 30;
}
function renderNotice() {
  const box = $("notice"), btn = $("noticeBtn"), alt = $("noticeAlt");
  let msg = "", act = null, altAct = null;
  if (DEMO) msg = "Preview with demo records. Nothing you do here is saved, and your own records are not touched.";
  else if (S.dead) msg = "This browser can't keep records on this device, so nothing can be saved. Private browsing is the usual reason.";
  else if (S.install) msg = "To use FinTrack as an app, tap Share (on newer iPhones it is under the three-dot button), then Add to Home Screen. Records added here in Safari stay in Safari.";
  else if (S.ready && ghTrouble()) { const t = ghTrouble(); msg = t.text; act = t.act; }
  else if (S.ready && inboxSays()) { const n = inboxSays(); msg = n.text; act = n.act; altAct = n.alt; }
  else if (S.ready && backupDue()) {
    const last = ls.get("backupAt", null);
    msg = "Your records live only on this device. " + (C.isYmd(last) ? "Last backup: " + C.dateLong(last) + "." : "No backup yet.");
    act = ["Back up", backupNow]; altAct = ["Later", () => { ls.set("backupSnooze", todayStr()); renderNotice(); }];
  }
  box.hidden = !msg;
  box.classList.toggle("demo", DEMO);
  $("noticeMsg").textContent = msg;
  btn.hidden = !act; alt.hidden = !altAct;
  if (act) { btn.textContent = act[0]; btn.onclick = act[1]; }
  if (altAct) { alt.textContent = altAct[0]; alt.onclick = altAct[1]; }
}

// ---------- start ----------
// A first start gets the euro rate of the day this version was built and two plain ways of paying.
// Cards with cashback are added in the Wallet. The two ways of paying are given once: whoever removes them does not get them back.
// `force` gives them again, for a backup file from before there were any.
async function ensureDefaults(force) {
  if (DEMO || S.dead) return;
  const changes = [], some = [...store.mem.keys()].some((k) => k.startsWith("methods/"));
  if (!store.mem.size) changes.push(["meta/settings", START_RATE]);
  if (!some && (force || !ls.get("seeded", false))) {
    const now = Date.now();
    changes.push(["methods/cash", { kind: "cash", name: "Cash", color: "emerald", currency: "SAR", createdAt: now }], ["methods/debit", { kind: "debit", name: "Bank account", color: "steel", currency: "SAR", createdAt: now + 1 }]);
  }
  if (changes.length) await store.batch(changes);
  ls.set("seeded", true);
}
async function boot() {
  if (DEMO) store = makeStore(null, demoSeed());
  else {
    const o = await openIdb();
    if (o) store = makeStore(o.idb, o.mem); else { S.dead = true; store = makeStore(null, new Map()); }
  }
  try { await pointsAtStart(); } catch (e) { console.error(e); }
  if (!DEMO && !S.dead) {
    try { await ensureDefaults(); } catch (e) { console.error(e); }
    const standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    S.install = ios && !standalone;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch { /* optional */ }
    try {
      if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) navigator.serviceWorker.register("sw.js").catch(() => {});
    } catch { /* offline start is an extra */ }
  } else if (DEMO) {
    // The installed app's helper also sees a preview copy published in a folder beside it, and the first version of that
    // helper keeps whatever page it last fetched. Ask it for the real app again (now, and once more after it has settled)
    // so the copy it keeps for offline starts stays the real app.
    const again = () => { try { if (navigator.serviceWorker && navigator.serviceWorker.controller) fetch("../", { cache: "no-store", keepalive: true }).catch(() => {}); } catch { /* nothing to repair */ } };
    if (PREVIEW_DIR) {
      again(); setTimeout(again, 2500);
      addEventListener("pagehide", again);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") again(); });
    }
  }
  store.onChange(() => { reindex(); invalidate(); });
  reindex();
  S.ready = true;
  render();
  ghStart();
  postRecurring();
  rateAuto();
}

// ---------- wiring ----------
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) go(b.dataset.tab); });
$("addBtn").onclick = () => openAdd();
// In Trends, the arrows step through years; elsewhere through months.
$("prevM").onclick = () => { if (S.tab === "trends") { if (S.year > firstYear()) { S.year--; invalidate(); } return; } S.month = C.addMonths(S.month, -1); S.daySel = null; invalidate(); };
$("nextM").onclick = () => { if (S.tab === "trends") { if (S.year < thisYear()) { S.year++; invalidate(); } return; } if (S.month < C.monthKey(todayStr())) { S.month = C.addMonths(S.month, 1); S.daySel = null; invalidate(); } };
$("openSet").onclick = openSettings;
$("wAdd").onclick = () => openForm("acct");
$("wDone").onclick = () => clearSel();
$("scrim").onclick = () => closeSheet();
for (const b of document.querySelectorAll("[data-close]")) b.addEventListener("click", () => {
  if (S.sheet === "form" && S.form && S.form.from === "set") backToSettings();
  else if (S.sheet === "form" && S.form && S.form.from === "recs") openRecs();
  else closeSheet();
});
for (const z of document.querySelectorAll("[data-grab]")) wireGrab(z);
$("keys").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) press(b.dataset.k); });
$("addCur").onclick = () => { const d = S.draft; d.cur = d.cur === "EUR" ? "SAR" : "EUR"; paintAmount(); paintCb(); };
$("addCb").onclick = () => {
  const d = S.draft, rates = C.cbRates(methodOf(d.method)), steps = rates.length > 1 ? [undefined, ...rates, 0] : [undefined, 0];
  d.force = steps[(steps.indexOf(d.force) + 1) % steps.length];
  paintCb(); paintTypes();
};
$("addDate").onchange = (e) => { if (S.draft && C.isYmd(e.target.value)) S.draft.date = e.target.value; };
$("addNote").oninput = (e) => { if (S.draft) S.draft.note = e.target.value; };
$("addNote").onkeydown = (e) => { if (e.key === "Enter") e.target.blur(); };
$("saveTx").onclick = saveEdit;
$("delTx").onclick = deleteTx;
$("dispSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; S.display = b.dataset.v === "EUR" ? "EUR" : "SAR"; ls.set("display", S.display); paintSettings(); invalidate(); });
$("rateSave").onclick = saveRate;
$("rateNow").onclick = rateNow;
$("addType").onclick = addType;
$("typesSave").onclick = saveTypes;
$("backupBtn").onclick = backupNow;
$("restoreFile").onchange = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) pickRestore(f); };
$("restoreNo").onclick = () => { $("restoreBox").hidden = true; S.pendingRestore = null; };
$("restoreYes").onclick = doRestore;
$("main").addEventListener("scroll", () => $("top").classList.toggle("over", $("main").scrollTop > 6), { passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (S.sheet) closeSheet(); else if (S.tab === "wallet" && W.sel) clearSel();
});
document.addEventListener("focusout", () => setTimeout(settle, 80));
// iPhones only show the pressed look of a button when the page listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.ready) { invalidate(); postRecurring(); pointsDaily().catch(() => {}); rateAuto(); } });
addEventListener("online", () => { if (S.ready) rateAuto(); });
let resizeT = 0;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(invalidate, 120); });
boot();
