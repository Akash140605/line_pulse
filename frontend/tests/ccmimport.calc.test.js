import { describe, it, expect } from 'vitest';
import { qpaOf, wtOf, setQpa, bomCost, ratesNow, addTemplate } from '../src/utils/ccm';
import { planImport, applyImport, numIn, headOf } from '../src/utils/ccmImport';

const mk = () => { let k = 0; return () => `n${k++}`; };
const base = () => ({ mats: [{ id: 'pp', name: 'PP', rate: 100 }], fx: { USD: 85 }, parts: [
  { id: 'cab', code: 'CAB', name: 'Cabinet', kind: 'mould', mat: 'pp', wt: 3000, scrap: 3, proc: 12, note: 'keep me', price: 0, cur: 'INR' },
  { id: 'cap', code: 'SAWM-0200', name: 'Motor capacitor', kind: 'bop', price: 20, cur: 'INR', wt: 50 },
  { id: 'leg', code: '', name: 'Leg', kind: 'mould', mat: 'pp', wt: 25, qpa: 4 }],
  boms: { m1: { rows: [{ part: 'leg', qty: 4 }, { part: 'cab', qty: 1 }], extra: 5 }, m2: { rows: [{ part: 'leg', qty: 6 }] } } });
const models = [{ id: 'm1', code: 'SAP1', model: 'WT-A' }, { id: 'm2', code: 'SAP2', model: 'WT-B' }];

describe('CCM QPA and total part weight (26-12-2026)', () => {
  it('QPA: its own, the standard SAWM one, else 1', () => { const d = base(); expect(d.parts.map(qpaOf)).toEqual([1, 2, 4]); expect(qpaOf({ qpa: 0 })).toBe(0); });
  it('a model: net weight = Σ weight × QPA, raw material with scrap', () => {
    const d = base(); const by = Object.fromEntries(d.parts.map((p) => [p.id, p])); const c = bomCost(d.boms.m1, by, ratesNow(d));
    expect(c.net).toBeCloseTo(3.1); expect(c.kg).toBeCloseTo(3.09 + 0.1); expect(c.rows[0].wtSet).toBe(100);
  });
  it('a sub-assembly weighs its parts', () => { const by = { a: { id: 'a', kind: 'bop', wt: 10 } }; expect(wtOf({ id: 'x', kind: 'assy', sub: [{ part: 'a', qty: 3 }] }, null, by)).toBe(30); });
  it('a changed QPA goes to the models that had the old one', () => {
    const d = base(); expect(setQpa(d, d.parts[2], 5)).toBe(1);
    expect(d.boms.m1.rows[0].qty).toBe(5); expect(d.boms.m2.rows[0].qty).toBe(6);
  });
  it('the template carries the QPA', () => { const d = { mats: [], parts: [] }; addTemplate(d, mk()); expect(d.parts.find((p) => p.code === 'SAWM-0200').qpa).toBe(2); });
});

