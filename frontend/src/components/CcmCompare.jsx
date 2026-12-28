import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Save, Upload, Download, Search } from 'lucide-react';
import { GROUPS, grpOf, setQpa, cmpPart, cmpTotals, addTemplate } from '../utils/ccm';
import CcmSpec from './CcmSpec';
import { specSum, specLine, specsOf, specRow } from '../utils/ccmSpec';
import { isAlt, passPri, passStrat, groupOf, withAlts, useAlt } from '../utils/ccmAlt';
import { pasted } from '../utils/ccmTabs';
import { SRC, srcOf, cmpRows, cmpSheets } from '../utils/ccmCmp';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * CCM → Parts without cost (28-12-2026, plant: "is page me ek hum apna daalenge, ek competitor ka, usi me spec bhi daal do, cost ka hide kar
 * do"): every part once — ours (material, spec, weight, QPA) and beside it the competitor's — and how much more or less ours weighs.
 */
const NAVY = '#1F3864', COMP = '#7C2D12';
const inp = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
const nf = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
const kg = (g) => `${nf(g / 1000, 3)} kg`;
const pct = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
const tone = (d) => (d == null ? '#94A3B8' : Math.abs(d) < 0.05 ? '#475569' : d > 0 ? '#B91C1C' : '#15803D');   // ours heavier: red
const num = (v) => (v === '' ? 0 : Math.max(0, Number(v) || 0));

/** in-house / outsource / import, and for a bought part from where (country, supplier) */
function SrcCell({ v, from, side, put }) {
  const col = { in: '#166534', loc: '#1E40AF', imp: '#6D28D9' }[v];
  return <><select value={v} onChange={(e) => put(e.target.value, null)} className="rounded border border-slate-300 bg-white font-bold" style={{ color: col || '#94A3B8' }} aria-label={side === 'o' ? 'Our source' : 'Competitor source'} data-testid={`ccm-src-${side}`}><option value="">—</option>{Object.entries(SRC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    {(v === 'imp' || v === 'loc' || from) && <input value={from || ''} maxLength={40} onChange={(e) => put(null, e.target.value)} className="ccmx-from rounded border border-slate-300 bg-white" placeholder={v === 'imp' ? 'country' : 'supplier'} title={from || ''} aria-label={side === 'o' ? 'Ours from' : 'Competitor from'} data-testid={`ccm-from-${side}`} />}</>;
}

/** the readings of one side in the table: what is filled, or "+ reading"; red when out of spec */
function SpecCell({ p, sm, k, col, onOpen }) {
  const line = [k === 'o' ? p.spec : p.cSpec, specLine(p, k)].filter(Boolean).join(' · '); const ng = k === 'o' ? sm.ng : sm.cng;
  return <button type="button" onClick={onOpen} title={line || 'Fill the readings of this part'} data-testid={`ccm-sp-${k}`} className="flex w-full items-center gap-1 rounded border bg-white px-1.5 text-left text-fs-12" style={{ height: 28, borderColor: ng ? '#FCA5A5' : '#E2E8F0', color: line ? '#0F172A' : '#94A3B8' }}>
    <span className="lp-nopill min-w-0 flex-1 truncate">{line || '+ Fill'}</span><span className="shrink-0 text-fs-11 font-bold" style={{ color: ng ? '#B91C1C' : sm[k] ? col : '#CBD5E1' }}>{sm[k]}/{sm.n}</span></button>;
}

export default function CcmCompare({ D, R, edit, partsById, matName, used, uid, put, setMsg, openImport, onKeep, onNew, find = '', onFind }) {
  const [q, setQ] = useState(find); useEffect(() => () => onFind?.(''), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [g, setG] = useState(''); const [f, setF] = useState(''); const [sr, setSr] = useState(''); const [pr, setPr] = useState(''); const [st, setSt] = useState(''); const [side, setSide0] = useState(() => { try { return localStorage.getItem('ems.ccm.side') || 'both'; } catch { return 'both'; } }); const [sp, setSp] = useState(null);   // sp: the part whose readings are open
  const c = D.cmp || {}; const our = c.our || 'Dixon', comp = c.comp || 'Competitor'; const qq = q.trim().toLowerCase();
  // 28-12-2026 (plant: "isko or easily update kro"): one side at a time, Enter / arrows go down the column, a column pasted from Excel fills down
  const setSide = (v) => { setSide0(v); try { localStorage.setItem('ems.ccm.side', v); } catch { /* storage blocked */ } }; const so = side !== 'c', sc = side !== 'o', sd = side === 'both';
  const colOf = (e) => { const el = e.target, k = el?.dataset?.col; if (!k) return null; const L = [...e.currentTarget.querySelectorAll(`[data-col="${k}"]`)]; return { k, L, at: L.indexOf(el) }; };
  const onKey = (e) => { const d = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; const c0 = d ? colOf(e) : null; if (!c0 || (c0.k === 'cMat' && e.key !== 'Enter')) return; e.preventDefault(); const n = c0.L[c0.at + d]; if (n) { n.focus(); n.select?.(); n.scrollIntoView({ block: 'nearest' }); } };
  const onPaste = (e) => { const c0 = colOf(e); if (!c0 || c0.k === 'oq') return; const V = pasted(e.clipboardData?.getData('text'), c0.k !== 'cMat'); if (!V) return; e.preventDefault(); let k = 0; const T0 = V.map((v, j) => [c0.L[c0.at + j]?.dataset.i, v]).filter(([i, v]) => i != null && v !== ''); edit((x) => { for (const [i, v] of T0) x.parts[Number(i)][c0.k] = v; }); k = T0.length; setMsg({ ok: true, text: `${k} value${k === 1 ? '' : 's'} pasted down the column${V.length > k ? ` (${V.length - k} empty, not a number or past the last row)` : ''} — check them, then press Save.` }); };
  const gCnt = {}; for (const p of D.parts) { const k = grpOf(p); gCnt[k] = (gCnt[k] || 0) + 1; }
  const setC = (k, v) => edit((x) => { x.cmp = { ...(x.cmp || {}), [k]: v }; });
  const all = withAlts(D.parts.map((p, i) => ({ p, i, m: cmpPart(p, R, partsById), sm: specSum(p) })), (x) => x.p);
  const pris = [...new Set(D.parts.filter((p) => p.ag).map((p) => Number(p.pri) || 0))].filter((v) => v > 0).sort((a, b) => a - b), strats = [...new Set(D.parts.filter((p) => p.ag).map((p) => String(p.strat || '1')))].sort(); const cntP = (v) => D.parts.filter((p) => passPri(p, v)).length, cntS = (v) => D.parts.filter((p) => passStrat(p, v)).length;
  const list = all.filter(({ p, m, sm }) => passPri(p, pr) && passStrat(p, st) && (!sr || (sr[0] === 'c' ? p.cSrc || '' : srcOf(p)) === sr.slice(2)) && (!g || grpOf(p) === g) && (!qq || `${p.code} ${p.name} ${p.alt || ''} ${p.spec || ''} ${p.cSpec || ''} ${specLine(p, 'o')} ${specLine(p, 'c')}`.toLowerCase().includes(qq)) && (!f || (f === 'heavy' ? m.d > 0.05 : f === 'light' ? m.d < -0.05 : f === 'ro' ? sm.o < sm.n : f === 'rc' ? sm.c < sm.n : f === 'ng' ? sm.ng + sm.cng > 0 : m.d == null)));
  const T = cmpTotals((list.some((x) => !isAlt(x.p)) ? list.filter((x) => !isAlt(x.p)) : list).map((x) => x.p), R, partsById);
  const RT = list.filter((x) => !isAlt(x.p)).reduce((a, { sm }) => ({ n: a.n + sm.n, o: a.o + sm.o, c: a.c + sm.c, ng: a.ng + sm.ng + sm.cng }), { n: 0, o: 0, c: 0, ng: 0 });
  const at = list.findIndex((x) => x.p.id === sp), cur = sp ? D.parts.find((x) => x.id === sp) : null;
  const now = (fn) => { const x = structuredClone(D); fn(x); put(x); };
  const excel = () => {
    const t = (v) => ({ v: v || '', s: 'text' });
    downloadXlsx(buildXlsx([...cmpSheets(cmpRows(list.filter((x) => !isAlt(x.p)).map((x) => x.p), R, partsById, matName), our, comp, c.name),
      { name: 'Readings', freezeRow: 1, headerRow: 1, cols: [20, 38, 26, 10, 18, 16, 10, 16, 10, 12, 12].map((width) => ({ width })), rows: [['Part code', 'Part name', 'Parameter', 'Unit', 'Spec', `${our} reading`, 'Result', /compet/i.test(comp) ? `${comp} reading` : `${comp} reading (competitor)`, 'Result', 'Difference', 'Difference %'].map((v) => ({ v, s: 'head' })),
        ...list.flatMap(({ p }) => specsOf(p).map((r) => { const x = specRow(r), ok = (v) => t(v == null ? '' : v ? 'OK' : 'Not OK'); return [t(p.code), { v: p.name, s: 'textBold' }, t(r.n), t(r.u), t(r.s), t(r.o), ok(x.ok), t(r.c), ok(x.cok), { v: x.d == null ? '' : Math.round(x.d * 1000) / 1000, s: 'text' }, { v: x.pct == null ? '' : Math.round(x.pct * 1000) / 10, s: 'signed1' }]; }))] }]), 'CCM ours vs competitor.xlsx');
  };
  const th = 'whitespace-nowrap border px-1.5 py-1.5 text-fs-12 font-bold'; const hs = (bg) => ({ background: bg, color: '#fff', borderColor: 'rgba(255,255,255,.25)' });
  const O = '#F8FAFF', K = '#FFF8F3';   // our cells / the competitor's cells
  const cell = (bg) => ({ background: bg });
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="ccm-compare">
      <datalist id="ccm-mats">{D.mats.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      <div className="mb-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-0.5 text-fs-12 font-bold" style={{ color: NAVY }}>Our name / model<input value={c.our || ''} maxLength={60} placeholder="Dixon" onChange={(e) => setC('our', e.target.value)} className={`${inp} h-9`} style={{ width: 210 }} data-testid="ccm-our" /></label>
        <label className="flex flex-col gap-0.5 text-fs-12 font-bold" style={{ color: COMP }}>Competitor name / model<input value={c.comp || ''} maxLength={60} placeholder="e.g. brand + model" onChange={(e) => setC('comp', e.target.value)} className={`${inp} h-9`} style={{ width: 230 }} data-testid="ccm-comp" /></label>
        {c.id && <div className="rounded-lg border px-3 py-1" style={{ borderColor: '#BFDBFE', background: '#EFF6FF' }}><div className="text-fs-11 font-bold text-slate-500">Saved comparison</div><b className="lp-nopill block max-w-[220px] truncate text-fs-15" style={{ color: NAVY }} title={c.name}>{c.name}</b></div>}
        <div className="flex flex-wrap gap-2" data-testid="ccm-cmp-tot">
          <div className="rounded-lg border border-slate-200 px-3 py-1" title="Readings filled of the shown parts" data-testid="ccm-read-tot"><div className="text-fs-11 font-bold text-slate-500">Readings filled (of {RT.n})</div><b className="font-mono text-fs-15"><span style={{ color: NAVY }}>{our} {RT.o}</span> · <span style={{ color: COMP }}>{comp} {RT.c}</span>{RT.ng ? <span style={{ color: '#B91C1C' }}> · {RT.ng} not OK</span> : null}</b></div>
          {[[our, T.our ? kg(T.our) : '—', NAVY], [comp, T.comp ? kg(T.comp) : '—', COMP], [`Difference (${T.n} parts)`, T.d == null ? '—' : `${T.d > 0 ? '+' : ''}${kg(T.d)} · ${pct(T.pct)}`, tone(T.d)]].map(([l, v, col], i) => <div key={i} className="rounded-lg border border-slate-200 px-3 py-1" title={i === 2 ? 'Only the parts that have both weights are compared' : 'Σ weight × QPA of the shown parts'}><div className="max-w-[180px] truncate text-fs-11 font-bold text-slate-500">{l}</div><b className="font-mono text-fs-15" style={{ color: col }}>{v}</b></div>)}
        </div>
        <span className="ml-auto flex flex-wrap gap-1.5">
        <button type="button" onClick={onKeep} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-keepcmp"><Save size={14} /> Save comparison</button>
        <button type="button" onClick={onNew} className={`${btn} border-slate-300 bg-white text-slate-700`} title="Empty the competitor's side for another machine" data-testid="ccm-newcmp">New competitor</button>
        </span>
      </div>
      <div className="ccmf mb-2 flex flex-wrap items-center gap-1.5">
        <div className="relative" style={{ width: 170 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search code, name or spec" className={`${inp} w-full pl-7`} /></div>
        <select value={f} onChange={(e) => setF(e.target.value)} className={inp} aria-label="Difference"><option value="">All parts</option><option value="heavy">Ours heavier</option><option value="light">Ours lighter</option><option value="none">Weight not filled</option><option value="ro">Our reading missing</option><option value="rc">Competitor reading missing</option><option value="ng">Reading not OK</option></select>
        <select value={sr} onChange={(e) => setSr(e.target.value)} className={inp} aria-label="Source" data-testid="ccm-f-src"><option value="">All sources</option>{[['o', our], ['c', comp]].map(([k, l]) => <optgroup key={k} label={l}>{Object.entries(SRC).map(([v, t]) => <option key={v} value={`${k}:${v}`}>{l}: {t}</option>)}<option value={`${k}:`}>{l}: not written</option></optgroup>)}</select>
        {pris.length > 0 && <select value={pr} onChange={(e) => setPr(e.target.value)} className={inp} aria-label="Priority" data-testid="ccm-f-pri" title="Priority 1 = the part that is used; a part without alternates always counts as used"><option value="">All priorities</option>{pris.map((v) => <option key={v} value={String(v)}>Priority {v} ({cntP(String(v))})</option>)}<option value="multi">With alternates ({cntP('multi')})</option><option value="0">Single, no alternate ({cntP('0')})</option></select>}
        {strats.length > 0 && <select value={st} onChange={(e) => setSt(e.target.value)} className={inp} aria-label="Strategy" data-testid="ccm-f-strat" title="Strategy 1 also shows the parts that have no strategy in SAP"><option value="">All strategies</option>{strats.map((v) => <option key={v} value={v}>Strategy {v} ({cntS(v)})</option>)}</select>}
        <span className="mr-auto inline-flex items-center gap-2 text-fs-12 text-slate-500">{list.length} of {D.parts.length}{(q || g || f || sr || pr || st) && <button type="button" onClick={() => { setQ(''); setG(''); setF(''); setSr(''); setPr(''); setSt(''); }} className="font-bold underline" style={{ color: NAVY }} data-testid="ccm-f-clear">Clear</button>}</span>

        <button type="button" onClick={() => edit((x) => { x.parts.unshift({ id: uid(), code: '', name: '', kind: 'mould', mat: x.mats[0]?.id || '', wt: 0, scrap: 3, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: 1 }); })} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-cmp-add"><Plus size={14} /> Part</button>
        <button type="button" onClick={() => { let r; now((x) => { r = addTemplate(x, uid); }); setMsg({ ok: true, text: r.added ? `${r.added} standard SAWM parts added — fill weight and spec, then press Save.` : 'The SAWM parts are already in the list.' }); }} className={`${btn} border-slate-300 bg-white text-slate-700`}><Plus size={14} /> SAWM parts</button>
        <button type="button" onClick={openImport} className={`${btn} border-transparent text-white`} style={{ background: '#15803D' }} data-lp-xl="keep"><Upload size={14} /> Import</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-cmp-xl"><Download size={14} /> Excel</button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Commodity">
        {[['', 'All', D.parts.length], ...GROUPS.filter((x) => gCnt[x]).map((x) => [x, x, gCnt[x]])].map(([k, l, n]) => <button key={k || 'all'} type="button" aria-pressed={g === k} onClick={() => setG(g === k ? '' : k)} data-testid={`ccm-g-${k || 'all'}`} className="h-8 whitespace-nowrap rounded-md border px-2.5 text-fs-12 font-bold" style={g === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{l} <span style={{ opacity: 0.65 }}>{n}</span></button>)}
        <span className="ml-auto inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Which side to fill">{[['both', 'Both sides'], ['o', our], ['c', comp]].map(([k, l]) => <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} data-testid={`ccm-side-${k}`} className="h-8 max-w-[150px] truncate px-3 text-fs-12 font-bold" style={side === k ? { background: k === 'c' ? COMP : NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}</span>
      </div>
      <style>{'.ccmx textarea{width:100%;padding:3px 6px;font-size:12px;line-height:1.3;border:1px solid #E2E8F0;border-radius:4px;background:#fff;resize:none;display:block;overflow:hidden;field-sizing:content}.ccmx [data-col]:focus{outline:2px solid #2E75B6;outline-offset:-1px}.ccmx input,.ccmx select{height:28px;padding:0 5px;font-size:12px;border-color:#E2E8F0;width:100%}.ccmx .ccmx-code{height:20px;border:0;background:transparent;font-size:11px;color:#64748B}.ccmx .ccmx-from{height:22px;margin-top:2px;font-size:11px}.ccmx tbody tr:hover{background:#F8FAFC}.ccmx input[type=number]{-moz-appearance:textfield;appearance:textfield}.ccmx input[type=number]::-webkit-inner-spin-button,.ccmx input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}.ccmx select{padding:0 1px}.ccmf select{width:122px}@media (max-width:700px){.ccmf select{width:calc(50% - 4px)}}'}</style>
      <div className="overflow-auto" style={{ maxHeight: '72vh' }}><table className="ccmx w-full border-collapse text-fs-13" style={{ minWidth: sd ? 1280 : 760, tableLayout: 'fixed' }} aria-label="Our parts and the competitor's">
        <colgroup>{[null, 62, ...(so ? sd ? [72, 106, 92, 70, 50, 62] : [110, 150, 220, 90, 70, 80] : []), ...(sc ? sd ? [72, 106, 92, 70, 50, 62] : [110, 150, 220, 90, 70, 80] : []), ...(sd ? [54, 58] : []), 28].map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
          <tr><th colSpan={2} className={`${th} text-left`} style={hs('#475569')}>Part</th>{so && <th colSpan={6} className={th} style={hs(NAVY)}>{our}</th>}{sc && <th colSpan={6} className={th} style={hs(COMP)}>{comp}</th>}{sd && <th colSpan={2} className={th} style={hs('#475569')}>Difference</th>}<th className={th} style={hs('#475569')} /></tr>
          <tr>{[['Name · code', '#64748B'], ['Priority', '#64748B'], ['Material', '#2F5597'], ['Source · from', '#2F5597'], [sd ? 'Readings' : 'Spec readings', '#2F5597'], ['Weight g', '#2F5597', 1], ['QPA', '#2F5597', 1], ['Total g', '#2F5597', 1], ['Material', '#9A3412'], ['Source · from', '#9A3412'], [sd ? 'Readings' : 'Spec readings', '#9A3412'], ['Weight g', '#9A3412', 1], ['QPA', '#9A3412', 1], ['Total g', '#9A3412', 1], ['g', '#64748B', 1], ['%', '#64748B', 1], ['', '#64748B']].filter((_, i) => (i < 2 || i > 15 ? true : i < 8 ? so : i < 14 ? sc : sd)).map(([h, bg, r], i) => <th key={i} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={hs(bg)}>{h}</th>)}</tr>
        </thead>
        <tbody onKeyDown={onKey} onPaste={onPaste} onWheel={(e) => { if (e.target.type === 'number' && e.target === document.activeElement) e.target.blur(); }}>{list.slice(0, 600).map(({ p, i, m, sm }) => { const set = (k, v) => edit((x) => { x.parts[i][k] = v; }); const assy = p.kind === 'assy', alt = isAlt(p); const td = 'border-b border-slate-100 px-0.5 py-0.5'; return (
          <tr key={p.id} style={alt ? { background: '#FAFAF5' } : undefined} data-testid={alt ? 'ccm-row-alt' : 'ccm-row'}>
            <td className={td} style={alt ? { paddingLeft: 20 } : undefined}><textarea value={p.name} rows={sd && String(p.name).length > 29 ? 2 : 1} onChange={(e) => set('name', e.target.value.replace(/\n/g, ' '))} className="lp-nopill font-semibold"  title={`${p.name}${groupOf(D.parts, p).map((x) => `\n${x.pri}: ${x.code} ${x.name}`).join('')}`} placeholder="e.g. Outer tub" aria-label="Part name" /><input value={p.code} onChange={(e) => set('code', e.target.value)} className="ccmx-code font-mono" placeholder="code" title={p.code} aria-label="Code" /></td>
            <td className={`${td} text-center`}>{!p.ag ? <span className="text-slate-300">—</span> : alt ? <button type="button" onClick={() => { const o = groupOf(D.parts, p)[0]; if (!window.confirm(`Use ${p.name} (${p.code}) ${o ? `instead of ${o.name} (${o.code})` : ''}? It becomes priority 1, also in the models.`)) return; let k; now((x) => { k = useAlt(x, p.id); }); setMsg({ ok: true, text: `${p.name} is priority 1 now${k ? `, also in ${k} model(s)` : ''} — press Save.` }); }} className="rounded border px-1.5 text-fs-13 font-bold" style={{ borderColor: '#CBD5E1', color: '#64748B', background: '#fff' }} title="Use this one instead (becomes priority 1)" data-testid="ccm-use-alt">{p.pri} ↑</button> : <b className="text-fs-14" style={{ color: '#166534' }}>1</b>}{p.ag ? <span className="block whitespace-nowrap text-slate-500" style={{ fontSize: 10 }} title={`Strategy ${p.strat || '1'} · usage ${Number(p.use) || 0}%`}>S{p.strat || '1'} · {Number(p.use) || 0}%</span> : null}</td>
            {so && <><td className={td} style={cell(O)}>{p.kind === 'mould' || grpOf(p) === 'Plastic parts' ? <select value={p.mat} onChange={(e) => set('mat', e.target.value)} className={inp} aria-label="Our material"><option value="">—</option>{D.mats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <span className="px-2 text-slate-400">—</span>}</td>
            <td className={td} style={cell(O)}><SrcCell v={srcOf(p)} from={p.from} side="o" put={(a, b) => edit((x) => { if (a != null) x.parts[i].src = a; if (b != null) x.parts[i].from = b; })} /></td>
            <td className={td} style={cell(O)}><SpecCell p={p} sm={sm} k="o" col={NAVY} onOpen={() => setSp(p.id)} /></td>
            <td className={`${td} text-right`} style={cell(O)}>{assy ? <span className="px-2 font-mono">{nf(m.ow)}</span> : <input type="number" min={0} value={p.wt || ''} placeholder="0" onChange={(e) => set('wt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Our weight g" data-col="wt" data-i={i} />}</td>
            <td className={`${td} text-right`} style={cell(O)}><input type="number" min={0} step={1} key={`${p.id}|${m.oq}`} defaultValue={m.oq} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value === '' || !(v >= 0) || v === m.oq) { e.target.value = m.oq; return; } now((x) => { setQpa(x, x.parts[i], v); }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${inp} w-12 text-right font-mono`} aria-label="Our QPA" data-col="oq" data-i={i} title="Quantity per assembly: how many one machine takes" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(O), color: m.ot ? NAVY : '#CBD5E1' }}>{m.ot ? nf(m.ot) : '—'}</td></>}
            {!sc ? null : alt ? <td colSpan={sd ? 8 : 6} className={`${td} px-3 text-fs-12`} style={{ ...cell(K), color: '#94A3B8' }}>alternate — the competitor is compared with priority 1</td> : <>
            <td className={td} style={cell(K)}><input list="ccm-mats" value={p.cMat || ''} maxLength={40} onChange={(e) => set('cMat', e.target.value)} className={inp} placeholder="—" aria-label="Competitor material" data-col="cMat" data-i={i} /></td>
            <td className={td} style={cell(K)}><SrcCell v={p.cSrc || ''} from={p.cFrom} side="c" put={(a, b) => edit((x) => { if (a != null) x.parts[i].cSrc = a; if (b != null) x.parts[i].cFrom = b; })} /></td>
            <td className={td} style={cell(K)}><SpecCell p={p} sm={sm} k="c" col={COMP} onOpen={() => setSp(p.id)} /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} value={p.cWt || ''} placeholder="0" onChange={(e) => set('cWt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Competitor weight g" data-col="cWt" data-i={i} /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} step={1} value={p.cQpa || ''} placeholder={String(m.oq)} onChange={(e) => set('cQpa', num(e.target.value))} className={`${inp} w-12 text-right font-mono`} aria-label="Competitor QPA" data-col="cQpa" data-i={i} title="Empty = the same as ours" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(K), color: m.ct ? COMP : '#CBD5E1' }}>{m.ct ? nf(m.ct) : '—'}</td>
            {sd && <><td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{m.d == null ? '—' : `${m.d > 0 ? '+' : ''}${nf(m.d)}`}</td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{pct(m.pct)}</td></>}
            </>}
            <td className={td}><button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (!used[p.id] || window.confirm(`${p.name} is used in ${used[p.id]} model(s) / sub-assemblies. Remove it from them too?`)) edit((x) => { x.parts.splice(i, 1); for (const b of Object.values(x.boms)) b.rows = (b.rows || []).filter((r) => r.part !== p.id); for (const y of x.parts) if (y.sub) y.sub = y.sub.filter((r) => r.part !== p.id); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table>{!D.parts.length && <div className="p-4 text-center text-fs-13 text-slate-500">No parts yet — <b>SAWM parts</b> for the standard list, <b>+ Part</b>, or <b>Import Excel</b>.</div>}</div>
      <p className="mt-2 text-fs-12 text-slate-600"><b>Fast filling</b>: Enter or ↓ goes to the next part in the same column; copy a column of weights in Excel and paste it on the first weight, it fills down. <b>Spec readings</b>: click a cell to fill what was measured on both parts. <b>Priority</b> 1 is the used part and the only one of its group in the totals; press 2 ↑ to use another one instead. A code that starts with <b>3</b> is outsourced, one ending in <b>I</b> is imported. <b style={{ color: '#B91C1C' }}>Red</b> = ours is heavier, <b style={{ color: '#15803D' }}>green</b> = ours is lighter. Competitor QPA left empty counts as ours. Only parts with both weights are in the difference.</p>
      {cur && <CcmSpec part={cur} our={our} comp={comp} pos={at >= 0 ? `${at + 1} of ${list.length}` : ''} onClose={() => setSp(null)}
        onPrev={at > 0 ? () => setSp(list[at - 1].p.id) : null} onNext={at >= 0 && at < list.length - 1 ? () => setSp(list[at + 1].p.id) : null}
        onChange={(fn) => edit((x) => { const p = x.parts.find((y) => y.id === cur.id); if (p) fn(p); })} />}
    </section>
  );
}
