/**
 * CCC · customer cost comparison (02-01-2027) — the sums of the page; the rules are those of backend/lib/ccc.php.
 * sheet = { id, name, fx: {USD, CNY} ₹ for 1, fxLive, items: [{i, n, g}], opts: [{o, s 'o' ours | 'c' competitor, b, m, mid, n, cells: {i: {sp, q, p, c, x}}}], log }
 * item.ps = [{ k, n parameter, u unit, s spec }] · cell.r = { k: reading } (02-01-2027, plant: "spec jaise CCM me popup padhta hai")
 * cost of a box ₹ = qty (none = 1) × price × ₹ of its currency × (1 + duty %) — no price: not filled, no cost
 */
import { GROUPS, ratesNow, partCost, qpaOf, grpOf } from './ccm';
import { isAlt } from './ccmAlt';
import { usualFor, listOf, inSpec } from './ccmSpec';

export const SIGN = { INR: '₹', USD: '$', CNY: '¥' };
export const VAR = { price: 'Price', qty: 'Quantity', duty: 'Duty / freight %', cur: 'Currency of the part', fx: 'Currency rate' };   // what counts as variance
/** the cost heads a new comparison starts with */
export const HEADS = [...GROUPS.filter((g) => g !== 'Other'), 'Labour', 'Overhead', 'Freight'];
/** the categories to choose from: the usual ones, then those this comparison has of its own (02-01-2027, plant: "isme category add kar do") */
export const catsOf = (sheet) => { const own = [...new Set((sheet?.items || []).map((x) => x.g).filter(Boolean))], L = [...HEADS, 'Other']; return [...L, ...own.filter((x) => !L.includes(x)).sort()]; };

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const priced = (c) => c?.p != null;
export const native = (c) => (priced(c) ? (c.q == null ? 1 : n(c.q)) * n(c.p) * (1 + n(c.x) / 100) : 0);
export const rateOf = (cur, fx) => (!cur || cur === 'INR' ? 1 : n(fx?.[cur]));
export const cost = (c, fx) => native(c) * rateOf(c?.c, fx);
export const total = (opt, fx) => Object.values(opt?.cells || {}).reduce((a, c) => a + cost(c, fx), 0);
const SIDE = { o: 'Dixon', c: 'Competitor' };
const ownName = (o, opts) => { const a = [o?.b, o?.m].filter(Boolean).join(' ').trim(), l = o?.n || '', s = SIDE[o?.s] || SIDE.o; if (a || l) return l ? `${a || s} · ${l}` : a; return `${s} ${opts.filter((x) => x.s === o?.s).findIndex((x) => x.o === o?.o) + 1}`; };
/** the name of an option: its model (without one "Dixon" / "Competitor") and what is written as different; two alike on a side are numbered. As ccc_opt_name of the server */
export const optName = (o, opts) => { const a = ownName(o, opts), L = opts.filter((x) => x.s === o?.s && ownName(x, opts) === a); return L.length > 1 ? `${a} (${L.findIndex((x) => x.o === o.o) + 1})` : a; };
/** its short name on the button of its own side */
export const chipName = (o, opts) => (o.n && opts.filter((x) => x.s === o.s && x.n === o.n).length === 1 ? o.n : optName(o, opts));
/** the name a new option begins with: a number that none of its side has (02-01-2027: after removing options there were two "Option 3") */
export const nextOption = (list) => `Option ${Math.max(list.length, ...list.map((o) => Number(/^Option (\d+)$/.exec(o.n || '')?.[1] || 0))) + 1}`;
/** a name that no other comparison has: "Dixon vs Competitor (2)" */
export const freeName = (name, names) => { const has = new Set(names.map((x) => String(x).trim().toLowerCase())), t = String(name).trim(); if (!has.has(t.toLowerCase())) return t; const base = t.replace(/ \(\d+\)$/, '').slice(0, 94); for (let k = 2; k < 1000; k += 1) if (!has.has(`${base} (${k})`.toLowerCase())) return `${base} (${k})`; return t; };
export const nItems = (k) => `${k} item${k === 1 ? '' : 's'}`;
/** the cost of an option of the LIST (kept per currency) at a rate */
export const headCost = (h, fx) => n(h.INR) + n(h.USD) * n(fx?.USD) + n(h.CNY) * n(fx?.CNY);

