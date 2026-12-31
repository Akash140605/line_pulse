import { thinLabel } from '../utils/thinLabel';
import React, { useMemo, useRef, useState } from 'react';
import { pctTicks } from '../utils/axisTicks';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList, Cell, ReferenceLine, ComposedChart, Line } from 'recharts';
import { FileSpreadsheet } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, p2, useOleData, useOleLines, groupNameOf, companyOf, CompanyCell, plantOf } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { oleRange, okFrom, watchFrom, hm, hm2, fx } from '../utils/ole';
import { Pareto, Donut, DeptDrawer, withDept, NoDeptNote, deptRowsOf } from './OleFocusPage';
import { availDash, perfDash, modelHours, filterPerfModels, PERF_MODEL_F0 } from '../utils/factorDash';
import MesDrawer from '../components/MesDrawer';
import { exportPanel } from '../utils/domExcel';
import { fs } from '../theme';
import { ct1 } from '../utils/ct';
import { Sparkline, DataBar } from '../components/PbiParts';

import { useSharedState } from '../utils/sharedFilter';
/**
 * 26-11-2026: Availability dashboard and Performance dashboard — one page each, in the look of the Quality dashboard:
 * KPI tiles, line × day, day by day against the target, line by line, the reasons / models, line × hour of the day.
 * Same figures as OLE Overview and the Availability / Performance pages (utils/factorDash.js).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4';
const NAVY = '#1F3864', GRID = '#E2E8F0';
const tick = () => ({ fontSize: fs(12), fill: '#334155' });
const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-left text-fs-12 font-extrabold text-slate-700';
const td = 'border-b border-slate-100 px-2 py-1.5';
const pct = (v, d = 1) => (v == null ? '—' : `${fx(v, d)}%`);
const hh = (min) => (min == null ? '—' : `${(Math.round(min / 0.6) / 100).toFixed(2)} h`);   // 01-12-2026: rounded as Plant Efficiency rounds (10.45 h → 10.5 h)
// under an hour in minutes (a slow model loses minutes, not hours)
// 22-12-2026 (plant: "isko sahi kro, . ke bad one digit"): under an hour in minutes with one decimal (0.7 min, not 0 min); an hour or more in hours, one decimal
const dur = (min) => (min == null ? '—' : min < 60 ? `${(Math.round(min * 10) / 10).toFixed(1)} min` : `${(min / 60).toFixed(1)} h`);
const sec = (s) => (s == null ? '—' : `${ct1(s)}s`);   // 01-12-2026: always one digit after the point (24.0s)
const signed = (v) => (v == null ? '—' : v > 0 ? `+${nf(v)}` : v < 0 ? `−${nf(-v)}` : '0');   // 27-11-2026: + / − (colour shows excess / short)
const LineName = ({ l }) => <span className="lp-linepill whitespace-nowrap font-bold">Line {l}</span>;   // 18-12-2026 (plant: "C8 hatao, oval mein")

// 30-11-2026: Power BI–style KPI card — status stripe, the number, the day-by-day sparkline (sub text stays hidden, as asked)
function Tile({ name, value, sub, tone = 'text-slate-900', testid, spark = null, status = null }) {
  return (
    <div data-testid={testid} className={`lp-tile lp-pbi-card min-w-0 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm ${status ? `lp-st-${status}` : ''}`} title={typeof sub === 'string' ? `${name}: ${value} — ${sub}` : undefined}>
      <div className="text-fs-13 font-bold text-slate-600">{name}</div>
      <div className={`mt-1 break-words font-extrabold leading-tight tabular-nums ${typeof value === 'string' && !/\d/.test(value) && value.length > 9 ? 'text-fs-18 lp-tile-text' : 'font-mono text-fs-28'} ${tone}`} title={String(value)}>{value}</div>
      {spark}
      {sub && <div className="lp-tsub mt-1 break-words text-fs-12 text-slate-600">{sub}</div>}
    </div>
  );
}
/** 01-12-2026: the filters above "Models · cycle time vs std" (as asked), in the look of the Quality dashboard's model list */
function ModelFilter({ models, co, f, setF, shown, onExport }) {
  const lines = [...new Set(models.map((m) => String(m.line)))].sort((a, b) => Number(a) - Number(b));
  const cos = [...new Set(models.map((m) => co(m.model) || '—'))].sort();
  const anyFew = models.some((m) => m.few);
  const nSlow = models.filter((m) => !m.few && m.var != null && m.var > 0.005).length;
  const nOk = models.filter((m) => !m.few && m.var != null && m.var <= 0.005).length;
  const on = f.line || f.company || f.q || f.show !== 'all' || f.few === false;   // 31-12-2026: too few shown is the default
  const ctl = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold text-slate-800 focus:border-blue-500 focus:outline-none';
  return (
    <div className="lp-pd-filter mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Filter the models" data-testid="pd-mfilter">
      {lines.length > 1 && <select aria-label="Line" value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })} className={ctl} data-testid="pd-mf-line"><option value="">All lines</option>{lines.map((l) => <option key={l} value={l}>Line {l}</option>)}</select>}
      {cos.length > 1 && <select aria-label="Company" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} className={ctl} data-testid="pd-mf-co"><option value="">All companies</option>{cos.map((c) => <option key={c} value={c}>{c === '—' ? 'No company' : c}</option>)}</select>}
      <input type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search model or company" aria-label="Search model or company" className={`${ctl} w-52 font-normal`} data-testid="pd-mf-q" />
      <select aria-label="Cycle time against std" value={f.show} onChange={(e) => setF({ ...f, show: e.target.value })} className={ctl} data-testid="pd-mf-show">
        <option value="all">All models</option><option value="slow">Slower than std ({nSlow})</option><option value="ok">On std or faster ({nOk})</option>
      </select>
      {anyFew && <label className="inline-flex items-center gap-1.5 text-fs-13 font-semibold text-slate-700"><input type="checkbox" checked={f.few === false} onChange={(e) => setF({ ...f, few: !e.target.checked })} data-testid="pd-mf-few" />Hide too few qty</label>}
      <span className="ml-auto text-fs-12 font-semibold text-slate-500" data-testid="pd-mf-count">{shown} of {models.length} models</span>
      {on && <button type="button" onClick={() => setF(PERF_MODEL_F0)} className="rounded-md px-2 py-1 text-fs-13 font-bold text-blue-700 hover:bg-blue-50" data-testid="pd-mf-clear">Clear</button>}
      {/* 02-12-2026: this table to Excel — the rows the filters show */}
      {onExport && <button type="button" onClick={onExport} disabled={!shown} data-testid="pd-mf-excel" aria-label="Download this table as Excel"
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-700 px-2.5 text-fs-13 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"><FileSpreadsheet size={15} aria-hidden="true" /> Export Excel</button>}
    </div>
  );
}
// 30-11-2026: Power BI–style visual header — the title, and what it shows in grey under it
function Title({ children, right }) {
  return <div className="lp-vh mb-2"><h3 className="lp-vh-t text-fs-15 font-extrabold text-dixon-navy">{children}</h3>{right && typeof right !== 'string' && <div className="lp-vh-s text-fs-12 font-semibold text-slate-500">{right}</div>}</div>;
}
// 17-12-2026 (plant: "jo last mein other model aa raha hai usko drop down do"): the other models of the hour folded (N models ▾)
function OthersFold({ list }) {
  const [open, setOpen] = useState(false);
  if (!list?.length) return <span className="text-slate-400">—</span>;
  const row = (o) => <div key={o.name} className="whitespace-nowrap"><span className="font-mono font-semibold">{o.name}</span> <span className="text-fs-12 text-slate-500">{nf(o.value)} qty</span></div>;
  if (list.length === 1) return row(list[0]);
  return (<div>
    <button type="button" aria-expanded={open} data-testid="mh-others" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] border border-[#BFBFBF] bg-white px-1.5 py-0.5 font-semibold text-[#1F4E79] hover:bg-[#EAF2FB]">{list.length} models<span aria-hidden className="text-fs-11">{open ? '▴' : '▾'}</span></button>
    {open && <div className="mt-1">{list.map(row)}</div>}
  </div>);
}
const Empty = ({ text }) => <p className="py-4 text-center text-fs-13 font-semibold text-slate-500">{text}</p>;

