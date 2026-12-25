/**
 * CCM — cost comparison of the models (25-12-2026, plant: "PP / ABS material, moulding parts hm bnate hain, cost change hoti
 * rehti hai, motor ki cost dollar me … RM cost ka variance aata rhega").
 * A rate set R = { mats: {id: ₹/kg}, fx: {USD: ₹}, parts: {id: {price, cur, proc, wt, scrap, mat}} } — "now" or a kept version.
 *   moulded  : wt g × (1 + scrap %) ÷ 1000 × ₹/kg of its material + proc ₹ a piece
 *   bought   : price × ₹ of its currency (INR 1) + proc ₹ a piece (freight, duty …)
 *   other    : price ₹ a piece (+ proc)
 *   model    : Σ qty × part + extra ₹ a set
 * The change of a model between two rate sets (A → B) is split exactly (the cost is linear) by its drivers:
 *   mat:<id>  kg × (rate B − rate A)                (weight and scrap of A)
 *   wt        (kg B − kg A) × rate B                 (a part's weight / scrap / material changed)
 *   fx:<cur>  price B × (fx B − fx A)
 *   price     (price B − price A) × fx A             (a part's own price changed)
 *   proc      proc B − proc A
 */
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const KINDS = { mould: 'Moulded (in-house)', bop: 'Bought out', other: 'Other' };

