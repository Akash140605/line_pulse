import { describe, it, expect } from 'vitest';
import { lineTimeRs, reworkRate, DEFAULT_REWORK_RS, rs, rsShort, frozenMp, frozenOf, upphNow, FREEZE_MP, lossTree, stdMpOf } from '../src/utils/lossCost';

const hpr = { rate: 65, otFrom: '18:00', otX: 2 };
// the day total as oleLineDay gives it: run minutes and P = made ÷ the plan of the run time (09-12-2026: Performance ₹ follows P)
const day = (date, rows, speedMin = 0, qty = 100) => {
  const actualMin = rows.reduce((a, r) => a + Math.max(0, (r.plannedMin || 0) - (r.lossMin || 0)), 0);
  const planQty = rows.reduce((a, r) => a + (r.plannedMin > 0 && r.shiftPlanQty ? (r.shiftPlanQty * Math.max(0, r.plannedMin - (r.lossMin || 0))) / r.plannedMin : 0), 0);
  return { date, byLine: { 1: { rows, total: { speedMin, qty, actualMin, planQty, Praw: planQty > 0 ? qty / planQty : null } } } };
};

describe('loss in rupees (UPPH gap)', () => {
  it('rework rate: 55 unless the admin sets another (0 is a rate too)', () => {
    expect(DEFAULT_REWORK_RS).toBe(55);
    expect([reworkRate(null), reworkRate({}), reworkRate({ rework: 70 }), reworkRate({ rework: 0 }), reworkRate({ rework: 'x' })]).toEqual([55, 55, 70, 0, 55]);
  });
  // 01-12-2026: the time loss by the UPPH gap — man-hours × (1 − made ÷ target) × ₹ 65
  const hrs = (list) => list.map(([hour, plannedMin, plan, lossMin = 0]) => ({ hour, plannedMin, shiftPlanQty: plan, lossMin }));
  it('UPPH gap: 2 h × 40 people, 200 made of a target of 250 → 80 man-hours × 20 % × ₹ 65', () => {
    const R = { days: [day('2026-11-02', hrs([[10, 60, 125, 30], [11, 60, 125, 30]]), 0, 200)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 40 } }, hpr);
    expect(x.mh).toBe(80); expect(x.target).toBe(250);
    expect(Math.round(x.tgtUpph * 1000) / 1000).toBe(3.125); expect(x.achUpph).toBe(2.5);
    expect(Math.round(x.availRs + x.perfRs)).toBe(1040);   // (3.125 − 2.5) × 80 ÷ 3.125 × 65 = (250 − 200) ÷ 3.125 × 65
    // 01-12-2026: Availability = the man-hours the line stood: 60 idle min ÷ 60 × 40 people × ₹ 65; Performance = the rest of the
    // gap — minus: in the hour it ran it made 200 against a run-time target of 125 (it made up 36 of the 60 idle minutes)
    expect(Math.round(x.availRs)).toBe(2600); expect(Math.round(x.perfRs)).toBe(-1560); expect(Math.round(x.perfMin)).toBe(-36);
    expect(x.idleMin).toBe(60); expect(x.noMpMin).toBe(0);
  });
  it('Availability = idle minutes ÷ 60 × manpower × ₹; Performance = the rest of the gap (lost while running)', () => {
    const R = { days: [day('2026-11-02', hrs([[10, 60, 100, 15]]), 45, 50)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 20 } }, hpr);
    expect(Math.round(x.availRs + x.perfRs)).toBe(650);    // 20 man-hours × 50 % × 65
    expect(Math.round(x.availRs)).toBe(325); expect(Math.round(x.perfRs)).toBe(325);   // 15 min × 20 people × 65 ÷ 60 · 650 − 325
    expect(Math.round(x.perfMin)).toBe(15);   // the same ₹ as line minutes
    // the same idle time costs the same, whatever was made
    const y = lineTimeRs({ days: [day('2026-11-02', hrs([[10, 60, 100, 15]]), 0, 70)] }, 1, { '2026-11-02|1': { mp: 20 } }, hpr);
    expect(Math.round(y.availRs)).toBe(325); expect(Math.round(y.availRs + y.perfRs)).toBe(390);   // 20 × 30 % × 65
  });
  it('made more than the target: a gain (minus), so the days add up to the period; no overtime factor', () => {
    const R = { days: [day('2026-11-02', hrs([[18, 60, 100, 0]]), 0, 120)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr);
    expect(Math.round(x.availRs + x.perfRs)).toBe(-130); expect(x.availRs).toBe(0); expect(x.achUpph).toBe(12);   // (100 − 120) ÷ 10 × 65
    expect(Math.round(x.days[0].timeRs)).toBe(-130);
  });
  it('Performance ₹ follows the OLE P: P 100.7 % is a profit, never a loss (09-12-2026)', () => {
    const d = day('2026-11-02', hrs([[10, 60, 100, 0]]), 0, 95); d.byLine[1].total.Praw = 1.007;
    const x = lineTimeRs({ days: [d] }, 1, { '2026-11-02|1': { mp: 10 } }, hpr);
    expect(x.perfRs).toBeLessThan(0); expect(Math.round(x.perfMin * 100) / 100).toBe(-0.42);   // 60 min × (1 − 1.007)
    const e = day('2026-11-02', hrs([[10, 60, 100, 0]]), 0, 95); e.byLine[1].total.Praw = 0.95;
    expect(lineTimeRs({ days: [e] }, 1, { '2026-11-02|1': { mp: 10 } }, hpr).perfRs).toBeGreaterThan(0);
  });
  it("the period's UPPH only from days with both man-hours and a target", () => {
    const R = { days: [day('2026-11-02', hrs([[10, 60, 100, 0]]), 0, 80), day('2026-11-03', [{ hour: 10, plannedMin: 0 }], 0, 500)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 }, '2026-11-03|1': { mp: 10 } }, hpr);
    expect([x.mh, x.target, x.made]).toEqual([10, 100, 80]); expect(x.achUpph).toBe(8);   // not (80 + 500) ÷ 10
  });
  it('no target that day: only the idle time is costed', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, plannedMin: 60, lossMin: 30 }], 0, 40)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr);
    expect(Math.round(x.availRs)).toBe(325); expect(x.perfRs).toBe(0); expect(Math.round(x.days[0].timeRs)).toBe(325);
  });
  it('an hour that made nothing has no plan of its own: the day target covers it at the pace of the other hours', () => {
    const R = { days: [day('2026-11-02', [...hrs([[10, 60, 100, 0]]), { hour: 11, plannedMin: 60, lossMin: 60 }], 0, 100)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr);
    expect(x.target).toBe(200); expect(Math.round(x.availRs)).toBe(650);   // 20 man-hours × 50 % × 65
  });
  it('a day without a Morning entry is costed with the line\'s average manpower of the period (estimated)', () => {
    const R = { days: [day('2026-11-02', hrs([[10, 60, 100, 30]]), 15, 50), day('2026-11-03', hrs([[10, 60, 100, 60]]), 0, 0)] };
    const x = lineTimeRs(R, 1, { '2026-11-03|1': { mp: 10 } }, hpr);
    expect(x.idleMin).toBe(90); expect(x.noMpMin).toBe(0); expect(x.estMin).toBe(45);
    expect(Math.round(x.availRs + x.perfRs)).toBe(975);     // day 1: 10 × 1 h × 50 % × 65 = 325 · day 2: 10 × 1 h × 100 % × 65 = 650
    expect(x.days.map((d) => [d.date, d.mp, d.est])).toEqual([['2026-11-02', 10, true], ['2026-11-03', 10, false]]);
  });
  it('standard manpower (off unless switched on, 26-12-2026 — the Morning entry counts): switched on, the fixed head count is used instead', () => {
    expect(FREEZE_MP).toEqual({ 1: 102, 2: 104, 3: 98, 4: 96 });
    // off unless the admin switches it on: the Morning entry's manpower is used
    expect([frozenOf(null, 1), frozenOf({}, '2'), frozenOf({ freeze: false }, 1), frozenOf({ freeze: true }, 1), frozenOf({ freeze: true }, '2'), frozenOf({ freeze: true, mp: { 4: 95 } }, 4)]).toEqual([null, null, null, 102, 104, 95]);
    expect(frozenMp({ freeze: false })).toBe(null); expect(frozenMp(null)).toBe(null); expect(frozenMp({})).toBe(null); expect(frozenMp({ freeze: true })).toEqual(FREEZE_MP);
    // the standard head count stays known (a day without a Morning entry, the KPIs) whatever the switch says
    expect([stdMpOf({}, 1), stdMpOf({ freeze: false, mp: { 2: 110 } }, 2), stdMpOf(null, 4)]).toEqual([102, 110, 96]);
    const R = { days: [day('2026-11-02', hrs([[10, 60, 100, 30]]), 0, 50)] };
    const x = lineTimeRs(R, 1, { '2026-11-02|1': { mp: 40 } }, hpr, 99);
    expect(x.mh).toBe(99); expect(Math.round(x.availRs)).toBe(3218);   // 99 man-hours × 50 % × 65 (the Morning entry said 40)
    expect(x.days[0].mp).toBe(99); expect(x.days[0].est).toBe(false);
  });
  it('live: UPPH and the UPPH-gap loss so far today', () => {
    const u = upphNow({ made: 180, target: 200, hours: 2, mp: 99, rate: 65 });
    expect(u.mh).toBe(198); expect(Math.round(u.tgtUpph * 100) / 100).toBe(1.01); expect(Math.round(u.achUpph * 100) / 100).toBe(0.91);
    expect([u.tgtUph, u.achUph]).toEqual([100, 90]); expect(Math.round(u.lossRs)).toBe(1287);   // 198 × 10 % × 65
    expect(upphNow({ made: 10, target: 10, hours: 0, mp: 99 })).toBe(null);
    expect(upphNow({ made: 220, target: 200, hours: 2, mp: 99 }).lossRs).toBe(0);
  });
  it('a day without a Morning entry takes the standard manpower of the line (102 / 104 / 98 / 96), a day with one its own', () => {
    expect([stdMpOf(null, 1), stdMpOf({}, 2), stdMpOf({ mp: { 3: 95 } }, 3), stdMpOf(null, 4), stdMpOf(null, 9)]).toEqual([102, 104, 95, 96, null]);
    const R = { days: [day('2026-11-02', hrs([[10, 60, 100, 30]]), 0, 50), day('2026-11-03', hrs([[10, 60, 100, 30]]), 0, 50)] };
    const x = lineTimeRs(R, 1, { '2026-11-03|1': { mp: 40 } }, hpr, null, 99);
    expect(x.days.map((d) => [d.date, d.mp, d.est, d.std])).toEqual([['2026-11-02', 99, true, true], ['2026-11-03', 40, false, false]]);
    expect(Math.round(x.availRs)).toBe(Math.round(99 * 0.5 * 65 + 40 * 0.5 * 65));
    expect(x.noMpMin).toBe(0);
  });
  it('no Morning entry at all in the period: hours count, no ₹', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30 }], 15)] };
    const x = lineTimeRs(R, 1, {}, hpr);
    expect([x.availRs, x.perfRs, x.noMpMin, x.estMin, x.avgMp]).toEqual([0, 0, 45, 0, null]);
  });
  it('future and closed hours are left out', () => {
    const R = { days: [day('2026-11-02', [{ hour: 10, lossMin: 30, future: true }, { hour: 11, lossMin: 30, closed: true }])] };
    expect(lineTimeRs(R, 1, { '2026-11-02|1': { mp: 10 } }, hpr).idleMin).toBe(0);
  });
  it('rupees the Indian way; a gain with a minus in front', () => {
    expect(rs(123456.4)).toBe('₹ 1,23,456'); expect(rs(-1560.4)).toBe('−₹ 1,560'); expect(rsShort(-250000)).toBe('−₹ 2.50 L');
    expect(rsShort(250000)).toBe('₹ 2.50 L');
    expect(rsShort(12500000)).toBe('₹ 1.25 Cr');
    expect(rs(null)).toBe('—');
  });
});

