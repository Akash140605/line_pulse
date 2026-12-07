/**
 * 07-12-2026: Quality verification page — the hours whose Quality entry is to be checked, and their state.
 * Mirrors lib/oleverify.php (the server gives each verification its state: ok | wrong | changed).
 */
export const VSTATE = {
  pending: { label: 'To verify', tone: 'amber' },
  changed: { label: 'Changed — verify again', tone: 'amber' },
  ok: { label: 'Verified', tone: 'green' },
  wrong: { label: 'Marked wrong', tone: 'red' },
};

/** something to verify: rejection / rework rows, or the hour checked "No defects" */
export const hasQuality = (e) => !!e && ((e.rejects || []).length > 0 || (e.rework || []).length > 0 || !!e.noQ);

/**
 * The hours of the day to verify: [{ key, date, line, hour, rows, noQ, by, at, v, state, own }], line then hour.
 * rows = rejection then rework rows, each with kind. own = filled by this login (another person verifies it).
 */
export function verifyRows(entries = {}, verify = {}, { lines = null, me = '' } = {}) {
  const out = [];
  for (const [key, e] of Object.entries(entries || {})) {
    if (!hasQuality(e)) continue;
    const line = String(e.line);
    if (lines && !lines.includes(line)) continue;
    const v = verify?.[key] || null;
    const rows = [...(e.rejects || []).map((r) => ({ ...r, kind: 'Rejection' })), ...(e.rework || []).map((r) => ({ ...r, kind: 'Rework' }))];
    const by = e.updatedBy || e.noQBy || '';
    out.push({ key, date: e.date, line, hour: Number(e.hour), rows, noQ: !!e.noQ && !rows.length, by, at: e.updatedAt || e.noQAt || '', v, fixedBy: e.fixedBy || '', fixedAt: e.fixedAt || '',
      state: v && ['ok', 'wrong', 'changed'].includes(v.state) ? v.state : 'pending', own: !!me && by.toLowerCase() === String(me).toLowerCase() });
  }
  return out.sort((a, b) => a.line.localeCompare(b.line, undefined, { numeric: true }) || a.hour - b.hour);
}

/** how many hours in each state, and pieces */
export function verifyCounts(rows) {
  const c = { all: rows.length, todo: 0, ok: 0, wrong: 0, pcs: 0 };
  for (const r of rows) {
    if (r.state === 'pending' || r.state === 'changed') c.todo++;
    else c[r.state]++;
    c.pcs += r.rows.reduce((a, x) => a + (Number(x.qty) || 0), 0);
  }
  return c;
}

/** the rows shown for the filter: 'todo' (to verify + changed), 'wrong', 'ok', 'all' */
export const filterVerify = (rows, f) => (f === 'all' ? rows : f === 'todo' ? rows.filter((r) => r.state === 'pending' || r.state === 'changed') : rows.filter((r) => r.state === f));
