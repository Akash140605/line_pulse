import { describe, it, expect } from 'vitest';
import { lineTimeRs, reworkRate, DEFAULT_REWORK_RS, rs, rsShort } from '../src/utils/lossCost';

const hpr = { rate: 65, otFrom: '18:00', otX: 2 };
const day = (date, rows, speedMin = 0, qty = 100) => ({ date, byLine: { 1: { rows, total: { speedMin, qty } } } });

describe('loss in rupees (HPR formula)', () => {
  it('rework rate: 55 unless the admin sets another (0 is a rate too)', () => {
    expect(DEFAULT_REWORK_RS).toBe(55);
    expect([reworkRate(null), reworkRate({}), reworkRate({ rework: 70 }), reworkRate({ rework: 0 }), reworkRate({ rework: 'x' })]).toEqual([55, 55, 70, 0, 55]);
  });
  it('idle time: minutes ÷ 60 × manpower of the Morning entry × ₹ 65', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30 }, { hour: 11, lossMin: 30 }])] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 40 } }, hpr);
    expect(x.idleMin).toBe(60);
    expect(x.availRs).toBe(2600);   // 1 h × 40 × 65
    expect(x.noMpMin).toBe(0);
  });
  it('overtime hours cost the HPR overtime factor', () => {
    const R = { days: [day('2026-11-02', [{ hour: 18, lossMin: 60 }])] };
    expect(lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr).availRs).toBe(1300);   // 1 h × 10 × 65 × 2
  });
  it('speed loss of the day: no overtime factor', () => {
    const R = { days: [day('2026-11-02', [], 120)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 20 } }, hpr);
    expect(x.speedMin).toBe(120); expect(x.perfRs).toBe(2600);   // 2 h × 20 × 65
  });
  it('a day without a Morning entry is costed with the line\'s average manpower of the period (estimated)', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30 }], 15), day('2026-11-03', [{ hour: 10, lossMin: 60 }])] };
    const x = lineTimeRs(R, 1, { '2026-11-03|1': { mp: 10 } }, hpr);
    expect(x.idleMin).toBe(90); expect(x.noMpMin).toBe(0); expect(x.estMin).toBe(45);
    expect(x.availRs).toBe(975);     // (0.5 h + 1 h) × 10 × 65
    expect(x.perfRs).toBe(162.5);    // 0.25 h × 10 × 65
    expect(x.days.map((d) => [d.date, d.mp, d.est])).toEqual([['2026-11-02', 10, true], ['2026-11-03', 10, false]]);
  });
  it('no Morning entry at all in the period: hours count, no ₹', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30 }], 15)] };
    const x = lineTimeRs(R, 1, {}, hpr);
    expect([x.availRs, x.perfRs, x.noMpMin, x.estMin, x.avgMp]).toEqual([0, 0, 45, 0, null]);
  });
  it('future and closed hours are left out', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30, future: true }, { hour: 11, lossMin: 30, closed: true }])] };
    expect(lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr).idleMin).toBe(0);
  });
  it('rupees the Indian way', () => {
    expect(rs(123456.4)).toBe('₹ 1,23,456');
    expect(rsShort(250000)).toBe('₹ 2.50 L');
    expect(rsShort(12500000)).toBe('₹ 1.25 Cr');
    expect(rs(null)).toBe('—');
  });
});
