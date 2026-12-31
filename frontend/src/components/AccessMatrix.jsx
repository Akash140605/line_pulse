import DateField from './DateField';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, Grid3x3, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { accessOf } from './AccessPanel';
import { kindOf, areaOf, KIND } from './ActivityLog';
import { menuOrder, PAGES } from './Sidebar';
import { REPORTS } from '../utils/reportDefs';

/**
 * Setup → Access matrix (24-12-2026, admin; plant: "ek matrix do kisko kitna access hai or kon kya kya dekh skta hai kitna or
 * kya kya kiya hai usne"). Every login side by side:
 *   1. who it is — role, lines, fills entries or not, RCA department, on / off, last login
 *   2. the matrix — every page × every login: Fill / See / nothing, with how many times the login opened the page in the period
 *   3. what each did in the period — logins, pages opened, changes, downloads, refused; a click shows the details
 * Access as the app builds each menu (AccessPanel.accessOf); activity from the activity log (api/activity.php). Excel of all.
 */
const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
const inp = 'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-fs-13 font-semibold text-slate-900';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold';
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
const dmyt = (s) => (s ? `${dmy(s)} ${String(s).slice(11, 16)}` : '—');
const nf = (n) => Number(n || 0).toLocaleString('en-IN');
const ROLE_ORDER = { admin: 0, management: 1, tv: 2 };
const SHORT = { admin: 'Admin', management: 'Management', tv: 'TV' };
/** the level of a page for a login: fill (can enter / change), see, or none */
const level = (can) => (!can ? '' : /^(Fill|Write|Yes)/i.test(can) || can === 'Fill / change' ? 'fill' : 'see');
// pages where a login enters or changes data beyond the entry pages (the admin: plans, masters, setups; anyone: Manpower entry)
const ADMIN_FILL = new Set(['budget', 'bdentry', 'bdrules', 'bdmodel', 'asmplan', 'master', 'linetargets', 'kpientry', 'kpisetup', 'escsetup', 'trsetup', 'livemaster', 'mntsap', 'fpaaudit', 'capaverify', 'adminnotes', 'mesroad', 'maint', 'mntsys', 'tunnel', 'ipmap', 'versions']);
const ANY_FILL = new Set(['bdentry']);

