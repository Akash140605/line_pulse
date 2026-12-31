import { ddt } from '../utils/fmt';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Save, Upload, Download, Copy, History, Search, ChevronDown, ChevronRight, AlertTriangle, Cpu, X, EyeOff, Eye, Pencil } from 'lucide-react';
import { api } from '../api';
import CcmImport from '../components/CcmImport';
import { formatBook } from '../utils/ccmImport';
import { readWorkbook } from '../utils/sheetRead';
import { KINDS, ratesOf, partCost, bomCost, variance, qpaOf, wtOf, setQpa, fromCostingWorkbook, buildUp, GROUPS, grpOf, byGroup, capacityKg, addTemplate, SAWM_TEMPLATE } from '../utils/ccm';
import CcmCompare from '../components/CcmCompare';
import CcmSummary from '../components/CcmSummary';
import CcmSaved, { CcmSaveCmp } from '../components/CcmSaved';
import { isAlt, groupOf } from '../utils/ccmAlt';
import { useCcm, setCcmTab, setCcmCost, ccmTabs } from '../utils/ccmTabs';
import { cmpRows, loadCmp, clearComp, hasComp } from '../utils/ccmCmp';

const Ccm3DPair = lazy(() => import('../components/Ccm3DPair'));   // 30-12-2026: two machines side by side
const Ccm3D = lazy(() => import('../components/Ccm3D'));   // 28-12-2026: the 3D machine — its drawing library loads only when the tab is opened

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

