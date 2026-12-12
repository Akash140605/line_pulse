import { describe, it, expect } from 'vitest';
import { taktRows, taktTotal, taktGroups } from '../src/utils/taktBoard';

const lines = [
  { line: 1, models: [{ mmId: 10, model: 'A', company: 'Voltas', modelCode: 'a1' }, { mmId: 11, model: 'B', company: 'Godrej' }],
    dhm: [['2026-12-12', 9, 10, 100, 2000, 100], ['2026-12-12', 10, 10, 50, 1100, 50], ['2026-12-12', 9, 11, 20, 400, 20], ['2026-12-01', 9, 11, 99, 99, 9]] },
  { line: 2, models: [{ mmId: 10, model: 'A', company: 'Voltas' }], dhm: [['2026-12-12', 9, 10, 30, 540, 30]] },
];
const STD = { A: 20, B: 25 };
const stdOf = (m) => STD[m.model] ?? null;

describe('Takt vs cycle (12-12-2026)', () => {
  const rows = taktRows({ lines, ids: [1, 2], start: '2026-12-10', end: '2026-12-12', stdOf });
  it('line × model rows: actual = Σ gaps ÷ gaps, % of std, extra time', () => {
    const a1 = rows.find((r) => r.line === '1' && r.model === 'A');
    expect([a1.qty, Math.round(a1.act * 100) / 100, a1.std, Math.round(a1.pct * 10) / 10, Math.round(a1.extraMin * 10) / 10]).toEqual([150, 20.67, 20, 103.3, 1.7]);
    const b1 = rows.find((r) => r.model === 'B');
    expect([b1.qty, b1.act, Math.round(b1.pct)]).toEqual([20, 20, 80]);   // the 01-12 row is outside the period
    expect(rows.find((r) => r.line === '2').act).toBe(18);
  });
  it('qty-weighted totals and groups', () => {
    const t = taktTotal(rows);
    expect(t.qty).toBe(200);
    expect(Math.round(t.pct * 10) / 10).toBe(Math.round(((150 * (3100 / 150) + 20 * 20 + 30 * 18) / (150 * 20 + 20 * 25 + 30 * 20)) * 1000) / 10);
    expect(taktGroups(rows, 'line').map((g) => g.name)).toEqual(['Line 1', 'Line 2']);
    expect(taktGroups(rows, 'company').map((g) => g.name)).toEqual(['Voltas', 'Godrej']);
    expect(taktGroups(rows, 'model').find((g) => g.name === 'A').qty).toBe(180);
  });
  it('a model without a standard cycle is listed, not counted', () => {
    const r2 = taktRows({ lines, ids: [1], start: '2026-12-12', end: '2026-12-12', stdOf: (m) => (m.model === 'A' ? 20 : null) });
    const t = taktTotal(r2);
    expect([t.qty, t.noStdQty, t.allQty]).toEqual([150, 20, 170]);
  });
});
