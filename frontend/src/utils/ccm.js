/**
 * CCM — cost comparison of the models (25-12-2026, plant: "PP / ABS material, moulding parts hm bnate hain, cost change hoti
 * rehti hai, motor ki cost dollar me … RM cost ka variance aata rhega"; later the same day: the Bare PCB and PCBA costing
 * workbooks — a PCBA is a sub-assembly of components with SMT / THT / test conversion).
 * A rate set R = { mats: {id: ₹/kg}, fx: {USD: ₹}, parts: {id: {price, cur, proc, wt, scrap, mat, loss, adder, smt, tht, test}} }
 * — "now" or a kept version.
 *   moulded  : wt g × (1 + scrap %) ÷ 1000 × ₹/kg of its material + proc ₹ a piece
 *   bought   : price × ₹ of its currency × (1 + loss % + adder %) + proc ₹      loss = attrition / overage, adder = freight, duty, sourcing
 *   other    : price ₹ × (1 + loss % + adder %) + proc ₹
 *   sub-assy : Σ qty × its parts + SMT + THT + test + proc ₹ a piece (a PCBA: components + conversion)
 *   model    : Σ qty × part + extra ₹ a set
 * The change of a model between two rate sets (A → B) is split exactly (the cost is linear) by its drivers:
 *   mat:<id>  kg × (rate B − rate A)                     wt      (kg B − kg A) × rate B (weight / scrap / material changed)
 *   fx:<cur>  price B × (fx B − fx A) × uplift A         price   (price B − price A) × fx A × uplift A
 *   adder     price B × fx B × (uplift B − uplift A)     proc    process / SMT / THT / test ₹ changed
 * Price build-up (Rates → Overhead & profit): material × (1 + material OH %) + conversion × (1 + mfg OH %), + SG&A %, + profit %
 * = ex-works price, + freight % = delivered.
 */
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const KINDS = { mould: 'Moulded (in-house)', bop: 'Bought out', other: 'Other', assy: 'Sub-assembly (PCBA …)' };
const MAX_DEPTH = 5;

const snapOf = (p) => ({ price: n(p.price), cur: p.cur || 'INR', proc: n(p.proc), wt: n(p.wt), scrap: n(p.scrap), mat: p.mat || '', loss: n(p.loss), adder: n(p.adder), smt: n(p.smt), tht: n(p.tht), test: n(p.test) });
/** the rate set of now (from the doc) */
export function ratesNow(doc) {
  const parts = {};
  for (const p of doc?.parts || []) parts[p.id] = snapOf(p);
  return { id: 'now', name: 'Now', mats: Object.fromEntries((doc?.mats || []).map((m) => [m.id, n(m.rate)])), fx: { ...(doc?.fx || {}) }, parts };
}
/** a kept version as a rate set — a part or material not in it takes the value of now */
export function ratesOf(ver, doc) {
  if (!ver || ver === 'now') return ratesNow(doc);
  const now = ratesNow(doc);
  const parts = { ...now.parts };
  for (const [id, p] of Object.entries(ver.parts || {})) if (parts[id]) parts[id] = { ...parts[id], ...p };
  return { id: ver.id, name: ver.name, at: ver.at, mats: { ...now.mats, ...(ver.mats || {}) }, fx: { ...now.fx, ...(ver.fx || {}) }, parts };
}
const fxOf = (R, cur) => (!cur || cur === 'INR' ? 1 : n(R.fx?.[cur]));
const addTo = (o, k, v) => { if (v) o[k] = (o[k] || 0) + v; };
const view = (part, R) => ({ ...part, ...(R.parts?.[part.id] || {}) });

