/**
 * 28-12-2026 (plant: "yeh loss kahan, kaise, kyun hua, kis time se — bata do, aur drill down ho"): why a budget department is over or under.
 * The difference is split into reasons that add up to it exactly:
 *   wages   people     (days worked on working days − the budget's man-days) × the budget's day wage
 *           fullday    a half day or a weekday off paid as a whole day (as the MIS pays it)
 *           sunwage    a Sunday / holiday worked: the day itself (the budget has none)
 *           rate       a day costs more / less than the budget's day wage (BASIC, cadre, charges)
 *   OT      othours    OT hours on working days − the budget's × the budget's OT hour
 *           sunot      OT hours on Sundays / holidays
 *           otrate     an OT hour costs more / less than the budget's
 */
import { colDay } from './budget';
import { dayPay } from './attendance';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const WHY = {
  othours: ['OT hours on working days', 'ot'], sunot: ['OT on Sundays / holidays', 'ot'], otrate: ['Price of an OT hour', 'ot'],
  people: ['People on working days', 'wage'], fullday: ['Half days / weekly offs paid as a full day', 'wage'], sunwage: ['Sunday / holiday worked — the day paid', 'wage'], rate: ['Pay of a person a day', 'wage'],
};
/** one person's day: { p present, paid, ot, w ₹, o ₹ } */
export function costDay(p, d) {
  const v = p.x?.[d]; if (!v) return { p: 0, paid: 0, ot: 0, w: 0, o: 0 };
  const pay = dayPay(v[4]), ot = n(v[5]);
  if (p.mc) { const m = p.mc[d] || { w: 0, o: 0 }; return { p: pay, paid: m.w > 0 ? 1 : 0, ot, w: m.w, o: m.o }; }
  const c = p.rt; return { p: pay, paid: pay, ot, w: c && n(c.wDiv) ? (n(c.wage) / n(c.wDiv)) * pay : 0, o: c && n(c.otDiv) ? (n(c.otRate) / n(c.otDiv) / 8) * ot * (n(c.otX) || 1) : 0 };
}
/** the people of a department row (attVsBudget row of placed people) */
export const peopleOfRow = (row, persons) => { if (row.unplaced) return (persons || []).filter((p) => String(p.d || '').replace('@', '') === ''); const ids = new Set((row.depts || []).map((d) => `@${d.id}`)); return (persons || []).filter((p) => ids.has(p.d)); };

