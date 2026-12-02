import { groupDhm } from './money';
import { hourPlanOf } from './targets';
/** 02-12-2026: First hour production (pages/FirstHourPage.jsx) — the pure parts */
export const HOURS = [[8, '08:00 – 09:00', 'firstH8'], [9, '09:00 – 10:00', 'firstH9']];

/** pieces of each line, day and hour from all_lines dhm [[date, hour, mmId, qty, …]] — pure (tests) */
export function firstHours(lines, hours = [8, 9]) {
  const out = {};   // date → line → hour → qty
  for (const l of lines || []) {
    if (!l?.ok) continue;
    for (const r of l.dhm || []) {
      const [d, h, , q] = r;
      if (!hours.includes(Number(h))) continue;
      const o = ((out[d] = out[d] || {})[l.line] = out[d][l.line] || {});
      o[h] = (o[h] || 0) + (Number(q) || 0);
    }
  }
  return out;
}

/** which of the two hours a login sees: the admin both; the others what the admin switched on */
export function firstHoursShown(role, live) {
  if (role === 'admin') return [8, 9];
  return HOURS.filter(([, , k]) => live?.[k] !== false).map(([h]) => h);
}


/**
 * 02-12-2026 (plant: "show the target of 09–10 too"): the target of one hour of a line on a day — the same hour target as
 * Live lines (the hour's models at their target cycle, the shift's breaks out); null = no target (nothing made, no cycle)
 */
export function hourTargetOf(line, date, hour, { shift, targets, nowMin = null } = {}) {
  if (!line?.ok || !targets) return null;
  const names = Object.fromEntries((line.models || []).map((m) => [m.mmId, m.model]));
  const hours = groupDhm((line.dhm || []).filter((r) => r[0] === date), { names })[date] || [];
  const p = hourPlanOf({ hours, shift, targets, nowMin });
  const v = p?.targets?.[hour];
  return v > 0 ? v : null;
}
