import React from 'react';
import { hm, hm2, okFrom, watchFrom, planTargetOf, runTargetOf, goodOf, oleConfig, inQtyOf } from '../utils/ole';
import MesDrawer from './MesDrawer';
import { nf, Gauge, band } from './OleParts';

/*
 * A · P · Q of a total in the look of the Dixon MES (Production Management System): per factor its name ›, its %, the
 * formula, a bar, the figures behind it and its loss. Shared by Overall OLE (KPI panel, line tiles) and every drawer
 * (Day by day, the calendar's day / line / hour) — 19-11-2026: a drawer always shows all three, with 0 where nothing ran.
 */
const NAVY = 'text-[#1F3864]', HAIR = 'border-[#D4D4D4]', STRIP = 'bg-[#F3F3F3]/70';
const hrs = (min) => hm(Math.max(0, Number(min) || 0));
const FACT = [['A', 'Availability'], ['P', 'Performance'], ['Q', 'Quality']];
const weakOf = (t) => FACT.filter(([k]) => t?.[k] != null).sort((a, b) => t[a[0]] - t[b[0]])[0] || null;
const pc1 = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);
const tone = (v, k = null) => (v == null ? 'text-slate-500' : v >= okFrom(k) ? 'text-[#138A36]' : v >= watchFrom(k) ? 'text-[#9C5700]' : 'text-[#C00000]');   // the MES colours (19-11-2026)
// 19-11-2026: in words, not + / − — "Short 28" · "Excess 116" · "On target"
const signed = (v) => (v > 0 ? `+${nf(v)}` : v < 0 ? `−${nf(-v)}` : '0');   // 27-11-2026: + / −

/** nothing ran (or a figure is missing): every figure 0 instead of a dash (the drawers) */
export function zeroed(t) {
  const z = { ...(t || {}) };
  for (const k of ['A', 'P', 'Q', 'ole']) if (z[k] == null || !Number.isFinite(z[k])) z[k] = 0;
  for (const k of ['plannedMin', 'actualMin', 'lossMin', 'speedMin', 'qty', 'rejects', 'rework', 'dismantle', 'stdSec']) z[k] = Number(z[k]) || 0;
  return z;
}

/** one factor of the KPI panel: name ›, its %, the formula, a bar, the figures behind it and the loss */
/** 18-12-2026 (plant: "Loss ke saath P&L ₹ mein"): ₹ of a factor — a loss in red, a gain (P above 100 %) as profit in green */
export function PlText({ v, short = false, word = true }) {
  if (v == null || !Number.isFinite(v)) return <span className="text-[#777]">—</span>;
  const a = Math.abs(v), r = Math.round(a);
  if (r === 0) return <span className="text-[#555]">₹ 0</span>;
  const txt = short && a >= 1e5 ? `₹ ${(a / 1e5).toFixed(2)} L` : `₹ ${r.toLocaleString('en-IN')}`;
  return <span style={{ color: v > 0 ? '#C00000' : '#15803D' }} title={`${txt} ${v > 0 ? 'loss' : 'profit'}`}>{txt}{word ? ` ${v > 0 ? 'loss' : 'profit'}` : ''}</span>;   // inline: the green class is not in the built CSS
}

/** 18-12-2026 (plant: "P&L, target / actual UPH, UPPH, manpower sab sahi se dikhao"): the P&L of the lines and their output per
 * hour and per person — one strip of tiles (the whole period, the lines shown) */
