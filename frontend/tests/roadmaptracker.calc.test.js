import { describe, it, expect } from 'vitest';
import { trackOf, pctOf, overall, chartSpan, actualRange, groupSummary, trackerSheet, DEADLINE } from '../src/utils/roadmapTracker';
import { buildXlsx } from '../src/utils/xlsxWriter';

// 14-12-2026: MES roadmap — project tracker (Gantt) under the slide
const T = '2026-12-14';
describe('roadmap tracker: state of a point', () => {
  it('live is 100 % and completed', () => { const x = trackOf({ status: 'live', live: '2026-12-05' }, T); expect(x.key).toBe('done'); expect(x.pct).toBe(100); });
  it('not started / should start / in progress / behind / late', () => {
    expect(trackOf({ status: 'planned', pstart: '2026-12-20', target: '2026-12-30' }, T).key).toBe('todo');
    expect(trackOf({ status: 'planned', pstart: '2026-12-10', target: '2026-12-30' }, T).key).toBe('due');
    const a = trackOf({ status: 'wip', pstart: '2026-12-01', target: '2026-12-20', start: '2026-12-01', pct: 10 }, T);
    expect(a.key).toBe('wip'); expect(a.behind).toBe(true);
    expect(trackOf({ status: 'wip', pstart: '2026-12-01', target: '2026-12-20', start: '2026-12-01', pct: 60 }, T).behind).toBe(false);
    const l = trackOf({ status: 'wip', pstart: '2026-12-01', target: '2026-12-10', pct: 50 }, T);
    expect(l.key).toBe('late'); expect(l.label).toBe('Late 4d');
  });
  it('% clamped', () => { expect(pctOf({ pct: 140 })).toBe(100); expect(pctOf({ pct: -3 })).toBe(0); expect(pctOf({})).toBe(0); });
});
describe('roadmap tracker: totals, chart days, bars', () => {
  it('overall is weighted by planned days; days left to 15-Feb', () => {
    const o = overall([{ status: 'live', pstart: '2026-12-01', target: '2026-12-10' }, { status: 'planned', pstart: '2026-12-20', target: '2026-12-29' }], T);
    expect(o.pct).toBe(50); expect(o.done).toBe(1); expect(o.todo).toBe(1); expect(o.daysLeft).toBe(63);
  });
  it('chart runs from a Monday to past the 15-Feb target', () => {
    const s = chartSpan([{ pstart: '2026-11-03', target: '2026-11-20' }], T);
    expect(s.from).toBe('2026-11-02'); expect(s.to > DEADLINE).toBe(true); expect(new Date(s.from).getUTCDay()).toBe(1);
  });
  it('actual bar: start … today while running, start … live when done', () => {
    expect(actualRange({ start: '2026-12-10', pct: 30 }, T)).toEqual(['2026-12-10', T]);
    expect(actualRange({ status: 'live', start: '2026-11-03', live: '2026-11-20' }, T)).toEqual(['2026-11-03', '2026-11-20']);
    expect(actualRange({ status: 'planned' }, T)).toBe(null);
  });
  it('group summary spans its points', () => {
    const g = groupSummary([{ pstart: '2026-12-15', target: '2026-12-22' }, { pstart: '2026-12-17', target: '2027-01-09' }], T);
    expect(g.pstart).toBe('2026-12-15'); expect(g.target).toBe('2027-01-09');
  });
  it('Excel: header, one column per day, green days for a completed point, builds as .xlsx', () => {
    const items = [{ id: 'r1', group: '1. Production', sub: 'Target vs Actual', status: 'live', pstart: '2026-11-03', target: '2026-11-14', start: '2026-11-03', live: '2026-11-14', order: 1 },
      { id: 'r2', group: '2. Line', sub: 'Takt', status: 'planned', pstart: '2026-12-15', target: '2026-12-22', order: 2 }];
    const sh = trackerSheet(items, T, {});
    expect(sh.rows[3][2].v).toBe('KPI / Point');
    expect(sh.rows[6].slice(12).filter((c) => c.s === 'gDone').length).toBe(12);
    expect(sh.rows[8].slice(12).filter((c) => c.s === 'gPlan').length).toBe(8);
    expect(sh.rows.length).toBe(9);
    expect(buildXlsx([sh]).length).toBeGreaterThan(3000);
  });
});
