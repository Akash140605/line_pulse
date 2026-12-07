/**
 * 07-12-2026: the model picker of Quality entry (components/ModelPicker.jsx) — which models to offer, how to search them,
 * and when the typed text is a scanned barcode. Pure functions (tests/modelpick.calc.test.js).
 */
import { normModel } from './modelAlias.js';

/**
 * One list, no model twice (same name without spaces / signs), grouped:
 *   'hour'  the models of this hour (with their pieces), 'day' the other models of the day, 'all' the rest of the line's
 *   MES models (models.php) and the model master rows that run on this line.
 * hour/day: [{ model, quantity?, company? }] · mes: [{ model, modelCode, companyTitle }] · master: [{ model, company, lines? }]
 */
export function modelOptions({ hour = [], day = [], mes = [], master = [], line = null, companyOf = () => '' } = {}) {
  const out = [];
  const seen = new Map();
  const add = (group, model, extra = {}) => {
    const name = String(model || '').trim();
    if (!name) return;
    const k = normModel(name);
    const had = seen.get(k);
    if (had) { if (!had.company && extra.company) had.company = extra.company; if (!had.code && extra.code) had.code = extra.code; return; }
    const o = { model: name, group, src: extra.src || group, company: extra.company || '', code: extra.code || '', qty: extra.qty || 0 };
    seen.set(k, o); out.push(o);
  };
  const mesBy = new Map(mes.map((m) => [normModel(m.model), m]));
  const info = (name, co) => { const m = mesBy.get(normModel(name)); return { company: co || m?.companyTitle || companyOf(name) || '', code: m?.modelCode || '' }; };
  for (const m of [...hour].sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0))) add('hour', m.model, { ...info(m.model, m.company), qty: Number(m.quantity) || 0 });
  for (const m of day) add('day', m.model, info(m.model, m.company));
  for (const m of mes) add('all', m.model, { company: m.companyTitle || '', code: m.modelCode || '', src: 'mes' });
  const ln = line == null ? null : Number(line);
  for (const m of master) if (ln == null || !Array.isArray(m.lines) || !m.lines.length || m.lines.map(Number).includes(ln)) add('all', m.model, { company: m.company || '', src: 'master' });
  return out;
}

/**
 * the companies in the list for the chips: those of this hour / today first, then the line's own (MES) models, then the
 * model master's (that one holds every brand of the plant), most models first within each
 */
export function companiesOf(opts) {
  const W = { hour: 1e6, day: 1e4, mes: 100, master: 1 };
  const n = new Map();
  for (const o of opts) if (o.company) n.set(o.company, (n.get(o.company) || 0) + (W[o.src] ?? 1));
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}

/**
 * The models for the typed text and company. Every word typed must be in the name, company or code (any order, no
 * spaces/signs needed: "70 dlim" finds "70DLIM 5"); the hour first, then the day, then the rest; names that START
 * with the text before the others. At most `max`.
 */
export function filterModels(opts, q = '', company = '', max = 80) {
  const words = String(q).toUpperCase().split(/\s+/).map((w) => w.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  const full = normModel(q);
  const rank = { hour: 0, day: 1, all: 2 };
  const hits = [];
  for (const o of opts) {
    if (company && o.company !== company) continue;
    const hay = `${normModel(o.model)} ${normModel(o.company)} ${normModel(o.code)}`;
    if (words.length && !words.every((w) => hay.includes(w))) continue;
    const starts = full && normModel(o.model).startsWith(full) ? 0 : 1;
    hits.push([rank[o.group] ?? 3, starts, o]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].model.localeCompare(b[2].model));
  return hits.slice(0, max).map((h) => h[2]);
}

/** text that is a scanned barcode rather than a model name: 8+ characters, no spaces, mostly digits (serials) */
export function looksLikeBarcode(q) {
  const s = String(q || '').trim();
  if (s.length < 8 || /\s/.test(s) || !/^[A-Za-z0-9\-/._]+$/.test(s)) return false;
  const digits = (s.match(/[0-9]/g) || []).length;
  return digits >= Math.ceil(s.length * 0.5);
}

/** without the server: the model whose code the barcode starts with (longest code wins; two different models → none) */
export function codeMatchLocal(code, opts) {
  const c = String(code || '').trim().toUpperCase();
  let best = null, tie = false;
  for (const o of opts) {
    const mc = String(o.code || '').trim().toUpperCase();
    if (mc.length < 3 || !c.startsWith(mc)) continue;
    if (!best || mc.length > best.code.length) { best = o; tie = false; }
    else if (mc.length === best.code.length && normModel(o.model) !== normModel(best.model)) tie = true;
  }
  return best && !tie ? best : null;
}

/**
 * "Scan piece": the rows after one scanned piece of `model` — a row of that model still without a defect gets +1,
 * otherwise a new row with qty 1 (`blank()` makes it, with the station of the last row).
 */
export function addScannedPiece(rows, model, blank) {
  const i = rows.findIndex((r) => r.model === model && !r.reason);
  if (i >= 0) return { rows: rows.map((r, j) => (j === i ? { ...r, qty: String((Number(r.qty) || 0) + 1) } : r)), index: i, added: false };
  const row = { ...blank(), model, qty: '1' };
  return { rows: [...rows, row], index: rows.length, added: true };
}
