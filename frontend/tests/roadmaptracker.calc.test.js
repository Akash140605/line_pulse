import { describe, it, expect } from 'vitest';
import { planStatus, actualStatus, pctOf, phasesOf, headerOf, chartSpan, actualRange, monthsOf, durOf, dMy, trackerSheet, isSunday, isHoliday } from '../src/utils/roadmapTracker';
import { buildXlsx } from '../src/utils/xlsxWriter';

// 14-12-2026: MES roadmap — the assembly KPI software plan, laid out like the plant's molding plan sheet
const T = '2026-12-14';
const items = [
  { id: 'r1', group: '1. Production', sub: 'Target vs Actual', status: 'live', pstart: '2026-12-08', target: '2026-12-09', start: '2026-12-08', live: '2026-12-09', order: 1 },
  { id: 'r2', group: '1. Production', sub: 'Hourly', status: 'live', pstart: '2026-12-08', target: '2026-12-10', start: '2026-12-08', live: '2026-12-12', order: 2 },
  { id: 'r3', group: '2. Line Performance', sub: 'Tool use', status: 'wip', pstart: '2026-12-11', target: '2026-12-12', start: '2026-12-11', pct: 40, order: 3 },
  { id: 'r4', group: '2. Line Performance', sub: 'First OK', status: 'planned', pstart: '2026-12-12', target: '2026-12-16', order: 4 },
  { id: 'r5', group: '3. Quality', sub: 'COPQ', status: 'planned', pstart: '2026-12-18', target: '2026-12-19', order: 5 },
  { id: 'r6', group: '3. Quality', sub: 'Skip', status: 'not', order: 6 },
];
describe('roadmap plan sheet: statuses', () => {
  it('plan row: Completed · Delayed · In Progress · Not Started', () => {
    expect(planStatus(items[0], T).label).toBe('Completed');
    expect(planStatus(items[2], T).label).toBe('Delayed');
    expect(planStatus(items[3], T).label).toBe('In Progress');
    expect(planStatus(items[4], T).label).toBe('Not Started');
  });
  it('actual row: On time · Late n d · Delayed (running past plan) · Running · empty', () => {
    expect(actualStatus(items[0], T).label).toBe('On time');
    expect(actualStatus(items[1], T).label).toBe('Late 2d');
    expect(actualStatus(items[2], T).label).toBe('Delayed');
    expect(actualStatus({ start: '2026-12-13', target: '2026-12-20' }, T).label).toBe('Running');
    expect(actualStatus(items[4], T).label).toBe('');
  });
  it('% and duration (both ends counted)', () => { expect(pctOf({ pct: 140 })).toBe(100); expect(durOf('2026-12-08', '2026-12-10')).toBe(3); expect(dMy('2026-12-14')).toBe('14-12-2026'); });
});
describe('roadmap plan sheet: phases, header, chart', () => {
  it('phases with WBS numbers; a "not considered" point without a plan left out', () => {
    const P = phasesOf(items, T);
    expect(P.map((p) => [p.no, p.name, p.start, p.finish, p.dur, p.status.label])).toEqual([[1, 'PRODUCTION', '2026-12-08', '2026-12-10', 3, 'Completed'], [2, 'LINE PERFORMANCE', '2026-12-11', '2026-12-16', 6, 'Delayed'], [3, 'QUALITY', '2026-12-18', '2026-12-19', 2, 'Not Started']]);
    expect(P[1].items.map((x) => x.wbs)).toEqual(['2.1', '2.2']);
    expect(P[1].pct).toBe(11);   // (2 days × 40 %) ÷ 7 days
  });
  it('header: tasks completed, delayed items, plan start / finish', () => {
    const H = headerOf(items, T);
    expect([H.done, H.total, H.delayed, H.planStart, H.planFinish]).toEqual([2, 5, 1, '2026-12-08', '2026-12-19']);
  });
  it('chart from the first plan day to the last; months; actual bar', () => {
    const s = chartSpan(items, T); expect([s.from, s.to, s.days]).toEqual(['2026-12-08', '2026-12-19', 12]);
    expect(monthsOf({ from: '2026-12-30', days: 4 })).toEqual([{ label: 'DEC-26', from: 0, n: 2 }, { label: 'JAN-27', from: 2, n: 2 }]);
    expect(actualRange(items[2], T)).toEqual(['2026-12-11', T]);
    expect(isSunday('2026-12-13')).toBe(true); expect(isHoliday('2026-12-25')).toBe(true);
  });
  it('Excel: plan + actual rows, phase bar, green on-time / red late days, action items sheet; builds', () => {
    const [sh, ac] = trackerSheet(items, T, { actions: [{ action: 'Share SAP export', target: '2026-12-10', done: false }] });
    expect(sh.rows[3][1].v).toBe('Phase / Activity');
    const phase1 = sh.rows[5]; expect(phase1[1].v).toBe('PRODUCTION'); expect(phase1.slice(9).filter((c) => c.s === 'gPhase').length).toBe(3);
    const r2act = sh.rows[9]; expect(r2act[2].v).toBe('Actual');
    expect(r2act.slice(9).filter((c) => c.s === 'gDone').length).toBe(3); expect(r2act.slice(9).filter((c) => c.s === 'gLate').length).toBe(2);
    expect(ac.rows[3][4].v).toBe('Overdue');
    expect(buildXlsx([sh, ac]).length).toBeGreaterThan(3000);
  });
});
