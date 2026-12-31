import { describe, it, expect } from 'vitest';
import { schedChartData } from '../src/utils/schedCharts';

describe('schedule adherence graphs', () => {
  const S = {
    hasCt: true,
    days: [
      { date: '2026-12-01', line: '1', plan: 100, made: 90, met: 80, ct: 100 },
      { date: '2026-12-01', line: '2', plan: 100, made: 110, met: 100, ct: 0 },
      { date: '2026-12-02', line: '1', plan: 50, made: 50, met: 50, ct: 50 },
    ],
    lines: [{ line: '1', qtyPct: 93.33, mixPct: 86.67, ctPct: 93.33, plan: 150, made: 140 }],
    models: [
      { date: '2026-12-01', line: '1', model: 'A', plan: 60, actual: 40, status: 'Short' },
      { date: '2026-12-02', line: '1', model: 'A', plan: 20, actual: 10, status: 'Short' },
      { date: '2026-12-01', line: '1', model: 'B', plan: 40, actual: 0, status: 'Not made' },
      { date: '2026-12-01', line: '2', model: 'C', plan: 100, actual: 110, status: 'Over' },
    ],
    extra: [{ date: '2026-12-01', line: '2', model: 'Z', actual: 5 }],
  };
  it('day by day, all lines summed; the CT % only of line-days with a CT target', () => {
    const d = schedChartData(S).days;
    expect(d.map((x) => [x.label, x.qtyPct, x.mixPct, x.ctPct])).toEqual([['01-12-2026', 100, 90, 90], ['02-12-2026', 100, 100, 100]]);
  });
  it('one line, status per line, top short models', () => {
    const c = schedChartData(S, '1');
    expect(c.days[0].qtyPct).toBe(90);
    expect(c.status.find((x) => x.line === '2')).toMatchObject({ Over: 1, 'Not in plan': 1 });
    expect(c.topShort.map((x) => [x.model, x.gap])).toEqual([['B', 40], ['A', 30]]);
  });
});
