/**
 * Labour cost / unit and Man / station (14-12-2026, plant: "man/station wali KPI bhi puri kar do or labour cost/unit ki bhi
 * tab de") — line-day by line-day, the same sources as the KPI pages (utils/kpiCalc.js):
 *   man-hours   the manpower entry of the line-day (normal + OT man-hours, wages if written), else the Morning entry
 *               (none: the line's standard manpower on the line's shift): people × the hours up to the OT time (HPR setting),
 *               lunch and breaks out, + people × the OT hours the shift rules pay (from 45 min, to the nearest half hour)
 *   units / man-hour  pieces ÷ the man-hours WORKED (people × planned time), as KPI 24
 *   cost        wages + OT cost of the entry, else normal man-h × wage rate + OT man-h × OT rate (KPI setup → Wage rates:
 *               the line's rate, else the rate for all lines)
 *   ₹ / unit    cost ÷ pieces made (scans)
 *   Man/station actual ÷ standard manpower of the stations (per-station entry, Manpower system), else at open ÷ std (Morning)
 */
import { morningOf, lineDayMh } from './otScan';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// 15-12-2026 (plant: "65 rupay per hour, 5:30 ke bad double OT"): OT rate = the OT rate written, else double the wage rate
export const otRateOf = (rt) => (rt ? num(rt.otPerHour) || num(rt.perHour) * 2 : 0);
export const rateOf = (wages = [], line) => wages.find((x) => String(x.line || '') === String(line)) || wages.find((x) => !x.line) || null;

/** the man-hours of one line-day from its Morning entry: { mp, normalMh, otMh } (null without a Morning entry) */
// 15-12-2026: the day ends at the line's last scan when known (endMin), else at the shift close of the Morning entry
// 31-12-2026: OT = the hours the shift rules pay (utils/otScan otPaid), as the OT page
export function morningMh(su, otFrom = '18:00', endMin = null) {
  const m = morningOf(su, otFrom, endMin > 0 ? endMin : null);
  return m ? { mp: m.mp, normalMh: m.normalHrs || 0, otMh: m.otPaidHrs || 0, workMh: (m.normalHrs || 0) + (m.otHrs || 0) } : null;
}

/**
 * days = oleRange(...).days, setup = Morning entries { 'date|line': {...} }, manpower = KPI manpower entries,
 * wages = KPI setup wage rates, stdMp = { line: std manpower } → { rows: [line-day], byLine, byDay, total }
 */
export function labourCost({ days = [], ids = [], setup = {}, manpower = [], wages = [], stdMp = {}, otFrom = '18:00' } = {}) {
  const ent = new Map();
  for (const r of manpower || []) { const k = `${r.date}|${r.line}`; const o = ent.get(k) || { normalMh: 0, otMh: 0, wage: 0, otCost: 0, present: 0 }; o.normalMh += num(r.normalHrs); o.otMh += num(r.otHrs); o.wage += num(r.wage); o.otCost += num(r.otCost); o.present += num(r.present); ent.set(k, o); }
  const rows = [];
  for (const d of days || []) for (const l of ids.map(String)) {
    const L = d.byLine?.[l]; const qty = num(L?.total?.qty);
    if (!L || L.ok === false || !(qty > 0)) continue;
    const k = `${d.date}|${l}`, e = ent.get(k), rt = rateOf(wages, l);
    let src, mp, normalMh, otMh, workMh, cost, wageCost = 0, otCost = 0;
    if (e && e.normalMh + e.otMh > 0) { src = 'Manpower entry'; mp = e.present || null; normalMh = e.normalMh; otMh = e.otMh; workMh = normalMh + otMh; }
    else {
      // 31-12-2026: a line-day without a Morning entry has its OT too (std manpower × the hours after the OT time) — it was costed
      // at the normal rate: Line 3 on 31-12 ran till 20:07 and showed no OT
      const m = lineDayMh(setup?.[k], L, stdMp[l], otFrom);
      src = m?.src || 'Std manpower'; mp = m?.mp ?? (num(stdMp[l]) || null);
      normalMh = m ? m.normalMh : (num(stdMp[l]) * num(L.total?.plannedMin)) / 60; otMh = m ? m.otMh : 0;
      // units per man-hour stand on the hours WORKED (people × planned time, breaks out), as KPI 24 — the cost on the hours paid
      workMh = num(L.total?.plannedMin) > 0 ? (num(mp) * num(L.total.plannedMin)) / 60 : m ? m.workMh : normalMh + otMh;
    }
    if (e && e.wage + e.otCost > 0) { wageCost = e.wage; otCost = e.otCost; cost = e.wage + e.otCost; }
    else if (rt) { wageCost = normalMh * num(rt.perHour); otCost = otMh * otRateOf(rt); cost = wageCost + otCost; }
    else cost = null;
    rows.push({ date: d.date, line: l, qty, mp, normalMh, otMh, mh: normalMh + otMh, workMh, src, rate: rt ? num(rt.perHour) : null, otRate: rt ? otRateOf(rt) : null, wageCost, otCost, cost, perUnit: cost != null && qty ? cost / qty : null, upmh: workMh > 0 ? qty / workMh : null });
  }
  const sumOf = (list) => { const c = list.filter((r) => r.cost != null); const q = list.reduce((a, r) => a + r.qty, 0), cq = c.reduce((a, r) => a + r.qty, 0), cost = c.reduce((a, r) => a + r.cost, 0), mh = list.reduce((a, r) => a + r.mh, 0), ot = list.reduce((a, r) => a + r.otMh, 0);
    const w = list.filter((r) => r.workMh > 0), workMh = w.reduce((a, r) => a + r.workMh, 0);   // units per man-hour: hours worked, only the line-days with people
    return { qty: q, cost, mh, otMh: ot, otCost: c.reduce((a, r) => a + r.otCost, 0), perUnit: cq ? cost / cq : null, workMh, upmh: workMh ? w.reduce((a, r) => a + r.qty, 0) / workMh : null, otShare: mh ? ot / mh : null, otPct: mh - ot > 0 ? ot / (mh - ot) : null,   // otPct = KPI 28: OT ÷ normal hours
      days: list.length, noRate: list.length - c.length }; };
  const by = (f) => [...new Set(rows.map(f))].sort().map((k) => ({ key: k, ...sumOf(rows.filter((r) => f(r) === k)) }));
  return { rows, byLine: by((r) => r.line), byDay: by((r) => r.date), total: sumOf(rows) };
}

