import { describe, it, expect } from 'vitest';
import { hourlyPlanOf, HOURLY_MIN_QTY } from '../src/utils/ole';

// 14-12-2026: Plant Efficiency's Plan Target Qty counted as the Target row of Hourly Analysis (checked on the plant's
// 7–12 Dec data: 24 of 24 line-days equal)
const SH = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ name: 'Tea', start: '18:30', end: '18:45' }] };
const row = (hour, models) => ({ hour, qty: models.reduce((a, m) => a + m.quantity, 0), models });
describe('hourly plan (as Hourly Analysis)', () => {
  it('working minutes × share with a target ÷ the mix cycle; lunch / tea out; < 10 pcs and off-shift hours have none', () => {
    const T = { 1: { cycle: 20 }, 2: { cycle: 30 } };
    const p = hourlyPlanOf([
      row(8, [{ mmId: 1, quantity: 40 }]),                                   // before the shift
      row(10, [{ mmId: 1, quantity: 150 }]),                                 // 3600 ÷ 20
      row(13, [{ mmId: 1, quantity: 80 }]),                                  // 30 min (lunch)
      row(14, [{ mmId: 1, quantity: 100 }, { mmId: 3, quantity: 50 }]),      // 2/3 of the pieces have a target: 3600 × ⅔ ÷ 20
      row(18, [{ mmId: 2, quantity: 90 }]),                                  // 45 min ÷ 30 s
      row(19, [{ mmId: 1, quantity: HOURLY_MIN_QTY - 1 }]),                  // too few pieces
    ], T, SH);
    expect(p).toEqual({ 10: 180, 13: 90, 14: 120, 18: 90 });
  });
  it('today: the running hour up to now, a later hour none', () => {
    const p = hourlyPlanOf([row(10, [{ mmId: 1, quantity: 50 }]), row(11, [{ mmId: 1, quantity: 20 }])], { 1: { cycle: 20 } }, SH, 10 * 60 + 30);
    expect(p).toEqual({ 10: 90 });
  });
});
