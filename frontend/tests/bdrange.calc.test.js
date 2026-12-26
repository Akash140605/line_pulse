import { describe, it, expect } from 'vitest';
import { attOfPersons, attVsBudget, cutAtt, cutPersons, workDaysOf } from '../src/utils/attendance';
import { rulesAtt } from '../src/utils/shiftRules';
import { rangeIn } from '../src/components/useBudgetAtt';

// 26-12-2026 (plant: "isme date ka filter bhi do … date range ka") — invented people
const plan = { hrs: 8, depts: [{ id: 'd1', name: 'Line-1', cols: [{ label: 'Unskilled', qty: 10, wage: 13000, wDiv: 26, otRate: 13000, otDiv: 26, otX: 2, ot: 2 }] }] };
const dates = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];   // Fri, Sat, Sun, Mon
const persons = Array.from({ length: 10 }, (_, i) => ({ c: `p${i}`, n: `P ${i}`, d: '@d1', s: '', cat: 'Unskilled', dn: 'Line-1',
  x: Object.fromEntries(dates.map((d) => [d, d === '2026-12-06' ? (i === 0 ? ['G', '09:00', '17:30', '08:30', 'OFF', 8] : ['G', '', '', '', 'OFF', 0]) : ['G', '09:00', '19:30', '10:30', i === 9 ? 'A-A' : 'P-P', i === 9 ? 0 : 2]])) }));
const att = attOfPersons({ dates, from: dates[0], to: dates[3], people: 10 }, persons);

describe('budget pages: date range', () => {
  const full = attVsBudget(att, plan);
  it('the whole month as before', () => { expect(workDaysOf(att)).toEqual([dates[0], dates[1], dates[3]]); expect(attVsBudget(cutAtt(att, null), plan).t).toEqual(full.t); });
  it('two parts add up to the month', () => {
    const a = attVsBudget(cutAtt(att, { from: dates[0], to: dates[1] }), plan), b = attVsBudget(cutAtt(att, { from: dates[2], to: dates[3] }), plan);
    expect([a.t.workDays, b.t.workDays]).toEqual([2, 1]);
    for (const k of ['actual', 'budget', 'ot', 'manDays']) expect(a.t[k] + b.t[k]).toBeCloseTo(full.t[k]);
  });
  it('one Sunday is not a working day: no budget, only its OT', () => { const r = attVsBudget(cutAtt(att, { from: dates[2], to: dates[2] }), plan); expect([r.t.workDays, r.t.budget, r.t.ot]).toEqual([0, 0, 8]); });
  it('the shift rules count only the days of the range', () => { const r = rulesAtt(att, persons, undefined, { range: { from: dates[0], to: dates[0] } }); expect(r.diff.days).toBe(10); });
  it('the people keep only their days of the range', () => { const p = cutPersons(persons, { from: dates[1], to: dates[1] }); expect([p.length, Object.keys(p[0].x)]).toEqual([10, [dates[1]]]); });
  it('a range stays in the month; the whole month = none', () => {
    expect(rangeIn('2026-12', { from: '2026-12-20', to: '2026-12-10' })).toEqual({ from: '2026-12-10', to: '2026-12-20' });
    expect(rangeIn('2026-12', { from: '2026-12-01', to: '2026-12-31' })).toBeNull(); expect(rangeIn('2026-11', { from: '2026-12-01', to: '2026-12-05' })).toBeNull();
  });
});
