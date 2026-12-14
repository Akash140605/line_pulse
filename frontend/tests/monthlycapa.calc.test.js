import { describe, it, expect } from 'vitest';
import { monthlyCapa, monthsOf, periodLabel, capaFromRca, fyOf } from '../src/utils/monthlyCapa';

// 14-12-2026: the plant's Top Defect Action deck — RTY by month and line, defects by category, Pareto, top 5, CAPA text
const prodRow = (hour, qty) => ({ hour, qty, models: [{ mmId: 1, model: 'A', quantity: qty }], e: {} });
const day = (date, qty) => ({ date, byLine: { 1: { ok: true, rows: [prodRow(10, qty)] }, 2: { ok: true, rows: [prodRow(10, qty)] } } });
const r = (date, line, cat, defect, total, cause = '', action = '') => ({ date, line: String(line), cat, defect, total, cause, action, kind: 'rework' });

describe('Monthly CAPA', () => {
  it('months and labels', () => {
    expect(monthsOf('2026-08-01', '2026-11-30').map((m) => m.short)).toEqual(['Aug', 'Sep', 'Oct', 'Nov']);
    expect(periodLabel(monthsOf('2026-08-01', '2026-11-30'))).toBe('Aug–Nov 2026');
    expect(periodLabel(monthsOf('2026-12-01', '2027-01-31'))).toBe('Dec 2026–Jan 2027');
    expect(fyOf('2026-11')).toBe('2026-27'); expect(fyOf('2027-02')).toBe('2026-27'); expect(fyOf('2027-04')).toBe('2027-28');
  });
  it('production, defects, Pareto, top 5, main cause / action / worst line', () => {
    const days = [day('2026-10-05', 500), day('2026-11-05', 1000)];
    const sheet = [
      r('2026-10-05', 1, 'Moulding', 'PULSATOR TOUCHING', 30, 'CASCADE FLASH', 'FLASH REMOVED'),
      r('2026-11-05', 2, 'Moulding', 'Pulsator Touching', 10, 'CASCADE FLASH', 'FLASH REMOVED'),
      r('2026-11-05', 2, 'Moulding', 'TUB LEAK', 20, 'MOLDING ISSUE', 'DISMENTAL'),
      r('2026-11-05', 1, 'Process', 'ANGLE NOT GOOD', 15, 'HANDLING ISSUE', 'ADJUSTMENT DONE'),
      r('2026-12-01', 1, 'Process', 'OUTSIDE', 99),
    ];
    const M = monthlyCapa({ days, ids: ['1', '2'], sheet, from: '2026-10-01', to: '2026-11-30', cats: ['Moulding', 'Process', 'Part'] });
    expect(M.rty.prod).toBe(3000);
    expect(M.rty.byMonth.map((x) => x.prod)).toEqual([1000, 2000]);
    // RTY = 1 − defects ÷ production; Oct line 2 has no quality entry → no RTY (not 100 %)
    expect(M.rty.byLine.map((x) => [x.month, x.line, x.rty])).toEqual([['2026-10', '1', 1 - 30 / 500], ['2026-10', '2', null], ['2026-11', '1', 1 - 15 / 1000], ['2026-11', '2', 1 - 30 / 1000]]);
    expect(M.rty.byMonth[0].rty).toBeCloseTo(1 - 30 / 500, 9);
    expect(M.defects.total).toBe(75);
    expect(M.defects.cats.map((c) => [c.cat, c.qty])).toEqual([['Moulding', 60], ['Process', 15]]);
    expect(M.sections.map((s) => s.cat)).toEqual(['Moulding', 'Process']);   // Part: no defect → no slides
    const mo = M.sections[0];
    expect(mo.top[0]).toMatchObject({ defect: 'Pulsator Touching', qty: 40 });   // two spellings: one defect
    expect(mo.top[0].byMonth).toEqual({ '2026-10': 30, '2026-11': 10 });
    expect(mo.top[0].pctByMonth['2026-10']).toBeCloseTo(30 / 1000, 6);
    expect(mo.top[0].cause).toEqual({ name: 'Cascade Flash', share: 1 });
    expect(mo.top[0].worst).toEqual({ name: 'Line-1', share: 0.75 });
    expect(mo.pareto.map((p) => p.cum)).toEqual([40 / 60, 1]);
    expect(M.defects.insights[0].text).toContain('Moulding (80.0%) and Process (20.0%)');
  });
  it('CAPA text from the RCA register (newest, fullest of the period) and the plant\'s own text over it', () => {
    const rca = {
      '2026-11-05|2|rework|TUB LEAK': { whys: ['Leak in tub', 'Hair crack at gate'], action: 'Runner cutter given', preventive: 'Hourly QA check', owner: 'Moulding', status: 'closed', closeDate: '2026-11-20', evidence: [{ id: 'a', name: 'after.jpg', tag: 'after' }, { id: 'b', name: 'b.jpg', tag: 'before' }, { id: 'c', name: 'x.pdf' }] },
      '2026-11-04|1|rework|Tub Leak': { rootCause: 'short', action: '' },
    };
    const c = capaFromRca(rca, 'TUB LEAK', { from: '2026-10-01', to: '2026-11-30' });
    expect(c.cause).toBe('Why1: Leak in tub\nWhy2: Hair crack at gate');
    expect(c.action).toBe('Runner cutter given\nPreventive: Hourly QA check');
    expect(c.status).toBe('Closed 20-11-2026');
    expect(c.photos.map((p) => p.tag)).toEqual(['before', 'after']);
    const days = [day('2026-11-05', 1000)];
    const sheet = [r('2026-11-05', 2, 'Moulding', 'TUB LEAK', 20, 'MOLDING ISSUE', 'DISMENTAL')];
    const M = monthlyCapa({ days, ids: ['1', '2'], sheet, rca, from: '2026-11-01', to: '2026-11-30', cats: ['Moulding'], edits: { 'Moulding|TUB LEAK': { resp: 'Tooling' } } });
    expect(M.sections[0].top[0].capa).toMatchObject({ cause: 'Why1: Leak in tub\nWhy2: Hair crack at gate', resp: 'Tooling', status: 'Closed 20-11-2026', fromRca: true, edited: true });
  });
});
