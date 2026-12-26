import { describe, it, expect } from 'vitest';
import { parseMis, misModel, misSums, misMoney, misDay, misSay, misDiff, misOt, misPersons, misSheets, misFile, lastFullDay } from '../src/utils/mis';
import { placePersons, attOfPersons, attVsBudget } from '../src/utils/attendance';

// invented people, December 2026 (Sundays 6, 13, 20, 27)
const H4 = ['Contractor', 'Paycode', '', "Worker's Name", 'GENDER', 'OT DAYS', 'Days', 'OT Hrs', 'BASIC', 'DA', 'HRA', 'CON', 'GROSS WAGES', '1', '2', 'TTL Days', '1', '2', 'TTL OT', 'Net CTC', 'S.Charges 3.5%', '46358', 'PLANT 1', 'DEPT 1', 'PLANT 2', 'DEPT 2'];
const H3 = H4.map((_, i) => (i >= 13 && i <= 15 ? 'Days' : i >= 16 && i <= 18 ? 'OT' : ''));
const rows = [[], H3, H4,
  ['X ENT', '000101', '101', 'A', 'MALE', '30', '31', '8', '13134', '0', '0', '0', '13134', '1', '1', '2', '2', '0', '2', '0', '', '', 'C-8', 'LINE-1', 'C-8', 'moulding'],
  ['TEAM LEASE', '102', '102', 'B', 'MALE', '30', '31', '8', '15000', '0', '8000', '0', '23000', '1', '0', '1', '3', '0', '3', '0', '12', '', '#N/A', '#N/A', 'C-8', 'App QA']];
const pd = (st, ot = 0, i = '08:50', o = '19:30') => ['G84', i, o, '', st, ot];
const att = [{ c: '101', n: 'A', co: 'X ENT', d: 'Q', s: 'W', k: 'UNSKILLED', cat: 'Unskilled', x: { '2026-12-01': pd('P-P', 1), '2026-12-02': pd('P-P'), '2026-12-03': pd('P-A', 0), '2026-12-04': pd('OFF', 0, '', '') } },
  { c: '103', n: 'C', co: 'X ENT', d: 'Q', s: 'W', k: 'HIGHLY SKILLED', cat: 'Skilled', x: { '2026-12-03': pd('P-P', 2) } }];
const people = { 101: { bd: 'a', cat: 'Unskilled' }, 103: { bd: 'a', cat: 'Skilled' } };
const P = parseMis(rows, '2-Mis Dec-2026.xlsx');
const mis = { master: Object.fromEntries(Object.entries(P.people).map(([k, p]) => [k, { ...p, dept: p.dp[p.dp.length - 1]?.[1] }])), month: P };