const txt = (v) => String(v ?? '').trim();
/** the key of a parameter by its name: the same name = the same row, whoever adds it first */
export const parKey = (name) => { let h = 5381, g = 52711; for (const ch of txt(name).toLowerCase().replace(/\s+/g, ' ')) { h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; g = ((g * 31) + ch.codePointAt(0)) >>> 0; } return `k${h.toString(36)}${g.toString(36)}`.slice(0, 15); };
/** what is usually compared, by the name of the item and then by its group — names and units only, nothing is filled in */
const USUAL = [
  [/motor/, listOf('Rated power|W', 'Speed|rpm', 'Winding (Cu / Al)', 'Stack height|mm', 'Rated voltage|V', 'Load current|A', 'Shaft diameter|mm', 'Weight|kg', 'Make')],
  [/pcb|electronic|display|controller/, listOf('Display type', 'Programs|nos', 'Microcontroller', 'Relays / triacs|nos', 'Board size|mm', 'Layers|nos', 'Coating', 'Wi-Fi / IoT', 'Make')],
  [/pump/, listOf('Rated power|W', 'Rated voltage|V', 'Flow|L/min', 'Head|m', 'Make')],
  [/valve/, listOf('Ways|nos', 'Rated voltage|V', 'Pressure range|MPa', 'Flow|L/min', 'Make')],
  [/glass/, listOf('Length|mm', 'Width|mm', 'Thickness|mm', 'Type', 'Print / colour', 'Make')],
  [/tub|drum|basket/, listOf('Material', 'Sheet / wall thickness|mm', 'Diameter|mm', 'Height|mm', 'Weight|kg', 'Capacity|kg')],
  [/clutch|gear|mechanical|drive/, listOf('Type', 'Reduction ratio', 'Output torque|N·m', 'Output shaft diameter|mm', 'Noise|dB', 'Make')],
  [/rod|suspension|damper/, listOf('Pieces|nos', 'Length|mm', 'Rod diameter|mm', 'Spring load|N', 'Material')],
  [/pack|carton|eps/, listOf('Carton ply|nos', 'Paper GSM|g/m²', 'Carton size|mm', 'EPS weight|g', 'EPS density|kg/m³')],
  [/hardware|screw|fasten|bolt/, listOf('Type', 'Size|mm', 'Pieces|nos', 'Material', 'Plating thickness|micron')],
  [/labou?r|manpower|assembly/, listOf('People|nos', 'Cycle time|sec', 'Working hours|h', 'Wage per day|₹')],
  [/overhead/, listOf('Basis', 'Power per set|kWh', 'Rent share|₹', 'Maintenance share|₹')],
  [/freight|transport|logistic/, listOf('Mode', 'From', 'To', 'Distance|km', 'Sets per load|nos')],
  [/plastic|cabinet|panel|\blid\b|base|pulsator|knob|cover|body/, listOf('Material / grade', 'Weight|g', 'Wall thickness|mm', 'Length|mm', 'Width|mm', 'Height|mm', 'Colour / finish')],
  [/electric|wire|harness|cord/, listOf('Rated voltage|V', 'Rated current|A', 'Conductor size|mm²', 'Length|mm', 'Make')],
];
const ANY = listOf('Material', 'Size|mm', 'Weight|g', 'Make');
export function usualOf(it) { const f = (s) => USUAL.find(([re]) => re.test(txt(s).toLowerCase()))?.[1]; return (usualFor(it?.n) || f(it?.n) || (it?.g && f(it.g)) || ANY).map((x) => ({ k: parKey(x.n), n: x.n, ...(x.u ? { u: x.u } : {}) })); }
/** the parameters of an item: what was kept, else the usual list */
export const parsOf = (it) => (it?.ps?.length ? it.ps : usualOf(it));
/** the spec of a box in one line: the short text, then the readings in the order of the item's parameters */
export const specOf = (c, it) => [txt(c?.sp), ...(it?.ps || []).filter((p) => txt(c?.r?.[p.k])).map((p) => `${txt(c.r[p.k])}${txt(p.u) ? ` ${txt(p.u)}` : ''}`)].filter(Boolean).join(' · ');
/** { n parameters, r read, ng out of the spec } of a box */
export const readOf = (c, it) => { const t = { n: it?.ps?.length || 0, r: 0, ng: 0 }; for (const p of it?.ps || []) { if (txt(c?.r?.[p.k])) t.r += 1; if (inSpec(p.s, c?.r?.[p.k]) === false) t.ng += 1; } return t; };

