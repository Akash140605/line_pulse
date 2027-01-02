import React, { useMemo, useState } from 'react';
import { Copy, Trash2, FolderOpen, Plus } from 'lucide-react';
import Popup from '../Popup';
import { HEADS, freeName, headCost, rs, fromCcm } from '../../utils/ccc';
import { api } from '../../api';
import { GROUPS, grpOf } from '../../utils/ccm';
import { isAlt } from '../../utils/ccmAlt';
import { dmy } from '../../utils/fmt';
import { NAVY, COMP, btn } from './CccSheet';

/** CCC (02-01-2027): the kept comparisons, the popup that starts one, and the popup that takes the parts of CCM */
const inp = 'mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-fs-14 font-bold';

export function CccList({ list, live, cur, onOpen, onCopy, onDel, onNew }) {
  const [q, setQ] = useState(''); const qq = q.trim().toLowerCase(); const L = (list || []).filter((h) => !qq || `${h.name} ${h.opts.map((o) => o.name).join(' ')}`.toLowerCase().includes(qq));
  const th = 'whitespace-nowrap px-2 py-2 text-left text-fs-12 font-bold text-white';
  const side = (h, s) => h.opts.filter((o) => o.s === s).map((o) => <div key={o.o} className="flex items-baseline justify-between gap-3"><span className="lp-nopill truncate" style={{ color: s === 'o' ? NAVY : COMP }}>{o.name}</span><b className="whitespace-nowrap font-mono" style={{ color: o.n ? (s === 'o' ? NAVY : COMP) : '#94A3B8' }}>{o.n ? rs(headCost(o, h.fxLive && live?.rates?.USD ? live.rates : h.fx), 0) : '—'}</b></div>);
  if (list && !list.length) return <section className="rounded-xl border border-slate-200 bg-white text-center shadow-sm" style={{ padding: '36px 24px' }} data-testid="ccc-empty"><FolderOpen size={30} className="mx-auto mb-2 text-slate-400" /><b className="block text-fs-16" style={{ color: NAVY }}>No comparison yet</b><div className="mx-auto mt-1 text-fs-14 text-slate-600" style={{ maxWidth: 520 }}>Choose our model and a competitor, then write the spec and price of every item on the two sides in ₹, $ or ¥.</div><button type="button" onClick={onNew} className={`${btn} mt-3 border-transparent text-white`} style={{ background: NAVY }} data-testid="ccc-new2"><Plus size={14} /> New comparison</button></section>;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="ccc-saved">
      <div className="mb-2 flex flex-wrap items-center gap-2"><b className="mr-auto text-fs-15" style={{ color: NAVY }}>Saved comparisons</b><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or model" aria-label="Search" className="h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13" style={{ width: 230 }} /></div>
      {!list ? <div className="p-3 text-fs-13 text-slate-500">Reading …</div> : <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 860 }}><thead><tr style={{ background: NAVY }}>{['Comparison', 'Dixon', 'Competitor', 'Items', 'Last change', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
        <tbody>{L.map((h) => <tr key={h.id} className="cursor-pointer border-b border-slate-100 hover:bg-sky-50" onClick={() => onOpen(h.id)} data-testid="ccc-saved-row"><td className="px-2 py-2 align-top"><b className="lp-nopill text-fs-14" style={{ color: NAVY }}>{h.name}</b>{cur === h.id && <span className="ml-2 rounded px-1.5 text-fs-11 font-bold" style={{ background: '#DCFCE7', color: '#166534' }}>open</span>}</td><td className="px-2 py-2 align-top" style={{ maxWidth: 280 }}>{side(h, 'o')}</td><td className="px-2 py-2 align-top" style={{ maxWidth: 280 }}>{side(h, 'c')}</td><td className="px-2 py-2 align-top font-mono">{h.items}</td><td className="whitespace-nowrap px-2 py-2 align-top text-slate-600">{dmy(String(h.upd).slice(0, 10))} {String(h.upd).slice(11, 16)}<span className="block text-fs-12">{h.updBy}</span></td>
          <td className="px-2 py-2 align-top" onClick={(e) => e.stopPropagation()}><span className="flex justify-end gap-1"><button type="button" onClick={() => onCopy(h)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} title="A copy, to change" aria-label={`Copy ${h.name}`}><Copy size={14} /></button><button type="button" onClick={() => onDel(h)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-500`} title="Remove" aria-label={`Remove ${h.name}`}><Trash2 size={14} /></button></span></td></tr>)}</tbody></table>{!L.length && <div className="p-4 text-center text-fs-13 text-slate-500">Nothing found.</div>}</div>}
    </section>);
}

/** our model, the competitor and the items to begin with */
export function CccNew({ models, names = [], newId, onClose, onMake, canCcm = true }) {
  const [b, setB] = useState(''); const [m, setM] = useState(''); const [cb, setCb] = useState(''); const [cm, setCm] = useState(''); const [name, setName] = useState(''); const [start, setStart] = useState('heads'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const custs = useMemo(() => [...new Set(models.map((x) => x.company).filter(Boolean))].sort(), [models]); const mine = models.filter((x) => !b || x.company === b); const M = mine.find((x) => x.model.toLowerCase() === m.trim().toLowerCase()) || null;
  const auto = freeName(`${[b || M?.company, m.trim()].filter(Boolean).join(' ') || 'Dixon'} vs ${[cb.trim(), cm.trim()].filter(Boolean).join(' ') || 'Competitor'}`.slice(0, 100), names);
  const go = async () => { setBusy(true); setErr(''); try { await onMake({ name: name.trim() ? freeName(name, names) : auto, our: { b: b || M?.company || '', m: M?.model || m.trim(), mid: M?.id || '' }, comp: { b: cb.trim(), m: cm.trim() }, items: start === 'heads' ? HEADS.map((n) => ({ i: newId('i'), n })) : [] }, start === 'ccm'); } catch (e) { setErr(e.message || String(e)); setBusy(false); } };
  return (
    <Popup onClose={onClose} label="New comparison" width={620}><form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); go(); }} data-testid="ccc-newform">
      <b className="text-fs-16" style={{ color: NAVY }}>New comparison</b>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
        <div className="rounded-lg border border-slate-200 p-3" style={{ borderTop: `4px solid ${NAVY}` }}><b className="text-fs-14" style={{ color: NAVY }}>Dixon</b>
          <label className="mt-1 block text-fs-12 font-bold text-slate-600">Customer<select value={b} onChange={(e) => { setB(e.target.value); setM(''); }} className={inp} data-testid="ccc-new-cust"><option value="">All customers</option>{custs.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="mt-2 block text-fs-12 font-bold text-slate-600">Model<input value={m} onChange={(e) => setM(e.target.value)} list="ccc-new-models" maxLength={60} placeholder="Type to choose a model" className={inp} data-testid="ccc-new-model" /><datalist id="ccc-new-models">{mine.slice(0, 1500).map((x) => <option key={x.id} value={x.model}>{x.company}</option>)}</datalist></label></div>
        <div className="rounded-lg border border-slate-200 p-3" style={{ borderTop: `4px solid ${COMP}` }}><b className="text-fs-14" style={{ color: COMP }}>Competitor</b>
          <label className="mt-1 block text-fs-12 font-bold text-slate-600">Brand<input value={cb} onChange={(e) => setCb(e.target.value)} maxLength={40} placeholder="Midea, LG, Samsung …" className={inp} data-testid="ccc-new-brand" /></label>
          <label className="mt-2 block text-fs-12 font-bold text-slate-600">Model<input value={cm} onChange={(e) => setCm(e.target.value)} maxLength={60} placeholder="Model" className={inp} data-testid="ccc-new-cmodel" /></label></div>
      </div>
      <div className="text-fs-12 font-bold text-slate-600">Begin with<div className="mt-1 flex flex-col gap-1.5">{[['heads', 'Cost heads', HEADS.join(', ')], ['ccm', 'The parts of CCM', 'choose the categories in the next step; the spec, quantity and cost written there come along'], ['none', 'An empty list', 'write the items, or paste them from Excel']].filter(([k]) => canCcm || k !== 'ccm').map(([k, l, d]) => <label key={k} className="flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-fs-13" style={{ borderColor: start === k ? NAVY : '#E2E8F0', background: start === k ? '#EFF6FF' : '#fff' }}><input type="radio" name="ccc-start" checked={start === k} onChange={() => setStart(k)} className="mt-1" data-testid={`ccc-start-${k}`} /><span><b style={{ color: NAVY }}>{l}</b><span className="block text-fs-12 font-normal text-slate-500">{d}</span></span></label>)}</div></div>
      <label className="text-fs-12 font-bold text-slate-600">Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder={auto} className={inp} data-testid="ccc-new-name" /></label>
      {err && <div className="text-fs-13 font-bold text-red-700">{err}</div>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button><button type="submit" disabled={busy} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccc-new-ok">{busy ? 'Making …' : 'Start'}</button></div>
    </form></Popup>);
}

/** the parts of CCM, group by group, into the comparison that is open */
export function CccFromCcm({ have, newId, onClose, onTake }) {
  const [doc, setDoc] = useState(null); const [err, setErr] = useState(''); const [on, setOn] = useState(new Set());
  React.useEffect(() => { api.ccm().then((j) => setDoc(j.doc || { parts: [] })).catch((e) => setErr(/403|Only the admin/i.test(String(e.message)) ? 'This login has no access to CCM, so its parts cannot be taken.' : String(e.message || e))); }, []);
  const parts = (doc?.parts || []).filter((p) => !isAlt(p)); const cnt = {}; for (const p of parts) cnt[grpOf(p)] = (cnt[grpOf(p)] || 0) + 1; const names = new Set(have.map((x) => x.n.trim().toLowerCase()));
  const L = doc && on.size ? fromCcm(doc, on, () => newId('i')) : []; const fresh = L.filter((x) => !names.has(x.n.trim().toLowerCase())); const pr = fresh.filter((x) => x.o.p != null).length;
  return (
    <Popup onClose={onClose} label="Parts from CCM" width={560}><div className="flex flex-col gap-3" data-testid="ccc-ccmform"><b className="text-fs-16" style={{ color: NAVY }}>Parts from CCM</b>
      {err ? <div className="text-fs-13 font-bold text-red-700">{err}</div> : !doc ? <div className="text-fs-13 text-slate-500">Reading …</div> : !parts.length ? <div className="text-fs-13 text-slate-600">CCM has no parts yet.</div> : <>
        <div className="flex flex-wrap gap-1.5"><button type="button" onClick={() => setOn(on.size === Object.keys(cnt).length ? new Set() : new Set(Object.keys(cnt)))} className={`${btn} border-slate-300 bg-white`} style={{ color: NAVY }}>{on.size === Object.keys(cnt).length ? 'None' : 'All'}</button>{GROUPS.filter((g) => cnt[g]).map((g) => <button key={g} type="button" aria-pressed={on.has(g)} onClick={() => { const s = new Set(on); if (s.has(g)) s.delete(g); else s.add(g); setOn(s); }} className={btn} style={on.has(g) ? { background: NAVY, borderColor: NAVY, color: '#fff' } : { background: '#fff', borderColor: '#CBD5E1', color: '#334155' }} data-testid="ccc-ccm-g">{g} <span style={{ opacity: 0.65 }}>{cnt[g]}</span></button>)}</div>
        <div className="text-fs-13 text-slate-600">{on.size ? <>{fresh.length} parts will be added{L.length > fresh.length ? `; ${L.length - fresh.length} are in the comparison already` : ''}. {pr ? `${pr} have a cost in CCM, the others come without a price.` : 'None has a price in CCM yet, so write the prices here.'}{have.length + fresh.length > 400 ? <b className="text-red-700"> A comparison takes 400 items at most.</b> : null}</> : 'Choose the categories to take.'}</div></>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button><button type="button" disabled={!fresh.length || have.length + fresh.length > 400} onClick={() => { onTake(fresh); onClose(); }} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccc-ccm-ok">Add {fresh.length || ''} parts</button></div>
    </div></Popup>);
}
