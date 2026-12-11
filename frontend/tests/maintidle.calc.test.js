import { describe, it, expect } from 'vitest';
import { maintIdleRows } from '../src/utils/factorDash';

// 11-12-2026: the lines' stops written against Maintenance, line-wise
describe('maintenance stops of the lines', () => {
  const R = { days: [{ date: '2026-12-11', byLine: {
    1: { rows: [{ hour: 9, e: { stops: [{ reason: 'Gun not working', dept: 'Maint', min: 4 }, { reason: 'Glass shortage', dept: 'Kitting Store', min: 10 }], losses: [] } }] },
    2: { rows: [{ hour: 10, e: { stops: [{ reason: 'Conveyor breakdown', dept: 'Maintenance', min: 15, model: 'X1' }], losses: [] } }, { hour: 11, future: true, e: { stops: [{ reason: 'z', dept: 'Maint', min: 5 }], losses: [] } }] },
  } }] };
  it('only Maintenance, newest hour first, future hours left out', () => {
    const r = maintIdleRows(R, [1, 2]);
    expect(r.map((x) => [x.line, x.hour, x.reason, x.min])).toEqual([['2', 10, 'Conveyor breakdown', 15], ['1', 9, 'Gun not working', 4]]);
    expect(r.map((x) => x.key)).toEqual(['2026-12-11|2|10|Conveyor breakdown|0', '2026-12-11|1|9|Gun not working|0']);
  });
});
