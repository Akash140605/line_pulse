import { describe, it, expect } from 'vitest';
import { lineCost, costOf, rs, rsShort } from '../src/utils/lossCost';

const rates = { lines: { 1: { men: 40, manHour: 100, piece: 500, rework: 50, dismantle: 300, reject: 2000 }, 2: { men: 0, manHour: 100 } } };

describe('loss in rupees', () => {
  it('rates of a line: missing or bad numbers are 0', () => {
    expect(costOf(rates, 2)).toEqual({ men: 0, manHour: 100, piece: 0, rework: 0, dismantle: 0, reject: 0 });
    expect(costOf({ lines: { 3: { men: 'x', manHour: -5 } } }, 3).men).toBe(0);
    expect(costOf(null, 1).manHour).toBe(0);
  });
  it('availability and performance: lost hours × people × ₹ per man-hour', () => {
    const x = lineCost({ line: 1, idleMin: 90, speedMin: 30, stdSec: 20, rates });
    expect(x.hourRate).toBe(4000);
    expect(x.availRs).toBe(6000);    // 1.5 h × 40 × 100
    expect(x.perfRs).toBe(2000);     // 0.5 h × 40 × 100
  });
  it('quality: passed rework, dismantle and rejects at their own rate (a dismantled piece is not counted as passed rework)', () => {
    const x = lineCost({ line: 1, rework: 10, dismantle: 4, rejects: 1, rates });
    expect(x.passed).toBe(6);
    expect([x.reworkRs, x.dismantleRs, x.rejectRs, x.qualRs]).toEqual([300, 1200, 2000, 3500]);
  });
  it('loss ₹ = the three added; pieces not made are shown beside, not added', () => {
    const x = lineCost({ line: 1, idleMin: 90, speedMin: 30, stdSec: 20, rework: 10, dismantle: 4, rejects: 1, rates });
    expect(x.lossRs).toBe(11500);
    expect(x.lostPcs).toBe(360);            // 120 min × 60 ÷ 20 s
    expect(x.notEarnedRs).toBe(180000);
  });
  it('no standard cycle: lost pieces not known; no rates: ₹ 0 and flagged', () => {
    const x = lineCost({ line: 2, idleMin: 60, speedMin: 0, stdSec: null, rework: 3, rates });
    expect(x.lostPcs).toBe(null); expect(x.notEarnedRs).toBe(null);
    expect(x.lossRs).toBe(0);
    expect([x.noTimeRate, x.noQualRate, x.noPieceRate]).toEqual([true, true, true]);
  });
  it('rupees the Indian way', () => {
    expect(rs(123456.4)).toBe('₹ 1,23,456');
    expect(rsShort(250000)).toBe('₹ 2.50 L');
    expect(rsShort(12500000)).toBe('₹ 1.25 Cr');
    expect(rsShort(999)).toBe('₹ 999');
    expect(rs(null)).toBe('—');
  });
});
