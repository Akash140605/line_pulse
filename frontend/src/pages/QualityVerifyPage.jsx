import DateField from '../components/DateField';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RW_DEPTS, rwDept, rwKeep } from '../utils/reworkLists';
import { CheckCircle2, XCircle, RotateCcw, RefreshCw, ChevronLeft, ChevronRight, ShieldCheck, PencilLine, Plus, Trash2 } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import ModelPicker from '../components/ModelPicker';
import { normReasons } from '../components/OleParts';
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
const FIELDS = ['station', 'model', 'reason', 'dept', 'qty', 'dismantle', 'cat', 'cause', 'action', 'opfb'];
const toDraft = (rows) => rows.map((x) => ({ ...Object.fromEntries(FIELDS.map((f) => [f, x[f] == null ? '' : String(x[f])])), kind: x.kind === 'Rejection' ? 'Rejection' : 'Rework', dept: rwKeep(x.dept) }));   // 07-12-2026: no Quality etc. kept as a default
const ein = 'h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-fs-13 focus:outline-none focus:ring-2 focus:ring-blue-500';

/** 07-12-2026: the rows of one hour, editable on the verification page (Type, Station, Model, Defect, Department, Qty …) */
function RowEditor({ rows, setRows, line, reasons }) {
  const stations = (reasons.station || []).map((x) => x.reason);
  const listed = new Map([...(reasons.rework || []), ...(reasons.reject || [])].map((x) => [String(x.reason).toLowerCase(), x]));
  const depts = RW_DEPTS;   // 07-12-2026: only the plant's nine departments
  const set = (i, k, v) => setRows((a) => a.map((x, j) => {
    if (j !== i) return x;
    const o = { ...x, [k]: v };
    // a defect from the list brings its department (unless one was chosen for this row)
    if (k === 'reason') { const m = listed.get(String(v).trim().toLowerCase()); if (m && (!x.dept || x.deptAuto)) { o.dept = rwDept(m.dept); o.deptAuto = true; } }
    if (k === 'dept') o.deptAuto = false;
    return o;
  }));
  return (
    <div className="flex flex-col gap-2" data-testid="qv-editor">
      <datalist id="qv-def">{[...listed.values()].map((x) => <option key={x.reason} value={x.reason} />)}</datalist>
      {rows.map((x, i) => {
        const V = (v, l, node, req = false) => <div className="lp-qf" data-v={v} style={v === 'of' ? { gridColumn: '1 / -1' } : undefined}><span className="lp-qf-l"><span>{l}{req && <b aria-hidden> *</b>}</span></span>{node}</div>;
        return (
          <div key={i} className="lp-vrow" data-testid="qv-erow">
            {V('ty', 'Type', <select aria-label={`Row ${i + 1} type`} value={x.kind} onChange={(e) => set(i, 'kind', e.target.value)} className={ein}><option>Rework</option><option>Rejection</option></select>)}
            {V('st', 'Station', (
              <select aria-label={`Row ${i + 1} station`} value={x.station} onChange={(e) => set(i, 'station', e.target.value)} className={`${ein} ${x.station ? '' : 'border-amber-400'}`}>
                <option value="">Station…</option>
                {[...new Set([...stations, x.station].filter(Boolean))].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>), true)}
            {V('mo', 'Model', <ModelPicker label={`Row ${i + 1} model`} value={x.model} onChange={(m) => set(i, 'model', m)} line={line} className={`${ein} ${x.model ? '' : 'border-amber-400'}`} />, true)}
            {V('de', 'Defect', <input aria-label={`Row ${i + 1} defect`} list="qv-def" value={x.reason} maxLength={60} placeholder="Pick or write the defect" onChange={(e) => set(i, 'reason', e.target.value)} className={`${ein} font-semibold ${x.reason.trim() ? '' : 'border-amber-400'}`} />, true)}
            {V('dp', 'Department', <select aria-label={`Row ${i + 1} department`} value={x.dept} onChange={(e) => set(i, 'dept', e.target.value)} className={`${ein} ${x.dept ? '' : 'border-amber-400'}`}><option value="">Department…</option>{[...new Set([...depts, x.dept].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}</select>)}
            {V('qt', 'Qty', <input aria-label={`Row ${i + 1} qty`} type="number" min="1" inputMode="numeric" value={x.qty} onChange={(e) => set(i, 'qty', e.target.value)} className={`${ein} text-right font-mono font-bold ${Number(x.qty) > 0 ? '' : 'border-amber-400'}`} />, true)}
            {V('ds', 'Dismantled', <input aria-label={`Row ${i + 1} dismantled`} type="number" min="0" inputMode="numeric" value={x.dismantle} placeholder="0" onChange={(e) => set(i, 'dismantle', e.target.value)} className={`${ein} text-right font-mono ${Number(x.dismantle) > Number(x.qty) ? 'border-red-500 bg-red-50' : ''}`} />)}
            <button type="button" data-v="x" aria-label={`Remove row ${i + 1}`} title="Remove this row" onClick={() => setRows((a) => a.filter((_, j) => j !== i))} className="lp-vrow-del grid h-9 w-9 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} /></button>
            {V('rc', 'Root cause', <input aria-label={`Row ${i + 1} root cause`} value={x.cause} maxLength={200} placeholder="Why did it happen?" onChange={(e) => set(i, 'cause', e.target.value)} className={ein} />)}
            {V('ac', 'Action taken', <input aria-label={`Row ${i + 1} action`} value={x.action} maxLength={200} placeholder="What was done to fix it?" onChange={(e) => set(i, 'action', e.target.value)} className={ein} />)}
            {V('of', 'Operator feedback', <input aria-label={`Row ${i + 1} operator feedback`} value={x.opfb || ''} maxLength={200} placeholder="What did the operator say?" onChange={(e) => set(i, 'opfb', e.target.value)} className={ein} />)}
          </div>
        );
      })}
      <button type="button" data-testid="qv-addrow" onClick={() => setRows((a) => [...a, { kind: a[a.length - 1]?.kind || 'Rework', station: a[a.length - 1]?.station || '', model: a[a.length - 1]?.model || '', reason: '', dept: '', qty: '1', dismantle: '', cat: '', cause: '', action: '', opfb: '' }])}
        className="inline-flex h-9 w-fit items-center gap-1.5 rounded-md px-2 text-fs-13 font-bold text-blue-700 hover:bg-blue-50"><Plus size={15} aria-hidden /> Add row</button>
    </div>
  );
}

const TONE = { amber: 'bg-amber-100 text-amber-900 border-amber-300', green: 'bg-emerald-100 text-emerald-900 border-emerald-300', red: 'bg-red-100 text-red-900 border-red-300' };

export default function QualityVerifyPage({ canVerify = true }) {
  const me = useAuth();
  const isAdmin = me?.role === 'admin' || !me;
  const today = serverToday();
  const [date, setDate] = useState(today);
  const [line, setLine] = useState('all');
  const [show, setShow] = useState('todo');
  const [data, setData] = useState({ entries: {}, verify: {}, reasons: normReasons(null) });
  const [editAt, setEditAt] = useState(null);   // 07-12-2026: key of the hour being corrected
  const [draft, setDraft] = useState([]);
  const [fixNote, setFixNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [wrongAt, setWrongAt] = useState(null);   // key of the hour whose "wrong" note is being written
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try { const e = await api.oleEntries(date, date); setData({ entries: e?.entries || {}, verify: e?.verify || {}, reasons: normReasons(e?.reasons) }); }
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
      setData((d) => {
        const v = { ...d.verify }; for (const [k, x] of Object.entries(j?.items || {})) { if (x) v[k] = x; else delete v[k]; }
        const en = { ...d.entries }; for (const [k, x] of Object.entries(j?.entries || {})) if (x) en[k] = x;   // a corrected hour
        return { ...d, verify: v, entries: en };
      });
      setMsg(done); setWrongAt(null); setNote(''); setEditAt(null);
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  const it = (r, status, n = '') => ({ date: r.date, line: Number(r.line), hour: r.hour, status, note: n });
  const startEdit = (r) => { setEditAt(r.key); setDraft(toDraft(r.rows)); setFixNote(''); setWrongAt(null); setErr(''); };
  const saveFix = (r) => {
    const bad = draft.findIndex((x) => !x.station || !String(x.model).trim() || !x.reason.trim() || !(Number(x.qty) > 0));
    if (bad >= 0) { setErr(`Row ${bad + 1}: fill station, model, defect and qty (or remove the row).`); return; }
    if (draft.some((x) => Number(x.qty) > 0 && !String(x.dept || '').trim())) { setErr('Choose the department of every row.'); return; }
    if (draft.some((x) => Number(x.dismantle) > Number(x.qty))) { setErr('Dismantled qty cannot be more than the qty of the row.'); return; }
    const row = (x) => ({ station: x.station, model: String(x.model).trim(), reason: x.reason.trim(), dept: x.dept.trim(), qty: Number(x.qty), ...(Number(x.dismantle) > 0 ? { dismantle: Number(x.dismantle) } : {}), ...(x.cat ? { cat: x.cat } : {}), ...(x.cause.trim() ? { cause: x.cause.trim() } : {}), ...(x.action.trim() ? { action: x.action.trim() } : {}), ...(String(x.opfb || '').trim() ? { opfb: x.opfb.trim() } : {}) });
    const fix = { rework: draft.filter((x) => x.kind === 'Rework').map(row), rejects: draft.filter((x) => x.kind === 'Rejection').map(row) };
    send([{ ...it(r, 'ok', fixNote.trim() || 'Corrected on verification'), fix }], `Line ${r.line} ${p2(r.hour)}:00 corrected and verified.`);
  };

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
        <DateField aria-label="Date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={fieldCls} />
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
            <div className="px-4 py-3">
              {editAt === r.key ? (
                <RowEditor rows={draft} setRows={setDraft} line={r.line} reasons={data.reasons} />
              ) : r.noQ ? (
                <p className="text-fs-14 font-semibold text-emerald-800">“No defects” in this hour</p>
              ) : (
                <div className="flex flex-col gap-2" aria-label={`Line ${r.line} ${p2(r.hour)}:00 entries`}>
                  {r.rows.map((x, i) => {
                    const rc = [x.cause, x.action].filter(Boolean).join(' → ');
                    const F = (a, l, v, cls = '') => (
                      <div className="lp-vf" data-a={a} style={a === 'of' ? { gridColumn: '1 / -1' } : undefined}><span className="lp-vf-l">{l}</span><span className={`lp-vf-v ${cls}`}>{v}</span></div>
                    );
                    return (
                      <div key={i} className={`lp-vcard ${/rej/i.test(x.kind) ? 'is-rej' : ''}`} data-testid="qv-row">
                        <div className="lp-vcard-hd">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full lp-vnum text-fs-12 font-extrabold text-white">{i + 1}</span>
                          <b className="text-fs-14 text-slate-900">{x.kind}</b>
                          {x.station ? <span className="truncate text-fs-13 text-slate-500">{x.station}</span> : null}
                        </div>
                        {F('mo', 'Model', x.model || '—', 'font-mono')}
                        {F('de', 'Defect', <>{x.reason || '—'}{x.cat ? <small className="block text-fs-12 font-normal text-slate-500">{x.cat}</small> : null}</>, 'font-bold text-slate-900')}
                        {F('dp', 'Department', x.dept || '—')}
                        {F('qt', 'Qty', nf(Number(x.qty) || 0), 'font-mono text-fs-18 font-extrabold')}
                        {F('dm', 'Dismantled', Number(x.dismantle) > 0 ? nf(Number(x.dismantle)) : '—', 'font-mono')}
                        {rc ? F('rc', 'Root cause / action', rc, 'font-normal text-slate-700') : null}
                        {x.opfb ? F('of', 'Operator feedback', x.opfb, 'font-normal text-slate-700') : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <footer className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2">
              {r.v && r.state !== 'pending' && (
                <span className="text-fs-13 text-slate-600" data-testid="qv-by">
                  {r.state === 'changed' ? 'Was verified by ' : r.state === 'wrong' ? 'Marked wrong by ' : 'Verified by '}<b className="text-slate-900">{r.v.by}</b>{r.v.at ? ` · ${atTxt(r.v.at)}` : ''}
                  {r.v.note && <span className={`ml-1 font-semibold ${r.state === 'wrong' ? 'text-red-800' : ''}`}>— “{r.v.note}”</span>}
                </span>
              )}
              {r.fixedBy && <span className="text-fs-13 text-blue-800" data-testid="qv-fixed">Corrected by <b>{r.fixedBy}</b>{r.fixedAt ? ` · ${atTxt(r.fixedAt)}` : ''}</span>}
              {canVerify && (r.own ? (
                <span className="ml-auto text-fs-13 font-semibold text-slate-500">Your own entry — another person verifies it</span>
              ) : editAt === r.key ? (
                <div className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
                  <input aria-label="What was corrected" value={fixNote} maxLength={300} onChange={(e) => setFixNote(e.target.value)} placeholder="What was corrected? (optional)"
                    className="h-9 min-w-[14rem] flex-1 rounded-md border border-slate-300 px-2 text-fs-14 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  <button type="button" data-testid="qv-fixsave" disabled={busy} onClick={() => saveFix(r)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-fs-13 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={15} aria-hidden /> Save correction &amp; verify</button>
                  <button type="button" onClick={() => setEditAt(null)} className="h-9 rounded-md border border-slate-300 px-3 text-fs-13 font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                </div>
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
                  <button type="button" data-testid="qv-edit" disabled={busy} onClick={() => startEdit(r)} title="Correct the rows of this hour here, then save it as verified"
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-blue-600 bg-white px-3 text-fs-13 font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"><PencilLine size={15} aria-hidden /> Edit</button>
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
