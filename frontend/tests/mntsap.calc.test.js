import { describe, it, expect } from 'vitest';
import { madeOf, orderRows, fgRows, scrapRows, codeOf } from '../src/utils/mntSap';
import { KPIS_SHOWN } from '../src/utils/kpiCatalog';

const D = '2026-12-25';
const lines = [{ line: '1', models: [{ mmId: 1, model: 'WT-70 A' }, { mmId: 2, model: 'WT80' }], dhm: [[D, 9, 1, 100], [D, 10, 1, 60], [D, 10, 2, 30], ['2026-12-24', 9, 1, 999]] }, { line: '2', models: [{ mmId: 1, model: 'WT80' }], dhm: [[D, 9, 1, 40]] }];
describe('Maintenance & SAP entry (26-12-2026)', () => {
  const made = madeOf(lines, D);
  it('made by line and model of the day only', () => { expect([...made.values()].map((x) => [x.line, x.model, x.qty])).toEqual([['1', 'WT-70 A', 160], ['1', 'WT80', 30], ['2', 'WT80', 40]]); });
  it('orders: the plan rows, joined by model, with the saved order', () => {
    const plan = [{ line: 1, model: 'WT70A', plan: 100 }, { line: 1, model: 'WT70A', plan: 50 }, { line: 2, model: 'WT80', plan: 40 }, { line: 2, model: 'X', plan: 0 }];
    const r = orderRows(plan, [{ id: 'a', date: D, line: 2, model: 'WT80', order: '900', qty: 40 }, { id: 'b', date: D, line: 1, model: 'OTHER', order: '901', qty: 5 }, { id: 'c', date: '2026-12-24', line: 1, model: 'WT70A', order: 'old', qty: 1 }], lines, D, null);
    expect(r.map((x) => [x.line, x.model, x.plan, x.made, x.order, x.qty])).toEqual([['1', 'WT70A', 150, 160, '', 150], ['1', 'OTHER', 0, 0, '901', 5], ['2', 'WT80', 40, 40, '900', 40]]);
  });
  it('the plan name of SAP finds the scan name of the line', () => {
    const l2 = [{ line: '3', models: [{ mmId: 1, model: 'WT70C3000RR' }], dhm: [[D, 9, 1, 433]] }];
    const r = orderRows([{ line: 3, model: 'WT70C3000RR/TL', code: 'X1', plan: 451 }, { line: 3, model: 'WT70C3000RR/TL', code: 'X1', plan: 100 }], [], l2, D, null);
    expect(r.map((x) => [x.model, x.plan, x.made, x.qty])).toEqual([['WT70C3000RR/TL', 551, 433, 551]]);
  });
  it('FG: what was made; a saved row keeps its qty', () => {
    const r = fgRows([{ id: 'f', date: D, line: 1, model: 'WT80', qty: 25, posted: 'Yes', doc: '49' }], made, D);
    expect(r.map((x) => [x.model, x.qty, x.posted, x.doc])).toEqual([['WT-70 A', 160, false, ''], ['WT80', 25, true, '49'], ['WT80', 40, false, '']]);
  });
  it('scrap: the dismantled pieces of the Quality entry', () => {
    const e = { [`${D}|1|9`]: { rework: [{ model: 'WT80', reason: 'Tub crack', qty: 5, dismantle: 2 }, { model: 'WT80', reason: 'Noise', qty: 3 }], rejects: [{ model: 'WT80', reason: 'Dent', qty: 1 }] }, '2026-12-24|1|9': { rejects: [{ model: 'WT80', qty: 9 }] } };
    const r = scrapRows(e, [{ id: 's', date: D, line: 2, model: 'Z', qty: 4, posted: 'Yes' }], D);
    expect(r.map((x) => [x.line, x.model, x.qty, x.reason, x.posted])).toEqual([['1', 'WT80', 3, 'Tub crack, Dent', false], ['2', 'Z', 4, '', true]]);
  });
  it('codes', () => { expect(codeOf('Conveyor belt')).toBe('CONVEYOR-BELT'); expect(codeOf('Conveyor belt', [{ code: 'CONVEYOR-BELT' }])).toBe('CONVEYOR-BELT-2'); });
  it('covers every KPI of the two areas', () => { expect(KPIS_SHOWN.filter((k) => ['kpimnt', 'kpisap'].includes(k.page)).map((k) => k.id).sort()).toEqual(['bdpct', 'bdreasons', 'fgxfer', 'mtbf', 'mttr', 'pm', 'sapord', 'scrappost', 'spares'].sort()); });
});
