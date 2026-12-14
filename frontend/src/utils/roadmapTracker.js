/**
 * MES roadmap — project tracker (14-12-2026, plant: "iske neeche Excel jaisi table aur Gantt chart, project tracker ki
 * tarah; 15 Feb tak poora karne ka plan …"; later the same day: "is tarah se (KPI Software development plan for Molding,
 * Google sheet) mujhe assembly ka roadmap chahiye, remark ka bhi option ho").
 *
 * Laid out like the plant's molding plan: WBS (phase 1, 2 … and its points 1.1, 1.2 …), every point on two rows —
 * Plan and Actual — with Start, Finish, Dur. (days), % Complete, Status, a Remark, and a day-by-day Gantt (phase bar
 * dark, plan light blue, actual green / red when late, today's column, Sundays and holidays shaded). Header: status date,
 * overall %, plan start, plan finish, tasks completed, delayed items. ACTION ITEMS below.
 *
 * A point: pstart / target (plan start / finish) · start / live (actual start / finish) · pct (0 … 100) · remark.
 * Pure helpers (tests/roadmaptracker.calc.test.js) and the .xlsx export.
 */
import { buildXlsx, downloadXlsx, colName } from './xlsxWriter';

export const DEADLINE = '2027-02-15';
export const PLAN_TITLE = 'KPI SOFTWARE DEVELOPMENT PLAN FOR ASSEMBLY PROCESS';
const DAY = 864e5;
export const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const ymd = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d, n) => ymd(ms(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(2, 4)}` : '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 14-Dec-26, as the plant's sheet */
export const dMy = (d) => (d ? `${d.slice(8, 10)}-${MON[+d.slice(5, 7) - 1]}-${d.slice(2, 4)}` : '');
/** days of a span, both ends counted (08 → 10 = 3) */
export const durOf = (a, b) => (a && b && b >= a ? daysBetween(a, b) + 1 : null);
const HOLIDAYS = ['01-01', '01-26', '08-15', '10-02', '12-25'];
export const isSunday = (d) => new Date(ms(d)).getUTCDay() === 0;
export const isHoliday = (d) => HOLIDAYS.includes(d.slice(5));

/** how much of the point is done, 0 … 100 */
export function pctOf(it) {
  if (it?.status === 'live' || it?.live) return 100;
  const p = Number(it?.pct);
  return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 0;
}

/** status of the Plan row: Completed · Delayed (finish passed, not done) · In Progress · Not Started · On hold */
export function planStatus(it, today) {
  const p = pctOf(it);
  if (p >= 100) return { key: 'done', label: 'Completed' };
  if (it?.status === 'hold') return { key: 'hold', label: 'On hold' };
  if (it?.target && today > it.target) return { key: 'late', label: 'Delayed', days: daysBetween(it.target, today) };
  if (it?.start || p > 0 || it?.status === 'wip' || (it?.pstart && today >= it.pstart)) return { key: 'wip', label: 'In Progress' };
  return { key: 'todo', label: 'Not Started' };
}

/** status of the Actual row: On time · Late n d (finished after the plan) · Running · Delayed (running past the plan) · '' */
export function actualStatus(it, today) {
  const done = pctOf(it) >= 100;
  if (!it?.start && !done) return { key: '', label: '' };
  if (done) {
    const end = it.live || it.target;
    return it.target && end > it.target ? { key: 'late', label: `Late ${daysBetween(it.target, end)}d` } : { key: 'ontime', label: 'On time' };
  }
  return it.target && today > it.target ? { key: 'late', label: 'Delayed' } : { key: 'run', label: 'Running' };
}

/** the days of the actual bar: start … finish (done) or start … today (running) */
export function actualRange(it, today) {
  const done = pctOf(it) >= 100;
  const s = it?.start || (done ? it?.pstart : '');
  if (!s) return null;
  const e = it?.live || (done ? it?.target || s : today);
  return e >= s ? [s, e] : [s, s];
}

/** a share of the plan, weighted by the planned days (a long point weighs more) */
function weighted(list) {
  let w = 0, d = 0;
  for (const it of list) { const len = durOf(it.pstart, it.target) || 1; w += len; d += (len * pctOf(it)) / 100; }
  return w ? Math.round((d / w) * 100) : 0;
}

/** the phases in order: [{no, name, items: [{...it, wbs}], start, finish, dur, pct, status}] (points 'not considered' without a plan left out) */
export function phasesOf(items, today) {
  const by = new Map();
  const list = [...(items || [])].filter((x) => !(x.status === 'not' && !x.target))
    .sort((a, b) => (parseInt(a.group, 10) || 99) - (parseInt(b.group, 10) || 99) || (a.order || 0) - (b.order || 0));
  for (const it of list) { if (!by.has(it.group)) by.set(it.group, []); by.get(it.group).push(it); }
  return [...by.entries()].map(([g, rows], gi) => {
    const no = parseInt(g, 10) || gi + 1;
    const name = String(g).replace(/^\s*\d+\s*[.)-]?\s*/, '').toUpperCase();
    const its = rows.map((it, i) => ({ ...it, wbs: `${no}.${i + 1}` }));
    const ps = its.map((x) => x.pstart).filter(Boolean).sort(); const pe = its.map((x) => x.target).filter(Boolean).sort();
    const start = ps[0] || ''; const finish = pe[pe.length - 1] || '';
    const st = its.map((x) => planStatus(x, today).key);
    const status = st.every((k) => k === 'done') ? { key: 'done', label: 'Completed' } : st.includes('late') ? { key: 'late', label: 'Delayed' }
      : st.some((k) => k === 'done' || k === 'wip') ? { key: 'wip', label: 'In Progress' } : { key: 'todo', label: 'Not Started' };
    return { no, name, group: g, items: its, start, finish, dur: durOf(start, finish), pct: weighted(its), status };
  });
}

/** the header of the sheet: overall %, plan start / finish, tasks completed, delayed items */
export function headerOf(items, today) {
  const ph = phasesOf(items, today);
  const all = ph.flatMap((p) => p.items);
  const ps = all.map((x) => x.pstart).filter(Boolean).sort(); const pe = all.map((x) => x.target).filter(Boolean).sort();
  return { today, pct: weighted(all), planStart: ps[0] || '', planFinish: pe[pe.length - 1] || '', done: all.filter((x) => pctOf(x) >= 100).length,
    total: all.length, delayed: all.filter((x) => planStatus(x, today).key === 'late').length, daysLeft: daysBetween(today, DEADLINE) };
}

/** the days the chart shows: plan start (or an earlier actual) … plan finish (or a later actual / today) */
export function chartSpan(items, today) {
  const ds = [];
  for (const it of items || []) for (const k of ['pstart', 'target', 'start', 'live']) if (it?.[k]) ds.push(it[k]);
  if (!ds.length) ds.push(today, DEADLINE);
  ds.sort();
  const from = ds[0]; const last = ds[ds.length - 1] > today ? ds[ds.length - 1] : today;
  return { from, to: last, days: daysBetween(from, last) + 1 };
}

/** the months of a span: [{label: 'DEC-26', from: index, n: days}] */
export function monthsOf(span) {
  const out = [];
  for (let i = 0; i < span.days; i += 1) {
    const d = addDays(span.from, i); const k = `${MON[+d.slice(5, 7) - 1].toUpperCase()}-${d.slice(2, 4)}`;
    if (!out.length || out[out.length - 1].label !== k) out.push({ label: k, from: i, n: 0 });
    out[out.length - 1].n += 1;
  }
  return out;
}

export const STATUS_STYLE = {
  done: ['#1E7B3A', '#DCF2E3'], late: ['#C62828', '#FDE2E2'], wip: ['#1D4ED8', '#E0EBFB'], todo: ['#64748B', '#F1F5F9'], hold: ['#B45309', '#FEF3C7'],
  ontime: ['#1E7B3A', '#DCF2E3'], run: ['#1D4ED8', '#E0EBFB'], '': ['#94A3B8', 'transparent'],
};
export const BAR = { phase: '#0B2A55', plan: '#A9C4EB', done: '#2E9E5B', late: '#D32F2F', today: '#FFF3CD', off: '#EEF0F3' };

const serial = (d) => (d ? (ms(d) - Date.UTC(1899, 11, 30)) / DAY : '');

/** the tracker as a styled .xlsx, laid out like the plant's molding plan; second sheet: the action items */
export function trackerSheet(items, today, meta = {}) {
  const H = headerOf(items, today);
  const PH = phasesOf(items, today);
  const span = chartSpan(items, today);
  const dates = Array.from({ length: span.days }, (_, i) => addDays(span.from, i));
  const months = monthsOf(span);
  const FIX = ['WBS', 'Phase / Activity', 'Type', 'Start', 'Finish', 'Dur. (Days)', '% Complete', 'Status', 'Remark'];
  const nf = FIX.length;
  const last = colName(nf + dates.length - 1);
  const rows = []; const merges = [];
  rows.push([{ v: meta.planTitle || PLAN_TITLE, s: 'title' }]);
  merges.push(`A1:${last}1`);
  rows.push([{ v: 'Status Date (today)', s: 'metaLabel' }, { v: dMy(today), s: 'metaValue' }, { v: `${H.pct}%`, s: 'metaValue' }, { v: 'Plan Start', s: 'metaLabel' }, { v: dMy(H.planStart), s: 'metaValue' },
    { v: 'Plan Finish', s: 'metaLabel' }, { v: dMy(H.planFinish), s: 'metaValue' }, { v: 'Tasks Completed', s: 'metaLabel' }, { v: `${H.done} / ${H.total}`, s: 'metaValue' }, { v: 'Delayed Items', s: 'metaLabel' }, { v: H.delayed, s: 'metaValue' }]);
  rows.push([]);
  const mRow = FIX.map((h) => ({ v: h, s: 'gHeadDay' })); const dRow = FIX.map(() => ({ v: '', s: 'gHeadDay' }));
  for (const m of months) { if (m.n > 1) merges.push(`${colName(nf + m.from)}4:${colName(nf + m.from + m.n - 1)}4`); }
  dates.forEach((d, i) => { const m = months.find((x) => x.from === i); mRow.push({ v: m ? m.label : '', s: 'gHeadDay' }); dRow.push({ v: d.slice(8), s: d === today ? 'gHeadToday' : 'gHeadDay' }); });
  rows.push(mRow); rows.push(dRow);
  FIX.forEach((_, i) => merges.push(`${colName(i)}4:${colName(i)}5`));
  const offStyle = (d) => (d === today ? 'gToday' : isSunday(d) || isHoliday(d) ? 'gOff' : 'gEmpty');
  for (const p of PH) {
    rows.push([{ v: p.no, s: 'gGroup' }, { v: p.name, s: 'gGroup' }, { v: 'Phase', s: 'gGroup' }, { v: serial(p.start), s: 'gGroupDate' }, { v: serial(p.finish), s: 'gGroupDate' },
      { v: p.dur ?? '', s: 'gGroup' }, { v: p.pct / 100, s: 'gGroupPct' }, { v: p.status.label, s: 'gGroup' }, { v: '', s: 'gGroup' },
      ...dates.map((d) => ({ v: '', s: p.start && d >= p.start && d <= p.finish ? 'gPhase' : offStyle(d) }))]);
    for (const it of p.items) {
      const r = rows.length + 1;
      const ps = planStatus(it, today); const as = actualStatus(it, today); const act = actualRange(it, today);
      rows.push([{ v: it.wbs, s: 'gTextC' }, { v: it.sub, s: 'gText' }, { v: 'Plan', s: 'gTextC' }, { v: serial(it.pstart), s: 'gDate' }, { v: serial(it.target), s: 'gDate' },
        { v: durOf(it.pstart, it.target) ?? '', s: 'gTextC' }, { v: pctOf(it) / 100, s: 'gPct' }, { v: ps.label, s: 'gTextC' }, { v: [it.remark, it.blocker && `Held: ${it.blocker}`].filter(Boolean).join(' · '), s: 'gText' },
        ...dates.map((d) => ({ v: '', s: it.pstart && it.target && d >= it.pstart && d <= it.target ? 'gPlan' : offStyle(d) }))]);
      rows.push([{ v: '', s: 'gTextC' }, { v: '', s: 'gText' }, { v: 'Actual', s: 'gTextC' }, { v: serial(it.start), s: 'gDate' }, { v: serial(it.live), s: 'gDate' },
        { v: act && it.live ? durOf(act[0], act[1]) : '–', s: 'gTextC' }, { v: '', s: 'gTextC' }, { v: as.label, s: 'gTextC' }, { v: '', s: 'gText' },
        ...dates.map((d) => ({ v: '', s: act && d >= act[0] && d <= act[1] ? (it.target && d > it.target ? 'gLate' : 'gDone') : offStyle(d) }))]);
      merges.push(`A${r}:A${r + 1}`, `B${r}:B${r + 1}`, `I${r}:I${r + 1}`);
    }
  }
  rows.push([]);
  rows.push([{ v: 'Legend:', s: 'textBold' }, { v: 'Phase', s: 'gPhase' }, { v: 'Plan', s: 'gPlan' }, { v: 'Actual (on time)', s: 'gDone' }, { v: 'Actual (late)', s: 'gLate' }, { v: 'Today', s: 'gToday' }, { v: 'Sunday / holiday', s: 'gOff' }]);
  const cols = [{ width: 6 }, { width: 34 }, { width: 8 }, { width: 11 }, { width: 11 }, { width: 7 }, { width: 9 }, { width: 13 }, { width: 34 }, ...dates.map(() => ({ width: 3.2 }))];
  const sheet = { name: 'Assembly roadmap', title: meta.planTitle || PLAN_TITLE, cols, rows, merges, freezeRow: 5, freezeCol: 2, headerRow: 5, footer: '&LDixon MES — assembly KPI software plan&RPage &P of &N' };
  const acts = meta.actions || [];
  const A = ['#', 'Action', 'Target', 'Owner', 'Status', 'Remark'];
  const sheet2 = { name: 'Action items', cols: [{ width: 5 }, { width: 52 }, { width: 11 }, { width: 16 }, { width: 14 }, { width: 40 }], freezeRow: 3, headerRow: 3,
    rows: [[{ v: 'ACTION ITEMS', s: 'title' }], [], A.map((h) => ({ v: h, s: 'head' })),
      ...acts.map((a, i) => [{ v: i + 1, s: 'center' }, { v: a.action, s: 'wrap' }, { v: serial(a.target), s: 'gDate' }, { v: a.owner || '', s: 'text' },
        { v: a.done ? `Done ${dMy(a.doneOn)}` : a.target && today > a.target ? 'Overdue' : 'Open', s: 'center' }, { v: a.remark || '', s: 'wrap' }])] };
  return [sheet, sheet2];
}

export function exportTracker(items, today, meta) {
  downloadXlsx(buildXlsx(trackerSheet(items, today, meta)), `Assembly_KPI_Software_Plan_${today}.xlsx`);
}
