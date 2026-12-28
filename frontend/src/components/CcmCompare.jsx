import React, { useState } from 'react';
import { Plus, Trash2, Upload, Download, Search, Eye } from 'lucide-react';
import { GROUPS, grpOf, setQpa, cmpPart, cmpTotals, addTemplate } from '../utils/ccm';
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

export default function CcmCompare({ D, R, edit, partsById, matName, used, uid, put, setMsg, openImport, showCost }) {
  const [q, setQ] = useState(''); const [g, setG] = useState(''); const [f, setF] = useState('');
  const c = D.cmp || {}; const our = c.our || 'Dixon', comp = c.comp || 'Competitor'; const qq = q.trim().toLowerCase();
  const setC = (k, v) => edit((x) => { x.cmp = { ...(x.cmp || {}), [k]: v }; });
  const all = D.parts.map((p, i) => ({ p, i, m: cmpPart(p, R, partsById) }));
  const list = all.filter(({ p, m }) => (!g || grpOf(p) === g) && (!qq || `${p.code} ${p.name} ${p.alt || ''} ${p.spec || ''} ${p.cSpec || ''}`.toLowerCase().includes(qq)) && (!f || (f === 'heavy' ? m.d > 0.05 : f === 'light' ? m.d < -0.05 : m.d == null)));
  const T = cmpTotals(list.map((x) => x.p), R, partsById);
  const now = (fn) => { const x = structuredClone(D); fn(x); put(x); };
  const excel = () => {
    const H = ['Code', 'Part name', 'Group', `${our} material`, `${our} spec`, `${our} weight g`, `${our} QPA`, `${our} total g`, `${comp} material`, `${comp} spec`, `${comp} weight g`, `${comp} QPA`, `${comp} total g`, 'Difference g', 'Difference %'];
    const t = (v) => ({ v: v || '', s: 'text' }), n1 = (v) => ({ v: v ? Math.round(v * 100) / 100 : '', s: 'dec1' });
    const rows = list.map(({ p, m }) => [t(p.code), { v: p.name, s: 'textBold' }, t(grpOf(p)), t(matName[p.mat]), { v: p.spec || '', s: 'wrap' }, n1(m.ow), n1(m.oq), n1(m.ot), t(p.cMat), { v: p.cSpec || '', s: 'wrap' }, n1(m.cw), m.cw || p.cQpa ? n1(m.cq) : t(''), n1(m.ct), { v: m.d == null ? '' : Math.round(m.d * 10) / 10, s: 'signed1' }, { v: m.pct == null ? '' : Math.round(m.pct * 1000) / 10, s: 'signed1' }]);
    const total = [{ v: 'Total', s: 'textBold' }, ...Array(6).fill({ v: '', s: 'text' }), n1(T.our), ...Array(4).fill({ v: '', s: 'text' }), n1(T.comp), { v: T.d == null ? '' : Math.round(T.d * 10) / 10, s: 'signed1' }, { v: T.pct == null ? '' : Math.round(T.pct * 1000) / 10, s: 'signed1' }];
    downloadXlsx(buildXlsx([{ name: 'Ours vs competitor', freezeRow: 4, headerRow: 4, cols: [14, 30, 18, 14, 34, 11, 8, 11, 16, 34, 12, 8, 12, 12, 12].map((width) => ({ width })),
      rows: [[{ v: `${our} vs ${comp} — parts, spec and weight`, s: 'title' }], [{ v: `Difference = ${our} − ${comp}, only for the ${T.n} part(s) with both weights`, s: 'text' }], [], H.map((v) => ({ v, s: 'head' })), ...rows, total] }]), 'CCM ours vs competitor.xlsx');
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
        <div className="flex flex-wrap gap-2" data-testid="ccm-cmp-tot">
          {[[our, T.our ? kg(T.our) : '—', NAVY], [comp, T.comp ? kg(T.comp) : '—', COMP], [`Difference (${T.n} parts)`, T.d == null ? '—' : `${T.d > 0 ? '+' : ''}${kg(T.d)} · ${pct(T.pct)}`, tone(T.d)]].map(([l, v, col], i) => <div key={i} className="rounded-lg border border-slate-200 px-3 py-1" title={i === 2 ? 'Only the parts that have both weights are compared' : 'Σ weight × QPA of the shown parts'}><div className="max-w-[180px] truncate text-fs-11 font-bold text-slate-500">{l}</div><b className="font-mono text-fs-15" style={{ color: col }}>{v}</b></div>)}
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative" style={{ width: 230 }}><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name or spec" className={`${inp} w-full pl-7`} /></div>
        <select value={g} onChange={(e) => setG(e.target.value)} className={inp} aria-label="Group"><option value="">All groups</option>{GROUPS.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={f} onChange={(e) => setF(e.target.value)} className={inp} aria-label="Difference"><option value="">All parts</option><option value="heavy">Ours heavier</option><option value="light">Ours lighter</option><option value="none">Not filled yet</option></select>
        <span className="mr-auto text-fs-12 text-slate-500">{list.length} shown</span>
        <button type="button" onClick={() => edit((x) => { x.parts.unshift({ id: uid(), code: '', name: '', kind: 'mould', mat: x.mats[0]?.id || '', wt: 0, scrap: 3, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: 1 }); })} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ccm-cmp-add"><Plus size={14} /> Part</button>
        <button type="button" onClick={() => { let r; now((x) => { r = addTemplate(x, uid); }); setMsg({ ok: true, text: r.added ? `${r.added} standard SAWM parts added — fill weight and spec, then press Save.` : 'The SAWM parts are already in the list.' }); }} className={`${btn} border-slate-300 bg-white text-slate-700`}><Plus size={14} /> SAWM parts</button>
        <button type="button" onClick={openImport} className={`${btn} border-transparent text-white`} style={{ background: '#15803D' }} data-lp-xl="keep"><Upload size={14} /> Import Excel</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="ccm-cmp-xl"><Download size={14} /> Excel</button>
        <button type="button" onClick={showCost} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ccm-showcost" title="Price, currency, process and cost columns, part type, PCB workbook"><Eye size={14} /> Show cost</button>
      </div>
      <div className="overflow-auto" style={{ maxHeight: '72vh' }}><table className="w-full border-collapse text-fs-13" style={{ minWidth: 1240 }} aria-label="Our parts and the competitor's">
        <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
          <tr><th colSpan={2} className={`${th} text-left`} style={hs('#475569')}>Part</th><th colSpan={5} className={th} style={hs(NAVY)}>{our}</th><th colSpan={5} className={th} style={hs(COMP)}>{comp}</th><th colSpan={2} className={th} style={hs('#475569')}>Difference</th><th className={th} style={hs('#475569')} /></tr>
          <tr>{[['Code', '#64748B'], ['Part name', '#64748B'], ['Material', '#2F5597'], ['Spec', '#2F5597'], ['Weight g', '#2F5597', 1], ['QPA', '#2F5597', 1], ['Total g', '#2F5597', 1], ['Material', '#9A3412'], ['Spec', '#9A3412'], ['Weight g', '#9A3412', 1], ['QPA', '#9A3412', 1], ['Total g', '#9A3412', 1], ['g', '#64748B', 1], ['%', '#64748B', 1], ['', '#64748B']].map(([h, bg, r], i) => <th key={i} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={hs(bg)}>{h}</th>)}</tr>
        </thead>
        <tbody>{list.slice(0, 600).map(({ p, i, m }) => { const set = (k, v) => edit((x) => { x.parts[i][k] = v; }); const assy = p.kind === 'assy'; const td = 'border-b border-slate-100 px-1 py-1'; return (
          <tr key={p.id}>
            <td className={td}><input value={p.code} onChange={(e) => set('code', e.target.value)} className={`${inp} font-mono`} style={{ width: 152 }} title={p.code} aria-label="Code" /></td>
            <td className={td}><input value={p.name} onChange={(e) => set('name', e.target.value)} className={`${inp} w-full font-semibold`} style={{ minWidth: 160 }} placeholder="e.g. Outer tub" aria-label="Part name" />{p.alt && <div className="max-w-[260px] truncate px-1 text-fs-11 text-slate-500" title={`Alternate parts in SAP (not added): ${p.alt}`} data-testid="ccm-alt">Alternate: {p.alt}</div>}</td>
            <td className={td} style={cell(O)}>{p.kind === 'mould' ? <select value={p.mat} onChange={(e) => set('mat', e.target.value)} className={inp} aria-label="Our material" style={{ width: 92 }}><option value="">—</option>{D.mats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <span className="px-2 text-slate-400">—</span>}</td>
            <td className={td} style={cell(O)}><input value={p.spec || ''} maxLength={120} onChange={(e) => set('spec', e.target.value)} className={`${inp} w-full`} style={{ minWidth: 130 }} placeholder="size, rating …" aria-label="Our spec" title={p.spec || ''} /></td>
            <td className={`${td} text-right`} style={cell(O)}>{assy ? <span className="px-2 font-mono">{nf(m.ow)}</span> : <input type="number" min={0} value={p.wt || ''} placeholder="0" onChange={(e) => set('wt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Our weight g" />}</td>
            <td className={`${td} text-right`} style={cell(O)}><input type="number" min={0} step={1} key={`${p.id}|${m.oq}`} defaultValue={m.oq} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value === '' || !(v >= 0) || v === m.oq) { e.target.value = m.oq; return; } now((x) => { setQpa(x, x.parts[i], v); }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${inp} w-12 text-right font-mono`} aria-label="Our QPA" title="Quantity per assembly: how many one machine takes" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(O), color: m.ot ? NAVY : '#CBD5E1' }}>{m.ot ? nf(m.ot) : '—'}</td>
            <td className={td} style={cell(K)}><input list="ccm-mats" value={p.cMat || ''} maxLength={40} onChange={(e) => set('cMat', e.target.value)} className={inp} style={{ width: 92 }} placeholder="material" aria-label="Competitor material" /></td>
            <td className={td} style={cell(K)}><input value={p.cSpec || ''} maxLength={120} onChange={(e) => set('cSpec', e.target.value)} className={`${inp} w-full`} style={{ minWidth: 130 }} placeholder="size, rating …" aria-label="Competitor spec" title={p.cSpec || ''} /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} value={p.cWt || ''} placeholder="0" onChange={(e) => set('cWt', num(e.target.value))} className={`${inp} w-16 text-right font-mono`} aria-label="Competitor weight g" /></td>
            <td className={`${td} text-right`} style={cell(K)}><input type="number" min={0} step={1} value={p.cQpa || ''} placeholder={String(m.oq)} onChange={(e) => set('cQpa', num(e.target.value))} className={`${inp} w-12 text-right font-mono`} aria-label="Competitor QPA" title="Empty = the same as ours" /></td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ ...cell(K), color: m.ct ? COMP : '#CBD5E1' }}>{m.ct ? nf(m.ct) : '—'}</td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{m.d == null ? '—' : `${m.d > 0 ? '+' : ''}${nf(m.d)}`}</td>
            <td className={`${td} px-2 text-right font-mono font-bold`} style={{ color: tone(m.d) }}>{pct(m.pct)}</td>
            <td className={td}><button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (!used[p.id] || window.confirm(`${p.name} is used in ${used[p.id]} model(s) / sub-assemblies. Remove it from them too?`)) edit((x) => { x.parts.splice(i, 1); for (const b of Object.values(x.boms)) b.rows = (b.rows || []).filter((r) => r.part !== p.id); for (const y of x.parts) if (y.sub) y.sub = y.sub.filter((r) => r.part !== p.id); }); }} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button></td>
          </tr>); })}</tbody>
      </table>{!D.parts.length && <div className="p-4 text-center text-fs-13 text-slate-500">No parts yet — <b>SAWM parts</b> for the standard list, <b>+ Part</b>, or <b>Import Excel</b>.</div>}</div>
      <p className="mt-2 text-fs-12 text-slate-600"><b style={{ color: '#B91C1C' }}>Red</b> = ours is heavier, <b style={{ color: '#15803D' }}>green</b> = ours is lighter. Competitor QPA left empty counts as ours. Only parts with both weights are in the difference.</p>
    </section>
  );
}
