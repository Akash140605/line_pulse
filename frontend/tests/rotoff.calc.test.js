import { describe, it, expect } from 'vitest';
import { attVsBudget, cutAtt, isRot, sheetView } from '../src/utils/attendance';
import { rotIds } from '../src/utils/attRegister';
import { whyOf } from '../src/utils/budgetWhy';
// 29-12-2026 (plant: "budget me zaroori nahi sabka Sunday week off ho, moulding 24×7 chalti hai")
const col = (qty) => [{ label: 'Unskilled', qty, ot: 0, wage: 30000, wDiv: 30, otRate: 0, otDiv: 30, otX: 1 }];
const plan = { hrs: 8, days: 26, depts: [{ id: 'm', name: 'Moulding Production', cols: col(3) }, { id: 'l', name: 'Line-1', cols: col(10) }, { id: 'h', name: 'House Keeping', cols: col(2) }] };
const dates = Array.from({ length: 7 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`), sun = '2026-12-06';
const o = (p, off = 0) => ({ Unskilled: { h: p, p, mis: 0, a: 0, off, hrs: 0, ot: 0, wo: 0 } });
const g = (f) => ({ heads: 1, cats: {}, days: Object.fromEntries(dates.map((d) => [d, f(d)])) });
const att = { placed: true, dates, groups: { '@m|': g((d) => (d === sun ? o(2, 1) : d === dates[1] ? o(2, 1) : o(3))), '@l|': g((d) => (d === sun ? o(0, 10) : o(10))), '@h|': g((d) => (d === sun ? o(2) : d === dates[2] ? o(1, 1) : o(2))) } };
const row = (R, n) => R.rows.find((r) => r.name === n);
describe('weekly off by rotation in the budget', () => {
  const R = attVsBudget(att, plan);
  it('the 7-day departments have a budget for the Sunday, the lines have none', () => { expect(R.workDays).toHaveLength(6); expect(R.rows.map((r) => [r.name, r.rot, r.days.length]).sort()).toEqual([['House Keeping', true, 7], ['Line-1', false, 6], ['Moulding Production', true, 7]]); expect(row(R, 'Moulding Production').budget).toBe(3 * 1000 * 7); expect(row(R, 'Line-1').budget).toBe(10 * 1000 * 6); expect(R.daily.find((d) => d.date === sun).budget).toBe(5000); });
  it('the days, the sheet view and the total agree', () => { expect(R.daily.reduce((a, d) => a + d.budget, 0)).toBe(R.t.budget); expect(sheetView(R, plan).T.budget).toBe(R.t.budget); });
  it('a person on weekly off is not absent there', () => { expect(row(R, 'Moulding Production').short.days).toBe(0); expect(row(R, 'House Keeping').short.days).toBe(0); });
  it('a range of one Sunday keeps what the month says', () => { const x = attVsBudget(cutAtt(att, { from: sun, to: sun }), plan); expect(x.t.budget).toBe(5000); expect(row(x, 'Line-1').budget).toBe(0); });
  it('the setting of the Budget plan wins', () => { const p2 = { ...plan, depts: plan.depts.map((d) => ({ ...d, woff: d.id === 'l' ? 'rot' : 'sun' })) }; const x = attVsBudget(att, p2); expect(x.rows.filter((r) => r.rot).map((r) => r.name)).toEqual(['Line-1']); expect(row(x, 'Line-1').days).toHaveLength(6); expect(isRot({ name: 'Moulding Production' })).toBe(true); expect(isRot({ name: 'Moulding Store Line-1' })).toBe(false); });
  it('why: the budget of the row is the same', () => { const r = row(R, 'Moulding Production'); expect(whyOf(r.depts, [], r.days, dates).bud).toBe(r.budget); });
  it('the register finds the same departments', () => { const P = []; const M = {}; const add = (c, bd, f) => { M[c] = { code: c, bd }; P.push({ c, x: Object.fromEntries(dates.map((d) => [d, ['G', '', '', '', f(d), 0]])) }); };
    add('1', 'h', () => 'P-P'); add('2', 'h', (d) => (d === dates[2] ? 'OFF' : 'P-P')); for (let i = 3; i < 13; i += 1) add(String(i), 'l', (d) => (d === sun ? 'OFF' : 'P-P')); expect([...rotIds(P, dates, M, plan.depts)].sort()).toEqual(['h', 'm']); });
});
