/**
 * 01-12-2026: the drill-down of the "Model cycle time" on the live card — every scan of the running model's run,
 * the gap to the scan before it, and where the time went (at target, slow, small stops, stoppages).
 * Pure: scans = [{ scanDate: 'YYYY-MM-DD HH:MM:SS', model, mmId }] in any order.
 */
export const secOfDay = (t) => { const s = String(t || '').replace('T', ' '); if (s.length < 19) return null; const h = Number(s.slice(11, 13)), m = Number(s.slice(14, 16)), x = Number(s.slice(17, 19)); return Number.isFinite(h + m + x) ? h * 3600 + m * 60 + x : null; };
const hms = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const BANDS = [
  ['ok', 'At or under target', '#059669'],
  ['slow', 'Slow (up to 1.5 × target)', '#D97706'],
  ['minor', 'Small stop (1.5 – 3 × target)', '#EA580C'],
  ['stop', 'Stoppage (over 3 × target)', '#DC2626'],
  ['break', 'Lunch / tea break', '#64748B'],
];
/** minutes of [a, b) (seconds of the day) inside the breaks [[startSec, endSec], …] */
const inBreak = (a, b, breaks) => (breaks || []).reduce((n, [x, y]) => n + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

/**
 * → { rows: [{ n, at, sec, gap, work, band, run, start }], n, runs, spanSec, breakSec, workSec, cycle, bands, slots, worst }
 *   mmId / model: the model looked at — every run of it on the day is added up; the gap from a scan of another model
 *   (the line made something else in between) is not a gap of this model: that scan starts a new run (start: true).
 *   from: only scans at or after this time · target: the model's target cycle (s) or null (then the middle gap is the
 *   yardstick) · breaks: [[startSec, endSec]] of lunch / tea · slotMin: minutes of a slot.
 */
export function cycleDrill(scans, { from = null, target = null, breaks = [], slotMin = 10, mmId = null, model = null } = {}) {
  const f = from ? secOfDay(from) : null;
  const pick = mmId != null || model != null;
  const mine = (s) => !pick || (mmId != null && s.mmId != null ? String(s.mmId) === String(mmId) : s.model === model);
  const all = (scans || []).map((s) => ({ t: secOfDay(s.scanDate), me: mine(s) })).filter((x) => x.t != null && (f == null || x.t >= f)).sort((a, b) => a.t - b.t || (a.me === b.me ? 0 : a.me ? 1 : -1));
  // each scan of the model with the scan before it on the line (null: first of the day, or another model before it)
  const list = []; let prev = null;
  for (const x of all) { if (x.me) list.push({ t: x.t, prev: prev && prev.me ? prev.t : null }); prev = x; }
  const gaps = list.filter((x) => x.prev != null).map((x) => x.t - x.prev);
  const mid = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
  const T = Number(target) > 0 ? Number(target) : mid;
  const bands = Object.fromEntries(BANDS.map(([k]) => [k, { n: 0, sec: 0 }]));
  let run = 0, spanSec = 0, breakSec = 0;
  const rows = list.map((x, i) => {
    if (x.prev == null) { run += 1; return { n: i + 1, at: hms(x.t), sec: x.t, gap: null, work: null, band: null, run, start: true }; }
    const gap = x.t - x.prev; const br = inBreak(x.prev, x.t, breaks); const work = Math.max(0, gap - br);
    spanSec += gap; breakSec += br;
    const band = br > 0 && work <= (T || 0) * 3 ? 'break' : !T ? 'ok' : work <= T * 1.005 ? 'ok' : work <= T * 1.5 ? 'slow' : work <= T * 3 ? 'minor' : 'stop';
    bands[band].n += 1; bands[band].sec += work;
    return { n: i + 1, at: hms(x.t), sec: x.t, gap, work, band, run, start: false };
  });
  const workSec = spanSec - breakSec;
  const nGaps = gaps.length;
  const S = new Map();
  for (const r of rows) { if (r.gap == null) continue; const k = Math.floor(r.sec / (slotMin * 60)); const o = S.get(k) || { from: hms(k * slotMin * 60).slice(0, 5), n: 0, sum: 0, max: 0 }; o.n += 1; o.sum += r.work; o.max = Math.max(o.max, r.work); S.set(k, o); }
  const slots = [...S.entries()].sort((a, b) => a[0] - b[0]).map(([, o]) => ({ from: o.from, n: o.n, avg: o.n ? o.sum / o.n : null, max: o.max }));
  const worst = rows.filter((r) => r.band === 'stop' || r.band === 'minor').sort((a, b) => b.work - a.work).slice(0, 10);
  // the runs: first scan, last scan, pieces, time and cycle of each
  const R = [];
  for (const r of rows) { if (r.start) R.push({ run: r.run, from: r.at, to: r.at, fromSec: r.sec, toSec: r.sec, n: 1, sec: 0, breakSec: 0 }); else { const o = R[R.length - 1]; o.to = r.at; o.toSec = r.sec; o.n += 1; o.sec += r.work; o.breakSec += r.gap - r.work; } }
  // 01-12-2026 (plant): the numbers add up on screen — a run of n pieces has n − 1 gaps; Cycle = Time ÷ Gaps
  const runList = R.map((o) => ({ ...o, gaps: o.n - 1, cycle: o.n > 1 ? o.sec / (o.n - 1) : null }));
  // the time between the runs (the line made another model, or stood): first → last scan = time on the model + breaks + this
  const betweenSec = R.slice(1).reduce((a, o, i) => a + Math.max(0, o.fromSec - R[i].toSec), 0);
  return { rows, n: list.length, nGaps, runs: run, runList, betweenSec, spanSec, breakSec, workSec, cycle: nGaps > 0 ? workSec / nGaps : null, yard: T, usedTarget: Number(target) > 0, bands, slots, worst };
}