/* ── 26-12-2026 (plant: "QPA add kar do, phir usse total part weight bhi aaye"): quantity per assembly ── */
const TQ = {};   // the QPA of the standard SAWM parts, filled below
/** QPA of a part: how many of it one machine takes (part list) — a part saved before there was a QPA: the standard one, else 1 */
export const qpaOf = (p) => (p?.qpa === 0 || (p?.qpa != null && p.qpa !== '' && Number.isFinite(Number(p.qpa))) ? Number(p.qpa) : TQ[p?.code] || 1);
/** the net weight of one piece in g (without runner / scrap) — a sub-assembly: Σ its parts */
export function wtOf(part, R, by = {}, depth = 0) {
  if (!part) return 0;
  if (part.kind === 'assy') return depth >= MAX_DEPTH ? 0 : (part.sub || []).reduce((a, r) => { const c = by[r.part]; return a + (c && c.id !== part.id ? wtOf(c, R, by, depth + 1) * n(r.qty) : 0); }, 0);
  return n(R ? view(part, R).wt : part.wt);
}
/** the QPA of a part changed: the models that still take the old QPA follow it, a model with its own QPA keeps it → models changed */
export function setQpa(doc, part, v) {
  const old = qpaOf(part); part.qpa = v;
  if (!(v > 0) || old === v) return 0;
  let k = 0;
  for (const b of Object.values(doc.boms || {})) { let hit = false; for (const r of b.rows || []) if (r.part === part.id && n(r.qty) === old) { r.qty = v; hit = true; } if (hit) k += 1; }
  return k;
}

/**
 * one part at a rate set → { kg, rm, bop, proc, conv, total, byMat, byCur, kgByMat, missing, kind, ... }
 * by: the parts by id (needed for a sub-assembly)
 */
export function partCost(part, R, by = {}, depth = 0) {
  const p = view(part, R);
  const kind = part.kind || 'other';
  const o = { kind, kg: 0, rate: 0, fx: 1, rm: 0, bop: 0, proc: n(p.proc), conv: 0, total: 0, byMat: {}, byCur: {}, kgByMat: {}, missing: '', mat: '', cur: 'INR', price: n(p.price), up: 1 };
  if (kind === 'mould') {
    o.kg = (n(p.wt) * (1 + n(p.scrap) / 100)) / 1000; o.rate = n(R.mats?.[p.mat]); o.rm = o.kg * o.rate; o.mat = p.mat;
    if (p.mat) { o.byMat[p.mat] = o.rm; o.kgByMat[p.mat] = o.kg; }
    o.missing = !p.mat ? 'material' : !o.rate ? 'material rate' : !n(p.wt) ? 'weight' : '';
  } else if (kind === 'assy') {
    o.conv = n(p.smt) + n(p.tht) + n(p.test);
    if (depth < MAX_DEPTH) for (const r of part.sub || []) {
      const c = by[r.part]; if (!c || c.id === part.id) continue;
      const k = partCost(c, R, by, depth + 1); const q = n(r.qty);
      o.rm += k.rm * q; o.bop += k.bop * q; o.proc += k.proc * q; o.conv += k.conv * q; o.kg += k.kg * q;
      for (const [m, v] of Object.entries(k.byMat)) addTo(o.byMat, m, v * q);
      for (const [m, v] of Object.entries(k.kgByMat)) addTo(o.kgByMat, m, v * q);
      for (const [c2, v] of Object.entries(k.byCur)) addTo(o.byCur, c2, v * q);
      if (k.missing && !o.missing) o.missing = `${c.name}: ${k.missing}`;
    }
    if (!(part.sub || []).length && !o.conv) o.missing = 'components';
  } else {
    o.cur = kind === 'bop' ? p.cur || 'INR' : 'INR'; o.fx = fxOf(R, o.cur); o.up = 1 + (n(p.loss) + n(p.adder)) / 100;
    o.bop = n(p.price) * o.fx * o.up; o.byCur[o.cur] = o.bop;
    o.missing = o.cur !== 'INR' && !o.fx ? `${o.cur} rate` : !n(p.price) && !o.proc ? 'price' : '';
  }
  o.total = o.rm + o.bop + o.proc + o.conv;
  return o;
}

/** a model's BOM at a rate set → { total, rm, bop, proc, conv, extra, rows, byMat, byCur, kgByMat, missing: n } */
export function bomCost(bom, by, R) {
  const out = { total: 0, rm: 0, bop: 0, proc: 0, conv: 0, extra: n(bom?.extra), rows: [], byMat: {}, byCur: {}, kgByMat: {}, missing: 0, kg: 0, net: 0 };
  for (const r of bom?.rows || []) {
    const part = by[r.part]; if (!part) continue;
    const c = partCost(part, R, by); const q = n(r.qty);
    const w = wtOf(part, R, by);
    out.rows.push({ part, qty: q, ...c, unit: c.total, total: c.total * q, wt: w, wtSet: w * q });
    out.net += (w * q) / 1000; out.kg += c.kg * q;   // net kg of the parts · kg of raw material with scrap
    out.rm += c.rm * q; out.bop += c.bop * q; out.proc += c.proc * q; out.conv += c.conv * q;
    for (const [m, v] of Object.entries(c.byMat)) addTo(out.byMat, m, v * q);
    for (const [m, v] of Object.entries(c.kgByMat)) addTo(out.kgByMat, m, v * q);
    for (const [k, v] of Object.entries(c.byCur)) addTo(out.byCur, k, v * q);
    if (c.missing) out.missing += 1;
  }
  out.total = out.rm + out.bop + out.proc + out.conv + out.extra;
  return out;
}

