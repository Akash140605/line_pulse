import { describe, it, expect } from 'vitest';
import { msForLogin, normalizeUi, withMs, mgmtPages } from '../src/utils/uiSettings';
describe('Man / Station only for the logins it is given to (28-12-2026)', () => {
  it('own page list with the page, or the right on the Management view', () => {
    expect([[undefined, []], [[], undefined], [['daily', 'live'], ['mpstation']], [['kpionly', 'mpstation'], []], [['ccm'], []]].map((a) => msForLogin(...a))).toEqual([false, false, false, false, false]);
    expect([[[], ['mpstation']], [['mpstation'], []], [['budget', 'mpstation'], []]].map((a) => msForLogin(...a))).toEqual([true, true, true]);
    const has = (ids) => mgmtPages(withMs(normalizeUi({}), ids)).some((p) => p.id === 'mpstation'); expect([has([]), has(['mpstation'])]).toEqual([false, true]);
  });
});
