import { describe, it, expect } from 'vitest';
import { stdCtOf, actCtOf } from '../src/utils/ole';
describe('Std CT and Actual CT of a line (31-12-2026)', () => {
  it('Std ÷ Actual = qty ÷ plan, too few models in', () => { const t = { qty: 1577, planQty: 1425, actualMin: 483, stdSec: 32200, noStdQty: 0 }; expect(actCtOf(t)).toBeCloseTo((483 * 60) / 1577, 6); expect(stdCtOf(t) / actCtOf(t)).toBeCloseTo(1577 / 1425, 9); });
  it('an hour with nothing made and no plan is not cycle time', () => { const t = { qty: 1156, planQty: 1272, actualMin: 484, planRunMin: 424, stdSec: 23120, noStdQty: 0 }; expect(stdCtOf(t)).toBeCloseTo(20, 1); expect(actCtOf(t)).toBeCloseTo(22, 1); });
  it('no plan: the std of the pieces; nothing made: none', () => { expect(stdCtOf({ qty: 10, noStdQty: 0, stdSec: 200, actualMin: 5, planQty: 0 })).toBe(20); expect([stdCtOf({}), actCtOf({ qty: 0, actualMin: 5 })]).toEqual([null, null]); });
});
