import { ddt } from '../utils/fmt';
import DateField from './DateField';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Factory, Check, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { useOleData, useOleLines } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';
import { maintIdleRows } from '../utils/factorDash';

/**
 * 11-12-2026 (plant: "breakdown jo line pr fill kr rhy hain woh maintenance ke department me aane chahiye, line wise";
 * later: "jo solve nhi ho rhy hain woh dikhte rahen, aur date range ka filter do"):
 * the stops the LINES wrote in their Loss entry against Maintenance. Maintenance answers each one: Solved (what was done)
 * or it stays Not solved — the not-solved ones of the last 60 days stay on top whatever the period. Period: quick chips or
 * any From – To. The line's Loss entry itself is never changed (api/mntline.php keeps the answers).
 */
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`);
const p2 = (n) => String(n).padStart(2, '0');
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const OPEN_DAYS = 60;

export default function MaintLineIdle({ period = null, pickLine = null }) {   // 28-12-2026: period / line of the page it stands on — then without its own filters
  const today = serverToday();
  const ALL = useOleLines();
  const [per, setPer] = useState('month');
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [line, setLine] = useState('all');
  const [stat, setStat] = useState('all');
  const [ans, setAns] = useState(null);
  const [can, setCan] = useState(false);
  const [solving, setSolving] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (period) { setFrom(period.start); setTo(period.end); } }, [period?.start, period?.end]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pickLine) setLine(String(pickLine)); }, [pickLine]);
  const pick = (k) => {
    setPer(k);
    if (k === 'today') { setFrom(today); setTo(today); }
    if (k === 'yday') { setFrom(addDays(today, -1)); setTo(addDays(today, -1)); }
    if (k === 'week') { setFrom(addDays(today, -6)); setTo(today); }
    if (k === 'month') { setFrom(`${today.slice(0, 8)}01`); setTo(today); }
  };
  // one read: the period, and the last 60 days for the not-solved list
  const start = [from, addDays(today, -(OPEN_DAYS - 1))].sort()[0];
  const end = [to, today].sort()[1];
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start, end, ids: ALL });
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, start, end, today, D.endMin, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => (R ? maintIdleRows(R, ALL) : null), [R, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const readAns = useCallback(async () => { try { const j = await api.mntLine(); setAns(j?.items || {}); setCan(!!j?.can); } catch { setAns({}); } }, []);
  useEffect(() => { readAns(); const t = setInterval(readAns, 60_000); return () => clearInterval(t); }, [readAns]);
  const answer = (x) => ans?.[x.key] || null;
  const open = useMemo(() => (all || []).filter((x) => !answer(x) && x.date >= addDays(today, -(OPEN_DAYS - 1))), [all, ans, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const inPer = useMemo(() => (all || []).filter((x) => x.date >= from && x.date <= to), [all, from, to]);
  const byLine = useMemo(() => {
    const m = new Map(ALL.map((l) => [String(l), { line: String(l), n: 0, min: 0, open: 0, reasons: new Map() }]));
    for (const x of inPer) { const o = m.get(x.line) || { line: x.line, n: 0, min: 0, open: 0, reasons: new Map() }; o.n += 1; o.min += x.min; if (!answer(x)) o.open += 1; o.reasons.set(x.reason, (o.reasons.get(x.reason) || 0) + x.min); m.set(x.line, o); }
    return [...m.values()].map((o) => ({ ...o, top: [...o.reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }));
  }, [inPer, ans, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = inPer.filter((x) => (line === 'all' || x.line === line) && (stat === 'all' || (stat === 'open' ? !answer(x) : !!answer(x))));
  const send = async (body) => {
    setBusy(true); setMsg('');
    try { const j = await api.mntLinePost(body); setAns(j?.items || {}); setSolving(null); setNote(''); } catch (e) { setMsg(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const chip = (on) => `h-8 rounded-md border px-3 text-fs-13 font-bold ${on ? 'border-dixon-navy bg-dixon-navy text-white' : 'border-slate-300 bg-white text-slate-700'}`;
  const th = 'border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]';
  const Status = ({ x }) => {
    const a = answer(x);
    if (solving === x.key) return (
      <span className="flex items-center gap-1">
        <input autoFocus className="h-8 w-44 rounded border border-slate-300 px-2 text-fs-12" placeholder="What was done" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send({ action: 'solve', key: x.key, note }); }} data-testid="mnt-li-note" />
        <button type="button" disabled={busy} className="h-8 rounded bg-emerald-600 px-2 text-fs-12 font-bold text-white" onClick={() => send({ action: 'solve', key: x.key, note })} data-testid="mnt-li-save">Save</button>
        <button type="button" className="h-8 rounded border border-slate-300 px-2 text-fs-12" onClick={() => setSolving(null)}>✕</button>
      </span>);
    if (a) return (
      <span className="flex items-center gap-1.5">
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-fs-11 font-extrabold text-emerald-800" title={`${a.action || ''} — ${a.by}, ${ddt(a.at)}`}>SOLVED</span>
        <span className="truncate text-fs-12 text-slate-600" style={{ maxWidth: 200 }} title={a.action}>{a.action || '—'} · {a.by}</span>
        {can && <button type="button" title="Back to not solved" className="text-slate-400 hover:text-slate-700" onClick={() => send({ action: 'reopen', key: x.key })}><RotateCcw size={13} /></button>}
      </span>);
    return (
      <span className="flex items-center gap-1.5">
        <span className="rounded bg-red-600 px-1.5 py-0.5 text-fs-11 font-extrabold text-white">NOT SOLVED</span>
        {can && <button type="button" className="inline-flex h-7 items-center gap-1 rounded border border-emerald-600 px-2 text-fs-12 font-bold text-emerald-700 hover:bg-emerald-50" onClick={() => { setSolving(x.key); setNote(''); }} data-testid="mnt-li-solve"><Check size={13} /> Solve</button>}
      </span>);
  };
  const Row = ({ x, i, age }) => (
    <tr className={`border-b border-slate-100 ${!answer(x) ? 'bg-red-50/40' : i % 2 ? 'bg-slate-50/60' : ''}`}>
      <td className="whitespace-nowrap px-2 py-1 font-mono">{dmy(x.date)}{age && <div className="text-fs-11 font-bold text-red-700">{daysBetween(x.date, today) ? `${daysBetween(x.date, today)} d open` : 'today'}</div>}</td>
      <td className="px-2 py-1 font-bold">Line {x.line}</td>
      <td className="whitespace-nowrap px-2 py-1 font-mono">{p2(x.hour)}:00–{p2((x.hour + 1) % 24)}:00</td>
      <td className="px-2 py-1 font-mono text-fs-12">{x.model || '—'}</td>
      <td className="px-2 py-1 font-semibold">{x.reason}{x.note && <div className="text-fs-11 font-normal text-slate-500">{x.note}</div>}</td>
      <td className="whitespace-nowrap px-2 py-1 font-mono font-bold text-red-700">{dur(x.min)}</td>
      <td className="px-2 py-1"><Status x={x} /></td>
    </tr>);
  const Head = () => <thead><tr>{['Date', 'Line', 'Hour', 'Model', 'Breakdown / reason', 'Down', 'Status'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="Breakdowns written by the lines" data-testid="mnt-line-idle">
      <div className="flex flex-wrap items-center gap-2">
        <b className="flex items-center gap-1.5 text-fs-16 text-dixon-navy"><Factory size={17} aria-hidden /> Breakdowns written by the lines</b>
        <span className="text-fs-12 text-slate-500">Loss entry / idle time of the lines with department Maintenance</span>
      </div>
      {msg && <p role="alert" className="mt-1 text-fs-13 font-bold text-red-700">{msg}</p>}
      {!all ? <p className="mt-2 text-fs-13 text-slate-500">Reading the lines…</p> : (<>
        <div className="mt-2 rounded-lg border-2 border-red-300" data-testid="mnt-li-open">
          <div className="flex items-center gap-2 bg-red-50 px-2 py-1.5"><b className="text-fs-14 text-red-800">Not solved ({open.length})</b><span className="text-fs-12 text-red-700">last {OPEN_DAYS} days, whatever the period below — they stay here until maintenance marks them solved</span></div>
          {open.length ? (
            <div className="overflow-auto" style={{ maxHeight: 300 }}>
              <table className="w-full border-collapse text-fs-13" aria-label="Not solved line breakdowns"><Head /><tbody>{open.map((x, i) => <Row key={x.key} x={x} i={i} age />)}</tbody></table>
            </div>) : <p className="px-2 py-2 text-fs-13 font-bold text-emerald-700">Every breakdown the lines wrote is solved.</p>}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {!period && <>
          {[['today', 'Today'], ['yday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month']].map(([k, l]) => <button key={k} type="button" className={chip(per === k)} aria-pressed={per === k} onClick={() => pick(k)} data-testid={`mnt-li-${k}`}>{l}</button>)}
          <label className="ml-1 inline-flex items-center gap-1 text-fs-13">From <DateField className="h-8 rounded-md border border-slate-300 px-2" value={from} max={today} onChange={(e) => { if (e.target.value) { setFrom(e.target.value); setPer('range'); if (e.target.value > to) setTo(e.target.value); } }} data-testid="mnt-li-from" /></label>
          <label className="inline-flex items-center gap-1 text-fs-13">To <DateField className="h-8 rounded-md border border-slate-300 px-2" value={to} max={today} onChange={(e) => { if (e.target.value) { setTo(e.target.value); setPer('range'); if (e.target.value < from) setFrom(e.target.value); } }} data-testid="mnt-li-to" /></label>
          </>}
          <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={stat} onChange={(e) => setStat(e.target.value)} aria-label="Status"><option value="all">Solved and not solved</option><option value="open">Not solved only</option><option value="done">Solved only</option></select>
        </div>
        {!pickLine && <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {byLine.map((o) => (
            <button key={o.line} type="button" onClick={() => setLine(line === o.line ? 'all' : o.line)} aria-pressed={line === o.line} data-testid={`mnt-li-line-${o.line}`}
              className={`rounded-lg border p-2 text-left hover:bg-slate-50 ${line === o.line ? 'border-dixon-navy ring-2 ring-[#1F3864]/20' : 'border-slate-200'}`}>
              <div className="flex items-baseline justify-between"><b className="text-fs-15">Line {o.line}</b><span className={`font-mono text-fs-15 font-extrabold ${o.min ? 'text-red-700' : 'text-emerald-700'}`}>{o.min ? dur(o.min) : '0 min'}</span></div>
              <div className="text-fs-12 text-slate-600">{o.n ? `${o.n} ${o.n === 1 ? 'entry' : 'entries'}${o.open ? ` · ${o.open} not solved` : ' · all solved'} · top: ${o.top}` : 'no maintenance stop written'}</div>
            </button>))}
        </div>}
        <div className="mt-2 overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 420 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Line breakdown entries"><Head />
            <tbody>
              {shown.map((x, i) => <Row key={x.key} x={x} i={i} />)}
              {!shown.length && <tr><td colSpan={7} className="px-3 py-3 text-slate-500">No maintenance stop written by {line === 'all' ? 'the lines' : `Line ${line}`} in {dmy(from)}{to !== from ? ` – ${dmy(to)}` : ''}.</td></tr>}
            </tbody>
          </table>
        </div>
      </>)}
    </section>
  );
}
