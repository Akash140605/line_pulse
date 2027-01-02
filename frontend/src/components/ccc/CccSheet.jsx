import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Download, Boxes, ArrowRight } from 'lucide-react';
import { ConfirmPopup } from '../Popup';
import { SIGN, VAR, optName, pairOf, varOf, cellVar, opsOf, gridIn, COLS, rs, money, signed, pct, sayOf, native } from '../../utils/ccc';

/**
 * CCC → half and half (02-01-2027, plant: "aadhi screen me Dixon ka, aadhi me competitor ka, upar model selection, alag alag spec daal kar
 * multiple comparison"): one option of ours beside one of the competitor's, item by item — spec, quantity, price in ₹ / $ / ¥, duty — with the
 * cost in ₹ at the rate of the comparison. Every box is saved when it is left; what the change did to the cost is kept (Variance history).
 */
export const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
export const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
export const tone = (d, e = 0.005) => (d == null || Math.abs(d) < e ? '#64748B' : d > 0 ? RED : GREEN);   // costlier red, cheaper green
const inp = 'h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold';
const SUBS = { o: 'Dixon', c: 'Competitor' };

/** a box: typed freely, taken on Enter or when it is left; Esc puts the old value back */
export function Box({ value, onSet, className = '', num = false, ...rest }) {
  const [t, setT] = useState(null); const skip = useRef(false); const shown = t ?? (value == null ? '' : String(value));
  const done = () => { if (skip.current) { skip.current = false; setT(null); return; } if (t != null && t.trim() !== (value == null ? '' : String(value))) onSet(t.trim()); setT(null); };
  return <input value={shown} title={num || !shown ? undefined : shown} inputMode={num ? 'decimal' : undefined} autoComplete="off" onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Escape') { skip.current = true; e.currentTarget.blur(); } }} className={className} {...rest} />;
}

