/**
 * 28-12-2026 (plant: "comparison save ho, summary me plastic kitna farak — commodity wise; in-house / import column, import hai to kahan se"):
 * a comparison of our machine with a competitor's as plain rows — worked on in Parts, summed up here, kept under a name.
 *   row = { id, code, name, grp, kind, om, cm (materials by name), ow, oq, cw, cq, os, of, cs, cf (source, from), ospec, cspec, specs }
 * Only parts with BOTH weights are compared; the others are counted as "not filled", never as a difference.
 */
import { cmpPart, grpOf, GROUPS } from './ccm';
import { specSum, specsOf } from './ccmSpec';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const txt = (v) => String(v ?? '').trim();
export const SRC = { in: 'In-house', loc: 'Outsource', imp: 'Import' };
/** the source of our part: written, else made here (moulded / sub-assembly), a SAP code ending in I = imported (plant, 28-12-2026), a code that starts with 3 = Outsource (plant, 28-12-2026: "3 wale ko outsource bolte hain"; stored as 'loc') */
export const srcOf = (p) => (SRC[p?.src] ? p.src : /^\d[A-Z0-9.+]{5,}I$/i.test(txt(p?.code)) ? 'imp' : /^3[A-Z0-9.+]{5,}$/i.test(txt(p?.code)) ? 'loc' : p?.kind === 'mould' || p?.kind === 'assy' || /^2D[A-Z0-9]{8,}$/i.test(txt(p?.code)) ? 'in' : /^\d[A-Z0-9.+]{12,}$/i.test(txt(p?.code)) ? 'loc' : '');
/** "in house" / "outsource", "local" / "imported" as typed → in | loc | imp | '' */
export const srcIn = (v) => { const s = txt(v).toLowerCase(); return /import|ckd|\bimp\b/.test(s) ? 'imp' : /in.?house|made here|own|mould/.test(s) ? 'in' : /out.?sourc|local|domestic|bought|bop|india|vendor|supplier/.test(s) ? 'loc' : ''; };

