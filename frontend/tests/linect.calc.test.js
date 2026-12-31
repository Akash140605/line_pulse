import { describe, it, expect } from 'vitest';
import { stdCtOf, actCtOf, oleOf } from '../src/utils/ole';
const T = (o) => oleOf({ totalMin: 660, stopMin: 0, plannedMin: 660, lossMin: 0, actualMin: 475, noStdQty: 0, rejects: 0, rework: 0, planQty: 1425, planRunMin: 475, planStdSec: 28500, planStdQty: 1425, qty: 1577, stdSec: 32200, ...o });
describe('Performance = Actual ÷ Target of the run time; Std CT from the Model master (31-12-2026)', () => {
  it('Std CT ÷ Actual CT = Performance', () => { const t = T({}); expect(actCtOf(t)).toBeCloseTo((475 * 60) / 1577, 9); expect(stdCtOf(t)).toBe(20); expect(t.P).toBeCloseTo(1577 / 1425, 9); expect(stdCtOf(t) / actCtOf(t)).toBeCloseTo(t.P, 9); });
  it('an hour with nothing made and no loss written is not cycle time', () => { const t = T({ qty: 1156, planQty: 1272, actualMin: 484, planRunMin: 424, planStdSec: 25440, planStdQty: 1272, stdSec: 23120 }); expect(stdCtOf(t)).toBe(20); expect(actCtOf(t)).toBeCloseTo(22, 1); expect(t.P).toBeCloseTo(0.909, 3); });
  it('two models: the average by target qty; no target: by the pieces made', () => { expect(stdCtOf({ planStdSec: 100 * 20 + 50 * 24, planStdQty: 150 })).toBeCloseTo(21.333, 3); expect(stdCtOf({ qty: 10, noStdQty: 0, stdSec: 200 })).toBe(20); });
  it('nothing made: none', () => { expect([stdCtOf({}), actCtOf({ qty: 0, actualMin: 5 })]).toEqual([null, null]); });
});
