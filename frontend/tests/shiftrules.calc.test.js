import { describe, it, expect } from 'vitest';
import { SHIFT_SEED, evalPunch, parseShiftCsv, toMin, wageRow, checkCode } from '../src/utils/shiftRules';

const A13 = SHIFT_SEED.find((s) => s.code === 'A13');
const t = toMin;
describe('shift rules (21-12-2026)', () => {
  it('the built-in master: 38 shifts, A13 as the Zeustech screen', () => {
    expect(SHIFT_SEED.length).toBe(38);   // 18 of C8 + 20 of 262 / C3
    expect(A13).toMatchObject({ start: 480, end: 990, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, otBefore: 45, otAfter: 45, hdTime: 660 });
    expect(A13.breaks).toEqual([['Lunch', 720, 750]]);
    expect(SHIFT_SEED.find((s) => s.code === 'N14').breaks.map((b) => b[0])).toEqual(['Dinner']);
  });
  it('full day, OT after 45 min to the nearest half hour', () => {
    expect(evalPunch(A13, t('07:55'), t('16:35'))).toMatchObject({ status: 'P-P', worked: 490, ot: 0 });
    expect(evalPunch(A13, t('07:55'), t('17:10')).ot).toBe(0);      // 40 min: under OT After
    expect(evalPunch(A13, t('07:55'), t('17:15')).ot).toBe(1);      // 45 min → 1 h
    expect(evalPunch(A13, t('07:55'), t('17:44')).ot).toBe(1);      // 1:14 → 1 h
    expect(evalPunch(A13, t('07:55'), t('17:45')).ot).toBe(1.5);    // 1:15 → 1.5 h
    expect(evalPunch(A13, t('07:55'), t('20:30')).ot).toBe(4);
  });
  it('half days, absent, late, MIS, off day', () => {
    expect(evalPunch(A13, t('08:00'), t('14:00')).status).toBe('P-A');   // 5:30 worked
    expect(evalPunch(A13, t('08:00'), t('11:00')).status).toBe('A-A');   // 3:00 < 3:30
    expect(evalPunch(A13, t('08:25'), t('16:30')).status).toBe('P-P');   // 25 min late: late mark only
    expect(evalPunch(A13, t('08:45'), t('18:00')).status).toBe('A-P');   // 45 min late
    expect(evalPunch(A13, t('08:00'), null).status).toBe('MIS');
    expect(evalPunch(A13, t('08:36'), t('20:59'), { off: true })).toMatchObject({ status: 'OFF', ot: 11.5 });   // 11:53 → 11.5
  });
  it('a night shift across midnight (M3 20:00 – 04:30, lunch 01:00 – 01:30)', () => {
    const M3 = SHIFT_SEED.find((s) => s.code === 'M3');
    expect(evalPunch(M3, t('19:50'), t('04:35'))).toMatchObject({ status: 'P-P', worked: 495, ot: 0 });
    expect(evalPunch(M3, t('19:50'), t('06:30')).ot).toBe(2);
  });
  it('the Zeustech CSV and the HR wages', () => {
    const csv = 'Shift Code,Location,Start Time,End Time,Ending Date,Duration,Half Day Time,Half Day Hrs,Full Days Hrs,Punch In Start,Punch Out End,Shift Type,Flexible,OT Before,OT After,Lunch,Dinner,Break 1,Break 2,Break 3\nA13,DEHRADUN-262,8:00:00,16:30:00,0,8:00:00,11:00:00,3:30:00,7:30:00,0:30:00,10:00:00,MORNING,0,0:45:00,0:45:00,12:00:00 - 12:30:00,null - null,null - null,null - null,null - null\n';
    expect(parseShiftCsv(csv)).toEqual([A13]);
    const w = wageRow({ cat: 'Unskilled', month: 13134 }, 30, 2);
    expect(w.ctc).toBeCloseTo(15793.64, 1); expect(w.otBase).toBeCloseTo(13823.53, 1);   // the Salary sheet
    expect(w.day).toBeCloseTo(15793.64 / 30, 1); expect(w.otHr).toBeCloseTo(13823.53 / 30 / 8 * 2, 1);
  });
  it('a sheet code not in the master: the start that fits its punches', () => {
    const cells = [['08:33', '17:32', 'P-P', 0], ['08:35', '20:59', 'P-P', 3.5], ['08:40', '19:30', 'P-P', 2], ['09:41', '20:59', 'A-P', 3.5], ['08:40', '14:16', 'P-A', 0]];
    const r = checkCode(cells);
    expect([r.shift.start, r.shift.end]).toEqual([540, 1050]);
    expect(r.st).toBe(5); expect(r.ot).toBe(5);
  });
});
