import { ddt } from '../utils/fmt';
import DateField from '../components/DateField';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Plus, Trash2, Save, Upload, ClipboardPaste, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { serverToday } from '../utils/serverTime';
import { readSheetFile } from '../utils/sheetRead';
import { parsePlan, parsePlanRows, planTotals, planSchedule } from '../utils/assemblyPlan';
import { useAllLineSettings } from '../hooks/useLineSettings';
import useDaySetups from '../hooks/useDaySetups';
import useMasterRow from '../hooks/useMasterRow';
import { masterAnyFor } from '../utils/targetMethods';
import { shiftOfDay, SHIFT_PLANT, fmtMin } from '../utils/shift';

import { ct1 } from '../utils/ct';
/**
 * 30-11-2026: Assembly plan (admin). The day's planning sheet — Line · Customer · Segment · Model Code · Model ·
 * Backlog · Fresh · Plan — typed here, pasted from Excel or read from the Excel file. Saved per day (ole.php, action
 * 'plan'). 16-12-2026: no safety qty; for PPC (a login with the page Assembly plan can save). The admin's live line card shows the day's plan next to the hour bars: plan, made so far, what should be
 * made by now and the %. Shown on the TV too (11-12-2026).
 */
const nf = (v) => Number(v || 0).toLocaleString('en-IN');
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const inp = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500';
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-fs-13 font-bold';
const blank = (line = 1) => ({ line, customer: '', segment: '', code: '', model: '', backlog: '', fresh: '', plan: '' });
const hm = (sec) => { const m = Math.round((sec || 0) / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m`; };
const clock = (min) => (min == null ? '—' : `${fmtMin(((Math.round(min) % 1440) + 1440) % 1440)}${min >= 1440 ? ' (next day)' : ''}`);
/** the Model master cycle of a plan row: by its material code first, then by the model name */
const cycleOfRow = (r) => Number(masterAnyFor({ model: r.model, company: r.customer, modelCode: r.code })?.cycle) || null;
const numOf = (v) => (v === '' || v == null ? 0 : Math.max(0, Math.round(Number(v) || 0)));

export default function AssemblyPlanPage() {
  const [date, setDate] = useState(serverToday());
  const [rows, setRows] = useState([]);
  const [saved, setSaved] = useState(null);   // the plan as on the server ({by, at} for the note)
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);       // { ok, text }
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [bad, setBad] = useState([]);
  // 16-12-2026 (plant: "safety stock hta do, simple de do, PPC ko access dunga"): no safety qty — a line's total is the sum
  // of its rows; one line at a time or all, a total row under each line, the day before / after and "copy the last plan"
  const [show, setShow] = useState('all');
  const fileRef = useRef(null);

  const load = useCallback(async (d) => {
    setBusy('Loading …'); setMsg(null); setBad([]);
    try { const r = await api.olePlan(d); setSaved(r?.plan || null); setRows((r?.plan?.rows || []).map((x) => ({ ...x }))); setDirty(false); }
    catch (x) { setMsg({ ok: false, text: String(x.message || x) }); }
    setBusy('');
  }, []);
  useEffect(() => { load(date); }, [date, load]);

  const set = (i, k, v) => { setRows((l) => l.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'line' ? { odd: undefined } : {}) } : r))); setDirty(true); };
  const take = ({ rows: got, bad: b }) => {
    setBad(b || []);
    if (!got.length) { setMsg({ ok: false, text: 'No plan rows were found. The sheet needs the columns Line · Customer · Segment · Model Code · Model · Backlog · Fresh · Plan.' }); return; }
    setRows(got); setDirty(true); setShowPaste(false); setPaste('');
    setMsg({ ok: true, text: `${got.length} rows read — check them and press Save.` });
  };
  const onFile = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return;
    if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp)$/i.test(f.name)) { setMsg({ ok: false, text: 'A picture cannot be read here (this PC has no text reader for images). Open the plan in Excel, select the table, copy it and use "Paste from Excel" — or choose the Excel file itself.' }); return; }
    try { take(parsePlanRows(await readSheetFile(f))); } catch (x) { setMsg({ ok: false, text: String(x.message || x) }); }
  };
  const planOf = (r) => (r.plan === '' || r.plan == null ? numOf(r.backlog) + numOf(r.fresh) : numOf(r.plan));
  const clean = useMemo(() => rows.filter((r) => String(r.model || '').trim()).map((r) => ({ line: Number(r.line), customer: r.customer || '', segment: r.segment || '', code: r.code || '', model: String(r.model).trim(), backlog: numOf(r.backlog), fresh: numOf(r.fresh), plan: planOf(r) })), [rows]);   // eslint-disable-line react-hooks/exhaustive-deps
  const T = useMemo(() => planTotals(clean), [clean]);
  const lineTot = (l) => T.lines[l]?.plan || 0;
  const allTot = Object.keys(T.lines).reduce((a, l) => a + lineTot(l), 0);
  // 30-11-2026: by when each line finishes its plan — plan × Model master cycle, from the shift start, lunch and tea out
  useMasterRow(null);   // keeps the Model master loaded (and this page redrawn when it arrives)
  const settings = useAllLineSettings(LINE_IDS);
  const daySetups = useDaySetups(date);
  const shiftOf = (l) => shiftOfDay(daySetups, date, String(l), settings[l]?.shift) || SHIFT_PLANT;
  const sched = {}; for (const l of LINE_IDS.map(Number)) if (T.lines[l]) sched[l] = planSchedule({ rows: clean, line: l, shift: shiftOf(l), cycleOf: cycleOfRow });
  // every row's own time and finish clock, in the order of the table
  const seq = {}; const timeOf = (r) => { const S = sched[Number(r.line)]; if (!S) return null; const i = (seq[r.line] = (seq[r.line] ?? -1) + 1); return S.rows[i] || null; };
  const save = async (clear = false) => {
    setBusy(clear ? 'Removing …' : 'Saving …'); setMsg(null);
    try {
      const r = await api.saveOlePlan({ date, rows: clear ? [] : clean, clear, totals: {}, less: 0 });
      setSaved(r?.plan || null); if (clear) setRows([]); setDirty(false); setBad([]);
      setMsg({ ok: true, text: clear ? `The plan of ${dmy(date)} is removed.` : `Saved: ${clean.length} rows, total ${nf(allTot)} qty for ${dmy(date)}.` });
    } catch (x) { setMsg({ ok: false, text: String(x.message || x) }); }
    setBusy('');
  };
  const odd = rows.filter((r) => r.odd).length;
  const change = (d) => { if (d === date) return; if (dirty && !window.confirm('The changes of this day are not saved. Leave them?')) return; setDate(d); };
  const go = (n) => { const x = new Date(`${date}T00:00:00`); x.setDate(x.getDate() + n); change(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`); };
  // the last saved plan before this day (up to 10 days back) as a start: the rows come in, nothing is saved until Save plan
  const copyLast = async () => {
    setBusy('Looking …');
    try {
      for (let k = 1; k <= 10; k++) {
        const x = new Date(`${date}T00:00:00`); x.setDate(x.getDate() - k);
        const d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
        const r = await api.olePlan(d);
        if (r?.plan?.rows?.length) { setRows(r.plan.rows.map((y) => ({ ...y, backlog: '', fresh: y.plan, plan: '' }))); setDirty(true); setMsg({ ok: true, text: `${r.plan.rows.length} rows taken from the plan of ${dmy(d)} — change the qty and press Save plan.` }); setBusy(''); return; }
      }
      setMsg({ ok: false, text: 'No plan in the last 10 days.' });
    } catch (x) { setMsg({ ok: false, text: String(x.message || x) }); }
    setBusy('');
  };
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => show === 'all' || String(r.line) === show);
  const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold uppercase tracking-wide text-slate-700';
  const lineIds = LINE_IDS.map(Number);

  return (
    <div className="flex min-w-0 flex-col gap-3" style={{ maxWidth: '100%' }} aria-label="Assembly plan">
      <section className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <ClipboardList size={20} className="text-dixon-navy" aria-hidden="true" />
        <label className="flex items-center gap-2 text-fs-13 font-bold text-slate-700">Plan date
          <button type="button" onClick={() => go(-1)} className={`${btn} border border-slate-300 bg-white px-2 text-slate-700`} aria-label="Day before">‹</button>
          <DateField value={date} onChange={(e) => e.target.value && change(e.target.value)} data-testid="ap-date" className={`${inp} w-auto`} />
          <button type="button" onClick={() => go(1)} className={`${btn} border border-slate-300 bg-white px-2 text-slate-700`} aria-label="Day after">›</button>
        </label>
        {!rows.length && !busy && <button type="button" onClick={copyLast} data-testid="ap-copy" className={`${btn} border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100`}><ClipboardList size={15} aria-hidden="true" /> Copy last plan</button>}
        {dirty && <span className="rounded-md bg-amber-100 px-2 py-1 text-fs-12 font-bold text-amber-800" data-testid="ap-dirty">Not saved yet</span>}
        <span className="text-fs-12 text-slate-500">{saved ? `saved by ${saved.by || 'admin'} · ${ddt(String(saved.at || '').slice(0, 16))}` : 'no plan saved for this day'}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt,.tsv,image/*" className="hidden" onChange={onFile} aria-label="Plan file" />
          <button type="button" data-testid="ap-paste-open" onClick={() => setShowPaste((v) => !v)} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><ClipboardPaste size={15} aria-hidden="true" /> Paste from Excel</button>
          <button type="button" onClick={() => fileRef.current?.click()} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Upload size={15} aria-hidden="true" /> Excel file</button>
          <button type="button" data-testid="ap-add" onClick={() => { setRows((l) => [...l, blank(show !== 'all' ? Number(show) : l.length ? l[l.length - 1].line : 1)]); setDirty(true); }} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Plus size={15} aria-hidden="true" /> Add row</button>
          {saved && <button type="button" onClick={() => { if (window.confirm(`Remove the whole plan of ${dmy(date)}?`)) save(true); }} disabled={!!busy} className={`${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:opacity-50`}><Trash2 size={15} aria-hidden="true" /> Remove plan</button>}
          <button type="button" data-testid="ap-save" onClick={() => save(false)} disabled={!!busy || !dirty || !clean.length} className={`${btn} bg-dixon-navy text-white disabled:opacity-50`}><Save size={15} aria-hidden="true" /> {busy || 'Save plan'}</button>
        </span>
      </section>

      {showPaste && (
        <section className={`${card} p-3`}>
          <div className="mb-1 text-fs-13 font-bold text-slate-800">In Excel select the plan table (with its header row), copy it (Ctrl + C) and paste it here (Ctrl + V)</div>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} data-testid="ap-paste" rows={6} aria-label="Paste the plan from Excel" placeholder={'Line\tCustomer\tSegment\tModel Code\tModel\tBacklog\tFresh\tPlan'} className="w-full rounded-lg border border-slate-300 p-2 font-mono text-fs-12" />
          <div className="mt-2 flex gap-2"><button type="button" data-testid="ap-paste-read" disabled={!paste.trim()} onClick={() => take(parsePlan(paste))} className={`${btn} bg-dixon-navy text-white disabled:opacity-50`}>Read the rows</button><span className="self-center text-fs-12 text-slate-500">the rows replace the table below; nothing is saved until you press Save plan</span></div>
        </section>
      )}

      {msg && <div role="status" data-testid="ap-msg" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`}>{msg.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}{msg.text}</div>}
      {(odd > 0 || bad.length > 0) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">
          {odd > 0 && <div><b>{odd} row{odd > 1 ? 's' : ''} marked</b>: the line written in the row differs from the other rows of its block in the sheet. Check the Line of the marked rows before saving.</div>}
          {bad.map((b) => <div key={b.n}>Row {b.n} left out — {b.why}: <span className="font-mono">{b.text}</span></div>)}
        </div>
      )}


      {rows.length > 0 && (      <section className={`${card} grid gap-2 p-3`} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }} aria-label="Plan totals">
        {lineIds.filter((l) => T.lines[l]).map((l) => (
          <div key={l} className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-12 font-bold uppercase text-slate-500">Line {l} · {T.lines[l].models} model{T.lines[l].models > 1 ? 's' : ''}</div><div className="font-mono text-fs-22 font-extrabold text-slate-900" data-testid={`ap-total-${l}`}>{nf(lineTot(l))}</div><div className="text-fs-12 text-slate-600">backlog {nf(T.lines[l].backlog)} · fresh {nf(T.lines[l].fresh)}</div>
            {sched[l]?.end != null && (
              <div data-testid={`ap-time-${l}`} className="mt-1.5 border-t border-slate-200 pt-1.5 text-fs-12 text-slate-700" title="Plan × Model master cycle time of each model, from the shift start; lunch and tea breaks are not working time">
                <div>Work needed <b className="font-mono text-slate-900">{hm(sched[l].sec)}</b></div>
                <div>{clock(sched[l].start)} → done by <b className="font-mono text-fs-14 text-slate-900">{clock(sched[l].end)}</b></div>
                <div className={`font-bold ${sched[l].over > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{sched[l].over > 0 ? `${hm(sched[l].over * 60)} past the shift end (${clock(sched[l].shiftEnd)})` : `${hm(-sched[l].over * 60)} before the shift end (${clock(sched[l].shiftEnd)})`}</div>
                {sched[l].noCycle > 0 && <div className="text-amber-700">{sched[l].noCycle} model{sched[l].noCycle > 1 ? 's' : ''} not in the Model master — the line&apos;s average cycle is used</div>}
              </div>
            )}
          </div>
        ))}
        <div className="rounded-lg border-2 border-dixon-navy bg-slate-50 px-3 py-2"><div className="text-fs-12 font-bold uppercase text-dixon-navy">Grand total</div><div className="font-mono text-fs-22 font-extrabold text-dixon-navy" data-testid="ap-total-all">{nf(allTot)}</div><div className="text-fs-12 text-slate-600">backlog {nf(T.all.backlog)} · fresh {nf(T.all.fresh)}</div></div>
      </section>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Lines shown">
          {['all', ...lineIds.filter((l) => rows.some((r) => Number(r.line) === l)).map(String)].map((k) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)} data-testid={`ap-show-${k}`}
              className={`${btn} ${show === k ? 'bg-dixon-navy text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{k === 'all' ? `All lines · ${rows.length}` : `Line ${k} · ${rows.filter((r) => String(r.line) === k).length}`}</button>))}
        </div>
      )}
      <section className={`${card} relative min-w-0 overflow-x-auto`} style={{ maxWidth: '100%' }} data-testid="ap-table-box">
        <table className="w-full border-collapse" style={{ minWidth: 1180 }} aria-label="Assembly plan rows">
          <thead><tr>
            <th className={th} style={{ width: 104 }}>Line</th><th className={th} style={{ width: 120 }}>Customer</th><th className={th} style={{ width: 100 }}>Segment</th><th className={th} style={{ width: 190 }}>Model code</th><th className={th}>Model</th>
            <th className={`${th} text-right`} style={{ width: 96 }}>Backlog</th><th className={`${th} text-right`} style={{ width: 96 }}>Fresh</th><th className={`${th} text-right`} style={{ width: 96 }}>Plan</th><th className={`${th} text-right`} style={{ width: 70 }} title="Model master cycle time">Cycle</th><th className={`${th} text-right`} style={{ width: 92 }} title="Plan × cycle">Time</th><th className={`${th} text-right`} style={{ width: 132 }} title="When this model runs if the rows are made in this order (lunch and tea skipped)">From → to</th><th className={th} style={{ width: 44 }}><span className="sr-only">Remove</span></th>
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-fs-14 text-slate-500">No rows yet — paste the plan from Excel, choose the Excel file, or add the rows one by one.</td></tr>}
            {shown.map(({ r, i }, k) => { const tm = String(r.model || '').trim() && planOf(r) > 0 ? timeOf(r) : null; const last = k === shown.length - 1 || String(shown[k + 1].r.line) !== String(r.line); const L = Number(r.line); return (
              <React.Fragment key={i}>
              <tr data-testid="ap-row" className={`border-b border-slate-100 ${r.odd ? 'bg-amber-50' : ''}`}>
                <td className="px-1.5 py-1"><select value={r.line} onChange={(e) => set(i, 'line', Number(e.target.value))} aria-label={`Line of row ${i + 1}`} className={`${inp} ${r.odd ? 'border-amber-500' : ''}`} title={r.odd ? `The other rows of this block are Line ${r.odd}` : undefined}>{lineIds.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></td>
                <td className="px-1.5 py-1"><input value={r.customer || ''} onChange={(e) => set(i, 'customer', e.target.value)} aria-label={`Customer of row ${i + 1}`} className={inp} /></td>
                <td className="px-1.5 py-1"><input value={r.segment || ''} onChange={(e) => set(i, 'segment', e.target.value)} aria-label={`Segment of row ${i + 1}`} className={inp} /></td>
                <td className="px-1.5 py-1"><input value={r.code || ''} onChange={(e) => set(i, 'code', e.target.value)} aria-label={`Model code of row ${i + 1}`} className={`${inp} font-mono`} /></td>
                <td className="px-1.5 py-1"><input value={r.model || ''} onChange={(e) => set(i, 'model', e.target.value)} aria-label={`Model of row ${i + 1}`} className={`${inp} font-mono`} /></td>
                <td className="px-1.5 py-1"><input type="number" min="0" value={r.backlog ?? ''} onChange={(e) => { set(i, 'backlog', e.target.value); set(i, 'plan', ''); }} aria-label={`Backlog of row ${i + 1}`} className={`${inp} text-right font-mono`} /></td>
                <td className="px-1.5 py-1"><input type="number" min="0" value={r.fresh ?? ''} onChange={(e) => { set(i, 'fresh', e.target.value); set(i, 'plan', ''); }} aria-label={`Fresh of row ${i + 1}`} className={`${inp} text-right font-mono`} /></td>
                <td className="px-1.5 py-1"><input type="number" min="0" value={r.plan === '' || r.plan == null ? planOf(r) || '' : r.plan} onChange={(e) => set(i, 'plan', e.target.value)} aria-label={`Plan of row ${i + 1}`} className={`${inp} bg-emerald-50 text-right font-mono font-extrabold`} /></td>
                <td className={`whitespace-nowrap px-2 py-1 text-right font-mono text-fs-13 ${tm?.guessed ? 'text-amber-700' : 'text-slate-700'}`} title={tm?.guessed ? 'Not in the Model master — the line average cycle' : undefined}>{tm?.cycle ? `${ct1(tm.cycle)}s${tm.guessed ? '*' : ''}` : '—'}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-fs-13 text-slate-700">{tm?.sec ? hm(tm.sec) : '—'}</td>
                <td className={`whitespace-nowrap px-2 py-1 text-right font-mono text-fs-13 font-bold ${tm && tm.to > (sched[Number(r.line)]?.shiftEnd ?? 1e9) ? 'text-red-700' : 'text-slate-900'}`}>{tm?.sec ? `${clock(tm.from)} → ${clock(tm.to)}` : '—'}</td>
                <td className="px-1 py-1 text-center"><button type="button" onClick={() => { setRows((l) => l.filter((_, j) => j !== i)); setDirty(true); }} aria-label={`Remove row ${i + 1}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={15} aria-hidden="true" /></button></td>
              </tr>
              {last && T.lines[L] && (
                <tr className="border-b-2 border-slate-300 bg-slate-50" data-testid={`ap-sub-${L}`}>
                  <td className="px-2 py-1.5 text-fs-13 font-extrabold text-dixon-navy" colSpan={5}>Line {L} total · {T.lines[L].models} model{T.lines[L].models > 1 ? 's' : ''}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-fs-13 font-bold">{nf(T.lines[L].backlog)}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-fs-13 font-bold">{nf(T.lines[L].fresh)}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-fs-14 font-extrabold text-dixon-navy">{nf(T.lines[L].plan)}</td>
                  <td />
                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-fs-13 font-bold">{sched[L]?.sec ? hm(sched[L].sec) : '—'}</td>
                  <td className={`whitespace-nowrap px-2 py-1.5 text-right font-mono text-fs-13 font-bold ${sched[L]?.over > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{sched[L]?.end != null ? `done ${clock(sched[L].end)}` : '—'}</td>
                  <td />
                </tr>
              )}
              </React.Fragment>
            ); })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
