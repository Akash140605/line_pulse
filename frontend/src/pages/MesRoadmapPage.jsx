import { ddt } from '../utils/fmt';
import DateField from '../components/DateField';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Map as MapIcon, Pencil, Plus, RefreshCw, Trash2, X, CalendarCheck } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { roadmapStateOf, roadmapCounts, roadmapCols, RM_STATUS } from '../utils/roadmap';
import RoadmapTracker from '../components/RoadmapTracker';

/**
 * MES Roadmap (11-12-2026, plant: "MES Assembly slide ka tab banao — kab se kab complete hua, admin mai edit kr sku, jo
 * live hai woh animated blink kare, jo bachi hai uska target / remark / kyun ruki hai, live ki date bhi dekh sake").
 * Every point of the slide with MEI / Dixon marks, its status and dates (api/roadmap.php, store 'mes_roadmap'). Admin only.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const MARK = { done: ['#16A34A', 'Done'], cons: ['#EAB308', 'Considered'], not: ['#DC2626', 'Not considered'] };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const CSS = `
@keyframes rmPulse { 0% { box-shadow: 0 0 0 0 rgba(22,163,74,.55) } 70% { box-shadow: 0 0 0 7px rgba(22,163,74,0) } 100% { box-shadow: 0 0 0 0 rgba(22,163,74,0) } }
@keyframes rmBlink { 0%, 100% { opacity: 1 } 50% { opacity: .35 } }
@keyframes rmGlow { 0%, 100% { background: #ECFDF5 } 50% { background: #D1FAE5 } }
.rm-live-dot { animation: rmPulse 1.6s infinite; }
.rm-blink { animation: rmBlink 1.4s ease-in-out infinite; }
.rm-live-row { animation: rmGlow 2.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .rm-live-dot, .rm-blink, .rm-live-row { animation: none } }
@media print { .rm-noprint { display: none !important } }
`;

const Dot = ({ m }) => <span title={MARK[m]?.[1]} aria-label={MARK[m]?.[1]} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: MARK[m]?.[0] || '#CBD5E1' }} />;

function StateCell({ it, today, showDates }) {
  const s = roadmapStateOf(it, today);
  if (s.key === 'live') return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={it.live ? `Live since ${dmy(it.live)}` : 'Live (date not filled)'}>
      <span className="rm-live-dot" style={{ width: 9, height: 9, borderRadius: 9, background: '#16A34A', display: 'inline-block' }} />
      <b className="text-fs-11 text-emerald-700">LIVE</b>{showDates && <span className="font-mono text-fs-11 text-slate-600">{it.live ? dmy(it.live) : '—'}</span>}
    </span>);
  if (s.key === 'hold') return <span className="rm-blink whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-extrabold text-white" style={{ background: '#DC2626' }} title={it.blocker || 'On hold'}>ON HOLD</span>;
  if (s.key === 'not') return <span className="text-fs-11 text-slate-400">—</span>;
  return (
    <span className="inline-flex flex-col leading-tight" title={it.target ? `Target ${dmy(it.target)}` : 'No target date yet'}>
      <b className={`text-fs-11 ${s.key === 'wip' ? 'text-amber-700' : 'text-slate-600'}`}>{s.key === 'wip' ? 'In progress' : 'Planned'}</b>
      <span className={`font-mono text-fs-11 ${s.late ? 'font-bold text-red-700' : 'text-slate-500'}`}>{it.target ? `${dmy(it.target)}${s.late ? ` · ${s.late}d late` : ''}` : 'no date'}</span>
    </span>);
}

function Editor({ it, groups, onClose, onSave, onDelete, busy }) {
  const [f, setF] = useState({ status: 'planned', mei: 'cons', dixon: 'cons', start: '', target: '', live: '', remark: '', blocker: '', owner: '', group: groups[0] || '', sub: '', ...it });
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
  const lab = 'flex flex-col gap-1 text-fs-12 font-bold text-slate-600';
  return (
    <div className="fixed inset-0 flex items-center justify-center p-3" style={{ zIndex: 9999, background: 'rgba(15,23,42,.45)' }} role="dialog" aria-modal="true" aria-label="Edit roadmap point" onClick={onClose}>
      <div className={`${card} flex w-full flex-col gap-3 p-4`} style={{ maxWidth: 620, maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()} data-testid="rm-editor">
        <div className="flex items-center gap-2"><b className="text-fs-17 text-[#1F3864]">{it?.id ? 'Edit point' : 'New point'}</b>
          <button type="button" className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={lab}>Main<input className={inp} list="rm-groups" value={f.group} onChange={(e) => set('group', e.target.value)} /><datalist id="rm-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist></label>
          <label className={lab}>Sub<input className={inp} value={f.sub} onChange={(e) => set('sub', e.target.value)} data-testid="rm-sub" /></label>
          <label className={lab}>Status
            <select className={inp} value={f.status} onChange={(e) => set('status', e.target.value)} data-testid="rm-status">{RM_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2">
            <label className={lab}>MEI<select className={inp} value={f.mei} onChange={(e) => set('mei', e.target.value)}>{Object.entries(MARK).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className={lab}>Dixon<select className={inp} value={f.dixon} onChange={(e) => set('dixon', e.target.value)}>{Object.entries(MARK).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
          <label className={lab}>Plan start<DateField className={inp} value={f.pstart || ''} onChange={(e) => set('pstart', e.target.value)} /></label>
          <label className={lab}>% done<input type="number" min="0" max="100" step="5" className={inp} value={f.status === 'live' ? 100 : (f.pct ?? 0)} disabled={f.status === 'live'} onChange={(e) => set('pct', e.target.value)} /></label>
          <label className={lab}>Started on (actual)<DateField className={inp} value={f.start} onChange={(e) => set('start', e.target.value)} /></label>
          <label className={lab}>Target date (plan end)<DateField className={inp} value={f.target} onChange={(e) => set('target', e.target.value)} data-testid="rm-target" /></label>
          <label className={lab}>Live on (completed)<DateField className={inp} value={f.live} onChange={(e) => set('live', e.target.value)} data-testid="rm-live" /></label>
          <label className={lab}>Owner<input className={inp} value={f.owner} onChange={(e) => set('owner', e.target.value)} placeholder="who does it" /></label>
        </div>
        <label className={lab}>Remark<textarea className="min-h-16 w-full rounded-md border border-slate-300 p-2 text-fs-13" value={f.remark} onChange={(e) => set('remark', e.target.value)} placeholder="what is done, what is left" /></label>
        <label className={lab}>Why is it held / waiting?<textarea className="min-h-16 w-full rounded-md border border-slate-300 p-2 text-fs-13" value={f.blocker} onChange={(e) => set('blocker', e.target.value)} placeholder="e.g. waiting for SAP access, live DB approval" data-testid="rm-blocker" /></label>
        {f.status === 'live' && !f.live && <p className="rounded-md bg-amber-50 px-2 py-1 text-fs-12 text-amber-900">Fill “Live on” to show since when it runs.</p>}
        <div className="flex items-center gap-2">
          {it?.id && <button type="button" disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-300 px-3 text-fs-13 font-bold text-red-700 hover:bg-red-50" onClick={() => onDelete(it.id)}><Trash2 size={14} /> Remove</button>}
          {it?.updatedAt && <span className="text-fs-11 text-slate-500">last changed {ddt(it.updatedAt)} · {it.updatedBy}</span>}
          <button type="button" className="ml-auto h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" onClick={onClose}>Cancel</button>
          <button type="button" disabled={busy || !f.sub.trim() || !f.group.trim()} className="h-9 rounded-lg bg-[#1F3864] px-4 text-fs-13 font-bold text-white disabled:opacity-50" onClick={() => onSave(f)} data-testid="rm-save">Save</button>
        </div>
      </div>
    </div>
  );
}

export default function MesRoadmapPage() {
  const today = serverToday();
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState('');
  const [showDates, setShowDates] = useState(true);
  const load = useCallback(async () => {
    try { const j = await api.roadmap(); if (j?.ok) { setDoc(j.doc); setErr(''); } else setErr(j?.error || 'No answer'); } catch (e) { setErr(String(e.message || e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const post = async (body) => {
    setBusy(true);
    try { const j = await api.roadmapPost(body); if (j?.ok) { setDoc(j.doc); setEdit(null); setErr(''); } else setErr(j?.error || 'Not saved'); } catch (e) { setErr(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const items = doc?.items || [];
  const C = useMemo(() => roadmapCounts(items, today), [items, today]);
  const groups = useMemo(() => [...new Set(items.map((x) => x.group))], [items]);
  const cols = useMemo(() => roadmapCols(items), [items]);
  const shown = (it) => !filter || roadmapStateOf(it, today).key === filter || (filter === 'late' && roadmapStateOf(it, today).late);
  const pending = items.filter((x) => { const k = roadmapStateOf(x, today).key; return k === 'wip' || k === 'planned' || k === 'hold'; })
    .sort((a, b) => (roadmapStateOf(a, today).key === 'hold' ? -1 : 0) - (roadmapStateOf(b, today).key === 'hold' ? -1 : 0) || (a.target || '9999').localeCompare(b.target || '9999'));
  const lives = items.filter((x) => x.status === 'live').sort((a, b) => (b.live || '').localeCompare(a.live || ''));
  const th = 'border border-slate-700 px-2 py-1.5 text-center text-fs-12 font-extrabold text-white';

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="roadmap">
      <style>{CSS}</style>
      <div className={`${card} flex flex-wrap items-start gap-3 p-4`}>
        <div>
          <div className="flex items-center gap-2"><MapIcon size={20} className="text-[#1F3864]" aria-hidden /><b className="text-[#16324F]" style={{ fontSize: 26 }}>{doc?.title || 'MES -: Assembly'}</b></div>
          <div className="text-fs-13 text-slate-600">({doc?.subtitle || 'The digital link between the production & the shop floor'})</div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-fs-13">
          {Object.entries(MARK).map(([k, [c, l]]) => <span key={k} className="inline-flex items-center gap-1"><Dot m={k} />{l}</span>)}
          <span className="rounded-lg border-2 border-slate-800 px-4 py-1.5 font-bold">{doc?.plant || 'C8 - PLANT'}</span>
        </div>
      </div>

      <div className={`${card} rm-noprint flex flex-wrap items-center gap-2 p-3`}>
        <div className="flex min-w-[220px] flex-1 items-center gap-2">
          <b className="text-fs-13 text-[#1F3864]">Dixon live</b>
          <span className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100" aria-label={`${C.live} of ${C.total} live`}><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${C.total ? (C.live / C.total) * 100 : 0}%` }} /></span>
          <b className="font-mono text-fs-13">{C.live}/{C.total} · {C.total ? Math.round((C.live / C.total) * 100) : 0}%</b>
        </div>
        {[['', 'All', C.total, 'border-slate-300 text-slate-700'], ['live', 'Live', C.live, 'border-emerald-400 text-emerald-800'], ['wip', 'In progress', C.wip, 'border-amber-400 text-amber-800'],
          ['planned', 'Planned', C.planned, 'border-slate-300 text-slate-700'], ['hold', 'On hold', C.hold, 'border-red-400 text-red-700'], ['late', 'Past target', C.late, 'border-red-400 text-red-700'], ['not', 'Not considered', C.not, 'border-slate-300 text-slate-500']].map(([k, l, n, c]) => (
          <button key={k || 'all'} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} data-testid={`rm-f-${k || 'all'}`}
            className={`h-8 rounded-md border px-2.5 text-fs-12 font-bold ${filter === k ? 'bg-[#1F3864] text-white' : `bg-white ${c}`}`}>{l} <span className="font-mono">{n}</span></button>))}
        <label className="inline-flex items-center gap-1 text-fs-12 text-slate-600"><input type="checkbox" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} /> Live dates</label>
        <button type="button" className="inline-flex h-8 items-center gap-1 rounded-md bg-[#1F3864] px-3 text-fs-12 font-bold text-white" onClick={() => setEdit({})} data-testid="rm-add"><Plus size={14} /> Add point</button>
        <button type="button" className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700" onClick={load}><RefreshCw size={13} /> Refresh</button>
      </div>
      {err && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" role="alert">{err}</div>}

      <div className="grid gap-3 xl:grid-cols-3">
        {cols.map((col, ci) => (
          <table key={ci} className="h-fit w-full border-collapse self-start text-fs-13" aria-label={`MES roadmap part ${ci + 1}`}>
            <thead><tr style={{ background: '#0F1B2D' }}><th className={th}>Main</th><th className={th}>Sub</th><th className={th} style={{ width: 38 }}>MEI</th><th className={th} style={{ width: 44 }}>Dixon</th><th className={th} style={{ width: 104 }}>Status</th></tr></thead>
            <tbody>
              {col.map(([g, rows]) => rows.map((it, i) => { const st = roadmapStateOf(it, today); const dim = !shown(it); return (
                <tr key={it.id} className={`cursor-pointer border-b border-slate-200 hover:bg-sky-50 ${st.key === 'live' && !dim ? 'rm-live-row' : 'bg-white'}`} style={dim ? { opacity: 0.25 } : undefined}
                  onClick={() => setEdit(it)} title="Click to edit" data-testid={`rm-row-${it.id}`}>
                  {i === 0 && <td rowSpan={rows.length} className="border-r border-slate-200 px-2 align-middle font-bold text-slate-800" style={{ background: '#ECE8E1', width: 118 }} onClick={(e) => e.stopPropagation()}>{g}</td>}
                  <td className="px-2 py-1">
                    <div className="flex items-center gap-1">{it.sub}<Pencil size={11} className="rm-noprint text-slate-300" aria-hidden /></div>
                    {(it.remark || (st.key === 'hold' && it.blocker)) && <div className="truncate text-fs-11 text-slate-500" style={{ maxWidth: 220 }} title={[it.remark, it.blocker && `Held: ${it.blocker}`].filter(Boolean).join('\n')}>{st.key === 'hold' && it.blocker ? <span className="font-bold text-red-700">Held: {it.blocker}</span> : it.remark}</div>}
                  </td>
                  <td className="text-center"><Dot m={it.mei} /></td>
                  <td className="text-center"><Dot m={it.dixon} /></td>
                  <td className="px-1.5 py-1"><StateCell it={it} today={today} showDates={showDates} /></td>
                </tr>); }))}
            </tbody>
          </table>))}
      </div>

      <RoadmapTracker items={items} today={today} meta={doc || {}} busy={busy} onSave={(n) => post({ action: 'save', item: n })} onActions={(list) => post({ action: 'actions', actions: list })} />

      <div className="grid gap-3 xl:grid-cols-2">
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]">Still to do</b><span className="ml-2 text-fs-12 text-slate-500">held first, then by target date</span>
          <div className="mt-2 overflow-auto" style={{ maxHeight: 420 }}>
            <table className="w-full border-collapse text-fs-12" aria-label="Still to do">
              <thead><tr className="text-left text-slate-500">{['Point', 'Status', 'Target', 'Owner', 'Remark / why held'].map((h) => <th key={h} className="border-b border-slate-200 px-1.5 py-1">{h}</th>)}</tr></thead>
              <tbody>{pending.map((it) => { const st = roadmapStateOf(it, today); return (
                <tr key={it.id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setEdit(it)}>
                  <td className="px-1.5 py-1"><b>{it.sub}</b><div className="text-fs-11 text-slate-500">{it.group}</div></td>
                  <td className="px-1.5"><StateCell it={it} today={today} showDates /></td>
                  <td className={`px-1.5 font-mono ${st.late ? 'font-bold text-red-700' : ''}`}>{dmy(it.target) || '—'}</td>
                  <td className="px-1.5">{it.owner || '—'}</td>
                  <td className="px-1.5">{it.blocker && <div className="font-bold text-red-700">Held: {it.blocker}</div>}{it.remark && <div className="text-slate-600">{it.remark}</div>}{!it.blocker && !it.remark && <span className="text-slate-400">—</span>}</td>
                </tr>); })}
                {!pending.length && <tr><td colSpan={5} className="px-2 py-3 text-slate-500">Nothing pending.</td></tr>}</tbody>
            </table>
          </div>
        </div>
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]"><CalendarCheck size={14} className="mr-1 inline" aria-hidden />Live — since when</b>
          <div className="mt-2 overflow-auto" style={{ maxHeight: 200 }}>
            <table className="w-full text-fs-12" aria-label="Live points"><tbody>{lives.map((it) => (
              <tr key={it.id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setEdit(it)}>
                <td className="py-0.5"><span className="rm-live-dot mr-1.5 inline-block" style={{ width: 7, height: 7, borderRadius: 7, background: '#16A34A' }} />{it.sub}</td>
                <td className="text-slate-500">{it.group}</td>
                <td className="text-right font-mono">{it.live ? `${dmy(it.live)}${it.start ? ` (from ${dmy(it.start)})` : ''}` : <span className="text-amber-700">date?</span>}</td>
              </tr>))}</tbody></table>
          </div>
          <b className="mt-3 block text-fs-13 text-[#1F3864]">Changes</b>
          <div className="mt-1 overflow-auto text-fs-12" style={{ maxHeight: 180 }}>
            {(doc?.log || []).slice(0, 60).map((l, i) => <div key={i} className="border-b border-slate-100 py-0.5"><span className="font-mono text-slate-500">{ddt(String(l.at).slice(0, 16))}</span> · <b>{l.sub}</b> · {l.what} <span className="text-slate-400">({l.by})</span></div>)}
            {!(doc?.log || []).length && <span className="text-slate-500">No change yet.</span>}
          </div>
        </div>
      </div>

      {edit && <Editor it={edit} groups={groups} busy={busy} onClose={() => setEdit(null)} onSave={(f) => post({ action: 'save', item: f })} onDelete={(id) => post({ action: 'delete', id })} />}
    </div>
  );
}