export function PlStrip({ pl, compact = false }) {
  const n0 = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
  const n2 = (v) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));
  const tone = (t, a) => (t > 0 && a != null ? (a >= t ? '#15803D' : a >= t * 0.9 ? '#B45309' : '#C00000') : '#111');
  const lab = { fontSize: compact ? 10.5 : 11.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#5B6B7F' };
  const big = { fontSize: compact ? 15 : 20, fontWeight: 800, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' };
  const sm = { fontSize: compact ? 11.5 : 13, fontWeight: 600, color: '#555', fontVariantNumeric: 'tabular-nums' };
  const Tile = ({ k, label, children, flex = 1 }) => (
    <div data-testid={`pl-${k}`} style={{ flex: `${flex} 1 0`, minWidth: compact ? 92 : 120, background: '#fff', padding: compact ? '5px 8px' : '7px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={lab}>{label}</span>{children}
    </div>
  );
  const pair = (t, a, f) => (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ ...big, color: tone(t, a) }} title="Actual">{f(a)}</span>
      <span style={sm} title="Target">/ {f(t)} target</span>
    </div>
  );
  return (
    <div data-testid="kpi-pl-strip" style={{ display: 'flex', flexWrap: 'wrap', gap: 1, background: '#D4D4D4', borderTop: compact ? '1px solid #D4D4D4' : undefined }}>
      <Tile k="total" label={`P&L${pl.label ? ` · ${pl.label}` : ''}`} flex={1.6}>
        <span style={big} data-testid="kpi-pl-total"><PlText v={pl.total} short={compact} /></span>
        {!compact && <span style={sm}>A <PlText v={pl.A} short /> · P <PlText v={pl.P} short /> · Q <PlText v={pl.Q} short /></span>}
      </Tile>
      <Tile k="mp" label="Manpower"><span style={big}>{n0(pl.mp)}</span><span style={sm}>people (avg.)</span></Tile>
      <Tile k="uph" label="UPH · actual / target">{pair(pl.tgtUph, pl.achUph, n0)}</Tile>
      <Tile k="upph" label="UPPH · actual / target">{pair(pl.tgtUpph, pl.achUpph, n2)}</Tile>
    </div>
  );
}

/** 18-12-2026: the same figures in one line — for the head of a line card */
export function PlInline({ pl }) {
  const n0 = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
  const n2 = (v) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));
  const tone = (t, a) => (t > 0 && a != null ? (a >= t ? '#15803D' : a >= t * 0.9 ? '#B45309' : '#C00000') : '#111');
  const cell = (k, label, body) => (
    <span key={k} data-testid={`pli-${k}`} style={{ display: 'inline-flex', alignItems: 'baseline', gap: 5, whiteSpace: 'nowrap', background: '#fff', border: '1px solid #D4D4D4', borderRadius: 4, padding: '2px 8px' }}>
      <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: '#5B6B7F' }}>{label}</span>{body}
    </span>
  );
  const b = (v, c) => <b style={{ fontSize: 14, fontWeight: 800, color: c, fontVariantNumeric: 'tabular-nums' }}>{v}</b>;
  const t = (v) => <span style={{ fontSize: 12, fontWeight: 600, color: '#666', fontVariantNumeric: 'tabular-nums' }}>/ {v}</span>;
  return (
    <span className="lp-nopill flex min-w-0 flex-wrap items-center gap-1.5" data-testid="line-pl-inline">
      {cell('pl', 'P&L', <b style={{ fontSize: 14, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}><PlText v={pl.total} /></b>)}
      {cell('uph', 'UPH', <>{b(n0(pl.achUph), tone(pl.tgtUph, pl.achUph))}{t(n0(pl.tgtUph))}</>)}
      {cell('upph', 'UPPH', <>{b(n2(pl.achUpph), tone(pl.tgtUpph, pl.achUpph))}{t(n2(pl.tgtUpph))}</>)}
      {cell('mp', 'M/P', b(n0(pl.mp), '#111'))}
    </span>
  );
}

