import { describe, it, expect } from 'vitest';
import { groupDhm } from '../src/utils/money';
import { oleLineDay, modelPerf, scanCycleOf, hourPlanShares, planTargetOf, runTargetOf } from '../src/utils/ole';
import { modelHours } from '../src/utils/factorDash';

// 02-12-2026 (plant): 80DBRG showed "Actual 54.66s, +165 %" beside "Achieved 103.5 %" — then "match it hour by hour by the
// pieces". Each hour's run-time plan is shared by the time each model ran (scans); its Actual CT = its share × its cycle ÷ its
// pieces, so Achieved = Std ÷ Actual and Time Lost = (target − pieces) × cycle, in every hour and in the total.
const SHIFT = { start: '09:00', end: '21:00', breaks: [] };
const targets = { 1: { cycle: 20.6 }, 2: { cycle: 24 } };
// [date, hour, mmId, qty, gapSum, gapN] — the line stopped at 20:05
const dhm = [
  ['2026-12-01', 18, 1, 90, 90 * 20.0, 90], ['2026-12-01', 18, 2, 70, 70 * 26.0, 70],
  ['2026-12-01', 19, 1, 72, 72 * 19.7, 72], ['2026-12-01', 19, 2, 94, 94 * 24.5, 94],
  ['2026-12-01', 20, 1, 16, 15 * 20.1, 15], ['2026-12-01', 20, 2, 1, 0, 0],
];
const names = { 1: '80DBRG', 2: 'KSAZ' };
const day = (rows) => {
  const g = groupDhm(rows, { names })['2026-12-01'];
  const L = oleLineDay({ hours: g, targets, entries: {}, shift: SHIFT, endMin: 20 * 60 + 5 });
  return { L, R: { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] } };
};

describe('model Actual CT matches Achieved, hour by hour', () => {
  it('groupDhm keeps the gaps on each model of the hour', () => {
    const g = groupDhm(dhm, { names })['2026-12-01'];
    const m = g.find((h) => h.hour === 20).models.find((x) => x.mmId === 1);
    expect(m.gapN).toBe(15);
    expect(scanCycleOf(m)).toBeCloseTo(20.1);
    expect(scanCycleOf({ gapSec: 0, gapN: 0 })).toBeNull();
  });
  it('the hour plan is shared by the time each model ran; the shares add up to the hour plan', () => {
    const { L } = day(dhm);
    const r = L.rows.find((x) => x.hour === 18);
    const sh = hourPlanShares(r, L.plan?.targets || targets);
    expect(sh.reduce((a, y) => a + y.t, 0)).toBeCloseTo(r.planQty, 6);
    // KSAZ ran slow (26 s vs 24): its time share gives it more target than its pieces
    expect(sh.find((y) => y.x.mmId === 2).t).toBeGreaterThan(70);
  });
  it('model row: Achieved = Std ÷ Actual, Time Lost = short qty × std; the 20:00 hour no longer 211 s', () => {
    const { R, L } = day(dhm);
    const P = modelPerf(R, ['1']);
    for (const p of P) {
      expect(p.act * p.ach).toBeCloseTo(p.std, 0);          // whole-piece targets: within rounding
      expect(Math.sign(p.var)).toBe(-Math.sign(p.ach - 1) || 0);
    }
    expect(P.reduce((a, p) => a + (p.target || 0), 0)).toBe(runTargetOf(L.total));
    const h20 = modelHours(R, '1', '80DBRG').find((h) => h.hour === 20);
    expect(h20.act).toBeGreaterThan(0);   // 14-12-2026: the last hour has the report's full-hour plan (line stopped at 20:05)
    expect(h20.actSrc).toBe('plan');
  });
  it('hour by hour: each hour Actual × qty = target × std, and the total equals the row', () => {
    const { R } = day(dhm);
    for (const name of ['80DBRG', 'KSAZ']) {
      const hs = modelHours(R, '1', name);
      for (const h of hs) if (h.tgtRaw != null) expect(h.act * h.qty).toBeCloseTo(h.tgtRaw * h.std, 6);
      const p = modelPerf(R, ['1']).find((x) => x.model === name);
      // 18-12-2026: the row's Actual CT rests on its (whole-piece) target: Actual × Achieved = Std, Time lost = (Target − Qty) × Std
      expect(p.act * p.ach).toBeCloseTo(p.std, 6);
      expect(p.lostMin).toBeCloseTo(((p.target - p.qty) * p.std) / 60, 6);
    }
  });
  it('an older answer without gaps: shared by qty, still matched', () => {
    const { R } = day(dhm.map((r) => r.slice(0, 4)));
    const p = modelPerf(R, ['1']).find((x) => x.model === '80DBRG');
    expect(p.act * p.ach).toBeCloseTo(p.std, 0);
  });
});