/** the changes on the sheet here at once, before the server has answered (the same rules, without the log) */
export function applyOps(sheet, ops) {
  const s = { ...sheet, items: [...sheet.items], opts: sheet.opts.map((o) => ({ ...o, cells: { ...o.cells } })) };
  const opt = (id) => s.opts.find((o) => o.o === id);
  for (const op of ops) {
    if (op.t === 'cell') {
      const o = opt(op.o); if (!o || !s.items.some((x) => x.i === op.i)) continue;
      const c = { ...(o.cells[op.i] || {}) }; const v = op.v;
      if (op.f === 'r') { if (!(s.items.find((x) => x.i === op.i).ps || []).some((p) => p.k === op.k)) continue; const r = { ...(c.r || {}) }; if (txt(v) === '') delete r[op.k]; else r[op.k] = txt(v); if (Object.keys(r).length) c.r = r; else delete c.r; if (Object.keys(c).length) o.cells[op.i] = c; else delete o.cells[op.i]; continue; }
      if (v === '' || v == null || (op.f === 'c' && v === 'INR')) delete c[op.f]; else c[op.f] = op.f === 'sp' || op.f === 'c' ? v : n(v);
      if (op.f === 'p' && op.c) { if (op.c === 'INR') delete c.c; else c.c = op.c; }   // "$4.2": the price with its currency
      if (Object.keys(c).length) o.cells[op.i] = c; else delete o.cells[op.i];
    } else if (op.t === 'items') {
      for (const r of op.items || []) { if (!r.n || s.items.some((x) => x.i === r.i)) continue; s.items.push({ i: r.i, n: r.n, ...(r.g ? { g: r.g } : {}), ...(r.ps?.length ? { ps: r.ps } : {}) }); for (const [id, f] of [[op.o, 'o'], [op.oc, 'c']]) { const o = opt(id); if (o && r[f] && Object.keys(r[f]).length) o.cells[r.i] = r[f]; } }
    } else if (op.t === 'item') s.items = s.items.map((x) => { if (x.i !== op.i) return x; const y = { ...x, ...(op.n ? { n: op.n } : {}) }; if ('g' in op) { const g = txt(op.g).slice(0, 40); if (g) y.g = g; else delete y.g; } return y; });
    else if (op.t === 'pars') s.items = s.items.map((x) => { if (x.i !== op.i) return x; const ps = (x.ps || []).map((p) => ({ ...p })); for (const r of op.set || []) { let p = ps.find((y) => y.k === r.k); if (!p) { if (!txt(r.n)) continue; p = { k: r.k, n: r.n }; ps.push(p); } else if (txt(r.n)) p.n = r.n; for (const f of ['u', 's']) if (f in r) { if (txt(r[f])) p[f] = r[f]; else delete p[f]; } } return ps.length ? { ...x, ps } : x; });
    else if (op.t === 'pardel') { s.items = s.items.map((x) => { if (x.i !== op.i) return x; const { ps, ...y } = x; const L = (ps || []).filter((p) => p.k !== op.k); return L.length ? { ...y, ps: L } : y; }); for (const o of s.opts) { const c = o.cells[op.i]; if (!c?.r || !(op.k in c.r)) continue; const r = { ...c.r }; delete r[op.k]; const z = { ...c, r }; if (!Object.keys(r).length) delete z.r; if (Object.keys(z).length) o.cells[op.i] = z; else delete o.cells[op.i]; } }
    else if (op.t === 'itemdel') { s.items = s.items.filter((x) => x.i !== op.i); for (const o of s.opts) delete o.cells[op.i]; }
    else if (op.t === 'optadd') { if (opt(op.o)) continue; const f = opt(op.from), same = f?.s === op.s; s.opts.push({ o: op.o, s: op.s, b: same ? f.b : '', m: same ? f.m : '', mid: same ? f.mid : '', n: '', ...(op.set || {}), cells: { ...(f?.cells || {}) } }); }
    else if (op.t === 'optset') s.opts = s.opts.map((o) => (o.o === op.o ? { ...o, ...op.set } : o));
    else if (op.t === 'optdel') s.opts = s.opts.filter((o) => o.o !== op.o);
    else if (op.t === 'name') s.name = op.v;
    else if (op.t === 'fx') { s.fxLive = !!op.live; s.fx = { ...s.fx, ...(op.rates?.USD ? { USD: n(op.rates.USD) } : {}), ...(op.rates?.CNY ? { CNY: n(op.rates.CNY) } : {}) }; }
  }
  return s;
}

