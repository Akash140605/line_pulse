/**
 * Line breakdown escalation (09-12-2026) — the matrix of backend/lib/esc.php read on the screen.
 *   matrixFor(cfg, line)        the line's own levels, else the levels for every line ("0")
 *   escState(levels, type, min) levels told by now, the current level and the next one (same rule as esc_state in PHP)
 *   fmtMin(min)                 30 min · 4 hr · 2 days
 */
export const ESC_DEFAULT_TYPES = [{ code: 'B1', label: 'Breakdown, line stopped', color: '#B71C1C' }, { code: 'B2', label: 'Breakdown, line running with a problem', color: '#E8711A' }];
// level badge colours L1 → L10 (green at the floor, dark red at the top), as the plant's chart
export const LEVEL_COLORS = ['#2E9E48', '#3FA34D', '#5E9E2E', '#8A9A1F', '#A08C1F', '#A0522D', '#9B1C1C', '#7F1D1D', '#6B1515', '#4C0F0F'];

export function matrixFor(cfg, line) {
  const m = cfg?.matrices || {};
  return (m[String(line)] || m['0'] || { levels: [] }).levels || [];
}
export const hasOwnMatrix = (cfg, line) => Number(line) > 0 && !!cfg?.matrices?.[String(line)];

export function escState(levels, type, mins) {
  const told = []; let next = null;
  for (const l of levels || []) {
    const t = l.times?.[type];
    if (t == null || t === '') continue;
    if (Number(t) <= mins) told.push(l.level);
    else if (!next || Number(t) < next.at) next = { level: l.level, at: Number(t), inMin: Number(t) - mins };
  }
  return { level: told.length ? Math.max(...told) : 0, told, next };
}

export function fmtMin(m) {
  if (m == null || m === '') return '—';
  const v = Number(m);
  if (v >= 1440 && v % 1440 === 0) return `${v / 1440} ${v === 1440 ? 'day' : 'days'}`;
  if (v >= 60 && v % 60 === 0) return `${v / 60} hr`;
  if (v >= 60) return `${Math.floor(v / 60)} hr ${v % 60} min`;
  return `${v} min`;
}
/** a time as typed: a number and a unit → minutes */
export const toMin = (n, unit) => (n === '' || n == null || !Number.isFinite(Number(n)) ? null : Math.round(Number(n) * (unit === 'day' ? 1440 : unit === 'hr' ? 60 : 1)));
export function splitMin(m) {
  if (m == null) return { n: '', unit: 'min' };
  if (m >= 1440 && m % 1440 === 0) return { n: m / 1440, unit: 'day' };
  if (m >= 60 && m % 60 === 0) return { n: m / 60, unit: 'hr' };
  return { n: m, unit: 'min' };
}
/** minutes between a date + HH:MM and now (a ticket of an earlier day counts the days between) */
export function openMinutes(date, hhmm, now = new Date()) {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  const [y, mo, d] = String(date).split('-').map(Number);
  const start = new Date(y, (mo || 1) - 1, d || 1, h || 0, m || 0);
  return Math.max(0, Math.floor((now - start) / 60000));
}

/** a position / role compared without case and extra spaces */
export const normPos = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
/**
 * Who a box of the matrix goes to on a line: the logins whose position (Setup → Users → Position) is the box's role and
 * whose lines take in the line (no lines = every line; line "0" = the every-line chart: all of that position).
 * Nobody in that position yet → the admin logins (09-12-2026: "abhi sab admin par rakhna"), fallback = true.
 */
export function peopleFor(cfg, role, line) {
  const r = normPos(role), ln = String(line ?? '0');
  const hit = (cfg?.people || []).filter((p) => normPos(p.position) === r && (ln === '0' || !p.lines?.length || p.lines.map(String).includes(ln)));
  return hit.length ? { people: hit, fallback: false } : { people: cfg?.admins || [], fallback: true };
}
/** every role used in the matrices (for the Position pick of a login) */
export function matrixRoles(cfg) {
  const out = [];
  for (const m of Object.values(cfg?.matrices || {})) for (const l of m.levels || []) for (const b of l.boxes || []) if (b.role && !out.some((x) => normPos(x) === normPos(b.role))) out.push(b.role);
  return out;
}