/** the parts of the page as rows */
export function cmpRows(parts, R, by, matName) {
  return (parts || []).map((p) => { const m = cmpPart(p, R, by); return { id: p.id, code: p.code || '', name: p.name, grp: grpOf(p), kind: p.kind, om: p.kind === 'mould' || grpOf(p) === 'Plastic parts' ? matName?.[p.mat] || '' : '', cm: txt(p.cMat), ow: m.ow, oq: m.oq, cw: m.cw, cq: m.cq,
    os: srcOf(p), of: txt(p.from), cs: SRC[p.cSrc] ? p.cSrc : '', cf: txt(p.cFrom), ospec: txt(p.spec), cspec: txt(p.cSpec), specs: (p.specs || []).filter((r) => txt(r.s) || txt(r.o) || txt(r.c)) }; });
}
const both = (r) => r.ow > 0 && r.cw > 0;
// 29-12-2026 (plant: "jo bhar gaya hai woh yahan bhi dikhta rahe"): oa / ca = everything filled on a side (on / cn parts); o / c = only the parts with both weights
const zero = (k) => ({ k, parts: 0, n: 0, o: 0, c: 0, oa: 0, ca: 0, on: 0, cn: 0, list: [] });
const put = (t, r) => { t.parts += 1; if (r.ow > 0) { t.oa += r.ow * r.oq; t.on += 1; } if (r.cw > 0) { t.ca += r.cw * r.cq; t.cn += 1; } t.list.push(r); if (both(r)) { t.n += 1; t.o += r.ow * r.oq; t.c += r.cw * r.cq; } return t; };
const done = (t) => ({ ...t, d: t.n ? t.o - t.c : null, pct: t.c > 0 ? (t.o - t.c) / t.c : null });
/** the summary: { t total, groups: commodity by commodity, mats: material by material, srcs: in-house / outsource / import, from: import from where, moved: parts with another source, top } */
export function cmpSummary(rows) {
  const L = rows || []; const t = done(L.reduce(put, zero('Total')));
  const G = new Map(); for (const r of L) put(G.get(r.grp) || G.set(r.grp, zero(r.grp)).get(r.grp), r);
  const ix = (k) => { const i = GROUPS.indexOf(k); return i < 0 ? 99 : i; };
  const groups = [...G.values()].map(done).sort((a, b) => ix(a.k) - ix(b.k));
  // material: ours under our plastic, theirs under theirs — oa / ca all that is filled, o / c of the compared parts
  const M = new Map(); const mat = (k) => { const q = txt(k) || 'Not written', u = q.toUpperCase(); return M.get(u) || M.set(u, { k: q, o: 0, c: 0, oa: 0, ca: 0, on: 0, cn: 0, ol: [] }).get(u); };
  for (const r of L) if (r.grp === 'Plastic parts' || r.om || r.cm) {
    if (r.ow > 0) { const a = mat(r.om); a.oa += r.ow * r.oq; a.on += 1; a.ol.push(r); if (both(r)) a.o += r.ow * r.oq; }
    if (r.cw > 0) { const b = mat(r.cm); b.ca += r.cw * r.cq; b.cn += 1; if (both(r)) b.c += r.cw * r.cq; }
  }
  const mats = [...M.values()].map((x) => ({ ...x, d: x.o || x.c ? x.o - x.c : null, pct: x.c > 0 ? (x.o - x.c) / x.c : null })).sort((a, b) => Math.max(b.oa, b.ca) - Math.max(a.oa, a.ca));
  const srcs = [...Object.keys(SRC), ''].map((k) => ({ k, name: SRC[k] || 'Not written', on: 0, cn: 0, o: 0, c: 0 })); const S = Object.fromEntries(srcs.map((x) => [x.k, x]));
  const F = new Map();
  for (const r of L) { const a = S[r.os] || S[''], b = S[r.cs] || S['']; a.on += 1; a.o += r.ow * r.oq; b.cn += 1; b.c += r.cw * r.cq;
    for (const [side, s, f] of [['on', r.os, r.of], ['cn', r.cs, r.cf]]) if (s === 'imp') { const k = txt(f) || 'Not written', x = F.get(k.toUpperCase()) || F.set(k.toUpperCase(), { k, on: 0, cn: 0 }).get(k.toUpperCase()); x[side] += 1; } }
  return { t, groups, mats, srcs: srcs.filter((x) => x.on || x.cn), from: [...F.values()].sort((a, b) => b.on + b.cn - a.on - a.cn), moved: L.filter((r) => r.os && r.cs && r.os !== r.cs), top: L.filter(both).map((r) => ({ ...r, d: r.ow * r.oq - r.cw * r.cq })).filter((r) => Math.abs(r.d) > 0.05).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 10),
    heavy: L.filter((r) => r.ow > 0).map((r) => ({ ...r, w: r.ow * r.oq })).sort((a, b) => b.w - a.w).slice(0, 10), noMat: L.filter((r) => r.ow > 0 && r.grp === 'Plastic parts' && !r.om) };
}
/** what a kept comparison stores: only the parts with something of the competitor or of ours filled, the totals beside it */
export function packCmp(rows) {
  const L = (rows || []).filter((r) => r.ow > 0 || r.cw > 0 || r.cm || r.cs || r.cf || r.cspec || r.ospec || r.specs.length); const { t } = cmpSummary(L);
  return { rows: L, sum: { parts: L.length, n: t.n, o: Math.round(t.o * 10) / 10, c: Math.round(t.c * 10) / 10 } };
}
/** is anything of the competitor filled in the parts? */
export const hasComp = (parts) => (parts || []).some((p) => n(p.cWt) > 0 || txt(p.cMat) || txt(p.cSpec) || p.cSrc || txt(p.cFrom) || n(p.cQpa) > 0 || (p.specs || []).some((r) => txt(r.c)));
/** the competitor's side of the parts emptied (ours and the specs stay) */
export function clearComp(doc) {
  for (const p of doc.parts || []) { p.cWt = 0; p.cQpa = 0; p.cMat = ''; p.cSpec = ''; p.cSrc = ''; p.cFrom = ''; if (p.specs) p.specs = p.specs.map((r) => ({ ...r, c: '' })); }
  doc.cmp = { our: doc.cmp?.our || '', comp: '', id: '', name: '' }; return doc;
}
/** a kept comparison back into the parts to go on with it: the competitor's side; ours stays as it is today → parts not found any more */
export function loadCmp(doc, c) {
  clearComp(doc); const by = new Map(doc.parts.map((p) => [p.id, p])), code = new Map(doc.parts.filter((p) => p.code).map((p) => [p.code.toLowerCase(), p])), nm = new Map(doc.parts.map((p) => [p.name.toLowerCase(), p])); let lost = 0;
  for (const r of c.rows || []) {
    const p = by.get(r.id) || code.get(txt(r.code).toLowerCase()) || nm.get(txt(r.name).toLowerCase()); if (!p) { lost += 1; continue; }
    p.cWt = n(r.cw); p.cQpa = n(r.cw) > 0 && n(r.cq) !== n(r.oq) ? n(r.cq) : 0; p.cMat = txt(r.cm); p.cSpec = txt(r.cspec); p.cSrc = SRC[r.cs] ? r.cs : ''; p.cFrom = txt(r.cf);
    const cs = (r.specs || []).filter((x) => txt(x.c)); if (cs.length) { const S = specsOf(p).map((x) => ({ ...x })); for (const x of cs) { const y = S.find((z) => z.n.toLowerCase() === x.n.toLowerCase()); if (y) y.c = x.c; else S.push({ ...x, o: '' }); } p.specs = S; }
  }
  doc.cmp = { our: c.our || '', comp: c.comp || '', id: c.id, name: c.name }; return lost;
}
/** the sheets of the Excel: Summary (commodity, material, source) · Parts · Readings */
export function cmpSheets(rows, our, comp, title) {
  const S = cmpSummary(rows); const h = (v) => ({ v, s: 'head' }), x = (v) => ({ v: v ?? '', s: 'text' }), b = (v) => ({ v, s: 'textBold' }), g = (v) => ({ v: v ? Math.round(v * 10) / 10 : v === 0 ? 0 : '', s: 'dec1' }), sg = (v) => ({ v: v == null ? '' : Math.round(v * 10) / 10, s: 'signed1' }), pc = (v) => sg(v == null ? null : v * 100), it = (v) => ({ v, s: 'int' });
  const line = (r) => [b(r.k), it(r.parts), it(r.on), g(r.on ? r.oa : null), it(r.cn), g(r.cn ? r.ca : null), it(r.n), sg(r.d), pc(r.pct)];
  return [
    { name: 'Summary', cols: [30, 12, 16, 16, 16, 16, 14, 16, 14].map((width) => ({ width })), rows: [[{ v: title || `${our} vs ${comp}`, s: 'title' }], [x('Weights: every part that is filled. Difference = ours − theirs, only of the parts with both weights.')], [],
      ['Commodity', 'Parts', `${our} filled`, `${our} g`, `${comp} filled`, `${comp} g`, 'Compared', 'Difference g', 'Difference %'].map(h), ...S.groups.map(line), line({ ...S.t, k: 'Total' }), [],
      ['Material', `${our} parts`, `${comp} parts`, `${our} g`, `${comp} g`, 'Difference g', 'Difference %'].map(h), ...S.mats.map((m) => [b(m.k), it(m.on), it(m.cn), g(m.oa), g(m.ca), sg(m.d), pc(m.pct)]), [],
      ['Source', `${our} parts`, `${comp} parts`, `${our} g`, `${comp} g`].map(h), ...S.srcs.map((s) => [b(s.name), it(s.on), it(s.cn), g(s.o), g(s.c)]), [], ['Import from', `${our} parts`, `${comp} parts`].map(h), ...S.from.map((f) => [b(f.k), it(f.on), it(f.cn)])] },
    { name: 'Parts', freezeRow: 1, headerRow: 1, cols: [20, 38, 20, 12, 12, 18, 30, 11, 8, 11, 12, 12, 18, 30, 11, 8, 11, 12, 12].map((width) => ({ width })), rows: [['Part code', 'Part name', 'Group', ...[our, comp].flatMap((k) => ['material', 'source', 'from', 'spec', 'weight g', 'QPA', 'total g'].map((l) => `${k} ${l}`)), 'Difference g', 'Difference %'].map(h),
      ...rows.map((r) => { const d = both(r) ? r.ow * r.oq - r.cw * r.cq : null; return [x(r.code), b(r.name), x(r.grp), x(r.om), x(SRC[r.os] || ''), x(r.of), { v: r.ospec, s: 'wrap' }, g(r.ow || null), g(r.oq), g(r.ow ? r.ow * r.oq : null), x(r.cm), x(SRC[r.cs] || ''), x(r.cf), { v: r.cspec, s: 'wrap' }, g(r.cw || null), g(r.cw ? r.cq : null), g(r.cw ? r.cw * r.cq : null), sg(d), pc(d == null || !r.cw ? null : d / (r.cw * r.cq))]; })] },
  ];
}
export const readTotals = (rows) => (rows || []).reduce((a, r) => { const s = specSum(r); return { o: a.o + s.o, c: a.c + s.c, ng: a.ng + s.ng + s.cng }; }, { o: 0, c: 0, ng: 0 });
