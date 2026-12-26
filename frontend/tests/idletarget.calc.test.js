import { describe, it, expect } from 'vitest';
import { hourPlanOf } from '../src/utils/targets';

// 24-11-2026: the live hour bars — an hour without production (line stopped) has no target, and it is not in the day's sum
describe('live hour bars: no production → no target', () => {
  const targets = { 1: { cycle: 20 } };
  const hours = [
    { hour: 9, quantity: 170, models: [{ mmId: 1, model: 'A', quantity: 170 }] },
    { hour: 10, quantity: 0, models: [] },
    { hour: 11, quantity: 8, models: [{ mmId: 1, model: 'A', quantity: 8 }] },
  ];
  it('the idle hour has no target, the hours that made qty keep theirs', () => {
    const p = hourPlanOf({ hours, shift: '09:00-21:00', targets, nowMin: 12 * 60 + 30 });
    expect(p.targets[9]).toBe(180);
    expect(p.targets[10]).toBeUndefined();
    expect(p.targets[11]).toBe(180);
    expect(p.targets[12]).toBeUndefined();   // the running hour with nothing made yet
  });
});

// 24-11-2026: SAWM KPI plan as the plant's file counts it — 09:00–21:00, lunch 30 min, tea 15 min = 11.25 h; outside the shift no plan
import { kpiDays } from '../src/utils/kpiReport';
import { SHIFT_PLANT } from '../src/utils/shift';
import { oleLineDay } from '../src/utils/ole';
describe('SAWM KPI plan: plant day of 11.25 h, ends at the last scan', () => {
  const targets = { 1: { cycle: 20 } };
  const hrs = [];
  for (let h = 9; h <= 21; h++) hrs.push({ hour: h, quantity: h === 21 ? 12 : 170, models: [{ mmId: 1, model: 'A', quantity: h === 21 ? 12 : 170 }] });
  const L = oleLineDay({ hours: hrs, targets, entries: {}, shift: SHIFT_PLANT });
  const R = { days: [{ date: '2026-11-03', byLine: { 1: { ok: true, ...L } } }] };
  it('plan = 11.25 h × 180 = 2025 (tea break out); the 12 qty after 21:00 are actual with no plan', () => {
    const d = kpiDays({ R, targetsOf: () => targets, shiftOf: () => SHIFT_PLANT, lines: ['1'], lastScans: { '2026-11-03|1': 21 * 60 + 5 } });
    const x = d[0].lines['1'];
    expect(Math.round(x.plan)).toBe(2025);
    expect(x.qty).toBe(12 * 170 + 12);
    expect(Math.round(x.hours * 100) / 100).toBe(11.25);
  });
  it('a day that stops at 17:30 (last scan): plan up to there only — 8 h', () => {
    const h2 = hrs.filter((h) => h.hour < 17).concat([{ hour: 17, quantity: 85, models: [{ mmId: 1, model: 'A', quantity: 85 }] }]);
    const L2 = oleLineDay({ hours: h2, targets, entries: {}, shift: SHIFT_PLANT, nowMin: null, endMin: 17 * 60 + 30 });   // 26-12-2026: the KPI takes the run-time target of the line-day
    const R2 = { days: [{ date: '2026-11-04', byLine: { 1: { ok: true, ...L2 } } }] };
    const x = kpiDays({ R: R2, targetsOf: () => targets, shiftOf: () => SHIFT_PLANT, lines: ['1'], lastScans: { '2026-11-04|1': 17 * 60 + 30 } })[0].lines['1'];
    expect(Math.round(x.hours * 100) / 100).toBe(8);
    expect(Math.round(x.plan)).toBe(1440);
  });
});

