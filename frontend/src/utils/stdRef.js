/**
 * 01-01-2027 (plant: "Model master jo hamne liya tha wahi use ho std cycle me"): the Std CT of the one-line analysis pages — Actual CT
 * vs Std CT, Cycle time spread, Pareto, Trends, Model analysis, Control charts, the Excel export — is the cycle of the Model master: the same
 * targets in force every other page counts with. Before, these pages compared the cycles with a takt typed by hand in each browser
 * ("Takt is not set" on most PCs). "Takt time hamara standard cycle time hai" (plant, 12-12-2026).
 *
 *   targets = { mmId: { cycle } } in force on the line (useLineSettings → the Model master on a Method D line)
 *   rows    = the models with their pieces: [{ mmId, qty | quantity }]
 *   stdRef(targets, rows) → { models: { mmId: seconds }, line: Σ (qty × Std CT) ÷ Σ qty of the models that have one | null, qty, noStdQty }
 */
export function stdRef(targets, rows = []) {
  const models = {};
  for (const [id, t] of Object.entries(targets || {})) if (Number(t?.cycle) > 0) models[id] = Number(t.cycle);
  let qty = 0, sec = 0, noStdQty = 0;
  for (const r of rows || []) {
    const n = Number(r?.qty ?? r?.quantity) || 0;
    if (!(n > 0)) continue;
    const c = models[String(r.mmId)];
    if (c > 0) { qty += n; sec += n * c; } else noStdQty += n;
  }
  return { models, line: qty > 0 ? sec / qty : null, qty, noStdQty };
}

/** the Std CT of one model, or null — a model without a cycle in the master has none (never the line's average in its place) */
export const stdOf = (ref, id) => (Number(ref?.models?.[id]) > 0 ? Number(ref.models[id]) : null);

/** the Std CT of the models of every line under the ids of the all-lines scan data ("L2-123"): sets = { line: { targets } } */
export function stdOfLines(sets) {
  const o = {};
  for (const [l, s] of Object.entries(sets || {})) for (const [id, t] of Object.entries(s?.targets || {})) if (Number(t?.cycle) > 0) o[`L${l}-${id}`] = Number(t.cycle);
  return o;
}
