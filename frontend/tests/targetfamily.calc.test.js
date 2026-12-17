import { describe, it, expect } from 'vitest';
import { setMasterRows, masterFor } from '../src/utils/targetMethods';

// 17-12-2026: a line model not written as in the master (WTT90UDXGTD) takes the cycle of its family when the family agrees
describe('master family fallback', () => {
  it('one cycle in the family: used; two cycles: no guess', () => {
    setMasterRows([{ company: 'VOLTAS', model: 'WTT90UDX/BKSSDG5GTD', cycle: 20 }, { company: 'VOLTAS', model: 'WTT90UDX/BKSSBK5GSD', cycle: 20 }, { company: 'VOLTAS', model: 'WTT80DBLG/AAA', cycle: 20 }, { company: 'VOLTAS', model: 'WTT80DBLG/BBB', cycle: 24 }]);
    expect(Number(masterFor({ model: 'WTT90UDXGTD', company: 'VOLTAS' })?.cycle)).toBe(20);
    expect(masterFor({ model: 'WTT80DBLGXYZ', company: 'VOLTAS' })).toBeNull();
  });
});
