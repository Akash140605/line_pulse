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
import { modelPerf } from './ole';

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
