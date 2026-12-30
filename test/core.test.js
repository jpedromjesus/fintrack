// Unit checks for the money and date logic in FinTrack's Core script.
const fs = require("fs");
const html = fs.readFileSync(process.argv[2], "utf8");
const src = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes("globalThis.Core"));
new Function(src)();
const C = globalThis.Core;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++; else { fail++; console.log("FAIL " + name + "\n   got  " + a + "\n   want " + b); }
};
const near = (name, got, want, tol = 0.005) => { if (Math.abs(got - want) <= tol) pass++; else { fail++; console.log("FAIL " + name + " got " + got + " want " + want); } };

// dates
eq("isYmd ok", C.isYmd("2026-12-18"), true);
eq("isYmd bad day", C.isYmd("2026-02-30"), false);
eq("isYmd junk", C.isYmd("18/12/2026"), false);
eq("addMonths +1 over year", C.addMonths("2026-12", 1), "2027-01");
eq("addMonths -1 over year", C.addMonths("2026-01", -1), "2025-12");
eq("addMonths -11", C.addMonths("2026-12", -11), "2026-01");
eq("monthsBetween", C.monthsBetween("2026-03", "2026-12"), 9);
eq("daysInMonth feb 2028", C.daysInMonth("2028-02"), 29);
eq("lastDay", C.lastDay("2026-11"), "2026-11-30");
eq("addDays back over month", C.addDays("2026-12-01", -1), "2026-11-30");
eq("dayNum roundtrip", C.fromDayNum(C.dayNum("2027-03-28")), "2027-03-28");
eq("dayLabel today", C.dayLabel("2026-12-18", "2026-12-18"), "Today");
eq("dayLabel yesterday", C.dayLabel("2026-12-17", "2026-12-18"), "Yesterday");
eq("dayLabel other", C.dayLabel("2026-12-15", "2026-12-18"), "Tue 15 Dec");
eq("dayLabel other year", C.dayLabel("2025-12-15", "2026-12-18"), "Mon 15 Dec 2025");
eq("dateLong", C.dateLong("2026-12-08"), "8 December 2026");
eq("monthLabel", C.monthLabel("2026-12"), "December 2026");

// money
eq("fmt whole", C.fmt(6480.4, "SAR", true), "SR 6,480");
eq("fmt decimals", C.fmt(45.5, "SAR"), "SR 45.50");
eq("fmt integer no decimals", C.fmt(45, "SAR"), "SR 45");
eq("fmt euro", C.fmt(18400, "EUR"), "\u20ac18,400");
eq("fmt negative", C.fmt(-12.3, "EUR"), "\u2212\u20ac12.30");
near("convert eur to sar", C.convert(100, "EUR", "SAR", 4.02), 402);
near("convert sar to eur", C.convert(402, "SAR", "EUR", 4.02), 100);
eq("convert no rate", C.convert(100, "EUR", "SAR", null), null);
eq("convert same", C.convert(100, "SAR", "SAR", null), 100);
eq("compact small axis", C.compact(2000, 6000), "2,000");
eq("compact big axis", C.compact(20000, 30000), "20K");
eq("compact zero", C.compact(0, 30000), "0");
eq("niceScale 5480", C.niceScale(5480, 3), { max: 6000, step: 2000, ticks: [0, 2000, 4000, 6000] });
eq("niceScale 0", C.niceScale(0, 3).max, 1);
eq("niceScale 19200", C.niceScale(19200, 3).ticks, [0, 10000, 20000]);

// typed numbers
eq("parse plain", C.parseNum("18400", true), 18400);
eq("parse en thousands", C.parseNum("18,400", true), 18400);
eq("parse pt thousands", C.parseNum("18.400", true), 18400);
eq("parse pt decimal", C.parseNum("18400,50", true), 18400.5);
eq("parse pt full", C.parseNum("18.400,50", true), 18400.5);
eq("parse en full", C.parseNum("18,400.50", true), 18400.5);
eq("parse small decimal", C.parseNum("12.5", true), 12.5);
eq("parse rate 3 decimals", C.parseNum("4.025", false), 4.025);
eq("parse rate comma", C.parseNum("4,02", false), 4.02);
eq("parse empty", Number.isNaN(C.parseNum("", true)), true);
eq("parse with symbol", C.parseNum("\u20ac 800", true), 800);

// keypad
let s = "";
for (const k of ["4", "5", ".", "5", "0", "9"]) s = C.keyIn(s, k);
eq("keypad 45.50 stops at 2 decimals", s, "45.50");
eq("keypad value", C.entryValue(s), 45.5);
eq("keypad dot first", C.keyIn("", "."), "0.");
eq("keypad leading zero replaced", C.keyIn("0", "7"), "7");
eq("keypad second dot ignored", C.keyIn("4.5", "."), "4.5");
eq("keypad back", C.keyIn("45.", "back"), "45");
eq("keypad 7 digit cap", C.keyIn("1234567", "8"), "1234567");
eq("show entry", C.showEntry("1234567.5"), "1,234,567.5");
eq("show entry empty", C.showEntry(""), "0");
eq("show entry trailing dot", C.showEntry("45."), "45.");

// rows
eq("cleanTx ok", C.cleanTx("a", { amount: "45.5", currency: "EUR", type: "eatout", note: "Lunch", date: "2026-12-18", rate: 4.02, createdAt: 5, method: "", cb: 0, cbFix: null }),
  { id: "a", amount: 45.5, currency: "EUR", type: "eatout", note: "Lunch", date: "2026-12-18", rate: 4.02, createdAt: 5, method: "", cb: 0, cbFix: null, rec: "" });
eq("cleanTx keeps the link to its subscription", C.cleanTx("a", { amount: 9, date: "2026-12-18", rec: "music" }).rec, "music");
eq("cleanTx drops a link that is not text", C.cleanTx("a", { amount: 9, date: "2026-12-18", rec: 7 }).rec, "");
eq("cleanTx bad date", C.cleanTx("a", { amount: 5, date: "2026-13-01" }), null);
eq("cleanTx zero", C.cleanTx("a", { amount: 0, date: "2026-12-01" }), null);
eq("cleanTx defaults", C.cleanTx("a", { amount: 5, date: "2026-12-01" }).currency, "SAR");
eq("cleanTypes keeps other", C.cleanTypes([{ id: "x", name: " Coffee ", icon: "cup" }]).map((t) => t.id), ["x", "other"]);
eq("cleanTypes empty", C.cleanTypes([]), null);

