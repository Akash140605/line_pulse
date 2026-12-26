import { describe, it, expect } from 'vitest';
import { hrRates, wageClassOf, rulesAtt } from '../src/utils/shiftRules';
import { placePersons, attOfPersons, attVsBudget, personSum } from '../src/utils/attendance';

// invented people. The plan has OT × 1 for Skilled and ₹ 0 for Team Lease — the actual must not take those
const col = (label, wage, otRate, otX, qty = 1) => ({ label, qty, ot: 3.5, wage, wDiv: 30, otRate, otDiv: 30, otX });
const plan = { month: '2026-12', depts: [{ id: 'a', name: 'DA QA Line-1', cols: [col('Unskilled', 15794, 13824, 2), col('Skilled', 17709, 15500, 1), col('Team Lease', 0, 0, 1)] }] };
const day = ['G84', '08:50', '19:30', '10:10', 'P-P', 2];
const mk = (c, cat, k) => ({ c, n: c, d: 'X', s: 'Y', cat, k, x: { '2026-12-01': day } });
const persons = [mk('1', 'Unskilled', 'UNSKILLED'), mk('2', 'Skilled', 'HIGHLY SKILLED'), mk('3', 'Skilled', 'SKILLED'), mk('4', 'Team Lease', 'HIGHLY SKILLED'), mk('5', 'Team Lease', 'UNSKILLED')];
const people = Object.fromEntries(persons.map((p) => [p.c, { bd: 'a', cat: p.cat }]));
const att = { month: '2026-12', dates: ['2026-12-01'], people: 5, groups: {} };
const paid = (basic) => (basic * 1.2025) / 30 + ((basic * 1.0525) / 30 / 8) * 2 * 2;   // a day + 2 h OT × 2

describe('the actual at the HR wage rules (26-12-2026)', () => {
  it('the class of a person: the cadre, a category changed by hand first', () => {
    expect(wageClassOf('Skilled', 'HIGHLY SKILLED')).toBe('Highly skilled'); expect(wageClassOf('Skilled', '')).toBe('Skilled');
    expect(wageClassOf('Unskilled', 'HIGHLY SKILLED')).toBe('Unskilled'); expect(wageClassOf('Team Lease', 'SEMISKILLED')).toBe('Semiskilled'); expect(wageClassOf('Team Lease', '')).toBe('Unskilled');
  });
  it('every person at the cadre rate with OT × 2; sheet, rules and person cards give the same ₹', () => {
    const P = placePersons(persons, people, plan, hrRates(null)); const want = 2 * paid(13134) + 2 * paid(14727) + paid(13999);
    const S = attVsBudget(attOfPersons(att, P), plan); expect(S.t.actual).toBeCloseTo(want, 4);
    const X = rulesAtt(att, P); expect(attVsBudget(X.att, plan).t.actual).toBeCloseTo(want, 4);
    expect(X.persons.reduce((s, p) => s + personSum(p, plan, ['2026-12-01']).rs, 0)).toBeCloseTo(want, 4);
    expect(S.t.budget).toBeCloseTo(attVsBudget(attOfPersons(att, placePersons(persons, people, plan)), plan).t.budget, 6);   // the budget stays the sheet's
  });
  it('one punch on an off day pays nothing', () => {
    const p = [{ ...mk('1', 'Unskilled', 'UNSKILLED'), x: { '2026-12-01': ['G84', '08:50', '', '', 'OFF', 0] } }];
    const X = rulesAtt(att, placePersons(p, people, plan, hrRates(null)));
    expect(X.persons[0].x['2026-12-01'][4]).toBe('OFF'); expect(attVsBudget(X.att, plan).t.actual).toBe(0);
  });
  it('saved wages, days and OT × are used', () => {
    const c = hrRates({ days: 26, otX: 1, wages: [{ cat: 'Unskilled', month: 10000 }] }, { pf: 0, esi: 0, scW: 0, scOt: 0 })('Unskilled', '');
    expect(c).toMatchObject({ wage: 10000, wDiv: 26, otRate: 10000, otX: 1 });
  });
});
