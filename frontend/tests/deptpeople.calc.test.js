import { describe, it, expect } from 'vitest';
import { readPeopleSheet, placeOf, importPreview, importRecords, deptHeads, rowsFromPeople, peopleSheetRows } from '../src/utils/deptPeople';

// 24-12-2026 (plant: "har department me jo jo hain unki details … upload kren sheet to apni apni jgh chle jayenge … jo reh jayenge unko manual")
const depts = [
  { id: 'd1', name: 'Moulding Production' }, { id: 'd4', name: 'Line-1' }, { id: 'd5', name: 'Line-2' },
  { id: 'd16', name: 'DA QA Line-1' }, { id: 'd17', name: 'DA QA Line-2' }, { id: 'd21', name: 'House Keeping' },
];
const H = ['S.NO', 'PAYCODE', 'NAME', 'COMPANY', 'DEPT', 'SUB-DEPT', 'DESIG', 'CADRE', 'DOJ'];
const sheet = [
  ['Attendance till 18 Dec'],
  H,
  [1, '021456', 'Paras Singh', 'ASMA ENTERPRISES', 'APPLIANS', 'ASSEMBLY', 'HELPER', 'UNSKILLED', '09/05/2023'],
  [2, '030001', 'Ravi', 'TEAM LEASE', 'MOULDING', 'PRODUCTION', 'HELPER', 'UNSKILLED', ''],
  [3, '030002', 'Sita', 'OM ENTERPRISES', 'APPLIANS', 'HOUSEKEEPING', 'HELPER', 'SKILLED', ''],
  [4, '021456', 'dup', '', '', '', '', '', ''],
  [5, '', 'no code', '', '', '', '', '', ''],
];

describe('Department people — reading the sheet', () => {
  it('one person per code, heading found below a title, category from company / cadre', () => {
    const l = readPeopleSheet(sheet);
    expect(l.map((p) => [p.code, p.dept, p.sub, p.cat])).toEqual([['021456', 'APPLIANS', 'ASSEMBLY', 'Unskilled'], ['030001', 'MOULDING', 'PRODUCTION', 'Team Lease'], ['030002', 'APPLIANS', 'HOUSEKEEPING', 'Skilled']]);
    expect(l[0].doj).toBe('2023-05-09');
  });
  it('no PAYCODE / NAME heading → a clear error', () => {
    expect(() => readPeopleSheet([['A', 'B'], [1, 2]])).toThrow(/PAYCODE/);
  });
});

describe('Department people — placing', () => {
  const l = readPeopleSheet(sheet);
  it('rule with one department places; Assembly (Line-1 / Line-2) waits for a hand choice', () => {
    expect(placeOf(l[1], depts, null)).toEqual({ bd: 'd1', how: 'rule', options: [] });
    expect(placeOf(l[2], depts, null).bd).toBe('d21');
    expect(placeOf(l[0], depts, null)).toEqual({ bd: '', how: '', options: ['d4', 'd5'] });
  });
  it('a BUDGET DEPARTMENT column wins (name written loosely)', () => {
    expect(placeOf({ ...l[0], bdName: 'line 2' }, depts, null)).toEqual({ bd: 'd5', how: 'sheet', options: [] });
  });
  it('a person already placed keeps the place while the sheet group is the same; a new group goes by the rule again', () => {
    expect(placeOf(l[0], depts, { bd: 'd4', dept: 'APPLIANS', sub: 'ASSEMBLY' }).how).toBe('kept');
    expect(placeOf(l[2], depts, { bd: 'd4', dept: 'APPLIANS', sub: 'ASSEMBLY' })).toEqual({ bd: 'd21', how: 'rule', options: [] });
  });
});

describe('Department people — import preview', () => {
  const l = readPeopleSheet(sheet);
  const master = {
    '021456': { code: '021456', name: 'Paras Singh', company: 'ASMA ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: 'HELPER', cadre: 'UNSKILLED', cat: 'Unskilled', doj: '2023-05-09', bd: 'd4', act: true },
    '030002': { code: '030002', name: 'Sita', company: 'OM ENTERPRISES', dept: 'APPLIANS', sub: 'HOUSEKEEPING', desig: 'HELPER', cadre: 'UNSKILLED', cat: 'Unskilled', bd: 'd21', act: false },
    '099999': { code: '099999', name: 'Old', bd: 'd5', act: true, cat: 'Unskilled' },
  };
  it('new / same / back and the people not in the sheet', () => {
    const pv = importPreview(l, master, depts);
    expect(pv.rows.map((r) => [r.code, r.status, r.bd])).toEqual([['021456', 'same', 'd4'], ['030001', 'new', 'd1'], ['030002', 'back', 'd21']]);
    expect(pv.left.map((p) => p.code)).toEqual(['099999']);
    expect(pv.n).toMatchObject({ all: 3, new: 1, same: 1, back: 1, left: 1, open: 0 });
  });
  it('records: the people of the sheet working, the missing ones left only when asked', () => {
    const pv = importPreview(l, master, depts);
    expect(importRecords(pv, false).length).toBe(3);
    const r = importRecords(pv, true);
    expect(r[3]).toEqual({ code: '099999', act: false });
    expect(r.every((x, i) => i === 3 || x.act === true)).toBe(true);
  });
  it('first import: Assembly people are open until a department is chosen', () => {
    expect(importPreview(l, {}, depts).n.open).toBe(1);
  });
  it('a STATUS Left row of a downloaded list marks the person left', () => {
    const l2 = readPeopleSheet([['PAYCODE', 'NAME', 'BUDGET DEPARTMENT', 'STATUS'], ['1', 'A', 'Line-1', 'Working'], ['2', 'B', 'Line-2', 'Left']]);
    const pv = importPreview(l2, {}, depts);
    expect(pv.rows.map((r) => [r.status, r.bd])).toEqual([['new', 'd4'], ['gone', 'd5']]);
    expect(importRecords(pv, false).map((x) => x.act)).toEqual([true, false]);
  });
});

describe('Department people — counts and the day entry', () => {
  const master = {
    a: { code: 'a', bd: 'd4', cat: 'Unskilled' }, b: { code: 'b', bd: 'd4', cat: 'Unskilled' }, c: { code: 'c', bd: 'd4', cat: 'Skilled' },
    d: { code: 'd', bd: 'd4', cat: 'Skilled', act: false }, e: { code: 'e', bd: 'd5', cat: 'Unskilled' },
  };
  it('working people of a department per category', () => {
    expect(deptHeads(master, 'd4')).toEqual({ total: 3, cats: { Unskilled: 2, Skilled: 1 } });
  });
  it('entry rows in the department category order, only categories with people', () => {
    expect(rowsFromPeople(master, 'd4', ['Unskilled', 'Semiskilled', 'Skilled', 'Team Lease'], { start: '09:00', end: '17:30' }))
      .toEqual([{ cat: 'Unskilled', qty: '2', start: '09:00', end: '17:30' }, { cat: 'Skilled', qty: '1', start: '09:00', end: '17:30' }]);
  });
  it('download rows carry the department name and read back to the same places', () => {
    const rows = peopleSheetRows(master, depts);
    expect(rows[0]).toMatchObject({ PAYCODE: 'a', 'BUDGET DEPARTMENT': 'Line-1', STATUS: 'Working' });
    const back = readPeopleSheet([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
    expect(importPreview(back, {}, depts).rows.map((r) => r.bd)).toEqual(['d4', 'd4', 'd4', 'd4', 'd5']);
  });
});
