import { describe, it, expect } from 'vitest';
import { labourCost, manStation, morningMh, stationsOf, cleanStations } from '../src/utils/labourCost';

// 14-12-2026: Labour cost / unit and Man / station line-day by line-day
const day = (date, l, qty, plannedMin = 675) => ({ date, byLine: { [l]: { ok: true, total: { qty, plannedMin } } } });
describe('Labour cost / unit', () => {
  it('Morning entry man-hours: lunch and breaks out, after 18:00 = OT', () => {
    const m = morningMh({ mp: 40, start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [{ start: '11:00', end: '11:15' }] }, '18:00');
    expect(m.normalMh).toBeCloseTo(40 * (540 - 45) / 60, 6);   // 09–18 minus lunch and tea
    expect(m.otMh).toBeCloseTo(40 * 3, 6);                      // 18–21
  });
  it('entry first, else Morning entry, else std manpower; wage rates of the line, else of all lines', () => {
    const days = [day('2026-12-10', '1', 1000), { date: '2026-12-10', byLine: { 1: { ok: true, total: { qty: 1000, plannedMin: 675 } }, 2: { ok: true, total: { qty: 500, plannedMin: 600 } }, 3: { ok: true, total: { qty: 800, plannedMin: 600 } } } }].slice(1);
    const R = labourCost({ days, ids: ['1', '2', '3'],
      manpower: [{ date: '2026-12-10', line: 1, normalHrs: 300, otHrs: 20, wage: 0 }],
      setup: { '2026-12-10|2': { mp: 30, start: '09:00', end: '17:00', lunchStart: '13:00', lunchEnd: '13:30' } },
      wages: [{ line: 1, perHour: 100, otPerHour: 200 }, { perHour: 80 }], stdMp: { 3: 40 } });
    const [a, b, c] = R.rows;
    expect([a.src, a.cost, a.perUnit]).toEqual(['Manpower entry', 300 * 100 + 20 * 200, 34]);
    expect(b.src).toBe('Morning entry'); expect(b.normalMh).toBeCloseTo(30 * 7.5, 6); expect(b.cost).toBeCloseTo(30 * 7.5 * 80, 6);
    expect(c.src).toBe('Std manpower'); expect(c.mh).toBe(400); expect(c.perUnit).toBe(40);
    expect(R.total.qty).toBe(2300); expect(R.total.cost).toBeCloseTo(34000 + 18000 + 32000, 6);
  });
  it('no wage rate: cost not worked out (not 0)', () => {
    const R = labourCost({ days: [day('2026-12-10', '1', 100)], ids: ['1'], stdMp: { 1: 10 } });
    expect(R.rows[0].cost).toBe(null); expect(R.total.noRate).toBe(1); expect(R.total.perUnit).toBe(null);
  });
});
describe('Man / station', () => {
  it('per-station entries against the station master; Morning entry when there are none', () => {
    const stations = [{ line: '', code: 'A', stdMan: 2 }, { line: '', code: 'B', stdMan: 3 }];
    expect(stationsOf(stations, '1').length).toBe(2);
    const R = manStation({ days: [{ date: '2026-12-10', byLine: { 1: { total: { qty: 10 } }, 2: { total: { qty: 10 } } } }], ids: ['1', '2'],
      deploy: [{ date: '2026-12-10', line: 1, station: 'A', actual: 1 }, { date: '2026-12-10', line: 1, station: 'B', std: 3, actual: 4 }],
      stations, setup: { '2026-12-10|2': { mp: 38 } }, stdMp: { 2: 40 } });
    expect(R.rows[0]).toMatchObject({ src: 'Per station', std: 5, actual: 5, pct: 1 });
    expect(R.rows[0].short).toEqual([{ station: 'A', std: 2, actual: 1 }]); expect(R.rows[0].extra.length).toBe(1);
    expect(R.rows[1]).toMatchObject({ src: 'Morning entry', std: 40, actual: 38 });
  });
});

describe('Man / Station: the station list typed on the page (26-12-2026)', () => {
  it('cleaned; a wrong row is named, not dropped', () => {
    expect(cleanStations([{ line: '1', code: ' A1 ', name: 'Fit', stdMan: '2', mps: 'MP1' }, { line: 1, code: '', name: '' }]).rows).toEqual([{ line: 1, code: 'A1', name: 'Fit', stdMan: 2, mps: 'MP1' }]);
    expect(cleanStations([{ line: 1, code: 'A1', name: '' }]).err).toBe('Line 1 · A1: the station name is missing');
    expect(cleanStations([{ line: 1, code: 'A1', name: 'x' }, { line: 1, code: 'a1', name: 'y' }]).err).toBe('Line 1 · code a1 is there twice');
    expect(cleanStations([{ line: 1, code: 'A1', name: 'x' }, { line: 2, code: 'A1', name: 'y' }]).rows.length).toBe(2);
    expect(cleanStations([{ code: 'A1', name: 'x' }], { needLine: true }).err).toBe('A1: choose the line');
    expect(cleanStations([]).err).toBe('no station in the list');
  });
});
