import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import DixonLogo from './DixonLogo';
import {
  BAR, PLAN_TITLE, STATUS_STYLE, actualRange, actualStatus, addDays, chartSpan, dMy, durOf, exportTracker, headerOf, isHoliday, isSunday,
  monthsOf, pctOf, phasesOf, planStatus,
} from '../utils/roadmapTracker';

/**
 * MES roadmap — the assembly KPI software plan under the slide (14-12-2026), laid out like the plant's
 * "KPI Software development plan for Molding process" sheet: WBS phases and points, a Plan row and an Actual row for
 * each point (Start, Finish, Dur., % Complete, Status), a Remark, a day-by-day Gantt, and the ACTION ITEMS.
 * Plan / actual dates, % and remarks are typed straight into the sheet (saved at once); Excel downloads the same layout.
 */
const COLS = [['wbs', 'WBS', 46], ['act', 'Phase / Activity', 220], ['type', 'Type', 58], ['st', 'Start', 92], ['fin', 'Finish', 92], ['dur', 'Dur. (Days)', 54],
  ['pct', '% Complete', 74], ['status', 'Status', 104], ['rem', 'Remark', 210]];
const LEFT = {}; { let x = 0; for (const [k, , w] of COLS) { LEFT[k] = x; x += w; } }
const FIXED = COLS.reduce((a, c) => a + c[2], 0);
const stick = (k, bg) => (k === 'wbs' || k === 'act' ? { position: 'sticky', left: LEFT[k], zIndex: 2, background: bg } : { background: bg });
const DW = 22;   // a day column
const bd = '1px solid #9AA5B4';

function DateCell({ value, onChange, label, disabled, testid, blue = true }) {
  const ref = useRef(null);
  const open = () => { const el = ref.current; if (!el || disabled) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <span className="relative block">
      <button type="button" disabled={disabled} onClick={open} aria-label={`${label}: ${value ? dMy(value) : 'not set'} — change`}
        className={`h-6 w-full rounded px-1 text-center font-mono text-fs-12 hover:bg-sky-100 ${value ? (blue ? 'text-[#1D4ED8]' : 'text-slate-800') : 'text-slate-300'}`}>
        {value ? dMy(value) : '+'}</button>
      <input ref={ref} type="date" tabIndex={-1} aria-hidden value={value || ''} onChange={(e) => onChange(e.target.value)} data-testid={testid}
        style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 }} />
    </span>
  );
}

function Chip({ s, bold }) {
  const [c, bg] = STATUS_STYLE[s.key] || STATUS_STYLE.todo;
  if (!s.label) return null;
  return <span className={`inline-block w-full rounded-sm px-1 py-0.5 text-center text-fs-11 ${bold ? 'font-extrabold' : 'font-semibold'}`} style={{ color: c, background: bg }}>{s.label}</span>;
}