/** a QPA box: typed freely, taken on Enter / leaving the box (half-typed numbers never reach the models) */
function QpaInput({ value, onSet, label, ...rest }) {
  const [t, setT] = useState(null);
  const done = () => { if (t != null && t !== '' && Number(t) >= 0 && Number(t) !== Number(value)) onSet(Number(t)); setT(null); };
  return <input type="number" min={0} step={1} value={t ?? value} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${inp} w-16 text-right font-mono font-bold`} aria-label={label} title="Quantity per assembly: how many of this part one machine takes" {...rest} />;
}

export default function CcmPage() {
  const [doc, setDoc] = useState(null);
  const [draft, setDraft] = useState(null);
  const [models, setModels] = useState([]);
  const { tab, cost } = useCcm(); const setTab = setCcmTab, setCost = setCcmCost;   // shared with the side menu
  const [aId, setAId] = useState('');
  const [bId, setBId] = useState('now');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  // 28-12-2026 (plant: "cost ka bhi hide kar do"): the part list opens as ours vs competitor, without the cost columns
  const [pair, setPair] = useState('');   // the kept comparison the 3D comparison opens with
  const [find, setFind] = useState('');   // the part the 3D machine sends to Parts
  const [nSaved, setNSaved] = useState(0); const [keep, setKeep] = useState(false);   // 28-12-2026: the kept comparisons · the popup that keeps one
  useEffect(() => { api.ccmCmps().then((j) => setNSaved((j.cmps || []).length)).catch(() => {}); }, []);
  const [imp, setImp] = useState(null);   // the Import Excel popup: { model } — the model open in Model cost

  useEffect(() => {
    api.ccm().then((j) => {
      const d = j.doc || {};
      if (!(d.mats || []).length) d.mats = SEED_MATS.map((name) => ({ id: uid(), name, rate: 0 }));
      if (!d.fx || !Object.keys(d.fx).length) d.fx = { USD: 0 };
      if (!Array.isArray(d.parts)) d.parts = [];
      if (!d.boms || Array.isArray(d.boms)) d.boms = {};
      if (!d.ohd || Array.isArray(d.ohd)) d.ohd = {};
      if (Array.isArray(d.fx)) d.fx = {};
      setDoc(d);
      const vs = d.vers || []; setAId(vs.length ? vs[vs.length - 1].id : 'now');
    }).catch((e) => setMsg({ ok: false, text: String(e.message || e) }));
    api.modelMaster().then((j) => setModels((j.rows || []).filter((r) => r.active !== false))).catch(() => {});
  }, []);

  const D = draft || doc;
  const edit = (fn) => setDraft((d) => { const x = structuredClone(d || doc); fn(x); return x; });
  const dirty = !!draft;
  const save = async (what) => {
    setBusy(true);
    try { const j = await api.saveCcm(draft, what || 'saved'); const d = j.doc; if (Array.isArray(d.fx)) d.fx = {}; if (!d.ohd || Array.isArray(d.ohd)) d.ohd = {}; if (Array.isArray(d.boms)) d.boms = {}; setDoc(d); setDraft(null); setMsg({ ok: true, text: 'Saved.' }); }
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
  const used = useMemo(() => { const u = {}; for (const b of Object.values(D?.boms || {})) for (const r of b.rows || []) u[r.part] = (u[r.part] || 0) + 1; for (const p of D?.parts || []) for (const r of p.sub || []) u[r.part] = (u[r.part] || 0) + 1; return u; }, [D]);

  if (!D) return <div className="p-4 text-fs-14 text-slate-600">{msg ? msg.text : 'Loading …'}</div>;
  // 28-12-2026: a comparison kept, opened again, a new one begun — the page itself is saved with it, so nothing is half done
  const rowsNow = () => cmpRows(D.parts.filter((p) => !isAlt(p)), B, partsById, matName);
  const store = async (x, what) => { const j = await api.saveCcm(x, what); const d = j.doc; for (const k of ['fx', 'ohd', 'boms']) if (!d[k] || Array.isArray(d[k])) d[k] = {}; setDoc(d); setDraft(null); };
  const keptCmp = async (c) => { const x = structuredClone(D); x.cmp = { ...(x.cmp || {}), id: c.id, name: c.name }; await store(x, `comparison "${c.name}" kept`); setKeep(false); api.ccmCmps().then((j) => setNSaved((j.cmps || []).length)).catch(() => {}); setMsg({ ok: true, text: `Saved: "${c.name}" is in Saved comparisons.` }); };
  const editCmp = (c) => { if (D.cmp?.id !== c.id && hasComp(D.parts) && !window.confirm(`Open "${c.name}" in Parts? The competitor's figures now in Parts are replaced${D.cmp?.id ? '' : ' (they are not kept as a comparison yet)'}. Our own figures stay.`)) return; const x = structuredClone(D); const lost = loadCmp(x, c); setDraft(x); setTab('parts'); setMsg({ ok: !lost, text: `"${c.name}" is open in Parts${lost ? ` — ${lost} of its parts are no longer in the list` : ''}. Change it, then Save comparison.` }); };
  const newCmp = () => { if (hasComp(D.parts) && !window.confirm(`Start a new competitor? The competitor's figures in Parts are emptied${D.cmp?.id ? ` ("${D.cmp.name}" stays in Saved comparisons as last saved)` : ' — they are NOT kept as a comparison yet'}. Our own figures stay.`)) return; const x = structuredClone(D); clearComp(x); setDraft(x); setMsg({ ok: true, text: 'New comparison: write the competitor\'s name, then its material, weight and readings.' }); };
  const vName = (id) => (id === 'now' ? 'Now' : vers.find((v) => v.id === id)?.name || 'Now');

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="ccm">
      {/* 28-12-2026 (plant: "isko theek karo, rate abhi ruk jao"): without cost — the parts and the BOM of the models only; Show cost brings the ₹ back */}
      <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {ccmTabs(cost).map(([k, l]) => [k, k === 'parts' ? `${l} (${(D.parts || []).length})` : k === 'saved' && nSaved ? `${l} (${nSaved})` : l]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`ccm-t-${k}`}
              className={`${btn} ${tab === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>))}
        </div>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {cost && <><label className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-500">Compare<select value={aId} onChange={(e) => setAId(e.target.value)} className={`${inp} h-9`} data-testid="ccm-a"><option value="now">Now</option>{vers.map((v) => <option key={v.id} value={v.id}>{v.name} · {String(v.at).slice(0, 10)}</option>)}</select></label>
          <label className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-500">with<select value={bId} onChange={(e) => setBId(e.target.value)} className={`${inp} h-9`} data-testid="ccm-b"><option value="now">Now</option>{vers.map((v) => <option key={v.id} value={v.id}>{v.name} · {String(v.at).slice(0, 10)}</option>)}</select></label>
          <button type="button" onClick={keepVersion} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-keep" title="Keep today's rates and part prices, to compare the next changes against"><History size={14} /> Keep rates as version</button></>}
          <button type="button" onClick={() => setCost(!cost)} aria-pressed={cost} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid={cost ? 'ccm-hidecost' : 'ccm-showcost'} title="Rates, prices, the cost of a model and the comparison">{cost ? <EyeOff size={14} /> : <Eye size={14} />} {cost ? 'Hide cost' : 'Show cost'}</button>
          {dirty && <><button type="button" onClick={() => setDraft(null)} className={`${btn} border-slate-300 bg-white text-slate-700`}>Discard</button>
            <button type="button" onClick={() => save()} disabled={busy} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccm-save"><Save size={14} /> Save</button></>}
        </span>
      </section>
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="ccm-msg">{msg.text}</div>}
      {dirty && <div className="sticky rounded-lg border-2 px-3 py-2 text-fs-13 font-bold" style={{ bottom: 44, zIndex: 30, borderColor: NAVY, background: '#EEF2FF', color: NAVY }}>Changes not saved — <button type="button" className="underline" onClick={() => save()}>Save</button></div>}

      {imp && <CcmImport D={D} models={models} model={imp.model} put={(x) => setDraft(x)} uid={uid} onClose={() => setImp(null)} setMsg={setMsg} />}

      {keep && <CcmSaveCmp rows={rowsNow()} cmp={D.cmp} onClose={() => setKeep(false)} onSaved={keptCmp} />}
      {tab === '3d' && <Suspense fallback={<div className="p-6 text-center text-fs-14 text-slate-500">Building the machine …</div>}><Ccm3D D={D} R={B} partsById={partsById} matName={matName} models={models} our={D.cmp?.our || 'Dixon'} comp={D.cmp?.comp || 'Competitor'} edit={edit} goParts={(p) => { setFind(p.code || p.name); setTab('parts'); }} /></Suspense>}
      {tab === '3dc' && <Suspense fallback={<div className="p-6 text-center text-fs-14 text-slate-500">Building the two machines …</div>}><Ccm3DPair key={pair} start={pair} D={D} R={B} partsById={partsById} matName={matName} models={models} our={D.cmp?.our || 'Dixon'} comp={D.cmp?.comp || 'Competitor'} edit={edit} onFill={() => { try { localStorage.setItem('ems.ccm.side', 'c'); } catch { /* storage blocked */ } setTab('parts'); }} /></Suspense>}
      {tab === 'sum' && <CcmSummary rows={rowsNow()} our={D.cmp?.our || 'Dixon'} comp={D.cmp?.comp || 'Competitor'} title={D.cmp?.name || ''} onSave={() => setKeep(true)} onFill={() => { try { localStorage.setItem('ems.ccm.side', 'c'); } catch { /* storage blocked */ } setTab('parts'); }} />}
      {tab === 'saved' && <CcmSaved cur={D.cmp?.id || ''} onCount={setNSaved} onEdit={editCmp} onSee={(c) => { setPair(c.id); setTab('3dc'); }} />}
      {tab === 'rates' && cost && <RatesTab D={D} A={A} aName={vName(aId)} edit={edit} vers={vers} delVersion={delVersion} live0={doc?.fxLive || null} setMsg={setMsg} />}
      {tab === 'parts' && !cost && <CcmCompare D={D} R={B} edit={edit} partsById={partsById} matName={matName} used={used} uid={uid} put={(x) => setDraft(x)} setMsg={setMsg} openImport={() => setImp({ model: '' })} models={models} onKeep={() => setKeep(true)} onNew={newCmp} find={find} onFind={setFind} />}
      {tab === 'parts' && cost && <PartsTab D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} edit={edit} used={used} matName={matName} setMsg={setMsg} partsById={partsById} put={(x) => setDraft(x)} openImport={() => setImp({ model: '' })} models={models} />}
      {tab === 'model' && <ModelTab key={cost ? 'c' : 'n'} cost={cost} D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} edit={edit} models={models} partsById={partsById} matName={matName} setMsg={setMsg} put={(x) => setDraft(x)} openImport={(id) => setImp({ model: id || '' })} />}
      {tab === 'cmp' && cost && <CmpTab D={D} A={A} B={B} aName={vName(aId)} bName={vName(bId)} models={models} partsById={partsById} matName={matName} go={(id) => { setTab('model'); window.__ccmPick = id; }} />}
    </div>
  );
}

/* ───────── Rates ───────── */
function RatesTab({ D, A, aName, edit, vers, delVersion, live0, setMsg }) {
  const [cur, setCur] = useState('');
  // 25-12-2026 (plant: "usd ko live uthao"): the live rate from the internet (server side, an hour old at most)
  const [live, setLive] = useState(live0);
  const [lBusy, setLBusy] = useState(false);
  const getLive = async (force) => {
    setLBusy(true);
    try { const j = await api.ccmFx(force); if (j.live) setLive(j.live); else setMsg({ ok: false, text: j.error || 'The live rate could not be read.' }); }
    catch (e) { setMsg({ ok: false, text: `Live rate: ${String(e.message || e)}` }); }
    setLBusy(false);
  };
  useEffect(() => { if (!live) getLive(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const useLive = () => { if (!live?.rates) return; let k = 0; edit((x) => { for (const c of Object.keys(x.fx)) if (live.rates[c]) { x.fx[c] = live.rates[c]; k += 1; } }); setMsg({ ok: true, text: `Live rates put in (${Object.keys(D.fx).filter((c) => live.rates[c]).map((c) => `${c} ₹${live.rates[c]}`).join(', ')}) — press Save.` }); };
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))' }}>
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
            <thead><tr>{['Currency', '₹ now', 'Live', `in ${aName}`, 'Change', ''].map((h, i) => <th key={i} className={`${th} ${i && i < 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{Object.entries(D.fx).map(([c, v]) => { const a = A.fx[c]; const d = a ? (Number(v) - a) / a : null; const lv = live?.rates?.[c]; return (
              <tr key={c} className="border-b border-slate-100"><td className="px-2 py-1 font-bold">{c}</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={v || ''} placeholder="0" onChange={(e) => edit((x) => { x.fx[c] = num(e.target.value); })} className={`${inp} w-24 text-right font-mono font-bold`} aria-label={`₹ for 1 ${c}`} data-testid={`ccm-fx-${c}`} /></td>
                <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: '#047857' }} data-testid={`ccm-live-${c}`}>{lv ? nf(lv, 4) : '—'}</td>
                <td className="px-2 py-1 text-right font-mono text-slate-500">{a ? nf(a) : '—'}</td>
                <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: d == null ? '#94A3B8' : tone(d) }}>{pc(d)}</td>
                <td className="px-1 py-1"><button type="button" aria-label={`Remove ${c}`} onClick={() => edit((x) => { delete x.fx[c]; })} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td></tr>); })}</tbody>
          </table>
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-fs-12">
            <label className="flex items-center gap-1.5 font-bold" style={{ color: NAVY }}><input type="checkbox" checked={!!D.fxAuto} onChange={(e) => edit((x) => { x.fxAuto = e.target.checked; if (e.target.checked && live?.rates) for (const c of Object.keys(x.fx)) if (live.rates[c]) x.fx[c] = live.rates[c]; })} data-testid="ccm-fx-auto" /> Always the live rate (updated every hour)</label>
            <button type="button" onClick={useLive} disabled={!live?.rates || D.fxAuto} className={`${btn} h-8 border-emerald-300 bg-emerald-50 text-emerald-800 disabled:opacity-40`} data-testid="ccm-fx-use">Use live rate now</button>
            <button type="button" onClick={() => getLive(true)} disabled={lBusy} className={`${btn} h-8 border-slate-300 bg-white text-slate-700 disabled:opacity-40`}>{lBusy ? 'Reading …' : 'Refresh live'}</button>
            <span className="text-slate-500" style={{ textTransform: 'none' }}>{live?.rates ? `Live: ${live.src} · read ${ddt(String(live.at || '').slice(0, 16))}${live.upd ? ` · rate of ${live.upd.replace(/ \+0000$/, ' UTC')}` : ''}${live.stale ? ' · could not refresh, last rate shown' : ''}` : lBusy ? 'Reading the live rate …' : 'Live rate not read yet'}</span>
          </div>
        </section>
        <section className={card} data-testid="ccm-ohd">
          <b className="text-fs-14" style={{ color: NAVY }}>Overhead & profit · price build-up</b>
          <div className="mb-2 text-fs-12 text-slate-500" style={{ textTransform: 'none' }}>Leave 0 for the plain material cost. Material = RM + bought out; conversion = process + SMT / THT / test + other ₹ a set.</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {[['matOh', 'Material overhead %', 'on material'], ['mfgOh', 'Mfg overhead %', 'on conversion'], ['sga', 'SG&A / admin %', 'on cost'], ['profit', 'Profit %', 'on cost + SG&A'], ['freight', 'Freight %', 'on ex-works']].map(([k, l, h]) => (
              <label key={k} className="text-fs-11 font-bold uppercase text-slate-500">{l}<input type="number" min={0} step={0.1} value={D.ohd?.[k] || ''} placeholder="0" onChange={(e) => edit((x) => { x.ohd = { ...(x.ohd || {}), [k]: num(e.target.value) }; })} className={`${inp} block w-full text-right font-mono font-bold`} data-testid={`ccm-ohd-${k}`} /><span className="text-fs-11 font-normal normal-case text-slate-400">{h}</span></label>))}
          </div>
        </section>
        <section className={card}>
          <b className="text-fs-14" style={{ color: NAVY }}>Rate versions</b>
          <div className="mb-2 text-fs-12 text-slate-500" style={{ textTransform: 'none' }}>Press "Keep rates as version" (top) when rates are fixed for a month or a quote — later changes are compared against it.</div>
          {!vers.length && <div className="text-fs-13 text-slate-500">No version kept yet.</div>}
          {vers.slice().reverse().map((v) => (
            <div key={v.id} className="flex items-center gap-2 border-t border-slate-100 py-1.5 text-fs-13"><b>{v.name}</b><span className="text-slate-500">{ddt(String(v.at).slice(0, 16))} · {v.by}</span>
              <button type="button" onClick={() => delVersion(v)} className="ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove ${v.name}`}><Trash2 size={15} /></button></div>))}
        </section>
      </div>
    </div>
  );
}

/* ───────── Parts ───────── */
function PartsTab({ D, A, B, aName, bName, edit, used, matName, setMsg, partsById, put, openImport, models }) {
  // an import changes the doc at once (not in a state updater) so its counts are right for the message
  const now = (fn) => { const x = structuredClone(D); fn(x); put(x); };
  const [q, setQ] = useState(''); const [k, setK] = useState(''); const [g, setG] = useState('');
  const [open, setOpen] = useState('');   // the sub-assembly whose parts are open below
  const wbRef = useRef(null);
  const qq = q.trim().toLowerCase();
  const list = D.parts.map((p, i) => ({ p, i })).filter(({ p }) => (!k || p.kind === k) && (!g || grpOf(p) === g) && (!qq || `${p.code} ${p.name} ${p.alt || ''}`.toLowerCase().includes(qq)));
  const curs = ['INR', ...Object.keys(D.fx)];
  // 25-12-2026: the Bare PCB / PCBA costing workbooks → parts (and the PCBA as a sub-assembly with its SMT / THT / test ₹)
  const onWorkbook = async (f) => {
    if (!f) return;
    try {
      const r = fromCostingWorkbook(await readWorkbook(await f.arrayBuffer()));
      if (!r.kind) { setMsg({ ok: false, text: `${f.name}: ${r.note}` }); return; }
      let add = 0, upd = 0, fxAdd = [];
      let assyId = '';
      now((x) => {
        const idOf = {};
        for (const p of r.parts) {
          const o = x.parts.find((y) => (p.code && y.code === p.code) || y.name.toLowerCase() === p.name.toLowerCase());
          const rec = { ...p, adder: p.adder || (r.kind === 'pcba' && p.kind === 'bop' ? r.adder : 0) };
          if (o) { Object.assign(o, rec, { id: o.id, kind: o.kind === 'assy' ? 'assy' : rec.kind }); idOf[p.code] = o.id; upd += 1; } else { const id = uid(); x.parts.push({ ...rec, id }); idOf[p.code] = id; add += 1; }
        }
        for (const [c, v] of Object.entries(r.fx || {})) if (!(Number(x.fx[c]) > 0) && r.parts.some((p) => p.cur === c)) { x.fx[c] = v; fxAdd.push(`${c} ${v}`); }
        if (r.kind === 'pcba') {
          const sub = r.sub.filter((s0) => idOf[s0.code]).map((s0) => ({ part: idOf[s0.code], qty: s0.qty }));
          let a0 = x.parts.find((y) => y.kind === 'assy' && y.code === r.assy.code);
          if (!a0) { a0 = { id: uid(), code: r.assy.code, name: r.assy.name, kind: 'assy', mat: '', wt: 0, scrap: 0, price: 0, cur: 'INR', loss: 0, adder: 0 }; x.parts.unshift(a0); add += 1; } else upd += 1;
          Object.assign(a0, { name: r.assy.name.slice(0, 80), sub, smt: Math.round(r.conv.smt * 100) / 100, tht: Math.round(r.conv.tht * 100) / 100, test: Math.round(r.conv.test * 100) / 100, proc: Math.round(r.conv.proc * 100) / 100, note: `From ${f.name}`.slice(0, 120) });
          assyId = a0.id;
        }
      });
      if (assyId) { setOpen(assyId); setK(''); }
      setMsg({ ok: true, text: `${f.name}: ${r.kind === 'pcba' ? `PCBA "${r.assy.code}" with ${r.sub.length} BOM lines` : 'Bare PCB price'} — ${add} new, ${upd} updated${r.kind === 'pcba' ? `, sourcing adder ${r.adder}% on bought-out parts` : ''}${fxAdd.length ? ` · currency rates filled from the workbook: ${fxAdd.join(', ')} (check them)` : ''}. Check and press Save.` });
    } catch (e) { setMsg({ ok: false, text: `${f.name}: ${String(e.message || e)}` }); }
    if (wbRef.current) wbRef.current.value = '';
  };
  const excel = async () => {
    // the same workbook the import reads (Parts · Model BOM · How to fill), then the costs and the sub-assemblies
    const XLSX = await import('xlsx'); const wb = formatBook(XLSX, D, models);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(D.parts.map((p) => { const c = partCost(p, B, partsById), a = partCost(p, A, partsById), q2 = qpaOf(p), w = wtOf(p, B, partsById); return { 'Costed code': p.code, 'Costed part': p.name, 'g a piece': w || '', 'Nos. a machine': q2, 'g in a machine': w * q2 || '', [`Cost ${bName} ₹`]: +c.total.toFixed(2), [`Cost ${aName} ₹`]: +a.total.toFixed(2), [`Cost × QPA ${bName} ₹`]: +(c.total * q2).toFixed(2), 'Used in': used[p.id] || 0 }; })), 'Cost');
    for (const p of D.parts.filter((x) => x.kind === 'assy' && (x.sub || []).length)) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(p.sub.map((r) => { const c = partsById[r.part]; const k2 = c ? partCost(c, B, partsById) : null; return { 'Sub-part code': c?.code || '', 'Sub-part': c?.name || '?', QPA: r.qty, '₹ a piece': k2 ? +k2.total.toFixed(4) : '', '₹ in set': k2 ? +(k2.total * r.qty).toFixed(2) : '' }; })), String(p.code || p.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    }
    XLSX.writeFile(wb, 'CCM parts.xlsx');
  };
  const oa = D.parts.findIndex((p) => p.id === open && p.kind === 'assy');
  return (
    <div className="flex flex-col gap-3">
    {oa >= 0 && <AssyEditor D={D} i={oa} edit={edit} B={B} A={A} bName={bName} aName={aName} partsById={partsById} matName={matName} close={() => setOpen('')} />}
    <section className={card} data-testid="ccm-parts">
      <input ref={wbRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => onWorkbook(e.target.files?.[0])} data-testid="ccm-wb-file" />
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative" style={{ width: 260 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className={`${inp} w-full pl-7`} /></div>
        <select value={k} onChange={(e) => setK(e.target.value)} className={inp} aria-label="Type"><option value="">All types</option>{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={g} onChange={(e) => setG(e.target.value)} className={inp} aria-label="Group"><option value="">All groups</option>{GROUPS.map((x) => <option key={x}>{x}</option>)}</select>
        <span className="mr-auto text-fs-12 text-slate-500">{list.length} shown{(() => { let net = 0, rm = 0; for (const { p } of list) { const q2 = qpaOf(p); net += wtOf(p, B, partsById) * q2; rm += partCost(p, B, partsById).kg * q2; } return net > 0 ? <b className="ml-2" style={{ color: NAVY }} data-testid="ccm-parts-wt" title="Σ weight × QPA of the shown parts">Total weight {nf(net / 1000, 3)} kg{rm > 0 ? ` · raw material with scrap ${nf(rm, 3)} kg` : ''}</b> : null; })()}</span>
        <button type="button" onClick={() => edit((x) => { x.parts.unshift({ id: uid(), code: '', name: '', kind: 'mould', mat: x.mats[0]?.id || '', wt: 0, scrap: 3, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: 1 }); })} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-part-add"><Plus size={14} /> Part</button>
        <button type="button" onClick={() => { const id = uid(); edit((x) => { x.parts.unshift({ id, code: '', name: 'New PCBA', kind: 'assy', sub: [], smt: 0, tht: 0, test: 0, proc: 0, price: 0, cur: 'INR' }); }); setOpen(id); }} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-assy-add"><Cpu size={14} /> Sub-assembly</button>
        <button type="button" onClick={() => { let r0; now((x) => { r0 = addTemplate(x, uid); }); setMsg({ ok: true, text: r0.added ? `${r0.added} standard SAWM parts added (the plant's T9B9 BOM) — fill their weight / price and press Save.` : 'The SAWM parts are already in the list.' }); setK(''); }} className={`${btn} border-slate-300 bg-white text-slate-700`} title="The standard parts of a semi-automatic washing machine (the plant's T9B9 BOM), to fill with weights and prices" data-testid="ccm-sawm"><Plus size={14} /> SAWM parts</button>
        <button type="button" onClick={() => wbRef.current?.click()} className={`${btn} border-slate-300 bg-white text-slate-700`} title="The Bare PCB or PCBA costing workbook (.xlsx): the BOM, SMT / THT / test ₹ and the bare-board price" data-testid="ccm-wb"><Upload size={14} /> PCB / PCBA workbook</button>
        <button type="button" onClick={openImport} className={`${btn} border-transparent text-white`} style={{ background: '#15803D' }} title="Get the format, fill it, and see what is new or changed before it goes in" data-lp-xl="keep" data-testid="ccm-parts-xl"><Upload size={14} /> Import Excel</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-parts-dl"><Download size={14} /> Excel</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 1700 }}>
        <thead><tr>{['Code', 'Part name', 'Type', 'Group', 'Material', 'Weight g', 'QPA', 'Total weight g', 'Scrap %', 'Price', 'Cur', 'Loss %', 'Adder %', 'Process ₹', `Cost ${bName}`, `Cost ${aName}`, 'Change', 'Used', ''].map((h, i) => <th key={i} className={`${th} ${i >= 5 && i !== 10 && i < 18 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{list.slice(0, 600).map(({ p, i }) => { const c = partCost(p, B, partsById), a = partCost(p, A, partsById); const d = a.total ? (c.total - a.total) / a.total : null; const set = (f, v) => edit((x) => { x.parts[i][f] = v; }); const mould = p.kind === 'mould', assy = p.kind === 'assy'; const priced = !mould && !assy; const w = wtOf(p, B, partsById), qa = qpaOf(p);
          const qpaTds = <><td className="px-1 py-1 text-right"><QpaInput value={qa} label="QPA" onSet={(v) => { let k2 = 0; now((x) => { k2 = setQpa(x, x.parts[i], v); }); if (k2) setMsg({ ok: true, text: `${p.name}: QPA ${v} — also in the ${k2} model(s) that had ${qa}. Press Save.` }); }} /></td>
            <td className="px-2 py-1 text-right font-mono font-bold" data-testid="ccm-tw" style={{ color: w ? NAVY : '#CBD5E1' }}>{w ? nf(w * qa) : '—'}</td></>; return (
          <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50" style={{ background: open === p.id ? '#EEF2FF' : undefined }}>
            <td className="px-1 py-1"><input value={p.code} onChange={(e) => set('code', e.target.value)} className={`${inp} w-28 font-mono`} aria-label="Code" /></td>
            <td className="px-1 py-1"><input value={p.name} onChange={(e) => set('name', e.target.value)} className={`${inp} w-full`} style={{ minWidth: 170 }} placeholder="e.g. Outer tub" aria-label="Part name" />{p.alt && <div className="max-w-[260px] truncate px-1 text-fs-11 text-slate-500" title={`Alternate parts in SAP: ${p.alt}`} data-testid="ccm-alt">Alternate: {p.alt}</div>}</td>
            <td className="px-1 py-1"><select value={p.kind} onChange={(e) => { set('kind', e.target.value); if (e.target.value === 'assy') setOpen(p.id); }} className={inp} aria-label="Type">{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
            <td className="px-1 py-1"><select value={grpOf(p)} onChange={(e) => set('grp', e.target.value)} className={inp} aria-label="Group" style={{ maxWidth: 150 }}>{GROUPS.map((x) => <option key={x}>{x}</option>)}</select></td>
            {assy ? <><td colSpan={2} className="px-2 py-1"><button type="button" onClick={() => setOpen(open === p.id ? '' : p.id)} className="inline-flex items-center gap-1 text-fs-12 font-bold" style={{ color: NAVY }} data-testid={`ccm-assy-open-${i}`}><Cpu size={14} /> {(p.sub || []).length} parts · SMT {nf(p.smt)} · THT {nf(p.tht)} · Test {nf(p.test)} ₹ — {open === p.id ? 'close' : 'open'}</button></td>{qpaTds}<td colSpan={5} /></> : <>
              <td className="px-1 py-1">{mould ? <select value={p.mat} onChange={(e) => set('mat', e.target.value)} className={inp} aria-label="Material" style={{ borderColor: p.mat ? undefined : '#F59E0B' }}><option value="">— material —</option>{D.mats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select> : <span className="text-slate-300">—</span>}</td>
              <td className="px-1 py-1 text-right"><input type="number" min={0} value={p.wt || ''} placeholder="0" onChange={(e) => set('wt', num(e.target.value))} className={`${inp} w-20 text-right font-mono`} aria-label="Weight g" title={mould ? 'Weight of one piece' : 'Weight of one piece (for the total weight only — the cost is by price)'} /></td>
              {qpaTds}
              <td className="px-1 py-1 text-right">{mould ? <input type="number" min={0} max={100} step={0.5} value={p.scrap || ''} placeholder="0" onChange={(e) => set('scrap', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Scrap %" /> : ''}</td>
              <td className="px-1 py-1 text-right">{priced ? <input type="number" min={0} step={0.0001} value={p.price || ''} placeholder="0" onChange={(e) => set('price', num(e.target.value))} className={`${inp} w-24 text-right font-mono`} aria-label="Price" /> : ''}</td>
              <td className="px-1 py-1">{p.kind === 'bop' ? <select value={p.cur} onChange={(e) => set('cur', e.target.value)} className={inp} aria-label="Currency">{curs.map((c2) => <option key={c2}>{c2}</option>)}</select> : ''}</td>
              <td className="px-1 py-1 text-right">{priced ? <input type="number" min={0} max={100} step={0.1} value={p.loss || ''} placeholder="0" onChange={(e) => set('loss', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Loss %" title="Attrition / overage: placement and handling loss" /> : ''}</td>
              <td className="px-1 py-1 text-right">{priced ? <input type="number" min={0} step={0.1} value={p.adder || ''} placeholder="0" onChange={(e) => set('adder', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Adder %" title="Inbound freight, duty, sourcing premium, carrying cost" /> : ''}</td>
            </>}
            <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={p.proc || ''} placeholder="0" onChange={(e) => set('proc', num(e.target.value))} className={`${inp} w-20 text-right font-mono`} aria-label="Process ₹" title={mould ? 'Moulding conversion ₹ a piece (machine, labour, power)' : assy ? 'Other conversion ₹ a piece (coating, rework, packing …)' : 'Freight, duty … ₹ a piece'} /></td>
            <td className="px-2 py-1 text-right font-mono font-bold">{rs(c.total)}{c.missing && <span title={`Missing: ${c.missing}`}><AlertTriangle size={13} className="ml-1 inline text-amber-500" /></span>}</td>
            <td className="px-2 py-1 text-right font-mono text-slate-500">{rs(a.total)}</td>
            <td className="px-2 py-1 text-right font-mono font-bold" style={{ color: d == null ? '#94A3B8' : tone(d) }}>{pc(d)}</td>
            <td className="px-2 py-1 text-right font-mono">{used[p.id] || ''}</td>
            <td className="px-1 py-1"><button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (!used[p.id] || window.confirm(`${p.name} is used in ${used[p.id]} model(s) / sub-assemblies. Remove it from them too?`)) edit((x) => { x.parts.splice(i, 1); for (const b of Object.values(x.boms)) b.rows = (b.rows || []).filter((r) => r.part !== p.id); for (const y of x.parts) if (y.sub) y.sub = y.sub.filter((r) => r.part !== p.id); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table>{!D.parts.length && <div className="p-4 text-center text-fs-13 text-slate-500">No parts yet — <b>+ Part</b>, <b>Sub-assembly</b> for a PCBA, or import the <b>PCB / PCBA workbook</b> or your parts with <b>Import Excel</b>.</div>}</div>
    </section>
    </div>
  );
}

/** a sub-assembly (a PCBA): its parts × qty and the SMT / THT / test conversion */
function AssyEditor({ D, i, edit, B, A, bName, aName, partsById, matName, close }) {
  const p = D.parts[i];
  const c = partCost(p, B, partsById), a = partCost(p, A, partsById);
  const setP = (fn) => edit((x) => { const y = x.parts[i]; y.sub = y.sub || []; fn(y); });
  const opts = D.parts.filter((x) => x.id !== p.id).sort((x, y) => x.name.localeCompare(y.name));
  const [q, setQ] = useState('');
  const qq = q.trim().toLowerCase();
  const rows = (p.sub || []).map((r, j) => ({ r, j })).filter(({ r }) => !qq || `${partsById[r.part]?.code} ${partsById[r.part]?.name}`.toLowerCase().includes(qq));
  return (
    <section className={card} style={{ borderColor: NAVY }} data-testid="ccm-assy">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Cpu size={18} style={{ color: NAVY }} />
        <div className="mr-auto"><b className="text-fs-16" style={{ color: NAVY }}>{p.name || 'Sub-assembly'}</b> <span className="font-mono text-fs-12 text-slate-500">{p.code}</span><div className="text-fs-12 text-slate-500">{(p.sub || []).length} parts{p.note ? ` · ${p.note}` : ''}</div></div>
        <button type="button" onClick={close} className="text-slate-400 hover:text-slate-700" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
        {[['smt', 'SMT ₹ a board'], ['tht', 'THT ₹ a board'], ['test', 'Test ₹ a board'], ['proc', 'Other ₹ (coating, rework, pack)']].map(([k, l]) => (
          <label key={k} className="text-fs-11 font-bold uppercase text-slate-500">{l}<input type="number" min={0} step={0.01} value={p[k] || ''} placeholder="0" onChange={(e) => edit((x) => { x.parts[i][k] = num(e.target.value); })} className={`${inp} block w-full text-right font-mono font-bold`} data-testid={`ccm-assy-${k}`} /></label>))}
        {[['Components', c.rm + c.bop], ['Conversion', c.conv + c.proc], [`Total · ${bName}`, c.total, NAVY], [`Total · ${aName}`, a.total, '#64748B']].map(([l, v, col]) => (
          <div key={l} className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">{l}</div><div className="font-mono text-fs-16 font-extrabold" style={{ color: col || '#0F172A' }}>{rs(v)}</div></div>))}
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative" style={{ width: 240 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search its parts" className={`${inp} w-full pl-7`} /></div>
        <span className="mr-auto text-fs-12 text-slate-500">{Object.entries(c.byCur).map(([cu, v]) => `${cu} ${rs(v, 0)}`).join(' · ')}</span>
        <button type="button" onClick={() => setP((y) => { y.sub.push({ part: '', qty: 1 }); })} className={`${btn} h-8 border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-assy-row"><Plus size={14} /> Part</button>
      </div>
      <div className="overflow-auto" style={{ maxHeight: '55vh' }}><table className="w-full border-collapse text-fs-13">
        <thead><tr>{['Part', 'Type', 'Price', 'QPA', '₹ a piece', '₹ in board', 'Share', ''].map((h, j) => <th key={j} className={`${th} ${j >= 2 && j < 7 ? 'text-right' : ''}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ r, j }) => { const x = partsById[r.part]; const k = x ? partCost(x, B, partsById) : null; const t = k ? k.total * Number(r.qty || 0) : 0; return (
          <tr key={j} className="border-b border-slate-100">
            <td className="px-1 py-1"><select value={r.part} onChange={(e) => setP((y) => { y.sub[j].part = e.target.value; })} className={`${inp} w-full`} style={{ minWidth: 240, borderColor: x ? undefined : '#F59E0B' }} aria-label="Part"><option value="">— choose part —</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.name}{o.code ? ` · ${o.code}` : ''}</option>)}</select></td>
            <td className="px-2 py-1 text-fs-12">{x ? KINDS[x.kind] : ''}</td>
            <td className="px-2 py-1 text-right font-mono text-fs-12">{x ? (x.kind === 'bop' ? `${x.cur} ${nf(x.price, 4)}` : x.kind === 'mould' ? `${matName[x.mat] || '—'}` : x.kind === 'assy' ? 'assy' : `₹${nf(x.price, 4)}`) : ''}{k?.missing && <span className="ml-1 font-bold text-amber-600" title={k.missing}>⚠</span>}</td>
            <td className="px-1 py-1 text-right"><input type="number" min={0} step={1} value={r.qty} onChange={(e) => setP((y) => { y.sub[j].qty = num(e.target.value); })} className={`${inp} w-20 text-right font-mono`} aria-label="Qty" /></td>
            <td className="px-2 py-1 text-right font-mono">{k ? rs(k.total, 3) : ''}</td>
            <td className="px-2 py-1 text-right font-mono font-bold">{k ? rs(t) : ''}</td>
            <td className="px-2 py-1 text-right font-mono text-slate-500">{c.total && k ? `${((t / c.total) * 100).toFixed(1)}%` : ''}</td>
            <td className="px-1 py-1"><button type="button" aria-label="Remove" onClick={() => setP((y) => { y.sub.splice(j, 1); })} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table></div>
    </section>
  );
}

/* ───────── Model cost ───────── */
function ModelTab({ cost, D, A, B, aName, bName, edit, models, partsById, matName, setMsg, put, openImport }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(() => window.__ccmPick || '');
  const [copyFrom, setCopyFrom] = useState('');
  useEffect(() => { if (window.__ccmPick) { setSel(window.__ccmPick); window.__ccmPick = null; } }, []);
  const qq = q.trim().toLowerCase();
  const list = models.filter((m) => !qq || `${m.company} ${m.model} ${m.code}`.toLowerCase().includes(qq)).sort((a, b) => (D.boms[b.id]?.rows?.length ? 1 : 0) - (D.boms[a.id]?.rows?.length ? 1 : 0));   // the models with parts first
  const m = models.find((x) => x.id === sel);
  const bom = D.boms[sel] || { rows: [], extra: 0 };
  const cB = bomCost(bom, partsById, B), cA = bomCost(bom, partsById, A);
  const v = variance(bom, partsById, A, B, matName);
  const setBom = (fn) => edit((x) => { const b = x.boms[sel] || (x.boms[sel] = { rows: [], extra: 0 }); fn(b); });
  const kg = capacityKg(m);
  const grps = byGroup(bom, partsById, B);
  // 25-12-2026 (SAWM): start a model from the standard SAWM parts; copy a finished BOM to the models like it that have none
  const useTemplate = () => {
    const x = structuredClone(D); const r = addTemplate(x, uid);
    x.boms[sel] = { rows: SAWM_TEMPLATE.filter((t) => t[5] > 0).map((t) => ({ part: r.ids[t[0]], qty: t[5] })), extra: bom.extra || 0 };
    put(x); setMsg({ ok: true, text: `${m.model}: the ${SAWM_TEMPLATE.filter((t) => t[5] > 0).length} standard SAWM parts put in${r.added ? ` (${r.added} new in the part list)` : ''} — change the parts / QPA for this model, fill the weights and prices in Parts, then Save.` });
  };
  const [copyTo, setCopyTo] = useState('');
  const sameAs = (x, how) => x.id !== sel && (how === 'cap' ? capacityKg(x) && capacityKg(x) === kg : how === 'co' ? x.company === m?.company : how === 'seg' ? x.segment && x.segment === m?.segment : how === 'capco' ? capacityKg(x) === kg && x.company === m?.company : true);
  const copyOut = (how) => {
    const tgt = models.filter((x) => sameAs(x, how) && !(D.boms[x.id]?.rows || []).length);
    if (!tgt.length) { setMsg({ ok: false, text: 'No model of that kind without parts.' }); setCopyTo(''); return; }
    if (!window.confirm(`Copy the parts of ${m.model} to ${tgt.length} model(s) that have none?\n${tgt.slice(0, 8).map((x) => x.model).join(', ')}${tgt.length > 8 ? ' …' : ''}`)) { setCopyTo(''); return; }
    edit((x) => { for (const t of tgt) x.boms[t.id] = { rows: structuredClone(bom.rows), extra: bom.extra || 0 }; });
    setMsg({ ok: true, text: `Parts of ${m.model} copied to ${tgt.length} model(s) — change what differs (motor, tub size …) and Save.` }); setCopyTo('');
  };
  const [ed, setEd] = useState(-1); const [g, setG] = useState(''); const [pq, setPq] = useState('');
  useEffect(() => { setEd(-1); setG(''); setPq(''); }, [sel]);
  const cntG = {}; for (const r of bom.rows) { const p = partsById[r.part]; if (p) cntG[grpOf(p)] = (cntG[grpOf(p)] || 0) + 1; }
  const nMade = bom.rows.filter((r) => partsById[r.part]?.kind === 'mould').length, nWt = bom.rows.filter((r) => partsById[r.part] && wtOf(partsById[r.part], B, partsById) > 0).length;
  const pl = pq.trim().toLowerCase(); const see = (p) => !p || ((!g || grpOf(p) === g) && (!pl || `${p.code} ${p.name} ${p.alt || ''}`.toLowerCase().includes(pl)));
  const sortedParts = D.parts.slice().sort((a, b) => `${a.name}`.localeCompare(b.name));
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'minmax(260px, 330px) minmax(0, 1fr)' }}>
      <section className={card} data-testid="ccm-models">
        <div className="mb-2 flex gap-1"><div className="relative flex-1"><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search model" className={`${inp} w-full pl-7`} /></div>
          <button type="button" onClick={() => openImport('')} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} title="Import Excel: Model (code or name) · Part (code or name) · QPA" data-lp-xl="keep" data-testid="ccm-bom-xl"><Upload size={14} /> Import</button></div>
        <div className="overflow-y-auto" style={{ maxHeight: '68vh' }}>
          {list.map((x) => { const b = D.boms[x.id]; const t = b ? bomCost(b, partsById, B).total : null; return (
            <button key={x.id} type="button" onClick={() => setSel(x.id)} className="flex w-full items-center gap-2 border-b border-slate-100 px-2 py-1.5 text-left text-fs-13 hover:bg-slate-50" style={{ background: sel === x.id ? '#EEF2FF' : undefined }} data-testid={`ccm-m-${x.id}`}>
              <span className="min-w-0 flex-1"><b className="block truncate">{x.model}</b><span className="block truncate text-fs-11 text-slate-500">{x.company}{capacityKg(x) ? ` · ${capacityKg(x)} kg` : ''}{x.code ? ` · ${x.code}` : ''}</span></span>
              <span className="font-mono text-fs-12" style={{ color: cost && t ? NAVY : b?.rows?.length ? '#475569' : '#CBD5E1' }}>{cost && t ? rs(t, 0) : b?.rows?.length ? `${b.rows.length} parts` : 'no BOM'}</span></button>); })}
          {!list.length && <div className="p-3 text-fs-13 text-slate-500">No model in the Model master.</div>}
        </div>
      </section>
      <section className={card} data-testid="ccm-bom">
        {!m ? <div className="p-6 text-center text-fs-14 text-slate-500">Pick a model on the left to fill its parts.</div> : (<>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="mr-auto"><b className="text-fs-16" style={{ color: NAVY }}>{m.model}</b><div className="text-fs-12 text-slate-500">{m.company}{kg ? ` · ${kg} kg` : ''}{m.code ? ` · ${m.code}` : ''}{m.segment ? ` · ${m.segment}` : ''}{m.type ? ` · ${m.type}` : ''}</div></div>
            {bom.rows.length > 0 && <select value={copyTo} onChange={(e) => { setCopyTo(e.target.value); if (e.target.value) copyOut(e.target.value); }} className={inp} aria-label="Copy these parts to" data-testid="ccm-copyto"><option value="">Copy these parts to …</option>{kg > 0 && <option value="capco">same customer & capacity</option>}{kg > 0 && <option value="cap">same capacity ({kg} kg)</option>}<option value="co">same customer ({m.company})</option>{m.segment && <option value="seg">same segment ({m.segment})</option>}<option value="all">every model without parts</option></select>}
            <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className={inp} aria-label="Copy the parts of"><option value="">Copy the parts of …</option>{models.filter((x) => x.id !== sel && D.boms[x.id]?.rows?.length).map((x) => <option key={x.id} value={x.id}>{x.model}</option>)}</select>
            <button type="button" disabled={!copyFrom} onClick={() => { const src = D.boms[copyFrom]; if (bom.rows.length && !window.confirm('Replace the parts of this model?')) return; setBom((b) => { b.rows = structuredClone(src.rows); b.extra = src.extra || 0; }); setCopyFrom(''); }} className={`${btn} h-8 border-slate-300 bg-white text-slate-700 disabled:opacity-40`}><Copy size={14} /> Copy</button>
            <button type="button" onClick={() => openImport(sel)} className={`${btn} h-8 border-transparent text-white`} style={{ background: '#15803D' }} title="Fill the parts and QPA of this model from an Excel" data-lp-xl="keep" data-testid="ccm-model-xl"><Upload size={14} /> Import Excel</button>
            <button type="button" disabled={!D.parts.length} onClick={() => { setG(''); setPq(''); setBom((b) => { b.rows.unshift({ part: '', qty: 1 }); }); }} className={`${btn} h-8 border-transparent text-white disabled:opacity-40`} style={{ background: NAVY }} data-testid="ccm-bom-add"><Plus size={14} /> Part</button>
          </div>
          {!cost && bom.rows.length > 0 && <div className="mb-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }} data-testid="ccm-bom-tiles">
            {[['Parts', bom.rows.length], ['Moulded here', nMade], ['Bought out', bom.rows.length - nMade], ['Weight of the parts', cB.net > 0 ? `${nf(cB.net, 3)} kg` : '—'], ['Weight filled', `${nWt} of ${bom.rows.length}`]].map(([l, val]) => <div key={l} className="rounded-lg border border-slate-200 px-3 py-1.5"><div className="text-fs-12 font-bold text-slate-500">{l}</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: NAVY }}>{val}</div></div>)}</div>}
          {bom.rows.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <div className="relative" style={{ width: 220 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search in this BOM" className={`${inp} w-full pl-7`} data-testid="ccm-bom-q" /></div>
            {[['', `All ${bom.rows.length}`], ...GROUPS.filter((x) => cntG[x]).map((x) => [x, `${x} ${cntG[x]}`])].map(([k, l]) => <button key={k} type="button" aria-pressed={g === k} onClick={() => setG(k)} className="h-8 rounded-md border px-2.5 text-fs-12 font-bold" style={g === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{l}</button>)}</div>}
          {cost && <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
            {[['Material (RM)', cB.rm], ['Bought out', cB.bop], ['Process / conversion', cB.proc + cB.conv], ['Other ₹ a set', cB.extra], [`Total · ${bName}`, cB.total, NAVY], [`Total · ${aName}`, cA.total, '#64748B']].map(([l, val, c]) => (
              <div key={l} className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">{l}</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: c || '#0F172A' }}>{rs(val)}</div></div>))}
            {cB.net > 0 && <div className="rounded-lg border border-slate-200 px-3 py-2" data-testid="ccm-model-wt" title="Σ weight × QPA of the parts · with runner / scrap: the raw material a set takes"><div className="text-fs-11 font-bold uppercase text-slate-500">Total part weight</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: NAVY }}>{nf(cB.net, 3)} kg</div>{cB.kg > 0 && <div className="text-fs-11 text-slate-500">RM with scrap {nf(cB.kg, 3)} kg</div>}</div>}
            {kg > 0 && cB.total > 0 && <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">₹ a kg of capacity</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: NAVY }}>{rs(cB.total / kg)}</div></div>}
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: tone(v.d) }}><div className="text-fs-11 font-bold uppercase text-slate-500">Change</div><div className="font-mono text-fs-17 font-extrabold" style={{ color: tone(v.d) }}>{v.d > 0 ? '+' : ''}{rs(v.d)} <span className="text-fs-12">{pc(v.pct)}</span></div></div>
          </div>}
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-bom-table">
            <thead><tr>{['#', 'Part', 'Group', 'Made / bought', cost ? 'Material / price' : 'Material', 'Weight g', 'QPA', 'Total g', ...(cost ? ['₹ a piece', '₹ in set', 'Share'] : []), ''].map((h, i) => <th key={i} className={`${th} ${i >= 5 && h ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{bom.rows.map((r, i) => { const p = partsById[r.part]; if (!see(p)) return null; const c = p ? partCost(p, B, partsById) : null; const tot = c ? c.total * Number(r.qty || 0) : 0; const w = p ? wtOf(p, B, partsById) : 0; const N = 'px-2 py-1 text-right font-mono'; return (
              <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-2 py-1 font-mono text-fs-12 text-slate-400">{i + 1}</td>
                <td className="px-2 py-1" style={{ minWidth: 260 }}>{p && ed !== i ? <span className="flex items-center gap-2"><span className="min-w-0 flex-1"><b className="lp-nopill block">{p.name}</b><span className="block font-mono text-fs-11 text-slate-500">{p.code || 'no code'}{(() => { const a = groupOf(D.parts, p); return a.length ? <span title={a.map((x) => `${x.pri}: ${x.code} ${x.name}`).join('\n')} style={{ color: '#2F5597' }}> · {a.length} alternate</span> : null; })()}</span></span>
                  <button type="button" onClick={() => setEd(i)} aria-label={`Change ${p.name}`} title="Another part here" className="text-slate-400 hover:text-sky-700" data-testid={`ccm-bom-ed-${i}`}><Pencil size={14} /></button></span>
                  : <select value={r.part} onChange={(e) => { setBom((b) => { b.rows[i].part = e.target.value; const x = partsById[e.target.value]; if (x) b.rows[i].qty = qpaOf(x) || 1; }); setEd(-1); }} className={`${inp} w-full`} style={{ borderColor: p ? undefined : '#F59E0B' }} aria-label="Part" data-testid={`ccm-bom-part-${i}`}><option value="">— choose part —</option>{sortedParts.map((x) => <option key={x.id} value={x.id}>{x.name}{x.code ? ` · ${x.code}` : ''}</option>)}</select>}</td>
                <td className="whitespace-nowrap px-2 py-1 text-fs-12">{p ? grpOf(p) : ''}</td>
                <td className="whitespace-nowrap px-2 py-1 text-fs-12">{p ? { mould: 'Moulded here', bop: 'Bought out', other: 'Other', assy: 'Sub-assembly' }[p.kind] : ''}</td>
                <td className="px-2 py-1 text-fs-12">{!p ? '' : p.kind === 'mould' ? matName[p.mat] || <span className="text-amber-700">to choose</span> : p.kind === 'assy' ? `${(p.sub || []).length} parts` : cost ? `${p.cur} ${nf(p.price)}` : '—'}{cost && c?.missing && <span className="ml-1 font-bold text-amber-600">missing {c.missing}</span>}</td>
                <td className={N}>{w ? nf(w) : '—'}</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={1} value={r.qty} onChange={(e) => setBom((b) => { b.rows[i].qty = num(e.target.value); })} className={`${inp} w-16 text-right font-mono font-bold`} aria-label="QPA" title={p?.note || 'Quantity per assembly in this model'} data-testid={`ccm-bom-qpa-${i}`} />{/metres|grams|ml|kg/.test(p?.note || '') && <span className="block text-fs-11 text-slate-500">{/in (metres|grams|ml|kg)/.exec(p.note)?.[1]}</span>}</td>
                <td className={`${N} font-bold`} style={{ color: w ? NAVY : '#CBD5E1' }}>{w ? nf(w * Number(r.qty || 0)) : '—'}</td>
                {cost && <><td className={N}>{c ? rs(c.total) : ''}</td><td className={`${N} font-bold`}>{c ? rs(tot) : ''}</td><td className={`${N} text-slate-500`}>{cB.total && c ? `${((tot / cB.total) * 100).toFixed(1)}%` : ''}</td></>}
                <td className="px-1 py-1"><button type="button" aria-label="Remove" onClick={() => { setEd(-1); setBom((b) => { b.rows.splice(i, 1); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
              </tr>); })}
              {cost && <tr className="border-b border-slate-100"><td className="px-2 py-1 font-semibold" colSpan={9}>Other ₹ a set (labour, overhead, packing … not in the parts)</td>
                <td className="px-1 py-1 text-right"><input type="number" min={0} step={0.01} value={bom.extra || ''} placeholder="0" onChange={(e) => setBom((b) => { b.extra = num(e.target.value); })} className={`${inp} w-24 text-right font-mono`} aria-label="Other ₹ a set" /></td><td colSpan={2} /></tr>}
              {bom.rows.length > 0 && <tr className="font-extrabold" style={{ background: '#E8EEF7', color: NAVY }} data-testid="ccm-bom-total"><td className="px-2 py-1.5" colSpan={7}>Total · {bom.rows.length} parts</td><td className="px-2 py-1.5 text-right font-mono">{cB.net ? nf(cB.net * 1000) : '—'}</td>{cost && <><td /><td className="px-2 py-1.5 text-right font-mono">{rs(cB.total)}</td><td /></>}<td /></tr>}
            </tbody>
          </table>{!bom.rows.length && <div className="flex flex-wrap items-center gap-2 p-3 text-fs-13 text-slate-500">No parts yet — <b>+ Part</b>, copy them from a similar model, or <button type="button" onClick={useTemplate} className={`${btn} h-8 border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-use-sawm"><Plus size={14} /> Start from the SAWM parts</button></div>}</div>
          {cost && grps.length > 0 && cB.total > 0 && (
            <div className="mt-3" data-testid="ccm-groups"><b className="text-fs-13" style={{ color: NAVY }}>By group</b>
              <div className="mt-1 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
                {grps.filter(([, val]) => val > 0.005).map(([gname, val]) => (
                  <div key={gname} className="border border-slate-200 px-2 py-1.5"><div className="flex justify-between text-fs-12"><span className="font-semibold">{gname}</span><span className="text-slate-500">{((val / cB.total) * 100).toFixed(1)}%</span></div>
                    <div className="font-mono text-fs-14 font-bold">{rs(val)}</div><div className="mt-1 h-1.5 bg-slate-100"><div className="h-1.5" style={{ width: `${Math.min(100, (val / cB.total) * 100)}%`, background: NAVY }} /></div></div>))}
              </div></div>)}
          {cost && (Object.keys(cB.byMat).length > 0 || Object.keys(cB.byCur).length > 0) && (
            <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              <div><b className="text-fs-13" style={{ color: NAVY }}>By material</b>{Object.entries(cB.byMat).sort((a, b) => b[1] - a[1]).map(([id, val]) => <div key={id} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{matName[id] || id} · {nf(cB.kgByMat[id], 3)} kg</span><b className="font-mono">{rs(val)}</b></div>)}</div>
              <div><b className="text-fs-13" style={{ color: NAVY }}>Bought out by currency</b>{Object.entries(cB.byCur).sort((a, b) => b[1] - a[1]).map(([c, val]) => <div key={c} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{c}</span><b className="font-mono">{rs(val)}</b></div>)}</div>
              {v.drivers.length > 0 && <div><b className="text-fs-13" style={{ color: NAVY }}>What changed it · {aName} → {bName}</b>{v.drivers.map((x) => <div key={x.key} className="flex justify-between border-t border-slate-100 py-1 text-fs-13"><span>{x.label}</span><b className="font-mono" style={{ color: tone(x.v) }}>{x.v > 0 ? '+' : ''}{rs(x.v)}</b></div>)}</div>}
            </div>)}
          {(() => { const u = buildUp(cB, D.ohd); if (!cost || !u.on || !cB.total) return null; return (
            <div className="mt-3 max-w-[520px] border-t-2 pt-2" style={{ borderColor: NAVY, maxWidth: 520 }} data-testid="ccm-buildup"><b className="text-fs-13" style={{ color: NAVY }}>Price build-up · {bName}</b>
              {[['Material (RM + bought out)', u.mat], ['Conversion (process, SMT / THT / test, other)', u.conv], [`Material overhead ${nf(D.ohd.matOh)}%`, u.matOh], [`Mfg overhead ${nf(D.ohd.mfgOh)}%`, u.mfgOh], [`SG&A ${nf(D.ohd.sga)}%`, u.sga], [`Profit ${nf(D.ohd.profit)}%`, u.profit], ['Ex-works price', u.exw, true], [`Freight ${nf(D.ohd.freight)}%`, u.freight], ['Delivered price', u.price, true]].map(([l, val, strong]) => (
                <div key={l} className={`flex justify-between border-t border-slate-100 py-1 text-fs-13 ${strong ? 'font-extrabold' : ''}`} style={strong ? { color: NAVY } : undefined}><span>{l}</span><span className="font-mono">{rs(val)}</span></div>))}
            </div>); })()}
        </>)}
      </section>
    </div>
  );
}

/* ───────── Comparison ───────── */
function CmpTab({ D, A, B, aName, bName, models, partsById, matName, go }) {
  const [q, setQ] = useState(''); const [co, setCo] = useState(''); const [cap, setCap] = useState(''); const [open, setOpen] = useState({}); const [sort, setSort] = useState('d');
  const rows = useMemo(() => models.filter((m) => D.boms[m.id]?.rows?.length || D.boms[m.id]?.extra).map((m) => {
    const bom = D.boms[m.id]; const v = variance(bom, partsById, A, B, matName); const c = bomCost(bom, partsById, B);
    return { m, ...v, rm: c.rm, bop: c.bop, net: c.net, missing: c.missing, price: buildUp(c, D.ohd), kg: capacityKg(m), grps: byGroup(bom, partsById, B) };
  }), [models, D, A, B, partsById, matName]);
  const cos = [...new Set(rows.map((r) => r.m.company).filter(Boolean))].sort();
  const caps = [...new Set(rows.map((r) => r.kg).filter(Boolean))].sort((a, b) => a - b);
  const qq = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!co || r.m.company === co) && (!cap || String(r.kg) === cap) && (!qq || `${r.m.model} ${r.m.code}`.toLowerCase().includes(qq)))
    .sort((x, y) => (sort === 'd' ? Math.abs(y.d) - Math.abs(x.d) : sort === 'pct' ? Math.abs(y.pct || 0) - Math.abs(x.pct || 0) : sort === 'b' ? y.b - x.b : sort === 'kg' ? (y.kg ? y.b / y.kg : 0) - (x.kg ? x.b / x.kg : 0) : String(x.m.model).localeCompare(y.m.model)));
  // every model together, 1 set each: the drivers summed
  const all = {}; for (const r of shown) for (const d of r.drivers) all[d.label] = (all[d.label] || 0) + d.v;
  const allD = Object.entries(all).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const bu = buildUp({}, D.ohd).on;
  const up = shown.filter((r) => r.d > 0.005).length, down = shown.filter((r) => r.d < -0.005).length;
  const excel = async () => {
    const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shown.map((r) => ({ Customer: r.m.company, Model: r.m.model, Code: r.m.code || '', 'Capacity kg': r.kg || '', Segment: r.m.segment || '', [`Cost ${aName} ₹`]: +r.a.toFixed(2), [`Cost ${bName} ₹`]: +r.b.toFixed(2), 'Part weight kg': r.net ? +r.net.toFixed(3) : '', 'Change ₹': +r.d.toFixed(2), 'Change %': r.pct == null ? '' : +(r.pct * 100).toFixed(2), 'RM ₹': +r.rm.toFixed(2), 'Bought out ₹': +r.bop.toFixed(2), ...(bu ? { 'Ex-works price ₹': +r.price.exw.toFixed(2), 'Delivered price ₹': +r.price.price.toFixed(2) } : {}), '₹ a kg': r.kg ? +(r.b / r.kg).toFixed(2) : '', ...Object.fromEntries(r.grps.map(([gname, val]) => [`${gname} ₹`, +val.toFixed(2)])), 'Main reason': r.drivers[0] ? `${r.drivers[0].label} ${r.drivers[0].v > 0 ? '+' : ''}${r.drivers[0].v.toFixed(2)}` : '', ...Object.fromEntries(r.drivers.map((d) => [`${d.label} ₹`, +d.v.toFixed(2)])) }))), 'Comparison');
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
          {caps.length > 0 && <select value={cap} onChange={(e) => setCap(e.target.value)} className={inp} aria-label="Capacity"><option value="">All capacities</option>{caps.map((c) => <option key={c} value={String(c)}>{c} kg</option>)}</select>}
          <select value={sort} onChange={(e) => setSort(e.target.value)} className={inp} aria-label="Sort"><option value="d">Biggest change ₹</option><option value="pct">Biggest change %</option><option value="b">Highest cost</option><option value="kg">₹ a kg of capacity</option><option value="n">Model name</option></select>
          <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} ml-auto border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-cmp-xl"><Download size={14} /> Excel</button>
        </div>
        <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 980 }}>
          <thead><tr>{['', 'Customer', 'Model', `Cost ${aName}`, `Cost ${bName}`, 'Change ₹', 'Change %', '₹ / kg', ...(bu ? [`Price ${bName}`] : []), 'Main reason'].map((h, i) => <th key={i} className={`${th} ${i >= 3 && i < (bu ? 9 : 8) ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{shown.map((r) => (
            <React.Fragment key={r.m.id}>
              <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpen((o) => ({ ...o, [r.m.id]: !o[r.m.id] }))}>
                <td className="px-2 py-1.5 text-slate-400">{open[r.m.id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                <td className="px-2 py-1.5">{r.m.company}</td>
                <td className="px-2 py-1.5"><b>{r.m.model}</b>{r.kg > 0 && <span className="ml-1 text-fs-11 text-slate-500">{r.kg} kg</span>}{r.m.code && <span className="ml-1 font-mono text-fs-11 text-slate-500">{r.m.code}</span>}{r.missing > 0 && <span className="ml-1 text-fs-11 font-bold text-amber-600" title="Parts with a missing rate, weight or price">⚠ {r.missing}</span>}</td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-600">{rs(r.a)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold">{rs(r.b)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold" style={{ color: tone(r.d) }}>{r.d > 0 ? '+' : ''}{rs(r.d)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold" style={{ color: tone(r.d) }}>{pc(r.pct)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-600">{r.kg ? rs(r.b / r.kg, 0) : '—'}</td>
                {bu && <td className="px-2 py-1.5 text-right font-mono font-bold" style={{ color: NAVY }}>{rs(r.price.price)}</td>}
                <td className="px-2 py-1.5 text-fs-12">{r.drivers[0] ? <span style={{ color: tone(r.drivers[0].v) }}>{r.drivers[0].label} {r.drivers[0].v > 0 ? '+' : ''}{rs(r.drivers[0].v)}</span> : <span className="text-slate-400">no change</span>}</td>
              </tr>
              {open[r.m.id] && <tr><td colSpan={bu ? 10 : 9} className="bg-slate-50 px-4 py-2">
                <div className="flex flex-wrap gap-2">{r.drivers.map((d) => <span key={d.key} className="border bg-white px-2 py-1 text-fs-12 font-bold" style={{ borderColor: tone(d.v), color: tone(d.v) }}>{d.label} {d.v > 0 ? '+' : ''}{rs(d.v)}</span>)}
                  <span className="text-fs-12 text-slate-600">{r.grps.map(([gname, val]) => `${gname} ${rs(val, 0)}`).join(' · ')}</span>
                  <button type="button" onClick={() => go(r.m.id)} className="ml-auto text-fs-12 font-bold underline" style={{ color: NAVY }}>Open its parts</button></div>
              </td></tr>}
            </React.Fragment>))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
