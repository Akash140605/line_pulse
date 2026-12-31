/**
 * Daily CAPA dashboard (17-12-2026, plant: "quality or loss ka daily capa bn rha hai iska dashboard bnao").
 * A point = one row of a Daily CAPA sheet: the top 5 of a line and day (utils/capaTop.js), with its RCA:
 *   pending  nothing saved yet · saved  RCA written, not closed · closed
 *   overdue  not closed and its target date is before today
 * Pure (tests/capadash.calc.test.js).
 *   days   oleRange(…).days — [{ date, byLine: { line: { rows } } }]
 *   rca    { 'date|line|kind|reason': record }
 */
import { topOf, TOP } from './capaTop';
import { rcaStatus, qualityOf } from './ole';
import { deptName } from './lossan';
import { RCA_CATS, guessRcaCat, addDept } from './deptRules';

const tidy = (s) => String(s ?? '').trim();
export const RTY_MIN = 0.97;

/** every Daily CAPA point of the period, and one row per day */
export function capaPoints({ days = [], kind = 'rework', ids = [], rca = {}, stations = [], today = '', top = TOP }) {
  const points = [], perDay = [];
  for (const d of days) {
    const day = { date: d.date, points: 0, pending: 0, saved: 0, closed: 0, value: 0, made: 0, lowRty: 0, lowLines: [] };
    for (const line of ids) {
      const rows = d.byLine?.[line]?.rows || [];
      if (!rows.length) continue;
      day.made += rows.reduce((a, r) => a + (Number(r.qty) || 0), 0);
      if (kind === 'rework') { const q = qualityOf(rows, stations); if (q?.rty != null && q.rty < RTY_MIN) { day.lowRty += 1; day.lowLines.push(String(line)); } }
      for (const t of topOf(rows, kind, top)) {
        if (t.free) continue;   // model change of 10 min or less: no RCA, no point
        const key = `${d.date}|${line}|${t.kind}|${t.reason}`;
        const x = rca?.[key] || null;
        const s = rcaStatus(x);
        // 17-12-2026 (plant: "saved aur closed alag mat karo, saved hata kar close kar do"): an RCA written = closed
        const st = s === 'pending' ? 'pending' : 'closed';
        const p = {
          key, date: d.date, line: String(line), kind: t.kind, reason: t.reason, value: t.value, dis: t.dis || 0,
          dept: deptName(x?.dept || t.dept) || 'No department', owner: tidy(x?.owner) || '',   // 17-12-2026: only the owner written on the RCA (no default)
          targetDate: x?.targetDate || '', st, overdue: st !== 'closed' && !!x?.targetDate && x.targetDate < today,
          // 17-12-2026 (plant: "Daily CAPA dashboard mein RCA"): what the RCA says — 6M (written, else guessed), why-why, root cause, action
          cat: tidy(x?.cat) || '', catGuess: tidy(x?.cat) || guessRcaCat(t.reason, x?.dept || t.dept) || 'Not set',
          whys: (Array.isArray(x?.whys) ? x.whys : []).filter((w) => tidy(w)).length,
          rootCause: tidy(x?.rootCause), action: tidy(x?.action),
        };
        points.push(p);
        day.points += 1; day[st] += 1; day.value += t.value;
      }
    }
    if (day.points || day.made) perDay.push(day);
  }
  return { points, perDay };
}

/** totals of points */
export function capaTotals(points) {
  const n = points.length;
  const c = (st) => points.filter((p) => p.st === st).length;
  const closed = c('closed');
  return {
    n, pending: c('pending'), saved: c('saved'), closed, overdue: points.filter((p) => p.overdue).length,
    value: points.reduce((a, p) => a + p.value, 0), closure: n ? closed / n : null,
  };
}

/** one row per department (most points first) */
export function capaByDept(points) {
  const m = new Map();
  for (const p of points) { const a = m.get(p.dept) || []; a.push(p); m.set(p.dept, a); }
  return [...m.entries()].map(([dept, ps]) => ({ dept, ...capaTotals(ps) })).sort((a, b) => b.n - a.n || b.value - a.value);
}

/** open points (pending + saved) per owner; no owner → 'Not given' */
export function capaByOwner(points) {
  const m = new Map();
  for (const p of points) {
    if (p.st === 'closed') continue;
    const k = p.owner || 'Not given';
    const o = m.get(k) || { owner: k, open: 0, overdue: 0, pending: 0 };
    o.open += 1; if (p.overdue) o.overdue += 1; if (p.st === 'pending') o.pending += 1;
    m.set(k, o);
  }
  return [...m.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open);
}

/** the reasons that come back: days seen, lines, total, open points */
export function capaRepeats(points, min = 2, byValue = false) {
  const m = new Map();
  for (const p of points) {
    const k = `${p.kind}|${p.reason.toLowerCase()}`;
    const o = m.get(k) || { reason: p.reason, kind: p.kind, dept: '', dates: new Set(), lines: new Set(), value: 0, open: 0, last: '' };
    addDept(o, p.dept, p.value);   // 31-12-2026: the department with the most minutes / pieces of it (Drain assy leak: Supplier 9, not Moulding QA 7)
    o.dates.add(p.date); o.lines.add(p.line); o.value += p.value; if (p.st !== 'closed') o.open += 1;
    if (p.date > o.last) o.last = p.date;
    m.set(k, o);
  }
  return [...m.values()].map((o) => ({ ...o, days: o.dates.size, lines: [...o.lines].sort() }))
    .filter((o) => o.days >= min).sort((a, b) => (byValue ? b.value - a.value || b.days - a.days : b.days - a.days || b.value - a.value));
}

/** one row per line: totals + the days of the line with RTY under 97 % */
export function capaByLine(points, perLineLowRty = {}) {
  const m = new Map();
  for (const p of points) { const a = m.get(p.line) || []; a.push(p); m.set(p.line, a); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([line, ps]) => ({ line, ...capaTotals(ps), lowRty: perLineLowRty[line] || 0 }));
}

/** the 6M of the points (written on the RCA; a point without RCA counts under its guessed 6M, marked as not written) */
export function capaByCat(points) {
  return [...RCA_CATS, 'Not set'].map((c) => {
    const ps = points.filter((p) => p.catGuess === c);
    return { cat: c, n: ps.length, written: ps.filter((p) => p.cat === c).length, closed: ps.filter((p) => p.st === 'closed').length, value: ps.reduce((a, p) => a + p.value, 0) };
  }).filter((x) => x.n);
}

/** how complete the RCAs are: why-why (3 at least), root cause, action written */
export function capaRcaQuality(points, minWhy = 3) {
  const n = points.length;
  const c = (f) => points.filter(f).length;
  return { n, whys: c((p) => p.whys >= minWhy), rootCause: c((p) => !!p.rootCause), action: c((p) => !!p.action) };
}
