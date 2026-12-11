import { describe, it, expect } from 'vitest';
import { setMasterRows, setLineModels, masterFor } from '../src/utils/targetMethods';

// 11-12-2026: a line name the master does not know takes the cycle time of a name with the same company + model code
describe('cycle time by model code', () => {
  setMasterRows([
    { model: 'WTT70DLIM/BKSSBK4GTD', company: 'VOLTAS', cycle: 21 },
    { model: 'ES-SD120NB-HS', company: 'SHARP', cycle: 24 },
    { model: 'AAA111', company: 'X', cycle: 20 }, { model: 'BBB222', company: 'X', cycle: 25 },
  ]);
  setLineModels([
    { model: 'WTT70DLIM\\BKSSBK4GTD', modelCode: '1200984', companyTitle: 'VOLTAS' },
    { model: '70DLIM BK4GTD', modelCode: '1200984', companyTitle: 'VOLTAS' },
    { model: 'ES-SD120NB-HS', modelCode: 'SD', companyTitle: 'SHARP' },
    { model: 'ES-SDSD80NBTS', modelCode: 'SD', companyTitle: 'SHARP' },
    { model: 'AAA111', modelCode: '7777777', companyTitle: 'X' }, { model: 'BBB222', modelCode: '7777777', companyTitle: 'X' }, { model: 'CCC333', modelCode: '7777777', companyTitle: 'X' },
  ]);
  it('same company + code: the cycle time of the known name', () => {
    const r = masterFor({ model: '70DLIM BK4GTD', company: 'VOLTAS', modelCode: '1200984' });
    expect([r?.cycle, r?.viaCode]).toEqual([21, 'WTT70DLIM\\BKSSBK4GTD']);
    expect(masterFor({ model: '70DLIM BK4GTD', company: 'VOLTAS' })?.cycle).toBe(21);   // the code found from the line list
  });
  it('a short code is not trusted', () => { expect(masterFor({ model: 'ES-SDSD80NBTS', company: 'SHARP', modelCode: 'SD' })).toBe(null); });
  it('names of one code with different cycle times: no guess', () => { expect(masterFor({ model: 'CCC333', company: 'X', modelCode: '7777777' })).toBe(null); });
  it('another company with the same code: nothing', () => { expect(masterFor({ model: '70DLIM BK4GTD', company: 'GODREJ', modelCode: '1200984' })).toBe(null); });
});
