import { describe, it, expect } from 'vitest';
import { buildCtRows, ctStatus, ctTotals, masterChangesIn, linePlan, modelPlan, revOn } from '../src/utils/taktCycle';

// 14-12-2026: Takt vs Cycle time, model wise — the master CT in force on each day (revisions)
const M = { company: 'VOLTAS', model: 'WT80', code: '1200256', cycle: 30, hist: [{ rev: null, from: '', cycle: 34 }, { rev: 3, from: '2026-12-10', cycle: 30 }] };
const masterOn = (m, d) => {
  if (m.model !== 'WT80') return null;
  let c = null; for (const h of M.hist) if (!h.from || h.from <= d) c = h.cycle;
  return { ...M, cycle: c };
};
const L = { line: '1', ok: true, models: [{ mmId: 7, model: 'WT80', modelCode: '1200256', company: 'VOLTAS' }, { mmId: 9, model: 'NEW1', modelCode: '', company: 'GODREJ' }],
  dhm: [
    ['2026-12-08', 10, 7, 100, 3500, 100], ['2026-12-09', 10, 7, 100, 3600, 100],   // 35 s, 36 s on master 34
    ['2026-12-10', 10, 7, 200, 6200, 200], ['2026-12-11', 11, 7, 100, 3000, 100],   // 31 s, 30 s on master 30 (R3)
    ['2026-12-11', 12, 9, 50, 1000, 50],
  ] };
const plans = { '2026-12-10': [{ line: 1, model: 'WT80', code: '1200256', plan: 1000 }, { line: 2, model: 'X', plan: 500 }], '2026-12-11': [{ line: 1, model: 'WT80/TL', code: '', plan: 1200 }] };

describe('takt vs cycle time', () => {
  const rows = buildCtRows({ lines: [L, { line: '2', ok: false }], plans, availSec: 36000, masterOn, today: '2026-12-14' });
  const r = rows.find((x) => x.mmId === '7');
  it('actual CT = gap sum ÷ gaps; master CT = the one in force each day, pieces-weighted', () => {
    expect(r.qty).toBe(500); expect(r.days).toBe(4);
    expect(r.actual).toBe(32.6);                     // 16300 / 500
    expect(r.masterUsed).toBe(31.6);                 // (200×34 + 300×30) / 500
    expect(r.masterNow).toBe(30);
    expect(r.revChanged).toBe(true);
    expect(r.segments.map((s) => [s.cycle, s.rev, s.from, s.to, s.qty, s.actual])).toEqual([[34, null, '2026-12-08', '2026-12-09', 200, 35.5], [30, 3, '2026-12-10', '2026-12-11', 300, 30.7]]);
  });
  it('takt = available time ÷ the line plan of the day, pieces-weighted; plan of the model matched by code or name', () => {
    expect(r.takt).toBe(34);                         // (200×36 + 100×30) / 300
    expect(r.plan).toBe(2200);
    expect(linePlan(plans['2026-12-10'], 1)).toBe(1000);
    expect(modelPlan(plans['2026-12-11'], '1', { model: 'WT80', modelCode: '' })).toBe(1200);
  });
  it('a model not in the master: no master CT; a line not answering is left out', () => {
    const n = rows.find((x) => x.mmId === '9');
    expect(n.status.key).toBe('nomaster'); expect(n.actual).toBe(20);
    expect(rows.every((x) => x.line === '1')).toBe(true);
  });
  it('status bands', () => {
    expect(ctStatus(31, 30).key).toBe('ok'); expect(ctStatus(33, 30).key).toBe('slow'); expect(ctStatus(36, 30).key).toBe('veryslow');
    expect(ctStatus(24, 30).key).toBe('fast'); expect(ctStatus(null, 30).key).toBe('nodata'); expect(ctStatus(30, null).key).toBe('nomaster');
  });
  it('totals: pieces-weighted gap, above takt, revised', () => {
    const t = ctTotals(rows);
    expect(t.models).toBe(2); expect(t.revised).toBe(1); expect(t.nomaster).toBe(1);
    expect(Math.round(t.gap * 1000)).toBe(32);       // 500×32.6 / 500×31.6 − 1
  });
  it('master changes of the period, and the revision of a day', () => {
    const c = masterChangesIn([M, { company: 'X', model: 'OFF', cycle: 20, active: false, inactiveFrom: '2026-12-12', rev: 4 }], '2026-12-01', '2026-12-14');
    expect(c).toEqual([{ rev: 4, from: '2026-12-12', company: 'X', model: 'OFF', code: '', old: 20, new: null, inactive: true }, { rev: 3, from: '2026-12-10', company: 'VOLTAS', model: 'WT80', code: '1200256', old: 34, new: 30 }]);
    expect(masterChangesIn([M], '2026-12-11', '2026-12-14')).toEqual([]);
    expect(revOn(M, '2026-12-09')).toEqual({ rev: null, from: '' }); expect(revOn(M, '2026-12-12')).toEqual({ rev: 3, from: '2026-12-10' });
  });
});
