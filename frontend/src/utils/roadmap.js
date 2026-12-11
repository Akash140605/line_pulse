/** MES roadmap (11-12-2026): status of a point, the counts, and the slide's three columns. */
export const RM_STATUS = [['live', 'Live (done)'], ['wip', 'In progress'], ['planned', 'Planned'], ['hold', 'On hold / waiting'], ['not', 'Not considered']];

const days = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);

/** { key: live | wip | planned | hold | not, late: days past the target (0 when not late or no target) } */
export function roadmapStateOf(it, today) {
  const key = RM_STATUS.some(([k]) => k === it?.status) ? it.status : 'planned';
  const late = (key === 'wip' || key === 'planned' || key === 'hold') && it.target && today && it.target < today ? days(it.target, today) : 0;
  return { key, late };
}

export function roadmapCounts(items, today) {
  const c = { total: 0, live: 0, wip: 0, planned: 0, hold: 0, not: 0, late: 0 };
  for (const it of items || []) { const s = roadmapStateOf(it, today); c.total += 1; c[s.key] += 1; if (s.late) c.late += 1; }
  return c;
}

/** the groups in slide order, split in three columns like the slide: 1-3 · 4-5 · 6-7 (groups past 7 go to the last) */
export function roadmapCols(items) {
  const by = new Map();
  for (const it of [...(items || [])].sort((a, b) => (a.order || 0) - (b.order || 0))) { if (!by.has(it.group)) by.set(it.group, []); by.get(it.group).push(it); }
  const num = (g) => parseInt(String(g), 10) || 99;
  const cols = [[], [], []];
  for (const [g, rows] of [...by.entries()].sort((a, b) => num(a[0]) - num(b[0]) || a[0].localeCompare(b[0]))) {
    const n = num(g);
    cols[n <= 3 ? 0 : n <= 5 ? 1 : 2].push([g, rows]);
  }
  return cols.filter((c) => c.length);
}
