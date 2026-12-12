import { describe, it, expect } from 'vitest';
import { tzMs } from '../src/utils/serverTime';

// 12-12-2026: a TV set to US Eastern time showed 03:56 AM at 14:26 India time, and no targets
describe('plant time zone', () => {
  const at = (offMin) => ({ getTimezoneOffset: () => offMin });
  it('a PC on India time: nothing to add', () => { expect(tzMs(at(-330))).toBe(0); });
  it('a TV on US Eastern (UTC-5): India is 10 h 30 min ahead', () => { expect(tzMs(at(300))).toBe(630 * 60000); });
  it('a PC on UTC: 5 h 30 min', () => { expect(tzMs(at(0))).toBe(330 * 60000); });
  it('a PC on Dubai (UTC+4): 1 h 30 min', () => { expect(tzMs(at(-240))).toBe(90 * 60000); });
});
