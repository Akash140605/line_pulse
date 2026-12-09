import { describe, it, expect } from 'vitest';
import { scheduleTwoWays } from '../src/utils/prodBoard';

describe('schedule adherence two ways (09-12-2026)', () => {
  const lines = [{ line: 1, models: [{ mmId: 1, model: 'A-1' }, { mmId: 2, model: 'B' }], dhm: [['2026-12-08', 9, 1, 120], ['2026-12-08', 10, 2, 30], ['2026-12-09', 9, 1, 50]] }];
  const plans = { '2026-12-08': { rows: [{ line: 1, model: 'A1', plan: 100 }, { line: 1, model: 'B', plan: 50 }, { line: 2, model: 'C', plan: 10 }] } };
  const S = scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-01', end: '2026-12-09' });
  it('quantity: all made ÷ plan; model mix: each model up to its plan', () => {
    expect(S.lines[0]).toMatchObject({ line: '1', plan: 150, made: 150, met: 130 });
    expect(S.lines[0].qtyPct).toBe(100);
    expect(Math.round(S.lines[0].mixPct * 10) / 10).toBe(86.7);
    expect(S.days[0].short).toEqual([{ model: 'B', plan: 50, made: 30 }]);
  });
  it('a day made without a plan is listed, other lines left out', () => {
    expect(S.noPlanDays).toEqual([{ date: '2026-12-09', line: '1', made: 50 }]);
    expect(S.total.plan).toBe(150);
  });
});
