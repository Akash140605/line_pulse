import { describe, it, expect } from 'vitest';
import { scheduleTwoWays } from '../src/utils/prodBoard';

describe('schedule adherence two ways (09-12-2026)', () => {
  const lines = [{ line: 1, models: [{ mmId: 1, model: 'A-1' }, { mmId: 2, model: 'B' }], dhm: [['2026-12-08', 9, 1, 120], ['2026-12-08', 10, 2, 30], ['2026-12-09', 9, 1, 50]] }];
  const plans = { '2026-12-08': { rows: [{ line: 1, model: 'A1', plan: 100 }, { line: 1, model: 'B', plan: 50 }, { line: 2, model: 'C', plan: 10 }] } };
  const S = scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-01', end: '2026-12-09' });
  it('quantity: all made ÷ plan; model mix: each model up to its plan', () => {
    expect(S.lines[0]).toMatchObject({ line: '1', plan: 150, made: 150, met: 130 });
    expect(S.lines[0].qtyPct).toBe(100);
    expect(Math.round(S.lines[0].mixPct * 10) / 10).toBe(86.7);
    expect(S.days[0].short).toEqual([{ model: 'B', plan: 50, made: 30 }]);
  });
  it('a day made without a plan is listed, other lines left out', () => {
    expect(S.noPlanDays).toEqual([{ date: '2026-12-09', line: '1', made: 50 }]);
    expect(S.total.plan).toBe(150);
  });
});

describe('plan model written a little differently (09-12-2026)', () => {
  it('WTT90UDX/BKGR4KGTD in the plan finds WTT90UDXG/BKGR4KGTD made on the line; an exact name keeps its own pieces', () => {
    const lines = [{ line: 2, models: [{ mmId: 1, model: 'WTT90UDXG/BKGR4KGTD' }, { mmId: 2, model: 'WTT80DGRG/GRSSWH5GBDE' }, { mmId: 3, model: 'WTT80DGRG' }], dhm: [['2026-12-08', 9, 1, 380], ['2026-12-08', 10, 2, 100], ['2026-12-08', 10, 3, 50]] }];
    const plans = { '2026-12-08': { rows: [{ line: 2, model: 'WTT90UDX/BKGR4KGTD', plan: 400 }, { line: 2, model: 'WTT80DGRG', plan: 60 }, { line: 2, model: 'WTT80DGRG/GRSSWH5GBDE', plan: 100 }] } };
    const S = scheduleTwoWays({ plans, lines, ids: ['2'], start: '2026-12-08', end: '2026-12-08' });
    expect(S.lines[0].met).toBe(380 + 50 + 100);
    expect(S.days[0].alias).toEqual([{ plan: 'WTT90UDX/BKGR4KGTD', line: 'WTT90UDXG/BKGR4KGTD' }]);
  });
});

describe('plan row found by its SAP code through the Model master (09-12-2026)', () => {
  it('plan WTT80DBLG/BLSSWH5GLDE (code 1VS…) = line 80DBLG/BLSSWH5GLDE through the master row', () => {
    const master = { m1: { id: 'm1', code: '1VS0040718BL01', model: 'WTT80DBLG/BLSSWH5GLDE' } };
    const masterOf = (x) => (x.modelCode === '1VS0040718BL01' || /80DBLG/.test(x.model) ? master.m1 : null);
    const lines = [{ line: 1, models: [{ mmId: 5, model: '80DBLG/BLSSWH5GLDE' }, { mmId: 6, model: 'XYZ' }], dhm: [['2026-12-08', 9, 5, 700], ['2026-12-08', 9, 6, 20]] }];
    const plans = { '2026-12-08': { rows: [{ line: 1, model: 'WTT80DBLG/BLSSWH5GLDE', code: '1VS0040718BL01', plan: 800 }, { line: 1, model: 'GONE', plan: 50 }] } };
    const S = scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-08', end: '2026-12-08', masterOf });
    const m = S.models.find((x) => x.model === 'WTT80DBLG/BLSSWH5GLDE');
    expect([m.actual, m.lineModel, m.how, m.status]).toEqual([700, '80DBLG/BLSSWH5GLDE', 'SAP code → Model master', 'Short']);
    expect(S.models.find((x) => x.model === 'GONE').status).toBe('Not made');
    expect(S.extra).toEqual([{ date: '2026-12-08', line: '1', model: 'XYZ', actual: 20 }]);
  });
});

describe('plan names checked against the line on the real 08/09-12 plans (09-12-2026)', () => {
  const run = (models, dhm, rows) => scheduleTwoWays({ plans: { '2026-12-08': { rows } }, lines: [{ line: 4, models, dhm }], ids: ['4'], start: '2026-12-08', end: '2026-12-08' });
  it('the same model on two plan rows is one row with both quantities', () => {
    const S = run([{ mmId: 1, model: 'WSAXIS DX 70 5.0SN2T WNRD' }], [['2026-12-08', 9, 1, 188]], [{ line: 4, model: 'WSAXIS DX 70 5.0 WNRD', code: 'C1', plan: 193 }, { line: 4, model: 'WSAXIS DX 70 5.0 WNRD', code: 'C1', plan: 200 }]);
    expect(S.models.map((m) => [m.plan, m.actual, m.how])).toEqual([[393, 188, 'similar name']]);
  });
  it('the closest line name wins (70DLIM BK4GTD 200, not WTT70DLIM 5 with 8); a different brand is not taken', () => {
    const S = run([{ mmId: 1, model: 'WTT70DLIM 5' }, { mmId: 2, model: '70DLIM BK4GTD' }, { mmId: 3, model: 'UNO75.50SB2WNRD' }], [['2026-12-08', 9, 1, 8], ['2026-12-08', 9, 2, 200], ['2026-12-08', 9, 3, 128]],
      [{ line: 4, model: 'WTT70DLIM/BKSSBK4GTD', plan: 200 }, { line: 4, model: 'WSDGE 75 5.0 SB2 WNRD', plan: 500 }]);
    expect(S.models.map((m) => [m.model, m.lineModel, m.actual, m.status])).toEqual([['WSDGE 75 5.0 SB2 WNRD', '', 0, 'Not made'], ['WTT70DLIM/BKSSBK4GTD', '70DLIM BK4GTD', 200, 'Met']]);
  });
  it('CRLW012SMF202301 = CRLW12SMF; another colour of the same machine is not the plan model', () => {
    const S = run([{ mmId: 1, model: 'CRLW12SMF' }, { mmId: 2, model: 'WTT12UEA/BKSSDG4PTDA' }], [['2026-12-08', 9, 1, 194], ['2026-12-08', 9, 2, 1]],
      [{ line: 4, model: 'CRLW012SMF202301', plan: 200 }, { line: 4, model: 'WTT12UEA/BKSSDG5GTDA', plan: 31 }]);
    expect(S.models.map((m) => [m.model, m.actual])).toEqual([['WTT12UEA/BKSSDG5GTDA', 0], ['CRLW012SMF202301', 194]]);
    expect(S.extra.map((x) => x.model)).toEqual(['WTT12UEA/BKSSDG4PTDA']);
  });
});