// 01-12-2026: the bifurcation — every level adds up to the one above it
describe('loss bifurcation tree', () => {
  const total = { availRs: 6000, perfRs: 3000, qualRs: 1100, idleMin: 120, speedMin: 90, perfMin: 45, rework: 20 };
  const T = lossTree({ total,
    depts: [{ name: 'Prod', min: 60 }, { name: 'Maint', min: 40 }],
    reasons: [{ name: 'Model change', dept: 'Prod', min: 45 }, { name: 'Motor jam', dept: 'Maint', min: 40 }],
    slow: [{ name: 'WTT90', line: '1', min: 30 }, { name: 'WTT75', line: '2', min: 30 }],
    stageDef: new Map([['LQC', new Map([['Scratch', 10], ['Dent', 5]])], ['FQC', new Map([['Leak', 3]])]]), rw: 55 });
  const sum = (rows) => Math.round(rows.reduce((a, r) => a + r.rs, 0));
  it('three kinds, each with its own ₹', () => { expect(T.map((x) => [x.key, x.rs])).toEqual([['A', 6000], ['P', 3000], ['Q', 1100]]); });
  it('availability: departments add up to it; idle time not written is its own row', () => {
    const A = T[0]; expect(sum(A.rows)).toBe(6000);
    expect(A.rows.map((r) => [r.name, r.qty, Math.round(r.rs)])).toEqual([['Prod', 60, 3000], ['Maint', 40, 2000], ['Not written', 20, 1000]]);
    const prod = A.rows[0]; expect(sum(prod.rows)).toBe(3000);
    expect(prod.rows.map((r) => [r.name, r.qty, Math.round(r.rs)])).toEqual([['Model change', 45, 2250], ['Other / not written', 15, 750]]);
  });
  it('performance: the slow models and the rest of the speed loss share its ₹ and its minutes (both add up to it)', () => {
    const P = T[1]; expect(sum(P.rows)).toBe(3000); expect(P.qty).toBe(45);
    expect(P.rows.map((r) => [r.name, r.qty, Math.round(r.rs)])).toEqual([['WTT90 · L1', 15, 1000], ['WTT75 · L2', 15, 1000], ['Other slow running', 15, 1000]]);
  });
  it('a period that made up time (performance minus) has no performance rows', () => {
    const t = lossTree({ total: { availRs: 5000, perfRs: -800, qualRs: 0, idleMin: 60, speedMin: 20, perfMin: -10, rework: 0 }, slow: [{ name: 'WTT90', line: '1', min: 20 }] });
    expect(t[1].rs).toBe(-800); expect(t[1].rows).toEqual([]); expect(t[1].name).toMatch(/ran faster/);
  });
  it('quality: stage → defect, qty without a stage are their own row', () => {
    const Q = T[2]; expect(sum(Q.rows)).toBe(1100);
    expect(Q.rows.map((r) => [r.name, r.qty, Math.round(r.rs)])).toEqual([['LQC', 15, 825], ['FQC', 3, 165], ['Not entered with a stage', 2, 110]]);
    expect(Q.rows[0].rows.map((r) => [r.name, Math.round(r.rs)])).toEqual([['Scratch', 550], ['Dent', 275]]);
  });
  it('a time loss with nothing written still has a row', () => {
    const t = lossTree({ total: { availRs: 0, perfRs: 500, qualRs: 0, idleMin: 0, speedMin: 0, rework: 0 } });
    expect(t[1].rows.length).toBe(1); expect(Math.round(t[1].rows[0].rs)).toBe(500);
  });
});
