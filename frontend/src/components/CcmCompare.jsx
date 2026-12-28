import React, { useState } from 'react';
import { Plus, Trash2, Save, Upload, Download, Search } from 'lucide-react';
import { GROUPS, grpOf, setQpa, cmpPart, cmpTotals, addTemplate } from '../utils/ccm';
import CcmSpec from './CcmSpec';
import { specSum, specLine, specsOf, specRow } from '../utils/ccmSpec';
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

/** in-house / local / import, and for a bought part from where (country, supplier) */
function SrcCell({ v, from, side, put }) {
  const col = { in: '#166534', loc: '#1E40AF', imp: '#6D28D9' }[v];
  return <><select value={v} onChange={(e) => put(e.target.value, null)} className="rounded border border-slate-300 bg-white font-bold" style={{ color: col || '#94A3B8' }} aria-label={side === 'o' ? 'Our source' : 'Competitor source'} data-testid={`ccm-src-${side}`}><option value="">—</option>{Object.entries(SRC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    {(v === 'imp' || v === 'loc' || from) && <input value={from || ''} maxLength={40} onChange={(e) => put(null, e.target.value)} className="ccmx-from rounded border border-slate-300 bg-white" placeholder={v === 'imp' ? 'country' : 'supplier'} title={from || ''} aria-label={side === 'o' ? 'Ours from' : 'Competitor from'} data-testid={`ccm-from-${side}`} />}</>;
}

/** the readings of one side in the table: what is filled, or "+ reading"; red when out of spec */
function SpecCell({ p, sm, k, col, onOpen }) {
  const line = [k === 'o' ? p.spec : p.cSpec, specLine(p, k)].filter(Boolean).join(' · '); const ng = k === 'o' ? sm.ng : sm.cng;
  return <button type="button" onClick={onOpen} title={line || 'Fill the readings of this part'} data-testid={`ccm-sp-${k}`} className="flex w-full items-center gap-1 rounded border bg-white px-1.5 text-left text-fs-12" style={{ height: 28, borderColor: ng ? '#FCA5A5' : '#E2E8F0', color: line ? '#0F172A' : '#94A3B8' }}>
    <span className="lp-nopill min-w-0 flex-1 truncate">{line || '+ reading'}</span><span className="shrink-0 text-fs-11 font-bold" style={{ color: ng ? '#B91C1C' : sm[k] ? col : '#CBD5E1' }}>{sm[k]}/{sm.n}</span></button>;
}

export default function CcmCompare({ D, R, edit, partsById, matName, used, uid, put, setMsg, openImport, onKeep, onNew }) {
  const [q, setQ] = useState(''); const [g, setG] = useState(''); const [f, setF] = useState(''); const [sr, setSr] = useState(''); const [sp, setSp] = useState(null);   // sp: the part whose readings are open
  const c = D.cmp || {}; const our = c.our || 'Dixon', comp = c.comp || 'Competitor'; const qq = q.trim().toLowerCase();
  const setC = (k, v) => edit((x) => { x.cmp = { ...(x.cmp || {}), [k]: v }; });
  const all = D.parts.map((p, i) => ({ p, i, m: cmpPart(p, R, partsById), sm: specSum(p) }));
  const list = all.filter(({ p, m, sm }) => (!sr || (sr[0] === 'c' ? p.cSrc || '' : srcOf(p)) === sr.slice(2)) && (!g || grpOf(p) === g) && (!qq || `${p.code} ${p.name} ${p.alt || ''} ${p.spec || ''} ${p.cSpec || ''} ${specLine(p, 'o')} ${specLine(p, 'c')}`.toLowerCase().includes(qq)) && (!f || (f === 'heavy' ? m.d > 0.05 : f === 'light' ? m.d < -0.05 : f === 'ro' ? sm.o < sm.n : f === 'rc' ? sm.c < sm.n : f === 'ng' ? sm.ng + sm.cng > 0 : m.d == null)));
  const T = cmpTotals(list.map((x) => x.p), R, partsById);
  const RT = list.reduce((a, { sm }) => ({ n: a.n + sm.n, o: a.o + sm.o, c: a.c + sm.c, ng: a.ng + sm.ng + sm.cng }), { n: 0, o: 0, c: 0, ng: 0 });
  const at = list.findIndex((x) => x.p.id === sp), cur = sp ? D.parts.find((x) => x.id === sp) : null;
  const now = (fn) => { const x = structuredClone(D); fn(x); put(x); };
  const excel = () => {
    const t = (v) => ({ v: v || '', s: 'text' });
    downloadXlsx(buildXlsx([...cmpSheets(cmpRows(list.map((x) => x.p), R, partsById, matName), our, comp, c.name),
      { name: 'Readings', freezeRow: 1, headerRow: 1, cols: [20, 38, 26, 10, 18, 16, 10, 16, 10, 12, 12].map((width) => ({ width })), rows: [['Part code', 'Part name', 'Parameter', 'Unit', 'Spec', `${our} reading`, 'Result', /compet/i.test(comp) ? `${comp} reading` : `${comp} reading (competitor)`, 'Result', 'Difference', 'Difference %'].map((v) => ({ v, s: 'head' })),
        ...list.flatMap(({ p }) => specsOf(p).map((r) => { const x = specRow(r), ok = (v) => t(v == null ? '' : v ? 'OK' : 'Not OK'); return [t(p.code), { v: p.name, s: 'textBold' }, t(r.n), t(r.u), t(r.s), t(r.o), ok(x.ok), t(r.c), ok(x.cok), { v: x.d == null ? '' : Math.round(x.d * 1000) / 1000, s: 'text' }, { v: x.pct == null ? '' : Math.round(x.pct * 1000) / 10, s: 'signed1' }]; }))] }]), 'CCM ours vs competitor.xlsx');
  };
  const th = 'whitespace-nowrap border px-2 py-1.5 text-fs-12 font-bold'; const hs = (bg) => ({ background: bg, color: '#fff', borderColor: 'rgba(255,255,255,.25)' });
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
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative" style={{ width: 230 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name or spec" className={`${inp} w-full pl-7`} /></div>
        <select value={g} onChange={(e) => setG(e.target.value)} className={inp} aria-label="Group"><option value="">All groups</option>{GROUPS.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={f} onChange={(e) => setF(e.target.value)} className={inp} aria-label="Difference"><option value="">All parts</option><option value="heavy">Ours heavier</option><option value="light">Ours lighter</option><option value="none">Weight not filled</option><option value="ro">Our reading missing</option><option value="rc">Competitor reading missing</option><option value="ng">Reading not OK</option></select>
        <select value={sr} onChange={(e) => setSr(e.target.value)} className={inp} aria-label="Source" data-testid="ccm-f-src"><option value="">All sources</option>{[['o', our], ['c', comp]].map(([k, l]) => <optgroup key={k} label={l}>{Object.entries(SRC).map(([v, t]) => <option key={v} value={`${k}:${v}`}>{l}: {t}</option>)}<option value={`${k}:`}>{l}: not written</option></optgroup>)}</select>
        <span className="mr-auto text-fs-12 text-slate-500">{list.length} shown</span>

        <button type="button" onClick={() => edit((x) => { x.parts.unshift({ id: uid(), code: '', name: '', kind: 'mould', mat: x.mats[0]?.id || '', wt: 0, scrap: 3, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: 1 }); })} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-cmp-add"><Plus size={14} /> Part</button>
        <button type="button" onClick={() => { let r; now((x) => { r = addTemplate(x, uid); }); setMsg({ ok: true, text: r.added ? `${r.added} standard SAWM parts added — fill weight and spec, then press Save.` : 'The SAWM parts are already in the list.' }); }} className={`${btn} border-slate-300 bg-white text-slate-700`}><Plus size={14} /> SAWM parts</button>
        <button type="button" onClick={openImport} className={`${btn} border-transparent text-white`} style={{ background: '#15803D' }} data-lp-xl="keep"><Upload size={14} /> Import Excel</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-cmp-xl"><Download size={14} /> Excel</button>
      </div>
      <style>{'.ccmx input,.ccmx select{height:28px;padding:0 5px;font-size:12px;border-color:#E2E8F0;width:100%}.ccmx .ccmx-code{height:20px;border:0;background:transparent;font-size:11px;color:#64748B}.ccmx .ccmx-from{height:22px;margin-top:2px;font-size:11px}.ccmx tbody tr:hover{background:#F8FAFC}'}</style>
      <div className="overflow-auto" style={{ maxHeight: '72vh' }}><table className="ccmx w-full border-collapse text-fs-13" style={{ minWidth: 1230, tableLayout: 'fixed' }} aria-label="Our parts and the competitor's">
        <colgroup>{[null, 72, 98, 122, 62, 50, 56, 72, 98, 122, 62, 50, 56, 52, 60, 26].map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
          <tr><th className={`${th} text-left`} style={hs('#475569')}>Part</th><th colSpan={6} className={th} style={hs(NAVY)}>{our}</th><th colSpan={6} className={th} style={hs(COMP)}>{comp}</th><th colSpan={2} className={th} style={hs('#475569')}>Difference</th><th className={th} style={hs('#475569')} /></tr>
          <tr>{[['Name · code', '#64748B'], ['Material', '#2F5597'], ['Source · from', '#2F5597'], ['Spec readings', '#2F5597'], ['Weight g', '#2F5597', 1], ['QPA', '#2F5597', 1], ['Total g', '#2F5597', 1], ['Material', '#9A3412'], ['Source · from', '#9A3412'], ['Spec readings', '#9A3412'], ['Weight g', '#9A3412', 1], ['QPA', '#9A3412', 1], ['Total g', '#9A3412', 1], ['g', '#64748B', 1], ['%', '#64748B', 1], ['', '#64748B']].map(([h, bg, r], i) => <th key={i} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={hs(bg)}>{h}</th>)}</tr>
        </thead>
        <tbody>{list.slice(0, 600).map(({ p, i, m, sm }) => { const set = (k, v) => edit((x) => { x.parts[i][k] = v; }); const assy = p.kind === 'assy'; const td = 'border-b border-slate-100 px-0.5 py-0.5'; return (
          <tr key={p.id}>
            <td className={td}><input value={p.name} onChange={(e) => set('name', e.target.value)} className={`${inp} w-full font-semibold`} title={`${p.name}${p.alt ? ` — alternate: ${p.alt}` : ''}`} placeholder="e.g. Outer tub" aria-label="Part name" /><input value={p.code} onChange={(e) => set('code', e.target.value)} className="ccmx-code font-mono" placeholder="code" title={p.code} aria-label="Code" /></td>
            <td className={td} style={cell(O)}>{p.kind === 'mould' ? <select value={p.mat} onChange={(e) => set('mat', e.target.value)} className={inp} aria-label="Our material"><option value="">—</option>{D.mats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <span className="px-2 text-slate-400">—</span>}</td>
            <td className={td} style={cell(O)}><SrcCell v={srcOf(p)} from={p.from} side="o" put={(a, b) => edit((x) => { if (a != null) x.parts[i].src = a; if (b != null) x.parts[i].from = b; })} /></td>
            <td className={td} style={cell(O)}><SpecCell p={p} sm={sm} k="o" col={NAVY} onOpen={() => setSp(p.id)} /></td>
            <td className={`${td} text-right`} style={cell(O)}>{assy ? <span className="px-2 font-mono">{nf(m.ow)}</span> : <input type="number" min={0} value={p.wt || ''} placeholder="0" onChange={(e) => set('wt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Our weight g" />}</td>
            <td className={`${td} text-right`} style={cell(O)}><input type="number" min={0} step={1} key={`${p.id}|${m.oq}`} defaultValue={m.oq} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value === '' || !(v >= 0) || v === m.oq) { e.target.value = m.oq; return; } now((x) => { setQpa(x, x.parts[i], v); }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${inp} w-12 text-right font-mono`} aria-label="Our QPA" title="Quantity per assembly: how many one machine takes" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(O), color: m.ot ? NAVY : '#CBD5E1' }}>{m.ot ? nf(m.ot) : '—'}</td>
            <td className={td} style={cell(K)}><input list="ccm-mats" value={p.cMat || ''} maxLength={40} onChange={(e) => set('cMat', e.target.value)} className={inp} placeholder="—" aria-label="Competitor material" /></td>
            <td className={td} style={cell(K)}><SrcCell v={p.cSrc || ''} from={p.cFrom} side="c" put={(a, b) => edit((x) => { if (a != null) x.parts[i].cSrc = a; if (b != null) x.parts[i].cFrom = b; })} /></td>
            <td className={td} style={cell(K)}><SpecCell p={p} sm={sm} k="c" col={COMP} onOpen={() => setSp(p.id)} /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} value={p.cWt || ''} placeholder="0" onChange={(e) => set('cWt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Competitor weight g" /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} step={1} value={p.cQpa || ''} placeholder={String(m.oq)} onChange={(e) => set('cQpa', num(e.target.value))} className={`${inp} w-12 text-right font-mono`} aria-label="Competitor QPA" title="Empty = the same as ours" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(K), color: m.ct ? COMP : '#CBD5E1' }}>{m.ct ? nf(m.ct) : '—'}</td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{m.d == null ? '—' : `${m.d > 0 ? '+' : ''}${nf(m.d)}`}</td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{pct(m.pct)}</td>
            <td className={td}><button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (!used[p.id] || window.confirm(`${p.name} is used in ${used[p.id]} model(s) / sub-assemblies. Remove it from them too?`)) edit((x) => { x.parts.splice(i, 1); for (const b of Object.values(x.boms)) b.rows = (b.rows || []).filter((r) => r.part !== p.id); for (const y of x.parts) if (y.sub) y.sub = y.sub.filter((r) => r.part !== p.id); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table>{!D.parts.length && <div className="p-4 text-center text-fs-13 text-slate-500">No parts yet — <b>SAWM parts</b> for the standard list, <b>+ Part</b>, or <b>Import Excel</b>.</div>}</div>
      <p className="mt-2 text-fs-12 text-slate-600"><b>Spec readings</b>: click a cell to fill what was measured on both parts. Point at a part for its full name and its SAP alternates. <b style={{ color: '#B91C1C' }}>Red</b> = ours is heavier, <b style={{ color: '#15803D' }}>green</b> = ours is lighter. Competitor QPA left empty counts as ours. Only parts with both weights are in the difference.</p>
      {cur && <CcmSpec part={cur} our={our} comp={comp} pos={at >= 0 ? `${at + 1} of ${list.length}` : ''} onClose={() => setSp(null)}
        onPrev={at > 0 ? () => setSp(list[at - 1].p.id) : null} onNext={at >= 0 && at < list.length - 1 ? () => setSp(list[at + 1].p.id) : null}
        onChange={(fn) => edit((x) => { const p = x.parts.find((y) => y.id === cur.id); if (p) fn(p); })} />}
    </section>
  );
}
