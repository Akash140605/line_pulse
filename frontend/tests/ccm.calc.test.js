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

import { fromCostingWorkbook, buildUp } from '../src/utils/ccm';
describe('CCM sub-assembly (PCBA) and the PCB workbooks', () => {
  const parts = [
    { id: 'pcb', name: 'PCB', kind: 'other', price: 195 },
    { id: 'mcu', name: 'MCU', kind: 'bop', price: 6, cur: 'USD', loss: 0.5, adder: 5 },
    { id: 'pcba', name: 'PCBA', kind: 'assy', sub: [{ part: 'pcb', qty: 1 }, { part: 'mcu', qty: 2 }], smt: 100, tht: 20, test: 10 },
    { id: 'tub', name: 'Tub', kind: 'mould', mat: 'pp', wt: 1000, scrap: 0 },
  ];
  const d2 = { mats: [{ id: 'pp', name: 'PP', rate: 100 }], fx: { USD: 85 }, parts };
  const by = Object.fromEntries(parts.map((p) => [p.id, p]));
  it('a sub-assembly: components × qty + SMT + THT + test', () => {
    const c = partCost(parts[2], ratesNow(d2), by);
    expect(c.bop).toBeCloseTo(195 + 2 * 6 * 85 * 1.055); expect(c.conv).toBe(130);
    expect(c.byCur.USD).toBeCloseTo(2 * 6 * 85 * 1.055);
  });
  it('its change splits into the component drivers', () => {
    const A = ratesOf({ id: 'v', name: 'v', fx: { USD: 80 }, parts: { mcu: { price: 5.5, adder: 3 }, pcba: { smt: 90 } } }, d2);
    const v = variance({ rows: [{ part: 'pcba', qty: 1 }, { part: 'tub', qty: 1 }] }, by, A, ratesNow(d2), { pp: 'PP' });
    expect(v.drivers.reduce((t, x) => t + x.v, 0)).toBeCloseTo(v.d);
    expect(v.drivers.find((x) => x.key === 'proc').v).toBeCloseTo(10);
  });
  it('price build-up', () => {
    const b = buildUp({ rm: 100, bop: 100, proc: 50, conv: 50, extra: 0 }, { matOh: 2, mfgOh: 10, sga: 5, profit: 8, freight: 1 });
    expect(b.mat).toBe(200); expect(b.matOh).toBe(4); expect(b.mfgOh).toBe(10);
    expect(b.exw).toBeCloseTo((314 * 1.05) * 1.08); expect(b.price).toBeCloseTo(b.exw * 1.01);
  });
  it('a PCBA workbook BOM sheet', () => {
    const sheets = [
      { name: '03 Costing Summary', rows: [['2  Components - price x quantity', '1000'], ['3  Component attrition & overage', '5'], ['4  Inbound freight, duty & sourcing premium', '30'], ['6  SMT line (print, place, reflow, AOI)', '90'], ['9  THT, selective / wave', '20'], ['10  Test, programming & inspection', '10']] },
      { name: '04 Assembly Specification', rows: [['Assembly part number', 'PCBA-1'], ['Description', 'Control PCBA']] },
      { name: '05 Commercial Inputs', rows: [['Currency', 'Rate to costing currency'], ['INR', '1'], ['USD', '84.5']] },
      { name: '06 BOM Costing', rows: [['Line', 'Designators', 'Description', 'Manufacturer part no.', 'Category', 'Mount', 'Package class', 'Qty / board', 'Pins', 'Unit price (quote ccy)', 'Price ccy', 'Price source', 'Loss % override'],
        ['1', 'U1', 'MCU', 'MCU-1', 'IC', 'SMT', 'QFP', '1', '100', '6.2', 'USD', 'Distributor', ''], ['2', 'R', 'Resistors', 'R-0402', 'Passive', 'SMT', '0402', '80', '2', '0.12', 'INR', 'Distributor', '0.02']] },
    ];
    const r = fromCostingWorkbook(sheets);
    expect(r.kind).toBe('pcba'); expect(r.assy.code).toBe('PCBA-1'); expect(r.fx.USD).toBe(84.5);
    expect(r.parts.map((p) => [p.code, p.cur, p.loss])).toEqual([['MCU-1', 'USD', 0.5], ['R-0402', 'INR', 2]]);
    expect(r.sub).toEqual([{ code: 'MCU-1', qty: 1 }, { code: 'R-0402', qty: 80 }]);
    expect(r.conv).toEqual({ smt: 90, tht: 20, test: 10, proc: 0 }); expect(r.adder).toBe(3);
  });
});

import { byGroup, capacityKg, addTemplate, SAWM_TEMPLATE, grpOf } from '../src/utils/ccm';
describe('CCM for SAWM', () => {
  it('capacity of the model master', () => { expect([capacityKg({ capacity: '7.5 Kg' }), capacityKg({ capacity: '8KG' }), capacityKg({ capacity: '' })]).toEqual([7.5, 8, 0]); });
  it('the template adds its parts once, plastics on PP / ABS', () => {
    const d = { mats: [{ id: 'pp', name: 'PP' }, { id: 'abs', name: 'ABS' }], parts: [] };
    let k = 0; const r = addTemplate(d, () => `i${k++}`);
    expect(r.added).toBe(SAWM_TEMPLATE.length);
    expect(d.parts.find((p) => p.code === 'SAWM-CPNL').mat).toBe('abs');
    expect(addTemplate(d, () => 'z').added).toBe(0);
  });
  it('cost by group', () => {
    const parts = [{ id: 'a', name: 'Tub', kind: 'mould', mat: 'pp', wt: 1000 }, { id: 'b', name: 'Motor', kind: 'bop', price: 500, grp: 'Motors' }];
    const by = Object.fromEntries(parts.map((p) => [p.id, p]));
    const R = ratesNow({ mats: [{ id: 'pp', name: 'PP', rate: 100 }], parts });
    expect(byGroup({ rows: [{ part: 'a', qty: 1 }, { part: 'b', qty: 2 }], extra: 10 }, by, R)).toEqual([['Motors', 1000], ['Plastic parts', 100], ['Other ₹ a set', 10]]);
    expect(grpOf({ kind: 'assy' })).toBe('PCBA / electronics');
  });
});

import { isPerfLoss } from '../src/utils/ole';
describe('model change is a performance loss (25-12-2026)', () => {
  it('loss or planned stop, with or without a model', () => {
    expect(isPerfLoss({ reason: 'Model Change', min: 20 })).toBe(true);
    expect(isPerfLoss({ reason: 'Planned model changeover', min: 20 }, true)).toBe(true);
    expect(isPerfLoss({ reason: 'Motor Shortage', min: 20 })).toBe(false);
    expect(isPerfLoss({ reason: 'Tea break', min: 10 }, true)).toBe(false);
  });
});

import { normalizeFolders } from '../src/utils/uiSettings';
describe('CCM in its own folder', () => {
  it('moved out of Budget into "CCM" right after it', () => {
    const f = normalizeFolders([{ name: 'Overview', ids: ['dash'] }, { name: 'Budget', ids: ['bddash', 'ccm'] }, { name: 'Admin', ids: ['setup'] }], 3);
    expect(f.find((x) => x.name === 'Budget').ids.includes('ccm')).toBe(false);
    const i = f.findIndex((x) => x.name === 'CCM');
    expect(f[i].ids).toEqual(['ccm']); expect(f[i - 1].name).toBe('Budget');
  });
});