export function Factor({ k = null, name, value, formula, rows, lossName, loss, weak = false, compact = false, onOpen = null, pl }) {
  return (
    // sizes of the MES: full = name 14 · value 20 · rows 13 px; in a line tile = name 13 · value 15 · rows 12 px; rows 3 px apart
    // as the C8 MES (19-11-2026): a 3 px line of the factor's colour on top, the bar in 4 parts (25 · 50 · 75 %)
    <div className={`group lp-fac flex min-w-0 flex-col border-t-[3px] ${weak ? 'bg-[#F3F3F3]' : 'bg-white'} ${onOpen ? 'cursor-pointer transition-colors hover:bg-[#F5F9FE]' : ''}`} style={{ borderTopColor: value == null ? '#BFBFBF' : band(value, k) }}
      onClick={onOpen ? (e) => { if (!e.target.closest('button')) onOpen(); } : undefined} title={onOpen ? `${name} — open details` : undefined}>
      <div className={`flex min-w-0 flex-col ${compact ? 'gap-1.5 px-2.5 pt-2' : 'gap-2 px-3 pt-2.5 xl:px-3.5'} pb-2`}>
        {/* 02-12-2026 (plant: "the same format in every card"): name and % always on one line ("Performance 106.3%" wrapped onto two
            in a narrow card, so its rows sat lower than the other factors' rows) — a long name gives way (…) */}
        <div className={`flex items-center justify-between ${compact ? 'flex-nowrap gap-x-1' : 'gap-1.5'}`}>
          <button type="button" onClick={onOpen || undefined} disabled={!onOpen} className={`min-w-0 truncate text-left font-bold ${NAVY} ${compact ? 'lp-fac-name' : 'text-[calc(17px*var(--fs,1))]'} ${onOpen ? 'hover:underline' : ''}`} title={onOpen ? `${name} — details` : name}>
            {name} {onOpen && <span className="text-[#777] transition-transform group-hover:text-[#2E75B6]">›</span>}
          </button>
          <span className={`ml-auto shrink-0 font-bold leading-none tabular-nums ${tone(value, k)} ${compact ? 'lp-fac-val' : 'text-[calc(27px*var(--fs,1))]'}`}>{pc1(value)}</span>
        </div>
        {formula && !compact && <div className="flex min-w-0 items-baseline gap-1.5 text-mes-body text-[#444]"><i className="shrink-0 font-serif font-bold italic text-[#2E75B6]">ƒ</i><span className="min-w-0 truncate">{formula}</span></div>}
        <div className={`${compact ? 'h-2' : 'h-2.5'} relative w-full overflow-hidden rounded-[2px] bg-[#E5E7EB] shadow-[inset_0_1px_1px_rgba(15,29,36,0.08)]`}><div className="h-full rounded-[2px] transition-[width] duration-1000 ease-out" style={{ width: `${Math.min(100, (value ?? 0) * 100)}%`, background: band(value, k) }} />{[25, 50, 75].map((x) => <i key={x} aria-hidden className="absolute inset-y-0 w-[2px] bg-white/90" style={{ left: `calc(${x}% - 1px)` }} />)}</div>
      </div>
      <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'px-2.5 text-mes-body' : 'px-3 text-[calc(16px*var(--fs,1))] xl:px-3.5'} pb-1.5`}>
        {rows.map(([k, v, cls, sub, short]) => (
          // 02-12-2026 (plant: "the same format top to bottom in every screen"): every row the same height (they were
          // stretched to fill the column, so the 3 rows of Availability and the 4 of Quality sat at different heights)
          <div key={k} className={`flex items-center justify-between ${compact ? 'flex-nowrap gap-x-2' : 'gap-3'} ${sub ? 'border-t border-dashed border-[#E5E7EB]' : `border-t ${HAIR}`} `} style={{ height: compact ? 30 : 40 }}>
            {/* a part of the row above (sub): set in, smaller, with ↳ */}
            <span title={typeof k === 'string' ? k : undefined} className={`min-w-0 truncate leading-tight ${sub ? 'pl-3 text-[0.88em] text-[#555]' : 'text-[#333]'}`}>{sub && <span aria-hidden className="mr-1 text-[#999]">↳</span>}{compact && short ? <span title={k} className="whitespace-nowrap">{short}</span> : k}</span>
            <span className={`ml-auto shrink-0 text-right font-semibold tabular-nums ${cls || 'text-[#111]'}`}>{v}</span>
          </div>
        ))}
      </div>
      <div className={`mt-auto flex items-center justify-between gap-3 border-t ${HAIR} ${STRIP} ${compact ? 'px-2.5 py-1.5 text-mes-body' : 'lp-apq-foot px-3 text-[calc(16px*var(--fs,1))] xl:px-3.5'}`}>
        {compact
          // 26-11-2026: a narrow line tile says "Loss" (the tile is already named) — the whole name from 210 px (index.css)
          ? <span className="min-w-0 whitespace-nowrap font-semibold leading-tight text-[#111]"><span className="lp-fac-lf">{lossName}</span><span className="lp-fac-ls">Loss</span></span>
          : <span className="min-w-0 break-words font-semibold leading-tight text-[#111]">{lossName}</span>}
        {/* 18-12-2026 (plant: "percent ke saath hi ₹ mein, ek hi line mein"): the loss % and its ₹ (red loss, green profit) */}
        <span className="shrink-0 whitespace-nowrap font-bold tabular-nums text-[#111]">{pc1(loss)}{pl !== undefined && <span data-testid={`fac-pl-${k}`}> · <PlText v={pl} short={compact} word={!compact} /></span>}</span>
      </div>
    </div>
  );
}

/** 26-11-2026: the Quality formula as counted (OLE setup: rework counts — the default — or rejections only) */
const qFormula = () => (oleConfig().qMode === 'rej' ? '(Actual − Rejected) ÷ Actual Qty' : '(Actual − Rework) ÷ Actual Qty');
/** opens the stage-wise FPY window (StageFpyHost, mounted once on the page) */
export const openStages = (t) => { try { window.dispatchEvent(new CustomEvent('lp:stage-fpy', { detail: t })); } catch { /* old browser */ } };

/** Stage-wise FPY of a total: every stage, its defects, FPY = 1 − defects ÷ pieces made, RTY = product of the FPYs.
 * 27-11-2026: a click on a stage opens what it found — every defect, model, line and day / hour (rejected, rework, dismantled). */
const mergeBy = (a = [], b = []) => {
  const m = new Map(a.map((x) => [x.name, { ...x }]));
  for (const x of b) { const o = m.get(x.name) || { name: x.name, rej: 0, rwk: 0, dis: 0 }; o.rej += x.rej || 0; o.rwk += x.rwk || 0; o.dis += x.dis || 0; m.set(x.name, o); }
  return [...m.values()];
};
const big = (l) => l.sort((a, b) => (b.rej + b.rwk) - (a.rej + a.rwk));
const dmyOf = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const hrOf = (h) => `${String(h).padStart(2, '0')}:00–${String((Number(h) + 1) % 24).padStart(2, '0')}:00`;

function StageTable({ title, rows, total, label = (x) => x.name, testid }) {
  if (!rows?.length) return null;
  const max = Math.max(1, ...rows.map((x) => x.rej + x.rwk));
  return (
    <div className="mb-3" data-testid={testid}>
      <div className="mb-1 text-fs-13 font-extrabold uppercase tracking-wide text-[#1F3864]">{title}</div>
      <table className="w-full text-fs-14">
        <thead><tr className="bg-[#1F3864] text-left text-white">{[title.replace(/-wise$/, ''), 'Defect qty', 'Rejected', 'Rework', 'Dism.', 'Contribution'].map((h, i) => <th key={h} className={`px-2 py-1.5 font-bold ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((x, i) => {
            const n = x.rej + x.rwk;
            return (
              <tr key={x.name} className={`border-b border-[#E5E7EB] ${i % 2 ? 'bg-[#F8FAFC]' : ''}`}>
                <td className="px-2 py-1.5 font-semibold">{label(x)}</td>
                <td className="px-2 py-1.5 text-right font-mono font-bold text-[#C00000]">
                  <span className="inline-flex items-center justify-end gap-2"><span className="inline-block h-1.5 rounded-full bg-[#EB5757]/70" style={{ width: `${Math.max(4, (n / max) * 60)}px` }} />{nf(n)}</span></td>
                <td className="px-2 py-1.5 text-right font-mono">{x.rej ? nf(x.rej) : '—'}</td>
                <td className="px-2 py-1.5 text-right font-mono">{x.rwk ? nf(x.rwk) : '—'}</td>
                <td className="px-2 py-1.5 text-right font-mono">{x.dis ? nf(x.dis) : '—'}</td>
                <td className="px-2 py-1.5 text-right font-mono text-[#555]">{total > 0 ? `${Math.round((n / total) * 1000) / 10}%` : '—'}</td>
              </tr>);
          })}
        </tbody>
      </table>
    </div>
  );
}