/** the drivers of one part × q from A to B (into D) */
function partDelta(part, by, A, B, q, D, depth = 0) {
  const add = (k, v) => { if (Math.abs(v) > 1e-12) D[k] = (D[k] || 0) + v; };
  const pa = view(part, A), pb = view(part, B);
  add('proc', (n(pb.proc) - n(pa.proc)) * q);
  if (part.kind === 'mould') {
    const kgA = (n(pa.wt) * (1 + n(pa.scrap) / 100)) / 1000, kgB = (n(pb.wt) * (1 + n(pb.scrap) / 100)) / 1000;
    const rA = n(A.mats?.[pa.mat]), rBsame = n(B.mats?.[pa.mat]), rB = n(B.mats?.[pb.mat]);
    add(`mat:${pa.mat}`, kgA * (rBsame - rA) * q);
    add('wt', (kgB * rB - kgA * rBsame) * q);
  } else if (part.kind === 'assy') {
    add('proc', (n(pb.smt) + n(pb.tht) + n(pb.test) - n(pa.smt) - n(pa.tht) - n(pa.test)) * q);
    if (depth < MAX_DEPTH) for (const r of part.sub || []) { const c = by[r.part]; if (c && c.id !== part.id) partDelta(c, by, A, B, q * n(r.qty), D, depth + 1); }
  } else {
    const bopK = part.kind === 'bop';
    const curA = bopK ? pa.cur || 'INR' : 'INR', curB = bopK ? pb.cur || 'INR' : 'INR';
    const fa = fxOf(A, curA), fbA = fxOf(B, curA), fb = fxOf(B, curB);
    const ua = 1 + (n(pa.loss) + n(pa.adder)) / 100, ub = 1 + (n(pb.loss) + n(pb.adder)) / 100;
    add('price', (n(pb.price) - n(pa.price)) * fa * ua * q);
    add(`fx:${curA}`, n(pb.price) * (fbA - fa) * ua * q);
    if (fb !== fbA) add('price', n(pb.price) * (fb - fbA) * ua * q);   // the currency of the part itself changed
    add('adder', n(pb.price) * fb * (ub - ua) * q);
  }
}

/** the change of a model A → B by driver → { a, b, d, pct, drivers: [{key, label, v}] (largest first) } */
export function variance(bom, by, A, B, names = {}) {
  const a = bomCost(bom, by, A).total, b = bomCost(bom, by, B).total;
  const D = {};
  for (const r of bom?.rows || []) { const part = by[r.part]; if (part) partDelta(part, by, A, B, n(r.qty), D); }
  const label = (k) => (k.startsWith('mat:') ? `${names[k.slice(4)] || 'Material'} rate` : k.startsWith('fx:') ? `${k.slice(3)} rate` : k === 'wt' ? 'Weight / scrap' : k === 'price' ? 'Part prices' : k === 'proc' ? 'Process / SMT / THT / test ₹' : k === 'adder' ? 'Loss & adder %' : k);
  const drivers = Object.entries(D).filter(([k]) => k !== 'fx:INR').map(([key, v]) => ({ key, label: label(key), v })).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  return { a, b, d: b - a, pct: a ? (b - a) / a : null, drivers };
}

/** the price build-up of a cost (Rates → Overhead & profit) → { mat, conv, matOh, mfgOh, sga, profit, exw, freight, price } */
export function buildUp(c, ohd = {}) {
  const mat = n(c?.rm) + n(c?.bop), conv = n(c?.proc) + n(c?.conv) + n(c?.extra);
  const matOh = (mat * n(ohd.matOh)) / 100, mfgOh = (conv * n(ohd.mfgOh)) / 100;
  const base = mat + conv + matOh + mfgOh;
  const sga = (base * n(ohd.sga)) / 100;
  const profit = ((base + sga) * n(ohd.profit)) / 100;
  const exw = base + sga + profit;
  const freight = (exw * n(ohd.freight)) / 100;
  return { mat, conv, matOh, mfgOh, sga, profit, exw, freight, price: exw + freight, on: ['matOh', 'mfgOh', 'sga', 'profit', 'freight'].some((k) => n(ohd[k]) > 0) };
}