/** one of ours beside one of the competitor's: the rows, and the totals — the difference is of the items priced on both sides */
export function pairOf(sheet, a, b) {
  const fx = sheet.fx; const T = { o: 0, c: 0, on: 0, cn: 0, n: 0, bo: 0, bc: 0, of: sheet.items.length };
  const rows = sheet.items.map((it) => {
    const x = a?.cells?.[it.i] || {}, y = b?.cells?.[it.i] || {}; const ox = priced(x), cy = priced(y); const ov = cost(x, fx), cv = cost(y, fx);
    if (ox) { T.o += ov; T.on += 1; } if (cy) { T.c += cv; T.cn += 1; }
    const both = ox && cy; if (both) { T.n += 1; T.bo += ov; T.bc += cv; }
    return { ...it, x, y, ov: ox ? ov : null, cv: cy ? cv : null, d: both ? ov - cv : null, pct: both && cv > 0 ? (ov - cv) / cv : null };
  });
  return { rows, T: { ...T, d: T.n ? T.bo - T.bc : null, pct: T.n && T.bc > 0 ? (T.bo - T.bc) / T.bc : null } };
}

/**
 * the summary of a pair (02-01-2027, plant: "pehle summary tab aana chahiye tha"): group by group (an item without a group stands for itself),
 * the items that differ most, in which currency each side is bought, and what is not priced yet
 */
export function sumOf(sheet, a, b) {
  const P = pairOf(sheet, a, b), m = new Map();
  for (const r of P.rows) { const k = r.g || r.n; if (!m.has(k)) m.set(k, { k, own: !r.g, rows: [], o: 0, c: 0, on: 0, cn: 0, n: 0, bo: 0, bc: 0 }); const g = m.get(k); if (r.g) g.own = false; g.rows.push(r); if (r.ov != null) { g.o += r.ov; g.on += 1; } if (r.cv != null) { g.c += r.cv; g.cn += 1; } if (r.d != null) { g.n += 1; g.bo += r.ov; g.bc += r.cv; } }
  const groups = [...m.values()].map((g) => ({ ...g, d: g.n ? g.bo - g.bc : null, pct: g.n && g.bc > 0 ? (g.bo - g.bc) / g.bc : null }));
  const D = P.rows.filter((r) => r.d != null && Math.abs(r.d) >= 0.005); const more = D.filter((r) => r.d > 0).sort((x, y) => y.d - x.d), less = D.filter((r) => r.d < 0).sort((x, y) => x.d - y.d);
  const cur = (o) => { const t = { INR: 0, USD: 0, CNY: 0 }, nat = { USD: 0, CNY: 0 }; for (const c of Object.values(o?.cells || {})) { if (!priced(c)) continue; const k = c.c || 'INR'; t[k] += cost(c, sheet.fx); if (k !== 'INR') nat[k] += native(c); } return { t, nat, sum: t.INR + t.USD + t.CNY }; };
  return { ...P, groups, more, less, cur: { o: cur(a), c: cur(b) }, miss: { o: P.rows.filter((r) => r.ov == null).map((r) => r.n), c: P.rows.filter((r) => r.cv == null).map((r) => r.n) } };
}

/** the variance kept in the log: of one option (or all), from a day on → { price, qty, duty, cur, fx, sum, fill, n } */
export function varOf(log, { o = '', from = '' } = {}) {
  const r = { price: 0, qty: 0, duty: 0, cur: 0, fx: 0, sum: 0, fill: 0, n: 0 };
  for (const e of log || []) { if ((o && e.o !== o) || (from && String(e.at).slice(0, 10) < from) || !e.v) continue; if (e.v === 'fill') { r.fill += n(e.d); continue; } r[e.v] += n(e.d); r.sum += n(e.d); r.n += 1; }
  return r;
}
/** what the written changes moved each box: { 'option|item': ₹ } (the currency rate is not in it: it moves the whole option) */
export function cellVar(log) {
  const m = {}; for (const e of log || []) if (e.k === 'cell' && VAR[e.v]) m[`${e.o}|${e.i}`] = (m[`${e.o}|${e.i}`] || 0) + n(e.d);
  return m;
}
/** the log day by day, newest first → [{ day, rows, v }] */
export function daysOf(log) {
  const out = []; for (const e of log || []) { const day = String(e.at).slice(0, 10); let g = out[out.length - 1]; if (!g || g.day !== day) { g = { day, rows: [] }; out.push(g); } g.rows.push(e); }
  return out.map((g) => ({ ...g, v: varOf(g.rows) }));
}

