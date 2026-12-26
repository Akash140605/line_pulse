import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Search, Undo2, Users } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { ST_LABEL } from '../utils/attRegister';
import { dayPeople, monthOf } from '../utils/deptDaily';
import { TransferAsk, TransferRequests, dfCard as card, dfInp as inp, dfBtn as btn, dfTh as th } from './DeptFlow';

/**
 * A department login's page (26-12-2026, plant: "ek jagah se attendance sheet upload hogi, department apne users dekhega daily
 * basis pr"): the people of its departments on a day — present, absent, in / out, OT — read from the sheet uploaded in one
 * place. It checks the day (and writes what is wrong), and asks for a transfer or answers one. No money.
 */
const NAVY = '#1F3864';
const COL = { 'P-P': ['#DCFCE7', '#166534'], 'P-A': ['#FEF3C7', '#92400E'], 'A-P': ['#FEF3C7', '#92400E'], MIS: ['#DBEAFE', '#1E40AF'], 'A-A': ['#FEE2E2', '#991B1B'], OFF: ['#F1F5F9', '#475569'] };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const f1 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const addDay = (d, k) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export default function DeptDaily({ mine, depts }) {
  const today = serverToday();
  const [date, setDate] = useState(today); const [auto, setAuto] = useState(true);   // opens on the last day of the sheet
  const [D, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(null);
  const [dept, setDept] = useState(''); const [tab, setTab] = useState('day');
  const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [tick, setTick] = useState(new Set()); const [ask, setAsk] = useState(null);
  const [note, setNote] = useState({}); const [busy, setBusy] = useState(false);
  const month = date.slice(0, 7);
  const my = depts.filter((d) => mine.includes(d.id)); const name = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const load = () => api.budgetMine(month).then((j) => {
    setD({ ...j, month }); setErr('');
    if (auto) { setAuto(false); const l = (j.dates || []).filter((d) => d <= today); if (l.length) setDate(l[l.length - 1]); }
  }).catch((e) => { setErr(e.message); setD({ dates: [], people: [], reqs: [], checks: {}, month }); });
  useEffect(() => { load(); setTick(new Set()); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTick(new Set()); }, [date, dept]);
  const X = useMemo(() => dayPeople(D, date, dept), [D, date, dept]);
  const month1 = useMemo(() => Object.fromEntries((D?.people || []).map((p) => [p.c, monthOf(p)])), [D]);
  if (!D) return <div className="p-4 text-fs-13 text-slate-500">Loading…</div>;
  const ql = q.trim().toLowerCase();
  const rows = X.rows.filter((r) => (!ql || `${r.code} ${r.name} ${r.desig} ${r.company}`.toLowerCase().includes(ql)) && (!st || (st === 'pres' ? r.st && r.st !== 'A-A' && r.st !== 'OFF' : st === 'abs' ? r.st === 'A-A' : st === 'ot' ? r.ot > 0 : !r.st)))
    .sort((a, b) => mine.indexOf(a.bd) - mine.indexOf(b.bd) || a.name.localeCompare(b.name));
  const inReq = D.reqs.filter((r) => r.status === 'wait' && mine.includes(r.to)).length;
  const check = async (id, on) => {
    setBusy(true);
    try { await api.budgetPost({ action: 'check', date, dept: id, on, note: note[id] || '' }); await load(); setMsg({ ok: true, text: on ? `${name[id]} · ${dmy(date)} checked` : 'Check taken back' }); setNote((o) => ({ ...o, [id]: '' })); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  const canMove = (r) => mine.includes(r.now) && !r.left;
  const movable = rows.filter(canMove);
  const Tile = ({ l, v, c, k }) => <button type="button" onClick={() => setSt(st === k ? '' : k)} aria-pressed={st === k} className="rounded-lg border bg-white px-3 py-2 text-left" style={{ borderColor: st === k && k ? NAVY : '#E2E8F0', boxShadow: st === k && k ? `inset 0 0 0 1px ${NAVY}` : undefined }}><span className="block text-fs-11 font-bold uppercase text-slate-500">{l}</span><b className="font-mono text-fs-20" style={{ color: c || NAVY }} data-testid={`dd-t-${k || 'all'}`}>{v}</b></button>;
  return (
    <div className="flex flex-col gap-3 p-2" data-testid="deptdaily">
      <section className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-auto"><b className="flex items-center gap-2 text-fs-16" style={{ color: NAVY }}><Users size={18} /> My department</b><span className="lp-nopill text-fs-12 text-slate-500">{my.map((d) => d.name).join(' · ') || 'department'}</span></div>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => setDate(addDay(date, -1))} className="grid h-9 w-9 place-items-center rounded-md border border-slate-300 bg-white" aria-label="Day before"><ChevronLeft size={16} /></button>
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={inp} aria-label="Day" data-testid="dd-date" />
          <button type="button" disabled={date >= today} onClick={() => setDate(addDay(date, 1))} className="grid h-9 w-9 place-items-center rounded-md border border-slate-300 bg-white disabled:opacity-40" aria-label="Day after"><ChevronRight size={16} /></button></span>
        {my.length > 1 && <select value={dept} onChange={(e) => setDept(e.target.value)} className={inp} aria-label="Department" data-testid="dd-dept"><option value="">All my departments</option>{my.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        <div className="flex w-full gap-1.5 border-t border-slate-100 pt-2" role="tablist">{[['day', <CalendarDays size={14} key="i" />, 'Day'], ['moves', <ArrowRightLeft size={14} key="i" />, 'Transfers']].map(([k, ic, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`dd-tab-${k}`} className={btn} style={tab === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{ic}{l}{k === 'moves' && inReq > 0 && <span className="rounded bg-red-600 px-1.5 text-fs-11 text-white">{inReq}</span>}</button>))}</div>
      </section>
      {err && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="dd-msg">{msg.text}</div>}
      {inReq > 0 && tab === 'day' && <button type="button" onClick={() => setTab('moves')} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-fs-13 font-bold text-amber-900" data-testid="dd-inreq">{inReq} transfer{inReq === 1 ? '' : 's'} to your department waiting — receive or refuse</button>}
      {tab === 'moves' ? <TransferRequests reqs={D.reqs} depts={depts} mine={mine} onChange={() => load()} onMsg={setMsg} /> : (<>
        {!X.onSheet && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="dd-nosheet">The attendance sheet of {dmy(date)} is not uploaded yet.{D.dates.length ? ` The last day is ${dmy(D.dates[D.dates.length - 1])}.` : ''}</div>}
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))' }}>
          <Tile l="People" v={X.T.n} k="" /><Tile l="Present" v={X.T.pres} c="#166534" k="pres" /><Tile l="Absent" v={X.T.abs} c="#991B1B" k="abs" /><Tile l="Not marked" v={X.T.none} c="#64748B" k="none" /><Tile l="OT hours" v={f1(X.T.ot)} c="#B45309" k="ot" /></div>
        {X.onSheet && my.filter((d) => !dept || d.id === dept).map((d) => { const k = D.checks[`${date}|${d.id}`]; const t = dayPeople(D, date, d.id).T; return (
          <section key={d.id} className={`${card} flex flex-wrap items-center gap-2`} style={k ? { background: '#F0FDF4', borderColor: '#86EFAC' } : undefined} data-testid={`dd-check-${d.id}`}>
            <div className="min-w-0" style={{ flex: '1 1 220px' }}><b className="lp-nopill text-fs-14" style={{ color: NAVY }}>{d.name}</b><span className="block text-fs-12 text-slate-600">{t.pres} present · {t.abs} absent of {t.n}{k ? ` · checked by ${k.by} ${String(k.at).slice(11, 16)}` : ''}{k?.note ? ` · “${k.note}”` : ''}</span></div>
            {k ? <button type="button" disabled={busy} onClick={() => check(d.id, false)} className={`${btn} border-slate-300 bg-white text-slate-700`}><Undo2 size={14} /> Check again</button> : (<>
              <input value={note[d.id] || ''} maxLength={300} onChange={(e) => setNote((o) => ({ ...o, [d.id]: e.target.value }))} placeholder="Something wrong? Write it here (optional)" className={inp} style={{ flex: '2 1 220px' }} aria-label={`Note ${d.name}`} data-testid={`dd-note-${d.id}`} />
              <button type="button" disabled={busy} onClick={() => check(d.id, true)} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#15803D' }} data-testid={`dd-ok-${d.id}`}><CheckCircle2 size={15} /> Checked</button></>)}
          </section>); })}
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="relative" style={{ flex: '1 1 200px', maxWidth: 320 }}><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className={`${inp} w-full pl-7`} /></span>
            <span className="text-fs-12 text-slate-500">{rows.length} shown</span>
            <button type="button" disabled={!tick.size} onClick={() => setAsk(X.rows.filter((r) => tick.has(r.code)))} className={`${btn} ml-auto border-transparent text-white disabled:opacity-40`} style={{ background: NAVY }} data-testid="dd-transfer"><ArrowRightLeft size={14} /> Transfer{tick.size ? ` ${tick.size}` : ''}</button></div>
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 820 }} data-testid="dd-table">
            <thead><tr><th className={th} style={{ width: 34 }}><input type="checkbox" aria-label="Tick all shown" checked={movable.length > 0 && movable.every((r) => tick.has(r.code))} onChange={(e) => setTick(e.target.checked ? new Set(movable.map((r) => r.code)) : new Set())} /></th>
              {['Pay code', 'Name', ...(my.length > 1 && !dept ? ['Department'] : []), 'Designation', 'Status', 'In', 'Out', 'OT h', 'Month: days', 'absent', 'OT h '].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => { const c = COL[r.st]; const m = month1[r.code]; return (
              <tr key={r.code} className="border-b border-slate-100" data-testid="dd-row">
                <td className="px-2 py-1.5"><input type="checkbox" disabled={!canMove(r)} title={canMove(r) ? '' : 'Not in your department any more'} checked={tick.has(r.code)} onChange={() => setTick((o) => { const s = new Set(o); if (s.has(r.code)) s.delete(r.code); else s.add(r.code); return s; })} aria-label={`Tick ${r.code}`} /></td>
                <td className="px-2 font-mono text-fs-12">{r.code}</td><td className="px-2 font-semibold">{r.name}</td>{my.length > 1 && !dept && <td className="lp-nopill px-2 text-fs-12">{name[r.bd]}</td>}<td className="px-2 text-fs-12 text-slate-600">{r.desig}</td>
                <td className="px-2"><span className="whitespace-nowrap rounded px-2 py-0.5 text-fs-12 font-bold" style={c ? { background: c[0], color: c[1] } : { color: '#94A3B8' }}>{ST_LABEL[r.st] || '—'}</span></td>
                <td className="px-2 font-mono text-fs-12">{r.v?.[1] || ''}</td><td className="px-2 font-mono text-fs-12">{r.v?.[2] || ''}</td><td className="px-2 text-right font-mono font-bold" style={{ color: r.ot ? '#B45309' : '#CBD5E1' }}>{f1(r.ot)}</td>
                <td className="px-2 text-right font-mono">{f1(m?.pres)}</td><td className="px-2 text-right font-mono">{m?.abs || 0}</td><td className="px-2 text-right font-mono">{f1(m?.ot)}</td></tr>); })}
              {!rows.length && <tr><td colSpan={12} className="py-6 text-center text-slate-500">Nobody here.</td></tr>}</tbody></table></div>
        </section></>)}
      {ask && <TransferAsk people={ask} depts={depts} mine={mine} onClose={() => setAsk(null)} onDone={(j, atOnce, to) => { setAsk(null); setTick(new Set()); load(); setMsg({ ok: true, text: atOnce ? `Moved to ${to}` : `Request sent to ${to} — they move when it is received` }); }} />}
    </div>);
}