describe("HR's MIS (26-12-2026)", () => {
  it('reads the workbook: month, last day, BASIC, scheme, departments', () => {
    expect([P.month, P.to]).toEqual(['2026-12', 1 + 1]);
    expect(P.people['101']).toMatchObject({ b: 13134, tl: 0, w: [1, 1], o: [2, 0], dp: [[1, 'LINE-1'], [2, 'MOULDING']] });
    expect(P.people['102']).toMatchObject({ b: 15000, hra: 8000, tl: 1, dp: [[2, 'App QA']] });
  });
  it('the money of the MIS: wages ÷ days of the month, OT ÷ 30 ÷ 8 × 2 in every month', () => {
    const m = misMoney({ b: 13134 }, 21, 79, 31);
    expect(m.earn).toBeCloseTo(8897.2258, 3); expect(m.otE).toBeCloseTo(8646.55, 3); expect(m.net).toBeCloseTo(19799.4079, 3);
    expect(misMoney({ b: 13134 }, 0, 10, 28).otE).toBeCloseTo(13134 / 30 / 8 * 10 * 2, 6);
    expect(misMoney({ b: 15000, hra: 8000, tl: 1 }, 31, 0, 31).net).toBeCloseTo(23000 * 1.035, 6);
  });
  it('a day: half day and miss punch = 1, OFF on a week day = 1, a Sunday only when worked', () => {
    expect([misDay(pd('P-A'), false), misDay(pd('MIS'), false), misDay(pd('A-A', 0, '', ''), false)]).toEqual([1, 1, 0]);
    expect([misDay(pd('OFF', 0, '', ''), false), misDay(pd('OFF', 0, '', ''), true), misDay(pd('OFF', 8), true), misDay(pd('A-A', 8), true)]).toEqual([1, 0, 1, 1]);
  });
  it("the attendance sheet by the rules only; HR's hand changes apart; the budget pages give the same total", () => {
    const M = misModel({ month: '2026-12', persons: att, people, mis }); const S = misSums(M, 4);
    const want = misMoney({ b: 13134 }, 4, 1, 31).net + misMoney({ b: 14727 }, 1, 2, 31).net;
    const D = misDiff(M, att); expect(D.map((x) => [x.code, x.d, x.att, x.hr]).sort()).toEqual([['000101', 1, [1, 1], [1, 2]], ['102', 1, [0, 0], [1, 3]]]);
    expect(misSums(M, 2).net + D.reduce((t, x) => t + x.rs, 0)).toBeCloseTo(misMoney({ b: 13134 }, 2, 2, 31).net + misMoney({ b: 15000, hra: 8000, tl: 1 }, 1, 3, 31).net, 4);   // ours + HR's changes = HR's MIS
    expect(S.net).toBeCloseTo(want, 4); expect(S.day.reduce((t, d) => t + d.net, 0)).toBeCloseTo(want, 4); expect(M.rows.find((r) => r.key === '103').isNew).toBe(true);
    const plan = { depts: [{ id: 'a', name: 'Line-1', cols: [] }] };
    const A = { dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], people: 2, groups: {} };
    expect(attVsBudget(attOfPersons(A, placePersons(misPersons(att, { month: '2026-12', people, mis }), people, plan)), plan).t.actual).toBeCloseTo(want, 4);
  });
  it('the workbook: four sheets, the columns and formulas of HR', () => {
    const M = misModel({ month: '2026-12', persons: att, people, mis }); const s = misSheets(M, 4);
    expect(s.map((x) => x.name)).toEqual(['Summary', 'Department wise ot', 'MANPOWER DETAILS', 'MIS']); expect(misFile('2026-12', 4)).toBe('4-Mis Dec-2026.xlsx');
    const r = s[3].rows[5]; expect(r[52].f).toBe('SUM(N6:AY6)-AR6-AJ6-AB6-T6'); expect(r[90].f).toBe('M6/F6/H6*CG6*2'); expect(s[3].rows[4][97].v).toBe('Net CTC');
  });
  it('one evening punch of a day shift is the OUT, with its OT; a morning punch gives none', () => {
    expect([misOt(['G84', '19:31', '', '', 'MIS', 0]), misOt(['G84', '08:32', '', '', 'MIS', 0]), misOt(['C86', '19:32', '', '', 'MIS', 0]), misOt(pd('P-P', 2.5))]).toEqual([2, 0, 0, 2.5]);
  });
  it('a date range: only its days', () => {
    const M = misModel({ month: '2026-12', persons: att, people, mis }); const S = misSums(M, 3, 3);
    expect(S.net).toBeCloseTo(misMoney({ b: 13134 }, 1, 0, 31).net + misMoney({ b: 14727 }, 1, 2, 31).net, 4); expect(S.ctc).toBeCloseTo(S.net * 31, 3);
    expect(misSums(M, 2, 1).net + misSums(M, 4, 3).net).toBeCloseTo(misSums(M, 4).net, 6);
    const s = misSheets(M, 4, 3); expect(s[3].rows[5][13].v).toBe(''); expect(s[0].rows[2][1].f).toMatch(/\/2\*31$/); expect(misFile('2026-12', 4, 3)).toBe('3-to-4-Mis Dec-2026.xlsx');
  });
  it("HR's change in words", () => {
    const x = (st, a, h, i = '08:50') => misSay({ st, in: i, out: '', att: a, hr: h });
    expect(x('P-P', [1, 3.5], [0, 0])).toEqual({ from: 'Present, OT 3.5 h', to: 'Absent', say: 'Present → Absent' });
    expect([x('A-A', [0, 0], [1, 2], '').say, x('P-P', [1, 2], [1, 3]).say, x('P-P', [1, 2], [1, 0]).say, x('MIS', [1, 0], [1, 2]).say, x('OFF', [0, 0], [1, 0], '').say]).toEqual(['Absent → Present', 'OT 2 h → 3 h', 'OT 2 h removed', 'OT 2 h given', 'Weekly off, not paid → Weekly off, paid']);
  });
  it('the last full day leaves the running day out', () => {
    expect(lastFullDay([{ x: { '2026-12-24': pd('P-P'), '2026-12-25': pd('MIS') } }], '2026-12')).toBe(24);
  });
});
