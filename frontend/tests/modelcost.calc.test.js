import { describe, it, expect } from 'vitest';
import { modelCost, lineRateOf } from '../src/utils/modelCost';

const plan = { hrs: 8, depts: [{ id: 'l1', name: 'Line-1', cols: [{ qty: 10, wage: 12000, wDiv: 30 }, { qty: 2, wage: 18000, wDiv: 30 }] }] };
describe('model cost', () => {
  it('line ₹ an hour: budget department, else manpower × rate', () => {
    // 10 × 400 + 2 × 600 = 5200 a day ÷ 8 h = 650
    expect(lineRateOf({ line: '1', plan }).rate).toBe(650);
    expect(lineRateOf({ line: '1', plan }).mp).toBe(12);
    // 21-12-2026: a line without its own department: manpower × ₹ an hour of a line person of the budget (650 ÷ 12)
    expect(lineRateOf({ line: '3', plan, mp: 40, wageHr: 65 }).rate).toBeCloseTo(40 * 650 / 12, 6);
    expect(lineRateOf({ line: '3', plan: { depts: [] }, mp: 40, wageHr: 65 }).rate).toBe(2600);   // no budget: the wage rate
    expect(lineRateOf({ line: '4', plan }).rate).toBe(0);
  });
  it('+ support departments of the line only (21-12-2026)', () => {
    const p = { hrs: 8, depts: [...plan.depts,
      { name: 'Sub Assy Line-1', cols: [{ qty: 4, wage: 12000, wDiv: 30 }] },
      { name: 'DA Store-Line-1', cols: [{ qty: 2, wage: 12000, wDiv: 30 }] },
      { name: 'DA QA Line-2', cols: [{ qty: 9, wage: 12000, wDiv: 30 }] },
      { name: 'Line-10', cols: [{ qty: 9, wage: 12000, wDiv: 30 }] }] };
    expect(lineRateOf({ line: '1', plan: p }).rate).toBe(650);
    const S = lineRateOf({ line: '1', plan: p, withSupport: true });
    expect(S.support).toBe(300);   // 6 × 400 ÷ 8
    expect(S.rate).toBe(950);
    expect(S.supNames).toEqual(['Sub Assy Line-1', 'DA Store-Line-1']);
  });
  it('std and actual ₹ a unit, plan vs actual, line idle', () => {
    const C = modelCost({
      lines: { 1: { rate: 3600, paidH: 2 } },
      plans: [{ line: '1', model: 'A', plan: 100 }, { line: '1', model: 'B', plan: 50 }],
      perf: [{ line: '1', model: 'A', qty: 80, act: 30, std: 25 }, { line: '1', model: 'C', qty: 10, act: 36 }],
      cycleOf: (x) => (x.model === 'B' ? 40 : null),
    });
    const A = C.rows.find((r) => r.model === 'A');
    expect(A.stdU).toBe(25); expect(A.actU).toBe(30);           // 3600 ₹/h × s ÷ 3600
    expect(A.planCost).toBe(2500); expect(A.stdMade).toBe(2000); expect(A.actCost).toBe(2400); expect(A.variance).toBe(400);
    const B = C.rows.find((r) => r.model === 'B');
    expect(B.qty).toBe(0); expect(B.planCost).toBe(2000); expect(B.variance).toBe(null);
    const Cm = C.rows.find((r) => r.model === 'C');
    expect(Cm.variance).toBe(null); expect(Cm.actCost).toBe(360);
    expect(C.total.variance).toBe(400);
    const L = C.lines[0];
    expect(L.lineCost).toBe(7200); expect(L.onModels).toBe(2760); expect(L.idleCost).toBe(4440); expect(L.fullU).toBe(80);
  });
});
