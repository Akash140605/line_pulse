/**
 * ONE actual cycle time of a model on a line (26-12-2026, plant: "cycle time sab jagah same ho — Plant Efficiency wala").
 *
 * The number is the one Plant Efficiency, the Performance dashboard, the Monthly OLE and the Model cost page show
 * (utils/ole modelPerf): the run time the model's target was made from ÷ its pieces
 *     Actual CT = Std CT × Target Qty ÷ Actual Qty      (so Actual CT ÷ Std CT = 1 ÷ Achieved)
 * A model with too few pieces has no cycle of its own (not judged, shown as —), as on Plant Efficiency.
 *
 * Before, three pages had three numbers for the same model and day: Plant Efficiency 17.39 s (this one), Master CT vs
 * Actual CT / KPI 8 18.5 s (the mean of the scan gaps up to 180 s) and Cycle time vs takt 16.6 s (the mean of the scan
 * gaps with the stops out). Every page that names "the actual cycle time of a model" takes it from here now.
 *
 *   R   = oleRange(...) of the period · ids = the lines
 *   peCycles(R, ids) → find(line, model, mmId?, from?, to?) → the modelPerf row of that line × model
 *                      (for the whole period, or only its days from … to), or null
 *   peAct(row)       → the cycle a page shows: seconds, or null (no row · too few pieces)
 */
import { modelPerf, hourPlanShares, stdCtOf, actCtOf, planTargetOf } from './ole';

export function peCycles(R, ids) {
  const L = (ids || []).map(String);
  const cache = new Map();
  const rowsOf = (from, to) => {
    const k = `${from || ''}|${to || ''}`;
    let m = cache.get(k);
    if (!m) {
      m = new Map();
      const days = (R?.days || []).filter((d) => (!from || d.date >= from) && (!to || d.date <= to));
      // the whole period: R as it is (the same call as the Plant Efficiency pages make)
      const rows = days.length ? modelPerf(from || to ? { ...R, days } : R, L) : [];
      for (const x of rows) m.set(x.key, x);   // key = line|model name (a model without a name: line|#mmId)
      cache.set(k, m);
    }
    return m;
  };
  return (line, model, mmId = null, from = null, to = null) => {
    if (!R) return null;
    const m = rowsOf(from, to);
    return m.get(`${line}|${model}`) || (mmId != null ? m.get(`${line}|#${mmId}`) : null) || null;
  };
}

export const peAct = (x) => (x && !x.few && Number(x.act) > 0 ? Number(x.act) : null);

/**
 * 01-01-2027 (plant: "Model master jo hamne liya tha wahi use ho std cycle me"): one line-day as Plant Efficiency counts it, for a
 * one-line page — the target (run time ÷ Std CT of the Model master), the Std CT and the Actual CT, hour by hour and for the day.
 *   only = Set of mmIds (a page filtered to a company or a model): their shares of the hours; null = the whole line
 *   → { date, hours: { [hour]: { target, qty, std, act } }, target, std, act, qty, plannedMin (whole line only), closed } | null (day not read)
 */
export function peDay(R, line, date, only = null) {
  const B = (R?.days || []).find((d) => d.date === date)?.byLine?.[String(line)];
  if (!B || B.ok === false) return null;
  const T = B.total || {}, hours = {};
  const day = { date, hours, target: null, std: null, act: null, qty: 0, plannedMin: only ? null : T.plannedMin || 0, closed: B.closed || null };
  if (!only) {
    for (const r of B.rows || []) if (r.qty > 0 || r.planQty > 0) hours[r.hour] = { target: r.planQty > 0 ? Math.round(r.planQty) : null, qty: r.qty || 0, std: r.planQty > 0 ? stdCtOf(r) : null, act: r.planQty > 0 ? actCtOf(r) : null };
    return { ...day, target: T.planQty > 0 ? planTargetOf(T) : null, std: T.planQty > 0 ? stdCtOf(T) : null, act: T.planQty > 0 ? actCtOf(T) : null, qty: T.qty || 0 };
  }
  const sum = { t: 0, sec: 0, qty: 0 };
  for (const r of B.rows || []) {
    const q = (r.models || []).reduce((a, x) => a + (only.has(String(x.mmId)) ? Number(x.quantity) || 0 : 0), 0);
    const sh = hourPlanShares(r, B.plan?.targets || {}).filter((v) => only.has(String(v.x.mmId)));
    const h = { t: sh.reduce((a, v) => a + v.t, 0), sec: sh.reduce((a, v) => a + v.t * v.cyc, 0), qty: q };
    if (!(q > 0) && !(h.t > 0)) continue;
    hours[r.hour] = ofSum(h);
    for (const k of Object.keys(sum)) sum[k] += h[k];
  }
  return { ...day, ...ofSum(sum), sum };
}
/** target pieces, their std seconds and the pieces made → what a page shows */
const ofSum = ({ t, sec, qty }) => ({ target: t > 0 ? Math.round(t) : null, qty, std: t > 0 ? sec / t : null, act: t > 0 && qty > 0 ? sec / qty : null });
/** the same for the whole period read → { target, std, act, qty } | null */
export function peTotal(R, line, only = null) {
  if (!R) return null;
  if (!only) { const T = R.byLine?.[String(line)]; return T ? { target: T.planQty > 0 ? planTargetOf(T) : null, std: T.planQty > 0 ? stdCtOf(T) : null, act: T.planQty > 0 ? actCtOf(T) : null, qty: T.qty || 0 } : null; }
  const sum = { t: 0, sec: 0, qty: 0 };
  for (const d of R.days || []) { const x = peDay(R, line, d.date, only)?.sum; if (x) for (const k of Object.keys(sum)) sum[k] += x[k]; }
  return ofSum(sum);
}
/**
 * All a one-line page needs of Plant Efficiency, from what PeCycleSource read: { find, R, state }
 *   → { state: 'loading' | 'ok' | 'error', actOf(m) → Actual CT | null, rowOf(m) → the model's row, days: { date: peDay }, total: peTotal }
 */
export function peView(read, line, only = null) {
  const l = String(line), R = read?.R || null, find = read?.find || null;
  if (!R || !find) return { state: read?.state || 'loading', actOf: null, rowOf: null, days: {}, total: null };
  const rowOf = (m) => find(l, m.model, m.mmId);
  return { state: 'ok', rowOf, actOf: (m) => peAct(rowOf(m)), days: Object.fromEntries((R.days || []).map((d) => [d.date, peDay(R, l, d.date, only)]).filter(([, v]) => v)), total: peTotal(R, l, only) };
}
