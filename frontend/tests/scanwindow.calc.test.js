import { describe, it, expect } from 'vitest';
import { oleDayLines, setOleConfig, OLE_CFG_DEFAULT } from '../src/utils/ole';

// 10-12-2026 (plant: "Availability mein planned time = scan difference − lunch − 15 min break")
const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ start: '18:30', end: '18:45' }] };
const line = (rows) => ({ line: 1, ok: true, models: [{ mmId: 1, model: 'A' }], dhm: rows });
const day = (rows, cfg = {}) => {
  setOleConfig({ ...OLE_CFG_DEFAULT, ...cfg });
  const L = oleDayLines({ lines: [line(rows)], settings: { 1: { shift, targets: { 1: { cycle: 20 } } } }, date: '2026-12-08', ids: ['1'] })['1'];
  setOleConfig(OLE_CFG_DEFAULT);
  return L;
};
// first scan 09:20:00, last scan 19:40:30 → 09:20–19:41 = 621 min − lunch 30 − tea 15 = 576 min
const rows = [['2026-12-08', 9, 1, 100, 0, 0, 9 * 3600 + 20 * 60, 9 * 3600 + 59 * 60], ['2026-12-08', 13, 1, 50, 0, 0, 13 * 3600 + 40 * 60, 13 * 3600 + 59 * 60], ['2026-12-08', 19, 1, 60, 0, 0, 19 * 3600, 19 * 3600 + 40 * 60 + 30]];
describe('Availability: planned time = first scan → last scan, lunch and tea break out', () => {
  it('runs from the shift open (Morning entry) to the last scan to the minute — 16-12-2026: the minutes before the first scan are run time of the first model', () => {
    // 09:00–19:41 = 641 − lunch 30 − tea 15 = 596
    expect(day(rows).total.plannedMin).toBe(596);
  });
  it('the shift start and the whole last hour with the older options', () => {
    // 09:00–20:00 = 660 − 45 = 615
    expect(day(rows, { aStart: 'shiftStart', aEnd: 'shiftEnd' }).total.plannedMin).toBe(12 * 60 - 45);
  });
  it('an older answer without the scan times keeps the hour rule', () => {
    const old = rows.map((r) => r.slice(0, 6));
    expect(day(old).total.plannedMin).toBe(11 * 60 - 45);
  });
});
describe('before 09:00 (10-12-2026)', () => {
  it('the pieces of an hour before the shift start add no planned time', () => {
    const early = [['2026-12-08', 8, 1, 40, 0, 0, 8 * 3600 + 40 * 60, 8 * 3600 + 59 * 60], ...rows.slice(1)];
    const L = day(early);
    // planned starts at 09:00 (shift start): 09:00–19:41 = 641 − 45 = 596; the 08–09 hour adds nothing
    expect(L.total.plannedMin).toBe(596);
    expect(L.rows.find((r) => r.hour === 8).plannedMin).toBe(0);
    expect(L.total.qty).toBe(150);
  });
});
import { kpiAgg } from '../src/utils/kpiDash';
import { lineVals } from '../src/utils/kpiReport';
describe('UPH actual over first scan → last scan (10-12-2026)', () => {
  it('KPI dashboard and KPI report: pieces ÷ spanH; the target stays plan ÷ plan hours', () => {
    const x = { qty: 960, qtyIn: 960, plan: 1000, hours: 10, spanH: 9.6, mp: 100 };
    const a = kpiAgg([x]);
    expect(a.uphT).toBe(100); expect(a.uphA).toBe(100); expect(a.upphA).toBeCloseTo(1, 5);
    expect(lineVals(x).uphA).toBe(100);
    expect(lineVals({ ...x, spanH: 0 }).uphA).toBe(96);   // no scan times: the plan hours, as before
  });
});
