import { describe, it, expect } from 'vitest';
import { SHIFT_PLANT } from '../src/utils/shift';
import { oleLineDay } from '../src/utils/ole';

// 15-12-2026 (plant: "45 minutes ka break bhi hai har line pr · Line 4 me tea kyu nhi li"): lunch 30 + tea 15 come off every
// finished day, also when the line closed before the tea break (Line 4, 14-12: last scan 17:28 → 09:00–17:28 − 45 min)
describe('every line: lunch + tea out of the planned time', () => {
  const targets = { 1: { cycle: 20 } };
  const day = (last) => {
    const hrs = [];
    for (let h = 9; h <= Math.floor(last / 60); h++) hrs.push({ hour: h, quantity: 150, models: [{ mmId: 1, model: 'A', quantity: 150 }] });
    return oleLineDay({ hours: hrs, targets, entries: {}, shift: SHIFT_PLANT, endMin: last });
  };
  it('closed 17:28 (before tea): 8 h 28 min − 45 min = 463 min', () => {
    expect(Math.round(day(17 * 60 + 28).total.plannedMin)).toBe(463);
  });
  it('closed 19:32 (after tea): 10 h 32 min − 45 min = 587 min, as before', () => {
    expect(Math.round(day(19 * 60 + 32).total.plannedMin)).toBe(587);
  });
  it('a half day closed at 12:00 keeps only its 3 hours', () => {
    expect(Math.round(day(12 * 60).total.plannedMin)).toBe(180);
  });
});