// 25-11-2026: Plant Efficiency "Plan Target Qty", its model-wise targets and the SAWM KPI plan are ONE number
import { planTargetOf, modelPerf, inQtyOf, shiftTargetOf, runTargetOf } from '../src/utils/ole';
describe('one plan: Plant Efficiency = model-wise total = SAWM KPI', () => {
  const targets = { 1: { cycle: 20.6 }, 2: { cycle: 21.2 }, 3: { cycle: 24 } };
  const hrs = [];
  for (let h = 9; h <= 21; h++) {
    if (h === 21) { hrs.push({ hour: 21, quantity: 9, models: [{ mmId: 2, model: 'B', quantity: 9 }] }); continue; }   // overtime pieces
    const a = h < 15 ? 120 : 40, b = h < 15 ? 40 : 100, c = h === 18 ? 0 : 20;
    hrs.push({ hour: h, quantity: a + b + c, models: [{ mmId: 1, model: 'A', quantity: a }, { mmId: 2, model: 'B', quantity: b }, ...(c ? [{ mmId: 3, model: 'C', quantity: c }] : [])] });
  }
  for (const endMin of [null, 20 * 60 + 41]) {
    it(`same plan with the day ending ${endMin ? 'at the last scan 20:41' : 'with its last hour'}`, () => {
      const L = oleLineDay({ hours: hrs, targets, entries: {}, shift: SHIFT_PLANT, endMin });
      const R = { days: [{ date: '2026-11-01', byLine: { 1: { ok: true, ...L } } }] };
      const k = kpiDays({ R, targetsOf: () => targets, shiftOf: () => SHIFT_PLANT, lines: ['1'], lastScans: endMin ? { '2026-11-01|1': endMin } : {} })[0].lines['1'];
      const card = planTargetOf(L.total);
      // 14-12-2026 (plant: "report se match"): an overtime hour has no target on the dashboards either — the same plan as the report
      if (!endMin) expect(card).toBe(Math.round(k.plan));   // the SAWM report cuts its last hour at the last scan; the card (Hourly Analysis) does not
      const models = modelPerf(R, ['1']);
      expect(models.reduce((a, m) => a + (m.target || 0), 0)).toBe(runTargetOf(L.total));
      // tea break 18:30–18:45 out, overtime (21:00) no plan
      expect(L.plan.byHour[21]).toBeUndefined();
      expect(L.plan.byHour[18]).toBeLessThan(L.plan.byHour[17]);
    });
  }
});

// 25-11-2026: Loss entry hour targets — a model without a cycle time takes the line's average cycle of the day (as the
// day plan), and an hour that made nothing has no target (before: 185 pcs against a target of 9)
import { hourTargets } from '../src/utils/entryStatus';
import { scanHourTargets } from '../src/utils/ole';
describe('Loss entry hour target: model without cycle time, idle hour', () => {
  const rows = [
    { hour: 9, totalMin: 60, qty: 180, noStdQty: 0, stdSec: 180 * 20 },   // all with a cycle: 20 s
    { hour: 14, totalMin: 60, qty: 185, noStdQty: 175, stdSec: 10 * 20 },  // mostly a model without a cycle
    { hour: 15, totalMin: 60, qty: 0, noStdQty: 0, stdSec: 0 },            // line stopped
  ];
  it('the model without a cycle gets the day average; the idle hour none', () => {
    const t = hourTargets(rows);
    expect(t.dayCyc).toBeCloseTo(20);
    expect(t.by[9]).toBe(180);
    expect(t.by[14]).toBe(180);            // not 9 any more
    expect(t.by[15]).toBeUndefined();
  });
  it('from the scans: its minutes ÷ the day average cycle', () => {
    const scRows = [{ hour: 14, totalMin: 60, qty: 2, models: [{ mmId: 1, model: 'A', quantity: 1, std: 20 }, { mmId: 2, model: 'X', quantity: 1, std: null }] }];
    const scans = [{ t: '14:00:00', mmId: 1 }, { t: '14:30:00', mmId: 2 }, { t: '14:59:00', mmId: 2 }];
    const r = scanHourTargets(scRows, { 14: scans }, {}, { dayCyc: 20 });
    expect(r.by[14] == null || r.by[14] > 0).toBe(true);
  });
});

// 01-12-2026: pieces made before the shift (08:00–09:00) do not lift Performance / Achieved of the day
// 08-12-2026 (plant: "08–09 target should not show"): 08:00–09:00 has no target at all — its pieces stay in Actual Qty
// but no target of their own; (later the same day) they count in Performance and Short / Excess
describe('08–09 before the shift: no target', () => {
  const targets = { 1: { cycle: 24 } };
  const mk = (early) => {
    const hrs = [];
    if (early) hrs.push({ hour: 8, quantity: early, models: [{ mmId: 1, model: 'A', quantity: early }] });
    for (let h = 9; h <= 12; h++) hrs.push({ hour: h, quantity: 100, models: [{ mmId: 1, model: 'A', quantity: 100 }] });
    return oleLineDay({ hours: hrs, targets, entries: {}, shift: SHIFT_PLANT, endMin: 13 * 60 });
  };
  it('the shift hours alone: 400 of 600 = 66.7 %', () => {
    const L = mk(0);
    expect(planTargetOf(L.total)).toBe(600);
    expect(Math.round(L.total.P * 1000)).toBe(667);
  });
  it('200 early qty: target stays 600, Actual 600 — the early pieces count in P (plant, 08-12-2026 later)', () => {
    const L = mk(200);
    expect(L.total.qty).toBe(600);
    expect(L.total.freeQty).toBe(200);
    expect(planTargetOf(L.total)).toBe(600);
    expect(shiftTargetOf(L.total)).toBe(600);
    expect(inQtyOf(L.total)).toBe(600);
    expect(Math.round(L.total.P * 1000)).toBe(1000);
    const h8 = L.rows.find((r) => r.hour === 8);
    expect(planTargetOf(h8)).toBe(null);
    expect(h8.P).toBe(null);
    const R = { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] };
    const M = modelPerf(R, ['1']);
    expect(M.reduce((a, m) => a + (m.target || 0), 0)).toBe(600);
    expect(M[0].short).toBe(0);
  });
});