/** a price as people type it: "4.2", "$4.2", "¥ 30", "30 rmb", "₹1,200" → { v: number | null (empty) | NaN, c: currency written in it } */
export function moneyIn(t) {
  const s = String(t ?? '').trim().replace(/\s*\/\s*-+$/, ''); if (!s) return { v: null, c: '' };   // "120/-"
  const c = /\$|usd|dollar/i.test(s) ? 'USD' : /¥|￥|元|cny|rmb|yuan/i.test(s) ? 'CNY' : /₹|inr|\brs\b|rupee/i.test(s) ? 'INR' : '';
  const x = s.replace(/us\$|[$¥￥元₹,\s]|usd|dollars?|cny|rmb|yuan|inr|rupees?|rs\.?/gi, '');
  return { v: x !== '' && Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : NaN, c };
}
export const numIn = (t) => { const s = String(t ?? '').replace(/[,%\s]/g, ''); if (!s) return null; return Number.isFinite(Number(s)) && Number(s) >= 0 ? Number(s) : NaN; };
/** cells copied in Excel → rows of texts; null = a single value, a normal paste */
export const gridIn = (t) => { const s = String(t || '').replace(/\r/g, '').replace(/\n+$/, ''); return /[\t\n]/.test(s) ? s.split('\n').map((r) => r.split('\t').map((x) => x.trim())) : null; };
export const COLS = ['sp', 'q', 'p', 'c', 'x'];
/** the operations of one typed / pasted text on one box → [] when it is not understood */
export function opsOf(o, i, f, text) {
  if (f === 'sp') return [{ t: 'cell', o, i, f, v: String(text ?? '').trim().slice(0, 200) }];
  if (f === 'c') { const c = String(text ?? '').trim().toUpperCase(); const k = SIGN[c] ? c : moneyIn(`${text}`).c; return k ? [{ t: 'cell', o, i, f, v: k }] : []; }
  if (f === 'p') { const m = moneyIn(text); return Number.isNaN(m.v) ? [] : [{ t: 'cell', o, i, f, v: m.v ?? '', ...(m.c && m.v != null ? { c: m.c } : {}) }]; }
  const v = numIn(text); return Number.isNaN(v) ? [] : [{ t: 'cell', o, i, f, v: v ?? '' }];
}

/**
 * rows copied in Excel → new items. With a header row the columns are found by their names (Category, Item, Spec, Qty, Price, Currency,
 * Duty %), in any order; without one they are item, spec, qty, price, currency, duty %. g = the category for the rows that bring none
 */
export function itemsIn(G, newId, g = '') {
  const of = (h) => { const s = txt(h).toLowerCase(); return /^(category|group|commodity|type)\b/.test(s) ? 'g' : /^(item|part|component|description|name|material)\b/.test(s) ? 'n' : /^spec/.test(s) ? 'sp' : /^(qty|quantity|qpa)\b/.test(s) ? 'q' : /^(price|rate|unit price|cost)\b/.test(s) ? 'p' : /^(currency|cur)\b/.test(s) ? 'c' : /^(duty|freight)\b/.test(s) ? 'x' : ''; };
  const H = (G[0] || []).map(of), head = H.includes('n') && H.filter(Boolean).length > 1; const C = head ? H : ['n', ...COLS];
  const at = (r, f) => { const k = C.indexOf(f); return k < 0 ? '' : txt(r[k]); };
  return (head ? G.slice(1) : G).filter((r) => at(r, 'n')).slice(0, 400).map((r) => { const c = {}; for (const f of COLS) if (at(r, f)) for (const z of opsOf('', '', f, at(r, f))) { c[z.f] = z.v; if (z.c) c.c = z.c; } if (c.c === 'INR') delete c.c; if (!c.p && c.p !== 0) delete c.p; const k = (at(r, 'g') || g).slice(0, 40); return { i: newId('i'), n: at(r, 'n').slice(0, 100), ...(k ? { g: k } : {}), o: c }; });
}

