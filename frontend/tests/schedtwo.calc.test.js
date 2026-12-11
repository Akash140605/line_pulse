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

// 10-12-2026 (plant: "cycle time ke respect wala target bhi show kra do"): the cycle-time target next to the plan
import { ctTargetIndex } from '../src/utils/prodBoard';
import { oleLineDay, modelPerf } from '../src/utils/ole';
import { SHIFT_PLANT } from '../src/utils/shift';
describe('schedule adherence: cycle-time target (10-12-2026)', () => {
  const targets = { 1: { cycle: 24 }, 2: { cycle: 20 } };
  const hrs = [
    { hour: 10, quantity: 150, models: [{ mmId: 2, model: 'B', quantity: 150 }] },
    { hour: 11, quantity: 38, models: [{ mmId: 1, model: 'A', quantity: 38 }] },
  ];
  const entries = { 11: { losses: [{ reason: 'Cascade not available', min: 45 }] } };
  const L = oleLineDay({ hours: hrs, targets, entries, shift: SHIFT_PLANT, endMin: 12 * 60 });
  const R = { days: [{ date: '2026-12-01', byLine: { 1: { ok: true, ...L } } }] };
  const M = Object.fromEntries(modelPerf(R, ['1']).map((x) => [x.model, x]));
  const ct = ctTargetIndex(R, ['1']);
  it('each model = its Performance target, the line = their sum', () => {
    expect(ct.of('2026-12-01', '1', 'A')).toBe(M.A.target);
    expect(ct.of('2026-12-01', '1', 'b')).toBe(M.B.target);
    expect(ct.line('2026-12-01', '1')).toBe(M.A.target + M.B.target);
    expect(ct.of('2026-12-02', '1', 'A')).toBe(null);
  });
  it('the plan rows and the line card carry it', () => {
    const lines = [{ line: 1, models: [{ mmId: 1, model: 'A' }, { mmId: 2, model: 'B' }, { mmId: 3, model: 'C' }], dhm: [['2026-12-01', 10, 2, 150], ['2026-12-01', 11, 1, 38]] }];
    const plans = { '2026-12-01': { rows: [{ line: 1, model: 'A', plan: 100 }, { line: 1, model: 'B', plan: 100 }, { line: 1, model: 'C', plan: 20 }] } };
    const S = scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-01', end: '2026-12-01', ct });
    const by = Object.fromEntries(S.models.map((m) => [m.model, m]));
    expect(by.A.ctTarget).toBe(M.A.target);
    expect(by.C.ctTarget).toBe(null);   // not made: no run time, no cycle-time target
    expect(S.lines[0].ct).toBe(M.A.target + M.B.target);
    expect(Math.round(S.lines[0].ctPct)).toBe(Math.round((188 / (M.A.target + M.B.target)) * 100));
    expect(S.hasCt).toBe(true);
    expect(scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-01', end: '2026-12-01' }).hasCt).toBe(false);
  });
});

// 11-12-2026 (plant: "back log or fresh ke according do"): the actual goes to the backlog first, then to the fresh plan
describe('schedule adherence: backlog and fresh', () => {
  it('backlog first, rows of one model merged, a row without them is all fresh', () => {
    const plans = { '2026-12-10': { rows: [
      { line: 1, model: 'AAA', code: 'C1', backlog: 150, fresh: 600, plan: 750 },
      { line: 1, model: 'BBB', code: 'C2', backlog: 45, fresh: 0, plan: 45 }, { line: 1, model: 'BBB', code: 'C2', backlog: 0, fresh: 100, plan: 100 },
      { line: 1, model: 'CCC', code: 'C3', plan: 50 },
    ] } };
    const lines = [{ line: '1', models: [{ mmId: 1, model: 'AAA' }, { mmId: 2, model: 'BBB' }, { mmId: 3, model: 'CCC' }], dhm: [['2026-12-10', 9, 1, 400], ['2026-12-10', 10, 2, 30], ['2026-12-10', 11, 3, 50]] }];
    const S = scheduleTwoWays({ plans, lines, ids: ['1'], start: '2026-12-10', end: '2026-12-10' });
    const m = Object.fromEntries(S.models.map((x) => [x.model, [x.backlog, x.blMet, x.fresh, x.frMet]]));
    expect(m).toEqual({ AAA: [150, 150, 600, 250], BBB: [45, 30, 100, 0], CCC: [0, 0, 50, 50] });
    expect([S.total.bl, S.total.blMet, S.total.fr, S.total.frMet]).toEqual([195, 180, 750, 300]);
    expect(Math.round(S.total.blPct)).toBe(92);
  });
});
