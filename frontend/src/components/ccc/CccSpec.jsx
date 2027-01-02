import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import Popup from '../Popup';
import { SIGN, catsOf, optName, parsOf, usualOf, parKey, cost, priced, gridIn, rs, signed, pct } from '../../utils/ccc';
import { specRow, specText, inSpec } from '../../utils/ccmSpec';
import { NAVY, COMP, tone, Box, CatPick } from './CccSheet';

/**
 * CCC → the spec of one item (02-01-2027, plant: "spec jaise CCM me popup padhta hai, usme apne according daal lete hain"): the popup of CCM —
 * parameter, unit, spec, the reading of ours and of the competitor's, the difference, OK / Not OK — and under it the quantity and price of
 * the two, so an item is filled in one place. "All options" puts every option in its own column.
 */
const UNITS = ['mm', 'cm', 'm', 'micron', 'g', 'kg', 'W', 'V', 'A', 'Ω', 'µF', 'rpm', 'min', 'sec', 'N', 'N·m', 'kgf', 'bar', 'MPa', 'L/min', 'dB', '°C', '%', 'Shore A', 'g/m²', 'nos', '₹'];
const nf = (v) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const Chip = ({ v }) => (v == null ? null : <span className="ml-1 inline-block shrink-0 whitespace-nowrap rounded px-1 text-fs-11 font-bold" style={v ? { background: '#DCFCE7', color: '#166534' } : { background: '#FEE2E2', color: '#991B1B' }}>{v ? 'OK' : 'Not OK'}</span>);

