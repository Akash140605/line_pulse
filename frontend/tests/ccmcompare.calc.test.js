import { describe, it, expect } from 'vitest';
import { cmpPart, cmpTotals } from '../src/utils/ccm';
import { headOf, planImport, applyImport } from '../src/utils/ccmImport';
const P = [{ id: 'a', code: 'T1', name: 'Wash tub', kind: 'mould', mat: '', wt: 2200, qpa: 1, cWt: 2000 }, { id: 'b', code: 'C1', name: 'Cap', kind: 'bop', wt: 50, qpa: 2, cWt: 60, cQpa: 1 }, { id: 'c', name: 'Base', kind: 'mould', wt: 900, qpa: 1 }, { id: 'd', name: 'Lid', kind: 'mould', wt: 0, qpa: 1, cWt: 300 }];
describe('CCM: ours against the competitor (28-12-2026)', () => {
  it('difference of a part; the competitor QPA empty = ours; one side missing = no difference', () => {
    expect(cmpPart(P[0])).toMatchObject({ ot: 2200, ct: 2000, d: 200, pct: 0.1 }); expect(cmpPart(P[1])).toMatchObject({ ot: 100, ct: 60, cq: 1, d: 40 });
    expect(cmpPart(P[2])).toMatchObject({ ot: 900, ct: null, d: null, pct: null }); expect(cmpPart(P[3])).toMatchObject({ ot: 0, ct: 300, d: null });
  });
  it('the total difference only over parts with both', () => { const t = cmpTotals(P); expect([t.our, t.comp, t.n, t.d]).toEqual([3200, 2360, 2, 240]); expect(cmpTotals([P[2]]).pct).toBe(null); });
  it('Excel: the competitor columns do not take ours', () => {
    const H = ['Part code', 'Part name', 'Material', 'Weight g', 'QPA', 'Our spec', 'Competitor material', 'Competitor spec', 'Competitor weight g', 'Competitor QPA', 'Competitor total g'];
    expect(headOf([H]).C).toEqual({ code: 0, name: 1, mat: 2, wt: 3, qpa: 4, spec: 5, cMat: 6, cSpec: 7, cWt: 8, cQpa: 9 });
    const doc = { mats: [{ id: 'm', name: 'PP' }], fx: {}, parts: [structuredClone(P[0])], boms: {} };
    const plan = planImport([{ name: 'Parts', rows: [H, ['T1', 'Wash tub', 'PP', '', '', '2.5 mm', 'ABS', '2 mm', '1.9 kg', '', ''], ['N1', 'New part', '', 10, 1, 'x', '', '', 12, 2, 24]] }], doc);
    expect(plan.parts.map((p) => p.st)).toEqual(['upd', 'new']); applyImport(doc, plan, () => 'z');
    expect(doc.parts[0]).toMatchObject({ wt: 2200, spec: '2.5 mm', cMat: 'ABS', cSpec: '2 mm', cWt: 1900 }); expect(doc.parts[1]).toMatchObject({ wt: 10, spec: 'x', cWt: 12, cQpa: 2 });
  });
});
