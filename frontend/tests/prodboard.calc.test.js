import { describe, it, expect } from 'vitest';
import { prodBoard } from '../src/utils/prodBoard.js';

const row = (hour, qty, plan, extra = {}) => ({ hour, qty, planQty: plan, shiftPlanQty: plan, actualMin: 60, plannedMin: extra.freeQty ? 0 : 60, ...extra });   // 08–09 (free): no planned time
const total = (rows, extra = {}) => ({ qty: rows.reduce((a, r) => a + r.qty, 0), freeQty: rows.reduce((a, r) => a + (r.freeQty || 0), 0), shiftPlanQty: rows.reduce((a, r) => a + (r.freeQty ? 0 : r.shiftPlanQty), 0), planQty: rows.reduce((a, r) => a + (r.freeQty ? 0 : r.planQty), 0),   /* 16-12-2026: the target is the run-time plan (planQty) */ stdSec: 0, plannedMin: 600, actualMin: 600, ...extra });
describe('production board', () => {
  const r1 = [row(8, 20, 0, { freeQty: 20 }), row(9, 100, 90), row(10, 80, 90)];
  const r2 = [row(9, 50, 60)];
  const R = { days: [{ date: '2026-12-08', byLine: { 1: { rows: r1, total: total(r1, { stdSec: 180 * 18 }) }, 2: { rows: r2, total: total(r2) } } }] };
  const lines = [{ line: 1, models: [{ mmId: 7, model: 'A' }], dhm: [['2026-12-08', 8, 7, 20], ['2026-12-08', 9, 7, 100], ['2026-12-08', 10, 7, 80]] },
    { line: 2, models: [{ mmId: 3, model: 'B' }], dhm: [['2026-12-08', 9, 3, 50]] }];
  const plans = { '2026-12-08': { rows: [{ line: 1, model: 'A', plan: 250 }, { line: 2, model: 'B', plan: 40 }] } };
  const B = prodBoard({ R, lines, plans, ids: ['1', '2'], start: '2026-12-08', end: '2026-12-08', shifts: [{ code: 'A', start: '08:00', end: '20:00' }] });
  it('target vs actual: 08–09 has no target but its pieces count', () => {
    const L1 = B.lines.find((l) => l.line === '1');
    expect(L1.target).toBe(180); expect(L1.inQty).toBe(200); expect(L1.free).toBe(20); expect(L1.gap).toBe(20);
    expect(B.total.target).toBe(240); expect(B.total.inQty).toBe(250);
  });
  it('hours: 08 has no target, hits counted', () => {
    const h8 = B.hours.find((h) => h.hour === 8), h9 = B.hours.find((h) => h.hour === 9);
    expect(h8.target).toBe(0); expect(h8.qty).toBe(20);
    expect(h9.target).toBe(150); expect(h9.hit).toBe(1); expect(h9.n).toBe(2);
  });
  it('model-wise against the Assembly plan; schedule adherence = Σ min(actual, plan)', () => {
    const A = B.models.find((m) => m.model === 'A');
    expect(A.qty).toBe(200); expect(A.plan).toBe(250); expect(A.gap).toBe(-50);
    expect(B.schedule[0].plan).toBe(290); expect(B.schedule[0].met).toBe(240);
    expect(B.schedule[0].short.map((x) => x.model)).toEqual(['A']);
  });
  it('shift-wise qty with lines', () => {
    expect(B.shifts[0].name).toBe('A'); expect(B.shifts[0].qty).toBe(250); expect(B.shifts[0].byLine[2]).toBe(50);
  });
  it('line efficiency and UPH', () => {
    const L1 = B.lines.find((l) => l.line === '1');
    expect(Math.round(L1.eff)).toBe(9);   // 54 min std of 600
    // 26-12-2026: UPH as the UPH page — every piece ÷ the planned hours (200 in 2 h), target = the day's target ÷ the same hours
    expect(L1.uph).toBe(100); expect(L1.uphTgt).toBe(90); expect(L1.uphH).toBe(2);
    expect(B.total.uph).toBeCloseTo(250 / 3); expect(B.total.uphTgt).toBeCloseTo(240 / 3);
  });
  it('target vs actual against the Assembly plan per line (as the KPI card), the hour target beside it', () => {
    const L1 = B.lines.find((l) => l.line === '1'), L2 = B.lines.find((l) => l.line === '2');
    expect(L1.aplan).toBe(250); expect(L2.aplan).toBe(40);
    expect(B.total.aplan).toBe(290); expect(B.total.basis).toBe(290);
    expect(Math.round(B.total.pctPlan * 10)).toBe(862);   // 250 of 290
    expect(Math.round(L1.pctPlan)).toBe(80);
  });
});
