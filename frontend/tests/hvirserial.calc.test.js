import { describe, it, expect } from 'vitest';
import { hvirSerialOf } from '../src/utils/hvirCode';

// 11-12-2026 (plant: "serial nhi aaya"): the tester writes the model only → the page numbers the tests (auto)
describe('HVIR serial', () => {
  it('the code own serial wins', () => {
    const p = hvirSerialOf('MWMSA140GDXKG-2-111226-0007', '2', '2026-12-11 09:42:43', 3);
    expect([p.model, p.serial, p.date, p.auto]).toEqual(['MWMSA140GDXKG', '0007', '11-12-2026', false]);
  });
  it('model-only code: auto serial of the line and day', () => {
    const p = hvirSerialOf('1200984', 2, '2026-12-11 09:42:43', 3);
    expect([p.model, p.serial, p.date, p.line, p.auto, p.full]).toEqual(['1200984', '0003', '11-12-2026', '2', true, '1200984-2-111226-0003']);
  });
  it('no number from the API: no serial', () => {
    expect(hvirSerialOf('1200984', 2, '2026-12-11 09:42:43', null).auto).toBe(false);
    expect(hvirSerialOf('1200984', 2, '', 4).serial).toBe('');
  });
});