const pctIn = (v) => { const x = n(v); return x > 0 && x <= 1 ? x * 100 : x; };   // 0.02 in a sheet = 2 %
const txt = (v) => String(v ?? '').trim();
/** a row that has a label in its first cell → the first number after it */
const valueOf = (rows, re) => { for (const r of rows || []) { if (re.test(txt(r?.[0]))) { for (const c of r.slice(1)) if (Number.isFinite(Number(c)) && txt(c) !== '') return Number(c); } } return null; };
const textOf = (rows, re) => { for (const r of rows || []) if (re.test(txt(r?.[0]))) return txt(r?.[1]); return ''; };

/**
 * The PCB / PCBA costing workbooks (OPEX Community format) → what CCM takes from them.
 *   PCBA: sheet "BOM Costing" (Description · Manufacturer part no. · Category · Qty / board · Unit price · Price ccy · Price source ·
 *         Loss % override) → bought-out parts + one sub-assembly; sheet "Costing Summary" → SMT, THT and test ₹ a board,
 *         and the sourcing adder % (inbound freight, duty & sourcing premium ÷ components)
 *   Bare PCB: sheets "Board Specification" + "Costing Summary" → one part, the selected price per good board
 * sheets: [{ name, rows }] (readWorkbook)
 * → { kind: 'pcba' | 'pcb' | null, assy?: {code, name}, parts: [...], sub: [{code, qty}], conv: {smt, tht, test, proc}, adder, fx: {CUR: rate}, note }
 */
export function fromCostingWorkbook(sheets) {
  const sh = (re) => (sheets || []).find((s) => re.test(String(s.name)));
  const sum = sh(/costing summary/i)?.rows || [];
  const fxRows = sh(/commercial/i)?.rows || [];
  const fx = {};
  { const i = fxRows.findIndex((r) => /^currency$/i.test(txt(r?.[0])) && /rate/i.test(txt(r?.[1])));
    if (i >= 0) for (const r of fxRows.slice(i + 1)) { const c = txt(r?.[0]).toUpperCase(); if (/^[A-Z]{3}$/.test(c) && c !== 'INR' && Number(r?.[1]) > 0) fx[c] = Number(r[1]); } }
  const bom = sh(/bom/i);
  if (bom) {
    const rows = bom.rows;
    const h = rows.findIndex((r) => (r || []).some((c) => /^description$/i.test(txt(c))) && (r || []).some((c) => /qty/i.test(txt(c))));
    if (h < 0) return { kind: null, note: 'The BOM sheet has no header row (Description · Qty / board · Unit price).' };
    const H = rows[h].map((c) => txt(c).toLowerCase());
    const col = (re) => H.findIndex((x) => re.test(x));
    const C = { desig: col(/designator/), desc: col(/^description$/), mpn: col(/part no|mpn|part number/), cat: col(/category/), qty: col(/qty/), price: col(/unit price/), cur: H.findIndex((x) => /ccy|currency/.test(x) && !/unit price|quote/.test(x)), src: col(/source/), loss: col(/loss/) };
    const v = (re) => n(valueOf(sum, re));
    const comps = v(/components - price/i);
    const lossAll = comps > 0 ? Math.round((v(/attrition|overage/i) / comps) * 10000) / 100 : 0;   // the workbook's attrition ÷ components, for lines without their own
    const parts = []; const sub = [];
    for (const r of rows.slice(h + 1)) {
      const desc = txt(r?.[C.desc]); const qty = n(r?.[C.qty]);
      if (!desc || qty <= 0) continue;
      const code = txt(r?.[C.mpn]) || desc.slice(0, 40);
      const cur = (txt(r?.[C.cur]).toUpperCase() || 'INR').slice(0, 3);
      parts.push({ code, name: desc, kind: 'bop', price: n(r?.[C.price]), cur, loss: C.loss >= 0 && txt(r?.[C.loss]) !== '' ? pctIn(r?.[C.loss]) : lossAll, adder: 0,
        note: [txt(r?.[C.cat]), txt(r?.[C.desig]), txt(r?.[C.src])].filter(Boolean).join(' · ').slice(0, 120) });
      sub.push({ code, qty });
    }
    const spec = sh(/assembly spec/i)?.rows || [];
    const conv = { smt: v(/SMT line/i) + v(/SMT consumables/i) + v(/set-up|feeder|kitting/i), tht: v(/^\s*\d*\s*THT/i), test: v(/test, programming|^\s*\d*\s*test/i), proc: v(/coating|potting/i) + v(/rework/i) + v(/packaging/i) };
    const adder = comps > 0 ? ((v(/inbound freight|sourcing premium/i) + v(/carrying|obsolescence/i)) / comps) * 100 : 0;
    return { kind: 'pcba', assy: { code: textOf(spec, /assembly part number/i) || 'PCBA', name: textOf(spec, /^description$/i) || 'PCBA' }, parts, sub, conv, adder: Math.round(adder * 100) / 100, fx,
      note: `${parts.length} BOM lines` };
  }
  const spec = sh(/board spec/i)?.rows;
  if (spec) {
    const price = valueOf(sum, /selected price per good unit/i);
    const code = textOf(spec, /^part number/i) || 'PCB';
    return { kind: 'pcb', parts: [{ code, name: `Bare PCB · ${textOf(spec, /^description/i) || code}`.slice(0, 80), kind: 'other', price: Math.round(n(price) * 100) / 100, cur: 'INR', loss: 0, adder: 0, note: 'From the Bare PCB costing workbook (selected price per good board)' }], sub: [], conv: {}, adder: 0, fx, note: 'Bare PCB' };
  }
  return { kind: null, note: 'Not a PCB / PCBA costing workbook (no "BOM Costing" or "Board Specification" sheet).' };
}

