import { describe, it, expect } from 'vitest';
import { ftyRows, isPartCat } from '../src/utils/kpiStages';

// 30-11-2026: "Dismantle" of the plant FPY sheet = the Part (IQC) defects of the day
describe('FPY day by day — Dismantle = the pieces marked dismantled (09-12-2026)', () => {
  const entry = { rework: [
    { station: 'Functional', reason: 'Gear box noise', qty: 2, cat: 'Part', dismantle: 2 },
    { station: 'Leakage', reason: 'Seal bellow leak', qty: 3, cat: 'Process', dismantle: 3 },
    { station: 'Functional', reason: 'Pulsator touching', qty: 4, cat: 'Moulding' },
    { station: 'Functional', reason: 'Buzzer dead', qty: 1, cat: 'Part' },
  ] };
  const days = [{ date: '2026-11-14', byLine: { 1: { ok: true, rows: [{ qty: 1530, entry }] } } }];
  it('counts the pieces marked dismantled, whatever the category (as Daily CAPA)', () => {
    const [r] = ftyRows(days, ['1']);
    expect(r.defects).toBe(10);
    expect(r.dismantle).toBe(5);
  });
  it('a KPI entry only when no piece is marked dismantled', () => {
    expect(ftyRows(days, ['1'], [], { '2026-11-14|1': { dismantle: 7 } })[0].dismantle).toBe(5);
    const none = [{ date: '2026-11-14', byLine: { 1: { ok: true, rows: [{ qty: 100, entry: { rework: [{ station: 'Functional', reason: 'x', qty: 2, cat: 'Part' }] } }] } } }];
    expect(ftyRows(none, ['1'], [], { '2026-11-14|1': { dismantle: 7 } })[0].dismantle).toBe(7);
  });
  it('isPartCat', () => { expect([isPartCat('Part'), isPartCat(' part '), isPartCat('Process'), isPartCat('')]).toEqual([true, true, false, false]); });
});
