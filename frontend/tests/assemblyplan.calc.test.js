import { describe, it, expect } from 'vitest';
import { parsePlan, planTotals, lineOf, shiftDoneShare, dayPlanOf, clockAfterWork, planSchedule } from '../src/utils/assemblyPlan';

const SHEET = [
  '\tAssembly Plan 30.11.2026',
  'Line\tCustomer\tSegment\tModel Code\tModel\tBacklog\tFresh\tPlan',
  'L-1\tVoltas\tT2B2\t1VS004WTT90KGT01\tWTT90UDX/BKGR4KGTD\t\t500\t500',
  'L-1\tVoltas\tT11B11\t1VS0041118BKPT01\tWTT18UEA/BKSSDG5PTDA\t100\t115\t215',
  'L-1\tVoltas\tT9B9\t1VS0040975SS14P1\tWTT75UEAS/OK4S1S1W03E\t87\t0\t87',
  'Total\t\t\t\t\t187\t615\t802',
  'L-2\tVoltas\tT7B7\t1VS0040712GTBK01\tWTT12UEA/BKSSDG5GTDA\t98\t\t98',
  'L-4\tVoltas\tT9B9\t1VS00409DLIM5K01\tWTT70DLIM5\t150\t1451\t1,601',
  'Grand Total\t\t\t\t\t\t\t7,214',
].join('\n');
const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };

describe('assembly plan', () => {
  it('line names', () => { expect([lineOf('L-1'), lineOf('Line 2'), lineOf('line-3 (C3)'), lineOf(4), lineOf('Total'), lineOf('')]).toEqual([1, 2, 3, 4, null, null]); });
  it('reads the pasted sheet, without the title, header and total rows', () => {
    const { rows, bad } = parsePlan(SHEET);
    expect(bad).toEqual([]);
    expect(rows.length).toBe(5);
    expect(rows[0]).toEqual({ line: 1, customer: 'Voltas', segment: 'T2B2', code: '1VS004WTT90KGT01', model: 'WTT90UDX/BKGR4KGTD', backlog: 0, fresh: 500, plan: 500 });
    expect(rows[4].plan).toBe(1601);
  });
  it('an empty Plan is backlog + fresh', () => { expect(parsePlan('L-3\tSamsung\tT7B8\tX\tWT90C4260GG\t131\t20\t').rows[0].plan).toBe(151); });
  it('a row without a line is reported', () => { expect(parsePlan('Voltas\tT2B2\tcode\tmodel\t1\t2\t3').bad.length).toBe(1); });
  it('the columns follow the header, wherever the table starts; a line that differs from its block is marked', () => {
    const t = ['\t\tAssembly Plan', '\tLine\tCustomer\tSegment\tModel Code\tModel\tBacklog\tFresh\tPlan',
      '\tL-1\tVoltas\tT2B2\tA\tM1\t\t500\t500', '\tL-1\tVoltas\tT1B2\tB\tM2\t\t600\t600', '\tL-2\tSharp\tT9B9\tC\tM3\t\t102\t102', '\tL-1\tVoltas\tT9B9\tD\tM4\t13\t190\t203', '\tTotal\t\t\t\t\t13\t1392\t1405'].join('\n');
    const { rows, bad } = parsePlan(t);
    expect(bad).toEqual([]);
    expect(rows.map((r) => [r.line, r.model, r.plan, r.odd])).toEqual([[1, 'M1', 500, undefined], [1, 'M2', 600, undefined], [2, 'M3', 102, 1], [1, 'M4', 203, undefined]]);
  });
  it('totals by line and for the plant', () => {
    const t = planTotals(parsePlan(SHEET).rows);
    expect(t.lines[1]).toEqual({ backlog: 187, fresh: 615, plan: 802, models: 3 });
    expect(t.all.plan).toBe(802 + 98 + 1601);
  });
  it('share of the working time over (lunch out)', () => {
    expect(shiftDoneShare(shift, 9 * 60)).toBe(0);
    expect(shiftDoneShare(shift, 21 * 60)).toBe(1);
    expect(shiftDoneShare(shift, 13 * 60 + 15)).toBeCloseTo(240 / 690, 5);   // 4 h worked of 11.5 h
    expect(shiftDoneShare(shift, 8 * 60)).toBe(0);
  });
  it('plan, should-be by now and the percent of a line', () => {
    const rows = parsePlan(SHEET).rows;
    const d = dayPlanOf({ rows, line: 1, made: 300, shift, nowMin: 13 * 60 });
    expect(d.plan).toBe(802);
    expect(d.should).toBe(Math.round(802 * 240 / 690));
    expect(d.pct).toBeCloseTo(300 / d.should, 5);
    expect(d.left).toBe(502);
    expect(dayPlanOf({ rows, line: 3, made: 10, shift, nowMin: 600 })).toBe(null);
    expect(dayPlanOf({ rows, line: 2, made: 98, shift, nowMin: null }).pct).toBe(1);
  });
  it('the clock after some working time skips lunch and the tea break', () => {
    const sh = { ...shift, breaks: [{ name: 'Tea', start: '18:30', end: '18:45' }] };
    expect(clockAfterWork(sh, 540, 3600)).toBe(600);                 // 09:00 + 1 h = 10:00
    expect(clockAfterWork(sh, 540, 4 * 3600 + 600)).toBe(13 * 60 + 40);   // 4 h 10 min of work: lunch 13:00–13:30 skipped → 13:40
    expect(clockAfterWork(sh, 540, 9.5 * 3600)).toBe(19 * 60 + 15);  // 9.5 h of work: lunch + tea skipped → 19:15
    expect(clockAfterWork(sh, 540, 12 * 3600)).toBe(21 * 60 + 45);   // more than the shift holds: past 21:00
  });
  it('the plan of a line as a schedule: every model one after the other, finish time, over the shift or not', () => {
    const rows = [{ line: 1, model: 'A', plan: 360 }, { line: 1, model: 'B', plan: 720 }, { line: 1, model: 'C', plan: 100 }, { line: 2, model: 'D', plan: 3000 }];
    const cyc = { A: 20, B: 20, D: 20 };
    const S = planSchedule({ rows, line: 1, shift, cycleOf: (r) => cyc[r.model] || null });
    expect(S.rows.map((r) => [r.model, r.from, r.to, r.guessed])).toEqual([['A', 540, 660, false], ['B', 660, 930, false], ['C', 930, 930 + 100 * 20 / 60, true]]);
    expect(S.noCycle).toBe(1);
    expect(S.over).toBeLessThan(0);
    const S2 = planSchedule({ rows, line: 2, shift, cycleOf: (r) => cyc[r.model] || null });
    expect(S2.end).toBe(540 + 1000 + 30);       // 16 h 40 min of work from 09:00, lunch skipped → 02:10 next day (1570 min)
    expect(S2.over).toBe(1570 - 1260);
    expect(planSchedule({ rows, line: 3, shift }).end).toBe(null);
  });
  it('the sheet total of a line, when given, is the plan of the line', () => {
    const rows = [{ line: 1, plan: 500 }, { line: 1, plan: 600 }, { line: 2, plan: 100 }];
    expect(dayPlanOf({ rows, line: 1, made: 300, shift }).plan).toBe(1100);
    expect(dayPlanOf({ rows, line: 1, made: 300, shift, totals: { 1: 1935, 2: 2115 } }).plan).toBe(1935);
    expect(dayPlanOf({ rows, line: 2, made: 0, shift, totals: { 1: 1935 } }).plan).toBe(100);
  });
});
