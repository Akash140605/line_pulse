// Hourly rework data (IPQC) sheet — the plant's Book1 (src/utils/reworkReport.js) and the dismantle defects (kpiStages.js).
import { misData, misSheets } from '../src/utils/qualityMis';
import { describe, it, expect } from 'vitest';
import { reworkSheet, groupRows, reworkXlsxSheet, hourCol, lineName, monthName, RWK_RATE } from '../src/utils/reworkReport';
import { isDismantleDefect, DEFECT_TAG } from '../src/utils/kpiStages';

const ST = [{ reason: 'Functional', code: 'FUN' }, { reason: 'Leakage Inspection', code: 'LKG', aliases: ['Leak test'] }];
const E = (rework = [], rejects = []) => ({ stops: [], losses: [], rejects, rework, note: '' });
const entries = {
  '2026-04-07|1|10': E([{ station: 'Functional', model: 'WTT70DLIM5', reason: 'Spin tub nut loose', cat: 'Process', cause: 'Nut loose', action: 'Nut fix', qty: 1 }]),
  '2026-04-07|1|11': E([{ station: 'FUN', model: 'WTT70DLIM5', reason: 'Spin tub nut loose', cat: 'Process', cause: 'Nut loose', action: 'Nut fix', qty: 1 }]),
  '2026-04-07|1|12': E([{ station: 'Leak test', model: 'WTT70DLIM5', reason: 'Drain core lock broken', cat: 'Process', cause: 'Handling issue', action: 'Dismental', qty: 1, dismantle: 1 }]),
  '2026-04-07|1|13': E([], [{ station: 'Leakage Inspection', model: 'WTT70DLIM5', reason: 'Drain core lock broken', cat: 'Process', cause: 'Handling issue', action: 'Dismental', qty: 1, dismantle: 1 }]),
  '2026-04-08|3|21': E([{ station: 'Functional', model: 'WT80C4200GG/TL', reason: 'Angle not good', qty: 2 }]),
};
const S = reworkSheet({ entries, start: '2026-04-01', end: '2026-04-30', stations: ST, companyOf: (m) => (m.startsWith('WTT') ? 'VOLTAS' : 'SAMSUNG') });

describe('rework sheet (Book1)', () => {
  it('one row per day · line · stage · model · category · defect · cause · action, hours spread', () => {
    expect(S.rows.length).toBe(3);
    const a = S.rows[0];
    expect([a.sr, a.month, a.lineName, a.stage, a.brand, a.defect, a.total]).toEqual([1, 'April', 'Line-1 C8', 'Functional', 'VOLTAS', 'Spin tub nut loose', 2]);
    expect(a.hours).toEqual({ 10: 1, 11: 1 });
    expect(a.rs).toBe(2 * RWK_RATE);
  });
  it('rework and rejection of the same defect are one row (station alias → stage), dismantled counted', () => {
    const b = S.rows[1];
    expect([b.stage, b.total, b.dismantle, b.kind]).toEqual(['Leakage Inspection', 2, 2, 'rework + reject']);
  });
  it('an hour outside 09–21 gets its own column; totals add up', () => {
    expect(S.hours).toContain(21);
    expect(S.totals.total).toBe(6);
    expect(S.totals.hours[21]).toBe(2);
    expect(S.totals.rs).toBe(6 * RWK_RATE);
  });
  it('rework only', () => {
    const R = reworkSheet({ entries, stations: ST, kinds: ['rework'] });
    expect(R.totals.total).toBe(5);
  });
  it('group by stage', () => {
    expect(groupRows(S.rows, 'stage').map((g) => [g.key, g.total])).toEqual([['Functional', 4], ['Leakage Inspection', 2]]);
  });
  it('xlsx layout: title, totals row, header with the hours, INR', () => {
    const sh = reworkXlsxSheet(S);
    expect(sh.rows[0][0].v).toBe('Line Rejection');
    expect(sh.rows[2].map((c) => c.v).slice(0, 14)).toEqual(['SR. NO.', 'DATE', 'Stage', 'Line', 'BRAND', 'MODEL', 'Category', 'Department', 'DEFECT DESCRIPTION', 'ROOT CAUSE', 'ACTION', 'OPERATOR FEEDBACK', 'Total', '09-10']);
    expect(sh.rows[2][sh.rows[2].length - 1].v).toBe('INR (Rs)');
    expect(sh.rows[1][12].v).toBe(6);
    expect(sh.rows[3][2].v).toBe('FUNCTIONAL'); expect(sh.rows[3][1].s).toBe('rwDate'); expect(typeof sh.rows[3][1].v).toBe('number');
  });
  it('operator feedback (29-12-2026): its own column in the sheet and the MIS, two feedbacks are two rows', () => {
    const x = (q) => ({ station: 'Functional', model: 'M', reason: 'Loose nut', cause: 'c', action: 'a', qty: 1, ...q });
    const R = reworkSheet({ entries: { '2026-12-29|1|10': E([x({ opfb: 'gun slow' })]), '2026-12-29|1|11': E([x({ opfb: 'gun slow' })]), '2026-12-29|1|12': E([x({ opfb: 'bit worn' }), x({})]) }, stations: ST });
    expect(R.rows.map((r) => [r.opfb, r.total])).toEqual([['gun slow', 2], ['bit worn', 1], ['', 1]]);
    const sh = reworkXlsxSheet(R); expect(sh.rows[3].slice(10, 13).map((c) => c.v)).toEqual(['A', 'GUN SLOW', 2]); expect(new Set(sh.rows.slice(2).map((r) => r.length)).size).toBe(1); expect(sh.cols.length).toBe(sh.rows[2].length);
    const M = misData({ W: R, R: { days: [] }, from: '2026-12-29', to: '2026-12-29' }); expect(M.top[0].opfb).toBe('gun slow; bit worn');
    const t = misSheets(M, R)[1]; expect(t.rows[0].map((c) => c.v)[7]).toBe('Operator Feedback'); expect(t.rows[1][7].v).toBe('gun slow; bit worn'); expect(t.cols.length).toBe(t.rows[1].length);
  });
  it('helpers', () => {
    expect(hourCol(9)).toBe('09-10'); expect(hourCol(23)).toBe('23-00');
    expect(lineName('3')).toBe('Line-3 C3'); expect(monthName('2026-11-20')).toBe('November');
  });
});

describe('dismantle defects (Defect Tag)', () => {
  it('the Dismantle sheet defects and leaks of tub / drain / bellow', () => {
    expect(isDismantleDefect('Tub leakage')).toBe(true);
    expect(isDismantleDefect('Drain assy leak')).toBe(true);
    expect(isDismantleDefect('Seal bellow leakage')).toBe(true);
    expect(isDismantleDefect('Base breakage')).toBe(true);
    expect(isDismantleDefect('Knob scratch')).toBe(false);
    expect(isDismantleDefect('Pulsator touching')).toBe(false);
  });
  it('six stages have defects', () => { expect(Object.keys(DEFECT_TAG).length).toBe(6); expect(DEFECT_TAG[2]).toContain('Pulsator touching'); });
});
