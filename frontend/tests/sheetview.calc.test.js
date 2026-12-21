import { describe, it, expect } from 'vitest';
import { BUDGET_SEED } from '../src/utils/budget';
import { attVsBudget, sheetView } from '../src/utils/attendance';

// one working day: the Line-1 group — 90 Unskilled present with 300 OT h, 6 Skilled with 21 OT h
const att = { month: '2026-11', dates: ['2026-11-02'], people: 99, groups: { 'APPLIANS|ASSEMBLY': { dept: 'APPLIANS', sub: 'ASSEMBLY', heads: 99, cats: { Unskilled: 92, Skilled: 6, Semiskilled: 1 },
  days: { '2026-11-02': { Unskilled: { p: 90, mis: 0, a: 2, off: 0, hrs: 0, ot: 300, wo: 0 }, Skilled: { p: 6, mis: 0, a: 0, off: 0, hrs: 0, ot: 21, wo: 0 } } } } } };

describe('budget vs actual as the budget sheet (21-12-2026)', () => {
  it('Line-1: the sheet\'s figures a day, against the attendance', () => {
    const R = attVsBudget(att, BUDGET_SEED); const S = sheetView(R, BUDGET_SEED);
    const r = S.rows.find((x) => x.name === 'Line-1 + Line-2');   // the sheet has one ASSEMBLY group for both lines
    expect(S.WD).toBe(1);
    // the budget sheet: Unskilled Line-1 92 + Line-2 97 — wages 48,434.93 + 51,067.27, OT 37,094.40 + 39,110.40
    expect(r.B[0].q).toBe(189); expect(r.B[0].hr).toBe(189 * 8); expect(r.B[0].ot).toBe(189 * 3.5);
    expect(r.B[0].wage).toBeCloseTo(48434.93 + 51067.27, 1); expect(r.B[0].otRs).toBeCloseTo(37094.4 + 39110.4, 1);
    expect(r.budget).toBeCloseTo(52520.53 + 38867.12 + 54018.77 + 40240.61, 0);   // the sheet's Wedges + OT of Line-1 and Line-2 a day
    // actual: 90 present × 15794 ÷ 30, 300 OT h × 13824 ÷ 30 ÷ 8 × 2
    expect(r.A[0].q).toBe(90); expect(r.A[0].hr).toBe(720); expect(r.A[0].ot).toBe(300);
    expect(r.A[0].wage).toBeCloseTo(90 * 15794 / 30, 6); expect(r.A[0].otRs).toBeCloseTo(300 * 13824 / 30 / 8 * 2, 6);
    expect(r.A[2].q).toBe(6);
    expect(S.T.actual).toBeCloseTo(r.actual, 6);
  });
});
describe('every department of the budget sheet stays in', () => {
  it("425 heads a day: the sheet's columns (its Total cells say 100 for Line-1 and 8 for Logistics-Line-2, the columns add to 99 and 7)", () => {
    const S = sheetView(attVsBudget(att, BUDGET_SEED), BUDGET_SEED);
    expect(S.T.B.q).toBe(425);
    expect(S.rows.find((r) => r.name === 'Cutter')).toMatchObject({ none: true, actual: 0 });
  });
});
