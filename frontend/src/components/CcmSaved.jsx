import React, { useEffect, useState } from 'react';
import { Save, Eye, Pencil, Trash2, ArrowLeft, Boxes, FolderOpen } from 'lucide-react';
import { api } from '../api';
import Popup, { ConfirmPopup } from './Popup';
import CcmSummary from './CcmSummary';
import { packCmp } from '../utils/ccmCmp';
import { dmy } from '../utils/fmt';

/** 28-12-2026 (plant: "sub tab banao jisme comparison save ho"): the kept comparisons — open one to read, go on with it, remove it — and the popup that keeps one */
const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
const kg = (g) => `${(g / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;

export function CcmSaveCmp({ rows, cmp, save, onClose, onSaved }) {
  const our = cmp?.our || 'Dixon', comp = cmp?.comp || 'Competitor'; const again = !!cmp?.id;
  const [name, setName] = useState(cmp?.name || `${our} vs ${comp}`); const [note, setNote] = useState(cmp?.note || ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const P = packCmp(rows);
  const go = async (id) => {
    if (!name.trim()) { setErr('Give it a name.'); return; } setBusy(true); setErr('');
    try { const j = await api.ccmCmpSave({ id, name: name.trim(), note, our, comp, rows: P.rows, sum: P.sum }); await onSaved(j.cmp); } catch (e) { setErr(`Not saved: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Popup onClose={onClose} label="Save comparison" width={560}><div className="flex flex-col gap-3" data-testid="ccm-savecmp">
      <b className="text-fs-16" style={{ color: NAVY }}>Save comparison</b>
      <label className="text-fs-12 font-bold text-slate-600">Name<input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="mt-0.5 h-10 w-full rounded-md border border-slate-300 px-2 text-fs-14 font-bold" data-testid="ccm-savecmp-name" /></label>
      <label className="text-fs-12 font-bold text-slate-600">Remark<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className="mt-0.5 h-10 w-full rounded-md border border-slate-300 px-2 text-fs-14" placeholder="teardown date, sample no. …" /></label>
      <div className="text-fs-13 text-slate-600">{P.sum.parts} filled parts, {P.sum.n} with both weights{P.sum.n ? `: ${our} ${kg(P.sum.o)}, ${comp} ${kg(P.sum.c)}` : ''}.{!P.sum.n && <b style={{ color: COMP }}> Nothing of the competitor is filled yet, so there is nothing to compare: you can save now and go on with it later.</b>} It is kept as it is now; later changes in Parts do not touch it.</div>
      {err && <div className="text-fs-13 font-bold" style={{ color: RED }}>{err}</div>}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button>
        {again && <button type="button" disabled={busy} onClick={() => go('')} className={`${btn} border-slate-300 bg-white`} style={{ color: NAVY }} data-testid="ccm-savecmp-new">Save as a new one</button>}
        <button type="button" disabled={busy} onClick={() => go(cmp?.id || '')} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccm-savecmp-ok"><Save size={14} /> {busy ? 'Saving…' : again ? 'Save the changes' : 'Save'}</button></div>
    </div></Popup>);
}

