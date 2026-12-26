import { describe, it, expect } from 'vitest';
import { readPeopleSheet, placeOf, importPreview, importRecords, deptHeads, rowsFromPeople, peopleSheetRows, plantDepts, payCode, listFromAttendance } from '../src/utils/deptPeople';
import { parseDelimited } from '../src/utils/sheetRead';

// 24-12-2026 (plant: "har department me jo jo hain unki details … upload kren sheet to apni apni jgh chle jayenge … jo reh jayenge unko manual")
const depts = [
  { id: 'd1', name: 'Moulding Production' }, { id: 'd4', name: 'Line-1' }, { id: 'd5', name: 'Line-2' },
  { id: 'd16', name: 'DA QA Line-1' }, { id: 'd17', name: 'DA QA Line-2' }, { id: 'd21', name: 'House Keeping' },
];
const H = ['S.NO', 'PAYCODE', 'NAME', 'COMPANY', 'DEPT', 'SUB-DEPT', 'DESIG', 'CADRE', 'DOJ'];
const sheet = [
  ['Attendance till 18 Dec'],
  H,
  [1, '020001', 'Person Zero', 'ASMA ENTERPRISES', 'APPLIANS', 'ASSEMBLY', 'HELPER', 'UNSKILLED', '05/05/2023'],
  [2, '030001', 'Ravi', 'TEAM LEASE', 'MOULDING', 'PRODUCTION', 'HELPER', 'UNSKILLED', ''],
  [3, '030002', 'Sita', 'OM ENTERPRISES', 'APPLIANS', 'HOUSEKEEPING', 'HELPER', 'SKILLED', ''],
  [4, '020001', 'dup', '', '', '', '', '', ''],
  [5, '', 'no code', '', '', '', '', '', ''],
];

