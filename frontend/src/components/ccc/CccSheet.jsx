import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Download, Boxes } from 'lucide-react';
import { ConfirmPopup } from '../Popup';
import { SIGN, VAR, optName, chipName, nextOption, nItems, pairOf, varOf, cellVar, opsOf, gridIn, COLS, rs, money, signed, pct, native, specOf, readOf, catsOf, itemsIn } from '../../utils/ccc';

/**
 * CCC → half and half (02-01-2027, plant: "aadhi screen me Dixon ka, aadhi me competitor ka, upar model selection, alag alag spec daal kar
 * multiple comparison"): one option of ours beside one of the competitor's, item by item — spec, quantity, price in ₹ / $ / ¥, duty — with the
 * cost in ₹ at the rate of the comparison. Every box is saved when it is left; what the change did to the cost is kept (Variance history).
 */
export const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
export const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
export const tone = (d, e = 0.005) => (d == null || Math.abs(d) < e ? '#64748B' : d > 0 ? RED : GREEN);   // costlier red, cheaper green
const inp = 'h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-fs-13 font-bold';
const SUBS = { o: 'Dixon', c: 'Competitor' };

/** a box: typed freely, taken on Enter or when it is left; Esc puts the old value back */
export function Box({ value, onSet, className = '', num = false, ...rest }) {
  const [t, setT] = useState(null); const skip = useRef(false); const shown = t ?? (value == null ? '' : String(value));
  const done = () => { if (skip.current) { skip.current = false; setT(null); return; } if (t != null && t.trim() !== (value == null ? '' : String(value))) onSet(t.trim()); setT(null); };
  return <input value={shown} title={num || !shown ? undefined : shown} inputMode={num ? 'decimal' : undefined} autoComplete="off" onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Escape') { skip.current = true; e.currentTarget.blur(); } }} className={className} {...rest} />;
}

/** the category of an item: the usual ones, those of this comparison, or a new one that is typed */
export function CatPick({ value, cats, onSet, empty = '+ category', className = '', ...rest }) {
  const [own, setOwn] = useState(false); const v = value || '';
  if (own) return <span className="block" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }} onBlur={() => setTimeout(() => setOwn(false), 0)}><Box value="" autoFocus onSet={(t) => { if (t) onSet(t.slice(0, 40)); }} maxLength={40} placeholder="new category" className={className} aria-label="New category" data-testid="ccc-cat-own" /></span>;
  return <select value={v} onChange={(e) => (e.target.value === '\u0001' ? setOwn(true) : onSet(e.target.value))} className={className} style={{ color: v ? '#475569' : '#94A3B8' }} title={v || 'Choose the category of this item'} {...rest}><option value="">{empty}</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}{v && !cats.includes(v) && <option value={v}>{v}</option>}<option value={'\u0001'}>+ New category …</option></select>;
}

