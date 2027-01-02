import { describe, it, expect } from 'vitest';
import { native, cost, total, optName, applyOps, pairOf, varOf, cellVar, daysOf, moneyIn, gridIn, opsOf, fromCcm, sayOf, cccBook, headCost, rs, money, signed, HEADS } from '../src/utils/ccc';
import { buildXlsx } from '../src/utils/xlsxWriter';

// 02-01-2027 (plant: "CCM jaisa ek CCC bana do …"): the sums of CCC · customer cost comparison
const FX = { USD: 90, CNY: 12.5 };
const S = () => ({ id: 's1', name: 'T', fx: { ...FX }, fxLive: true, items: [{ i: 'm', n: 'Motor' }, { i: 'p', n: 'Plastic', g: 'Plastic parts' }, { i: 'k', n: 'Packing' }],
  opts: [{ o: 'o1', s: 'o', b: 'LLOYD', m: 'G75', mid: 'x', n: '', cells: { m: { p: 400 }, p: { q: 2, p: 100 } } }, { o: 'c1', s: 'c', b: '', m: '', n: '', cells: { m: { q: 1, p: 4, c: 'USD', x: 10, sp: 'Al' }, k: { p: 20, c: 'CNY' } } }], log: [] });

describe('CCC', () => {
  it('cost of a box and of an option, in ₹ at the rate', () => {
    expect(cost({ q: 2, p: 4.2, c: 'USD', x: 10 }, FX)).toBeCloseTo(831.6, 6); expect(native({ q: 2, p: 4.2, c: 'USD', x: 10 })).toBeCloseTo(9.24, 6);
    expect(cost({ q: 0, p: 5 }, FX)).toBe(0); expect(cost({ sp: 'PP' }, FX)).toBe(0); expect(total(S().opts[1], FX)).toBeCloseTo(396 + 250, 6);
    expect(headCost({ INR: 10, USD: 2, CNY: 4 }, FX)).toBe(240);
  });
  it('the difference is of the items priced on both sides', () => {
    const s = S(); const { rows, T } = pairOf(s, s.opts[0], s.opts[1]);
    expect([T.o, T.on, T.c, T.cn, T.n]).toEqual([600, 2, 646, 2, 1]); expect(T.d).toBeCloseTo(4, 6); expect(T.pct).toBeCloseTo(4 / 396, 6);
    expect(rows.map((r) => r.d == null)).toEqual([false, true, true]);
    expect(pairOf(s, s.opts[0], { cells: {} }).T.d).toBeNull();
  });
  it('the changes here are those of the server', () => {
    const s0 = S(); const s = applyOps(s0, [{ t: 'cell', o: 'o1', i: 'k', f: 'p', v: '12' }, { t: 'cell', o: 'o1', i: 'm', f: 'p', v: '' }, { t: 'cell', o: 'c1', i: 'm', f: 'c', v: 'INR' }, { t: 'optadd', s: 'c', o: 'c2', from: 'c1', set: { n: 'B' } }, { t: 'items', o: 'o1', oc: 'c1', items: [{ i: 'z', n: 'Freight', o: { p: 9 }, c: { p: 1, c: 'USD' } }, { i: 'm', n: 'twice' }] }, { t: 'itemdel', i: 'p' }, { t: 'item', i: 'k', n: 'Carton' }, { t: 'name', v: 'N' }, { t: 'fx', live: false, rates: { USD: 91 } }]);
    expect(s.opts[0].cells).toEqual({ k: { p: 12 }, z: { p: 9 } }); expect(s.opts[1].cells.m).toEqual({ q: 1, p: 4, x: 10, sp: 'Al' }); expect(s.opts[2]).toMatchObject({ o: 'c2', s: 'c', n: 'B' }); expect(s.opts[2].cells.k).toEqual({ p: 20, c: 'CNY' });
    expect(s.items.map((x) => x.n)).toEqual(['Motor', 'Carton', 'Freight']); expect([s.name, s.fxLive, s.fx]).toEqual(['N', false, { USD: 91, CNY: 12.5 }]);
    expect(s0.opts[0].cells.m.p).toBe(400); expect(s0.items).toHaveLength(3);   // the sheet before is not touched
    expect(applyOps(s, [{ t: 'optdel', o: 'c2' }, { t: 'optset', o: 'c1', set: { b: 'Midea' } }]).opts.map((o) => o.b)).toEqual(['LLOYD', 'Midea']);
  });
  it('names of the options', () => { const s = S(); expect(s.opts.map((o) => optName(o, s.opts))).toEqual(['LLOYD G75', 'Competitor 1']); expect(optName({ o: 'x', s: 'c', b: 'LG', m: 'T80', n: 'Cu motor' }, s.opts)).toBe('LG T80 · Cu motor'); });
  const LOG = [{ at: '2027-01-03 09:00:00', by: 'live rate', k: 'fx', v: 'fx', o: 'c1', a: { USD: 90, CNY: 12.5 }, b: { USD: 91, CNY: 12.5 }, d: 11, t: 661 }, { at: '2027-01-02 12:00:00', k: 'cell', v: 'price', o: 'c1', i: 'm', n: 'Motor', f: 'p', a: 4, b: 4.5, ca: 'USD', cb: 'USD', d: 49.5, t: 650 }, { at: '2027-01-02 11:00:00', k: 'cell', v: 'qty', o: 'o1', i: 'm', f: 'q', b: 2, d: -5, t: 9 }, { at: '2027-01-02 10:00:00', k: 'item+', v: 'fill', o: 'c1', n: '3 items', d: 600, t: 600 }, { at: '2027-01-02 09:00:00', k: 'cell', o: 'c1', i: 'm', f: 'sp', b: 'Cu' }];
  it('the variance kept: by reason, by option, by day; what is filled first is not a variance', () => {
    expect(varOf(LOG)).toEqual({ price: 49.5, qty: -5, duty: 0, cur: 0, fx: 11, sum: 55.5, fill: 600, n: 3 });
    expect(varOf(LOG, { o: 'c1' }).sum).toBe(60.5); expect(varOf(LOG, { from: '2027-01-03' }).sum).toBe(11); expect(cellVar(LOG)).toEqual({ 'c1|m': 49.5, 'o1|m': -5 });
    const d = daysOf(LOG); expect(d.map((g) => [g.day, g.rows.length, g.v.sum])).toEqual([['2027-01-03', 1, 11], ['2027-01-02', 4, 44.5]]);
  });
  it('a line of the log in words', () => {
    expect(sayOf(LOG[1])).toEqual({ what: 'Motor', f: 'Price', a: '$ 4', b: '$ 4.5' }); expect(sayOf(LOG[0])).toMatchObject({ f: 'Currency rate', a: '$1 = ₹ 90.00', b: '$1 = ₹ 91.00' });
    expect(sayOf(LOG[2])).toMatchObject({ a: '1', b: '2' }); expect(sayOf({ k: 'cell', f: 'c', a: 'INR', b: 'USD', n: 'M' })).toMatchObject({ a: '₹', b: '$' });
  });
  it('a price as people type it', () => {
    expect(['4.2', '$4.2', 'US$ 1,200', '¥30', '30 rmb', 'CNY 30', '₹ 1,200', 'Rs. 50', '', 'abc', '-4'].map((x) => { const m = moneyIn(x); return [m.v, m.c]; })).toEqual([[4.2, ''], [4.2, 'USD'], [1200, 'USD'], [30, 'CNY'], [30, 'CNY'], [30, 'CNY'], [1200, 'INR'], [50, 'INR'], [null, ''], [NaN, ''], [NaN, '']]);
    expect(opsOf('o1', 'm', 'p', '$4.2')).toEqual([{ t: 'cell', o: 'o1', i: 'm', f: 'p', v: 4.2, c: 'USD' }]); expect(applyOps(S(), opsOf('o1', 'm', 'p', '$4.2')).opts[0].cells.m).toEqual({ p: 4.2, c: 'USD' }); expect(applyOps(S(), opsOf('c1', 'm', 'p', '₹300')).opts[1].cells.m.c).toBeUndefined(); expect(opsOf('o1', 'm', 'q', 'x')).toEqual([]); expect(opsOf('o1', 'm', 'x', '10%')[0].v).toBe(10); expect(opsOf('o1', 'm', 'c', 'rmb')[0].v).toBe('CNY'); expect(opsOf('o1', 'm', 'p', '')[0].v).toBe('');
    expect(gridIn('a\t1\r\nb\t2\r\n')).toEqual([['a', '1'], ['b', '2']]); expect(gridIn('one value')).toBeNull();
  });
  it('the parts of CCM as items', () => {
    let k = 0; const doc = { mats: [{ id: 'pp', name: 'PP', rate: 100 }], fx: { USD: 90 }, parts: [{ id: '1', name: 'Tub', kind: 'mould', grp: 'Plastic parts', mat: 'pp', wt: 1000, scrap: 0, proc: 5, qpa: 1, cMat: 'PP', cWt: 900 }, { id: '2', name: 'Motor', kind: 'bop', grp: 'Motors', price: 4, cur: 'USD', adder: 5, loss: 0, qpa: 2 }, { id: '3', name: 'Screw', kind: 'other', grp: 'Hardware', price: 0, qpa: 8 }] };
    const L = fromCcm(doc, null, () => `i${k += 1}`);
    expect(L[0]).toEqual({ i: 'i1', n: 'Tub', g: 'Plastic parts', o: { sp: 'PP · 1000 g', p: 105 }, c: { sp: 'PP · 900 g' } }); expect(L[1].o).toEqual({ q: 2, p: 4, c: 'USD', x: 5 }); expect(L[2].o).toEqual({ q: 8 });
    expect(fromCcm(doc, new Set(['Motors']), () => 'a')).toHaveLength(1); expect(HEADS).toContain('Motors');
  });
  it('figures', () => { expect([rs(1234.5), rs(0.35), rs(-12.5), rs(null), money(4.2, 'USD'), signed(27), signed(-27.4), signed(-0.001)]).toEqual(['₹ 1,235', '₹ 0.35', '−₹ 12.50', '—', '$ 4.20', '+₹ 27.00', '−₹ 27.40', '₹ 0.00']); });
  it('the workbook is made', () => { const s = { ...S(), log: LOG }; const B = cccBook(s, s.opts[0], s.opts[1]); expect(B.map((x) => x.name)).toEqual(['Comparison', 'All options', 'Variance history']); expect(B[0].rows[5][7].v).toBe(400); expect(B[2].rows).toHaveLength(6); expect(buildXlsx(B).length).toBeGreaterThan(3000); });
});