describe('Department people — reading the sheet', () => {
  it('one person per code, heading found below a title, category from company / cadre', () => {
    const l = readPeopleSheet(sheet);
    expect(l.map((p) => [p.code, p.dept, p.sub, p.cat])).toEqual([['020001', 'APPLIANS', 'ASSEMBLY', 'Unskilled'], ['030001', 'MOULDING', 'PRODUCTION', 'Team Lease'], ['030002', 'APPLIANS', 'HOUSEKEEPING', 'Skilled']]);
    expect(l[0].doj).toBe('2023-05-05');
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
  it('a person already placed keeps the place — also when the sheet group is another one (26-12-2026: HR\'s group is not where he works)', () => {
    expect(placeOf(l[0], depts, { bd: 'd4', dept: 'APPLIANS', sub: 'ASSEMBLY' }).how).toBe('kept');
    expect(placeOf(l[2], depts, { bd: 'd4', dept: 'APPLIANS', sub: 'ASSEMBLY' })).toEqual({ bd: 'd4', how: 'kept', options: [] });
    // a place that is no department of the budget any more is not kept: the rule again
    expect(placeOf(l[2], depts, { bd: 'd99', dept: 'APPLIANS', sub: 'ASSEMBLY' })).toEqual({ bd: 'd21', how: 'rule', options: [] });
  });
});

describe('Department people — import preview', () => {
  const l = readPeopleSheet(sheet);
  const master = {
    '020001': { code: '020001', name: 'Person Zero', company: 'ASMA ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: 'HELPER', cadre: 'UNSKILLED', cat: 'Unskilled', doj: '2023-05-05', bd: 'd4', act: true },
    '030002': { code: '030002', name: 'Sita', company: 'OM ENTERPRISES', dept: 'APPLIANS', sub: 'HOUSEKEEPING', desig: 'HELPER', cadre: 'UNSKILLED', cat: 'Unskilled', bd: 'd21', act: false },
    '099999': { code: '099999', name: 'Old', bd: 'd5', act: true, cat: 'Unskilled' },
  };
  it('new / same / back and the people not in the sheet', () => {
    const pv = importPreview(l, master, depts);
    expect(pv.rows.map((r) => [r.code, r.status, r.bd])).toEqual([['020001', 'same', 'd4'], ['030001', 'new', 'd1'], ['030002', 'back', 'd21']]);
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

// 26-12-2026: the plant's own list — S.NO · PAY CODE · NAME · F/H NAME · COMPANY · DEPT · DOJ (534 people, pasted from Excel)
describe('Department people — the plant\'s own list (DEPT = where the person works)', () => {
  const B = [['d1', 'Moulding Production'], ['d2', 'Maintanance'], ['d3', 'Tool Room'], ['d4', 'Line-1'], ['d5', 'Line-2'], ['d6', 'Sub Assy Line-1'], ['d7', 'Sub Assy Line-2'],
    ['d8', 'Logistics-Line-1'], ['d9', 'Logistics- Line-2'], ['d10', 'Ware House- Sai'], ['d11', 'Ware House- Bala Ji'], ['d12', 'Moulding Store Line-1'], ['d13', 'Moulding Store Line-2'],
    ['d14', 'DA Store Line-1'], ['d15', 'DA Store-Line-2'], ['d16', 'DA QA Line-1'], ['d17', 'DA QA Line-2'], ['d18', 'Moulding QA Line-1'], ['d19', 'Moulding QA Line-2'],
    ['d20', 'Cutter'], ['d21', 'House Keeping'], ['d22', 'HR-Admin'], ['d23', 'DEO (Barcode Printing) + Daily KPI Monitring +CC TV'], ['d24', 'Pantry +Gust House']].map(([id, name]) => ({ id, name }));
  const ids = (n) => plantDepts(n, B).map((d) => d.id);
  it('every department name of the plant\'s list finds its budget department', () => {
    const one = { 'LINE-1': 'd4', 'LINE-2': 'd5', MOULDING: 'd1', moulding: 'd1', 'Mould Maintenance': 'd2', 'TOOL ROOM': 'd3', 'Sub Assembly-1': 'd6', 'Sub Assembly-2': 'd7',
      'Mould Store -1': 'd12', 'Mould Store-2': 'd13', 'App QA Line-1': 'd16', 'App QA Line-2': 'd17', 'Mould QA -1': 'd18', 'Mould QA-2': 'd19', CUTTER: 'd20',
      'HOUSE KEEPING': 'd21', 'HR Admin': 'd22', DEO: 'd23', 'Moulding deo': 'd23', PANTRY: 'd24' };
    for (const [n, id] of Object.entries(one)) expect([n, ids(n)]).toEqual([n, [id]]);
  });
  it('a family is offered to choose from: Logistics, App Store, IQC; an unknown name finds nothing', () => {
    expect(ids('Logistics')).toEqual(['d8', 'd9', 'd10', 'd11']);
    expect(ids('App Store')).toEqual(['d14', 'd15']);
    expect(ids('IQC')).toEqual(['d16', 'd17']);
    expect(ids('Canteen')).toEqual([]); expect(ids('')).toEqual([]);
    expect(ids('DA Store-Line-2')).toEqual(['d15']);             // the budget's own name: itself
    expect(ids('Logistics Line-2')).toEqual(['d9']); expect(ids('App Store-1')).toEqual(['d14']);
  });
  it('the pay code as the attendance sheet writes it', () => {
    expect([payCode('20011'), payCode(20011), payCode('020011'), payCode('110044'), payCode('20011.0'), payCode('A-12'), payCode('')]).toEqual(['020011', '020011', '020011', '110044', '020011', 'A-12', '']);
  });
  // pasted from Excel: the heading cell "PAY⏎CODE" comes in quotes with a line break inside
  const pasted = 'S.NO\t"PAY\nCODE"\tNAME\tF/H NAME\tCOMPANY\tDEPT\tDOJ\n1\t20011\tPERSON A \tFATHER A\tOM ENTERPRISES\tLogistics\t01/01/2023\n3\t20022\tPERSON B \tFATHER B\tRUHI ENTERPRISES\tLINE-1\t01/01/2023\n'
    + '23\t20033\tPERSON C \tFATHER C\tTEAM LEASE\tApp QA Line-1\t01/09/2022\n7\t110044\tPERSON D \tFATHER D\tASMA ENTERPRISES\tLINE-1\t01/03/2024\n';
  const list = readPeopleSheet(parseDelimited(pasted));
  it('read: PAY CODE heading, 6-digit codes, DOJ as a date, DEPT as the plant\'s department — HR\'s DEPT / SUB-DEPT / DESIG / CADRE not said', () => {
    expect(list.map((p) => [p.code, p.name, p.pd, p.doj])).toEqual([['020011', 'PERSON A', 'Logistics', '2023-01-01'], ['020022', 'PERSON B', 'LINE-1', '2023-01-01'], ['020033', 'PERSON C', 'App QA Line-1', '2022-09-01'], ['110044', 'PERSON D', 'LINE-1', '2024-03-01']]);
    expect(list[1].dept).toBe(undefined); expect(list[1].sub).toBe(undefined); expect(list[1].desig).toBe(undefined); expect(list[1].cadre).toBe(undefined);
    expect([list[1].cat, list[2].cat]).toEqual([undefined, 'Team Lease']);
  });
  // the people as the attendance sheet left them: HR's group, the cadre, a place by the rule or none
  const master = {
    '020011': { code: '020011', name: 'PERSON A', company: 'OM ENTERPRISES', dept: 'APPLIANS', sub: 'LOGISTICS', desig: 'HELPER', cadre: 'UNSKILLED', cat: 'Unskilled', doj: '2023-01-01', bd: '', act: true },
    '020022': { code: '020022', name: 'PERSON B', company: 'RUHI ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: 'OPERATOR', cadre: 'HIGHLY SKILLED', cat: 'Skilled', doj: '2023-01-01', bd: 'd5', act: true },
    '020033': { code: '020033', name: 'PERSON C', company: 'TEAM LEASE', dept: 'APPLIANS', sub: 'QUALITY', desig: 'ASST. OFFICER', cadre: 'HIGHLY SKILLED', cat: 'Team Lease', doj: '2022-09-01', bd: 'd16', act: true },
  };
  it('preview: one department places (and moves), a family waits with its options, a new person is new', () => {
    const pv = importPreview(list, master, B);
    expect(pv.rows.map((r) => [r.code, r.status, r.bd, r.how, r.options])).toEqual([
      ['020011', 'changed', '', '', ['d8', 'd9', 'd10', 'd11']], ['020022', 'moved', 'd4', 'sheet', []], ['020033', 'changed', 'd16', 'sheet', []], ['110044', 'new', 'd4', 'sheet', []]]);
    expect(pv.n).toMatchObject({ all: 4, new: 1, moved: 1, changed: 2, same: 0, open: 1 });   // changed: the plant's department is new with the person
    // what the list does not say is shown as the people list has it
    expect([pv.rows[1].cat, pv.rows[1].desig, pv.rows[1].dept, pv.rows[3].cat]).toEqual(['Skilled', 'OPERATOR', 'APPLIANS', 'Unskilled']);
  });
  it('records: a column the list does not have is not sent (the category and HR\'s group of a person in the list stay); a new person is whole', () => {
    const set = importRecords(importPreview(list, master, B), false);
    expect(set[1]).toEqual({ code: '020022', name: 'PERSON B', company: 'RUHI ENTERPRISES', doj: '2023-01-01', pd: 'LINE-1', bd: 'd4', act: true });
    expect(set[2]).toEqual({ code: '020033', name: 'PERSON C', company: 'TEAM LEASE', cat: 'Team Lease', doj: '2022-09-01', pd: 'App QA Line-1', bd: 'd16', act: true });
    expect(set[3]).toEqual({ code: '110044', name: 'PERSON D', company: 'ASMA ENTERPRISES', dept: '', sub: '', desig: '', cadre: '', cat: 'Unskilled', doj: '2024-03-01', pd: 'LINE-1', bd: 'd4', act: true });
    expect(set[0].pd).toBe('Logistics'); expect(set[0].bd).toBe('');   // the plant's department stays with the person not placed yet
  });
  it('the list moves a person only when the list changed for him — a place given by hand since stays', () => {
    const one = (prev) => importPreview(list, { ...master, ...prev }, B).rows;
    // ANSUL: the last list said LINE-1 (he went to Line-1), then he was transferred to Line-2 in the app; the same list again
    let r = one({ '020022': { ...master['020022'], pd: 'LINE-1', bd: 'd5' } })[1];
    expect([r.bd, r.how, r.status]).toEqual(['d5', 'kept', 'same']);
    // … the plant's list now says LINE-1 where it said LINE-2: the list changed, he moves
    r = one({ '020022': { ...master['020022'], pd: 'LINE-2', bd: 'd5' } })[1];
    expect([r.bd, r.how, r.status]).toEqual(['d4', 'sheet', 'moved']);
    // "Line - 1" typed another way is the same department name
    r = one({ '020022': { ...master['020022'], pd: 'Line - 1', bd: 'd5' } })[1];
    expect([r.bd, r.how]).toEqual(['d5', 'kept']);
    // RIYAJ (Logistics): put by hand in a department outside the family — the same list again leaves him there, the family is offered
    r = one({ '020011': { ...master['020011'], pd: 'Logistics', bd: 'd4' } })[0];
    expect([r.bd, r.how, r.options]).toEqual(['d4', 'kept', ['d8', 'd9', 'd10', 'd11']]);
    expect(importRecords({ rows: one({ '020011': { ...master['020011'], pd: 'Logistics', bd: 'd4' } }), left: [] }, false)[0].bd).toBe('d4');
    // … the list said LINE-1 before and says Logistics now: he left Line-1, which Logistics department is to choose
    r = one({ '020011': { ...master['020011'], pd: 'LINE-1', bd: 'd4' } })[0];
    expect([r.bd, r.options]).toEqual(['', ['d8', 'd9', 'd10', 'd11']]);
    // not placed yet and the same list: placed by the list as the first time
    r = one({ '020022': { ...master['020022'], pd: 'LINE-1', bd: '' } })[1];
    expect([r.bd, r.how]).toEqual(['d4', 'sheet']);
  });
  it('what a sheet does not say changes nothing: an empty cell, the attendance sheet without DOJ', () => {
    // the people as the plant's list left them: DOJ and the plant department known
    const M = { '020022': { code: '020022', name: 'PERSON B', company: 'RUHI ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', desig: 'OPERATOR', cadre: 'HIGHLY SKILLED', cat: 'Skilled', doj: '2023-01-01', pd: 'LINE-1', bd: 'd4', act: true } };
    // the attendance sheet kept in the store has no DOJ (and this row no designation)
    const att = listFromAttendance([{ c: '020022', n: 'PERSON B', co: 'RUHI ENTERPRISES', d: 'Applians', s: 'Assembly', g: '', k: 'HIGHLY SKILLED', cat: 'Skilled', j: '' }]);
    expect([att[0].doj, att[0].desig, att[0].dept, att[0].sub, att[0].pd]).toEqual([undefined, undefined, 'APPLIANS', 'ASSEMBLY', undefined]);
    const pa = importPreview(att, M, B);
    expect([pa.rows[0].status, pa.rows[0].bd, pa.rows[0].doj, pa.rows[0].desig]).toEqual(['same', 'd4', '2023-01-01', 'OPERATOR']);   // shown as the list has it
    expect(importRecords(pa, false)[0]).toEqual({ code: '020022', name: 'PERSON B', company: 'RUHI ENTERPRISES', dept: 'APPLIANS', sub: 'ASSEMBLY', cadre: 'HIGHLY SKILLED', cat: 'Skilled', bd: 'd4', act: true });
    // an Excel muster with the DOJ and DESIG cells of the row empty
    const xl = readPeopleSheet([H, [1, '020022', 'PERSON B', 'RUHI ENTERPRISES', 'APPLIANS', 'ASSEMBLY', '', 'HIGHLY SKILLED', '']]);
    expect([xl[0].doj, xl[0].desig, xl[0].cat]).toEqual([undefined, undefined, 'Skilled']);
    const px = importPreview(xl, M, B);
    expect(px.rows[0].status).toBe('same');
    expect('doj' in importRecords(px, false)[0]).toBe(false);
    // a new person of such a sheet is kept with what there is
    const nw = importRecords(importPreview(readPeopleSheet([H, [1, '555001', 'NEW MAN', 'OM ENTERPRISES', 'MOULDING', 'PRODUCTION', '', '', '']]), M, B), false)[0];
    expect(nw).toEqual({ code: '555001', name: 'NEW MAN', company: 'OM ENTERPRISES', dept: 'MOULDING', sub: 'PRODUCTION', desig: '', cadre: '', cat: 'Unskilled', doj: '', pd: '', bd: 'd1', act: true });
  });
  it('a choice made in a family is kept by the next list; the attendance sheet does not move a placed person', () => {
    const m2 = { ...master, '020011': { ...master['020011'], bd: 'd10', pd: 'Logistics' } };
    expect(importPreview(list, m2, B).rows[0]).toMatchObject({ bd: 'd10', how: 'kept', status: 'same' });
    // the attendance sheet of the next month: HR still says APPLIANS · ASSEMBLY for a person the plant placed in DA QA Line-1
    const att = readPeopleSheet([H, [1, '020033', 'PERSON C', 'TEAM LEASE', 'APPLIANS', 'ASSEMBLY', 'ASST. OFFICER', 'HIGHLY SKILLED', '01/09/2022'],
      [2, '020011', 'PERSON A', 'OM ENTERPRISES', 'APPLIANS', 'ASSEMBLY', 'HELPER', 'UNSKILLED', '01/01/2023']]);
    const pa = importPreview(att, { ...master, '020011': { ...master['020011'], pd: 'Logistics' } }, B);
    expect(pa.rows[0]).toMatchObject({ bd: 'd16', how: 'kept' });
    // a Logistics person not placed yet: the attendance sheet says ASSEMBLY — the Logistics departments are offered, not the lines
    expect(pa.rows[1]).toMatchObject({ bd: '', options: ['d8', 'd9', 'd10', 'd11'], pd: 'Logistics' });
    expect(importRecords(pa, false)[1].pd).toBe(undefined);      // the attendance sheet does not say it: not sent, the list keeps it
  });
  it('a person kept with the pay code as a plain number is the same record', () => {
    const pv = importPreview(list, { 20011: { code: '20011', name: 'PERSON A', bd: 'd9', act: true } }, B);
    expect(pv.rows[0]).toMatchObject({ code: '20011', status: 'changed', bd: 'd9', how: 'kept' });
  });
});
