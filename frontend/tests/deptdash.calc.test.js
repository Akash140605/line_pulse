import { describe, it, expect } from 'vitest';
import { dName, deptEvents, deptCapas, deptTable, deptView, deptTabs, deptLoss, deptQual, deptMenu, deptMc } from '../src/utils/deptDash';
// 29-12-2026 (plant: "maintenance ki tarah aur department ka bhi bana do")
const row = (hour, entry) => ({ hour, entry });
const days = [
  { date: '2026-12-27', byLine: { 1: { total: { plannedMin: 500 }, rows: [row(9, { losses: [{ reason: 'Tub shortage', dept: 'Moulding Store', min: 10 }, { reason: 'Conveyor breakdown', dept: 'Maintenance', min: 5 }], stops: [{ reason: 'Lunch', dept: 'Prod', min: 30 }] })] }, 2: { total: { plannedMin: 500 }, rows: [] } } },
  { date: '2026-12-28', byLine: { 1: { total: { plannedMin: 500 }, rows: [row(10, { losses: [{ reason: 'Tub shortage', dept: 'Moulding Store', min: 15 }], rework: [{ reason: 'Scratch', dept: 'Moulding Production', qty: 3 }] })] }, 2: { total: { plannedMin: 500 }, rows: [row(11, { losses: [{ reason: 'Base shortage', dept: 'Moulding Store', min: 20 }], rejects: [{ reason: 'Crack', dept: 'Moulding QA', qty: 2 }] })] } } },
];
const ev = deptEvents(days);
describe('dashboard of every department', () => {
  it('names of both lists become one, planned stops are out', () => { expect([dName('Production Assy'), dName('Maintenance'), dName('Purchase'), dName('IQC')]).toEqual(['Prod', 'Maint', 'Supplier', 'IQC']); expect(ev).toHaveLength(6); expect(ev.some((e) => e.reason === 'Lunch')).toBe(false); });
  it('the words of the line come with the row', () => { const E = { '2026-12-28|1|10': { losses: [{ reason: 'Tub shortage', min: 15, note: 'store told', part: 'Tub T9' }] } }; expect(deptEvents(days, E).filter((e) => e.note).map((e) => e.note)).toEqual(['store told · Part: Tub T9']); });
  it('one department: minutes, % of the running time, reasons, lines, hours', () => { const v = deptView({ days }, ev, 'Moulding Store', ['1', '2']); expect([v.min, v.n, v.avail]).toEqual([45, 3, 2000]); expect(v.pct).toBeCloseTo(2.25); expect(v.why.map((r) => [r.name, r.min])).toEqual([['Tub shortage', 25], ['Base shortage', 20]]); expect(v.lines.map((l) => [l.line, l.min, l.top])).toEqual([['1', 25, 'Tub shortage'], ['2', 20, 'Base shortage']]); expect(v.hours).toEqual([{ h: 9, v: 10 }, { h: 10, v: 15 }, { h: 11, v: 20 }]); });
  it('the table adds up to all losses; CAPA by its state', () => {
    const c0 = deptCapas(days, {}, '2026-12-29'); const k = c0.find((c) => c.reason === 'Base shortage').key; const c = deptCapas(days, { [k]: { status: 'open', targetDate: '2026-12-28' } }, '2026-12-29'); const T = deptTable(ev, c);
    expect(T.reduce((a, o) => a + o.min, 0)).toBe(50); expect(T[0]).toMatchObject({ dept: 'Moulding Store', min: 45, n: 3, pending: 2, overdue: 1, top: 'Tub shortage' }); expect(T.find((o) => o.dept === 'Moulding')).toMatchObject({ rw: 3, min: 0 }); expect(deptTabs(T)).toEqual(['Moulding', 'Moulding QA', 'Moulding Store', 'Maint']); });
  it('the pages of a department (30-12-2026): reasons line by line, pieces by day; the menu has every department', () => {
    const E = ev.filter((e) => e.dept === 'Moulding Store'), L = deptLoss(E); expect(L.why.reduce((a, r) => a + r.min, 0)).toBe(45); expect(L.why.every((r) => Object.values(r.lines).reduce((a, x) => a + x, 0) === r.min)).toBe(true); expect(L.models.reduce((a, r) => a + r.min, 0)).toBe(45);
    const Q = deptQual(ev.filter((e) => e.dept === 'Moulding'), ['2026-12-27', '2026-12-28']); expect(Q.days.map((d) => d.rw)).toEqual([0, 3]); expect(Q.stations[0].qty).toBe(3);
    const M = deptMenu(['', 'Utility', 'IT']); expect(M.slice(0, 2)).toEqual(['Prod', 'Moulding']); expect(M).toContain('Utility'); expect(new Set(M).size).toBe(M.length); expect(dName('Store Moulding')).toBe('Moulding Store');
  });
  it('model change is told apart: OLE counts it in Performance (30-12-2026)', () => { expect(deptMc([{ kind: 'loss', reason: 'Model Change', v: 12 }, { kind: 'loss', reason: 'Tub shortage', v: 5 }, { kind: 'rework', reason: 'Model Change', v: 9 }])).toBe(12); expect(deptMenu([])).toContain('Maint'); });
});
