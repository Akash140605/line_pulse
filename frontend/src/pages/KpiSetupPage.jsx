import { ddt } from '../utils/fmt';
import DateField from '../components/DateField';
import React, { useEffect, useMemo, useState } from 'react';
import { Save, Plus, Trash2, Wand2, Search, RefreshCw } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, useOleLines } from '../components/OleParts';
import { addDays } from '../utils/mainFilter';
import { api } from '../api';
import useKpiSetup, { putKpiSetup } from '../hooks/useKpiSetup';
import { KPIS, KPI_GROUPS, kpiSetupOf } from '../utils/kpiCatalog';
import { normModel, suggestModels, modelsRan } from '../utils/modelAlias';
import { FieldInput, inpCls, missing } from '../components/KpiRecords';

/**
 * KPI setup (05-12-2026, admin) — everything the KPI pages need from the admin:
 *   KPIs & targets   each of the 38 KPIs on / off, its target and owner
 *   Masters          shifts, stations, machines, operators & skills, PM plan, critical spares, material cost, wage rates,
 *                    BOM child parts, test limits — the dropdowns of the KPI entries
 *   Model mapping    model names written on the quality / loss rows that are not MES models ("1005 NNNHS") → the MES model;
 *                    every screen then shows the MES model (the saved rows are not changed)
 *   Entry rules      typing a new defect / reason on Loss & Quality entry (off = the lists only)
 */
const TABS = [['kpis', 'KPIs & targets'], ['sources', 'Data sources'], ['masters', 'Masters'], ['alias', 'Model mapping'], ['rules', 'Entry rules']];
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-14 font-bold disabled:opacity-50';

