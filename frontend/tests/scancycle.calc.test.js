import { describe, it, expect } from 'vitest';
import { groupDhm } from '../src/utils/money';
import { oleLineDay, modelPerf, scanCycleOf } from '../src/utils/ole';
import { modelHours } from '../src/utils/factorDash';

// 02-12-2026 (plant: 80DBRG "Actual 54.66s, +165 %, but Achieved 103.5 %" — "take it from the actual scans"): the line ran
// 72 pcs at 19:00 and 16 pcs at 20:00 then stopped at 20:05; the whole 20:00 hour's run time went to those 16 pieces
// (211.76 s each). Now the model's actual cycle = the average gap between the line's scans that ended on its pieces.
const SHIFT = { start: '09:00', end: '21:00', breaks: [] };
const targets = { 1: { cycle: 20.6 }, 2: { cycle: 24 } };
// [date, hour, mmId, qty, gapSum, gapN]
const dhm = [
  ['2026-12-01', 19, 1, 72, 72 * 19.7, 72], ['2026-12-01', 19, 2, 94, 94 * 24.5, 94],
  ['2026-12-01', 20, 1, 16, 15 * 20.1, 15], ['2026-12-01', 20, 2, 1, 0, 0],
];
const names = { 1: '80DBRG', 2: 'KSAZ' };
function R() {
  const g = groupDhm(dhm, { names })['2026-12-01'];
  const L = oleLineDay({ hours: g, targets, entries: {}, shift: SHIFT });
  return { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] };
}

describe('model actual cycle from the scans', () => {
  it('groupDhm keeps the gaps on each model of the hour', () => {
    const g = groupDhm(dhm, { names })['2026-12-01'];
    const m = g.find((h) => h.hour === 20).models.find((x) => x.mmId === 1);
    expect(m.gapN).toBe(15);
    expect(scanCycleOf(m)).toBeCloseTo(20.1);
    expect(scanCycleOf({ gapSec: 0, gapN: 0 })).toBeNull();
    expect(scanCycleOf({ quantity: 3 })).toBeNull();
  });
  it('the model row: actual near its std, not 54 s; Var. and Time Lost follow', () => {
    const p = modelPerf(R(), ['1']).find((x) => x.model === '80DBRG');
    expect(p.actSrc).toBe('scan');
    expect(p.act).toBeCloseTo((72 * 19.7 + 16 * 20.1) / 88, 2);
    expect(Math.abs(p.var)).toBeLessThan(0.05);
    expect(p.lostMin).toBeCloseTo((p.act - 20.6) * 88 / 60, 5);
  });
  it('hour by hour: the 20:00 hour is 20.1 s (was 211 s) and the total equals the row', () => {
    const r = R();
    const hs = modelHours(r, '1', '80DBRG');
    const h20 = hs.find((h) => h.hour === 20);
    expect(h20.act).toBeCloseTo(20.1);
    expect(h20.actSrc).toBe('scan');
    const tot = hs.reduce((a, h) => a + h.cycSec, 0) / hs.reduce((a, h) => a + h.qty, 0);
    const p = modelPerf(r, ['1']).find((x) => x.model === '80DBRG');
    expect(tot).toBeCloseTo(p.act, 6);
    expect(hs.reduce((a, h) => a + h.lostMin, 0)).toBeCloseTo(p.lostMin, 6);
  });
  it('a model with no cycle gap in the hour (1 piece after a stop): no actual for that hour', () => {
    const h = modelHours(R(), '1', 'KSAZ').find((x) => x.hour === 20);
    expect(h.act).toBeNull();
    expect(h.actSrc).toBe('none');
  });
  it('an older answer without gaps: the run-time share as before', () => {
    const g = groupDhm(dhm.map((r) => r.slice(0, 4)), { names })['2026-12-01'];
    const L = oleLineDay({ hours: g, targets, entries: {}, shift: SHIFT });
    const p = modelPerf({ days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] }, ['1']).find((x) => x.model === '80DBRG');
    expect(p.actSrc).toBe('share');
    expect(p.act).toBeCloseTo(p.actSec / p.qty, 6);
  });
});
