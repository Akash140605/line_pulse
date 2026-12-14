/**
 * MES roadmap — project tracker (14-12-2026, plant: "iske neeche Excel jaisi table aur Gantt chart, project tracker ki
 * tarah; 15 Feb tak poora karne ka plan, saari KPI cover; actual main bharunga; jo ho gayi hain unhe complete dikhao;
 * Excel mein export bhi ho").
 *
 * A point: pstart (planned start) · target (planned end) · start (actual start) · live (actual end = live) · pct (0 … 100).
 * Pure helpers (tests/roadmap-tracker.test.mjs) and the .xlsx export.
 */
import { buildXlsx, downloadXlsx, colName } from './xlsxWriter';

export const DEADLINE = '2027-02-15';
const DAY = 864e5;
export const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const ymd = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d, n) => ymd(ms(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(2, 4)}` : '');

/** how much of the point is done, 0 … 100 */
export function pctOf(it) {
  if (it?.status === 'live' || it?.live) return 100;
  const p = Number(it?.pct);
  return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 0;
}

/**
 * The tracker state of a point:
 *  done (live) · late (planned end passed, not done) · wip (started or some % done) · hold · todo (not started) · none (no plan, not considered)
 */
export function trackOf(it, today) {
  const pct = pctOf(it);
  if (pct >= 100) return { key: 'done', label: 'Completed', pct };
  if (it?.status === 'not' && !it?.target) return { key: 'none', label: 'Not considered', pct };
  if (it?.status === 'hold') return { key: 'hold', label: 'On hold', pct, late: !!(it.target && today > it.target) };
  if (it?.target && today > it.target) return { key: 'late', label: `Late ${daysBetween(it.target, today)}d`, pct };
  if (it?.start || pct > 0 || it?.status === 'wip') {
    // behind plan: less done than the share of the planned days already gone
    const exp = it?.pstart && it?.target && today >= it.pstart ? Math.min(100, Math.round(((daysBetween(it.pstart, today) + 1) / (daysBetween(it.pstart, it.target) + 1)) * 100)) : 0;
    return { key: 'wip', label: 'In progress', pct, behind: exp - pct >= 25 };
  }
  if (it?.pstart && today >= it.pstart) return { key: 'due', label: 'Should start', pct };
  return { key: 'todo', label: 'Not started', pct };
}

export const TRACK_COLOR = { done: '#16A34A', late: '#DC2626', wip: '#F59E0B', hold: '#B91C1C', due: '#EA580C', todo: '#64748B', none: '#94A3B8' };

/** the days the chart shows: from the earliest date (or 2 weeks back) to the deadline (or the latest date) + a few days */
export function chartSpan(items, today) {
  const all = [today, DEADLINE];
  for (const it of items || []) for (const k of ['pstart', 'target', 'start', 'live']) if (it?.[k]) all.push(it[k]);
  all.sort();
  const from = all[0] < addDays(today, -14) ? all[0] : addDays(today, -14);
  // start on a Monday, end on a Sunday
  const dow = (d) => (new Date(ms(d)).getUTCDay() + 6) % 7;
  const a = addDays(from, -dow(from));
  const lastD = all[all.length - 1] > DEADLINE ? all[all.length - 1] : DEADLINE;
  const b = addDays(lastD, 6 - dow(lastD) + 7);
  return { from: a, to: b, days: daysBetween(a, b) + 1 };
}

/** planned days (weights) and done share of the whole plan → overall % (a long point weighs more than a short one) */
export function overall(items, today) {
  let w = 0, d = 0;
  const c = { total: 0, done: 0, wip: 0, late: 0, todo: 0, due: 0, hold: 0, none: 0 };
  for (const it of items || []) {
    const t = trackOf(it, today);
    c.total += 1; c[t.key] = (c[t.key] || 0) + 1;
    if (t.key === 'none') continue;
    const len = it.pstart && it.target ? Math.max(1, daysBetween(it.pstart, it.target) + 1) : 5;
    w += len; d += (len * t.pct) / 100;
  }
  return { ...c, pct: w ? Math.round((d / w) * 100) : 0, daysLeft: daysBetween(today, DEADLINE) };
}

/** the days of the actual bar: start … live (done) or start … today (running) */
export function actualRange(it, today) {
  const s = it?.start || (pctOf(it) >= 100 ? it?.pstart : '');
  if (!s) return null;
  const e = it?.live || (pctOf(it) >= 100 ? it?.target || s : today);
  return e >= s ? [s, e] : [s, s];
}

/** groups in order with their points */
export function groupsOf(items) {
  const by = new Map();
  for (const it of [...(items || [])].sort((a, b) => (parseInt(a.group, 10) || 99) - (parseInt(b.group, 10) || 99) || (a.order || 0) - (b.order || 0))) {
    if (!by.has(it.group)) by.set(it.group, []);
    by.get(it.group).push(it);
  }
  return [...by.entries()];
}

/** a group's summary row: earliest planned start, latest planned end, its % */
export function groupSummary(rows, today) {
  const ps = rows.map((x) => x.pstart).filter(Boolean).sort();
  const pe = rows.map((x) => x.target).filter(Boolean).sort();
  return { pstart: ps[0] || '', target: pe[pe.length - 1] || '', ...overall(rows, today) };
}

const serial = (d) => (d ? (ms(d) - Date.UTC(1899, 11, 30)) / DAY : '');

/** the tracker as a styled .xlsx: the table on the left, one column per day with the bars filled in */
export function trackerSheet(items, today, meta = {}) {
  const span = chartSpan(items, today);
  const FIX = ['#', 'Main', 'KPI / Point', 'Owner', 'Plan start', 'Plan end', 'Plan days', 'Actual start', 'Actual end', '% done', 'Status', 'Remark'];
  const nf = FIX.length;
  const dates = Array.from({ length: span.days }, (_, i) => addDays(span.from, i));
  const rows = [];
  const merges = [];
  const head = (v) => ({ v, s: 'gHeadDay' });
  rows.push([{ v: `${meta.title || 'MES -: Assembly'} — Project tracker`, s: 'title' }]);
  const O = overall(items, today);
  rows.push([{ v: `${meta.plant || 'C8 - PLANT'} · target ${dmy(DEADLINE)} · ${O.done}/${O.total - O.none} completed · overall ${O.pct}% · ${O.late} late · as on ${dmy(today)}`, s: 'subtitle' }]);
  rows.push([{ v: 'Legend:', s: 'textBold' }, { v: 'Plan', s: 'gPlan' }, { v: 'Completed', s: 'gDone' }, { v: 'In progress', s: 'gWip' }, { v: 'Late', s: 'gLate' }, { v: 'Today', s: 'gToday' }, { v: '15-Feb target', s: 'gDeadline' }]);
  // month row + day row
  const mRow = FIX.map(() => head('')); const dRow = FIX.map(head);
  let mStart = 0;
  dates.forEach((d, i) => {
    mRow.push(head(i === 0 || d.slice(8) === '01' ? new Date(ms(d)).toLocaleString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : ''));
    dRow.push(head(+d.slice(8)));
    const endOfMonth = i === dates.length - 1 || dates[i + 1].slice(8) === '01';
    if (endOfMonth) { if (i > mStart) merges.push(`${colName(nf + mStart)}4:${colName(nf + i)}4`); mStart = i + 1; }
  });
  rows.push(mRow); rows.push(dRow);
  merges.push(...FIX.map((_, i) => `${colName(i)}4:${colName(i)}5`));
  mRow.forEach((c, i) => { if (i < nf) c.v = FIX[i]; });
  const cellsFor = (it, t) => {
    const act = actualRange(it, today);
    return dates.map((d) => {
      let s = 'gEmpty';
      if (d === today) s = 'gToday';
      if (d === DEADLINE) s = 'gDeadline';
      if (it.pstart && it.target && d >= it.pstart && d <= it.target) s = 'gPlan';
      if (act && d >= act[0] && d <= act[1]) s = t.key === 'done' ? 'gDone' : (it.target && d > it.target) || t.key === 'late' ? 'gLate' : 'gWip';
      return { v: '', s };
    });
  };
  let n = 0;
  for (const [g, list] of groupsOf(items)) {
    const S = groupSummary(list, today);
    rows.push([{ v: '', s: 'gGroup' }, { v: g, s: 'gGroup' }, { v: `${S.done}/${S.total} completed`, s: 'gGroup' }, { v: '', s: 'gGroup' },
      { v: serial(S.pstart), s: 'gGroupDate' }, { v: serial(S.target), s: 'gGroupDate' }, { v: S.pstart && S.target ? daysBetween(S.pstart, S.target) + 1 : '', s: 'gGroup' },
      { v: '', s: 'gGroup' }, { v: '', s: 'gGroup' }, { v: S.pct / 100, s: 'gGroupPct' }, { v: '', s: 'gGroup' }, { v: '', s: 'gGroup' },
      ...dates.map((d) => ({ v: '', s: S.pstart && S.target && d >= S.pstart && d <= S.target ? 'gPlan' : 'gEmpty' }))]);
    for (const it of list) {
      n += 1;
      const t = trackOf(it, today);
      rows.push([{ v: n, s: 'gTextC' }, { v: it.group, s: 'gText' }, { v: it.sub, s: 'gText' }, { v: it.owner || '', s: 'gText' },
        { v: serial(it.pstart), s: 'gDate' }, { v: serial(it.target), s: 'gDate' }, { v: it.pstart && it.target ? daysBetween(it.pstart, it.target) + 1 : '', s: 'gTextC' },
        { v: serial(it.start), s: 'gDate' }, { v: serial(it.live), s: 'gDate' }, { v: t.pct / 100, s: 'gPct' }, { v: t.label, s: 'gTextC' },
        { v: [it.remark, it.blocker && `Held: ${it.blocker}`].filter(Boolean).join(' · '), s: 'gText' }, ...cellsFor(it, t)]);
    }
  }
  const cols = [{ width: 4 }, { width: 18 }, { width: 28 }, { width: 12 }, { width: 10 }, { width: 10 }, { width: 6 }, { width: 10 }, { width: 10 }, { width: 7 }, { width: 12 }, { width: 30 }, ...dates.map(() => ({ width: 2.6 }))];
  return { name: 'Project tracker', title: 'MES roadmap — project tracker', cols, rows, merges, freezeRow: 5, freezeCol: 3, headerRow: 5, footer: '&LDixon MES — MES roadmap&RPage &P of &N' };
}

export function exportTracker(items, today, meta) {
  downloadXlsx(buildXlsx([trackerSheet(items, today, meta)]), `MES_Roadmap_Tracker_${today}.xlsx`);
}
