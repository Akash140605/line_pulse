import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeIndianRupee, Plus, Trash2, Save, Upload, Download, Copy, History, Search, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import { readSheetFile } from '../utils/sheetRead';
import { KINDS, ratesNow, ratesOf, partCost, bomCost, variance, partsFromSheet } from '../utils/ccm';

/**
 * CCM · Cost comparison (25-12-2026, plant: "washing machine me PP / ABS material lgta hai, kuch molding parts hm bnate hain,
 * cost change hoti rehti hai, motor ki cost dollar me … variance aata rhega RM ki cost ka … hme cost ke liye bnana hai jisme
 * hm PP cost ya jo bhi cost hain woh fill kre or hme pura mil jaye … admin pr hi rkhna").
 *   Rates        ₹ a kg of every raw material, ₹ of every currency; "Keep as version" stores today's rates and prices
 *   Parts        the part list: moulded (material, weight, scrap, process ₹), bought out (price + currency), other
 *   Model cost   the BOM of every model of the Model master: part × qty → ₹ a set, by material and currency
 *   Comparison   every model at two rate sets (a version → now, or two versions): ₹, %, and what moved it
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
const NAVY = '#1F3864';
const rs = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const nf = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
const pc = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
const tone = (d) => (Math.abs(d) < 0.005 ? '#475569' : d > 0 ? '#B91C1C' : '#15803D');   // a rise in cost red, a fall green
const uid = () => `x${Math.random().toString(36).slice(2, 10)}`;
const num = (v) => (v === '' ? '' : Number(v));
const SEED_MATS = ['PP', 'ABS', 'HIPS', 'PC', 'POM', 'Nylon (PA)', 'PVC', 'Copper wire', 'MS sheet', 'Packing (carton)'];

export default function CcmPage() {
  const [doc, setDoc] = useState(null);
  const [draft, setDraft] = useState(null);
  const [models, setModels] = useState([]);
  const [tab, setTab] = useState('cmp');
  const [aId, setAId] = useState('');
  const [bId, setBId] = useState('now');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.ccm().then((j) => {
      const d = j.doc || {};
      if (!(d.mats || []).length) d.mats = SEED_MATS.map((name) => ({ id: uid(), name, rate: 0 }));
      if (!d.fx || !Object.keys(d.fx).length) d.fx = { USD: 0 };
      if (Array.isArray(d.boms)) d.boms = {};
      setDoc(d);
      const vs = d.vers || []; setAId(vs.length ? vs[vs.length - 1].id : 'now');
      if (!(d.parts || []).length) setTab('rates');
    }).catch((e) => setMsg({ ok: false, text: String(e.message || e) }));
    api.modelMaster().then((j) => setModels((j.rows || []).filter((r) => r.active !== false))).catch(() => {});
  }, []);

  const D = draft || doc;
  const edit = (fn) => setDraft((d) => { const x = structuredClone(d || doc); fn(x); return x; });
  const dirty = !!draft;
  const save = async (what) => {
    setBusy(true);
    try { const j = await api.saveCcm(draft, what || 'saved'); setDoc(j.doc); setDraft(null); setMsg({ ok: true, text: 'Saved.' }); }
    catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
    setBusy(false);
  };
  const keepVersion = async () => {
    if (dirty) { setMsg({ ok: false, text: 'Save the changes first, then keep the rates as a version.' }); return; }
    const name = window.prompt('Name of this rate version (e.g. Dec-2026, after PP rise):', new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).replace(' ', '-'));
    if (!name) return;
    try { const j = await api.ccmVersion(name); setDoc(j.doc); const vs = j.doc?.vers || []; if (vs.length) { setAId(vs[vs.length - 1].id); setBId('now'); } setMsg({ ok: true, text: `Rates kept as "${name}". Compare later changes against it.` }); }
    catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
  };
  const delVersion = async (v) => {
    if (!window.confirm(`Remove the rate version "${v.name}"?`)) return;
    try { const j = await api.ccmDelVersion(v.id); setDoc(j.doc); if (aId === v.id) setAId('now'); if (bId === v.id) setBId('now'); } catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
  };

  const vers = D?.vers || [];
  const A = useMemo(() => (D ? ratesOf(vers.find((v) => v.id === aId) || 'now', D) : null), [D, aId]); // eslint-disable-line react-hooks/exhaustive-deps
  const B = useMemo(() => (D ? ratesOf(vers.find((v) => v.id === bId) || 'now', D) : null), [D, bId]); // eslint-disable-line react-hooks/exhaustive-deps
  const partsById = useMemo(() => Object.fromEntries((D?.parts || []).map((p) => [p.id, p])), [D]);
  const matName = useMemo(() => Object.fromEntries((D?.mats || []).map((m) => [m.id, m.name])), [D]);
  const used = useMemo(() => { const u = {}; for (const b of Object.values(D?.boms || {})) for (const r of b.rows || []) u[r.part] = (u[r.part] || 0) + 1; return u; }, [D]);

  if (!D) return <div className="p-4 text-fs-14 text-slate-600">{msg ? msg.text : 'Loading …'}</div>;
  const vName = (id) => (id === 'now' ? 'Now' : vers.find((v) => v.id === id)?.name || 'Now');

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="ccm">
      <section className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-auto flex items-center gap-2">
          <BadgeIndianRupee size={22} style={{ color: NAVY }} />
          <div><b className="text-fs-17" style={{ color: NAVY }}>CCM · Cost comparison</b>
            <div className="text-fs-12 text-slate-500" style={{ textTransform: 'none' }}>Raw material ₹/kg, currency rates and part prices → the material cost of every model, and what changed it.</div></div>
        </div>
        <label className="text-fs-11 font-bold uppercase text-slate-500">Compare from<select value={aId} onChange={(e) => setAId(e.target.value)} className={`${inp} block h-9`} data-testid="ccm-a"><option value="now">Now</option>{vers.map((v) => <option key={v.id} value={v.id}>{v.name} · {String(v.at).slice(0, 10)}</option>)}</select></label>
        <label className="text-fs-11 font-bold uppercase text-slate-500">to<select value={bId} onChange={(e) => setBId(e.target.value)} className={`${inp} block h-9`} data-testid="ccm-b"><option value="now">Now</option>{vers.map((v) => <option key={v.id} value={v.id}>{v.name} · {String(v.at).slice(0, 10)}</option>)}</select></label>
        <button type="button" onClick={keepVersion} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-keep" title="Keep today's rates and part prices, to compare the next changes against"><History size={14} /> Keep rates as version</button>
        {dirty && <><button type="button" onClick={() => setDraft(null)} className={`${btn} border-slate-300 bg-white text-slate-700`}>Discard</button>
          <button type="button" onClick={() => save()} disabled={busy} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccm-save"><Save size={14} /> Save</button></>}
      </section>
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="ccm-msg">{msg.text}</div>}
      {dirty && <div className="sticky rounded-lg border-2 px-3 py-2 text-fs-13 font-bold" style={{ bottom: 44, zIndex: 30, borderColor: NAVY, background: '#EEF2FF', color: NAVY }}>Changes not saved — <button type="button" className="underline" onClick={() => save()}>Save</button></div>}

      <div className="flex flex-wrap gap-1" role="tablist">
        {[['cmp', 'Comparison'], ['model', 'Model cost'], ['parts', `Parts (${(D.parts || []).length})`], ['rates', 'Rates']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`ccm-t-${k}`}
            className={`${btn} h-8 ${tab === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>))}
      </div>

      {tab === 'rates' && <RatesTab D={D} A={A} aName={vName(aId)} edit={edit} vers={vers} delVersion={delVersion} />}
      {tab === 'parts' && <PartsTab D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} edit={edit} used={used} matName={matName} setMsg={setMsg} />}
      {tab === 'model' && <ModelTab D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} edit={edit} models={models} partsById={partsById} matName={matName} setMsg={setMsg} />}
      {tab === 'cmp' && <CmpTab D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} models={models} partsById={partsById} matName={matName} go={(id) => { setTab('model'); window.__ccmPick = id; }} />}
    </div>
  );
}

/* ───────── Rates ───────── */
function RatesTab({ D, A, aName, edit, vers, delVersion }) {
  const [cur, setCur] = useState('');
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))' }}>
      <section className={card} data-testid="ccm-mats">
        <div className="mb-2 flex items-center gap-2"><b className="mr-auto text-fs-14" style={{ color: NAVY }}>Raw materials · ₹ a kg</b>
          <button type="button" onClick={() => edit((x) => { x.mats.push({ id: uid(), name: '', rate: 0 }); })} className={`${btn} h-8 border-slate-300 bg-white text-slate-700`} data-testid="ccm-mat-add"><Plus size={14} /> Material</button></div>
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{['Material', '₹/kg now', `in ${aName}`, 'Change', 'Note', ''].map((h, i) => <th key={i} className={`${th} ${i && i < 4 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{D.mats.map((m, i) => { const a = A.mats[m.id]; const d = a ? (Number(m.rate) - a) / a : null; return (
            <tr key={m.id} className="border-b border-slate-100">
              <td className="px-1 py-1"><input value={m.name} onChange={(e) => edit((x) => { x.mats[i].name = e.target.value; })} className={`${inp} w-full`} placeholder="e.g. PP" aria-label="Material" /></td>
              <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={m.rate || ''} placeholder="0" onChange={(e) => edit((x) => { x.mats[i].rate = num(e.target.value); })} className={`${inp} w-24 text-right font-mono font-bold`} aria-label={`₹/kg ${m.name}`} data-testid={`ccm-rate-${m.name}`} /></td>
              <td className="px-2 py-1 text-right font-mono text-slate-500">{a ? nf(a) : '—'}</td>
              <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: d == null ? '#94A3B8' : tone(d) }}>{pc(d)}</td>
              <td className="px-1 py-1"><input value={m.note || ''} onChange={(e) => edit((x) => { x.mats[i].note = e.target.value; })} className={`${inp} w-full`} placeholder="grade / supplier" aria-label="Note" /></td>
              <td className="px-1 py-1"><button type="button" aria-label={`Remove ${m.name}`} onClick={() => edit((x) => { x.mats.splice(i, 1); })} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
            </tr>); })}</tbody>
        </table>
      </section>
      <div className="flex flex-col gap-3">
        <section className={card} data-testid="ccm-fx">
          <div className="mb-2 flex items-center gap-2"><b className="mr-auto text-fs-14" style={{ color: NAVY }}>Currencies · ₹ for 1</b>
            <input value={cur} onChange={(e) => setCur(e.target.value.toUpperCase().slice(0, 3))} placeholder="EUR" className={`${inp} w-20`} aria-label="New currency" />
            <button type="button" disabled={!/^[A-Z]{3}$/.test(cur) || cur === 'INR'} onClick={() => { edit((x) => { x.fx[cur] = x.fx[cur] || 0; }); setCur(''); }} className={`${btn} h-8 border-slate-300 bg-white text-slate-700 disabled:opacity-40`}><Plus size={14} /> Add</button></div>
          <table className="w-full border-collapse text-fs-13">
            <thead><tr>{['Currency', '₹ now', `in ${aName}`, 'Change', ''].map((h, i) => <th key={i} className={`${th} ${i && i < 4 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{Object.entries(D.fx).map(([c, v]) => { const a = A.fx[c]; const d = a ? (Number(v) - a) / a : null; return (
              <tr key={c} className="border-b border-slate-100"><td className="px-2 py-1 font-bold">{c}</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={v || ''} placeholder="0" onChange={(e) => edit((x) => { x.fx[c] = num(e.target.value); })} className={`${inp} w-24 text-right font-mono font-bold`} aria-label={`₹ for 1 ${c}`} data-testid={`ccm-fx-${c}`} /></td>
                <td className="px-2 py-1 text-right font-mono text-slate-500">{a ? nf(a) : '—'}</td>
                <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: d == null ? '#94A3B8' : tone(d) }}>{pc(d)}</td>
                <td className="px-1 py-1"><button type="button" aria-label={`Remove ${c}`} onClick={() => edit((x) => { delete x.fx[c]; })} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td></tr>); })}</tbody>
          </table>
        </section>
        <section className={card}>
          <b className="text-fs-14" style={{ color: NAVY }}>Rate versions</b>
          <div className="mb-2 text-fs-12 text-slate-500" style={{ textTransform: 'none' }}>Press "Keep rates as version" (top) when rates are fixed for a month or a quote — later changes are compared against it.</div>
          {!vers.length && <div className="text-fs-13 text-slate-500">No version kept yet.</div>}
          {vers.slice().reverse().map((v) => (
            <div key={v.id} className="flex items-center gap-2 border-t border-slate-100 py-1.5 text-fs-13"><b>{v.name}</b><span className="text-slate-500">{String(v.at).slice(0, 16)} · {v.by}</span>
              <button type="button" onClick={() => delVersion(v)} className="ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove ${v.name}`}><Trash2 size={15} /></button></div>))}
        </section>
      </div>
    </div>
  );
}

/* ───────── Parts ───────── */
function PartsTab({ D, A, B, aName, bName, edit, used, matName, setMsg }) {
  const [q, setQ] = useState(''); const [k, setK] = useState('');
  const fileRef = useRef(null);
  const qq = q.trim().toLowerCase();
  const list = D.parts.map((p, i) => ({ p, i })).filter(({ p }) => (!k || p.kind === k) && (!qq || `${p.code} ${p.name}`.toLowerCase().includes(qq)));
  const curs = ['INR', ...Object.keys(D.fx)];
  const onFile = async (f) => {
    if (!f) return;
    try {
      const r = partsFromSheet(await readSheetFile(f), D.mats);
      if (!r.parts.length) { setMsg({ ok: false, text: r.bad[0] || 'No parts found.' }); return; }
      let add = 0, upd = 0;
      edit((x) => { for (const p of r.parts) { const o = x.parts.find((y) => (p.code && y.code === p.code) || (!p.code && y.name.toLowerCase() === p.name.toLowerCase())); if (o) { Object.assign(o, p, { id: o.id }); upd += 1; } else { x.parts.push({ ...p, id: uid() }); add += 1; } } });
      setMsg({ ok: !r.bad.length, text: `${f.name}: ${r.parts.length} parts read (${add} new, ${upd} updated) — check and press Save.${r.bad.length ? ` ${r.bad.slice(0, 3).join(' · ')}` : ''}` });
    } catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
    if (fileRef.current) fileRef.current.value = '';
  };
  const excel = async () => {
    const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(D.parts.map((p) => { const c = partCost(p, B), a = partCost(p, A); return { 'Part code': p.code, 'Part name': p.name, Type: KINDS[p.kind], Material: matName[p.mat] || '', 'Weight g': p.wt || '', 'Scrap %': p.scrap || '', Price: p.price || '', Currency: p.kind === 'bop' ? p.cur : '', 'Process ₹': p.proc || '', [`Cost ${bName} ₹`]: +c.total.toFixed(2), [`Cost ${aName} ₹`]: +a.total.toFixed(2), 'Used in models': used[p.id] || 0 }; })), 'Parts');
    XLSX.writeFile(wb, 'CCM parts.xlsx');
  };
  return (
    <section className={card} data-testid="ccm-parts">
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="ccm-parts-file" />
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative" style={{ width: 260 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className={`${inp} w-full pl-7`} /></div>
        <select value={k} onChange={(e) => setK(e.target.value)} className={inp} aria-label="Type"><option value="">All types</option>{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <span className="mr-auto text-fs-12 text-slate-500">{list.length} shown</span>
        <button type="button" onClick={() => edit((x) => { x.parts.unshift({ id: uid(), code: '', name: '', kind: 'mould', mat: x.mats[0]?.id || '', wt: 0, scrap: 3, proc: 0, price: 0, cur: 'INR' }); })} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-part-add"><Plus size={14} /> Part</button>
        <button type="button" onClick={() => fileRef.current?.click()} className={`${btn} border-slate-300 bg-white text-slate-700`} title="Columns: Part code · Part name · Type · Material · Weight g · Scrap % · Process ₹ · Price · Currency"><Upload size={14} /> Import Excel</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`}><Download size={14} /> Excel</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 1250 }}>
        <thead><tr>{['Code', 'Part name', 'Type', 'Material', 'Weight g', 'Scrap %', 'Price', 'Cur', 'Process ₹', `Cost ${bName}`, `Cost ${aName}`, 'Change', 'Models', ''].map((h, i) => <th key={i} className={`${th} ${i >= 4 && i !== 7 && i < 13 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{list.slice(0, 600).map(({ p, i }) => { const c = partCost(p, B), a = partCost(p, A); const d = a.total ? (c.total - a.total) / a.total : null; const set = (f, v) => edit((x) => { x.parts[i][f] = v; }); const mould = p.kind === 'mould'; return (
          <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50">
            <td className="px-1 py-1"><input value={p.code} onChange={(e) => set('code', e.target.value)} className={`${inp} w-28 font-mono`} aria-label="Code" /></td>
            <td className="px-1 py-1"><input value={p.name} onChange={(e) => set('name', e.target.value)} className={`${inp} w-full`} style={{ minWidth: 170 }} placeholder="e.g. Outer tub" aria-label="Part name" /></td>
            <td className="px-1 py-1"><select value={p.kind} onChange={(e) => set('kind', e.target.value)} className={inp} aria-label="Type">{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
            <td className="px-1 py-1">{mould ? <select value={p.mat} onChange={(e) => set('mat', e.target.value)} className={inp} aria-label="Material" style={{ borderColor: p.mat ? undefined : '#F59E0B' }}><option value="">— material —</option>{D.mats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select> : <span className="text-slate-300">—</span>}</td>
            <td className="px-1 py-1 text-right">{mould ? <input type="number" min={0} value={p.wt || ''} placeholder="0" onChange={(e) => set('wt', num(e.target.value))} className={`${inp} w-20 text-right font-mono`} aria-label="Weight g" /> : ''}</td>
            <td className="px-1 py-1 text-right">{mould ? <input type="number" min={0} max={100} step={0.5} value={p.scrap || ''} placeholder="0" onChange={(e) => set('scrap', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Scrap %" /> : ''}</td>
            <td className="px-1 py-1 text-right">{!mould ? <input type="number" min={0} step={0.01} value={p.price || ''} placeholder="0" onChange={(e) => set('price', num(e.target.value))} className={`${inp} w-24 text-right font-mono`} aria-label="Price" /> : ''}</td>
            <td className="px-1 py-1">{p.kind === 'bop' ? <select value={p.cur} onChange={(e) => set('cur', e.target.value)} className={inp} aria-label="Currency">{curs.map((c) => <option key={c}>{c}</option>)}</select> : ''}</td>
            <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={p.proc || ''} placeholder="0" onChange={(e) => set('proc', num(e.target.value))} className={`${inp} w-20 text-right font-mono`} aria-label="Process ₹" title={mould ? 'Moulding conversion ₹ a piece (machine, labour, power)' : 'Freight, duty … ₹ a piece'} /></td>
            <td className="px-2 py-1 text-right font-mono font-bold">{rs(c.total)}{c.missing && <span title={`Missing: ${c.missing}`}><AlertTriangle size={13} className="ml-1 inline text-amber-500" /></span>}</td>
            <td className="px-2 py-1 text-right font-mono text-slate-500">{rs(a.total)}</td>
            <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: d == null ? '#94A3B8' : tone(d) }}>{pc(d)}</td>
            <td className="px-2 py-1 text-right font-mono">{used[p.id] || ''}</td>
            <td className="px-1 py-1"><button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (!used[p.id] || window.confirm(`${p.name} is in ${used[p.id]} model(s). Remove it from them too?`)) edit((x) => { x.parts.splice(i, 1); for (const b of Object.values(x.boms)) b.rows = (b.rows || []).filter((r) => r.part !== p.id); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table>{!D.parts.length && <div className="p-4 text-center text-fs-13 text-slate-500">No parts yet — <b>+ Part</b> to add one, or <b>Import Excel</b> (Part code · Part name · Type · Material · Weight g · Scrap % · Process ₹ · Price · Currency).</div>}</div>
    </section>
  );
}

/* ───────── Model cost ───────── */
function ModelTab({ D, A, B, aName, bName, edit, models, partsById, matName, setMsg }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(() => window.__ccmPick || '');
  const [copyFrom, setCopyFrom] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { if (window.__ccmPick) { setSel(window.__ccmPick); window.__ccmPick = null; } }, []);
  const qq = q.trim().toLowerCase();
  const list = models.filter((m) => !qq || `${m.company} ${m.model} ${m.code}`.toLowerCase().includes(qq));
  const m = models.find((x) => x.id === sel);
  const bom = D.boms[sel] || { rows: [], extra: 0 };
  const cB = bomCost(bom, partsById, B), cA = bomCost(bom, partsById, A);
  const v = variance(bom, partsById, A, B, matName);
  const setBom = (fn) => edit((x) => { const b = x.boms[sel] || (x.boms[sel] = { rows: [], extra: 0 }); fn(b); });
  const sortedParts = D.parts.slice().sort((a, b) => `${a.name}`.localeCompare(b.name));
  const onFile = async (f) => {
    if (!f) return;
    try {
      const rows = await readSheetFile(f);
      const h = rows.findIndex((r) => (r || []).some((c) => /model/i.test(String(c ?? ''))) && (r || []).some((c) => /part/i.test(String(c ?? ''))));
      if (h < 0) { setMsg({ ok: false, text: 'Need the columns Model (code or name) · Part (code or name) · Qty.' }); return; }
      const H = rows[h].map((c) => String(c ?? '').toLowerCase());
      const cm = H.findIndex((x) => /model/.test(x)), cp = H.findIndex((x) => /part/.test(x)), cq = H.findIndex((x) => /qty|quantity/.test(x));
      const mk = (s) => String(s ?? '').trim().toLowerCase();
      const byM = new Map(); for (const x of models) { if (x.code) byM.set(mk(x.code), x.id); byM.set(mk(x.model), x.id); }
      const byP = new Map(); for (const p of D.parts) { if (p.code) byP.set(mk(p.code), p.id); byP.set(mk(p.name), p.id); }
      const got = {}; const miss = new Set();
      for (const r of rows.slice(h + 1)) {
        const mi = byM.get(mk(r?.[cm])), pi = byP.get(mk(r?.[cp])); const qn = Number(r?.[cq] ?? 1) || 0;
        if (!r?.[cm] && !r?.[cp]) continue;
        if (!mi) { miss.add(`model ${r?.[cm]}`); continue; } if (!pi) { miss.add(`part ${r?.[cp]}`); continue; } if (qn <= 0) continue;
        (got[mi] || (got[mi] = [])).push({ part: pi, qty: qn });
      }
      const n = Object.keys(got).length;
      edit((x) => { for (const [id, rs0] of Object.entries(got)) x.boms[id] = { ...(x.boms[id] || {}), rows: rs0, extra: x.boms[id]?.extra || 0 }; });
      setMsg({ ok: !miss.size, text: `${n} model BOMs read — check and press Save.${miss.size ? ` Not found: ${[...miss].slice(0, 6).join(', ')}${miss.size > 6 ? ` +${miss.size - 6}` : ''}` : ''}` });
    } catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
    if (fileRef.current) fileRef.current.value = '';
  };
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'minmax(260px, 330px) minmax(0, 1fr)' }}>
      <section className={card} data-testid="ccm-models">
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <div className="mb-2 flex gap-1"><div className="relative flex-1"><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search model" className={`${inp} w-full pl-7`} /></div>
          <button type="button" onClick={() => fileRef.current?.click()} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} title="BOM Excel: Model (code or name) · Part (code or name) · Qty"><Upload size={14} /> BOM</button></div>
        <div className="overflow-y-auto" style={{ maxHeight: '68vh' }}>
          {list.map((x) => { const b = D.boms[x.id]; const t = b ? bomCost(b, partsById, B).total : null; return (
            <button key={x.id} type="button" onClick={() => setSel(x.id)} className="flex w-full items-center gap-2 border-b border-slate-100 px-2 py-1.5 text-left text-fs-13 hover:bg-slate-50" style={{ background: sel === x.id ? '#EEF2FF' : undefined }} data-testid={`ccm-m-${x.id}`}>
              <span className="min-w-0 flex-1"><b className="block truncate">{x.model}</b><span className="block truncate text-fs-11 text-slate-500">{x.company}{x.code ? ` · ${x.code}` : ''}</span></span>
              <span className="font-mono text-fs-12" style={{ color: t ? NAVY : '#CBD5E1' }}>{t ? rs(t, 0) : 'no BOM'}</span></button>); })}
          {!list.length && <div className="p-3 text-fs-13 text-slate-500">No model in the Model master.</div>}
        </div>
      </section>
      <section className={card} data-testid="ccm-bom">
        {!m ? <div className="p-6 text-center text-fs-14 text-slate-500">Pick a model on the left to fill its parts.</div> : (<>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="mr-auto"><b className="text-fs-16" style={{ color: NAVY }}>{m.model}</b><div className="text-fs-12 text-slate-500">{m.company}{m.code ? ` · ${m.code}` : ''}{m.segment ? ` · ${m.segment}` : ''}</div></div>
            <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className={inp} aria-label="Copy the parts of"><option value="">Copy the parts of …</option>{models.filter((x) => x.id !== sel && D.boms[x.id]?.rows?.length).map((x) => <option key={x.id} value={x.id}>{x.model}</option>)}</select>
            <button type="button" disabled={!copyFrom} onClick={() => { const src = D.boms[copyFrom]; if (bom.rows.length && !window.confirm('Replace the parts of this model?')) return; setBom((b) => { b.rows = structuredClone(src.rows); b.extra = src.extra || 0; }); setCopyFrom(''); }} className={`${btn} h-8 border-slate-300 bg-white text-slate-700 disabled:opacity-40`}><Copy size={14} /> Copy</button>
            <button type="button" disabled={!D.parts.length} onClick={() => setBom((b) => { b.rows.push({ part: '', qty: 1 }); })} className={`${btn} h-8 border-transparent text-white disabled:opacity-40`} style={{ background: NAVY }} data-testid="ccm-bom-add"><Plus size={14} /> Part</button>
          </div>
          <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
            {[['Material (RM)', cB.rm], ['Bought out', cB.bop], ['Process', cB.proc], ['Other ₹ a set', cB.extra], [`Total · ${bName}`, cB.total, NAVY], [`Total · ${aName}`, cA.total, '#64748B']].map(([l, val, c]) => (
              <div key={l} className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">{l}</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: c || '#0F172A' }}>{rs(val)}</div></div>))}
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: tone(v.d) }}><div className="text-fs-11 font-bold uppercase text-slate-500">Change</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: tone(v.d) }}>{v.d > 0 ? '+' : ''}{rs(v.d)} <span className="text-fs-12">{pc(v.pct)}</span></div></div>
          </div>
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-bom-table">
            <thead><tr>{['Part', 'Type', 'Material / currency', 'Qty', '₹ a piece', '₹ in set', 'Share', ''].map((h, i) => <th key={i} className={`${th} ${i >= 3 && i < 7 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{bom.rows.map((r, i) => { const p = partsById[r.part]; const c = p ? partCost(p, B) : null; const tot = c ? c.total * Number(r.qty || 0) : 0; return (
              <tr key={i} className="border-b border-slate-100">
                <td className="px-1 py-1"><select value={r.part} onChange={(e) => setBom((b) => { b.rows[i].part = e.target.value; })} className={`${inp} w-full`} style={{ minWidth: 220, borderColor: p ? undefined : '#F59E0B' }} aria-label="Part" data-testid={`ccm-bom-part-${i}`}><option value="">— choose part —</option>{sortedParts.map((x) => <option key={x.id} value={x.id}>{x.name}{x.code ? ` · ${x.code}` : ''}</option>)}</select></td>
                <td className="px-2 py-1 text-fs-12">{p ? KINDS[p.kind] : ''}</td>
                <td className="px-2 py-1 text-fs-12">{p ? (p.kind === 'mould' ? `${matName[p.mat] || '—'} · ${nf(c.kg, 3)} kg` : p.kind === 'bop' ? `${p.cur} ${nf(p.price)}` : '') : ''}{c?.missing && <span className="ml-1 font-bold text-amber-600">missing {c.missing}</span>}</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={r.qty} onChange={(e) => setBom((b) => { b.rows[i].qty = num(e.target.value); })} className={`${inp} w-20 text-right font-mono`} aria-label="Qty" /></td>
                <td className="px-2 py-1 text-right font-mono">{c ? rs(c.total) : ''}</td>
                <td className="px-2 py-1 text-right font-mono font-bold">{c ? rs(tot) : ''}</td>
                <td className="px-2 py-1 text-right font-mono text-slate-500">{cB.total && c ? `${((tot / cB.total) * 100).toFixed(1)}%` : ''}</td>
                <td className="px-1 py-1"><button type="button" aria-label="Remove" onClick={() => setBom((b) => { b.rows.splice(i, 1); })} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
              </tr>); })}
              <tr className="border-b border-slate-100"><td className="px-2 py-1 font-semibold" colSpan={5}>Other ₹ a set (labour, overhead, packing … not in the parts)</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={bom.extra || ''} placeholder="0" onChange={(e) => setBom((b) => { b.extra = num(e.target.value); })} className={`${inp} w-24 text-right font-mono`} aria-label="Other ₹ a set" /></td><td colSpan={2} /></tr>
            </tbody>
          </table>{!bom.rows.length && <div className="p-3 text-fs-13 text-slate-500">No parts yet — <b>+ Part</b>, or copy them from a similar model.{!D.parts.length && ' First add parts in the Parts tab.'}</div>}</div>
          {(Object.keys(cB.byMat).length > 0 || Object.keys(cB.byCur).length > 0) && (
            <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              <div><b className="text-fs-13" style={{ color: NAVY }}>By material</b>{Object.entries(cB.byMat).sort((a, b) => b[1] - a[1]).map(([id, val]) => <div key={id} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{matName[id] || id} · {nf(cB.kgByMat[id], 3)} kg</span><b className="font-mono">{rs(val)}</b></div>)}</div>
              <div><b className="text-fs-13" style={{ color: NAVY }}>Bought out by currency</b>{Object.entries(cB.byCur).sort((a, b) => b[1] - a[1]).map(([c, val]) => <div key={c} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{c}</span><b className="font-mono">{rs(val)}</b></div>)}</div>
              {v.drivers.length > 0 && <div><b className="text-fs-13" style={{ color: NAVY }}>What changed it · {aName} → {bName}</b>{v.drivers.map((x) => <div key={x.key} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{x.label}</span><b className="font-mono" style={{ color: tone(x.v) }}>{x.v > 0 ? '+' : ''}{rs(x.v)}</b></div>)}</div>}
            </div>)}
        </>)}
      </section>
    </div>
  );
}

/* ───────── Comparison ───────── */
function CmpTab({ D, A, B, aName, bName, models, partsById, matName, go }) {
  const [q, setQ] = useState(''); const [co, setCo] = useState(''); const [open, setOpen] = useState({}); const [sort, setSort] = useState('d');
  const rows = useMemo(() => models.filter((m) => D.boms[m.id]?.rows?.length || D.boms[m.id]?.extra).map((m) => {
    const bom = D.boms[m.id]; const v = variance(bom, partsById, A, B, matName); const c = bomCost(bom, partsById, B);
    return { m, ...v, rm: c.rm, bop: c.bop, missing: c.missing };
  }), [models, D, A, B, partsById, matName]);
  const cos = [...new Set(rows.map((r) => r.m.company).filter(Boolean))].sort();
  const qq = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!co || r.m.company === co) && (!qq || `${r.m.model} ${r.m.code}`.toLowerCase().includes(qq)))
    .sort((x, y) => (sort === 'd' ? Math.abs(y.d) - Math.abs(x.d) : sort === 'pct' ? Math.abs(y.pct || 0) - Math.abs(x.pct || 0) : sort === 'b' ? y.b - x.b : String(x.m.model).localeCompare(y.m.model)));
  // every model together, 1 set each: the drivers summed
  const all = {}; for (const r of shown) for (const d of r.drivers) all[d.label] = (all[d.label] || 0) + d.v;
  const allD = Object.entries(all).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const up = shown.filter((r) => r.d > 0.005).length, down = shown.filter((r) => r.d < -0.005).length;
  const excel = async () => {
    const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shown.map((r) => ({ Customer: r.m.company, Model: r.m.model, Code: r.m.code || '', [`Cost ${aName} ₹`]: +r.a.toFixed(2), [`Cost ${bName} ₹`]: +r.b.toFixed(2), 'Change ₹': +r.d.toFixed(2), 'Change %': r.pct == null ? '' : +(r.pct * 100).toFixed(2), 'RM ₹': +r.rm.toFixed(2), 'Bought out ₹': +r.bop.toFixed(2), 'Main reason': r.drivers[0] ? `${r.drivers[0].label} ${r.drivers[0].v > 0 ? '+' : ''}${r.drivers[0].v.toFixed(2)}` : '', ...Object.fromEntries(r.drivers.map((d) => [`${d.label} ₹`, +d.v.toFixed(2)])) }))), 'Comparison');
    XLSX.writeFile(wb, `CCM comparison ${aName} to ${bName}.xlsx`);
  };
  if (!rows.length) return <section className={`${card} p-6 text-center text-fs-14 text-slate-600`}>No model has its parts yet. Fill <b>Rates</b>, add <b>Parts</b>, then give each model its parts in <b>Model cost</b> — the comparison comes here.</section>;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
        {[['Models costed', rows.length], ['Cost went up', up, '#B91C1C'], ['Cost went down', down, '#15803D'], ['Comparing', `${aName} → ${bName}`]].map(([l, v, c]) => (
          <div key={l} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">{l}</div><div className="text-fs-18 font-extrabold" style={{ color: c || NAVY }}>{v}</div></div>))}
      </div>
      {allD.length > 0 && <section className={card}><b className="text-fs-13" style={{ color: NAVY }}>What moved the cost · all shown models, one set each</b>
        <div className="mt-1 flex flex-wrap gap-2">{allD.map(([l, v]) => <span key={l} className="border px-2 py-1 text-fs-13 font-bold" style={{ borderColor: tone(v), color: tone(v) }}>{l} {v > 0 ? '+' : ''}{rs(v)}</span>)}</div></section>}
      <section className={card} data-testid="ccm-cmp">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="relative" style={{ width: 260 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search model" className={`${inp} w-full pl-7`} /></div>
          <select value={co} onChange={(e) => setCo(e.target.value)} className={inp} aria-label="Customer"><option value="">All customers</option>{cos.map((c) => <option key={c}>{c}</option>)}</select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className={inp} aria-label="Sort"><option value="d">Biggest change ₹</option><option value="pct">Biggest change %</option><option value="b">Highest cost</option><option value="n">Model name</option></select>
          <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} ml-auto border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-cmp-xl"><Download size={14} /> Excel</button>
        </div>
        <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 980 }}>
          <thead><tr>{['', 'Customer', 'Model', `Cost ${aName}`, `Cost ${bName}`, 'Change ₹', 'Change %', 'Main reason'].map((h, i) => <th key={i} className={`${th} ${i >= 3 && i < 7 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{shown.map((r) => (
            <React.Fragment key={r.m.id}>
              <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpen((o) => ({ ...o, [r.m.id]: !o[r.m.id] }))}>
                <td className="px-2 py-1.5 text-slate-400">{open[r.m.id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                <td className="px-2 py-1.5">{r.m.company}</td>
                <td className="px-2 py-1.5"><b>{r.m.model}</b>{r.m.code && <span className="ml-1 font-mono text-fs-11 text-slate-500">{r.m.code}</span>}{r.missing > 0 && <span className="ml-1 text-fs-11 font-bold text-amber-600" title="Parts with a missing rate, weight or price">⚠ {r.missing}</span>}</td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-600">{rs(r.a)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold">{rs(r.b)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold" style={{ color: tone(r.d) }}>{r.d > 0 ? '+' : ''}{rs(r.d)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold" style={{ color: tone(r.d) }}>{pc(r.pct)}</td>
                <td className="px-2 py-1.5 text-fs-12">{r.drivers[0] ? <span style={{ color: tone(r.drivers[0].v) }}>{r.drivers[0].label} {r.drivers[0].v > 0 ? '+' : ''}{rs(r.drivers[0].v)}</span> : <span className="text-slate-400">no change</span>}</td>
              </tr>
              {open[r.m.id] && <tr><td colSpan={8} className="bg-slate-50 px-4 py-2">
                <div className="flex flex-wrap gap-2">{r.drivers.map((d) => <span key={d.key} className="border bg-white px-2 py-1 text-fs-12 font-bold" style={{ borderColor: tone(d.v), color: tone(d.v) }}>{d.label} {d.v > 0 ? '+' : ''}{rs(d.v)}</span>)}
                  <span className="text-fs-12 text-slate-600">RM {rs(r.rm)} · Bought out {rs(r.bop)}</span>
                  <button type="button" onClick={() => go(r.m.id)} className="ml-auto text-fs-12 font-bold underline" style={{ color: NAVY }}>Open its parts</button></div>
              </td></tr>}
            </React.Fragment>))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
