import { describe, it, expect } from 'vitest';
import { msForLogin } from '../src/utils/uiSettings';
describe('Man / Station for every login (26-12-2026)', () => {
  it('every management login; not KPI only / Budget only / CCM only', () => {
    expect([undefined, [], ['daily', 'live'], ['mpstation'], ['budget', 'mpstation'], ['bdlive', 'rca']].map(msForLogin)).toEqual([true, true, true, true, true, true]);
    expect([['kpionly', 'mpstation'], ['bdlive', 'budget', 'bdentry'], ['ccm']].map(msForLogin)).toEqual([false, false, false]);
  });
});
