import { describe, it, expect } from 'vitest';
import { rulesAtt } from '../src/utils/shiftRules';

const shifts = [{ code: 'S9', start: 540, end: 1050, hdHrs: 210, fdHrs: 450, inStart: 90, outEnd: 600, otBefore: 45, otAfter: 45, breaks: [['Lunch', 780, 810]] }];
const persons = [
  { c: '1', n: 'A', d: 'APPLIANS', s: 'ASSEMBLY', cat: 'Unskilled', x: {
    '2026-11-02': ['S9', '08:40', '19:30', '10:20', 'P-P', 1.5],   // the sheet says 1.5, the rules give 2 (2:00 after 17:30)
    '2026-11-03': ['S9', '08:40', '17:35', '8:25', 'P-P', 0],
    '2026-11-04': ['S9', '09:45', '17:35', '7:20', 'P-P', 0],      // 45 min late: A-P by the rules
    '2026-11-08': ['S9', '08:36', '20:59', '11:53', 'A-A', 11.5] } },   // a Sunday worked: off day, all OT
];
const att = { month: '2026-11', dates: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-08'], people: 1, groups: {} };

describe('attendance by the punches and the shift rules (21-12-2026)', () => {
  it('status and OT from in / out', () => {
    const R = rulesAtt(att, persons, shifts);
    const g = R.att.groups['APPLIANS|ASSEMBLY'];
    expect(g.days['2026-11-02'].Unskilled).toMatchObject({ p: 1, ot: 2 });
    expect(g.days['2026-11-03'].Unskilled).toMatchObject({ p: 1, ot: 0 });
    expect(g.days['2026-11-04'].Unskilled).toMatchObject({ p: 0.5, a: 0.5 });
    expect(g.days['2026-11-08'].Unskilled).toMatchObject({ p: 0, off: 1, wo: 1, ot: 11.5 });
    expect(R.diff.otSheet).toBe(13); expect(R.diff.otRules).toBe(13.5);
    expect(R.diff.rows.map((r) => r.date)).toEqual(['2026-11-02', '2026-11-04']);
  });
});
