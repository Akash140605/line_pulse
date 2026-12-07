import { describe, it, expect } from 'vitest';
import { modelOptions, companiesOf, filterModels, looksLikeBarcode, codeMatchLocal, addScannedPiece } from '../src/utils/modelPick';

// 07-12-2026: Quality entry → model picker (any model of the line, company filter, search, scanned barcode)
describe('Quality entry model picker', () => {
  const hour = [{ model: 'WTT70DLIM\\BKSSBK4GTD', quantity: 24 }, { model: '70DLIM 5', quantity: 60 }];
  const day = [{ model: 'WTT70DLIM\\BKSSBK4GTD' }, { model: 'WT10C4260GG' }];
  const mes = [
    { model: '70DLIM 5', modelCode: '1200751', companyTitle: 'VOLTAS' },
    { model: 'WTT80DBLGBLSSWH5GLDE', modelCode: '1200760', companyTitle: 'VOLTAS' },
    { model: 'WT10C4260GG', modelCode: '1N60', companyTitle: 'SAMSUNG' },
    { model: 'WT70C3000RR', modelCode: '1N57', companyTitle: 'SAMSUNG' },
    { model: 'DX10FGGR', modelCode: '8810', companyTitle: 'DIXON' },
  ];
  const master = [{ model: 'WTT70DLIM\\BKSSBK4GTD', company: 'VOLTAS', lines: [1, 2] }, { model: 'ONLY L4', company: 'GODREJ', lines: [4] }, { model: 'wt70c3000rr', company: 'SAMSUNG' }];
  const O = modelOptions({ hour, day, mes, master, line: 1 });
  it('this hour first (most pieces first), then the day, then every other model of the line — none twice', () => {
    expect(O.map((o) => [o.group, o.model])).toEqual([
      ['hour', '70DLIM 5'], ['hour', 'WTT70DLIM\\BKSSBK4GTD'], ['day', 'WT10C4260GG'],
      ['all', 'WTT80DBLGBLSSWH5GLDE'], ['all', 'WT70C3000RR'], ['all', 'DX10FGGR'],
    ]);
  });
  it('company and code come with the model (MES first, else the model master)', () => {
    expect(O.find((o) => o.model === '70DLIM 5')).toMatchObject({ company: 'VOLTAS', code: '1200751', qty: 60 });
    expect(O.find((o) => o.model === 'WTT70DLIM\\BKSSBK4GTD').company).toBe('VOLTAS');
  });
  it('a model master row of another line is not offered', () => { expect(O.some((o) => o.model === 'ONLY L4')).toBe(false); });
  it('company chips: most models first', () => { expect(companiesOf(O)).toEqual(['VOLTAS', 'SAMSUNG', 'DIXON']); });
  it('search: words in any order, no spaces / signs needed; company filter', () => {
    expect(filterModels(O, '70 dlim').map((o) => o.model)).toEqual(['70DLIM 5', 'WTT70DLIM\\BKSSBK4GTD']);
    expect(filterModels(O, 'samsung').map((o) => o.model)).toEqual(['WT10C4260GG', 'WT70C3000RR']);
    expect(filterModels(O, '', 'DIXON').map((o) => o.model)).toEqual(['DX10FGGR']);
    expect(filterModels(O, '1200760').map((o) => o.model)).toEqual(['WTT80DBLGBLSSWH5GLDE']);
    expect(filterModels(O, 'zzz')).toEqual([]);
  });
  it('a scanned barcode is told apart from a model name', () => {
    expect([looksLikeBarcode('1200751A26L003334'), looksLikeBarcode('WTT80DBLGBLSSWH5GLDE'), looksLikeBarcode('70 dlim'), looksLikeBarcode('12345')]).toEqual([true, false, false, false]);
  });
  it('without the server: the model whose code the barcode starts with', () => {
    expect(codeMatchLocal('1200751A26L003334', O)?.model).toBe('70DLIM 5');
    expect(codeMatchLocal('9999999999', O)).toBe(null);
  });
  it('Scan piece: +1 on the row of that model without a defect, else a new row of 1', () => {
    const blank = () => ({ station: 'LQC', model: '', reason: '', qty: '' });
    let r = addScannedPiece([], '70DLIM 5', blank);
    expect([r.rows, r.added]).toEqual([[{ station: 'LQC', model: '70DLIM 5', reason: '', qty: '1' }], true]);
    r = addScannedPiece(r.rows, '70DLIM 5', blank);
    expect([r.rows[0].qty, r.rows.length, r.added]).toEqual(['2', 1, false]);
    r = addScannedPiece([{ model: '70DLIM 5', reason: 'Leak', qty: '3' }], '70DLIM 5', blank);
    expect([r.rows.length, r.rows[0].qty, r.rows[1].qty]).toEqual([2, '3', '1']);
  });
});
