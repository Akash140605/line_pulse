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
    // 17-12-2026: an RCA written = closed (no 'saved' step)
    expect(T).toMatchObject({ n: 4, pending: 2, saved: 0, closed: 2, overdue: 0, value: 7 });
    expect(T.closure).toBe(0.5);
    expect(perDay.map((d) => [d.date, d.points, d.pending, d.closed])).toEqual([['2026-12-15', 2, 0, 2], ['2026-12-16', 2, 2, 0]]);
  });
  it('idle: loss minutes', () => {
    const I = capaPoints({ days, kind: 'idle', ids: ['1'], rca, today: '2026-12-17' });
    expect(I.points.map((p) => [p.reason, p.value, p.st])).toEqual([['Material short', 20, 'pending']]);
  });
  it('by department, owner and the reasons that come back', () => {
    expect(capaByDept(points)[0]).toMatchObject({ dept: 'Moulding', n: 2, closed: 2 });
    expect(capaByOwner(points)[0]).toMatchObject({ owner: 'Not given', open: 2 });
    const R = capaRepeats(points);
    expect(R.length).toBe(1);
    expect(R[0]).toMatchObject({ reason: 'Drain cap leak', days: 2, value: 5, open: 1 });
  });
});

describe('daily capa dashboard — RCA', () => {
  const rca2 = { '2026-12-15|1|rework|Drain cap leak': { dept: 'Moulding', cat: 'Material', whys: ['a', 'b', 'c'], rootCause: 'supplier', action: 'NCR', status: 'closed' } };
  const { points } = capaPoints({ days, kind: 'rework', ids: ['1', '2'], rca: rca2, today: '2026-12-17' });
  it('by line, 6M and how complete the RCAs are', async () => {
    const { capaByLine, capaByCat, capaRcaQuality } = await import('../src/utils/capaDash');
    expect(capaByLine(points).map((l) => [l.line, l.n, l.closed])).toEqual([['1', 3, 1], ['2', 1, 0]]);
    const C = capaByCat(points);
    expect(C.find((c) => c.cat === 'Material')).toMatchObject({ written: 1, closed: 1 });
    expect(C.reduce((a, c) => a + c.n, 0)).toBe(4);
    expect(capaRcaQuality(points)).toEqual({ n: 4, whys: 1, rootCause: 1, action: 1 });
  });
});

describe('model change of 10 min or less: no RCA', () => {
  it('no Daily CAPA point and no RCA needed; more than 10 min still needs one', async () => {
    const { needsRca } = await import('../src/utils/ole');
    const mc = [{ date: '2026-12-17', byLine: { 1: { rows: [row(9, 10, [], [{ reason: 'Model Change', min: 8 }, { reason: 'Material short', min: 5 }])] } } }];
    expect(capaPoints({ days: mc, kind: 'idle', ids: ['1'] }).points.map((p) => p.reason)).toEqual(['Material short']);
    const mc2 = [{ date: '2026-12-17', byLine: { 1: { rows: [row(9, 10, [], [{ reason: 'Model change', min: 7 }]), row(10, 10, [], [{ reason: 'Model change', min: 6 }])] } } }];
    // 25-12-2026: model change is a performance loss — on the Performance sheet, not idle time
    expect(capaPoints({ days: mc, kind: 'perf', ids: ['1'] }).points.map((p) => p.reason)).toEqual([]);
    expect(capaPoints({ days: mc2, kind: 'perf', ids: ['1'] }).points.map((p) => [p.reason, p.value])).toEqual([['Model change', 13]]);
    expect(capaPoints({ days: mc2, kind: 'idle', ids: ['1'] }).points).toEqual([]);
    expect(needsRca({ date: '2026-12-17', kind: 'loss', reason: 'Model Change', value: 10 })).toBe(false);
    expect(needsRca({ date: '2026-12-17', kind: 'loss', reason: 'Model Change', value: 11 })).toBe(true);
  });
});
