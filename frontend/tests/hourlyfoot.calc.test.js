import { describe, it, expect } from 'vitest';
import { oleRange, fx } from '../src/utils/ole';

// 01-01-2027 (check of every calculation): what the bottom rows of the Hourly analysis (components/HourlyMatrix with the hours of
// Plant Efficiency) stand on. Total qty = every piece of the day, Target = the run-time targets of the hours that made pieces,
// Achieved = Total qty ÷ Target — so the three are the Actual Qty, Target Qty and Performance of Plant Efficiency.
describe('Hourly analysis footer = Plant Efficiency', () => {
  const shift = { start: '09:00', end: '19:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };
  const D = '2026-12-28';
  const H = (h, q, a = h * 3600, b = h * 3600 + 3599) => [D, h, 11, q, q * 20, q, a, b];
  // 25 pieces before the shift (08:30–09:00), 5 pieces in an hour with 40 min of idle written, 8 pieces after the Shift close (to 19:05)
  const line = { line: '1', ok: true, name: 'Line 1', models: [{ mmId: 11, model: 'A' }],
    dhm: [H(8, 25, 8 * 3600 + 1800, 8 * 3600 + 3599), H(9, 170), H(10, 170), H(11, 5), H(12, 170), H(13, 90), H(14, 170), H(15, 170), H(16, 170), H(17, 170), H(18, 170), H(19, 8, 19 * 3600, 19 * 3600 + 290)] };
  const R = oleRange({ lines: [line], settings: { 1: { targets: { 11: { cycle: 20 } }, shift } }, entries: { [`${D}|1|11`]: { losses: [{ min: 40, reason: 'Power cut' }] } }, start: D, end: D, today: '2026-12-30', ids: ['1'] });
  const L = R.days[0].byLine['1'], T = L.total;
  // the footer's own sums, as HourlyMatrix works them out from the rows
  const totalQty = L.rows.reduce((a, r) => a + (r.qty || 0), 0);
  const target = L.rows.reduce((a, r) => a + (r.shiftPlanQty > 0 && r.qty > 0 ? Math.round(r.planQty) : 0), 0);

  it('Total qty is every piece — the pieces before 09:00 and the hour under 10 pieces too', () => {
    expect(totalQty).toBe(1488);
    expect(totalQty).toBe(T.qty);
  });
  it('Target is the sum of the hours\' run-time targets; the hour after the Shift close has one on a finished day', () => {
    const late = L.rows.find((r) => r.hour === 19);
    expect(late.plannedMin).toBe(5); expect(late.shiftPlanQty).toBe(15);      // 19:00 → last scan 19:04:50
    expect(L.rows.find((r) => r.hour === 11).planQty).toBe(60);               // 180 × 20 min run ÷ 60 min planned
    expect(L.rows.find((r) => r.hour === 8).shiftPlanQty).toBe(0);            // before the shift: pieces, no target
    expect(target).toBe(1605);
    expect(target).toBe(T.planQty);
  });
  it('Achieved is the Performance, to one decimal', () => {
    expect(`${fx(totalQty / target, 1)}%`).toBe(`${fx(T.P, 1)}%`);
    expect(`${fx(totalQty / target, 1)}%`).toBe('92.7%');
  });
});