export default function CccSpec({ sheet, it, a, b, side, op, put, onClose, onPrev, onNext, pos, newId, flash }) {
  const [all, setAll] = useState(false); const [draft, setDraft] = useState([]); const box = useRef(null); const fx = sheet.fx;
  // on a phone: the parameter and the readings only (unit and spec are written on a PC; the unit is shown in the name's line)
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 700px)').matches); useEffect(() => { const m = window.matchMedia('(max-width: 700px)'), f = () => setPhone(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, []);
  const cols = all ? [...sheet.opts.filter((o) => o.s === 'o'), ...sheet.opts.filter((o) => o.s === 'c')] : [a, b]; const kept = !!it.ps?.length, rows = parsOf(it);
  useEffect(() => { setDraft([]); const x = box.current?.querySelector(`input[data-first="${side}"]`); if (x && window.matchMedia('(min-width: 700px)').matches) x.focus(); }, [it.i]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = () => (kept ? [] : [{ t: 'pars', i: it.i, set: rows }]);   // the usual list is kept with the first thing written in it
  const par = (r, f, v) => op([...first(), { t: 'pars', i: it.i, set: [{ k: r.k, [f]: f === 'n' ? v : specText(v) }] }]);
  const read = (o, r, v) => op([...first(), { t: 'cell', o: o.o, i: it.i, f: 'r', k: r.k, v: specText(v).slice(0, 60) }]);
  const name = (r, v) => { if (v) { op([...first(), { t: 'pars', i: it.i, set: [{ k: r.k, n: v }] }]); setDraft((d) => d.filter((x) => x.k !== r.k)); } };
  const cut = (r) => op([...first(), { t: 'pardel', i: it.i, k: r.k }]);
  const usual = () => { const have = new Set(rows.map((r) => r.n.trim().toLowerCase())); op([...first(), { t: 'pars', i: it.i, set: usualOf(it).filter((r) => !have.has(r.n.toLowerCase())) }]); };
  const F = ['n', 'u', 's', ...cols.map((o) => o.o)];
  // cells copied in Excel: on a parameter's name = a whole table (parameter, unit, spec, readings), on another box = fills down and to the right
  const onPaste = (e) => {
    const at = e.target?.dataset?.c, G = at && gridIn(e.clipboardData?.getData('text')); if (!G) return; e.preventDefault(); const [y0, f0] = at.split('|'), c0 = F.indexOf(f0); if (c0 < 0) return; e.target.blur();
    const P = [], R = []; let k = 0, miss = 0;
    G.forEach((g, y) => {
      let r = rows[Number(y0) + y]; if (c0 === 0) { if (!g[0]) return; r = rows.find((x) => x.n.trim().toLowerCase() === g[0].toLowerCase()) || { k: parKey(g[0]), n: g[0].slice(0, 40) }; } if (!r) { miss += 1; return; }
      const p = { k: r.k, n: r.n }; g.slice(0, F.length - c0).forEach((t, x) => { const f = F[c0 + x]; if (t === '' || f === 'n') return; k += 1; if (f === 'u' || f === 's') p[f] = specText(t); else R.push({ t: 'cell', o: f, i: it.i, f: 'r', k: r.k, v: specText(t).slice(0, 60) }); }); P.push(p);
    });
    const have = new Set([...(c0 === 0 && !kept ? [] : rows.map((r) => r.k)), ...P.map((p) => p.k)]); if (have.size > 40) { flash({ ok: false, text: 'An item takes 40 parameters at most.' }); return; }
    if (P.length) op([...(c0 === 0 ? [] : first()), { t: 'pars', i: it.i, set: P }, ...R]); flash({ ok: !miss, text: `${P.length} parameter${P.length === 1 ? '' : 's'}, ${k} value${k === 1 ? '' : 's'} pasted${miss ? `; ${miss} past the last parameter left out` : ''}.` });
  };
  const onKey = (e) => { const at = e.target?.dataset?.c; const d = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!at || !d || e.target.tagName === 'SELECT') return; e.preventDefault(); const f = at.split('|')[1], L = [...box.current.querySelectorAll(`[data-c$="|${f}"]`)], n = L[L.indexOf(e.target) + d]; if (n) { n.focus(); n.select?.(); } else e.target.blur(); };
  const inp = 'h-8 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-fs-13'; const th = 'whitespace-nowrap px-2 py-1.5 text-left text-fs-12 font-bold'; const td = 'border-b border-slate-100 px-1 py-1';
  const nav = 'inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-2 text-slate-700 disabled:opacity-40'; const bg = (o) => ({ background: o.s === 'o' ? '#F8FAFF' : '#FFF8F3' }), col = (o) => (o.s === 'o' ? NAVY : COMP), nm = (o) => optName(o, sheet.opts), cell = (o) => o.cells[it.i] || {};
  const two = cols.length === 2, dif = two && !phone; const V = cols.map((o) => (priced(cell(o)) ? cost(cell(o), fx) : null)); const d = two && V[0] != null && V[1] != null ? V[0] - V[1] : null;
  const stay = all && !phone ? { position: 'sticky', left: 0, zIndex: 1, background: '#fff' } : undefined;   // many options are scrolled sideways: the name of the row stays
  const label = (t) => <td colSpan={phone ? 1 : 3} className={`${td} px-2 font-bold text-slate-700`}><span style={stay && { ...stay, display: 'inline-block', paddingRight: 6 }}>{t}</span></td>; const last = phone ? null : <td colSpan={dif ? 2 : 1} className={td} />;
  return (
    <Popup onClose={onClose} label={`Spec of ${it.n}`} width={all && cols.length > 2 ? 1320 : 1080}>
      <div ref={box} className="flex flex-col gap-2" data-testid="ccc-spec">
        <datalist id="ccc-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0"><b className="lp-nopill block text-fs-16" style={{ color: NAVY }}>{it.n}</b><span className="flex items-center gap-2 text-fs-12 text-slate-500"><CatPick value={it.g} cats={catsOf(sheet)} onSet={(v) => op({ t: 'item', i: it.i, g: v })} className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-fs-12 font-bold" aria-label={`Category of ${it.n}`} data-testid="ccc-spec-cat" />{pos && <span className="whitespace-nowrap">item {pos}</span>}</span></div>
          {sheet.opts.length > 2 && <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Which options">{[[false, 'These two'], [true, `All ${sheet.opts.length} options`]].map(([k, l]) => <button key={l} type="button" aria-pressed={all === k} onClick={() => setAll(k)} className="h-9 px-3 text-fs-12 font-bold" style={all === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`ccc-spec-${k ? 'all' : 'two'}`}>{l}</button>)}</span>}
          <button type="button" onClick={onPrev || undefined} disabled={!onPrev} className={nav} aria-label="Item before" data-testid="ccc-spec-prev"><ChevronLeft size={16} /></button>
          <button type="button" onClick={onNext || undefined} disabled={!onNext} className={nav} aria-label="Next item" data-testid="ccc-spec-next"><ChevronRight size={16} /></button>
          <button type="button" onClick={onClose} className={nav} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="overflow-auto" style={{ maxHeight: '64vh' }} onKeyDown={onKey} onPaste={onPaste}><table className="w-full border-collapse text-fs-13" style={{ minWidth: phone ? 110 + cols.length * 100 : 380 + cols.length * 190, tableLayout: phone ? 'fixed' : undefined }} data-testid="ccc-spec-table">
          <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr>{[['Parameter', '#475569', phone ? 110 : 190], ...(phone ? [] : [['Unit', '#475569', 78], ['Spec', '#475569', 128]]), ...cols.map((o) => [nm(o), col(o), undefined]), ...(dif ? [['Difference', '#475569', 116]] : []), ...(phone ? [] : [['', '#475569', 32]])].map(([h, c, w], i) => <th key={i} className={`lp-nopill ${th} ${h === 'Difference' ? 'text-right' : ''}`} style={{ background: c, color: '#fff', width: w, ...(stay && !i ? { position: 'sticky', left: 0, zIndex: 2 } : {}) }} title={h}><span className="block truncate" style={{ maxWidth: 260 }}>{h}</span></th>)}</tr></thead>
          <tbody key={it.i}>
            <tr>{label('Make / grade / remark')}{cols.map((o) => <td key={o.o} className={td} style={bg(o)}><Box value={cell(o).sp} onSet={(t) => put(o, it.i, 'sp', t)} maxLength={200} className={`${inp} font-bold`} data-c={`-1|${o.o}`} data-first={o.o === a.o ? 'o' : o.o === b.o ? 'c' : undefined} aria-label={`${nm(o)}: make, grade, remark`} data-testid={`ccc-spec-sp-${o.s}`} /></td>)}{last}</tr>
            {[...rows, ...draft].map((r, i) => { const dr = !r.n; const R = cols.map((o) => cell(o).r?.[r.k] || ''); const x = two ? specRow({ s: r.s, o: R[0], c: R[1] }) : null; return (
              <tr key={r.k} data-testid="ccc-spec-row">
                <td className={td} style={stay}><Box value={r.n || ''} onSet={(t) => (dr ? name(r, t.slice(0, 40)) : t && par(r, 'n', t))} maxLength={40} className={`${inp} font-semibold`} placeholder="what is compared" aria-label="Parameter" autoFocus={dr} data-c={`${i}|n`} />{phone && (r.u || r.s) && <span className="block truncate px-1 text-fs-11 text-slate-500">{[r.u, r.s].filter(Boolean).join(' · ')}</span>}</td>
                {!phone && <><td className={td}><Box value={r.u || ''} disabled={dr} onSet={(t) => par(r, 'u', t)} list="ccc-units" maxLength={12} className={inp} aria-label={`Unit of ${r.n}`} data-c={`${i}|u`} /></td>
                <td className={td}><Box value={r.s || ''} disabled={dr} onSet={(t) => par(r, 's', t)} maxLength={40} className={`${inp} font-mono`} placeholder={i ? '' : 'e.g. 180 ± 5'} aria-label={`Spec of ${r.n}`} data-c={`${i}|s`} /></td></>}
                {cols.map((o, j) => <td key={o.o} className={td} style={bg(o)}><span className="flex items-center"><Box value={R[j]} disabled={dr} onSet={(t) => read(o, r, t)} maxLength={60} className={`${inp} font-mono font-bold`} aria-label={`${nm(o)}: ${r.n}`} data-c={`${i}|${o.o}`} data-testid={`ccc-rd-${o.s}-${i}`} /><Chip v={inSpec(r.s, R[j])} /></span></td>)}
                {dif && <td className={`${td} whitespace-nowrap px-2 text-right font-mono font-bold`} style={{ color: x.d == null && !(R[0] && R[1]) ? '#94A3B8' : NAVY }}>{x.d != null ? `${x.d > 0 ? '+' : x.d < 0 ? '−' : ''}${nf(Math.abs(x.d))}${x.pct != null ? ` (${pct(x.pct)})` : ''}` : R[0] && R[1] ? (R[0].toLowerCase() === R[1].toLowerCase() ? 'same' : 'different') : '—'}</td>}
                {!phone && <td className={td}><button type="button" onClick={() => (dr ? setDraft((z) => z.filter((y) => y.k !== r.k)) : cut(r))} disabled={!dr && rows.length < 2} aria-label={`Remove ${r.n || 'the new parameter'}`} className="text-slate-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={15} /></button></td>}
              </tr>); })}
            <tr><td colSpan={phone ? 1 + cols.length : 3 + cols.length + (dif ? 2 : 1)} className="px-2 py-1.5 text-fs-12 font-bold" style={{ background: '#E8EEF7', color: NAVY }}>Cost</td></tr>
            <tr>{label('Quantity')}{cols.map((o) => <td key={o.o} className={td} style={bg(o)}><Box num value={cell(o).q} onSet={(t) => put(o, it.i, 'q', t)} placeholder="1" className={`${inp} text-right font-mono`} aria-label={`${nm(o)}: quantity`} data-c={`q|${o.o}`} data-testid={`ccc-spec-q-${o.s}`} /></td>)}{last}</tr>
            <tr>{label('Price')}{cols.map((o) => <td key={o.o} className={td} style={bg(o)}><span className="flex items-center gap-1"><select value={cell(o).c || 'INR'} onChange={(e) => put(o, it.i, 'c', e.target.value)} className="h-8 shrink-0 rounded-md border border-slate-300 bg-white px-1 text-fs-13 font-bold" aria-label={`${nm(o)}: currency`}>{Object.entries(SIGN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><Box num value={cell(o).p} onSet={(t) => put(o, it.i, 'p', t)} placeholder="price" className={`${inp} text-right font-mono font-bold`} aria-label={`${nm(o)}: price`} data-c={`p|${o.o}`} data-testid={`ccc-spec-p-${o.s}`} /></span></td>)}{last}</tr>
            <tr>{label('Duty / freight %')}{cols.map((o) => <td key={o.o} className={td} style={bg(o)}><Box num value={cell(o).x} onSet={(t) => put(o, it.i, 'x', t)} placeholder="0" className={`${inp} text-right font-mono`} aria-label={`${nm(o)}: duty and freight %`} data-c={`x|${o.o}`} /></td>)}{last}</tr>
            <tr>{label('Cost ₹')}{cols.map((o, j) => <td key={o.o} className="px-2 py-1.5 text-right font-mono text-fs-15 font-extrabold" style={{ ...bg(o), color: V[j] == null ? '#94A3B8' : col(o) }} data-testid={`ccc-spec-cost-${o.s}`}>{V[j] == null ? '—' : rs(V[j])}</td>)}{phone ? null : dif ? <td colSpan={2} className="whitespace-nowrap px-2 py-1.5 text-right font-mono font-extrabold" style={{ color: tone(d) }}>{d == null ? '—' : `${signed(d)}${V[1] > 0 ? ` (${pct(d / V[1])})` : ''}`}</td> : <td />}</tr>
          </tbody></table></div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { if (!kept) op(first()); setDraft((z) => [...z, { k: newId('k'), n: '' }]); }} disabled={rows.length + draft.length >= 40} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700 disabled:opacity-50" data-testid="ccc-spec-add"><Plus size={14} /> Parameter</button>
          {kept && <button type="button" onClick={usual} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><RotateCcw size={14} /> Usual parameters</button>}
          <span className="text-fs-12 text-slate-500">Spec: 180 ± 5, 1.9 - 2.1, min 40, max 5. Everything is saved when a box is left{phone ? '' : '; Enter goes down'}.</span>
          <button type="button" onClick={onClose} className="ml-auto inline-flex h-9 items-center rounded-md px-4 text-fs-13 font-bold text-white" style={{ background: NAVY }} data-testid="ccc-spec-done">Done</button>
        </div>
      </div>
    </Popup>);
}
