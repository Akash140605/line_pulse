import { describe, it, expect } from 'vitest';
import { placePersons, attOfPersons, attVsBudget, sheetView, personSum } from '../src/utils/attendance';
import { rulesAtt } from '../src/utils/shiftRules';
import { BUDGET_SEED } from '../src/utils/budget';
const c = (s = 'P-P', ot = 0) => ['G84', '08:40', '17:30', '08:20', s, ot];
const D = ['2026-12-01', '2026-12-02'];
const p = (code, d, s, x, cat = 'Unskilled') => ({ c: code, n: code, d, s, co: '', g: '', k: '', cat, x: { [D[0]]: x[0], [D[1]]: x[1] } });
const persons = [p('1', 'APPLIANS', 'ASSEMBLY', [c(), c('P-P', 2)]), p('2', 'APPLIANS', 'ASSEMBLY', [c(), c('A-A')]), p('3', 'APPLIANS', 'ASSEMBLY', [c(), c()]), p('4', 'MOULDING', 'PRODUCTION', [c(), c()]), p('5', 'APPLIANS', 'ASSEMBLY', [c(), c()])];
const people = { 1: { bd: 'd4', cat: 'Skilled' }, 2: { bd: 'd5' }, 3: { bd: 'd5', moves: [{ from: 'd4', to: 'd5', date: D[1] }] } };   // 4 and 5 are not in the list
const P = placePersons(persons, people, BUDGET_SEED);
const A = attOfPersons({ dates: D, people: 5 }, P);
const R = attVsBudget(A, BUDGET_SEED);
const row = (id) => R.rows.find((r) => r.key === id);
describe('attendance in the 24 departments of the people list (26-12-2026)', () => {
  it('every department is a row of its own; one more for who is not placed', () => {
    expect(R.rows.filter((r) => r.inBudget).length).toBe(24); expect(R.rows.length).toBe(25);
    expect(R.rows.find((r) => !r.inBudget).name).toBe('Not placed');
    expect(R.rows.every((r) => r.depts.length <= 1)).toBe(true);
  });
  it('a transfer counts in the old department before its date, one head only', () => {
    expect([row('d4').a.p, row('d4').heads, row('d5').a.p, row('d5').heads]).toEqual([3, 1, 2, 2]);
    expect(row('d4').byDay[D[0]].p).toBe(2); expect(row('d4').byDay[D[1]].p).toBe(1);
  });
  it('not in the list: HR group when it is one department', () => { expect(row('d1').a.p).toBe(2); });
  it('category of the list; nothing lost; ₹ of the people = ₹ of the departments', () => {
    expect(row('d4').cats.Skilled.p).toBe(2);
    expect(R.rows.reduce((t, r) => t + r.a.p, 0)).toBe(9);
    expect(P.reduce((t, x) => t + personSum(x, BUDGET_SEED, D).rs, 0)).toBeCloseTo(R.t.actual, 4);
  });
  it('the budget is the whole plan, the sheet view has 24 rows, the shift rules keep the departments', () => {
    const S = sheetView(R, BUDGET_SEED);
    expect(S.rows.filter((r) => !r.unplaced).length).toBe(24);
    // 31-12-2026: somebody without a department has his own row and is in the total — the table, the wages + OT and the running total are one number
    expect(S.rows.filter((r) => r.unplaced).length).toBe(R.rows.some((r) => r.unplaced) ? 1 : 0);
    expect(S.T.actual).toBeCloseTo(R.t.actualIn, 4); expect(R.t.wage + R.t.otRs).toBeCloseTo(R.t.actualIn, 4);
    expect(R.daily.reduce((a, d) => a + d.rs, 0)).toBeCloseTo(R.t.actualIn, 4);
    const rr = attVsBudget({ ...rulesAtt({ dates: D, people: 5 }, P).att, placed: true }, BUDGET_SEED);
    expect(rr.rows.map((r) => r.key).sort()).toEqual(R.rows.map((r) => r.key).sort());
  });
});
