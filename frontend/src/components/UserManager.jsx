import React, { useEffect, useMemo, useState } from 'react';
import MesDrawer from './MesDrawer';
import { UserPlus, Search, ShieldCheck, ShieldAlert, KeyRound, Pencil, Trash2, Tv, User, Users, Building2, UserRound, History, Power, Briefcase, MoreVertical, ChevronDown, ChevronRight, Copy, Save, LayoutList, CheckSquare } from 'lucide-react';
import { api } from '../api';
import { useAuth, linesText, PRESETS, LinePick, OleEditBox, PasswordForm } from './AuthGate';
import { MGMT_CATALOG, RETIRED_PAGES, FOLDER_DEFAULT, MNT_SUBS } from '../utils/uiSettings';
import { fmtDateTime } from '../theme';
import { idClash } from '../utils/loginId';
import { matrixRoles } from '../utils/escalation';
import { dFull, dName, deptMenu } from '../utils/deptDash';
import { useDeptMaster } from '../utils/deptMaster';
import { KPI_ONLY_PAGES, KPI_ONLY_FLAG } from '../utils/kpiCatalog';

/**
 * Setup → Users & logins (admin): every login in one table.
 *   Kinds: Admin (everything) · View (management / line logins, limited to lines, may fill OLE entries,
 *   may write the RCA of one department, may have its own page list) · TV (only the live line screen).
 *   Add / edit / password / switch off / remove; server protection on / off.
 */
// 31-12-2026 (plant: "AGM, DM, AM, Engineer hai — position kahan bharegi; yeh Supervisor hat jaye"): a login wears its position, not a made-up kind
const KIND = (u) => (u.role === 'admin' ? 'admin' : u.role === 'tv' ? 'tv' : 'login');
const KIND_CLS = { admin: 'bg-dixon-navy text-white', login: 'bg-blue-100 text-blue-900', tv: 'bg-sky-100 text-sky-900' };
const NO_POS = '-', POSITIONS = ['GM', 'AGM', 'DM', 'Manager', 'AM', 'Sr. Engineer', 'Engineer', 'Technician', 'Operator'];
const posAt = (p) => { const i = POSITIONS.findIndex((x) => x.toLowerCase() === p.toLowerCase()); return i < 0 ? 99 : i; };
/** the filter buttons: admin, every position that a login has (the highest first), without a position, TV, switched off */
const FILTERS = (users) => { const m = new Map(); for (const u of users || []) { const p = KIND(u) === 'login' ? (u.position || '').trim() : ''; if (p && !m.has(p.toLowerCase())) m.set(p.toLowerCase(), p); }
  return [['all', 'All'], ['admin', 'Admin'], ...[...m].map(([k, p]) => [`p:${k}`, p]).sort((a, b) => posAt(a[1]) - posAt(b[1]) || a[1].localeCompare(b[1])), [NO_POS, 'No position'], ['tv', 'TV'], ['off', 'Switched off']]; };
const inF = (u, k) => (k === 'all' ? true : k === 'off' ? u.active === false : k.startsWith('p:') ? KIND(u) === 'login' && (u.position || '').trim().toLowerCase() === k.slice(2) : k === NO_POS ? KIND(u) === 'login' && !(u.position || '').trim() : KIND(u) === k);
const inp = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-fs-14 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100';
const btn = 'inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50';
const NAVY = '#1F3864';
const ico = 'inline-grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50';   // 27-11-2026: icon buttons (name on hover)

