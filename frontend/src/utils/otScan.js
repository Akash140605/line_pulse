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
  return { mp, normalHrs: a != null && b != null ? (mp * span(a, Math.min(b, otM), gaps)) / 60 : null, otHrs: a != null && b != null ? (mp * span(Math.max(a, otM), b, gaps)) / 60 : 0, perHead: a != null && b != null ? span(a, Math.min(b, otM), gaps) / 60 : null };
}
