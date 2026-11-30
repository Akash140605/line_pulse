import { describe, it, expect } from 'vitest';
import { ftyRows, isPartCat } from '../src/utils/kpiStages';

// 30-11-2026: "Dismantle" of the plant FPY sheet = the Part (IQC) defects of the day
describe('FPY day by day — Dismantle = Part defects', () => {
  const entry = { rework: [
    { station: 'Functional', reason: 'Gear box noise', qty: 2, cat: 'Part', dismantle: 2 },
    { station: 'Leakage', reason: 'Seal bellow leak', qty: 3, cat: 'Process', dismantle: 3 },
    { station: 'Functional', reason: 'Pulsator touching', qty: 4, cat: 'Moulding' },
    { station: 'Functional', reason: 'Buzzer dead', qty: 1, cat: 'Part' },
  ] };
  const days = [{ date: '2026-11-14', byLine: { 1: { ok: true, rows: [{ qty: 1530, entry }] } } }];
  it('counts only the Part category, whatever the dismantle tick says', () => {
    const [r] = ftyRows(days, ['1']);
    expect(r.defects).toBe(10);
    expect(r.dismantle).toBe(3);
  });
  it('a KPI entry for the day still wins', () => {
    expect(ftyRows(days, ['1'], [], { '2026-11-14|1': { dismantle: 7 } })[0].dismantle).toBe(7);
  });
  it('isPartCat', () => { expect([isPartCat('Part'), isPartCat(' part '), isPartCat('Process'), isPartCat('')]).toEqual([true, true, false, false]); });
});
