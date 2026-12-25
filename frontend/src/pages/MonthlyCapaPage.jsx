import React, { useEffect, useMemo, useState } from 'react';
import { Camera, ClipboardCheck, Download, Image as ImageIcon, RefreshCw, Save } from 'lucide-react';
import { useFileUrl } from '../components/Evidence';
import { shrinkImage } from '../utils/fileData';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { nf, useOleLines } from '../components/OleParts';
import OleSource from '../components/OleSource';
import { stationsFor } from '../utils/ole';
import { reworkSheet } from '../utils/reworkReport';
import { useAuth } from '../components/AuthGate';
import { monthlyCapa, monthsOf, weeksOf, mondayOf, periodLabel, CAPA_CATS, CAPA_DEFAULT_CATS, pc1, pc2, pc0 } from '../utils/monthlyCapa';

/**
 * Monthly CAPA (14-12-2026, plant: "yse ppt generate ho proper or monthly capa ka tab bnao usse") — the plant's
 * "Top Defect Action" deck month by month from Dixon MES: RTY trend, IPQC defect summary, and for every chosen category its
 * Pareto, its top 5 and its CAPA sheet (cause, action, photos, responsibility, status). The CAPA text comes from the RCA
 * register and can be written over here (store 'capa_month'); "Download PPT" makes the PowerPoint (utils/capaPpt.js).
 */
