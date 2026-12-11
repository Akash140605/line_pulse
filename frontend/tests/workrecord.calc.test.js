import { describe, it, expect } from 'vitest';
import { flatten, filterRows, summary, byDay } from '../src/utils/workRecord';
import data from '../src/data/workRecord.json';

const E = [
  { id: 'a', at: '2026-12-10 10:00', rel: 'r1', items: [{ k: 'fix', a: 'HVIR', t: 'Tests not shown' }, { k: 'new', a: 'KPI', t: 'KPI page' }] },
  { id: 'b', at: '2026-12-11 09:00', rel: 'r2', items: [{ k: 'change', a: 'HVIR', t: 'Plant time' }] },
];
describe('Work record (11-12-2026)', () => {
  it('flatten, filter, summary', () => {
    const rows = flatten(E);
    expect(rows.length).toBe(3);
    expect(filterRows(rows, { kind: 'fix' }).map((r) => r.t)).toEqual(['Tests not shown']);
    expect(filterRows(rows, { area: 'HVIR' })[0].t).toBe('Plant time');
    expect(filterRows(rows, { q: 'kpi page' }).length).toBe(1);
    expect(filterRows(rows, { from: '2026-12-11' }).length).toBe(1);
    const s = summary(rows);
    expect([s.changes, s.releases, s.days, s.fix, s.new, s.change, s.first, s.last]).toEqual([3, 2, 2, 1, 1, 1, '2026-12-10', '2026-12-11']);
    expect(byDay(rows)[0][0]).toBe('2026-12-11');
  });
  it('the shipped record is well formed', () => {
    const rows = flatten(data);
    expect(rows.length).toBeGreaterThan(300);
    expect(rows.every((r) => ['fix', 'new', 'change'].includes(r.k) && r.t && /^\d{4}-\d\d-\d\d$/.test(r.day))).toBe(true);
  });
});