/** the menu folder of every page, in the menu's order */
const FOLDERS = (() => {
  const all = MGMT_CATALOG.filter((p) => !RETIRED_PAGES.has(p.id) && !MNT_SUBS.has(p.id)), used = new Set();   // 28-12-2026: one tick “Maintenance” = its pages
  const g = FOLDER_DEFAULT.map((f) => ({ name: f.name, pages: f.ids.map((id) => all.find((p) => p.id === id)).filter((p) => p && !used.has(p.id) && used.add(p.id)) })).filter((x) => x.pages.length);
  const rest = all.filter((p) => !used.has(p.id)); return rest.length ? [...g, { name: 'Other', pages: rest }] : g;
})();
const nPages = FOLDERS.reduce((a, g) => a + g.pages.length, 0);
/** what a login opens, in short: the folders with how many of their pages */
function Access({ u }) {
  if (u.role === 'admin') return <b className="text-fs-13 text-slate-700">Everything</b>;
  if (u.role === 'tv') return <span className="text-fs-13 text-slate-600">Live line screen only</span>;
  const extra = (u.rights || []).map((r) => (r === 'mpstation' ? 'Man / Station' : r === 'peday' ? 'Day by day' : '')).filter(Boolean); const ids = u.pages || [];
  const by = ids.includes(KPI_ONLY_FLAG) ? [] : FOLDERS.map((g) => ({ ...g, on: g.pages.filter((p) => ids.includes(p.id)) })).filter((g) => g.on.length);
  return (
    <div className="min-w-0"><b className="text-fs-13 text-slate-800">{!ids.length ? 'Pages of the Management view' : ids.includes(KPI_ONLY_FLAG) ? 'KPI only — full screen' : `${by.reduce((a, g) => a + g.on.length, 0)} pages`}</b>
      {(by.length > 0 || extra.length > 0) && <div className="mt-0.5 flex flex-wrap gap-1">{by.map((g) => <span key={g.name} title={g.on.map((p) => p.label).join(', ')} className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-fs-12 font-semibold text-slate-700">{g.name} <b style={{ color: NAVY }}>{g.on.length}</b></span>)}{extra.map((x) => <span key={x} className="whitespace-nowrap rounded px-1.5 py-0.5 text-fs-12 font-bold" style={{ background: '#DCFCE7', color: '#166534' }}>+ {x}</span>)}</div>}</div>);
}

// the MES drawer (components/MesDrawer.jsx): a form opens as the small window in the middle
function Modal({ title, onClose, children, wide = false, footer = null }) {
  return <MesDrawer title={title} icon={UserRound} onClose={onClose} method="center" width={wide ? 60 : 32} canExpand={false} footer={footer} bodyClass="p-4">{children}</MesDrawer>;
}

/** 31-12-2026 (plant: "department dashboard me kaun se department ka access dena hai"): the department of a login, chosen by name */
function DeptPick({ value, onChange, none, testid }) {
  const DM = useDeptMaster(); const cur = value ? dName(value) : '', names = deptMenu([], DM.depts); const L = cur && !names.includes(cur) ? [...names, cur] : names;
  return <select value={cur} onChange={(e) => onChange(e.target.value)} aria-label="Department of the login" data-testid={testid} className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-fs-14 font-bold text-slate-800" style={{ minWidth: 220, maxWidth: '100%' }}><option value="">{none}</option>{L.map((d) => <option key={d} value={d}>{dFull(d)}</option>)}</select>;
}

/** Page tick boxes of a login: none = the pages of Setup → Management view. */
function PagePick({ value, onChange, rights = [], onRights = () => {}, others = [], dept = '', onDept = () => {} }) {
  const [shut, setShut] = useState(() => new Set()); const [only, setOnly] = useState(false);
  // 28-12-2026 (plant: "day by day ka symbol sirf admin ko, koi maange to admin de de — Plant Efficiency ki sub category")
  const dayBox = <label className="flex items-center gap-2 rounded-md py-1 pl-6 pr-2 text-fs-13 font-semibold text-slate-700" style={{ background: rights.includes('peday') ? '#EFF6FF' : undefined }}><input type="checkbox" checked={rights.includes('peday')} onChange={() => onRights(rights.includes('peday') ? rights.filter((r) => r !== 'peday') : [...rights, 'peday'])} aria-label="Plant Efficiency: Day by day" data-testid="right-peday" className="h-4 w-4 accent-blue-700" />↳ {value.length > 0 && !value.includes(KPI_ONLY_FLAG) ? '' : 'Plant Efficiency: '}Day by day (calendar)</label>;
  const own = value.length > 0;
  // 31-12-2026 (plant: "single page hai to sirf wahi khulna chahiye"): with its own page list a login gets the dashboard only with this tick
  const deptOn = value.includes('dept');
  const deptBox = <div className="grid gap-1 rounded-md px-2 py-1.5" style={{ gridColumn: '1 / -1', background: '#EFF6FF' }}><span className="flex flex-wrap items-center gap-2 text-fs-13 font-bold text-slate-700">Which department?<DeptPick value={dept} onChange={onDept} none={own ? 'All departments (see only)' : 'No department'} testid="pg-dept" /></span>
    <span className="text-fs-12 text-slate-600">{dept ? `Opens on ${dFull(dName(dept))} only: its dashboard, CAPA, losses, rejection and rework, and Manage. It writes the RCA of this department only.` : own ? 'Sees every department, changes nothing. Choose one to give only that department.' : 'Choose one to give the login its department dashboard.'}</span></div>;
  const flip = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const flipR = (k) => onRights(rights.includes(k) ? rights.filter((r) => r !== k) : [...rights, k]);
  // 28-12-2026 (plant: "jisko man/station ka access diya hai usi ko show ho"): a login on the Management view gets it with this tick
  const msBox = <label className="flex items-center gap-2 rounded-md py-1 pl-6 pr-2 text-fs-13 font-semibold text-slate-700" style={{ background: rights.includes('mpstation') ? '#EFF6FF' : undefined }}><input type="checkbox" checked={rights.includes('mpstation')} onChange={() => flipR('mpstation')} aria-label="Man / Station" data-testid="right-mpstation" className="h-4 w-4 accent-blue-700" />Man / Station (see and fill)</label>;
  const [q, setQ] = useState('');
  const groups = FOLDERS;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Pages of this login">
        <button type="button" role="radio" aria-checked={!own} onClick={() => onChange([])} className={`h-8 rounded-lg border px-2.5 text-fs-13 font-bold ${!own ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>Same as Management view</button>
        <button type="button" role="radio" aria-checked={own && !value.includes(KPI_ONLY_FLAG)} onClick={() => (!own ? onChange(['dash']) : value.includes(KPI_ONLY_FLAG) && onChange(value.filter((x) => x !== KPI_ONLY_FLAG)))} className={`h-8 rounded-lg border px-2.5 text-fs-13 font-bold ${own && !value.includes(KPI_ONLY_FLAG) ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>Only these pages</button>
        {/* 15-12-2026: KPI only — the KPI page full screen without the side menu, with the pages its KPIs open */}
        <button type="button" role="radio" aria-checked={value.includes(KPI_ONLY_FLAG)} onClick={() => onChange(KPI_ONLY_PAGES)} data-testid="pages-kpionly" className={`h-8 rounded-lg border px-2.5 text-fs-13 font-bold ${value.includes(KPI_ONLY_FLAG) ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>KPI only — full screen</button>
      </div>
      {(!own || value.includes(KPI_ONLY_FLAG)) && <div><span className="text-fs-12 font-bold text-slate-600">Only the logins ticked here have these</span>{!own && msBox}{dayBox}{!own && deptBox}</div>}
      {value.includes(KPI_ONLY_FLAG) && <p className="text-fs-12 text-slate-600">This login opens on the KPI page, full screen, without the side menu. A KPI opens its own page inside the KPI frame. It gets the KPI page, the 7 area pages and the pages its KPIs open, and a Live lines button — nothing to choose.</p>}
      {/* 15-12-2026 (plant: "KPI only karen to page choose karne ka option hi na aaye") */}
      {own && !value.includes(KPI_ONLY_FLAG) && (
        <div className="grid gap-2" role="group" aria-label="Pages">
          {/* 28-11-2026: the pages in their menu folders, with a search and All / None per folder */}
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a page …" aria-label="Search pages" className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 text-fs-13" />
            <label className="flex items-center gap-1.5 text-fs-13 font-semibold text-slate-700"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="h-4 w-4 accent-blue-700" /> Only ticked</label>
            <span className="text-fs-13 font-bold" style={{ color: NAVY }}>{FOLDERS.reduce((a, g) => a + g.pages.filter((p) => value.includes(p.id)).length, 0)} of {nPages}</span>
          </div>
          {others.length > 0 && <label className="flex flex-wrap items-center gap-2 text-fs-13 font-semibold text-slate-700"><Copy size={14} aria-hidden /> Same pages as another login<select value="" onChange={(e) => { const o = others.find((x) => x.user === e.target.value); if (o) { onChange([...o.pages]); onRights([...(o.rights || [])]); } }} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-fs-13" aria-label="Copy the pages of a login" data-testid="pg-copy"><option value="">Choose a login …</option>{others.map((o) => <option key={o.user} value={o.user}>{o.display || o.user} ({o.pages.length} pages)</option>)}</select></label>}
          {groups.map((g) => {
            const list = g.pages.filter((p) => (!q || p.label.toLowerCase().includes(q.toLowerCase())) && (!only || value.includes(p.id)));
            if (!list.length) return null;
            const has = (id) => value.includes(id), on = g.pages.filter((p) => has(p.id)).length;
            return (
              <div key={g.name} className="rounded-lg border border-slate-200" data-testid={`pg-group-${g.name}`}>
                <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1">
                  <button type="button" onClick={() => setShut((x) => { const y = new Set(x); if (y.has(g.name)) y.delete(g.name); else y.add(g.name); return y; })} aria-expanded={!shut.has(g.name)} className="inline-flex items-center gap-1 text-fs-13 font-extrabold text-[#1F3864]">{shut.has(g.name) ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}{g.name}</button>
                  <span className="text-fs-12 font-semibold text-slate-500">{on}/{g.pages.length}</span>
                  <button type="button" onClick={() => onChange([...new Set([...value, ...g.pages.map((p) => p.id)])])} className="ml-auto rounded px-2 py-0.5 text-fs-12 font-bold text-blue-700 hover:bg-blue-50">All</button>
                  <button type="button" onClick={() => onChange(value.filter((id) => !g.pages.some((p) => p.id === id)))} className="rounded px-2 py-0.5 text-fs-12 font-bold text-slate-600 hover:bg-slate-100">None</button>
                </div>
                <div className="grid grid-cols-2 gap-1 p-1.5 sm:grid-cols-3" style={shut.has(g.name) && !q ? { display: 'none' } : undefined}>
                  {list.map((p) => (
                    <React.Fragment key={p.id}><label className={`flex items-center gap-2 rounded-md px-2 py-1 text-fs-13 font-semibold ${has(p.id) ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'}`}>
                      <input type="checkbox" checked={has(p.id)} onChange={() => flip(p.id)} aria-label={`Page ${p.label}`} className="h-4 w-4 accent-blue-700" />{p.label}
                    </label>{p.id === 'oleview' && value.includes('oleview') && dayBox}{p.id === 'dept' && deptOn && deptBox}</React.Fragment>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** New or changed view / department login. */
function LoginEditor({ u, taken, all = [], others = [], onClose, onSaved, tab0 = 'who' }) {
  const isNew = !u; const [tab, setTab] = useState(tab0);
  const [f, setF] = useState(() => ({
    user: u?.user || '', display: u?.display || '', lines: (u?.lines || []).map(String), oleEdit: !!u?.oleEdit, dept: u?.dept || '', position: u?.position || '', punch: u?.punch || '', phone: u?.phone || '', email: u?.email || '',
    pages: u?.pages || [], rights: u?.rights || [], active: u ? u.active !== false : true, pass: '', pass2: '',
  }));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setErr('');
    const user = f.user.trim().toLowerCase();
    // 23-12-2026 (plant): a name, a number (4–15 digits) or an e-mail address — as the server (auth_tv_name)
    const okId = /^[a-z0-9_-]{2,20}$/.test(user) || /^[0-9]{4,15}$/.test(user) || (user.length <= 60 && /^[a-z0-9._%+-]{1,40}@[a-z0-9-]{1,30}(\.[a-z0-9-]{1,30})*\.[a-z]{2,10}$/.test(user));
    if (isNew && !okId) { setTab('who'); setErr('User ID: a name (2–20 small letters, digits, - or _), a number (4–15 digits) or an e-mail address'); return; }
    if (isNew && taken.includes(user)) { setErr(`"${user}" already exists.`); return; }
    if (isNew && !f.pass) { setTab('pass'); setErr('Give a password.'); return; }
    if (f.pass !== f.pass2) { setTab('pass'); setErr('The two passwords are not the same.'); return; }
    const ids = { punch: f.punch.trim(), phone: f.phone.trim(), email: f.email.trim() }, clash = idClash(all, user, ids);
    if (clash) { setTab('who'); setErr(clash); return; }
    if (ids.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ids.email)) { setTab('who'); setErr('The e-mail is not right.'); return; }
    setBusy(true);
    try {
      await api.saveUser(user, { display: f.display.trim() || user, lines: f.lines, oleEdit: f.oleEdit, dept: f.dept.trim(), pages: f.pages, rights: f.rights, active: f.active, pass: f.pass || undefined });
      const pos = f.position.trim(); if (pos !== (u?.position || '') || ['punch', 'phone', 'email'].some((k) => ids[k] !== (u?.[k] || ''))) await api.setPosition(user, { position: pos, ...ids });
      onSaved(`${isNew ? 'Login made' : 'Saved'}: "${user}" — ${linesText(f.lines)}${f.oleEdit ? ', fills OLE' : ''}${f.dept.trim() ? `, department ${dFull(dName(f.dept))}` : ''}${f.pages.length ? `, ${f.pages.length} pages` : ''}${f.position.trim() ? `, ${f.position.trim()}` : ''}${f.active ? '' : ' (switched off)'}.`);
    } catch (x) { setErr(`Could not save: ${x.message}`); setBusy(false); }
  };
  const row = 'grid gap-1 text-fs-13 font-bold text-slate-600';
  return (
    <Modal title={isNew ? 'New login' : `${u.display || u.user} (${u.user})`} onClose={onClose} wide footer={(
      <div className="flex w-full flex-wrap items-center gap-2">
        {err && <div role="alert" className="min-w-0 flex-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
        <span className="ml-auto flex gap-2"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-fs-14 font-bold text-slate-700">Cancel</button>
          <button type="button" disabled={busy} onClick={save} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-5 text-fs-14 font-bold text-white disabled:opacity-60" data-testid="um-save"><Save size={15} aria-hidden />{busy ? 'Saving…' : isNew ? 'Create login' : 'Save login'}</button></span>
      </div>)}>
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-1.5" role="tablist">{[['who', '1. Name & lines'], ['pages', `2. Pages${f.pages.length ? ` (${f.pages.includes(KPI_ONLY_FLAG) ? 'KPI only' : f.pages.length})` : ''}`], ['pass', '3. Password']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`um-tab-${k}`} className="h-10 flex-1 rounded-lg border px-3 text-fs-14 font-bold" style={tab === k ? { background: NAVY, borderColor: NAVY, color: '#fff' } : { borderColor: '#CBD5E1', background: '#fff', color: '#334155' }}>{l}</button>)}</div>
        {tab === 'who' && <>
          {isNew && <div><span className="text-fs-13 font-bold text-slate-600">Start from a ready-made login</span><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Ready-made logins">
            {PRESETS.filter((p) => !taken.includes(p.user)).map((p) => (
              <button key={p.user} type="button" onClick={() => setF((x) => ({ ...x, user: p.user, display: p.display, lines: p.lines, oleEdit: p.oleEdit, dept: p.dept || '', pages: p.pages || [] }))} className="h-8 rounded-full border border-blue-300 bg-blue-50 px-3 text-fs-13 font-bold text-blue-800 hover:bg-blue-100">{p.label}</button>))}</div></div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={row}>User ID<input className={inp} aria-label="User ID of the login" value={f.user} disabled={!isNew} onChange={(e) => set('user', e.target.value)} placeholder="e.g. line12 · 10234 · name@dixoninfo.com" autoComplete="off" autoCapitalize="none" /></label>
            <label className={row}>Name shown<input className={inp} aria-label="Name shown" value={f.display} onChange={(e) => set('display', e.target.value)} placeholder="e.g. Line 1 & 2" maxLength={40} /></label>
          </div>
          <div><div className="grid gap-3 sm:grid-cols-3">
            <label className={row}>Punch ID<input className={inp} aria-label="Punch ID" value={f.punch} onChange={(e) => set('punch', e.target.value)} placeholder="e.g. 021456" maxLength={15} autoComplete="off" data-testid="um-punch" /></label>
            <label className={row}>Phone<input className={inp} aria-label="Phone of the login" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="10 digits" inputMode="tel" maxLength={20} autoComplete="off" data-testid="um-phone" /></label>
            <label className={row}>E-mail<input className={inp} aria-label="E-mail of the login" value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="name@dixoninfo.com" maxLength={80} autoComplete="off" autoCapitalize="none" data-testid="um-email" /></label>
          </div><p className="mt-1 text-fs-12 text-slate-600">Logs in with the user ID or any one of these — the password is the same.</p></div>
          <div className={row}>Position<div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Position of the login">
            {POSITIONS.map((x) => { const on = f.position.trim().toLowerCase() === x.toLowerCase(); return <button key={x} type="button" aria-pressed={on} onClick={() => set('position', on ? '' : x)} data-testid={`um-pos-${x}`} className={`h-8 rounded-lg border px-2.5 text-fs-13 font-bold ${on ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{x}</button>; })}
            <input className={inp} style={{ flex: '1 1 170px', width: 'auto' }} aria-label="Position, another" value={f.position} onChange={(e) => set('position', e.target.value)} placeholder="or write another" maxLength={40} autoComplete="off" data-testid="um-position" /></div></div>
          <div className={row}>Lines it sees<LinePick value={f.lines} onChange={(v) => set('lines', v)} label="Lines of the login" /></div>
          <OleEditBox value={f.oleEdit} onChange={(v) => set('oleEdit', v)} label="Login can fill OLE entries" />
          <label className={row}>Department (it writes the RCA of this one)<DeptPick value={f.dept} onChange={(v) => set('dept', v)} none="No department" testid="um-dept" /></label>
          <label className="flex items-center gap-2 text-fs-14 font-bold text-slate-700"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} aria-label="Login is switched on" className="h-5 w-5 accent-blue-700" /> Switched on (can log in)</label>
        </>}
        {tab === 'pages' && <PagePick value={f.pages} onChange={(v) => set('pages', v)} rights={f.rights} onRights={(v) => set('rights', v)} others={others.filter((o) => o.user !== u?.user)} dept={f.dept} onDept={(v) => set('dept', v)} />}
        {tab === 'pass' && <div className="grid gap-3 sm:grid-cols-2">
          <label className={row}>{isNew ? 'Password' : 'New password (empty = keep)'}<input type="password" className={inp} aria-label="Password of the login" value={f.pass} onChange={(e) => set('pass', e.target.value)} placeholder="8+ characters, letters and digits" autoComplete="new-password" /></label>
          <label className={row}>Repeat password<input type="password" className={inp} aria-label="Repeat password of the login" value={f.pass2} onChange={(e) => set('pass2', e.target.value)} autoComplete="new-password" /></label>
        </div>}
      </div>
    </Modal>
  );
}

/**
 * 28-12-2026 (plant: "is page ko manage karne me bahut dikkat ho rahi hai"): one page, every login — tick who gets it, save once.
 * A login on the Management view follows that list; only Man / Station and Day by day can be given to it here (its own ticks).
 */
const RIGHTS = [['mpstation', 'Man / Station'], ['peday', 'Plant Efficiency → Day by day']];
function ByPage({ users, onSaved }) {
  const [page, setPage] = useState('mpstation'); const [ch, setCh] = useState({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [q, setQ] = useState('');
  const list = users.filter((u) => u.role === 'management' && (!q || `${u.user} ${u.display}`.toLowerCase().includes(q.toLowerCase()))); const isR = page === 'peday';
  const how = (u) => { const own = (u.pages || []).length > 0; if ((u.pages || []).includes(KPI_ONLY_FLAG) && !isR) return 'no'; if (isR) return 'right'; return own ? 'page' : page === 'mpstation' ? 'right' : 'no'; };
  const has = (u) => (how(u) === 'right' ? (u.rights || []).includes(page) : (u.pages || []).includes(page)); const now = (u) => ch[u.user] ?? has(u);
  const diff = users.filter((u) => u.user in ch && ch[u.user] !== has(u));
  const save = async () => {
    setBusy(true); setErr(''); const ok = [];
    try { for (const u of diff) { const on = ch[u.user], put = (a) => (on ? [...new Set([...(a || []), page])] : (a || []).filter((x) => x !== page)); const o = how(u) === 'right' ? { rights: put(u.rights) } : { pages: put(u.pages) };
      if (o.pages && !o.pages.length) throw new Error(`${u.user}: this is its only page — give it another one first`);
      await api.saveUser(u.user, { display: u.display, lines: u.lines, ...o }); ok.push(u.user); } setCh({}); onSaved(`Saved for ${ok.length} login(s): ${ok.join(', ')}.`); }
    catch (e) { setErr(`Not saved: ${e.message}${ok.length ? ` (saved: ${ok.join(', ')})` : ''}`); if (ok.length) { setCh((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !ok.includes(k)))); onSaved(''); } }
    setBusy(false);
  };
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="um-bypage">
      <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-fs-14 font-bold text-slate-700">Page<select value={page} onChange={(e) => { setPage(e.target.value); setCh({}); setErr(''); }} className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-fs-14" style={{ minWidth: 260 }} data-testid="um-page"><optgroup label="Given one by one">{RIGHTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>{FOLDERS.map((g) => <optgroup key={g.name} label={g.name}>{g.pages.filter((p) => p.id !== 'mpstation').map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>)}</select></label>
        <label className="relative"><Search size={15} className="absolute left-2.5 top-3 text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search login" aria-label="Search login by page" className="h-10 w-48 rounded-lg border border-slate-300 pl-8 pr-2 text-fs-14" /></label>
        <span className="text-fs-13 font-semibold text-slate-600">{users.filter((u) => u.role === 'management' && now(u)).length} logins have it</span>
        <button type="button" disabled={busy || !diff.length} onClick={save} className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-5 text-fs-14 font-bold text-white disabled:opacity-40" data-testid="um-bypage-save"><Save size={15} aria-hidden /> {busy ? 'Saving…' : `Save${diff.length ? ` (${diff.length})` : ''}`}</button></div>
      {err && <p role="alert" className="mt-2 text-fs-13 font-bold text-red-700">{err}</p>}
      <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 270px), 1fr))' }}>{list.map((u) => { const on = now(u), no = how(u) === 'no', c = u.user in ch && ch[u.user] !== has(u); return (
        <label key={u.user} className="flex items-center gap-3 rounded-lg border px-3 py-2" style={{ borderColor: c ? '#F59E0B' : on ? '#86EFAC' : '#E2E8F0', background: on ? '#F0FDF4' : '#fff', opacity: no ? 0.6 : 1, cursor: no ? 'default' : 'pointer' }}>
          <input type="checkbox" checked={on} disabled={no} onChange={(e) => setCh({ ...ch, [u.user]: e.target.checked })} className="h-5 w-5 accent-blue-700" data-testid={`um-bp-${u.user}`} /><span className="min-w-0"><b className="block truncate text-fs-14 text-slate-900">{u.display || u.user}</b><span className="block truncate text-fs-12 text-slate-500">{u.user} · {linesText(u.lines)}{no ? ((u.pages || []).length ? ' · KPI only' : ' · on the Management view list') : ''}{u.active === false ? ' · switched off' : ''}</span></span></label>); })}</div>
    </section>);
}

/**
 * Position of a login in the plant (09-12-2026): the escalation matrix tells a box to the logins of its role on their lines.
 * Admin and view logins; the roles of the matrix are offered, any other can be typed.
 */
function PositionEditor({ u, onClose, onSaved }) {
  const [f, setF] = useState({ position: u.position || '', phone: u.phone || '', email: u.email || '', punch: u.punch || '' });
  const [roles, setRoles] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => { api.escMatrix().then((c) => setRoles(matrixRoles(c))).catch(() => setRoles([])); }, []);
  const save = async () => {
    setErr('');
    try { await api.setPosition(u.user, f); onSaved(f.position.trim() ? `"${u.user}" is now ${f.position.trim()} — gets that level of the escalation matrix${u.role === 'management' && u.lines?.length ? ` (${linesText(u.lines)})` : ''}.` : `"${u.user}" has no position now.`); }
    catch (x) { setErr(`Could not save: ${x.message}`); }
  };
  return (
    <Modal title={`Position — ${u.display || u.user}`} onClose={onClose}>
      <div className="grid gap-3">
        <label className="grid gap-1 text-fs-13 font-semibold text-slate-700">Position / role in the plant
          <input className={inp} list="esc-roles" aria-label="Position" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} placeholder="e.g. Maintenance Engineer" autoComplete="off" />
          <datalist id="esc-roles">{roles.map((r) => <option key={r} value={r} />)}</datalist>
        </label>
        {roles.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Roles of the escalation matrix">
            {roles.map((r) => <button key={r} type="button" onClick={() => setF({ ...f, position: r })} className={`h-8 rounded-full border px-3 text-fs-12 font-bold ${f.position === r ? 'border-blue-700 bg-blue-700 text-white' : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'}`}>{r}</button>)}
          </div>
        )}
        <input className={inp} aria-label="Punch ID" value={f.punch} onChange={(e) => setF({ ...f, punch: e.target.value })} placeholder="Punch ID" maxLength={15} autoComplete="off" />
        <input className={inp} aria-label="Phone / WhatsApp" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone / WhatsApp" autoComplete="off" />
        <input className={inp} aria-label="E-mail" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="E-mail" autoComplete="off" />
        <p className="text-fs-12 text-slate-500">Lines: {u.role === 'management' ? linesText(u.lines) : 'All lines'} — a breakdown of these lines reaches this login at its level. A role nobody holds stays with the admin.</p>
        {err && <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
        <button type="button" onClick={save} className="h-10 rounded-lg bg-blue-700 text-fs-14 font-bold text-white">Save position</button>
      </div>
    </Modal>
  );
}

/** 31-12-2026 (plant: "admin ko ek password do jisse woh saare login kar le"): one password of the admin that opens every login but the admins' */
function MasterEditor({ on, onClose, onSaved }) {
  const [f, setF] = useState({ old: '', a: '', b: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (nw) => {
    setErr(''); if (!f.old) { setErr('Type your own password first.'); return; }
    if (nw && nw !== f.b) { setErr('The two master passwords are not the same.'); return; } if (nw && nw.length < 10) { setErr('Master password must have at least 10 characters.'); return; }
    setBusy(true); try { await api.setMaster(f.old, nw); onSaved(nw ? 'Master password is set.' : 'Master password is removed. Logins made with it have ended.'); } catch (x) { setErr(`Not saved: ${x.message}`); setBusy(false); }
  };
  const box = (k, l, ac) => <label className="grid gap-1 text-fs-13 font-bold text-slate-600">{l}<input type="password" className={inp} aria-label={l} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} autoComplete={ac} data-testid={`mp-${k}`} /></label>;
  return (
    <Modal title="Master password" onClose={onClose}><div className="grid gap-3">
      <p className="text-fs-13 text-slate-700">On the login page type any person's user ID and this password: you are in as that person. It does not open an admin login, works only inside the plant, and lasts 12 hours. Whatever is saved that way is written with “(master)” behind the name. Give it to nobody.</p>
      {on && <p className="text-fs-13 font-bold" style={{ color: '#15803D' }}>Set on {fmtDateTime(on.at)} by {on.by}</p>}
      {box('old', 'Your own admin password', 'current-password')}{box('a', on ? 'New master password' : 'Master password', 'new-password')}{box('b', 'Master password again', 'new-password')}
      {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
      <div className="flex gap-2"><button type="button" disabled={busy || !f.a} onClick={() => run(f.a)} className="h-10 flex-1 rounded-lg bg-blue-700 text-fs-14 font-bold text-white disabled:opacity-50" data-testid="mp-save">Save master password</button>{on && <button type="button" disabled={busy} onClick={() => run('')} className="h-10 rounded-lg border border-red-300 bg-white px-3 text-fs-14 font-bold text-red-700" data-testid="mp-off">Remove</button>}</div>
    </div></Modal>);
}

/** New TV login (or a new password for one). */
function TvEditor({ onClose, onSaved }) {
  const [f, setF] = useState({ user: 'tv', pass: '', pass2: '' });
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (f.pass !== f.pass2) { setErr('The two passwords are not the same.'); return; }
    try { const j = await api.tvUser(f.user.trim().toLowerCase(), f.pass); onSaved(`TV login "${j.user}" is ready — log each TV in with it once (user ID + password); the TV keeps it for 7 days.`); }
    catch (x) { setErr(`Could not save: ${x.message}`); }
  };
  return (
    <Modal title="TV screen login" onClose={onClose}>
      <div className="grid gap-3">
        
        <input className={inp} aria-label="TV login name" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} placeholder="e.g. tv-line3" autoComplete="off" />
        <input type="password" className={inp} aria-label="TV password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} placeholder="Password" autoComplete="new-password" />
        <input type="password" className={inp} aria-label="Repeat TV password" value={f.pass2} onChange={(e) => setF({ ...f, pass2: e.target.value })} placeholder="Repeat password" autoComplete="new-password" />
        {err && <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
        <button type="button" disabled={!f.user || !f.pass} onClick={save} className="h-10 rounded-lg bg-sky-700 text-fs-14 font-bold text-white disabled:opacity-50">Create / reset TV login</button>
      </div>
    </Modal>
  );
}

export default function UserManager({ onActivity = null }) {
  const me = useAuth();
  const [users, setUsers] = useState(null);
  const [enforce, setEnforce] = useState(null); const [masterOn, setMasterOn] = useState(null), [mp, setMp] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);     // {u} or {new:true}
  const [tv, setTv] = useState(false);
  const [pw, setPw] = useState(null);
  const [del, setDel] = useState(null);
  const [pos, setPos] = useState(null); const [menu, setMenu] = useState(null); const [by, setBy] = useState('login');
  useEffect(() => { if (!menu) return undefined; const f = (e) => { if (!e.target.closest?.('[data-um-menu]')) { setMenu(null); setDel(null); } }; window.addEventListener('mousedown', f); return () => window.removeEventListener('mousedown', f); }, [menu]);
  const load = () => api.users().then((j) => { setUsers(j.users || []); setEnforce(j.enforce); setMasterOn(j.master || null); setErr(''); }).catch((x) => setErr(x.message));
  useEffect(() => { load(); }, []);
  const done = (text) => { setEdit(null); setTv(false); setPos(null); setMp(false); setMsg(text); load(); };
  const filters = useMemo(() => FILTERS(users).map(([k, t]) => [k, t, (users || []).filter((u) => inF(u, k)).length]).filter(([k, , n]) => n || k === 'all'), [users]);
  useEffect(() => { if (users && !filters.some(([k]) => k === filter)) setFilter('all'); }, [users, filters, filter]);
  const shown = (users || []).filter((u) => inF(u, filter)
    && (!q || `${u.user} ${u.display} ${u.dept} ${u.position || ''} ${u.punch || ''} ${u.phone || ''} ${u.email || ''}`.toLowerCase().includes(q.toLowerCase())));
  const toggle = async (u) => { setMsg(''); try { await api.setActive(u.user, u.active === false); setMsg(`"${u.user}" switched ${u.active === false ? 'on' : 'off'}.`); load(); } catch (x) { setMsg(`Not changed: ${x.message}`); } };
  const remove = async (u) => {
    setMsg('');
    try { if (u.role === 'tv') await api.tvRemove(u.user); else await api.removeUser(u.user); setDel(null); setMsg(`Login "${u.user}" removed.`); load(); }
    catch (x) { setMsg(`Not removed: ${x.message}`); }
  };
  const protect = async () => {
    try { const j = await api.setEnforce(!enforce); setEnforce(j.enforce); setMsg(j.enforce ? 'Server protection is on: nobody can read data without logging in.' : 'Server protection is off.'); }
    catch (x) { setMsg(`Not changed: ${x.message}`); }
  };

  return (
    <div className="flex flex-col gap-3" aria-label="Users and logins">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto min-w-0">
            <h3 className="flex items-center gap-2 text-fs-18 font-bold text-slate-900"><Users size={18} aria-hidden /> Users &amp; logins</h3>
            
          </div>
          <button type="button" onClick={() => setEdit({ new: true })} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-fs-14 font-bold text-white hover:bg-blue-800"><UserPlus size={16} aria-hidden /> Add login</button>
          <button type="button" onClick={() => setTv(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-sky-600 bg-white px-3 text-fs-14 font-bold text-sky-800 hover:bg-sky-50"><Tv size={16} aria-hidden /> Add TV login</button>
          <button type="button" onClick={() => setMp(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-14 font-bold text-slate-700" data-testid="um-master"><KeyRound size={16} aria-hidden /> Master password{masterOn ? ' (on)' : ''}</button>
        </div>
        {enforce === false && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3"><ShieldAlert size={20} className="text-slate-700" aria-hidden /><div className="min-w-0 flex-1 text-fs-13"><b>Server protection: OFF</b> — a screen without a login still gets data.</div><button type="button" onClick={protect} aria-label="Server protection" className="rounded-lg bg-sky-700 px-3 py-1.5 text-fs-13 font-bold text-white">Turn on</button></div>}
        <div className="mt-3 inline-flex overflow-hidden rounded-lg border border-slate-300" role="tablist" aria-label="Manage">{[['login', 'Login by login', LayoutList], ['page', 'Page by page — who gets it', CheckSquare]].map(([k, l, I]) => <button key={k} type="button" role="tab" aria-selected={by === k} onClick={() => setBy(k)} data-testid={`um-by-${k}`} className="inline-flex h-10 items-center gap-1.5 px-4 text-fs-14 font-bold" style={by === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}><I size={16} aria-hidden /> {l}</button>)}</div>
        {by === 'login' && <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-lg border border-slate-300 overflow-hidden" role="group" aria-label="Show">
            {filters.map(([k, t, n]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`h-9 px-3 text-fs-13 font-semibold border-r last:border-r-0 border-slate-300 ${filter === k ? 'bg-blue-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{t} <span className="opacity-70">({n})</span></button>)}
          </div>
          <label className="relative ml-auto"><Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" aria-hidden /><input className="h-9 w-56 rounded-lg border border-slate-300 pl-8 pr-2 text-fs-14" placeholder="Search login" aria-label="Search login" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>}
        {msg && <p role="status" className={`mt-2 text-fs-13 font-bold ${msg.startsWith('Not') ? 'text-red-700' : 'text-sky-700'}`}>{msg}</p>}
        {err && <p role="alert" className="mt-2 text-fs-13 font-bold text-red-700">{err}</p>}
      </section>

      {by === 'page' && users && <ByPage users={users} onSaved={(t) => { if (t) setMsg(t); load(); }} />}
      {by === 'login' && <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Logins">
        {!users ? <p className="p-3 text-fs-14 text-slate-500">Reading the logins …</p> : shown.map((u, i) => {
          const k = KIND(u), self = u.user === me?.user, off = u.active === false, can = u.role === 'management', I = k === 'tv' ? Tv : k === 'login' && u.dept ? Building2 : k === 'admin' ? ShieldCheck : User;
          const item = 'flex h-10 w-full items-center gap-2 px-3 text-left text-fs-14 font-semibold hover:bg-slate-50';
          return (
            <div key={u.user} aria-label={`Login ${u.user}`} data-testid={`um-row-${u.user}`} onClick={() => can && setEdit({ u })} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 ${i ? 'border-t border-slate-200' : ''} ${can ? 'cursor-pointer hover:bg-sky-50' : ''}`} style={{ opacity: off ? 0.65 : 1 }}>
              <div className="flex min-w-0 items-center gap-2.5" style={{ flex: '1 1 230px' }}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: '#E8EEF7', color: NAVY }}><I size={17} aria-hidden /></span>
                <div className="min-w-0"><b className="block truncate text-fs-15 text-slate-900">{u.display || u.user}{self && <span className="ml-1.5 text-fs-12 font-bold text-blue-700">you</span>}</b><div className="flex flex-wrap items-center gap-1.5 text-fs-12 text-slate-500"><span className="font-mono">{u.user}</span>{k !== 'login' && <span className={`whitespace-nowrap rounded-full px-2 text-fs-12 font-bold ${KIND_CLS[k]}`}>{k === 'admin' ? 'Admin' : 'TV screen'}</span>}{u.position ? <span className={`whitespace-nowrap rounded-full px-2 text-fs-12 font-bold ${KIND_CLS.login}`} data-testid={`um-posn-${u.user}`}>{u.position}</span> : k === 'login' && <span style={{ color: '#B45309', fontWeight: 700 }}>Position not set</span>}{off && <b className="text-red-700">Switched off</b>}</div></div>
              </div>
              <div className="text-fs-13 text-slate-700" style={{ flex: '0 1 150px' }}><b>{can ? linesText(u.lines) : 'All lines'}</b><div className="text-fs-12 text-slate-500">{u.role === 'tv' ? '' : u.role === 'admin' || u.oleEdit ? 'can fill entries' : 'only sees'}{u.dept ? ` · ${dFull(dName(u.dept))}` : ''}</div></div>
              <div className="min-w-0" style={{ flex: '2 1 260px' }}><Access u={u} /></div>
              <div className="text-fs-12 text-slate-500" style={{ flex: '0 0 112px' }}>Last login<div className="text-fs-13 font-semibold text-slate-700">{u.lastLogin ? fmtDateTime(u.lastLogin) : 'never'}</div></div>
              <div className="relative ml-auto flex items-center gap-1.5" onClick={(e) => e.stopPropagation()} data-um-menu>
                {can && <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-fs-14 font-bold text-white" style={{ background: NAVY }} onClick={() => setEdit({ u })} aria-label={`Edit ${u.user}`}><Pencil size={14} aria-hidden /> Edit</button>}
                <button type="button" className={`${ico} h-9 w-9`} onClick={() => { setMenu(menu === u.user ? null : u.user); setDel(null); }} aria-label={`More for ${u.user}`} aria-expanded={menu === u.user} title="Password, position, activity, switch off, remove"><MoreVertical size={17} aria-hidden /></button>
                {menu === u.user && <div role="menu" className="absolute right-0 rounded-lg border border-slate-200 bg-white py-1 shadow-xl" style={{ top: 42, zIndex: 30, width: 230 }}>
                  <button type="button" role="menuitem" className={item} onClick={() => { setMenu(null); setPw(u); }} aria-label={`Password ${u.user}`}><KeyRound size={16} aria-hidden /> Change password</button>
                  {u.role !== 'tv' && <button type="button" role="menuitem" className={item} onClick={() => { setMenu(null); setPos(u); }} aria-label={`Position of ${u.user}`}><Briefcase size={16} aria-hidden /> Position, punch ID, phone, e-mail</button>}
                  {onActivity && u.role !== 'tv' && <button type="button" role="menuitem" className={item} onClick={() => { setMenu(null); onActivity(u.user); }} aria-label={`Activity of ${u.user}`}><History size={16} aria-hidden /> What it did (activity)</button>}
                  {u.role !== 'admin' && <button type="button" role="menuitem" className={item} onClick={() => { setMenu(null); toggle(u); }} aria-label={`${off ? 'Switch on' : 'Switch off'} ${u.user}`}><Power size={16} className={off ? 'text-emerald-700' : 'text-slate-500'} aria-hidden /> {off ? 'Switch on' : 'Switch off'}</button>}
                  {u.role !== 'admin' && (del === u.user ? <div className="border-t border-slate-200 p-2"><b className="text-fs-13 text-red-800">Remove “{u.user}” for good?</b><div className="mt-1.5 flex gap-1.5"><button type="button" onClick={() => { setMenu(null); remove(u); }} className="h-9 flex-1 rounded-lg bg-red-700 text-fs-13 font-bold text-white">Yes, remove</button><button type="button" onClick={() => setDel(null)} className={`${btn} h-9`}>No</button></div></div>
                    : <button type="button" role="menuitem" className={`${item} text-red-700`} onClick={() => setDel(u.user)} aria-label={`Remove ${u.user}`}><Trash2 size={16} aria-hidden /> Remove login</button>)}
                </div>}
              </div>
            </div>);
        })}
        {users && !shown.length && <p className="px-3 py-4 text-fs-14 text-slate-500">No login here.</p>}
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 text-fs-13 text-slate-700" aria-label="Kinds of login">
        <details><summary className="cursor-pointer font-bold">Kinds of login — what each may do</summary>
        <ul className="mt-1 grid gap-1 sm:grid-cols-2">
          <li><span className={`mr-1 rounded-full px-2 py-0.5 text-fs-12 font-bold ${KIND_CLS.admin}`}>Admin</span> every page and setting.</li>
          <li><span className={`mr-1 rounded-full px-2 py-0.5 text-fs-12 font-bold ${KIND_CLS.login}`}>AGM, DM, AM, Engineer …</span> the position is only a name (and the level of the escalation matrix). What a login may do is set by its lines, pages, “can fill the entries” and department.</li>
          <li><span className={`mr-1 rounded-full px-2 py-0.5 text-fs-12 font-bold ${KIND_CLS.tv}`}>TV screen</span> only the live line screen; the TV logs in with it (no screen opens without a login).</li>
        </ul></details>
      </section>

      {edit && <LoginEditor u={edit.u} all={users || []} taken={(users || []).map((u) => u.user)} others={(users || []).filter((o) => o.role === 'management' && o.pages?.length)} onClose={() => setEdit(null)} onSaved={done} />}
      {mp && <MasterEditor on={masterOn} onClose={() => setMp(false)} onSaved={done} />}
      {tv && <TvEditor onClose={() => setTv(false)} onSaved={done} />}
      {pos && <PositionEditor u={pos} onClose={() => setPos(null)} onSaved={done} />}
      {pw && <Modal title={`Password of ${pw.user}`} onClose={() => setPw(null)}><PasswordForm user={pw.user} self={pw.user === me?.user} onDone={() => { setPw(null); setMsg(`Password of "${pw.user}" changed.`); }} /></Modal>}
    </div>
  );
}
