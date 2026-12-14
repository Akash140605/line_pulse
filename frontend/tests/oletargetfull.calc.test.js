import { describe, it, expect } from 'vitest';
import { oleLineDay, setOleConfig, OLE_CFG_DEFAULT, shiftTargetOf, planTargetOf, runTargetOf, oleSum } from '../src/utils/ole';

// 14-12-2026 (plant, HPR sheet Line 1 12-12: Tgt 1,557, 114.07 %): the HPR is the master — a finished day's last hour is
// counted up to the last scan (19:30) for the card's Plan Target Qty and for Performance alike
describe('OLE plan target = HPR', () => {
  it('last hour up to the last scan — card, run-time plan and HPR the same', () => {
    setOleConfig({ ...OLE_CFG_DEFAULT });
    const hours = [18, 19].map((h) => ({ hour: h, quantity: 100, models: [{ mmId: 1, model: 'A', quantity: 100 }] }));
    const D = oleLineDay({ hours, targets: { 1: { cycle: 30 } }, entries: {}, endMin: 19 * 60 + 30 });
    const r19 = D.rows.find((x) => x.hour === 19);
    expect(r19.shiftPlanQty).toBe(60);                  // 30 min (to the last scan) ÷ 30 s
    expect(r19.planQty).toBe(60);
    const t = oleSum(D.rows);
    expect(shiftTargetOf(t)).toBe(150);                 // 18–19 has the 18:30–18:45 tea break: 90 + 60
    expect(planTargetOf(t)).toBe(150); expect(runTargetOf(t)).toBe(150);
  });
});