export function StageFpyHost() {
  const [t, setT] = React.useState(null);
  const [sel, setSel] = React.useState(null);
  React.useEffect(() => { const on = (e) => { setSel(null); setT(e.detail || null); }; window.addEventListener('lp:stage-fpy', on); return () => window.removeEventListener('lp:stage-fpy', on); }, []);
  if (!t) return null;
  // the same stage written by its code on an entry ("FQC") and by its name in the setup: one row
  const byLab = new Map();
  for (const x of t.stages || []) {
    const k = String(x.label || x.name).trim().toUpperCase();
    const o = byLab.get(k) || { ...x, key: k, rej: 0, rwk: 0, dis: 0, defects: [], detail: { defects: [], models: [], lines: [], days: [], hours: [] } };
    o.rej += x.rej || 0; o.rwk += x.rwk || 0; o.dis += x.dis || 0; o.rty = o.rty || x.rty; o.defects = [...o.defects, ...(x.defects || [])].sort((p, q) => q.qty - p.qty);
    const d = x.detail || {};
    o.detail = { defects: big(mergeBy(o.detail.defects, d.defects)), models: big(mergeBy(o.detail.models, d.models)), lines: mergeBy(o.detail.lines, d.lines).sort((a, b) => Number(a.name) - Number(b.name)),
      days: mergeBy(o.detail.days, d.days).sort((a, b) => (a.name < b.name ? -1 : 1)), hours: mergeBy(o.detail.hours, d.hours).sort((a, b) => Number(a.name) - Number(b.name)) };
    byLab.set(k, o);
  }
  const st = [...byLab.values()].map((x) => ({ ...x, fpy: t.qty > 0 ? Math.max(0, 1 - (x.rej + x.rwk) / t.qty) : null }))
    .sort((a, b) => (b.rty === a.rty ? 0 : b.rty ? 1 : -1) || (a.fpy ?? 1) - (b.fpy ?? 1));
  const worst = st.filter((x) => x.rty && x.fpy != null).sort((a, b) => a.fpy - b.fpy)[0];
  const allBad = st.reduce((a, x) => a + x.rej + x.rwk, 0);
  const s = sel ? st.find((x) => x.key === sel) : null;
  if (s) {
    const n = s.rej + s.rwk, D = s.detail || {};
    const many = (l) => (l?.length || 0) > 1;
    return (
      <MesDrawer title={`${s.label || s.name} · ${t.title || 'Quality'}`} sub={`FPY ${yPct(s.fpy)} = 1 − ${nf(n)} defect qty ÷ ${nf(t.qty)} qty made`} onClose={() => setT(null)} onBack={() => setSel(null)}
        crumbs={[{ label: 'Stage-wise FPY', onClick: () => setSel(null) }, { label: s.label || s.name }]} label={`Stage ${s.label || s.name}`} width={60} fit minWidth={560}>
        <div className="p-2" data-testid="stage-detail">
          <div className="mb-3 grid grid-cols-3 gap-px overflow-hidden rounded border border-[#D4D4D4] bg-[#D4D4D4] text-center lp-stage-kpis">
            {[['Defect qty', nf(n), 'text-[#C00000]'], ['Rejected', nf(s.rej)], ['Rework', nf(s.rwk)], ['Dismantled', nf(s.dis)], ['FPY', yPct(s.fpy), 'text-[#0E6E2E]'], ['Of all defects', allBad > 0 ? `${Math.round((n / allBad) * 1000) / 10}%` : '—']].map(([k, v, c]) => (
              <div key={k} className="bg-white px-2 py-1.5"><div className="text-fs-12 font-semibold text-[#555]">{k}</div><div className={`font-mono text-fs-16 font-extrabold ${c || 'text-[#1F3864]'}`}>{v}</div></div>))}
          </div>
          {!n ? <p className="p-3 text-fs-14 text-[#555]">No defect written at this stage in this period — FPY 100%.</p> : (<>
            <StageTable title="Defect-wise" rows={D.defects} total={n} testid="stage-defects" />
            <StageTable title="Model-wise" rows={D.models} total={n} testid="stage-models" />
            {many(D.lines) && <StageTable title="Line-wise" rows={D.lines} total={n} label={(x) => `Line ${x.name}`} testid="stage-lines" />}
            {many(D.days) ? <StageTable title="Day-wise" rows={D.days} total={n} label={(x) => dmyOf(x.name)} testid="stage-days" />
              : <StageTable title="Hour-wise" rows={D.hours} total={n} label={(x) => hrOf(x.name)} testid="stage-hours" />}
          </>)}
        </div>
      </MesDrawer>
    );
  }
  return (
    <MesDrawer title={`Stage-wise FPY · ${t.title || 'Quality'}`} sub={`RTY ${yPct(t.rty)} = product of the FPY of the ${st.filter((x) => x.rty).length} stages · ${nf(t.qty)} qty made · click a stage for its details`} onClose={() => setT(null)} label="Stage-wise FPY" width={55} fit minWidth={520}>
      <div className="p-2" data-testid="stage-fpy">
        <div className="mb-2 grid grid-cols-3 gap-px overflow-hidden rounded border border-[#D4D4D4] bg-[#D4D4D4] text-center">
          {[['Qty made', nf(t.qty)], ['Right first time', `${nf(Math.max(0, (t.qty || 0) - (t.fpyBad || 0)))} qty · FPY ${yPct(fpyOf(t))}`], ['RTY', yPct(t.rty)]].map(([k, v]) => (
            <div key={k} className="bg-white px-2 py-1.5"><div className="text-fs-12 font-semibold text-[#555]">{k}</div><div className="font-mono text-fs-16 font-extrabold text-[#1F3864]">{v}</div></div>))}
        </div>
        {!st.length ? <p className="p-3 text-fs-14 text-[#555]">No stage set up and no defect written in this period.</p> : (
          <table className="w-full text-fs-14">
            <thead><tr className="bg-[#1F3864] text-left text-white">{['Stage', 'Defect qty', 'FPY', 'Top defect', ''].map((h, i) => <th key={h || i} className="px-2 py-1.5 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {st.map((x) => (
                <tr key={x.key} role="button" tabIndex={0} data-testid={`stage-row-${x.key}`} title={`${x.label || x.name}: every defect, model, line and day`}
                  onClick={() => setSel(x.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(x.key); } }}
                  className={`lp-stage-row cursor-pointer border-b border-[#E5E7EB] hover:bg-blue-50 ${worst && x.key === worst.key ? 'bg-red-50' : ''}`}>
                  <td className="px-2 py-1.5 font-semibold text-[#1F3864] underline decoration-dotted" style={{ textUnderlineOffset: 3 }}>{x.label || x.name}</td>
                  <td className={`px-2 py-1.5 text-right font-mono ${x.rej + x.rwk ? 'font-bold text-[#C00000]' : ''}`}>{nf(x.rej + x.rwk)}</td>
                  <td className="px-2 py-1.5 text-right font-mono font-bold text-[#0E6E2E]">{yPct(x.fpy)}</td>
                  <td className="px-2 py-1.5 text-[#555]">{x.defects?.[0] ? `${x.defects[0].name} (${nf(x.defects[0].qty)})` : '—'}</td>
                  <td className="w-6 px-1 py-1.5 text-right text-fs-16 font-bold text-[#1F3864]" aria-hidden="true">›</td>
                </tr>))}
            </tbody>
            <tfoot><tr className="bg-[#F3F3F3] font-bold"><td className="px-2 py-1.5">RTY</td><td className="px-2 py-1.5 text-right font-mono text-[#C00000]">{nf(t.fpyBad || 0)}</td><td className="px-2 py-1.5 text-right font-mono text-[#0E6E2E]">{yPct(t.rty)}</td><td colSpan={2} className="px-2 py-1.5 text-fs-12 font-semibold text-[#555]">FPY of each stage = 1 − its defects ÷ qty made · RTY = all stage FPYs multiplied{worst ? ` · weakest: ${worst.label || worst.name}` : ''}</td></tr></tfoot>
          </table>)}
      </div>
    </MesDrawer>
  );
}

