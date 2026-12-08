import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, ExternalLink } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { nf, dmy, useOleData, useOleLines, groupNameOf } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';
import { reworkRate, stdMpOf } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import useKpiSetup from '../hooks/useKpiSetup';
import { useAuth } from '../components/AuthGate';
import { api } from '../api';
import { useSharedState } from '../utils/sharedFilter';
import ProdBoard from '../components/ProdBoard';
import { useLastScans } from '../hooks/useLastScans';
import { prodBoard } from '../utils/prodBoard';
import { exportPanel } from '../utils/domExcel';
import { kpisOf, groupOfPage, collsOfPage, kpiSetupOf, kpiStatus } from '../utils/kpiCatalog';
import { buildKpiContext, computeKpis } from '../utils/kpiCalc';
import { modelsRan } from '../utils/modelAlias';
import KpiRecords from '../components/KpiRecords';

/**
 * KPI pages (05-12-2026, plant: "a KPI menu with sub menus, a proper entry for every KPI") — one page per area of the
 * plant's KPI list (Production · Line performance · Quality · Testing & traceability · Manpower · Maintenance · SAP).
 * At the top every KPI of the area: value of the period, target (KPI setup), good / watch / bad, how it is worked out;
 * below, one part per KPI (the sidebar jumps to it): its top rows and the entries it is made from.
 * Values come from the scans and the entries the lines already make; what the scans cannot know is entered here.
 */
const STATUS = {
  good: { bg: '#E8F5E9', bar: '#2E7D32', text: '#1B5E20', label: 'On target' },
  watch: { bg: '#FFF8E1', bar: '#F9A825', text: '#8D6E00', label: 'Near target' },
  bad: { bg: '#FFEBEE', bar: '#C62828', text: '#B71C1C', label: 'Below target' },
  none: { bg: '#F8FAFC', bar: '#94A3B8', text: '#334155', label: '' },
};
const SRC = { auto: 'Auto · scans & line entries', entry: 'Entry · this page', mixed: 'Auto + entry' };

export function fmtKpi(v, unit) {
  if (v == null || !Number.isFinite(v)) return '—';
  if (unit === '%') return `${v >= 100 || v === 0 ? v.toFixed(v === 100 || v === 0 ? 0 : 1) : v.toFixed(v < 1 ? 2 : 1)}%`;
  if (unit === '₹') return `₹ ${Math.round(v).toLocaleString('en-IN')}`;
  if (unit === '₹/pc') return `₹ ${v.toFixed(2)}`;
  if (unit === 'qty/h' || unit === 'qty/man-h' || unit === 'h') return v.toFixed(unit === 'h' ? 1 : 2);
  if (unit === 'min') return `${Math.round(v).toLocaleString('en-IN')} min`;
  if (unit === 's') return `${v.toFixed(1)} s`;
  return Math.round(v).toLocaleString('en-IN');
}
const unitText = (u) => (u === '%' || u === '₹' || u === 'min' || u === 'count' ? '' : u === 'qty' ? 'qty' : u === 'qty/h' ? 'qty/h' : u === 'qty/man-h' ? 'qty/man-h' : u);   // 07-12-2026: one word everywhere: Qty