export default function AccessMatrix({ ui, onActivity = null }) {
  const today = serverToday();
  const PERIODS = useMemo(() => [['today', 'Today', today, today], ['7', 'Last 7 days', addDays(today, -6), today], ['month', 'This month', `${today.slice(0, 8)}01`, today],
    ['30', 'Last 30 days', addDays(today, -29), today]], [today]);
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [users, setUsers] = useState(null);
  const [act, setAct] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);
  const [role, setRole] = useState('all');
  const [offToo, setOffToo] = useState(false);
  const [q, setQ] = useState('');
  const [onlyUsed, setOnlyUsed] = useState(false);
  const [open, setOpen] = useState(null);   // a login's details
  const [pick, setPick] = useState(() => new Set());   // 24-12-2026: logins ticked for the access Excel

  useEffect(() => { api.users().then((j) => setUsers(j.users || [])).catch((x) => setErr(`Logins not read: ${x.message}`)); }, [n]);
  useEffect(() => {
    let live = true;
    if (!from || !to || from > to) return undefined;
    setBusy(true);
    api.activity({ from, to, limit: 5000 }).then((j) => { if (live) setAct(j); }).catch((x) => { if (live) setErr(`Activity not read: ${x.message}`); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [from, to, n]);

  // ---- access of every login (as its menu is built)
  const all = useMemo(() => (users || []).map((u) => { const a = accessOf(u, ui);
    const pages = a.pages.map((p) => ((u.role === 'admin' && ADMIN_FILL.has(p.id)) || (u.role === 'management' && ANY_FILL.has(p.id)) ? { ...p, can: 'Fill / change' } : p));
    return { ...a, pages, roleId: u.role, lastLogin: u.lastLogin }; })
    .sort((a, b) => (ROLE_ORDER[a.roleId] ?? 9) - (ROLE_ORDER[b.roleId] ?? 9) || (b.active - a.active) || a.user.localeCompare(b.user)), [users, ui]);
  // ---- what each login did in the period
  const did = useMemo(() => {
    const m = {};
    const S = (id) => (m[id] = m[id] || { logins: 0, fails: 0, views: 0, changes: 0, refused: 0, downloads: 0, errors: 0, pages: {}, areas: {}, files: [], recent: [], lastSeen: null, ips: new Set() });
    for (const s of act?.users || []) { const o = S(s.user); o.logins = s.logins; o.fails = s.fails; o.views = s.views; o.changes = s.changes; o.refused = s.refused; o.lastSeen = s.lastSeen; (s.ips || []).forEach((ip) => o.ips.add(ip)); }
    for (const e of act?.events || []) {
      if (!e.user) continue;
      const o = S(e.user); const k = kindOf(e);
      if (k === 'view' && e.page) o.pages[e.page] = (o.pages[e.page] || 0) + 1;
      if (k === 'change') { const a = areaOf(e) || 'Other'; o.areas[a] = (o.areas[a] || 0) + 1; }
      if (k === 'download') { o.downloads += 1; if (o.files.length < 30) o.files.push(e); }
      if (k === 'error') o.errors += 1;
      if (['change', 'refused', 'failed', 'download'].includes(k) && o.recent.length < 40) o.recent.push(e);
    }
    return m;
  }, [act]);
  const D = (id) => did[id] || { logins: 0, fails: 0, views: 0, changes: 0, refused: 0, downloads: 0, errors: 0, pages: {}, areas: {}, files: [], recent: [], lastSeen: null, ips: new Set() };

  const ql = q.trim().toLowerCase();
  const cols0 = all.filter((a) => (offToo || a.active) && (role === 'all' || a.roleId === role) && (!ql || `${a.user} ${a.name}`.toLowerCase().includes(ql)));
  const cols = cols0;   // the table of logins: every login shown (ticks choose the matrix and the Excel)
  // 24-12-2026 (plant: "jisko select kren uska hi export ho"): ticked logins → the matrix and both Excel files show only them
  const mcols = pick.size ? cols.filter((a) => pick.has(a.user)) : cols;
  // ---- the pages: every page some login shown can open, in the admin's menu order
  // 24-12-2026 (plant: "tab me jo name likha hai usi name se usi sequence me"): the pages as the side menu shows them — folder by
  // folder, the menu's names (short inside their folder) — so the screen and the Excel read like the menu
  const rows = useMemo(() => {
    const seen = new Map();
    for (const a of all) for (const p of a.pages) if (!seen.has(p.id)) seen.set(p.id, p.label);
    const order = [...(ui?.admin?.pages || []).map((p) => p.id), ...PAGES.map((p) => p.id)];
    const list = [...seen.entries()].map(([id, label]) => ({ id, label })).sort((x, y) => { const i = order.indexOf(x.id), j = order.indexOf(y.id); return (i < 0 ? 9e3 : i) - (j < 0 ? 9e3 : j); });
    return menuOrder(list, ui?.folders).map((p) => ({ id: p.id, label: p.side, full: p.label, folder: p.folder }));
  }, [all, ui]);
  const cell = (a, id) => { const p = a.pages.find((x) => x.id === id); return { lv: level(p?.can), can: p?.can || '', opens: D(a.user).pages[id] || 0 }; };
  const rowsShown = rows.filter((r) => mcols.some((a) => cell(a, r.id).lv) && (!onlyUsed || mcols.some((a) => cell(a, r.id).opens > 0)));
  // the reports (Reports page): every report some login shown can download
  const reps = useMemo(() => { const u = new Set(all.flatMap((a) => a.reports)); const ord = REPORTS.map((r) => r.name); return [...u].sort((x, y) => ord.indexOf(x) - ord.indexOf(y)); }, [all]);   // the Reports page order
  const repsShown = reps.filter((r) => mcols.some((a) => a.reports.includes(r)));

  const excel = () => {
    const h = (l) => l.map((v) => ({ v, s: 'head' })); const t = (v) => ({ v: v ?? '', s: 'text' }); const i = (v) => ({ v: v ?? 0, s: 'int' }); const w = (v) => ({ v: v ?? '', s: 'wrap' });
    const cols = mcols;
    const sub = `Dixon MES · activity ${dmy(from)} to ${dmy(to)} · ${cols.length} logins`;
    const s1 = [[{ v: 'Access matrix — who can do what, and what each did', s: 'title' }], [{ v: sub, s: 'subtitle' }], [],
      h(['User ID', 'Name', 'Role', 'Active', 'Lines', 'Fills entries', 'RCA department', 'Pages it can open', 'Pages it can fill', 'Reports', 'Last login', 'Logins', 'Pages opened', 'Changes', 'Downloads', 'Refused', 'Failed logins', 'Last seen', 'Most opened pages', 'What it changed']),
      ...cols.map((a) => { const d = D(a.user); const top = Object.entries(d.pages).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([id, c]) => `${rows.find((r) => r.id === id)?.label || id} (${c})`).join(', ');
        const ar = Object.entries(d.areas).sort((x, y) => y[1] - x[1]).map(([k, c]) => `${k} (${c})`).join(', ');
        return [t(a.user), t(a.name), t(SHORT[a.roleId] || a.role), t(a.active ? 'Yes' : 'Off'), t(a.lines), t(a.fill), t(a.dept), i(a.pages.length), i(a.pages.filter((p) => level(p.can) === 'fill').length), i(a.reports.length), t(dmyt(a.lastLogin)), i(d.logins), i(d.views), i(d.changes), i(d.downloads), i(d.refused), i(d.fails), t(dmyt(d.lastSeen)), w(top), w(ar)]; })];
    const s2 = [[{ v: 'Page × login (F = fill / change · S = see · number = times opened in the period)', s: 'title' }], [{ v: sub, s: 'subtitle' }], [],
      h(['Page', ...cols.map((a) => `${a.name} (${a.user})`)]),
      ...rowsShown.map((r) => [t(r.label), ...cols.map((a) => { const c = cell(a, r.id); return t(c.lv ? `${c.lv === 'fill' ? 'F' : 'S'}${c.opens ? ` · ${c.opens}` : ''}` : ''); })]),
      ...(repsShown.length ? [[], [{ v: `REPORTS (${repsShown.length}) — ✓ = can download`, s: 'head' }], ...repsShown.map((r) => [t(r), ...cols.map((a) => t(a.reports.includes(r) ? '✓' : ''))])] : [])];
    downloadXlsx(buildXlsx([
      { name: 'By login', rows: s1, cols: [14, 22, 12, 7, 18, 16, 14, 9, 9, 8, 17, 8, 9, 9, 9, 8, 8, 17, 50, 50].map((x) => ({ width: x })), freezeRow: 4, headerRow: 4, merges: ['A1:T1', 'A2:T2'] },
      { name: 'Matrix', rows: s2, cols: [30, ...cols.map(() => ({}))].map((x, k) => ({ width: k ? 14 : 30 })), freezeRow: 4, headerRow: 4 },
    ]), `Access matrix ${from} to ${to}.xlsx`);
  };

  // 24-12-2026 (plant: "name, kon se page ka or kitne report ka access … excel me export … checkbox ke sath jisski mai chahu"):
  // the ticked logins (none ticked = all shown): name, role, lines, pages it can open (fill / see), reports it can download
  const exportAccess = () => {
    const list = cols.filter((a) => !pick.size || pick.has(a.user));
    const h = (l) => l.map((v) => ({ v, s: 'head' })); const t = (v) => ({ v: v ?? '', s: 'text' }); const i = (v) => ({ v: v ?? 0, s: 'int' }); const w = (v) => ({ v: v ?? '', s: 'wrap' });
    const sub = `Dixon MES · ${list.length} login${list.length === 1 ? '' : 's'} · ${dmy(today)}`;
    const s1 = [[{ v: 'Access of logins — pages and reports', s: 'title' }], [{ v: sub, s: 'subtitle' }], [],
      h(['#', 'Name', 'User ID', 'Role', 'Active', 'Lines', 'Fills entries', 'RCA department', 'Pages (total)', 'Pages it can fill', 'Pages it can fill — names', 'Pages see only — names', 'Reports (total)', 'Report names', 'Last login']),
      ...list.map((a, k) => { const ord = (p) => { const i = rows.findIndex((r) => r.id === p.id); return i < 0 ? 9e3 : i; }; const nm = (p) => rows.find((r) => r.id === p.id)?.label || p.label;
        const ps = [...a.pages].sort((x, y) => ord(x) - ord(y)).map((p) => ({ ...p, label: nm(p) }));
        const f = ps.filter((p) => level(p.can) === 'fill'); const sOnly = ps.filter((p) => level(p.can) !== 'fill');
        return [i(k + 1), t(a.name), t(a.user), t(SHORT[a.roleId] || a.role), t(a.active ? 'Yes' : 'Off'), t(a.lines), t(a.fill), t(a.dept), i(a.pages.length), i(f.length), w(f.map((p) => p.label).join(', ')), w(sOnly.map((p) => p.label).join(', ')), i(a.reports.length), w(a.reports.join(', ')), t(dmyt(a.lastLogin))]; })];
    const s2 = [[{ v: 'Page-wise list (one row per login and page, in the side-menu order)', s: 'title' }], [{ v: sub, s: 'subtitle' }], [], h(['Name', 'User ID', 'Role', 'Folder', 'Page', 'Access']),
      ...list.flatMap((a) => rows.filter((r) => a.pages.some((p) => p.id === r.id)).map((r) => { const p = a.pages.find((x) => x.id === r.id);
        return [t(a.name), t(a.user), t(SHORT[a.roleId] || a.role), t(r.folder), t(r.label), level(p.can) === 'fill' ? { v: '✏ Fill', s: 'accFill' } : { v: '👁 See', s: 'accSee' }]; }))];
    const s3 = [[{ v: 'Report-wise list (one row per login and report)', s: 'title' }], [{ v: sub, s: 'subtitle' }], [], h(['Name', 'User ID', 'Role', 'Report']),
      ...list.flatMap((a) => a.reports.map((r) => [t(a.name), t(a.user), t(SHORT[a.roleId] || a.role), t(r)]))];
    downloadXlsx(buildXlsx([
      { name: 'Access', rows: s1, cols: [5, 22, 14, 12, 7, 18, 16, 14, 9, 9, 45, 60, 9, 60, 17].map((x) => ({ width: x })), freezeRow: 4, headerRow: 4, merges: ['A1:O1', 'A2:O2'], autoFilter: list.length ? `A4:O${4 + list.length}` : null },
      { name: 'Pages', rows: s2, cols: [22, 14, 12, 16, 34, 14].map((x) => ({ width: x })), freezeRow: 4, headerRow: 4 },
      { name: 'Reports', rows: s3, cols: [22, 14, 12, 40].map((x) => ({ width: x })), freezeRow: 4, headerRow: 4 },
    ]), `Login access ${dmy(today)}${pick.size ? ` (${list.length} logins)` : ''}.xlsx`);
  };
  // 24-12-2026 (plant: "isko export ka option do … number na aaye"): the matrix as shown — pages then reports × the logins
  const exportMatrix = () => {
    const h = (l) => l.map((v) => ({ v, s: 'head' })); const t = (v) => ({ v: v ?? '', s: 'text' });
    const sub = `Dixon MES · ${mcols.length} login${mcols.length === 1 ? '' : 's'}${pick.size ? ' (ticked)' : ''} · ${dmy(today)} · ✏ Fill = can enter / change · 👁 See = only see · ✓ = can download the report`;
    const F = { v: '✏ Fill', s: 'accFill' }, SE = { v: '👁 See', s: 'accSee' }, TK = { v: '✓', s: 'accTick' }, C = (v) => ({ v: v ?? '', s: 'center' });
    const rowsX = [[{ v: 'Access matrix — page × login', s: 'title' }], [{ v: sub, s: 'subtitle' }], [],
      h(['Page', ...mcols.map((a) => `${a.name} (${a.user})`), 'Logins']),
      [{ v: 'Role', s: 'textBold' }, ...mcols.map((a) => C(SHORT[a.roleId] || a.role)), C('')],
      [{ v: 'Lines', s: 'textBold' }, ...mcols.map((a) => C(a.lines)), C('')],
      ...rowsShown.flatMap((r, k) => [...(k === 0 || rowsShown[k - 1].folder !== r.folder ? [[{ v: r.folder.toUpperCase(), s: 'totalLabel' }, ...mcols.map(() => ({ v: '', s: 'totalLabel' })), { v: '', s: 'totalLabel' }]] : []),
        [t(`   ${r.label}`), ...mcols.map((a) => { const c = cell(a, r.id); return c.lv === 'fill' ? F : c.lv ? SE : C(''); }), C(String(mcols.filter((a) => cell(a, r.id).lv).length))]]),
      ...(repsShown.length ? [[], h([`Reports (${repsShown.length})`, ...mcols.map((a) => a.name), 'Logins']),
        ...repsShown.map((r) => [t(r), ...mcols.map((a) => (a.reports.includes(r) ? TK : C(''))), C(String(mcols.filter((a) => a.reports.includes(r)).length))])] : [])];
    const last = mcols.length + 2; const colL = (n) => { let x = ''; while (n > 0) { const m = (n - 1) % 26; x = String.fromCharCode(65 + m) + x; n = Math.floor((n - 1) / 26); } return x; };
    downloadXlsx(buildXlsx([{ name: 'Matrix', rows: rowsX, cols: [{ width: 34 }, ...mcols.map(() => ({ width: 16 })), { width: 8 }], freezeRow: 4, headerRow: 4, merges: [`A1:${colL(last)}1`, `A2:${colL(last)}2`] }]),
      `Access matrix ${dmy(today)}${pick.size ? ` (${mcols.length} logins)` : ''}.xlsx`);
  };
  const allPicked = cols.length > 0 && cols.every((a) => pick.has(a.user));
  const period = PERIODS.find(([, , f, tt]) => f === from && tt === to)?.[0] || '';
  const Badge = ({ c }) => (!c.lv ? <span className="text-slate-300">·</span>
    : <span className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-0.5 text-fs-11 font-extrabold ${c.lv === 'fill' ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-50 text-sky-800'}`} style={{ minWidth: 34 }} title={c.can}>
      {c.lv === 'fill' ? <Pencil size={10} /> : <Eye size={10} />}</span>);

  const o = open && all.find((a) => a.user === open); const od = open ? D(open) : null;
  return (
    <div className="flex flex-col gap-3" data-testid="accessmatrix">
      <section className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-auto"><h2 className="flex items-center gap-2 text-fs-18 font-extrabold" style={{ color: '#1F3864' }}><Grid3x3 size={20} /> Access matrix</h2>
          <div className="text-fs-12 text-slate-500">Who can open and fill which page, and what each login did in the period (from the activity log).</div></div>
        <div className="flex flex-wrap gap-1">{PERIODS.map(([k, l, f, tt]) => <button key={k} type="button" onClick={() => { setFrom(f); setTo(tt); }} aria-pressed={period === k} className={`${btn} h-8 ${period === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>)}</div>
        <label className="text-fs-11 font-bold uppercase text-slate-500">From<DateField value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={`${inp} block`} /></label>
        <label className="text-fs-11 font-bold uppercase text-slate-500">To<DateField value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className={`${inp} block`} /></label>
        <button type="button" onClick={() => setN((x) => x + 1)} className={`${btn} border-slate-300 bg-white text-slate-700`} title="Read again"><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /></button>
        <button type="button" onClick={excel} disabled={!mcols.length} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800 disabled:opacity-50`} data-testid="am-excel" data-lp-xl="keep"><Download size={14} /> Excel</button>
      </section>
      {err && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
      {act?.truncated && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-12 text-amber-900">The period has more than 5000 events: login / change totals are complete, the page-open counts cover the newest 5000 — choose fewer days for exact counts.</div>}

      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <span className="relative"><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search login…" className={`${inp} pl-7`} data-testid="am-search" /></span>
        <select value={role} onChange={(e) => setRole(e.target.value)} className={inp} aria-label="Role"><option value="all">All roles</option><option value="admin">Admin</option><option value="management">Management</option><option value="tv">TV</option></select>
        <label className="flex items-center gap-1 text-fs-12 font-semibold text-slate-600"><input type="checkbox" checked={offToo} onChange={(e) => setOffToo(e.target.checked)} /> show switched-off logins</label>
        <label className="flex items-center gap-1 text-fs-12 font-semibold text-slate-600"><input type="checkbox" checked={onlyUsed} onChange={(e) => setOnlyUsed(e.target.checked)} /> only pages opened in the period</label>
        <span className="ml-auto flex items-center gap-2 text-fs-12 text-slate-600"><span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800"><Pencil size={10} /> Fill / change</span><span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 font-bold text-sky-800"><Eye size={10} /> See only</span></span>
      </section>

      {/* what each login did */}
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="text-fs-15 font-extrabold" style={{ color: '#1F3864' }}>Kisne kya kiya · {dmy(from)} – {dmy(to)}</h3>
          <span className="ml-auto text-fs-12 text-slate-600">{pick.size ? `${pick.size} ticked` : 'tick logins (none ticked = all shown)'}</span>
          <button type="button" onClick={exportAccess} disabled={!cols.length} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="am-export-access" data-lp-xl="keep"><Download size={14} /> Access Excel · name, pages, reports</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-fs-13" style={{ minWidth: 1100 }} data-testid="am-who">
            <thead><tr className="bg-slate-100 text-left text-fs-12"><th className="border-b-2 border-slate-300 px-2 py-2"><input type="checkbox" checked={allPicked} onChange={() => setPick(allPicked ? new Set() : new Set(cols.map((a) => a.user)))} aria-label="Tick all" /></th>{['Login', 'Role', 'Lines', 'Fills', 'Pages', 'Can fill', 'Reports', 'Logins', 'Opened', 'Changes', 'Downloads', 'Refused', 'Last seen', 'Most opened', ''].map((x) => <th key={x} className="border-b-2 border-slate-300 px-2 py-2 font-extrabold whitespace-nowrap">{x}</th>)}</tr></thead>
            <tbody>
              {cols.map((a) => { const d = D(a.user); const top = Object.entries(d.pages).sort((x, y) => y[1] - x[1]).slice(0, 3);
                return (
                  <tr key={a.user} className={`border-b border-slate-100 ${a.active ? '' : 'opacity-50'} ${pick.has(a.user) ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={pick.has(a.user)} onChange={() => setPick((x) => { const nx = new Set(x); if (nx.has(a.user)) nx.delete(a.user); else nx.add(a.user); return nx; })} aria-label={`Tick ${a.user}`} data-testid="am-pick" /></td>
                    <td className="px-2 py-1.5"><b>{a.name}</b> <span className="font-mono text-fs-11 text-slate-500">{a.user}</span>{!a.active && <span className="ml-1 rounded bg-red-100 px-1 text-fs-11 font-bold text-red-700">OFF</span>}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{SHORT[a.roleId] || a.role}</td>
                    <td className="px-2 py-1.5 text-fs-12">{a.lines}</td>
                    <td className="px-2 py-1.5 text-fs-12">{a.fill}{a.dept !== '—' ? ` · RCA ${a.dept}` : ''}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{a.pages.length}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-emerald-700">{a.pages.filter((p) => level(p.can) === 'fill').length}</td>
                    <td className="px-2 py-1.5 text-right font-mono" title={a.reports.join(', ')}>{a.reports.length}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{nf(d.logins)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{nf(d.views)}</td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold text-blue-700">{nf(d.changes)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-violet-700">{nf(d.downloads)}</td>
                    <td className={`px-2 py-1.5 text-right font-mono ${d.refused ? 'font-bold text-amber-700' : ''}`}>{nf(d.refused)}</td>
                    <td className="px-2 py-1.5 font-mono text-fs-12 whitespace-nowrap">{dmyt(d.lastSeen || a.lastLogin)}</td>
                    <td className="px-2 py-1.5 text-fs-12 text-slate-600">{top.map(([id, c]) => `${rows.find((r) => r.id === id)?.label || id} (${c})`).join(', ') || '—'}</td>
                    <td className="px-2 py-1.5"><button type="button" onClick={() => setOpen(a.user)} className="rounded-md border border-slate-300 px-2 py-0.5 text-fs-12 font-bold text-slate-700 hover:bg-white" data-testid="am-detail">Details</button></td>
                  </tr>);
              })}
              {!cols.length && <tr><td colSpan={16} className="px-2 py-6 text-center text-slate-500">{users ? 'No login matches.' : 'Reading the logins…'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* the matrix */}
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="text-fs-15 font-extrabold" style={{ color: '#1F3864' }}>Page × login · {rowsShown.length} pages · {repsShown.length} reports · {mcols.length} logins{pick.size ? ' (ticked)' : ''}</h3>
          <button type="button" onClick={exportMatrix} disabled={!mcols.length} className={`${btn} ml-auto border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="am-export-matrix" data-lp-xl="keep"><Download size={14} /> Export matrix</button>
        </div>
        <div className="overflow-auto" style={{ maxHeight: '70vh' }}>
          <table className="border-collapse text-fs-12" data-testid="am-matrix">
            <thead><tr>
              <th className="sticky left-0 top-0 z-20 border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left font-extrabold" style={{ minWidth: 220 }}>Page</th>
              {mcols.map((a) => <th key={a.user} className="sticky top-0 z-10 border-b-2 border-slate-300 bg-slate-100 px-1 py-1.5 text-center align-bottom" style={{ minWidth: 76 }}>
                <button type="button" onClick={() => setOpen(a.user)} className="block w-full text-center hover:underline" title={`${a.name} · ${a.role} · ${a.lines}`}>
                  <span className="block truncate font-extrabold" style={{ maxWidth: 96, margin: '0 auto' }}>{a.name}</span><span className="block font-semibold text-slate-500" style={{ fontSize: 10 }}>{SHORT[a.roleId]}</span></button></th>)}
              <th className="sticky top-0 z-10 border-b-2 border-slate-300 bg-slate-100 px-2 text-center font-extrabold">Who</th>
            </tr></thead>
            <tbody>
              {rowsShown.map((r, k) => { const nWho = mcols.filter((a) => cell(a, r.id).lv).length;
                const head = k === 0 || rowsShown[k - 1].folder !== r.folder;
                return (
                  <React.Fragment key={r.id}>
                  {head && <tr><td className="sticky left-0 z-10 px-2 py-1.5 text-fs-12 font-extrabold uppercase tracking-wide text-[#1F3864]" style={{ background: '#E8EEF7' }}>{r.folder}</td><td colSpan={mcols.length + 1} style={{ background: '#E8EEF7' }} /></tr>}
                  <tr className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white px-2 py-1 pl-4 font-semibold" title={r.full}>{r.label}</td>
                    {mcols.map((a) => <td key={a.user} className="px-1 py-1 text-center"><Badge c={cell(a, r.id)} /></td>)}
                    <td className="px-2 py-1 text-center font-mono text-slate-500">{nWho}</td>
                  </tr>
                  </React.Fragment>);
              })}
              {repsShown.length > 0 && <tr><td className="sticky left-0 z-10 px-2 py-2 font-extrabold text-white" style={{ background: '#1F3864' }}>Reports ({repsShown.length})</td><td colSpan={mcols.length + 1} style={{ background: '#1F3864' }} /></tr>}
              {repsShown.map((r) => (
                <tr key={`r${r}`} className="border-b border-slate-100 hover:bg-slate-50" data-testid="am-reprow">
                  <td className="sticky left-0 z-10 bg-white px-2 py-1 font-semibold">{r}</td>
                  {mcols.map((a) => <td key={a.user} className="px-1 py-1 text-center">{a.reports.includes(r) ? <span className="inline-flex items-center justify-center rounded-md bg-violet-100 px-1.5 py-0.5 text-fs-11 font-extrabold text-violet-800" style={{ minWidth: 40 }} title="Can download">✓</span> : <span className="text-slate-300">·</span>}</td>)}
                  <td className="px-2 py-1 text-center font-mono text-slate-500">{mcols.filter((a) => a.reports.includes(r)).length}</td>
                </tr>))}
            </tbody>
          </table>
        </div>
        <div className="mt-2 text-fs-11 text-slate-500">Admin = every page of the admin menu · Management logins = their own page list, else Setup → Management view · entry pages are "Fill" only for logins allowed to fill (Users & logins) · TV = only the live animation.</div>
      </section>

      {o && od && (
        <div className="fixed inset-0 z-50 flex justify-end" style={{ background: 'rgba(15,23,42,.35)' }} onClick={() => setOpen(null)} role="dialog" aria-label={`${o.name} details`}>
          <div className="h-full w-full overflow-y-auto bg-white p-4 shadow-2xl" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} data-testid="am-drawer">
            <div className="mb-2 flex items-start gap-2">
              <div><div className="text-fs-18 font-extrabold" style={{ color: '#1F3864' }}>{o.name} <span className="font-mono text-fs-13 text-slate-500">{o.user}</span></div>
                <div className="text-fs-12 text-slate-600">{o.role} · {o.lines} · fills: {o.fill}{o.dept !== '—' ? ` · RCA ${o.dept}` : ''} · {o.active ? 'active' : 'switched off'}</div></div>
              <button type="button" onClick={() => setOpen(null)} className="ml-auto grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" aria-label="Close"><X size={16} /></button>
            </div>
            <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {[['Logins', od.logins], ['Opened', od.views], ['Changes', od.changes], ['Downloads', od.downloads], ['Refused', od.refused], ['Failed login', od.fails]].map(([l, v]) => (
                <div key={l} className="rounded-lg border border-slate-200 px-2 py-1"><div className="text-fs-11 font-bold text-slate-500">{l}</div><div className="font-mono text-fs-18 font-extrabold">{nf(v)}</div></div>))}
            </div>
            <div className="mb-1 text-fs-13 font-extrabold text-slate-700">Pages it can open ({o.pages.length})</div>
            <div className="mb-3 flex flex-wrap gap-1">{o.pages.map((p) => { const c = cell(o, p.id); return <span key={p.id} className={`rounded px-1.5 py-0.5 text-fs-11 font-bold ${c.lv === 'fill' ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-50 text-sky-800'}`} title={p.can}>{p.label}{c.opens ? ` · ${c.opens}` : ''}</span>; })}</div>
            <div className="mb-1 text-fs-13 font-extrabold text-slate-700">What it changed</div>
            <div className="mb-3 text-fs-12">{Object.keys(od.areas).length ? Object.entries(od.areas).sort((x, y) => y[1] - x[1]).map(([k, c]) => <span key={k} className="mr-1 mb-1 inline-block rounded bg-blue-50 px-1.5 py-0.5 font-bold text-blue-800">{k} · {c}</span>) : <span className="text-slate-500">Nothing changed in the period.</span>}</div>
            <div className="mb-1 text-fs-13 font-extrabold text-slate-700">Latest changes / downloads</div>
            <div className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200 text-fs-12">
              {od.recent.length ? od.recent.map((e, k) => { const kd = KIND[kindOf(e)]; return (
                <div key={k} className="px-2 py-1"><span className="font-mono text-slate-500">{dmyt(e.time)}</span> · <span className={`rounded px-1 font-bold ring-1 ${kd?.cls || ''}`}>{kd?.label || e.ev}</span> {areaOf(e)}
                  {(e.what || []).length > 0 && <div className="text-slate-600">{(e.what || []).slice(0, 3).join(' · ')}</div>}</div>); }) : <div className="px-2 py-2 text-slate-500">None in the period.</div>}
            </div>
            <div className="text-fs-12 text-slate-500">PCs: {[...od.ips].join(', ') || '—'}</div>
            {onActivity && <button type="button" onClick={() => onActivity(o.user)} className={`${btn} mt-3 border-[#1F3864] bg-[#1F3864] text-white`}>Open full activity log of {o.user}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
