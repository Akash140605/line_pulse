import { describe, it, expect } from 'vitest';
import { testsOf, hvirTiming, hvirFails, hvirLive, numOf } from '../src/utils/hvirStats';

// 11-12-2026: HVIR timing, fail analysis and live screen from the API rows
const cols = ['PanelCode', 'AssyLine', 'FinalResult', 'TestDateTime', 'HVLeakageCurrent', 'HVResult'];
const ci = Object.fromEntries(cols.map((c, i) => [c, i]));
const R = (code, line, res, at, hv, hvr) => [code, line, res, at, hv, hvr];
const rows = [
  R('A', 2, 'Pass', '2026-12-11 09:00:00.000', '1.10 mA', 'Pass'),
  R('A', 2, 'Pass', '2026-12-11 09:01:30.000', '1.20 mA', 'Pass'),
  R('A', 2, 'Fail', '2026-12-11 09:02:30.000', '3.90 mA', 'Fail'),
  R('B', 2, 'Pass', '2026-12-11 09:30:30.000', '1.15 mA', 'Pass'),   // 28 min stop, model change
  R('B', 3, 'Pass', '2026-12-11 09:05:00.000', '1.00 mA', 'Pass'),
];
describe('HVIR stats', () => {
  it('readings and tests', () => {
    expect(numOf('80.2 mOhms')).toBe(80.2);
    const t = testsOf(rows, ci);
    expect(t.map((x) => x.at.slice(11, 16))).toEqual(['09:00', '09:01', '09:02', '09:05', '09:30']);
    expect(t[2].fails).toEqual(['HV']);
  });
  it('timing: gaps, stops, model times', () => {
    const T = hvirTiming(testsOf(rows, ci), 10);
    const l2 = T.lines.find((l) => l.line === '2');
    expect([l2.tests, l2.avg, l2.min, l2.max, l2.stops, l2.stopMin]).toEqual([4, 75, 60, 90, 1, 28]);
    expect(T.stops[0]).toMatchObject({ line: '2', before: 'A', after: 'B', min: 28 });
    expect(T.models[0]).toMatchObject({ model: 'A', line: '2', n: 3, avg: 75 });
  });
  it('fails by model, readings against passes', () => {
    const F = hvirFails(testsOf(rows, ci));
    expect(F.byModel[0]).toMatchObject({ model: 'A', n: 3, fail: 1 });
    expect(F.byModel[0].by.HV).toBe(1);
    const hv = F.readings.find((r) => r.k === 'HV');
    expect([hv.passMin, hv.passMax, hv.fails.length, hv.fails[0].v]).toEqual([1, 1.2, 1, 3.9]);
  });
  it('live: per line, alert after a fail in 15 min', () => {
    const now = Date.UTC(2026, 11, 11, 9, 12, 0) / 1000;
    const L = hvirLive(testsOf(rows, ci), now);
    const l2 = L.find((l) => l.line === '2');
    expect([l2.n, l2.pass, l2.fail, l2.model, l2.alert]).toEqual([4, 3, 1, 'B', true]);
    expect(L.find((l) => l.line === '3').agoMin).toBe(7);
  });
});
