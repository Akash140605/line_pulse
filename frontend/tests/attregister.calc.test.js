import { describe, it, expect } from 'vitest';
import { autoPlace, deptOn, attFromPersons, packRegister, mergeDays, setCell, dayRegister, monthByDept, payOf } from '../src/utils/attRegister';

// 25-12-2026 (plant: "daily ka attendence register manage krenge for costing ot normal hours and departmental cost")
const master = {
  A1: { code: 'A1', name: 'Ram', cat: 'Unskilled', bd: 'L2', act: true, moves: [{ from: 'L1', to: 'L2', date: '2026-12-10' }] },
  B2: { code: 'B2', name: 'Shyam', cat: 'Skilled', bd: 'L1', act: true },
  C3: { code: 'C3', name: 'New joinee', cat: 'Unskilled', bd: 'L1', act: true, dept: 'APPLIANS', sub: 'ASSEMBLY' },
};
const rates = { Unskilled: { wage: 15000, wDiv: 30, otRate: 12000, otDiv: 30, otX: 2 }, Skilled: { wage: 18000, wDiv: 30, otRate: 15000, otDiv: 30, otX: 2 } };
const rateFor = (cat) => rates[cat];
const persons = [
  { c: 'A1', n: 'Ram', co: 'X', d: 'APPLIANS', s: 'ASSEMBLY', cat: 'Unskilled', x: { '2026-12-09': ['G', '08:30', '17:00', '08:30', 'P-P', 0], '2026-12-10': ['G', '08:30', '20:00', '11:30', 'P-P', 3] } },
  { c: 'B2', n: 'Shyam', co: 'X', d: 'APPLIANS', s: 'ASSEMBLY', cat: 'Skilled', x: { '2026-12-10': ['G', '', '', '', 'P-A', 0] } },
];

describe('attendance register', () => {
  it('department of a day follows the transfer date', () => {
    expect(deptOn(master.A1, '2026-12-09')).toBe('L1');
    expect(deptOn(master.A1, '2026-12-10')).toBe('L2');
    expect(deptOn(master.B2, '2026-12-01')).toBe('L1');
  });
  it('paid days', () => { expect([payOf('P-P'), payOf('P-A'), payOf('MIS'), payOf('A-A'), payOf('OFF')]).toEqual([1, 0.5, 1, 0, 0]); });
  it('a day: normal hours, OT, ₹ by the department of that day', () => {
    const r = dayRegister(persons, '2026-12-10', master, rateFor);
    const a = r.rows.find((x) => x.code === 'A1');
    expect(a.bd).toBe('L2'); expect(a.normal).toBe(8); expect(a.ot).toBe(3);
    expect(a.wage).toBe(500); expect(a.otRs).toBe(300);   // 15000/30 · 12000/30/8×2 = 100 an hour
    expect(r.D.get('L1').normal).toBe(4);
    expect(Math.round(r.T.total)).toBe(500 + 300 + 300);
    expect(dayRegister(persons, '2026-12-09', master, rateFor).D.get('L1').n).toBe(1);
  });
  it('the month by department × day', () => {
    const M = monthByDept(persons, ['2026-12-09', '2026-12-10'], master, rateFor);
    expect(M.depts.get('L1').t.n).toBe(2); expect(M.depts.get('L2').t.ot).toBe(3);
    expect(M.days['2026-12-10'].n).toBe(2);
  });
  it('a day sheet merges into the month', () => {
    const m = mergeDays(persons, [{ c: 'A1', n: 'Ram', x: { '2026-12-10': ['G', '08:30', '17:00', '08:30', 'P-P', 0] } }, { c: 'Z9', n: 'Z', x: { '2026-12-11': ['G', '', '', '', 'P-P', 0] } }], '2026-12');
    expect(m.added).toBe(1); expect(m.changed).toBe(1); expect(m.days).toEqual(['2026-12-10', '2026-12-11']);
    const a = m.persons.find((p) => p.c === 'A1');
    expect(Object.keys(a.x).length).toBe(2); expect(a.x['2026-12-10'][5]).toBe(0);
  });
  it('a cell by hand; a list person not in the sheet is added', () => {
    let p = setCell(persons, 'B2', '2026-12-10', { st: 'P-P', ot: 2 }, master);
    expect(p.find((x) => x.c === 'B2').x['2026-12-10'][4]).toBe('P-P');
    p = setCell(p, 'C3', '2026-12-10', { st: 'P-P' }, master);
    expect(p.length).toBe(3); expect(p[2].d).toBe('APPLIANS');
    p = setCell(p, 'C3', '2026-12-10', { st: '' }, master);
    expect(p[2].x['2026-12-10']).toBeUndefined();
  });
  it('head counts and the packed rows for the server', () => {
    const a = attFromPersons(persons, '2026-12');
    expect(a.dates).toEqual(['2026-12-09', '2026-12-10']);
    expect(a.groups['APPLIANS|ASSEMBLY'].days['2026-12-10'].Unskilled.ot).toBe(3);
    const k = packRegister(persons, '2026-12');
    expect(k.rows[1][9]).toEqual([null, ['G', '', '', '', 'P-A', 0]]);
  });
  it('people not in the list: learned group, name rule, else to place', () => {
    const depts = [{ id: 'L1', name: 'Line-1' }, { id: 'L2', name: 'Line-2' }, { id: 'MP', name: 'Moulding Production' }, { id: 'HK', name: 'House Keeping' }];
    const M = { K1: { code: 'K1', bd: 'HK', dept: 'APPLIANS', sub: 'HOUSE KEEPING', act: true } };
    const ps = [{ c: 'N1', n: 'a', d: 'MOULDING', s: 'PRODUCTION', x: {} }, { c: 'N2', n: 'b', d: 'APPLIANS', s: 'ASSEMBLY', x: {} }, { c: 'N3', n: 'c', d: 'APPLIANS', s: 'HOUSE KEEPING', x: {} }, { c: 'K1', n: 'k', d: 'APPLIANS', s: 'HOUSE KEEPING', x: {} }];
    const r = autoPlace(ps, M, depts);
    expect(r.auto.map((x) => [x.code, x.bd, x.how])).toEqual([['N1', 'MP', 'rule'], ['N3', 'HK', 'learned']]);
    expect(r.open.length).toBe(1); expect(r.open[0].options).toEqual(['L1', 'L2']); expect(r.open[0].people[0].code).toBe('N2');
    expect(r.eff.N1.bd).toBe('MP'); expect(r.eff.K1.auto).toBeUndefined();
  });
});
