/**
 * KPI dashboard (20-11-2026) — the Summary sheet of the plant's SAWM KPI report on screen.
 * Built from kpiDays() (plan, actual, hours, M/P, RTY of every line and day) and the KPI entry rows (OS&D, OT, WO, TRC, WIP).
 *
 *   UPH  target = the day's hour plans ÷ planned hours · actual = pieces ÷ the same planned hours (31-12-2026: the one rule of the
 *        UPH page, utils/lossCost uphDay — shift start to last scan, lunch and tea out)
 *   UPPH = the same ÷ man-hours   (man-hours = planned hours × M/P of the morning entry; only line-days with an M/P count, so a
 *        day without M/P does not pull UPPH down)
 *   RTY  = average of the line-day RTYs (as the report's AVERAGE), target 97 %
 *   OS&D, OT = sum of the KPI entries · WO, TRC, WIP = the latest entry of the period (they are stock, not flow)
 */
import { lineDayMh } from './otScan';

export const KPI_RTY_TARGET = 97;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** Sum of line-days [{ qty, plan, uphH, uphTgt, hours, spanH, mp, rty }] → plan, qty, UPH, UPPH, RTY, man-hours, average M/P. */
export function kpiAgg(items) {
  let plan = 0, qty = 0, hours = 0, hT = 0, tgt = 0, hA = 0, mhT = 0, tMh = 0, mhA = 0, qMh = 0, mpSum = 0, mpN = 0, rtySum = 0, rtyN = 0, n = 0;
  for (const x of items || []) {
    if (!x) continue;
    n += 1;
    plan += fin(x.plan) ? x.plan : 0; qty += fin(x.qty) ? x.qty : 0; hours += fin(x.hours) ? x.hours : 0;
    const mp = fin(x.mp) && x.mp > 0 ? x.mp : 0;
    if (mp) { mpSum += mp; mpN += 1; }
    // 31-12-2026: target and actual over the SAME planned hours (uphDay — shift start to last scan, lunch and tea out), as the UPH
    // page and Plant Efficiency; a line-day without them (older data): the hours of its plan, first to last scan for the actual
    const own = fin(x.uphH) && x.uphH > 0;
    const hrsT = own ? x.uphH : fin(x.hours) ? x.hours : 0, t = own ? x.uphTgt || 0 : x.plan || 0;
    if (hrsT > 0 && t > 0) { hT += hrsT; tgt += t; if (mp) { mhT += hrsT * mp; tMh += t; } }
    const hrsA = own ? x.uphH : fin(x.spanH) && x.spanH > 0 ? x.spanH : fin(x.hours) ? x.hours : 0;
    hA += hrsA;
    if (mp && hrsA > 0) { mhA += hrsA * mp; qMh += x.qty || 0; }
    if (fin(x.rty)) { rtySum += x.rty * 100; rtyN += 1; }
  }
  return {
    n, plan: plan > 0 ? plan : null, qty, hours, manHours: mhA || null,   // the man-hours the actual UPPH stands on
    ach: plan > 0 ? (qty / plan) * 100 : null,
    uphT: hT > 0 ? tgt / hT : null, uphA: hA > 0 ? qty / hA : null, spanH: hA,
    upphT: mhT > 0 ? tMh / mhT : null, upphA: mhA > 0 ? qMh / mhA : null,
    rty: rtyN ? rtySum / rtyN : null, mpAvg: mpN ? mpSum / mpN : null,
  };
}

