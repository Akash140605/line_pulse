import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, PenLine, Save } from 'lucide-react';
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

/** how many of the parts are filled, as a small bar */
const Fill = ({ n, of, c }) => <span className="inline-flex items-center justify-end gap-2 whitespace-nowrap"><span aria-hidden style={{ width: 46, height: 6, borderRadius: 3, background: '#E2E8F0', display: 'inline-block', overflow: 'hidden' }}><span style={{ display: 'block', height: 6, width: `${of ? (n / of) * 100 : 0}%`, background: c }} /></span><span className="text-slate-600">{n}/{of}</span></span>;

export default function CcmSummary({ rows, our, comp, title = '', onSave = null, onFill = null, children = null }) {
  const S = useMemo(() => cmpSummary(rows), [rows]); const [open, setOpen] = useState('');
  const max = Math.max(1, ...S.groups.flatMap((g) => [g.oa, g.ca])), t = S.t, plastic = S.groups.find((g) => g.k === 'Plastic parts');
  const excel = () => downloadXlsx(buildXlsx(cmpSheets(rows, our, comp, title)), `CCM ${(title || `${our} vs ${comp}`).replace(/[^\w .-]+/g, ' ').trim()}.xlsx`);
  const Tile = ({ l, v, s, c = NAVY }) => <div className="rounded-lg border border-slate-200 bg-white px-3 py-2" style={{ borderTop: `3px solid ${c}` }}><div className="truncate text-fs-12 font-bold text-slate-500">{l}</div><div className="font-mono text-fs-20 font-extrabold" style={{ color: c, whiteSpace: 'nowrap' }}>{v}</div><div className="text-fs-12 text-slate-500">{s}</div></div>;
  const imp = S.srcs.find((x) => x.k === 'imp'); const mo = S.mats.reduce((x, m) => x + m.oa, 0), mc = S.mats.reduce((x, m) => x + m.ca, 0), half = t.n > 0 && (t.on > t.n || t.cn > t.n);
  return (
    <div className="flex flex-col gap-3" data-testid="ccm-summary">
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <div className="mr-auto"><b className="lp-nopill text-fs-16"><span style={{ color: NAVY }}>{our}</span> <span className="text-slate-400">vs</span> <span style={{ color: COMP }}>{comp}</span></b><div className="text-fs-12 text-slate-500">{t.n ? `The difference is of the ${t.n} parts that have both weights (${our} − ${comp}).` : t.on || t.cn ? `${t.on ? our : comp} is filled for ${t.on || t.cn} of ${t.parts} parts. The difference comes with the weights of ${t.on ? comp : our}.` : 'No weight is filled yet.'}</div></div>
        {children}
        {onFill && t.cn < t.on && <button type="button" onClick={onFill} className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: COMP }} data-testid="ccm-sum-fill"><PenLine size={14} /> Fill {comp}</button>}
        {onSave && <button type="button" onClick={onSave} className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: NAVY }} data-testid="ccm-sum-save"><Save size={14} /> Save comparison</button>}
        <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 text-fs-13 font-bold text-emerald-800" data-testid="ccm-sum-xl"><Download size={14} /> Excel</button>
      </section>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))' }} data-testid="ccm-sum-tiles">
        <Tile l={`${our} weight`} v={t.on ? w(t.oa) : '—'} s={`${t.on} of ${t.parts} parts filled`} /><Tile l={`${comp} weight`} v={t.cn ? w(t.ca) : '—'} s={`${t.cn} of ${t.parts} parts filled`} c={COMP} />
        <Tile l="Difference" v={sg(t.d)} s={t.d == null ? 'needs both weights' : `${pc(t.pct)} · ${t.d > 0 ? 'ours heavier' : t.d < 0 ? 'ours lighter' : 'same'} · ${t.n} parts`} c={tone(t.d)} />
{S.mats.filter((m) => m.k !== 'Not written').slice(0, 2).map((m) => <Tile key={m.k} l={`${m.k} (plastic)`} v={m.on ? w(m.oa) : '—'} s={<>{plastic?.oa ? `${((m.oa / plastic.oa) * 100).toFixed(1)}% of ${our}'s plastic` : ''}{m.cn ? <span style={{ color: COMP }}> · {comp} {w(m.ca)}</span> : null}</>} />)}
        <Tile l="Imported parts" v={`${imp?.on || 0} / ${imp?.cn || 0}`} s={`${our} / ${comp}`} c="#7C3AED" />
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))' }}>
        <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>Plastic by material</b>
          <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-sum-mats"><Head list={[['Material'], [`${our} (parts)`, 1, NAVY], ['Share', 1, NAVY], [`${comp} (parts)`, 1, COMP], ['Difference', 1], ['%', 1]]} />
            <tbody>{S.mats.map((m) => <tr key={m.k} className="border-b border-slate-100"><td className="px-2 py-1.5 font-bold" style={m.k === 'Not written' ? { color: '#B45309' } : undefined}>{m.k === 'Not written' ? 'Material not written' : m.k}</td><td className={N}>{m.on ? w(m.oa) : '—'} <span className="text-fs-11 text-slate-400">({m.on})</span></td><td className={N}><span className="inline-flex items-center gap-2"><span aria-hidden style={{ width: 60, height: 7, borderRadius: 4, background: '#EEF2F7', display: 'inline-block', overflow: 'hidden' }}><span style={{ display: 'block', height: 7, width: `${mo ? (m.oa / mo) * 100 : 0}%`, background: NAVY }} /></span>{mo ? `${((m.oa / mo) * 100).toFixed(1)}%` : '—'}</span></td><td className={N}>{m.cn ? w(m.ca) : '—'} <span className="text-fs-11 text-slate-400">({m.cn})</span></td><td className={`${N} font-extrabold`} style={{ color: tone(m.d) }}>{sg(m.d)}</td><td className={N} style={{ color: tone(m.d) }}>{pc(m.pct) || '—'}</td></tr>)}{S.mats.length > 1 && <tr className="font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}><td className="px-2 py-1.5">Total</td><td className={N}>{w(mo)}</td><td className={N}>{mo ? '100%' : '—'}</td><td className={N} style={{ color: COMP }}>{mc ? w(mc) : '—'}</td><td /><td /></tr>}{!S.mats.length && <tr><td colSpan={6} className="px-2 py-3 text-center text-slate-500">No weight of a plastic part is filled yet.</td></tr>}</tbody></table></div>
          {S.noMat.length > 0 && <details className="mt-2 text-fs-12 text-slate-600"><summary className="cursor-pointer font-bold" style={{ color: '#B45309' }}>{S.noMat.length} parts of {our} without a material</summary><div className="mt-1">{S.noMat.map((r) => `${r.name} (${nf(r.ow * r.oq)} g)`).join(' · ')}</div></details>}</section>
        <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>In-house · outsource · import</b>
          <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ccm-sum-src"><Head list={[['Source'], [`${our} parts`, 1, NAVY], ['Weight', 1, NAVY], [`${comp} parts`, 1, COMP], ['Weight', 1, COMP]]} />
            <tbody>{S.srcs.map((s) => <tr key={s.k} className="border-b border-slate-100"><td className="px-2 py-1.5 font-bold" style={s.k ? undefined : { color: '#94A3B8' }}>{s.name}</td><td className={N}>{s.on || '—'}</td><td className={N}>{s.o ? w(s.o) : '—'}</td><td className={N}>{s.cn || '—'}</td><td className={N}>{s.c ? w(s.c) : '—'}</td></tr>)}
              {S.from.map((f) => <tr key={`f${f.k}`} className="border-b border-slate-100"><td className="px-2 py-1 text-slate-600" style={{ paddingLeft: 26 }}>import from {f.k === 'Not written' ? <i>not written</i> : <b>{f.k}</b>}</td><td className={`${N} text-slate-600`}>{f.on || '—'}</td><td /><td className={`${N} text-slate-600`}>{f.cn || '—'}</td><td /></tr>)}</tbody></table></div>
          {S.moved.length > 0 && <div className="mt-2 text-fs-13"><b>Another source than ours:</b> {S.moved.slice(0, 12).map((r) => `${r.name} (${SRC[r.os]} / ${SRC[r.cs]})`).join(' · ')}{S.moved.length > 12 ? ` +${S.moved.length - 12}` : ''}</div>}</section>
      </div>
      <section className={card}>
        <b className="text-fs-15" style={{ color: NAVY }}>Commodity by commodity</b> <span className="text-fs-12 text-slate-500">click one for its parts</span>
        <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 860 }} data-testid="ccm-sum-groups"><Head list={[['Commodity'], [`${our} filled`, 1, NAVY], [`${our} weight`, 1, NAVY], [`${comp} filled`, 1, COMP], [`${comp} weight`, 1, COMP], [''], ['Compared', 1], ['Difference', 1], ['%', 1]]} />
          <tbody>{S.groups.map((g) => (
            <React.Fragment key={g.k}>
              <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpen(open === g.k ? '' : g.k)} style={open === g.k ? { background: '#EFF6FF' } : undefined}>
                <td className="px-2 py-1.5 font-bold"><span className="inline-flex items-center gap-1">{open === g.k ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{g.k}</span></td><td className={N}><Fill n={g.on} of={g.parts} c={NAVY} /></td><td className={`${N} font-bold`} style={{ color: NAVY }}>{g.on ? w(g.oa) : '—'}</td><td className={N}><Fill n={g.cn} of={g.parts} c={COMP} /></td><td className={`${N} font-bold`} style={{ color: COMP }}>{g.cn ? w(g.ca) : '—'}</td><td className="px-2 py-1.5"><Bars o={g.oa} c={g.ca} max={max} /></td><td className={`${N} text-slate-500`}>{g.n || '—'}</td><td className={`${N} font-extrabold`} style={{ color: tone(g.d) }}>{sg(g.d)}</td><td className={`${N} font-bold`} style={{ color: tone(g.d) }}>{pc(g.pct) || '—'}</td></tr>
              {open === g.k && <tr><td colSpan={9} className="bg-slate-50 px-2 py-2"><div className="overflow-x-auto"><PartRows rows={g.list} our={our} comp={comp} short /></div></td></tr>}
            </React.Fragment>))}
            <tr className="font-extrabold" style={{ background: '#E8EEF7', color: NAVY }}><td className="px-2 py-1.5">Total</td><td className={N}><Fill n={t.on} of={t.parts} c={NAVY} /></td><td className={N} data-testid="ccm-sum-oa">{t.on ? w(t.oa) : '—'}</td><td className={N}><Fill n={t.cn} of={t.parts} c={COMP} /></td><td className={N} style={{ color: COMP }}>{t.cn ? w(t.ca) : '—'}</td><td /><td className={N}>{t.n || '—'}</td><td className={N} style={{ color: tone(t.d) }}>{sg(t.d)}</td><td className={N} style={{ color: tone(t.d) }}>{pc(t.pct) || '—'}</td></tr></tbody></table></div>
        {half && <div className="mt-1 text-fs-12 text-slate-500">The weights are of all filled parts; the difference is only of the parts that have both, so it is not simply one total minus the other.</div>}
      </section>
      {S.top.length > 0 ? <section className={card}><b className="text-fs-15" style={{ color: NAVY }}>Largest differences</b><div className="mt-2 overflow-x-auto"><PartRows rows={S.top} our={our} comp={comp} /></div></section>
        : S.heavy.length > 0 && <section className={card} data-testid="ccm-sum-heavy"><b className="text-fs-15" style={{ color: NAVY }}>Heaviest parts of {our}</b> <span className="text-fs-12 text-slate-500">weigh these of {comp} first: they make {pc(S.heavy.reduce((a, r) => a + r.w, 0) / t.oa).replace('+', '')} of the filled weight</span>
          <div className="mt-2 grid gap-x-6 gap-y-1.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>{S.heavy.map((r) => <div key={r.id} className="flex items-center gap-2 text-fs-13"><span className="lp-nopill min-w-0 flex-1 truncate font-semibold" title={r.name}>{r.name}</span><span aria-hidden className="shrink-0" style={{ width: 110, height: 7, borderRadius: 4, background: '#EEF2F7' }}><span style={{ display: 'block', height: 7, borderRadius: 4, width: `${(r.w / S.heavy[0].w) * 100}%`, background: NAVY }} /></span><b className="shrink-0 text-right font-mono" style={{ width: 76 }}>{w(r.w)}</b></div>)}</div></section>}
    </div>);
}

