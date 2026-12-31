import { describe, it, expect } from 'vitest';
import { dayAxis } from '../src/utils/dayAxis';
import { niceTicks, pctTicks } from '../src/utils/axisTicks';
import { prodBoard } from '../src/utils/prodBoard';
import { buildKpiContext, computeKpis } from '../src/utils/kpiCalc';
import { manpowerDays, otFromScans } from '../src/utils/kpiDash';
import { meets } from '../src/utils/achieve';

// 31-12-2026: the axes of every chart, and KPI 1 / the KPI dashboard's manpower and OT boxes
const month = Array.from({ length: 31 }, (_, i) => `${String(i + 1).padStart(2, '0')}-12-2026`);

describe('days under a chart', () => {
  it('up to 8 days the full date', () => { const a = dayAxis(month.slice(0, 7)); expect(a.tickFormatter('05-12-2026')).toBe('05-12-2026'); });
  it('a month: the day alone, labels that do not fit left out', () => { const a = dayAxis(month); expect(a.tickFormatter('05-12-2026')).toBe('5'); expect(a.interval).toBe('preserveStartEnd'); });
  it('two months: DD-MM; ISO dates read too', () => { const a = dayAxis([...month, '01-01-2027']); expect(a.tickFormatter('05-12-2026')).toBe('05-12'); expect(dayAxis(['2026-12-05', '2026-12-06']).tickFormatter('2026-12-05')).toBe('05-12-2026'); });
  it('anything else stays as it is', () => { expect(dayAxis(['09', '10'])).toEqual({}); expect(dayAxis([])).toEqual({}); });
});

describe('round steps on an axis', () => {
  it('money and pieces', () => { expect(niceTicks(450090)).toEqual({ ticks: [0, 200000, 400000, 600000], top: 600000 }); expect(niceTicks(13250)).toEqual({ ticks: [0, 5000, 10000, 15000], top: 15000 }); expect(niceTicks(0).top).toBe(1); });
  it('percent: even steps, one more over 100', () => {
    expect(pctTicks([88, 97])).toEqual({ domain: [0, 100], ticks: [0, 25, 50, 75, 100] });
    expect(pctTicks([112.4, null, undefined]).ticks).toEqual([0, 25, 50, 75, 100, 125]);
    expect(pctTicks([460]).ticks.length).toBeLessThanOrEqual(8);
  });
  it('line charts may start at the ten below the lowest value — an empty month is not a zero', () => {
    expect(pctTicks([88.4, null, 109.9], { zoom: true })).toEqual({ domain: [80, 110], ticks: [80, 90, 100, 110] });
    expect(pctTicks([12, 100], { zoom: true }).ticks[0]).toBe(0);   // too wide a spread: from 0
  });
});

// two days, one line: the first day has an Assembly plan of 250, the second none (hour target 180)
const row = (hour, qty, plan) => ({ hour, qty, planQty: plan, shiftPlanQty: plan, actualMin: 60, plannedMin: 60 });
const tot = (rows) => ({ qty: rows.reduce((a, r) => a + r.qty, 0), planQty: rows.reduce((a, r) => a + r.planQty, 0), shiftPlanQty: rows.reduce((a, r) => a + r.shiftPlanQty, 0), plannedMin: 60 * rows.length, actualMin: 60 * rows.length, stdSec: 0 });
const a = [row(9, 100, 90), row(10, 100, 90)], b = [row(9, 90, 90), row(10, 90, 90)];
const R = { days: [{ date: '2026-12-04', byLine: { 1: { rows: a, total: tot(a) } } }, { date: '2026-12-05', byLine: { 1: { rows: b, total: tot(b) } } }], total: tot([...a, ...b]) };
const lines = [{ line: 1, models: [{ mmId: 7, model: 'A' }], dhm: [['2026-12-04', 9, 7, 200], ['2026-12-05', 9, 7, 180]] }];
const plans = { '2026-12-04': { rows: [{ line: 1, model: 'A', plan: 250 }] } };
const at = { ids: ['1'], start: '2026-12-04', end: '2026-12-05' };

