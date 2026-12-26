import { describe, it, expect } from 'vitest';
import { oleLineDay, modelPerf } from '../src/utils/ole.js';
import { peCycles, peAct } from '../src/utils/peCycle.js';
import { buildCtRows, ctTotals } from '../src/utils/taktCycle.js';
import { taktRows, taktTotal } from '../src/utils/taktBoard.js';
import { computeAnalysis } from '../src/utils/analysis.js';
import { perfDash } from '../src/utils/factorDash.js';

/**
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): ONE actual cycle time of a model on a line.
 * Master CT vs Actual CT, KPI 8 and Cycle time vs takt show the number of Plant Efficiency (modelPerf), not the mean of
 * the scan gaps any more.
 */
const shift = { start: '09:00', end: '11:00', lunchStart: null, lunchEnd: null, breaks: [] };
const targets = { 1: { cycle: 20 }, 2: { cycle: 30 } };
// day 1: model A 200 in an hour of 180 (faster) · day 2: A 150 in an hour of 180 (slower), then 3 pieces of B (too few)
const day = (date, hours, endMin) => ({ date, byLine: { 1: { ...oleLineDay({ hours, targets, entries: {}, shift, endMin }), line: '1' } } });
const A = (q) => ({ mmId: 1, model: 'A', quantity: q, std: 20 });
const R = { days: [
  day('2026-12-23', [{ hour: 9, quantity: 200, models: [A(200)] }], 10 * 60),
  day('2026-12-24', [{ hour: 9, quantity: 150, models: [A(150)] }, { hour: 10, quantity: 3, models: [{ mmId: 2, model: 'B', quantity: 3, std: 30 }] }], 11 * 60),
] };
// the lines' answer of the same two days: gap sums that give ANOTHER mean (19 s and 23 s) — the old number of these pages
const L = { line: '1', ok: true, models: [{ mmId: 1, model: 'A', modelCode: 'A1', company: 'ACME' }, { mmId: 2, model: 'B', modelCode: 'B1', company: 'ACME' }],
  dhm: [['2026-12-23', 9, 1, 200, 3800, 200], ['2026-12-24', 9, 1, 150, 3450, 150], ['2026-12-24', 10, 2, 3, 90, 3]] };
const masterOn = (m) => (m.model === 'A' ? { cycle: 20 } : m.model === 'B' ? { cycle: 30 } : null);

describe('the actual cycle of Plant Efficiency, found for a line × model', () => {
  const find = peCycles(R, ['1']);
  const P = modelPerf(R, ['1']).find((x) => x.model === 'A');
  it('the row of modelPerf itself: Actual CT = Std CT × Target ÷ Actual qty', () => {
    const x = find('1', 'A', 1);
    expect(x).toEqual(P);                                       // the same row the Plant Efficiency pages show
    expect(x.target).toBe(360); expect(x.qty).toBe(350);
    expect(peAct(x)).toBeCloseTo((20 * 360) / 350, 6);          // 20.571 s
    expect(peAct(x)).toBeCloseTo(perfDash(R, ['1']).models.find((m) => m.model === 'A').act, 9);   // the Performance dashboard's number
  });
  it('a part of the period: only its days', () => {
    expect(peAct(find('1', 'A', 1, '2026-12-23', '2026-12-23'))).toBeCloseTo(18, 6);    // 20 × 180 ÷ 200
    expect(peAct(find('1', 'A', 1, '2026-12-24', '2026-12-24'))).toBeCloseTo(24, 6);    // 20 × 180 ÷ 150
    expect(find('1', 'A', 1, '2026-12-25', '2026-12-25')).toBe(null);                    // no such day
  });
  it('too few qty: no cycle of its own; an unknown model or line: none', () => {
    expect(find('1', 'B', 2).few).toBe(true); expect(peAct(find('1', 'B', 2))).toBe(null);
    expect(find('1', 'ZZ', 9)).toBe(null); expect(find('2', 'A', 1)).toBe(null);
    expect(peAct(null)).toBe(null); expect(peCycles(null, ['1'])('1', 'A', 1)).toBe(null);
  });
});

