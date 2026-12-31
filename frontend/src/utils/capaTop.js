/**
 * Daily CAPA — the top reasons of one line and day (moved from pages/DailyCapaPage.jsx, 17-12-2026, so the sheet and the
 * Daily CAPA dashboard count the same points). kind 'rework': rework + rejection (pcs) · 'idle': loss + stop minutes ·
 * 'perf': performance loss minutes (loss rows of type perf, 22-12-2026).
 */
import { isPerfLoss, normEntry, freeModelChange } from './ole';
import { deptName } from './lossan';
import { deptOfRow, addDept } from './deptRules';

export const TOP = 5;
const tidy = (s) => String(s ?? '').trim();

/** the day's top reasons of a line: rework + rejection (pcs) or idle time (min), with stages, models and what the grid already says */
export function topOf(rows, kind, limit = TOP) {
  const m = new Map();
  for (const r of rows || []) {
    const e = r.e || normEntry(r.entry);
    // 22-12-2026 (plant: "Performance loss ka bhi daily capa bna do"): a loss row of type 'perf' is its own sheet, not idle time
    // 25-12-2026: a model change (loss or planned stop) is on the performance sheet too, not idle time
    const isPerf = (x) => x?.type === 'perf' || isPerfLoss(x);
    const lists = kind === 'perf' ? [[[...(e.losses || []).filter(isPerf), ...(e.stops || []).filter((x) => isPerfLoss(x, true))], 'perf', 'min']]
      : kind === 'idle' ? [[(e.losses || []).filter((x) => !isPerf(x)), 'loss', 'min'], [(e.stops || []).filter((x) => !isPerfLoss(x, true)), 'stop', 'min']] : [[e.rework, 'rework', 'qty'], [e.rejects, 'reject', 'qty']];   // idle time = stoppage + loss minutes (as the Availability pages)
    for (const [list, k, num] of lists) {
      for (const x of list || []) {
        const v = Number(x[num]) || 0; if (!(v > 0)) continue;
        const reason = tidy(x.reason) || 'Not given';
        const key = `${k}|${reason}`;
        const o = m.get(key) || { kind: k, reason, value: 0, dis: 0, hours: new Map(), stages: new Map(), models: new Map(), guessed: new Set(), cause: '', action: '', causes: new Set(), actions: new Set(), owner: '', dept: '', cat: '' };
        o.value += v; o.dis += Number(x.dismantle) || 0; o.hours.set(r.hour, (o.hours.get(r.hour) || 0) + v);   // 27-11-2026: how much in which hour
        if (x.station) o.stages.set(x.station, (o.stages.get(x.station) || 0) + v);
        if (!o.owner && tidy(x.owner)) o.owner = tidy(x.owner);
        // 27-11-2026: no model written on the row → the model the line was making in that hour (the most pieces)
        let md = tidy(x.model);
        if (!md) { const run = [...(r.models || [])].sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0))[0]; md = tidy(run?.model); if (md) o.guessed.add(md); }
        if (md) o.models.set(md, (o.models.get(md) || 0) + v);
        if (!o.cause && tidy(x.cause)) o.cause = tidy(x.cause);
        if (!o.action && tidy(x.action)) o.action = tidy(x.action);
        if (tidy(x.cause)) o.causes.add(tidy(x.cause));   // 01-12-2026: every cause / action written, one per line in the sheet
        if (tidy(x.action)) o.actions.add(tidy(x.action));
        addDept(o, deptOfRow(x, k, deptName), v);   // 31-12-2026: the department with the most minutes / pieces of the reason (was the first entry's)
        if (!o.cat && x.cat) o.cat = x.cat;
        m.set(key, o);
      }
    }
  }
  // 17-12-2026: a model change of 10 min or less in the day stays on the sheet, marked free (no RCA needed — not a CAPA point)
  return [...m.values()].map((o) => (freeModelChange(o) ? { ...o, free: true } : o)).sort((a, b) => b.value - a.value).slice(0, limit || undefined);
}

