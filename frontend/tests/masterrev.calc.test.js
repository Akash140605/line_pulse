import { describe, it, expect } from 'vitest';
import { rowOn, setMasterRows, masterFor, masterBounds, lineTargets } from '../src/utils/targetMethods';

// 09-12-2026: Model master revisions — a day is counted with the cycle the master had that day
const rows = [
  { id: 'a', company: 'AARZOO', model: 'WSTLP65BD', cycle: 20, prevCycle: 20.57, hist: [{ rev: 0, from: '', cycle: 20.57 }, { rev: 1, from: '2026-12-09', cycle: 20 }] },
  { id: 'b', company: 'ABAJ', model: 'AS65', cycle: 22, active: false, inactiveFrom: '2026-12-09', hist: [{ rev: 0, from: '', cycle: 22 }, { rev: 1, from: '2026-12-09', cycle: null }] },
  { id: 'c', company: 'NEW', model: 'NEW1', cycle: 21, hist: [{ rev: 1, from: '2026-12-09', cycle: 21 }] },
  { id: 'd', company: 'OLD', model: 'PLAIN', cycle: 18 },
];
describe('Model master revisions by day', () => {
  it('rowOn: the old cycle before the revision day, the new one from it', () => {
    expect(rowOn(rows[0], '2026-12-08').cycle).toBe(20.57);
    expect(rowOn(rows[0], '2026-12-09').cycle).toBe(20);
    expect(rowOn(rows[1], '2026-12-08').cycle).toBe(22);
    expect(rowOn(rows[1], '2026-12-10').cycle).toBe(null);
    expect(rowOn(rows[2], '2026-12-08').cycle).toBe(null);
    expect(rowOn(rows[3], '2026-01-01').cycle).toBe(18);
  });
  // 21-12-2026 (plant: "jo naya model master dala, wahi sab jgh use kro"): every day takes the master as it is now
  it('masterFor(model, day): the current master for every day, no revision days', () => {
    setMasterRows(rows, 'x');
    expect(masterBounds()).toEqual([]);
    expect(masterFor({ model: 'WSTLP65BD', company: 'AARZOO' }, '2026-12-01').cycle).toBe(20);
    expect(masterFor({ model: 'WSTLP65BD', company: 'AARZOO' }, '2026-12-09').cycle).toBe(20);
    expect(masterFor({ model: 'AS65', company: 'ABAJ' }, '2026-12-01')).toBeNull();   // inactive now: no target on any day
    expect(masterFor({ model: 'NEW1', company: 'NEW' }, '2026-12-01').cycle).toBe(21);   // added later: counts on older days too
  });
  it('Method D targets of a line: the current master on every day', () => {
    const rule = { lines: { 1: { method: 'D', add: 0 } } };
    const lm = [{ mmId: 7, model: 'WSTLP65BD', company: 'AARZOO' }, { mmId: 8, model: 'AS65', company: 'ABAJ' }];
    const before = lineTargets([], rule, '1', null, lm, '2026-12-08');
    const after = lineTargets([], rule, '1', null, lm, '2026-12-09');
    expect([before['7'].cycle, before['8']]).toEqual([20, undefined]);
    expect([after['7'].cycle, after['8']]).toEqual([20, undefined]);
  });
});

import { revisionItems } from '../src/components/MasterRevisions';
describe('revision file of the plant', () => {
  it('finds the header on row 2, reads CT, #DIV/0! and blanks as 0', () => {
    const raw = [['MASTER DATA'], ['SR. NO', 'CUSTOMER', 'MATERIAL DESCRIPTION', 'SAP CODE', 'MODEL', 'COLOR', 'CT', 'PCS/HR MASTER', 'SEGMENT', 'CAPACITY(KG)', 'GLASS/PLASTIC'],
      ['1', 'AARZOO', 'FA WM T4B4', '1AZ00404LP65BD01', 'WSTLP65BD', '', '20', '175', 'T4B4', '6.5', 'Plastic'], ['3', 'ABAJ', 'x', '1AB', 'ABAJ (AS65)', '', '0', '#DIV/0!', 'T0B0', '6.5', 'Plastic'], ['', '', '', '', '', '', '', '', '', '', '']];
    const it = revisionItems(raw);
    expect(it).toHaveLength(2);
    expect(it[0]).toMatchObject({ company: 'AARZOO', model: 'WSTLP65BD', code: '1AZ00404LP65BD01', cycle: 20, segment: 'T4B4', capacity: '6.5', type: 'Plastic', desc: 'FA WM T4B4' });
    expect(it[1].cycle).toBe(0);
  });
});