describe('Master CT vs Actual CT shows the Plant Efficiency cycle', () => {
  const find = peCycles(R, ['1']);
  const rows = buildCtRows({ lines: [L], plans: {}, availSec: 7200, masterOn, today: '2026-12-26', pe: find });
  const a = rows.find((x) => x.model === 'A'), b = rows.find((x) => x.model === 'B');
  it('Actual CT of the row = Plant Efficiency (not the mean of the scan gaps, 20.71 s here)', () => {
    expect(a.actual).toBe(20.57); expect(a.masterUsed).toBe(20);
    expect(a.status.key).toBe('ok'); expect(a.status.gap).toBeCloseTo(0.0285, 3);
    expect(a.peTarget).toBe(360); expect(a.peQty).toBe(350); expect(a.few).toBe(false);
    expect(a.segments).toHaveLength(1); expect(a.segments[0].actual).toBe(20.57);
  });
  it('a model with too few qty is not judged (as on Plant Efficiency)', () => {
    expect(b.actual).toBe(null); expect(b.few).toBe(true); expect(b.status).toEqual({ key: 'nodata', label: 'Too few qty' });
  });
  it('the master CT changed in the period: each part has the Plant Efficiency cycle of its own days', () => {
    const rev = (m, d) => (m.model === 'A' ? { cycle: d < '2026-12-24' ? 22 : 20, hist: [{ rev: null, from: '', cycle: 22 }, { rev: 2, from: '2026-12-24', cycle: 20 }] } : null);
    const r = buildCtRows({ lines: [L], plans: {}, availSec: 7200, masterOn: rev, today: '2026-12-26', pe: find }).find((x) => x.model === 'A');
    expect(r.revChanged).toBe(true);
    expect(r.segments.map((s) => [s.cycle, s.from, s.to, s.qty, s.actual])).toEqual([[22, '2026-12-23', '2026-12-23', 200, 18], [20, '2026-12-24', '2026-12-24', 150, 24]]);
    expect(r.actual).toBe(20.57);
  });
  it('totals follow; without the Plant Efficiency rows the scans\' own mean is worked out as before', () => {
    expect(ctTotals(rows).gap).toBeCloseTo(20.57 / 20 - 1, 6);
    const old = buildCtRows({ lines: [L], plans: {}, availSec: 7200, masterOn, today: '2026-12-26' }).find((x) => x.model === 'A');
    expect(old.actual).toBe(20.7);                                // (3800 + 3450) ÷ 350
  });
});

describe('KPI 8 (CT: Master vs Actual) shows the Plant Efficiency cycle', () => {
  const find = peCycles(R, ['1']);
  const rows = taktRows({ lines: [L], ids: ['1'], start: '2026-12-23', end: '2026-12-24', stdOf: (m) => masterOn(m)?.cycle ?? null, pe: find });
  it('actual = Plant Efficiency; a model with too few qty has none and is left out of the total', () => {
    const a = rows.find((x) => x.model === 'A'), b = rows.find((x) => x.model === 'B');
    expect(a.act).toBeCloseTo(7200 / 350, 6); expect(a.pct).toBeCloseTo((360 / 350) * 100, 6);   // = 1 ÷ Achieved
    expect(a.extraMin).toBeCloseTo(((360 - 350) * 20) / 60, 6);                                    // = Time lost of Plant Efficiency
    expect(b.act).toBe(null); expect(b.pct).toBe(null);
    const T = taktTotal(rows);
    expect(T.qty).toBe(350); expect(T.act).toBeCloseTo(7200 / 350, 6); expect(T.pct).toBeCloseTo((360 / 350) * 100, 6);
  });
  it('without the Plant Efficiency rows: the scan-to-scan mean as before', () => {
    const old = taktRows({ lines: [L], ids: ['1'], start: '2026-12-23', end: '2026-12-24', stdOf: () => 20 }).find((x) => x.model === 'A');
    expect(old.act).toBeCloseTo(7250 / 350, 6);
  });
});

describe('Cycle time vs takt (one line): the model table shows the Plant Efficiency cycle when the page has read it', () => {
  const summary = { hours: [{ hour: 9, quantity: 150 }] };
  const base = { summary, rejection: null, settings: { taktSec: 20, startHour: 9, endHour: 11, lunchHour: 13, models: {} }, focusDate: '2026-12-24', now: new Date('2026-12-25T10:00:00') };
  const m = { mmId: 1, model: 'A', modelCode: 'A1', quantity: 350, avgActualCycleSeconds: 16.6, minActualCycleSeconds: 7, maxActualCycleSeconds: 45 };
  it('peCycle given: it is the cycle (ratio and lost time follow); the scans\' mean stays as scanAvg', () => {
    const r = computeAnalysis({ ...base, models: [{ ...m, peCycle: 20.571 }] }).modelRows[0];
    expect(r.avg).toBe(20.571); expect(r.scanAvg).toBe(16.6); expect(r.actSrc).toBe('pe');
    expect(r.ratio).toBeCloseTo(20.571 / 20, 6); expect(r.status).toBe('watch'); expect(r.lostSec).toBeCloseTo(0.571 * 350, 3);
  });
  it('peCycle null (not read yet / too few qty): no cycle, never the scans\' mean in its place', () => {
    const r = computeAnalysis({ ...base, models: [{ ...m, peCycle: null }] }).modelRows[0];
    expect(r.avg).toBe(null); expect(r.ratio).toBe(null); expect(r.lostSec).toBe(null); expect(r.actSrc).toBe('pe');
  });
  it('a page that does not read it: the scans\' mean as before', () => {
    const r = computeAnalysis({ ...base, models: [m] }).modelRows[0];
    expect(r.avg).toBe(16.6); expect(r.actSrc).toBe('scan');
  });
});
