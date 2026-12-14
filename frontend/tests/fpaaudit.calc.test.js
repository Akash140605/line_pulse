import { describe, it, expect } from 'vitest';
import { FPA_POINTS, FPA_SLOTS } from '../src/utils/fpaTemplate';
import { modelsBySlot, defaultType, roundResult, sheetSummary, ngRegister, slotOfHour, needsReading, fpaSheet } from '../src/utils/fpaAudit';

// 14-12-2026: the plant's Process audit check sheet (DIX/WM/QAD/05) — FPA / LPA audit
describe('FPA / LPA audit', () => {
  it('the check sheet of the plant: 18 stages, 64 check points, 5 rounds', () => {
    expect(FPA_POINTS.length).toBe(64);
    expect(new Set(FPA_POINTS.map((p) => p.sno)).size).toBe(18);
    expect(new Set(FPA_POINTS.map((p) => p.id)).size).toBe(64);
    expect(FPA_SLOTS.map((s) => s.k)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(needsReading(FPA_POINTS.find((p) => p.id === 'p13'))).toBe(true);   // torque meter
    expect(needsReading(FPA_POINTS[0])).toBe(false);                           // visual
  });
  it('rounds by hour and the models running in each round', () => {
    expect([8, 9, 10, 11, 13, 16, 17, 20, 21].map(slotOfHour)).toEqual(['s1', 's1', 's1', 's2', 's3', 's4', 's5', 's5', 's5']);
    const M = modelsBySlot([{ hour: 9, models: [{ mmId: 1, model: 'A', company: 'VOLTAS', quantity: 40 }] }, { hour: 10, models: [{ mmId: 2, model: 'B', quantity: 90 }, { mmId: 1, model: 'A', quantity: 20 }] }, { hour: 14, models: [{ mmId: 2, model: 'B', quantity: 50 }] }]);
    expect(M.s1.map((m) => [m.model, m.qty])).toEqual([['B', 90], ['A', 60]]);
    expect(M.s3[0].model).toBe('B');
    expect(M.day.map((m) => m.model)).toEqual(['A', 'B']);   // in the order they started
  });
  it('round type, result, compliance and the NG register', () => {
    expect(defaultType('s1', null)).toBe('FPA');
    expect(defaultType('s5', null)).toBe('LPA');
    const doc = { date: '2026-12-14', line: '1', model: 'A', slots: { s2: { type: 'FPA', marks: { p6: { r: 'OK' } } } } };
    expect(defaultType('s3', doc)).toBe('Process');   // a model that came at 11: its first round (s2) is the FPA
    expect(defaultType('s2', doc)).toBe('FPA');
    const all = Object.fromEntries(FPA_POINTS.map((p) => [p.id, { r: 'OK' }]));
    expect(roundResult({ marks: all }).result).toBe('OK');
    expect(roundResult({ marks: { p6: { r: 'OK' } } }).result).toBe('Open');
    const ng = { ...all, p13: { r: 'NG', v: '9', n: 'screw loose' }, p21: { r: 'NA' } };
    expect(roundResult({ marks: ng })).toMatchObject({ result: 'NG', ng: 1, na: 1, ok: 62 });
    const S = sheetSummary({ slots: { s1: { type: 'FPA', marks: all }, s2: { type: 'Process', marks: ng } } });
    expect(S.result).toBe('NG'); expect(S.compliance).toBeCloseTo(126 / 127, 6);
    const reg = ngRegister([{ date: '2026-12-14', line: '1', model: 'A', slots: { s2: { type: 'Process', marks: ng, by: 'QA' } } }]);
    expect(reg.length).toBe(1); expect(reg[0]).toMatchObject({ stage: 'GEAR BOX ASSY', reading: '9', note: 'screw loose', slot: '11 am to 1 pm', by: 'QA' });
  });
  it('the Excel sheet keeps the plant layout (header rows, 11 columns, merged S.No / stage cells)', () => {
    const sh = fpaSheet({ date: '2026-12-14', line: '1', model: 'A', brand: 'VOLTAS', slots: { s1: { type: 'FPA', marks: { p6: { r: 'OK' }, p13: { r: 'NG', v: '9' } } } } });
    expect(sh.rows[4].map((c) => c.v.split('\n')[0]).slice(0, 7)).toEqual(['S.No.', 'Resp.', 'Stage', 'Parameter', 'Specification', 'Method', '9 am to 11 am']);
    expect(sh.rows[5][6]).toEqual({ v: 'OK', s: 'gDone' });
    expect(sh.merges).toContain('A6:A11');   // stage 1 over its 6 check points
    expect(sh.rows.some((r) => r?.[0]?.v === 'Extra Check point : -')).toBe(true);
  });
});
