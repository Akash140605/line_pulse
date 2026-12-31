import { dayAxis } from '../utils/dayAxis';
import { niceTicks } from '../utils/axisTicks';
import React, { useState } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { TARGET_GREY, ACH_GREEN, ACH_ORANGE, ACH_RED, ACH_ORANGE_FROM, achColor } from '../utils/achieve';
import { fs } from '../theme';

/**
 * ProdBoard (08-12-2026, plant: "production tab mein Target vs Actual, Hourly, Shift-wise, Model-wise, Line Efficiency,
 * UPH, Schedule Adherence proper dikhe — data to sara hai") — one panel per Production KPI: a chart and its table,
 * by day, line, hour, shift and model (utils/prodBoard.js). `only` = one KPI id (its own view), else every panel.
 */
const nf = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Math.round(Number(v)).toLocaleString('en-IN'));
const p1 = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`);
const d1 = (v) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(1));
const sg = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${nf(v)}`);
const dm = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const GRID = '#E2E8F0', NAVY = '#1F3864', BLUE = '#2E75B6', PLAN = '#8EA9CC';
const tick = () => ({ fontSize: fs(12), fill: '#334155' });
const pctTone = (p, t = 100) => (p == null ? 'text-slate-500' : p >= t ? 'text-emerald-700' : p >= t * 0.85 ? 'text-amber-700' : 'text-red-700');
const gapTone = (g) => (g == null ? '' : g >= 0 ? 'text-emerald-700' : 'text-red-700');