function useRecs(colls, start, end, tick) {
  const [rows, setRows] = useState({});
  const [err, setErr] = useState('');
  const key = colls.join(',');
  useEffect(() => {
    let off = false;
    if (!colls.length) { setRows({}); return undefined; }
    setErr('');
    api.kpiRecs(colls, start, end).then((j) => { if (!off) setRows(j?.rows || {}); }).catch((e) => { if (!off) setErr(e?.message || 'The entries could not be read.'); });
    return () => { off = true; };
  }, [key, start, end, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return [rows, setRows, err];
}

/** Assembly Plan of each day of the period (Production page only; at most 62 days) */
function usePlans(on, start, end, tick) {
  const [plans, setPlans] = useState({});
  useEffect(() => {
    if (!on) return undefined;
    let off = false;
    const days = []; for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`) && days.length < 62; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
    Promise.allSettled(days.map((d) => api.olePlan(d))).then((rs) => {
      if (off) return;
      const o = {}; rs.forEach((r, i) => { if (r.status === 'fulfilled' && r.value?.plan) o[days[i]] = r.value.plan; });
      setPlans(o);
    });
    return () => { off = true; };
  }, [on, start, end, tick]);
  return plans;
}

/** scan checks of the lines shown (Testing & traceability page): one answer per line, at most the last 92 days of the period */
function useScanChecks(on, ids, start, end, tick) {
  const [list, setList] = useState(null);
  const key = ids.join(',');
  useEffect(() => {
    if (!on) return undefined;
    let off = false;
    const s = start < addDays(end, -91) ? addDays(end, -91) : start;
    Promise.allSettled(ids.map((l) => api.scanChecks(l, s, end))).then((rs) => {
      if (!off) setList(rs.map((r, i) => (r.status === 'fulfilled' ? r.value : { line: ids[i], ok: false, error: r.reason?.message || 'did not answer' })));
    });
    return () => { off = true; };
  }, [on, key, start, end, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return list;
}

const CAT_COLOR = { part: '#B71C1C', carton: '#8D6E00', dup: '#1F3864', length: '#475569', hvir: '#6A1B9A', other: '#475569' };

/** the last scans the scanners refused (line database Tab_FalseScan) */
function RefusedScans({ rows, catNames, failed }) {
  const ref = useRef(null);
  const [n, setN] = useState(50);
  if (!rows?.length && !failed?.length) return null;
  return (
    <div className="mt-2 rounded-[3px] border border-slate-200 bg-white" data-testid="kpi-refused">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-fs-14 font-extrabold text-[#1F3864]">Scans refused by the scanner</span>
        <span className="text-fs-12 font-semibold text-slate-500">from the line database · newest first</span>
        {failed?.length > 0 && <span className="text-fs-12 font-bold text-red-700">{failed.map((f) => `Line ${f.line}: ${f.error}`).join(' · ')}</span>}
        {rows?.length > 0 && <button type="button" onClick={() => exportPanel(ref.current, 'Scans refused', '')} className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold text-slate-700 hover:bg-slate-50"><FileSpreadsheet size={14} aria-hidden /> Excel</button>}
      </div>
      {rows?.length > 0 && (
        <div className="overflow-x-auto">
          <table ref={ref} className="w-full border-collapse text-fs-13" aria-label="Scans refused by the scanner">
            <thead><tr className="bg-[#1F3864] text-left text-fs-12 text-white"><th className="px-2 py-1.5">Time</th><th className="px-2 py-1.5">Line</th><th className="px-2 py-1.5">Model</th><th className="px-2 py-1.5">Barcode scanned</th><th className="px-2 py-1.5">Kind</th><th className="px-2 py-1.5">Scanner message</th></tr></thead>
            <tbody>
              {rows.slice(0, n).map((r) => (
                <tr key={`${r.line}-${r.id}`} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="px-2 py-1 font-mono whitespace-nowrap">{dmy(r.t.slice(0, 10))} {r.t.slice(11, 16)}</td><td className="px-2 py-1 font-bold">L{r.line}</td>
                  <td className="px-2 py-1">{r.model}</td><td className="px-2 py-1 font-mono">{r.code}</td>
                  <td className="px-2 py-1 font-bold whitespace-nowrap" style={{ color: CAT_COLOR[r.cat] || '#475569' }}>{catNames?.[r.cat] || r.cat}</td><td className="px-2 py-1 text-slate-600">{r.msg}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > n && <button type="button" onClick={() => setN(rows.length)} className="m-2 text-fs-13 font-bold text-blue-700 hover:underline">Show all {rows.length}</button>}
        </div>
      )}
    </div>
  );
}

/** how far the value is from its target, 0 … 1 (for the bar under the value); null without a target */
function towards(value, target, better) {
  if (value == null || !Number.isFinite(value) || target == null || !better) return null;
  if (better === 'up') return target > 0 ? Math.max(0, Math.min(1, value / target)) : 1;
  return value <= target ? 1 : Math.max(0.05, Math.min(1, target / value));
}

/** 08-12-2026 (plant: "tab proper banao, UI UX acha karo"): one KPI as a tile — status strip, value, target bar */
function KpiCard({ k, v, s, onJump, active = false }) {
  const stKey = kpiStatus(v?.value, s.target, k.better);
  const st = STATUS[stKey];
  const has = v?.value != null && Number.isFinite(v.value);
  const bar = towards(v?.value, s.target, k.better);
  return (
    <button type="button" onClick={onJump} data-testid={`kpi-card-${k.id}`} aria-pressed={active}
      className={`lp-kpicard group relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-lg border bg-white p-3 pt-3.5 text-left shadow-sm transition hover:-translate-y-px hover:shadow-md ${active ? 'border-[#1F3864] ring-2 ring-[#1F3864]/30' : 'border-slate-200'}`}
      aria-label={`${k.sr}. ${k.name}: ${fmtKpi(v?.value, k.unit)}${s.target != null ? `, target ${fmtKpi(s.target, k.unit)}` : ''}${st.label ? `, ${st.label}` : ''}`}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: st.bar }} />
      <span className="flex items-start gap-1.5">
        <span className="shrink-0 rounded bg-[#1F3864] px-1.5 text-fs-11 font-bold leading-5 text-white">{k.sr}</span>
        <span className="min-w-0 flex-1 text-fs-13 font-extrabold leading-tight text-slate-800">{k.name}</span>
        {st.label && <span className="shrink-0 rounded-full px-2 py-0.5 text-fs-11 font-extrabold" style={{ background: st.bg, color: st.text }}>{st.label}</span>}
      </span>
      {has ? (
        <span className="font-mono text-fs-28 font-extrabold tabular-nums leading-none" style={{ color: stKey === 'none' ? '#1F3864' : st.text }}>{fmtKpi(v.value, k.unit)}<span className="ml-1 font-sans text-fs-12 font-bold text-slate-500">{unitText(k.unit)}</span></span>
      ) : (
        <span className="text-fs-15 font-bold leading-tight text-slate-400">No data yet</span>
      )}
      {bar != null && <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${Math.round(bar * 100)}%`, background: st.bar }} /></span>}
      <span className="text-fs-12 font-semibold text-slate-600">{s.target != null ? <>Target <b className="font-mono text-slate-800">{fmtKpi(s.target, k.unit)}</b> · {k.better === 'down' ? 'lower is better' : 'higher is better'}</> : 'No target set'}</span>
      <span className="line-clamp-2 text-fs-12 text-slate-500" title={v?.detail}>{v?.detail || ''}</span>
      <span className="mt-auto flex items-center gap-1 pt-1 text-fs-11 font-bold uppercase tracking-wide text-slate-400">{SRC[k.src]}{s.owner ? ` · ${s.owner}` : ''}<span className="ml-auto text-[#2E75B6] opacity-0 transition group-hover:opacity-100" aria-hidden>Details ›</span></span>
    </button>
  );
}

