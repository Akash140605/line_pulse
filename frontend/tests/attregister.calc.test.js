import { describe, it, expect } from 'vitest';
import { padCode } from '../src/utils/attendance';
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
  it('26-12-2026: a person the list knows by the plant\'s department goes by it, not by the sheet group', () => {
    const depts = [{ id: 'L1', name: 'Line-1' }, { id: 'L2', name: 'Line-2' }, { id: 'MP', name: 'Moulding Production' }, { id: 'G1', name: 'Logistics-Line-1' }, { id: 'G2', name: 'Logistics- Line-2' }, { id: 'W1', name: 'Ware House- Sai' }, { id: 'CU', name: 'Cutter' }];
    const M = {
      A: { code: 'A', name: 'a', pd: 'Logistics', bd: '', dept: 'MOULDING', sub: 'PRODUCTION', act: true },      // HR says Moulding · Production
      B: { code: 'B', name: 'b', pd: 'Logistics', bd: '', dept: 'APPLIANS', sub: 'ASSEMBLY', act: true },
      C: { code: 'C', name: 'c', pd: 'CUTTER', bd: '', dept: 'APPLIANS', sub: 'ASSEMBLY', act: true },             // one department: placed
      D: { code: 'D', name: 'd', pd: 'Logistics', bd: 'W1', dept: 'APPLIANS', sub: 'ASSEMBLY', act: true },        // already placed: left alone
      E: { code: 'E', name: 'e', pd: 'Canteen', bd: '', dept: 'MOULDING', sub: 'PRODUCTION', act: true },         // a name the budget does not have: the sheet group as before
    };
    const ps = ['A', 'B', 'C', 'D', 'E'].map((c) => ({ c, n: M[c].name, d: M[c].dept, s: M[c].sub, x: {} })).concat([{ c: 'N', n: 'n', d: 'MOULDING', s: 'PRODUCTION', x: {} }]);
    const r = autoPlace(ps, M, depts);
    expect(r.auto.map((x) => [x.code, x.bd, x.how])).toEqual([['C', 'CU', 'plant'], ['E', 'MP', 'rule'], ['N', 'MP', 'rule']]);
    expect(r.open.map((g) => [g.key, g.dept, g.plant, g.people.map((x) => x.code), g.options])).toEqual([['PLANT|LOGISTICS', 'Logistics', true, ['A', 'B'], ['G1', 'G2', 'W1']]]);
    expect(r.eff.A.bd).toBe(''); expect(r.eff.D.bd).toBe('W1'); expect(r.eff.C.auto).toBe('plant');
  });
  it('26-12-2026: placing a person of the list here does not blank what the sheet does not say (its DOJ)', () => {
    const depts = [{ id: 'L1', name: 'Line-1' }, { id: 'L2', name: 'Line-2' }, { id: 'CU', name: 'Cutter' }];
    const M = { A: { code: 'A', name: 'Asha', company: 'OM', doj: '2023-01-01', desig: 'HELPER', pd: 'CUTTER', bd: '', act: true }, B: { code: 'B', name: 'Bala', doj: '2022-05-01', bd: '', act: true } };
    const ps = [{ c: 'A', n: 'ASHA D', co: 'OM ENTERPRISES', d: 'APPLIANS', s: 'ASSEMBLY', g: '', k: 'UNSKILLED', cat: 'Unskilled', j: '', x: {} },
      { c: 'B', n: 'BALA', co: '', d: 'APPLIANS', s: 'ASSEMBLY', g: 'OPERATOR', k: '', cat: 'Skilled', j: '', x: {} },
      { c: 'N', n: 'New', co: '', d: 'APPLIANS', s: 'ASSEMBLY', g: '', k: '', j: '', x: {} }];
    const r = autoPlace(ps, M, depts);
    // A (in the list, placed by its plant department): the list's name stays, the sheet's company / group / cadre come, no empty DOJ or designation
    expect(r.auto[0].rec).toEqual({ code: 'A', name: 'Asha', company: 'OM ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', cadre: 'UNSKILLED', cat: 'Unskilled', act: true });
    const open = r.open[0].people;
    expect(open[0]).toEqual({ code: 'B', name: 'Bala', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: 'OPERATOR', cat: 'Skilled', act: true });   // B (in the list): no empty company / cadre / DOJ
    expect(open[1]).toEqual({ code: 'N', name: 'New', company: '', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: '', cadre: '', cat: 'Unskilled', doj: '', act: true });   // not in the list: the whole row
  });
});

describe('the daily report of the plant (31-12-2026)', () => {
  const row = (c, n, st) => ({ c, n, x: { '2026-12-30': ['G84', '08:30', '19:30', '10:30', st, 2] } });
  it('who is not in the sheet was absent; who had left stays out', () => {
    const old = [...Array(60)].map((_, i) => ({ c: `1000${10 + i}`, n: `P${i}`, x: { '2026-12-29': ['G84', '', '', '', 'P-P', 0] } })); old.push({ c: '200001', n: 'Gone', x: { '2026-12-05': ['G84', '', '', '', 'P-P', 0] } });
    const r = mergeDays(old, old.slice(0, 55).map((p) => row(p.c, p.n, 'P-P')), '2026-12');
    expect(r.absent).toBe(5); expect(r.persons[59].x['2026-12-30'][4]).toBe('A-A'); expect(r.persons[60].x['2026-12-30']).toBeUndefined(); expect(r.persons[59].x['2026-12-29'][4]).toBe('P-P');
  });
  it('a few people, or a sheet that has its absent: nobody is made absent', () => { const old = [row('100001', 'A', 'P-P'), { c: '100002', n: 'B', x: { '2026-12-29': ['G', '', '', '', 'P-P', 0] } }]; expect(mergeDays(old, [old[0]], '2026-12').absent).toBe(0); });
  it('PAYCODE of 6 digits', () => { expect(padCode(21456)).toBe('021456'); expect(padCode('551544')).toBe('551544'); expect(padCode('A1')).toBe('A1'); });
});