describe('KPI 1 Target vs Actual with a day without an Assembly plan', () => {
  it('that day stands against its hour target, not against nothing', () => {
    const X = buildKpiContext({ R, lines, plans, ...at }), V = computeKpis(X);
    expect([X.planSum, X.tvaPlan, X.tvaNoPlan]).toEqual([250, 430, ['2026-12-05']]);
    expect(V.tva.value).toBeCloseTo((380 / 430) * 100, 6);   // was 380 ÷ 250 = 152 %
    expect(V.tva.detail).toContain('hour plan on 1 day without one');
  });
  it('the panel and its table say the same', () => {
    const B = prodBoard({ R, lines, plans, ...at });
    expect([B.total.basis, B.lines[0].basis, B.total.aplan, B.noPlanDays]).toEqual([430, 430, 250, ['2026-12-05']]);
    expect(B.total.pctPlan).toBeCloseTo((380 / 430) * 100, 6);
  });
  it('a line planned that did not run: its plan counts, nothing was made', () => {
    const p = { ...plans, '2026-12-05': { rows: [{ line: 1, model: 'A', plan: 200 }] } };
    const R1 = { days: [R.days[0], { date: '2026-12-05', byLine: {} }], total: tot(a) };
    expect(buildKpiContext({ R: R1, lines, plans: p, ...at }).tvaPlan).toBe(450);
  });
  it('no plan at all: the hour plan, as before', () => {
    const V = computeKpis(buildKpiContext({ R, lines, plans: {}, ...at }));
    expect(V.tva.value).toBeCloseTo((380 / 360) * 100, 6); expect(V.tva.detail).toContain('(hour plan)');
    expect(prodBoard({ R, lines, plans: {}, ...at }).total.pctPlan).toBe(null);
  });
});

describe('manpower and OT of the KPI dashboard', () => {
  const L = (qty) => ({ total: { qty }, shift: { start: 540, end: 1050, lunchStart: 760, lunchEnd: 790, breaks: [] }, lastScanMin: 1170 });
  const days = [{ date: '2026-12-30', byLine: { 1: L(1800), 3: L(2000) } }, { date: '2026-12-31', byLine: { 1: L(1900), 3: L(1800), 4: { total: { qty: 0 } } } }];
  const su = (mp) => ({ mp, start: '09:00', end: '17:30', lunchStart: '12:40', lunchEnd: '13:10', breaks: [] });
  const setups = { '2026-12-30|1': su(100), '2026-12-30|3': su(98), '2026-12-31|1': su(102) };
  const M = manpowerDays(days, setups, ['1', '3', '4'], { 1: 102, 3: 98, 4: 96 });
  it('a line that ran without a Morning entry is named, a line that did not run is not', () => { expect(M.last.total).toBe(102); expect(M.last.missing).toEqual(['3']); });
  it('the average is each line\'s own, added up — a missing entry does not pull it down', () => { expect(M.avg).toBe(101 + 98); });
  it('OT from the last scan with the shift rules, std manpower where the entry is missing', () => {
    const o = otFromScans(days, setups, ['1', '3', '4'], { 1: 102, 3: 98, 4: 96 }, '17:30');   // 17:30 → 19:30 = 2 h
    expect(o.byLine).toEqual({ 1: 100 * 2 + 102 * 2, 3: 98 * 2 + 98 * 2 }); expect(o.total).toBe(796);
    expect(otFromScans([], {}, ['1']).total).toBe(null);
  });
});

describe('on target as it is shown', () => {
  it('97.00 against 97 is on target, 96.99 is not', () => { expect([meets(96.9984, 97), meets(96.99, 97), meets(97, 97)]).toEqual([true, false, true]); });
  it('1 = 100 %: the step is a hundredth of a percent', () => { expect([meets(0.96998, 0.97, 0.00005), meets(0.9699, 0.97, 0.00005), meets(null, 0.97, 0.00005)]).toEqual([true, false, false]); });
});
