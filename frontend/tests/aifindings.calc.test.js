import { describe, it, expect } from 'vitest';
import { aiFindings } from '../src/utils/aiFindings';

const S = {
  total: { plan: 5000, target: 4800, qty: 4200, ach: 0.875, ole: 0.8, A: 0.85, P: 0.95, Q: 0.99, idle: 180, run: 1800, stops: 9, rework: 30, fpy: 0.993, pl: 25000, achUpph: 3.1, tgtUpph: 3.5 },
  lines: [
    { line: 1, target: 2400, qty: 2350, ach: 0.979, ole: 0.9, pl: 2000 },
    { line: 2, target: 2400, qty: 1850, ach: 0.771, ole: 0.7, topReason: 'Material Shortage', pl: 23000 },
  ],
  hours: new Map([[1, { 9: { qty: 200, plan: 300 }, 10: { qty: 300, plan: 300 } }], [2, { 9: { qty: 150, plan: 300 } }]]),
  reasons: [{ name: 'Material Shortage', dept: 'Stores', min: 120, lines: [2] }],
  defects: [{ name: 'Scratch', qty: 20, lines: new Set([2]) }],
  slow: [{ model: 'M1', line: 2, act: 12, std: 10, lostMin: 40 }],
};

describe('aiFindings', () => {
  it('verdict, the weakest line, the top reason and actions', () => {
    const F = aiFindings(S);
    expect(F.verdict.title).toBe('600 pcs short of target');
    expect(F.verdict.tone).toBe('bad');
    const line = F.points.find((p) => p.key === 'line');
    expect(line.title).toBe('Line 2 is the weakest');
    expect(line.text).toContain('550 pcs short');
    expect(F.points.find((p) => p.key === 'reason').text).toContain('67% of all idle');
    expect(F.points.find((p) => p.key === 'hour').title).toContain('09:00');
    expect(F.points[0].tone).toBe('bad');
    expect(F.actions.length).toBeGreaterThanOrEqual(4);
    expect(F.actions.length).toBeLessThanOrEqual(5);
  });
  it('empty input', () => {
    expect(aiFindings(null).points).toEqual([]);
  });
});
