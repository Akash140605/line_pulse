import { describe, it, expect } from 'vitest';
import { ccmTabs, pasted } from '../src/utils/ccmTabs';
describe('CCM: tabs in the side menu, a column pasted from Excel (28-12-2026)', () => {
  it('the cost tabs only with the cost', () => { expect(ccmTabs(false).map((t) => t[0])).toEqual(['parts', '3d', '3dc', 'sum', 'saved', 'model']); expect(ccmTabs(true)).toHaveLength(8); });
  it('a pasted column: commas, units, empty and wrong cells', () => { expect(pasted('1,250\r\n30.5 g\r\n\r\nabc\r\n7\tx\r\n')).toEqual([1250, 30.5, '', '', 7]); expect(pasted('12')).toBe(null); expect(pasted('12\n')).toBe(null); expect(pasted('PP\nABS', false)).toEqual(['PP', 'ABS']); });
});