/** one half of the head: the options of the side, the model of the one that is open, its cost */
function Half({ side, sheet, opt, setOpt, op, T, models, newId, goLog, v }) {
  const col = side === 'o' ? NAVY : COMP, list = sheet.opts.filter((o) => o.s === side), fx = sheet.fx; const [ask, setAsk] = useState(null);
  const sum = side === 'o' ? T.o : T.c, filled = side === 'o' ? T.on : T.cn;
  const add = () => { const id = newId(side); op({ t: 'optadd', s: side, o: id, from: opt.o, set: { n: `Option ${list.length + 1}` } }); setOpt(id); };
  const set = (x) => op({ t: 'optset', o: opt.o, set: { ...x, ...((x.m || x.b) && /^Option \d+$/.test(opt.n || '') && (x.m ?? opt.m) + (x.b ?? opt.b) !== opt.m + opt.b ? { n: '' } : {}) } });   // another model has its own name: "Option 2" is not needed any more
  const custs = useMemo(() => [...new Set(models.map((m) => m.company).filter(Boolean))].sort(), [models]);
  const mine = useMemo(() => models.filter((m) => !opt.b || m.company === opt.b || !custs.includes(opt.b)), [models, opt.b, custs]);
  const pick = (t) => { const m = mine.find((x) => x.model.toLowerCase() === t.toLowerCase()) || models.find((x) => x.model.toLowerCase() === t.toLowerCase()); set(m ? { b: m.company || opt.b, m: m.model, mid: m.id } : { m: t, mid: '' }); };
  const M = models.find((m) => m.id === opt.mid); const about = M ? [M.capacity, M.type, M.segment].filter(Boolean).join(' · ') : '';
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" style={{ borderTop: `4px solid ${col}` }} data-testid={`ccc-half-${side}`}>
      <ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="mr-1 text-fs-16" style={{ color: col }}>{SUBS[side]}</b>
        {list.map((o) => <button key={o.o} type="button" aria-pressed={o.o === opt.o} onClick={() => setOpt(o.o)} className="lp-nopill h-8 truncate rounded-md border px-2.5 text-fs-12 font-bold" style={{ maxWidth: 210, ...(o.o === opt.o ? { background: col, borderColor: col, color: '#fff' } : { background: '#fff', borderColor: '#CBD5E1', color: '#334155' }) }} title={optName(o, sheet.opts)} data-testid={`ccc-opt-${side}`}>{o.n || optName(o, sheet.opts)}</button>)}
        <button type="button" onClick={add} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-fs-12 font-bold" style={{ borderColor: col, color: col, background: '#fff' }} title="A new option, begun as a copy of this one — change only the spec or price that is different" data-testid={`ccc-optadd-${side}`}><Plus size={13} /> Option</button>
        {list.length > 1 && <button type="button" onClick={() => setAsk({ title: `Remove "${optName(opt, sheet.opts)}"?`, text: 'Its specs and prices go out of this comparison. The other options stay.', ok: 'Yes, remove', tone: 'red', onOk: () => { setOpt(list.find((o) => o.o !== opt.o).o); op({ t: 'optdel', o: opt.o }); } })} className="ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove option ${optName(opt, sheet.opts)}`} title="Remove this option" data-testid={`ccc-optdel-${side}`}><Trash2 size={16} /></button>}
      </div>
      <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1.2fr)' }}>
        <label className="text-fs-11 font-bold text-slate-500">{side === 'o' ? 'Customer' : 'Brand'}
          {side === 'o' ? <select value={opt.b} onChange={(e) => set({ b: e.target.value })} className={inp} style={{ color: col }} data-testid="ccc-cust"><option value="">All customers</option>{opt.b && !custs.includes(opt.b) && <option value={opt.b}>{opt.b}</option>}{custs.map((c) => <option key={c} value={c}>{c}</option>)}</select>
            : <Box key={opt.o} value={opt.b} onSet={(t) => set({ b: t })} maxLength={40} className={inp} style={{ color: col }} placeholder="Midea, LG, Samsung …" data-testid="ccc-brand" />}</label>
        <label className="text-fs-11 font-bold text-slate-500">Model
          <Box key={opt.o + opt.b} value={opt.m} onSet={side === 'o' ? pick : (t) => set({ m: t })} maxLength={60} className={inp} style={{ color: col }} placeholder={side === 'o' ? 'Type to choose a model' : 'Model'} list={side === 'o' ? 'ccc-models' : undefined} data-testid={`ccc-model-${side}`} />
          {side === 'o' && <datalist id="ccc-models">{mine.slice(0, 1500).map((m) => <option key={m.id} value={m.model}>{m.company}</option>)}</datalist>}</label>
        <label className="text-fs-11 font-bold text-slate-500">What is different
          <Box key={opt.o} value={opt.n} onSet={(t) => set({ n: t })} maxLength={60} className={inp} placeholder="e.g. copper motor, China import" data-testid={`ccc-optname-${side}`} /></label>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <b className="font-mono text-fs-22" style={{ color: filled ? col : '#94A3B8' }} data-testid={`ccc-tot-${side}`}>{filled ? rs(sum, 0) : '—'}</b>
        {filled > 0 && <span className="font-mono text-fs-13 font-bold text-slate-600">{fx.USD > 0 ? money(sum / fx.USD, 'USD') : ''} · {fx.CNY > 0 ? money(sum / fx.CNY, 'CNY') : ''}</span>}
        <span className="text-fs-12 text-slate-500">{filled} of {T.of} items priced{about ? ` · ${about}` : ''}</span>
        {v.n > 0 && <button type="button" onClick={() => goLog(opt.o)} className="ml-auto whitespace-nowrap text-fs-12 font-bold underline" style={{ color: tone(v.sum) }} title={Object.entries(VAR).filter(([k]) => Math.abs(v[k]) >= 0.005).map(([k, l]) => `${l}: ${signed(v[k])}`).join('\n')} data-testid={`ccc-var-${side}`}>Variance {signed(v.sum)}</button>}
      </div>
    </section>);
}

