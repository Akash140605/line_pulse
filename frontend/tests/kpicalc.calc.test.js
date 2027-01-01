import { describe, it, expect } from 'vitest';
import { KPIS, KPI_GROUPS, kpisOf, collsOfPage, kpiSetupOf, kpiStatus, kpiSubs } from '../src/utils/kpiCatalog';
import { buildKpiContext, computeKpis, shiftOfHour, pmDue, spanMin, firstPass, mergeScanChecks } from '../src/utils/kpiCalc';
import { normModel, nameScore, suggestModels, modelsRan } from '../src/utils/modelAlias';

// 05-12-2026: the 38 KPIs of the plant's list — catalog, calculations, model mapping
describe('KPI catalog', () => {
  it('38 KPIs, Sr 1–38, each on one of the 7 KPI pages', () => {
    expect(KPIS.length).toBe(38);
    expect(KPIS.map((k) => k.sr)).toEqual(Array.from({ length: 38 }, (_, i) => i + 1));
    expect(new Set(KPIS.map((k) => k.id)).size).toBe(38);
    for (const k of KPIS) expect(KPI_GROUPS.some((g) => g.page === k.page)).toBe(true);
    expect(kpisOf('kpiprod').map((k) => k.sr)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(kpisOf('kpisap').map((k) => k.id)).toEqual(['sapord', 'scrappost', 'fgxfer']);
  });
  it('entry lists of a page once each; sidebar parts one per KPI', () => {
    expect(collsOfPage('kpitest')).toEqual(['trace', 'childpart', 'tests', 'fpa']);
    expect(KPIS.every((k) => k.no === k.sr)).toBe(true);
    expect(collsOfPage('kpiman')).toEqual(['manpower', 'deploy']);
    expect(kpiSubs('kpiline')[0]).toEqual(['kpi-takt', '8. CT: Master vs Actual']);
  });
  it('setup: on by default, the admin target over the catalog target', () => {
    expect(kpiSetupOf({}, 'ole')).toEqual({ on: true, target: 85, owner: '' });
    expect(kpiSetupOf({ kpis: { ole: { on: false, target: 80, owner: 'Prod' } } }, 'ole')).toEqual({ on: false, target: 80, owner: 'Prod' });
  });
  it('status against the target, both directions', () => {
    expect(kpiStatus(86, 85, 'up')).toBe('good');
    expect(kpiStatus(82, 85, 'up')).toBe('watch');
    expect(kpiStatus(70, 85, 'up')).toBe('bad');
    expect(kpiStatus(0.4, 0.5, 'down')).toBe('good');
    expect(kpiStatus(0.9, 0.5, 'down')).toBe('watch');
    expect(kpiStatus(2, 0.5, 'down')).toBe('bad');
    expect(kpiStatus(null, 85, 'up')).toBe('none');
    expect(kpiStatus(50, 85, null)).toBe('none');
  });
});

describe('KPI helpers', () => {
  it('shift of an hour, also past midnight', () => {
    const sh = [{ code: 'A', start: '08:00', end: '16:30' }, { code: 'B', start: '16:30', end: '01:00' }];
    expect(shiftOfHour(9, sh)).toBe('A');
    expect(shiftOfHour(16, sh)).toBe('B');   // the middle of the hour (16:30) is B's start
    expect(shiftOfHour(17, sh)).toBe('B');
    expect(shiftOfHour(0, sh)).toBe('B');
    expect(shiftOfHour(3, sh)).toBe('');
  });
  it('PM due in a period', () => {
    expect(pmDue('2026-11-01', 7, '2026-11-01', '2026-11-30')).toBe(5);   // 1, 8, 15, 22, 29
    expect(pmDue('2026-10-01', 30, '2026-11-01', '2026-11-30')).toBe(1);  // 31-10 → 30-11
    expect(pmDue('2026-12-10', 7, '2026-11-01', '2026-11-30')).toBe(0);
    expect(pmDue('', 0, '2026-11-01', '2026-11-30')).toBe(0);
  });
  it('minutes between two times, also past midnight', () => {
    expect(spanMin('10:00', '10:45')).toBe(45);
    expect(spanMin('23:50', '00:20')).toBe(30);
    expect(spanMin('x', '10:00')).toBe(null);
  });
  it('first pass: each serial\'s first try of each test, retests left out', () => {
    const t = [
      { serial: 'S1', test: 'HVIR', result: 'Fail', date: '2026-12-01', at: '1' }, { serial: 'S1', test: 'HVIR', result: 'Pass', date: '2026-12-01', at: '2' },
      { serial: 'S2', test: 'HVIR', result: 'Pass', date: '2026-12-01', at: '1' }, { serial: 'S3', test: 'HVIR', attempt: 'Retest', result: 'Pass', date: '2026-12-01' },
      { serial: 'S1', test: 'Function', result: 'Pass', date: '2026-12-01' },
    ];
    expect(firstPass(t, ['HVIR'])).toEqual({ n: 2, ok: 1, value: 50 });
    expect(firstPass(t, ['Function', 'HVIR']).n).toBe(3);
  });
});

describe('KPI values', () => {
  const R = {
    total: { qty: 1000, planQty: 1100, plannedMin: 600, actualMin: 540, lossMin: 60, stdSec: 30000, rejects: 5, rework: 20, ole: 0.8, A: 0.9, P: 0.92, Q: 0.97 },
    days: [{ date: '2026-12-01', byLine: { 1: { total: { plannedMin: 600, lossMin: 60, qty: 1000 }, rows: [{ hour: 9, qty: 100, planQty: 90, plannedMin: 300, entry: { losses: [{ reason: 'Breakdown', dept: 'Maint', min: 40 }, { reason: 'Material', min: 20 }], rework: [{ reason: 'Scratch', qty: 15 }], rejects: [{ reason: 'Dent', qty: 5 }] } }, { hour: 10, qty: 80, planQty: 90, plannedMin: 300 }, { hour: 8, extra: true, qty: 10, planQty: 10 }] } } }],
  };
  const lines = [{ line: '1', models: [{ mmId: 11, model: 'WTT80DGRG/GRSSWH5GLDE' }, { mmId: 12, model: 'WTT70DLIM5' }],
    dhm: [['2026-12-01', 9, 11, 600], ['2026-12-01', 17, 12, 400], ['2026-11-30', 9, 11, 50]] }];
  const ent = {
    entries: { '2026-12-01|1|9': { losses: [{ reason: 'Breakdown', dept: 'Maint', min: 40 }, { reason: 'Material', min: 20 }], rework: [{ station: 'FQC', model: 'WTT70DLIM5', reason: 'Scratch', qty: 15 }], rejects: [{ model: 'WTT70DLIM5', reason: 'Dent', qty: 5 }] },
      '2026-12-01|2|9': { losses: [{ reason: 'Other line', min: 99 }] } },
    rca: { '2026-12-01|1|loss|Breakdown': { status: 'closed' }, '2026-12-01|1|rework|Scratch': { status: 'submitted' }, '2026-11-30|1|loss|Old': { status: 'closed' } },
    setup: { '2026-12-01|1': { mp: 60 } },
    kpi: { '2026-12-01|1': { date: '2026-12-01', line: 1, otPlan: 30, otUnplan: 0 } },
  };
  const setup = { masters: {
    shifts: [{ code: 'A', start: '08:00', end: '16:30' }, { code: 'B', start: '16:30', end: '01:00' }],
    costs: [{ model: 'wtt70dlim5', material: 4000 }],
    pmplan: [{ machine: 'M1', task: 'Oil', freqDays: 1, from: '2026-12-01' }],
    machines: [{ code: 'M1', line: 1, name: 'Press' }],
    spareparts: [{ code: 'SP1', name: 'Belt', min: 5 }, { code: 'SP2', name: 'Motor', min: 1 }],
  } };
  const recs = {
    manpower: [{ date: '2026-12-01', line: 1, planned: 100, present: 95, normalHrs: 760, otHrs: 40, deployed: 90, skilled: 81, wage: 50000, otCost: 4000 }],
    breakdown: [{ date: '2026-12-01', line: 1, machine: 'M1', reason: 'Motor trip', start: '10:00', attend: '10:10', end: '10:30' }],
    pm: [{ date: '2026-12-01', line: 1, machine: 'M1', task: 'Oil', status: 'Done' }],
    spares: [{ date: '2026-11-20', part: 'SP1', stock: 9 }, { date: '2026-12-01', part: 'SP1', stock: 4, line: 1 }],
    sapord: [{ date: '2026-12-01', line: 1, order: 'PO1', model: 'WTT80DGRG/GRSSWH5GLDE', qty: 800 }],
    scrap: [{ date: '2026-12-01', line: 1, qty: 5, posted: 'Yes' }, { date: '2026-12-01', line: 1, qty: 5, posted: 'No' }],
    fg: [{ date: '2026-12-01', line: 1, model: 'X', qty: 900, posted: 'Yes' }],
    tests: [{ date: '2026-12-01', line: 1, serial: 'S1', test: 'HVIR', result: 'Pass' }, { date: '2026-12-01', line: 1, serial: 'S2', test: 'HVIR', result: 'Fail' }],
    deploy: [{ date: '2026-12-01', line: 1, station: 'ST1', std: 4, actual: 3 }],
    stationct: [{ date: '2026-12-01', line: 1, station: 'ST1', cycleSec: 30, taktSec: 33 }, { date: '2026-12-01', line: 1, station: 'ST2', cycleSec: 36 }],
  };
  const plans = { '2026-12-01': { rows: [{ line: 1, model: 'WTT80DGRG / GRSSWH5GLDE', plan: 700 }, { line: 1, model: 'WTT70DLIM5', plan: 300 }, { line: 2, model: 'Z', plan: 999 }] } };
  const X = buildKpiContext({ R, lines, ent, ids: ['1'], start: '2026-12-01', end: '2026-12-01', recs, setup, plans, rate: 65, reworkRs: 55 });
  const K = computeKpis(X);
  it('production', () => {
    expect(K.tva.value).toBe(100);                                          // 1000 of the Assembly Plan 1000 (line 2 not counted)
    expect(K.hourly.value).toBe(50);                                        // 9: 100 ≥ 90, 10: 80 < 90 (the extra hour left out)
    expect(K.shift.top).toEqual([{ name: 'A', qty: 600 }, { name: 'B', qty: 400 }]);
    expect(K.modelwise.top[0]).toEqual({ name: 'WTT80DGRG/GRSSWH5GLDE', qty: 600 });   // 30-11 not in the period
    expect(K.lineeff.value).toBeCloseTo((30000 / 60 / 600) * 100);
    expect(K.uph.value).toBeCloseTo(1000 / 10);                              // 26-12-2026: every piece ÷ the planned hours (600 min), as the UPH page — not ÷ the running hours
    expect(K.schedule.value).toBe(90);                                      // min(600, 700) + min(400, 300) = 900 of 1000 (names matched without spaces)
  });
  it('line performance and quality', () => {
    // 01-01-2027 (plant: "takt bhi master wala hi CT hai"): the takt of 33 s typed in the time study no longer counts
    expect(K.takt.value).toBe(null);                                         // these models have no cycle time in the Model master
    const K2 = computeKpis({ ...X, takt: [{ line: '1', model: 'A', qty: 600, act: null, std: 30 }, { line: '1', model: 'B', qty: 400, act: null, std: 25 }] });
    expect(K2.takt.value).toBeCloseTo((36 / 28) * 100);                      // slowest station ST2 36 s vs the master's 28 s
    expect(K2.takt.detail).toContain('ST2 36 s vs takt 28.00 s (Model master)');
    expect(K.lossmin.value).toBe(60);
    expect(K.lossmin.top[0].name).toBe('Breakdown');                         // line 2's loss not counted
    expect(K.lossrs.value).toBeCloseTo((60 / 60) * 60 * 65);
    expect(K.ole.value).toBeCloseTo(80);
    expect(K.fpy.value).toBe(50);                                            // test results win over the entries
    expect(K.rejpct.value).toBeCloseTo(0.5);
    expect(K.rwkpct.value).toBeCloseTo(2);
    expect(K.defects.top.map((d) => d.name)).toEqual(['Scratch', 'Dent']);
    expect(K.rca.value).toBe(25);                                            // 31-12-2026: closed 1 ÷ needed 4 (Breakdown, Material, Scratch, Dent), as the RCA dashboard
    expect(K.copq.value).toBe(20 * 55);                                      // 15-12-2026: COPQ = rework × ₹ 55 conversion cost only
  });
  it('testing, manpower, maintenance, SAP', () => {
    expect(K.hvir.value).toBe(50);
    expect(K.functest.value).toBe(null);
    expect(K.trace.value).toBeCloseTo(0.2);                                   // 2 serials of 1000 pcs
    expect(K.upmh.value).toBeCloseTo(1000 / 800);
    expect(K.manstation.value).toBe(75);
    expect(K.skill.value).toBe(90);
    expect(K.absent.value).toBe(5);
    expect(K.ot.value).toBeCloseTo(40 / 760 * 100);
    expect(K.labourcost.value).toBe(54);
    expect(K.bdpct.value).toBeCloseTo(30 / 600 * 100);
    expect(K.mtbf.value).toBe(9);
    expect(K.mttr.value).toBe(20);                                           // attended 10:10 → running 10:30
    expect(K.pm.value).toBe(100);
    expect(K.spares.value).toBe(1);                                          // SP1 last count 4 ≤ 5; SP2 never counted
    expect(K.sapord.value).toBe(75);                                         // 600 MES pcs of an order of 800
    expect(K.scrappost.value).toBe(50);
    expect(K.fgxfer.value).toBe(90);
  });
  it('no entries: the scans-only KPIs still work, the entry KPIs say so', () => {
    const Y = computeKpis(buildKpiContext({ R, lines, ent: {}, ids: ['1'], start: '2026-12-01', end: '2026-12-01' }));
    expect(Y.fpy.value).toBeCloseTo(97.5);                                   // 1000 − 20 − 5
    expect(Y.absent.value).toBe(null);
    expect(Y.absent.detail).toMatch(/No attendance/);
    expect(Y.tva.value).toBeCloseTo(1000 / 1100 * 100);                      // hour plan when there is no Assembly Plan
    expect(Object.keys(Y).length).toBe(38);
  });
});

describe('scan checks (line database)', () => {
  const sc = [
    { line: '1', ok: true, scans: { n: 900, serials: 899, linked: 900 }, refused: 100, cats: { part: 60, carton: 20, dup: 15, length: 4, hvir: 1, other: 0 }, catNames: { part: 'Wrong part / component', carton: 'Carton label mismatch', dup: 'Serial scanned twice', length: 'Wrong barcode (length)', hvir: 'HVIR not tested (blocked)', other: 'Other' },
      messages: [{ msg: 'Component and Model do not match.', cat: 'part', n: 60 }], models: [{ model: 'A', n: 70 }], recent: [{ id: '1', t: '2026-12-01 10:00:00', model: 'A', code: 'X', msg: 'm', cat: 'part' }] },
    { line: '2', ok: true, scans: { n: 100, serials: 100, linked: 90 }, refused: 0, cats: {}, messages: [], models: [], recent: [{ id: '2', t: '2026-12-01 11:00:00', model: 'B', code: 'Y', msg: 'm', cat: 'dup' }] },
    { line: '3', ok: false, error: 'not answering' },
  ];
  it('lines put together; a line that did not answer left out', () => {
    const m = mergeScanChecks(sc);
    expect([m.n, m.linked, m.refused, m.cats.part, m.lines]).toEqual([1000, 990, 100, 60, ['1', '2']]);
    expect(m.recent.map((r) => r.line)).toEqual(['2', '1']);                  // newest first
    expect(mergeScanChecks(sc, new Set(['2'])).n).toBe(100);
    expect(mergeScanChecks([])).toBe(null);
  });
  it('traceability and poka-yoke from the scans', () => {
    const K = computeKpis(buildKpiContext({ R: { total: { qty: 1000 } }, ids: ['1', '2'], start: '2026-12-01', end: '2026-12-01', scan: sc }));
    expect(K.trace.value).toBe(99);                                          // 990 linked of 1000
    // 15-12-2026: the line scanner's refusals (carton / serial / barcode) are no child part scan — hardware pending
    expect(K.childpart.value).toBe(null);
    expect(K.childpart.detail).toContain('hardware pending');
    expect(K.hvir.detail).toMatch(/HVIR interlock sent back 1 qty/);
  });
});

describe('model mapping', () => {
  it('names compared without case, spaces and signs', () => {
    expect(normModel('WTT12UEA\\BKSSDG5GTDA')).toBe(normModel('wtt12uea/bkssdg5gtda'));
    expect(normModel(' 70DLIM 5 ')).toBe('70DLIM5');
  });
  it('a written name scores its MES model highest', () => {
    expect(nameScore('WTT90UDX/GTD', 'WTT90UDX/BKGR4KGTD')).toBeGreaterThan(nameScore('WTT90UDX/GTD', 'WTT70DLIM5'));
    expect(nameScore('70DLIM 5', 'WTT70DLIM5')).toBeGreaterThan(70);
    expect(nameScore('10 KG', 'WTT70DLIM5')).toBeLessThan(20);
  });
  it('a model that ran on the same line-days comes first', () => {
    const cands = [
      { model: 'RMSA1005REALME', qty: 300, lines: ['1'], days: ['2026-11-16|1', '2026-11-17|1'] },
      { model: 'RMSA855REALME', qty: 900, lines: ['1'], days: ['2026-11-20|1'] },
      { model: 'WTT70DLIM5', qty: 5000, lines: ['2'], days: ['2026-11-16|2'] },
    ];
    const s = suggestModels({ name: '1005 NNNHS', lines: ['1'], days: ['2026-11-16|1', '2026-11-17|1'] }, cands);
    expect(s[0].model).toBe('RMSA1005REALME');
    expect(s[0].sameDays).toBe(100);
  });
  it('models that ran, from the scans', () => {
    const r = modelsRan([{ line: '2', models: [{ mmId: 1, model: 'A' }], dhm: [['2026-11-16', 9, 1, 10], ['2026-11-17', 9, 1, 5], ['2026-11-17', 9, 9, 3]] }]);
    expect(r).toEqual([{ model: 'A', qty: 15, lines: ['2'], days: ['2026-11-16|2', '2026-11-17|2'] }]);
  });
  it('08-12-2026: the MES station scans give FPY, traceability, child part and the test KPIs', () => {
    const tr = { trace: { value: 98, ok: 49, n: 50 }, childpart: { value: 99, ok: 297, n: 300 }, functest: { value: 95, ok: 19, n: 20 }, hvir: { value: 100, ok: 40, n: 40 }, leak: { value: null, ok: 0, n: 0 },
      tests: { FT: { ok: 19, n: 20 }, HVIR1: { ok: 20, n: 20 }, HVIR2: { ok: 20, n: 20 } } };
    const K = computeKpis(buildKpiContext({ R: { total: { qty: 1000 } }, ids: ['1'], start: '2026-12-01', end: '2026-12-01', trace: tr }));
    expect(K.fpy.value).toBeCloseTo(98.33, 1);
    expect(K.fpy.detail).toMatch(/MES stations/);
    expect(K.trace.value).toBe(98);
    expect(K.childpart.value).toBe(99);
    expect(K.functest.value).toBe(95);
    expect(K.hvir.value).toBe(100);
    expect(K.leak.value).toBe(null);
  });
});

import { hvirKpiOf } from '../src/utils/kpiCalc';
describe('KPI 21 HVIR from the tester', () => {
  it('all lines: the total; one line: its own tests', () => {
    const S = { total: 40, fail: 2, byLine: [{ k: '1', n: 23, fail: 0 }, { k: '2', n: 17, fail: 2 }] };
    expect(hvirKpiOf(S)).toMatchObject({ n: 40, pass: 38, fail: 2 });
    expect(hvirKpiOf(S, ['2'])).toMatchObject({ n: 17, pass: 15, fail: 2 });
    expect(hvirKpiOf(null)).toBe(null);
  });
});

// 15-12-2026 (plant: "breakdown jo maintenance ke department me line 1, 2 ke log ja rahe hain woh show hon")
describe('breakdowns from the losses written to Maintenance', () => {
  const ent = { entries: {
    '2026-12-01|1|10': { losses: [{ reason: 'Conveyor breakdown', dept: 'Maint', min: 20 }, { reason: 'Model change', dept: 'Prod', min: 15 }] },
    '2026-12-01|2|11': { losses: [{ reason: 'Jig not working', min: 10 }] },   // no department written: the reason says Maint
  } };
  const R = { total: { qty: 1000, plannedMin: 600, actualMin: 560 }, days: [] };
  it('every Maintenance loss is a breakdown; a ticket of the same line-day is used instead', () => {
    const K = computeKpis(buildKpiContext({ R, ent, ids: ['1', '2'], start: '2026-12-01', end: '2026-12-01' }));
    expect(K.bdreasons.list.map((r) => [r.line, r.reason, r.down, r.src])).toEqual([['1', 'Conveyor breakdown', 20, 'Loss entry'], ['2', 'Jig not working', 10, 'Loss entry']]);
    expect(K.mttr.value).toBe(15);
    const T = computeKpis(buildKpiContext({ R, ent, ids: ['1', '2'], start: '2026-12-01', end: '2026-12-01', recs: { breakdown: [{ date: '2026-12-01', line: 1, reason: 'Conveyor motor', start: '10:00', end: '10:30' }] } }));
    expect(T.bdreasons.list.map((r) => [r.line, r.src, r.down])).toEqual([['1', 'Ticket', 30], ['2', 'Loss entry', 10]]);
  });
});
