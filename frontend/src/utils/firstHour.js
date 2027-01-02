import { groupDhm } from './money';
import { hourPlanOf } from './targets';
import { isPerfLoss } from './ole';
/** 02-12-2026: First hour production (pages/FirstHourPage.jsx) — the pure parts */
// 11-12-2026 (plant: "08-09 ko 08:45 se 09 kr do"): the first column is the last quarter of the 8 o'clock hour
// 16-12-2026 (plant: "08 se 09 wala extra production dikhana to hai — 08:45 se 9 me yeh bhi dikhao"): the first column is every
// piece made before 09:00 (the extra production, no target) — the lines start 08:30–08:50, a 08:45 cut missed part of it
// 18-12-2026 (plant): before 09:00 = "Pre Start", 09–10 = "FHP" (First Hour Production)
export const HOURS = [[8, 'Pre Start (before 09:00)', 'firstH8'], [9, 'FHP · First Hour Production (09–10)', 'firstH9']];
export const FROM45 = [];   // 11-12-2026's 08:45 cut (dhm q45) no more

/** pieces of each line, day and hour from all_lines dhm [[date, hour, mmId, qty, …, q45]] — hour 8 = 08:45–09:00 — pure (tests) */
export function firstHours(lines, hours = [8, 9]) {
  const out = {};   // date → line → hour → qty
  for (const l of lines || []) {
    if (!l?.ok) continue;
    for (const r of l.dhm || []) {
      const [d, h, , q] = r;
      if (!hours.includes(Number(h))) continue;
      const o = ((out[d] = out[d] || {})[l.line] = out[d][l.line] || {});
      // 08:45–09:00: the scans from minute 45 (dhm index 8); an older answer without it (server cache) gives nothing
      const v = FROM45.includes(Number(h)) ? (r.length > 8 ? Number(r[8]) || 0 : null) : (Number(q) || 0);
      if (v == null) { if (!(h in o)) o[h] = null; continue; }
      o[h] = (o[h] || 0) + v;
    }
  }
  return out;
}

/** which of the two hours a login sees: the admin both; the others what the admin switched on */
export function firstHoursShown(role, live) {
  if (role === 'admin') return [8, 9];
  return HOURS.filter(([, , k]) => live?.[k] !== false).map(([h]) => h);
}


/**
 * 02-12-2026 (plant: "show the target of 09–10 too"): the target of one hour of a line on a day — the same hour target as
 * Live lines (the hour's models at their target cycle, the shift's breaks out); null = no target (nothing made, no cycle)
 */
/**
 * 26-12-2026 (plant: "HPR ke according, sb jgh same"): the run-time target of an hour from the line-day of oleRange (idle minutes
 * out) — the target of the HPR, SAWM KPI and Plant Efficiency; null = no target
 * 02-01-2027: the First hour production page shows the target of the full hour with the loss beside it (fullHourTarget below)
 */
export function runHourTarget(L, hour) {
  const r = L?.ok && !L.closed ? (L.rows || []).find((x) => x.hour === hour) : null;
  return r && !r.future && r.planQty > 0 ? Math.round(r.planQty) : null;
}

/**
 * 02-01-2027 (plant, on the First hour production page: "is page pr target pure ghante ka aaye, loss bhi dikhe"): the target of
 * the WHOLE hour — its working minutes ÷ the Std CT of its models, the idle minutes NOT taken out. The loss written in the hour
 * is shown beside it (hourLossOf), so a first hour short of its target shows why. The hour running now: its minutes so far.
 * An hour that made nothing has no plan of its own (no model in it): with idle time written in it, it takes the day's average
 * Std CT — else a first hour lost whole would show no target at all. (Plant Efficiency, HPR and SAWM KPI keep the run-time
 * target, runHourTarget above.)
 */
export function fullHourTarget(L, hour) {
  const r = L?.ok && !L.closed ? (L.rows || []).find((x) => x.hour === hour) : null;
  if (!r || r.future) return null;
  if (r.shiftPlanQty > 0) return Math.round(r.shiftPlanQty);
  const idle = Math.max(0, Number(r.lossMin) || 0) + Math.max(0, Number(r.stopMin) || 0);
  const T = L.total || {}; const n = (Number(T.qty) || 0) - (Number(T.noStdQty) || 0);
  const cyc = n > 0 && T.stdSec > 0 ? T.stdSec / n : 0;
  return idle > 0 && r.plannedMin > 0 && !r.extra && cyc > 0 ? Math.round((r.plannedMin * 60) / cyc) || null : null;
}

/**
 * 01-01-2027 (plant: "kisi hour me loss hai to loss ke saath target qty dikhe, us par flag, click karne par loss reasons — usse pata
 * chal jayega kyun achieve nahi hua"): what the Loss entry holds for one hour of a line-day of oleRange, and how the hour's target
 * was worked out with it — the figures of the loss panel of the Hourly analysis (components/HourlyMatrixOle).
 *   idleMin  = the idle minutes of the hour · perfMin = the minutes of a performance loss (a model change)
 *   fullPlan = the target of the whole hour (02-01-2027: what the page shows) · runPlan = the target for the run time
 *   idleQty / perfQty = the pieces of the full-hour target those minutes are worth — why the hour is short of it
 * null = nothing written in the hour (no flag).
 */
export function hourLossOf(L, hour) {
  const r = L?.ok ? (L.rows || []).find((x) => x.hour === hour) : null;
  if (!r || r.future) return null;
  const e = r.e || {};
  const reasons = [...(e.losses || []).map((x) => [x, false]), ...(e.stops || []).map((x) => [x, true])]
    .filter(([x]) => Number(x.min) > 0)
    .map(([x, stop]) => ({ reason: x.reason || '', dept: x.dept || '', model: x.model || '', min: Math.round(Number(x.min) || 0), perf: isPerfLoss(x, stop) }))
    .sort((a, b) => b.min - a.min);
  const idleMin = Math.max(0, Number(r.lossMin) || 0) + Math.max(0, Number(r.stopMin) || 0);
  const perfMin = Math.max(0, Number(r.perfLossMin) || 0);
  if (!reasons.length && !(idleMin > 0) && !(perfMin > 0)) return null;
  const plannedMin = r.plannedMin || 0;
  const fullPlan = fullHourTarget(L, hour) || 0; const runPlan = Math.round(Number(r.planQty) || 0);
  const share = (min) => (fullPlan > 0 && plannedMin > 0 ? Math.round((fullPlan * Math.min(min, plannedMin)) / plannedMin) : 0);
  return {
    plannedMin, idleMin, perfMin, runMin: r.actualMin || 0, fullPlan, runPlan, qty: r.qty || 0,
    // the run-time target is the full hour less the idle share, so the two add up exactly where the hour made pieces
    idleQty: idleMin > 0 && fullPlan > 0 ? (runPlan > 0 ? Math.max(0, fullPlan - runPlan) : share(idleMin)) : 0,
    perfQty: perfMin > 0 ? share(perfMin) : 0,
    reasons, note: e.note || '',
  };
}

export function hourTargetOf(line, date, hour, { shift, targets, nowMin = null } = {}) {
  if (!line?.ok || !targets) return null;
  const names = Object.fromEntries((line.models || []).map((m) => [m.mmId, m.model]));
  const hours = groupDhm((line.dhm || []).filter((r) => r[0] === date), { names })[date] || [];
  const p = hourPlanOf({ hours, shift, targets, nowMin });
  const v = p?.targets?.[hour];
  return v > 0 ? v : null;
}