/** ranked bars of one hue: rows = [{ key, label, value, right, title }] */
function Ranked({ rows, label, max = 10, empty, onPick = null }) {
  const [all, setAll] = useState(false);
  const list = all ? rows : rows.slice(0, max);
  const hi = Math.max(1e-9, ...list.map((r) => r.value));
  if (!rows.length) return <Empty text={empty} />;
  return (
    <div className="flex flex-col gap-1" role="list" aria-label={label}>
      {list.map((r) => (
        <div key={r.key} role="listitem" className={`grid items-center gap-2 rounded px-1 py-0.5 text-fs-13 ${onPick ? 'cursor-pointer hover:bg-blue-50' : ''}`} style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.1fr) 7.5rem' }} title={onPick ? `${r.title || ''} — click for details` : r.title || r.label}
          {...(onPick ? { tabIndex: 0, 'data-testid': `ranked-${r.key}`, onClick: () => onPick(r.key), onKeyDown: (e) => { if (e.key === 'Enter') onPick(r.key); } } : {})}>
          <span className="break-words font-semibold leading-tight text-slate-800">{r.label}</span>
          <span className="h-3 overflow-hidden rounded bg-slate-100"><span className="block h-full rounded" style={{ width: `${(r.value / hi) * 100}%`, background: NAVY }} /></span>
          <span className="text-right font-mono font-bold text-slate-900">{r.right}</span>
        </div>
      ))}
      {rows.length > max && <button type="button" onClick={() => setAll((v) => !v)} className="mt-1 self-start rounded-md border border-slate-300 bg-white px-2.5 py-1 text-fs-12 font-bold text-dixon-navy hover:bg-slate-50">{all ? `Show top ${max}` : `Show all ${rows.length}`}</button>}
    </div>
  );
}

