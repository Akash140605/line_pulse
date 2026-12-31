import { describe, it, expect } from 'vitest';
import { oleLineDay, lossSummary, issuesOf } from '../src/utils/ole';
import { uphDay } from '../src/utils/lossCost';
import { kpiAgg } from '../src/utils/kpiDash';
import { lineVals } from '../src/utils/kpiReport';
import { dayCompare, buildTargetDay } from '../src/utils/targets';
import { otPaid, lineDayMh, morningOf } from '../src/utils/otScan';
import { labourCost } from '../src/utils/labourCost';
import { aiFindings } from '../src/utils/aiFindings';
import { deptName } from '../src/utils/deptRules';
import { companyName } from '../src/utils/company';

// 31-12-2026 (full check): what is written after the line's last scan counts; one UPH, one OT, one absent, one target of the day
const M = (q) => [{ mmId: 1, model: 'A', quantity: q }];
const T = { 1: { cycle: 20 } };
const shift = { start: '09:00', end: '16:56', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };   // a finished day closes at its last scan
const hours = [9, 10, 11, 12, 13, 14, 15, 16].map((h) => ({ hour: h, quantity: h === 13 ? 90 : h === 16 ? 160 : 180, models: M(h === 13 ? 90 : h === 16 ? 160 : 180) }));

describe('entries written in an hour after the last scan', () => {
  const plain = oleLineDay({ hours, targets: T, shift, endMin: 16 * 60 + 56 });
  const D = oleLineDay({ hours, targets: T, shift, endMin: 16 * 60 + 56, entries: {
    17: { losses: [{ reason: 'Base Moulding online', dept: 'Moulding production', min: 13 }], rework: [{ reason: 'Brake rod', qty: 3, dismantle: 1 }] },
    8: { losses: [{ reason: 'Start late', min: 10 }] } } });
  it('the idle minutes are added to the planned time, run time and target stay', () => {
    expect([D.total.plannedMin - plain.total.plannedMin, D.total.lossMin]).toEqual([13, 13]);
    expect([D.total.actualMin, D.total.planQty]).toEqual([plain.total.actualMin, plain.total.planQty]);
    expect(D.total.A).toBeCloseTo(plain.total.actualMin / (plain.total.plannedMin + 13), 6);
  });
  it('the reworked and dismantled pieces count in Quality', () => { expect([D.total.rework, D.total.dismantle]).toEqual([3, 1]); });
  it('the hour is a row of the day; minutes before the shift opens are no planned time', () => {
    expect(D.rows.find((r) => r.hour === 17)).toMatchObject({ future: false, afterLast: false, plannedMin: 13, lossMin: 13, qty: 0 });
    expect(D.rows.find((r) => r.hour === 8).plannedMin).toBe(0);
  });
});

describe('a stop longer than the minutes up to the last scan', () => {
  // today: the last scan is at 14:10, 45 min of breakdown written in 14–15 and 60 in 15–16
  const h2 = hours.filter((h) => h.hour <= 14).map((h) => (h.hour === 14 ? { ...h, quantity: 30, models: M(30) } : h));
  const D = oleLineDay({ hours: h2, targets: T, shift: { ...shift, end: '21:00' }, nowMin: 14 * 60 + 10, entries: {
    14: { losses: [{ reason: 'Power cut', min: 45 }] }, 15: { losses: [{ reason: 'Power cut', min: 60 }] } } });
  const r14 = D.rows.find((r) => r.hour === 14), r15 = D.rows.find((r) => r.hour === 15);
  it('the running part keeps its time and its target', () => { expect([r14.plannedMin, r14.lossMin, r14.actualMin, r14.planQty]).toEqual([55, 45, 10, 30]); });
  it('the hour that made nothing is all idle', () => { expect([r15.plannedMin, r15.lossMin, r15.actualMin, r15.planQty || 0, r15.future]).toEqual([60, 60, 0, 0, false]); });
  it('never more than the hour', () => {
    const x = oleLineDay({ hours: h2, targets: T, shift: { ...shift, end: '21:00' }, nowMin: 14 * 60 + 10, entries: { 14: { losses: [{ reason: 'Power cut', min: 58 }] } } });
    expect(x.rows.find((r) => r.hour === 14).plannedMin).toBe(60);
  });
});

