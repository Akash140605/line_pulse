import React, { useMemo, useRef, useState } from 'react';
import { Upload, Download, X, FileSpreadsheet } from 'lucide-react';
import Popup from './Popup';
import { readSheetFile, readWorkbook } from '../utils/sheetRead';
import { planImport, applyImport, formatBook } from '../utils/ccmImport';
import { sapSheets } from '../utils/sapBom';

/** 26-12-2026: CCM → Import Excel. Get the format → choose the filled file → see what is new / changed / wrong → put in. Nothing changes before that. */
const NAVY = '#1F3864';
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-1.5 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const ST = { new: ['New', '#15803D', '#F0FDF4'], upd: ['Change', '#1D4ED8', '#EFF6FF'], same: ['No change', '#64748B', '#fff'], bad: ['Not taken', '#B91C1C', '#FEF2F2'] };
const nf = (v) => (v || v === 0 ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—');

export default function CcmImport({ D, models, model = '', put, uid, onClose, setMsg }) {
  const [plan, setPlan] = useState(null); const [sap, setSap] = useState(null); const [file, setFile] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(''); const [skip, setSkip] = useState(() => new Set()); const [addMats, setAddMats] = useState(true); const [replace, setReplace] = useState(true); const [into, setInto] = useState(model);
  const ref = useRef(null);
  const cnt = useMemo(() => { const c = { new: 0, upd: 0, same: 0, bad: 0 }; for (const p of plan?.parts || []) c[p.st] += 1; return c; }, [plan]);
  const format = async () => { const XLSX = await import('xlsx'); XLSX.writeFile(formatBook(XLSX, D, models), 'CCM parts and BOM.xlsx'); };
  const read = async (f) => {
    if (!f) return; setBusy(true); setErr(''); setPlan(null); setSkip(new Set());
    try {
      const sheets = /\.xlsx$/i.test(f.name) ? (await readWorkbook(await f.arrayBuffer())).filter((s) => !s.hidden) : [{ name: f.name, rows: await readSheetFile(f) }];
      const b = sapSheets(sheets); const p = planImport(b.sheets, D, models); setSap(b.sap);
      if (!p.parts.length && !p.reads.length) setErr(`No parts found in ${f.name}. The sheet needs a heading row with Part name (or Part code) and at least one of Weight g · QPA · Material · Price.`);
      else { setPlan(p); setShow(p.parts.some((x) => x.st === 'bad') ? 'bad' : ''); }
      setFile(f.name);
    } catch (e) { setErr(`${f.name}: ${String(e.message || e)}`); }
    setBusy(false); if (ref.current) ref.current.value = '';
  };
  const rows = (plan?.parts || []).filter((p) => !show || p.st === show);
  const take = (plan?.parts || []).filter((p) => (p.st === 'new' || p.st === 'upd') && !skip.has(p.key)).length;
  const nRead = (plan?.reads || []).reduce((a, x) => a + x.rows.filter((y) => y.s || y.o || y.c).length, 0);
  const can = plan && (take > 0 || nRead > 0 || plan.boms.length > 0 || into);
  const apply = () => {
    const x = structuredClone(D); const r = applyImport(x, plan, uid, { skip, addMats, replace, model: plan.boms.length ? '' : into }); put(x);
    const nm = models.find((m) => m.id === into)?.model;
    setMsg({ ok: !r.lost, text: `${file}: ${r.add} new parts, ${r.upd} changed${r.boms ? `, parts of ${plan.boms.length ? `${r.boms} model(s)` : nm} filled` : ''}${r.reads ? `, ${r.reads} spec / reading cells of ${r.readParts} parts` : ''}${r.readMiss ? ` · ${r.readMiss} parts of the Readings sheet not found` : ''}${r.lost ? ` · ${r.lost} model row(s) left out: their part was not taken` : ''}${r.followed ? `, QPA followed in ${r.followed} model row set(s)` : ''}${plan.mats.length && addMats ? ` · new materials ${plan.mats.join(', ')}: fill their ₹/kg in Rates` : ''} — check and press Save.` }); onClose();
  };
  return (
    <Popup onClose={onClose} label="Import Excel" width={1100}>
      <div data-testid="ccm-import">
      <div className="mb-3 flex items-center gap-2"><FileSpreadsheet size={20} style={{ color: NAVY }} /><b className="mr-auto text-fs-17" style={{ color: NAVY }}>Import Excel</b>
        <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700"><X size={18} /></button></div>
      <input ref={ref} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => read(e.target.files?.[0])} data-testid="ccm-imp-file" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={format} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-imp-format"><Download size={14} /> 1 · Get the format</button>
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} data-lp-xl="keep" className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccm-imp-choose"><Upload size={14} /> {busy ? 'Reading …' : plan ? 'Choose another file' : '2 · Choose the filled file'}</button>
        <span className="text-fs-12 text-slate-600">{plan ? file : 'The format has your parts in it: sheet Parts (weight, QPA …), sheet Readings (spec, our and the competitor\'s reading) and sheet Model BOM. Your own sheet works too if it has Part name and QPA / weight — and the BOM of a model as SAP gives it.'}</span>
      </div>
      {err && <div className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-900" data-testid="ccm-imp-err">{err}</div>}
      {plan && (<>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {[['', `All ${plan.parts.length}`], ...Object.entries(ST).filter(([k]) => cnt[k]).map(([k, [l]]) => [k, `${l} ${cnt[k]}`])].map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} data-testid={`ccm-imp-f-${k || 'all'}`} className={`${btn} h-8`} style={show === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { color: k ? ST[k][1] : NAVY, borderColor: '#CBD5E1' }}>{l}</button>)}
          {nRead > 0 && <span className="ml-2 text-fs-13 font-bold" style={{ color: '#7C2D12' }} data-testid="ccm-imp-reads">Readings: {nRead} parameters filled</span>}
          {plan.boms.length > 0 && <span className="ml-2 text-fs-13 font-bold" style={{ color: NAVY }} data-testid="ccm-imp-boms">Parts of {plan.boms.length} model(s): {plan.boms.slice(0, 4).map((b) => `${b.name} (${b.rows.length})`).join(', ')}{plan.boms.length > 4 ? ' …' : ''}</span>}
        </div>
        {sap && <div className="mt-2 rounded-lg border px-3 py-2 text-fs-13" style={{ borderColor: '#BFDBFE', background: '#EFF6FF', color: NAVY }} data-testid="ccm-imp-sap"><b>SAP BOM · {sap.models.map((m) => m.code).join(', ')}</b> — {sap.lines} parts{sap.alts ? `; and ${sap.alts} alternates with their priority (in the list, not in the BOM of the model)` : ''}. SAP gives no weight or price: fill them after. The plastic is read from the part name / colour code — check it.</div>}
        {plan.miss.length > 0 && <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="ccm-imp-miss"><b>Models not in the Model master (left out):</b> {plan.miss.slice(0, 8).map((m) => m.name).join(', ')}{plan.miss.length > 8 ? ` +${plan.miss.length - 8}` : ''}</div>}
        <div className="mt-2 overflow-auto border border-slate-200" style={{ maxHeight: '46vh' }}><table className="w-full border-collapse text-fs-13" style={{ minWidth: 860 }}>
          <thead><tr>{['', 'Row', 'Status', 'Code', 'Part name', 'Weight g', 'QPA', 'Total weight g', 'What changes'].map((h, i) => <th key={i} className={`${th} ${i >= 5 && i <= 7 ? 'text-right' : ''}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 500).map((p) => { const on = p.st === 'new' || p.st === 'upd'; return (
            <tr key={p.key} className="border-b border-slate-100" style={{ background: ST[p.st][2], opacity: skip.has(p.key) ? 0.45 : 1 }}>
              <td className="px-2 py-1">{on && <input type="checkbox" checked={!skip.has(p.key)} aria-label={`Take ${p.name}`} onChange={() => setSkip((s) => { const x = new Set(s); if (x.has(p.key)) x.delete(p.key); else x.add(p.key); return x; })} />}</td>
              <td className="px-2 py-1 font-mono text-slate-500" title={p.sheet}>{p.row}</td>
              <td className="whitespace-nowrap px-2 py-1 font-bold" style={{ color: ST[p.st][1] }}>{ST[p.st][0]}</td>
              <td className="px-2 py-1 font-mono text-fs-12">{p.code}</td><td className="px-2 py-1 font-semibold">{p.name || '—'}</td>
              <td className="px-2 py-1 text-right font-mono">{nf(p.wt)}</td><td className="px-2 py-1 text-right font-mono">{nf(p.qpa)}</td><td className="px-2 py-1 text-right font-mono font-bold">{nf((Number(p.wt) || 0) * p.qpa)}</td>
              <td className="px-2 py-1 text-fs-12">{p.bad.length > 0 && <b className="text-red-700">{p.bad.join(' · ')} </b>}{p.diff.map((d) => <span key={d.f} className="mr-2 whitespace-nowrap">{d.l} <span className="text-slate-500">{String(d.a)}</span> → <b>{String(d.b)}</b></span>)}{p.warn.length > 0 && <span className="font-semibold text-amber-700">{p.warn.join(' · ')}</span>}</td>
            </tr>); })}</tbody>
        </table></div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-fs-13">
          {plan.mats.length > 0 && <label className="flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={addMats} onChange={(e) => setAddMats(e.target.checked)} /> Add the new materials: {plan.mats.join(', ')}</label>}
          {plan.boms.length > 0 ? <label className="flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace the old parts of these models</label>
            : <label className="flex items-center gap-1.5 font-semibold">Also put these parts in the model <select value={into} onChange={(e) => setInto(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13" style={{ maxWidth: 260 }} data-testid="ccm-imp-into"><option value="">— no model, part list only —</option>{models.map((m) => <option key={m.id} value={m.id}>{m.model}{m.code ? ` · ${m.code}` : ''}</option>)}</select></label>}
          {!plan.boms.length && into && <label className="flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace its old parts</label>}
          <span className="ml-auto flex gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button>
            <button type="button" onClick={apply} disabled={!can} className={`${btn} border-transparent text-white disabled:opacity-40`} style={{ background: NAVY }} data-testid="ccm-imp-apply">3 · Put in {take} part{take === 1 ? '' : 's'}{plan.boms.length ? ` · ${plan.boms.length} model(s)` : ''}</button></span>
        </div>
      </>)}
      </div>
    </Popup>);
}
