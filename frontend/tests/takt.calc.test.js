import { describe, it, expect } from 'vitest';
import { taktFromStations, taktOfMaster } from '../src/utils/kpiCalc';

// 09-12-2026: Takt vs cycle from the station master (Line 2 layout)
describe('takt from the station master', () => {
  const masters = { stations: [
    { line: 2, code: 'MAIN-MP27', name: 'HVIR 1', stdSec: 20, stdMan: 1 },
    { line: 2, code: 'MAIN-MP19', name: 'Wiring', stdSec: 40, stdMan: 3 },
    { line: 2, code: 'CP-MP7', name: 'Fix CP', stdSec: 26, stdMan: 2 },
    { line: 2, code: 'MAIN-AUTO1', name: 'Transfer', stdMan: 0 },
  ] };
  // 01-01-2027 (plant: "takt bhi master wala hi CT hai"): takt = the Model master's cycle time of the models made
  const takt = [{ line: '2', model: 'A', qty: 1200, std: 20 }, { line: '2', model: 'B', qty: 400, std: 24 }, { line: '2', model: 'C', qty: 100, std: null }, { line: '1', model: 'A', qty: 1000, std: 25 }];
  it('the takt of a line = the master cycle of its models, qty-weighted; a model without one does not count', () => {
    expect(taktOfMaster({ takt }, '2')).toBe(21); expect(taktOfMaster({ takt }, 1)).toBe(25);
    expect(taktOfMaster({ takt })).toBeCloseTo((1200 * 20 + 400 * 24 + 1000 * 25) / 2600);
    expect(taktOfMaster({ takt }, '3')).toBe(null); expect(taktOfMaster({})).toBe(null);
  });
  it('bottleneck = std time ÷ MPs against the master takt — the plan of the day does not change it', () => {
    const one = [{ line: '2', model: 'A', qty: 1700, std: 20 }];
    const t = taktFromStations({ masters, takt: one, perLine: { 2: { plannedMin: 600, qty: 1700, plan: 1800 } } });
    expect(t.value).toBe(100);   // 20 s vs the master's 20 s
    expect(taktFromStations({ masters, takt: one, perLine: { 2: { plannedMin: 600, qty: 1700, plan: 900 } } }).value).toBe(100);
    expect(t.detail).toContain('takt 20.00 s (Model master)');
    expect(t.detail).toContain('MAIN-MP27');
    expect(t.top[0].qty).toBe(20); expect(t.top.find((x) => x.name.startsWith('MAIN-MP19')).qty).toBe(13.3);
  });
  it('a line without stations is left out; nothing → null', () => {
    expect(taktFromStations({ masters, takt, perLine: { 1: { plannedMin: 600, qty: 1000, plan: 0 } } })).toBe(null);
    expect(taktFromStations({ masters, takt: [], perLine: { 2: { plannedMin: 600, qty: 1000, plan: 0 } } })).toBe(null);   // no master cycle: no takt
    expect(taktFromStations({ masters: {}, perLine: {} })).toBe(null);
  });
});

import { computeKpis } from '../src/utils/kpiCalc';
describe('test KPIs from the line rework entries (no test entries)', () => {
  const base = { masters: {}, qty: 1000, rec: { tests: [], manpower: [], deploy: [], stationct: [], trace: [], childpart: [], fpa: [], breakdown: [], pm: [], spares: [], sapord: [], scrap: [], fg: [] }, allSpares: [],
    hours: [], byShift: new Map(), byModel: new Map(), lossBy: new Map(), defBy: new Map(), mdBy: new Map(), rejBy: new Map(), ids: ['2'], perLine: {} };
  it('Functional and Leakage stations give the first-time pass', () => {
    const o = computeKpis({ ...base, stBy: new Map([['Functional', { qty: 30 }], ['Leakage Inspection', { qty: 10 }]]) });
    expect(o.functest.value).toBe(97); expect(o.leak.value).toBe(99); expect(o.hvir.value).toBe(null);
    expect(o.functest.detail).toContain('Functional');
  });
});

import { buildKpiContext } from '../src/utils/kpiCalc';
describe('manpower KPIs from the Morning entry', () => {
  const R = { total: { qty: 1700 }, days: [{ date: '2026-12-08', byLine: { 2: { total: { qty: 1700, plannedMin: 600 } } } }] };
  const ent = { setup: { '2026-12-08|2': { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ start: '18:30', end: '18:45' }], mp: 98 } } };
  const X = buildKpiContext({ R, ent, ids: ['2'], start: '2026-12-08', end: '2026-12-08', stdMp: { 2: 101 } });
  const o = computeKpis(X);
  it('absenteeism and man / station against the std manpower', () => {
    expect(Math.round(o.absent.value * 100) / 100).toBe(2.97); expect(Math.round(o.manstation.value * 10) / 10).toBe(97);
  });
  it('OT % = paid OT hours ÷ normal hours (18:00–21:00 less tea = 2:45 → 3 h by the shift rule, 31-12-2026)', () => {
    expect(X.morning.normalMh).toBeCloseTo(98 * 8.5); expect(X.morning.otMh).toBeCloseTo(98 * 3);
    expect(Math.round(o.ot.value * 10) / 10).toBe(35.3);
  });
});
