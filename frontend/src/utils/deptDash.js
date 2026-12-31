import { useSyncExternalStore } from 'react';
import { deptName } from './lossan';
import { normEntry, needsRca, issuesOf, isModelChange } from './ole';
import { deptOfRow, noDept } from './deptRules';
import { bdDays, bdPareto } from './mnt';
/**
 * 29-12-2026 (plant: "maintenance ki tarah aur department ka bhi bana do, jo nahi hai unke liye"): the dashboard of any department, from what the
 * lines write — the minutes they lost because of it (Loss entry), the pieces rejected and reworked because of it (Quality entry) and its CAPA.
 */
// one name a department: the lists of Loss entry and of the rework sheet write some of them differently
const SAME = { 'moulding production': 'Moulding', moulding: 'Moulding', purchase: 'Supplier', 'production assembly': 'Prod', assembly: 'Prod', maint: 'Maint', maintenance: 'Maint', 'store moulding': 'Moulding Store', 'feeding store': 'Feeding Store' };
export const dName = (d) => { const n = deptName(d); return SAME[String(n).toLowerCase()] || n; };
const FULL = { Prod: 'Production', Maint: 'Maintenance', IT: 'IT', IQC: 'IQC', PPC: 'PPC', 'R&D': 'R&D' };
export const dFull = (d) => FULL[d] || d;
/** the order of the tabs: the plant's departments; others follow by name */
const ORDER = ['Prod', 'Moulding', 'Moulding QA', 'Moulding Store', 'Kitting Store', 'Sub Assy', 'Quality', 'IQC', 'Supplier', 'IT', 'PPC', 'Logistics', 'Outsourcing', 'R&D', 'Engineering', 'Utility', 'Maint'];
const at = (d) => { const i = ORDER.indexOf(d); return i < 0 ? 99 : i; };

