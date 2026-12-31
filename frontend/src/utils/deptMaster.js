import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../api';
import { dName } from './deptDash';
import { noDept } from './deptRules';
/**
 * 31-12-2026 (plant: "ek department ka master manage ho, us department ka jisko login de woh sab manage kare"): the Department Master —
 * who heads a department, its people, target, tasks (backend/api/dept.php) and the reasons that belong to it (the reason master).
 */
export const REASON_KINDS = [['loss', 'Idle loss'], ['perf', 'Performance loss'], ['reject', 'Rejection'], ['rework', 'Rework'], ['stop', 'Planned stop']];
/** every reason of the master in one list: [{ kind, kindName, reason, dept, raw, owner }] (dept '' = no department given) */
export const reasonList = (reasons) => REASON_KINDS.flatMap(([kind, kindName]) => (reasons?.[kind] || []).map((r) => ({ kind, kindName, reason: r.reason, raw: r.dept || '', dept: noDept(r.dept) ? '' : dName(r.dept), owner: r.owner || '' })));
export const EVERY = { once: 'Once', day: 'Every day', week: 'Every week', month: 'Every month' };
/** the state of a task today: off | done (once, done) | late | today | next */
export const taskState = (t, today) => (t.off ? 'off' : t.closed ? 'done' : t.due < today ? 'late' : t.due === today ? 'today' : 'next');
const RANK = { late: 0, today: 1, next: 2, done: 3, off: 4 };
export const taskList = (m, today) => (m?.tasks || []).map((t) => ({ ...t, st: taskState(t, today) })).sort((a, b) => RANK[a.st] - RANK[b.st] || a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
export const taskDue = (m, today) => taskList(m, today).filter((t) => t.st === 'late' || t.st === 'today');
/** the master side by side: [{ dept, head, phone, target, team, logins, reasons, noOwner, due }] */
export function masterRows({ names, depts, reasons, users, today }) {
  const R = reasonList(reasons);
  return names.map((dept) => { const m = depts?.[dept] || {}, own = R.filter((r) => r.dept === dept);
    return { dept, head: m.head || '', phone: m.phone || '', target: m.target ?? null, team: (m.team || []).length, hide: !!m.hide, logins: (users || []).filter((u) => u.role === 'management' && u.dept && dName(u.dept) === dept), reasons: own.length, noOwner: own.filter((r) => !r.owner).length, due: taskDue(m, today).length }; });
}

let S = { depts: {}, ready: false, err: '' }; const F = new Set(); const put = (x) => { S = { ...S, ...x }; F.forEach((f) => f()); }; let going = null;
export const loadDepts = () => { if (!going) going = api.deptMaster().then((j) => put({ depts: j?.depts || {}, ready: true, err: '' })).catch((e) => put({ ready: true, err: e.message })).finally(() => { going = null; }); return going; };
export const postDept = async (body) => { const j = await api.deptPost(body); put({ depts: j?.depts || {} }); return j; };
export function useDeptMaster(on = true) { const s = useSyncExternalStore((f) => { F.add(f); return () => F.delete(f); }, () => S); useEffect(() => { if (on) loadDepts(); }, [on]); return s; }