function TopList({ title, rows, unit = 'qty' }) {
  if (!rows?.length) return null;
  const max = Math.max(...rows.map((r) => r.qty || 0), 1);
  const tot = rows.reduce((a, r) => a + (r.qty || 0), 0);
  return (
    <div className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-3" style={{ minWidth: 260 }}>
      <div className="mb-2 flex items-baseline gap-2 text-fs-12 font-extrabold uppercase tracking-wide text-slate-500">{title}<span className="ml-auto font-mono normal-case tracking-normal text-slate-400">{rows.length} shown</span></div>
      {rows.map((r) => (
        <div key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1 text-fs-13">
          <span className="min-w-0 truncate font-semibold text-slate-800" title={r.name}>{r.name}</span>
          <span className="text-right font-mono font-bold tabular-nums text-slate-900">{nf(r.qty)}{unit === 'min' ? ' min' : unit === 's' ? ' s' : ''}{tot > 0 && unit !== 's' ? <span className="ml-1.5 text-fs-11 font-semibold text-slate-400">{Math.round(((r.qty || 0) / tot) * 100)}%</span> : null}</span>
          <span aria-hidden className="col-span-2 mt-0.5 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-[#2E75B6]" style={{ width: `${Math.max(2, (100 * (r.qty || 0)) / max)}%` }} /></span>
        </div>
      ))}
    </div>
  );
}

