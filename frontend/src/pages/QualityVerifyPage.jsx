import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw, RefreshCw, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import HeaderBar, { segGroup, segBtn, arrowBtn, fieldCls } from '../components/HeaderBar';
import { dmy, p2, nf } from '../components/OleParts';
import { serverToday } from '../utils/serverTime';
import { verifyRows, verifyCounts, filterVerify, VSTATE } from '../utils/qVerify';

/**
 * 07-12-2026: Quality verification — after the Quality entry, a second person checks every hour that was filled
 * (rejection / rework rows, or "No defects"): ✓ Correct, or ✗ Wrong with a note (the Quality entry then shows the note
 * so the filler corrects it). An hour edited after it was verified comes back as "Changed — verify again".
 * Server: ole.php action 'verify' (lib/oleverify.php); one's own entry is verified by another person (the admin may).
 */
const addDays = (d, n) => { const t = new Date(`${d}T12:00:00`); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
const atTxt = (s) => (s ? `${dmy(String(s).slice(0, 10))} ${String(s).slice(11, 16)}` : '');
const TONE = { amber: 'bg-amber-100 text-amber-900 border-amber-300', green: 'bg-emerald-100 text-emerald-900 border-emerald-300', red: 'bg-red-100 text-red-900 border-red-300' };

export default function QualityVerifyPage({ canVerify = true }) {
  const me = useAuth();
  const isAdmin = me?.role === 'admin' || !me;
  const today = serverToday();
  const [date, setDate] = useState(today);
  const [line, setLine] = useState('all');
  const [show, setShow] = useState('todo');
  const [data, setData] = useState({ entries: {}, verify: {} });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [wrongAt, setWrongAt] = useState(null);   // key of the hour whose "wrong" note is being written
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try { const e = await api.oleEntries(date, date); setData({ entries: e?.entries || {}, verify: e?.verify || {} }); }
    catch (x) { setErr(`Entries could not be read: ${x.message}`); }
    finally { setBusy(false); }
  }, [date]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const all = useMemo(() => verifyRows(data.entries, data.verify, { lines: line === 'all' ? LINE_IDS : [line], me: isAdmin ? '' : me?.user || '' }), [data, line, me, isAdmin]);
  const C = verifyCounts(all);
  const rows = filterVerify(all, show);
  const bulk = all.filter((r) => (r.state === 'pending' || r.state === 'changed') && !r.own);

  const send = async (items, done) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const j = await api.saveOleVerify(items);
      setData((d) => { const v = { ...d.verify }; for (const [k, x] of Object.entries(j?.items || {})) { if (x) v[k] = x; else delete v[k]; } return { ...d, verify: v }; });
      setMsg(done); setWrongAt(null); setNote('');
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  const it = (r, status, n = '') => ({ date: r.date, line: Number(r.line), hour: r.hour, status, note: n });

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="qverify-page">
      <HeaderBar label="Quality verification filters">
        <div className={segGroup} role="group" aria-label="Line">
          {['all', ...LINE_IDS].map((l) => <button key={l} type="button" aria-pressed={line === l} onClick={() => setLine(l)} className={segBtn(line === l, 'navy')}>{l === 'all' ? 'All lines' : `Line ${l}`}</button>)}
        </div>
        <div className={segGroup} role="group" aria-label="Day">
          <button type="button" aria-pressed={date === today} onClick={() => setDate(today)} className={segBtn(date === today, 'navy')}>Today</button>
          <button type="button" aria-pressed={date === addDays(today, -1)} onClick={() => setDate(addDays(today, -1))} className={segBtn(date === addDays(today, -1), 'navy')}>Yesterday</button>
        </div>
        <button type="button" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} className={arrowBtn}><ChevronLeft size={16} /></button>
        <input type="date" aria-label="Date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={fieldCls} />
        <button type="button" aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} className={arrowBtn}><ChevronRight size={16} /></button>
        <button type="button" onClick={load} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-semibold text-slate-700 hover:bg-slate-100"><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> Refresh</button>
      </HeaderBar>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 rounded-t-xl bg-dixon-navy px-4 py-2.5 text-white">
          <ShieldCheck size={18} aria-hidden />
          <h2 className="text-fs-16 font-extrabold uppercase tracking-wide">Quality verification · {dmy(date)}</h2>
          {canVerify && bulk.length > 0 && (
            <button type="button" data-testid="qv-all" disabled={busy} onClick={() => send(bulk.map((r) => it(r, 'ok')), `${bulk.length} hour${bulk.length > 1 ? 's' : ''} verified.`)}
              className="ml-auto inline-flex h-8 items-center gap-1.5 rounded border border-white/40 bg-white px-3 text-fs-13 font-bold text-dixon-navy hover:bg-emerald-50">
              <CheckCircle2 size={15} className="text-emerald-700" aria-hidden /> Verify all {bulk.length} as correct</button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-4" role="group" aria-label="Show">
          {[['todo', 'To verify', C.todo, 'text-amber-700'], ['wrong', 'Marked wrong', C.wrong, 'text-red-700'], ['ok', 'Verified', C.ok, 'text-emerald-700'], ['all', 'All filled hours', C.all, 'text-slate-900']].map(([k, l, n, tc]) => (
            <button key={k} type="button" data-testid={`qv-show-${k}`} aria-pressed={show === k} onClick={() => setShow(k)}
              className={`bg-white px-4 py-2.5 text-left hover:bg-slate-50 ${show === k ? 'shadow-[inset_0_-3px_0_#1F3864]' : ''}`}>
              <span className="block text-fs-12 font-bold uppercase tracking-wide text-slate-500">{l}</span>
              <span className={`text-fs-24 font-extrabold tabular-nums ${tc}`}>{n}</span>
            </button>
          ))}
        </div>
        {!canVerify && <p className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-fs-13 text-slate-600">This login can see the verification, not mark it.</p>}
        {err && <p role="alert" className="border-t border-red-200 bg-red-50 px-4 py-2 text-fs-14 font-semibold text-red-800">{err}</p>}
        {msg && !err && <p role="status" className="border-t border-emerald-200 bg-emerald-50 px-4 py-2 text-fs-14 font-semibold text-emerald-800">{msg}</p>}
      </section>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-fs-15 text-slate-500" data-testid="qv-empty">
          {busy ? 'Reading…' : show === 'todo' ? (C.all ? '✓ Everything filled on this day is verified.' : 'Nothing filled in the Quality entry on this day yet.') : 'No hour here.'}
        </p>
      ) : rows.map((r) => {
        const S = VSTATE[r.state];
        return (
          <article key={r.key} data-testid="qv-hour" data-key={r.key} data-state={r.state} className={`rounded-xl border bg-white shadow-sm ${r.state === 'wrong' ? 'border-red-300' : r.state === 'ok' ? 'border-emerald-300' : 'border-slate-200'}`}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-2">
              <span className="text-fs-15 font-extrabold text-slate-900">Line {r.line} · {p2(r.hour)}:00–{p2(r.hour + 1)}:00</span>
              <span className="text-fs-13 text-slate-600">Entered by <b className="text-slate-900">{r.by || '—'}</b>{r.at ? ` · ${atTxt(r.at)}` : ''}</span>
              <span className={`ml-auto rounded-full border px-2.5 py-0.5 text-fs-12 font-extrabold ${TONE[S.tone]}`} data-testid="qv-state">{S.label}</span>
            </header>
            <div className="overflow-x-auto px-4 py-2">
              {r.noQ ? (
                <p className="text-fs-14 font-semibold text-emerald-800">“No defects” in this hour</p>
              ) : (
                <table className="w-full text-fs-14" aria-label={`Line ${r.line} ${p2(r.hour)}:00 entries`}>
                  <thead><tr className="text-left text-fs-12 uppercase tracking-wide text-slate-500">
                    {['Type', 'Station', 'Model', 'Defect', 'Department', 'Qty', 'Dismantled', 'Root cause / action'].map((h) => <th key={h} className={`whitespace-nowrap py-1 pr-4 font-bold ${h === 'Qty' || h === 'Dismantled' ? 'text-right' : ''}`}>{h}</th>)}
                  </tr></thead>
                  <tbody>{r.rows.map((x, i) => (
                    <tr key={i} className="border-t border-slate-100 align-top">
                      <td className="whitespace-nowrap py-1.5 pr-4 font-semibold">{x.kind}</td>
                      <td className="py-1.5 pr-4">{x.station || '—'}</td>
                      <td className="py-1.5 pr-4 font-mono font-semibold">{x.model || '—'}</td>
                      <td className="py-1.5 pr-4 font-bold text-slate-900">{x.reason || '—'}{x.cat ? <span className="block text-fs-12 font-normal text-slate-500">{x.cat}</span> : null}</td>
                      <td className="py-1.5 pr-4">{x.dept || '—'}</td>
                      <td className="py-1.5 pr-4 text-right font-mono font-extrabold">{nf(Number(x.qty) || 0)}</td>
                      <td className="py-1.5 pr-4 text-right font-mono">{Number(x.dismantle) > 0 ? nf(Number(x.dismantle)) : '—'}</td>
                      <td className="py-1.5 pr-4 text-fs-13 text-slate-600">{[x.cause, x.action].filter(Boolean).join(' → ') || '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
            <footer className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2">
              {r.v && r.state !== 'pending' && (
                <span className="text-fs-13 text-slate-600" data-testid="qv-by">
                  {r.state === 'changed' ? 'Was verified by ' : r.state === 'wrong' ? 'Marked wrong by ' : 'Verified by '}<b className="text-slate-900">{r.v.by}</b>{r.v.at ? ` · ${atTxt(r.v.at)}` : ''}
                  {r.v.note && <span className={`ml-1 font-semibold ${r.state === 'wrong' ? 'text-red-800' : ''}`}>— “{r.v.note}”</span>}
                </span>
              )}
              {canVerify && (r.own ? (
                <span className="ml-auto text-fs-13 font-semibold text-slate-500">Your own entry — another person verifies it</span>
              ) : wrongAt === r.key ? (
                <div className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
                  <input aria-label="What is wrong" autoFocus value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="What is wrong? e.g. qty is 3, model is 70DLIM 5"
                    onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) send([it(r, 'wrong', note.trim())], `Line ${r.line} ${p2(r.hour)}:00 marked wrong.`); if (e.key === 'Escape') setWrongAt(null); }}
                    className="h-9 min-w-[16rem] flex-1 rounded-md border border-red-300 px-2 text-fs-14 focus:outline-none focus:ring-2 focus:ring-red-400" />
                  <button type="button" disabled={busy || !note.trim()} onClick={() => send([it(r, 'wrong', note.trim())], `Line ${r.line} ${p2(r.hour)}:00 marked wrong.`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-red-600 px-3 text-fs-13 font-bold text-white hover:bg-red-700 disabled:opacity-50">Save — wrong</button>
                  <button type="button" onClick={() => setWrongAt(null)} className="h-9 rounded-md border border-slate-300 px-3 text-fs-13 font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                </div>
              ) : (
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {r.state !== 'ok' && <button type="button" data-testid="qv-ok" disabled={busy} onClick={() => send([it(r, 'ok')], `Line ${r.line} ${p2(r.hour)}:00 verified.`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-fs-13 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={15} aria-hidden /> Correct</button>}
                  {r.state !== 'wrong' && <button type="button" data-testid="qv-wrong" disabled={busy} onClick={() => { setWrongAt(r.key); setNote(''); }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-400 bg-white px-3 text-fs-13 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle size={15} aria-hidden /> Wrong</button>}
                  {r.v && <button type="button" data-testid="qv-undo" disabled={busy} title="Take the verification back" onClick={() => send([it(r, 'clear')], `Line ${r.line} ${p2(r.hour)}:00 back to "to verify".`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RotateCcw size={14} aria-hidden /> Undo</button>}
                </div>
              ))}
            </footer>
          </article>
        );
      })}
    </div>
  );
}
