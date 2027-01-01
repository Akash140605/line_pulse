import { describe, it, expect } from 'vitest';
import { oleRange, modelPerf, hourPlanShares, splitHourTarget } from '../src/utils/ole';
import { kpiDays } from '../src/utils/kpiReport';
import { hprHours, buildHprSheets } from '../src/utils/hpr';
import { hourTargets } from '../src/utils/entryStatus';
import { modelWeights } from '../src/utils/targets';

// 26-12-2026 (plant: "jo sahi tarika hai usse sb jgh bnao"): the model-wise target of a mixed hour is the same on every page and report
describe('one share of the hour target: Plant Efficiency = HPR = SAWM KPI = Loss entry', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [['18:30', '18:45']] };
  const D = '2026-12-10';
  // 10–11: A 100 pcs in 36 min (21.6 s), then a 6 min change, B 40 pcs in 18 min (its first piece after the change has no gap)
  const line = { line: '1', ok: true, name: 'Line 1', models: [{ mmId: 11, model: 'A' }, { mmId: 12, model: 'B' }],
    dhm: [[D, 9, 11, 170, 3600, 170], [D, 10, 11, 100, 2160, 100], [D, 10, 12, 40, 1053, 39], [D, 11, 12, 130, 3600, 130]] };
  const targets = { 11: { cycle: 20 }, 12: { cycle: 24 } };
  const R = oleRange({ lines: [line], settings: { 1: { targets, shift } }, entries: { [`${D}|1|11`]: { losses: [{ min: 20, reason: 'Material' }] } }, start: D, end: D, today: '2026-12-26', ids: ['1'] });
  const L = R.days[0].byLine['1'], r10 = L.rows.find((r) => r.hour === 10);
  const PE = Object.fromEntries(hourPlanShares(r10, targets).map((x) => [x.x.model, x.t]));
  const H = hprHours({ rows: L.rows, shift, targets, date: D, line: '1', runTarget: true });
  const h10 = H.find((h) => h.hour === 10);
  it('the change of 6 minutes is on no model; the weights are time ÷ cycle', () => {
    expect(modelWeights([{ q: 100, cyc: 20, gapSec: 2160, gapN: 100 }, { q: 40, cyc: 24, gapSec: 1053, gapN: 39 }]).map((v) => +v.toFixed(3))).toEqual([108, 44.875]);
    expect(modelWeights([{ q: 100, cyc: 20 }, { q: 40, cyc: 24, gapSec: 1, gapN: 1 }])).toEqual([100, 40]);
    expect(modelWeights([{ q: 3, cyc: 20, gapSec: 0, gapN: 3 }])).toEqual([3]);
  });
  it('HPR hour = Plant Efficiency hour, model by model', () => {
    for (const m of h10.models) expect(Math.abs(m.target - PE[m.model]) < 1).toBe(true);
    expect(h10.models.reduce((a, m) => a + m.target, 0)).toBe(h10.target);
    expect(Math.abs(h10.models[0].target / h10.target - 100 / 140) > 0.005).toBe(true);   // not by pieces any more
  });
  it('SAWM KPI day = Plant Efficiency day, model by model', () => {
    const K = kpiDays({ R, targetsOf: () => targets, shiftOf: () => shift, today: '2026-12-26', lines: ['1'] })[0].lines['1'];
    const P = modelPerf(R, ['1']);
    for (const p of P) expect(Math.abs(K.models.find((m) => m.model === p.model).plan - p.target) <= 1).toBe(true);
  });
  it('Loss entry: the hour target is the plan of Plant Efficiency (idle in) and is shared the same way', () => {
    const t = hourTargets(L.rows).by;
    expect(t[10]).toBe(r10.shiftPlanQty); expect(t[11]).toBe(L.rows.find((r) => r.hour === 11).shiftPlanQty);
    const ms = splitHourTarget(t[10], r10.models.map((m) => ({ model: m.model, qty: m.quantity, cycle: m.std, gapSec: m.gapSec, gapN: m.gapN })));
    for (const m of ms) expect(Math.abs(m.target - PE[m.model]) < 1).toBe(true);
  });
  it('the Excel: the two target cells add up to the hour and match the screen', () => {
    const S = buildHprSheets([{ date: D, lines: [{ line: '1', mp: 100, shift, hours: H }] }], {});
    const cells = (JSON.stringify(S).match(/"f":"IFERROR\([^"]*\)","v":\d+/g) || []).filter((x) => /ROUND\(\(H\d+\+H\d+\)/.test(x));
    expect(cells.length).toBe(2);
    const v = cells.map((x) => Number(x.match(/"v":(\d+)$/)[1]));
    expect(Math.abs(v[0] + v[1] - h10.target) <= 1).toBe(true);
    h10.models.forEach((m, i) => expect(Math.abs(v[i] - m.target) <= 1).toBe(true));
  });
});

// 01-01-2027 (check of every calculation): the models add up to the line also when an hour with pieces has no run time
describe('the model table adds up to the line', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };
  const D = '2026-12-10';
  const line = { line: '1', ok: true, name: 'Line 1', models: [{ mmId: 11, model: 'A' }, { mmId: 12, model: 'B' }],
    dhm: [[D, 9, 11, 170, 3400, 170, 32400, 35999], [D, 10, 11, 60, 1200, 60, 36000, 39599], [D, 10, 12, 30, 700, 29, 36100, 39500], [D, 11, 12, 150, 3500, 150, 39600, 43199]] };
  const targets = { 11: { cycle: 20 }, 12: { cycle: 24 } };
  it('an hour whose whole time is written as idle: its pieces stay with their models', () => {
    const R = oleRange({ lines: [line], settings: { 1: { targets, shift } }, entries: { [`${D}|1|10`]: { losses: [{ min: 60, reason: 'Power cut' }] } }, start: D, end: D, today: '2026-12-26', ids: ['1'] });
    const T = R.days[0].byLine['1'].total, P = modelPerf(R, ['1']);
    expect(R.days[0].byLine['1'].rows.find((r) => r.hour === 10).actualMin).toBe(0);
    expect(T.qty).toBe(410);
    expect(P.reduce((a, m) => a + m.qty, 0)).toBe(T.qty);
    expect(P.reduce((a, m) => a + (m.target || 0), 0)).toBe(Math.round(T.planQty));
    const A = P.find((m) => m.model === 'A');
    expect(A.qty).toBe(230); expect(A.target).toBe(180);                 // its 60 pieces of the idle hour count, that hour gives no target
    expect(A.act).toBeCloseTo((20 * 180) / 230, 6);                       // Actual CT = Std CT × Target ÷ Actual
  });
});
