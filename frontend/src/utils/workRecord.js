// 11-12-2026 (plant: "aaj tak jitne bugs aur functionality add / change hui hai uska record bana do admin par"):
// the work record — every release of Dixon MES from its change history (src/data/workRecord.json, made from the
// git log by the developer at each release): when, which release, and each change as a fix, a new feature or an improvement.
export const KINDS = { fix: 'Bug fix', new: 'New feature', change: 'Improvement' };

/** one row per change: { id, at, day, rel, k, a, t } */
export function flatten(entries) {
  const out = [];
  (entries || []).forEach((e) => (e.items || []).forEach((it, i) => out.push({ id: `${e.id}-${i}`, at: e.at, day: String(e.at || '').slice(0, 10), rel: e.rel || '', k: it.k, a: it.a || '', t: it.t })));
  return out;
}

/** the rows that match the filters, newest first */
export function filterRows(rows, { kind = 'all', area = 'all', q = '', from = '', to = '' } = {}) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => (kind === 'all' || r.k === kind) && (area === 'all' || r.a === area)
    && (!from || r.day >= from) && (!to || r.day <= to)
    && words.every((w) => `${r.t} ${r.rel} ${r.a} ${r.day}`.toLowerCase().includes(w)))
    .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
}

/** totals for the tiles: changes, releases, fixes / new / improvements, days worked, first and last day */
export function summary(rows) {
  const days = new Set(rows.map((r) => r.day));
  const rels = new Set(rows.map((r) => r.rel).filter(Boolean));
  const by = { fix: 0, new: 0, change: 0 };
  rows.forEach((r) => { by[r.k] = (by[r.k] || 0) + 1; });
  const sorted = [...days].sort();
  return { changes: rows.length, releases: rels.size, days: days.size, first: sorted[0] || '', last: sorted[sorted.length - 1] || '', ...by };
}

/** rows grouped by day (newest day first), each day newest first */
export function byDay(rows) {
  const m = new Map();
  rows.forEach((r) => { if (!m.has(r.day)) m.set(r.day, []); m.get(r.day).push(r); });
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}
