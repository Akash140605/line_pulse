import { describe, it, expect } from 'vitest';
import { weeksOf, mondayOf, periodLabel, monthlyCapa } from '../src/utils/monthlyCapa';

describe('monthly CAPA › weeks and customer (15-12-2026)', () => {
  it('Monday-to-Sunday weeks clipped to the period', () => {
    const w = weeksOf('2026-12-01', '2026-12-15');
    expect(w.length).toBe(3); expect(w[0].key).toBe('2026-11-30'); expect(w[0].from).toBe('2026-12-01'); expect(w[2].to).toBe('2026-12-15');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); expect(periodLabel(w)).toContain('weekly');
  });
  it('one customer: its defects and its models’ production only', () => {
    const lines = [{ line: '1', models: [{ mmId: 1, model: 'A', company: 'LG' }, { mmId: 2, model: 'B', company: 'VOLTAS' }], dhm: [['2026-12-01', 9, 1, 100], ['2026-12-01', 9, 2, 50]] }];
    const sheet = [{ date: '2026-12-01', line: '1', brand: 'LG', cat: 'Process', defect: 'X', total: 4 }, { date: '2026-12-01', line: '1', brand: 'VOLTAS', cat: 'Process', defect: 'Y', total: 9 }];
    const M = monthlyCapa({ ids: ['1'], sheet, from: '2026-12-01', to: '2026-12-15', unit: 'week', customer: 'LG', lines, cats: ['Process'] });
    expect(M.defects.total).toBe(4); expect(M.rty.prod).toBe(100); expect(M.period).toContain('LG'); expect(M.months.length).toBe(3);
  });
});