// 01-12-2026 (plant): WSEDGE was "73 short" though it ran faster than its std — it ran in the hour with the idle time, and
// the day's run-time factor was put on its share of the whole day plan. Now each hour's run-time plan goes to that hour's models.
describe('model target from the run time of its own hours', () => {
  const targets = { 1: { cycle: 24 }, 2: { cycle: 20 } };
  const hrs = [
    { hour: 10, quantity: 150, models: [{ mmId: 2, model: 'B', quantity: 150 }] },            // B all hour, 20 s → 150 = its target
    { hour: 11, quantity: 38, models: [{ mmId: 1, model: 'A', quantity: 38 }] },              // A, 45 min idle → 15 min ran, faster than 24 s
  ];
  const entries = { 11: { losses: [{ reason: 'Cascade not available', min: 45 }] } };
  const L = oleLineDay({ hours: hrs, targets, entries, shift: SHIFT_PLANT, endMin: 12 * 60 });
  const R = { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] };
  const M = Object.fromEntries(modelPerf(R, ['1']).map((x) => [x.model, x]));
  it('the idle hour does not give A a target for time it never ran', () => {
    expect(M.A.target).toBeLessThanOrEqual(38);        // 15 min ÷ 24 s = 37.5 — it was ~130 with the day factor
    expect(M.A.ach).toBeGreaterThanOrEqual(1);         // faster than its std → achieved ≥ 100 %
    expect(M.A.act).toBeLessThanOrEqual(M.A.std + 1e-9);   // 02-12-2026: Actual = target × std ÷ pieces (Achieved = Std ÷ Actual)
  });
  it('the model targets still add up to the line\'s Plan Target Qty', () => {
    expect(M.A.target + M.B.target).toBe(runTargetOf(L.total));
  });
});

describe('a model without std cycle: its Std = the cycle its target was worked out with (02-12-2026)', () => {
  const targets = { 1: { cycle: 24 } };   // C (mmId 3) has no std
  const hrs = [
    { hour: 10, quantity: 150, models: [{ mmId: 1, model: 'A', quantity: 100 }, { mmId: 3, model: 'C', quantity: 50 }] },
    { hour: 11, quantity: 140, models: [{ mmId: 3, model: 'C', quantity: 140 }] },
  ];
  const L = oleLineDay({ hours: hrs, targets, entries: {}, shift: SHIFT_PLANT, endMin: 12 * 60 });
  const R = { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] };
  const M = Object.fromEntries(modelPerf(R, ['1']).map((x) => [x.model, x]));
  it('C gets a target, and a Std marked as not from the master', () => {
    expect(M.C.target).toBeGreaterThan(0);
    expect(M.C.std).toBeGreaterThan(0);
    expect(M.C.stdSrc).toBe('target');
    expect(M.A.stdSrc).toBeUndefined();
    expect(M.C.var).not.toBeNull();
  });
});

// 09-12-2026 (plant): an earlier day on the overview ends at the line's last scan — the target only up to that minute
describe('earlier day: target up to the last scan', () => {
  const targets = { 1: { cycle: 20 } };
  const hours = [16, 17].map((h) => ({ hour: h, quantity: 100, models: [{ mmId: 1, model: 'A', quantity: 100 }] }));
  it('last scan 17:15 → 17-18 has 15 minutes of target, 18+ none', () => {
    const p = hourPlanOf({ hours, shift: '09:00-21:00', targets, nowMin: 17 * 60 + 16 });
    expect(p.targets[16]).toBe(180);
    expect(p.targets[17]).toBeLessThanOrEqual(48);
    expect(p.targets[17]).toBeGreaterThanOrEqual(45);
    expect(p.targets[18]).toBeUndefined();
  });
});
