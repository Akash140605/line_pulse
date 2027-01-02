import { describe, it, expect } from 'vitest';
import { oleRange } from '../src/utils/ole';
import { kpiDays } from '../src/utils/kpiReport';
import { hprHours } from '../src/utils/hpr';
import { runHourTarget, fullHourTarget } from '../src/utils/firstHour';

// 26-12-2026 (plant: "HPR report ke according SAWM KPI me bhi target, sb jgh same"): one target of a line-day
// 02-01-2027 (plant: "is page pr target pure ghante ka aaye, loss bhi dikhe"): the First hour production page alone shows the target of
// the full hour, with the loss flagged beside it (tests/firsthourloss.calc.test.js)
describe('one target: HPR = SAWM KPI = Plant Efficiency (run-time target of the first hour)', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [['18:30', '18:45']] };
  const D = '2026-12-10';
  const line = { line: '1', ok: true, name: 'Line 1', models: [{ mmId: 11, model: 'A' }, { mmId: 12, model: 'B' }],
    dhm: [[D, 8, 11, 7], [D, 9, 11, 150], [D, 10, 11, 60], [D, 10, 12, 40], [D, 11, 12, 130]] };
  const settings = { 1: { targets: { 11: { cycle: 20 }, 12: { cycle: 24 } }, shift } };
  const entries = { [`${D}|1|9`]: { losses: [{ min: 12, reason: 'Power cut' }] }, [`${D}|1|11`]: { losses: [{ min: 20, reason: 'Material' }] } };
  const R = oleRange({ lines: [line], settings, entries, start: D, end: D, today: '2026-12-26', ids: ['1'] });
  const L = R.days[0].byLine['1'];
  const K = kpiDays({ R, targetsOf: () => settings[1].targets, shiftOf: () => shift, today: '2026-12-26', lines: ['1'] })[0].lines['1'];
  const H = hprHours({ rows: L.rows, shift, targets: settings[1].targets, date: D, line: '1', runTarget: true });
  it('the idle minutes are out of the target', () => {
    expect(L.total.planQty < L.total.shiftPlanQty).toBe(true);
    expect(runHourTarget(L, 9)).toBe(144);   // 48 of 60 min ÷ 20 s
    expect(fullHourTarget(L, 9)).toBe(180);  // the First hour production page: the full hour, the 12 min flagged beside it
  });
  it('the day target is the same in every one', () => {
    expect(K.plan).toBe(L.total.planQty);
    expect(H.reduce((a, h) => a + (h.target || 0), 0)).toBe(L.total.planQty);
    expect(H.find((h) => h.hour === 9).target).toBe(runHourTarget(L, 9));
  });
  it('the target of the models adds up to the day; UPH target stays 3600 / cycle', () => {
    expect(Math.round(K.models.reduce((a, m) => a + (m.plan || 0), 0))).toBe(L.total.planQty);
    expect(K.models.find((m) => m.model === 'A').uph).toBe(180);
  });
  it('no line, a closed day or a future hour: no first hour target', () => {
    expect(runHourTarget(null, 9)).toBeNull(); expect(runHourTarget({ ...L, closed: 'idle' }, 9)).toBeNull(); expect(runHourTarget(L, 20)).toBeNull();
  });
});
