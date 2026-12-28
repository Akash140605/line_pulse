import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, FileDown, Pencil, Trash2, X } from 'lucide-react';
import Popup, { ConfirmPopup } from './Popup';
import PickOther from './PickOther';
import DateInput from './DateInput';
import { api, LINE_IDS } from '../api';
import { useAuth } from './AuthGate';
import { putKpiSetup } from '../hooks/useKpiSetup';
import { printPages, pageOf } from '../utils/fpaPdf';
import { everyText, pmBoard, pmPoints, pmPointsPut, sheetIn, sheetOut } from '../utils/mnt';

/**
 * 28-12-2026 (plant: "PM ka ek tracker Gantt chart type ka line wise, us point / date par jo PM hoga us par click karke bhara jaye; delay
 * hokar complete ho to delay reason bhi bharna pade; usi par click karne par checksheet bhi khule"):
 *   PmTracker  a month as a Gantt chart, line by line: every planned day is a point, a late one has a bar up to the day it was done / today
 *   PmSheet    the check sheet of one planned day: OK / NG / NA of every point, done on, done by, the reason of the delay; as PDF too
 */
const NAVY = '#1F3864';
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '—');
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold disabled:opacity-40';
export const PM_ST = { done: ['Done on time', '#15803D', '#fff', '✓'], late: ['Done late', '#B45309', '#fff', '✓'], over: ['Late, not done', '#B91C1C', '#fff', '!'], today: ['Due today', '#1D4ED8', '#fff', '●'], plan: ['Planned', '#fff', '#1F3864', '○'] };
const DELAY = ['Machine was in production', 'Spare part not available', 'Manpower not available', 'Line plan changed', 'Holiday / line off'];
export const saidMnt = () => { try { window.dispatchEvent(new CustomEvent('ems:mnt')); } catch { /* old browser */ } };   // the alerts are read again

