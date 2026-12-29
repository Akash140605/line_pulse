import React, { useMemo, useState } from 'react';
import { Camera, FileDown, PenLine } from 'lucide-react';
import { api } from '../api';
import { useAuth } from './AuthGate';
import { RcaDialog, lossFacts } from '../pages/RcaPage';
import { issuesOf } from '../utils/ole';
import { capaList } from '../utils/mnt';
import { capaPdf, capaFileName, downloadBlob, withContainment } from '../utils/capaForm';
import { savedUi } from '../hooks/useUiSettings';

/**
 * 28-12-2026 (plant: "breakdown ke respect me CAPA bharne ka option idhar bhi aaye, line walon ne jo bhara woh dikhao; maintenance ke
 * format me PDF, image ke saath"): one row for every breakdown with its CAPA. The record is the one of the CAPA pages (a line's loss has one
 * CAPA, wherever it is filled); a Maintenance ticket gets its own.
 */
const NAVY = '#1F3864'; const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '—');
const ST = { pending: ['Not filled', '#FEF2F2', '#B91C1C'], open: ['Filled, action open', '#FFFBEB', '#92400E'], overdue: ['Action late', '#FEE2E2', '#991B1B'], closed: ['Closed', '#ECFDF5', '#166534'] };
const btn = 'inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border px-2.5 text-fs-13 font-bold disabled:opacity-40';
/** what the line wrote with a loss beside its reason (note, part, owner) and what Maintenance answered to it (Solve) */
export function wroteOf(entries, ans, i) {
  const pre = `${i.date}|${Number(i.line)}|`, S = new Set(), F = lossFacts(entries, i); let owner = F.owner;
  for (const [k, e] of Object.entries(entries || {})) if (k.startsWith(pre)) for (const x of [...(e?.losses || []), ...(e?.stops || [])]) {
    if ((x.reason || 'Not given') !== i.reason) continue; [x.cause, x.note || x.remark, x.part && `Part: ${x.part}`, e.note].forEach((t) => t && S.add(String(t).trim())); owner = owner || x.owner || '';
  }
  const done = Object.entries(ans || {}).filter(([k, a]) => k.startsWith(pre) && k.split('|')[3] === i.reason.replace(/\|/g, '/') && a?.action).map(([, a]) => a.action);
  return { cause: [...S].join(' · '), action: F.action || [...new Set(done)].join(' · '), owner };
}
/** the breakdowns of a period with their CAPA */
export function useCapaRows({ R, entries, rca, tickets, today, ids, start, end, ans = null }) {
  return useMemo(() => (R ? capaList({ issues: issuesOf(R.days), tickets: (tickets || []).filter((t) => (!ids || ids.includes(String(t.line))) && t.date >= start && t.date <= end), rca, facts: (i) => wroteOf(entries, ans, i), today }) : null), [R, entries, rca, tickets, today, start, end, ans, ids?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
}
export const CapaChip = ({ st }) => <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-fs-12 font-extrabold" style={{ background: ST[st][1], color: ST[st][2] }}>{ST[st][0]}</span>;
const recOf = (r) => withContainment(r.rec, { action: r.wrote.action });
export function CapaOpen({ row, canFill, onClose, onSaved, mnt = true }) {
  const me = useAuth(); return <RcaDialog mnt={mnt} i={row} x={row.rec} canWrite={canFill} isAdmin={me?.role === 'admin'} onClose={onClose} onSaved={onSaved} />;
}
export default function MntCapa({ rows, canFill, reload, title = 'CAPA of the breakdowns', mnt = true, noun = 'breakdown', file = 'Maintenance' }) {
  const [st, setSt] = useState('all'); const [at, setAt] = useState(null); const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const n = (k) => (rows || []).filter((r) => r.st === k).length; const shown = (rows || []).filter((r) => st === 'all' || r.st === st); const filled = shown.filter((r) => r.rec);
  const pdf = async (list, name, key) => { setBusy(key); setErr(''); try { downloadBlob(await capaPdf(list.map(recOf), savedUi().capa, api.fileUrl, { mnt }), name); } catch (e) { setErr(`PDF could not be made: ${e.message}`); } setBusy(''); };
  const th = 'whitespace-nowrap px-2 py-2 text-left text-fs-12 font-bold', td = 'border-b border-slate-100 px-2 py-1.5 align-top text-fs-13'; const two = { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' };
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="mnt-capa">
      <div className="flex flex-wrap items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>{title}</b><span className="text-fs-12 text-slate-500">what the line wrote is filled in already; add the root cause, action and photos</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">{[['all', `All ${rows?.length || 0}`], ...Object.entries(ST).map(([k, [t]]) => [k, `${t} ${n(k)}`])].map(([k, t]) => <button key={k} type="button" aria-pressed={st === k} onClick={() => setSt(k)} className={btn} style={st === k ? { background: NAVY, borderColor: NAVY, color: '#fff' } : { borderColor: '#CBD5E1', background: '#fff', color: ST[k]?.[2] || '#334155' }}>{t}</button>)}
          <button type="button" disabled={!filled.length || !!busy} onClick={() => pdf(filled, `${file}_CAPA_${filled.length}.pdf`, 'all')} className={`${btn} border-red-300 bg-white text-red-700`} data-testid="mc-pdfall"><FileDown size={14} /> {busy === 'all' ? 'Making…' : `PDF (${filled.length})`}</button></span></div>
      {err && <p role="alert" className="mt-2 text-fs-13 font-bold text-red-700">{err}</p>}
      <div className="mt-2 overflow-auto" style={{ maxHeight: 460 }}><table className="w-full border-collapse" style={{ minWidth: 1000 }}><thead><tr>{['Date', 'Line', mnt ? 'Breakdown' : 'Loss', 'Min', 'Written by the line', 'Root cause', 'Action · who · by when', 'CAPA', ''].map((h, i) => <th key={i} className={th} style={{ background: NAVY, color: '#fff', position: 'sticky', top: 0, zIndex: 1 }}>{h}</th>)}</tr></thead><tbody>
        {shown.map((r) => { const c = r.rec, ph = (c?.evidence || []).length; return (
          <tr key={r.key}><td className={`${td} whitespace-nowrap font-semibold`}>{dmy(r.date)}</td><td className={td}>{r.line}</td><td className={`${td} font-bold`}>{r.reason}<div className="text-fs-12 font-normal text-slate-500">{r.kind === 'bd' ? `Ticket · ${r.time.join(', ')}` : r.hours.map((h) => `${h}–${h + 1}`).join(', ')}{r.models?.length ? ` · ${r.models.join(', ')}` : ''}</div></td><td className={`${td} text-right font-mono font-bold`}>{Math.round(r.value)}</td>
            <td className={td} style={{ maxWidth: 210 }}><div style={two}>{r.wrote.cause || r.wrote.action ? <>{r.wrote.cause && <div>{r.wrote.cause}</div>}{r.wrote.action && <div className="text-slate-600">Done: {r.wrote.action}</div>}</> : <span className="text-slate-400">only the reason</span>}</div></td>
            <td className={td} style={{ maxWidth: 210 }}><div style={two}>{c?.rootCause || <span className="text-slate-400">—</span>}</div></td><td className={td} style={{ maxWidth: 240 }}>{c ? <><div style={two}>{c.action}</div><div className="text-fs-12 text-slate-500">{[c.owner, c.targetDate && dmy(c.targetDate)].filter(Boolean).join(' · ')}</div></> : <span className="text-slate-400">—</span>}</td>
            <td className={td}><CapaChip st={r.st} />{ph > 0 && <span className="ml-1 inline-flex items-center gap-0.5 text-fs-12 font-bold text-slate-600"><Camera size={13} aria-hidden /> {ph}</span>}</td>
            <td className={`${td} whitespace-nowrap text-right`}><button type="button" onClick={() => setAt(r)} className={`${btn} border-transparent text-white`} style={{ background: c || !canFill ? '#475569' : NAVY }} data-testid="mc-open"><PenLine size={13} /> {c || !canFill ? 'Open' : 'Fill CAPA'}</button> {c && <button type="button" disabled={!!busy} onClick={() => pdf([r], capaFileName(c), r.key)} className={`${btn} border-red-300 bg-white text-red-700`} data-testid="mc-pdf"><FileDown size={13} /> {busy === r.key ? '…' : 'PDF'}</button>}</td></tr>); })}
        {!shown.length && <tr><td colSpan={9} className={`${td} text-slate-500`}>{rows ? `No ${noun} here in this period.` : 'Reading…'}</td></tr>}
      </tbody></table></div>
      {at && <CapaOpen mnt={mnt} row={at} canFill={canFill} onClose={() => setAt(null)} onSaved={async () => { setAt(null); await reload(); }} />}
    </section>);
}