/* ── 25-12-2026 (plant: "isko or upgrade kro SAWM ke according"): the semi-automatic washing machine ── */
export const GROUPS = ['Plastic parts', 'Motors', 'Electricals', 'Mechanical / drive', 'Glass', 'PCBA / electronics', 'Packing', 'Hardware', 'Other'];
/** the cost group of a part: its own, else by its type */
export const grpOf = (p) => p?.grp || (p?.kind === 'mould' ? 'Plastic parts' : p?.kind === 'assy' ? 'PCBA / electronics' : 'Other');
/** a model's cost by group (top-level rows) → [[group, ₹]] largest first */
export function byGroup(bom, by, R) {
  const g = {};
  for (const r of bom?.rows || []) { const p = by[r.part]; if (!p) continue; const c = partCost(p, R, by); g[grpOf(p)] = (g[grpOf(p)] || 0) + c.total * n(r.qty); }
  if (n(bom?.extra)) g['Other ₹ a set'] = n(bom.extra);
  return Object.entries(g).sort((a, b) => b[1] - a[1]);
}
/** "7.5 Kg" / "7.5" / "7.5KG" → 7.5 (the washing capacity of the Model master) */
export const capacityKg = (m) => { const x = /(\d+(?:\.\d+)?)/.exec(String(m?.capacity ?? '')); const v = x ? Number(x[1]) : 0; return v > 0 && v < 50 ? v : 0; };

/**
 * The standard parts of a semi-automatic washing machine (twin tub) — a starting list to fill with weights and prices.
 * [code, name, kind, group, material name, qty in a machine]
 */
