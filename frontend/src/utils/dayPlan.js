/**
 * 26-12-2026 (plant: "HPR report ke according SAWM KPI me bhi target, sb jgh same"): run = true → each hour's plan is the row's
 * run-time target (planQty: idle minutes out), the target of the HPR and Plant Efficiency; it is shared over the models as before.
 *
 * 25-11-2026: ONE plan of a line-day for every screen and report — Plant Efficiency (Plan Target Qty, its model-wise and
 * hour-wise targets), OLE pages, SAWM KPI and HPR all show the same number.
 *   hour plan = the HPR hour target (minutes the hour worked ÷ the cycle of its models; lunch and tea breaks out),
 *               rounded as the HPR shows it;
 *   the day ends at the line's last scan (endMin, a finished day) — the hours after it have no plan;
 *   pieces made outside the shift (after 21:00, before 09:00) count as actual with no plan;
 *   an hour without pieces (line stopped inside the day) keeps its plan: it goes to the models of the hour before it.
 * rows = oleLineDay rows ({ hour, qty, models, extra, future, closed, afterLast }) → { total, byHour, byModel } | null
 */
import { buildTargetDay, targetOf, modelWeights } from './targets';
import { fillNoStd } from './hpr';

export function dayPlanOf({ rows, targets = {}, shift = null, endMin = null, run = false }) {
  const live = (rows || []).filter((r) => !r.closed && !r.future);
  if (!live.some((r) => (r.qty || 0) > 0)) return null;
  const tg = fillNoStd(targets || {}, live).targets;   // a model with no std cycle → the line's average of the day
  const td = buildTargetDay({ hours: live.map((r) => ({ hour: r.hour, quantity: r.qty, models: r.models || [] })), shift, targets: tg, nowMin: endMin });
  const after = new Set((rows || []).filter((r) => r.afterLast).map((r) => r.hour));
  const M = new Map();
  const mOf = (name, mmId) => { const o = M.get(name) || { model: name, mmId, plan: 0, qty: 0, qtyIn: 0, cycle: targetOf(tg, mmId) }; M.set(name, o); return o; };
  for (const r of live) for (const m of r.models || []) { const q = Number(m.quantity) || 0; if (q > 0) { const o = mOf(m.model || `#${m.mmId}`, m.mmId); o.qty += q; if (!r.extra) o.qtyIn += q; } }   // qtyIn (08-12-2026): pieces made in the shift (not before 09:00)
  // 26-12-2026: shared by the scan time of the models (modelWeights), as Plant Efficiency and the HPR — was by pieces
  const gaps = new Map(live.flatMap((r) => (r.models || []).map((m) => [`${r.hour}|${m.mmId}`, m])));
  const addPlan = (ms, plan, h) => {
    const w = modelWeights(ms.map((m) => { const g = gaps.get(`${h}|${m.mmId}`); return { q: m.qty, cyc: m.target, gapSec: g?.gapSec, gapN: g?.gapN }; })), tot = w.reduce((a, v) => a + v, 0);
    ms.forEach((m, i) => { mOf(m.model || `#${m.mmId}`, m.mmId).plan += (plan * w[i]) / tot; });
  };
  const byHour = {};
  let mix = null, total = 0;
  const pending = [];
  // 25-11-2026 (admin): an hour that made no piece has no target (line stopped) — on every screen and report alike
  const made = new Map(live.map((r) => [r.hour, Number(r.qty) || 0]));
  const runOf = new Map(live.map((r) => [r.hour, Number(r.shiftPlanQty) > 0 ? Math.max(0, Number(r.planQty) || 0) : null]));
  for (const h of td.rows) {
    if (h.future || after.has(h.hour) || h.outside || !(h.plan > 0) || !(made.get(h.hour) > 0)) continue;
    const hp = run && runOf.get(h.hour) != null ? runOf.get(h.hour) : Math.round(h.plan);
    if (!(hp > 0)) continue;   // the line stood the whole hour: no run-time target
    byHour[h.hour] = hp; total += hp;
    const own = (h.models || []).filter((m) => m.qty > 0 && m.target);
    if (own.length) { mix = own; for (const p of pending.splice(0)) addPlan(own, p, h.hour); addPlan(own, hp, h.hour); }
    else if (mix) addPlan(mix, hp);
    else pending.push(hp);
  }
  return { total, byHour, byModel: Object.fromEntries([...M.values()].map((m) => [m.model, m])), targets: tg };
}
