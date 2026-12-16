/**
 * 16-12-2026 (plant: "isko live krna hai — har department se har manpower, start / ending time dalwana hai supervisor se"):
 * the day's manpower of a department as its supervisor writes it — rows { cat, qty, start, end } — worked out against
 * the month's budget (utils/budget.js): worked time = end − start − lunch (13:00–13:30 when inside), normal hours up to
 * the plan's hours a day (8), the rest OT; ₹ = people × the day's wage of the category + people × OT hours × its OT rate.
 */
import { deptCalc } from './budget';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const minOf = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const LUNCH = [13 * 60, 13 * 60 + 30];

/** worked minutes of one row (lunch out), its normal and OT minutes */
export function rowTime(r, hrsDay = 8) {
  const a = minOf(r.start); let b = minOf(r.end);
  if (a == null || b == null) return { work: 0, normal: 0, ot: 0 };
  if (b <= a) b += 1440;   // past midnight
  const lunch = Math.max(0, Math.min(b, LUNCH[1]) - Math.max(a, LUNCH[0]));
  const work = Math.max(0, b - a - lunch);
  const normal = Math.min(work, hrsDay * 60);
  return { work, normal, ot: Math.max(0, work - normal) };
}

/** the budget column of a category (by its label; else the first column) */
const colOf = (dept, cat) => (dept?.cols || []).find((c) => String(c.label).trim().toLowerCase() === String(cat || '').trim().toLowerCase()) || null;

/** one day's entry of a department against its plan → { hc, manHr, otHr, wage, ot, total, rows } */
export function entryCost(entry, dept, plan) {
  const hrsDay = n(plan?.hrs) || 8;
  let hc = 0, manHr = 0, otHr = 0, wage = 0, ot = 0;
  const rows = (entry?.rows || []).map((r) => {
    const q = n(r.qty); const t = rowTime(r, hrsDay); const c = colOf(dept, r.cat);
    const w = c && c.wDiv ? (n(c.wage) / n(c.wDiv)) * q : 0;
    const o = c && c.otDiv ? (n(c.otRate) / n(c.otDiv) / 8) * (t.ot / 60) * q * (n(c.otX) || 1) : 0;
    hc += q; manHr += (q * t.normal) / 60; otHr += (q * t.ot) / 60; wage += w; ot += o;
    return { ...r, ...t, wage: w, otCost: o, noRate: !c };
  });
  return { hc, manHr, otHr, wage, ot, total: wage + ot, rows };
}

/** every department of the plan over the entries of a period → rows and totals (budget for the days written) */
export function budgetVsActual(plan, entries, days) {
  const rows = (plan?.depts || []).map((d) => {
    const x = deptCalc(d, plan);
    const es = Object.values(entries || {}).filter((e) => e.dept === d.id);
    const a = es.reduce((o, e) => { const c = entryCost(e, d, plan); return { hc: o.hc + c.hc, manHr: o.manHr + c.manHr, otHr: o.otHr + c.otHr, wage: o.wage + c.wage, ot: o.ot + c.ot, total: o.total + c.total }; }, { hc: 0, manHr: 0, otHr: 0, wage: 0, ot: 0, total: 0 });
    const nd = es.length;
    const bDay = x.wageDay + x.otDay;   // budget of one working day (extras not counted day by day)
    return { d, x, nd, a, avgHc: nd ? a.hc / nd : 0, budgetDays: bDay * nd, bDay, var: a.total - bDay * nd, dates: new Set(es.map((e) => e.date)) };
  });
  const s = (f) => rows.reduce((t, r) => t + f(r), 0);
  return { rows, t: { budgetMonth: s((r) => r.x.total), actual: s((r) => r.a.total), budgetDays: s((r) => r.budgetDays), manHr: s((r) => r.a.manHr), otHr: s((r) => r.a.otHr), wage: s((r) => r.a.wage), ot: s((r) => r.a.ot) }, days };
}