export const SAWM_TEMPLATE = [
  ['SAWM-CAB', 'Outer cabinet / body', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-WTUB', 'Wash tub', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-STUB', 'Spin tub (inner basket)', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-SBASE', 'Spin tub base / cover', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-PULS', 'Pulsator', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-TOP', 'Top cover / frame', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-LIDW', 'Lid – wash side', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-LIDS', 'Lid – spin side', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-BASE', 'Base / bottom stand', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-FILT', 'Lint filter', 'mould', 'Plastic parts', 'PP', 1],
  ['SAWM-CPNL', 'Control panel', 'mould', 'Plastic parts', 'ABS', 1],
  ['SAWM-KNOB', 'Knobs (set)', 'mould', 'Plastic parts', 'ABS', 1],
  ['SAWM-GLASS', 'Toughened glass lid', 'other', 'Glass', '', 0],
  ['SAWM-WMOT', 'Wash motor', 'bop', 'Motors', '', 1],
  ['SAWM-SMOT', 'Spin motor', 'bop', 'Motors', '', 1],
  ['SAWM-WTMR', 'Wash timer', 'bop', 'Electricals', '', 1],
  ['SAWM-STMR', 'Spin timer', 'bop', 'Electricals', '', 1],
  ['SAWM-CAP', 'Motor capacitor', 'bop', 'Electricals', '', 2],
  ['SAWM-SAFE', 'Spin lid safety switch / brake', 'bop', 'Electricals', '', 1],
  ['SAWM-HARN', 'Wiring harness', 'bop', 'Electricals', '', 1],
  ['SAWM-CORD', 'Power cord with plug', 'bop', 'Electricals', '', 1],
  ['SAWM-GEAR', 'Gearbox / pulley & belt', 'bop', 'Mechanical / drive', '', 1],
  ['SAWM-DRAIN', 'Drain valve / selector', 'bop', 'Mechanical / drive', '', 1],
  ['SAWM-SEAL', 'Bearing & seal set', 'bop', 'Mechanical / drive', '', 1],
  ['SAWM-HOSE', 'Inlet & drain hose', 'bop', 'Hardware', '', 1],
  ['SAWM-SPRG', 'Springs, dampers & rubber parts', 'bop', 'Hardware', '', 1],
  ['SAWM-SCRW', 'Screws & fasteners (set)', 'bop', 'Hardware', '', 1],
  ['SAWM-CTN', 'Carton box', 'bop', 'Packing', '', 1],
  ['SAWM-EPS', 'EPS / thermocol set', 'bop', 'Packing', '', 1],
  ['SAWM-BAG', 'Poly bag, tape & straps', 'bop', 'Packing', '', 1],
  ['SAWM-MAN', 'Manual, labels & warranty card', 'bop', 'Packing', '', 1],
];
for (const t of SAWM_TEMPLATE) TQ[t[0]] = t[5] || 1;
/** the template parts into a doc (the missing ones only) → { ids: {code: id}, added } — mk makes an id */
export function addTemplate(doc, mk) {
  const ids = {}; let added = 0;
  const matId = (nm) => (doc.mats || []).find((m) => m.name.trim().toLowerCase() === nm.toLowerCase())?.id || '';
  for (const [code, name, kind, grp, mat, q] of SAWM_TEMPLATE) {
    let p = (doc.parts || []).find((x) => x.code === code);
    if (!p) { p = { id: mk(), code, name, kind, grp, mat: kind === 'mould' ? matId(mat) : '', wt: 0, scrap: kind === 'mould' ? 3 : 0, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: q || 1 }; doc.parts.push(p); added += 1; }
    ids[code] = p.id;
  }
  return { ids, added };
}

/* ── 28-12-2026 (plant: "ek hum apna daalenge, ek competitor ka, usi me spec bhi, cost hide"): our part beside the competitor's ── */
/** one part, ours against the competitor's: { ow, oq, ot, cw, cq, ct, d, pct } — grams; ct / d null until the competitor's weight is filled */
export function cmpPart(p, R, by = {}) {
  const ow = wtOf(p, R, by), oq = qpaOf(p), ot = ow * oq, cw = n(p?.cWt), cq = n(p?.cQpa) > 0 ? n(p.cQpa) : oq;   // no QPA written for the competitor: as ours
  const ct = cw > 0 ? cw * cq : null, both = ct != null && ot > 0;
  return { ow, oq, ot, cw, cq, ct, d: both ? ot - ct : null, pct: both ? (ot - ct) / ct : null };
}
/** the totals of a list: all of ours / the competitor's filled, and the parts that have both (only those are compared) */
export function cmpTotals(list, R, by = {}) {
  const t = { our: 0, comp: 0, n: 0, bOur: 0, bComp: 0 };
  for (const p of list || []) { const x = cmpPart(p, R, by); t.our += x.ot; t.comp += x.ct || 0; if (x.d != null) { t.n += 1; t.bOur += x.ot; t.bComp += x.ct; } }
  return { ...t, d: t.n ? t.bOur - t.bComp : null, pct: t.bComp > 0 ? (t.bOur - t.bComp) / t.bComp : null };
}