/** parts of a summary, one line each: material, source, weight of both, the difference, the readings that are out of spec */
export function PartRows({ rows: all, our, comp, short = false }) {
  const [more, setMore] = useState(false); const filled = short && !more ? all.filter((r) => r.ow > 0 || r.cw > 0 || r.cm || r.cs || (r.specs || []).length) : all; const rest = all.length - filled.length;
  const rows = filled;
  const L = [...rows].map((r) => ({ ...r, d: r.ow > 0 && r.cw > 0 ? r.ow * r.oq - r.cw * r.cq : null })).sort((a, b) => (b.d == null ? -1 : Math.abs(b.d)) - (a.d == null ? -1 : Math.abs(a.d)) || b.ow * b.oq - a.ow * a.oq || b.cw * b.cq - a.cw * a.cq);
  const src = (s, f) => (s ? `${SRC[s]}${f ? ` · ${f}` : ''}` : f || '—'); const td = 'px-2 py-1';
  return (<>
    {L.length > 0 && <table className="w-full border-collapse bg-white text-fs-12" style={{ minWidth: 900 }}><Head list={[['Part'], [`${our}: material`, 0, NAVY], ['Source', 0, NAVY], ['Total g', 1, NAVY], [`${comp}: material`, 0, COMP], ['Source', 0, COMP], ['Total g', 1, COMP], ['Difference', 1], ['%', 1], ['Readings']]} />
      <tbody>{L.map((r) => { const rd = (r.specs || []).filter((x) => x.o || x.c); const c = r.cw * r.cq; return (
        <tr key={`${r.id}|${r.code}`} className="border-b border-slate-100"><td className={td}><b className="lp-nopill">{r.name}</b><div className="font-mono text-fs-11 text-slate-500">{r.code}</div></td><td className={td}>{r.om || '—'}</td><td className={td}>{src(r.os, r.of)}</td><td className={N}>{r.ow ? nf(r.ow * r.oq) : '—'}</td><td className={td}>{r.cm || '—'}</td><td className={td}>{src(r.cs, r.cf)}</td><td className={N}>{r.cw ? nf(c) : '—'}</td>
          <td className={`${N} font-extrabold`} style={{ color: tone(r.d) }}>{r.d == null ? '—' : sg(r.d)}</td><td className={N} style={{ color: tone(r.d) }}>{r.d == null || !c ? '—' : pc(r.d / c) || '0%'}</td>
          <td className={td} style={{ maxWidth: 320 }}>{rd.length ? rd.map((x, i) => { const s = specRow(x); return <span key={i} className="mr-2 inline-block whitespace-nowrap">{x.n} <b style={{ color: s.ok === false ? RED : NAVY }}>{x.o || '—'}</b> / <b style={{ color: s.cok === false ? RED : COMP }}>{x.c || '—'}</b> {x.u}</span>; }) : '—'}</td></tr>); })}</tbody></table>}
    {rest > 0 && <button type="button" onClick={() => setMore(true)} className="px-2 py-1.5 text-fs-12 font-bold underline" style={{ color: NAVY }}>{rest} parts not filled yet — show</button>}</>);
}
