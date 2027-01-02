import { describe, it, expect } from 'vitest';
import { native, cost, total, optName, chipName, nextOption, freeName, nItems, applyOps, pairOf, varOf, cellVar, daysOf, moneyIn, gridIn, opsOf, fromCcm, sayOf, cccBook, sumOf, usualOf, catsOf, itemsIn, parsOf, parKey, specOf, readOf, headCost, rs, money, signed, pct, HEADS } from '../src/utils/ccc';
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
  it('the workbook is made', () => { const s = { ...S(), log: LOG }; const B = cccBook(s, s.opts[0], s.opts[1]); expect(B.map((x) => x.name)).toEqual(['Summary', 'Comparison', 'Specs', 'All options', 'Variance history']); expect(B[1].rows[5][7].v).toBe(400); expect(B[4].rows).toHaveLength(6); expect(B[2].rows[1].map((x) => x.v)).toEqual(['Motor', 'Make / grade / remark', '', '', '', 'Al']); expect(B[0].rows[4].slice(0, 4).map((x) => x.v)).toEqual(['Motor', 400, 396, 4]); expect(buildXlsx(B).length).toBeGreaterThan(3000); });

  // 02-01-2027 (plant: "spec jaise CCM me popup padhta hai" and "pehle summary tab aana chahiye tha")
  it('the parameters of an item and the readings of every option', () => {
    const it0 = { i: 'm', n: 'Drive motor', g: 'Motors' }; const U = usualOf(it0); expect(U.slice(0, 2).map((x) => `${x.n}|${x.u}`)).toEqual(['Rated power|W', 'Speed|rpm']); expect(parsOf({ ...it0, ps: [{ k: 'a', n: 'X' }] })).toEqual([{ k: 'a', n: 'X' }]);
    expect(new Set(U.map((x) => x.k)).size).toBe(U.length); expect(U.every((x) => /^[a-z][a-z0-9]{1,15}$/.test(x.k))).toBe(true); expect(parKey(' Rated  POWER ')).toBe(parKey('rated power'));
    for (const n of [...HEADS, 'Lid glass', 'Inner tub', 'Carton + EPS', 'PCBA main + display', 'Something else']) expect(usualOf({ n }).length).toBeGreaterThan(3);
    const pw = U[0].k; let s = applyOps(S(), [{ t: 'pars', i: 'm', set: U }, { t: 'pars', i: 'm', set: [{ k: pw, s: '180 ± 5' }] }, { t: 'cell', o: 'o1', i: 'm', f: 'r', k: pw, v: '180' }, { t: 'cell', o: 'c1', i: 'm', f: 'r', k: pw, v: ' 170 ' }, { t: 'cell', o: 'c1', i: 'm', f: 'r', k: 'nokey', v: '1' }]);
    expect(s.items[0].ps[0]).toEqual({ k: pw, n: 'Rated power', u: 'W', s: '180 ± 5' }); expect(s.opts[1].cells.m).toEqual({ q: 1, p: 4, c: 'USD', x: 10, sp: 'Al', r: { [pw]: '170' } });
    expect(specOf(s.opts[1].cells.m, s.items[0])).toBe('Al · 170 W'); expect(specOf(s.opts[0].cells.m, s.items[0])).toBe('180 W'); expect(readOf(s.opts[1].cells.m, s.items[0])).toEqual({ n: U.length, r: 1, ng: 1 }); expect(readOf(s.opts[0].cells.m, s.items[0]).ng).toBe(0);
    expect(total(s.opts[1], FX)).toBeCloseTo(646, 6);
    s = applyOps(s, [{ t: 'cell', o: 'o1', i: 'm', f: 'r', k: pw, v: '' }]); expect(s.opts[0].cells.m).toEqual({ p: 400 }); s = applyOps(s, [{ t: 'pardel', i: 'm', k: pw }]); expect(s.opts[1].cells.m.r).toBeUndefined(); expect(s.items[0].ps).toHaveLength(U.length - 1); expect(s.opts[1].cells.m.sp).toBe('Al');
    expect(sayOf({ k: 'cell', f: 'r', n: 'Motor', pn: 'Rated power', u: 'W', a: '170', b: '175' })).toEqual({ what: 'Motor', f: 'Spec · Rated power', a: '170 W', b: '175 W' });
  });
  it('the readings of a CCM part come along', () => {
    const L = fromCcm({ mats: [], fx: {}, parts: [{ id: 'a', name: 'Motor wash', kind: 'bop', specs: [{ n: 'Rated power', u: 'W', s: '120', o: '118', c: '' }, { n: 'Make', o: 'X', c: 'Y' }, { n: ' ' }] }] }, null, () => 'i1'); const [p, m] = L[0].ps;
    expect([p.n, p.u, p.s, m.n]).toEqual(['Rated power', 'W', '120', 'Make']); expect(L[0].o.r).toEqual({ [p.k]: '118', [m.k]: 'X' }); expect(L[0].c.r).toEqual({ [m.k]: 'Y' });
  });
  it('the summary: groups, where ours is costlier or cheaper, currencies, what is not priced', () => {
    const s = S(); const Q = sumOf(s, s.opts[0], s.opts[1]); expect(Q.groups.map((g) => [g.k, g.own, g.o, Math.round(g.c), g.d == null ? null : Math.round(g.d)])).toEqual([['Motor', true, 400, 396, 4], ['Plastic parts', false, 200, 0, null], ['Packing', true, 0, 250, null]]);
    expect(Q.groups.reduce((x, g) => x + g.o, 0)).toBeCloseTo(Q.T.o, 9); expect(Q.groups.reduce((x, g) => x + (g.d || 0), 0)).toBeCloseTo(Q.T.d, 9); expect(Q.more.map((r) => r.n)).toEqual(['Motor']); expect(Q.less).toEqual([]);
    expect(Q.cur.c.nat.USD).toBeCloseTo(4.4, 9); expect(Q.cur.c.nat.CNY).toBe(20); expect(Q.cur.c.sum).toBeCloseTo(Q.T.c, 9); expect(Q.miss).toEqual({ o: ['Packing'], c: ['Plastic'] });
  });

  // 02-01-2027 (plant: "isme category add kar do")
  it('the category of an item: put on, changed, taken off; the ones to choose from', () => {
    let s = applyOps(S(), [{ t: 'item', i: 'm', g: 'Motors' }]); expect(s.items[0].g).toBe('Motors'); expect(s.items[0].n).toBe('Motor'); s = applyOps(s, [{ t: 'item', i: 'm', g: 'My own' }]); expect(catsOf(s).slice(-2)).toEqual(['Other', 'My own']); expect(catsOf(s)[0]).toBe('Plastic parts');
    s = applyOps(s, [{ t: 'item', i: 'm', g: '', n: 'Drive motor' }]); expect('g' in s.items[0]).toBe(false); expect(s.items[0].n).toBe('Drive motor'); expect(sayOf({ k: 'item', f: 'g', n: 'Motor', b: 'Motors' })).toEqual({ what: 'Motor', f: 'Category', a: '—', b: 'Motors' });
  });
  it('rows pasted from Excel: with a header row in any order, and without one', () => {
    let k = 0; const id = () => `i${k += 1}`; const a = itemsIn([['Category', 'Item', 'Price', 'Qty', 'Spec'], ['Motors', 'Drive motor', '$11.8', '1', 'Copper'], ['', 'Knob', '12', '4', ''], ['x', '', '1', '', '']], id, 'Plastic parts');
    expect(a).toEqual([{ i: 'i1', n: 'Drive motor', g: 'Motors', o: { sp: 'Copper', q: 1, p: 11.8, c: 'USD' } }, { i: 'i2', n: 'Knob', g: 'Plastic parts', o: { q: 4, p: 12 } }]);
    expect(itemsIn([['Inlet hose', '1.2 m', '1', '48']], id)).toEqual([{ i: 'i3', n: 'Inlet hose', o: { sp: '1.2 m', q: 1, p: 48 } }]); expect(itemsIn([['HI']], id, 'Glass')).toEqual([{ i: 'i4', n: 'HI', g: 'Glass', o: {} }]);
  });
  // 02-01-2027 (fine tuning): two options were called "Option 3" after removing some, and "Option 2" did not say whose it is
  it('names of options: whose it is, never two alike; a new one gets a free number', () => {
    const o = (id, side, n = '', m = '') => ({ o: id, s: side, b: '', m, n, cells: {} }); const L = [o('o1', 'o', 'Option 3'), o('o2', 'o', 'Option 4'), o('c1', 'c'), o('c2', 'c', 'Option 2')];
    expect(L.map((x) => optName(x, L))).toEqual(['Dixon · Option 3', 'Dixon · Option 4', 'Competitor 1', 'Competitor · Option 2']); expect(L.map((x) => chipName(x, L))).toEqual(['Option 3', 'Option 4', 'Competitor 1', 'Option 2']);
    expect(nextOption(L.slice(0, 2))).toBe('Option 5'); expect(nextOption(L.slice(2))).toBe('Option 3'); expect(nextOption([o('o1', 'o')])).toBe('Option 2'); expect(nextOption([o('o1', 'o', 'Al motor'), o('o2', 'o', 'Cu motor')])).toBe('Option 3');
    const D = [o('o1', 'o', 'Option 3'), o('o2', 'o', 'Option 3'), o('o3', 'o', '', 'G75'), o('o4', 'o', '', 'G75'), o('o5', 'o', 'Al', 'G75')]; expect(D.map((x) => optName(x, D))).toEqual(['Dixon · Option 3 (1)', 'Dixon · Option 3 (2)', 'G75 (1)', 'G75 (2)', 'G75 · Al']); expect(new Set(D.map((x) => chipName(x, D))).size).toBe(5);
  });
  it('names of comparisons: one of each', () => {
    expect(freeName('A vs B', [])).toBe('A vs B'); expect(freeName(' a vs b ', ['A vs B'])).toBe('a vs b (2)'); expect(freeName('A vs B', ['A vs B', 'A vs B (2)'])).toBe('A vs B (3)'); expect(freeName('A vs B (2)', ['A vs B (2)'])).toBe('A vs B (3)'); expect(freeName('x'.repeat(100), ['x'.repeat(100)]).length).toBeLessThanOrEqual(100);
  });
  it('prices as they are written here, and no sign on what is 0', () => {
    expect(['120/-', 'Rs. 1,20,000 /-', '₹45/-', '/-', '12/5'].map((t) => moneyIn(t).v)).toEqual([120, 120000, 45, null, NaN]); expect([signed(0.001), signed(-0.001), signed(0.01), signed(0.4, 0), signed(-12.5)]).toEqual(['₹ 0.00', '₹ 0.00', '+₹ 0.01', '₹ 0', '−₹ 12.50']); expect([pct(0.0002), pct(-0.0002), pct(0.05), pct(-0.05)]).toEqual(['0.0%', '0.0%', '+5.0%', '−5.0%']); expect([nItems(1), nItems(0), nItems(7)]).toEqual(['1 item', '0 items', '7 items']);
  });
});