/** the stations of a line (KPI setup → Stations: the line's own, else the ones for every line) */
/** 26-12-2026: the station rows typed on the page → { rows } to save, or { err } saying which row is wrong (nothing is dropped silently) */
export function cleanStations(edit = [], { needLine = false } = {}) {
  const rows = []; const seen = new Set();
  for (const s of edit) {
    const code = String(s.code || '').trim(), name = String(s.name || '').trim(), line = s.line ? String(s.line) : '';
    if (!code && !name) continue;   // an empty row that was added and left
    if (!code || !name) return { err: `${line ? `Line ${line} · ` : ''}${code || name}: ${code ? 'the station name' : 'the code'} is missing` };
    if (needLine && !line) return { err: `${code}: choose the line` };
    const k = `${line}|${code.toLowerCase()}`;
    if (seen.has(k)) return { err: `${line ? `Line ${line} · ` : ''}code ${code} is there twice` };
    seen.add(k); rows.push({ ...s, line: line ? Number(line) : '', code, name, stdMan: Number(s.stdMan) || 0 });
  }
  return rows.length ? { rows } : { err: 'no station in the list' };
}
export const stationsOf = (stations = [], line) => { const own = stations.filter((s) => String(s.line || '') === String(line)); return own.length ? own : stations.filter((s) => !s.line); };

/**
 * Man / station by line-day: the per-station entries (deploy) against the stations' standard manpower; a line-day with no
 * per-station entry falls back to the Morning entry (manpower at open ÷ the line's std manpower)
 */
export function manStation({ days = [], ids = [], deploy = [], stations = [], setup = {}, stdMp = {} } = {}) {
  const dep = new Map();
  for (const r of deploy || []) { const k = `${r.date}|${r.line}`; if (!dep.has(k)) dep.set(k, []); dep.get(k).push(r); }
  const rows = [];
  const dates = [...new Set([...(days || []).map((d) => d.date), ...(deploy || []).map((r) => r.date)])].sort();
  for (const date of dates) for (const l of ids.map(String)) {
    const k = `${date}|${l}`, list = dep.get(k) || [];
    const ran = num((days || []).find((d) => d.date === date)?.byLine?.[l]?.total?.qty) > 0;
    if (list.length) {
      const st = stationsOf(stations, l);
      const stdOf = (r) => num(r.std) || num(st.find((s) => s.code === r.station)?.stdMan);
      const std = list.reduce((a, r) => a + stdOf(r), 0), act = list.reduce((a, r) => a + num(r.actual), 0);
      const short = list.filter((r) => num(r.actual) < stdOf(r)).map((r) => ({ station: r.station, std: stdOf(r), actual: num(r.actual) }));
      const extra = list.filter((r) => num(r.actual) > stdOf(r)).map((r) => ({ station: r.station, std: stdOf(r), actual: num(r.actual) }));
      rows.push({ date, line: l, src: 'Per station', std, actual: act, pct: std ? act / std : null, stations: list.length, short, extra });
    } else if (ran) {
      const mp = num(setup?.[k]?.mp), sd = num(stdMp[l]);
      if (mp > 0 && sd > 0) rows.push({ date, line: l, src: 'Morning entry', std: sd, actual: mp, pct: mp / sd, stations: 0, short: [], extra: [] });
    }
  }
  const S = (list) => { const std = list.reduce((a, r) => a + r.std, 0), act = list.reduce((a, r) => a + r.actual, 0); return { std, actual: act, pct: std ? act / std : null, days: list.length, shortStations: list.reduce((a, r) => a + r.short.length, 0) }; };
  return { rows, total: S(rows), byLine: [...new Set(rows.map((r) => r.line))].sort().map((l) => ({ key: l, ...S(rows.filter((r) => r.line === l)) })) };
}
