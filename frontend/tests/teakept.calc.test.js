import { describe, it, expect } from 'vitest';
import { teaKept } from '../src/utils/shift';
const t = (a, b, s = '09:00', e = '17:30') => teaKept([{ name: 'Tea break', start: a, end: b }], s, e).length;
describe('the tea break of the Morning entry (26-12-2026)', () => {
  it('none: empty, of no length, wholly after the close or before the open', () => { expect([t('', ''), t('16:30', '16:30'), t('18:30', '18:45'), t('08:00', '08:15'), t('17:30', '17:45')]).toEqual([0, 0, 0, 0, 0]); });
  it('kept: inside, or half inside / half written (the page asks)', () => { expect([t('16:30', '16:45'), t('17:20', '17:40'), t('16:30', ''), t('16:45', '16:30')]).toEqual([1, 1, 1, 1]); });
});