/** the rate set of now (from the doc) */
export function ratesNow(doc) {
  const parts = {};
  for (const p of doc?.parts || []) parts[p.id] = { price: n(p.price), cur: p.cur || 'INR', proc: n(p.proc), wt: n(p.wt), scrap: n(p.scrap), mat: p.mat || '' };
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

/** one part at a rate set → { kg, rm, bop, proc, total, mat, cur, missing } */
export function partCost(part, R) {
  const p = { ...part, ...(R.parts?.[part.id] || {}) };
  const kind = part.kind || 'other';
  const kg = kind === 'mould' ? (n(p.wt) * (1 + n(p.scrap) / 100)) / 1000 : 0;
  const rate = kind === 'mould' ? n(R.mats?.[p.mat]) : 0;
  const fx = kind === 'bop' ? fxOf(R, p.cur) : 1;
  const rm = kg * rate;
  const bop = kind === 'mould' ? 0 : n(p.price) * fx;
  const proc = n(p.proc);
  const missing = kind === 'mould' ? (!p.mat ? 'material' : !rate ? 'material rate' : !n(p.wt) ? 'weight' : '') : kind === 'bop' && p.cur !== 'INR' && !fx ? `${p.cur} rate` : !n(p.price) && !proc ? 'price' : '';
  return { kg, rate, fx, rm, bop, proc, total: rm + bop + proc, mat: kind === 'mould' ? p.mat : '', cur: kind === 'bop' ? p.cur || 'INR' : 'INR', price: n(p.price), kind, missing };
}

/** a model's BOM at a rate set → { total, rm, bop, proc, extra, rows: [{part, qty, unit, total, ...}], byMat: {id: ₹}, byCur: {cur: ₹}, missing: n } */
export function bomCost(bom, partsById, R) {
  const out = { total: 0, rm: 0, bop: 0, proc: 0, extra: n(bom?.extra), rows: [], byMat: {}, byCur: {}, kgByMat: {}, missing: 0 };
  for (const r of bom?.rows || []) {
    const part = partsById[r.part]; if (!part) continue;
    const c = partCost(part, R); const q = n(r.qty);
    out.rows.push({ part, qty: q, ...c, unit: c.total, total: c.total * q });
    out.rm += c.rm * q; out.bop += c.bop * q; out.proc += c.proc * q;
    if (c.mat) { out.byMat[c.mat] = (out.byMat[c.mat] || 0) + c.rm * q; out.kgByMat[c.mat] = (out.kgByMat[c.mat] || 0) + c.kg * q; }
    if (c.kind !== 'mould') out.byCur[c.cur] = (out.byCur[c.cur] || 0) + c.bop * q;
    if (c.missing) out.missing += 1;
  }
  out.total = out.rm + out.bop + out.proc + out.extra;
  return out;
}

/** the change of a model A → B by driver → { a, b, d, pct, drivers: [{key, label, v}] (largest first) } */
export function variance(bom, partsById, A, B, names = {}) {
  const a = bomCost(bom, partsById, A).total, b = bomCost(bom, partsById, B).total;
  const D = {};
  const add = (k, v) => { if (Math.abs(v) > 1e-9) D[k] = (D[k] || 0) + v; };
  for (const r of bom?.rows || []) {
    const part = partsById[r.part]; if (!part) continue;
    const q = n(r.qty);
    const pa = { ...part, ...(A.parts?.[part.id] || {}) }, pb = { ...part, ...(B.parts?.[part.id] || {}) };
    add('proc', (n(pb.proc) - n(pa.proc)) * q);
    if (part.kind === 'mould') {
      const kgA = (n(pa.wt) * (1 + n(pa.scrap) / 100)) / 1000, kgB = (n(pb.wt) * (1 + n(pb.scrap) / 100)) / 1000;
      const rA = n(A.mats?.[pa.mat]), rBsameMat = n(B.mats?.[pa.mat]), rB = n(B.mats?.[pb.mat]);
      add(`mat:${pa.mat}`, kgA * (rBsameMat - rA) * q);
      add('wt', (kgB * rB - kgA * rBsameMat) * q);
    } else {
      const fa = part.kind === 'bop' ? fxOf(A, pa.cur) : 1, fbA = part.kind === 'bop' ? fxOf(B, pa.cur) : 1, fb = part.kind === 'bop' ? fxOf(B, pb.cur) : 1;
      add('price', (n(pb.price) - n(pa.price)) * fa * q);
      add(`fx:${pa.cur || 'INR'}`, n(pb.price) * (fbA - fa) * q);
      if (fb !== fbA) add('price', n(pb.price) * (fb - fbA) * q);   // the currency of the part itself changed
    }
  }
  const label = (k) => (k.startsWith('mat:') ? `${names[k.slice(4)] || 'Material'} rate` : k.startsWith('fx:') ? `${k.slice(3)} rate` : k === 'wt' ? 'Weight / scrap' : k === 'price' ? 'Part prices' : k === 'proc' ? 'Process / other ₹' : k);
  const drivers = Object.entries(D).filter(([k]) => k !== 'fx:INR').map(([key, v]) => ({ key, label: label(key), v })).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  return { a, b, d: b - a, pct: a ? (b - a) / a : null, drivers };
}

/** a list of parts read from a sheet (Part code · Part name · Type · Material · Weight g · Scrap % · Process ₹ · Price · Currency) */
export function partsFromSheet(rows, mats) {
  const head = (rows || []).findIndex((r) => (r || []).some((c) => /part\s*name|^name$/i.test(String(c ?? '').trim())));
  if (head < 0) return { parts: [], bad: ['No header row with "Part name"'] };
  const H = rows[head].map((c) => String(c ?? '').trim().toLowerCase());
  const col = (...re) => H.findIndex((h) => re.some((r) => r.test(h)));
  const C = { code: col(/code/), name: col(/part\s*name|^name$/), kind: col(/type|kind/), mat: col(/material|rm/), wt: col(/weight|wt/), scrap: col(/scrap|runner/), proc: col(/process|conversion|proc/), price: col(/price|rate|cost/), cur: col(/curr|cur/) };
  const byName = new Map((mats || []).map((m) => [m.name.trim().toLowerCase(), m.id]));
  const parts = []; const bad = [];
  for (const [i, r] of rows.slice(head + 1).entries()) {
    const name = String(r?.[C.name] ?? '').trim(); if (!name) continue;
    const t = String(r?.[C.kind] ?? '').toLowerCase();
    const matName = String(r?.[C.mat] ?? '').trim().toLowerCase();
    const kind = /mould|mold|in.?house/.test(t) || (matName && byName.has(matName) && !/bop|bought|buy/.test(t)) ? 'mould' : /bop|bought|buy|import/.test(t) ? 'bop' : 'other';
    if (kind === 'mould' && matName && !byName.has(matName)) bad.push(`Row ${head + i + 2}: material "${r[C.mat]}" is not in the material list`);
    parts.push({ code: String(r?.[C.code] ?? '').trim(), name, kind, mat: byName.get(matName) || '', wt: n(r?.[C.wt]), scrap: n(r?.[C.scrap]), proc: n(r?.[C.proc]), price: n(r?.[C.price]), cur: (String(r?.[C.cur] ?? '').trim().toUpperCase() || 'INR').slice(0, 3) });
  }
  return { parts, bad };
}
