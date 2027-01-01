import { describe, it, expect } from 'vitest';
import { stdRef, stdOf, stdOfLines } from '../src/utils/stdRef.js';
import { peDay, peTotal, peView, peCycles } from '../src/utils/peCycle.js';
import { oleLineDay, oleSum, planTargetOf, stdCtOf, actCtOf } from '../src/utils/ole.js';
import { computeAnalysis } from '../src/utils/analysis.js';
import { setMasterRows, setFallbackRule, withMasterFallback, masterTargetOf } from '../src/utils/targetMethods.js';
import { mergeTargets } from '../src/hooks/useAutoTargets.js';

/**
 * 01-01-2027 (plant: "Model master jo hamne liya tha wahi use ho std cycle me"): the Std CT of every page is the cycle time of the Model
 * master. The one-line pages (Actual vs Std CT, spread, Pareto, trends, Model analysis, Std cycle time, Control charts, Excel) used a
 * takt / standard typed in the browser, or the scans' own mean.
 */
const shift = { start: '09:00', end: '12:00', lunchStart: null, lunchEnd: null, breaks: [] };
const targets = { 1: { cycle: 20 }, 2: { cycle: 30 } };
const A = (q) => ({ mmId: 1, model: 'A', quantity: q, std: 20 }), B = (q) => ({ mmId: 2, model: 'B', quantity: q, std: 30 }), N = (q) => ({ mmId: 3, model: 'N', quantity: q });
const line = (hours, endMin, entries = {}) => ({ ...oleLineDay({ hours, targets, entries, shift, endMin }), line: '1', ok: true });
const mk = (days) => { const list = days.map(([date, L]) => ({ date, byLine: { 1: L }, total: L.total })); return { days: list, byLine: { 1: oleSum(list.map((d) => d.byLine[1].total)) } }; };
const R = mk([
  ['2026-12-23', line([{ hour: 9, quantity: 200, models: [A(200)] }, { hour: 10, quantity: 100, models: [B(100)] }], 11 * 60)],
  ['2026-12-24', line([{ hour: 9, quantity: 150, models: [A(150)] }, { hour: 10, quantity: 130, models: [A(60), B(70)] }], 11 * 60, { 9: { stops: [{ min: 15, reason: 'Material' }] } })],
]);

describe('stdRef — the Std CT of the Model master for a one-line page', () => {
  it('each model its own cycle; the line = weighted by qty; a model without one is left out, never given the average', () => {
    const s = stdRef({ 1: { cycle: 20 }, 2: { cycle: '30' }, 3: { cycle: null }, 4: {} }, [{ mmId: 1, qty: 300 }, { mmId: 2, quantity: 100 }, { mmId: 3, qty: 50 }]);
    expect(s.models).toEqual({ 1: 20, 2: 30 });
    expect(s.line).toBeCloseTo((300 * 20 + 100 * 30) / 400, 9);
    expect([s.qty, s.noStdQty]).toEqual([400, 50]);
    expect([stdOf(s, 1), stdOf(s, '2'), stdOf(s, 3), stdOf(null, 1)]).toEqual([20, 30, null, null]);
  });
  it('nothing made or nothing in the master: no Std CT', () => {
    expect(stdRef(null, null)).toEqual({ models: {}, line: null, qty: 0, noStdQty: 0 });
    expect(stdRef({}, [{ mmId: 1, qty: 9 }]).line).toBe(null);
  });
  it('all lines: the ids of the all-lines scan data ("L2-123")', () => {
    expect(stdOfLines({ 1: { targets: { 7: { cycle: 20 }, 8: { cycle: 0 } } }, 2: { targets: { 7: { cycle: 24 } } }, 3: null })).toEqual({ 'L1-7': 20, 'L2-7': 24 });
  });
});

describe('the master counts on every page of a Method D line', () => {
  it('a typed lock never stands over it, also when the line\'s model list is late (fallback to the master)', () => {
    setMasterRows([{ company: 'ACME', model: 'AC-MODEL-10', cycle: 20 }]);
    setFallbackRule({ lines: { 1: { method: 'D', add: 0 } } });
    const lock = { 5: { cycle: 17, manual: true }, 6: { cycle: 15, manual: true } };
    const t = mergeTargets(lock, { 5: { cycle: 20 } }, true);
    expect(t['5'].cycle).toBe(20); expect(t['6'].cycle).toBe(15);   // 6 is not in the master: the admin's own figure fills in
    expect(withMasterFallback({}, '1', [{ mmId: 5, model: 'AC-MODEL-10', companyTitle: 'ACME' }])['5'].cycle).toBe(20);
    expect(masterTargetOf('1', { model: 'NOT-THERE', company: 'ACME' })).toBe(null);
  });
});