function KpiTab({ setup }) {
  const [rows, setRows] = useState(() => Object.fromEntries(KPIS.map((k) => { const s = kpiSetupOf(setup, k.id); return [k.id, { on: s.on, target: s.target ?? '', owner: s.owner }]; })));
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const set = (id, k, v) => { setMsg(''); setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v } })); };
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const kpis = Object.fromEntries(Object.entries(rows).map(([id, r]) => [id, { on: !!r.on, ...(r.target !== '' && r.target != null ? { target: Number(r.target) } : {}), ...(r.owner ? { owner: r.owner } : {}) }]));
      const j = await api.saveKpiSetup(kpis, setup.entry || { freeText: false });
      putKpiSetup(j.setup); setMsg('Saved. The KPI pages use the new targets now.');
    } catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-[3px] border border-slate-200 bg-white" aria-label="KPIs and targets">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-13">
          <thead><tr className="bg-[#1F3864] text-left text-fs-12 text-white">
            <th className="px-2 py-1.5">Sr</th><th className="px-2 py-1.5">KPI</th><th className="px-2 py-1.5">Phase</th><th className="px-2 py-1.5">Formula</th>
            <th className="px-2 py-1.5 text-center">Show</th><th className="px-2 py-1.5">Target</th><th className="px-2 py-1.5">Owner</th></tr></thead>
          <tbody>
            {KPI_GROUPS.map((g) => (
              <React.Fragment key={g.page}>
                <tr className="bg-slate-100"><td colSpan={7} className="px-2 py-1 text-fs-13 font-extrabold text-[#1F3864]">{g.name}</td></tr>
                {KPIS.filter((k) => k.page === g.page && !k.retired).map((k) => (
                  <tr key={k.id} className="border-b border-slate-100 align-top">
                    <td className="px-2 py-1 font-mono">{k.no}</td>
                    <td className="px-2 py-1 font-bold">{k.name}<span className="block text-fs-11 font-semibold text-slate-500">{k.unit}{k.better === 'up' ? ' · higher is better' : k.better === 'down' ? ' · lower is better' : ''}</span></td>
                    <td className="px-2 py-1 text-center">{k.phase}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600" style={{ maxWidth: 360 }}>{k.formula}</td>
                    <td className="px-2 py-1 text-center"><input type="checkbox" className="h-4 w-4 accent-blue-700" aria-label={`Show ${k.name}`} checked={!!rows[k.id].on} onChange={(e) => set(k.id, 'on', e.target.checked)} /></td>
                    <td className="px-2 py-1" style={{ width: 110 }}><input type="number" step="any" min="0" aria-label={`Target ${k.name}`} disabled={!k.better} placeholder={k.better ? '' : '—'} value={rows[k.id].target} onChange={(e) => set(k.id, 'target', e.target.value)} className={`${inpCls} text-right font-mono`} /></td>
                    <td className="px-2 py-1" style={{ width: 170 }}><input aria-label={`Owner ${k.name}`} maxLength={60} value={rows[k.id].owner} onChange={(e) => set(k.id, 'owner', e.target.value)} className={inpCls} /></td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-3 py-2">
        <button type="button" disabled={busy} onClick={save} data-testid="kpi-setup-save" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}><Save size={15} aria-hidden /> {busy ? 'Saving…' : 'Save KPIs & targets'}</button>
        {msg && <span role="status" className={`text-fs-13 font-bold ${/^Not/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>}
      </div>
    </section>
  );
}

// 11-12-2026: also in the Maintenance page (only = the lists shown: machines, PM plan, critical spares)
export function MasterTab({ setup, schema, lines, models, only = null }) {
  const names = Object.keys(schema?.masters || {}).filter((n) => !only || only.includes(n));
  const [name, setName] = useState(names[0] || 'shifts');
  const def = schema?.masters?.[name];
  const [rows, setRows] = useState(() => (setup.masters?.[name] || []).map((r) => ({ ...r })));
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { setRows((setup.masters?.[name] || []).map((r) => ({ ...r }))); }, [name, setup]);
  useEffect(() => { setMsg(''); }, [name]);
  if (!def) return null;
  const ctx = { masters: setup.masters || {}, models, lines };
  const save = async () => {
    const bad = rows.findIndex((r) => missing(def.fields, r).length);
    if (bad >= 0) { setMsg(`Row ${bad + 1}: please fill ${missing(def.fields, rows[bad]).map((f) => f.label).join(', ')}`); return; }
    setBusy(true); setMsg('');
    try { const j = await api.saveKpiMaster(name, rows); putKpiSetup(j.setup); setMsg(`Saved ${rows.length} rows.`); }
    catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-[3px] border border-slate-200 bg-white" aria-label="Masters">
      <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2" role="tablist" aria-label="Master lists">
        {names.map((n) => <button key={n} type="button" role="tab" aria-selected={n === name} onClick={() => setName(n)} data-testid={`kpi-master-${n}`}
          className={`h-8 rounded-md px-2.5 text-fs-13 font-bold ${n === name ? 'bg-dixon-navy text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{schema.masters[n].label}<span className="ml-1 font-mono text-fs-11 opacity-70">{(setup.masters?.[n] || []).length}</span></button>)}
      </div>
      <div className="overflow-x-auto p-2">
        <table className="w-full border-collapse text-fs-13" aria-label={def.label}>
          <thead><tr className="text-left text-fs-12 text-slate-600">{def.fields.map((f) => <th key={f.k} className="px-1 py-1 font-bold">{f.label}{f.req ? ' *' : ''}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {def.fields.map((f) => <td key={f.k} className="px-1 py-0.5" style={{ minWidth: f.type === 'text' ? 150 : 110 }}><FieldInput f={f} label={`${f.label} row ${i + 1}`} value={r[f.k]} ctx={{ ...ctx, line: r.line || '' }} onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, [f.k]: v } : x)))} /></td>)}
                <td className="px-1"><button type="button" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove row ${i + 1}`} className="inline-grid h-8 w-8 place-items-center rounded-md text-red-600 hover:bg-red-50"><Trash2 size={15} aria-hidden /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="px-1 py-2 text-fs-13 text-slate-500">No rows yet.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-3 py-2">
        <button type="button" onClick={() => setRows((rs) => [...rs, {}])} data-testid="kpi-master-add" className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Plus size={15} aria-hidden /> Add row</button>
        <button type="button" disabled={busy} onClick={save} data-testid="kpi-master-save" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}><Save size={15} aria-hidden /> {busy ? 'Saving…' : `Save ${def.label.toLowerCase()}`}</button>
        {msg && <span role="status" className={`text-fs-13 font-bold ${/^Not|please/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>}
      </div>
    </section>
  );
}

function AliasTab({ setup, lines: ALL }) {
  const today = serverToday();
  const [from, setFrom] = useState(addDays(today, -60));
  const [names, setNames] = useState(null); const [ran, setRan] = useState(null); const [master, setMaster] = useState([]);
  const [err, setErr] = useState('');
  const [map, setMap] = useState(() => ({ ...(setup.alias || {}) }));
  const [only, setOnly] = useState(true); const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);
  const [other, setOther] = useState('');   // the row choosing another MES model
  useEffect(() => {
    let off = false; setNames(null); setRan(null); setErr('');
    api.kpiNames(from, today).then((j) => { if (!off) setNames(j?.names || []); }).catch((e) => { if (!off) { setErr(e.message); setNames([]); } });
    api.allLinesParallel({ start: from, end: today, cmin: 1, cmax: 22, lines: ALL, chunk: true, today }).then((j) => { if (!off) setRan(modelsRan(j?.lines || [])); }).catch(() => { if (!off) setRan([]); });
    api.modelMaster().then((j) => { if (!off) setMaster((j?.rows || []).map((r) => r.model).filter(Boolean)); }).catch(() => {});
    return () => { off = true; };
  }, [from, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = useMemo(() => {
    const m = new Map();
    for (const r of ran || []) m.set(normModel(r.model), r.model);
    for (const x of master) if (!m.has(normModel(x))) m.set(normModel(x), x);
    return m;
  }, [ran, master]);
  const allModels = useMemo(() => [...new Set([...(ran || []).sort((a, b) => b.qty - a.qty).map((r) => r.model), ...master])], [ran, master]);
  const rows = useMemo(() => (names || []).map((n) => {
    const exact = allModels.includes(n.name);
    const same = !exact ? known.get(normModel(n.name)) : null;   // the same model written with other signs / spaces
    const sug = exact ? [] : same ? [{ model: same, score: 100, sameDays: 0 }] : suggestModels(n, ran || [], 4);
    return { ...n, exact, same, sug };
  }), [names, allModels, known, ran]);
  const shown = rows.filter((r) => (!only || (!r.exact && !map[r.name])) && (!q || r.name.toLowerCase().includes(q.toLowerCase()) || String(map[r.name] || '').toLowerCase().includes(q.toLowerCase())));
  const todo = rows.filter((r) => !r.exact && !map[r.name]).length;
  const fillBest = (minScore) => { setMsg(''); setMap((m) => { const o = { ...m }; for (const r of rows) if (!r.exact && !o[r.name] && r.sug[0] && r.sug[0].score >= minScore) o[r.name] = r.sug[0].model; return o; }); };
  const save = async () => {
    setBusy(true); setMsg('');
    try { const clean = Object.fromEntries(Object.entries(map).filter(([k, v]) => k && v)); const j = await api.saveKpiAlias(clean); putKpiSetup(j.setup); setMap({ ...(j.setup.alias || {}) }); setMsg(`Saved ${Object.keys(j.setup.alias || {}).length} mappings. Every screen shows the MES model now (reload the screen).`); }
    catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  const dirty = JSON.stringify(Object.fromEntries(Object.entries(map).filter(([, v]) => v).sort())) !== JSON.stringify(Object.fromEntries(Object.entries(setup.alias || {}).sort()));
  return (
    <section className="rounded-[3px] border border-slate-200 bg-white" aria-label="Model mapping">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2">
        <label className="flex items-center gap-1.5 text-fs-13 font-bold text-slate-600">Written since
          <DateField aria-label="Written since" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} className={`${inpCls} w-auto`} /></label>
        <label className="flex items-center gap-1.5 text-fs-13 font-bold text-slate-600"><input type="checkbox" className="h-4 w-4 accent-blue-700" checked={only} onChange={(e) => setOnly(e.target.checked)} data-testid="alias-only" />Only names not mapped yet</label>
        <span className="relative"><Search size={14} className="absolute left-2 top-2.5 text-slate-400" aria-hidden /><input type="search" aria-label="Search names" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inpCls} w-44 pl-7`} /></span>
        <button type="button" onClick={() => setTick((t) => t + 1)} className={`${btn} h-8 border border-slate-300 bg-white text-fs-13 text-slate-700`}><RefreshCw size={14} aria-hidden /> Read again</button>
        <span className="ml-auto text-fs-13 font-semibold text-slate-600">{names ? <>{rows.length} names written · <b className={todo ? 'text-red-700' : 'text-emerald-700'}>{todo} not MES models and not mapped</b></> : ''}</span>
      </div>
      <p className="px-3 py-2 text-fs-13 text-slate-600">A name the lines wrote on the quality / loss rows that is not the MES model gets no production (its % shows —). Choose its MES model once: every screen then shows that model. The written rows are not changed — a mapping can be changed or removed any time. Suggestions: the same letters / numbers and a model that ran on the same line on the same days.</p>
      {err && <p role="alert" className="px-3 text-fs-13 font-bold text-red-700">{err}</p>}
      {names == null || ran == null ? <PageLoader label="Reading the names written and the models that ran…" /> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-fs-13" aria-label="Model names written">
            <thead><tr className="bg-[#1F3864] text-left text-fs-12 text-white">
              <th className="px-2 py-1.5">Written name</th><th className="px-2 py-1.5 text-right">Rows</th><th className="px-2 py-1.5 text-right">Qty</th><th className="px-2 py-1.5">Lines</th><th className="px-2 py-1.5">Written</th>
              <th className="px-2 py-1.5">MES model</th><th className="px-2 py-1.5">Suggestion</th></tr></thead>
            <tbody>
              {shown.slice(0, 400).map((r) => (
                <tr key={r.name} className="border-b border-slate-100 align-middle" data-testid="alias-row">
                  <td className="px-2 py-1 font-mono font-bold">{r.name}</td>
                  <td className="px-2 py-1 text-right font-mono">{nf(r.rows)}</td><td className="px-2 py-1 text-right font-mono">{nf(r.qty)}</td>
                  <td className="px-2 py-1">{r.lines.map((l) => `L${l}`).join(', ')}</td>
                  <td className="px-2 py-1 whitespace-nowrap text-fs-12">{dmy(r.first)}{r.last !== r.first ? ` – ${dmy(r.last)}` : ''}</td>
                  <td className="px-2 py-1" style={{ minWidth: 260 }}>
                    {r.exact ? <span className="font-bold text-emerald-700">✓ MES model</span> : (
                      other === r.name ? (
                        // another MES model: typed with the list of all MES models; only a MES model is taken
                        <input autoFocus list="kpi-all-models" aria-label={`Other MES model for ${r.name}`} placeholder="Type to find the MES model…" defaultValue={map[r.name] || ''} className={`${inpCls} border-blue-500`}
                          onBlur={(e) => { const v = allModels.find((m) => m === e.target.value) || allModels.find((m) => normModel(m) === normModel(e.target.value)); if (v) { setMsg(''); setMap((m) => ({ ...m, [r.name]: v })); } setOther(''); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setOther(''); }} />
                      ) : (
                      <select aria-label={`MES model for ${r.name}`} value={map[r.name] || ''} onChange={(e) => { if (e.target.value === '__other') { setOther(r.name); return; } setMsg(''); setMap((m) => ({ ...m, [r.name]: e.target.value })); }} className={`${inpCls} ${map[r.name] ? 'border-emerald-500 bg-emerald-50' : 'border-amber-400'}`}>
                        <option value="">Not mapped…</option>
                        {r.sug.map((s) => <option key={`s-${s.model}`} value={s.model}>{s.model} ({s.score})</option>)}
                        {map[r.name] && !r.sug.some((s) => s.model === map[r.name]) && <option value={map[r.name]}>{map[r.name]}</option>}
                        <option value="__other">Another MES model…</option>
                      </select>
                      )
                    )}
                  </td>
                  <td className="px-2 py-1 text-fs-12">{r.exact ? '' : r.sug[0] ? <button type="button" className="text-left font-semibold text-blue-700 hover:underline" onClick={() => setMap((m) => ({ ...m, [r.name]: r.sug[0].model }))}>{r.sug[0].model} <span className="font-mono text-slate-500">{r.sug[0].score}{r.sug[0].sameDays ? ` · ran same days ${r.sug[0].sameDays}%` : ''}</span></button> : <span className="text-slate-400">no close model</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="kpi-all-models">{other ? allModels.map((m) => <option key={m} value={m} />) : null}</datalist>
          {!shown.length && <p className="px-3 py-3 text-fs-13 font-semibold text-emerald-700">{only ? 'Every name written is a MES model or mapped.' : 'No names.'}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-3 py-2">
        <button type="button" disabled={!names} onClick={() => fillBest(70)} data-testid="alias-fill" className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Wand2 size={15} aria-hidden /> Take the suggestions of 70 and more</button>
        <button type="button" disabled={busy || !dirty} onClick={save} data-testid="alias-save" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}><Save size={15} aria-hidden /> {busy ? 'Saving…' : 'Save mapping'}</button>
        {dirty && <span className="text-fs-13 font-bold text-amber-700">Not saved yet</span>}
        {msg && <span role="status" className={`text-fs-13 font-bold ${/^Not/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>}
        <span className="ml-auto text-fs-12 text-slate-500">{Object.keys(setup.alias || {}).length} mappings saved</span>
      </div>
    </section>
  );
}

/**
 * 05-12-2026 (plant: "study the whole database"): what the line databases hold (studied on all 4 lines: DB_EMS_Dixon,
 * read only) and where each KPI comes from — scans, the line entries of this software, or the KPI entries.
 */
const DB_TABLES = [
  ['ScanStatus', 'Every qty packed: serial (product barcode), carton barcode, component code, model, date and time', 'Production, hourly, shift, model, UPH, efficiency, schedule, cycle time, OLE availability (idle gaps), traceability'],
  ['Tab_FalseScan', 'Every scan the scanner refused: barcode, message, model, time — wrong part / component for the model, carton label of another qty, serial twice, wrong barcode length, HVIR not tested', 'Child part scan (poka-yoke), traceability (serials twice blocked), HVIR interlock'],
  ['Tab_ModelMaster', 'Models: name, code, customer, barcode lengths, cartons per unit, blocked', 'Model names on every screen, model-wise KPIs'],
  ['Tab_CompanyMaster', 'Customers (Voltas, Samsung, …): panel scan allowed, serial range check, blocked', 'Customer-wise production'],
  ['Tab_ProdSerial', 'Serial ranges per month — empty on all lines', '—'],
  ['ReportServer, ReportServerTempDB', 'SQL Server Reporting Services of the line PC — no production data', '—'],
];
const SRC_OF = { auto: 'Line database scans + line entries of this software', mixed: 'Line database scans, KPI entry for what the scans cannot know', entry: 'KPI entry (no such data in the line databases)' };

function SourcesTab() {
  return (
    <section className="flex flex-col gap-3" aria-label="Data sources">
      <div className="rounded-[3px] border border-slate-200 bg-white p-3">
        <h2 className="text-fs-16 font-extrabold text-[#1F3864]">What the line databases hold</h2>
        <p className="text-fs-13 text-slate-600">All 4 lines (database DB_EMS_Dixon, Line 4 DB_EMS_Dixon4) have the same tables. The software only reads them — nothing is ever written there. There is no test machine, operator, station, breakdown or SAP data in them: those KPIs are filled on their KPI page.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-fs-13">
            <thead><tr className="bg-[#1F3864] text-left text-fs-12 text-white"><th className="px-2 py-1.5">Table</th><th className="px-2 py-1.5">What it keeps</th><th className="px-2 py-1.5">Used for</th></tr></thead>
            <tbody>{DB_TABLES.map(([t, w, u]) => <tr key={t} className="border-b border-slate-100 align-top"><td className="px-2 py-1 font-mono font-bold">{t}</td><td className="px-2 py-1">{w}</td><td className="px-2 py-1 text-slate-700">{u}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="rounded-[3px] border border-slate-200 bg-white p-3">
        <h2 className="text-fs-16 font-extrabold text-[#1F3864]">Where each KPI comes from</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-fs-13">
            <thead><tr className="bg-[#1F3864] text-left text-fs-12 text-white"><th className="px-2 py-1.5">Sr</th><th className="px-2 py-1.5">KPI</th><th className="px-2 py-1.5">Source</th><th className="px-2 py-1.5">Entry list</th></tr></thead>
            <tbody>{KPIS.filter((k) => !k.retired).map((k) => <tr key={k.id} className="border-b border-slate-100"><td className="px-2 py-1 font-mono">{k.no}</td><td className="px-2 py-1 font-bold">{k.name}</td>
              <td className="px-2 py-1" style={{ color: k.src === 'entry' ? '#8D6E00' : k.src === 'mixed' ? '#1F3864' : '#1B5E20' }}>{SRC_OF[k.src]}</td><td className="px-2 py-1 text-slate-600">{k.colls.join(', ') || '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function RulesTab({ setup }) {
  const [free, setFree] = useState(!!setup.entry?.freeText);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const save = async () => {
    setBusy(true); setMsg('');
    try { const j = await api.saveKpiSetup(setup.kpis || {}, { freeText: free }); putKpiSetup(j.setup); setMsg('Saved.'); }
    catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  return (
    <section className="flex flex-col gap-3 rounded-[3px] border border-slate-200 bg-white p-3" aria-label="Entry rules">
      <label className="flex items-start gap-2 text-fs-14">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-blue-700" checked={free} onChange={(e) => setFree(e.target.checked)} data-testid="rule-free" />
        <span><b>Lines may type a new defect / reason</b> on Loss entry, Quality entry and Loss &amp; quality (not in the list).<span className="block text-fs-13 text-slate-600">Off (standard): defects and reasons only from the lists (Setup → reasons and stations), the model only from the models that ran — so no wrong names come in. KPI entries always use dropdowns.</span></span>
      </label>
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy || free === !!setup.entry?.freeText} onClick={save} data-testid="rule-save" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}><Save size={15} aria-hidden /> {busy ? 'Saving…' : 'Save'}</button>
        {msg && <span role="status" className={`text-fs-13 font-bold ${/^Not/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>}
      </div>
    </section>
  );
}

export default function KpiSetupPage() {
  const K = useKpiSetup();
  const ALL = useOleLines();
  const [tab, setTab] = useState('kpis');
  const [models, setModels] = useState([]);
  useEffect(() => { api.modelMaster().then((j) => setModels([...new Set((j?.rows || []).map((r) => r.model).filter(Boolean))].sort())).catch(() => {}); }, []);
  if (K.err && !K.setup) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{K.err}</div>;
  if (!K.setup) return <PageLoader label="Reading the KPI setup…" />;
  if (!K.can?.setup) return <p className="rounded-lg border border-slate-200 bg-white p-4 text-fs-14 text-slate-600">Only the admin changes the KPI setup.</p>;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="KPI setup">
      <HeaderBar label="KPI setup">
        <div className={segGroup} role="tablist" aria-label="KPI setup parts">
          {TABS.map(([id, t]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`kpi-tab-${id}`} className={segBtn(tab === id, 'navy')}>{t}</button>)}
        </div>
        <span className="text-fs-13 font-semibold text-slate-600">{K.setup.at ? `Last saved ${ddt(K.setup.at)} by ${K.setup.by}` : 'Not saved yet — the starting targets are used'}</span>
      </HeaderBar>
      {tab === 'kpis' && <KpiTab setup={K.setup} />}
      {tab === 'sources' && <SourcesTab />}
      {tab === 'masters' && <MasterTab setup={K.setup} schema={K.schema} lines={ALL} models={models} />}
      {tab === 'alias' && <AliasTab setup={K.setup} lines={ALL} />}
      {tab === 'rules' && <RulesTab setup={K.setup} />}
    </div>
  );
}