const p2 = (n) => String(n).padStart(2, '0');
const monthShift = (ym, k) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + k, 1); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`; };
const lastDay = (ym) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0); return `${ym}-${p2(d.getDate())}`; };
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border-b border-slate-200 px-2 py-1.5 text-left text-fs-12 font-bold';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const td = 'border-b border-slate-100 px-2 py-1 text-fs-12';

function PhotoThumb({ id, alt }) {
  const { url } = useFileUrl(id);
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className="h-16 w-20 rounded-md border border-slate-200 object-cover" /></a>
    : <span className="h-16 w-20 animate-pulse rounded-md bg-slate-100" aria-label="photo loading" />;
}

function CapaRow({ t, cat, months, canEdit, onSaved }) {
  const key = `${cat}|${t.key}`;
  const [f, setF] = useState(t.capa);
  const [msg, setMsg] = useState('');
  useEffect(() => { setF(t.capa); }, [t.capa.cause, t.capa.action, t.capa.resp, t.capa.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = ['cause', 'action', 'resp', 'status'].some((k) => (f[k] || '') !== (t.capa[k] || ''));
  const own = t.capa.photosOwn ? t.capa.photos : null;   // photos put here (else the RCA's, shown as they are)
  const save = async (clear = false, photos = own) => {
    setMsg('Saving…');
    try { await api.capaMonthSave(key, clear ? {} : { cause: f.cause, action: f.action, resp: f.resp, status: f.status, ...(photos ? { photos } : {}) }); setMsg(clear ? 'Back to the RCA text' : 'Saved'); onSaved(); } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  // 14-12-2026 (plant: "yahan se photo lgane update ka do"): before / after photo of the improvement, uploaded and saved at once
  const [upBusy, setUpBusy] = useState('');
  const putPhoto = async (tag, file) => {
    if (!file) return;
    setUpBusy(tag); setMsg('');
    try {
      const { name, data } = await shrinkImage(file);
      const j = await api.uploadFile(/\.[a-z0-9]+$/i.test(name) ? name : `${name}.jpg`, data);
      if (!j?.file?.id) throw new Error(j?.error || 'upload failed');
      const base = (own || t.capa.photos || []).filter((p) => (p.tag || 'before') !== tag);
      const next = [...base, { ...j.file, tag }].sort((a, b) => (a.tag === 'after' ? 1 : 0) - (b.tag === 'after' ? 1 : 0)).slice(0, 2);
      await save(false, next);
    } catch (e) { setMsg(`Photo not saved: ${e.message}`); }
    setUpBusy('');
  };
  const box = 'w-full rounded-md border border-slate-300 px-1.5 py-1 text-fs-12';
  return (
    <tr className="align-top" data-testid={`capa-row-${t.sr}`}>
      <td className={`${td} text-center font-bold`}>{t.sr}</td>
      <td className={`${td} font-bold`} style={{ minWidth: 130 }}>{t.defect}<span className="block text-fs-11 font-normal text-slate-500">{nf(t.qty)} pcs · {pc1(t.share)}</span>
        {t.capa.fromRca ? <span className="mt-1 inline-block rounded bg-sky-50 px-1 text-fs-11 font-bold text-sky-800">from RCA</span> : <span className="mt-1 inline-block rounded bg-amber-50 px-1 text-fs-11 font-bold text-amber-800">no RCA written</span>}
        {t.capa.edited && <span className="ml-1 mt-1 inline-block rounded bg-emerald-50 px-1 text-fs-11 font-bold text-emerald-800">edited</span>}</td>
      {months.map((m) => <td key={m.key} className={`${td} text-right font-mono`}>{t.pctByMonth[m.key] == null ? '—' : pc2(t.pctByMonth[m.key])}</td>)}
      <td className={td} style={{ minWidth: 240 }}><textarea rows={5} disabled={!canEdit} value={f.cause} onChange={(e) => setF({ ...f, cause: e.target.value })} className={box} aria-label={`Cause of ${t.defect}`} /></td>
      <td className={td} style={{ minWidth: 260 }}><textarea rows={5} disabled={!canEdit} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} className={box} aria-label={`Action of ${t.defect}`} /></td>
      <td className={td} style={{ minWidth: 190 }} data-testid={`capa-photos-${t.sr}`}>
        <div className="grid grid-cols-2 gap-1.5">
          {['before', 'after'].map((tag) => {
            const p = (t.capa.photos || []).find((x) => (x.tag || 'before') === tag) || (tag === 'before' && t.capa.photos?.length === 1 && !t.capa.photos[0].tag ? t.capa.photos[0] : null);
            return (
              <div key={tag} className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{tag}</span>
                {p ? <PhotoThumb id={p.id} alt={`${tag} photo of ${t.defect}`} /> : <span className="flex h-16 w-20 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-300"><ImageIcon size={18} aria-hidden /></span>}
                {canEdit && (
                  <label className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] font-bold ${upBusy === tag ? 'bg-slate-200 text-slate-500' : 'bg-sky-50 text-sky-800 hover:bg-sky-100'}`} data-testid={`capa-up-${tag}-${t.sr}`}>
                    <Camera size={11} aria-hidden />{upBusy === tag ? '…' : p ? 'Change' : 'Add'}
                    <input type="file" accept="image/*" className="sr-only" disabled={!!upBusy} onChange={(e) => { const fl = e.target.files?.[0]; e.target.value = ''; putPhoto(tag, fl); }} />
                  </label>)}
              </div>);
          })}
        </div>
        {!t.capa.photos?.length && <span className="mt-1 block text-center text-[10px] text-slate-400">goes into the PPT</span>}
        {t.capa.photos?.length > 0 && !t.capa.photosOwn && <span className="mt-1 block text-center text-[10px] text-slate-400">from the RCA</span>}
      </td>
      <td className={td} style={{ minWidth: 110 }}><input disabled={!canEdit} value={f.resp} onChange={(e) => setF({ ...f, resp: e.target.value })} className={box} aria-label={`Responsibility of ${t.defect}`} /></td>
      <td className={td} style={{ minWidth: 120 }}><input disabled={!canEdit} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={box} aria-label={`Status of ${t.defect}`} />
        {canEdit && <div className="mt-1 flex flex-wrap gap-1">
          <button type="button" disabled={!dirty} onClick={() => save(false)} className="inline-flex h-7 items-center gap-1 rounded-md bg-[#1F3864] px-2 text-fs-11 font-bold text-white disabled:opacity-40"><Save size={12} />Save</button>
          {t.capa.edited && <button type="button" onClick={() => save(true)} className="h-7 rounded-md border border-slate-300 px-2 text-fs-11 font-bold text-slate-700">RCA text</button>}
        </div>}
        {msg && <span className="mt-1 block text-fs-11 text-slate-500">{msg}</span>}</td>
    </tr>
  );
}