export default function FactorDashboardPage({ factor = 'A' }) {
  const isA = factor === 'A';
  const name = isA ? 'Availability' : 'Performance';
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);   // 01-12-2026: the same period on every page
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));   // 01-12-2026: the same line on every page
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const oneDay = range.start === range.end;
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  // the finished days end at the line's last scan, as on the OLE pages (same Plan Target Qty)
  const lastScans = useLastScans({ R: R0, ids: ALL, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL, lastScans }) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const co = useMemo(() => companyOf(D.al), [D.al]);
  const X = useMemo(() => (R ? (isA ? availDash(R, IDS) : perfDash(R, IDS)) : null), [R, IDS, isA]);
  const bodyRef = useRef(null);
  const [mdl, setMdl] = useState(null);   // 26-11-2026: a model row clicked → its hours (drawer)
  const [mf, setMf] = useState(PERF_MODEL_F0);   // 01-12-2026: filters of the models table (as asked)
  React.useEffect(() => { setMf((o) => (o.line ? { ...o, line: '' } : o)); }, [sel]);   // another line picked above: the table's line filter starts again
  const mList = useMemo(() => (X && !isA ? filterPerfModels(X.models, mf, co) : []), [X, isA, mf, co]);
  const [mh, setMh] = useState({ k: 'date', dir: 1, day: '', only: 'all' });   // 27-11-2026: sort / filter of the model's hours
  React.useEffect(() => { setMh({ k: 'date', dir: 1, day: '', only: 'all' }); }, [mdl?.key]);   // a new model starts unfiltered
  const [deptOpen, setDeptOpen] = useState(null);
  const [idleModel, setIdleModel] = useState(null);
  const [idleReason, setIdleReason] = useState(null);   // 27-11-2026: an idle reason clicked → its entries   // 27-11-2026: a model of the idle list clicked → its entries   // 27-11-2026: a department clicked → its reasons (drawer)
  const openDay = (date) => setRange({ start: date, end: date });
  const openLine = (l) => setSel((s0) => (s0 === String(l) ? 'all' : String(l)));
  const ok = okFrom(factor), watch = watchFrom(factor);
  const tone = (v) => (v == null ? 'text-slate-500' : v >= ok ? 'text-emerald-700' : v >= watch ? 'text-amber-700' : 'text-red-700');
  const fill = (v) => (v == null ? '#CBD5E1' : v >= ok ? '#16A34A' : v >= watch ? '#D97706' : '#EB5757');
  // 30-11-2026: on the one-view layout (from 1280 px) the cards scroll inside — the lists show every row, no blank space
  const oneView = typeof window !== 'undefined' && window.innerWidth >= 1280;
  const stOf = (v) => (v == null ? null : v >= ok ? 'good' : v >= watch ? 'warn' : 'bad');   // 30-11-2026: card status stripe
  const cellBg = (v) => (v == null ? '' : v >= ok ? 'bg-emerald-50 text-emerald-800' : v >= watch ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-800');
  const periodText = oneDay ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const v = (o) => (isA ? o.A : o.P);

  if (!ALL.length) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>This login has no line.</div>;
  const t = X?.total;
  return (
    <div className="flex flex-col gap-3" aria-label={`${name} dashboard`} role="region" data-testid={`fd-${factor}`}>
      <HeaderBar label={`${name} dashboard filters`}>
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
        <button type="button" disabled={!X} onClick={() => exportPanel(bodyRef.current, `${name} dashboard ${group}`, periodText)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-700 bg-blue-700 px-2.5 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50" aria-label="Download the screen as Excel">
          <FileSpreadsheet size={15} aria-hidden="true" /> Excel
        </button>
      </HeaderBar>
      {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
      {!X ? <PageLoader label="Reading the lines" sub={isA ? 'Planned time, run time, idle time' : 'Qty, plan, cycle time'} /> : (
        <div ref={bodyRef} className={`lp-pbi flex flex-col gap-3 ${isA ? 'lp-adash' : 'lp-pdash'}`}>
          {/* KPI tiles */}
          {isA ? (
            <section className="lp-kpis grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5" aria-label="Availability of the period">
              <Tile testid="fd-main" name="Availability" value={pct(t.A)} sub={`Target ${(ok * 100).toFixed(0)}% · ${group}`} tone={tone(t.A)} status={stOf(t.A)} spark={<Sparkline label="Availability by day" values={X.days.map((d) => d.A)} target={ok} color={fill(t.A)} />} />
              <Tile name="Planned time" value={hh(t.planned)} sub="shift time without breaks" spark={<Sparkline label="Planned time by day" values={X.days.map((d) => d.planned)} />} />
              <Tile name="Run time" value={hh(t.run)} sub={t.planned ? `${pct(t.run / t.planned)} of planned` : '—'} spark={<Sparkline label="Run time by day" values={X.days.map((d) => d.run)} />} />
              <Tile name="Idle time" value={hm2(t.idle)} sub={t.planned ? `${pct(t.idle / t.planned)} of planned` : '—'} tone={t.idle > 0 ? 'text-red-700' : 'text-slate-900'} status={t.idle > 0 ? 'bad' : 'good'} spark={<Sparkline label="Idle time by day" values={X.days.map((d) => d.idle)} good="down" color="#DC2626" />} />
              <Tile name="Top reason" value={X.reasons[0]?.name || '—'} sub={X.reasons[0] ? `${hh(X.reasons[0].min)}${X.reasons[0].dept !== 'Not set' ? ` · ${X.reasons[0].dept}` : ''}` : 'no idle time written'} tone={X.reasons[0] ? 'text-red-700' : 'text-slate-900'} />
            </section>
          ) : (
            <section className="lp-kpis grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Performance of the period">{/* 16-12-2026 (plant): no Cycle time / Speed loss tiles */}
              <Tile testid="fd-main" name="Performance" value={pct(t.P)} sub={`Target ${(ok * 100).toFixed(0)}% · ${group}`} tone={tone(t.P)} status={stOf(t.P)} spark={<Sparkline label="Performance by day" values={X.days.map((d) => d.P)} target={ok} color={fill(t.P)} />} />
              <Tile name="Plan target" value={nf(t.target)} sub="for the run time" spark={<Sparkline label="Plan target by day" values={X.days.map((d) => d.target)} />} />
              <Tile name="Actual qty" value={nf(t.qty)} sub={t.ach == null ? '—' : `${pct(t.ach)} of the plan`} tone={t.ach == null ? 'text-slate-900' : t.ach >= 1 ? 'text-emerald-700' : 'text-red-700'} status={t.ach == null ? null : t.ach >= 1 ? 'good' : 'bad'} spark={<Sparkline label="Actual qty by day" values={X.days.map((d) => d.qty)} />} />
              <Tile name="Short / Excess" value={signed(t.short)} sub={t.short == null ? '—' : t.short < 0 ? 'qty short of the plan' : 'qty over the plan'} tone={t.short == null ? 'text-slate-900' : t.short < 0 ? 'text-red-700' : 'text-emerald-700'} status={t.short == null ? null : t.short < 0 ? 'bad' : 'good'} spark={<Sparkline label="Short / excess by day" values={X.days.map((d) => (d.target ? d.short : null))} target={0} color={t.short < 0 ? '#DC2626' : '#16A34A'} />} />
            </section>
          )}

          {/* 26-11-2026: as on the Availability page, right under the tiles: the Pareto of the reasons and who owns the time */}
          {isA && (() => {
            const hrs = (m) => hm(Math.max(0, Number(m) || 0));
            const byDept = {};
            for (const r of X.reasons) (byDept[r.dept] = byDept[r.dept] || []).push({ label: r.name, value: r.min, n: r.n });
            const depts = X.depts.map((d) => ({ label: d.name, value: d.min }));
            return (
              <div className="lp-ad-wrap grid grid-cols-1 gap-3 xl:grid-cols-3">
                <section className={`${card} lp-ad-reasons xl:col-span-2`} aria-label="Idle time reasons Pareto">
                  <Title right="Pareto by time lost">Idle time reasons</Title>
                  <Pareto rows={X.reasons.map((r) => ({ label: r.name, value: r.min }))} fmt={hrs} time color="#EB5757" empty="No idle time in this period." onPick={(k) => setIdleReason(k)} startAll={oneView} />
                </section>
                <section className={`${card} lp-ad-dept`} aria-label="Share by department">
                  <Title right="who owns the lost time">Share by department</Title>
                  <Donut top={oneView ? 0 : 6} rows={withDept(depts)} fmt={hrs} centre="idle time" empty="No idle time in this period." onPick={(lab) => setDeptOpen(lab)} />
                  {deptOpen && <DeptDrawer dept={deptOpen} rows={deptRowsOf(byDept, deptOpen)} fmt={hrs} sub={`${group} · ${periodText || ''}`} onClose={() => setDeptOpen(null)} />}
                  <NoDeptNote rows={depts} fmt={hrs} />
                </section>
              </div>
            );
          })()}

          {/* 27-11-2026: "Where the speed is lost" taken off (as asked) */}

          {/* 26-11-2026: cycle time variation — model by model, hour by hour, day by day; and the reasons written as performance loss */}
          {/* 01-12-2026 (plant): "Cycle time variation · by model" taken off the Performance dashboard (as asked) */}
          {!isA && (() => {
            return (
              <>
                {/* 27-11-2026: cycle time by hour / day by day taken off (as asked); the reasons only when some are written */}
                {/* 11-12-2026: "Performance loss reasons" graph taken off (as asked) */}
              </>
            );
          })()}

          {/* 27-11-2026: the line × day table taken off (as asked) — Day by day below shows the same days */}

          {/* 26-11-2026: one under the other — the line table has many columns and must not be cut */}
          <div className="lp-ad-wrap grid grid-cols-1 gap-3">
            {/* day by day — 27-11-2026: taken off both dashboards (as asked) */}
            {false && (
            <section className={card} aria-label={`${name} day by day`}>
              <Title right={`${t.worstDay ? `lowest ${dmy(t.worstDay.date)} · ${pct(v(t.worstDay))} · ` : ''}click a day to open it`}>Day by day</Title>
              {!X.days.length ? <Empty text="No production in this period." /> : (
                <div style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={X.days.map((d) => ({ day: d.date.slice(8, 10), date: d.date, v: v(d) == null ? null : Math.round(v(d) * 1000) / 10 }))} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}
                      onClick={(e) => { const d0 = e?.activePayload?.[0]?.payload?.date; if (d0 && !oneDay) openDay(d0); }} style={{ cursor: 'pointer' }}>
                      <CartesianGrid stroke={GRID} vertical={false} />
                      <XAxis dataKey="day" tick={tick()} />
                      <YAxis tick={tick()} width={48} unit="%" {...pctTicks(X.days.map((d) => (v(d) == null ? 0 : v(d) * 100)))} />
                      <Tooltip formatter={(x) => [`${x}%`, name]} labelFormatter={(_, p) => (p?.[0] ? dmy(p[0].payload.date) : '')} />
                      <ReferenceLine y={ok * 100} stroke="#16A34A" strokeDasharray="5 4" label={{ value: `target ${(ok * 100).toFixed(0)}%`, position: 'insideTopRight', fill: '#166534', fontSize: fs(11) }} />
                      <Bar dataKey="v" maxBarSize={36} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        {X.days.map((d) => <Cell key={d.date} fill={fill(v(d))} />)}
                        <LabelList dataKey="v" content={thinLabel({ size: fs(11), fmt: (x) => Math.round(x) })} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
            )}

            {/* line by line */}
            <section className={`${card} lp-ad-lines`} aria-label={`${name} line by line`} style={isA ? { gridArea: 'lines-start / lines-start / models-end / lines-end', maxHeight: 'none' } : undefined}>{/* 17-12-2026 (plant: "isko pure par achhe se kar do"): on Availability the line table fills the right column (no models card under it) */}
              <Title>Line by line</Title>
              <div className="overflow-x-auto">
                {isA ? (
                  <table className="w-full border-collapse text-fs-13 tabular-nums" aria-label="Availability line by line table">
                    <thead><tr>{['Line', 'Planned', 'Run', 'Idle', 'Availability', 'Main reason', 'Dept.'].map((h, i) => <th key={h} className={`${th} ${i > 0 && i < 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                    <tbody>
                      {X.lines.map((r) => (
                        <tr key={r.line} className="cursor-pointer hover:bg-slate-50" title="Only this line" onClick={() => openLine(r.line)}>
                          <td className={td}><LineName l={r.line} /></td>
                          <td className={`${td} text-right font-mono`}>{hh(r.planned)}</td>
                          <td className={`${td} text-right font-mono`}>{hh(r.run)}</td>
                          <td className={`${td} text-right font-mono font-bold ${r.idle > 0 ? 'text-red-700' : 'text-slate-500'}`}><DataBar frac={r.idle / Math.max(1e-9, ...X.lines.map((x) => x.idle || 0))} color="#F87171">{hm2(r.idle)}</DataBar></td>
                          <td className={`${td} text-right font-mono font-extrabold ${tone(r.A)}`}><DataBar frac={r.A || 0} color={fill(r.A)}>{pct(r.A)}</DataBar></td>
                          <td className={`${td} font-semibold`} style={{ minWidth: 96 }} title={r.topReason || undefined}><span className="lp-clamp2">{r.topReason || '—'}</span></td>
                          <td className={td}>{r.topDept && r.topDept !== 'Not set' ? r.topDept : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full border-collapse text-fs-13 tabular-nums" aria-label="Performance line by line table">
                    <thead><tr>{['Line', 'Plan', 'Actual', 'Short / Excess', 'Achieved', 'Std CT', 'Actual CT', 'Speed loss', 'Performance', 'Slowest model'].map((h, i) => <th key={h} className={`${th} ${i > 0 && i < 9 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                    <tbody>
                      {X.lines.map((r) => (
                        <tr key={r.line} className="cursor-pointer hover:bg-slate-50" title="Only this line" onClick={() => openLine(r.line)}>
                          <td className={td}><LineName l={r.line} /></td>
                          <td className={`${td} text-right font-mono`}>{nf(r.target)}</td>
                          <td className={`${td} text-right font-mono font-bold`}>{nf(r.qty)}</td>
                          <td className={`${td} whitespace-nowrap text-right font-bold ${r.short == null ? '' : r.short < 0 ? 'text-red-700' : 'text-emerald-700'}`}><DataBar diverging frac={(r.short || 0) / Math.max(1, ...X.lines.map((x) => Math.abs(x.short || 0)))}>{signed(r.short)}</DataBar></td>
                          <td className={`${td} text-right font-mono`}>{pct(r.ach)}</td>
                          <td className={`${td} text-right font-mono`}>{sec(r.std)}</td>
                          <td className={`${td} text-right font-mono ${r.act != null && r.std != null && r.act > r.std * 1.005 ? 'font-bold text-red-700' : 'text-emerald-700'}`}>{sec(r.act)}</td>
                          <td className={`${td} text-right font-mono ${r.speed >= 3 ? 'font-bold text-red-700' : 'text-slate-500'}`}>{hh(r.speed)}</td>
                          <td className={`${td} text-right font-mono font-extrabold ${tone(r.P)}`}><DataBar frac={Math.min(1, r.P || 0)} color={fill(r.P)}>{pct(r.P)}</DataBar></td>
                          <td className={`${td} font-mono font-semibold`}>{r.worst || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>

          {/* reasons / models */}
          {isA ? (
            <div className="lp-ad-wrap grid grid-cols-1 gap-3">
              {/* 16-12-2026 (plant: "availability ke dashboard se yeh hta do"): no Models list on the Availability dashboard */}
              {idleReason && (() => {
                const r = X.reasons.find((x) => x.name === idleReason); if (!r) return null;
                const items = [...(r.items || [])].sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : 0) || Number(p.line) - Number(q.line) || p.hour - q.hour);
                const by = (k) => { const m = new Map(); for (const x of items) { const key = x[k] || '—'; const o = m.get(key) || { key, min: 0, n: 0 }; o.min += x.min; o.n += 1; m.set(key, o); } return [...m.values()].sort((a, b) => b.min - a.min); };
                const thd = 'px-2 py-1.5 font-bold', tdd = 'px-2 py-1.5 border-b border-[#E5E7EB]';
                const small = (title, list, lab = (k) => k) => (
                  <div className="rounded-lg border border-slate-200 p-2"><div className="mb-1 text-fs-12 font-extrabold uppercase tracking-wide text-[#1F3864]">{title}</div>
                    {list.slice(0, 10).map((x) => <div key={x.key} className="flex items-baseline justify-between gap-2 py-0.5 text-fs-13"><span className="min-w-0 break-words font-semibold">{lab(x.key)}</span><span className="whitespace-nowrap font-mono font-bold text-red-700">{dur(x.min)} <span className="font-normal text-slate-500">· {x.n}×</span></span></div>)}</div>);
                return (
                  <MesDrawer title={`${r.name} · idle time`} sub={`${group} · ${periodText} · ${dur(r.min)} in ${r.n === 1 ? '1 entry' : `${r.n} entries`}${r.dept && r.dept !== 'Not set' ? ` · ${r.dept}` : ''}`} onClose={() => setIdleReason(null)} label={`${r.name} entries`} width={65} fit minWidth={560} bodyClass="p-2">
                    <div data-testid="idle-reason-drawer" className="flex flex-col gap-3">
                      <div className="grid gap-2 md:grid-cols-3">{small('Line-wise', by('line'), (k) => `Line ${k}`)}{small('Model-wise', by('model'), (k) => (k === '—' ? 'No model' : k))}{small('Department', by('dept'), (k) => (k === 'Not set' ? 'Other' : k))}</div>
                      <table className="w-full border-collapse text-fs-14 tabular-nums">
                        <thead><tr className="bg-[#1F3864] text-left text-white">{['Date', 'Line', 'Hour', 'Model', 'Dept.', 'Time'].map((h, i) => <th key={h} className={`${thd} ${i === 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                        <tbody>{items.map((x, i) => <tr key={i} className={i % 2 ? 'bg-[#F8FAFC]' : ''}><td className={`${tdd} whitespace-nowrap`}>{dmy(x.date)}</td><td className={tdd}><LineName l={x.line} /></td><td className={`${tdd} whitespace-nowrap font-mono`}>{p2(x.hour)}:00–{p2((x.hour + 1) % 24)}:00</td><td className={`${tdd} font-mono`}>{x.model || '—'}</td><td className={tdd}>{x.dept && x.dept !== 'Not set' ? x.dept : 'Other'}</td><td className={`${tdd} text-right font-bold text-red-700`}>{dur(x.min)}</td></tr>)}</tbody>
                      </table>
                    </div>
                  </MesDrawer>
                );
              })()}
              {idleModel && (() => {
                const m = X.models.find((x) => x.name === idleModel); if (!m) return null;
                const items = [...(m.items || [])].sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : 0) || Number(p.line) - Number(q.line) || p.hour - q.hour);
                const byR = [...(m.reasons || new Map()).entries()].map(([name, min]) => ({ name, min, n: items.filter((x) => x.reason === name).length })).sort((p, q) => q.min - p.min);
                const thd = 'px-2 py-1.5 font-bold', tdd = 'px-2 py-1.5 border-b border-[#E5E7EB]';
                return (
                  <MesDrawer title={`${co(m.name) ? `${co(m.name)} · ` : ''}${m.name} · idle time`} sub={`${group} · ${periodText} · ${dur(m.min)} in ${m.n === 1 ? '1 entry' : `${m.n} entries`}`} onClose={() => setIdleModel(null)} label={`${m.name} idle entries`} width={65} fit minWidth={560} bodyClass="p-2">
                    <div data-testid="idle-model-drawer">
                      <div className="mb-1 text-fs-13 font-extrabold uppercase tracking-wide text-[#1F3864]">Reasons</div>
                      <table className="mb-3 w-full border-collapse text-fs-14 tabular-nums">
                        <thead><tr className="bg-[#1F3864] text-left text-white">{['Reason', 'Times', 'Time lost', 'Share'].map((h, i) => <th key={h} className={`${thd} ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                        <tbody>{byR.map((r) => <tr key={r.name}><td className={`${tdd} font-semibold`}>{r.name}</td><td className={`${tdd} text-right`}>{nf(r.n)}</td><td className={`${tdd} text-right font-bold text-red-700`}>{dur(r.min)}</td><td className={`${tdd} text-right`}>{m.min ? `${Math.round((r.min / m.min) * 1000) / 10}%` : '—'}</td></tr>)}</tbody>
                      </table>
                      <div className="mb-1 text-fs-13 font-extrabold uppercase tracking-wide text-[#1F3864]">Every entry</div>
                      <table className="w-full border-collapse text-fs-14 tabular-nums">
                        <thead><tr className="bg-[#1F3864] text-left text-white">{['Date', 'Line', 'Hour', 'Reason', 'Dept.', 'Time'].map((h, i) => <th key={h} className={`${thd} ${i === 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                        <tbody>{items.map((x, i) => <tr key={i} className={i % 2 ? 'bg-[#F8FAFC]' : ''}><td className={`${tdd} whitespace-nowrap`}>{dmy(x.date)}</td><td className={tdd}><LineName l={x.line} /></td><td className={`${tdd} whitespace-nowrap font-mono`}>{p2(x.hour)}:00–{p2((x.hour + 1) % 24)}:00</td><td className={`${tdd} font-semibold`}>{x.reason}</td><td className={tdd}>{x.dept && x.dept !== 'Not set' ? x.dept : '—'}</td><td className={`${tdd} text-right font-bold text-red-700`}>{dur(x.min)}</td></tr>)}</tbody>
                      </table>
                    </div>
                  </MesDrawer>
                );
              })()}
            </div>
          ) : (
            <div className="lp-ad-wrap grid grid-cols-1 gap-3">
              <section className={`${card} lp-pd-models`} aria-label="Models against their std cycle">
                <Title>Models · cycle time vs std</Title>
                {!X.models.length ? <Empty text="No production in this period." /> : (<>
                  <ModelFilter models={X.models} co={co} f={mf} setF={setMf} shown={mList.length} onExport={() => exportPanel(document.querySelector('.lp-pd-models .lp-pd-modtable'), `Models cycle time vs std ${group}`, `${periodText} · ${mList.length} of ${X.models.length} models`)} />
                  {!mList.length ? <Empty text="No model matches the filters." /> : (
                  <div className="lp-pd-modtable max-h-[420px] overflow-auto">
                    <table className="w-full border-collapse text-fs-13 tabular-nums" aria-label="Performance models table">
                      <thead className="sticky top-0 z-10"><tr>{['Line', 'Company', 'Model', 'Std', 'Actual', 'Var.', 'Plan Qty', 'Actual Qty', 'Achieved', 'Time lost'].map((h, i) => <th key={h} className={`${th} ${i > 2 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                      <tbody>
                        {mList.map((m) => (
                          <tr key={m.key} className={`cursor-pointer hover:bg-blue-50 ${m.few ? 'text-slate-500' : ''}`} title="Open the model hour by hour" onClick={() => setMdl(m)}>
                            <td className={td}><LineName l={m.line} /></td>
                            <td className={td}><CompanyCell name={co(m.model)} /></td>
                            <td className={`${td} font-mono font-semibold`}>{m.model}</td>
                            <td className={`${td} text-right font-mono`} title={m.stdSrc === 'target' ? "No std cycle for this model — its target uses the line's average cycle of the day (the HPR rule), shown here" : undefined}>{sec(m.std)}{m.stdSrc === 'target' && <sup className="text-amber-700">*</sup>}</td>
                            <td className={`${td} text-right font-mono`}>{m.few ? '—' : sec(m.act)}</td>
                            <td className={`${td} text-right font-mono font-bold ${m.var > 0.005 ? 'text-red-700' : 'text-emerald-700'}`}>{m.few || m.var == null ? '—' : ((v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`)(Math.round(m.var * 1000) / 10)}</td>
                            <td className={`${td} text-right font-mono`}>{m.few && <span className="mr-1.5 whitespace-nowrap text-fs-11 font-semibold text-amber-700" title={`Only ${m.qty} qty: too few for a real cycle time. Its plan and qty do count in Performance.`}>too few</span>}{' '}{m.target == null ? '—' : nf(m.target)}</td>
                            <td className={`${td} text-right font-mono font-bold`}>{m.freeQty > 0 && <span className="mr-1.5 text-fs-11 font-semibold text-amber-700" title="Made 08:00–09:00 (extra)">+{nf(m.freeQty)} extra</span>}{nf(m.qty)}</td>
                            <td className={`${td} text-right font-mono`}>{pct(m.ach)}</td>
                            <td className={`${td} text-right font-mono ${m.lostMin >= 3 ? 'font-bold text-red-700' : 'text-slate-500'}`}>{m.few || m.lostMin == null ? '—' : <DataBar frac={Math.max(0, m.lostMin) / Math.max(1, ...mList.map((x) => (x.few ? 0 : Math.max(0, x.lostMin || 0))))} color="#F87171">{dur(Math.max(0, m.lostMin))}</DataBar>}</td>
                          </tr>
                        ))}
                      </tbody>
                      {/* 31-12-2026 (plant: "too few dikhao aur plan qty bhi, jisse calculation sahi aaye"): the total = the line table above */}
                      <tfoot className="sticky bottom-0 z-10">{(() => {
                        const sum = (L, k) => L.reduce((a, m) => a + (Number(m[k]) || 0), 0), hid = X.models.filter((m) => !mList.includes(m)), T = sum(mList, 'target'), Q = sum(mList, 'qty');
                        const whole = !hid.length, L = mList.filter((m) => m.std && m.target), rnS = L.reduce((a, m) => a + m.target * m.std, 0), stQ = sum(L, 'target'), mdQ = sum(L, 'qty');
                        const aStd = whole ? X.total.std : stQ ? rnS / stQ : null, aAct = whole ? X.total.act : mdQ ? rnS / mdQ : null, aVar = aStd && aAct ? (aAct - aStd) / aStd : null;
                        const tf = { borderTop: '2px solid #1F3864', background: '#EEF2F7' };
                        return <tr data-testid="pd-mod-total" className="font-bold"><td className={td} style={tf} colSpan={3}>Total of {mList.length} model{mList.length === 1 ? '' : 's'}{hid.length > 0 && <span className="ml-2 text-fs-12 font-semibold text-amber-800">{hid.length} not shown: plan {nf(sum(hid, 'target'))} · made {nf(sum(hid, 'qty'))}</span>}</td>
                          <td className={`${td} text-right font-mono`} style={tf} title="Std CT of the Model master, average by plan qty">{sec(aStd)}</td><td className={`${td} text-right font-mono`} style={tf}>{sec(aAct)}</td><td className={`${td} text-right font-mono`} style={tf}>{aVar == null ? '—' : `${aVar > 0 ? '+' : ''}${(aVar * 100).toFixed(1)}%`}</td>
                          <td className={`${td} text-right font-mono`} style={tf}>{nf(T)}</td><td className={`${td} text-right font-mono`} style={tf}>{nf(Q)}</td><td className={`${td} text-right font-mono`} style={tf}>{T > 0 ? pct(Q / T) : '—'}</td><td className={`${td} text-right font-mono`} style={tf}>{dur(sum(mList.filter((m) => !m.few).map((m) => ({ x: Math.max(0, m.lostMin || 0) })), 'x'))}</td></tr>;
                      })()}</tfoot>
                    </table>
                  </div>
                  )}
                </>)}
              </section>
            </div>
          )}

          {mdl && (() => {
            const hs0 = modelHours(R, mdl.line, mdl.model);
            // 27-11-2026: filters (day, slower than std, alone / with other models) and sort on every column
            const daysOf = [...new Set(hs0.map((h) => h.date))];
            const keyOf = { date: (h) => `${h.date}|${String(h.hour).padStart(2, '0')}`, tgt: (h) => h.tgtRaw ?? -1, qty: (h) => h.qty, hourQty: (h) => h.hourQty, run: (h) => h.runMin, std: (h) => h.std, act: (h) => h.act, var: (h) => h.var, lost: (h) => h.lostMin };
            const hs = hs0.filter((h) => (!mh.day || h.date === mh.day) && (mh.only === 'all' || (mh.only === 'slow' ? h.var > 0.005 : mh.only === 'ok' ? !(h.var > 0.005) : mh.only === 'alone' ? !h.mixed : h.mixed)))
              .map((h, i) => [h, i]).sort((a, b) => { const x = keyOf[mh.k](a[0]), y = keyOf[mh.k](b[0]); if (x == null || y == null) return (x == null) - (y == null) || a[1] - b[1]; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * mh.dir || a[1] - b[1]; }).map(([h]) => h);
            const sortBy = (k) => setMh((o) => ({ ...o, k, dir: o.k === k ? -o.dir : k === 'date' ? 1 : -1 }));
            const mhSel = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
            // 27-11-2026: total of the hours shown (the same figures as the rows)
            const tTgt = hs.reduce((a, h) => a + (Number(h.tgtRaw) || 0), 0);   // 17-12-2026: the model's target of the hours shown
            const tq = hs.reduce((a, h) => a + h.qty, 0), tSec = hs.reduce((a, h) => a + (h.actSec || 0), 0), tStd = hs.reduce((a, h) => a + (h.std ? h.qty * h.std : 0), 0);
            // 02-12-2026: the actual cycle from the scans (hours with scan cycles); Run Time stays the run-time share
            const cH = hs.filter((h) => h.cycSec != null), cQ = cH.reduce((a, h) => a + h.qty, 0);
            // 31-12-2026: every hour shown = the model's own row (one Actual CT, one target)
            const whole = hs.length === hs0.length && !mdl.few && mdl.act != null;
            const tAct = whole ? mdl.act : cQ ? cH.reduce((a, h) => a + h.cycSec, 0) / cQ : null, tStdCt = whole && mdl.std ? mdl.std : tq && tStd ? tStd / tq : null, tVar = tAct != null && tStdCt ? (tAct - tStdCt) / tStdCt : null;
            const tLost = hs.reduce((a, h) => a + Math.max(0, h.lostMin || 0), 0);
            const vText = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
            return (
              <MesDrawer title={`Line ${mdl.line} — ${mdl.model}`} sub={`${co(mdl.model) ? `${co(mdl.model)} · ` : ''}${periodText} · ${nf(tq)} qty in ${hs.length} hours · Std CT ${sec(tStdCt ?? mdl.std)} · Actual CT ${sec(tAct)}`} onClose={() => setMdl(null)} label={`${mdl.model} hour by hour`} width={75} fit bodyClass="p-2">
                <div className="mb-2 flex flex-wrap items-center gap-2" data-testid="mh-filters">
                  <select aria-label="Day" value={mh.day} onChange={(e) => setMh({ ...mh, day: e.target.value })} className={mhSel}><option value="">All days</option>{daysOf.map((d) => <option key={d} value={d}>{dmy(d)}</option>)}</select>
                  <select aria-label="Show" value={mh.only} onChange={(e) => setMh({ ...mh, only: e.target.value })} className={mhSel} data-testid="mh-only">
                    {[['all', 'All hours'], ['slow', 'Slower than std'], ['ok', 'At or faster than std'], ['alone', 'Model alone in the hour'], ['mixed', 'With other models']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                  <select aria-label="Sort" value={`${mh.k}|${mh.dir}`} onChange={(e) => { const [k, d] = e.target.value.split('|'); setMh({ ...mh, k, dir: Number(d) }); }} className={mhSel} data-testid="mh-sort">
                    {[['date|1', 'Date & hour'], ['var|-1', 'Var. high → low'], ['var|1', 'Var. low → high'], ['qty|-1', 'Actual Qty most first']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    {!['date|1', 'var|-1', 'var|1', 'qty|-1'].includes(`${mh.k}|${mh.dir}`) && <option value={`${mh.k}|${mh.dir}`}>{mh.k} {mh.dir > 0 ? '↑' : '↓'}</option>}</select>
                  <span className="ml-auto text-fs-12 text-slate-500">{hs.length} of {hs0.length} hours</span>
                </div>
                {!hs.length ? <Empty text={hs0.length ? 'No hour matches the filters.' : 'No qty of this model in this period.'} /> : (<>
                  <table className="w-full border-collapse text-fs-13 tabular-nums" aria-label={`${mdl.model} hour by hour`} data-testid="model-hours">
                    <thead><tr>{[['date', 'Date'], [null, 'Hour'], ['tgt', 'Target'], ['qty', 'Actual Qty'], ['std', 'Std CT'], ['act', 'Actual CT'], ['var', 'Var. vs Std'], [null, 'Other models in the hour']].map(([k, h], i) => (
                      <th key={h} className={`${th} ${i >= 2 && i <= 7 ? 'text-right' : ''}`} aria-sort={k && mh.k === k ? (mh.dir > 0 ? 'ascending' : 'descending') : undefined}>
                        {k ? <button type="button" onClick={() => sortBy(k)} data-testid={`mh-sort-${k}`} className={`inline-flex items-center gap-1 font-bold ${mh.k === k ? 'text-[#2E75B6]' : ''}`}>{h}<span aria-hidden="true" className="text-fs-11">{mh.k === k ? (mh.dir > 0 ? '▲' : '▼') : '↕'}</span></button> : h}</th>))}</tr></thead>
                    <tbody>
                      {hs.map((h) => (
                        <tr key={h.key}>
                          <td className={`${td} whitespace-nowrap font-semibold`}>{dmy(h.date)}</td>
                          <td className={`${td} whitespace-nowrap font-mono`}>{p2(h.hour)}:00–{p2((h.hour + 1) % 24)}:00{h.extra && <span className="ml-1 rounded bg-amber-100 px-1 text-fs-11 text-amber-800">EXTRA</span>}</td>
                          <td className={`${td} text-right font-mono`}>{h.tgtRaw > 0 ? nf(Math.round(h.tgtRaw)) : '—'}</td>
                          <td className={`${td} text-right font-mono font-bold`}>{nf(h.qty)}</td>
                          <td className={`${td} text-right font-mono`}>{sec(h.std)}</td>
                          <td className={`${td} text-right font-mono ${h.var > 0.005 ? 'font-bold text-red-700' : 'text-emerald-700'}`}>{sec(h.act)}{h.mixed && h.actSrc !== 'scan' && <sup className="ml-0.5 text-slate-500" title="hour with other models: run time shared by std time">*</sup>}</td>
                          <td className={`${td} text-right font-mono ${h.var > 0.005 ? 'text-red-700' : 'text-emerald-700'}`}>{vText(h.var)}</td>
                          <td className={td}><OthersFold list={h.others} /></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr className="bg-slate-100 font-bold">
                      <td className={td} colSpan={2}>Total · {hs.length} hours</td>
                      <td className={`${td} text-right font-mono`}>{whole && mdl.target != null ? nf(mdl.target) : tTgt > 0 ? nf(Math.round(tTgt)) : '—'}</td><td className={`${td} text-right font-mono`}>{nf(tq)}</td>
                      <td className={`${td} text-right font-mono`}>{sec(tStdCt)}</td>
                      <td className={`${td} text-right font-mono ${tVar > 0.005 ? 'text-red-700' : 'text-emerald-700'}`}>{sec(tAct)}</td>
                      <td className={`${td} text-right font-mono ${tVar > 0.005 ? 'text-red-700' : 'text-emerald-700'}`}>{vText(tVar)}</td>
                      <td className={td} />
                    </tr></tfoot>
                  </table>
                </>)}
              </MesDrawer>
            );
          })()}

          {/* 27-11-2026: line × hour of the day taken off (as asked) */}
        </div>
      )}
    </div>
  );
}
