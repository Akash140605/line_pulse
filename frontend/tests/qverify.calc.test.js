import { describe, it, expect } from 'vitest';
import { verifyRows, verifyCounts, filterVerify, hasQuality } from '../src/utils/qVerify';

// 07-12-2026: Quality verification — the hours to check and their state
describe('Quality verification', () => {
  const entries = {
    '2026-12-07|1|9': { date: '2026-12-07', line: 1, hour: 9, rework: [{ station: 'Functional', model: '70DLIM 5', reason: 'Angle not good', dept: 'Supplier', qty: 2 }], rejects: [], updatedBy: 'ajay', updatedAt: '2026-12-07 10:05:00' },
    '2026-12-07|1|10': { date: '2026-12-07', line: 1, hour: 10, rework: [{ qty: 1 }], rejects: [{ qty: 1 }], updatedBy: 'qa1', updatedAt: '2026-12-07 11:00:00' },
    '2026-12-07|1|11': { date: '2026-12-07', line: 1, hour: 11, rework: [], rejects: [], noQ: true, noQBy: 'ajay', noQAt: '2026-12-07 12:01:00' },
    '2026-12-07|1|12': { date: '2026-12-07', line: 1, hour: 12, rework: [], rejects: [], stops: [{ min: 10 }], updatedBy: 'ajay' },
    '2026-12-07|2|9': { date: '2026-12-07', line: 2, hour: 9, rework: [{ qty: 4 }], rejects: [], updatedBy: 'ravi' },
  };
  const verify = { '2026-12-07|1|9': { status: 'ok', state: 'ok', by: 'qa1' }, '2026-12-07|1|10': { status: 'ok', state: 'changed', by: 'x' }, '2026-12-07|2|9': { status: 'wrong', state: 'wrong', note: 'qty 3', by: 'qa1' } };
  const R = verifyRows(entries, verify, { me: 'QA1' });
  it('only hours with something to verify (rows or "No defects"); line then hour', () => {
    expect(R.map((r) => r.key)).toEqual(['2026-12-07|1|9', '2026-12-07|1|10', '2026-12-07|1|11', '2026-12-07|2|9']);
    expect(hasQuality(entries['2026-12-07|1|12'])).toBe(false);
  });
  it('rejection then rework rows, each with its kind; who filled it; own entry marked', () => {
    expect(R[1].rows.map((x) => x.kind)).toEqual(['Rejection', 'Rework']);
    expect([R[0].by, R[0].own, R[1].own]).toEqual(['ajay', false, true]);
    expect([R[2].noQ, R[2].by, R[2].at]).toEqual([true, 'ajay', '2026-12-07 12:01:00']);
  });
  it('states from the server; none yet → to verify', () => {
    expect(R.map((r) => r.state)).toEqual(['ok', 'changed', 'pending', 'wrong']);
  });
  it('counts and filters', () => {
    expect(verifyCounts(R)).toEqual({ all: 4, todo: 2, ok: 1, wrong: 1, pcs: 8 });
    expect(filterVerify(R, 'todo').map((r) => r.hour)).toEqual([10, 11]);
    expect(filterVerify(R, 'wrong').map((r) => r.line)).toEqual(['2']);
  });
  it('line filter', () => { expect(verifyRows(entries, verify, { lines: ['2'] }).length).toBe(1); });
});