// 15-12-2026 (plant: "range me multiple week, week range bhi select kar saken"): ISO week ⇄ its Monday (<input type="week">)
const wAdd = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mondayOfIsoWeek = (v) => { const m = /^(\d{4})-W(\d{2})$/.exec(v || ''); if (!m) return null; const j4 = `${m[1]}-01-04`; return wAdd(mondayOf(j4), (Number(m[2]) - 1) * 7); };
const isoWeekOf = (d) => { const mo = mondayOf(d); const th = wAdd(mo, 3); const y = th.slice(0, 4); const w1 = mondayOf(`${y}-01-04`); return `${y}-W${String(Math.round((Date.parse(mo) - Date.parse(w1)) / (7 * 864e5)) + 1).padStart(2, '0')}`; };

export default function MonthlyCapaPage() {
  const ALL = useOleLines();
  const me = useAuth() || {};
  const canEdit = me.role && me.role !== 'tv' && me.role !== 'view';
  const today = serverToday();
  const thisM = today.slice(0, 7);
  const [fromM, setFromM] = useState(monthShift(thisM, -4));
  const [toM, setToM] = useState(monthShift(thisM, -1));
  // 15-12-2026 (plant: "single month ka bhi option ho"): one month, or a range of months
  const [one, setOne] = useState(false);
  // 15-12-2026 (plant: "weekly ka bhi, week wise nikal len; customer wise chahen to wese bhi"): month / week columns, one customer
  const [unit, setUnit] = useState('month');
  const [cust, setCust] = useState('');
  const [toW, setToW] = useState(() => isoWeekOf(serverToday()));
  const [fromW, setFromW] = useState(() => isoWeekOf(wAdd(serverToday(), -21)));
  const [cats, setCats] = useState(CAPA_DEFAULT_CATS);
  const [run, setRun] = useState(null);   // { from, to, n }
  const [ctx, setCtx] = useState(null);
  const [err, setErr] = useState('');
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('overview');   // 14-12-2026 (plant: "upar tab de do, category wise fill kar sake")
  const loadEdits = () => api.capaMonth().then((j) => setEdits(j?.doc?.edits || {})).catch(() => {});
  useEffect(() => { loadEdits(); }, []);

  const wFrom = mondayOfIsoWeek(one ? toW : fromW) || today, wTo0 = wAdd(mondayOfIsoWeek(toW) || today, 6);
  const from = unit === 'week' ? wFrom : `${fromM}-01`;
  const to = unit === 'week' ? (wTo0 > today ? today : wTo0) : toM >= thisM ? today : lastDay(toM);
  const make = () => { setErr(''); if (from > to) { setErr(unit === 'week' ? '"From" week is after "To" week' : '"From" month is after "To" month'); return; } setCtx(null); setRun({ from, to, n: (run?.n || 0) + 1 }); };
  useEffect(() => { make(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const M = useMemo(() => {
    if (!ctx || !run) return null;
    const stations = ctx.D.ent.reasons?.station || [];
    const lines = ctx.D.al?.lines || [];
    const co = new Map(); for (const L of lines) for (const m of L.models || []) { const c = String(m.company || L.mmCo?.[m.mmId] || '').trim(); if (c && m.model) co.set(String(m.model).trim().toUpperCase(), c); }
    const sheet = reworkSheet({ entries: ctx.D.ent.entries || {}, start: run.from, end: run.to, ids: ALL, stations, kinds: ['rework', 'reject'], companyOf: (m) => co.get(String(m || '').trim().toUpperCase()) || '' }).rows;
    return monthlyCapa({ days: ctx.R.days, ids: ALL, stations: stationsFor(stations, ALL, { all: true }), sheet, rca: ctx.D.ent.rca || {}, from: run.from, to: run.to, cats, edits, unit, customer: cust, lines });
  }, [ctx, run, cats.join(), edits, ALL.join(), unit, cust]); // eslint-disable-line react-hooks/exhaustive-deps

  const ppt = async () => {
    if (!M) return;
    setBusy('Making the PowerPoint…');
    try {
      const { capaDeck, capaFileName } = await import('../utils/capaPpt');
      const blob = await capaDeck(M, { fileUrl: (id) => api.fileUrl(id) });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = capaFileName(M); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setBusy('');
    } catch (e) { setBusy(''); setErr(`PowerPoint could not be made: ${e.message}`); }
  };
  const months = M?.months || monthsOf(from, to);
  const customers = useMemo(() => { const c = new Set(); for (const L of ctx?.D.al?.lines || []) for (const m of L.models || []) { const x = String(m.company || L.mmCo?.[m.mmId] || '').trim(); if (x) c.add(x); } return [...c].sort(); }, [ctx]);
  const allCats = [...new Set([...CAPA_CATS, ...(M?.defects.cats.map((c) => c.cat) || [])])].filter((c) => c !== 'Not set');

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="capamonth">
      {run && <OleSource key={`${run.from}|${run.to}|${run.n}`} start={run.from} end={run.to} ids={ALL} onReady={(c, e) => { if (c) setCtx(c); if (e) setErr(`Data could not be read: ${e}`); }} />}
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <ClipboardCheck size={20} className="text-[#1F3864]" aria-hidden />
        <div className="mr-2">
          <b className="block text-fs-17 text-[#1F3864]">Monthly CAPA — Top defect action</b>
          <span className="text-fs-12 text-slate-500">RTY trend · IPQC defects · Pareto, top 5 and CAPA sheet of every category · the PowerPoint of the plant</span>
        </div>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Columns">
          {[['month', 'Monthly'], ['week', 'Weekly']].map(([v, l]) => <button key={v} type="button" aria-pressed={unit === v} onClick={() => { setUnit(v); setCtx(null); }} className="h-8 px-2.5 text-fs-12 font-bold" style={unit === v ? { background: '#C55A11', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`capa-unit-${v}`}>{l}</button>)}
        </span>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Period">
          {[[true, unit === 'week' ? 'One week' : 'One month'], [false, unit === 'week' ? 'Week range' : 'Month range']].map(([v, l]) => <button key={l} type="button" aria-pressed={one === v} onClick={() => { setOne(v); if (v) { setFromM(toM); setFromW(toW); } }} className="h-8 px-2.5 text-fs-12 font-bold" style={one === v ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`capa-mode-${v ? 'one' : 'range'}`}>{l}</button>)}
        </span>
        {unit === 'week' ? (one ? (
          <input type="week" value={toW} max={isoWeekOf(today)} onChange={(e) => { if (e.target.value) { setToW(e.target.value); setFromW(e.target.value); } }} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label="Week" data-testid="capa-week" />
        ) : (
        <span className="inline-flex items-center gap-1 text-fs-12">
          <input type="week" value={fromW} max={toW} onChange={(e) => e.target.value && setFromW(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="From week" data-testid="capa-week-from" />
          –<input type="week" value={toW} min={fromW} max={isoWeekOf(today)} onChange={(e) => e.target.value && setToW(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="To week" data-testid="capa-week-to" />
        </span>)) : one ? (
          <input type="month" value={toM} max={thisM} onChange={(e) => { if (e.target.value) { setToM(e.target.value); setFromM(e.target.value); } }} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label="Month" data-testid="capa-month" />
        ) : (
        <span className="inline-flex items-center gap-1 text-fs-12">
          <input type="month" value={fromM} max={toM} onChange={(e) => e.target.value && setFromM(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="From month" />
          –<input type="month" value={toM} min={fromM} max={thisM} onChange={(e) => e.target.value && setToM(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="To month" />
        </span>)}
        <select value={cust} onChange={(e) => setCust(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12 font-semibold" aria-label="Customer" data-testid="capa-cust" style={{ maxWidth: 190 }}>
          <option value="">All customers</option>{customers.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" onClick={make} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700" data-testid="capa-make"><RefreshCw size={13} className={run && !ctx ? 'animate-spin' : ''} /> Show {periodLabel(unit === 'week' ? weeksOf(from, to) : monthsOf(from, to))}</button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" disabled={!M || !!busy} onClick={ppt} data-lp-xl="keep" data-testid="capa-ppt" style={{ background: "#C55A11" }} className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white shadow-sm disabled:opacity-40"><Download size={14} /> Download PPT</button>
        </div>
      </div>
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <span className="text-fs-12 font-bold text-slate-600">Categories in the deck:</span>
        {allCats.map((c) => <label key={c} className="inline-flex items-center gap-1 text-fs-12"><input type="checkbox" checked={cats.includes(c)} onChange={(e) => setCats(e.target.checked ? [...cats, c] : cats.filter((x) => x !== c))} />{c}</label>)}
        <span className="ml-auto text-fs-12 text-slate-500">{busy || (run && !ctx ? `Reading ${periodLabel(monthsOf(run.from, run.to))}…` : M ? `${M.period} · ${M.sections.length} categories · ${3 * M.sections.length + 2} slides` : '')}</span>
      </div>
      {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}

      {M && (<>
        <div role="tablist" aria-label="Deck part" className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" data-testid="capa-tabs">
          {[['overview', 'Overview · RTY & defects', null], ...M.sections.map((S) => [S.cat, S.cat, S])].map(([k, label, S]) => {
            const on = (M.sections.some((x) => x.cat === tab) ? tab : 'overview') === k;
            const open = S ? S.top.filter((t) => !t.capa.cause || !t.capa.action).length : 0;
            return <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setTab(k)} data-testid={`capa-tab-${k}`}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold ${on ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
              {label}{S && <span className="rounded px-1 text-fs-11" style={{ background: on ? 'rgba(255,255,255,.2)' : '#E2E8F0' }}>{nf(S.total)}</span>}
              {S && open > 0 && <span className="rounded px-1 text-fs-11" style={{ background: '#F59E0B', color: '#fff' }} title="top defects without cause / action">{open} to fill</span>}</button>;
          })}
          <button type="button" disabled={!!busy} onClick={ppt} data-lp-xl="keep" data-testid="capa-ppt2" style={{ background: '#C55A11' }}
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold text-white shadow-sm disabled:opacity-50"
            title={`PowerPoint of ${M.period}: ${3 * M.sections.length + 2} slides`}>
            <Download size={15} /> {busy ? 'Making PPT…' : `Generate PPT · ${3 * M.sections.length + 2} slides`}</button>
        </div>
        {M.defects.byMonth.some((x) => x.prod > 0 && x.def === 0) && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fs-12 font-semibold text-amber-900">
          No rework / rejection entry in Dixon MES for {M.defects.byMonth.filter((x) => x.prod > 0 && x.def === 0).map((x) => x.label).join(', ')} — RTY and defects of {M.defects.byMonth.filter((x) => x.prod > 0 && x.def === 0).length > 1 ? 'these months' : 'this month'} stay empty. The admin can bring them in from the plant's Line Rejection MIS: Quality entry → Import rework sheet.</div>}
        {!M.sections.some((x) => x.cat === tab) && (<>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
          {[['Production', nf(M.rty.prod)], ['Production-weighted RTY', M.rty.rty == null ? '—' : pc2(M.rty.rty)], ['RTY target', `${M.rty.target.toFixed(2)}%`], [M.unit === 'week' ? 'Weeks above target' : 'Months above target', `${M.rty.above} / ${M.rty.byMonth.filter((x) => x.rty != null).length}`], ['Defects', nf(M.defects.total)], ...M.defects.cats.slice(0, 3).map((c) => [c.cat, `${nf(c.qty)} · ${pc1(c.share)}`])].map(([k, v]) => (
            <div key={k} className={card}><span className="block text-fs-11 font-bold uppercase text-slate-500">{k}</span><b className="font-mono text-fs-20 text-[#1F3864]">{v}</b></div>))}
        </div>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))' }}>
          <div className={card}>
            <b className="mb-2 block text-fs-14 text-[#1F3864]">Line-wise monthly RTY</b>
            <table className="w-full border-collapse"><thead><tr>{[M.unit === 'week' ? 'Week' : 'Month', 'Line', 'Production', 'RTY'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
              <tbody>{M.rty.byLine.map((x) => <tr key={`${x.month}|${x.line}`}><td className={td}>{x.label}</td><td className={td}>{x.name}</td><td className={`${td} text-right font-mono`}>{nf(x.prod)}</td><td className={`${td} text-right font-mono`} style={{ color: x.rty != null && x.rty * 100 < M.rty.target ? '#B91C1C' : '#0E6E2E' }}>{x.rty == null ? 'no entry' : pc2(x.rty)}</td></tr>)}</tbody></table>
          </div>
          <div className={card}>
            <b className="mb-2 block text-fs-14 text-[#1F3864]">IPQC defects by category and month</b>
            <table className="w-full border-collapse"><thead><tr><th className={th} style={TH}>Category</th>{M.months.map((m) => <th key={m.key} className={th} style={TH}>{m.short}</th>)}<th className={th} style={TH}>Total</th><th className={th} style={TH}>Share</th></tr></thead>
              <tbody>{M.defects.cats.map((c) => <tr key={c.cat}><td className={`${td} font-bold`}>{c.cat}</td>{M.defects.byMonthCat.map((m) => <td key={m.month} className={`${td} text-right font-mono`}>{nf(m[c.cat] || 0)}</td>)}<td className={`${td} text-right font-mono font-bold`}>{nf(c.qty)}</td><td className={`${td} text-right font-mono`}>{pc1(c.share)}</td></tr>)}</tbody></table>
            <div className="mt-2 flex flex-col gap-1.5">{M.defects.insights.map((x) => <div key={x.title} style={{ borderLeft: '3px solid #2E75B6' }} className="pl-2"><b className="block text-fs-12 text-[#1F3864]">{x.title}</b><span className="text-fs-12 text-slate-700">{x.text}</span></div>)}</div>
          </div>
        </div>

        </>)}
        {M.sections.filter((S) => S.cat === tab).map((S) => (
          <div key={S.cat} className={card} data-testid={`capa-sec-${S.cat}`}>
            <b className="block text-fs-15 text-[#1F3864]">{S.cat} — {nf(S.total)} defects · {S.typeCount} types · top {S.k80.n} make {pc1(S.k80.share)}</b>
            <b className="mt-2 block text-fs-13 text-[#1F3864]">CAPA sheet — {S.cat} · fill cause, action, resp. and status of each top defect (goes into the PPT)</b>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse"><thead><tr>{['S.no', 'Defect', ...M.months.map((m) => `${m.short} %`), 'Cause (why-why)', 'Action', 'Improvement', 'Resp.', 'Status / date'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{S.top.map((t) => <CapaRow key={t.key} t={t} cat={S.cat} months={M.months} canEdit={canEdit} onSaved={loadEdits} />)}</tbody></table>
            </div>
            <b className="mt-4 block text-fs-13 text-[#1F3864]">Pareto and top {S.top.length}</b>
            <div className="lp-stack-ph mt-4 grid gap-3" style={{ gridTemplateColumns: 'minmax(260px, 1fr) minmax(420px, 2fr)' }}>
              <table className="w-full border-collapse self-start"><thead><tr>{['Defect', 'Qty', 'Share', 'Cum.'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{[...S.pareto, ...(S.others ? [S.others] : [])].map((p) => <tr key={p.defect}><td className={td}>{p.defect}</td><td className={`${td} text-right font-mono`}>{nf(p.qty)}</td><td className={`${td} text-right font-mono`}>{pc1(p.share)}</td><td className={`${td} text-right font-mono text-slate-500`}>{pc0(p.cum)}</td></tr>)}</tbody></table>
              <table className="w-full border-collapse self-start"><thead><tr>{['#', 'Top defect', 'Qty', ...M.months.map((m) => m.short), 'Main root cause', 'Main action', 'Worst line'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{S.top.map((t) => <tr key={t.key}><td className={td}>{t.sr}</td><td className={`${td} font-bold`}>{t.defect}</td><td className={`${td} text-right font-mono`}>{nf(t.qty)}</td>{M.months.map((m) => <td key={m.key} className={`${td} text-right font-mono`}>{nf(t.byMonth[m.key])}</td>)}<td className={td}>{t.cause.name} ({pc0(t.cause.share)})</td><td className={td}>{t.action.name} ({pc0(t.action.share)})</td><td className={td}>{t.worst.name} ({pc0(t.worst.share)})</td></tr>)}</tbody></table>
            </div>
          </div>
        ))}
        {!M.sections.length && <div className={`${card} text-fs-13 text-slate-500`}>No defect of the chosen categories in {M.period}.</div>}
      </>)}
    </div>
  );
}
