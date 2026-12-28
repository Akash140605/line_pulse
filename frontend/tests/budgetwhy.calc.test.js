import { describe, it, expect } from 'vitest';
import { whyOf, whyAll, whyText, otSpan } from '../src/utils/budgetWhy';
const depts = [{ id: 'd1', cols: [{ qty: 2, wage: 3000, wDiv: 30, otRate: 2400, otDiv: 30, otX: 2, ot: 2 }] }];   // a day: 2 × ₹100 + 4 h × ₹20
const D = ['2026-12-05', '2026-12-06', '2026-12-07'], W = [D[0], D[2]]; const v = (st, ot = 0) => ['G84', '08:30', '20:00', '', st, ot];
const P = [{ c: '1', d: '@d1', x: { [D[0]]: v('P-P', 3), [D[1]]: v('OFF', 8), [D[2]]: v('P-A') }, mc: { [D[0]]: { w: 110, o: 66 }, [D[1]]: { w: 110, o: 176 }, [D[2]]: { w: 110, o: 0 } } }, { c: '2', d: '@d1', x: { [D[0]]: v('P-P', 2), [D[2]]: v('A-A') }, mc: { [D[0]]: { w: 90, o: 40 }, [D[2]]: { w: 0, o: 0 } } }];
describe('why a department is over or under its budget (28-12-2026)', () => {
  const w = whyOf(depts, P, W, D), r = Object.fromEntries(w.reasons.map((x) => [x.k, Math.round(x.rs * 100) / 100]));
  it('the reasons add up to the difference exactly', () => {
    expect([w.bud, w.act, Math.round(w.v)]).toEqual([560, 702, 142]); expect(w.reasons.reduce((a, x) => a + x.rs, 0)).toBeCloseTo(w.v, 6);
    expect(r).toEqual({ people: -150, fullday: 50, sunwage: 110, rate: 10, othours: -60, sunot: 160, otrate: 22 });
  });
  it('day by day: a Sunday has no budget; the last sum is the difference', () => { expect(w.days.map((d) => [d.bud, d.act, d.otP])).toEqual([[280, 306, 2], [0, 286, 1], [280, 110, 0]]); expect(w.days[2].cum).toBeCloseTo(w.v, 6); expect(w.people.map((x) => [x.p.c, x.sunOt])).toEqual([['1', 8], ['2', 0]]); });
  it('all departments = the sum; the words; the time of the OT', () => {
    const A = whyAll([{ key: 'd1', depts }, { key: 'd2', depts: [{ ...depts[0], id: 'd2' }] }], P, W, D); expect(A.v).toBeCloseTo(142 - 560, 6); expect(A.where[0].row.key).toBe('d1');
    expect(whyText('sunot', w.q)).toMatch(/^8 OT hours on Sundays/); expect(otSpan(v('P-P', 2.5))).toBe('17:30 – 20:00'); expect(otSpan(v('P-P'))).toBe('');
  });
});

import { attVsBudget, planAbsent } from '../src/utils/attendance';
it('absent = plan − present of every working day, never the extra people of the roll (28-12-2026)', () => {
  const day = (p, a) => ({ Unskilled: { p, mis: 0, a, off: 0, hrs: 0, ot: 0, wo: 0 } });
  const R = attVsBudget({ dates: D, people: 9, placed: true, workDays: W, groups: { '@d1|': { dept: '@d1', sub: '', heads: 5, cats: { Unskilled: 5 }, days: { [D[0]]: day(3, 2), [D[2]]: day(1, 4) } } } }, { depts: [{ ...depts[0], name: 'X' }], hrs: 8 });
  expect(R.rows[0].short).toEqual({ days: 1, pct: 25 }); expect(R.t.short.days).toBe(1); expect([planAbsent(61, 60), planAbsent(102, 103)]).toEqual([1, 0]);
});
