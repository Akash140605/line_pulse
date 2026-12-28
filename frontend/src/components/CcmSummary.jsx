import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Save } from 'lucide-react';
import { cmpSummary, cmpSheets, SRC } from '../utils/ccmCmp';
import { specRow } from '../utils/ccmSpec';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * 28-12-2026 (plant: "summary type ka — plastic kitna difference, commodity wise"): the comparison in sums — commodity by commodity with its
 * parts, material by material, what is made in-house / outsourced / imported (and from where), and the ten parts that differ most.
 */
const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const nf = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
const w = (g) => (g == null ? '—' : Math.abs(g) >= 1000 ? `${nf(g / 1000, 3)} kg` : `${nf(g)} g`);
const sg = (g) => (g == null ? '—' : `${g > 0 ? '+' : g < 0 ? '−' : ''}${w(Math.abs(g))}`);
const pc = (v) => (v == null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`);
const tone = (d) => (d == null || Math.abs(d) < 0.05 ? '#64748B' : d > 0 ? RED : GREEN);
const N = 'whitespace-nowrap px-2 py-1.5 text-right font-mono';
const Head = ({ list }) => <thead><tr>{list.map(([h, r, bg], i) => <th key={i} className={`whitespace-nowrap px-2 py-1.5 text-fs-12 font-bold text-white ${r ? 'text-right' : 'text-left'}`} style={{ background: bg || '#475569', color: '#fff' }}>{h}</th>)}</tr></thead>;
/** two thin bars: ours over theirs */
const Bars = ({ o, c, max }) => <span aria-hidden className="block" style={{ width: 130 }}>{[[o, NAVY], [c, COMP]].map(([v, bg], i) => <span key={i} className="block" style={{ height: 6, marginTop: i ? 3 : 0, borderRadius: 3, background: bg, width: `${max ? Math.max(v > 0 ? 2 : 0, (v / max) * 100) : 0}%` }} />)}</span>;

export default function CcmSummary({ rows, our, comp, title = '', onSave = null, children = null }) {
  const S = useMemo(() => cmpSummary(rows), [rows]); const [open, setOpen] = useState('');
  const max = Math.max(1, ...S.groups.flatMap((g) => [g.o, g.c])), t = S.t, plastic = S.groups.find((g) => g.k === 'Plastic parts');
  const excel = () => downloadXlsx(buildXlsx(cmpSheets(rows, our, comp, title)), `CCM ${(title || `${our} vs ${comp}`).replace(/[^\w .-]+/g, ' ').trim()}.xlsx`);
  const Tile = ({ l, v, s, c = NAVY }) => <div className="rounded-lg border border-slate-200 bg-white px-3 py-2" style={{ borderTop: `3px solid ${c}` }}><div className="truncate text-fs-12 font-bold text-slate-500">{l}</div><div className="font-mono text-fs-20 font-extrabold" style={{ color: c, whiteSpace: 'nowrap' }}>{v}</div><div className="text-fs-12 text-slate-500">{s}</div></div>;
  const imp = S.srcs.find((x) => x.k === 'imp');
  return (
    <div className="flex flex-col gap-3" data-testid="ccm-summary">
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <div className="mr-auto"><b className="lp-nopill text-fs-16"><span style={{ color: NAVY }}>{our}</span> <span className="text-slate-400">vs</span> <span style={{ color: COMP }}>{comp}</span></b><div className="text-fs-12 text-slate-500">{t.n} of {t.parts} parts have both weights: only these are compared. Difference = {our} − {comp}.</div></div>
        {children}
        {onSave && <button type="button" onClick={onSave} className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: NAVY }} data-testid="ccm-sum-save"><Save size={14} /> Save comparison</button>}
        <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 text-fs-13 font-bold text-emerald-800" data-testid="ccm-sum-xl"><Download size={14} /> Excel</button>
      </section>
      {!t.n && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="ccm-sum-empty"><b>No part has both weights yet.</b> Fill Weight g of {our} and of {comp} in Parts (or by Import Excel): the difference of every commodity comes here by itself.</div>}
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))' }}>
        <Tile l={our} v={t.n ? w(t.o) : '—'} s="the compared parts" /><Tile l={comp} v={t.n ? w(t.c) : '—'} s="the same parts" c={COMP} />
        <Tile l="Difference" v={sg(t.d)} s={t.d == null ? '' : `${pc(t.pct)} · ${t.d > 0 ? 'ours heavier' : t.d < 0 ? 'ours lighter' : 'same'}`} c={tone(t.d)} />
        <Tile l="Plastic" v={sg(plastic?.d ?? null)} s={plastic?.n ? `${pc(plastic.pct)} · ${w(plastic.o)} / ${w(plastic.c)}` : 'no plastic part with both weights'} c={tone(plastic?.d ?? null)} />
        <Tile l="Imported parts" v={`${imp?.on || 0} / ${imp?.cn || 0}`} s={`${our} / ${comp}`} c="#7C3AED" />
      </div>
      <section className={card}>
        <b className="text-fs-15" style={{ color: NAVY }}>Commodity by commodity</b> <span className="text-fs-12 text-slate-500">click one for its parts</span>
        <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-sum-groups"><Head list={[['Commodity'], ['Compared', 1], [our, 1, NAVY], [comp, 1, COMP], [''], ['Difference', 1], ['%', 1]]} />
          <tbody>{S.groups.map((g) => (
            <React.Fragment key={g.k}>
              <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpen(open === g.k ? '' : g.k)} style={open === g.k ? { background: '#EFF6FF' } : undefined}>
                <td className="px-2 py-1.5 font-bold"><span className="inline-flex items-center gap-1">{open === g.k ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{g.k}</span></td><td className={`${N} text-slate-500`}>{g.n} of {g.parts}</td><td className={N}>{g.n ? w(g.o) : '—'}</td><td className={N}>{g.n ? w(g.c) : '—'}</td><td className="px-2 py-1.5"><Bars o={g.o} c={g.c} max={max} /></td><td className={`${N} font-extrabold`} style={{ color: tone(g.d) }}>{sg(g.d)}</td><td className={`${N} font-bold`} style={{ color: tone(g.d) }}>{pc(g.pct) || '—'}</td></tr>
              {open === g.k && <tr><td colSpan={7} className="bg-slate-50 px-2 py-2"><div className="overflow-x-auto"><PartRows rows={g.list} our={our} comp={comp} short /></div></td></tr>}
            </React.Fragment>))}
            <tr className="font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}><td className="px-2 py-1.5">Total</td><td className={N}>{t.n} of {t.parts}</td><td className={N}>{t.n ? w(t.o) : '—'}</td><td className={N}>{t.n ? w(t.c) : '—'}</td><td /><td className={N} style={{ color: tone(t.d) }}>{sg(t.d)}</td><td className={N} style={{ color: tone(t.d) }}>{pc(t.pct) || '—'}</td></tr></tbody></table></div>
      </section>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))' }}>
        <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>Plastic by material</b>
          <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-sum-mats"><Head list={[['Material'], [our, 1, NAVY], [comp, 1, COMP], ['Difference', 1], ['%', 1]]} />
            <tbody>{S.mats.map((m) => <tr key={m.k} className="border-b border-slate-100"><td className="px-2 py-1.5 font-bold">{m.k}</td><td className={N}>{m.on ? w(m.o) : '—'} <span className="text-fs-11 text-slate-400">({m.on})</span></td><td className={N}>{m.cn ? w(m.c) : '—'} <span className="text-fs-11 text-slate-400">({m.cn})</span></td><td className={`${N} font-extrabold`} style={{ color: tone(m.d) }}>{sg(m.d)}</td><td className={N} style={{ color: tone(m.d) }}>{pc(m.pct) || '—'}</td></tr>)}{!S.mats.length && <tr><td colSpan={5} className="px-2 py-3 text-center text-slate-500">Fill the weights of the moulded parts on both sides.</td></tr>}</tbody></table></div></section>
        <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>In-house · outsource · import</b>
          <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-sum-src"><Head list={[['Source'], [`${our} parts`, 1, NAVY], [`${comp} parts`, 1, COMP]]} />
            <tbody>{S.srcs.map((s) => <tr key={s.k} className="border-b border-slate-100"><td className="px-2 py-1.5 font-bold" style={s.k ? undefined : { color: '#94A3B8' }}>{s.name}</td><td className={N}>{s.on || '—'}</td><td className={N}>{s.cn || '—'}</td></tr>)}
              {S.from.map((f) => <tr key={`f${f.k}`} className="border-b border-slate-100"><td className="px-2 py-1 text-slate-600" style={{ paddingLeft: 26 }}>import from {f.k === 'Not written' ? <i>not written</i> : <b>{f.k}</b>}</td><td className={`${N} text-slate-600`}>{f.on || '—'}</td><td className={`${N} text-slate-600`}>{f.cn || '—'}</td></tr>)}</tbody></table></div>
          {S.moved.length > 0 && <div className="mt-2 text-fs-13"><b>Another source than ours:</b> {S.moved.slice(0, 12).map((r) => `${r.name} (${SRC[r.os]} / ${SRC[r.cs]})`).join(' · ')}{S.moved.length > 12 ? ` +${S.moved.length - 12}` : ''}</div>}</section>
      </div>
      {S.top.length > 0 && <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>Largest differences</b><div className="mt-2 overflow-x-auto"><PartRows rows={S.top} our={our} comp={comp} /></div></section>}
    </div>);
}

/** parts of a summary, one line each: material, source, weight of both, the difference, the readings that are out of spec */
export function PartRows({ rows: all, our, comp, short = false }) {
  const [more, setMore] = useState(false); const filled = short && !more ? all.filter((r) => r.ow > 0 || r.cw > 0 || r.cm || r.cs || (r.specs || []).length) : all; const rest = all.length - filled.length;
  const rows = filled;
  const L = [...rows].map((r) => ({ ...r, d: r.ow > 0 && r.cw > 0 ? r.ow * r.oq - r.cw * r.cq : null })).sort((a, b) => Math.abs(b.d ?? -1) - Math.abs(a.d ?? -1));
  const src = (s, f) => (s ? `${SRC[s]}${f ? ` · ${f}` : ''}` : f || '—'); const td = 'px-2 py-1';
  return (<>
    {L.length > 0 && <table className="w-full border-collapse bg-white text-fs-12" style={{ minWidth: 900 }}><Head list={[['Part'], [`${our}: material`, 0, NAVY], ['Source', 0, NAVY], ['Total g', 1, NAVY], [`${comp}: material`, 0, COMP], ['Source', 0, COMP], ['Total g', 1, COMP], ['Difference', 1], ['%', 1], ['Readings']]} />
      <tbody>{L.map((r) => { const rd = (r.specs || []).filter((x) => x.o || x.c); const c = r.cw * r.cq; return (
        <tr key={`${r.id}|${r.code}`} className="border-b border-slate-100"><td className={td}><b className="lp-nopill">{r.name}</b><div className="font-mono text-fs-11 text-slate-500">{r.code}</div></td><td className={td}>{r.om || '—'}</td><td className={td}>{src(r.os, r.of)}</td><td className={N}>{r.ow ? nf(r.ow * r.oq) : '—'}</td><td className={td}>{r.cm || '—'}</td><td className={td}>{src(r.cs, r.cf)}</td><td className={N}>{r.cw ? nf(c) : '—'}</td>
          <td className={`${N} font-extrabold`} style={{ color: tone(r.d) }}>{r.d == null ? '—' : sg(r.d)}</td><td className={N} style={{ color: tone(r.d) }}>{r.d == null || !c ? '—' : pc(r.d / c) || '0%'}</td>
          <td className={td} style={{ maxWidth: 320 }}>{rd.length ? rd.map((x, i) => { const s = specRow(x); return <span key={i} className="mr-2 inline-block whitespace-nowrap">{x.n} <b style={{ color: s.ok === false ? RED : NAVY }}>{x.o || '—'}</b> / <b style={{ color: s.cok === false ? RED : COMP }}>{x.c || '—'}</b> {x.u}</span>; }) : '—'}</td></tr>); })}</tbody></table>}
    {rest > 0 && <button type="button" onClick={() => setMore(true)} className="px-2 py-1.5 text-fs-12 font-bold underline" style={{ color: NAVY }}>{rest} parts not filled yet — show</button>}</>);
}
