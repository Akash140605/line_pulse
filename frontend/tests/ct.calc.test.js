// 02-12-2026: a cycle time is always shown with two digits after the point (24 → 24.00), wherever it appears.
import { describe, it, expect } from 'vitest';
import { ct1, ct1Signed } from '../src/utils/ct';
import { fmtSeconds, fmtSecondsTick } from '../src/api';
import { hm } from '../src/utils/ole';

describe('cycle time and time: two digits after the point', () => {
  it('whole seconds get ".00"', () => {
    expect(ct1(24)).toBe('24.00');
    expect(ct1(20)).toBe('20.00');
    expect(ct1(20.634)).toBe('20.63');
    expect(ct1(20.635)).toBe((Math.round(20.635 * 100) / 100).toFixed(2));
    expect(ct1('30')).toBe('30.00');
    expect(ct1(-0.004)).toBe('0.00');
    expect([ct1(null), ct1(undefined), ct1(''), ct1('abc')]).toEqual(['—', '—', '—', '—']);
  });
  it('a difference keeps its sign', () => {
    expect(ct1Signed(1.244)).toBe('+1.24');
    expect(ct1Signed(-3)).toBe('−3.00');
    expect(ct1Signed(0.001)).toBe('0.00');
    expect(ct1Signed(null)).toBe('—');
  });
  it('fmtSeconds: under a minute with two decimals, longer as minutes', () => {
    expect(fmtSeconds(22.6)).toBe('22.60s');
    expect(fmtSeconds(24)).toBe('24.00s');
    expect(fmtSeconds(59.994)).toBe('59.99s');
    expect(fmtSeconds(59.997)).toBe('1m 0s');
    expect(fmtSeconds(84.3)).toBe('1m 24s');
    expect([fmtSeconds(null), fmtSeconds(NaN)]).toEqual(['—', '—']);
  });
  it('chart axis marks stay short', () => {
    expect(fmtSecondsTick(20)).toBe('20s');
    expect(fmtSecondsTick(22.5)).toBe('22.5s');
  });
  it('hours: 6.15 h, 10.45 h', () => {
    expect(hm(369)).toBe('6.15 h');
    expect(hm(627)).toBe('10.45 h');
    expect(hm(0)).toBe('0.00 h');
  });
});