/** the parts of CCM as items: spec, quantity and the cost that is written there (ours), and what is known of the competitor's part */
export function fromCcm(doc, groups, newId) {
  const R = ratesNow(doc), by = Object.fromEntries((doc.parts || []).map((p) => [p.id, p])), mat = Object.fromEntries((doc.mats || []).map((m) => [m.id, m.name]));
  const r4 = (v) => Math.round(v * 10000) / 10000; const j = (...a) => a.filter(Boolean).join(' · ').slice(0, 200);
  return (doc.parts || []).filter((p) => !isAlt(p) && (!groups || groups.has(grpOf(p)))).map((p) => {
    const c = partCost(p, R, by), q = qpaOf(p); const o = { sp: j(p.kind === 'mould' ? mat[p.mat] : '', n(p.wt) ? `${n(p.wt)} g` : '', p.spec), q };
    if (p.kind === 'bop' && n(p.price) > 0 && !n(p.proc) && SIGN[p.cur || 'INR']) { o.p = n(p.price); if (p.cur && p.cur !== 'INR') o.c = p.cur; if (n(p.loss) + n(p.adder)) o.x = r4(n(p.loss) + n(p.adder)); } else if (c.total > 0 && !c.missing) o.p = r4(c.total);
    const y = { sp: j(p.cMat, n(p.cWt) ? `${n(p.cWt)} g` : '', p.cSpec) }; if (n(p.cQpa)) y.q = n(p.cQpa); else if (y.sp && q !== 1) y.q = q;
    const clean = (k) => { if (!k.sp) delete k.sp; if (k.q === 1) delete k.q; return k; };
    const ps = [], ro = {}, rc = {}; for (const s of p.specs || []) { const name = txt(s.n).slice(0, 40), k = parKey(name); if (!name || ps.length >= 40 || ps.some((x) => x.k === k)) continue; ps.push({ k, n: name, ...(txt(s.u) ? { u: txt(s.u) } : {}), ...(txt(s.s) ? { s: txt(s.s) } : {}) }); if (txt(s.o)) ro[k] = txt(s.o); if (txt(s.c)) rc[k] = txt(s.c); }
    if (Object.keys(ro).length) o.r = ro; if (Object.keys(rc).length) y.r = rc;   // the readings of the part come along
    return { i: newId(), n: String(p.name).slice(0, 100), g: grpOf(p), ...(ps.length ? { ps } : {}), o: clean(o), c: clean(y) };
  });
}

