import { describe, it, expect } from 'vitest';
import { roadmapStateOf, roadmapCounts, roadmapCols } from '../src/utils/roadmap';

// 11-12-2026: MES roadmap status, counts and the slide's three columns
describe('MES roadmap', () => {
  const items = [
    { id: 'a', group: '1. Production', sub: 'Target vs Actual', status: 'live', order: 1 },
    { id: 'b', group: '4. Testing & Traceability', sub: 'HVIR', status: 'wip', target: '2026-12-05', order: 2 },
    { id: 'c', group: '7. SAP / Compliance', sub: 'FG Transfer', status: 'hold', target: '2026-12-30', order: 3 },
    { id: 'd', group: '2. Line Performance', sub: 'OLE', status: 'planned', order: 4 },
  ];
  it('late = days past the target, only while not live', () => {
    expect(roadmapStateOf(items[1], '2026-12-11')).toEqual({ key: 'wip', late: 6 });
    expect(roadmapStateOf(items[2], '2026-12-11')).toEqual({ key: 'hold', late: 0 });
    expect(roadmapStateOf({ status: 'live', target: '2026-01-01' }, '2026-12-11').late).toBe(0);
  });
  it('counts', () => { expect(roadmapCounts(items, '2026-12-11')).toEqual({ total: 4, live: 1, wip: 1, planned: 1, hold: 1, not: 0, late: 1 }); });
  it('columns 1-3 · 4-5 · 6-7', () => { expect(roadmapCols(items).map((c) => c.map(([g]) => g))).toEqual([['1. Production', '2. Line Performance'], ['4. Testing & Traceability'], ['7. SAP / Compliance']]); });
});
