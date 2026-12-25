import { describe, it, expect } from 'vitest';
import { ratesNow, ratesOf, partCost, bomCost, variance, partsFromSheet } from '../src/utils/ccm';

// 25-12-2026 (plant: "PP / ABS … motor ki cost dollar me … RM cost ka variance")
const doc = {
  mats: [{ id: 'pp', name: 'PP', rate: 120 }, { id: 'abs', name: 'ABS', rate: 200 }],
  fx: { USD: 85 },
  parts: [
    { id: 'tub', name: 'Tub', kind: 'mould', mat: 'pp', wt: 2000, scrap: 5, proc: 30 },
    { id: 'panel', name: 'Panel', kind: 'mould', mat: 'abs', wt: 500, scrap: 0, proc: 10 },
    { id: 'motor', name: 'Motor', kind: 'bop', price: 20, cur: 'USD', proc: 0 },
    { id: 'screw', name: 'Screw', kind: 'other', price: 0.5 },
  ],
};
const byId = Object.fromEntries(doc.parts.map((p) => [p.id, p]));
const bom = { rows: [{ part: 'tub', qty: 1 }, { part: 'panel', qty: 1 }, { part: 'motor', qty: 1 }, { part: 'screw', qty: 20 }], extra: 15 };

describe('CCM cost', () => {
  it('a moulded part: weight × scrap × ₹/kg + process', () => {
    const c = partCost(doc.parts[0], ratesNow(doc));
    expect(c.kg).toBeCloseTo(2.1); expect(c.rm).toBeCloseTo(252); expect(c.total).toBeCloseTo(282);
  });
  it('a bought-out part in dollars', () => { expect(partCost(doc.parts[2], ratesNow(doc)).total).toBe(1700); });
  it('a missing rate is flagged', () => {
    expect(partCost({ id: 'm', name: 'M', kind: 'bop', price: 5, cur: 'EUR' }, ratesNow(doc)).missing).toBe('EUR rate');
    expect(partCost({ id: 'm', name: 'M', kind: 'mould', mat: '', wt: 10 }, ratesNow(doc)).missing).toBe('material');
  });
  it('a model: Σ qty × part + extra, by material and currency', () => {
    const b = bomCost(bom, byId, ratesNow(doc));
    expect(b.total).toBeCloseTo(282 + 110 + 1700 + 10 + 15);
    expect(b.byMat.pp).toBeCloseTo(252); expect(b.byCur.USD).toBe(1700);
  });
  it('the change splits exactly by driver', () => {
    const A = ratesOf({ id: 'v1', name: 'Nov', mats: { pp: 110, abs: 200 }, fx: { USD: 83 }, parts: { motor: { price: 19 }, tub: { wt: 1900 } } }, doc);
    const B = ratesNow(doc);
    const v = variance(bom, byId, A, B, { pp: 'PP', abs: 'ABS' });
    const sum = v.drivers.reduce((t, x) => t + x.v, 0);
    expect(sum).toBeCloseTo(v.d);
    const get = (k) => v.drivers.find((x) => x.key === k)?.v || 0;
    expect(get('mat:pp')).toBeCloseTo(1.995 * 10);   // 1900 g × 1.05 at +10 ₹/kg
    expect(get('fx:USD')).toBeCloseTo(20 * 2);
    expect(get('price')).toBeCloseTo(1 * 83);
    expect(get('wt')).toBeCloseTo(0.105 * 120);
  });
  it('parts from a sheet', () => {
    const r = partsFromSheet([['Part code', 'Part name', 'Type', 'Material', 'Weight g', 'Scrap %', 'Process ₹', 'Price', 'Currency'],
      ['P1', 'Tub', 'Moulded', 'PP', 2000, 5, 30, '', ''], ['M1', 'Motor', 'Bought out', '', '', '', '', 20, 'usd'], ['X', 'Lid', 'Moulded', 'PC', 300]], doc.mats);
    expect(r.parts.map((p) => [p.kind, p.mat, p.cur])).toEqual([['mould', 'pp', 'INR'], ['bop', '', 'USD'], ['mould', '', 'INR']]);
    expect(r.bad.length).toBe(1);
  });
});