export default function CcmSaved({ onEdit, cur, onCount, onSee }) {
  const [list, setList] = useState(null); const [one, setOne] = useState(null); const [err, setErr] = useState(''); const [ask, setAsk] = useState(null);
  const take = (j) => { setList(j.cmps || []); onCount?.((j.cmps || []).length); };
  useEffect(() => { api.ccmCmps().then(take).catch((e) => { setList([]); setErr(e.message || String(e)); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async (id, then) => { setErr(''); try { const j = await api.ccmCmp(id); then(j.cmp); } catch (e) { setErr(e.message || String(e)); } };
  const cut = (c) => setAsk({ title: `Remove "${c.name}"?`, text: 'The comparison goes out of this list. The parts are not touched.', ok: 'Yes, remove', tone: 'red', onOk: async () => { try { take(await api.ccmCmpDel(c.id)); setOne(null); } catch (e) { setErr(e.message || String(e)); } } });
  if (one) return <div className="flex flex-col gap-2" data-testid="ccm-saved-one"><ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
    <CcmSummary rows={one.rows} our={one.our || 'Dixon'} comp={one.comp || 'Competitor'} title={one.name}>
      <button type="button" onClick={() => setOne(null)} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-saved-back"><ArrowLeft size={14} /> All saved</button><button type="button" onClick={() => onSee?.(one)} className={`${btn} border-slate-300 bg-white`} style={{ color: NAVY }}><Boxes size={14} /> In 3D</button><button type="button" onClick={() => onEdit(one)} className={`${btn} border-slate-300 bg-white`} style={{ color: NAVY }} data-testid="ccm-saved-edit"><Pencil size={14} /> Change it in Parts</button></CcmSummary></div>;
  const th = 'whitespace-nowrap px-2 py-2 text-fs-12 font-bold text-white'; const N = 'whitespace-nowrap px-2 py-2 text-right font-mono';
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="ccm-saved"><ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <b className="text-fs-15" style={{ color: NAVY }}>Saved comparisons</b>
      {err && <div className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
      {!list ? <div className="p-3 text-fs-13 text-slate-500">Reading …</div> : !list.length ? <div className="p-6 text-center text-fs-14 text-slate-600"><FolderOpen size={26} className="mx-auto mb-1 text-slate-400" />Nothing saved yet. Fill the competitor in <b>Parts</b> and press <b>Save comparison</b>.</div> : (
        <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 860 }}><thead><tr style={{ background: NAVY }}>{['Comparison', 'Parts compared', 'Ours (filled)', 'Competitor (filled)', 'Difference', 'Saved', ''].map((h, i) => <th key={i} className={`${th} ${i > 0 && i < 5 ? 'text-right' : 'text-left'}`} style={{ background: NAVY }}>{h}</th>)}</tr></thead>
          <tbody>{list.map((c) => { const s = c.sum || {}, d = s.n ? s.o - s.c : null; return (
            <tr key={c.id} className="cursor-pointer border-b border-slate-100 hover:bg-sky-50" onClick={() => open(c.id, setOne)} data-testid="ccm-saved-row"><td className="px-2 py-2"><b className="lp-nopill text-fs-14" style={{ color: NAVY }}>{c.name}</b>{cur === c.id && <span className="ml-2 rounded px-1.5 py-0.5 text-fs-11 font-bold" style={{ background: '#DBEAFE', color: '#1E40AF' }}>open in Parts</span>}<div className="text-fs-12 text-slate-500"><span style={{ color: NAVY }}>{c.our || 'Dixon'}</span> vs <span style={{ color: COMP }}>{c.comp || 'Competitor'}</span>{c.note ? ` · ${c.note}` : ''}</div></td>
              <td className={N}>{s.n || 0} of {s.parts || 0}</td><td className={N}>{s.oa ? kg(s.oa) : '—'}</td><td className={N}>{s.ca ? kg(s.ca) : '—'}</td><td className={`${N} font-extrabold`} style={{ color: d == null ? '#94A3B8' : d > 0 ? RED : GREEN }}>{d == null ? '—' : `${d > 0 ? '+' : ''}${kg(d)}${s.c ? ` (${((d / s.c) * 100).toFixed(1)}%)` : ''}`}</td><td className="whitespace-nowrap px-2 py-2 text-fs-12 text-slate-600">{dmy(String(c.upd || c.at).slice(0, 10))} · {c.by}</td>
              <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}><span className="flex justify-end gap-1"><button type="button" onClick={() => open(c.id, setOne)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} aria-label={`Open ${c.name}`} title="Open"><Eye size={15} /></button><button type="button" onClick={() => onSee?.(c)} className={`${btn} h-8 border-slate-300 bg-white px-2`} style={{ color: NAVY }} aria-label={`${c.name} in 3D`} title="Both machines in 3D" data-testid="ccm-saved-3d"><Boxes size={15} /> 3D</button><button type="button" onClick={() => open(c.id, onEdit)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} aria-label={`Change ${c.name}`} title="Change it in Parts"><Pencil size={15} /></button><button type="button" onClick={() => cut(c)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-500`} aria-label={`Remove ${c.name}`} title="Remove"><Trash2 size={15} /></button></span></td></tr>); })}</tbody></table></div>)}
    </section>);
}
