import { describe, it, expect } from 'vitest';
import { oleLineDay, setOleConfig, OLE_CFG_DEFAULT, shiftTargetOf, planTargetOf, runTargetOf, oleSum } from '../src/utils/ole';

// 14-12-2026 (plant): Plant Efficiency's Plan Target Qty = Hourly Analysis' Target — a finished day's last hour in full,
// though the day's time ends at the last scan (19:30) for Availability and the run-time target
describe('OLE plan target matches Hourly Analysis', () => {
  it('last hour counted in full — for the card and for Performance too (14-12-2026: "bahar alag kyun")', () => {
    setOleConfig({ ...OLE_CFG_DEFAULT });
    const hours = [18, 19].map((h) => ({ hour: h, quantity: 100, models: [{ mmId: 1, model: 'A', quantity: 100 }] }));
    const D = oleLineDay({ hours, targets: { 1: { cycle: 30 } }, entries: {}, endMin: 19 * 60 + 30 });
    const r19 = D.rows.find((x) => x.hour === 19);
    expect(r19.shiftPlanQty).toBe(120);                 // 60 min ÷ 30 s
    expect(r19.planQty).toBe(120);                      // Performance uses the same hourly plan (no idle written)
    const t = oleSum(D.rows);
    expect(shiftTargetOf(t)).toBe(210);                 // 18–19 has the 18:30–18:45 tea break: 90 + 120
    expect(planTargetOf(t)).toBe(210); expect(runTargetOf(t)).toBe(210);
  });
});
