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

// 31-12-2026: the model code before the family guess, and a number of 5 digits is a product code (GODREJ 00576)
describe('model code before the model family', () => {
  const godrej = () => {
    setMasterRows([
      { model: 'UNO 100 5.0SB3 GPGR', company: 'GODREJ', cycle: 20 }, { model: 'WSEDGERIO100 5.0TB3DXSLGR', company: 'GODREJ', cycle: 24 },
      { model: 'WTT90UDX/BKSSDG5GTD', company: 'VOLTAS', cycle: 20 }, { model: 'WTT90UDX/GRSSWH4PTD', company: 'VOLTAS', cycle: 20 },
    ]);
    setLineModels([{ model: 'UNO 1005.0TB3  DX', modelCode: '00576', companyTitle: 'GODREJ' }, { model: 'WSEDGERIO100 5.0TB3DXSLGR', modelCode: '00576', companyTitle: 'GODREJ' }]);
  };
  it('the cycle of the same code (24 s), not of the family that starts alike (20 s)', () => {
    godrej();
    const r = masterFor({ model: 'UNO 1005.0TB3  DX', company: 'GODREJ', modelCode: '00576' });
    expect([r?.cycle, r?.viaCodeNo]).toEqual([24, '00576']);
  });
  it('without a sibling of the code the family still answers', () => {
    godrej();
    const r = masterFor({ model: 'WTT90UDXGTD', company: 'VOLTAS', modelCode: '1200379' });
    expect([r?.cycle, !!r?.viaFamily]).toEqual([20, true]);
  });
});
