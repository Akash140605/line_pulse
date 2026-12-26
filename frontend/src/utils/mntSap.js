/**
 * 26-12-2026 (plant: "maintenance and SAP ka admin me bana do jisse simple sari KPI cover ho jaye, linkage ke sath"): the rows of the
 * page Maintenance & SAP entry. What the MES already knows is filled in — only the order number / "posted" tick is left to give:
 *   orders  ← the Assembly plan of the day (line, model, plan) + what the line made       → KPI Prod. Order Link  (list sapord)
 *   fg      ← what every line made that day, model by model                                → KPI FG Transfer       (list fg)
 *   scrap   ← the pieces dismantled in the Quality entry                                    → KPI Scrap Posting     (list scrap)
 */
import { normModel } from './modelAlias';
import { scheduleTwoWays } from './prodBoard';
import { masterAnyFor } from './targetMethods';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const mk = (line, model) => `${line}|${normModel(model)}`;

/** pieces made on a day by line and model from all_lines (dhm rows [date, hour, mmId, qty, …]) → Map "line|MODEL" → {line, model, qty} */
export function madeOf(lines, date) {
  const m = new Map();
  for (const l of lines || []) {
    const names = Object.fromEntries((l.models || []).map((x) => [x.mmId, x.model]));
    for (const r of l.dhm || []) { if (r[0] !== date || !(n(r[3]) > 0)) continue; const model = names[r[2]] || String(r[2]); const k = mk(l.line, model); const o = m.get(k) || { line: String(l.line), model, qty: 0 }; o.qty += n(r[3]); m.set(k, o); }
  }
  return m;
}
const byLine = (a, b) => Number(a.line) - Number(b.line) || b.sort - a.sort || String(a.model).localeCompare(String(b.model));

/**
 * the plan rows of the day with their order numbers (plan and line names matched as on the Schedule adherence page: SAP code → Model
 * master → similar name); orders saved for a model outside the plan come after
 */
export function orderRows(plan, recs, lines, date, masterOf = masterAnyFor) {
  const ids = [...new Set((plan || []).map((r) => String(r.line)))];
  const P = scheduleTwoWays({ plans: { [date]: { rows: plan || [] } }, lines: lines || [], ids, start: date, end: date, masterOf }).models;
  const made = madeOf(lines, date);
  const out = []; const seen = new Set(); const mine = (recs || []).filter((r) => r.date === date);
  for (const p of P) {
    const names = new Set([normModel(p.model), normModel(p.lineModel || p.model)]);
    const rs = mine.filter((r) => String(r.line) === p.line && !seen.has(r.id) && names.has(normModel(r.model))); rs.forEach((r) => seen.add(r.id));
    const k = mk(p.line, p.code || p.model);
    const base = { key: k, line: p.line, model: p.model, code: p.code, plan: p.plan, made: p.actual, sort: p.plan };
    if (!rs.length) out.push({ ...base, id: null, order: '', qty: p.plan });
    rs.forEach((r, i) => out.push({ ...base, key: i ? `${k}|${r.id}` : k, id: r.id, order: r.order || '', qty: n(r.qty), rec: r }));
  }
  for (const r of mine) if (!seen.has(r.id)) out.push({ key: `x|${r.id}`, line: String(r.line), model: r.model, code: '', plan: 0, made: made.get(mk(r.line, r.model))?.qty || 0, sort: 0, id: r.id, order: r.order || '', qty: n(r.qty), rec: r });
  return out.sort(byLine);
}

/** what was made with what is posted in SAP; the qty follows the line until it is posted */
export function fgRows(recs, made, date) {
  const out = []; const seen = new Set(); const mine = (recs || []).filter((r) => r.date === date);
  for (const [k, m] of made) {
    const rs = mine.filter((r) => mk(r.line, r.model) === k); rs.forEach((r) => seen.add(r.id));
    const r = rs[0];
    out.push({ key: k, line: m.line, model: m.model, made: m.qty, sort: m.qty, id: r?.id || null, qty: r?.posted === 'Yes' ? n(r.qty) : m.qty, posted: r?.posted === 'Yes', doc: r?.doc || '', rec: r });
    for (const x of rs.slice(1)) out.push({ key: `${k}|${x.id}`, line: m.line, model: m.model, made: m.qty, sort: m.qty - 1, id: x.id, qty: n(x.qty), posted: x.posted === 'Yes', doc: x.doc || '', rec: x });
  }
  for (const r of mine) if (!seen.has(r.id)) out.push({ key: `x|${r.id}`, line: String(r.line), model: r.model, made: 0, sort: -1, id: r.id, qty: n(r.qty), posted: r.posted === 'Yes', doc: r.doc || '', rec: r });
  return out.sort(byLine);
}

/** dismantled pieces of the Quality entry (entries "date|line|hour": rework rows with dismantle, rejection rows) with their posting */
export function scrapRows(entries, recs, date) {
  const S = new Map();
  for (const [key, e] of Object.entries(entries || {})) {
    const [d, l] = key.split('|'); if (d !== date) continue;
    for (const [kind, f] of [['rework', 'dismantle'], ['rejects', 'qty']]) for (const r of e?.[kind] || []) {
      const q = Math.min(n(r.qty), n(r[f])); if (!(q > 0)) continue;
      const k = mk(l, r.model || ''); const o = S.get(k) || { line: String(l), model: r.model || '', qty: 0, why: new Map() }; o.qty += q; const w = r.reason || 'Not written'; o.why.set(w, (o.why.get(w) || 0) + q); S.set(k, o);
    }
  }
  const out = []; const seen = new Set(); const mine = (recs || []).filter((r) => r.date === date);
  for (const [k, s] of S) {
    const rs = mine.filter((r) => mk(r.line, r.model || '') === k); rs.forEach((r) => seen.add(r.id)); const r = rs[0];
    const reason = [...s.why.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 3).join(', ');
    out.push({ key: k, line: s.line, model: s.model, found: s.qty, sort: s.qty, id: r?.id || null, qty: r?.posted === 'Yes' ? n(r.qty) : s.qty, reason: r?.reason || reason, posted: r?.posted === 'Yes', doc: r?.doc || '', rec: r });
    for (const x of rs.slice(1)) seen.delete(x.id);
  }
  for (const r of mine) if (!seen.has(r.id)) out.push({ key: `x|${r.id}`, line: String(r.line), model: r.model || r.material || '', found: 0, sort: -1, id: r.id, qty: n(r.qty), reason: r.reason || '', posted: r.posted === 'Yes', doc: r.doc || '', rec: r });
  return out.sort(byLine);
}

/** the breakdowns the lines wrote themselves on a day (Loss entry, department Maintenance) and whether a ticket of the line replaces them */
export function lossBreakdowns(bdList, date) { return (bdList || []).filter((r) => r.src === 'Loss entry' && r.date === date); }

/** a new code for a spare part / machine typed by name only: "Conveyor belt" → CONVEYOR-BELT, unique in the list */
export function codeOf(name, list = []) {
  const base = String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'ITEM';
  const has = new Set(list.map((x) => String(x.code))); let c = base, i = 2; while (has.has(c)) c = `${base}-${i++}`; return c;
}