export default function KpiGroupPage({ page }) {
  const me = useAuth();
  const G = groupOfPage(page);
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const tick = String(D.updatedAt || '');   // every read of the page (its Refresh, the 20 s re-read today) reads the entries again too
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: IDS }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  // 08-12-2026: the finished days end at the line's last scan, as in the HPR and Plant Efficiency (same targets)
  const lastScans = useLastScans({ R: R0, ids: IDS, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: IDS, lastScans }) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const K = useKpiSetup();
  const colls = useMemo(() => collsOfPage(page), [page]);
  const [recs, setRecs, recErr] = useRecs(colls, range.start, range.end, tick);
  const plans = usePlans(page === 'kpiprod', range.start, range.end, 0);
  const scan = useScanChecks(page === 'kpitest', IDS, range.start, range.end > today ? today : range.end, tick);
  // 08-12-2026: the MES station scans (traceability) of the period — KPI Sr 12 and 18–22
  const [trace, setTrace] = useState(null);
  useEffect(() => {
    if (page !== 'kpitest' && page !== 'kpiqual') { setTrace(null); return undefined; }
    let live = true;
    api.traceKpi(range.start, range.end > today ? today : range.end, IDS.map(Number)).then((j) => live && setTrace(j?.kpi || null)).catch(() => live && setTrace(null));
    return () => { live = false; };
  }, [page, IDS.join(), range.start, range.end, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const setup = K.setup || {};
  const masters = setup.masters || {};
  const X = useMemo(() => (R ? buildKpiContext({
    R, lines: D.al?.lines || [], ent: D.ent, ids: IDS, start: range.start, end: range.end, recs, setup, plans,
    rate: Number(ui?.hpr?.rate ?? 65), reworkRs: reworkRate(cost), stdMp: Object.fromEntries(IDS.map((l) => [l, stdMpOf(cost, l)])), scan, trace,
  }) : null), [R, D.al, D.ent, IDS, range.start, range.end, recs, setup, plans, ui?.hpr?.rate, cost, scan, trace]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => (X ? computeKpis(X) : null), [X]);
  // 08-12-2026: the Production page's breakdown (by day, line, hour, shift, model; schedule) behind its KPIs
  const PB = useMemo(() => (page === 'kpiprod' && R ? prodBoard({ R, lines: D.al?.lines || [], plans, ids: IDS, start: range.start, end: range.end, shifts: setup?.masters?.shifts || [] }) : null),
    [page, R, D.al, plans, IDS, range.start, range.end, setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const models = useMemo(() => {
    const ran = modelsRan(D.al?.lines || []).sort((a, b) => b.qty - a.qty).map((m) => m.model);
    return [...new Set(ran)];
  }, [D.al]);
  const kpis = kpisOf(page).filter((k) => kpiSetupOf(setup, k.id).on);
  const off = kpisOf(page).length - kpis.length;
  const fill = new Set(K.can?.fill || []);
  const bodyRef = useRef(null);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const setOne = (c) => (fn) => setRecs((r) => ({ ...r, [c]: fn(r[c] || []) }));
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => !!id && (me?.role === 'admin' || !pages.size || pages.has(id));
  // 08-12-2026 (plant: "tab proper banao, UI UX acha karo"): the page in views — Overview (every KPI as a tile + what needs
  // attention), one view per KPI (its figures, how it is worked out, its lists and entries), Entries (every entry list of
  // the area in one place, for the people who fill them). The view is kept per page in this browser.
  const VKEY = `ems.kpiview.${page}`;
  const [view0, setView0] = useState(() => { try { return localStorage.getItem(VKEY) || 'overview'; } catch { return 'overview'; } });
  const setView = (v) => { setView0(v); try { localStorage.setItem(VKEY, v); } catch { /* private mode */ } };
  useEffect(() => {   // the sidebar's KPI items (kpi-<id>) open that KPI's view
    const on = (e) => { const d = String(e?.detail || ''); if (d.startsWith('kpi-')) setView(d.slice(4)); };
    window.addEventListener('ems:ov-part', on);
    return () => window.removeEventListener('ems:ov-part', on);
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!G) return null;
  const allColls = [...new Set(kpis.flatMap((k) => k.colls))];
  const view = view0 === 'overview' || (view0 === 'entries' && allColls.length) || kpis.some((k) => k.id === view0) ? view0 : 'overview';
  const stOf = (k) => kpiStatus(V?.[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better);
  const counts = { good: 0, watch: 0, bad: 0, none: 0 };
  if (V) kpis.forEach((k) => { counts[stOf(k)] += 1; });
  const attention = V ? kpis.filter((k) => ['bad', 'watch'].includes(stOf(k))) : [];
  const topTitle = (k) => (k.id === 'childpart' ? 'Refused scans by kind' : k.id === 'lossmin' ? 'Loss reasons' : k.id === 'bdreasons' ? 'Breakdown reasons' : k.id === 'shift' ? 'Shifts' : k.id === 'takt' ? 'Station cycle (s)' : k.id === 'spares' ? 'Below minimum (last count)' : k.id === 'modelwise' ? 'Models' : 'Defects');
  const records = (c) => <KpiRecords coll={c} def={K.schema?.collections?.[c]} rows={recs[c] || []} setRows={setOne(c)} canFill={fill.has(c)} lines={IDS} masters={masters} models={models} defDate={range.end > today ? today : range.end} />;
  const tabCls = (on) => `inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-[3px] px-3 text-fs-13 font-bold transition ${on ? 'border-[#1F3864] bg-white text-[#1F3864]' : 'border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900'}`;
  const dot = (st) => <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS[st].bar }} />;
  const K1 = kpis.find((k) => k.id === view);
  return (
    <div className="flex flex-col gap-3" role="region" aria-label={G.label}>
      <HeaderBar label={`${G.label} filters`}>
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
        <button type="button" disabled={!V} onClick={() => exportPanel(bodyRef.current, `${G.label} ${group}`, periodText)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><FileSpreadsheet size={15} aria-hidden /> Excel</button>
      </HeaderBar>
      {(K.err || recErr) && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{K.err || recErr}</div>}
      {!V ? <PageLoader label={`Reading ${G.name} KPIs…`} /> : (
        <div ref={bodyRef} className="flex flex-col gap-3">
          {/* the area in one line: its name, the scope, and how many KPIs are on / near / below target */}
          <section aria-label={`${G.name} summary`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-[#1F3864] px-4 py-3 text-white shadow-sm">
            <div className="min-w-0">
              <h2 className="text-fs-20 font-extrabold leading-tight">{G.name}</h2>
              <div className="text-fs-13 text-white/75">{group} · {periodText} · {kpis.length} KPI{kpis.length === 1 ? '' : 's'}{off > 0 ? ` · ${off} switched off in KPI setup` : ''}</div>
            </div>
            <div className="ml-auto flex flex-wrap gap-2" aria-label="KPIs by status">
              {[['good', 'On target'], ['watch', 'Near target'], ['bad', 'Below target'], ['none', 'No target / data']].map(([k2, l]) => (
                <span key={k2} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5"><span aria-hidden className="h-3 w-3 rounded-full" style={{ background: STATUS[k2].bar }} /><b className="font-mono text-fs-18 tabular-nums">{counts[k2]}</b><span className="text-fs-12 font-semibold text-white/80">{l}</span></span>
              ))}
            </div>
          </section>
          {/* views */}
          <nav role="tablist" aria-label={`${G.name} views`} className="-mb-3 flex gap-1 overflow-x-auto border-b border-slate-200 px-1">
            <button type="button" role="tab" aria-selected={view === 'overview'} onClick={() => setView('overview')} className={tabCls(view === 'overview')} data-testid="kpi-view-overview">Overview</button>
            {kpis.map((k) => (
              <button key={k.id} type="button" role="tab" aria-selected={view === k.id} onClick={() => setView(k.id)} className={tabCls(view === k.id)} data-testid={`kpi-view-${k.id}`} title={k.name}>
                {dot(stOf(k))}<span className="font-mono text-fs-12 text-slate-400">{k.sr}</span>{k.name}
              </button>
            ))}
            {allColls.length > 0 && <button type="button" role="tab" aria-selected={view === 'entries'} onClick={() => setView('entries')} className={`${tabCls(view === 'entries')} ml-auto`} data-testid="kpi-view-entries">Entries <span className="rounded-full bg-blue-100 px-1.5 text-fs-11 font-extrabold text-blue-800">{allColls.length}</span></button>}
          </nav>
          <div role="tabpanel" aria-label={view === 'overview' ? 'Overview' : view === 'entries' ? 'Entries' : K1?.name} className="flex flex-col gap-3 rounded-b-lg rounded-tr-lg border border-slate-200 bg-slate-50/60 p-3">
            {view === 'overview' && (
              <>
                <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                  {kpis.map((k) => <KpiCard key={k.id} k={k} v={V[k.id]} s={kpiSetupOf(setup, k.id)} onJump={() => setView(k.id)} />)}
                </div>
                {attention.length > 0 && (
                  <section aria-label="Needs attention" className="rounded-lg border border-red-200 bg-white p-3">
                    <h3 className="mb-2 text-fs-14 font-extrabold text-[#B71C1C]">Needs attention · {attention.length}</h3>
                    <ul className="flex flex-col divide-y divide-slate-100">
                      {attention.map((k) => (
                        <li key={k.id}><button type="button" onClick={() => setView(k.id)} className="flex w-full flex-wrap items-center gap-2 py-2 text-left hover:bg-slate-50">
                          {dot(stOf(k))}<b className="text-fs-14 text-slate-900">{k.sr}. {k.name}</b>
                          <span className="font-mono text-fs-14 font-extrabold" style={{ color: STATUS[stOf(k)].text }}>{fmtKpi(V[k.id]?.value, k.unit)}</span>
                          <span className="text-fs-12 text-slate-500">target {fmtKpi(kpiSetupOf(setup, k.id).target, k.unit)}</span>
                          <span className="min-w-0 flex-1 truncate text-fs-12 text-slate-600">{V[k.id]?.detail}</span>
                          <span className="text-fs-12 font-bold text-[#2E75B6]">Open ›</span>
                        </button></li>
                      ))}
                    </ul>
                  </section>
                )}
                {PB && <ProdBoard B={PB} targets={Object.fromEntries(kpis.map((k) => [k.id, kpiSetupOf(setup, k.id).target ?? null]))} />}
              </>
            )}
            {K1 && (() => {
              const k = K1, v = V[k.id] || {}, sK = kpiSetupOf(setup, k.id), st = stOf(k);
              const lists = [[topTitle(k), v.top, k.id === 'lossmin' ? 'min' : k.id === 'takt' ? 's' : 'qty'], ['Stations', v.stations], ['Models', v.models], ['Machines', v.machines]].filter(([, r]) => r?.length);
              return (
                <section id={`kpi-${k.id}`} className="scroll-mt-28 flex flex-col gap-3" aria-label={`${k.sr}. ${k.name}`}>
                  <div className="grid gap-3 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
                    <KpiCard k={k} v={v} s={sK} active onJump={() => setView('overview')} />
                    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-fs-18 font-extrabold text-slate-900">{k.sr}. {k.name}</h3>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-600">Phase {k.phase}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-600">{SRC[k.src]}</span>
                        {sK.owner && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-600">Owner: {sK.owner}</span>}
                        {canOpen(k.link) && <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page: k.link } }))} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-13 font-bold text-[#1F4E79] hover:bg-slate-50"><ExternalLink size={14} aria-hidden /> Detail page</button>}
                      </div>
                      <div className="rounded-md border-l-4 border-[#2E75B6] bg-[#F3F7FC] px-3 py-2 text-fs-14 text-slate-700"><b className="text-[#1F3864]">How it is worked out:</b> {k.formula}</div>
                      {v.detail && <p className="text-fs-14 font-semibold text-slate-800">{v.detail}</p>}
                      <p className="text-fs-13 text-slate-600">{sK.target != null ? <>Target {fmtKpi(sK.target, k.unit)} ({k.better === 'down' ? 'lower is better' : 'higher is better'}){STATUS[st].label ? <> — now <b style={{ color: STATUS[st].text }}>{STATUS[st].label.toLowerCase()}</b></> : null}.</> : 'No target set — the admin sets it in Setup → KPI setup.'}</p>
                    </div>
                  </div>
                  {PB ? <ProdBoard B={PB} only={k.id} targets={{ [k.id]: sK.target ?? null }} />
                    : lists.length > 0 && <div className="flex flex-wrap gap-3">{lists.map(([t, r, u]) => <TopList key={t} title={t} rows={r} unit={u} />)}</div>}
                  {k.id === 'childpart' && <RefusedScans rows={v.recent} catNames={X?.sc?.catNames} failed={(scan || []).filter((x) => x && !x.ok)} />}
                  {k.colls.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <h4 className="text-fs-14 font-extrabold text-[#1F3864]">Entries this KPI is worked out from</h4>
                      {k.colls.map((c) => <div key={c}>{records(c)}</div>)}
                    </div>
                  )}
                </section>
              );
            })()}
            {view === 'entries' && (
              <div className="flex flex-col gap-3">
                <p className="text-fs-13 text-slate-600">Every entry list of {G.name} in one place. Each list feeds the KPIs named on it.</p>
                {allColls.map((c) => (
                  <div key={c} className="flex flex-col gap-1">
                    <div className="flex flex-wrap gap-1.5 text-fs-12 font-bold text-slate-500">Feeds: {kpis.filter((k) => k.colls.includes(c)).map((k) => <button key={k.id} type="button" onClick={() => setView(k.id)} className="rounded-full bg-white px-2 py-0.5 text-[#1F4E79] ring-1 ring-slate-200 hover:bg-blue-50">{k.sr}. {k.name}</button>)}</div>
                    {records(c)}
                  </div>
                ))}
              </div>
            )}
            {!kpis.length && <p className="rounded-lg border border-slate-200 bg-white p-4 text-fs-14 text-slate-600">Every KPI of this area is switched off (KPI setup).</p>}
          </div>
          <p className="text-fs-12 text-slate-500">Targets, masters and who owns each KPI: Setup → KPI setup (admin).</p>
        </div>
      )}
    </div>
  );
}