/** one half of the head: the options of the side, the model of the one that is open, its cost */
function Half({ side, sheet, opt, setOpt, op, T, models, newId }) {
  const col = side === 'o' ? NAVY : COMP, list = sheet.opts.filter((o) => o.s === side), fx = sheet.fx; const [ask, setAsk] = useState(null);
  const sum = side === 'o' ? T.o : T.c, filled = side === 'o' ? T.on : T.cn;
  const add = () => { const id = newId(side); op({ t: 'optadd', s: side, o: id, from: opt.o, set: { n: nextOption(list) } }); setOpt(id); };
  const set = (x) => op({ t: 'optset', o: opt.o, set: { ...x, ...((x.m || x.b) && /^Option \d+$/.test(opt.n || '') && (x.m ?? opt.m) + (x.b ?? opt.b) !== opt.m + opt.b ? { n: '' } : {}) } });   // another model has its own name: "Option 2" is not needed any more
  const custs = useMemo(() => [...new Set(models.map((m) => m.company).filter(Boolean))].sort(), [models]);
  const mine = useMemo(() => models.filter((m) => !opt.b || m.company === opt.b || !custs.includes(opt.b)), [models, opt.b, custs]);
  const pick = (t) => { const m = mine.find((x) => x.model.toLowerCase() === t.toLowerCase()) || models.find((x) => x.model.toLowerCase() === t.toLowerCase()); set(m ? { b: m.company || opt.b, m: m.model, mid: m.id } : { m: t, mid: '' }); };
  const M = models.find((m) => m.id === opt.mid); const about = M ? [M.capacity, M.type, M.segment].filter(Boolean).join(' · ') : '';
  return (
    <section className="flex min-w-0 flex-col justify-between" style={{ height: '100%' }} data-testid={`ccc-half-${side}`}>
      <ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <div className="flex items-start gap-3"><div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <b className="mr-1 text-fs-15" style={{ color: col }}>{SUBS[side]}</b>
        {list.length > 1 && list.map((o) => <button key={o.o} type="button" aria-pressed={o.o === opt.o} onClick={() => setOpt(o.o)} className="lp-nopill h-7 truncate rounded-full px-2.5 text-fs-12 font-bold" style={{ maxWidth: 160, ...(o.o === opt.o ? { background: col, color: '#fff' } : { background: '#F1F5F9', color: '#475569' }) }} title={optName(o, sheet.opts)} data-testid={`ccc-opt-${side}`}>{chipName(o, sheet.opts)}</button>)}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <button type="button" onClick={add} className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-2 text-fs-12 font-bold hover:bg-slate-100" style={{ color: col }} title="A new option, begun as a copy of this one — change only the spec or price that is different" data-testid={`ccc-optadd-${side}`}><Plus size={13} /> Option</button>
        {list.length > 1 && <button type="button" onClick={() => setAsk({ title: `Remove "${optName(opt, sheet.opts)}"?`, text: 'Its specs and prices go out of this comparison. The other options stay.', ok: 'Yes, remove', tone: 'red', onOk: () => { setOpt(list.find((o) => o.o !== opt.o).o); op({ t: 'optdel', o: opt.o }); } })} className="text-slate-300 hover:text-red-600" aria-label={`Remove option ${optName(opt, sheet.opts)}`} title={`Remove the option "${opt.n || optName(opt, sheet.opts)}"`} data-testid={`ccc-optdel-${side}`}><Trash2 size={14} /></button>}</span>
        </div><span className="shrink-0 text-right"><b className="block font-mono text-fs-20" style={{ color: filled ? col : '#94A3B8', lineHeight: '28px' }} title={about || undefined} data-testid={`ccc-tot-${side}`}>{filled ? rs(sum, 0) : '—'}</b>{filled > 0 && <span className="block font-mono text-fs-11 text-slate-500">{fx.USD > 0 ? money(sum / fx.USD, 'USD') : ''} · {fx.CNY > 0 ? money(sum / fx.CNY, 'CNY') : ''}</span>}</span>
      </div>
      <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1.4fr)' }}>
        {side === 'o' ? <select value={opt.b} onChange={(e) => set({ b: e.target.value })} className={inp} style={{ color: opt.b ? col : '#94A3B8' }} aria-label="Customer" title="Customer" data-testid="ccc-cust"><option value="">Customer</option>{opt.b && !custs.includes(opt.b) && <option value={opt.b}>{opt.b}</option>}{custs.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          : <Box key={`b|${opt.o}`} value={opt.b} onSet={(t) => set({ b: t })} maxLength={40} className={inp} style={{ color: col }} placeholder="Brand" aria-label="Brand" data-testid="ccc-brand" />}
        <Box key={`m|${opt.o}|${opt.b}`} value={opt.m} onSet={side === 'o' ? pick : (t) => set({ m: t })} maxLength={60} className={inp} style={{ color: col }} placeholder={side === 'o' ? 'Type to choose a model' : 'Model'} aria-label="Model" list={side === 'o' ? 'ccc-models' : undefined} data-testid={`ccc-model-${side}`} />
        {side === 'o' && <datalist id="ccc-models">{mine.slice(0, 1500).map((m) => <option key={m.id} value={m.model}>{m.company}</option>)}</datalist>}
        <Box key={`n|${opt.o}`} value={opt.n} onSet={(t) => set({ n: t })} maxLength={60} className={inp} placeholder="What is different" aria-label="What is different in this option" data-testid={`ccc-optname-${side}`} />
      </div>
    </section>);
}

