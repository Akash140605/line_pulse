import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Minus, Pencil, Plus, Save, Search } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { nf, useOleLines } from '../components/OleParts';
import OleSource from '../components/OleSource';
import useKpiSetup, { loadKpiSetup } from '../hooks/useKpiSetup';
import { useAuth } from '../components/AuthGate';
import { stdMpOf } from '../utils/lossCost';
import { manStation, stationsOf, cleanStations } from '../utils/labourCost';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Man / Station (14-12-2026, plant: "man/station wali KPI bhi puri kar do") — KPI 25 made whole:
 *   Today's entry   the line's stations (KPI setup → Stations: standard manpower) with − / + for the people at each station;
 *                   Save writes the per-station entries KPI 25 reads (the Manpower system writes the same)
 *   Stations        the station list and the standard manpower are kept here (no other page needed)
 * 26-12-2026 (plant: "man/station edit nhi ho rha, ID se edit ka option do"): a login with "fill entries" and the page
 * Man / Station fills the entry AND edits the stations of its own lines (Users & logins → "Man / Station entry"); a login
 * that may only see is told so. Save is one request (it was one a station: 100 for a line).
 *   Report          line-day by line-day: actual ÷ standard, the stations short / over; a line-day with no per-station
 *                   entry uses the Morning entry (manpower at open ÷ std manpower); Excel
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1 text-left text-fs-12 font-bold';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-12';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
const pc = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
const tone = (x) => (x == null ? '#64748B' : x >= 0.98 && x <= 1.05 ? '#15803D' : x < 0.98 ? '#B91C1C' : '#B45309');
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
// 14-12-2026 (plant: "isme operator name, punch code bhi dal do"): the people at a station, kept in the entry as "Name|Punch; Name|Punch"
export const parseOps = (t) => String(t || '').split(';').map((x) => x.split('|')).map(([name, code]) => ({ name: (name || '').trim(), code: (code || '').trim() })).filter((o) => o.name || o.code);
export const opsText = (list) => (list || []).map((o) => `${String(o.name || '').replace(/[|;]/g, ' ').trim()}|${String(o.code || '').replace(/[|;]/g, ' ').trim()}`).filter((x) => x !== '|').join('; ').slice(0, 200);
const shiftDays = (d, k) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export default function ManStationPage() {
  const ALL = useOleLines();
  const me = useAuth() || {};
  const isAdmin = me.role === 'admin';
  const K = useKpiSetup();
  const canFill = isAdmin || (K.can?.fill || []).includes('deploy');
  const canSt = isAdmin || !!K.can?.stations;
  const [busy, setBusy] = useState(false);
  const [stLine, setStLine] = useState('all');   // the line shown in Stations
  useEffect(() => { loadKpiSetup(); }, []);   // the rights of THIS login (the setup is shared by the pages and outlives a log-out)
  const today = serverToday();
  const [tab, setTab] = useState('entry');
  const [date, setDate] = useState(today);
  const [line, setLine] = useState(ALL[0] || '1');
  const [count, setCount] = useState({});
  const [ops, setOps] = useState({});      // station code → [{ name, code }]
  const [find, setFind] = useState('');
  // 14-12-2026 (plant: "isko or easy to fill kro"): a quick list (one row per station, Enter → next box) or cards; area chips; show only short / not named
  const [view, setView] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 900 ? 'cards' : 'list'));
  const [zone, setZone] = useState('all');
  const [only, setOnly] = useState('all');   // all · short · noname
  const [saved, setSaved] = useState([]);   // the day's per-station entries of the line
  const [msg, setMsg] = useState('');
  const [rng, setRng] = useState({ from: shiftDays(today, -13), to: today });
  const [ctx, setCtx] = useState(null);
  const [dep, setDep] = useState([]);
  const [cost, setCost] = useState(null);
  const [edit, setEdit] = useState(null);   // stations being edited (admin)
  useEffect(() => { api.oleCost().then((r) => setCost(r?.cost || {})).catch(() => setCost({})); }, []);

  const all = K.setup?.masters?.stations || [];
  const st = useMemo(() => stationsOf(all, line), [all, line]);
  const readDay = () => api.kpiRecs(['deploy'], date, date).then((j) => {
    const rows = (j.rows?.deploy || []).filter((r) => String(r.line) === String(line));
    setSaved(rows); setCount(Object.fromEntries(st.map((s) => [s.code, rows.find((r) => r.station === s.code)?.actual ?? (Number(s.stdMan) || 0)])));
    setOps(Object.fromEntries(st.map((s) => [s.code, parseOps(rows.find((r) => r.station === s.code)?.ops)])));
  }).catch((e) => setMsg(`Could not read: ${e.message}`));
  // the people of the day before (the same line), to start from
  const copyPrev = async () => {
    setMsg('Reading the day before…');
    try {
      let rows = [], d = date;
      for (let k = 0; k < 7 && !rows.length; k++) { d = shiftDays(d, -1); const j = await api.kpiRecs(['deploy'], d, d); rows = (j.rows?.deploy || []).filter((r) => String(r.line) === String(line)); }
      if (!rows.length) { setMsg('No entry in the 7 days before for this line.'); return; }
      setCount(Object.fromEntries(st.map((s) => [s.code, rows.find((r) => r.station === s.code)?.actual ?? (Number(count[s.code]) || 0)])));
      setOps(Object.fromEntries(st.map((s) => [s.code, parseOps(rows.find((r) => r.station === s.code)?.ops)])));
      setMsg(`Copied from ${dmy(d)} — check and Save`);
    } catch (e) { setMsg(`Could not read: ${e.message}`); }
  };
  // the operators master (KPI setup → Operators): punch code → name
  const opMaster = K.setup?.masters?.operators || [];
  const nameOfCode = (c) => opMaster.find((o) => String(o.code || '').trim().toLowerCase() === String(c || '').trim().toLowerCase())?.name || '';
  const setOp = (code, i, k, v) => setOps((o) => {
    const list = [...(o[code] || [])]; while (list.length <= i) list.push({ name: '', code: '' });
    const x = { ...list[i], [k]: v };
    if (k === 'code' && !list[i].name) { const n = nameOfCode(v); if (n) x.name = n; }
    list[i] = x; return { ...o, [code]: list };
  });
  const setN = (code, n) => { setCount((c) => ({ ...c, [code]: n })); setOps((o) => ({ ...o, [code]: (o[code] || []).slice(0, Math.max(n, 0)) })); };
  useEffect(() => { readDay(); }, [date, line, st.map((s) => s.code).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const readRange = () => api.kpiRecs(['deploy'], rng.from, rng.to).then((j) => setDep(j.rows?.deploy || [])).catch(() => setDep([]));
  useEffect(() => { readRange(); }, [rng.from, rng.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const std = st.reduce((a, s) => a + (Number(s.stdMan) || 0), 0), act = st.reduce((a, s) => a + (Number(count[s.code]) || 0), 0);
  const save = async () => {
    if (busy) return;
    setBusy(true); setMsg('Saving…');
    try {
      await api.saveKpiRecs('deploy', st.map((s) => {
        const old = saved.find((r) => r.station === s.code);
        return { date, line: Number(line), shift: old?.shift || '', station: s.code, std: Number(s.stdMan) || 0, actual: Number(count[s.code]) || 0, ops: opsText((ops[s.code] || []).slice(0, Number(count[s.code]) || 0)), note: old?.note || 'Man / Station page' };
      }));
      setMsg(`Saved · Line ${line} · ${dmy(date)} · ${act} of ${std} standard (${pc(std ? act / std : null)}) · KPI 25 updated`);
      readDay(); readRange();
    } catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  // the list as it is on the server now (another login may have changed it), then the boxes open; a login gets its own lines
  const startEdit = async (ln) => {
    setTab('stations'); if (ln) setStLine(String(ln));
    setMsg('Reading the stations…');
    const j = await loadKpiSetup();
    if (!j) { setMsg('The stations could not be read — try again.'); return; }
    const list = j.setup?.masters?.stations || [];
    setEdit(list.filter((s) => isAdmin || (s.line && ALL.includes(String(s.line)))).map((s) => ({ ...s }))); setMsg('');
  };
  const saveStations = async () => {
    if (busy) return;
    const { rows, err } = cleanStations(edit, { needLine: !isAdmin });
    if (err) { setMsg(`Not saved — ${err}.`); return; }
    setBusy(true); setMsg('Saving the stations…');
    try { await api.saveKpiMaster('stations', rows); await loadKpiSetup(true); setEdit(null); setMsg(`Stations saved · ${rows.length}`); } catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };

  const M = useMemo(() => (ctx ? manStation({ days: ctx.R.days, ids: ALL, deploy: dep, stations: all, setup: ctx.D.ent.setup || {}, stdMp: Object.fromEntries(ALL.map((l) => [l, stdMpOf(cost, l)])) }) : null), [ctx, dep, all, cost, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
    downloadXlsx(buildXlsx([{ name: 'Man per station', freezeRow: 1, cols: [12, 8, 14, 10, 10, 10, 40, 30].map((width) => ({ width })),
      rows: [['Date', 'Line', 'From', 'Standard', 'Actual', 'Man / station %', 'Stations short', 'Stations over'].map(H), ...M.rows.map((r) => [dmy(r.date), `Line ${r.line}`, r.src, r.std, r.actual, pc(r.pct), r.short.map((x) => `${x.station} ${x.actual}/${x.std}`).join(', '), r.extra.map((x) => `${x.station} ${x.actual}/${x.std}`).join(', ')].map(C))] },
      { name: 'Operators', freezeRow: 1, cols: [12, 8, 12, 34, 8, 8, 26, 14].map((width) => ({ width })),
        rows: [['Date', 'Line', 'Station', 'Station name', 'Std', 'Actual', 'Operator', 'Punch code'].map(H), ...[...dep].sort((a, b) => `${a.date}${a.line}${a.station}`.localeCompare(`${b.date}${b.line}${b.station}`)).flatMap((r) => {
          const sn = all.find((x) => x.code === r.station && (!x.line || String(x.line) === String(r.line)))?.name || '';
          const list = parseOps(r.ops); return (list.length ? list : [{ name: '', code: '' }]).map((o) => [dmy(r.date), `Line ${r.line}`, r.station, sn, r.std, r.actual, o.name, o.code].map(C)); })] }]), `Man per station ${rng.from} to ${rng.to}.xlsx`);
  };

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="mpstation">
      {tab === 'report' && <OleSource key={`${rng.from}|${rng.to}`} start={rng.from} end={rng.to} ids={ALL} onReady={(c) => { if (c) setCtx(c); }} />}
      {/* 15-12-2026 (plant: "isko kam jagah me karo aur proper banao"): the parts, date, line and the day's numbers in one bar */}
      <div className={`${card} sticky top-0 z-20 flex flex-wrap items-center gap-2`} style={{ padding: 8 }}>
        <div role="tablist" aria-label="Part" title="KPI 25 Man / Station: actual manpower ÷ standard manpower of the stations × 100 · target 100 %" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
          {[['entry', "Today's entry"], ['report', 'Report'], ...(canSt ? [['stations', 'Stations']] : [])].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`mps-tab-${k}`} className="h-9 px-3 text-fs-13 font-bold" style={tab === k ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>))}
        </div>
        {tab === 'entry' && (<>
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Date" />
          <select value={line} onChange={(e) => setLine(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" aria-label="Line">{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {[['Std', std, '#1F3864'], ['Actual', act, tone(std ? act / std : null)], ['Man / station', pc(std ? act / std : null), tone(std ? act / std : null)], ['Short', st.filter((s) => (Number(count[s.code]) || 0) < (Number(s.stdMan) || 0)).length, '#B91C1C']].map(([k, v, c]) => (
              <span key={k} className="inline-flex items-baseline gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1"><span className="text-fs-11 font-bold uppercase text-slate-500">{k}</span><b className="font-mono text-fs-17" style={{ color: c }}>{v}</b></span>))}
            {saved.length > 0 && <span className="rounded-lg px-2 py-1 text-fs-11 font-bold" style={{ background: '#ECFDF5', color: '#166534' }} title="Saved already for this day — change and save again">✓ Saved</span>}
          </div>
        </>)}
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}

      {tab === 'entry' && (<>
        {K.can && !canFill && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="mps-readonly"><b>This login can only see Man / Station.</b> To edit: the admin opens Users & logins → this login → tick "Can fill the entries" and the page "Man / Station". Then log in again.</div>}
        {!st.length && <div className={card}><b className="text-fs-14 text-[#1F3864]">No station is set up for Line {line}</b><span className="block text-fs-13 text-slate-600">{canSt ? 'Open "Stations" and add the stations with their standard manpower.' : 'The admin adds the stations (Stations & std manpower).'}</span></div>}
        {st.length > 0 && (() => {
          const zonesAll = [...new Set(st.map((x) => x.zone || ''))];
          const named = (x) => (ops[x.code] || []).slice(0, Number(count[x.code]) || 0).filter((o) => o.name || o.code).length;
          const totNamed = st.reduce((a2, x) => a2 + named(x), 0);
          const chip = (on) => `inline-flex h-8 items-center gap-1 rounded-full border px-3 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;
          return (
          <div className={`${card} flex flex-wrap items-center gap-2`} style={{ padding: 8 }} data-testid="mps-tools">
            <label className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-slate-300 px-2"><Search size={14} className="text-slate-400" aria-hidden />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find station / operator / punch" className="h-8 w-full text-fs-13 outline-none" aria-label="Find" data-testid="mps-find" /></label>
            {zonesAll.length > 1 && <select value={zone} onChange={(e) => setZone(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-fs-13 font-semibold" aria-label="Area" data-testid="mps-zone">
              {[['all', `All areas · ${st.length}`], ...zonesAll.map((z) => [z, `${z || 'Other'} · ${st.filter((x) => (x.zone || '') === z).length}`])].map(([k, l]) => <option key={k || '-'} value={k}>{l}</option>)}</select>}
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Show">
              {[['all', 'All'], ['short', `Short / over · ${st.filter((x) => (Number(count[x.code]) || 0) !== (Number(x.stdMan) || 0)).length}`], ['noname', `No name · ${st.filter((x) => named(x) < (Number(count[x.code]) || 0)).length}`]].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className="h-8 px-2.5 text-fs-12 font-bold" style={only === k ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`mps-only-${k}`}>{l}</button>))}
            </span>
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="View">
              {[['list', 'List'], ['cards', 'Cards']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className="h-8 px-2.5 text-fs-12 font-bold" style={view === k ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`mps-view-${k}`}>{l}</button>)}
            </span>
            {canSt && <button type="button" onClick={() => startEdit(line)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700 hover:bg-slate-50" data-testid="mps-edit-st" title="Change the station names, codes, area and standard manpower"><Pencil size={13} /> Edit stations</button>}
            {canFill && <button type="button" onClick={copyPrev} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700 hover:bg-slate-50" data-testid="mps-copy" title="Copy the people of the day before"><Copy size={13} /> Day before</button>}
            <span className="flex items-center gap-1.5 text-fs-11 text-slate-600" title="people named of the people at the stations"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${act ? Math.round((totNamed / act) * 100) : 0}%`, background: '#2563EB' }} /></span>{totNamed}/{act} named</span>
          </div>); })()}
        {(() => {
          const q = find.trim().toLowerCase();
          const named = (x) => (ops[x.code] || []).slice(0, Number(count[x.code]) || 0).filter((o) => o.name || o.code).length;
          const shown = st.filter((x) => (zone === 'all' || (x.zone || '') === zone)
            && (only === 'all' || (only === 'short' ? (Number(count[x.code]) || 0) !== (Number(x.stdMan) || 0) : named(x) < (Number(count[x.code]) || 0)))
            && (!q || `${x.code} ${x.name} ${x.zone || ''} ${(ops[x.code] || []).map((o) => `${o.name} ${o.code}`).join(' ')}`.toLowerCase().includes(q)));
          if (st.length && !shown.length) return <div className={`${card} text-fs-13 text-slate-500`}>No station here{q ? ` matches “${find}”` : ''}.</div>;
          // Enter in a box → the next box of the list (punch code → name → next person / next station)
          const nextBox = (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            const boxes = [...document.querySelectorAll('[data-mps-box]')];
            const i = boxes.indexOf(e.currentTarget);
            if (i >= 0 && boxes[i + 1]) { boxes[i + 1].focus(); boxes[i + 1].select?.(); }
          };
          const stepper = (x, v, big) => (
            <div className="flex items-center gap-1">
              <button type="button" disabled={!canFill || v <= 0} onClick={() => setN(x.code, Math.max(0, v - 1))} className={`inline-flex ${big ? 'h-10 w-12' : 'h-7 w-7'} shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40`} aria-label={`Less at ${x.name}`}><Minus size={big ? 16 : 14} /></button>
              <input value={v} inputMode="numeric" disabled={!canFill} onFocus={(e) => e.target.select()} onChange={(e) => setN(x.code, Math.max(0, Math.min(500, Number(e.target.value.replace(/\D/g, '')) || 0)))} className={`${big ? 'h-10 w-full text-fs-17' : 'h-7 w-10 text-fs-13'} rounded-lg border border-slate-300 text-center font-mono font-bold`} aria-label={`People at ${x.name}`} />
              <button type="button" disabled={!canFill} onClick={() => setN(x.code, v + 1)} className={`inline-flex ${big ? 'h-10 w-12' : 'h-7 w-7'} shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40`} aria-label={`More at ${x.name}`}><Plus size={big ? 16 : 14} /></button>
            </div>);
          const people = (x, v, slim) => (
            <div className={slim ? 'flex flex-wrap gap-x-2 gap-y-1' : 'flex flex-col gap-1.5'} data-testid={`mps-ops-${x.code}`}>
              {Array.from({ length: Math.min(v, 6) }, (_, i) => { const o = (ops[x.code] || [])[i] || { name: '', code: '' }; return (
                <div key={i} className="flex items-center gap-1" style={slim ? { flex: '1 1 250px', maxWidth: 340 } : undefined}>
                  {(v > 1 || !slim) && <span className="w-3 shrink-0 text-right font-mono text-[10px] text-slate-400">{i + 1}</span>}
                  <input data-mps-box value={o.code} disabled={!canFill} list="mps-op-codes" onKeyDown={nextBox} onChange={(e) => setOp(x.code, i, 'code', e.target.value)} placeholder="Punch" className={`${slim ? 'h-7 w-20' : 'h-8 w-28'} shrink-0 rounded-md border border-slate-300 px-1.5 font-mono text-fs-12`} aria-label={`Punch code ${i + 1} at ${x.name}`} />
                  <input data-mps-box value={o.name} disabled={!canFill} list="mps-op-names" onKeyDown={nextBox} onChange={(e) => setOp(x.code, i, 'name', e.target.value)} placeholder="Operator name" className={`${slim ? 'h-7' : 'h-8'} min-w-0 flex-1 rounded-md border border-slate-300 px-1.5 text-fs-12`} aria-label={`Operator ${i + 1} at ${x.name}`} />
                </div>); })}
              {v > 6 && <span className="text-fs-11 text-slate-500">names of the first 6 people</span>}
              {v === 0 && <span className="text-fs-12 text-slate-400">nobody at this station</span>}
            </div>);
          const badge = (v, sd) => { const c = v < sd ? '#DC2626' : v > sd ? '#D97706' : '#16A34A'; return <span className="whitespace-nowrap rounded px-1.5 text-fs-11 font-bold" style={{ background: c, color: '#fff' }}>{v < sd ? `${sd - v} short` : v > sd ? `${v - sd} over` : 'OK'}</span>; };
          const zones = [...new Set(shown.map((x) => x.zone || ''))];
          if (view === 'list') return (
            <div className={`${card} overflow-x-auto p-0`} data-testid="mps-list">
              <table className="w-full border-collapse" style={{ minWidth: 720 }}>
                <thead><tr>{['#', 'Station', 'Std', 'People', 'Punch code · Operator name'].map((h, i) => <th key={i} className={th} style={{ ...TH, position: 'sticky', top: 0, ...(i === 2 ? { width: 40, textAlign: 'center' } : i === 3 ? { width: 170 } : i === 0 ? { width: 30 } : {}) }}>{h}</th>)}</tr></thead>
                <tbody>{zones.map((z) => [
                  (zones.length > 1 || z) && <tr key={`z-${z}`}><td colSpan={5} className="px-2 py-1 text-fs-12 font-extrabold" style={{ background: '#EEF2F8', color: '#1F3864' }}>{z || 'Other stations'} <span className="font-normal text-slate-500">· {shown.filter((x) => (x.zone || '') === z).reduce((a2, x) => a2 + (Number(count[x.code]) || 0), 0)} of {shown.filter((x) => (x.zone || '') === z).reduce((a2, x) => a2 + (Number(x.stdMan) || 0), 0)}</span></td></tr>,
                  ...shown.filter((x) => (x.zone || '') === z).map((x, i) => { const v = Number(count[x.code]) || 0, sd = Number(x.stdMan) || 0; return (
                    <tr key={x.code} className="align-middle" data-testid={`mps-st-${x.code}`} style={{ background: v !== sd ? '#FFF7F7' : undefined, boxShadow: `inset 3px 0 0 ${v < sd ? '#DC2626' : v > sd ? '#D97706' : '#16A34A'}` }}>
                      <td className={`${td} text-center font-mono text-slate-400`} style={{ paddingTop: 2, paddingBottom: 2 }}>{i + 1}</td>
                      <td className={td} style={{ minWidth: 200, paddingTop: 2, paddingBottom: 2 }}><span className="text-fs-13 font-bold leading-tight">{x.name}</span> <span className="font-mono text-[10px] text-slate-400">{x.code}</span></td>
                      <td className={`${td} text-center font-mono font-bold`} style={{ paddingTop: 2, paddingBottom: 2 }}>{sd}</td>
                      <td className={td} style={{ paddingTop: 2, paddingBottom: 2 }}><div className="flex items-center gap-1.5">{stepper(x, v, false)}{v !== sd && badge(v, sd)}</div></td>
                      <td className={td} style={{ minWidth: 300, paddingTop: 2, paddingBottom: 2 }}>{people(x, v, true)}</td>
                    </tr>); }),
                ])}</tbody>
              </table>
            </div>);
          return zones.map((z) => { const list = shown.filter((x) => (x.zone || '') === z); const zs = list.reduce((a2, x) => a2 + (Number(x.stdMan) || 0), 0), za = list.reduce((a2, x) => a2 + (Number(count[x.code]) || 0), 0); return (
            <section key={z || '-'} aria-label={z || 'Stations'}>
              {zones.length > 1 || z ? <div className="mb-1.5 mt-1 flex items-center gap-2 px-1"><b className="text-fs-14" style={{ color: '#1F3864' }}>{z || 'Other stations'}</b><span className="text-fs-12 text-slate-500">{list.length} stations · {za} of {zs}</span><span className="h-px flex-1 bg-slate-200" /></div> : null}
              <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 270px), 1fr))' }}>
                {list.map((x) => { const v = Number(count[x.code]) || 0, sd = Number(x.stdMan) || 0; const c = v < sd ? '#DC2626' : v > sd ? '#D97706' : '#16A34A'; return (
                  <div key={x.code} className={card} style={{ borderLeft: `4px solid ${c}` }} data-testid={`mps-st-${x.code}`}>
                    <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="block text-fs-13">{x.name}</b><span className="text-fs-11 text-slate-500">{x.code} · std {sd}</span></div>{badge(v, sd)}</div>
                    <div className="mt-2">{stepper(x, v, true)}</div>
                    {v > 0 && <div className="mt-2">{people(x, v, false)}</div>}
                  </div>); })}
              </div>
            </section>); });
        })()}
        <datalist id="mps-op-codes">{opMaster.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</datalist>
        <datalist id="mps-op-names">{opMaster.map((o) => <option key={o.code} value={o.name} />)}</datalist>
        {canFill && st.length > 0 && <div className="sticky flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-lg" style={{ bottom: window.innerWidth < 768 ? 'calc(66px + env(safe-area-inset-bottom, 0px))' : 44, zIndex: 30 }} data-testid="mps-savebar">{/* 26-12-2026: above the bar at the foot of the screen — Save was half hidden behind it */}
          <span className="text-fs-13 font-bold text-slate-700">{act} of {std} · {pc(std ? act / std : null)}</span>
          <button type="button" onClick={() => setCount(Object.fromEntries(st.map((s) => [s.code, Number(s.stdMan) || 0])))} className="h-10 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">All as standard</button>
          <button type="button" disabled={busy} onClick={save} className="ml-auto inline-flex h-10 items-center gap-1 rounded-lg bg-[#1F3864] px-4 text-fs-14 font-bold text-white disabled:opacity-50" data-testid="mps-save"><Save size={16} /> {busy ? 'Saving…' : 'Save'}</button>
        </div>}
      </>)}

      {tab === 'report' && (<>
        <div className={`${card} flex flex-wrap items-end gap-2`}>
          <label><span className={lbl}>From</span><input type="date" value={rng.from} max={rng.to} onChange={(e) => e.target.value && setRng({ ...rng, from: e.target.value })} className={inp} aria-label="From" /></label>
          <label><span className={lbl}>To</span><input type="date" value={rng.to} min={rng.from} max={today} onChange={(e) => e.target.value && setRng({ ...rng, to: e.target.value })} className={inp} aria-label="To" /></label>
          <button type="button" disabled={!M?.rows.length} onClick={excel} data-lp-xl="keep" className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-fs-13 font-bold text-white disabled:opacity-40"><Download size={14} /> Excel</button>
        </div>
        {!M ? <div className={card}>Reading the lines…</div> : (<>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {[['Man / station', pc(M.total.pct), tone(M.total.pct)], ['Actual / standard', `${nf(M.total.actual)} / ${nf(M.total.std)}`, '#1F3864'], ['Line-days', M.total.days, '#1F3864'], ['Stations short', M.total.shortStations, '#B91C1C'], ...M.byLine.map((b) => [`Line ${b.key}`, pc(b.pct), tone(b.pct)])].map(([k, v, c]) => (
              <div key={k} className={card}><span className={lbl}>{k}</span><b className="font-mono text-fs-20" style={{ color: c }}>{v}</b></div>))}
          </div>
          <div className={`${card} overflow-x-auto`}>
            <table className="w-full border-collapse" style={{ minWidth: 760 }} data-testid="mps-report">
              <thead><tr>{['Date', 'Line', 'From', 'Standard', 'Actual', 'Man / station', 'Stations short', 'Stations over'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
              <tbody>{[...M.rows].reverse().map((r) => <tr key={`${r.date}|${r.line}`}><td className={td}>{dmy(r.date)}</td><td className={td}>Line {r.line}</td><td className={td}>{r.src}</td><td className={`${td} text-right font-mono`}>{r.std}</td><td className={`${td} text-right font-mono`}>{r.actual}</td>
                <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(r.pct) }}>{pc(r.pct)}</td><td className={td} style={{ color: '#B91C1C' }}>{r.short.map((x) => `${x.station} ${x.actual}/${x.std}`).join(', ')}</td><td className={td} style={{ color: '#B45309' }}>{r.extra.map((x) => `${x.station} ${x.actual}/${x.std}`).join(', ')}</td></tr>)}
                {!M.rows.length && <tr><td colSpan={8} className={`${td} text-slate-500`}>No per-station entry and no Morning entry manpower in this period.</td></tr>}</tbody>
            </table>
          </div>
        </>)}
      </>)}

      {tab === 'stations' && canSt && (
        <div className={`${card} overflow-x-auto`}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-14 text-[#1F3864]">Stations & standard manpower</b><span className="text-fs-12 text-slate-500">Line blank = the station is on every line · the same list as KPI setup → Stations</span>
            <select value={stLine} onChange={(e) => setStLine(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" aria-label="Line of the list" data-testid="mps-st-line"><option value="all">Every line</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select>
            {!edit ? <button type="button" onClick={() => startEdit()} className="ml-auto h-9 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="mps-edit">Edit</button>
              : <div className="ml-auto flex gap-2"><button type="button" onClick={() => setEdit([{ line: stLine === 'all' ? line : stLine, code: '', name: '', stdMan: 1 }, ...edit])} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" data-testid="mps-add"><Plus size={14} /> Station</button>
                <button type="button" disabled={busy} onClick={saveStations} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-fs-13 font-bold text-white" data-testid="mps-save-st"><Save size={14} /> Save stations</button>
                <button type="button" onClick={() => setEdit(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">Cancel</button></div>}</div>
          <table className="w-full border-collapse" style={{ minWidth: 640 }}>
            <thead><tr>{['Line', 'Code', 'Station', 'Std manpower', 'Area', ''].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{(edit || all).map((s, i) => ((stLine !== 'all' && s.line && String(s.line) !== stLine) || (!isAdmin && s.line && !ALL.includes(String(s.line))) ? null : <tr key={i}>
              {edit ? <>
                <td className={td}><select value={s.line || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))} className={inp} aria-label="Station line">{(isAdmin || !s.line) && <option value="">{isAdmin ? 'All lines' : '— line —'}</option>}{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></td>
                <td className={td}><input value={s.code || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} className={inp} aria-label="Station code" /></td>
                <td className={td}><input value={s.name || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={inp} aria-label="Station name" /></td>
                <td className={td}><input value={s.stdMan ?? ''} inputMode="numeric" onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, stdMan: e.target.value.replace(/\D/g, '') } : x)))} className={inp} aria-label="Std manpower" /></td>
                <td className={td}><input value={s.zone || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, zone: e.target.value } : x)))} className={inp} aria-label="Area" /></td>
                <td className={td}><button type="button" onClick={() => setEdit(edit.filter((_, j) => j !== i))} className="text-red-700" aria-label="Remove station">✕</button></td>
              </> : <><td className={td}>{s.line ? `Line ${s.line}` : 'All lines'}</td><td className={td}>{s.code}</td><td className={td}>{s.name}</td><td className={`${td} text-right font-mono`}>{s.stdMan ?? ''}</td><td className={td}>{s.zone || ''}</td><td className={td}></td></>}
            </tr>))}
              {!(edit || all).length && <tr><td colSpan={6} className={`${td} text-slate-500`}>No station yet — Edit → + Station.</td></tr>}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
