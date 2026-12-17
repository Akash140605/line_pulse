/**
 * Daily CAPA views (05-12-2026, plant: "Daily CAPA in several ways — day wise, category wise, top 5, stage wise"): the rows of
 * a range grouped by day, department, 6M category, stage (a defect seen at two stages: one row per stage) or model; All / Top 5
 * counts in each group. Every row keeps its day, so its RCA is filled for that day. Tests: tests/dailycapa.calc.test.js
 */
import { deptName } from './lossan';
import { guessRcaCat } from './deptRules';

const TOP = 5;
const tidy = (s) => String(s ?? '').trim();
export const CAPA_VIEWS = [['day', 'Day by day'], ['dept', 'Department'], ['cat', 'Category (6M)'], ['stage', 'Stage'], ['model', 'Model']];
export const VIEW_HEAD = { day: 'Date', dept: 'Department', cat: 'Category (6M)', stage: 'Stage', model: 'Model' };

/** the rows of the range grouped for a view; days: [{date, made, every: topOf rows}] */
export function capaGroups(days, view, top5, rcaOf = () => null) {
  const items = [];
  // 17-12-2026 (plant: "Line 1 & 2, par top 5"): several lines — day by day is one block per day and line, Top 5 in each
  const multi = new Set(days.map((d) => d.line).filter(Boolean)).size > 1;
  for (const d of days) for (const t of d.every) {
    const x = rcaOf(d.date, t, d.line) || null;
    const base = { date: d.date, line: d.line, t, x, value: t.value, dis: t.dis };   // 17-12-2026: line (All lines)
    if (view === 'stage' && t.stages.size) {
      const tot = [...t.stages.values()].reduce((a, v) => a + v, 0) || 1;
      for (const [st, v] of t.stages) items.push({ ...base, value: v, dis: Math.round((t.dis * v) / tot), group: st, part: st });
    } else if (view === 'model' && t.models.size) {
      const tot = [...t.models.values()].reduce((a, v) => a + v, 0) || 1;
      for (const [md, v] of t.models) items.push({ ...base, value: v, dis: Math.round((t.dis * v) / tot), group: md, part: md });
    } else {
      const dept = deptName(x?.dept || t.dept) || 'No department';
      const g = view === 'day' ? (multi ? `${d.date}|${d.line}` : d.date) : view === 'dept' ? dept : view === 'cat' ? (tidy(x?.cat) || tidy(t.cat) || guessRcaCat(t.reason, dept) || 'Not set') : view === 'stage' ? 'No stage' : 'No model';
      items.push({ ...base, group: g });
    }
  }
  const m = new Map();
  for (const it of items) { const o = m.get(it.group) || { key: it.group, date: view === 'day' ? it.date : null, line: view === 'day' && multi ? it.line : null, total: 0, list: [] }; o.total += it.value; o.list.push(it); m.set(it.group, o); }
  const groups = [...m.values()].map((g) => {
    g.list.sort((a, b) => b.value - a.value || String(b.date).localeCompare(String(a.date)));
    g.n = g.list.length; if (top5) g.list = g.list.slice(0, TOP);
    if (view === 'day') g.made = days.filter((d) => d.date === g.date && (!g.line || d.line === g.line)).reduce((a, d) => a + (d.made || 0), 0);
    return g;
  });
  return view === 'day' ? groups.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.line || '').localeCompare(String(b.line || ''), undefined, { numeric: true })) : groups.sort((a, b) => b.total - a.total);
}

