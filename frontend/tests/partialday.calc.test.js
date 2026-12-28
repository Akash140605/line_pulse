import { describe, it, expect } from 'vitest';
import { attOfPersons, attVsBudget, partialOf, markPartial, personSum } from '../src/utils/attendance';
import { misModel, misSundays, misSums, misPersons } from '../src/utils/mis';
// 28-12-2026: a day uploaded before the people went home is not "saved" money; half days are not absent; a Sunday off is in no total
const plan = { depts: [{ id: 'a', name: 'Dept A', cols: [{ label: 'Unskilled', qty: 12, ot: 2, wage: 3000, wDiv: 30, otRate: 2400, otDiv: 30, otX: 2 }] }] };
const cell = (st, ot = 0, out = '17:30') => ['G84', '08:30', out, '', st, ot];
const D = ['2026-12-03', '2026-12-04', '2026-12-05'];
const mk = (f) => Array.from({ length: 12 }, (_, i) => ({ c: `${i + 1}`, n: `P${i}`, d: '@a', s: '', cat: 'Unskilled', x: Object.fromEntries(D.map((d, k) => [d, f(i, k)])) }));
describe('a day without its OUT punches (28-12-2026)', () => {
  const ps = mk((i, k) => (k === 2 ? cell('MIS', 0, '') : k === 1 && i < 6 ? cell('P-A') : cell('P-P', 2)));
  const R = attVsBudget({ ...attOfPersons({ dates: D, people: 12 }, ps) }, plan);
  it('is left out: its people, its ₹ and its budget', () => {
    expect(partialOf(ps).map((x) => [x.date, x.mis, x.p])).toEqual([['2026-12-05', 12, 12]]); expect(R.partial.map((x) => x.date)).toEqual(['2026-12-05']);
    expect(R.workDays).toEqual(D.slice(0, 2)); expect(R.t.budget).toBeCloseTo(R.rows[0].bDay * 2); expect(R.daily).toHaveLength(2);
    expect(personSum(markPartial(ps, R.partial)[0], plan, R.workDays).p).toBe(1.5); expect(personSum(ps[0], plan, R.workDays).p).toBe(2.5);
  });
  it('a few missing punches do not make a day incomplete', () => { expect(partialOf(mk((i) => (i < 3 ? cell('MIS', 0, '') : cell('P-P'))))).toEqual([]); });
  it('somebody who came half a day is not absent against the plan', () => { expect(R.t.short.days).toBe(0); });
});
describe('Sunday in the MIS (28-12-2026)', () => {
  const S = '2026-12-06'; const persons = [{ c: '1', n: 'Off', x: { [S]: ['OFF', '', '', '', 'OFF', 0], '2026-12-07': cell('P-P') } }, { c: '2', n: 'Came', x: { [S]: ['OFF', '08:30', '20:30', '', 'OFF', 11.5] } }];
  const mis = { master: { 1: { code: '1', b: 3100, tl: 1 }, 2: { code: '2', b: 3100, tl: 1 } }, month: null };
  const M = misModel({ month: '2026-12', persons, people: {}, mis });
  it('who came: a day + OT; the off: written, not paid', () => {
    const [x] = misSundays(M, 7); expect(x).toMatchObject({ d: 6, came: 1, otH: 11.5, off: 2 }); expect(x.day).toBeCloseTo(103.5); expect(x.offRs).toBeCloseTo(207); expect(x.ot).toBeCloseTo((3100 / 240) * 23 * 1.035);
    expect(misSums(M, 7).net).toBeCloseTo(x.day + x.ot + 103.5);   // the Monday of the first one; no off
    expect(Object.keys(misPersons(persons, { month: '2026-12', people: {}, mis })[0].wo)).toEqual([S]);
  });
});