describe('CCM Excel import (26-12-2026)', () => {
  it('numbers as typed', () => { expect([numIn('3,200'), numIn('₹ 12.5'), numIn('3 %'), numIn('2 kg'), numIn('')]).toEqual([3200, 12.5, 3, 2, null]); expect(Number.isNaN(numIn('abc'))).toBe(true); });
  it('headings, with title rows above', () => { const h = headOf([['CCM'], [], ['S.No', 'Part Name', 'Part No', 'Qty / set', 'Part Wt (g)', 'Total Wt (g)', 'RM']]); expect(h.h).toBe(2); expect(h.C).toEqual({ name: 1, code: 2, qpa: 3, wt: 4, total: 5, mat: 6 }); });
  it('new, changed, same and wrong rows; blanks keep what is there', () => {
    const d = base();
    const p = planImport([{ name: 'Parts', rows: [['Part code', 'Part name', 'Type', 'Material', 'Weight g', 'QPA', 'Total weight g', 'Process ₹', 'Price'],
      ['CAB', 'Cabinet', '', '', '3,200', '', '', '', ''], ['', 'Leg', '', 'PP', 25, 4, 100, '', ''], ['LID', 'Lid', 'Moulded', 'ABS', '', 2, 900, '', ''], ['X', 'Bolt', 'Bought out', '', 'abc', 8, '', '', 1], ['CAB', 'Cabinet', '', '', 1, '', '', '', '']] }], d, models);
    expect(p.parts.map((x) => x.st)).toEqual(['upd', 'same', 'new', 'bad', 'bad']);
    expect(p.parts[0].diff.map((x) => [x.l, x.a, x.b])).toEqual([['Weight g', 3000, 3200]]);
    expect(p.mats).toEqual(['ABS']); expect(p.parts[2].set.wt).toBe(450);
    const r = applyImport(d, p, mk()); expect([r.add, r.upd]).toEqual([1, 1]);
    const cab = d.parts.find((x) => x.id === 'cab'); expect([cab.wt, cab.scrap, cab.proc, cab.mat, cab.note]).toEqual([3200, 3, 12, 'pp', 'keep me']);
    const lid = d.parts.find((x) => x.code === 'LID'); expect([lid.kind, lid.qpa, d.mats.find((m) => m.id === lid.mat).name]).toEqual(['mould', 2, 'ABS']);
  });
  it('a sheet with models fills their parts', () => {
    const d = base();
    const p = planImport([{ name: 'BOM', rows: [['Model code', 'Model', 'Part code', 'Part name', 'QPA'], ['SAP1', 'WT-A', 'CAB', 'Cabinet', 1], ['SAP1', 'WT-A', '', 'Leg', 8], ['SAP2', '', 'CAB', '', 2], ['', 'NOPE', 'CAB', '', 1], ['SAP2', '', 'NEW', 'New clip', 3]] }], d, models);
    expect(p.boms.map((b) => [b.name, b.rows.length])).toEqual([['WT-A', 2], ['WT-B', 2]]); expect(p.miss).toEqual([{ name: 'NOPE', rows: 1 }]);
    applyImport(d, p, mk());
    expect(d.boms.m1.rows.find((x) => x.part === 'leg').qty).toBe(8); expect(d.boms.m1.extra).toBe(5); expect(qpaOf(d.parts[2])).toBe(4);
    expect(d.boms.m2.rows.length).toBe(2); expect(d.parts.some((x) => x.name === 'New clip')).toBe(true);
  });
  it('a part list straight into one model, or beside its old parts', () => {
    const d = base(); const sh = [{ name: 'P', rows: [['Part name', 'QPA'], ['Motor capacitor', 3]] }];
    applyImport(d, planImport(sh, d, models), mk(), { model: 'm1', replace: false });
    expect(d.boms.m1.rows.map((x) => [x.part, x.qty])).toEqual([['leg', 4], ['cab', 1], ['cap', 3]]);
    applyImport(d, planImport(sh, d, models), mk(), { model: 'm1' }); expect(d.boms.m1.rows.length).toBe(1);
  });
  it('a known part with a wrong cell is not changed but stays in its model', () => {
    const d = base(); const p = planImport([{ name: 'Parts', rows: [['Part code', 'Part name', 'Weight g'], ['CAB', 'Cabinet', 'abc']] }, { name: 'Model BOM', rows: [['Model', 'Part code', 'QPA'], ['WT-A', 'CAB', 1]] }], d, models);
    const r = applyImport(d, p, mk()); expect([p.parts[0].st, r.lost, d.boms.m1.rows.length, d.parts[0].wt]).toEqual(['bad', 0, 1, 3000]);
  });
  it('a skipped row is left out', () => { const d = base(); const p = planImport([{ name: 'P', rows: [['Part name', 'Weight g'], ['Leg', 30], ['Zed', 5]] }], d); const r = applyImport(d, p, mk(), { skip: new Set([p.parts[0].key]) }); expect([r.add, r.upd, d.parts[2].wt]).toEqual([1, 0, 25]); });
});

