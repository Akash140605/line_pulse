import { describe, it, expect } from 'vitest';
import { readNum, specLimits, inSpec, specRow, specList, specsOf, specSum, specLine, mergeSpecs, readingsOf, readingRows, specText } from '../src/utils/ccmSpec';
import { planImport, applyImport } from '../src/utils/ccmImport';
import { SAWM_PARTS } from '../src/data/sawmParts';
// 28-12-2026 (plant: "spec ke according jo reading aayegi woh bhi dono me aayegi")
describe('CCM: readings against the spec', () => {
  it('readings: a number, an average, a word', () => { expect([readNum('2.1'), readNum('2/3/4'), readNum('1,350'), readNum('Cu'), readNum(''), readNum('2.1 mm')]).toEqual([2.1, 3, 1350, null, null, null]); });
  it('limits of a spec', () => {
    expect(['2.0 ± 0.1', '2.0 +/- 0.1', '2.0 +0.2/-0.1', '1.9 - 2.1', '1.9 to 2.1', '≥ 40', 'min 40', '5 max', '100 ± 5%', '1350', 'Cu', ''].map((x) => { const l = specLimits(x); return l && [l.lo, l.hi]; }))
      .toEqual([[1.9, 2.1], [1.9, 2.1], [1.9, 2.2], [1.9, 2.1], [1.9, 2.1], [40, null], [40, null], [null, 5], [95, 105], null, null, null]);
    expect(specText('<= 5')).toBe('≤ 5'); expect(specText('≤=5')).toBe('≤5'); expect(inSpec(specText('>=40'), '39.9')).toBe(false);
  });
  it('both sides judged against the same spec; the difference is ours − theirs', () => {
    const x = specRow({ s: '2.0 ± 0.1', o: '2.1', c: '1.8' }); expect([x.ok, x.cok]).toEqual([true, false]); expect(x.d).toBeCloseTo(0.3); expect(x.pct).toBeCloseTo(0.3 / 1.8); expect(specRow({ o: '3', c: '' }).d).toBe(null);
  });
  it('the usual parameters fit the part', () => {
    const n = (name, kind = 'bop') => specList({ name, kind }).map((r) => r.n);
    expect(n('MOTOR WASH 120W')).toContain('Speed'); expect(n('MOTOR PULLEY 1.5 MM')).toContain('Bore'); expect(n('TIMER GLUE T1E')).toContain('Grade'); expect(n('CARTON BOX T9B9')).toContain('Paper GSM'); expect(n('CARTON STICKER 168 X 230MM')).toContain('GSM / thickness');
    expect(n('BRAKE BELT 482')).toContain('Hardness'); expect(n('SPRING DRAIN PIPE')).toContain('Free length'); expect(n('DRAIN PIPE T1/T2')).toContain('Inner diameter'); expect(n('TUB T9', 'mould')).toContain('Wall thickness'); expect(n('CAPACITOR 9+4')).toContain('Rated voltage');
    for (const t of SAWM_PARTS) { const l = specList({ name: t[1], kind: t[2] }); expect(l.length).toBeGreaterThan(2); expect(l.every((r) => !r.s && !r.o && !r.c && r.n.length <= 40 && r.u.length <= 12)).toBe(true); }
  });
  it('Excel there and back: blanks keep, new parameters are added, a file with only readings works', () => {
    const p = { id: 'a', code: 'M1', name: 'MOTOR WASH 120W', kind: 'bop', specs: [{ n: 'Speed', u: 'rpm', s: '1350 ± 50', o: '1340', c: '' }] }; const rows = readingRows([p]); rows[1][5] = ''; rows[1][6] = '1420'; rows.push(['', '', 'Noise', 'dB', '<= 60', '55', '58']);
    const plan = planImport([{ name: 'Readings', rows }], { parts: [p], mats: [], fx: {} }); expect(plan.parts).toEqual([]); expect(plan.reads).toHaveLength(1);
    const d = { parts: [p], mats: [], fx: {}, boms: {} }; const r = applyImport(d, plan, () => 'z'); expect(r).toMatchObject({ readParts: 1, readMiss: 0 });
    expect(p.specs).toEqual([{ n: 'Speed', u: 'rpm', s: '1350 ± 50', o: '1340', c: '1420' }, { n: 'Noise', u: 'dB', s: '≤ 60', o: '55', c: '58' }]);
    expect(specSum(p)).toMatchObject({ n: 2, o: 2, c: 2, both: 2, ng: 0, cng: 1 }); expect(specLine(p, 'c')).toBe('1420 rpm · 58 dB'); expect(readingsOf([['Part name', 'QPA'], ['x', 1]])).toBe(null);
    const q = { name: 'TUB', kind: 'mould' }; expect(mergeSpecs(q, [{ n: 'Length', o: '' }])).toBe(0); expect(q.specs).toBe(undefined); expect(specsOf(q)[0].n).toBe('Length');
  });
});

