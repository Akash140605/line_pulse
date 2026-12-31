import { describe, it, expect } from 'vitest';
import { pctShort, perfText, setOleConfig, oleConfig, oleLineDay, planTargetOf } from '../src/utils/ole.js';
import { uphDay } from '../src/utils/lossCost.js';
import { prodBoard } from '../src/utils/prodBoard.js';
import { perfDash } from '../src/utils/factorDash.js';

/**
 * 26-12-2026 (plant: "sari calculations check karo — performance sab jagah same ho, cycle time bhi"): the figures that several
 * pages show come from ONE place each — the tests below hold them together.
 */
describe('one short % for every OLE page', () => {
  it('one decimal, no trailing .0, never 100 below 1', () => {
    expect(pctShort(0.98)).toBe('98.0%'); expect(pctShort(0)).toBe('0%'); expect(pctShort(0.944)).toBe('94.4%');
    expect(pctShort(0.99996)).toBe('99.9%');     // 1 defect in 25,000 is not 100 %
    expect(pctShort(1)).toBe('100%'); expect(pctShort(1.147)).toBe('114.7%');
    expect(pctShort(null)).toBe('—'); expect(pctShort(NaN)).toBe('—');
  });
});

describe('the words beside Performance follow the formula in force', () => {
  const t = { qty: 1790, planQty: 1560, stdSec: 38340, actualMin: 553, plannedMin: 586 };
  it('Actual ÷ Target of the run time (the plant\'s formula)', () => {
    const x = perfText(t, { time: (m) => `${Math.round(m)} min` });
    expect(x.how).toBe('Actual ÷ Target (run time) = 1,790 ÷ 1,560');
    expect(x.what).toMatch(/target of the run time/);
    expect(x.sub).toBe('1,790 made of a target of 1,560');
  });
  it('std time ÷ run time only when the admin chose that formula, or a total has no plan', () => {
    const keep = { ...oleConfig() };
    setOleConfig({ pMode: 'std' });
    expect(perfText(t, { time: (m) => `${Math.round(m)} min` }).how).toBe('Std time ÷ Run time = 639 min ÷ 553 min');
    setOleConfig({ pMode: keep.pMode });
    expect(perfText({ ...t, planQty: 0 }, { time: (m) => `${Math.round(m)} min` }).how).toMatch(/^Std time ÷ Run time/);
  });
});

describe('UPH of a line-day: one rule (UPH page, KPI 6, KPI dashboard, Plant Efficiency)', () => {
  const rows = [
    { hour: 8, qty: 26, plannedMin: 0, planQty: 0, shiftPlanQty: 0, freeQty: 26 },            // before the shift: pieces, no time, no target
    { hour: 9, qty: 164, plannedMin: 60, planQty: 150, shiftPlanQty: 150, lossMin: 0 },
    { hour: 10, qty: 148, plannedMin: 60, planQty: 106, shiftPlanQty: 159, lossMin: 20 },     // 20 min idle: the run-time target is lower, the day's UPH target is not
    { hour: 11, qty: 0, plannedMin: 60, planQty: 0, shiftPlanQty: 0, lossMin: 60 },           // stood the whole hour: covered at the pace of the others
    { hour: 12, qty: 200, plannedMin: 0, planQty: 0, shiftPlanQty: 0, future: true },
  ];
  const B = { rows, total: { qty: 338 } };
  it('planned hours, the day\'s target over them, every piece', () => {
    const U = uphDay(B);
    expect(U.hours).toBe(3);
    expect(U.target).toBeCloseTo((150 + 159) * (180 / 120));   // the stopped hour at the pace of the two that ran
    expect(U.ach).toBeCloseTo(338 / 3); expect(U.tgt).toBeCloseTo(463.5 / 3);
    expect(U.idleMin).toBe(80); expect(U.ok).toBe(true);
  });
  it('a line-day without a target is not counted', () => {
    expect(uphDay({ rows: [{ hour: 9, qty: 50, plannedMin: 60 }], total: { qty: 50 } }).ok).toBe(false);
    expect(uphDay(null).ok).toBe(false);
  });
  it('the Production KPI board shows the same UPH', () => {
    const total = { qty: 338, freeQty: 26, planQty: 256, shiftPlanQty: 309, stdSec: 0, plannedMin: 180, actualMin: 100 };
    const P = prodBoard({ R: { days: [{ date: '2026-12-24', byLine: { 1: { rows, total } } }] }, lines: [], plans: {}, ids: ['1'], start: '2026-12-24', end: '2026-12-24' });
    const U = uphDay(B);
    expect(P.lines[0].uph).toBeCloseTo(U.ach); expect(P.lines[0].uphTgt).toBeCloseTo(U.tgt);
    expect(P.total.uph).toBeCloseTo(U.ach);
  });
});

describe('Performance of a line-day: Actual ÷ Target on every page', () => {
  // one model at 20 s, 09:00–11:00, 10 min idle in the second hour
  const hours = [{ hour: 9, quantity: 190, models: [{ mmId: 1, model: 'A', quantity: 190 }] }, { hour: 10, quantity: 140, models: [{ mmId: 1, model: 'A', quantity: 140 }] }];
  const shift = { start: '09:00', end: '11:00', lunchStart: null, lunchEnd: null, breaks: [] };
  const D = oleLineDay({ hours, targets: { 1: { cycle: 20 } }, entries: { 10: { losses: [{ reason: 'Material', min: 10 }] } }, shift, endMin: 11 * 60 });
  const R = { days: [{ date: '2026-12-24', byLine: { 1: { ...D, line: '1' } } }] };
  it('P = pieces ÷ the run-time target (idle minutes out)', () => {
    expect(planTargetOf(D.total)).toBe(180 + 150);            // 60 min and 50 min at 20 s
    expect(D.total.P).toBeCloseTo(330 / 330);
    expect(D.total.A).toBeCloseTo(110 / 120);
  });
  it('the Performance dashboard, the Performance page and Plant Efficiency read the same total and the same models', () => {
    const PD = perfDash(R, ['1']);
    expect(PD.total.P).toBeCloseTo(D.total.P); expect(PD.total.target).toBe(planTargetOf(D.total)); expect(PD.total.qty).toBe(330);
    const m = PD.models[0];
    expect(m.target).toBe(330); expect(m.qty).toBe(330); expect(m.ach).toBeCloseTo(1);
    expect(m.act).toBeCloseTo(m.std);                          // on target: actual cycle = std cycle
  });
});