describe('peDay / peTotal — the day of Plant Efficiency on a one-line page', () => {
  it('the whole line: target, Std CT and Actual CT of the day and of every hour are Plant Efficiency\'s own', () => {
    for (const d of R.days) {
      const B1 = d.byLine[1], x = peDay(R, '1', d.date);
      expect(x.target).toBe(planTargetOf(B1.total)); expect(x.std).toBeCloseTo(stdCtOf(B1.total), 9); expect(x.act).toBeCloseTo(actCtOf(B1.total), 9); expect(x.qty).toBe(B1.total.qty);
      for (const r of B1.rows.filter((h) => h.planQty > 0)) { expect(x.hours[r.hour].target).toBe(Math.round(r.planQty)); expect(x.hours[r.hour].act).toBeCloseTo(actCtOf(r), 9); }
      expect(Object.values(x.hours).reduce((a, h) => a + (h.target || 0), 0)).toBe(x.target);
    }
    expect(peDay(R, '1', '2026-12-23').std).toBeCloseTo((180 * 20 + 120 * 30) / 300, 9);
    const t = peTotal(R, '1');
    expect(t.std).toBeCloseTo(stdCtOf(R.byLine[1]), 9); expect(t.act).toBeCloseTo(actCtOf(R.byLine[1]), 9); expect(t.target).toBe(planTargetOf(R.byLine[1]));
  });
  it('filtered to one model: its own target, its Std CT of the master, its Actual CT (the same as its row on Plant Efficiency)', () => {
    const only = new Set(['1']), t = peTotal(R, '1', only), row = peCycles(R, ['1'])('1', 'A', 1);
    expect(t.std).toBeCloseTo(20, 9); expect(t.qty).toBe(410); expect(t.target).toBe(row.target); expect(t.act).toBeCloseTo((20 * t.target) / 410, 1);
    expect(peDay(R, '1', '2026-12-23', only)).toMatchObject({ target: 180, qty: 200, plannedMin: null });
  });
  it('both models chosen = the whole line', () => {
    const all = peTotal(R, '1', new Set(['1', '2'])), w = peTotal(R, '1');
    expect(all.target).toBe(w.target); expect(all.qty).toBe(w.qty); expect(all.std).toBeCloseTo(w.std, 1); expect(all.act).toBeCloseTo(w.act, 1);
  });
  it('a day or a line that was not read: null, no zeros', () => {
    expect(peDay(R, '1', '2026-12-25')).toBe(null); expect(peDay(R, '2', '2026-12-23')).toBe(null); expect(peDay(null, '1', '2026-12-23')).toBe(null);
    expect(peTotal(null, '1')).toBe(null); expect(peTotal(R, '2')).toBe(null);
    expect(peView(null, '1')).toEqual({ state: 'loading', actOf: null, rowOf: null, days: {}, total: null });
    expect(peView({ state: 'error' }, '1').state).toBe('error');
  });
});

describe('Actual vs Std CT (hourly): the page says what Plant Efficiency says', () => {
  const date = '2026-12-24', L = R.days[1].byLine[1];
  const summary = { totalQuantity: 280, hours: [{ hour: 9, quantity: 150, avgActualCycleSeconds: 15, cycleSamples: 140 }, { hour: 10, quantity: 130, avgActualCycleSeconds: 16, cycleSamples: 120 }] };
  const a = computeAnalysis({ summary, models: [], rejection: null, settings: { shift, stdSec: 99, models: {} }, focusDate: date, pe: peDay(R, '1', date), now: new Date('2026-12-26T10:00:00') });
  const k = a.kpis;
  it('Std CT, target, Performance and Actual CT', () => {
    expect(k.std).toBeCloseTo(stdCtOf(L.total), 9);                                // not the 99 s handed in beside it
    expect(k.target).toBe(planTargetOf(L.total));
    expect(k.achievement).toBeCloseTo(L.total.P * 100, 6);
    expect(k.avgActual).toBeCloseTo(actCtOf(L.total), 9); expect(k.scanAvg).toBeCloseTo((15 * 140 + 16 * 120) / 260, 9);
    expect(Math.abs(k.cycleVsStd - 1e4 / k.achievement)).toBeLessThan(0.6);        // Actual ÷ Std = 1 ÷ Performance
    expect(k.cycleWithStops).toBeCloseTo((L.total.plannedMin * 60) / 280, 9);
  });
  it('hour by hour: the 15 min idle hour has the target of its run time; each hour its own mix of Std CT', () => {
    const h9 = a.hours.find((h) => h.hour === 9), h10 = a.hours.find((h) => h.hour === 10), h11 = a.hours.find((h) => h.hour === 11);
    expect([h9.plan, h9.std]).toEqual([135, 20]); expect(h9.avg).toBeCloseTo((45 * 60) / 150, 9); expect(h9.gapVsStd).toBeCloseTo(18 - 20, 9); expect(h9.status).toBe('ok');
    expect(h10.std).toBeGreaterThan(20); expect(h10.std).toBeLessThan(30);
    expect([h11.plan, h11.avg, h11.gapVsStd]).toEqual([null, null, null]);         // nothing ran after the last piece: no target there
    expect(a.hours.filter((h) => h.cumPlan != null).pop().cumPlan).toBe(k.target);
  });
  it('the words: Performance with its target, no "takt" anywhere', () => {
    const t = JSON.stringify(a.insights);
    expect(t).toContain(`Performance ${k.achievement.toFixed(2)}% (280 made ÷ target ${k.target})`);
    expect(t).not.toMatch(/takt/i); expect(t).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('a model not in the master: its pieces are made, but there is no Std CT, no target and no ratio', () => {
    const L2 = line([{ hour: 9, quantity: 40, models: [N(40)] }], 10 * 60), R2 = mk([['2026-12-25', L2]]);
    const x = computeAnalysis({ summary: { totalQuantity: 40, hours: [{ hour: 9, quantity: 40, avgActualCycleSeconds: 20, cycleSamples: 39 }] }, models: [{ mmId: 3, model: 'N', quantity: 40, avgActualCycleSeconds: 20, peCycle: null }], settings: { shift, stdSec: null, models: {} }, focusDate: '2026-12-25', pe: peDay(R2, '1', '2026-12-25'), now: new Date('2026-12-26T10:00:00') });
    expect([x.kpis.qty, x.kpis.std, x.kpis.target, x.kpis.achievement, x.kpis.cycleVsStd]).toEqual([40, null, null, null, null]);
    expect(x.insights.map((i) => i.title)).toContain('No Std CT for the models of this day');
    expect(x.modelRows[0]).toMatchObject({ std: null, ratio: null, lostSec: null });
  });
});
