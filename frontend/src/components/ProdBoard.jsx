import React from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { TARGET_GREY, achColor, achLegend } from '../utils/achieve';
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
const dm = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}`;
const GRID = '#E2E8F0', NAVY = '#1F3864', BLUE = '#2E75B6';
const tick = () => ({ fontSize: fs(12), fill: '#334155' });
const pctTone = (p, t = 100) => (p == null ? 'text-slate-500' : p >= t ? 'text-emerald-700' : p >= t * 0.85 ? 'text-amber-700' : 'text-red-700');
const gapTone = (g) => (g == null ? '' : g >= 0 ? 'text-emerald-700' : 'text-red-700');

function Panel({ id, sr, title, value, sub, children, wide = false }) {
  return (
    <section aria-label={title} data-testid={`prod-${id}`} className={`flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm ${wide ? 'xl:col-span-2' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="border-l-4 border-[#1F3864] pl-2 text-fs-15 font-extrabold text-[#1F3864]"><span className="mr-1 font-mono text-slate-400">{sr}</span>{title}</h3>
        {value != null && <span className="font-mono text-fs-20 font-extrabold tabular-nums text-slate-900">{value}</span>}
        {sub && <span className="text-fs-12 font-semibold text-slate-500">{sub}</span>}
      </div>
      {children}
    </section>
  );
}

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

