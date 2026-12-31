/** Morning entry → man-hours before / after the OT time (15-12-2026: up to the line's last scan). Used by Absenteeism / OT. */
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
export const tm = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const span = (a, b, gaps) => { if (a == null || b == null || b <= a) return 0; let x = b - a; for (const [g0, g1] of gaps) if (g0 != null && g1 != null) x -= Math.max(0, Math.min(b, g1) - Math.max(a, g0)); return Math.max(0, x); };
/** Morning entry of a line-day → manpower at open and its man-hours before / after the OT time */
// 15-12-2026 (plant: "actual scan se data lena hai"): the day ends at the line's LAST SCAN (endMin), not at the shift close of
// the Morning entry — OT = the minutes after the OT time up to the last scan (breaks out) × the people
export function morningOf(su, otFrom = '18:00', endMin = null) {
  const mp = num(su?.mp);
  if (!(mp > 0)) return null;
  const a = tm(su.start), otM = tm(otFrom) ?? 1080;
  const b = endMin != null ? endMin : tm(su.end);
  const gaps = [[tm(su.lunchStart), tm(su.lunchEnd)], ...(su.breaks || []).map((x) => [tm(x.start), tm(x.end)])];
  const ok = a != null && b != null;
  const otMin = ok ? span(Math.max(a, otM), b, gaps) : 0;   // minutes one person worked after the OT time (breaks out)
  return { mp, normalHrs: ok ? (mp * span(a, Math.min(b, otM), gaps)) / 60 : null, otHrs: (mp * otMin) / 60, perHead: ok ? span(a, Math.min(b, otM), gaps) / 60 : null,
    otPer: otPaid(otMin), otPaidHrs: mp * otPaid(otMin) };
}
/**
 * 22-12-2026 (plant's shift rules): the OT hours a person is PAID for the minutes after the OT time — nothing under 45 min,
 * then to the nearest half hour. 31-12-2026: one function for the OT page, KPI 28 (OT %) and the labour cost (they had
 * 650 h and 655 h of the same day).
 */
export const otPaid = (min) => (min >= 45 ? Math.floor((min + 15) / 30) / 2 : 0);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
/** the shift of an OLE line-day (minutes) as a Morning entry of `mp` people — for a line-day whose Morning entry is missing */
export function suFromShift(sh, mp) {
  if (!sh || !(Number(mp) > 0) || !(sh.end > sh.start)) return null;
  return { mp: Number(mp), std: true, start: hhmm(sh.start), end: hhmm(sh.end), ...(sh.lunchStart != null ? { lunchStart: hhmm(sh.lunchStart), lunchEnd: hhmm(sh.lunchEnd) } : {}), breaks: (sh.breaks || []).map((b) => ({ start: hhmm(b.from), end: hhmm(b.to) })) };
}
/**
 * The people and man-hours of one line-day that ran: the Morning entry, else the line's std manpower on the line's shift.
 * L = the OLE line-day (shift, lastScanMin) → { mp, src, normalMh, otMh (paid), workMh (worked, breaks out) } | null
 */
export function lineDayMh(su, L, std, otFrom = '18:00') {
  const own = Number(su?.mp) > 0;
  const m = morningOf(own ? su : suFromShift(L?.shift, std), otFrom, Number(L?.lastScanMin) > 0 ? Number(L.lastScanMin) : null);
  if (!m) return null;
  return { mp: m.mp, src: own ? 'Morning entry' : 'Std manpower', normalMh: m.normalHrs || 0, otMh: m.otPaidHrs || 0, workMh: (m.normalHrs || 0) + (m.otHrs || 0) };
}
