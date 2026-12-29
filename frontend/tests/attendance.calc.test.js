import { describe, it, expect } from 'vitest';
import { parseMuster, attVsBudget, catOf, deptsOfGroup } from '../src/utils/attendance';

const H = ['S.NO', 'PAYCODE', 'NAME', 'COMPANY', 'DEPT', 'SUB-DEPT', 'CADRE', 'DATE 1 TU', 'SHIFT 1 TU', 'IN 1 TU', 'OUT 1 TU', 'TOTAL 1 TU', 'STATUS 1 TU', 'OT 1 TU', 'DATE 2 WE', 'SHIFT 2 WE', 'IN 2 WE', 'OUT 2 WE', 'TOTAL 2 WE', 'STATUS 2 WE', 'OT 2 WE'];
const row = (code, comp, dept, sub, cadre, s1, ot1, s2, ot2) => ['1', code, 'X', comp, dept, sub, cadre, '01/12/2026', 'G84', '08:30', '20:00', '11:00', s1, ot1, '02/12/2026', 'G84', '', '', '', s2, ot2];
const rows = [H,
  row('1', 'OM', 'APPLIANS', 'ASSEMBLY', 'UNSKILLED', 'P-P', '3', 'A-A', '0'),
  row('2', 'TEAM LEASE', 'APPLIANS', 'ASSEMBLY', 'UNSKILLED', 'P-A', '0', 'MIS', '0'),
  row('3', 'OM', 'APPLIANS', 'ADMIN', 'HIGHLY SKILLED', 'P-P', '0', 'OFF', '0'),
  row('4', 'OM', 'APPLIANS', 'HRD', 'SKILLED', 'P-P', '0', 'P-P', '1'),
];
const col = (label, qty, wage, otRate, otX = 2) => ({ label, qty, ot: 3.5, wage, wDiv: 30, otRate, otDiv: 30, otX });
const plan = { days: 26, hrs: 8, otHrs: 3.5, depts: [
  { id: 'l1', name: 'Line-1', cols: [col('Unskilled', 2, 15000, 12000), col('Team Lease', 1, 18000, 15000, 1)] },
  { id: 'hr', name: 'HR-Admin', cols: [col('Skilled', 2, 18000, 15000, 1)] },
] };

describe('attendance sheet', () => {
  it('categories', () => {
    expect(catOf('TEAM LEASE', 'UNSKILLED')).toBe('Team Lease');
    expect(catOf('OM', 'HIGHLY SKILLED')).toBe('Skilled');
    expect(catOf('OM', 'SEMISKILLED')).toBe('Semiskilled');
    expect(catOf('OM', 'UNSKILLED')).toBe('Unskilled');
  });
  it('reads the muster into head counts', () => {
    const a = parseMuster(rows);
    expect(a.people).toBe(4);
    expect(a.dates).toEqual(['2026-12-01', '2026-12-02']);
    const g = a.groups['APPLIANS|ASSEMBLY'];
    expect(g.days['2026-12-01'].Unskilled).toMatchObject({ p: 1, ot: 3, hrs: 11 });
    expect(g.days['2026-12-01']['Team Lease']).toMatchObject({ p: 0.5, a: 0.5 });
    expect(g.days['2026-12-02']['Team Lease']).toMatchObject({ p: 1, mis: 1 });
    expect(g.days['2026-12-02'].Unskilled).toMatchObject({ p: 0, a: 1 });
  });
  it('sets it against the budget; groups of one department are one row', () => {
    const R = attVsBudget(parseMuster(rows), plan);
    expect(deptsOfGroup('APPLIANS|HRD', plan).map((d) => d.id)).toEqual(['hr']);
    const hr = R.rows.find((r) => r.key === 'hr');
    expect(hr.sheet.length).toBe(2);
    const line = R.rows.find((r) => r.key === 'l1');
    // day 1: 1 × 500 + 3 h × 12000/30/8 × 2 = 300 → 800; team lease 0.5 × 600 = 300 → 1100; day 2: team lease 1 × 600 = 600
    expect(Math.round(line.actual)).toBe(1700);
    expect(R.workDays).toEqual(['2026-12-01', '2026-12-02']);
    expect(Math.round(R.t.budget)).toBe(Math.round(R.rows.reduce((s, r) => s + r.bDay, 0) * 2));
  });
  it('leaves out who had already left: absent every day and gone before the sheet ends (29-12-2026)', () => {
    const gone = row('5', 'OM', 'MOULDING', 'PRODUCTION', 'UNSKILLED', 'A-A', '0', '', ''); const ill = row('6', 'OM', 'APPLIANS', 'ASSEMBLY', 'UNSKILLED', 'A-A', '0', 'A-A', '0'); const worked = row('7', 'OM', 'APPLIANS', 'ASSEMBLY', 'UNSKILLED', 'P-P', '0', '', '');
    const a = parseMuster([...rows, gone, ill, worked]);
    expect(a.left).toEqual(['5']); expect(a.people).toBe(6); expect(a.persons.map((p) => p.c)).toEqual(['1', '2', '3', '4', '6', '7']);
    expect(a.groups['MOULDING|PRODUCTION']).toBeUndefined(); expect(a.groups['APPLIANS|ASSEMBLY'].heads).toBe(4);
  });
  it('not the sheet', () => { expect(() => parseMuster([['a', 'b']])).toThrow(); });
});

import { packPersons, unpackPersons, personSum } from '../src/utils/attendance';
describe('attendance people', () => {
  it('keeps every person with the punches, packs and unpacks', () => {
    const a = parseMuster(rows);
    expect(a.persons.length).toBe(4);
    expect(a.persons[0].x['2026-12-01']).toEqual(['G84', '08:30', '20:00', '11:00', 'P-P', 3]);
    const back = unpackPersons(packPersons(a), a.dates);
    expect(back[1].x['2026-12-02'][4]).toBe('MIS');
    expect(back[0].cat).toBe('Unskilled');
  });
  it('sums a person', () => {
    const a = parseMuster(rows);
    const S = personSum(a.persons[0], plan, a.dates);
    expect(S.p).toBe(1); expect(S.a).toBe(1); expect(S.ot).toBe(3);
    expect(Math.round(S.rs)).toBe(800);   // 500 day wage + 3 h × 100
    expect(S.absPct).toBe(50);
  });
});