/** The KPI entry rows of these lines and dates: OS&D and OT summed; WO / TRC / WIP of the latest day that has them. */
export function kpiEntryAgg(kpi, dates, lines) {
  const keep = new Set(dates); const ls = new Set(lines.map(String));
  const rows = Object.values(kpi || {}).filter((r) => r && keep.has(r.date) && ls.has(String(r.line)));
  const sum = (k) => { const v = rows.filter((r) => fin(Number(r[k])) && r[k] !== null && r[k] !== ''); return v.length ? v.reduce((a, r) => a + Number(r[k]), 0) : null; };
  const latest = (k) => {
    const v = rows.filter((r) => r[k] !== null && r[k] !== '' && r[k] !== undefined && fin(Number(r[k])));
    if (!v.length) return null;
    const last = v.reduce((a, r) => (r.date > a ? r.date : a), '');
    return { date: last, value: v.filter((r) => r.date === last).reduce((a, r) => a + Number(r[k]), 0) };
  };
  return { osd: sum('osd'), otPlan: sum('otPlan'), otUnplan: sum('otUnplan'), dismantle: sum('dismantle'), wo7: latest('wo7'), trc3: latest('trc3'), wip7: latest('wip7'), rows: rows.length };
}

/** Day rows of the Summary: [{ date, lines: { [line]: vals }, total }] with vals = kpiAgg of that one line-day. */
export function kpiSummaryDays(K, lines) {
  return (K || []).map((d) => {
    const per = Object.fromEntries(lines.map((l) => [l, d.lines[l] ? kpiAgg([d.lines[l]]) : null]));
    return { date: d.date, lines: per, total: kpiAgg(lines.map((l) => d.lines[l]).filter(Boolean)), kpi: d.kpi || {} };
  }).filter((d) => d.total.n > 0 || lines.some((l) => d.kpi?.[l]));
}

/**
 * Manpower of every day and line from the oleRange days (morning entry: M/P at open / close, the admin's standard M/P).
 * → { days: [{ date, lines: { [line]: { mp, open, close, std } }, total }], last: { date, lines, total, std } }
 */
export function manpowerDays(Rdays, setups, lines, std = {}) {
  const days = [];
  for (const d of Rdays || []) {
    const per = {};
    let any = false;
    for (const l of lines) {
      const su = setups?.[`${d.date}|${l}`] || null;
      const open = su?.mp != null && Number(su.mp) > 0 ? Number(su.mp) : null;
      const close = su?.mpClose != null && Number(su.mpClose) > 0 ? Number(su.mpClose) : null;
      const mp = d.byLine?.[l]?.mp ?? open;
      if (open != null || close != null) any = true;
      per[l] = { mp: fin(mp) && mp > 0 ? mp : null, open, close, std: Number(std?.[l]) || null };
    }
    if (!any) continue;
    const total = lines.reduce((a, l) => a + (per[l].open || 0), 0);
    // 31-12-2026: a line that made pieces but has no Morning entry is named — the total of that day is short of its people
    const missing = lines.filter((l) => per[l].open == null && Number(d.byLine?.[l]?.total?.qty) > 0);
    days.push({ date: d.date, lines: per, total: total || null, missing });
  }
  const last = days.length ? days[days.length - 1] : null;
  const stdTot = lines.reduce((a, l) => a + (Number(std?.[l]) || 0), 0) || null;
  // 31-12-2026: the average is each line's own average over the days it has an entry, added up — a day on which one line was not
  // entered pulled the plant's average down (December: 383 of 398 people)
  const avgs = lines.map((l) => days.map((d) => d.lines[l].open).filter((v) => v != null)).filter((v) => v.length).map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  return { days, last, stdTot, avg: avgs.length ? avgs.reduce((a, b) => a + b, 0) : null };
}

/**
 * 31-12-2026: the paid OT man-hours of the line-days (Morning entry, else std manpower; last scan; the shift rules) — the number of the
 * OT page, KPI 28 and the labour cost. → { byLine: { [line]: h }, total: h | null }
 */
export function otFromScans(Rdays, setups, lines, std = {}, otFrom = '18:00') {
  const byLine = {}; let total = null;
  for (const d of Rdays || []) for (const l of lines) {
    const L = d.byLine?.[l]; if (!L || L.ok === false || !(Number(L.total?.qty) > 0)) continue;
    const m = lineDayMh(setups?.[`${d.date}|${l}`] || null, L, std?.[l], otFrom); if (!m) continue;
    byLine[l] = (byLine[l] || 0) + m.otMh; total = (total || 0) + m.otMh;
  }
  return { byLine, total };
}