/** 30-12-2026: the minutes of model change among the losses — OLE and the KPI count them in Performance, not in idle time */
export const deptMc = (events) => events.reduce((a, e) => a + (e.kind === 'loss' && isModelChange(e.reason) ? e.v : 0), 0);
/** what the line wrote beside a reason: note, cause, part, action (the entry as it was saved — normEntry keeps only the figures) */
const said = (raw, kind, x) => { const l = raw?.[{ loss: 'losses', reject: 'rejects', rework: 'rework' }[kind]]; const o = (Array.isArray(l) ? l : []).find((y) => (y.reason || '') === (x.reason || '') && (y.model || '') === (x.model || '')) || x; return [o.cause, o.note || o.remark, o.opfb && `Operator: ${o.opfb}`, o.part && `Part: ${o.part}`, o.action].map((t) => String(t || '').trim()).filter(Boolean).join(' · '); };
/** 31-12-2026 (plant: "jo department jisse related hai"): the department a CAPA moved the loss to counts — as Daily CAPA shows it */
export const capaDept = (rca, date, line, kind, reason) => { const d = (rca?.[`${date}|${line}|${kind}|${reason}`] || (kind === 'loss' ? rca?.[`${date}|${line}|perf|${reason}`] : null))?.dept; return noDept(d) ? '' : dName(d); };
/** every row the lines wrote: [{ date, line, hour, kind: loss|reject|rework, reason, dept, model, v, note }] (planned stops are no department's loss) */
export function deptEvents(days, entries = {}, rca = null) {
  const out = [];
  for (const d of days || []) for (const [line, L] of Object.entries(d.byLine || {})) for (const r of L.rows || []) {
    const e = r.e || normEntry(r.entry);
    for (const [list, k, kind] of [[e.losses, 'min', 'loss'], [e.rejects, 'qty', 'reject'], [e.rework, 'qty', 'rework']]) for (const x of list || []) {
      const v = Number(x[k]) || 0; if (v > 0) out.push({ date: d.date, line: String(line), hour: r.hour, kind, reason: x.reason || 'Not given', dept: capaDept(rca, d.date, line, kind, x.reason) || dName(deptOfRow(x, kind)), model: x.model || '', station: x.station || '', v, note: said(entries?.[`${d.date}|${line}|${r.hour}`] || r.entry, kind, x) || e.note || '' });
    }
  }
  return out;
}
/** the CAPA of the losses of a department (one a line, day and reason): pending | open | overdue | closed */
export function deptCapas(days, rca, today, dept = null, facts = () => ({})) {
  return issuesOf(days).filter((i) => i.kind === 'loss' && i.value > 0 && needsRca(i)).map((i) => ({ ...i, dept: capaDept(rca, i.date, i.line, 'loss', i.reason) || dName(i.dept) })).filter((i) => !dept || i.dept === dept).map((i) => {
    const F = facts(i) || {}, r = rca?.[i.key] || null, target = r?.capa?.caTarget || r?.targetDate || '';
    return { ...i, hours: [...i.hours].sort((a, b) => a - b), wrote: { cause: F.cause || '', action: F.action || '', owner: F.owner || '' }, rec: r, st: !r ? 'pending' : r.status === 'closed' ? 'closed' : target && target < today ? 'overdue' : 'open' };
  }).sort((a, b) => b.date.localeCompare(a.date) || b.value - a.value);
}
/** all departments side by side: [{ dept, min, n, rej, rw, top, pending, open, overdue, closed, share }] — the most minutes first */
export function deptTable(events, capas) {
  const m = new Map(); const get = (d) => { if (!m.has(d)) m.set(d, { dept: d, min: 0, n: 0, rej: 0, rw: 0, pending: 0, open: 0, overdue: 0, closed: 0, by: {} }); return m.get(d); };
  for (const e of events) { const o = get(e.dept); if (e.kind === 'loss') { o.min += e.v; o.n += 1; o.by[e.reason] = (o.by[e.reason] || 0) + e.v; } else o[e.kind === 'reject' ? 'rej' : 'rw'] += e.v; }
  for (const c of capas) get(c.dept)[c.st] += 1;
  const all = [...m.values()], sum = all.reduce((a, o) => a + o.min, 0);
  return all.map(({ by, ...o }) => ({ ...o, share: sum ? (o.min / sum) * 100 : 0, top: Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0] || '' })).sort((a, b) => b.min - a.min || b.rej + b.rw - a.rej - a.rw || a.dept.localeCompare(b.dept));
}
/** the figures of one department in the period */
export function deptView(R, events, dept, ids) {
  const E = events.filter((e) => e.dept === dept), L = E.filter((e) => e.kind === 'loss'), list = L.map((e) => ({ date: e.date, line: e.line, reason: e.reason, down: e.v }));
  const days = bdDays(R, list, ids), why = bdPareto(list), hours = {}; for (const e of L) hours[e.hour] = (hours[e.hour] || 0) + e.v;
  const q = new Map(); for (const e of E) if (e.kind !== 'loss') { const o = q.get(e.reason) || { name: e.reason, rej: 0, rw: 0, lines: new Set() }; o[e.kind === 'reject' ? 'rej' : 'rw'] += e.v; o.lines.add(e.line); q.set(e.reason, o); }
  const lines = ids.map((l) => { const x = E.filter((e) => e.line === l), lo = x.filter((e) => e.kind === 'loss'), min = lo.reduce((a, e) => a + e.v, 0), avail = days.reduce((a, d) => a + (d.lines[l]?.avail || 0), 0); return { line: l, n: lo.length, min, pct: avail ? (min / avail) * 100 : null, rej: x.reduce((a, e) => a + (e.kind === 'reject' ? e.v : 0), 0), rw: x.reduce((a, e) => a + (e.kind === 'rework' ? e.v : 0), 0), top: bdPareto(lo.map((e) => ({ ...e, down: e.v })))[0]?.name || '' }; });
  const min = days.reduce((a, d) => a + d.min, 0), avail = days.reduce((a, d) => a + d.avail, 0);
  return { E, days, why, lines, min, n: L.length, avail, pct: avail ? (min / avail) * 100 : null, rej: E.reduce((a, e) => a + (e.kind === 'reject' ? e.v : 0), 0), rw: E.reduce((a, e) => a + (e.kind === 'rework' ? e.v : 0), 0),
    defects: [...q.values()].map((o) => ({ ...o, lines: [...o.lines].sort(), qty: o.rej + o.rw })).sort((a, b) => b.qty - a.qty), hours: Object.entries(hours).map(([h, v]) => ({ h: Number(h), v })).sort((a, b) => a.h - b.h) };
}
/** the losses of a department, reason by reason and line by line; model by model: [{ name, min, n, lines: { line: min }, last }] — the most minutes first */
export function deptLoss(E) {
  const g = (key) => { const m = new Map(); for (const e of E) if (e.kind === 'loss') { const k = key(e); const o = m.get(k) || { name: k, min: 0, n: 0, lines: {}, last: '' }; o.min += e.v; o.n += 1; o.lines[e.line] = (o.lines[e.line] || 0) + e.v; if (e.date > o.last) o.last = e.date; m.set(k, o); } return [...m.values()].sort((a, b) => b.min - a.min || a.name.localeCompare(b.name)); };
  return { why: g((e) => e.reason), models: g((e) => e.model || 'No model written') };
}
/** its rejection and rework in pieces: day by day (every production day), station by station, model by model */
export function deptQual(E, dates) {
  const Q = E.filter((e) => e.kind !== 'loss'), at = (e) => (e.kind === 'reject' ? 'rej' : 'rw'); const by = Object.fromEntries((dates || []).map((d) => [d, { date: d, rej: 0, rw: 0 }])); for (const e of Q) { const o = by[e.date] || (by[e.date] = { date: e.date, rej: 0, rw: 0 }); o[at(e)] += e.v; }
  const g = (key) => { const m = new Map(); for (const e of Q) { const k = key(e); const o = m.get(k) || { name: k, rej: 0, rw: 0 }; o[at(e)] += e.v; m.set(k, o); } return [...m.values()].map((o) => ({ ...o, qty: o.rej + o.rw })).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name)); };
  return { days: Object.values(by).sort((a, b) => a.date.localeCompare(b.date)), stations: g((e) => e.station || 'No stage written'), models: g((e) => e.model || 'No model written') };
}
/** 30-12-2026 (plant: "baki department kahan aa rahe hain"): every department stands in the side menu as Maintenance does — with these pages */
export const DEPT_SUBS = [['dash', 'Dashboard'], ['capa', 'CAPA Entry'], ['loss', 'Loss % & Reasons'], ['qual', 'Rejection & Rework'], ['rows', 'All Entries'], ['manage', 'Manage']];
/** the page of all departments' masters (admin) — a pick of its own */
export const MASTER = '*';
const BASE = ['Prod', 'Moulding', 'Moulding QA', 'Moulding Store', 'Kitting Store', 'Sub Assy', 'Quality', 'IQC', 'Supplier', 'IT', 'PPC', 'Logistics', 'Outsourcing', 'Maint'];
/** the departments of the menu: the plant's own always, others once the lines wrote something on them */
export const deptMenu = (tabs, depts = {}) => [...new Set([...BASE, ...(tabs || []).filter(Boolean), ...Object.keys(depts)])].filter((d) => !depts[d]?.hide).sort((a, b) => at(a) - at(b) || a.localeCompare(b));
/** the departments shown as tabs: those with something in the period, in the plant's order */
export const deptTabs = (table) => table.map((o) => o.dept).sort((a, b) => at(a) - at(b) || a.localeCompare(b));

// the department that is open, shared by the page and the side menu
const KEY = 'ems.dept'; let S = { pick: (() => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } })(), sub: 'dash', tabs: [], mine: '' }; const F = new Set(); const put = (x) => { S = { ...S, ...x }; F.forEach((f) => f()); };
export const setDept = (pick, sub = 'dash') => { try { localStorage.setItem(KEY, pick); } catch { /* storage blocked */ } put({ pick, sub }); };
export const setDeptTabs = (tabs) => { if (tabs.join('|') !== S.tabs.join('|')) put({ tabs }); };
export const setDeptMine = (mine) => { if (mine !== S.mine) put({ mine }); };
export const useDept = () => useSyncExternalStore((f) => { F.add(f); return () => F.delete(f); }, () => S);