/** grouped bars target (grey) vs actual (green / orange / red by % of target) */
function TvABars({ data, h = 220 }) {
  if (!data.length) return <Empty />;
  return (
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%" barGap={2}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} />
          <YAxis tick={tick()} tickLine={false} axisLine={false} width={48} />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,0.14)' }} isAnimationActive={false} content={<Tip rows={(r) => [['Target', nf(r.target)], ['Actual', nf(r.actual)], ['Gap', sg(r.target > 0 ? r.actual - r.target : null)], ['Achieved', p1(r.target > 0 ? (r.actual / r.target) * 100 : null)]]} />} />
          <Legend wrapperStyle={{ fontSize: fs(12) }} payload={achLegend('Target')} />
          <Bar dataKey="target" name="Target" fill={TARGET_GREY} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
          <Bar dataKey="actual" name="Actual" fill={NAVY} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={i} fill={achColor(r.actual, r.target, BLUE)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** a value per category against a target line */
function ValueBars({ data, target = null, fmt = d1, name, h = 200, color = BLUE }) {
  if (!data.length) return <Empty />;
  return (
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }} barCategoryGap="24%">
          <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="k" tick={tick()} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval={0} />
          <YAxis tick={tick()} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,0.14)' }} isAnimationActive={false} content={<Tip rows={(r) => [[name, fmt(r.v)], ...(target != null ? [['Target', fmt(target)]] : []), ...(r.extra || [])]} />} />
          {target != null && <ReferenceLine y={target} stroke="#64748B" strokeDasharray="5 4" label={{ value: `Target ${fmt(target)}`, position: 'insideTopRight', fontSize: fs(11), fill: '#475569' }} />}
          <Bar dataKey="v" name={name} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={i} fill={target != null && r.v != null ? achColor(r.v, target, color) : color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const Empty = () => <p className="rounded-md bg-slate-50 px-3 py-6 text-center text-fs-13 font-semibold text-slate-500">No data for this period</p>;

function Table({ cols, rows, foot = null, max = null }) {
  const shown = max ? rows.slice(0, max) : rows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-fs-13">
        <thead><tr className="border-b border-slate-200 text-left text-fs-12 text-slate-500">{cols.map((c) => <th key={c.k} className={`whitespace-nowrap px-2 py-1.5 font-bold ${c.r ? 'text-right' : ''}`}>{c.l}</th>)}</tr></thead>
        <tbody>{shown.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0">{cols.map((c) => <td key={c.k} className={`whitespace-nowrap px-2 py-1.5 ${c.r ? 'text-right font-mono tabular-nums' : ''} ${c.cls ? c.cls(r) : ''}`}>{c.f ? c.f(r) : r[c.k]}</td>)}</tr>)}</tbody>
        {foot && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-extrabold">{cols.map((c) => <td key={c.k} className={`whitespace-nowrap px-2 py-1.5 ${c.r ? 'text-right font-mono tabular-nums' : ''} ${c.cls ? c.cls(foot) : ''}`}>{c.f ? c.f(foot) : foot[c.k]}</td>)}</tr></tfoot>}
      </table>
      {max && rows.length > max && <p className="px-2 pt-1 text-fs-12 text-slate-500">{rows.length - max} more not shown — Model-wise tab shows all.</p>}
    </div>
  );
}

export default function ProdBoard({ B, only = null, targets = {} }) {
  if (!B) return null;
  const show = (id) => !only || only === id;
  const multiDay = B.days.length > 1;
  const T = B.total;
  const lineRows = B.lines.map((l) => ({ ...l, k: `Line ${l.line}` }));
  const tvaData = multiDay ? B.days.map((d) => ({ k: dm(d.date), title: d.date.split('-').reverse().join('-'), target: d.target, actual: d.inQty })) : lineRows.map((l) => ({ k: l.k, target: l.target, actual: l.inQty }));
  const hourData = B.hours.map((h) => ({ k: String(h.hour).padStart(2, '0'), title: `${String(h.hour).padStart(2, '0')}:00–${String(h.hour + 1).padStart(2, '0')}:00`, target: h.target, actual: h.target > 0 ? h.qty : 0, made: h.qty }));
  const effT = targets.lineeff ?? null, uphT = targets.uph ?? null, schT = targets.schedule ?? null;
  const hitN = B.hours.reduce((a, h) => a + h.hit, 0), hrN = B.hours.reduce((a, h) => a + h.n, 0);
  const schPl = B.schedule.reduce((a, s) => a + s.plan, 0), schMet = B.schedule.reduce((a, s) => a + s.met, 0);
  const lineCols = (extra) => [{ k: 'k', l: 'Line', cls: () => 'font-bold' }, ...extra];
  return (
    <div className={only ? 'flex flex-col gap-3' : 'grid gap-3 xl:grid-cols-2'}>
      {show('tva') && (
        <Panel id="tva" sr={1} title="Target vs Actual" value={p1(T.pct)} sub={`${nf(T.inQty)} of ${nf(T.target)} target · gap ${sg(T.gap)}${T.free > 0 ? ` · incl. ${nf(T.free)} made 08–09` : ''}`} wide={!only}>
          <TvABars data={tvaData} />
          <Table cols={lineCols([{ k: 'target', l: 'Target', r: 1, f: (r) => nf(r.target) }, { k: 'inQty', l: 'Actual', r: 1, f: (r) => nf(r.inQty) }, { k: 'gap', l: 'Gap', r: 1, f: (r) => sg(r.gap), cls: (r) => gapTone(r.gap) }, { k: 'pct', l: 'Achieved', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct)}` }, { k: 'free', l: 'of which 08–09', r: 1, f: (r) => (r.free > 0 ? nf(r.free) : '—') }])}
            rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
        </Panel>
      )}
      {show('hourly') && (
        <Panel id="hourly" sr={2} title="Hourly Production" value={p1(hrN ? (hitN / hrN) * 100 : null)} sub={`${hitN} of ${hrN} hours made their target${multiDay ? ' · hours added over the days' : ''}`}>
          <TvABars data={hourData} />
          <Table cols={[{ k: 'k', l: 'Hour', f: (r) => r.title, cls: () => 'font-bold' }, { k: 'target', l: 'Target', r: 1, f: (r) => (r.target > 0 ? nf(r.target) : '—') }, { k: 'made', l: 'Actual', r: 1, f: (r) => nf(r.made) }, { k: 'p', l: 'Achieved', r: 1, f: (r) => p1(r.target > 0 ? (r.actual / r.target) * 100 : null), cls: (r) => `font-bold ${pctTone(r.target > 0 ? (r.actual / r.target) * 100 : null)}` }, ...(multiDay || B.lines.length > 1 ? [{ k: 'hit', l: 'Hours hit', r: 1, f: (r) => { const h = B.hours.find((x) => String(x.hour).padStart(2, '0') === r.k); return h?.n ? `${h.hit} / ${h.n}` : '—'; } }] : [])]} rows={hourData} />
        </Panel>
      )}
      {show('shift') && (
        <Panel id="shift" sr={3} title="Shift-wise Production" value={nf(B.shifts.reduce((a, s) => a + s.qty, 0))} sub="qty per shift (KPI setup → Shifts)">
          {B.shifts.length > 1
            ? <ValueBars data={B.shifts.map((s) => ({ k: s.name, v: s.qty, extra: [['Share', p1(s.share * 100)], ['Per hour', d1(s.perHour)]] }))} name="Qty" fmt={nf} h={180} color={NAVY} />
            : <>
                <p className="rounded-md bg-amber-50 px-3 py-2 text-fs-12 font-semibold text-amber-900">One shift only{B.shifts[0] ? ` (${B.shifts[0].name})` : ''} — set the shifts (A, B, C with their times) in Setup → KPI setup → Shifts to split the qty. By line meanwhile:</p>
                <ValueBars data={lineRows.map((l) => ({ k: l.k, v: l.qty }))} name="Qty" fmt={nf} h={160} color={NAVY} />
              </>}
          <Table cols={[{ k: 'name', l: 'Shift', cls: () => 'font-bold' }, { k: 'qty', l: 'Qty', r: 1, f: (r) => nf(r.qty) }, { k: 'share', l: 'Share', r: 1, f: (r) => p1(r.share * 100) }, { k: 'hours', l: 'Hours run', r: 1, f: (r) => nf(r.hours) }, { k: 'perHour', l: 'Qty / hour', r: 1, f: (r) => d1(r.perHour) },
            ...B.lines.map((l) => ({ k: `l${l.line}`, l: `Line ${l.line}`, r: 1, f: (r) => nf(r.byLine?.[l.line] || 0) }))]} rows={B.shifts} />
        </Panel>
      )}
      {show('modelwise') && (
        <Panel id="modelwise" sr={4} title="Model-wise Production" value={nf(B.models.reduce((a, m) => a + m.qty, 0))} sub={`${B.models.filter((m) => m.qty > 0).length} models made · plan from the Assembly plan`} wide={!only}>
          <ValueBars data={B.models.filter((m) => m.qty > 0).slice(0, only ? 20 : 10).map((m) => ({ k: m.model.length > 12 ? `${m.model.slice(0, 11)}…` : m.model, title: m.model, v: m.qty, extra: [['Plan', nf(m.plan || null)], ['Share', p1(m.share * 100)]] }))} name="Qty" fmt={nf} h={220} color={NAVY} />
          <Table max={only ? null : 10} cols={[{ k: 'model', l: 'Model', cls: () => 'font-bold' }, { k: 'lines', l: 'Line', f: (r) => r.lines.join(', ') || '—' }, { k: 'plan', l: 'Plan', r: 1, f: (r) => (r.plan ? nf(r.plan) : '—') }, { k: 'qty', l: 'Actual', r: 1, f: (r) => nf(r.qty) }, { k: 'gap', l: 'Gap', r: 1, f: (r) => sg(r.gap), cls: (r) => gapTone(r.gap) }, { k: 'pct', l: 'Achieved', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct)}` }, { k: 'share', l: 'Share', r: 1, f: (r) => p1(r.share * 100) }]} rows={B.models} />
        </Panel>
      )}
      {show('lineeff') && (
        <Panel id="lineeff" sr={5} title="Line Efficiency %" value={p1(T.eff)} sub={`std time ${nf(T.std / 60)} min of ${nf(T.plannedMin)} min available${effT != null ? ` · target ${effT}%` : ''}`}>
          <ValueBars data={(multiDay ? B.days.map((d) => ({ k: dm(d.date), v: d.eff })) : lineRows.map((l) => ({ k: l.k, v: l.eff }))).map((r) => ({ ...r, v: r.v == null ? null : Math.round(r.v * 10) / 10 }))} target={effT} name="Efficiency %" />
          <Table cols={lineCols([{ k: 'std', l: 'Std time (min)', r: 1, f: (r) => nf(r.std / 60) }, { k: 'plannedMin', l: 'Available (min)', r: 1, f: (r) => nf(r.plannedMin) }, { k: 'eff', l: 'Efficiency', r: 1, f: (r) => p1(r.eff), cls: (r) => `font-bold ${pctTone(r.eff, effT ?? 85)}` }])} rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
        </Panel>
      )}
      {show('uph') && (
        <Panel id="uph" sr={6} title="UPH / Throughput" value={d1(T.uph)} sub={`${nf(T.qty)} qty in ${d1(T.actualMin / 60)} running h${uphT != null ? ` · target ${uphT}` : ''}`}>
          {B.hours.length > 1 ? (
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
          ) : <Empty />}
          <Table cols={lineCols([{ k: 'qty', l: 'Qty', r: 1, f: (r) => nf(r.qty) }, { k: 'h', l: 'Running h', r: 1, f: (r) => d1(r.actualMin / 60) }, { k: 'uph', l: 'UPH', r: 1, f: (r) => d1(r.uph), cls: (r) => `font-bold ${uphT != null ? pctTone(r.uph, uphT) : 'text-slate-900'}` }])} rows={lineRows} foot={lineRows.length > 1 ? { ...T, k: 'Total' } : null} />
        </Panel>
      )}
      {show('schedule') && (
        <Panel id="schedule" sr={7} title="Schedule Adherence" value={p1(schPl ? (schMet / schPl) * 100 : null)} sub={schPl ? `${nf(schMet)} of ${nf(schPl)} planned qty made model-wise · ${B.schedule.length} plan day(s)` : 'No Assembly plan for this period'} wide={!only}>
          {B.schedule.length === 0 ? <p className="rounded-md bg-slate-50 px-3 py-5 text-center text-fs-13 font-semibold text-slate-500">No Assembly plan for these days — enter it in Entry → Assembly plan (or the Supervisor desk) to see adherence model by model.</p>
            : <ValueBars data={B.schedule.map((s) => ({ k: dm(s.date), v: s.pct == null ? null : Math.round(s.pct * 10) / 10, extra: [['Planned', nf(s.plan)], ['Made to plan', nf(s.met)]] }))} target={schT} name="Adherence %" h={180} />}
          {B.schedule.length > 0 && <Table cols={[{ k: 'date', l: 'Day', f: (r) => r.date.split('-').reverse().join('-'), cls: () => 'font-bold' }, { k: 'plan', l: 'Planned', r: 1, f: (r) => nf(r.plan) }, { k: 'met', l: 'Made to plan', r: 1, f: (r) => nf(r.met) }, { k: 'pct', l: 'Adherence', r: 1, f: (r) => p1(r.pct), cls: (r) => `font-bold ${pctTone(r.pct, schT ?? 95)}` },
            { k: 'short', l: 'Models short of plan', f: (r) => (r.short.length ? r.short.slice(0, 3).map((x) => `${x.model} (L${x.line}) ${nf(x.made)}/${nf(x.plan)}`).join(' · ') + (r.short.length > 3 ? ` +${r.short.length - 3}` : '') : 'all made'), cls: (r) => (r.short.length ? 'whitespace-normal text-fs-12 text-red-800' : 'text-emerald-700') }]} rows={B.schedule} />}
        </Panel>
      )}
    </div>
  );
}
