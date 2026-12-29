import { describe, it, expect } from 'vitest';
import { bdDays, bdPareto, mtMachines, pmAddAll, spareIn, pmIn, dayIn, addMin } from '../src/utils/mnt';
import { normalizeFolders, withMnt, MNT_ORDER, msForLogin, FOLDER_DEFAULT, normalizeUi, mgmtPages, adminPages } from '../src/utils/uiSettings';
const L = [{ date: '2026-12-01', line: '2', reason: 'Gun not working', down: 6, repair: 6, src: 'Loss entry' }, { date: '2026-12-02', line: '4', reason: 'Power cut', down: 4, repair: 4, src: 'Loss entry' }, { date: '2026-12-02', line: '2', reason: 'Gun not working', down: 10, repair: 7, src: 'Ticket', machine: 'M1' }];
describe('the maintenance pages (28-12-2026)', () => {
  it('breakdown % = minutes ÷ available minutes, a day with none is 0 %', () => {
    const day = (date, a, b) => ({ date, byLine: { 2: { total: { plannedMin: a } }, 4: { total: { plannedMin: b } } } });
    const d = bdDays({ days: [day('2026-12-01', 500, 500), day('2026-12-02', 400, 0), day('2026-12-03', 480, 480), day('2026-12-04', 0, 0)] }, L, ['2', '4']);
    expect(d.map((x) => [x.min, x.avail, x.pct, x.n])).toEqual([[6, 1000, 0.6, 1], [14, 400, 3.5000000000000004, 2], [0, 960, 0, 0]]);
    expect(d[1].lines[2].pct).toBe(2.5);
  });
  it('reasons by minutes with the running share; machines only from tickets', () => {
    expect(bdPareto(L).map((r) => [r.name, r.n, r.min, r.share, r.cum, r.last])).toEqual([['Gun not working', 2, 16, 80, 80, '2026-12-02'], ['Power cut', 1, 4, 20, 100, '2026-12-02']]);
    expect(mtMachines(L)).toEqual([{ machine: 'M1', line: '2', n: 1, min: 10, repair: 7, mttr: 7 }]);
  });
  it('one PM task for many machines, none twice', () => {
    const p = pmAddAll([{ machine: 'A', task: 'Cleaning', freqDays: 7 }], [{ code: 'A' }, { code: 'B' }], { task: ' cleaning ', freqDays: 30, from: '2026-12-28' });
    expect([p.added, p.rows.length, p.rows[1]]).toEqual([1, 2, { machine: 'B', task: 'cleaning', freqDays: 30, from: '2026-12-28' }]);
    expect(pmAddAll([], [{ code: 'A' }], { task: 'x', freqDays: '' }).added).toBe(0);
  });
  it('the menu: its own folder after KPI, also in folders saved before; not made twice', () => {
    const old = FOLDER_DEFAULT.filter((f) => !['Maintenance', 'SAP'].includes(f.name)).map((f) => (f.name === 'KPI' ? { ...f, ids: ['kpiall', 'maint', 'mntsys', 'kpimnt'] } : f.name === 'Admin' ? { ...f, ids: ['mntsap', ...f.ids] } : f));
    const n = normalizeFolders(old, 3), k = n.findIndex((f) => f.name === 'KPI');
    expect(n[k + 1]).toEqual({ name: 'Maintenance', ids: [...MNT_ORDER, 'mntsys'] }); expect(n[k].ids.includes('maint')).toBe(false); expect(n[k + 2]).toEqual({ name: 'SAP', ids: ['mntsap'] }); expect(n.find((f) => f.name === 'Admin').ids.includes('mntsap')).toBe(false); expect(n[k + 3]).toEqual({ name: 'Departments', ids: ['dept'] }); expect(n.length).toBe(18);
    expect(normalizeFolders(n, 3)).toEqual(n);
  });
  it('a login ticked Maintenance: all its pages and nothing else', () => {
    expect(withMnt(['maint'])).toEqual(MNT_ORDER); expect(withMnt(['mntsys', 'live'])).toEqual(['mntrep', 'mntpm', 'mntsp', 'live']); expect(withMnt(['live'])).toEqual(['live']); expect(withMnt(null)).toBe(null);
    expect(msForLogin(['maint'])).toBe(false); expect(msForLogin(['mntsap'])).toBe(false);
    const ui = normalizeUi({}); const own = withMnt(['maint']);
    expect(mgmtPages({ ...ui, management: { ...ui.management, pages: ui.management.pages.map((p) => ({ ...p, on: own.includes(p.id) })) } }).map((p) => p.id).sort()).toEqual([...MNT_ORDER].sort());
    expect(mgmtPages(ui).some((p) => MNT_ORDER.includes(p.id))).toBe(false);   // nobody gets it by itself
  });
  it('admin: the dashboard shows with its pages even when the old Maintenance page was off', () => {
    const ui = normalizeUi({ admin: { pages: [{ id: 'maint', on: false }, { id: 'live', on: true }] } }); const all = [...MNT_ORDER, 'live'].map((id) => ({ id }));
    expect(ui.admin.pages.find((p) => p.id === 'maint').on).toBe(false);
    expect(adminPages(ui, all, { id: 'setup' }).map((p) => p.id)).toContain('maint');
    const off = { ...ui, admin: { ...ui.admin, pages: ui.admin.pages.map((p) => (MNT_ORDER.includes(p.id) ? { ...p, on: false } : p)) } };
    expect(adminPages(off, all, { id: 'setup' }).map((p) => p.id)).toEqual(['live', 'setup']);
  });
  it('spare part Excel: new, changed, same, wrong; empty cells keep', () => {
    const list = [{ code: 'BRG', name: 'Bearing 6204', min: 4, uom: 'pc' }, { code: 'BELT', name: 'V belt', min: 2, machine: 'M1' }]; const stock = new Map([['BRG', { stock: 10 }]]);
    const p = spareIn([['Code', 'Spare part', 'Machine', 'Minimum stock', 'Unit', 'Stock now'], ['BRG', 'Bearing 6204', '', '5', '', '3'], ['', 'v BELT', '', '', '', ''], ['', 'Sensor', 'M2', '1', 'pc', '0'], ['', 'Relay', '', 'x', '', ''], ['', 'Fuse', '', '', '', '4'], ['BRG', '', '', '9', '', '']], list, stock, (n) => n.toUpperCase());
    expect(p.rows.map((r) => r.st)).toEqual(['upd', 'upd', 'new', 'bad', 'bad', 'bad']); expect(p.counts).toEqual([{ part: 'BRG', stock: 3 }, { part: 'SENSOR', stock: 0 }]);
    expect(p.list).toEqual([{ code: 'BRG', name: 'Bearing 6204', min: 5, uom: 'pc', machine: '' }, { code: 'BELT', name: 'v BELT', min: 2, machine: 'M1', uom: '' }, { code: 'SENSOR', name: 'Sensor', min: 1, machine: 'M2', uom: 'pc' }]);
    expect(list[0].min).toBe(4); expect(spareIn([['a', 'b']], list, stock)).toBe(null);
  });
  it('PM plan Excel: a machine by code or name, dates as written in the plant', () => {
    const p = pmIn([['Machine', 'Machine name', 'PM task', 'Every (days)', 'First due'], ['L2-CMP', '', 'Cleaning', '15', ''], ['compressor', '', 'Greasing', '30', '05-01-2027'], ['New m/c', '', 'Check', '7', ''], ['L2-CMP', '', 'Test', '', ''], ['L2-CMP', '', 'Oil', '30', '32-01-2027']], [{ machine: 'L2-CMP', task: 'cleaning', freqDays: 30, from: '2026-12-01' }], [{ code: 'L2-CMP', name: 'Compressor' }], '2026-12-28');
    expect(p.rows.map((r) => r.st)).toEqual(['upd', 'new', 'new', 'bad', 'bad']); expect(p.list).toEqual([{ machine: 'L2-CMP', task: 'cleaning', freqDays: 15, from: '2026-12-01' }, { machine: 'L2-CMP', task: 'Greasing', freqDays: 30, from: '2027-01-05' }, { machine: 'New m/c', task: 'Check', freqDays: 7, from: '2026-12-28' }]);
    expect([dayIn('28/12/26'), dayIn('2026-12-28'), dayIn('46384'), dayIn('31-02-2026')]).toEqual(['2026-12-28', '2026-12-28', '2026-12-28', null]);
    expect([addMin('10:50', 25), addMin('23:50', 30), addMin('', 5)]).toEqual(['11:15', null, null]);
  });
});
import { pmRow, pmBoard, pmStatus, pmPoints, pmPointsPut, sheetOut, sheetIn, lowSpares, spareStock, capaList, bdName } from '../src/utils/mnt';
import { buildNotices, normalizeNotify, receives } from '../src/utils/notify';
import { capaRows } from '../src/utils/capaForm';
describe('PM tracker, check sheet, CAPA and alerts (28-12-2026)', () => {
  const p = { machine: 'M1', task: 'Cleaning', freqDays: 7, from: '2026-12-01' };
  const d = [{ machine: 'M1', task: 'Cleaning', status: 'Done', date: '2026-12-01', due: '2026-12-01' }, { machine: 'M1', task: 'Cleaning', status: 'Done', date: '2026-12-11', due: '2026-12-08', delay: 'x' }];
  it('the planned days are fixed; a late one does not move the next', () => {
    const r = pmRow(p, d, '2026-12-22', '2026-12-01', '2026-12-31');
    expect(r.slots.map((s) => [s.due.slice(8), s.st, s.days])).toEqual([['01', 'done', 0], ['08', 'late', 3], ['15', 'over', 7], ['22', 'today', 0], ['29', 'plan', 0]]);
    expect([r.last, r.next]).toEqual(['2026-12-11', '2026-12-15']);
    expect(pmStatus([p], d, '2026-12-22')[0]).toMatchObject({ next: '2026-12-15', late: 7, due: true });
  });
  it('done without a planned day belongs to the nearest one; an early one to the coming one', () => {
    expect(pmRow(p, [{ ...d[0], date: '2026-12-07', due: undefined }], '2026-12-10', '2026-12-01', '2026-12-15').slots.map((s) => s.st)).toEqual(['over', 'done', 'plan']);
  });
  it('line by line with the PM % up to today', () => {
    const B = pmBoard([p, { ...p, machine: 'M9' }], d, [{ code: 'M1', line: 2 }], '2026-12-22', '2026-12-01', '2026-12-31');
    expect(B.groups.map((g) => [g.line, g.n.plan, g.n.done, g.n.late, g.n.over, g.n.today, g.n.next])).toEqual([['2', 5, 1, 1, 1, 1, 1], ['', 5, 0, 0, 3, 1, 1]]);
    expect(B.groups[0].n.pct).toBe(50); expect(pmBoard([p], d, [{ code: 'M1', line: 2 }], '2026-12-22', '2026-12-01', '2026-12-31', ['3']).groups).toEqual([]);
  });
  it('check points: machine, then type, then all, else the usual; the sheet reads back', () => {
    const m = { code: 'M1', type: 'Conveyor' }; expect(pmPoints([], 'Cleaning', m).own).toBe(false);
    let c = pmPointsPut([], 'Cleaning', '', ['A', ' ', 'B']); c = pmPointsPut(c, 'cleaning', 'Conveyor', ['T']); expect(pmPoints(c, 'Cleaning', m).points).toEqual(['T']); expect(pmPoints(c, 'Cleaning', { code: 'Z' }).points).toEqual(['A', 'B']);
    const s = [{ point: 'Belt; tension', v: 'OK', note: '' }, { point: 'Guard: tight', v: 'NG', note: 'bolt (M8) missing' }]; expect(sheetIn(sheetOut(s))).toEqual([{ point: 'Belt, tension', v: 'OK', note: '' }, { point: 'Guard: tight', v: 'NG', note: 'bolt M8 missing' }]);
  });
  it('CAPA list: what the line wrote, the tickets, the state', () => {
    const issues = [{ key: 'a', date: '2026-12-10', line: '1', kind: 'loss', reason: 'Gun', dept: 'Maint', value: 6, hours: [15], models: [] }, { key: 'b', date: '2026-12-10', line: '1', kind: 'loss', reason: 'Shortage', dept: 'Kitting Store', value: 60, hours: [9], models: [] }];
    const t = { id: 'x', date: '2026-12-12', line: 2, machine: 'M1', reason: 'Trip', start: '10:00', end: '10:20' };
    const L2 = capaList({ issues, tickets: [t], rca: { a: { status: 'submitted', targetDate: '2026-12-11' } }, facts: () => ({ cause: 'Bit worn' }), today: '2026-12-20' });
    expect(L2.map((r) => [r.key, r.value, r.st])).toEqual([[`2026-12-12|2|bd|${bdName(t)}`, 20, 'pending'], ['a', 6, 'overdue']]); expect(L2[1].wrote.cause).toBe('Bit worn');
  });
  it('the maintenance paper has its own number; the production one is unchanged', () => {
    expect(capaRows({ date: '2026-12-12', line: 2 }, {}, true).head).toMatchObject({ docNo: 'DIXON/MAINT/05/20', revNo: '0' }); expect(capaRows({ date: '2026-12-12', line: 2 }).head.docNo).toBe('DIX/WM/PRD/03');
  });
  it('low spares and PM due reach the bell of the admin and of a Maintenance login only', () => {
    const cfg = normalizeNotify(null), low = lowSpares([{ code: 'A', name: 'Belt', min: 4 }, { code: 'B', name: 'Nut', min: 1 }, { code: 'C', name: 'New', min: 2 }], spareStock([{ part: 'A', stock: 4, date: '2026-12-01' }, { part: 'B', stock: 9, date: '2026-12-01' }]));
    expect(low.map((s) => s.code)).toEqual(['A']);
    const N = (me) => buildNotices({ date: '2026-12-22', nowMin: 600, cfg, me, mnt: { low, pm: [{ machine: 'M1', task: 'Cleaning', late: 7 }] } }).map((x) => x.rule);
    expect(N({ role: 'admin', user: 'a' }).sort()).toEqual(['pmLate', 'spareLow']); expect(N({ role: 'management', user: 'm', pages: ['maint'] }).length).toBe(2); expect(N({ role: 'management', user: 'v', pages: ['dash'] })).toEqual([]); expect(receives(cfg, 'spareLow', { role: 'tv' })).toBe(false);
  });
});
describe('the monthly plan of maintenance (28-12-2026)', () => {
  it('the same day of every month, the last day when the month is shorter; plants are groups; points by machine', () => {
    const p = { machine: '10', task: 'Monthly PM', freqDays: 30, from: '2026-12-31' }, m = [{ code: '10', name: 'Goods lift-1', type: 'Plant 1018' }];
    expect(pmRow(p, [], '2026-12-28', '2026-12-01', '2027-04-30').slots.map((s) => s.due)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    const d = [{ machine: '10', task: 'Monthly PM', status: 'Done', date: '2027-02-03', due: '2027-01-31' }]; expect(pmRow(p, d, '2027-02-05').next).toBe('2027-02-28');
    expect(pmRow({ ...p, from: '2027-01-09' }, [], '2026-12-28', '2027-03-01', '2027-03-31').slots.map((s) => s.due)).toEqual(['2027-03-09']);
    expect(pmBoard([p], [], m, '2026-12-28', '2026-12-01', '2026-12-31', ['1']).groups.map((g) => g.name)).toEqual(['Plant 1018']);
    expect(pmPoints([], 'Monthly PM', m[0]).points[0]).toMatch(/Rope/); expect(pmPoints([], 'Monthly PM', { name: 'Submersible pump-1' }).points[0]).toMatch(/Pressure/);
  });
});
