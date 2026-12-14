import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Minus, Plus, Save, Search, UserRound } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { nf, useOleLines } from '../components/OleParts';
import OleSource from '../components/OleSource';
import useKpiSetup, { loadKpiSetup } from '../hooks/useKpiSetup';
import { useAuth } from '../components/AuthGate';
import { stdMpOf } from '../utils/lossCost';
import { manStation, stationsOf } from '../utils/labourCost';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Man / Station (14-12-2026, plant: "man/station wali KPI bhi puri kar do") — KPI 25 made whole:
 *   Today's entry   the line's stations (KPI setup → Stations: standard manpower) with − / + for the people at each station;
 *                   Save writes the per-station entries KPI 25 reads (the Manpower system writes the same)
 *   Stations        the admin keeps the station list and the standard manpower here (no other page needed)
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
  const today = serverToday();
  const [tab, setTab] = useState('entry');
  const [date, setDate] = useState(today);
  const [line, setLine] = useState(ALL[0] || '1');
  const [count, setCount] = useState({});
  const [ops, setOps] = useState({});      // station code → [{ name, code }]
  const [find, setFind] = useState('');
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
  useEffect(() => { readDay(); }, [date, line, st.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const readRange = () => api.kpiRecs(['deploy'], rng.from, rng.to).then((j) => setDep(j.rows?.deploy || [])).catch(() => setDep([]));
  useEffect(() => { readRange(); }, [rng.from, rng.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const std = st.reduce((a, s) => a + (Number(s.stdMan) || 0), 0), act = st.reduce((a, s) => a + (Number(count[s.code]) || 0), 0);
  const save = async () => {
    setMsg('Saving…');
    try {
      for (const s of st) {
        const old = saved.find((r) => r.station === s.code);
        await api.saveKpiRec('deploy', { ...(old ? { id: old.id } : {}), date, line: Number(line), shift: old?.shift || '', station: s.code, std: Number(s.stdMan) || 0, actual: Number(count[s.code]) || 0, ops: opsText((ops[s.code] || []).slice(0, Number(count[s.code]) || 0)), note: old?.note || 'Man / Station page' });
      }
      setMsg(`Saved · Line ${line} · ${dmy(date)} · ${act} of ${std} standard (${pc(std ? act / std : null)}) · KPI 25 updated`);
      readDay(); readRange();
    } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const saveStations = async () => {
    const rows = edit.filter((s) => String(s.code || '').trim() && String(s.name || '').trim()).map((s) => ({ ...s, code: String(s.code).trim(), name: String(s.name).trim(), stdMan: Number(s.stdMan) || 0 }));
    setMsg('Saving the stations…');
    try { await api.saveKpiMaster('stations', rows); await loadKpiSetup(true); setEdit(null); setMsg(`Stations saved · ${rows.length}`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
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
      <div role="tablist" aria-label="Part" title="KPI 25 Man / Station: actual manpower ÷ standard manpower of the stations × 100 · target 100 %" className="sticky top-0 z-20 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {[['entry', "Today's entry"], ['report', 'Report'], ...(isAdmin ? [['stations', 'Stations & std manpower']] : [])].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`mps-tab-${k}`} className={`inline-flex h-10 flex-1 items-center justify-center rounded-lg px-3 text-fs-13 font-bold ${tab === k ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`} style={{ minWidth: 130 }}>{l}</button>))}
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}

      {tab === 'entry' && (<>
        <div className={card}>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <label><span className={lbl}>Date</span><input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={inp} aria-label="Date" /></label>
            <label><span className={lbl}>Line</span><select value={line} onChange={(e) => setLine(e.target.value)} className={inp} aria-label="Line">{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
            {[['Standard', std, '#1F3864'], ['Actual', act, tone(std ? act / std : null)], ['Man / station', pc(std ? act / std : null), tone(std ? act / std : null)], ['Stations short', st.filter((s) => (Number(count[s.code]) || 0) < (Number(s.stdMan) || 0)).length, '#B91C1C']].map(([k, v, c]) => (
              <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1"><span className={lbl}>{k}</span><b className="font-mono text-fs-20" style={{ color: c }}>{v}</b></div>))}
          </div>
          {saved.length > 0 && <span className="mt-1 block text-fs-12 text-emerald-800">Saved already for this day — change and save again.</span>}
        </div>
        {!st.length && <div className={card}><b className="text-fs-14 text-[#1F3864]">No station is set up for Line {line}</b><span className="block text-fs-13 text-slate-600">{isAdmin ? 'Open "Stations & std manpower" and add the stations with their standard manpower.' : 'The admin adds the stations (Stations & std manpower).'}</span></div>}
        {st.length > 0 && (
          <div className={`${card} flex flex-wrap items-center gap-2`}>
            <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-slate-300 px-2.5"><Search size={15} className="text-slate-400" aria-hidden />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a station, operator or punch code" className="h-9 w-full text-fs-13 outline-none" aria-label="Find" data-testid="mps-find" /></label>
            {canFill && <button type="button" onClick={copyPrev} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-50" data-testid="mps-copy"><Copy size={14} /> Copy the day before</button>}
            <span className="text-fs-12 text-slate-500">{Object.values(ops).reduce((a, l) => a + l.filter((o) => o.name || o.code).length, 0)} operators named of {act}</span>
          </div>)}
        {(() => {
          const q = find.trim().toLowerCase();
          const shown = st.filter((s) => !q || `${s.code} ${s.name} ${s.zone || ''} ${(ops[s.code] || []).map((o) => `${o.name} ${o.code}`).join(' ')}`.toLowerCase().includes(q));
          const zones = [...new Set(shown.map((s) => s.zone || ''))];
          if (q && !shown.length) return <div className={`${card} text-fs-13 text-slate-500`}>No station or operator matches “{find}”.</div>;
          return zones.map((z) => { const list = shown.filter((s) => (s.zone || '') === z); const zs = list.reduce((a, s) => a + (Number(s.stdMan) || 0), 0), za = list.reduce((a, s) => a + (Number(count[s.code]) || 0), 0); return (
            <section key={z || '-'} aria-label={z || 'Stations'}>
              {zones.length > 1 || z ? <div className="mb-1.5 mt-1 flex items-center gap-2 px-1"><b className="text-fs-14" style={{ color: '#1F3864' }}>{z || 'Other stations'}</b><span className="text-fs-12 text-slate-500">{list.length} stations · {za} of {zs}</span><span className="h-px flex-1 bg-slate-200" /></div> : null}
              <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 270px), 1fr))' }}>
          {list.map((s) => { const v = Number(count[s.code]) || 0, sd = Number(s.stdMan) || 0; const c = v < sd ? '#DC2626' : v > sd ? '#D97706' : '#16A34A'; const people = ops[s.code] || []; return (
            <div key={s.code} className={card} style={{ borderLeft: `4px solid ${c}` }} data-testid={`mps-st-${s.code}`}>
              <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="block text-fs-13">{s.name}</b><span className="text-fs-11 text-slate-500">{s.code} · std {sd}</span></div>
                <span className="rounded px-1.5 text-fs-11 font-bold" style={{ background: c, color: '#fff' }}>{v < sd ? `${sd - v} short` : v > sd ? `${v - sd} over` : 'OK'}</span></div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" disabled={!canFill || v <= 0} onClick={() => setN(s.code, Math.max(0, v - 1))} className="inline-flex h-10 w-12 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40" aria-label={`Less at ${s.name}`}><Minus size={16} /></button>
                <input value={v} inputMode="numeric" disabled={!canFill} onChange={(e) => setN(s.code, Math.max(0, Math.min(500, Number(e.target.value.replace(/\D/g, '')) || 0)))} className="h-10 w-full rounded-lg border border-slate-300 text-center font-mono text-fs-17 font-bold" aria-label={`People at ${s.name}`} />
                <button type="button" disabled={!canFill} onClick={() => setN(s.code, v + 1)} className="inline-flex h-10 w-12 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40" aria-label={`More at ${s.name}`}><Plus size={16} /></button>
              </div>
              {v > 0 && <div className="mt-2 flex flex-col gap-1.5" data-testid={`mps-ops-${s.code}`}>
                {Array.from({ length: Math.min(v, 6) }, (_, i) => { const o = people[i] || { name: '', code: '' }; return (
                  <div key={i} className="flex items-center gap-1.5">
                    <UserRound size={14} className="shrink-0 text-slate-400" aria-hidden />
                    <input value={o.code} disabled={!canFill} list="mps-op-codes" onChange={(e) => setOp(s.code, i, 'code', e.target.value)} placeholder="Punch code" className="h-8 w-24 shrink-0 rounded-md border border-slate-300 px-1.5 font-mono text-fs-12" aria-label={`Punch code ${i + 1} at ${s.name}`} />
                    <input value={o.name} disabled={!canFill} list="mps-op-names" onChange={(e) => setOp(s.code, i, 'name', e.target.value)} placeholder="Operator name" className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label={`Operator ${i + 1} at ${s.name}`} />
                  </div>); })}
                {v > 6 && <span className="text-fs-11 text-slate-500">names of the first 6 people</span>}
              </div>}
            </div>); })}
              </div>
            </section>); });
        })()}
        <datalist id="mps-op-codes">{opMaster.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</datalist>
        <datalist id="mps-op-names">{opMaster.map((o) => <option key={o.code} value={o.name} />)}</datalist>
        {canFill && st.length > 0 && <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-lg">
          <span className="text-fs-13 font-bold text-slate-700">{act} of {std} · {pc(std ? act / std : null)}</span>
          <button type="button" onClick={() => setCount(Object.fromEntries(st.map((s) => [s.code, Number(s.stdMan) || 0])))} className="h-10 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">All as standard</button>
          <button type="button" onClick={save} className="ml-auto inline-flex h-10 items-center gap-1 rounded-lg bg-[#1F3864] px-4 text-fs-14 font-bold text-white" data-testid="mps-save"><Save size={16} /> Save</button>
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

      {tab === 'stations' && isAdmin && (
        <div className={`${card} overflow-x-auto`}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-14 text-[#1F3864]">Stations & standard manpower</b><span className="text-fs-12 text-slate-500">Line blank = the station is on every line · the same list as KPI setup → Stations</span>
            {!edit ? <button type="button" onClick={() => setEdit(all.map((s) => ({ ...s })))} className="ml-auto h-9 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="mps-edit">Edit</button>
              : <div className="ml-auto flex gap-2"><button type="button" onClick={() => setEdit([...edit, { line: line, code: '', name: '', stdMan: 1 }])} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" data-testid="mps-add"><Plus size={14} /> Station</button>
                <button type="button" onClick={saveStations} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-fs-13 font-bold text-white" data-testid="mps-save-st"><Save size={14} /> Save stations</button>
                <button type="button" onClick={() => setEdit(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">Cancel</button></div>}</div>
          <table className="w-full border-collapse" style={{ minWidth: 640 }}>
            <thead><tr>{['Line', 'Code', 'Station', 'Std manpower', 'Area', ''].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{(edit || all).map((s, i) => <tr key={i}>
              {edit ? <>
                <td className={td}><select value={s.line || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))} className={inp} aria-label="Station line"><option value="">All lines</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></td>
                <td className={td}><input value={s.code || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} className={inp} aria-label="Station code" /></td>
                <td className={td}><input value={s.name || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={inp} aria-label="Station name" /></td>
                <td className={td}><input value={s.stdMan ?? ''} inputMode="numeric" onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, stdMan: e.target.value.replace(/\D/g, '') } : x)))} className={inp} aria-label="Std manpower" /></td>
                <td className={td}><input value={s.zone || ''} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, zone: e.target.value } : x)))} className={inp} aria-label="Area" /></td>
                <td className={td}><button type="button" onClick={() => setEdit(edit.filter((_, j) => j !== i))} className="text-red-700" aria-label="Remove station">✕</button></td>
              </> : <><td className={td}>{s.line ? `Line ${s.line}` : 'All lines'}</td><td className={td}>{s.code}</td><td className={td}>{s.name}</td><td className={`${td} text-right font-mono`}>{s.stdMan ?? ''}</td><td className={td}>{s.zone || ''}</td><td className={td}></td></>}
            </tr>)}
              {!(edit || all).length && <tr><td colSpan={6} className={`${td} text-slate-500`}>No station yet — Edit → + Station.</td></tr>}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
