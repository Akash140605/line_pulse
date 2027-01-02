import { describe, it, expect } from 'vitest';
import { oleRange } from '../src/utils/ole';
import { runHourTarget, fullHourTarget, hourLossOf } from '../src/utils/firstHour';

// 01-01-2027 (plant: "first hour production me kisi hour me loss hai to loss ke saath target qty dikhe, us par flag, click karne
// par loss reasons — usse pata chal jayega kyun achieve nahi hua"): the loss of the hour beside its target
// 02-01-2027 (plant: "is page pr target pure ghante ka aaye, loss bhi dikhe"): the page's target is the target of the FULL hour
describe('first hour production: the loss of the hour and its target', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [['18:30', '18:45']] };
  const D = '2026-12-17';
  const mk = (line, dhm) => ({ line, ok: true, name: `Line ${line}`, models: [{ mmId: 11, model: 'A' }], dhm });
  const lines = [
    mk('1', [[D, 8, 11, 12], [D, 9, 11, 114], [D, 10, 11, 170]]),   // 22 min of idle written in 09–10
    mk('2', [[D, 9, 11, 160], [D, 10, 11, 170]]),                   // a model change of 8 min in 09–10
    mk('3', [[D, 9, 11, 175], [D, 10, 11, 170]]),                   // nothing written
    mk('4', [[D, 8, 11, 9], [D, 9, 11, 150], [D, 10, 11, 170]]),    // a loss written in the hour before 09:00
  ];
  const settings = Object.fromEntries(['1', '2', '3', '4'].map((l) => [l, { targets: { 11: { cycle: 20 } }, shift }]));
  const entries = {
    [`${D}|1|9`]: { losses: [{ min: 15, reason: 'Tub shortage', dept: 'Moulding Store' }, { min: 7, reason: 'Power cut', dept: 'Maintenance' }], note: 'DG started late' },
    [`${D}|2|9`]: { losses: [{ min: 8, reason: 'Model Change', dept: 'Production' }] },
    [`${D}|4|8`]: { losses: [{ min: 10, reason: 'Late start', dept: 'Production' }] },
  };
  const R = oleRange({ lines, settings, entries, start: D, end: D, today: '2026-12-26', ids: ['1', '2', '3', '4'] });
  const L = (l) => R.days[0].byLine[l];

  it('idle time written in the hour: the target stays the full hour, the idle time is worth 66 of it, the reasons biggest first', () => {
    const o = hourLossOf(L('1'), 9);
    expect(o.plannedMin).toBe(60); expect(o.idleMin).toBe(22); expect(o.perfMin).toBe(0); expect(o.runMin).toBe(38);
    expect(o.fullPlan).toBe(180);                    // 60 min ÷ 20 s
    expect(o.fullPlan).toBe(fullHourTarget(L('1'), 9));   // the target the page shows: the idle minutes are NOT taken out
    expect(o.runPlan).toBe(114);                     // 38 of the 60 min — the target of Plant Efficiency / HPR for the hour
    expect(o.runPlan).toBe(runHourTarget(L('1'), 9));
    expect(o.idleQty).toBe(66); expect(o.perfQty).toBe(0);   // 180 − 114: what the 22 min are worth
    expect(o.qty).toBe(114);                         // 66 short of 180 — all of it the idle time
    expect(o.reasons.map((x) => [x.reason, x.dept, x.min, x.perf])).toEqual([['Tub shortage', 'Moulding Store', 15, false], ['Power cut', 'Maintenance', 7, false]]);
    expect(o.note).toBe('DG started late');
  });
  it('a model change is a performance loss: flagged with its reason, its 8 min are worth 24 of the target', () => {
    const o = hourLossOf(L('2'), 9);
    expect(o.idleMin).toBe(0); expect(o.perfMin).toBe(8); expect(o.runMin).toBe(60);
    expect(o.fullPlan).toBe(180); expect(o.runPlan).toBe(180); expect(fullHourTarget(L('2'), 9)).toBe(180);
    expect(o.idleQty).toBe(0); expect(o.perfQty).toBe(24);
    expect(o.reasons).toEqual([{ reason: 'Model Change', dept: 'Production', model: '', min: 8, perf: true }]);
  });
  it('the full-hour target where nothing is written is the run-time target (no idle to take out)', () => {
    expect(fullHourTarget(L('3'), 9)).toBe(180); expect(runHourTarget(L('3'), 9)).toBe(180);
    expect(fullHourTarget(L('1'), 8)).toBeNull();        // before the shift: no target
    expect(fullHourTarget(null, 9)).toBeNull(); expect(fullHourTarget({ ...L('3'), closed: 'idle' }, 9)).toBeNull(); expect(fullHourTarget(L('3'), 20)).toBeNull();
  });
  it('a first hour lost whole (idle written, nothing made): the target of the full hour at the day\'s average Std CT', () => {
    const ln = mk('1', [[D, 10, 11, 170], [D, 11, 11, 175]]);
    const R2 = oleRange({ lines: [ln], settings, entries: { [`${D}|1|9`]: { losses: [{ min: 60, reason: 'Power cut', dept: 'Maintenance' }] } }, start: D, end: D, today: '2026-12-26', ids: ['1'] });
    const L2 = R2.days[0].byLine['1'];
    expect(runHourTarget(L2, 9)).toBeNull();             // Plant Efficiency: an hour that made nothing has no target
    expect(fullHourTarget(L2, 9)).toBe(180);             // this page: 60 min ÷ 20 s
    const o = hourLossOf(L2, 9);
    expect(o.idleMin).toBe(60); expect(o.fullPlan).toBe(180); expect(o.qty).toBe(0); expect(o.idleQty).toBe(180);
    // the line started late and nothing is written: no target, no flag
    const R3 = oleRange({ lines: [ln], settings, entries: {}, start: D, end: D, today: '2026-12-26', ids: ['1'] });
    expect(fullHourTarget(R3.days[0].byLine['1'], 9)).toBeNull(); expect(hourLossOf(R3.days[0].byLine['1'], 9)).toBeNull();
  });
  it('the hour running now: the target of its minutes so far', () => {
    const ln = mk('1', [[D, 9, 11, 50, 1000, 50, 32400, 33590]]);
    const R4 = oleRange({ lines: [ln], settings, entries: {}, start: D, end: D, today: D, nowMin: 9 * 60 + 20, ids: ['1'] });
    expect(fullHourTarget(R4.days[0].byLine['1'], 9)).toBe(60);   // 20 min ÷ 20 s
  });
  it('nothing written: no flag', () => {
    expect(hourLossOf(L('3'), 9)).toBeNull();
    expect(hourLossOf(L('1'), 10)).toBeNull();
    expect(hourLossOf(null, 9)).toBeNull();
    expect(hourLossOf(L('3'), 20)).toBeNull();       // an hour not started
  });
  it('a loss written before 09:00 (no target there): the reason is still shown', () => {
    const o = hourLossOf(L('4'), 8);
    expect(o.reasons.map((x) => [x.reason, x.min])).toEqual([['Late start', 10]]);
    expect(o.fullPlan).toBe(0); expect(o.runPlan).toBe(0); expect(o.qty).toBe(9);
    expect(hourLossOf(L('4'), 9)).toBeNull();
  });
});