/** FPY of a total: the page's own (stations) when given, else 1 − (rework + rejected) ÷ pieces */
const fpyOf = (t) => (t?.fpy != null ? t.fpy : t?.qty > 0 ? Math.max(0, 1 - ((t.rework || 0) + (t.rejects || 0)) / t.qty) : null);
const yPct = (v) => (v == null ? '—' : `${(Math.round(v * 10000) / 100).toFixed(2)}%`);
/** pieces right first time: made − defects (rework + rejected) */
const fpQty = (t) => Math.max(0, (t?.qty || 0) - (t?.fpyBad != null ? t.fpyBad : (t?.rework || 0) + (t?.rejects || 0)));

/** the figures behind A, P and Q of a total */
export function factorsOf(t, zero = false) {
  const target = planTargetOf(t) ?? (zero ? 0 : null);   // 25-11-2026: the HPR / SAWM KPI plan (run time: idle minutes out)
  // 08-12-2026 (plant testing): Plan Target Qty = the HPR's target (Performance % still on the run-time target)
  // 09-12-2026 (plant: "run time ke according hi dikhao plan target qty, 3 row hi rakho"): the run-time target is the
  // Plan Target Qty — Actual ÷ it = Performance %, Short / Excess against it
  // 14-12-2026 (plant: "yahan wala target Hourly Analysis se match hona chahiye"): Plan Target Qty = the shift plan of the
  // hours (the Target row of Hourly Analysis / HPR); Performance % stays Actual ÷ the run-time target, shown as its own row
  // when it differs (idle minutes take it below the shift plan)
  // 16-12-2026 (plant: "plan target run time ke according kr ke do"): Plan Target Qty = the target of the run time — the hour plans
  // × run time ÷ planned time (idle minutes out), the same target Performance % is worked on; the shift plan only as a tooltip
  const shiftT = Number(t?.shiftPlanQty) > 0 ? Math.round(t.shiftPlanQty) : null;
  const planT = runTargetOf(t) ?? shiftT ?? target;
  return [
    { k: 'A', name: 'Availability', value: t.A, formula: 'Run Time ÷ Planned Time', lossName: 'Availability Loss', loss: t.A == null ? null : 1 - t.A,
      rows: [['Planned Time', hrs(t.plannedMin)], ['Run Time', hrs(t.actualMin)], ['Idle Time', hm2(Math.max(0, Number(t.lossMin) || 0)), t.lossMin ? 'text-[#C00000]' : '']] },
    { k: 'P', name: 'Performance', value: t.P, formula: oleConfig().pMode === 'std' ? 'Std Time Of Output ÷ Run Time' : oleConfig().pMode === 'plan' ? 'Actual Qty ÷ Plan Target Qty (shift)' : 'Actual Qty ÷ Target Qty (run time)', lossName: 'Performance Loss', loss: t.P == null ? null : Math.max(0, 1 - t.P),
      // 08-12-2026 (plant: "only Plan Target, Actual and Short / Excess here"): three rows that add up — Actual Qty = the qty
      // Actual Qty = every piece (08–09 too), Short / Excess = Actual − Plan
      // 09-12-2026 (plant: "card 1,689 vs hour table 1,608 — match nahi"): the run-time target shown too when it differs —
      // Performance % = Actual ÷ it; Short / Excess stays against the Plan Target (as the HPR)
      rows: [['Plan Target Qty', planT == null ? '—' : <span key="pt" className="whitespace-nowrap" title={`Target for the run time ${hrs(t.actualMin)} (planned ${hrs(t.plannedMin)} − idle ${hm2(Math.max(0, Number(t.lossMin) || 0))})${shiftT != null ? ` · shift plan ${nf(shiftT)}` : ''}`}>{nf(planT)}</span>],
        ['Actual Qty', nf(t.qty)],
        // 16-12-2026 (plant: "08 se 09 wala extra production dikhana to hai, sb jgh"): the 08–09 pieces (no target) shown in Actual Qty
        ['Short / Excess', planT == null ? '—' : signed(inQtyOf(t) - planT), planT != null && inQtyOf(t) < planT ? 'text-[#C00000]' : 'text-[#138A36]'],
        // 14-12-2026 (plant: "yeh hatao"): no extra run-time row — three rows as before
      ] },
    // 23-11-2026: no rejection any more (a bad piece is reworked or dismantled) — the third row is the rework; an old
    // rejection still shows in its place when the period has one
    // 26-11-2026: the formula as it is counted — Good = Actual − Rework (− Rejected); setup "rejections only": Actual − Rejected
    { k: 'Q', name: 'Quality', value: t.Q, formula: qFormula(), lossName: 'Quality Loss', loss: t.Q == null ? null : 1 - t.Q,
      // 25-11-2026: Actual = Good + Rework (+ Rejected) — Good is what passed first time (the same "out" as the Q formula)
      // 26-11-2026: FPY / RTY in place of Good Qty (FPY = 1 − defects ÷ pieces; RTY = product of the stations' FPY,
      // from the page when it knows the stations — else '—')
      rows: [['Actual Qty', nf(t.qty)], ['Good Qty', nf(goodOf(t))],
        // 26-11-2026: RTY of the stages; a click opens every stage with its defects and FPY (RTY = their product)
        ['RTY', <button key="rty" type="button" data-testid="rty-open" onClick={(e) => { e.stopPropagation(); openStages(t); }}
          className="whitespace-nowrap rounded px-1 text-[#0E6E2E] underline decoration-dotted hover:bg-emerald-50" style={{ textUnderlineOffset: 3 }} title="Stage-wise FPY — RTY = FPY of every stage multiplied">
          {yPct(t.rty ?? fpyOf(t))} ›</button>, '', false, 'RTY'],
        // 26-11-2026: the rework and what became of it in ONE row — reworked / passed after rework / dismantled (88 / 70 / 18)
        // 02-12-2026: the label in short ("Rework [Passed + Dism.]" wrapped onto the RTY row in the day drawer) — the value's tooltip spells it out
        ['Rework [P + D]', <span key="r" className="whitespace-nowrap" title={`${nf(t.rework || 0)} reworked = ${nf(Math.max(0, (t.rework || 0) - (t.dismantle || 0)))} passed after rework + ${nf(t.dismantle || 0)} dismantled`}>
          <span className={t.rework ? 'text-[#C00000]' : ''}>{nf(t.rework || 0)}</span><span className="text-[#777]"> [</span>
          <span className={(t.rework || 0) > (t.dismantle || 0) ? 'text-[#0E6E2E]' : ''}>{nf(Math.max(0, (t.rework || 0) - (t.dismantle || 0)))}</span><span className="text-[#777]"> + </span>
          <span className={t.dismantle ? 'text-[#C00000]' : ''}>{nf(t.dismantle || 0)}</span><span className="text-[#777]">]</span></span>, '', false, 'Rework'], ...(t.rejects > 0 ? [['Rejected Qty', nf(t.rejects), 'text-[#C00000]']] : [])] },
  ];
}

