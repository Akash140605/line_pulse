// 01-12-2026: a cycle time is always shown with one digit after the point (24 → 24.0), wherever it appears.
import { describe, it, expect } from 'vitest';
import { ct1, ct1Signed } from '../src/utils/ct';
import { fmtSeconds, fmtSecondsTick } from '../src/api';

describe('cycle time: one digit after the point', () => {
  it('whole seconds get ".0"; tenths stay as they were rounded before', () => {
    expect(ct1(24)).toBe('24.0');
    expect(ct1(20)).toBe('20.0');
    expect(ct1(20.63)).toBe('20.6');
    expect(ct1(21.95)).toBe((Math.round(21.95 * 10) / 10).toFixed(1));   // same rounding as the pages used (Math.round to tenths)
    expect(ct1('30')).toBe('30.0');
    expect(ct1(-0.04)).toBe('0.0');                              // no "−0.0"
    expect(ct1(null)).toBe('—');
    expect(ct1(undefined)).toBe('—');
    expect(ct1('')).toBe('—');
    expect(ct1('abc')).toBe('—');
  });
  it('a difference keeps its sign', () => {
    expect(ct1Signed(1.24)).toBe('+1.2');
    expect(ct1Signed(-3)).toBe('−3.0');
    expect(ct1Signed(0.01)).toBe('0.0');
    expect(ct1Signed(null)).toBe('—');
  });
  it('fmtSeconds (live cards, hour drawer, analysis): under a minute with one decimal, longer as minutes', () => {
    expect(fmtSeconds(22.6)).toBe('22.6s');
    expect(fmtSeconds(24)).toBe('24.0s');
    expect(fmtSeconds(22.64)).toBe('22.6s');                     // was "23s" (rounded to the second)
    expect(fmtSeconds(59.94)).toBe('59.9s');
    expect(fmtSeconds(59.97)).toBe('1m 0s');
    expect(fmtSeconds(84.3)).toBe('1m 24s');
    expect(fmtSeconds(null)).toBe('—');
    expect(fmtSeconds(NaN)).toBe('—');
  });
  it('chart axis marks stay short', () => {
    expect(fmtSecondsTick(20)).toBe('20s');
    expect(fmtSecondsTick(22.5)).toBe('22.5s');
    expect(fmtSecondsTick(90)).toBe('1m 30s');
  });
});
