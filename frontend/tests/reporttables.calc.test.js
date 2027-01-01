import { describe, it, expect } from 'vitest';
import { oleRange } from '../src/utils/ole';
import { REPORTS, cellVal } from '../src/utils/reportDefs';

// 01-01-2027 (check of every calculation): "OLE — hour by hour" came out with Models, Qty, Planned stop, Idle time and Run time empty
// since 08-12-2026 — a note written in the middle of the row's line had turned the fields after it into a comment. Every column of a
// table report must be filled by its rows.
describe('table reports of the Reports page: the rows fill every column', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };
  const D = '2026-12-10';
  const line = { line: '1', ok: true, name: 'Line 1', models: [{ mmId: 11, model: 'A' }, { mmId: 12, model: 'B' }],
    dhm: [[D, 9, 11, 170, 3400, 170, 32400, 35999], [D, 10, 11, 60, 1200, 60, 36000, 39599], [D, 10, 12, 30, 700, 29, 36100, 39500], [D, 11, 12, 150, 3500, 150, 39600, 43199]] };
  const entries = {
    [`${D}|1|9`]: { stopMin: 5 },
    [`${D}|1|10`]: { losses: [{ min: 12, reason: 'Power cut', dept: 'Maint', model: 'A' }], rejects: [{ qty: 2, reason: 'Dent' }], rework: [{ qty: 3, reason: 'Scratch', model: 'B' }] },
  };
  const R = oleRange({ lines: [line], settings: { 1: { targets: { 11: { cycle: 20 }, 12: { cycle: 24 } }, shift } }, entries, start: D, end: D, today: '2026-12-26', ids: ['1'] });
  const filled = (v) => v !== undefined && v !== null && v !== '';
  for (const id of ['oleDay', 'oleHour', 'modelDay', 'losses']) {
    it(`${id}: no column is empty in every row`, () => {
      const rep = REPORTS.find((r) => r.id === id);
      const rows = rep.rows({ R, ids: ['1'], D: { ent: { rca: { [`${D}|1|loss|Power cut`]: { cause: 'Breaker tripped', action: 'Breaker changed', status: 'closed' } } } } });
      expect(rows.length).toBeGreaterThan(0);
      const empty = rep.cols.filter((c) => !rows.some((r) => filled(cellVal(c, r)))).map((c) => c[1]);
      expect(empty).toEqual([]);
    });
  }
  it('Losses & rework: a model change is a Performance loss; the Idle time minutes add up to the Idle Time of Plant Efficiency', () => {
    const ent = { ...entries, [`${D}|1|11`]: { losses: [{ min: 7, reason: 'Model Change', dept: 'Prod' }, { min: 4, reason: 'Tub shortage', dept: 'Moulding Store' }] } };
    const R2 = oleRange({ lines: [line], settings: { 1: { targets: { 11: { cycle: 20 }, 12: { cycle: 24 } }, shift } }, entries: ent, start: D, end: D, today: '2026-12-26', ids: ['1'] });
    const rows = REPORTS.find((r) => r.id === 'losses').rows({ R: R2, ids: ['1'], D: { ent: { rca: {} } } });
    expect(rows.find((r) => r.reason === 'Model Change').kind).toBe('Performance loss');
    expect(rows.find((r) => r.reason === 'Tub shortage').kind).toBe('Idle time');
    const idle = rows.filter((r) => r.kind === 'Idle time' && r.unit === 'min').reduce((a, r) => a + r.value, 0);
    expect(idle).toBe(R2.days[0].byLine['1'].total.lossMin);          // 5 (old stoppage) + 12 + 4
    expect(idle).toBe(21);
    expect(R2.days[0].byLine['1'].total.perfLossMin).toBe(7);
  });
  it('OLE — hour by hour: the hour\'s models, pieces and minutes are in the row', () => {
    const rows = REPORTS.find((r) => r.id === 'oleHour').rows({ R, ids: ['1'] });
    const h10 = rows.find((r) => r.hour === 10);
    expect(h10.qty).toBe(90);
    expect(h10.models).toBe('A (60), B (30)');
    expect(h10.lossMin).toBe(12);
    expect(h10.actualMin).toBe(48);
    const h9 = rows.find((r) => r.hour === 9);   // a stoppage written the old way is idle time (no planned stop any more)
    expect(h9.qty).toBe(170); expect(h9.lossMin).toBe(5); expect(h9.actualMin).toBe(55); expect(h9.stopMin).toBe(0);
  });
});
