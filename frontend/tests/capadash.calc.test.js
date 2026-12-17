import { describe, it, expect } from 'vitest';
import { capaPoints, capaTotals, capaByDept, capaByOwner, capaRepeats } from '../src/utils/capaDash';

// 17-12-2026: Daily CAPA dashboard — the points are the Daily CAPA rows (top 5 of a line and day) with their RCA state
const row = (hour, qty, rework = [], losses = []) => ({ hour, qty, entry: { rework, losses } });
const days = [
  { date: '2026-12-15', byLine: { 1: { rows: [row(9, 100, [{ reason: 'Drain cap leak', qty: 3 }, { reason: 'Base broken', qty: 1 }], [{ reason: 'Material short', min: 20 }])] } } },
  { date: '2026-12-16', byLine: { 1: { rows: [row(9, 100, [{ reason: 'Drain cap leak', qty: 2 }])] }, 2: { rows: [row(10, 50, [{ reason: 'Scratch', qty: 1 }])] } } },
];
const rca = {
  '2026-12-15|1|rework|Drain cap leak': { dept: 'Moulding', owner: 'Avika', targetDate: '2026-12-16', status: 'open' },
  '2026-12-15|1|rework|Base broken': { dept: 'Moulding', owner: 'Faiyaz', status: 'closed' },
};

describe('daily capa dashboard', () => {
  const { points, perDay } = capaPoints({ days, kind: 'rework', ids: ['1', '2'], rca, today: '2026-12-17' });
  it('one point per top reason of a line and day, with its RCA state', () => {
    expect(points.length).toBe(4);
    const T = capaTotals(points);
    expect(T).toMatchObject({ n: 4, pending: 2, saved: 1, closed: 1, overdue: 1, value: 7 });
    expect(T.closure).toBe(0.25);
    expect(perDay.map((d) => [d.date, d.points, d.pending, d.saved, d.closed])).toEqual([['2026-12-15', 2, 0, 1, 1], ['2026-12-16', 2, 2, 0, 0]]);
  });
  it('idle: loss minutes', () => {
    const I = capaPoints({ days, kind: 'idle', ids: ['1'], rca, today: '2026-12-17' });
    expect(I.points.map((p) => [p.reason, p.value, p.st])).toEqual([['Material short', 20, 'pending']]);
  });
  it('by department, owner and the reasons that come back', () => {
    expect(capaByDept(points)[0]).toMatchObject({ dept: 'Moulding', n: 2, closed: 1 });
    expect(capaByOwner(points)[0]).toMatchObject({ owner: 'Avika', open: 1, overdue: 1 });
    const R = capaRepeats(points);
    expect(R.length).toBe(1);
    expect(R[0]).toMatchObject({ reason: 'Drain cap leak', days: 2, value: 5, open: 2 });
  });
});