function ActionItems({ actions, onSave, busy, today }) {
  const [rows, setRows] = useState(null);
  const list = rows || actions || [];
  const set = (i, k, v) => setRows(list.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'done' ? { doneOn: v ? today : '' } : {}) } : r)));
  const dirty = rows !== null;
  const inp = 'w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-fs-12 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:outline-none';
  return (
    <div className="mt-4" data-testid="rmt-actions">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-fs-14 tracking-wide text-[#0B2A55]">ACTION ITEMS</b>
        <span className="text-fs-11 text-slate-500">what has to be shared / decided, by when</span>
        <button type="button" className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-bold text-slate-700"
          onClick={() => setRows([...list, { action: '', target: '', owner: '', done: false, remark: '' }])} data-testid="rmt-act-add"><Plus size={13} /> Add action</button>
        {dirty && <>
          <button type="button" className="h-7 rounded-md border border-slate-300 px-2 text-fs-12 font-bold text-slate-600" onClick={() => setRows(null)}>Cancel</button>
          <button type="button" disabled={busy} className="h-7 rounded-md bg-[#0B2A55] px-3 text-fs-12 font-bold text-white disabled:opacity-50" onClick={async () => { await onSave(list.filter((r) => r.action.trim())); setRows(null); }} data-testid="rmt-act-save">Save actions</button>
        </>}
      </div>
      <div className="overflow-x-auto">
        <table className="mt-1.5 w-full min-w-[760px] max-w-[1100px] border-collapse text-fs-12" aria-label="Action items">
          <thead><tr>{[['#', 34], ['Action', 0], ['Target', 104], ['Owner', 130], ['Status', 116], ['Remark', 260], ['', 34]].map(([h, w]) => (
            <th key={h || 'x'} className="px-1.5 py-1 text-center text-fs-12 font-bold" style={{ border: bd, width: w || undefined, color: '#fff', background: '#0B4F9C' }}>{h}</th>))}</tr></thead>
          <tbody>
            {list.map((a, i) => {
              const st = a.done ? ['Done', '#1E7B3A', '#DCF2E3'] : a.target && today > a.target ? ['Overdue', '#C62828', '#FDE2E2'] : ['Open', '#1D4ED8', '#E0EBFB'];
              return (
                <tr key={a.id || `n${i}`}>
                  <td className="text-center" style={{ border: bd }}>{i + 1}</td>
                  <td style={{ border: bd }}><input className={inp} value={a.action} placeholder="e.g. Share SAP production order export" onChange={(e) => set(i, 'action', e.target.value)} aria-label={`Action ${i + 1}`} /></td>
                  <td style={{ border: bd }}><DateCell value={a.target} label={`Action ${i + 1} target`} onChange={(v) => set(i, 'target', v)} blue={false} /></td>
                  <td style={{ border: bd }}><input className={inp} value={a.owner || ''} placeholder="—" onChange={(e) => set(i, 'owner', e.target.value)} aria-label={`Action ${i + 1} owner`} /></td>
                  <td style={{ border: bd }} className="px-1">
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!a.done} onChange={(e) => set(i, 'done', e.target.checked)} aria-label={`Action ${i + 1} done`} />
                      <span className="flex-1 rounded-sm px-1 text-center text-fs-11 font-bold" style={{ color: st[1], background: st[2] }}>{st[0]}{a.done && a.doneOn ? ` ${dMy(a.doneOn).slice(0, 6)}` : ''}</span></label></td>
                  <td style={{ border: bd }}><input className={inp} value={a.remark || ''} placeholder="—" onChange={(e) => set(i, 'remark', e.target.value)} aria-label={`Action ${i + 1} remark`} /></td>
                  <td className="text-center" style={{ border: bd }}><button type="button" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setRows(list.filter((_, j) => j !== i))} aria-label={`Remove action ${i + 1}`}><Trash2 size={13} /></button></td>
                </tr>);
            })}
            {!list.length && <tr><td colSpan={7} className="px-2 py-2 text-slate-500" style={{ border: bd }}>No action item yet — “Add action”.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function RoadmapTracker({ items, today, meta, onSave, onActions, busy }) {
  const [only, setOnly] = useState('');
  const H = useMemo(() => headerOf(items, today), [items, today]);
  const PH = useMemo(() => phasesOf(items, today), [items, today]);
  const span = useMemo(() => chartSpan(items, today), [items, today]);
  const days = useMemo(() => Array.from({ length: span.days }, (_, i) => addDays(span.from, i)), [span]);
  const months = useMemo(() => monthsOf(span), [span]);

  const save = (it, patch) => {
    const { wbs, ...base } = it;   // eslint-disable-line no-unused-vars
    const n = { ...base, ...patch };
    if ('live' in patch) {
      if (patch.live) { n.status = 'live'; n.pct = 100; if (!n.start) n.start = n.pstart && n.pstart <= patch.live ? n.pstart : patch.live; }
      else if (it.status === 'live') { n.status = 'wip'; n.pct = Math.min(90, pctOf(it)); }
    }
    if ('start' in patch && patch.start && (n.status === 'planned' || n.status === 'not')) n.status = 'wip';
    if ('pct' in patch) {
      const p = Math.max(0, Math.min(100, Math.round(Number(patch.pct) || 0)));
      n.pct = p;
      if (p >= 100) { n.status = 'live'; n.live = n.live || today; n.start = n.start || (n.pstart && n.pstart <= n.live ? n.pstart : n.live); }
      else { if (it.status === 'live') { n.status = 'wip'; n.live = ''; } if (p > 0 && (n.status === 'planned' || n.status === 'not')) { n.status = 'wip'; n.start = n.start || today; } }
    }
    onSave(n);
  };
  const show = (it) => !only || (only === 'open' ? pctOf(it) < 100 : planStatus(it, today).key === only);
  const dayBg = (d) => (d === today ? BAR.today : isSunday(d) || isHoliday(d) ? BAR.off : '#fff');
  const cells = (fill) => days.map((d) => { const f = fill(d); return <td key={d} style={{ padding: 0, height: 20, borderRight: '1px solid #CBD2DC', borderBottom: '1px solid #CBD2DC', background: f || dayBg(d) }} />; });
  const head = 'text-center text-fs-11 font-bold';

  return (
    <div className="min-w-0 rounded-xl border border-slate-300 bg-white shadow-sm" style={{ maxWidth: '100%' }} data-testid="rm-tracker">
      {/* the sheet's head: logo · title / status date · overall % · plan start · plan finish · tasks completed · delayed items */}
      <div className="flex flex-wrap items-stretch border-b border-slate-400">
        <div className="flex w-[260px] items-center justify-center border-r border-slate-400 px-4 py-2"><DixonLogo className="h-[26px]" /></div>
        <div className="flex min-w-[300px] flex-1 items-center justify-center px-3 py-2 text-center">
          <b className="tracking-wide text-slate-700" style={{ fontSize: 22 }}>{meta?.planTitle || PLAN_TITLE}</b></div>
      </div>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-slate-400 bg-white px-2 py-1.5 text-fs-12">
        {[['Status Date (today)', dMy(today)], ['', `${H.pct}%`], ['Plan Start', dMy(H.planStart)], ['Plan Finish', dMy(H.planFinish)], ['Tasks Completed', `${H.done} / ${H.total}`], ['Delayed Items', H.delayed], ['Days left to 15-Feb', H.daysLeft]].map(([l, v], i) => (
          <span key={i} className="inline-flex items-stretch overflow-hidden rounded border border-slate-300">
            {l && <span className="bg-slate-50 px-2 py-1 font-bold text-slate-700">{l}</span>}
            <span className={`px-2 py-1 font-mono font-bold ${i === 1 ? 'bg-emerald-50 text-emerald-800' : i === 5 && H.delayed ? 'bg-red-50 text-red-700' : 'text-[#1F3864]'}`} data-testid={i === 1 ? 'rmt-overall' : undefined}>{v}</span>
          </span>))}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {[['', 'All'], ['open', 'Open'], ['late', `Delayed ${H.delayed}`], ['wip', 'In progress'], ['done', 'Completed']].map(([k, l]) => (
            <button key={k || 'all'} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} data-testid={`rmt-f-${k || 'all'}`}
              className={`h-7 rounded-md border px-2 text-fs-12 font-bold ${only === k ? 'border-[#0B2A55] bg-[#0B2A55] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>))}
          <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white hover:bg-emerald-800"
            onClick={() => exportTracker(items, today, meta)} data-testid="rmt-excel" data-lp-xl="keep" title="Download the plan as an Excel file (same layout)"><FileSpreadsheet size={14} /> Excel</button>
        </div>
      </div>

      <div className="overflow-auto" style={{ maxHeight: 760, maxWidth: '100%' }} data-testid="rmt-scroll">
        <table className="border-separate text-fs-12" style={{ borderSpacing: 0, width: FIXED + days.length * DW, tableLayout: 'fixed' }} aria-label="Assembly KPI software plan">
          <colgroup>{COLS.map(([k, , w]) => <col key={k} style={{ width: w }} />)}{days.map((d) => <col key={d} style={{ width: DW }} />)}</colgroup>
          <thead style={{ position: 'sticky', top: 0, zIndex: 5 }}>
            <tr>
              {COLS.map(([k, l]) => <th key={k} rowSpan={2} className={head} style={{ ...stick(k, '#F1F4F8'), zIndex: k === 'wbs' || k === 'act' ? 7 : 6, border: bd, color: '#0F172A' }}>{l}</th>)}
              {months.map((m) => <th key={m.label} colSpan={m.n} className="text-center text-fs-11 font-extrabold" style={{ background: '#F1F4F8', border: bd, color: '#0B2A55', height: 20 }}>{m.n >= 3 ? m.label : ''}</th>)}
            </tr>
            <tr>{days.map((d) => (
              <th key={d} className="p-0 text-center font-mono font-bold" style={{ fontSize: 10, background: d === today ? '#C62828' : '#F1F4F8', color: d === today ? '#fff' : isHoliday(d) ? '#C62828' : '#334155', border: '1px solid #CBD2DC', height: 20 }}
                title={`${dMy(d)}${isSunday(d) ? ' · Sunday' : ''}${isHoliday(d) ? ' · holiday' : ''}`}>{d.slice(8)}</th>))}</tr>
          </thead>
          <tbody>
            {PH.map((p) => {
              const vis = p.items.filter(show);
              if (!vis.length) return null;
              const pbg = '#DCE3EC';
              return (
                <React.Fragment key={p.group}>
                  <tr data-testid={`rmt-phase-${p.no}`}>
                    <td className="text-center font-extrabold" style={{ ...stick('wbs', pbg), border: bd }}>{p.no}</td>
                    <td className="px-1.5 font-extrabold text-[#0B2A55]" style={{ ...stick('act', pbg), border: bd }}>{p.name}</td>
                    <td className="text-center font-bold" style={{ background: pbg, border: bd }}>Phase</td>
                    <td className="text-center font-mono font-bold" style={{ background: pbg, border: bd }}>{dMy(p.start)}</td>
                    <td className="text-center font-mono font-bold" style={{ background: pbg, border: bd }}>{dMy(p.finish)}</td>
                    <td className="text-center font-bold" style={{ background: pbg, border: bd }}>{p.dur ?? ''}</td>
                    <td className="text-center font-bold" style={{ background: pbg, border: bd }}>{p.pct}%</td>
                    <td className="px-1" style={{ background: pbg, border: bd }}><Chip s={p.status} bold /></td>
                    <td style={{ background: pbg, border: bd }} />
                    {cells((d) => (p.start && d >= p.start && d <= p.finish ? BAR.phase : null))}
                  </tr>
                  {vis.map((it) => {
                    const ps = planStatus(it, today); const as = actualStatus(it, today); const act = actualRange(it, today);
                    return (
                      <React.Fragment key={it.id}>
                        <tr data-testid={`rmt-row-${it.id}`}>
                          <td rowSpan={2} className="text-center text-slate-600" style={{ ...stick('wbs', '#fff'), border: bd }}>{it.wbs}</td>
                          <td rowSpan={2} className="px-1.5 font-semibold text-slate-800" style={{ ...stick('act', '#fff'), border: bd }} title={it.blocker ? `Held: ${it.blocker}` : undefined}>{it.sub}</td>
                          <td className="text-center text-slate-600" style={{ border: bd }}>Plan</td>
                          <td style={{ border: bd }}><DateCell value={it.pstart} disabled={busy} label={`${it.sub} plan start`} onChange={(v) => save(it, { pstart: v })} /></td>
                          <td style={{ border: bd }}><DateCell value={it.target} disabled={busy} label={`${it.sub} plan finish`} onChange={(v) => save(it, { target: v })} /></td>
                          <td className="text-center" style={{ border: bd }}>{durOf(it.pstart, it.target) ?? ''}</td>
                          <td style={{ border: bd }}>
                            <input key={`p${pctOf(it)}`} type="number" min="0" max="100" step="5" defaultValue={pctOf(it)} aria-label={`${it.sub} % complete`} data-testid={`rmt-pct-${it.id}`}
                              className="h-6 w-full rounded bg-transparent px-1 text-center font-mono text-fs-12 text-[#1D4ED8] hover:bg-sky-100 focus:bg-white focus:outline-none"
                              onBlur={(e) => { if (+e.target.value !== pctOf(it)) save(it, { pct: e.target.value }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></td>
                          <td className="px-1" style={{ border: bd }}><Chip s={ps} /></td>
                          <td rowSpan={2} className="p-0.5 align-top" style={{ border: bd }}>
                            <textarea key={`r${it.remark || ''}`} defaultValue={it.remark || ''} rows={2} placeholder="Remark…" aria-label={`${it.sub} remark`} data-testid={`rmt-rem-${it.id}`}
                              className="h-full min-h-[38px] w-full resize-none rounded border border-transparent bg-transparent px-1 text-fs-11 leading-tight text-slate-700 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:outline-none"
                              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (it.remark || '')) save(it, { remark: v }); }} /></td>
                          {cells((d) => (it.pstart && it.target && d >= it.pstart && d <= it.target ? BAR.plan : null))}
                        </tr>
                        <tr>
                          <td className="text-center text-slate-600" style={{ border: bd }}>Actual</td>
                          <td style={{ border: bd }}><DateCell value={it.start} disabled={busy} label={`${it.sub} actual start`} onChange={(v) => save(it, { start: v })} testid={`rmt-as-${it.id}`} /></td>
                          <td style={{ border: bd }}><DateCell value={it.live} disabled={busy} label={`${it.sub} actual finish`} onChange={(v) => save(it, { live: v })} testid={`rmt-ae-${it.id}`} /></td>
                          <td className="text-center text-slate-500" style={{ border: bd }}>{act && it.live ? durOf(act[0], act[1]) : '–'}</td>
                          <td style={{ border: bd }} />
                          <td className="px-1" style={{ border: bd }}><Chip s={as} /></td>
                          {cells((d) => (act && d >= act[0] && d <= act[1] ? (it.target && d > it.target ? BAR.late : BAR.done) : null))}
                        </tr>
                      </React.Fragment>);
                  })}
                </React.Fragment>);
            })}
          </tbody>
        </table>
      </div>

      <div className="px-3 pb-4 pt-3">
        <div className="flex flex-wrap items-center gap-3 text-fs-11 text-slate-600">
          {[['Phase', BAR.phase], ['Plan', BAR.plan], ['Actual (on time)', BAR.done], ['Actual (late)', BAR.late], ['Today', BAR.today], ['Sunday / holiday', BAR.off]].map(([l, c]) => (
            <span key={l} className="inline-flex items-center gap-1"><i style={{ width: 18, height: 10, background: c, border: '1px solid #9AA5B4', display: 'inline-block' }} />{l}</span>))}
          <span className="text-slate-400">· click a date or % to change it · a remark saves when you leave its box</span>
        </div>
        <ActionItems actions={meta?.actions} onSave={onActions} busy={busy} today={today} />
      </div>
    </div>
  );
}