/** the check sheet of one planned day. at = { p, m, line, due, rec } */
export function PmSheet({ at, checks, canFill, today, onClose, onSaved }) {
  const { p, m, rec, due } = at; const me = useAuth();
  const set0 = pmPoints(checks, p.task, m); const was = rec ? sheetIn(rec.checks) : [];
  const [pts, setPts] = useState(set0.points);
  const [v, setV] = useState(() => (was.length ? was : set0.points.map((point) => ({ point, v: '', note: '' }))));
  const [date, setDate] = useState(rec?.date || today); const [by, setBy] = useState(rec?.doneBy || me?.display || me?.user || '');
  const [delay, setDelay] = useState(rec?.delay || ''); const [note, setNote] = useState(rec?.note || '');
  const [edit, setEdit] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ask, setAsk] = useState(null);
  const late = Math.round((Date.parse(date) - Date.parse(due)) / 864e5); const put = (i, o) => setV((x) => x.map((r, k) => (k === i ? { ...r, ...o } : r)));
  const miss = v.some((r) => !r.v) ? `${v.filter((r) => !r.v).length} check point(s) not filled` : v.some((r) => r.v === 'NG' && !r.note.trim()) ? 'Write what is wrong at every NG' : late > 0 && !delay.trim() ? 'Write the reason of the delay' : !by.trim() ? 'Write who did it' : '';
  useEffect(() => { setErr(''); }, [miss]);
  const go = async (fn, text) => { setBusy(true); setErr(''); try { await fn(); saidMnt(); onSaved(text); onClose(); } catch (e) { setErr(`Not saved: ${e.message}`); setBusy(false); } };
  const save = () => { if (miss) { setErr(miss); return; } go(() => api.saveKpiRec('pm', { ...(rec ? { id: rec.id } : {}), date, line: Number(at.line || rec?.line || LINE_IDS[0] || 1), machine: p.machine, task: p.task, status: 'Done', due, delay: late > 0 ? delay.trim() : '', checks: sheetOut(v), doneBy: by.trim(), note: note.trim() }), `PM saved: ${p.machine} · ${p.task} of ${dmy(due)}.`); };
  const savePoints = async () => {
    const list = edit.text.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40); if (!list.length) return; setBusy(true); setErr('');
    try { const j = await api.saveKpiMaster('pmchecks', pmPointsPut(checks, p.task, edit.scope, list)); putKpiSetup(j.setup); setPts(list); setV((x) => list.map((point) => x.find((r) => r.point === point) || { point, v: '', note: '' })); setEdit(null); } catch (e) { setErr(`Not saved: ${e.message}`); }
    setBusy(false);
  };
  const pdf = () => {
    const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const kv = [['Line', at.line ? `Line ${at.line}` : m?.type || 'All'], ['Machine', m?.name && m.name !== p.machine ? `${m.name} (${p.machine})` : p.machine], ['PM task', p.task], ['How often', everyText(p.freqDays)], ['Planned for', dmy(due)], ['Done on', rec || !miss ? dmy(date) : ''], ['Done by', rec || !miss ? by : ''], ['Delay', late > 0 && delay ? `${late} days — ${delay}` : '']];
    printPages(`PM check sheet ${p.machine} ${dmy(due)}`, pageOf(`<table style="margin-bottom:8px"><tr><td style="font-size:13px;font-weight:700;text-align:center;width:30%;padding:8px">DIXON TECHNOLOGIES INDIA LIMITED</td><td style="font-size:15px;font-weight:700;text-align:center">PREVENTIVE MAINTENANCE CHECK SHEET</td></tr></table>
      <table style="margin-bottom:8px">${[0, 2, 4, 6].map((i) => `<tr>${kv.slice(i, i + 2).map(([a, b]) => `<td style="width:14%;font-weight:700;font-size:10px;padding:5px">${e(a)}</td><td style="width:36%;font-size:10px;padding:5px">${e(b)}</td>`).join('')}</tr>`).join('')}</table>
      <table><colgroup><col style="width:6%"><col style="width:46%"><col style="width:14%"><col style="width:34%"></colgroup><tr><th>No.</th><th>Check point</th><th>OK / NG / NA</th><th>Remark</th></tr>${v.map((r, i) => `<tr><td style="text-align:center;padding:5px">${i + 1}</td><td style="font-size:10px;padding:5px">${e(r.point)}</td><td style="text-align:center;font-weight:700;font-size:10px">${e(r.v)}</td><td style="font-size:10px">${e(r.note)}</td></tr>`).join('')}</table>
      <table style="margin-top:8px"><tr><td style="height:44px;vertical-align:top;font-size:10px">Remark: ${e(note)}</td></tr></table><table style="margin-top:8px"><tr><td style="height:44px;vertical-align:top;font-size:10px">Done by (sign)</td><td style="vertical-align:top;font-size:10px">Checked by (sign)</td><td style="vertical-align:top;font-size:10px">Approved by (sign)</td></tr></table>`));
  };
  const L = 'flex flex-col gap-0.5 text-fs-12 font-bold text-slate-600', inp = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-normal text-slate-900';
  const scopes = [['', `All machines with “${p.task}”`], ...(m?.type ? [[m.type, `Only ${m.type}`]] : []), [p.machine, `Only ${p.machine}`]];
  return (
    <Popup onClose={onClose} label="PM check sheet" width={760}><div data-testid="pm-sheet" className="flex flex-col gap-2.5">
      <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="text-fs-17" style={{ color: NAVY }}>PM check sheet</b><div className="text-fs-13 text-slate-600">{at.line ? `Line ${at.line} · ` : /^Plant /.test(m?.type || '') ? `${m.type} · ` : ''}<b>{m?.name || p.machine}</b> · {p.task} · {everyText(p.freqDays).toLowerCase()} · planned for <b>{dmy(due)}</b></div></div>
        <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700"><X size={20} /></button></div>
      {edit ? (
        <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5"><label className={L}>Check points — one in each line<textarea value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} rows={10} maxLength={6000} className="rounded-md border border-slate-300 bg-white p-2 text-fs-13 font-normal" data-testid="pm-points" /></label>
          <label className={L}>For<select value={edit.scope} onChange={(e) => setEdit({ ...edit, scope: e.target.value })} className={inp}>{scopes.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEdit(null)} className={`${btn} border-slate-300 bg-white`}>Cancel</button><button type="button" disabled={busy} onClick={savePoints} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="pm-points-save">Save check points</button></div></div>
      ) : (<>
        <div className="flex flex-wrap items-center gap-2"><b className="text-fs-13" style={{ color: NAVY }}>{v.length} check points</b>
          {canFill && <><button type="button" onClick={() => setV((x) => x.map((r) => (r.v ? r : { ...r, v: 'OK' })))} className={`${btn} h-8 border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="pm-allok"><Check size={14} /> All OK</button>
            <button type="button" onClick={() => setEdit({ text: pts.join('\n'), scope: set0.scope })} className={`${btn} h-8 border-slate-300 bg-white text-slate-700`} data-testid="pm-edit"><Pencil size={13} /> Edit check points</button></>}</div>
        <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: '42vh' }}><table className="w-full border-collapse text-fs-13"><tbody>{v.map((r, i) => (
          <tr key={r.point} className="border-b border-slate-100" style={{ background: r.v === 'NG' ? '#FEF2F2' : undefined }}><td className="w-8 px-2 py-1.5 text-right font-mono text-slate-500">{i + 1}</td><td className="px-2 py-1.5 font-semibold">{r.point}{(r.v === 'NG' || r.note) && <input value={r.note} disabled={!canFill} maxLength={120} onChange={(e) => put(i, { note: e.target.value })} placeholder="What is wrong / what was done" aria-label={`Remark ${r.point}`} className="mt-1 block h-8 w-full rounded-md border border-slate-300 px-2 text-fs-13 font-normal" />}</td>
            <td className="whitespace-nowrap px-2 py-1.5 text-right"><span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label={r.point}>{[['OK', '#15803D'], ['NG', '#B91C1C'], ['NA', '#64748B']].map(([k, c]) => <button key={k} type="button" disabled={!canFill} aria-pressed={r.v === k} onClick={() => put(i, { v: k })} className="h-8 w-11 text-fs-13 font-bold" style={r.v === k ? { background: c, color: '#fff' } : { background: '#fff', color: '#334155' }}>{k}</button>)}</span></td></tr>))}</tbody></table></div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={L}>Done on<DateInput value={date} max={today} onChange={(d) => { if (d && d <= today) setDate(d); }} label="Done on" testid="pm-date" /></label>
          <label className={L}>Done by<input value={by} disabled={!canFill} maxLength={60} onChange={(e) => setBy(e.target.value)} className={inp} data-testid="pm-by" /></label>
          <label className={`${L} min-w-0 flex-1`} style={{ minWidth: 180 }}>Remark<input value={note} disabled={!canFill} maxLength={200} onChange={(e) => setNote(e.target.value)} className={inp} /></label>
        </div>
        {late > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-fs-13" data-testid="pm-late"><b className="text-amber-900">{late} day{late > 1 ? 's' : ''} late — reason of the delay *</b><PickOther value={delay} groups={[['', DELAY.map((x) => [x, x])]]} placeholder="Reason" label="Reason of the delay" testid="pm-delay" width={260} onChange={setDelay} /></div>}
      </>)}
      {err && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-900">{err}</p>}
      {!edit && <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={pdf} className={`${btn} border-red-300 bg-white text-red-700`} data-testid="pm-pdf"><FileDown size={14} /> PDF</button>
        {rec && canFill && <button type="button" disabled={busy} onClick={() => setAsk({ title: 'Take this PM back?', text: `${p.machine} · ${p.task} of ${dmy(due)} is then not done.`, ok: 'Take back', tone: 'red', onOk: () => go(() => api.delKpiRec('pm', rec.id), 'PM taken back.') })} className={`${btn} border-slate-300 bg-white text-slate-600`}><Trash2 size={14} /> Take back</button>}
        <span className="ml-auto flex gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>{canFill ? 'Cancel' : 'Close'}</button>{canFill && <button type="button" disabled={busy} onClick={save} className={`${btn} border-transparent text-white`} style={{ background: miss ? '#64748B' : '#15803D' }} data-testid="pm-save"><Check size={14} /> {rec ? 'Save changes' : 'PM done'}</button>}</span></div>}
      <ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
    </div></Popup>);
}

export default function PmTracker({ plan, machines, checks, done, today, ids = null, canFill, onSaved, right = null }) {
  const [mon, setMon] = useState(today.slice(0, 7)); const [at, setAt] = useState(null); const [only, setOnly] = useState('all');
  const [y, mo] = mon.split('-').map(Number); const nD = new Date(Date.UTC(y, mo, 0)).getUTCDate(); const start = `${mon}-01`, end = `${mon}-${nD}`;
  const go = (n) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); setMon(d.toISOString().slice(0, 7)); };
  const B = useMemo(() => pmBoard(plan, done, machines, today, start, end, ids), [plan, done, machines, today, start, end, ids?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = Array.from({ length: nD }, (_, i) => `${mon}-${String(i + 1).padStart(2, '0')}`);
  const show = (r) => only === 'all' || r.slots.some((s) => (only === 'open' ? ['over', 'today'].includes(s.st) : s.st === only));
  const W = 27; const stick = (l, bg) => ({ position: 'sticky', left: l, zIndex: 2, background: bg });
  const cell = (r, d, i) => {
    const s = r.slots.find((x) => x.due === d); const prev = [...r.slots].reverse().find((x) => x.due < d); const barEnd = prev && (prev.st === 'late' ? prev.rec.date : prev.st === 'over' ? (today < end ? today : end) : '');
    const mine = s && (s.st === 'over' || (s.st === 'late' && s.rec.date > d)); const bar = !s && barEnd && d <= barEnd ? prev : mine ? s : null; const sun = new Date(`${d}T00:00:00Z`).getUTCDay() === 0; const c = s && PM_ST[s.st];
    return (
      <td key={d} className="relative border-b border-slate-100 p-0 text-center" style={{ width: W, minWidth: W, height: 32, background: d === today ? '#DBEAFE' : sun ? '#F1F5F9' : undefined }}>
        {bar && <span aria-hidden style={{ position: 'absolute', top: 11, height: 10, left: mine ? '50%' : 0, right: d === barEnd ? '35%' : 0, background: bar.st === 'over' ? '#FCA5A5' : '#FCD34D' }} />}
        {s && <button type="button" onClick={() => setAt({ p: r.p, m: r.m, line: r.line, due: s.due, rec: s.rec })} data-testid={`pm-${r.p.machine}-${i + 1}`} data-st={s.st} aria-label={`${r.p.machine} ${r.p.task} ${dmy(d)}: ${c[0]}`}
          title={`${r.m?.name || r.p.machine} · ${r.p.task}\nPlanned ${dmy(d)} — ${c[0]}${s.days ? ` (${s.days} days)` : ''}${s.rec ? `\nDone ${dmy(s.rec.date)}${s.rec.doneBy ? ` by ${s.rec.doneBy}` : ''}${s.rec.delay ? `\nDelay: ${s.rec.delay}` : ''}${/: NG/.test(s.rec.checks || '') ? '\nNG found' : ''}` : ''}\nClick: check sheet`}
          className="relative grid place-items-center rounded-full font-extrabold leading-none hover:scale-110" style={{ width: 22, height: 22, margin: '0 auto', fontSize: 13, background: c[1], color: c[2], border: `2px solid ${s.st === 'plan' ? '#8EA3C2' : /: NG/.test(s.rec?.checks || '') ? '#7F1D1D' : c[1]}` }}>{s.st === 'plan' ? '' : c[3]}</button>}
      </td>);
  };
  const n = B.n;
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="pm-tracker">
      <div className="flex flex-wrap items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>PM tracker</b><span className="text-fs-12 text-slate-500">click a point: the check sheet opens and is filled there</span><span className="ml-auto flex flex-wrap items-center gap-1.5">{right}
        <span className="inline-flex items-center gap-1"><button type="button" aria-label="Month before" onClick={() => go(-1)} className={`${btn} border-slate-300 bg-white px-2`}><ChevronLeft size={15} /></button><b className="min-w-[130px] text-center text-fs-14" data-testid="pm-month">{MON[mo - 1]} {y}</b><button type="button" aria-label="Month after" onClick={() => go(1)} className={`${btn} border-slate-300 bg-white px-2`}><ChevronRight size={15} /></button></span></span></div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
        {[['all', `All ${n.plan}`, NAVY], ['done', `Done on time ${n.done}`, PM_ST.done[1]], ['late', `Done late ${n.late}`, PM_ST.late[1]], ['over', `Late, not done ${n.over}`, PM_ST.over[1]], ['today', `Due today ${n.today}`, PM_ST.today[1]], ['plan', `Planned ${n.next}`, '#64748B']].map(([k, t, c]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? 'all' : k)} data-testid={`pm-f-${k}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-fs-13 font-bold" style={only === k ? { background: c, borderColor: c, color: '#fff' } : { borderColor: '#CBD5E1', background: '#fff', color: '#334155' }}><i aria-hidden style={{ width: 9, height: 9, borderRadius: 9, background: only === k ? '#fff' : c }} />{t}</button>)}
        {n.pct != null && <span className="ml-auto text-fs-13 font-bold text-slate-600">PM done up to today <b className="font-mono text-fs-16" style={{ color: n.pct >= 95 ? '#15803D' : '#B91C1C' }}>{n.pct.toFixed(0)}%</b></span>}
      </div>
      {!plan.length ? <p className="mt-3 text-fs-14 text-amber-800">No PM plan yet — add it on Maintenance → Entry (PM plan), or with Export → fill → Import. The tracker then shows every planned day.</p> : (
        <div className="mt-2 overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 620 }}><table className="border-collapse text-fs-12" style={{ minWidth: '100%' }} aria-label={`PM tracker ${MON[mo - 1]} ${y}`}>
          <thead><tr>{[['Machine', 170, 0], ['PM task', 130, 170]].map(([h, w, l]) => <th key={h} className="px-2 py-1.5 text-left font-bold text-white" style={{ ...stick(l, NAVY), color: '#fff', top: 0, zIndex: 4, minWidth: w, width: w }}>{h}</th>)}<th className="px-1 text-center font-bold text-white" style={{ position: 'sticky', top: 0, zIndex: 3, background: NAVY, color: '#fff' }}>Every</th>
            {days.map((d) => <th key={d} className="p-0 text-center font-mono font-bold" style={{ position: 'sticky', top: 0, zIndex: 3, background: d === today ? '#1D4ED8' : NAVY, color: '#fff', width: W, minWidth: W }}>{d.slice(8)}</th>)}</tr></thead>
          <tbody>{B.groups.map((g) => { const rows = g.rows.filter(show); if (!rows.length) return null; return (
            <React.Fragment key={g.name}>
              <tr><td colSpan={3 + nD} className="px-2 py-1 font-extrabold" style={{ background: '#DCE6F2', color: NAVY }}><span style={{ position: 'sticky', left: 8 }}>{g.name} · {g.n.plan} planned{g.n.over ? <span style={{ color: '#B91C1C' }}> · {g.n.over} late, not done</span> : ''}{g.n.pct != null ? ` · ${g.n.pct.toFixed(0)}% done` : ''}</span></td></tr>
              {rows.map((r, k) => <tr key={`${r.p.machine}|${r.p.task}|${k}`}><td className="border-b border-slate-100 px-2 font-bold" style={{ ...stick(0, '#fff'), maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${r.m?.name || ''} ${r.p.machine}`}>{r.m?.name || r.p.machine}</td><td className="border-b border-slate-100 px-2" style={{ ...stick(170, '#fff'), maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', borderRight: '1px solid #CBD5E1' }} title={r.p.task}>{r.p.task}</td><td className="whitespace-nowrap border-b border-slate-100 px-1 text-center text-slate-600" title={everyText(r.p.freqDays)}>{({ 1: 'Day', 7: 'Week', 30: 'Month', 90: '3 mth', 180: '6 mth', 365: 'Year' })[r.p.freqDays] || `${r.p.freqDays} d`}</td>{days.map((d, i) => cell(r, d, i))}</tr>)}
            </React.Fragment>); })}
            {!B.groups.some((g) => g.rows.some(show)) && <tr><td colSpan={3 + nD} className="px-3 py-3 text-slate-500">Nothing here in {MON[mo - 1]}.</td></tr>}</tbody></table></div>)}
      {at && <PmSheet key={`${at.p.machine}|${at.p.task}|${at.due}`} at={at} checks={checks} canFill={canFill} today={today} onClose={() => setAt(null)} onSaved={onSaved} />}
    </section>);
}
