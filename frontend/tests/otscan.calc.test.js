import { describe, it, expect } from 'vitest';
import { morningOf } from '../src/utils/otScan';

// 15-12-2026 (plant: "actual scan se data lena hai"): OT = the OT time (17:30) to the line's last scan, breaks out, × the people
describe('OT from the actual last scan', () => {
  const su = { mp: 100, start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ start: '18:30', end: '18:45' }] };
  it('last scan 19:32: OT 107 min each (17:30–19:32, tea out), normal 8 h each', () => {
    const m = morningOf(su, '17:30', 19 * 60 + 32);
    expect(Math.round(m.otHrs * 10) / 10).toBe(178.3);
    expect(m.normalHrs).toBe(800);
  });
  it('last scan 17:28 (before the OT time): no OT', () => {
    const m = morningOf(su, '17:30', 17 * 60 + 28);
    expect(m.otHrs).toBe(0);
    expect(Math.round(m.normalHrs * 10) / 10).toBe(796.7);
  });
  it('no last scan known: the shift close of the Morning entry', () => {
    expect(morningOf(su, '17:30').otHrs).toBe(100 * 3.25);
  });
});
