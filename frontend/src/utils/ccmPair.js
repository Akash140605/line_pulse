/**
 * 30-12-2026 (plant: "jin do machine ka comparison aaye unka 3D me comparison bhi chahiye"): any two machines side by side.
 * A side is one of our models (its BOM), the competitor being filled in Parts, or the competitor of a kept comparison.
 *   side  = { key, name, kind: 'our' | 'comp' | 'kept', model }
 *   vals  = Map(part id → { q, w, mat, src, from, rd: [{ n, u, s, v }] })   w = 0: weight not written
 * A competitor has no drawing and no BOM of its own: it stands in the shapes of our BOM, with its own quantity and colour.
 */
import { grpOf } from './ccm';
import { srcOf, SRC } from './ccmCmp';
import { wtOf } from './ccm';
import { isAlt } from './ccmAlt';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const t = (v) => String(v ?? '').trim();
/** the machines one can choose */
export function sidesOf({ D, models, kept, our = 'Dixon', comp = 'Competitor' }) {
  const M = (models || []).filter((m) => D.boms?.[m.id]?.rows?.length); const o = M.length > 1 ? M.map((m) => ({ key: `m:${m.id}`, name: `${our} ${m.model}`, kind: 'our', model: m })) : [{ key: 'our', name: M[0] ? `${our} ${M[0].model}` : our, kind: 'our', model: M[0] || null }];
  const cur = D.cmp?.id || ''; return [...o, { key: 'comp', name: comp, kind: 'comp', id: cur }, ...(kept || []).filter((c) => c.id !== cur).map((c) => ({ key: `c:${c.id}`, name: c.comp || c.name, sub: c.name, kind: 'kept', id: c.id }))];
}
/** the parts of a model: [{ part, qty }] — no BOM: the part list, the first of every group of alternates */
export const bomOf = (D, model) => (model && D.boms?.[model.id]?.rows?.length ? D.boms[model.id].rows : (D.parts || []).filter((p) => !isAlt(p)).map((p) => ({ part: p.id, qty: p.qpa ?? 1 })));
/** what a side says of every part */
export function valsOf(side, { D, R, by, matName, rows, keptRows }) {
  const out = new Map();
  if (side.kind === 'our') { for (const r of bomOf(D, side.model)) { const p = by[r.part]; if (p) out.set(p.id, { q: n(r.qty), w: n(wtOf(p, R, by)), mat: p.kind === 'mould' || grpOf(p) === 'Plastic parts' ? matName?.[p.mat] || '' : '', src: srcOf(p), from: t(p.from), note: t(p.spec), rd: (p.specs || []).map((x) => ({ n: x.n, u: x.u, s: x.s, v: t(x.o) })) }); } return out; }
  if (side.kind === 'comp') { for (const r of rows) { const p = by[r.part]; if (p) out.set(p.id, { q: n(p.cQpa) || n(r.qty), w: n(p.cWt), mat: t(p.cMat), src: SRC[p.cSrc] ? p.cSrc : '', from: t(p.cFrom), note: t(p.cSpec), rd: (p.specs || []).map((x) => ({ n: x.n, u: x.u, s: x.s, v: t(x.c) })) }); } return out; }
  const K = keptRows || [], id = new Map(K.map((x) => [x.id, x])), code = new Map(K.filter((x) => t(x.code)).map((x) => [t(x.code).toLowerCase(), x]));
  for (const r of rows) { const p = by[r.part]; if (!p) continue; const x = id.get(p.id) || code.get(t(p.code).toLowerCase()); out.set(p.id, x ? { q: n(x.cw) > 0 && n(x.cq) ? n(x.cq) : n(r.qty), w: n(x.cw), mat: t(x.cm), src: SRC[x.cs] ? x.cs : '', from: t(x.cf), note: t(x.cspec), rd: (x.specs || []).map((y) => ({ n: y.n, u: y.u, s: y.s, v: t(y.c) })) } : { q: n(r.qty), w: 0, mat: '', src: '', from: '', note: '', rd: [] }); }
  return out;
}
export const filled = (v) => !!v && (v.w > 0 || !!v.mat || !!v.src || !!v.note || v.rd.some((x) => x.v));
/** part by part: a / b = the two sides (null = the machine has no such part), at / bt grams a machine, d = a − b when both are written */
export function pairRows(A, B, by) {
  return [...new Set([...A.keys(), ...B.keys()])].map((id) => { const p = by[id], a = A.get(id) || null, b = B.get(id) || null; if (!p) return null; const at = a?.w > 0 ? a.w * a.q : 0, bt = b?.w > 0 ? b.w * b.q : 0, d = at > 0 && bt > 0 ? at - bt : null; return { id, p, grp: grpOf(p), a, b, at, bt, d, pct: d == null ? null : d / bt }; }).filter(Boolean);
}
/** the totals of the two: weight, parts written, material by material; only parts with both weights make the difference */
export function pairSum(rows) {
  const side = () => ({ g: 0, on: 0, parts: 0, mats: {} }); const S = { a: side(), b: side(), n: 0, d: null, pct: null }; let o = 0, c = 0;
  for (const r of rows) { for (const k of ['a', 'b']) { const v = r[k], g = r[`${k}t`]; if (!v) continue; S[k].parts += 1; if (g > 0) { S[k].g += g; S[k].on += 1; const m = (v.mat || (r.grp === 'Plastic parts' ? 'Not written' : '')).toUpperCase(); if (m) S[k].mats[m] = (S[k].mats[m] || 0) + g; } } if (r.d != null) { S.n += 1; o += r.at; c += r.bt; } }
  if (S.n) { S.d = o - c; S.pct = c > 0 ? S.d / c : null; } return S;
}
/** the biggest differences first, then what is only written on one side, by weight */
export const pairSort = (rows) => [...rows].sort((x, y) => (y.d != null) - (x.d != null) || Math.abs(y.d || 0) - Math.abs(x.d || 0) || Math.max(y.at, y.bt) - Math.max(x.at, x.bt) || x.p.name.localeCompare(y.p.name));
/** the readings of one part: [{ n, u, s, o, c }] — by parameter, both sides */
export function pairReadings(r) { const M = new Map(); for (const [k, v] of [['o', r?.a], ['c', r?.b]]) for (const x of v?.rd || []) { const id = t(x.n).toLowerCase(); const y = M.get(id) || M.set(id, { n: x.n, u: x.u || '', s: '', o: '', c: '' }).get(id); if (x.s) y.s = x.s; y[k] = x.v; } return [...M.values()].filter((x) => x.s || x.o || x.c); }