export default function CccSheet({ sheet, op, aId, bId, setA, setB, models, newId, openCcm, excel, goLog, flash }) {
  const a = sheet.opts.find((o) => o.o === aId) || sheet.opts.find((o) => o.s === 'o'), b = sheet.opts.find((o) => o.o === bId) || sheet.opts.find((o) => o.s === 'c'); const fx = sheet.fx;
  const P = useMemo(() => pairOf(sheet, a, b), [sheet, a, b]); const { T } = P; const cv = useMemo(() => cellVar(sheet.log), [sheet.log]);
  const [g, setG] = useState(''); const [side, setSide] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 760 ? 'o' : 'both')); const so = side !== 'c', sc = side !== 'o', sd = side === 'both';
  const [ask, setAsk] = useState(null); const [add, setAdd] = useState(''); const body = useRef(null); const last = (sheet.log || []).find((e) => e.d != null && e.v);
  const groups = [...new Set(sheet.items.map((x) => x.g || ''))]; useEffect(() => { if (g && !groups.includes(g)) setG(''); }, [g, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = g ? P.rows.filter((r) => (r.g || '') === g) : P.rows; const A = optName(a, sheet.opts), B = optName(b, sheet.opts);
  const put = (o, i, f, text) => { const L = opsOf(o.o, i, f, text); if (!L.length) { flash({ ok: false, text: `"${text}" is not a ${f === 'p' ? 'price' : 'number'} — nothing changed.` }); return; } op(L); };
  // Enter / ↓ ↑ go along the column; cells copied in Excel fill down and to the right from the box they are pasted on
  const onKey = (e) => { const k = e.target?.dataset?.col; const d = e.key === 'Enter' || (e.key === 'ArrowDown' && e.target.tagName !== 'SELECT') ? 1 : e.key === 'ArrowUp' && e.target.tagName !== 'SELECT' ? -1 : 0; if (!k || !d) return; e.preventDefault(); const L = [...body.current.querySelectorAll(`[data-col="${k}"]`)]; const n = L[L.indexOf(e.target) + d]; if (n) { n.focus(); n.select?.(); n.scrollIntoView({ block: 'nearest' }); } else e.target.blur(); };
  const onPaste = (e) => {
    const k = e.target?.dataset?.col, G = k && gridIn(e.clipboardData?.getData('text')); if (!G) return; e.preventDefault();
    const [s, f] = [k[0], k.slice(1)], o = s === 'o' ? a : b, from = rows.findIndex((r) => r.i === e.target.dataset.i), c0 = COLS.indexOf(f); if (from < 0 || c0 < 0) return;
    const L = []; let n = 0, miss = 0;
    G.forEach((r, y) => r.slice(0, COLS.length - c0).forEach((t, x) => { const it = rows[from + y]; if (t === '') return; const z = it ? opsOf(o.o, it.i, COLS[c0 + x], t) : []; if (z.length) { L.push(...z); n += 1; } else miss += 1; }));
    e.target.blur(); if (L.length) op(L); flash({ ok: !miss, text: `${n} value${n === 1 ? '' : 's'} pasted${miss ? `, ${miss} left out (not a number, or past the last item)` : ''}.` });
  };
  const addItems = (text) => {
    const G = gridIn(text) || [[String(text).trim()]]; const L = G.filter((r) => r[0]).slice(0, 400).map((r) => { const c = {}; [['sp', 1], ['q', 2], ['p', 3], ['c', 4], ['x', 5]].forEach(([f, k]) => { if (r[k]) for (const z of opsOf('', '', f, r[k])) { c[z.f] = z.v; if (z.c) c.c = z.c; } }); if (c.c === 'INR') delete c.c; if (!c.p && c.p !== 0) delete c.p; return { i: newId('i'), n: r[0].slice(0, 100), ...(g ? { g } : {}), o: c }; });
    if (L.length) op({ t: 'items', o: a.o, items: L }); setAdd(''); if (L.length > 1) flash({ ok: true, text: `${L.length} items added.` });
  };
  const th = 'whitespace-nowrap border px-1.5 py-1.5 text-fs-12 font-bold'; const hs = (bg) => ({ background: bg, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }); const td = 'border-b border-slate-100 px-0.5 py-0.5';
  const W = [sd ? 14.4 : 22, ...(so ? (sd ? [11.3, 3.7, 5.8, 3.8, 4.5, 6.5] : [27, 8, 13, 9, 8, 11]) : []), ...(sc ? (sd ? [12.5, 3.7, 5.8, 3.8, 4.5, 6.5] : [27, 8, 13, 9, 8, 11]) : []), ...(sd ? [6.2, 4.8] : []), 2.2];
  const sideCells = (s, o, r, c, v) => { const bg = { background: s === 'o' ? '#F8FAFF' : '#FFF8F3' }, D = (f) => ({ 'data-col': s + f, 'data-i': r.i }), who = SUBS[s], m = cv[`${o.o}|${r.i}`]; const rate = c.c && c.c !== 'INR' ? fx[c.c] : 1; return (<>
    <td className={td} style={bg}><Box value={c.sp} onSet={(t) => put(o, r.i, 'sp', t)} maxLength={200} placeholder="+ spec" aria-label={`${who} spec of ${r.n}`} {...D('sp')} /></td>
    <td className={td} style={bg}><Box num value={c.q} onSet={(t) => put(o, r.i, 'q', t)} placeholder="1" className="text-right font-mono" aria-label={`${who} quantity of ${r.n}`} {...D('q')} /></td>
    <td className={td} style={bg}><Box num value={c.p} onSet={(t) => put(o, r.i, 'p', t)} placeholder="price" className="text-right font-mono font-bold" aria-label={`${who} price of ${r.n}`} {...D('p')} /></td>
    <td className={td} style={bg}><select value={c.c || 'INR'} onChange={(e) => put(o, r.i, 'c', e.target.value)} className="font-bold" style={{ color: c.c ? '#6D28D9' : '#334155' }} title="₹ rupee, $ US dollar, ¥ China yuan" aria-label={`${who} currency of ${r.n}`} {...D('c')}>{Object.entries(SIGN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
    <td className={td} style={bg}><Box num value={c.x} onSet={(t) => put(o, r.i, 'x', t)} placeholder="0" className="text-right font-mono" aria-label={`${who} duty and freight % of ${r.n}`} {...D('x')} /></td>
    <td className={`${td} whitespace-nowrap px-1.5 text-right font-mono`} style={bg} title={v == null ? 'No price yet' : `${c.q ?? 1} × ${money(c.p, c.c || 'INR', 2)}${c.c ? ` × ₹ ${Number(rate).toFixed(2)}` : ''}${c.x ? ` + ${c.x}%` : ''} = ${rs(v, 2)}${c.c ? ` (${money(native(c), c.c)})` : ''}`}><b style={{ color: v == null ? '#CBD5E1' : s === 'o' ? NAVY : COMP }}>{v == null ? '—' : rs(v)}</b>{m != null && Math.abs(m) >= 0.005 && <span className="block" style={{ fontSize: 10, lineHeight: '11px', color: tone(m) }} data-testid="ccc-cellvar">{signed(m)}</span>}</td></>); };
  return (
    <div className="flex flex-col gap-3" data-testid="ccc-sheet"><ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 430px), 1fr))' }}>
        <Half side="o" sheet={sheet} opt={a} setOpt={setA} op={op} T={T} models={models} newId={newId} goLog={goLog} v={varOf(sheet.log, { o: a.o })} />
        <Half side="c" sheet={sheet} opt={b} setOpt={setB} op={op} T={T} models={models} newId={newId} goLog={goLog} v={varOf(sheet.log, { o: b.o })} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2" style={T.d == null ? { background: '#F8FAFC', borderColor: '#E2E8F0' } : { background: T.d > 0 ? '#FEF2F2' : '#F0FDF4', borderColor: T.d > 0 ? '#FCA5A5' : '#86EFAC' }} data-testid="ccc-diff">
        {T.d == null ? <b className="text-fs-14 text-slate-600">Write the price of the same item on both sides to see the difference.</b>
          : <><b className="lp-nopill text-fs-16" style={{ color: tone(T.d) }}>{Math.abs(T.d) < 0.5 ? `${A} and ${B} cost the same` : `${A} is ${rs(Math.abs(T.d), 0)} (${Math.abs((T.pct || 0) * 100).toFixed(1)}%) ${T.d > 0 ? 'costlier' : 'cheaper'} than ${B}`}</b><span className="text-fs-12 text-slate-600">{T.n === T.of ? `all ${T.of} items` : `on the ${T.n} items priced on both sides, of ${T.of}`}</span></>}
        {last && <button type="button" onClick={() => goLog('')} className="ml-auto inline-flex max-w-full items-center gap-1 truncate text-fs-12 text-slate-600 underline" data-testid="ccc-last">{(() => { const s = sayOf(last); return <span className="truncate">Last change: {last.on} · {s.what} · {s.f} {s.a} → {s.b} <b style={{ color: last.v === 'fill' ? '#64748B' : tone(last.d) }}>{signed(last.d)}</b></span>; })()}<ArrowRight size={12} className="shrink-0" /></button>}
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Which side to show">{[['both', 'Half & half'], ['o', 'Dixon'], ['c', 'Competitor']].map(([k, l]) => <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} data-testid={`ccc-side-${k}`} className="h-9 px-3 text-fs-12 font-bold" style={side === k ? { background: k === 'c' ? COMP : NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}</span>
          {groups.length > 1 && <select value={g} onChange={(e) => setG(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold" aria-label="Group" data-testid="ccc-group"><option value="">All groups ({sheet.items.length})</option>{groups.map((x) => <option key={x || '-'} value={x}>{x || 'No group'} ({sheet.items.filter((i) => (i.g || '') === x).length})</option>)}</select>}
          <span className="ml-auto flex flex-wrap gap-1.5">
            {openCcm && <button type="button" onClick={openCcm} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccc-ccm"><Boxes size={14} /> Parts from CCM</button>}
            <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccc-xl"><Download size={14} /> Excel</button></span>
        </div>
        <style>{'.cccx input,.cccx select{height:30px;width:100%;min-width:0;padding:0 5px;font-size:12px;border:1px solid #E2E8F0;border-radius:4px;background:#fff}.cccx select{padding:0 1px}.cccx [data-col]:focus{outline:2px solid #2E75B6;outline-offset:-1px}.cccx tbody tr:hover td{background:#F1F5F9!important}.cccx .ccc-name{border-color:transparent;background:transparent;font-weight:700}.cccx .ccc-name:hover{border-color:#CBD5E1}.cccx input::placeholder{color:#CBD5E1}'}</style>
        <div className="overflow-auto" style={{ maxHeight: '70vh' }}><table className="cccx w-full border-collapse text-fs-13" style={{ minWidth: sd ? 1130 : 640, tableLayout: 'fixed' }} aria-label={`${A} beside ${B}, item by item`}>
          <colgroup>{W.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>{so ? <th colSpan={7} className={`lp-nopill ${th} truncate`} style={hs(NAVY)}>{A}</th> : <th className={th} style={hs('#475569')} />}{sc && <th colSpan={6 + (sd ? 2 : 0) + 1} className={`lp-nopill ${th} truncate`} style={hs(COMP)}>{B}</th>}{!sc && <th className={th} style={hs(NAVY)} />}</tr>
            <tr>{[['Item', so ? '#2F5597' : '#64748B'], ...(so ? [['Spec', '#2F5597'], ['Qty', '#2F5597', 1], ['Price', '#2F5597', 1], ['Cur.', '#2F5597'], ['Duty %', '#2F5597', 1], ['Cost ₹', '#2F5597', 1]] : []), ...(sc ? [['Spec', '#9A3412'], ['Qty', '#9A3412', 1], ['Price', '#9A3412', 1], ['Cur.', '#9A3412'], ['Duty %', '#9A3412', 1], ['Cost ₹', '#9A3412', 1]] : []), ...(sd ? [['Dixon −/+', '#64748B', 1], ['%', '#64748B', 1]] : []), ['', '#64748B']].map(([h, bg, r], i) => <th key={i} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={hs(bg)} title={h === 'Duty %' ? 'Duty, freight and other % on the price' : h === 'Dixon −/+' ? 'Dixon minus competitor, ₹' : undefined}>{h}</th>)}</tr>
          </thead>
          <tbody ref={body} onKeyDown={onKey} onPaste={onPaste}>{rows.map((r) => (
            <tr key={r.i} data-testid="ccc-row">
              <td className={td}><Box value={r.n} onSet={(t) => (t ? op({ t: 'item', i: r.i, n: t }) : flash({ ok: false, text: 'An item needs a name.' }))} maxLength={100} className="ccc-name lp-nopill" aria-label="Item" />{r.g && !g && <span className="block truncate px-1.5 text-slate-400" style={{ fontSize: 10, lineHeight: '11px' }}>{r.g}</span>}</td>
              {so && sideCells('o', a, r, r.x, r.ov)}{sc && sideCells('c', b, r, r.y, r.cv)}
              {sd && <><td className={`${td} whitespace-nowrap px-1.5 text-right font-mono font-bold`} style={{ color: tone(r.d) }}>{signed(r.d)}</td><td className={`${td} whitespace-nowrap px-1.5 text-right font-mono font-bold`} style={{ color: tone(r.d) }}>{pct(r.pct)}</td></>}
              <td className={`${td} text-center`}><button type="button" onClick={() => { const used = sheet.opts.filter((o) => o.cells[r.i]).length; const go = () => op({ t: 'itemdel', i: r.i }); if (used) setAsk({ title: `Remove "${r.n}"?`, text: `It goes out of all ${sheet.opts.length} options of this comparison, with its specs and prices.`, ok: 'Yes, remove', tone: 'red', onOk: go }); else go(); }} className="text-slate-400 hover:text-red-600" aria-label={`Remove ${r.n}`}><Trash2 size={15} /></button></td>
            </tr>))}
            <tr><td colSpan={W.length} className="px-0.5 py-1"><form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (add.trim()) addItems(add); }}><input value={add} onChange={(e) => setAdd(e.target.value)} onPaste={(e) => { const t = e.clipboardData?.getData('text'); if (gridIn(t)) { e.preventDefault(); e.stopPropagation(); addItems(t); } }} maxLength={100} placeholder="+ Add an item (or paste rows from Excel: item, spec, qty, price, currency, duty %)" aria-label="New item" style={{ borderStyle: 'dashed', borderColor: '#94A3B8' }} data-testid="ccc-add" /><button type="submit" className={`${btn} h-8 border-slate-300 bg-white`} style={{ color: NAVY }}><Plus size={14} /> Add</button></form></td></tr>
          </tbody>
          <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 2 }} data-testid="ccc-foot"><tr>
            <td className="truncate px-2 py-2 text-fs-13 font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}>Total</td>
            {so && <td colSpan={6} className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}>{T.on ? rs(T.o, 0) : '—'}</td>}{sc && <td colSpan={6} className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#FBEDE4', color: COMP }}>{T.cn ? rs(T.c, 0) : '—'}</td>}
            {sd && <><td className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: tone(T.d) }}>{T.d == null ? '—' : signed(T.d, 0)}</td><td className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: tone(T.d) }}>{pct(T.pct)}</td></>}<td style={{ background: '#E8EEF7' }} />
          </tr></tfoot>
        </table></div>
        <p className="mt-2 text-fs-12 text-slate-600">A price can be typed with its currency: <b>$4.2</b>, <b>¥30</b> or <b>₹120</b>. Enter or ↓ goes to the next item; cells copied in Excel fill down from the box they are pasted on. The small figure under a cost is how much it moved since it was first filled. <b style={{ color: RED }}>Red</b> = Dixon costlier, <b style={{ color: GREEN }}>green</b> = Dixon cheaper.</p>
      </section>
    </div>);
}