/** → { bud, act, v, reasons: [{ k, rs, wage|ot }], days: [{ date, work, bud, act, v, cum, p, paid, ot, w, o, half }], people: [{ p, days, ot, sunOt, w, o, rs }], q: { … figures of the text } } */
export function whyOf(depts, persons, workDays, dates) {
  const W = new Set(workDays); const cols = (depts || []).flatMap((d) => d.cols || []).map((c) => ({ ...colDay(c), h: n(c.qty) * n(c.ot) }));
  const day = cols.reduce((a, c) => ({ q: a.q + c.q, w: a.w + c.wage, o: a.o + c.ot, h: a.h + c.h }), { q: 0, w: 0, o: 0, h: 0 }); const wd = workDays.length;
  const T = { pW: 0, paidW: 0, wW: 0, wS: 0, paidS: 0, hW: 0, hS: 0, o: 0 }; const people = []; const D = new Map(dates.map((d) => [d, { date: d, work: W.has(d), p: 0, paid: 0, ot: 0, w: 0, o: 0, otP: 0, wo: 0, woRs: 0 }]));
  for (const p of persons || []) {
    const s = { p, days: 0, paid: 0, ot: 0, sunOt: 0, w: 0, o: 0 };
    for (const d of Object.keys(p.x || {})) {
      const y = D.get(d); if (!y) continue; if (p.wo?.[d]) { y.wo += 1; y.woRs += p.wo[d]; } const c = costDay(p, d); if (!c.p && !c.paid && !c.ot && !c.w && !c.o) continue;
      y.p += c.p; y.paid += c.paid; y.ot += c.ot; y.w += c.w; y.o += c.o; if (c.ot > 0) y.otP += 1; s.days += c.p; s.paid += c.paid; s.ot += c.ot; s.w += c.w; s.o += c.o; T.o += c.o;
      if (y.work) { T.pW += c.p; T.paidW += c.paid; T.wW += c.w; T.hW += c.ot; } else { T.wS += c.w; T.paidS += c.paid; T.hS += c.ot; s.sunOt += c.ot; }
    }
    if (s.paid || s.ot || s.w || s.o) people.push({ ...s, rs: s.w + s.o });
  }
  const paid = T.paidW + T.paidS, H = T.hW + T.hS, mb = day.q * wd, hb = day.h * wd;
  const rb = day.q ? day.w / day.q : T.paidW ? T.wW / T.paidW : 0, ob = day.h ? day.o / day.h : H ? T.o / H : 0;
  const rs = { people: (T.pW - mb) * rb, fullday: (T.paidW - T.pW) * rb, sunwage: T.wS, rate: T.wW - T.paidW * rb, othours: (T.hW - hb) * ob, sunot: T.hS * ob, otrate: T.o - H * ob };
  // no OT in the budget: its hours have no budget price — the whole OT is hours
  let cum = 0; const days = [...D.values()].map((y) => { const bud = y.work ? day.w + day.o : 0, act = y.w + y.o; cum += act - bud; return { ...y, bud, act, v: act - bud, cum }; });
  const bud = (day.w + day.o) * wd, act = T.wW + T.wS + T.o;
  return { bud, act, v: act - bud, reasons: Object.entries(rs).map(([k, v]) => ({ k, rs: v, name: WHY[k][0], of: WHY[k][1] })).sort((a, b) => Math.abs(b.rs) - Math.abs(a.rs)), days, people: people.sort((a, b) => b.o - a.o || b.rs - a.rs),
    q: { ...T, mb, hb, H, paid, rb, ob, ra: T.paidW ? T.wW / T.paidW : 0, oa: H ? T.o / H : 0, planQ: day.q, planH: day.h, wd, budW: day.w * wd, budO: day.o * wd, actW: T.wW + T.wS, avgP: wd ? T.pW / wd : 0 } };
}
/** the whole plant: the reasons of every department added up, the days added up; where = the departments by difference */
export function whyAll(rows, persons, workDays, dates) {
  const L = rows.map((r) => ({ row: r, w: whyOf(r.depts, peopleOfRow(r, persons), r.days || workDays, dates) })); const sum = (f) => L.reduce((t, x) => t + f(x.w), 0);
  const reasons = Object.keys(WHY).map((k) => ({ k, name: WHY[k][0], of: WHY[k][1], rs: sum((w) => w.reasons.find((r) => r.k === k).rs) })).sort((a, b) => Math.abs(b.rs) - Math.abs(a.rs)); let cum = 0;
  const days = dates.map((date, i) => { const o = { date, work: workDays.includes(date) }; for (const k of ['p', 'paid', 'ot', 'w', 'o', 'otP', 'wo', 'woRs', 'bud', 'act', 'v']) o[k] = L.reduce((t, x) => t + x.w.days[i][k], 0); cum += o.v; return { ...o, cum }; });
  const q = {}; for (const k of ['pW', 'paidW', 'wW', 'wS', 'paidS', 'hW', 'hS', 'o', 'mb', 'hb', 'H', 'paid', 'planQ', 'planH', 'budW', 'budO', 'actW', 'avgP']) q[k] = sum((w) => w.q[k]);
  Object.assign(q, { wd: workDays.length, rb: q.mb ? q.budW / q.mb : 0, ob: q.hb ? q.budO / q.hb : 0, ra: q.paidW ? q.wW / q.paidW : 0, oa: q.H ? q.o / q.H : 0 });
  return { bud: sum((w) => w.bud), act: sum((w) => w.act), v: sum((w) => w.v), reasons, days, people: L.flatMap((x) => x.w.people).sort((a, b) => b.o - a.o), q, where: L.sort((a, b) => b.w.v - a.w.v) };
}
const f0 = (v) => Math.round(Math.abs(v)).toLocaleString('en-IN'), f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('en-IN');
/** a reason in one line, with its figures */
export function whyText(k, q) {
  const more = (a, b) => (a >= b ? 'more' : 'less');
  switch (k) {
    case 'people': return `${f1(q.avgP)} people a day came, the budget has ${f1(q.planQ)} — ${f0(q.pW - q.mb)} man-days ${more(q.pW, q.mb)}`;
    case 'fullday': return `${f1(q.paidW - q.pW)} days more paid than worked (half days and weekly offs count as a full day in the MIS)`;
    case 'sunwage': return q.paidS ? `${f1(q.paidS)} man-days worked on Sundays / holidays; the budget has none` : 'No Sunday / holiday day paid';
    case 'rate': return `₹ ${f0(q.ra)} a person a day, the budget has ₹ ${f0(q.rb)}`;
    case 'othours': return `${f0(q.hW)} OT hours on working days, the budget has ${f0(q.hb)} — ${f0(q.hW - q.hb)} h ${more(q.hW, q.hb)}`;
    case 'sunot': return `${f0(q.hS)} OT hours on Sundays / holidays; the budget has none`;
    case 'otrate': return `₹ ${f0(q.oa)} an OT hour, the budget has ₹ ${f0(q.ob)}`;
    default: return '';
  }
}
/** the clock time of a person's OT: the last hours before the OUT punch ("17:30 – 20:00"); a day with only OT: the whole stay */
export function otSpan(v) {
  const h = n(v?.[5]), m = /^(\d{1,2}):(\d{2})/.exec(v?.[2] || ''); if (!(h > 0) || !m) return ''; const e = +m[1] * 60 + +m[2], s = ((e - Math.round(h * 60)) % 1440 + 1440) % 1440; const t = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; return `${t(s)} – ${t(e)}`;
}
