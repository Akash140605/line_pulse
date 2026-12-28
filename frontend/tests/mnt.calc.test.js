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
    expect(n[k + 1]).toEqual({ name: 'Maintenance', ids: [...MNT_ORDER, 'mntsys'] }); expect(n[k].ids.includes('maint')).toBe(false); expect(n[k + 2]).toEqual({ name: 'SAP', ids: ['mntsap'] }); expect(n.find((f) => f.name === 'Admin').ids.includes('mntsap')).toBe(false); expect(n.length).toBe(17);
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
