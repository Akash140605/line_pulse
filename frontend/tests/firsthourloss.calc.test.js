import { describe, it, expect } from 'vitest';
import { oleRange } from '../src/utils/ole';
import { runHourTarget, hourLossOf } from '../src/utils/firstHour';

// 01-01-2027 (plant: "first hour production me kisi hour me loss hai to loss ke saath target qty dikhe, us par flag, click karne
// par loss reasons — usse pata chal jayega kyun achieve nahi hua"): the loss of the hour and how its target was cut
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

  it('idle time written in the hour: the target is cut for it, the reasons biggest first', () => {
    const o = hourLossOf(L('1'), 9);
    expect(o.plannedMin).toBe(60); expect(o.idleMin).toBe(22); expect(o.perfMin).toBe(0); expect(o.runMin).toBe(38);
    expect(o.fullPlan).toBe(180);                    // 60 min ÷ 20 s
    expect(o.runPlan).toBe(114);                     // 38 of the 60 min
    expect(o.runPlan).toBe(runHourTarget(L('1'), 9));   // the target the page shows
    expect(o.qty).toBe(114);
    expect(o.reasons.map((x) => [x.reason, x.dept, x.min, x.perf])).toEqual([['Tub shortage', 'Moulding Store', 15, false], ['Power cut', 'Maintenance', 7, false]]);
    expect(o.note).toBe('DG started late');
  });
  it('a model change is a performance loss: it is flagged with its reason, the target is not cut', () => {
    const o = hourLossOf(L('2'), 9);
    expect(o.idleMin).toBe(0); expect(o.perfMin).toBe(8); expect(o.runMin).toBe(60);
    expect(o.fullPlan).toBe(180); expect(o.runPlan).toBe(180);
    expect(o.reasons).toEqual([{ reason: 'Model Change', dept: 'Production', model: '', min: 8, perf: true }]);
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