// spending
const txs = [
  { id: "1", amount: 100, currency: "SAR", type: "groceries", date: "2026-12-01", rate: null },
  { id: "2", amount: 50, currency: "SAR", type: "eatout", date: "2026-12-10", rate: null },
  { id: "3", amount: 10, currency: "EUR", type: "travel", date: "2026-12-10", rate: 4 },      // stored rate wins: 40
  { id: "4", amount: 10, currency: "EUR", type: "weird", date: "2026-12-20", rate: null },     // current rate: 40.2
  { id: "5", amount: 300, currency: "SAR", type: "groceries", date: "2026-11-05", rate: null },
  { id: "6", amount: 70, currency: "SAR", type: "eatout", date: "2026-11-25", rate: null },
];
const norm = (id) => (["groceries", "eatout", "travel", "other"].includes(id) ? id : "other");
const dec = C.summarize(txs, "2026-12", "SAR", 4.02, 0, norm);
near("month total", dec.total, 230.2);
eq("month count", dec.count, 4);
near("day 10", dec.byDay[9], 90);
eq("day 10 count", dec.cntDay[9], 2);
near("type groceries", dec.byType.get("groceries"), 100);
near("unknown type folds into other", dec.byType.get("other"), 40.2);
const decTo18 = C.summarize(txs, "2026-12", "SAR", 4.02, 18, norm);
near("to day 18 total", decTo18.total, 190);
const novTo18 = C.summarize(txs, "2026-11", "SAR", 4.02, 18, norm);
near("nov to day 18", novTo18.total, 300);
const noRate = C.summarize(txs, "2026-12", "SAR", null, 0, norm);
eq("no rate skips one", noRate.skipped, 1);
near("no rate total", noRate.total, 190);
const inEur = C.summarize(txs, "2026-12", "EUR", 4, 0, norm);
near("display in euro", inEur.total, 150 / 4 + 20);
const ser = C.series(txs, "2026-12", 6, "SAR", 4.02, norm);
eq("series keys", ser.map((x) => x.key), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
near("series nov", ser[4].total, 370);

// debt
const debt = { id: "d", name: "Loan", currency: "EUR", original: 20000, startBalance: 19000, startDate: "2026-10-05" };
const log = [
  { id: "e1", debtId: "d", kind: "payment", amount: 800, date: "2026-10-20", balanceAfter: null, createdAt: 1 },
  { id: "e2", debtId: "d", kind: "payment", amount: 800, date: "2026-11-20", balanceAfter: 17450, createdAt: 2 },  // expected 17400: 50 interest
  { id: "e3", debtId: "d", kind: "balance", amount: 0, date: "2026-12-05", balanceAfter: 17500, createdAt: 3 },     // +50
  { id: "e4", debtId: "d", kind: "payment", amount: 900, date: "2026-12-15", balanceAfter: null, createdAt: 4 },
  { id: "zz", debtId: "other", kind: "payment", amount: 5, date: "2026-12-15", balanceAfter: null, createdAt: 4 },
];
const tl = C.timeline(debt, log);
eq("timeline balances", tl.points.map((p) => p.balance), [19000, 18200, 17450, 17500, 16600]);
eq("timeline interest", tl.points.map((p) => p.interest == null ? null : p.interest), [null, null, 50, 50, null]);
eq("timeline paid", tl.paid, 2500);
eq("timeline balance", tl.balance, 16600);
eq("balanceAt before start", C.balanceAt(debt, tl.points, "2026-09-30"), 19000);
eq("balanceAt end oct", C.balanceAt(debt, tl.points, "2026-10-31"), 18200);
eq("balanceAt end nov", C.balanceAt(debt, tl.points, "2026-11-30"), 17450);
const tls = [{ debt, tl }];
// falls: Dec 17450-16600=850, Nov 18200-17450=750, Oct 19000-18200=800 -> pace 800, 16600/800 = 20.75 -> 21 months from Dec 2026
const proj = C.projection(tls, "2026-12-18", "EUR", 4.02);
near("pace", proj.pace, 800);
eq("eta", proj.eta, "2028-09");
// before the December payment: Dec fall is -50 so it is left out; Nov 750, Oct 800 -> 775; 17500/775 = 22.58 -> 23 payments starting this month
const projEarly = C.projection([{ debt, tl: C.timeline(debt, log.slice(0, 3)) }], "2026-12-10", "EUR", 4.02);
near("pace early", projEarly.pace, 775);
eq("eta early", projEarly.eta, C.addMonths("2026-12", 22));
const fresh = { id: "f", name: "New", currency: "EUR", original: 20000, startBalance: 20000, startDate: "2026-12-18" };
const projNone = C.projection([{ debt: fresh, tl: C.timeline(fresh, []) }], "2026-12-18", "EUR", 4.02);
eq("no history no eta", [projNone.pace, projNone.eta], [null, null]);
const firstPay = [{ id: "p", debtId: "f", kind: "payment", amount: 1000, date: "2026-12-18", balanceAfter: null, createdAt: 1 }];
const projFirst = C.projection([{ debt: fresh, tl: C.timeline(fresh, firstPay) }], "2026-12-18", "EUR", 4.02);
near("first payment pace", projFirst.pace, 1000);
eq("first payment eta", projFirst.eta, C.addMonths("2026-12", 19));
const paidOff = [{ id: "p", debtId: "f", kind: "balance", amount: 0, date: "2026-12-18", balanceAfter: 0, createdAt: 1 }];
eq("paid off", C.projection([{ debt: fresh, tl: C.timeline(fresh, paidOff) }], "2026-12-18", "EUR", 4.02).done, true);
eq("series total", C.totalSeries(tls, "EUR", 4.02), [
  { date: "2026-10-05", balance: 19000 }, { date: "2026-10-20", balance: 18200 }, { date: "2026-11-20", balance: 17450 }, { date: "2026-12-05", balance: 17500 }, { date: "2026-12-15", balance: 16600 }]);
// mixed currencies need a rate
const sarDebt = { id: "s", name: "Card", currency: "SAR", original: 4020, startBalance: 4020, startDate: "2026-12-01" };
eq("mixed no rate", C.projection([{ debt, tl }, { debt: sarDebt, tl: C.timeline(sarDebt, []) }], "2026-12-18", "EUR", null), null);
near("mixed with rate", C.projection([{ debt, tl }, { debt: sarDebt, tl: C.timeline(sarDebt, []) }], "2026-12-18", "EUR", 4.02).balance, 17600);

// blocks
const b = C.blocks(20000, 16600);
eq("blocks unit and count", [b.unit, b.n, b.full], [1000, 20, 3]);
near("blocks partial", b.cells[3], 0.4);
eq("blocks rest empty", b.cells.slice(4).every((x) => x === 0), true);
const b2 = C.blocks(3500, 3500);
eq("blocks small debt", [b2.unit, b2.n, b2.full], [250, 14, 0]);
const b3 = C.blocks(20000, 21000);
eq("blocks when balance above original", b3.full, 0);
const b4 = C.blocks(20000, 0);
eq("blocks all cleared", b4.full, 20);

// scan rows
const scan = C.cleanScan([
  { amount: 45.5, currency: "SAR", date: "2026-12-17", note: "  Tamimi   Markets ", type: "groceries" },
  { amount: "1,250.00", currency: "sr", date: "2026-12-30", note: "Rent", type: "nope" },     // future date -> last year; unknown type -> other
  { amount: 12, currency: "USD", date: "2026-12-01", note: "x", type: "other" },               // unsupported currency
  { amount: -20, currency: "EUR", date: "bad", note: 5, type: "travel" },                       // negative -> abs, bad date -> today
  null,
], ["groceries", "travel", "other"], "2026-12-18");
eq("scan rows", scan.rows, [
  { amount: 45.5, currency: "SAR", date: "2026-12-17", note: "Tamimi Markets", type: "groceries" },
  { amount: 1250, currency: "SAR", date: "2025-12-30", note: "Rent", type: "other" },
  { amount: 20, currency: "EUR", date: "2026-12-18", note: "", type: "travel" },
]);
eq("scan skipped", scan.skipped, 2);
eq("scan not a list", C.cleanScan("oops", [], "2026-12-18").rows, []);
eq("isDup yes", C.isDup({ amount: 50, currency: "SAR", date: "2026-12-10" }, txs), true);
eq("isDup no", C.isDup({ amount: 51, currency: "SAR", date: "2026-12-10" }, txs), false);


// ----- payment methods -----
const card = C.cleanMethod("c1", { kind: "credit", name: " Card ", cbBase: 2.5, cbHigh: 5, cbTypes: ["groceries", "groceries", 7, "eatout"], cbCap: 100, startBalance: 1000, startDate: "2026-12-01", createdAt: 1000 });
eq("method cleaned", card, { id: "c1", kind: "credit", name: "Card", currency: "SAR", color: "navy", cbBase: 2.5, cbHigh: 5, cbTypes: ["groceries", "eatout"], cbCap: 100, startBalance: 1000, startDate: "2026-12-01", createdAt: 1000 });
eq("credit needs a start date", C.cleanMethod("x", { kind: "credit" }), null);
eq("cash has no cashback", C.cleanMethod("x", { kind: "cash", cbBase: 5, createdAt: 864e5 }).cbBase, 0);
eq("cash default name and colour", [C.cleanMethod("x", { kind: "cash", createdAt: 864e5 }).name, C.cleanMethod("x", { kind: "cash", createdAt: 864e5 }).color], ["Cash", "emerald"]);
eq("unknown kind is debit", C.cleanMethod("x", { kind: "zzz", createdAt: 864e5 }).kind, "debit");
eq("rate over 100 dropped", C.cleanMethod("x", { kind: "debit", cbBase: 150, createdAt: 864e5 }).cbBase, 0);
eq("debit keeps no balance", C.cleanMethod("x", { kind: "debit", startBalance: 500, createdAt: 864e5 }).startBalance, 0);
eq("method junk", C.cleanMethod("x", null), null);
eq("debt colour default", C.cleanDebt("d", { startBalance: 10, original: 20, startDate: "2026-01-01" }).color, "graphite");
eq("debt colour kept", C.cleanDebt("d", { startBalance: 10, original: 20, startDate: "2026-01-01", color: "plum" }).color, "plum");

// expenses remember how they were paid
const t1 = C.cleanTx("a", { amount: 200, currency: "SAR", type: "groceries", date: "2026-12-05", method: "c1", cb: 5, createdAt: 2000 });
eq("tx method kept", [t1.method, t1.cb, t1.cbFix], ["c1", 5, null]);
eq("tx without method", [C.cleanTx("b", { amount: 1, date: "2026-12-05" }).method, C.cleanTx("b", { amount: 1, date: "2026-12-05" }).cb], ["", 0]);
eq("tx typed cashback of zero kept", C.cleanTx("b", { amount: 1, date: "2026-12-05", cbFix: 0 }).cbFix, 0);
eq("tx typed cashback junk dropped", C.cleanTx("b", { amount: 1, date: "2026-12-05", cbFix: "x" }).cbFix, null);
eq("tx negative cashback dropped", C.cleanTx("b", { amount: 1, date: "2026-12-05", cbFix: -3 }).cbFix, null);

// cashback
eq("cbRates two", C.cbRates(card), [2.5, 5]);
eq("cbRates same twice", C.cbRates({ cbBase: 2, cbHigh: 2 }), [2]);
eq("cbRates none", C.cbRates(C.cleanMethod("x", { kind: "cash", createdAt: 864e5 })), []);
eq("cbDefault high type", C.cbDefault(card, "groceries"), 5);
eq("cbDefault other type", C.cbDefault(card, "transport"), 2.5);
eq("cbDefault no card", C.cbDefault(null, "groceries"), 0);
near("cashback by rate", C.txCashback(t1, card, 4), 10);
near("cashback on a euro expense", C.txCashback({ amount: 10, currency: "EUR", rate: 4, cb: 2.5, cbFix: null }, card, 4.1), 1);
near("typed amount wins", C.txCashback({ amount: 200, currency: "SAR", cb: 5, cbFix: 7.25 }, card, 4), 7.25);
eq("typed zero wins", C.txCashback({ amount: 200, currency: "SAR", cb: 5, cbFix: 0 }, card, 4), 0);
eq("no rate, no cashback", C.txCashback({ amount: 10, currency: "EUR", rate: null, cb: 5, cbFix: null }, card, null), 0);
eq("no card, no cashback", C.txCashback(t1, null, 4), 0);
const debit = C.cleanMethod("d1", { kind: "debit", cbBase: 1, createdAt: 864e5 });
const MM = new Map([[card.id, card], [debit.id, debit]]);
const cbx = [
  { amount: 3000, currency: "SAR", date: "2026-12-03", method: "c1", cb: 5, cbFix: null },
  { amount: 400, currency: "SAR", date: "2026-12-04", method: "d1", cb: 1, cbFix: null },
  { amount: 100, currency: "SAR", date: "2026-12-04", method: "gone", cb: 5, cbFix: null },
  { amount: 50, currency: "SAR", date: "2026-11-30", method: "c1", cb: 5, cbFix: null },
  { amount: 80, currency: "SAR", date: "2026-12-06", method: "", cb: 0, cbFix: null },
];
const cbm = C.cashbackMonth(cbx, MM, "2026-12", "SAR", 4);
eq("cashback month total with cap", cbm.total, 104);
eq("cashback capped card", cbm.by.get("c1"), { raw: 150, earned: 100, capped: true });
eq("cashback uncapped card", cbm.by.get("d1"), { raw: 4, earned: 4, capped: false });
near("cashback month in euros", C.cashbackMonth(cbx, MM, "2026-12", "EUR", 4).total, 26);
eq("cashback month, euros without a rate", C.cashbackMonth(cbx, MM, "2026-12", "EUR", null).missing, 2);
eq("cashback other month", C.cashbackMonth(cbx, MM, "2026-11", "SAR", 4).total, 2.5);

// a credit card's balance: spending raises it, payments lower it, the statement is the truth
const ctxs = [
  { id: "old", amount: 99, currency: "SAR", date: "2026-12-01", method: "c1", rate: null, createdAt: 500 },
  { id: "x1", amount: 200, currency: "SAR", date: "2026-12-05", method: "c1", rate: null, createdAt: 2000 },
  { id: "x2", amount: 10, currency: "EUR", date: "2026-12-10", method: "c1", rate: 4, createdAt: 3000 },
  { id: "x3", amount: 60, currency: "SAR", date: "2026-12-15", method: "c1", rate: null, createdAt: 4000 },
  { id: "x4", amount: 5, currency: "EUR", date: "2026-12-16", method: "c1", rate: null, createdAt: 5000 },
  { id: "x5", amount: 70, currency: "SAR", date: "2026-12-07", method: "d1", rate: null, createdAt: 2500 },
  { id: "x6", amount: 33, currency: "SAR", date: "2026-11-20", method: "c1", rate: null, createdAt: 6000 },
];
const ch = C.cardCharges(ctxs, card, null);
eq("card charges: only this card, after the start, convertible", ch.list.map((c) => [c.id, c.amount]), [["x1", 200], ["x2", 40], ["x3", 60]]);
eq("card charges skipped without a rate", ch.skipped, 1);
const cent = [
  C.cleanEntry("p1", { debtId: "c1", kind: "payment", amount: 500, date: "2026-12-08", createdAt: 2600 }),
  C.cleanEntry("b1", { debtId: "c1", kind: "balance", date: "2026-12-12", balanceAfter: 800, createdAt: 3500 }),
];
const ctl = C.timeline(card, cent, ch.list);
eq("card balances step by step", ctl.points.map((p) => [p.kind, p.balance]), [["start", 1000], ["charge", 1200], ["payment", 700], ["charge", 740], ["balance", 800], ["charge", 860]]);
eq("card totals", [ctl.balance, ctl.paid, ctl.charged], [860, 500, 300]);
eq("statement gap on a card", ctl.points[4].interest, 60);
eq("card balance on a date", C.balanceAt(card, ctl.points, "2026-12-09"), 700);
eq("loan timeline unchanged without charges", C.timeline({ id: "L", startBalance: 100, startDate: "2026-01-01" }, [C.cleanEntry("e", { debtId: "L", kind: "payment", amount: 30, date: "2026-02-01" })]).balance, 70);

// the month split by payment method
const sm = C.summarize([{ amount: 100, currency: "SAR", type: "a", date: "2026-12-02", method: "c1" }, { amount: 50, currency: "SAR", type: "a", date: "2026-12-03", method: "" }, { amount: 25, currency: "SAR", type: "b", date: "2026-12-03", method: "c1" }], "2026-12", "SAR", 4);
eq("summarize by method", [...sm.byMethod.entries()], [["c1", 125], ["", 50]]);

// ----- cash on hand and cash withdrawals -----
eq("cleanMove keeps a withdrawal", C.cleanMove("m1", { from: "d1", to: "k1", amount: "500", currency: "SAR", date: "2027-01-03", createdAt: 9 }), { id: "m1", kind: "withdrawal", from: "d1", to: "k1", amount: 500, currency: "SAR", rate: null, date: "2027-01-03", createdAt: 9 });
eq("cleanMove needs where the cash went", C.cleanMove("m", { from: "d1", amount: 50, date: "2027-01-03" }), null);
eq("cleanMove needs an amount above zero", C.cleanMove("m", { from: "d1", to: "k1", amount: 0, date: "2027-01-03" }), null);
eq("cleanMove needs a real date", C.cleanMove("m", { from: "d1", to: "k1", amount: 5, date: "2027-02-30" }), null);
eq("cleanMove keeps the euro rate", C.cleanMove("m", { from: "", to: "k2", amount: 20, currency: "EUR", rate: 4.1, date: "2027-01-03" }).rate, 4.1);
const cashW = { id: "k1", kind: "cash", currency: "SAR" };
const ktx = [
  { id: "before", amount: 40, currency: "SAR", date: "2026-12-30", method: "k1", rate: null, createdAt: 100 },     // before tracking began: ignored
  { id: "sameDayEarlier", amount: 15, currency: "SAR", date: "2027-01-01", method: "k1", rate: null, createdAt: 900 }, // same day, before the amount was set: ignored
  { id: "a", amount: 45, currency: "SAR", date: "2027-01-02", method: "k1", rate: null, createdAt: 2000 },
  { id: "b", amount: 10, currency: "EUR", date: "2027-01-04", method: "k1", rate: 4, createdAt: 3000 },
  { id: "c", amount: 5, currency: "EUR", date: "2027-01-05", method: "k1", rate: null, createdAt: 3500 },          // no rate anywhere: skipped
  { id: "card", amount: 70, currency: "SAR", date: "2027-01-03", method: "d1", rate: null, createdAt: 2500 },      // not cash
  { id: "d", amount: 30, currency: "SAR", date: "2027-01-09", method: "k1", rate: null, createdAt: 6000 },
];
const kmoves = [
  C.cleanMove("w1", { from: "d1", to: "k1", amount: 500, currency: "SAR", date: "2027-01-03", createdAt: 2600 }),
  C.cleanMove("w2", { from: "c1", to: "k1", amount: 50, currency: "EUR", rate: 4, date: "2027-01-06", createdAt: 4000 }),
  C.cleanMove("w3", { from: "d1", to: "other", amount: 999, currency: "SAR", date: "2027-01-06", createdAt: 4100 }),
];
const ksets = [
  C.cleanEntry("s1", { debtId: "k1", kind: "balance", date: "2027-01-01", balanceAfter: 300, createdAt: 1000 }),
  C.cleanEntry("s2", { debtId: "k1", kind: "balance", date: "2027-01-08", balanceAfter: 900, createdAt: 5000 }),
  C.cleanEntry("x", { debtId: "c1", kind: "balance", date: "2027-01-02", balanceAfter: 5, createdAt: 1500 }),
];
eq("cash is not tracked until an amount is set or a withdrawal logged", C.cashFlow(ktx, [], [], cashW, 4), null);
const kf = C.cashFlow(ktx, kmoves, ksets, cashW, null);
eq("cash on hand step by step", kf.tl.points.map((p) => [p.kind, p.id || "", p.balance]),
  [["start", "", 0], ["balance", "s1", 300], ["out", "a", 255], ["in", "w1", 755], ["out", "b", 715], ["in", "w2", 915], ["balance", "s2", 900], ["out", "d", 870]]);
eq("cash on hand now", kf.tl.balance, 870);
eq("cash: what could not be converted is counted apart", kf.skipped, 1);
eq("cash: tracked since the first amount", [kf.since, kf.firstId], ["2027-01-01", "s1"]);
eq("cash: gap when the amount is set again (15 left unrecorded)", kf.tl.points[6].interest, -15);
eq("cash: a withdrawal remembers its source", kf.tl.points[3].other, "d1");
const kf2 = C.cashFlow([{ id: "e1", amount: 20, currency: "SAR", date: "2027-02-01", method: "k1", rate: null, createdAt: 50 }, { id: "e2", amount: 120, currency: "SAR", date: "2027-02-03", method: "k1", rate: null, createdAt: 70 }],
  [C.cleanMove("w", { from: "d1", to: "k1", amount: 100, currency: "SAR", date: "2027-02-02", createdAt: 60 })], [], cashW, null);
eq("cash: tracking can begin with a withdrawal, and may go below zero when cash was not recorded", kf2.tl.points.map((p) => [p.kind, p.balance]), [["start", 0], ["in", 100], ["out", -20]]);
// the same withdrawal on the credit card it came from: it adds to what is owed
const kcard = { id: "c1", kind: "credit", currency: "SAR", startBalance: 1000, startDate: "2027-01-01", createdAt: 10 };
const kd = C.cardDraws(kmoves.concat([C.cleanMove("early", { from: "c1", to: "k1", amount: 77, currency: "SAR", date: "2026-12-31", createdAt: 5 })]), kcard, null);
eq("card draws: only from this card, after its start, in its currency", kd.list.map((x) => [x.id, x.kind, x.amount, x.other]), [["w2", "draw", 200, "k1"]]);
const kct = C.timeline(kcard, [], C.cardCharges([{ id: "p", amount: 60, currency: "SAR", date: "2027-01-05", method: "c1", rate: null, createdAt: 3000 }], kcard, null).list.concat(kd.list));
eq("credit card: a cash withdrawal raises what is owed but is not spending", [kct.balance, kct.charged, kct.points.map((p) => p.kind)], [1260, 60, ["start", "charge", "draw"]]);
eq("card draws skipped without a rate", C.cardDraws([C.cleanMove("z", { from: "c1", to: "k1", amount: 10, currency: "EUR", date: "2027-01-07", createdAt: 9000 })], kcard, null).skipped, 1);
// a withdrawal is not an expense: the month total only knows expenses
eq("month total ignores withdrawals by construction", C.summarize(ktx, "2027-01", "SAR", 4).total, 45 + 40 + 20 + 70 + 30 + 15);

// ----- bank accounts with a balance, and transfers between accounts -----
eq("cleanMove keeps a transfer with a fee", C.cleanMove("t1", { kind: "transfer", from: "a", to: "b", amount: 5000, got: 4985, currency: "SAR", date: "2027-01-05", note: "  to savings ", createdAt: 7 }),
  { id: "t1", kind: "transfer", from: "a", to: "b", amount: 5000, currency: "SAR", rate: null, date: "2027-01-05", createdAt: 7, gotCurrency: "SAR", got: 4985, note: "to savings" });
eq("cleanMove: nothing lost means the same figure arrived", C.cleanMove("t", { kind: "transfer", from: "a", to: "b", amount: 250, currency: "EUR", date: "2027-01-05" }).got, 250);
eq("cleanMove: across currencies what arrived must be given", C.cleanMove("t", { kind: "transfer", from: "a", to: "e", amount: 4100, currency: "SAR", gotCurrency: "EUR", date: "2027-01-05" }), null);
eq("cleanMove: a transfer needs two different ends", [C.cleanMove("t", { kind: "transfer", from: "a", to: "a", amount: 5, date: "2027-01-05" }), C.cleanMove("t", { kind: "transfer", from: "", to: "", amount: 5, date: "2027-01-05" })], [null, null]);
eq("cleanMove: one end may be outside", [C.cleanMove("t", { kind: "transfer", from: "a", to: "", amount: 5, date: "2027-01-05" }).to, C.cleanMove("t", { kind: "transfer", from: "", to: "a", amount: 5, date: "2027-01-05" }).from], ["", ""]);
const tfee = C.cleanMove("tf", { kind: "transfer", from: "main", to: "save", amount: 5000, got: 4985, currency: "SAR", date: "2027-01-05", createdAt: 3000 });
const tfx = C.cleanMove("tx", { kind: "transfer", from: "save", to: "pt", amount: 4100, currency: "SAR", got: 1000, gotCurrency: "EUR", rate: 4.02, date: "2027-01-06", createdAt: 4000 });
const tout = C.cleanMove("to", { kind: "transfer", from: "main", to: "", amount: 3000, currency: "SAR", date: "2027-01-07", note: "Broker", createdAt: 5000 });
const tin = C.cleanMove("ti", { kind: "transfer", from: "", to: "main", amount: 300, currency: "SAR", date: "2027-01-08", createdAt: 6000 });
const wd = C.cleanMove("wd", { from: "main", to: "cash", amount: 500, currency: "SAR", date: "2027-01-04", createdAt: 2500 });
eq("sides of a transfer", C.moveSides(tfx), { out: { amount: 4100, currency: "SAR" }, in: { amount: 1000, currency: "EUR" } });
eq("sides of a withdrawal are the cash received", C.moveSides(wd).in, { amount: 500, currency: "SAR" });
eq("cost of a fee", [C.moveCost(tfee, null).cost, C.moveCost(tfee, null).currency, +C.moveCost(tfee, null).pct.toFixed(4), C.moveCost(tfee, null).per], [15, "SAR", 0.003, null]);
eq("cost against the saved euro rate", [C.moveCost(tfx, 9).cost, +C.moveCost(tfx, 9).pct.toFixed(4), C.moveCost(tfx, 9).per], [80, 0.0195, 4.1]);
eq("no cost without a rate", C.moveCost(C.cleanMove("n", { kind: "transfer", from: "a", to: "e", amount: 4100, currency: "SAR", got: 1000, gotCurrency: "EUR", date: "2027-01-06" }), null), null);
eq("a better rate than the saved one shows as a negative cost", C.moveCost(C.cleanMove("n", { kind: "transfer", from: "a", to: "e", amount: 4000, currency: "SAR", got: 1000, gotCurrency: "EUR", rate: 4.02, date: "2027-01-06" }), null).cost, -20);
eq("no cost for a withdrawal or for money going outside", [C.moveCost(wd, 4), C.moveCost(tout, 4)], [null, null]);
eq("cleanEntry keeps the account a payment came from", C.cleanEntry("p1", { debtId: "card", kind: "payment", amount: 1500, date: "2027-01-09", from: "main", createdAt: 1 }).from, "main");
eq("cleanEntry: a balance has no paid-from", "from" in C.cleanEntry("b1", { debtId: "card", kind: "balance", balanceAfter: 10, date: "2027-01-09", from: "main" }), false);
const amoves = [wd, tfee, tfx, tout, tin];
const mainAcc = { id: "main", kind: "debit", currency: "SAR" }, saveAcc = { id: "save", kind: "debit", currency: "SAR" }, pt = { id: "pt", kind: "debit", currency: "EUR" };
const asets = [
  C.cleanEntry("s1", { debtId: "main", kind: "balance", date: "2027-01-01", balanceAfter: 20000, createdAt: 1000 }),
  C.cleanEntry("s2", { debtId: "main", kind: "balance", date: "2027-01-25", balanceAfter: 24000, createdAt: 9000 }),
];
const atx = [
  { id: "old", amount: 99, currency: "SAR", date: "2026-12-31", method: "main", rate: null, createdAt: 10 },
  { id: "e1", amount: 200, currency: "SAR", date: "2027-01-03", method: "main", rate: null, createdAt: 2000 },
  { id: "e2", amount: 40, currency: "EUR", date: "2027-01-10", method: "pt", rate: 4.02, createdAt: 7000 },
];
const apays = [
  { id: "pc", from: "main", to: "card", amount: 1500, currency: "SAR", date: "2027-01-09", createdAt: 6500 },
  { id: "pl", from: "pt", to: "loan", amount: 520, currency: "EUR", date: "2027-01-12", createdAt: 7500 },
  { id: "px", from: "main", to: "loan", amount: 100, currency: "EUR", date: "2027-01-13", createdAt: 7600 },
];
const fmain = C.accountFlow(atx, amoves, asets, apays, mainAcc, 4);
eq("bank account step by step", fmain.tl.points.map((p) => [p.kind, p.id || "", p.balance]),
  [["start", "", 0], ["balance", "s1", 20000], ["out", "e1", 19800], ["wout", "wd", 19300], ["tout", "tf", 14300], ["tout", "to", 11300], ["tin", "ti", 11600], ["pout", "pc", 10100], ["pout", "px", 9700], ["balance", "s2", 24000]]);
eq("bank account: the correction after salary day keeps the gap", fmain.tl.points[9].interest, 14300);
eq("bank account: where each move went", fmain.tl.points.filter((p) => p.other != null).map((p) => p.other), ["cash", "save", "", "", "card", "loan"]);
const fd = C.accountFlow(atx, amoves, asets, apays, saveAcc, 4);
eq("an account that only passes money on: starts when money first arrives", fd.tl.points.map((p) => [p.kind, p.balance]), [["start", 0], ["tin", 4985], ["tout", 885]]);
const fp = C.accountFlow(atx, amoves, asets, apays, pt, 4);
eq("euro account: what arrived, an expense, a loan payment", fp.tl.points.map((p) => [p.kind, p.balance]), [["start", 0], ["tin", 1000], ["out", 960], ["pout", 440]]);
eq("an account with no amount and nothing moved in is not tracked", C.accountFlow(atx, [wd], [], apays, mainAcc, 4), null);
const fk = C.accountFlow([], amoves, [], [], { id: "cash", kind: "cash", currency: "SAR" }, 4);
eq("the same withdrawal on the cash side", fk.tl.points.map((p) => [p.kind, p.balance, p.other || ""]), [["start", 0, ""], ["in", 500, "main"]]);
eq("a payment in another currency without a rate is counted apart", C.accountFlow([], [], asets, apays, mainAcc, null).skipped, 1);

// a payment paid from an account keeps the euro rate of its day, so the account's history does not move when the saved rate does
eq("cleanEntry keeps the rate with a paid-from", C.cleanEntry("p9", { debtId: "loan", kind: "payment", amount: 100, date: "2027-01-10", from: "acc", rate: 4.1, createdAt: 2 }).rate, 4.1);
eq("cleanEntry: no rate kept without a paid-from", "rate" in C.cleanEntry("p9", { debtId: "loan", kind: "payment", amount: 100, date: "2027-01-10", rate: 4.1 }), false);
const racc = { id: "acc", kind: "debit", currency: "SAR" }, rset = [C.cleanEntry("s", { debtId: "acc", kind: "balance", date: "2027-01-01", balanceAfter: 1000, createdAt: 1 })];
const rpay = (rate) => [{ id: "p9", from: "acc", to: "loan", amount: 100, currency: "EUR", rate, date: "2027-01-10", createdAt: 2 }];
eq("a euro payment from a riyal account uses its own rate", C.accountFlow([], [], rset, rpay(4.1), racc, 4).tl.balance, 590);
eq("without one it falls back to the saved rate", C.accountFlow([], [], rset, rpay(null), racc, 4).tl.balance, 600);
eq("a payment made before the account was tracked is not counted", C.accountFlow([], [], rset, [{ id: "p0", from: "acc", to: "loan", amount: 100, currency: "SAR", rate: null, date: "2026-12-31", createdAt: 0 }], racc, 4).tl.balance, 1000);
eq("default name of a bank account", C.cleanMethod("m", { kind: "debit" }).name, "Bank account");


// ----- monthly subscriptions -----
const sub = (o) => C.cleanRecurring("s1", { name: "Music", amount: 21.99, currency: "SAR", day: 5, type: "subs", method: "card", start: "2026-12", createdAt: 3, ...o });
eq("cleanRecurring ok", sub({}), { id: "s1", name: "Music", amount: 21.99, currency: "SAR", day: 5, type: "subs", method: "card", start: "2026-12", end: null, last: null, createdAt: 3 });
eq("cleanRecurring tidies the name", sub({ name: "  Cloud \n storage  " }).name, "Cloud storage");
eq("cleanRecurring needs a name", sub({ name: "  " }), null);
eq("cleanRecurring needs an amount", sub({ amount: 0 }), null);
eq("cleanRecurring refuses day 0", sub({ day: 0 }), null);
eq("cleanRecurring refuses day 32", sub({ day: 32 }), null);
eq("cleanRecurring needs a start month", sub({ start: "2026-13" }), null);
eq("cleanRecurring: an end before the start is dropped", sub({ end: "2026-11" }).end, null);
eq("cleanRecurring keeps a valid end and last", [sub({ end: "2027-03", last: "2027-01" }).end, sub({ end: "2027-03", last: "2027-01" }).last], ["2027-03", "2027-01"]);
eq("cleanRecurring: the type defaults to subscriptions", sub({ type: "" }).type, "subs");
eq("cleanRecurring: euros kept, anything else is riyals", [sub({ currency: "EUR" }).currency, sub({ currency: "USD" }).currency], ["EUR", "SAR"]);
eq("recurringDate: its day", C.recurringDate({ day: 5 }, "2027-02"), "2027-02-05");
eq("recurringDate: day 31 in a short month", C.recurringDate({ day: 31 }, "2027-02"), "2027-02-28");
eq("recurringDate: day 30 in a leap February", C.recurringDate({ day: 30 }, "2028-02"), "2028-02-29");
eq("recurringDue: not before its day", C.recurringDue(sub({}), "2026-12-04"), []);
eq("recurringDue: on its day", C.recurringDue(sub({}), "2026-12-05"), [{ key: "2026-12", date: "2026-12-05" }]);
eq("recurringDue: once added, not again that month", C.recurringDue(sub({ last: "2026-12" }), "2026-12-31"), []);
eq("recurringDue: next month on its day", C.recurringDue(sub({ last: "2026-12" }), "2027-01-05"), [{ key: "2027-01", date: "2027-01-05" }]);
eq("recurringDue: catches up on months missed", C.recurringDue(sub({ last: "2026-12" }), "2027-04-02").map((d) => d.date), ["2027-01-05", "2027-02-05", "2027-03-05"]);
eq("recurringDue: day 31 follows the month's length", C.recurringDue(sub({ day: 31, start: "2027-01" }), "2027-04-30").map((d) => d.date), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
eq("recurringDue: nothing after its last month", C.recurringDue(sub({ last: "2026-12", end: "2027-01" }), "2027-06-30").map((d) => d.key), ["2027-01"]);
eq("recurringDue: starting next month waits", C.recurringDue(sub({ start: "2027-01" }), "2026-12-31"), []);
eq("recurringDue: at most 36 months at a time", C.recurringDue(sub({ start: "2020-01" }), "2026-12-31").length, 36);
const subs3 = [sub({}), C.cleanRecurring("s2", { name: "Cloud", amount: 3, currency: "EUR", day: 18, start: "2026-11" }), C.cleanRecurring("s3", { name: "Old", amount: 50, day: 1, start: "2026-01", end: "2026-10" }), C.cleanRecurring("s4", { name: "Later", amount: 70, day: 1, start: "2027-02" })];
eq("recurringTotal: running ones, in riyals", C.recurringTotal(subs3, "2026-12", "SAR", 4), { sum: 33.99, n: 2, missing: 0 });
eq("recurringTotal: without a rate the euro one is left out and counted", C.recurringTotal(subs3, "2026-12", "SAR", null), { sum: 21.99, n: 1, missing: 1 });
eq("recurringTotal: a later month includes the one that starts then", C.recurringTotal(subs3, "2027-02", "SAR", 4).n, 3);

// ----- the files of the copy on GitHub -----
const cdocs = { "tx2026/b": { type: "other", amount: 5, date: "2026-12-03", currency: "SAR" }, "tx2026/a": { date: "2026-11-30", amount: 7 }, "tx2026/c": { date: "2026-12-01", amount: 2 }, "tx2027/z": { amount: 1 },
  "methods/cash": { name: "Cash", kind: "cash" }, "meta/settings": { rate: 4.02 }, "recurring/s1": { name: "Music" }, "moves/m": { kind: "withdrawal" }, "debtlog/e": { debtId: "x" }, "debts/d": { name: "Loan" } };
const cfiles = C.splitDocs(cdocs);
eq("splitDocs: one file a month of expenses, one for the rest", Object.keys(cfiles), ["data/base.json", "data/tx/2026-11.json", "data/tx/2026-12.json", "data/tx/2027-00.json"]);
eq("splitDocs: a month file, one record a line, fields in a fixed order", cfiles["data/tx/2026-12.json"],
  '{"app":"FinTrack","format":1,"docs":{\n"tx2026/b":{"amount":5,"currency":"SAR","date":"2026-12-03","type":"other"},\n"tx2026/c":{"amount":2,"date":"2026-12-01"}\n}}\n');
eq("splitDocs: everything that is not an expense is in the base file", Object.keys(JSON.parse(cfiles["data/base.json"]).docs), ["debtlog/e", "debts/d", "meta/settings", "methods/cash", "moves/m", "recurring/s1"]);
eq("splitDocs: an expense without a date goes by the year of its record", Object.keys(JSON.parse(cfiles["data/tx/2027-00.json"]).docs), ["tx2027/z"]);
const cback = {}; for (const f in cfiles) Object.assign(cback, JSON.parse(cfiles[f]).docs);
eq("splitDocs: the files read back to the same records", C.docsMark(cback), C.docsMark(cdocs));
eq("splitDocs: with no records there is still the base file", C.splitDocs({}), { "data/base.json": C.EMPTY_FILE });
eq("EMPTY_FILE reads as a backup with no records", JSON.parse(C.EMPTY_FILE), { app: "FinTrack", format: 1, docs: {} });
eq("splitDocs: the same records give the same text whatever their order", JSON.stringify(C.splitDocs(Object.fromEntries(Object.entries(cdocs).reverse()))), JSON.stringify(cfiles));
eq("docsMark ignores the order of fields", C.docsMark({ a: { x: 1, y: [1, { p: 1, q: 2 }] } }), C.docsMark({ a: { y: [1, { q: 2, p: 1 }], x: 1 } }));
eq("docsMark sees a changed value", C.docsMark({ a: { x: 1 } }) !== C.docsMark({ a: { x: 2 } }), true);
eq("docsMark sees a removed record", C.docsMark({ a: { x: 1 }, b: { x: 1 } }) !== C.docsMark({ a: { x: 1 } }), true);
eq("textMark differs for different text", C.textMark("abc") !== C.textMark("abd"), true);
eq("textMark is steady", C.textMark("abc"), C.textMark("abc"));
eq("copyLabel: base", C.copyLabel("data/base.json"), "accounts and settings");
eq("copyLabel: a month", C.copyLabel("data/tx/2027-01.json"), "January 2027 expenses");
eq("copyLabel: no date", C.copyLabel("data/tx/2027-00.json"), "expenses of 2027 without a date");
// moving an expense to another month changes exactly two files
const moved = C.splitDocs({ ...cdocs, "tx2026/c": { date: "2026-11-29", amount: 2 } });
eq("an expense moved to another month changes those two files only", Object.keys(cfiles).filter((f) => moved[f] !== cfiles[f]), ["data/tx/2026-11.json", "data/tx/2026-12.json"]);
eq("a new expense changes one file", Object.keys(cfiles).filter((f) => C.splitDocs({ ...cdocs, "tx2026/n": { date: "2026-12-19", amount: 3 } })[f] !== cfiles[f]), ["data/tx/2026-12.json"]);

// the euro rate from the rate service (as Frankfurter answered on 20 December 2026: {"date":"2026-12-20","base":"EUR","quote":"SAR","rate":4.016})
const T = "2026-12-20";
eq("cleanRate: the service's answer", C.cleanRate({ date: "2026-12-20", base: "EUR", quote: "SAR", rate: 4.016 }, T), { rate: 4.016, date: "2026-12-20" });
eq("cleanRate: lower-case codes", C.cleanRate({ date: "2026-12-20", base: "eur", quote: "sar", rate: 4.016 }, T), { rate: 4.016, date: "2026-12-20" });
eq("cleanRate: rounded to 4 places", C.cleanRate({ date: T, base: "EUR", quote: "SAR", rate: 4.0159375 }, T), { rate: 4.0159, date: T });
eq("cleanRate: a day ahead (UTC edge) is fine", C.cleanRate({ date: "2026-12-21", base: "EUR", quote: "SAR", rate: 4 }, T), { rate: 4, date: "2026-12-21" });
eq("cleanRate: two days ahead is refused", C.cleanRate({ date: "2026-12-22", base: "EUR", quote: "SAR", rate: 4 }, T), null);
eq("cleanRate: an older day is fine", C.cleanRate({ date: "2026-12-18", base: "EUR", quote: "SAR", rate: 4.02 }, T), { rate: 4.02, date: "2026-12-18" });
eq("cleanRate: the other way round is refused", C.cleanRate({ date: T, base: "SAR", quote: "EUR", rate: 0.249 }, T), null);
eq("cleanRate: another currency is refused", C.cleanRate({ date: T, base: "EUR", quote: "USD", rate: 4.016 }, T), null);
eq("cleanRate: a rate as text is refused", C.cleanRate({ date: T, base: "EUR", quote: "SAR", rate: "4.016" }, T), null);
eq("cleanRate: an absurd rate is refused (low)", C.cleanRate({ date: T, base: "EUR", quote: "SAR", rate: 1.07 }, T), null);
eq("cleanRate: an absurd rate is refused (high)", C.cleanRate({ date: T, base: "EUR", quote: "SAR", rate: 40.16 }, T), null);
eq("cleanRate: not a number is refused", C.cleanRate({ date: T, base: "EUR", quote: "SAR", rate: NaN }, T), null);
eq("cleanRate: a bad date is refused", C.cleanRate({ date: "2026-02-30", base: "EUR", quote: "SAR", rate: 4 }, T), null);
eq("cleanRate: a list is refused", C.cleanRate([{ date: T, base: "EUR", quote: "SAR", rate: 4 }], T), null);
eq("cleanRate: an error answer is refused", C.cleanRate({ message: "not found" }, T), null);
eq("cleanRate: nothing is refused", C.cleanRate(null, T), null);
const got20 = { rate: 4.016, date: "2026-12-20" }, got21 = { rate: 4.03, date: "2026-12-21" };
eq("rateTakes: the built-in rate gives way", C.rateTakes({ rate: 4.02, rateDate: "2026-12-18" }, got20, false), true);
eq("rateTakes: a rate saved before this version gives way, even of the same day", C.rateTakes({ rate: 4.1, rateDate: "2026-12-20" }, got20, false), true);
eq("rateTakes: no rate yet", C.rateTakes(null, got20, false), true);
eq("rateTakes: a fetched rate stays for its whole day", C.rateTakes({ rate: 4.01, rateDate: "2026-12-20", rateFrom: "auto" }, got20, false), false);
eq("rateTakes: a fetched rate gives way to a later day", C.rateTakes({ rate: 4.016, rateDate: "2026-12-20", rateFrom: "auto" }, got21, false), true);
eq("rateTakes: never to an older day by itself", C.rateTakes({ rate: 4.03, rateDate: "2026-12-21", rateFrom: "auto" }, got20, false), false);
eq("rateTakes: a typed rate stays on its day", C.rateTakes({ rate: 4.1, rateDate: "2026-12-20", rateFrom: "typed" }, got20, false), false);
eq("rateTakes: a typed rate gives way to a later day", C.rateTakes({ rate: 4.1, rateDate: "2026-12-20", rateFrom: "typed" }, got21, false), true);
eq("rateTakes: by hand, a typed rate gives way at once", C.rateTakes({ rate: 4.1, rateDate: "2026-12-20", rateFrom: "typed" }, got20, true), true);
eq("rateTakes: by hand, the same fetched rate changes nothing", C.rateTakes({ rate: 4.016, rateDate: "2026-12-20", rateFrom: "auto" }, got20, true), false);
eq("rateTakes: by hand, a newer value of the same day replaces it", C.rateTakes({ rate: 4.01, rateDate: "2026-12-20", rateFrom: "auto" }, got20, true), true);
eq("rateTakes: no answer changes nothing", C.rateTakes({ rate: 4.02, rateDate: "2026-12-18" }, null, true), false);
eq("rateDue: the built-in rate", C.rateDue({ rate: 4.02, rateDate: "2026-12-18" }, T), true);
eq("rateDue: no settings", C.rateDue(null, T), true);
eq("rateDue: yesterday's fetched rate", C.rateDue({ rate: 4.01, rateDate: "2026-12-19", rateFrom: "auto" }, T), true);
eq("rateDue: today's fetched rate", C.rateDue({ rate: 4.016, rateDate: T, rateFrom: "auto" }, T), false);
eq("rateDue: a rate typed today", C.rateDue({ rate: 4.1, rateDate: T, rateFrom: "typed" }, T), false);
eq("rateDue: a rate typed in Riyadh before 3 in the morning (a day ahead of UTC)", C.rateDue({ rate: 4.1, rateDate: "2026-12-21", rateFrom: "typed" }, T), false);
eq("rateDue: a rate typed yesterday", C.rateDue({ rate: 4.1, rateDate: "2026-12-19", rateFrom: "typed" }, T), true);

const r2 = (x) => Math.round(x * 100) / 100;
// a credit card: each purchase adds what it cost less the cashback it earns (the bank credits it onto the card)
const cc1 = { id: "c1", kind: "credit", currency: "SAR", cbBase: 2.5, cbHigh: 5, cbTypes: ["eatout"], cbCap: null, startBalance: 1000, startDate: "2026-12-01", createdAt: 0 };
const cxs = [
  { id: "t1", method: "c1", amount: 100, currency: "SAR", type: "groceries", date: "2026-12-02", cb: 2.5, rate: 4, createdAt: 1 },
  { id: "t2", method: "c1", amount: 200, currency: "SAR", type: "eatout", date: "2026-12-03", cb: 5, rate: 4, createdAt: 2 },
  { id: "t3", method: "c1", amount: 50, currency: "EUR", type: "travel", date: "2026-12-04", cb: 2.5, rate: 4, createdAt: 3 },
  { id: "t4", method: "c1", amount: 80, currency: "SAR", type: "groceries", date: "2026-12-05", cb: 2.5, cbFix: 3, rate: 4, createdAt: 4 },
  { id: "t5", method: "c1", amount: 50, currency: "SAR", type: "groceries", date: "2026-12-06", rate: 4, createdAt: 5 },
  { id: "t6", method: "other", amount: 999, currency: "SAR", type: "groceries", date: "2026-12-06", cb: 5, rate: 4, createdAt: 6 },
  { id: "t7", method: "c1", amount: 999, currency: "SAR", type: "groceries", date: "2026-11-30", cb: 5, rate: 4, createdAt: 7 },
];
const cch1 = C.cardCharges(cxs, cc1, 4.02);
eq("card: each purchase adds its cost less its cashback", cch1.list.map((x) => [x.id, x.amount, x.gross, x.cb]), [["t1", 97.5, 100, 2.5], ["t2", 190, 200, 10], ["t3", 195, 200, 5], ["t4", 77, 80, 3], ["t5", 50, 50, 0]]);
const ctl1 = C.timeline(cc1, [{ id: "p1", debtId: "c1", kind: "payment", amount: 500, date: "2026-12-10", balanceAfter: null, createdAt: 9 }], cch1.list);
eq("card: owed is the start, plus purchases less cashback, minus payments", ctl1.balance, 1109.5);
eq("card: what was spent on it stays the full cost", ctl1.charged, 630);
eq("card: the cashback taken off equals the month's cashback earned", r2(cch1.list.reduce((a, x) => a + x.cb, 0)), C.cashbackMonth(cxs, new Map([["c1", cc1]]), "2026-12", "SAR", 4.02).by.get("c1").earned);
const cc1cap = { ...cc1, cbCap: 12 }, cch2 = C.cardCharges(cxs.concat([{ id: "t8", method: "c1", amount: 100, currency: "SAR", type: "groceries", date: "2027-01-02", cb: 2.5, rate: 4, createdAt: 8 }]), cc1cap, 4.02);
eq("card with a monthly cap: purchases earn in date order until the cap is used", cch2.list.map((x) => [x.id, x.cb]), [["t1", 2.5], ["t2", 9.5], ["t3", 0], ["t4", 0], ["t5", 0], ["t8", 2.5]]);
eq("card with a cap: never more off in a month than the cap, and the same as the month's cashback", r2(cch2.list.filter((x) => x.date < "2027").reduce((a, x) => a + x.cb, 0)), C.cashbackMonth(cxs, new Map([["c1", cc1cap]]), "2026-12", "SAR", 4.02).by.get("c1").earned);
eq("card: a statement balance still replaces the figure", C.timeline(cc1, [{ id: "b1", debtId: "c1", kind: "balance", amount: 0, date: "2026-12-04", balanceAfter: 1300, createdAt: 3.5 }], cch1.list).balance, 1300 + 77 + 50);
eq("card: cashback typed above the cost takes off no more than the cost", C.cardCharges([{ id: "x", method: "c1", amount: 10, currency: "SAR", type: "groceries", date: "2026-12-02", cbFix: 25, rate: 4, createdAt: 1 }], cc1, 4).list[0].amount, 0);

// ----- net worth, worked out by hand at 4 riyals to the euro -----
eq("scale below zero: zero is a mark", C.niceSpan(-32000, 0, 3), { min: -40000, max: 0, step: 20000, ticks: [-40000, -20000, 0] });
eq("scale on both sides of zero", C.niceSpan(-500, 1500, 3), { min: -1000, max: 2000, step: 1000, ticks: [-1000, 0, 1000, 2000] });
eq("scale with nothing negative is the plain one", C.niceSpan(0, 1500, 3), { min: 0, ...C.niceScale(1500, 3) });
eq("scale of nothing", C.niceSpan(0, 0, 3), { min: 0, max: 1, step: 1, ticks: [0, 1] });
const nwItems = [
  { side: "have", group: "bank", currency: "SAR", start: 5000, since: "2027-01-01", balance: 19200, points: [{ kind: "start", date: "2027-01-01", balance: 0 }, { kind: "balance", date: "2027-01-01", balance: 5000 }, { kind: "tin", date: "2027-01-25", balance: 14400 }, { kind: "tin", date: "2027-02-25", balance: 19200 }] },
  { side: "have", group: "bank", currency: "EUR", start: 500, since: "2027-02-10", balance: 600, points: [{ kind: "start", date: "2027-02-10", balance: 0 }, { kind: "balance", date: "2027-02-10", balance: 500 }, { kind: "tin", date: "2027-02-12", balance: 900 }, { kind: "pout", date: "2027-03-10", balance: 600 }] },
  { side: "owe", group: "loans", currency: "EUR", start: 20000, since: "2027-01-01", balance: 19200, points: [{ kind: "start", date: "2027-01-01", balance: 20000 }, { kind: "payment", date: "2027-02-15", balance: 19500 }, { kind: "payment", date: "2027-03-10", balance: 19200 }] },
];
const nwNow = C.netAt(nwItems, null, "SAR", 4);
eq("net worth now: have less owe, below zero", [nwNow.have, nwNow.owe, nwNow.net, nwNow.missing], [21600, 76800, -55200, 0]);
eq("net worth: each part adds its accounts", [nwNow.by.get("bank"), nwNow.by.get("loans")], [21600, 76800]);
eq("net worth in euros is the same figure at the same rate", C.netAt(nwItems, null, "EUR", 4).net, -13800);
eq("net worth on a past day: the euro account counts with its first balance before it was added", C.netAt(nwItems, "2027-01-31", "SAR", 4).have, 14400 + 2000);
eq("net worth: an entry of that very day counts", C.netAt(nwItems, "2027-02-15", "SAR", 4).owe, 78000);
eq("net worth month by month: month ends, then now", C.netSeries(nwItems, "2027-03-15", "SAR", 4, 12).map((x) => [x.key, x.net]), [["2027-01", 16400 - 80000], ["2027-02", 22800 - 78000], ["2027-03", -55200]]);
eq("net worth month by month: no more months than asked for", C.netSeries(nwItems, "2028-06-15", "SAR", 4, 12).map((x) => x.key).filter((k, i, a) => i === 0 || i === a.length - 1), ["2027-07", "2028-06"]);
eq("net worth: adding an account does not move the past or the present apart", (() => { const more = nwItems.concat([{ side: "have", group: "cash", currency: "SAR", start: 300, since: "2027-03-15", balance: 300, points: [{ kind: "start", date: "2027-03-15", balance: 0 }, { kind: "balance", date: "2027-03-15", balance: 300 }] }]); const a = C.netSeries(nwItems, "2027-03-15", "SAR", 4, 12), b = C.netSeries(more, "2027-03-15", "SAR", 4, 12); return b.map((x, i) => x.net - a[i].net); })(), [300, 300, 300]);
eq("net worth without a euro rate says what it could not count", C.netAt(nwItems, null, "SAR", null).missing, 2);
eq("net worth of nothing", [C.netAt([], null, "SAR", 4).net, C.netSeries([], "2027-03-15", "SAR", 4, 12)], [0, []]);

// ----- changes left in the repository -----
const chg = (changes, more) => JSON.stringify({ app: "FinTrack", format: 1, kind: "changes", title: "Two loans out of one", changes, ...(more || {}) });
const wasLoan = { name: "Loan", currency: "EUR", startBalance: 6000, original: 6000, startDate: "2026-12-22" };
const two = [{ path: "debts/a1", was: wasLoan, set: { ...wasLoan, name: "Loan 1", startBalance: 5000 } }, { path: "methods/c1", was: null, set: { kind: "credit", name: "Card", currency: "EUR", startBalance: 1000 } }];
eq("cleanChange reads a file of changes", C.cleanChange(chg(two)), { title: "Two loans out of one", changes: two });
eq("cleanChange: a removal, and one with nothing said about what was there", C.cleanChange(chg([{ path: "tx2026/x1", was: { amount: 5 }, set: null }, { path: "meta/plan", set: { total: 2000 } }])).changes.map((c) => [c.path, c.was === undefined, c.set]), [["tx2026/x1", false, null], ["meta/plan", true, { total: 2000 }]]);
eq("cleanChange: a title of its own when there is none, a long one cut", [C.cleanChange(chg(two, { title: "" })).title, C.cleanChange(chg(two, { title: "x".repeat(200) })).title.length, C.cleanChange(chg(two, { title: "  a \n b " })).title], ["Changes", 90, "a b"]);
eq("cleanChange refuses what is not such a file", ["", "{", "null", "[]", "{}", JSON.stringify({ app: "FinTrack", format: 1, docs: {} }), chg(two, { app: "Other" }), chg(two, { format: 2 }), chg(two, { kind: "backup" }), chg([]), chg("x"), chg(Array.from({ length: 501 }, (_, i) => ({ path: "tx2026/t" + i, set: {} })))].map(C.cleanChange), Array(12).fill(null));
eq("cleanChange refuses the whole file for one odd entry", [{ path: "other/x", set: {} }, { path: "debts/", set: {} }, { path: "debts/a/b", set: {} }, { path: "debts/../x y", set: {} }, { path: "tx26/x", set: {} }, { path: 5, set: {} }, { path: "debts/a", set: [] }, { path: "debts/a", set: "x" }, { path: "debts/a" }, { path: "debts/a", was: "x", set: {} }, { path: "debts/a1", set: {} }, null].map((c) => C.cleanChange(chg([...two, c]))), Array(12).fill(null));
const at = (docs) => (p) => docs[p];
const ch2 = C.cleanChange(chg(two));
eq("changePlan: records as expected are to be written", C.changePlan(ch2, at({ "debts/a1": wasLoan })), { apply: [["debts/a1", two[0].set], ["methods/c1", two[1].set]], same: 0, clash: [] });
eq("changePlan: the order of the fields does not matter", C.changePlan(ch2, at({ "debts/a1": Object.fromEntries(Object.entries(wasLoan).reverse()) })).apply.length, 2);
eq("changePlan: records already as wanted are left alone", C.changePlan(ch2, at({ "debts/a1": two[0].set, "methods/c1": two[1].set })), { apply: [], same: 2, clash: [] });
eq("changePlan: half done already", C.changePlan(ch2, at({ "debts/a1": two[0].set })), { apply: [["methods/c1", two[1].set]], same: 1, clash: [] });
eq("changePlan: one record that moved on stops all of it", C.changePlan(ch2, at({ "debts/a1": { ...wasLoan, startBalance: 5900 } })), { apply: [], same: 0, clash: ["debts/a1"] });
eq("changePlan: a record where none was expected stops it too", C.changePlan(ch2, at({ "debts/a1": wasLoan, "methods/c1": { name: "x" } })), { apply: [], same: 0, clash: ["methods/c1"] });
eq("changePlan: a removal", [C.changePlan(C.cleanChange(chg([{ path: "tx2026/x1", was: { amount: 5 }, set: null }])), at({ "tx2026/x1": { amount: 5 } })).apply, C.changePlan(C.cleanChange(chg([{ path: "tx2026/x1", was: { amount: 5 }, set: null }])), at({})).same], [[["tx2026/x1", undefined]], 1]);
eq("changePlan: with nothing said about what was there, it is written over", C.changePlan(C.cleanChange(chg([{ path: "meta/plan", set: { total: 2 } }])), at({ "meta/plan": { total: 1 } })).apply, [["meta/plan", { total: 2 }]]);

// ----- an expense written down outside the app -----
const slip = (o) => JSON.stringify({ app: "FinTrack", format: 1, kind: "expense", amount: 45.5, currency: "SAR", date: "2026-12-27", ...o });
eq("cleanSent reads an expense", C.cleanSent("w1", slip({ type: "groceries", method: "m1", note: "  Two \n words ", at: 1797900000000.4 })), { id: "w1", amount: 45.5, currency: "SAR", date: "2026-12-27", type: "groceries", method: "m1", methodCurrency: "SAR", note: "Two words", at: 1797900000000 });
eq("cleanSent: type, method, note and moment may be missing", C.cleanSent("w1", slip({ currency: "EUR" })), { id: "w1", amount: 45.5, currency: "EUR", date: "2026-12-27", type: "", method: "", methodCurrency: "EUR", note: "", at: 0 });
eq("cleanSent: the account's currency as it is said, or else the expense's own", [{ methodCurrency: "SAR" }, { methodCurrency: "EUR" }, {}, { methodCurrency: "USD" }, { methodCurrency: 5 }].map((o) => C.cleanSent("w1", slip({ currency: "EUR", method: "credit", ...o })).methodCurrency), ["SAR", "EUR", "EUR", "EUR", "EUR"]);
eq("cleanSent rounds to cents and cuts long words", (() => { const r = C.cleanSent("w1", slip({ amount: 10.005, note: "x".repeat(99), type: "y".repeat(99), at: "soon" })); return [r.amount, r.note.length, r.type.length, r.at]; })(), [10.01, 60, 40, 0]);
eq("cleanSent refuses what is not an expense", ["", "{", "null", "[]", "5", slip({ app: "Other" }), slip({ format: 2 }), slip({ kind: "changes" }), slip({ amount: 0 }), slip({ amount: 0.004 }), slip({ amount: -5 }), slip({ amount: "45" }), slip({ amount: 1e7 }), slip({ currency: "USD" }), slip({ currency: undefined }), slip({ date: "2026-02-30" }), slip({ date: undefined })].map((t) => C.cleanSent("w1", t)), Array(17).fill(null));
eq("the names an expense file can have", ["w-1.json", "w20261227.json", "abcdef.json", "a.b.c.d.json", "w 12345.json", "w-123456.txt", "x".repeat(61) + ".json", "../w12345.json"].map((n) => C.SENT_FILE.test(n)), [false, true, true, false, false, false, false, false]);
const some = [{ id: "a1", name: "Main" }, { id: "main", name: "Other one" }];
{ const pays = [{ id: "debit", kind: "debit", name: "Bank", currency: "SAR" }, { id: "x1", kind: "credit", name: "Euro card", currency: "EUR" }, { id: "x2", kind: "credit", name: "Blue card", currency: "SAR" }, { id: "x3", kind: "credit", name: "Red card", currency: "SAR" }, { id: "x4", kind: "debit", name: "Euro bank", currency: "EUR" }], who = (said, cur) => { const m = C.paidBy(pays, said, cur); return m && m.id; };
  eq("paidBy: by id, by name, then the first of that kind in that currency", [who("x3", "SAR"), who("red CARD", "SAR"), who("credit", "SAR"), who("credit", "EUR"), who("debit", "SAR")], ["x3", "x3", "x2", "x1", "debit"]);
  eq("paidBy: an id wins over a kind of the same word", who("debit", "EUR"), "debit");
  eq("paidBy: nothing that fits, nothing said", [who("cash", "SAR"), who("gone", "SAR"), who("", "SAR"), C.paidBy([], "credit", "SAR")], [null, null, null, null]); }
eq("meant: by id first, then by name in any case, or nothing", [C.meant(some, "main").id, C.meant(some, "MAIN").id, C.meant(some, "other ONE").id, C.meant(some, "none"), C.meant(some, "")], ["main", "a1", "main", null, null]);

// ----- what a debt costs, and the plan -----
const T1 = { rate: 12, tax: 4, pay: 100, day: 10, end: null, days: false, st: null };
eq("cleanTerms keeps what a bank states", C.cleanTerms({ rate: "8.25", tax: 4, pay: "210.40", day: 12, end: "2031-06-12", days: 1, st: "16", other: 5 }), { rate: 8.25, tax: 4, pay: 210.4, day: 12, end: "2031-06-12", days: true, st: 16 });
eq("cleanTerms: a rate and a monthly amount are enough, or a rate and the last date", [C.cleanTerms({ rate: 5, pay: 50 }), C.cleanTerms({ rate: 0, end: "2030-05-31" })], [{ rate: 5, tax: 0, pay: 50, day: 1, end: null, days: false, st: null }, { rate: 0, tax: 0, pay: null, day: 31, end: "2030-05-31", days: false, st: null }]);
eq("cleanTerms refuses what gives no plan", [null, {}, { pay: 50 }, { rate: "", pay: 50 }, { rate: null, pay: 5 }, { rate: -1, pay: 50 }, { rate: 101, pay: 5 }, { rate: 5 }, { rate: 5, pay: 0 }, { rate: 5, end: "soon" }, { rate: "x", pay: 5 }].map(C.cleanTerms), Array(11).fill(null));
eq("a loan carries its terms, one without has no such field", [C.cleanDebt("a", { startBalance: 10, startDate: "2027-01-01", terms: T1 }).terms, "terms" in C.cleanDebt("a", { startBalance: 10, startDate: "2027-01-01", terms: {} })], [T1, false]);
eq("only a credit card carries terms", [C.cleanMethod("c", { kind: "credit", startDate: "2027-01-01", terms: T1 }).terms, "terms" in C.cleanMethod("b", { kind: "debit", terms: T1 })], [T1, false]);
near("interest for a month, with its tax", C.interestFor(1000, T1, "2027-01-10", "2027-02-10"), 10.4, 1e-9);
near("interest by days: 31 over 360", C.interestFor(1000, { ...T1, days: true }, "2027-01-10", "2027-02-10"), 1000 * 0.12 * 31 / 360 * 1.04, 1e-9);
eq("no interest backwards", [C.interestFor(1000, T1, "2027-02-10", "2027-02-10"), C.interestFor(1000, T1, "2027-03-10", "2027-02-10")], [0, 0]);
const pts = (...x) => x.map(([kind, date]) => ({ kind, date }));
eq("interest runs from the last payment day before a balance", [C.interestFrom(pts(["start", "2026-12-22"]), T1), C.interestFrom(pts(["start", "2026-12-10"]), T1), C.interestFrom(pts(["start", "2026-12-09"]), T1)], ["2026-12-10", "2026-12-10", "2026-11-10"]);
eq("with a statement day, a balance after it holds the interest to the next payment day", ["2026-12-16", "2026-12-17", "2027-01-03", "2027-01-04"].map((x) => C.interestFrom(pts(["start", x]), { ...T1, day: 4, st: 17 })), ["2026-12-04", "2027-01-04", "2027-01-04", "2027-01-04"]);
eq("a payment settles it to its day, but not back before what is in the balance", [C.interestFrom(pts(["start", "2026-12-22"], ["payment", "2027-01-12"]), T1), C.interestFrom(pts(["start", "2026-12-22"], ["payment", "2027-01-02"]), { ...T1, day: 4, st: 17 }), C.interestFrom(pts(["start", "2026-12-22"], ["payment", "2027-01-12"], ["charge", "2027-01-20"], ["balance", "2027-02-20"]), T1)], ["2027-01-12", "2027-01-04", "2027-02-10"]);
eq("the monthly amount from the last date: twelve equal payments", C.termPay(1200, { ...T1, rate: 0, pay: null, end: "2027-12-10" }, "2026-12-24"), 100);
near("the monthly amount from the last date, with interest", C.termPay(1000, { ...T1, tax: 0, pay: null, end: "2027-12-10" }, "2026-12-24"), 1000 * 0.01 / (1 - Math.pow(1.01, -12)), 0.006);
const one = (b, t, o) => C.planRun([{ id: "a", balance: b, terms: { ...T1, ...t } }], { today: "2026-12-24", ...o });
eq("a debt with no interest: as many months as it takes", (() => { const r = one(1000, { rate: 0 }); return [r.free, r.months, r.cost, r.ends, r.points.length, r.points[1], r.points[10]]; })(), ["2027-10", 11, 0, { a: "2027-10" }, 12, { key: "2026-12", owed: 1000 }, { key: "2027-09", owed: 100 }]);
near("what is paid is what was owed plus the interest", (() => { const r = one(1000, { rate: 12, tax: 0 }); let b = 1000, paid = 0; while (b > 0.004) { const p = Math.min(100, b * 1.01); b = b * 1.01 - p; paid += p; } return paid - 1000 - r.cost; })(), 0, 0.006);
eq("a payment day still to come this month is taken", [one(1000, { rate: 0, day: 28 }).points[1].owed, one(1000, { rate: 0, day: 24 }).points[1].owed, one(1000, { rate: 0, day: 31 }).points[1].owed], [900, 1000, 900]);
eq("the last date clears what is left", (() => { const r = one(1000, { end: "2027-03-10" }); return [r.free, r.ends.a]; })(), ["2027-03", "2027-03"]);
eq("payments that do not cover the interest never end", (() => { const r = one(20000, { rate: 24 }); return [r.free, r.months, r.ends]; })(), [null, 600, {}]);
eq("nothing owed", (() => { const r = one(0, {}); return [r.free, r.months, r.cost, r.ends]; })(), ["2026-12", 0, 0, { a: "2026-12" }]);
const pair = [{ id: "low", balance: 1000, terms: { ...T1, rate: 5, tax: 0, pay: 50, day: 5 } }, { id: "high", balance: 1000, terms: { ...T1, rate: 20, tax: 0, pay: 50, day: 25 } }];
eq("what is over goes to the highest rate first", (() => { const r = C.planRun(pair, { today: "2027-01-01", total: 500, from: "2027-01" }); return [r.ends.high < r.ends.low, r.ends, r.free]; })(), [true, { high: "2027-03", low: "2027-05" }, "2027-05"]);
eq("what was already paid this month counts in the total", [0, 400].map((paid) => C.planRun(pair, { today: "2027-01-26", total: 500, from: "2027-01", paid }).points[1].owed), [1500, 1900]);
eq("before the month it counts from, only the payments", C.planRun(pair, { today: "2027-01-01", total: 500, from: "2027-02" }).points[1].owed > 1900, true);
eq("debtPlan: from this month up to the 20th, then from the next", ["2027-01-20", "2027-01-21", "2027-12-31"].map((d) => C.debtPlan(pair, d, 500, 0).from), ["2027-01", "2027-02", "2028-01"]);
eq("debtPlan: no more than the payments is no plan", [null, 0, 99, 100].map((v) => { const r = C.debtPlan(pair, "2027-01-01", v, 0); return [r.more, r.min, r.saved, r.sooner]; }), Array(4).fill([false, 100, 0, 0]));
eq("debtPlan: what is saved and how much sooner", (() => { const r = C.debtPlan(pair, "2027-01-01", 500, 0); return [r.more, r.base.free, r.plan.free, r.sooner, r.saved === C.round2(r.base.cost - r.plan.cost), r.saved > 0]; })(), [true, "2029-01", "2027-05", 20, true, true]);
eq("debtPlan: a debt paid off is left out of the monthly amount", C.debtPlan([...pair, { id: "z", balance: 0, terms: T1 }], "2027-01-01", null, 0).min, 100);
eq("a payment with interest worked out takes off the rest", C.timeline({ id: "a", startBalance: 1000, startDate: "2027-01-01" }, [C.cleanEntry("p", { debtId: "a", kind: "payment", amount: 100, add: 10.4, date: "2027-02-10", createdAt: 1 })]).points[1], { id: "p", kind: "payment", date: "2027-02-10", amount: 100, balance: 910.4, interest: 10.4, createdAt: 1 });
eq("a balance typed after a payment wins over the interest worked out", ["add" in C.cleanEntry("p", { debtId: "a", kind: "payment", amount: 100, add: 10, balanceAfter: 905, date: "2027-02-10" }), "add" in C.cleanEntry("p", { debtId: "a", kind: "payment", amount: 100, add: -1, date: "2027-02-10" }), "add" in C.cleanEntry("p", { debtId: "a", kind: "balance", add: 3, balanceAfter: 905, date: "2027-02-10" })], [false, false, false]);
eq("the month in one line for a widget: types in order, nothing without spending, days up to the last one", (() => { const txs = [["2027-01-02", 10.005, "SAR", "eatout"], ["2027-01-05", 2, "EUR", "groceries"], ["2027-01-05", 1.2, "SAR", "zebra"], ["2026-12-31", 99, "SAR", "eatout"]].map(([date, amount, currency, type]) => ({ date, amount, currency, type, rate: 4 }));
  return JSON.parse(C.monthNote(C.summarize(txs, "2027-01", "SAR", 4, 0, (id) => (id === "zebra" ? "other" : id)), "SAR", { paid: 300.004, cur: "EUR" }, 4, 17, [C.cleanMethod("debit", { kind: "debit", name: "Main bank", currency: "SAR", cbBase: 1, createdAt: 5 }), C.cleanMethod("k2", { kind: "cash", currency: "EUR", createdAt: 6 })])); })(), { fintrack: 1, month: "2027-01", currency: "SAR", types: { eatout: 10.01, groceries: 8, other: 1.2 }, days: [0, 10.01, 0, 0, 9.2], paid: 300, paidIn: "EUR", rate: 4, seen: 17, accounts: [{ id: "debit", name: "Main bank", kind: "debit", cur: "SAR" }, { id: "k2", name: "Cash", kind: "cash", cur: "EUR" }] });
eq("an empty month and no debts", JSON.parse(C.monthNote(C.summarize([], "2027-02", "EUR", null, 0, (x) => x), "EUR", null, null, undefined)), { fintrack: 1, month: "2027-02", currency: "EUR", types: {}, days: [], paid: null, paidIn: null, rate: null, seen: 0, accounts: [] });
eq("in one line, which starts the way a widget looks for it", (() => { const s = C.monthNote(C.summarize([], "2027-02", "EUR", null, 0, (x) => x), "EUR", null, null, 0); return [s.includes("\n"), s.startsWith('{"fintrack":1,')]; })(), [false, true]);

// ----- the line that hands the copy to another FinTrack -----
const lk = C.linkLine("name/fintrack-data", "key_" + "A1b2".repeat(20), { display: "EUR", method: "m-1", moveFrom: "", cur: null, other: "x", drawFrom: "y".repeat(61) });
eq("the connection in one line, and back: repository, key and the choices it knows", C.readLink(lk), { repo: "name/fintrack-data", key: "key_" + "A1b2".repeat(20), prefs: { display: "EUR", method: "m-1", moveFrom: "" } });
eq("one word with nothing that a message or a keyboard would change", [/^fintrack-connection:[A-Za-z0-9_-]+$/.test(lk), lk.length < 4000], [true, true]);
eq("it survives blanks around it", [" " + lk, lk + "\n", "\n " + lk + " "].map((t) => (C.readLink(t) || {}).repo), Array(3).fill("name/fintrack-data"));
eq("any length of key, so that every end of the encoding is met", [8, 9, 10, 11, 93, 400].every((n) => (C.readLink(C.linkLine("a/b", "k".repeat(n), {})) || {}).key === "k".repeat(n)), true);
eq("letters outside plain ones are kept", C.readLink(C.linkLine("a/b", "key", { method: "\u00e7\u0645\ud83d\ude00" })).prefs, { method: "\u00e7\u0645\ud83d\ude00" });
eq("no choices is fine", C.readLink(C.linkLine("a/b", "key")), { repo: "a/b", key: "key", prefs: {} });
eq("anything else is not a connection", ["", null, undefined, "key_plain", lk.slice(0, -9), lk + " and more", lk.replace("fintrack", "other"), "fintrack-connection:", "fintrack-connection:!!!!!!!!", "fintrack-connection:" + Buffer.from('{"repo":"a/b"}').toString("base64url"), "fintrack-connection:" + Buffer.from('{"repo":"","key":""}').toString("base64url"), "fintrack-connection:" + Buffer.from('{"repo":1,"key":2,"x":3}').toString("base64url"), "fintrack-connection:" + Buffer.from('["a","b","c"]').toString("base64url"), "fintrack-connection:" + "A".repeat(4001)].map(C.readLink), Array(14).fill(null));

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
