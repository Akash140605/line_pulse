/**
 * Takt vs Cycle Time (12-12-2026, plant: "takt time hamara standard cycle time hai — iske reference me actual dikhana hai,
 * company, model, line wise analysis ke liye"). Takt = the model's standard cycle of the Model master; actual = the actual
 * cycle of that line × model. Actual vs std % = actual ÷ std × 100 (100 % = on standard, more = slower).
 * Extra time = (actual − std) × qty. Totals are qty-weighted: Σ(qty × actual) ÷ Σ(qty × std).
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): the actual cycle is the one Plant Efficiency
 * shows (pe = peCycles(R, ids), utils/peCycle: Std CT × Target ÷ Actual qty; too few qty: none). Before — and still when
 * no pe is given — the line's scan-to-scan cycle (all_lines dhm: Σ gaps ÷ number of gaps).
 */
import { peAct } from './peCycle';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const inRange = (d, s, e) => (!s || d >= s) && (!e || d <= e);

/** one row per line × model: { line, company, model, modelCode, qty, gaps, act, std, pct, extraMin } */
export function taktRows({ lines = [], ids = [], start, end, stdOf = () => null, pe = null } = {}) {
  const want = new Set(ids.map(String));
  const out = [];
  for (const L of lines || []) {
    if (want.size && !want.has(String(L.line))) continue;
    const info = Object.fromEntries((L.models || []).map((m) => [m.mmId, m]));
    const acc = new Map();
    for (const r of L.dhm || []) {
      const [d, , mm, q, gs, gn] = r;
      if (!inRange(String(d), start, end) || !(num(q) > 0)) continue;
      const o = acc.get(mm) || { q: 0, gs: 0, gn: 0 };
      o.q += num(q); o.gs += num(gs); o.gn += num(gn); acc.set(mm, o);
    }
    for (const [mm, o] of acc) {
      const m = info[mm] || {};
      const company = m.company || L.mmCo?.[mm] || '';
      const act = pe ? peAct(pe(String(L.line), m.model || `Model ${mm}`, mm)) : o.gn > 0 ? o.gs / o.gn : null;
      const s = stdOf({ model: m.model || String(mm), company, modelCode: m.modelCode || '' }, end);
      const std = num(s) > 0 ? num(s) : null;
      out.push({ line: String(L.line), company, model: m.model || String(mm), modelCode: m.modelCode || '', qty: o.q, gaps: o.gn, act, std,
        pct: act != null && std ? (act / std) * 100 : null, extraMin: act != null && std ? ((act - std) * o.q) / 60 : null });
    }
  }
  return out.sort((a, b) => b.qty - a.qty);
}

/** the qty-weighted totals of some rows (only rows that have both an actual and a std cycle count) */
export function taktTotal(rows) {
  let q = 0, qa = 0, qs = 0, extra = 0, all = 0, noStd = 0, fq = 0, fs = 0;   // fq: pieces of models with a std but too few pieces for a cycle
  for (const r of rows) {
    all += r.qty;
    if (r.act == null || !r.std) { if (!r.std) noStd += r.qty; else { fq += r.qty; fs += r.qty * r.std; } continue; }
    q += r.qty; qa += r.qty * r.act; qs += r.qty * r.std; extra += r.extraMin;
  }
  return { qty: q, allQty: all, noStdQty: noStd, few: !q && fq > 0, act: q ? qa / q : null, std: q ? qs / q : fq ? fs / fq : null, pct: qs ? (qa / qs) * 100 : null, extraMin: extra };
}

/** rows grouped by 'line' | 'company' | 'model' (model: across lines), each with its totals, slowest first */
export function taktGroups(rows, by) {
  const m = new Map();
  for (const r of rows) { const k = by === 'line' ? `Line ${r.line}` : by === 'company' ? (r.company || 'No company') : r.model; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m.entries()].map(([name, rs]) => ({ name, n: rs.length, ...taktTotal(rs) }))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.qty - a.qty);
}
