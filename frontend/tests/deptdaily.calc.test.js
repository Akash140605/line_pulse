import { describe, it, expect } from 'vitest';
import { dayPeople, monthOf, checksOf } from '../src/utils/deptDaily';
const c = (s, ot = 0) => ['G', '09:00', '17:30', '08:30', s, ot];
const D = { dates: ['2026-12-01', '2026-12-02'], people: [
  { c: '1', n: 'A', bd: 'd4', d: ['d4', 'd4'], x: [c('P-P', 2), c('A-A')] },
  { c: '2', n: 'B', bd: 'd5', d: ['d4', ''], x: [c('P-A'), null] },          // moved away on the 2nd
  { c: '3', n: 'C', bd: 'd6', d: ['d6', 'd6'], x: [null, c('OFF')] },
  { c: '4', n: 'L', bd: 'd4', left: true, d: ['d4', 'd4'], x: [c('P-P'), null] }] };
describe('a department login: its people of a day (26-12-2026)', () => {
  it('who was there that day, and the counts', () => {
    expect(dayPeople(D, '2026-12-01').T).toEqual({ n: 4, pres: 3, abs: 0, off: 0, none: 1, ot: 2, otP: 1 });
    expect(dayPeople(D, '2026-12-02').rows.map((r) => r.code)).toEqual(['1', '3']);
    expect(dayPeople(D, '2026-12-01', 'd4').rows.map((r) => r.code)).toEqual(['1', '2', '4']);
  });
  it('a day without a sheet: the people now, not marked', () => {
    const r = dayPeople(D, '2026-12-05'); expect([r.onSheet, r.T.none, r.rows.length]).toEqual([false, 3, 3]);
  });
  it('month of a person; departments still to check', () => {
    expect(monthOf(D.people[0])).toEqual({ pres: 1, abs: 1, ot: 2 });
    expect(checksOf({ '2026-12-01|d4': {} }, '2026-12-01', ['d4', 'd5'])).toEqual({ done: 1, left: ['d5'] });
  });
});
