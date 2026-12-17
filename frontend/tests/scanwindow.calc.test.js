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
    // 17-12-2026: a day that is over closes at its last scan, also with "Day ends at: Shift close" — 09:00–19:41 = 641 − 45
    expect(day(rows, { aStart: 'shiftStart', aEnd: 'shiftEnd' }).total.plannedMin).toBe(596);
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

// 17-12-2026 (plant: "kal se pehle wale morning entry last scan ke barabar hi kar do shift close"): a day that is over closes at its last scan
describe('closed day: shift close = last scan', () => {
  it('earlier and later than the Morning entry close; no scan: as it is', async () => {
    const { closeAtLastScan } = await import('../src/utils/shift');
    const sh = { start: '09:00', end: '18:00', lunchStart: '13:00', lunchEnd: '13:30' };
    expect(closeAtLastScan(sh, 20 * 60 + 15).end).toBe('20:15');
    expect(closeAtLastScan(sh, 17 * 60 + 5).end).toBe('17:05');
    expect(closeAtLastScan(sh, null)).toBe(sh);
    expect(closeAtLastScan(sh, 8 * 60)).toBe(sh);
  });
});

describe('closed day: hours after the Morning entry close up to the last scan are worked time with a target', () => {
  // Morning entry 09:00–18:00 (lunch 13:00–13:30); the line ran on to 20:15
  const setups = { '2026-12-08|1': { start: '09:00', end: '18:00', lunchStart: '13:00', lunchEnd: '13:30' } };
  const late = [['2026-12-08', 9, 1, 100, 0, 0, 9 * 3600, 9 * 3600 + 59 * 60], ['2026-12-08', 19, 1, 150, 0, 0, 19 * 3600, 19 * 3600 + 59 * 60], ['2026-12-08', 20, 1, 40, 0, 0, 20 * 3600, 20 * 3600 + 14 * 60 + 30]];
  const run = (rws, nowMin = null) => oleDayLines({ lines: [line(rws)], settings: { 1: { shift, targets: { 1: { cycle: 20 } } } }, setups, date: '2026-12-08', ids: ['1'], nowMin })['1'];
  it('a day that is over: planned 09:00 → 20:15 (lunch out), 19 and 20 o\'clock have a target', () => {
    const L = run(late);
    expect(L.shiftUsed.end).toBe('20:15');
    expect(L.total.plannedMin).toBe(11 * 60 + 15 - 30);
    expect(L.rows.find((r) => r.hour === 19).planQty).toBeGreaterThan(0);
    expect(L.rows.find((r) => r.hour === 20).plannedMin).toBe(15);
    expect(L.total.qty).toBe(290);
  });
  it('a line that stopped at 17:04: closes then (17–18 hour: 5 min)', () => {
    const early = [late[0], ['2026-12-08', 17, 1, 10, 0, 0, 17 * 3600, 17 * 3600 + 4 * 60]];
    const L = run(early);
    expect(L.shiftUsed.end).toBe('17:05');
    expect(L.total.plannedMin).toBe(8 * 60 + 5 - 30);
  });
  it('today (nowMin given): the Morning entry close stays', () => {
    expect(run(late, 20 * 60 + 20).shiftUsed.end).toBe('18:00');
  });
});

// 17-12-2026 (plant: "plan target qty mein run time se jo qty aa rahi hai woh dikhao"): an hour before 09:00 inside the shift
describe('shift opened before 09:00: that hour is run time with its target', () => {
  const run = (open) => oleDayLines({ lines: [line([['2026-12-08', 8, 1, 90, 0, 0, 8 * 3600 + 30 * 60, 8 * 3600 + 59 * 60], ['2026-12-08', 9, 1, 180, 0, 0, 9 * 3600, 9 * 3600 + 59 * 60 + 50]])], settings: { 1: { shift, targets: { 1: { cycle: 20 } } } }, setups: { '2026-12-08|1': { start: open, end: '10:00' } }, date: '2026-12-08', ids: ['1'] })['1'];
  it('08:30 open: 08:30–09:00 has a target (90 at 20 s) and no extra qty', () => {
    const L = run('08:30');
    const h8 = L.rows.find((r) => r.hour === 8);
    expect(Math.round(h8.planQty)).toBe(90);
    expect(L.total.freeQty || 0).toBe(0);
    expect(Math.round(L.total.planQty)).toBe(270);
  });
  it('09:00 open: the 08 o\'clock pieces stay extra (no target)', () => {
    const L = run('09:00');
    expect(L.rows.find((r) => r.hour === 8).planQty || 0).toBe(0);
    expect(L.total.freeQty).toBe(90);
  });
});

import { fx as fx100 } from '../src/utils/ole.js';
describe('percent never shows 100 below 1', () => {
  it('1 defect of 50,476 → 99.99 %, not 100.00 %', () => {
    expect(fx100(1 - 1 / 50476, 2)).toBe('99.99');
    expect(fx100(1, 2)).toBe('100.00');
    expect(fx100(0.9976, 2)).toBe('99.76');
    expect(fx100(0.99996, 1)).toBe('99.9');
  });
});
