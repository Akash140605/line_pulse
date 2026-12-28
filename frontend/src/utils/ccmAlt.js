/**
 * 28-12-2026 (plant: "priority bhi daal do aur filters — strategy 1 select karen to woh bhi by default sab aayen"): the alternates of SAP.
 *   part.ag    alternate group — parts with the same one stand for the same place in the machine ('' = the only part there)
 *   part.pri   priority in the group: 1 = the one used; 2, 3 … may be used instead · 0 = no alternate
 *   part.strat strategy of SAP · part.use usage probability %
 * Only the used part of a group counts in weights, the summary and the BOM of a model; the others stand under it in the list.
 */
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** another part of its group is the used one */
export const isAlt = (p) => !!p?.ag && n(p.pri) > 1;
/** the filter "priority 1" / "strategy 1" also takes the parts that have none: they are the only part there, always used */
export const passPri = (p, v) => !v || (v === 'multi' ? !!p.ag : v === '0' ? !p.ag : v === '1' ? !p.ag || n(p.pri) === 1 : !!p.ag && n(p.pri) === Number(v));
export const passStrat = (p, v) => !v || (v === '0' ? !p.ag : v === '1' ? !p.ag || String(p.strat || '1') === '1' : !!p.ag && String(p.strat || '') === v);
/** the other parts of its group, by priority */
export const groupOf = (parts, p) => (p?.ag ? (parts || []).filter((x) => x.ag === p.ag && x.id !== p.id).sort((a, b) => n(a.pri) - n(b.pri)) : []);
/** every group together: the used part, its alternates under it — else the order of the list */
export function withAlts(rows, get = (x) => x) {
  const g = new Map(); for (const x of rows) { const a = get(x).ag; if (a) (g.get(a) || g.set(a, []).get(a)).push(x); }
  const out = [], done = new Set();
  for (const x of rows) { const a = get(x).ag; if (!a) out.push(x); else if (!done.has(a)) { done.add(a); out.push(...g.get(a).sort((p, q) => n(get(p).pri) - n(get(q).pri))); } }
  return out;
}
/** use this alternate instead: it becomes priority 1, those before it move down, and the models take it → models changed */
export function useAlt(doc, id) {
  const p = (doc.parts || []).find((x) => x.id === id); if (!isAlt(p)) return 0;
  const G = doc.parts.filter((x) => x.ag === p.ag), was = n(p.pri), old = G.find((x) => n(x.pri) === 1);
  for (const x of G) if (x !== p && n(x.pri) < was) x.pri = n(x.pri) + 1;
  p.pri = 1; if (!old) return 0; [p.use, old.use] = [n(old.use) || 100, 0];
  for (const f of ['cWt', 'cQpa', 'cMat', 'cSpec', 'cSrc', 'cFrom']) { if (old[f] && !p[f]) p[f] = old[f]; old[f] = typeof old[f] === 'number' ? 0 : ''; }   // the competitor stands beside the used part
  if ((old.specs || []).some((r) => r.c)) { const L = (p.specs || []).map((r) => ({ ...r })); for (const r of old.specs) if (r.c) { const y = L.find((z) => z.n.toLowerCase() === r.n.toLowerCase()); if (y) y.c = y.c || r.c; else L.push({ ...r, o: '' }); } p.specs = L; old.specs = old.specs.map((r) => ({ ...r, c: '' })); }
  let k = 0; for (const b of Object.values(doc.boms || {})) { let hit = false; for (const r of b.rows || []) if (r.part === old.id) { r.part = p.id; hit = true; } if (hit) k += 1; }
  return k;
}
