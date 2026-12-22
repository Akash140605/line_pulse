import { describe, it, expect } from 'vitest';
import { topOf } from '../src/utils/capaTop';

// 22-12-2026 (plant: "Performance loss ka bhi daily capa bna do"): a loss row of type perf is its own Daily CAPA, not idle time
const rows = [
  { hour: 9, entry: { losses: [{ type: 'perf', model: 'A', reason: 'Slow cycle time (below std)', min: 12, dept: 'Prod' }, { model: 'A', reason: 'Material shortage', min: 20, dept: 'Stores / SCM' }], stops: [{ reason: 'Conveyor stop', min: 5 }] } },
  { hour: 10, entry: { losses: [{ type: 'perf', model: 'B', reason: 'Slow cycle time (below std)', min: 8 }, { type: 'perf', model: 'B', reason: 'New / untrained operator', min: 6, dept: 'HR' }] } },
];
describe('Daily CAPA — performance loss', () => {
  it('perf: only the performance-loss rows, biggest first, hours and models kept', () => {
    const t = topOf(rows, 'perf', 0);
    expect(t.map((x) => [x.kind, x.reason, x.value])).toEqual([['perf', 'Slow cycle time (below std)', 20], ['perf', 'New / untrained operator', 6]]);
    expect([...t[0].hours.entries()]).toEqual([[9, 12], [10, 8]]);
    expect([...t[0].models.keys()]).toEqual(['A', 'B']);
  });
  it('idle time leaves the performance loss out', () => {
    expect(topOf(rows, 'idle', 0).map((x) => [x.kind, x.reason, x.value])).toEqual([['loss', 'Material shortage', 20], ['stop', 'Conveyor stop', 5]]);
  });
});
