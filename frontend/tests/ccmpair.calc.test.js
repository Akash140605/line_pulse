import { describe, it, expect } from 'vitest';
import { sidesOf, valsOf, bomOf, pairRows, pairSum, pairSort, pairReadings } from '../src/utils/ccmPair';
const P = [{ id: 'a', code: '2DXA', name: 'TUB', kind: 'mould', grp: 'Plastic parts', mat: 'pp', wt: 1000, qpa: 1, cWt: 900, cMat: 'ABS', specs: [{ n: 'Length', u: 'mm', s: '10±1', o: '10', c: '12' }] }, { id: 'b', code: '2DXB', name: 'KNOB', kind: 'mould', grp: 'Plastic parts', mat: 'abs', wt: 10, qpa: 5, cWt: 12, cQpa: 4 }, { id: 'c', code: '3DXC', name: 'MOTOR WASH', kind: 'buy', wt: 0, qpa: 1, cWt: 0 }, { id: 'd', code: 'X', name: 'LID', kind: 'mould', grp: 'Plastic parts', mat: 'pp', wt: 50, qpa: 1 }];
const by = Object.fromEntries(P.map((p) => [p.id, p])), matName = { pp: 'PP', abs: 'ABS' };
const D = { parts: P, mats: [], cmp: {}, boms: { m1: { rows: [{ part: 'a', qty: 1 }, { part: 'b', qty: 5 }, { part: 'c', qty: 1 }] }, m2: { rows: [{ part: 'a', qty: 1 }, { part: 'd', qty: 2 }] } } };
const models = [{ id: 'm1', model: 'M1' }, { id: 'm2', model: 'M2' }]; const X = { D, R: { mats: {} }, by, matName };
describe('CCM: two machines side by side (30-12-2026)', () => {
  const S = sidesOf({ D, models, kept: [{ id: 'c1', name: 'Old', comp: 'Acme' }] }); const v = (k, keptRows) => { const s = S.find((x) => x.key === k); return valsOf(s, { ...X, rows: bomOf(D, models[0]), keptRows }); };
  it('the machines one can choose; the kept one that is open in Parts is not there twice', () => { expect(S.map((x) => x.key)).toEqual(['m:m1', 'm:m2', 'comp', 'c:c1']); expect(S[3].name).toBe('Acme'); expect(sidesOf({ D: { ...D, cmp: { id: 'c1' } }, models, kept: [{ id: 'c1' }] }).map((x) => x.key)).toEqual(['m:m1', 'm:m2', 'comp']); });
  it('ours against the competitor: total = weight × its own quantity, difference only with both weights', () => {
    const R = pairSort(pairRows(v('m:m1'), v('comp'), by)); expect(R.map((r) => [r.id, r.at, r.bt, r.d])).toEqual([['a', 1000, 900, 100], ['b', 50, 48, 2], ['c', 0, 0, null]]);
    const T = pairSum(R); expect([T.a.g, T.b.g, T.n, T.d, T.a.mats, T.b.mats]).toEqual([1050, 948, 2, 102, { PP: 1000, ABS: 50 }, { ABS: 900, 'NOT WRITTEN': 48 }]); expect(pairReadings(R[0])).toEqual([{ n: 'Length', u: 'mm', s: '10±1', o: '10', c: '12' }]);
  });
  it('a kept competitor is found by id or code; two of our models: a part only one has', () => {
    const K = v('c:c1', [{ id: 'zz', code: '2dxa', cw: 800, cq: 1, cm: 'PP', cs: 'imp', cf: 'China', specs: [] }]); expect([K.get('a').w, K.get('a').src, K.get('b').w, K.get('b').q]).toEqual([800, 'imp', 0, 5]);
    const R = pairRows(v('m:m1'), v('m:m2'), by); expect(R.map((r) => [r.id, !!r.a, !!r.b])).toEqual([['a', true, true], ['b', true, false], ['c', true, false], ['d', false, true]]); expect(pairSum(R).d).toBe(0);
  });
});