describe('one number on every page', () => {
  const L = oleLineDay({ hours, targets: T, shift, endMin: 16 * 60 + 56, entries: { 10: { losses: [{ reason: 'X', min: 6 }] } } });
  it('UPH target and actual of the KPI pages = the UPH page (uphDay)', () => {
    const U = uphDay(L), x = { qty: L.total.qty, plan: L.total.planQty, hours: 7, spanH: 7, uphH: U.hours, uphTgt: U.target, mp: 100, rty: 0.98 };
    const k = kpiAgg([x, x]), v = lineVals(x);
    expect(k.uphT).toBeCloseTo(U.tgt, 6); expect(k.uphA).toBeCloseTo(U.ach, 6); expect(v.uphT).toBeCloseTo(U.tgt, 6); expect(v.uphA).toBeCloseTo(U.ach, 6);
    expect(k.manHours).toBeCloseTo(2 * U.hours * 100, 6); expect(k.upphA).toBeCloseTo((2 * L.total.qty) / k.manHours, 6);
  });
  it('the department of a reason = the one with the most minutes', () => {
    const rows = [{ hour: 9, entry: { losses: [{ reason: 'Tub Shortage', dept: 'Moulding', min: 3 }] } }, { hour: 10, entry: { losses: [{ reason: 'Tub Shortage', dept: 'Moulding Store', min: 13 }] } }];
    expect(lossSummary(rows).reason[0]).toMatchObject({ name: 'Tub Shortage', dept: 'Moulding Store', value: 16 });
    expect(issuesOf([{ date: '2026-12-30', byLine: { 4: { rows } } }])[0].dept).toBe('Moulding Store');
  });
  it('the day of the target board: every piece against the sum of the hour targets', () => {
    const day = buildTargetDay({ hours: [{ hour: 8, quantity: 31, models: M(31) }, ...hours], shift, targets: T });
    const c = dayCompare(day);
    expect(c).toMatchObject({ early: 31, noStd: 0, qty: L.total.qty + 31 });
    expect(c.plan).toBe(day.rows.reduce((a, r) => a + (r.plan > 0 ? Math.round(r.plan) : 0), 0));
    expect(c.pct).toBeCloseTo((c.qty / c.plan) * 100, 6);
  });
  it('a profit names the line that earned most', () => {
    const line = (l, pl) => ({ line: l, qty: 100, target: 90, ach: 1.1, ole: 1, pl });
    const F = aiFindings({ total: { qty: 200, target: 180, ach: 1.1, pl: -6814, idle: 0, run: 0, rework: 0 }, lines: [line('2', -7295), line('4', 481)], reasons: [], defects: [], slow: [], hours: new Map() });
    expect(F.points.find((p) => p.key === 'pl').text).toContain('Most from Line 2 (₹7,295); Line 4 lost ₹481.');
  });
});

describe('OT as the shift rules pay it', () => {
  it('none under 45 min, then to the nearest half hour', () => { expect([44, 45, 74, 75, 105, 120].map(otPaid)).toEqual([0, 1, 1, 1.5, 2, 2]); });
  const su = { mp: 100, start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ start: '17:30', end: '17:45' }] };
  it('the Morning entry: paid OT beside the hours worked', () => { expect(morningOf(su, '17:30', 19 * 60 + 30)).toMatchObject({ otPer: 2, otPaidHrs: 200, otHrs: 175, normalHrs: 800 }); });
  const sh = { start: 540, end: 1207, lunchStart: 780, lunchEnd: 810, breaks: [{ from: 1050, to: 1065 }] };
  it('a line-day without a Morning entry has its OT too (std manpower)', () => {
    expect(lineDayMh(null, { shift: sh, lastScanMin: 1207 }, 98, '17:30')).toMatchObject({ src: 'Std manpower', mp: 98, normalMh: 784, otMh: 245 });
    const L = labourCost({ days: [{ date: '2026-12-31', byLine: { 3: { total: { qty: 1820, plannedMin: 622 }, shift: sh, lastScanMin: 1207 } } }], ids: ['3'], wages: [{ perHour: 65 }], stdMp: { 3: 98 }, otFrom: '17:30' });
    expect(L.rows[0]).toMatchObject({ normalMh: 784, otMh: 245, cost: 784 * 65 + 245 * 130 });
    expect(L.total.upmh).toBeCloseTo(1820 / ((98 * 622) / 60), 6);   // units per man-hour: hours worked
  });
});

describe('one name per department and company (31-12-2026)', () => {
  it('the spellings of a department', () => {
    expect(['Moulding production', 'Production Assy', 'production', 'Maintenance', 'moulding  store', 'Store moulding', 'Feeding store'].map(deptName))
      .toEqual(['Moulding Production', 'Prod', 'Prod', 'Maint', 'Moulding Store', 'Moulding Store', 'Feeding store']);
  });
  it('the spellings of a company', () => {
    expect(['KANSTAR', ' kenstar', 'TELSTONE', 'RENTMOJO', 'Samsung', ''].map(companyName)).toEqual(['KENSTAR', 'KENSTAR', 'TELESTONE', 'RENT MOJO', 'SAMSUNG', '']);
  });
});