/* ── words and figures ── */
const loc = (v, d) => Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const neg = (v, d) => (Number(v.toFixed(d)) < 0 ? '−' : '');
/** ₹ 1,234 — whole rupees from 1,000 on, paise below (a screw costs ₹ 0.35) */
export const rs = (v, d = null) => { if (v == null || !Number.isFinite(v)) return '—'; const k = d ?? (Math.abs(v) >= 1000 ? 0 : 2); return `${neg(v, k)}₹ ${loc(v, k)}`; };
export const money = (v, cur, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `${neg(v, d)}${SIGN[cur]} ${Math.abs(v).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const signed = (v, d = null) => (v == null ? '—' : `${v > 0 && Number(v.toFixed(d ?? (Math.abs(v) >= 1000 ? 0 : 2))) > 0 ? '+' : ''}${rs(v, d)}`);   // no sign on what rounds to 0
export const pct = (v) => { if (v == null) return '—'; const t = Math.abs(v * 100).toFixed(1); return `${Number(t) === 0 ? '' : v > 0 ? '+' : '−'}${t}%`; };
/** a log line in words: what, before, after */
export function sayOf(e) {
  const F = { sp: 'Spec', q: 'Quantity', p: 'Price', c: 'Currency', x: 'Duty / freight %' }; const q = (v) => (v == null ? '—' : String(v)); const pr = (v, c) => (v == null ? '—' : `${SIGN[c] || '₹'} ${n(v).toLocaleString('en-IN', { maximumFractionDigits: 4 })}`);
  if (e.k === 'cell' && e.f === 'r') return { what: e.n, f: `Spec · ${e.pn}`, a: [q(e.a), e.a && e.u].filter(Boolean).join(' '), b: [q(e.b), e.b && e.u].filter(Boolean).join(' ') };
  if (e.k === 'cell') return { what: e.n, f: F[e.f] || '', a: e.f === 'p' ? pr(e.a, e.ca) : e.f === 'c' ? SIGN[e.a] || q(e.a) : e.f === 'x' ? `${q(e.a ?? 0)}%` : q(e.a ?? (e.f === 'q' ? 1 : null)), b: e.f === 'p' ? pr(e.b, e.cb) : e.f === 'c' ? SIGN[e.b] || q(e.b) : e.f === 'x' ? `${q(e.b ?? 0)}%` : q(e.b ?? (e.f === 'q' ? 1 : null)) };
  if (e.k === 'fx') { const c = ['USD', 'CNY'].filter((k) => Math.abs(n(e.a?.[k]) - n(e.b?.[k])) >= 0.00005); const t = (r) => c.map((k) => `${SIGN[k]}1 = ₹ ${n(r?.[k]).toFixed(2)}`).join(', '); return { what: 'Whole option', f: 'Currency rate', a: t(e.a), b: t(e.b) }; }
  if (e.k === 'item' && e.f === 'g') return { what: e.n, f: 'Category', a: q(e.a || null), b: q(e.b || null) };
  if (e.k === 'head') return { what: 'Comparison', f: { new: 'Started', copy: 'Copied from', name: 'Name', fx: 'Rate' }[e.f] || '', a: q(e.a), b: q(e.b) };
  return { what: e.n || (e.k.startsWith('opt') ? 'Option' : ''), f: { 'item+': 'Item added', 'item-': 'Item removed', item: 'Item renamed', 'opt+': 'Option added', 'opt-': 'Option removed', opt: 'Model / name' }[e.k] || e.k, a: q(e.a), b: q(e.b) };
}

/** the workbook: the two options side by side, every option, and the history of the changes */
export function cccBook(sheet, a, b) {
  const t = (v, s = 'text') => ({ v: v ?? '', s }); const num = (v, s = 'dec2') => (v == null ? t('') : { v: Math.round(v * 10000) / 10000, s }); const H = (l) => l.map((v) => ({ v, s: 'head' }));
  const A = optName(a, sheet.opts), B = optName(b, sheet.opts), P = pairOf(sheet, a, b), fx = sheet.fx;
  const side = (c, v, it) => [t(specOf(c, it)), num(priced(c) || c.q != null ? c.q ?? 1 : null), num(c.p ?? null), t(priced(c) ? c.c || 'INR' : ''), num(c.x ?? null), num(v)];
  const pair = { name: 'Comparison', freezeRow: 5, headerRow: 5, cols: [34, 18, 26, 8, 11, 10, 9, 13, 26, 8, 11, 10, 9, 13, 13, 11].map((width) => ({ width })), rows: [
    [{ v: sheet.name, s: 'title' }], [{ v: `${A}  vs  ${B}`, s: 'subtitle' }], [{ v: `$1 = ₹ ${n(fx.USD).toFixed(4)} · ¥1 = ₹ ${n(fx.CNY).toFixed(4)} (${sheet.fxLive ? 'live rate' : 'fixed rate'})`, s: 'note' }], [],
    H(['Item', 'Category', `${A}: spec`, 'Qty', 'Price', 'Currency', 'Duty %', 'Cost ₹', `${B}: spec`, 'Qty', 'Price', 'Currency', 'Duty %', 'Cost ₹', 'Difference ₹', 'Difference %']),
    ...P.rows.map((r) => [t(r.n, 'textBold'), t(r.g), ...side(r.x, r.ov, r), ...side(r.y, r.cv, r), num(r.d), r.pct == null ? t('') : { v: Math.round(r.pct * 1000) / 10, s: 'signed1' }]),
    [t('Total', 'totalLabel'), ...Array(6).fill(t('', 'totalLabel')), { v: Math.round(P.T.o * 100) / 100, s: 'totalValue' }, ...Array(5).fill(t('', 'totalLabel')), { v: Math.round(P.T.c * 100) / 100, s: 'totalValue' }, P.T.d == null ? t('', 'totalLabel') : { v: Math.round(P.T.d * 100) / 100, s: 'totalValue' }, P.T.pct == null ? t('', 'totalLabel') : { v: Math.round(P.T.pct * 1000) / 10, s: 'totalValue' }],
    ...(P.T.n < P.T.of ? [[{ v: `The difference is of the ${P.T.n} items priced on both sides.`, s: 'note' }]] : [])] };
  const all = { name: 'All options', freezeRow: 1, headerRow: 1, cols: [34, 18, ...sheet.opts.flatMap(() => [26, 13])].map((width) => ({ width })), rows: [H(['Item', 'Category', ...sheet.opts.flatMap((o) => [`${optName(o, sheet.opts)}: spec`, 'Cost ₹'])]),
    ...sheet.items.map((it) => [t(it.n, 'textBold'), t(it.g), ...sheet.opts.flatMap((o) => { const c = o.cells[it.i] || {}; return [t(specOf(c, it)), num(priced(c) ? cost(c, fx) : null)]; })]),
    [t('Total ₹', 'totalLabel'), t('', 'totalLabel'), ...sheet.opts.flatMap((o) => [t('', 'totalLabel'), { v: Math.round(total(o, fx) * 100) / 100, s: 'totalValue' }])]] };
  const d2 = (x) => `${x.slice(8, 10)}-${x.slice(5, 7)}-${x.slice(0, 4)}${x.slice(10, 16)}`;
  const log = { name: 'Variance history', freezeRow: 1, headerRow: 1, autoFilter: `A1:J${(sheet.log || []).length + 1}`, cols: [18, 30, 30, 20, 26, 26, 16, 14, 14, 12].map((width) => ({ width })), rows: [H(['Date', 'Option', 'Item', 'Changed', 'Before', 'After', 'Counts as', 'Effect ₹', 'Cost after ₹', 'By']),
    ...(sheet.log || []).map((e) => { const s = sayOf(e); return [t(d2(String(e.at))), t(e.on), t(s.what, 'textBold'), t(s.f), t(s.a), t(s.b), t(VAR[e.v] ? 'Variance' : e.v === 'fill' ? 'Filled / removed' : ''), num(e.d ?? null), num(e.t ?? null), t(e.by)]; })] };
  const spec = { name: 'Specs', freezeRow: 1, headerRow: 1, cols: [30, 26, 10, 20, ...sheet.opts.map(() => 24)].map((width) => ({ width })), rows: [H(['Item', 'Parameter', 'Unit', 'Spec', ...sheet.opts.map((o) => optName(o, sheet.opts))]),
    ...sheet.items.flatMap((it) => [...(sheet.opts.some((o) => txt(o.cells[it.i]?.sp)) ? [[t(it.n, 'textBold'), t('Make / grade / remark'), t(''), t(''), ...sheet.opts.map((o) => t(o.cells[it.i]?.sp))]] : []), ...(it.ps || []).filter((p) => txt(p.s) || sheet.opts.some((o) => txt(o.cells[it.i]?.r?.[p.k]))).map((p) => [t(it.n, 'textBold'), t(p.n), t(p.u), t(p.s), ...sheet.opts.map((o) => t(o.cells[it.i]?.r?.[p.k]))])])] };
  const Q = sumOf(sheet, a, b); const sum = { name: 'Summary', freezeRow: 4, headerRow: 4, cols: [34, 16, 16, 16, 13].map((width) => ({ width })), rows: [[{ v: sheet.name, s: 'title' }], [{ v: `${A}  vs  ${B}`, s: 'subtitle' }], [],
    H(['Category', `${A} ₹`, `${B} ₹`, 'Difference ₹', 'Difference %']), ...Q.groups.map((g) => [t(g.k, 'textBold'), num(g.on ? g.o : null), num(g.cn ? g.c : null), num(g.d), g.pct == null ? t('') : { v: Math.round(g.pct * 1000) / 10, s: 'signed1' }]),
    [t('Total', 'totalLabel'), { v: Math.round(P.T.o * 100) / 100, s: 'totalValue' }, { v: Math.round(P.T.c * 100) / 100, s: 'totalValue' }, P.T.d == null ? t('', 'totalLabel') : { v: Math.round(P.T.d * 100) / 100, s: 'totalValue' }, P.T.pct == null ? t('', 'totalLabel') : { v: Math.round(P.T.pct * 1000) / 10, s: 'totalValue' }]] };
  return [sum, pair, ...(spec.rows.length > 1 ? [spec] : []), all, log];
}