import { SRC, cmpRows, cmpSummary, srcOf, srcIn, packCmp, loadCmp, clearComp, hasComp, cmpSheets } from '../src/utils/ccmCmp';
import { ratesNow } from '../src/utils/ccm';
// 28-12-2026 (plant: "comparison save ho · summary commodity wise · in-house / import, kahan se")
describe('CCM: saved comparison, commodity summary, source', () => {
  const doc = () => ({ mats: [{ id: 'pp', name: 'PP', rate: 1 }, { id: 'abs', name: 'ABS', rate: 1 }], fx: {}, boms: {}, cmp: { our: 'Dixon', comp: 'X' }, parts: [
    { id: 'a', code: '2DXTUB091363WH01', name: 'TUB', kind: 'mould', mat: 'pp', wt: 1000, qpa: 1, cWt: 900, cMat: 'PP', cSrc: 'loc', specs: [{ n: 'Wall thickness', u: 'mm', s: '2 ± 0.1', o: '2.0', c: '1.8' }] },
    { id: 'b', code: '2DXLID091310BU01', name: 'LID', kind: 'mould', mat: 'abs', wt: 100, qpa: 2, cWt: 120, cMat: 'pp', cQpa: 1 },
    { id: 'm', code: '3KGMTRDL120W0001I', name: 'MOTOR WASH', kind: 'bop', grp: 'Motors', wt: 2000, qpa: 1, cWt: 2100, cSrc: 'imp', cFrom: 'China' }, { id: 's', code: '300SCW004.2X1201', name: 'SCREW', kind: 'bop', grp: 'Hardware', wt: 2, qpa: 29 }] });
  const rows = (d) => cmpRows(d.parts, ratesNow(d), Object.fromEntries(d.parts.map((p) => [p.id, p])), { pp: 'PP', abs: 'ABS' });
  it('source: made here, SAP code with I = import, else local; as typed', () => { expect(doc().parts.map(srcOf)).toEqual(['in', 'in', 'imp', 'loc']); expect(srcOf({ kind: 'bop', code: 'X' })).toBe(''); expect(srcOf({ kind: 'mould', src: 'loc' })).toBe('loc'); expect(['In-house', 'imported', 'Local', '?'].map(srcIn)).toEqual(['in', 'imp', 'loc', '']); });
  it('commodity by commodity, only parts with both weights', () => {
    const S = cmpSummary(rows(doc())); const g = Object.fromEntries(S.groups.map((x) => [x.k, x]));
    expect(g['Plastic parts']).toMatchObject({ parts: 2, n: 2, o: 1200, c: 1020, d: 180 }); expect(g.Motors.d).toBe(-100); expect(g.Hardware).toMatchObject({ parts: 1, n: 0, d: null }); expect(S.t).toMatchObject({ parts: 4, n: 3, d: 80 });
    const m = Object.fromEntries(S.mats.map((x) => [x.k, x])); expect(m.PP).toMatchObject({ o: 1000, c: 1020 }); expect(m.ABS).toMatchObject({ o: 200, c: 0, pct: null }); expect(S.from.map((f) => [f.k, f.on, f.cn])).toEqual([['Not written', 1, 0], ['China', 0, 1]]); expect(S.moved.map((r) => r.name)).toEqual(['TUB']); expect(S.top[0].name).toBe('TUB');
  });
  it('kept, emptied, opened again: the competitor comes back, ours stays as it is today', () => {
    const d = doc(); const P = packCmp(rows(d)); expect(P.sum).toEqual({ parts: 4, n: 3, o: 3200, c: 3120 }); clearComp(d); expect(hasComp(d.parts)).toBe(false); expect(d.parts[0].specs[0]).toMatchObject({ o: '2.0', c: '' });
    d.parts[0].wt = 990; d.parts.splice(3, 1); const lost = loadCmp(d, { id: 'c1234567890', name: 'N', our: 'Dixon', comp: 'X', rows: JSON.parse(JSON.stringify(P.rows)) });
    expect(lost).toBe(1); expect(d.parts[0]).toMatchObject({ wt: 990, cWt: 900, cMat: 'PP', cSrc: 'loc', cQpa: 0 }); expect(d.parts[1].cQpa).toBe(1); expect(d.parts[0].specs[0].c).toBe('1.8'); expect(d.parts[2].cFrom).toBe('China'); expect(d.cmp).toMatchObject({ id: 'c1234567890', name: 'N' });
    expect(cmpSheets(P.rows, 'Dixon', 'X', 'N').map((s) => s.name)).toEqual(['Summary', 'Parts']);
  });
  it('source and from by Excel', () => {
    const d = doc(); const plan = planImport([{ name: 'P', rows: [['Part code', 'Our source', 'Our from', 'Competitor source', 'Competitor from'], ['300SCW004.2X1201', 'Import', 'Taiwan', 'local', 'Rajkot'], ['2DXTUB091363WH01', 'In-house', '', 'zzz', '']] }], d);
    expect(plan.parts[1].warn[0]).toContain('not known'); applyImport(d, plan, () => 'z'); expect(d.parts[3]).toMatchObject({ src: 'imp', from: 'Taiwan', cSrc: 'loc', cFrom: 'Rajkot' });
  });
});