function Panel({ id, sr, title, value, sub, children, wide = false, bare = false }) {
  if (bare) return <div data-testid={`prod-${id}`} className="flex min-w-0 flex-col gap-2">{children}</div>;
  return (
    <section aria-label={title} data-testid={`prod-${id}`} className={`flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm ${wide ? 'xl:col-span-2' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="border-l-4 border-[#1F3864] pl-2 text-fs-15 font-extrabold text-[#1F3864]"><span className="mr-1 font-mono text-slate-400">{sr}</span>{title}</h3>
        {value != null && <span className="font-mono text-fs-20 font-extrabold tabular-nums text-slate-900">{value}</span>}
      </div>
      {children}
    </section>
  );
}

/** 09-12-2026 (plant: "legends lagao"): the legend of a chart, always on top of it — [label, colour, 'box' | 'line'] */
export function Key({ items }) {
  return (
    <ul aria-label="Legend" data-testid="chart-key" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-slate-50 px-2.5 py-1.5 text-fs-12 font-semibold text-slate-700">
      {items.map(([label, color, kind = 'box']) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          {kind === 'line' ? <span aria-hidden className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: color }} />
            : kind === 'dot' ? <span aria-hidden className="relative inline-block h-2.5 w-5"><span className="absolute inset-x-0 top-1/2 border-t-2" style={{ borderColor: color }} /><span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: color }} /></span>
              : <span aria-hidden className="inline-block h-3 w-3 rounded-sm" style={{ background: color }} />}
          {label}
        </li>
      ))}
    </ul>
  );
}
/** the actual bar's colours against what it is measured by */
const achKey = (of = 'target') => [[`Actual ≥ 100 % of ${of}`, ACH_GREEN], [`Actual ${ACH_ORANGE_FROM}–99 %`, ACH_ORANGE], [`Actual below ${ACH_ORANGE_FROM} %`, ACH_RED]];

function Tip({ active, payload, label, rows }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="min-w-[170px] rounded-md border border-slate-200 bg-white px-3 py-2 text-fs-12 shadow-lg">
      <div className="mb-1 font-bold text-slate-900">{r.title || label}</div>
      {rows(r).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><span className="text-slate-600">{k}</span><b className="font-mono text-slate-900">{v}</b></div>)}
    </div>
  );
}

/** grouped bars: Assembly plan (light navy, when there is one) · target (grey) · actual (green / orange / red by % of
 * `basis` — the Assembly plan when the row has one, else the target) */
function TvABars({ data, h = 230, targetName = 'Hour target', showTarget = true, slant = false }) {
  if (!data.length) return <Empty />;
  const hasPlan = data.some((r) => r.plan > 0);
  const ax = niceTicks(Math.max(...data.map((r) => Math.max(r.plan || 0, showTarget ? r.target || 0 : 0, r.actual || 0))), 4);   // 31-12-2026: round steps (0 · 5,000 · 10,000, not 3500 · 7000 · 10500)
  return (
    <>
      <Key items={[...(hasPlan ? [['Assembly plan', PLAN]] : []), ...(showTarget ? [[targetName, TARGET_GREY]] : []), ...achKey(hasPlan ? 'plan' : 'target'),
        ...(data.some((r) => !(r.plan > 0) && !(r.target > 0) && r.actual > 0) ? [[showTarget ? 'Actual without a target (08–09)' : 'Actual (not in the plan)', BLUE]] : [])]} />
      <div style={{ overflowX: 'auto' }}><div style={{ height: h, minWidth: data.length > 12 ? data.length * 26 : undefined }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: slant ? 34 : 0, bottom: 0 }} barCategoryGap="20%" barGap={2}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
            {slant ? <XAxis dataKey="k" tick={{ ...tick(), fontSize: fs(11) }} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} angle={-35} textAnchor="end" height={78} />
              : <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} {...dayAxis(data.map((r) => r.k))} />}
            <YAxis tick={tick()} tickLine={false} axisLine={false} width={52} domain={[0, ax.top]} ticks={ax.ticks} tickFormatter={nf} />
            <Tooltip cursor={{ fill: 'rgba(148,163,184,0.14)' }} isAnimationActive={false} content={<Tip rows={(r) => [
              ...(r.plan > 0 ? [['Assembly plan', nf(r.plan)], ['Achieved vs plan', p1((r.actual / r.plan) * 100)]] : []),
              ...(showTarget ? [[targetName, r.target > 0 ? nf(r.target) : '—']] : []), ['Actual', nf(r.actual)], ...(showTarget ? [['Gap to target', sg(r.target > 0 ? r.actual - r.target : null)], ['Achieved vs target', p1(r.target > 0 ? (r.actual / r.target) * 100 : null)]] : []), ...(r.extra || [])]} />} />
            {hasPlan && <Bar dataKey="plan" name="Assembly plan" fill={PLAN} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />}
            {showTarget && <Bar dataKey="target" name={targetName} fill={TARGET_GREY} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />}
            <Bar dataKey="actual" name="Actual" fill={NAVY} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false}>
              {data.map((r, i) => <Cell key={i} fill={achColor(r.actual, r.plan > 0 ? r.plan : r.target, BLUE)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div></div>
    </>
  );
}

/** a value per category against a target line */
function ValueBars({ data, target = null, fmt = d1, name, h = 200, color = BLUE, slant = false }) {
  if (!data.length) return <Empty />;
  const ax = niceTicks(Math.max(target || 0, ...data.map((r) => r.v || 0)), 4);
  return (
    <>
    <Key items={target != null ? [[`Target ${fmt(target)}`, '#64748B', 'line'], ...achKey('target').map(([l, c]) => [l.replace('Actual', name), c])] : [[name, color]]} />
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: slant ? 24 : 0, bottom: 0 }} barCategoryGap="24%">
          <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
          {slant ? <XAxis dataKey="k" tick={{ ...tick(), fontSize: fs(11) }} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} angle={-35} textAnchor="end" height={78} />
            : <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} {...dayAxis(data.map((r) => r.k))} />}
          <YAxis tick={tick()} tickLine={false} axisLine={false} width={48} domain={[0, ax.top]} ticks={ax.ticks} tickFormatter={(v) => v.toLocaleString('en-IN')} />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,0.14)' }} isAnimationActive={false} content={<Tip rows={(r) => [[name, fmt(r.v)], ...(target != null ? [['Target', fmt(target)]] : []), ...(r.extra || [])]} />} />
          {target != null && <ReferenceLine y={target} stroke="#64748B" strokeDasharray="5 4" label={{ value: `Target ${fmt(target)}`, position: 'insideTopRight', fontSize: fs(11), fill: '#475569' }} />}
          <Bar dataKey="v" name={name} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={i} fill={target != null && r.v != null ? achColor(r.v, target, color) : color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
    </>
  );
}

/** 09-12-2026: one bar per category, stacked by series (shift-wise: a bar per line, a part per shift) */
const STACK = [NAVY, BLUE, PLAN, TARGET_GREY, '#0F766E', '#7C3AED'];
function StackBars({ data, keys, h = 200 }) {
  if (!data.length) return <Empty />;
  const ax = niceTicks(Math.max(...data.map((r) => keys.reduce((a, k) => a + (r[k] || 0), 0))), 4);
  return (
    <>
      <Key items={keys.map((k, i) => [k, STACK[i % STACK.length]])} />
      <div style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} {...dayAxis(data.map((r) => r.k))} />
            <YAxis tick={tick()} tickLine={false} axisLine={false} width={52} domain={[0, ax.top]} ticks={ax.ticks} tickFormatter={nf} />
            <Tooltip cursor={{ fill: 'rgba(148,163,184,0.14)' }} isAnimationActive={false} content={<Tip rows={(r) => [...keys.map((k) => [k, nf(r[k] || 0)]), ['Total', nf(keys.reduce((a, k) => a + (r[k] || 0), 0))]]} />} />
            {keys.map((k, i) => <Bar key={k} dataKey={k} stackId="s" fill={STACK[i % STACK.length]} maxBarSize={48} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

const Empty = () => <p className="rounded-md bg-slate-50 px-3 py-6 text-center text-fs-13 font-semibold text-slate-500">No data for this period</p>;

function Table({ cols, rows, foot = null, max = null }) {
  const [all, setAll] = useState(false);
  const shown = max && !all ? rows.slice(0, max) : rows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-fs-13">
        <thead><tr className="border-b border-slate-200 text-left text-fs-12 text-slate-500">{cols.map((c) => <th key={c.k} className={`whitespace-nowrap px-2 py-1.5 font-bold ${c.r ? 'text-right' : ''}`}>{c.l}</th>)}</tr></thead>
        <tbody>{shown.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0">{cols.map((c) => <td key={c.k} className={`whitespace-nowrap px-2 py-1.5 ${c.r ? 'text-right font-mono tabular-nums' : ''} ${c.cls ? c.cls(r) : ''}`}>{c.f ? c.f(r) : r[c.k]}</td>)}</tr>)}</tbody>
        {foot && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-extrabold">{cols.map((c) => <td key={c.k} className={`whitespace-nowrap px-2 py-1.5 ${c.r ? 'text-right font-mono tabular-nums' : ''} ${c.cls ? c.cls(foot) : ''}`}>{c.f ? c.f(foot) : foot[c.k]}</td>)}</tr></tfoot>}
      </table>
      {max && rows.length > max && <button type="button" onClick={() => setAll((v) => !v)} className="mx-2 mt-1 text-fs-13 font-bold text-blue-700 hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </div>
  );
}

export default function ProdBoard({ B, only = null, targets = {}, bare = false }) {
  if (!B) return null;
  const show = (id) => !only || only === id;
  const multiDay = B.days.length > 1;
  const T = B.total;
  const lineRows = B.lines.map((l) => ({ ...l, k: `Line ${l.line}` }));
  const tvaData = multiDay ? B.days.map((d) => ({ k: dm(d.date), title: d.date.split('-').reverse().join('-'), plan: d.aplan || 0, target: d.target, actual: d.inQty })) : lineRows.map((l) => ({ k: l.k, plan: l.aplan || 0, target: l.target, actual: l.inQty }));
  const hasPlan = T.aplan > 0;
  const tvaPct = hasPlan ? T.pctPlan : T.pct;
  const hourData = B.hours.map((h) => ({ k: String(h.hour).padStart(2, '0'), title: `${String(h.hour).padStart(2, '0')}:00–${String(h.hour + 1).padStart(2, '0')}:00`, target: h.target, actual: h.qty, made: h.qty }));
  const effT = targets.lineeff ?? null, schT = targets.schedule ?? null;
  // 26-12-2026: without a UPH target in KPI setup, the target UPH of the UPH page = the day's target ÷ the planned hours
  const uphOf = (o) => o.uphTgt ?? null;
  const uphSet = targets.uph ?? null, uphT = uphSet ?? (uphOf(T) == null ? null : Math.round(uphOf(T) * 10) / 10);
  const uphLbl = uphSet != null ? `Target ${uphSet}` : `Target UPH ${uphT}`;
  const hitN = B.hours.reduce((a, h) => a + h.hit, 0), hrN = B.hours.reduce((a, h) => a + h.n, 0);
  const schPl = B.schedule.reduce((a, s) => a + s.plan, 0), schMet = B.schedule.reduce((a, s) => a + s.met, 0);
  const lineCols = (extra) => [{ k: 'k', l: 'Line', cls: () => 'font-bold' }, ...extra];
  return (
    <div className={only ? 'flex flex-col gap-3' : 'grid gap-3 xl:grid-cols-2'}>
      {show('tva') && (
        <Panel bare={bare} id="tva" sr={1} title="Target vs Actual" value={p1(tvaPct)} wide={!only}
          sub={`${nf(T.inQty)} made of ${nf(hasPlan ? T.basis : T.target)} ${hasPlan ? 'planned' : 'hour target'}${hasPlan && T.target > 0 ? ` · vs hour target ${nf(T.target)}: ${p1(T.pct)}` : ''}`}>
          <TvABars data={tvaData} />
          <Table cols={lineCols([
            ...(hasPlan ? [{ k: 'basis', l: B.noPlanDays?.length ? 'Plan' : 'Assembly plan', r: 1, f: (r) => (r.basis > 0 ? nf(r.basis) : '—') }] : []),
            { k: 'target', l: 'Hour target', r: 1, f: (r) => nf(r.target) }, { k: 'inQty', l: 'Actual', r: 1, f: (r) => nf(r.inQty) },
            ...(hasPlan ? [{ k: 'pctPlan', l: 'vs plan', r: 1, f: (r) => p1(r.pctPlan), cls: (r) => `font-bold ${pctTone(r.pctPlan)}` }] : []),
            { k: 'gap', l: 'Gap to target', r: 1, f: (r) => sg(r.gap), cls: (r) => gapTone(r.gap) }, { k: 'pct', l: 'vs target', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct)}` }])}
            rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
          {hasPlan && B.noPlanDays?.length > 0 && <p className="px-2 pt-1 text-fs-12 font-semibold text-amber-800" data-testid="tva-noplan">No Assembly plan on {B.noPlanDays.slice(0, 6).map((d) => d.split('-').reverse().join('-')).join(', ')}{B.noPlanDays.length > 6 ? ` and ${B.noPlanDays.length - 6} more days` : ''} — the hour target counts as the plan of {B.noPlanDays.length === 1 ? 'that day' : 'those days'}.</p>}
        </Panel>
      )}
      {show('hourly') && (
        <Panel bare={bare} id="hourly" sr={2} title="Hourly Production" value={p1(hrN ? (hitN / hrN) * 100 : null)} sub={`${hitN} of ${hrN} hours made their target${multiDay ? ' · hours added over the days' : ''}`}>
          <TvABars data={hourData} targetName="Hour target" />
          <Table cols={[{ k: 'k', l: 'Hour', f: (r) => r.title, cls: () => 'font-bold' }, { k: 'target', l: 'Target', r: 1, f: (r) => (r.target > 0 ? nf(r.target) : '—') }, { k: 'made', l: 'Actual', r: 1, f: (r) => nf(r.made) }, { k: 'p', l: 'Achieved', r: 1, f: (r) => p1(r.target > 0 ? (r.actual / r.target) * 100 : null), cls: (r) => `font-bold ${pctTone(r.target > 0 ? (r.actual / r.target) * 100 : null)}` }, ...(multiDay || B.lines.length > 1 ? [{ k: 'hit', l: 'Hours hit', r: 1, f: (r) => { const h = B.hours.find((x) => String(x.hour).padStart(2, '0') === r.k); return h?.n ? `${h.hit} / ${h.n}` : '—'; } }] : [])]} rows={hourData} />
        </Panel>
      )}
      {show('shift') && (
        <Panel bare={bare} id="shift" sr={3} title="Shift-wise Production" value={nf(B.shifts.reduce((a, s) => a + s.qty, 0))} sub="qty per shift (KPI setup → Shifts)">
          <StackBars keys={B.shifts.map((x) => x.name)} data={B.lines.map((l) => ({ k: `Line ${l.line}`, ...Object.fromEntries(B.shifts.map((x) => [x.name, x.byLine?.[l.line] || 0])) }))} />
          {B.shifts.filter((x) => x.name !== 'Before shift' && x.name !== 'After shift' && x.name !== 'Day').length < 2 && <p className="rounded-md bg-amber-50 px-3 py-2 text-fs-12 font-semibold text-amber-900">One shift in KPI setup → Shifts{B.shifts[0] ? '' : ''} — add the other shifts (B, C with their times) there to split the qty shift by shift.</p>}
          <Table cols={[{ k: 'name', l: 'Shift', cls: () => 'font-bold' }, { k: 'qty', l: 'Qty', r: 1, f: (r) => nf(r.qty) }, { k: 'share', l: 'Contribution', r: 1, f: (r) => p1(r.share * 100) }, { k: 'hours', l: 'Hours run', r: 1, f: (r) => nf(r.hours) }, { k: 'perHour', l: 'Qty / hour', r: 1, f: (r) => d1(r.perHour) },
            ...B.lines.map((l) => ({ k: `l${l.line}`, l: `Line ${l.line}`, r: 1, f: (r) => nf(r.byLine?.[l.line] || 0) }))]} rows={B.shifts} />
        </Panel>
      )}
      {show('modelwise') && (
        <Panel bare={bare} id="modelwise" sr={4} title="Model-wise Production" value={nf(B.models.reduce((a, m) => a + m.qty, 0))} sub={`${B.models.filter((m) => m.qty > 0).length} models made · plan from the Assembly plan`} wide={!only}>
          <TvABars showTarget={false} slant h={300} data={B.models.filter((m) => m.qty > 0 || m.plan > 0).slice(0, only ? 20 : 10).map((m) => ({ k: m.model.length > 16 ? `${m.model.slice(0, 15)}…` : m.model, title: m.model, plan: m.plan || 0, target: 0, actual: m.qty, extra: [['Contribution', p1(m.share * 100)]] }))} />
          <Table max={15} cols={[{ k: 'model', l: 'Model', cls: () => 'font-bold' }, { k: 'lines', l: 'Line', f: (r) => r.lines.join(', ') || '—' }, { k: 'plan', l: 'Plan', r: 1, f: (r) => (r.plan ? nf(r.plan) : '—') }, { k: 'qty', l: 'Actual', r: 1, f: (r) => nf(r.qty) }, { k: 'gap', l: 'Gap', r: 1, f: (r) => sg(r.gap), cls: (r) => gapTone(r.gap) }, { k: 'pct', l: 'Achieved', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct)}` }, { k: 'share', l: 'Contribution', r: 1, f: (r) => p1(r.share * 100) }]} rows={B.models} />
        </Panel>
      )}
      {show('lineeff') && (
        <Panel bare={bare} id="lineeff" sr={5} title="Line Efficiency %" value={p1(T.eff)} sub={`std time ${nf(T.std / 60)} min of ${nf(T.plannedMin)} min available${effT != null ? ` · target ${effT}%` : ''}`}>
          <ValueBars data={(multiDay ? B.days.map((d) => ({ k: dm(d.date), v: d.eff })) : lineRows.map((l) => ({ k: l.k, v: l.eff }))).map((r) => ({ ...r, v: r.v == null ? null : Math.round(r.v * 10) / 10 }))} target={effT} name="Efficiency %" />
          <Table cols={lineCols([{ k: 'std', l: 'Std time (min)', r: 1, f: (r) => nf(r.std / 60) }, { k: 'plannedMin', l: 'Available (min)', r: 1, f: (r) => nf(r.plannedMin) }, { k: 'eff', l: 'Efficiency', r: 1, f: (r) => p1(r.eff), cls: (r) => `font-bold ${pctTone(r.eff, effT ?? 85)}` }])} rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
        </Panel>
      )}
      {show('uph') && (
        <Panel bare={bare} id="uph" sr={6} title="UPH" value={d1(T.uph)} sub={`${nf(T.uphQ)} qty in ${d1(T.uphH)} planned h${uphT != null ? ` · ${uphSet != null ? `target ${uphSet}` : `target UPH ${uphT}`}` : ''}`}>
          {B.hours.length > 1 ? (
            <>
            <Key items={[['UPH by hour of the day', BLUE, 'dot'], ...(uphT != null ? [[uphLbl, '#64748B', 'line']] : [])]} />
            <div style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={B.hours.map((h) => ({ k: String(h.hour).padStart(2, '0'), v: h.uph == null ? null : Math.round(h.uph * 10) / 10 }))} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} />
                  <YAxis tick={tick()} tickLine={false} axisLine={false} width={44} />
                  <Tooltip isAnimationActive={false} content={<Tip rows={(r) => [['UPH', d1(r.v)]]} />} />
                  {uphT != null && <ReferenceLine y={uphT} stroke="#64748B" strokeDasharray="5 4" />}
                  <Line dataKey="v" name="UPH by hour" stroke={BLUE} strokeWidth={2} dot={{ r: 4 }} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            </>
          ) : <Empty />}
          <Table cols={lineCols([{ k: 'qty', l: 'Qty', r: 1, f: (r) => nf(r.uphQ) }, { k: 'h', l: 'Planned h', r: 1, f: (r) => d1(r.uphH) }, ...(uphSet == null ? [{ k: 'uphT', l: 'Target UPH', r: 1, f: (r) => d1(uphOf(r)) }] : []), { k: 'uph', l: 'UPH', r: 1, f: (r) => d1(r.uph), cls: (r) => `font-bold ${(uphSet ?? uphOf(r)) != null ? pctTone(r.uph, uphSet ?? uphOf(r)) : 'text-slate-900'}` }])} rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
        </Panel>
      )}
      {show('schedule') && (
        <Panel bare={bare} id="schedule" sr={7} title="Schedule Adherence" value={p1(schPl ? (schMet / schPl) * 100 : null)} sub={schPl ? `${nf(schMet)} of ${nf(schPl)} planned qty made model-wise · ${B.schedule.length} plan day(s)` : 'No Assembly plan for this period'} wide={!only}>
          {B.schedule.length === 0 ? <p className="rounded-md bg-slate-50 px-3 py-5 text-center text-fs-13 font-semibold text-slate-500">No Assembly plan for these days — enter it in Entry → Assembly plan (or the Supervisor desk) to see adherence model by model.</p>
            : <ValueBars data={(B.schedule.length > 1 ? B.schedule.map((s) => ({ k: dm(s.date), title: s.date.split('-').reverse().join('-'), v: s.pct, plan: s.plan, met: s.met })) : (B.scheduleLines || []).map((s) => ({ k: `Line ${s.line}`, v: s.pct, plan: s.plan, met: s.met })))
                .map((r) => ({ ...r, v: r.v == null ? null : Math.round(r.v * 10) / 10, extra: [['Planned', nf(r.plan)], ['Made to plan', nf(r.met)]] }))} target={schT} name="Adherence %" h={200} />}
          {B.schedule.length > 0 && <Table cols={[{ k: 'date', l: 'Day', f: (r) => r.date.split('-').reverse().join('-'), cls: () => 'font-bold' }, { k: 'plan', l: 'Planned', r: 1, f: (r) => nf(r.plan) }, { k: 'met', l: 'Made to plan', r: 1, f: (r) => nf(r.met) }, { k: 'pct', l: 'Adherence', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct, schT ?? 95)}` },
            { k: 'short', l: 'Models short of plan', f: (r) => (r.short.length ? r.short.slice(0, 3).map((x) => `${x.model} (L${x.line}) ${nf(x.made)}/${nf(x.plan)}`).join(' · ') + (r.short.length > 3 ? ` +${r.short.length - 3}` : '') : 'all made'), cls: (r) => (r.short.length ? 'whitespace-normal text-fs-12 text-red-800' : 'text-emerald-700') }]} rows={B.schedule} />}
        </Panel>
      )}
    </div>
  );
}