export default function CccSheet({ sheet, op, put, openSpec, aId, bId, setA, setB, models, newId, openCcm, excel, goLog, flash }) {
  const a = sheet.opts.find((o) => o.o === aId) || sheet.opts.find((o) => o.s === 'o'), b = sheet.opts.find((o) => o.o === bId) || sheet.opts.find((o) => o.s === 'c'); const fx = sheet.fx;
  const P = useMemo(() => pairOf(sheet, a, b), [sheet, a, b]); const { T } = P; const cv = useMemo(() => cellVar(sheet.log), [sheet.log]);
  const [g, setG] = useState(''); const [side, setSide] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 760 ? 'o' : 'both')); const so = side !== 'c', sc = side !== 'o', sd = side === 'both';
  const [ask, setAsk] = useState(null); const [add, setAdd] = useState(''); const [addG, setAddG] = useState(''); const cats = useMemo(() => catsOf(sheet), [sheet]); const body = useRef(null), wrap = useRef(null); const va = varOf(sheet.log, { o: a.o }), vb = varOf(sheet.log, { o: b.o }); const narrow = typeof window !== 'undefined' && window.innerWidth < 1000;
  const groups = [...new Set(sheet.items.map((x) => x.g || ''))]; useEffect(() => { if (g && !groups.includes(g)) setG(''); }, [g, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // 02-01-2027 (plant: "yeh bilkul clean dikhe"): the items stand under the heading of their category, with its sum
  const rows = g ? P.rows.filter((r) => (r.g || '') === g) : groups.length > 1 ? groups.flatMap((x) => P.rows.filter((r) => (r.g || '') === x)) : P.rows; const heads = !g && groups.some(Boolean);
  const sumG = (x) => { const L = P.rows.filter((r) => (r.g || '') === x), t = { o: 0, c: 0, on: 0, cn: 0, d: 0, n: 0, bc: 0, k: L.length }; for (const r of L) { if (r.ov != null) { t.o += r.ov; t.on += 1; } if (r.cv != null) { t.c += r.cv; t.cn += 1; } if (r.d != null) { t.d += r.d; t.bc += r.cv; t.n += 1; } } return t; }; const A = optName(a, sheet.opts), B = optName(b, sheet.opts);
  // Enter / ↓ ↑ go along the column (Enter on a spec opens it); cells copied in Excel fill down and to the right from the box they are pasted on
  const onKey = (e) => { const k = e.target?.dataset?.col; if (e.key === 'Enter' && e.target.tagName === 'BUTTON') return; const d = e.key === 'Enter' || (e.key === 'ArrowDown' && e.target.tagName !== 'SELECT') ? 1 : e.key === 'ArrowUp' && e.target.tagName !== 'SELECT' ? -1 : 0; if (!k || !d) return; e.preventDefault(); const L = [...body.current.querySelectorAll(`[data-col="${k}"]`)]; const n = L[L.indexOf(e.target) + d]; if (n) { n.focus(); n.select?.(); n.scrollIntoView({ block: 'nearest' }); } else e.target.blur(); };
  const onPaste = (e) => {
    const k = e.target?.dataset?.col, G = k && gridIn(e.clipboardData?.getData('text')); if (!G) return; e.preventDefault();
    const [s, f] = [k[0], k.slice(1)], o = s === 'o' ? a : b, from = rows.findIndex((r) => r.i === e.target.dataset.i), c0 = COLS.indexOf(f); if (from < 0 || c0 < 0) return;
    const L = []; let n = 0, miss = 0;
    G.forEach((r, y) => r.slice(0, COLS.length - c0).forEach((t, x) => { const it = rows[from + y]; if (t === '') return; const z = it ? opsOf(o.o, it.i, COLS[c0 + x], t) : []; if (z.length) { L.push(...z); n += 1; } else miss += 1; }));
    e.target.blur(); if (L.length) op(L); flash({ ok: !miss, text: `${n} value${n === 1 ? '' : 's'} pasted${miss ? `, ${miss} left out (not a number, or past the last item)` : ''}.` });
  };
  const addItems = (text) => {
    const L = itemsIn(gridIn(text) || [[String(text).trim()]], newId, addG || g);
    if (L.length) { op({ t: 'items', o: a.o, items: L }); setTimeout(() => { if (wrap.current) wrap.current.scrollTop = wrap.current.scrollHeight; }, 60); } setAdd(''); if (L.length > 1) flash({ ok: true, text: `${L.length} items added.` });
  };
  const remove = (r) => { const go = () => op({ t: 'itemdel', i: r.i }); if (sheet.opts.some((o) => o.cells[r.i])) setAsk({ title: `Remove "${r.n}"?`, text: `It goes out of all ${sheet.opts.length} options of this comparison, with its specs and prices.`, ok: 'Yes, remove', tone: 'red', onOk: go }); else go(); };
  const td = 'px-0.5 py-0.5';
  // 02-01-2027 (plant: "isko bich se half karo, line dikhe"): the first 8 columns make 50 %, the other 9 make 50 %, one line goes down the middle
  const W = sd ? [11.4, 8, 9, 4, 2, 5, 3.9, 6.7, 14.9, 4, 2, 5, 3.9, 6.7, 6.8, 5, 1.7] : [22, 16, 24, 7, 4, 10, 8, 11, 1.8];
  const [bar, setBar] = useState(0);   // the scroll bar of the table: the head above it gives up the same width, so the line stays straight
  useLayoutEffect(() => { const el = wrap.current; if (!el) return undefined; const look = () => setBar(el.offsetWidth - el.clientWidth); look(); if (typeof ResizeObserver === 'undefined') return undefined; const ro = new ResizeObserver(look); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild); return () => ro.disconnect(); }, [sd]);
  const sideCells = (s, o, r, c, v) => { const bg = undefined, D = (f) => ({ 'data-col': s + f, 'data-i': r.i }), who = SUBS[s], m = cv[`${o.o}|${r.i}`]; const rate = c.c && c.c !== 'INR' ? fx[c.c] : 1; return (<>
    <td className={`${td} ${s === 'c' && sd ? 'ccc-mid' : ''}`}>{(() => { const t = c.sp || specOf(c, r), w = specOf(c, r), R = readOf(c, r); return <button type="button" onClick={() => openSpec(r.i, s, rows.map((x) => x.i))} className={`ccc-sp flex w-full min-w-0 items-center gap-1 text-left ${R.ng ? 'ccc-ng' : ''}`} style={{ color: t ? '#334155' : '#CBD5E1' }} title={t ? `${w}${R.ng ? `\n${R.ng} not OK against the spec` : ''}` : 'Write the spec of this item'} aria-label={`${who} spec of ${r.n}${t ? `: ${t}` : ''}`} data-testid={`ccc-sp-${s}`} {...D('sp')}><span className="lp-nopill min-w-0 flex-1 truncate">{t || '+ spec'}</span></button>; })()}</td>
    <td className={td} style={bg}><Box num value={c.q} onSet={(t) => put(o, r.i, 'q', t)} placeholder="1" className="text-right font-mono" aria-label={`${who} quantity of ${r.n}`} {...D('q')} /></td>
    <td className={td} style={bg}><select value={c.c || 'INR'} onChange={(e) => put(o, r.i, 'c', e.target.value)} className="ccc-cur font-bold" style={{ color: c.c ? '#6D28D9' : '#94A3B8' }} title="₹ rupee, $ US dollar, ¥ China yuan" aria-label={`${who} currency of ${r.n}`} {...D('c')}>{Object.entries(SIGN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
    <td className={td} style={bg}><Box num value={c.p} onSet={(t) => put(o, r.i, 'p', t)} placeholder="price" className="text-right font-mono font-bold" aria-label={`${who} price of ${r.n}`} {...D('p')} /></td>
    <td className={td} style={bg}><Box num value={c.x} onSet={(t) => put(o, r.i, 'x', t)} placeholder="–" className="text-right font-mono" aria-label={`${who} duty and freight % of ${r.n}`} {...D('x')} /></td>
    <td className={`${td} whitespace-nowrap px-1.5 text-right font-mono`} style={bg} title={v == null ? 'No price yet' : `${c.q ?? 1} × ${money(c.p, c.c || 'INR', 2)}${c.c ? ` × ₹ ${Number(rate).toFixed(2)}` : ''}${c.x ? ` + ${c.x}%` : ''} = ${rs(v, 2)}${c.c ? ` (${money(native(c), c.c)})` : ''}${m != null && Math.abs(m) >= 0.005 ? `\n${signed(m)} since it was first filled` : ''}`}><b style={{ color: v == null ? '#CBD5E1' : s === 'o' ? NAVY : COMP }}>{v == null ? '—' : rs(v)}</b>{m != null && Math.abs(m) >= 0.005 && <span aria-hidden style={{ fontSize: 8, marginLeft: 3, verticalAlign: 'middle', color: tone(m) }} data-testid="ccc-cellvar">{m > 0 ? '▲' : '▼'}</span>}</td></>); };
  return (
    <div className="flex flex-col gap-3" data-testid="ccc-sheet"><ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="ccc-diff">
          {T.d == null ? <span className="text-fs-14 text-slate-500">Write the price of the same item on both sides to see the difference.</span>
            : <span className="flex flex-wrap items-baseline gap-x-2"><b className="text-fs-16" style={{ color: tone(T.d) }}>{Math.abs(T.d) < 0.5 ? 'Both cost the same' : `Dixon ${rs(Math.abs(T.d), 0)} (${Math.abs((T.pct || 0) * 100).toFixed(1)}%) ${T.d > 0 ? 'costlier' : 'cheaper'}`}</b><span className="text-fs-12 text-slate-500">{T.n === T.of ? nItems(T.of) : `${T.n} of ${nItems(T.of)} priced on both sides`}</span></span>}
          {(va.n > 0 || vb.n > 0) && <span className="text-fs-12 text-slate-500">Variance{[[va, a, 'Dixon', 'o'], [vb, b, 'Competitor', 'c']].filter(([v]) => v.n > 0).map(([v, o, l, k]) => <button key={k} type="button" onClick={() => goLog(o.o)} className="ml-2 whitespace-nowrap hover:underline" title={Object.entries(VAR).filter(([x]) => Math.abs(v[x]) >= 0.005).map(([x, n]) => `${n}: ${signed(v[x])}`).join('\n')} data-testid={`ccc-var-${k}`}>{l} <b className="font-mono" style={{ color: tone(v.sum) }}>{signed(v.sum)}</b></button>)}</span>}
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {(narrow || !sd) && <span className="inline-flex overflow-hidden rounded-md border border-slate-200" role="group" aria-label="Which side to show">{[['both', 'Both'], ['o', 'Dixon'], ['c', 'Competitor']].map(([k, l]) => <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} data-testid={`ccc-side-${k}`} className="h-8 px-2.5 text-fs-12 font-bold" style={side === k ? { background: k === 'c' ? COMP : NAVY, color: '#fff' } : { background: '#fff', color: '#475569' }}>{l}</button>)}</span>}
            {groups.length > 1 && <select value={g} onChange={(e) => setG(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-fs-12 font-bold text-slate-700" aria-label="Category" data-testid="ccc-group"><option value="">All categories</option>{groups.map((x) => <option key={x || '-'} value={x}>{x || 'No category'}</option>)}</select>}
            {openCcm && <button type="button" onClick={openCcm} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-fs-12 font-bold text-slate-700" data-testid="ccc-ccm"><Boxes size={13} /> Parts from CCM</button>}
            <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-fs-12 font-bold text-emerald-800" data-testid="ccc-xl"><Download size={13} /> Excel</button></span>
        </div>
        <div className={sd ? 'overflow-x-auto' : ''}><div style={sd ? { minWidth: 1080 } : undefined}>
        <div className="grid" data-testid="ccc-halves" style={sd ? { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', paddingRight: bar, borderTop: '1px solid #E2E8F0' } : { marginBottom: 12 }}>
          {so && <div className="min-w-0" style={sd ? { padding: '12px 16px 12px 0' } : undefined}><Half side="o" sheet={sheet} opt={a} setOpt={setA} op={op} T={T} models={models} newId={newId} /></div>}
          {sc && <div className="min-w-0" style={sd ? { padding: '12px 0 12px 19px', boxShadow: `inset 3px 0 0 ${NAVY}` } : undefined} data-testid="ccc-line"><Half side="c" sheet={sheet} opt={b} setOpt={setB} op={op} T={T} models={models} newId={newId} /></div>}
        </div>
        <style>{'.cccx td,.cccx th{border:0!important}.cccx tbody td{box-shadow:inset 0 -1px 0 #EEF2F7;background:transparent}.cccx th.ccc-dif,.cccx tbody td.ccc-dif{box-shadow:inset 1px 0 0 #E2E8F0,inset 0 -1px 0 #EEF2F7}.cccx th.ccc-mid,.cccx tfoot td.ccc-mid,.cccx tbody td.ccc-mid{box-shadow:inset 3px 0 0 #1F3864,inset 0 -1px 0 #EEF2F7}.cccx td.ccc-mid{padding-left:5px}.cccx input,.cccx select,.cccx .ccc-sp{height:28px;width:100%;min-width:0;padding:0 5px;font-size:12px;border:1px solid transparent!important;border-radius:4px;background:transparent}.cccx select.ccc-cur{appearance:none;-webkit-appearance:none;background-image:none;padding:0;text-align:center;text-align-last:center;cursor:pointer}.cccx tbody tr:hover input,.cccx tbody tr:hover select,.cccx tbody tr:hover .ccc-sp{border-color:#E2E8F0!important;background-color:#fff}.cccx .ccc-name{text-overflow:ellipsis}.cccx input.font-mono{padding:0 3px}.cccx [data-col]:focus,.cccx input:focus{outline:2px solid #2E75B6;outline-offset:-1px;background-color:#fff!important}.cccx tbody tr.ccc-row:hover td{background:#F8FAFC!important}.cccx .ccc-name{font-weight:600}.cccx .ccc-catnew,.cccx form input{border-color:#CBD5E1!important;background-color:#fff}.cccx select.ccc-cat{appearance:none;-webkit-appearance:none;background-image:none;text-overflow:ellipsis;cursor:pointer}.cccx input::placeholder{color:#CBD5E1;font-weight:400}.cccx .ccc-ng{color:#B91C1C!important}.cccx .ccc-del{opacity:0}.cccx tr:hover .ccc-del,.cccx .ccc-del:focus{opacity:1}.ccc-one td:first-child:not([colspan]){position:sticky;left:0;z-index:1}.ccc-one tr.ccc-row td:first-child{background:#fff!important}.ccc-one thead tr:nth-child(2) th:first-child{position:sticky;left:0;z-index:1}@media (hover:none){.cccx .ccc-del{opacity:1}}'}</style>
        <div ref={wrap} className="overflow-auto" style={{ maxHeight: '70vh' }}><table className={`cccx w-full border-collapse text-fs-13 ${sd ? '' : 'ccc-one'}`} style={{ minWidth: sd ? undefined : 700, tableLayout: 'fixed' }} aria-label={`${A} beside ${B}, item by item`}>
          <colgroup>{W.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>{!sd && <th colSpan={2} className="px-1.5 py-1.5" style={{ background: '#F1F5F9' }} />}{so && <th colSpan={sd ? 8 : 6} className="lp-nopill truncate px-1.5 py-1.5 text-left text-fs-13 font-extrabold" style={{ background: NAVY, color: '#fff' }}>{A}</th>}{sc && <th colSpan={6} className="lp-nopill truncate px-2 py-1.5 text-left text-fs-13 font-extrabold" style={{ background: COMP, color: '#fff' }}>{B}</th>}<th colSpan={sd ? 3 : 1} className="px-1.5 py-1.5 text-right text-fs-13 font-extrabold" style={sd ? { background: COMP, color: '#fff' } : { background: '#F1F5F9' }}>{sd ? 'Difference' : ''}</th></tr>
            <tr>{[['Item'], ['Category'], ...[so, sc].filter(Boolean).flatMap((_, k) => [['Spec', 0, k > 0], ['Qty', 1], ['', 0], ['Price', 1], ['Duty %', 1], ['Cost ₹', 1]]), ...(sd ? [['₹', 1, 2], ['%', 1]] : []), ['']].map(([h, r, mid], i) => <th key={i} className={`whitespace-nowrap px-1.5 py-1 text-fs-11 font-bold ${r ? 'text-right' : 'text-left'} ${mid === 2 ? 'ccc-dif' : mid ? 'ccc-mid' : ''}`} style={{ background: '#F1F5F9', color: '#64748B', paddingLeft: mid === true ? 10 : undefined }} title={h === 'Duty %' ? 'Duty, freight and other % on the price' : undefined}>{h}</th>)}</tr>
          </thead>
          <tbody ref={body} onKeyDown={onKey} onPaste={onPaste}>{rows.map((r, n) => { const first = heads && (n === 0 || (rows[n - 1].g || '') !== (r.g || '')) && (r.g || n > 0), H = first ? sumG(r.g || '') : null; return (<React.Fragment key={r.i}>
            {first && <tr data-testid="ccc-ghead"><td colSpan={sd ? 2 : undefined} className="truncate px-1.5 text-fs-12 font-extrabold" style={{ background: '#F8FAFC', color: NAVY, height: 28 }}>{r.g || 'No category'}</td>{!sd && <td style={{ background: '#F8FAFC' }} />}{[so && [H.on, H.o, NAVY], sc && [H.cn, H.c, COMP]].filter(Boolean).map(([k, v, c], i) => <td key={i} colSpan={6} className={`whitespace-nowrap px-1.5 text-right font-mono text-fs-12 font-bold ${i ? 'ccc-mid' : ''}`} style={{ background: '#F8FAFC', color: c }}>{k ? rs(v) : ''}</td>)}{sd && <><td className="ccc-dif whitespace-nowrap px-1.5 text-right font-mono text-fs-12 font-bold" style={{ background: '#F8FAFC', color: tone(H.d) }}>{H.n ? signed(H.d) : ''}</td><td className="whitespace-nowrap px-1.5 text-right font-mono text-fs-12 font-bold" style={{ background: '#F8FAFC', color: tone(H.d) }}>{H.n && H.bc > 0 ? pct(H.d / H.bc) : ''}</td></>}<td style={{ background: '#F8FAFC' }} /></tr>}
            <tr className="ccc-row" data-testid="ccc-row">
              <td className={td}><Box value={r.n} onSet={(t) => (t ? op({ t: 'item', i: r.i, n: t }) : remove(r))} maxLength={100} className="ccc-name lp-nopill" aria-label="Item" /></td>
              <td className={td}><CatPick value={r.g} cats={cats} onSet={(v) => op({ t: 'item', i: r.i, g: v })} className="ccc-cat" aria-label={`Category of ${r.n}`} data-testid="ccc-cat" /></td>
              {so && sideCells('o', a, r, r.x, r.ov)}{sc && sideCells('c', b, r, r.y, r.cv)}
              {sd && <><td className={`${td} ccc-dif whitespace-nowrap px-1.5 text-right font-mono font-bold`} style={{ color: tone(r.d) }}>{signed(r.d)}</td><td className={`${td} whitespace-nowrap px-1.5 text-right font-mono font-bold`} style={{ color: tone(r.d) }}>{pct(r.pct)}</td></>}
              <td className={`${td} text-center`}><button type="button" onClick={() => remove(r)} className="ccc-del text-slate-400 hover:text-red-600" aria-label={`Remove ${r.n}`}><Trash2 size={14} /></button></td>
            </tr></React.Fragment>); })}
            <tr><td colSpan={sd ? 8 : W.length} className="px-0.5 py-1"><form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (add.trim()) addItems(add); }}><span className="shrink-0" style={{ width: sd ? 170 : 130 }}><CatPick value={addG || g} cats={cats} onSet={setAddG} empty="Category" className="ccc-catnew" aria-label="Category of the new item" data-testid="ccc-addcat" /></span><input value={add} onChange={(e) => setAdd(e.target.value)} onPaste={(e) => { const t = e.clipboardData?.getData('text'); if (gridIn(t)) { e.preventDefault(); e.stopPropagation(); addItems(t); } }} maxLength={100} placeholder="+ Add an item, or paste rows from Excel" title="From Excel: item, spec, qty, price, currency, duty % — or with a header row: Category, Item, Spec, Qty, Price, Currency, Duty %, in any order" aria-label="New item" data-testid="ccc-add" />{add.trim() && <button type="submit" className={`${btn} h-8 border-transparent text-white`} style={{ background: NAVY }}>Add</button>}</form></td>{sd && <td colSpan={9} className="ccc-mid" />}</tr>
          </tbody>
          <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 2 }} data-testid="ccc-foot"><tr>
            <td colSpan={sd ? 2 : undefined} className="truncate px-1.5 py-2 text-fs-13 font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}>Total</td>{!sd && <td style={{ background: '#E8EEF7' }} />}
            {so && <td colSpan={6} className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}>{T.on ? rs(T.o, 0) : '—'}</td>}{sc && <td colSpan={6} className={`px-1.5 py-2 text-right font-mono font-extrabold ${sd ? 'ccc-mid' : ''}`} style={{ background: '#E8EEF7', color: COMP }}>{T.cn ? rs(T.c, 0) : '—'}</td>}
            {sd && <><td className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: tone(T.d) }}>{T.d == null ? '—' : signed(T.d, 0)}</td><td className="px-1.5 py-2 text-right font-mono font-extrabold" style={{ background: '#E8EEF7', color: tone(T.d) }}>{pct(T.pct)}</td></>}<td style={{ background: '#E8EEF7' }} />
          </tr></tfoot>
        </table></div>
        </div></div>
        <p className="mt-2 text-fs-12 text-slate-500">Click a spec to write it. A price can be typed as $4.2, ¥30 or ₹120. ▲ ▼ = the cost moved since it was first filled.</p>
      </section>
    </div>);
}