/** the KPI panel of the plant (or one line): gauge | A | P | Q */
export function KpiPanel({ t: t0, onFactor = null, zero = false, gauge = 206, onOle = null, only = null, oleLabel = 'OLE', pl = null }) {
  const t = zero ? zeroed(t0) : t0;
  const F = factorsOf(t, zero);
  const w = weakOf(t);
  // 27-11-2026: a factor clicked (Availability / Performance / Quality): only its own meter and its figures
  const one = only ? F.find((f) => f.k === only) : null;
  if (one) {
    return (
      <div className="lp-kpi-only grid gap-px bg-[#D4D4D4]" data-testid={`kpi-only-${only}`}>
        <div className="flex min-w-0 flex-col items-center justify-center gap-1 border-t-[3px] bg-white px-3 py-2" style={{ borderTopColor: t[only] == null ? '#BFBFBF' : band(t[only], only) }}>
          <span className="text-mes-label font-bold uppercase tracking-[0.12em] text-[#777]">{one.name}</span>
          <Gauge value={t[only]} size={gauge} label="" />
          <span className="text-mes-label font-semibold text-[#555]">{one.formula}</span>
        </div>
        <Factor {...one} weak={false} onOpen={null} />
      </div>
    );
  }
  const plRow = pl && <div style={{ gridColumn: '1 / -1' }}><PlStrip pl={pl} /></div>;
  return (
    <div className="grid gap-px bg-[#D4D4D4] lg:grid-cols-[minmax(0,0.85fr)_repeat(3,minmax(0,1fr))]">
      {plRow}
      <div className="flex min-w-0 flex-col border-t-[3px] bg-white" style={{ borderTopColor: t.ole == null ? '#BFBFBF' : band(t.ole) }}>
        {/* the OLE gauge: a click opens its details from the right (when the page gives a drawer) */}
        <div role={onOle ? 'button' : undefined} tabIndex={onOle ? 0 : undefined} aria-label={onOle ? 'OLE — open the details' : undefined}
          onClick={onOle || undefined} onKeyDown={onOle ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOle(); } } : undefined}
          className={`flex flex-1 flex-col items-center justify-center gap-1 px-3 pb-1.5 pt-2 ${onOle ? 'cursor-pointer hover:bg-[#F5F9FE]' : ''}`}>
          <div className="flex items-center gap-1.5"><span className="text-mes-label font-bold uppercase tracking-[0.12em] text-[#777]">{oleLabel}</span></div>
          <Gauge value={t.ole} size={gauge} label="" />
        </div>
        <div className={`lp-apq-foot mt-auto flex flex-col items-center justify-center border-t ${HAIR} ${STRIP} px-2 text-center leading-tight`}>
          <div className={`whitespace-nowrap text-mes-body font-bold ${NAVY}`}>{oleLabel} = A × P × Q</div>
          <div className="text-mes-label font-semibold tabular-nums text-[#555]">{pc1(t.A)} × {pc1(t.P)} × {pc1(t.Q)}</div>
        </div>
      </div>
      {F.map((f) => <Factor key={f.k} {...f} weak={!!w && w[0] === f.k && t[f.k] < okFrom(f.k)} onOpen={onFactor ? () => onFactor(f.k) : null} pl={pl ? pl[f.k] : undefined} />)}
    </div>
  );
}

