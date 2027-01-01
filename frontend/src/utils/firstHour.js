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
 */
export function runHourTarget(L, hour) {
  const r = L?.ok && !L.closed ? (L.rows || []).find((x) => x.hour === hour) : null;
  return r && !r.future && r.planQty > 0 ? Math.round(r.planQty) : null;
}

/**
 * 01-01-2027 (plant: "kisi hour me loss hai to loss ke saath target qty dikhe, us par flag, click karne par loss reasons — usse pata
 * chal jayega kyun achieve nahi hua"): what the Loss entry holds for one hour of a line-day of oleRange, and how the hour's target
 * was worked out with it — the figures of the loss panel of the Hourly analysis (components/HourlyMatrixOle).
 *   idleMin  = the idle minutes of the hour (they are out of the run time, so the target is cut by them)
 *   perfMin  = the minutes of a performance loss (a model change): the line counts as running, the target is NOT cut
 *   fullPlan = the target of the whole hour · runPlan = the target for the run time (what the page shows)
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
  return {
    plannedMin: r.plannedMin || 0, idleMin, perfMin, runMin: r.actualMin || 0,
    fullPlan: Math.round(Number(r.shiftPlanQty) || 0), runPlan: Math.round(Number(r.planQty) || 0), qty: r.qty || 0, reasons, note: e.note || '',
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
