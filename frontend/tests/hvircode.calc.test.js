import { describe, it, expect } from 'vitest';
import { parseHvirCode, hvirCodeOf } from '../src/utils/hvirCode';

// 10-12-2026 (plant: "model ke aage date or sr no. append kr den … admin se option ki previous setting bhi kr payen")
describe('HVIR panel code', () => {
  it('reads MODEL-LINE-DDMMYY-SERIAL', () => {
    const p = parseHvirCode('MWMSA140GDXKG-2-101226-0001');
    expect(p).toMatchObject({ model: 'MWMSA140GDXKG', line: '2', date: '10-12-2026', serial: '0001', ok: true });
  });
  it('an old code is the model only', () => {
    expect(parseHvirCode(' MWMSA140GDXKG ')).toMatchObject({ model: 'MWMSA140GDXKG', ok: false, serial: '' });
    expect(parseHvirCode('ABC-2-991326-0001').ok).toBe(false);
  });
  it('a model with a slash', () => { expect(parseHvirCode('WTT90UDX/BKGR4KGTD-3-010127-12').model).toBe('WTT90UDX/BKGR4KGTD'); });
  it('the example code goes round', () => {
    expect(hvirCodeOf('MWMSA140GDXKG', '2', '2026-12-10', 1)).toBe('MWMSA140GDXKG-2-101226-0001');
    expect(parseHvirCode(hvirCodeOf('X', '1', '2026-01-05', 37)).date).toBe('05-01-2026');
  });
});
