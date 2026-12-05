/**
 * Model names (05-12-2026, plant: "the wrong quality data — map it"): the lines wrote model names on the quality / loss
 * rows that are not the MES model ("1005 NNNHS", "70DLIM 5", "WTT90UDX/GTD"). The admin maps each to the MES model once
 * (KPI setup → Model mapping); the server then shows the MES model on every screen (backend lib/kpi.php).
 *   normModel()     the name without case, spaces and signs — "WTT12UEA\BKSSDG5GTDA" = "wtt12uea/bkssdg5gtda"
 *   suggestModels() the MES models most like a written name, best first, with a score 0–100: the same letters and
 *                   numbers, and a model that ran on the same line on the same days as the written rows
 */
export const normModel = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const groups = (s) => String(s ?? '').toUpperCase().match(/[A-Z]+|\d+(?:\.\d+)?/g) || [];

/** length of the longest common run of characters of two strings */
function longestRun(a, b) {
  if (!a || !b) return 0;
  let best = 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = tmp;
    }
  }
  return best;
}

/** score 0–100 of a MES model for a written name (text only) */
export function nameScore(written, model) {
  const n = normModel(written), m = normModel(model);
  if (!n || !m) return 0;
  if (n === m) return 100;
  let s = 0;
  if (n.length >= 4 && (m.includes(n) || n.includes(m))) s += 45 * (Math.min(n.length, m.length) / Math.max(n.length, m.length)) + 25;
  const g = groups(written).filter((x) => x.length >= 2 || /\d/.test(x));
  if (g.length) {
    const nums = g.filter((x) => /\d/.test(x)), lets = g.filter((x) => !/\d/.test(x));
    const numHit = nums.filter((x) => m.includes(x.replace('.', ''))).length;
    const letHit = lets.filter((x) => m.includes(x)).length;
    if (nums.length) s += 25 * (numHit / nums.length);
    if (lets.length) s += 20 * (letHit / lets.length);
    if (nums.length && numHit === 0) s -= 15;   // "10 KG" is not a model that has no 10 in it
  }
  s += 20 * (longestRun(n, m) / n.length);
  return Math.max(0, Math.min(99, Math.round(s)));
}

/**
 * The MES models most like a written name. cands: [{model, qty, lines: ['1'], days: ['YYYY-MM-DD|1']}] (what ran);
 * written: {name, lines, days} (where it was written). A model that ran on the same line-days gets up to 25 points more.
 */
export function suggestModels(written, cands, n = 5) {
  const days = new Set(written?.days || []);
  const lines = new Set((written?.lines || []).map(String));
  const out = [];
  for (const c of cands || []) {
    let s = nameScore(written?.name, c.model);
    const cd = c.days || [];
    const same = days.size ? cd.filter((d) => days.has(d)).length / days.size : 0;
    const sameLine = (c.lines || []).some((l) => lines.has(String(l)));
    if (s > 0 || same > 0) s += 25 * same + (sameLine ? 5 : 0);
    if (s > 0) out.push({ model: c.model, score: Math.min(100, Math.round(s)), qty: c.qty || 0, sameDays: Math.round(same * 100) });
  }
  return out.sort((a, b) => b.score - a.score || b.qty - a.qty).slice(0, n);
}

/** the MES models that ran (all_lines rows): [{model, qty, lines, days}] */
export function modelsRan(lines, start = '', end = '9999') {
  const m = new Map();
  for (const l of lines || []) {
    const names = Object.fromEntries((l.models || []).map((x) => [x.mmId, x.model]));
    for (const [d, , mm, q] of l.dhm || []) {
      if (d < start || d > end || !(q > 0)) continue;
      const name = names[mm]; if (!name) continue;
      const o = m.get(name) || { model: name, qty: 0, lines: new Set(), days: new Set() };
      o.qty += q; o.lines.add(String(l.line)); o.days.add(`${d}|${l.line}`);
      m.set(name, o);
    }
  }
  return [...m.values()].map((o) => ({ model: o.model, qty: o.qty, lines: [...o.lines], days: [...o.days] }));
}

/** is a written name already a MES model (case and signs ignored) */
export const isMesModel = (name, known) => known.has(normModel(name));