import { isAlt, passPri, passStrat, withAlts, useAlt } from '../src/utils/ccmAlt';
describe('CCM: priority and strategy of the SAP alternates (28-12-2026)', () => {
  const doc = () => ({ parts: [{ id: 'm2', name: 'KENNING', code: '3KGMTRDL120W0001I', ag: 'G', pri: 2, strat: '1', use: 0, wt: 5 }, { id: 's', name: 'SCREW' }, { id: 'm1', name: 'BUTTERFLY', ag: 'G', pri: 1, strat: '1', use: 100, cWt: 9, specs: [{ n: 'Speed', o: '1', c: '2' }] }, { id: 'm3', name: 'X', ag: 'G', pri: 3, strat: '1' }], boms: { a: { rows: [{ part: 'm1', qty: 1 }, { part: 's', qty: 4 }] } } });
  it('strategy 1 and priority 1 also take the parts without any', () => { const P = doc().parts; const c = (f, v) => P.filter((p) => f(p, v)).length; expect([c(passStrat, '1'), c(passStrat, ''), c(passPri, '1'), c(passPri, '2'), c(passPri, 'multi'), c(passPri, '0')]).toEqual([4, 4, 2, 1, 3, 1]); expect(P.filter(isAlt)).toHaveLength(2); });
  it('the alternates stand under the used part', () => { expect(withAlts(doc().parts).map((p) => p.id)).toEqual(['m1', 'm2', 'm3', 's']); });
  it('another one used instead: priority, models and the competitor move with it', () => {
    const d = doc(); expect(useAlt(d, 'm3')).toBe(1); const b = Object.fromEntries(d.parts.map((p) => [p.id, p])); expect([b.m3.pri, b.m1.pri, b.m2.pri]).toEqual([1, 2, 3]); expect(d.boms.a.rows[0]).toEqual({ part: 'm3', qty: 1 }); expect([b.m3.cWt, b.m1.cWt, b.m3.use, b.m1.use]).toEqual([9, 0, 100, 0]); expect(b.m3.specs[0].c).toBe('2'); expect(useAlt(d, 's')).toBe(0);
  });
  it('a code that starts with 3 is outsourced, with I at its end still imported', () => { expect(SRC.loc).toBe('Outsource'); expect(['3DXINL09BAST9001', '300LBLBCPLAIN001', '3DXCTB096565BU01'].map((code) => srcOf({ kind: 'mould', code }))).toEqual(['loc', 'loc', 'loc']); expect(srcOf({ code: '3KGMTRDL045W0001I' })).toBe('imp'); expect(srcOf({ code: '3DXINL09BAST9001', src: 'in' })).toBe('in'); expect(['Outsource', 'out-sourced', 'outsourcing', 'Local'].map(srcIn)).toEqual(['loc', 'loc', 'loc', 'loc']); });
  it('what is filled on one side shows, the difference waits for both (29-12-2026)', () => {
    const r = (id, grp, om, ow, cw = 0) => ({ id, code: id, name: id, grp, kind: 'mould', om, cm: '', ow, oq: 2, cw, cq: 2, os: 'in', of: '', cs: '', cf: '', ospec: '', cspec: '', specs: [] });
    const S = cmpSummary([r('A', 'Plastic parts', 'PP', 100), r('B', 'Plastic parts', '', 50), r('C', 'Motors', '', 0)]); expect(S.t).toMatchObject({ oa: 300, on: 2, ca: 0, cn: 0, n: 0, d: null, parts: 3 }); expect(S.mats.map((m) => [m.k, m.oa, m.d])).toEqual([['PP', 200, null], ['Not written', 100, null]]); expect(S.noMat.map((x) => x.id)).toEqual(['B']); expect(S.heavy.map((x) => [x.id, x.w])).toEqual([['A', 200], ['B', 100]]); expect(S.srcs[0]).toMatchObject({ on: 3, o: 300 });
    const X = cmpSummary([r('A', 'Plastic parts', 'PP', 100, 90), r('B', 'Plastic parts', 'PP', 50)]); expect(X.t).toMatchObject({ oa: 300, ca: 180, n: 1, o: 200, c: 180, d: 20 });
  });
  it('a code ending in I is imported', () => { expect(srcOf(doc().parts[0])).toBe('imp'); expect(srcOf({ kind: 'mould', code: '2DXTUB091363WH01I' })).toBe('imp'); });
});
