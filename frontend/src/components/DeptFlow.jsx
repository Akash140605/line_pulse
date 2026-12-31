import { ddt } from '../utils/fmt';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowRightLeft, Check, CheckCircle2, MessageSquareWarning, Search, ShieldCheck, Undo2, X } from 'lucide-react';
import DateInput from './DateInput';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { checksOf } from '../utils/deptDaily';
import Popup, { ConfirmPopup } from './Popup';
import { dmy } from '../utils/fmt';

/** 26-12-2026 — the department flow: transfer requests, days checked by the departments, departments of the logins */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-9 rounded-md border border-slate-300 px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold';
const NAVY = '#1F3864';
const back31 = (t) => { const x = new Date(`${t}T00:00:00`); x.setDate(x.getDate() - 31); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const ST = { wait: ['Waiting', '#FEF3C7', '#92400E'], done: ['Received', '#DCFCE7', '#166534'], no: ['Refused', '#FEE2E2', '#991B1B'], off: ['Taken back', '#F1F5F9', '#475569'] };

/** ask for a transfer: to which department, from which day, why */
export function TransferAsk({ people, depts, mine = null, to0 = '', onDone, onClose }) {
  const today = serverToday();
  const [to, setTo] = useState(to0); const [date, setDate] = useState(today); const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const name = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const from = [...new Set(people.map((p) => p.now))];
  const atOnce = mine !== null && mine.includes(to);   // one login of both departments; everybody else: the other side receives
  const go = async () => {
    setBusy(true); setErr('');
    try { const j = await api.budgetPost({ action: 'treq', codes: people.map((p) => p.code), to, date, why }); onDone(j, atOnce, name[to]); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Popup onClose={onClose} label="Transfer people"><div data-testid="df-ask">
        <div className="mb-2 flex items-center gap-2"><ArrowRightLeft size={18} style={{ color: NAVY }} /><b className="text-fs-16" style={{ color: NAVY }}>Transfer {people.length === 1 ? `${people[0].name} (${people[0].code})` : `${people.length} people`}</b>
          <button type="button" onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-md hover:bg-slate-100" aria-label="Close"><X size={16} /></button></div>
        {people.length > 1 && <div className="mb-2 text-fs-12 text-slate-600">{people.slice(0, 8).map((p) => p.name).join(', ')}{people.length > 8 ? ` +${people.length - 8}` : ''}</div>}
        <label className="mb-2 block"><span className="block text-fs-11 font-bold uppercase text-slate-500">From {from.map((b) => name[b] || 'not placed').join(', ')} → to *</span>
          <select value={to} onChange={(e) => setTo(e.target.value)} className={`${inp} w-full`} data-testid="df-to"><option value="">— choose department —</option>{depts.filter((d) => from.length > 1 || d.id !== from[0]).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <label><span className="block text-fs-11 font-bold uppercase text-slate-500">From date</span><DateInput value={date} max={today} min={back31(today)} onChange={setDate} label="From date" className={`${inp} w-full`} width="100%" /></label>
          <label><span className="block text-fs-11 font-bold uppercase text-slate-500">Reason</span><input value={why} maxLength={120} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Line-2 short of manpower" className={`${inp} w-full`} data-testid="df-why" /></label>
        </div>
        {to && <div className="mt-2 rounded-md px-2 py-1.5 text-fs-12" style={{ background: '#EEF2FF', color: NAVY }}>{atOnce ? 'Moved at once.' : `A request goes to ${name[to]}. They move only when that department receives them.`}</div>}
        {err && <div className="mt-2 rounded-md border border-red-300 bg-red-50 px-2 py-1.5 text-fs-13 font-semibold text-red-800">{err}</div>}
        <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button>
          <button type="button" disabled={!to || busy} onClick={go} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="df-send"><ArrowRightLeft size={14} /> {atOnce ? 'Transfer' : 'Send request'}</button></div>
      </div></Popup>);
}

/** the requests: waiting ones with their buttons first, the answered ones below; mine null = the admin / budget login */
export function TransferRequests({ reqs, depts, mine = null, onChange, onMsg }) {
  const [busy, setBusy] = useState(''); const [cf, setCf] = useState(null);
  const name = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const wait = reqs.filter((r) => r.status === 'wait'); const old = reqs.filter((r) => r.status !== 'wait');
  const act = async (r, what) => {
    setBusy(r.id);
    try { const j = await api.budgetPost({ action: 'tdo', id: r.id, do: what }); onChange(j.reqs || [], what === 'accept'); onMsg({ ok: true, text: { accept: `Received — ${r.codes.length} now in ${name[r.to] || r.to}`, reject: 'Refused — they stay where they are', cancel: 'Request taken back' }[what] }); }
    catch (e) { onMsg({ ok: false, text: e.message }); }
    setBusy('');
  };
  const who1 = (r) => (r.codes.length === 1 ? `${r.names?.[0] || ''} (${r.codes[0]})` : `${r.codes.length} people`);
  const askFor = (r, what) => {
    const stay = `${who1(r)} will stay in ${name[r.from] || 'the department now'}.`;
    const T = { accept: { title: 'Receive in department?', text: `${who1(r)} will be in ${name[r.to] || r.to} from ${dmy(r.date)}.`, ok: 'Yes, receive' },
      reject: { title: 'Refuse this transfer?', text: stay, ok: 'Yes, refuse', tone: 'red' }, cancel: { title: 'Take this request back?', text: stay, ok: 'Yes, take back', tone: 'red' } };
    setCf({ ...T[what], onOk: () => act(r, what) });
  };
  const row = (r) => {
    const canIn = mine === null || mine.includes(r.to), canOut = mine === null || mine.includes(r.from); const s = ST[r.status] || ST.off;
    return (
      <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-2" style={r.status === 'wait' ? { background: '#FFFBEB', borderColor: '#FCD34D' } : undefined} data-testid={`df-req-${r.status}`}>
        <div className="min-w-0" style={{ flex: '1 1 300px' }}>
          <div className="flex flex-wrap items-center gap-1.5 text-fs-14 font-bold" style={{ color: NAVY }}><span className="lp-nopill">{name[r.from] || r.from || 'Not placed'}</span> <ArrowRight size={14} /> <span className="lp-nopill">{name[r.to] || r.to}</span></div>
          <div className="text-fs-13 text-slate-800">{r.codes.map((c, i) => `${r.names?.[i] || ''} (${c})`).slice(0, 6).join(', ')}{r.codes.length > 6 ? ` +${r.codes.length - 6}` : ''}</div>
          <div className="text-fs-12 text-slate-500">from {dmy(r.date)}{r.why ? ` · ${r.why}` : ''} · asked by {r.by} {dmy(String(r.at).slice(0, 10))} {String(r.at).slice(11, 16)}{r.doneBy ? ` · ${s[0].toLowerCase()} by ${r.doneBy}` : ''}</div>
        </div>
        {r.status !== 'wait' ? <span className="rounded px-2 py-0.5 text-fs-12 font-bold" style={{ background: s[1], color: s[2] }}>{s[0]}</span> : (<>
          {canIn && <button type="button" disabled={!!busy} onClick={() => askFor(r, 'accept')} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#15803D' }} data-testid="df-accept"><Check size={14} /> Receive</button>}
          {canIn && <button type="button" disabled={!!busy} onClick={() => askFor(r, 'reject')} className={`${btn} border-red-300 bg-white text-red-700`} data-testid="df-reject"><X size={14} /> Refuse</button>}
          {canOut && <button type="button" disabled={!!busy} onClick={() => askFor(r, 'cancel')} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="df-cancel"><Undo2 size={14} /> Take back</button>}
          {!canIn && <span className="text-fs-12 font-semibold text-amber-800">waits for {name[r.to] || r.to}</span>}</>)}
      </div>);
  };
  return (
    <section className={card} data-testid="df-reqs">
      <ConfirmPopup ask={cf} onClose={() => setCf(null)} />
      <b className="text-fs-15" style={{ color: NAVY }}>Transfer requests</b> <span className="text-fs-12 text-slate-500">{wait.length ? `${wait.length} waiting` : 'nothing waiting'}</span>
      <div className="mt-2 flex flex-col gap-2">{wait.map(row)}{old.slice(0, 30).map(row)}{!reqs.length && <div className="py-3 text-center text-fs-13 text-slate-500">No transfer asked for yet.</div>}</div>
    </section>);
}

/** which departments checked the day, for the admin / budget login */
export function CheckBar({ date, depts, checks }) {
  if (!date) return null;
  const c = checksOf(checks, date, depts.map((d) => d.id));
  const notes = depts.filter((d) => checks[`${date}|${d.id}`]?.note);
  return (
    <section className={card} data-testid="df-checkbar">
      <div className="mb-1.5 text-fs-13"><b style={{ color: NAVY }}>{dmy(date)} · checked by the departments: {c.done} of {depts.length}</b></div>
      <div className="flex flex-wrap gap-1.5">{depts.map((d) => { const k = checks[`${date}|${d.id}`]; return (
        <span key={d.id} className="lp-nopill rounded-md border px-2 py-1 text-fs-12 font-semibold" title={k ? `${k.by} · ${ddt(String(k.at).slice(0, 16))}` : 'not checked yet'} style={k ? (k.note ? { borderColor: '#FCA5A5', background: '#FEF2F2', color: '#991B1B' } : { borderColor: '#86EFAC', background: '#F0FDF4', color: '#166534' }) : { borderColor: '#CBD5E1', background: '#F8FAFC', color: '#475569' }}>{k ? (k.note ? '! ' : '✓ ') : ''}{d.name}</span>); })}</div>
      {notes.length > 0 && <div className="mt-2 flex flex-col gap-1">{notes.map((d) => { const k = checks[`${date}|${d.id}`]; return <div key={d.id} className="flex items-start gap-1.5 text-fs-13 text-red-900"><MessageSquareWarning size={15} className="mt-0.5 shrink-0" /><span><b className="lp-nopill">{d.name}</b> — {k.note} <span className="text-slate-500">({k.by})</span></span></div>; })}</div>}
    </section>);
}

/** admin: a login gets one or more departments to look after */
export function DeptAccess({ depts }) {
  const [users, setUsers] = useState(null); const [acc, setAcc] = useState({}); const [sel, setSel] = useState(''); const [pick, setPick] = useState(new Set());
  const [q, setQ] = useState(''); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { Promise.all([api.users(), api.budgetAccess()]).then(([u, a]) => { setUsers((u.users || []).filter((x) => x.role === 'management' && x.active !== false)); setAcc(a.users || {}); }).catch((e) => { setUsers([]); setMsg({ ok: false, text: `Logins not read: ${e.message}` }); }); }, []);
  const name = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const who = useMemo(() => { const m = {}; for (const [u, a] of Object.entries(acc)) for (const d of a.depts || []) (m[d] = m[d] || []).push(u); return m; }, [acc]);
  const boss = (u) => (u.pages || []).some((p) => p === 'budget' || p === 'bdlive');
  const open = (u) => { setSel(u); setPick(new Set(acc[u]?.depts || [])); setMsg(null); };
  const save = async () => {
    setBusy(true);
    try { const j = await api.budgetPost({ action: 'access', user: sel, depts: [...pick] }); setAcc(j.users || {}); setMsg({ ok: true, text: pick.size ? `Saved — ${sel} looks after ${pick.size} department${pick.size === 1 ? '' : 's'}. The page is in its menu after a refresh.` : `Saved — ${sel} has no department now.` }); }
    catch (e) { setMsg({ ok: false, text: `Not saved: ${e.message}` }); }
    setBusy(false);
  };
  const free = depts.filter((d) => !who[d.id]);
  if (!users) return <div className={card}>Reading the logins…</div>;
  const list = users.filter((u) => !q || `${u.user} ${u.display || ''} ${(acc[u.user]?.depts || []).map((d) => name[d]).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex flex-col gap-3" data-testid="df-access">
      <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>Users & departments</b>
        <div className="mt-1 text-fs-13 text-slate-600">Choose a login, tick one or more departments. It then sees only those people, day by day, checks the day and asks for transfers. No ₹ is shown to it. New login: Setup → Users & logins.</div>
        {free.length > 0 && <div className="mt-2 text-fs-13 text-amber-900" data-testid="df-free"><b>{free.length} departments without a login:</b> {free.map((d) => d.name).join(', ')}</div>}</section>
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="df-msg">{msg.text}</div>}
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' }}>
        <section className={card}>
          <span className="relative mb-2 block"><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a login or department" className={`${inp} w-full pl-7`} /></span>
          <div className="flex flex-col gap-1 overflow-y-auto" style={{ maxHeight: '60vh' }}>{list.map((u) => { const ds = acc[u.user]?.depts || []; const on = sel === u.user; return (
            <button key={u.user} type="button" onClick={() => open(u.user)} data-testid={`df-u-${u.user}`} className="rounded-lg border px-3 py-2 text-left" style={on ? { background: NAVY, borderColor: NAVY, color: '#fff' } : { background: '#fff', borderColor: '#E2E8F0' }}>
              <b className="text-fs-14">{u.display || u.user}</b> <span className="text-fs-12" style={{ opacity: 0.75 }}>{u.user}</span>
              <span className="lp-nopill block text-fs-12" style={{ color: on ? '#CBD5E1' : ds.length || boss(u) ? '#166534' : '#64748B' }}>{boss(u) ? 'Budget login — sees every department' : ds.length ? ds.map((d) => name[d] || d).join(', ') : 'no department'}</span></button>); })}
            {!list.length && <div className="py-4 text-center text-fs-13 text-slate-500">No login found.</div>}</div>
        </section>
        <section className={card}>
          {!sel ? <div className="py-8 text-center text-fs-13 text-slate-500">Choose a login.</div> : (<>
            <div className="mb-2 flex flex-wrap items-center gap-2"><ShieldCheck size={17} style={{ color: NAVY }} /><b className="text-fs-15" style={{ color: NAVY }}>{sel}</b><span className="text-fs-12 text-slate-500">{pick.size} ticked</span>
              <button type="button" onClick={() => setPick(new Set(pick.size === depts.length ? [] : depts.map((d) => d.id)))} className={`${btn} ml-auto h-8 border-slate-300 bg-white text-slate-700`}>{pick.size === depts.length ? 'None' : 'All'}</button>
              <button type="button" disabled={busy} onClick={save} className={`${btn} h-8 border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="df-acc-save"><CheckCircle2 size={14} /> Save</button></div>
            <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))' }}>{depts.map((d) => (
              <label key={d.id} className="flex items-center gap-2 rounded-md border px-2 py-2 text-fs-13" style={pick.has(d.id) ? { borderColor: '#93C5FD', background: '#EFF6FF' } : { borderColor: '#E2E8F0' }}>
                <input type="checkbox" className="h-4 w-4" checked={pick.has(d.id)} onChange={() => setPick((o) => { const s = new Set(o); if (s.has(d.id)) s.delete(d.id); else s.add(d.id); return s; })} data-testid={`df-d-${d.id}`} />
                <span className="min-w-0"><b className="lp-nopill">{d.name}</b><span className="block text-fs-11 text-slate-500">{(who[d.id] || []).join(', ') || 'no login yet'}</span></span></label>))}</div></>)}
        </section>
      </div>
    </div>);
}
export { card as dfCard, inp as dfInp, btn as dfBtn, th as dfTh };
