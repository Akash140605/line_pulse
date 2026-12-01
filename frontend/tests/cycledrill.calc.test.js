import { describe, it, expect } from 'vitest';
import { cycleDrill, secOfDay } from '../src/utils/cycleDrill';
const at = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `2026-12-01 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
describe('Model cycle time drill-down', () => {
  it('reads the time of a scan', () => { expect(secOfDay('2026-12-01T10:05:33.000')).toBe(36333); expect(secOfDay('')).toBe(null); });
  it('cycle = (last − first) ÷ (pieces − 1); gaps sorted into bands against the target', () => {
    const t0 = 10 * 3600; const g = [20, 20, 25, 40, 100, 20];   // target 20: ok ok slow minor stop ok
    let t = t0; const scans = [{ scanDate: at(t) }]; for (const x of g) { t += x; scans.push({ scanDate: at(t) }); }
    const d = cycleDrill(scans.reverse(), { target: 20 });
    expect(d.n).toBe(7); expect(d.spanSec).toBe(225); expect(Math.round(d.cycle * 10) / 10).toBe(37.5);
    expect(d.rows.map((r) => r.band)).toEqual([null, 'ok', 'ok', 'slow', 'minor', 'stop', 'ok']);
    expect(d.bands.ok).toEqual({ n: 3, sec: 60 }); expect(d.bands.stop).toEqual({ n: 1, sec: 100 });
    expect(d.worst.map((r) => r.work)).toEqual([100, 40]);
    expect(Object.values(d.bands).reduce((a, b) => a + b.sec, 0)).toBe(d.workSec);
  });
  it('only the scans of the run (from), lunch taken out of the gap and of the cycle', () => {
    const scans = [at(12 * 3600), at(12 * 3600 + 3540), at(12 * 3600 + 3560), at(13 * 3600 + 1820), at(13 * 3600 + 1840)].map((s) => ({ scanDate: s }));
    const d = cycleDrill(scans, { from: at(12 * 3600 + 3540), target: 20, breaks: [[13 * 3600, 13 * 3600 + 1800]] });
    expect(d.n).toBe(4); expect(d.breakSec).toBe(1800); expect(d.workSec).toBe(100);
    expect(d.rows[2].band).toBe('break'); expect(d.rows[2].work).toBe(60);
  });
  it('a model that ran before and runs again: both runs add up, the other model\'s time is left out', () => {
    const A = (t) => ({ scanDate: at(t), mmId: 7 }), B = (t) => ({ scanDate: at(t), mmId: 8 });
    const t0 = 9 * 3600;
    const scans = [A(t0), A(t0 + 20), A(t0 + 40), B(t0 + 100), B(t0 + 130), A(t0 + 600), A(t0 + 630), A(t0 + 660)];
    const d = cycleDrill(scans, { mmId: 7, target: 20 });
    expect(d.n).toBe(6); expect(d.runs).toBe(2); expect(d.nGaps).toBe(4);
    expect(d.workSec).toBe(100); expect(d.cycle).toBe(25);          // (20 + 20) + (30 + 30) over 4 gaps — not 660 ÷ 5
    expect(d.rows.map((r) => r.start)).toEqual([true, false, false, true, false, false]);
    expect(d.runList.map((r) => [r.from, r.to, r.n, r.cycle])).toEqual([['09:00:00', '09:00:40', 3, 20], ['09:10:00', '09:11:00', 3, 30]]);
    // 01-12-2026: it adds up — gaps = pieces − 1 per run (6 − 2 = 4), cycle = time ÷ gaps, and first → last scan (660 s)
    // = time on the model (100 s) + between the runs (09:00:40 → 09:10:00 = 560 s)
    expect(d.runList.map((r) => r.gaps)).toEqual([2, 2]);
    expect(d.runList.reduce((a, r) => a + r.gaps, 0)).toBe(d.nGaps);
    expect(d.runList.map((r) => r.sec / r.gaps)).toEqual(d.runList.map((r) => r.cycle));
    expect(d.betweenSec).toBe(560); expect(d.workSec + d.breakSec + d.betweenSec).toBe(660);
  });
  it('no target: the middle gap is the yardstick; 10-minute slots', () => {
    const scans = []; for (let i = 0; i < 61; i += 1) scans.push({ scanDate: at(9 * 3600 + i * 30) });
    const d = cycleDrill(scans, {});
    expect(d.usedTarget).toBe(false); expect(d.yard).toBe(30); expect(d.cycle).toBe(30);
    expect(d.slots.length).toBe(4); expect(d.slots[0]).toEqual({ from: '09:00', n: 19, avg: 30, max: 30 });
  });
});
