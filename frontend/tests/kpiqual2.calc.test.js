import { describe, it, expect } from 'vitest';
import { buildKpiContext, computeKpis, skillMxOf } from '../src/utils/kpiCalc';
import { matrixSummary } from '../src/utils/skillMatrix';

// 15-12-2026 (plant): Dismantle in place of rejection; rework = passed + dismantled; RCA from the Daily CAPA keys; skill matrix
describe('quality KPIs from the entries', () => {
  const R = { total: { qty: 1000, rejects: 2, rework: 30 }, days: [] };
  const ent = {
    entries: { '2026-12-01|1|9': { rework: [{ reason: 'Scratch', qty: 20, dismantle: 3 }, { reason: 'Dent', qty: 10 }], rejects: [{ reason: 'Old', qty: 2 }] } },
    rca: { '2026-12-01|1|rework|Scratch': { status: 'closed', cause: 'x' }, '2026-12-01|1|rework|Dent': { status: 'submitted' }, '2026-12-01|2|rework|Dent': { status: 'closed' } },
  };
  const X = buildKpiContext({ R, lines: [], ent, ids: ['1'], start: '2026-12-01', end: '2026-12-01', recs: {}, setup: { masters: {} }, plans: {}, reworkRs: 55,
    skillMx: skillMxOf({ matrices: { q: { name: 'Quality', skills: [{ k: 'a' }], emps: [{ id: 'e', name: 'A', req: { a: 4 }, pres: { a: 3 } }] } } }, matrixSummary) });
  const K = computeKpis(X);
  it('dismantle % = dismantled of the rework rows + old rejections', () => {
    expect(K.rejpct.value).toBeCloseTo(0.5);
    expect(K.rejpct.detail).toBe('5 dismantled of 1,000');
    expect([K.rwkpct.passed, K.rwkpct.dismantled]).toEqual([27, 3]);
  });
  it('RCA: Daily CAPA records (no date / line in them) of line 1, closed of all', () => { expect(K.rca.value).toBe(50); });
  it('COPQ = rework × 55; skill compliance from the matrix', () => { expect(K.copq.value).toBe(30 * 55); expect(K.skill.value).toBe(75); });
});
