import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import Popup from './Popup';
import { SRC, srcOf } from '../utils/ccmCmp';
import { specsOf, specList, specRow, specSum, specText } from '../utils/ccmSpec';

/**
 * 28-12-2026 (plant: "spec ke according jo reading aayegi woh bhi dono me aayegi"): the readings of one part — the parameter and its spec, the
 * reading of ours, the reading of the competitor's, the difference, and OK / Not OK against the spec for both.
 */
const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
const nf = (v) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const Chip = ({ v }) => (v == null ? null : <span className="ml-1 inline-block shrink-0 whitespace-nowrap rounded px-1 text-fs-11 font-bold" style={v ? { background: '#DCFCE7', color: '#166534' } : { background: '#FEE2E2', color: '#991B1B' }}>{v ? 'OK' : 'Not OK'}</span>);
const UNITS = ['mm', 'cm', 'm', 'micron', 'g', 'kg', 'W', 'V', 'A', 'Ω', 'mΩ', 'µF', 'rpm', 'min', 'sec', 'N', 'N·m', 'kgf', 'bar', 'dB', '°C', '%', 'Shore A', 'g/m²', 'kg/cm²', 'nos'];

export default function CcmSpec({ part, our, comp, onChange, onClose, onPrev, onNext, pos }) {
  const rows = specsOf(part), T = specSum(part); const box = useRef(null);
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  useEffect(() => { const m = window.matchMedia('(max-width: 700px)'); const f = () => setPhone(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, []);
  useEffect(() => { const x = box.current?.querySelector('input[data-first]'); if (x && window.matchMedia('(min-width: 700px)').matches) x.focus(); }, [part.id]);
  const put = (i, k, v) => onChange((p) => { const L = specsOf(p).map((r) => ({ ...r })); L[i][k] = k === 'n' ? v : specText(v); p.specs = L; });
  const add = () => onChange((p) => { p.specs = [...specsOf(p).map((r) => ({ ...r })), { n: '', u: '', s: '', o: '', c: '' }]; });
  const cut = (i) => onChange((p) => { p.specs = specsOf(p).filter((_, k) => k !== i); });
  const usual = () => onChange((p) => { const L = specsOf(p).map((r) => ({ ...r })); const have = new Set(L.map((r) => r.n.trim().toLowerCase())); p.specs = [...L.filter((r) => r.n.trim()), ...specList(p).filter((r) => !have.has(r.n.toLowerCase()))]; });
  const down = (e, i, k) => { if (e.key !== 'Enter') return; e.preventDefault(); box.current?.querySelector(`input[data-c="${i + 1}|${k}"]`)?.focus(); };   // Enter = the same column, next line
  const inp = 'h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-fs-13'; const th = 'whitespace-nowrap px-2 py-1.5 text-left text-fs-12 font-bold text-white'; const td = 'border-b border-slate-100 px-1 py-1';
  const nav = 'inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-2 text-slate-700 disabled:opacity-40';
  return (
    <Popup onClose={onClose} label={`Readings of ${part.name}`} width={1080}>
      <div ref={box} className="flex flex-col gap-2" data-testid="ccm-spec">
        <datalist id="ccm-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0"><b className="lp-nopill block text-fs-16" style={{ color: NAVY }}>{part.name || 'Part without a name'}</b><span className="font-mono text-fs-12 text-slate-500">{part.code}{pos ? ` · part ${pos}` : ''}</span></div>
          <button type="button" onClick={onPrev} disabled={!onPrev} className={nav} aria-label="Part before" data-testid="ccm-spec-prev"><ChevronLeft size={16} /></button>
          <button type="button" onClick={onNext} disabled={!onNext} className={nav} aria-label="Next part" data-testid="ccm-spec-next"><ChevronRight size={16} /></button>
          <button type="button" onClick={onClose} className={nav} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))' }}>
          {[['spec', 'wt', our, NAVY, 'our', 'src', 'from'], ['cSpec', 'cWt', comp, COMP, 'comp', 'cSrc', 'cFrom']].map(([k, w, nm, col, id, sk, fk]) => (
            <div key={k} className="flex flex-col gap-1.5"><div className="flex gap-2"><label className="min-w-0 flex-1 text-fs-12 font-bold" style={{ color: col }}>{nm} — make / grade / remark<input value={part[k] || ''} maxLength={120} onChange={(e) => onChange((p) => { p[k] = e.target.value; })} className={`${inp} mt-0.5`} data-testid={`ccm-spec-${id}`} /></label>
              {part.kind !== 'assy' && <label className="text-fs-12 font-bold" style={{ color: col, width: 92 }}>Weight g<input type="number" min={0} inputMode="decimal" value={part[w] || ''} onChange={(e) => onChange((p) => { p[w] = Math.max(0, Number(e.target.value) || 0); })} className={`${inp} mt-0.5 text-right font-mono`} data-testid={`ccm-spec-${w}`} /></label>}</div>
              <div className="flex gap-2"><label className="text-fs-12 font-bold" style={{ color: col, width: 118 }}>Source<select value={id === 'our' ? srcOf(part) : part[sk] || ''} onChange={(e) => onChange((p) => { p[sk] = e.target.value; })} className={`${inp} mt-0.5`} data-testid={`ccm-spec-src-${id}`}><option value="">—</option>{Object.entries(SRC).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="min-w-0 flex-1 text-fs-12 font-bold" style={{ color: col }}>From (country / supplier)<input value={part[fk] || ''} maxLength={40} onChange={(e) => onChange((p) => { p[fk] = e.target.value; })} className={`${inp} mt-0.5`} data-testid={`ccm-spec-from-${id}`} /></label></div></div>))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-fs-13 text-slate-600"><span>{our}: <b style={{ color: NAVY }}>{T.o} of {T.n}</b> read{T.ng ? <b style={{ color: RED }}> · {T.ng} not OK</b> : null}</span><span>{comp}: <b style={{ color: COMP }}>{T.c} of {T.n}</b> read{T.cng ? <b style={{ color: RED }}> · {T.cng} not OK</b> : null}</span></div>
        {phone && <div className="flex flex-col gap-2" data-testid="ccm-spec-cards">{rows.map((r, i) => { const x = specRow(r); return (
          <div key={i} className="rounded-lg border border-slate-200 p-2">
            <div className="flex items-center gap-1.5"><input value={r.n} maxLength={40} onChange={(e) => put(i, 'n', e.target.value)} className={`${inp} min-w-0 flex-1 font-bold`} placeholder="what is measured" aria-label="Parameter" /><input list="ccm-units" value={r.u || ''} maxLength={12} onChange={(e) => put(i, 'u', e.target.value)} className={inp} style={{ width: 74 }} placeholder="unit" aria-label="Unit" /><button type="button" onClick={() => cut(i)} disabled={rows.length < 2} aria-label={`Remove ${r.n}`} className="px-1 text-slate-400 disabled:opacity-30"><Trash2 size={16} /></button></div>
            <div className="mt-1.5 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>{[['s', 'Spec', '#475569', null], ['o', our, NAVY, x.ok], ['c', comp, COMP, x.cok]].map(([k, l, col, ok]) => <label key={k} className="min-w-0 text-fs-11 font-bold" style={{ color: col }}><span className="flex items-center"><span className="truncate">{l}</span><Chip v={ok} /></span><input value={r[k] || ''} maxLength={k === 's' ? 40 : 60} data-c={`${i}|${k}`} onKeyDown={(e) => down(e, i, k)} onChange={(e) => put(i, k, e.target.value)} className={`${inp} font-mono ${k === 's' ? '' : 'font-bold'}`} data-testid={k === 's' ? undefined : `ccm-${k}-${i}`} /></label>)}</div>
            {(r.o && r.c) ? <div className="mt-1 text-right text-fs-12 font-bold" style={{ color: NAVY }}>Difference {x.d != null ? `${x.d > 0 ? '+' : ''}${nf(x.d)}${x.pct != null ? ` (${x.pct > 0 ? '+' : ''}${(x.pct * 100).toFixed(1)}%)` : ''}` : r.o && r.c ? (r.o.trim().toLowerCase() === r.c.trim().toLowerCase() ? 'same' : 'different') : '—'}</div> : null}
          </div>); })}</div>}
        {!phone && <div className="overflow-auto" style={{ maxHeight: '56vh' }}><table className="w-full border-collapse text-fs-13" style={{ minWidth: 820 }} data-testid="ccm-spec-table">
          <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr>{[['Parameter', '#475569'], ['Unit', '#475569'], ['Spec (drawing)', '#475569'], [`${our} reading`, NAVY], [`${comp} reading`, COMP], ['Difference', '#475569'], ['', '#475569']].map(([h, bg], i) => <th key={i} className={`${th} ${i === 5 ? 'text-right' : ''}`} style={{ background: bg, width: [undefined, 84, 140, 170, 170, 120, 34][i] }}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => { const x = specRow(r); return (
            <tr key={i}>
              <td className={td}><input value={r.n} maxLength={40} onChange={(e) => put(i, 'n', e.target.value)} className={`${inp} font-semibold`} placeholder="what is measured" aria-label="Parameter" /></td>
              <td className={td}><input list="ccm-units" value={r.u || ''} maxLength={12} onChange={(e) => put(i, 'u', e.target.value)} className={inp} aria-label="Unit" /></td>
              <td className={td}><input value={r.s || ''} maxLength={40} data-c={`${i}|s`} onKeyDown={(e) => down(e, i, 's')} onChange={(e) => put(i, 's', e.target.value)} className={`${inp} font-mono`} placeholder={i ? '' : 'e.g. 2.0 ± 0.1'} aria-label="Spec" /></td>
              <td className={td} style={{ background: '#F8FAFF' }}><span className="flex items-center"><input value={r.o || ''} maxLength={60} data-c={`${i}|o`} data-first={i === 0 ? '' : undefined} onKeyDown={(e) => down(e, i, 'o')} onChange={(e) => put(i, 'o', e.target.value)} className={`${inp} font-mono font-bold`} aria-label={`${our} reading`} data-testid={`ccm-o-${i}`} /><Chip v={x.ok} /></span></td>
              <td className={td} style={{ background: '#FFF8F3' }}><span className="flex items-center"><input value={r.c || ''} maxLength={60} data-c={`${i}|c`} onKeyDown={(e) => down(e, i, 'c')} onChange={(e) => put(i, 'c', e.target.value)} className={`${inp} font-mono font-bold`} aria-label={`${comp} reading`} data-testid={`ccm-c-${i}`} /><Chip v={x.cok} /></span></td>
              <td className={`${td} whitespace-nowrap px-2 text-right font-mono font-bold`} style={{ color: x.d == null ? '#94A3B8' : NAVY }}>{x.d != null ? `${x.d > 0 ? '+' : ''}${nf(x.d)}${x.pct != null ? ` (${x.pct > 0 ? '+' : ''}${(x.pct * 100).toFixed(1)}%)` : ''}` : r.o && r.c ? (r.o.trim().toLowerCase() === r.c.trim().toLowerCase() ? 'same' : 'different') : '—'}</td>
              <td className={td}><button type="button" onClick={() => cut(i)} disabled={rows.length < 2} aria-label={`Remove ${r.n}`} className="text-slate-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={15} /></button></td>
            </tr>); })}</tbody>
        </table></div>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={add} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700" data-testid="ccm-spec-add"><Plus size={14} /> Parameter</button>
          <button type="button" onClick={usual} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><RotateCcw size={14} /> Usual parameters</button>
          <span className="text-fs-12 text-slate-500">Spec: 2.0 ± 0.1, 1.9 - 2.1, min 40, max 5. Many readings: 2.1/2.2/2.0, the average counts.</span>
          <button type="button" onClick={onClose} className="ml-auto inline-flex h-9 items-center rounded-md px-4 text-fs-13 font-bold text-white" style={{ background: NAVY }} data-testid="ccm-spec-done">Done</button>
        </div>
      </div>
    </Popup>);
}
