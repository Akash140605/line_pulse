/**
 * 20-11-2026: the data of the plant-layout reports (HPR, SAWM KPI, hourly rework data) from the OLE data of a period —
 * shared by Reports (download) and Report compare (the same report made again to compare with the plant's file).
 * ctx = { R (oleRange), D (useOleData), ids, settings } as OleSource hands it; auto = loadAutoTargets().
 */
import { companyName } from './company';
import { hprHours, workMinOf } from './hpr';
import { shiftOfDay, SHIFT_PLANT } from './shift';
import { kpiDays } from './kpiReport';
import { reworkSheet, RWK_RATE } from './reworkReport';
import { targetsOn } from './targetPeriods';
import { withMasterFallback, masterAnyFor } from './targetMethods';   // 27-11-2026: a model missing from the line's set takes the Model master cycle (as the line screens)
import { serverToday } from './serverTime';
import { mergeTargets, isLineD } from '../hooks/useAutoTargets';

/** targets of line l on a date: the method in force that day (target method by date), else the targets in force now */
export const targetsFor = (st = {}, auto = {}) => (l, date) => (st[l]?.targetPeriods?.length ? targetsOn(st[l], date)
  : mergeTargets(st[l]?.targets || {}, auto?.byLine?.[l] || {}, isLineD(auto, l)));

/** HPR: every day and line of the period with its hours (target = the line's hourly plan, M/P + times = the morning entry) */
export function hprDataOf(ctx, auto, hprSet = {}) {
  if (!ctx?.R || !auto) return null;
  const { R, D, settings: st = {} } = ctx;
  const setups = D.ent.setup || {};
  const tOf = targetsFor(st, auto);
  const today = serverToday();
  return R.days.map((d) => ({
    date: d.date,
    lines: (ctx.ids || []).map((l) => {
      const L = d.byLine[l]; const su = setups[`${d.date}|${l}`] || null;
      const shift = L?.shiftUsed || shiftOfDay(setups, d.date, l, st[l]?.shift || null) || SHIFT_PLANT;   // 17-12-2026: a day that is over closes at its last scan
      const hours = L?.ok ? hprHours({ rows: L.rows, shift, targets: withMasterFallback(tOf(l, d.date), l, (L.rows || []).flatMap((r) => r.models || []), d.date), otFrom: hprSet.otFrom, date: d.date, line: l, rca: D.ent.rca || {}, lastMin: ctx.lastScans?.[`${d.date}|${l}`] ?? null, runTarget: true }) : [];   // 21-12-2026: run-time target, as Plant Efficiency
      return { line: l, mp: su?.mp ?? null, fromEntry: !!su, shift, hrs: hours.length ? workMinOf(shift) / 60 : 0, rate: hprSet.rate, otX: hprSet.otX, error: L && !L.ok ? (L.error || 'No answer') : null, hours };
    }).filter((x) => x.hours.some((h) => h.qty > 0 || h.reasons.length) || (x.error && d.date === today)),
  })).filter((d) => d.lines.length);
}

/** SAWM KPI: every day and line with its models (plan from the line's hourly plan), M/P of the morning entry and quality by stage */
export function kpiDataOf(ctx, auto) {
  if (!ctx?.R || !auto) return null;
  const { R, D, settings: st = {} } = ctx;
  const setups = D.ent.setup || {};
  return kpiDays({
    R, setups, stations: D.ent.reasons?.station || [], today: serverToday(), nowMin: D.endMin, lines: ctx.ids || [], kpi: D.ent.kpi || {},
    targetsOf: targetsFor(st, auto), lastScans: ctx.lastScans || {},
    shiftOf: (date, l) => R.days.find((d) => d.date === date)?.byLine?.[l]?.shiftUsed || shiftOfDay(setups, date, l, st[l]?.shift || null) || SHIFT_PLANT,
  });
}

/** Hourly rework data (IPQC): the rework + rejection rows of the period, hour by hour */
export function rwkDataOf(ctx, from, to) {
  if (!ctx?.D) return null;
  const co = new Map();
  for (const L of ctx.D.al?.lines || []) for (const m of L.models || []) if (m.model && m.company) co.set(m.model, companyName(m.company));
  return reworkSheet({ entries: ctx.D.ent.entries || {}, start: from, end: to, ids: ctx.ids || null, stations: ctx.D.ent.reasons?.station || [], companyOf: (m) => co.get(m) || masterAnyFor({ model: m })?.company || '', rate: RWK_RATE });   // 28-11-2026: an imported short model takes its brand from the Model master
}