import { sapBom, sapSheets } from '../src/utils/sapBom';
describe('SAP BOM of a model → CCM (28-12-2026)', () => {
  const H = ['Material', 'Plant', 'BOM Usage', 'Alternative Bom', 'Valid From', 'Base Quantity', 'Sr. Number', 'Component/Item Code', 'Item Description', 'Item Category', 'QPA', 'UOM', 'Prod. Location', 'Group', 'Priority', 'Strategy', 'Usage prob.', 'Make', 'Location', 'Description'];
  const L = (sr, code, name, q, uom = 'ST', g = '', pri = 0, use = 0) => ['SAP1', '1018', 1, '02', '', 1, sr, code, name, 'L', q, uom, '1FTH', g, pri, '', use, '', '', 'FA WM X'];
  const rows = [H, L('0010', '2DTUB', 'TUB T9 WHITE PP 1363', 1), L('0020', '3KMOT0001I', 'MOTOR WASH 120W KENNING', 1, 'ST', 'WM', 2, 0), L('0020', '3BMOT', 'MOTOR WASH 120W BUTTERFLY', 1, 'ST', 'WM', 1, 100),
    L('0030', '300J', 'JOINT SHAFT ASSEMBLY', 1), L('0030', '300B', 'BRAKE PLATE ASSY', 1), L('0040', '2DHOL', 'SPIN TUB HOLDER 1363', 1), L('0050', '300SCW', 'SCREW 4X8MM', 29), L('0060', '300T', 'FOAM TAPE', 2.5, 'M'), L('0070', '300SCW', 'SCREW 4X8MM', 1)];
  it('the QPA column (not Base Quantity), one part of the alternates, two parts without a group stay two', () => {
    const b = sapBom(rows); const l = b.models[0].lines;
    expect(l.map((x) => x.code)).toEqual(['2DTUB', '3BMOT', '300J', '300B', '2DHOL', '300SCW', '300T', '300SCW']); expect(b.alts).toBe(1);
    expect(l[1]).toMatchObject({ kind: 'bop', grp: 'Motors', alt: '3KMOT0001I MOTOR WASH 120W KENNING', qty: 1 }); expect(l[4]).toMatchObject({ kind: 'mould', mat: 'PP' }); expect(l[5].qty).toBe(29);
  });
  it('through the import: parts, the model filled, a repeated part added up; a normal sheet is left alone', () => {
    const s = sapSheets([{ name: 'Sheet1', rows }]); const d = { mats: [{ id: 'pp', name: 'PP', rate: 0 }], fx: {}, parts: [], boms: {} }; const p = planImport(s.sheets, d, models);
    expect(p.parts.every((x) => x.st === 'new')).toBe(true); const r = applyImport(d, p, mk()); expect(r).toMatchObject({ add: 8, boms: 1, lost: 0 });
    const q = Object.fromEntries(d.boms.m1.rows.map((x) => [d.parts.find((y) => y.id === x.part).code, x.qty])); expect(q).toMatchObject({ '300SCW': 30, '300T': 2.5, '3BMOT': 1 });
    expect(d.parts.find((x) => x.code === '3BMOT')).toMatchObject({ pri: 1, ag: 'SAP1 0020 WM', use: 100 }); expect(d.parts.find((x) => x.code === '3KMOT0001I')).toMatchObject({ pri: 2, ag: 'SAP1 0020 WM', use: 0, grp: 'Motors' }); expect(q['3KMOT0001I']).toBe(undefined); expect(d.parts.find((x) => x.code === '300T').note).toBe('QPA in metres');
    const again = planImport(s.sheets, d, models); expect(again.parts.every((x) => x.st === 'same')).toBe(true);
    const plain = [{ name: 'Parts', rows: [['Part name', 'QPA'], ['Leg', 4]] }]; expect(sapSheets(plain)).toEqual({ sheets: plain, sap: null });
  });
});
