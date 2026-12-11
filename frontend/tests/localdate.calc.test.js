import { describe, it, expect } from 'vitest';
import { shiftDate } from '../src/api';

// 11-12-2026 (plant: "kl ka data nhi aa rha"): Yesterday / Last 7 days are local days, not UTC (India is UTC+5:30)
describe('local date shift', () => {
  it('yesterday, a week, across a month and a year', () => {
    expect(shiftDate('2026-12-11', -1)).toBe('2026-12-10');
    expect(shiftDate('2026-12-11', -6)).toBe('2026-12-05');
    expect(shiftDate('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
  });
});
