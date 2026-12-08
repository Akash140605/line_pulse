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

function KpiCard({ k, v, s, onJump }) {
  const st = STATUS[kpiStatus(v?.value, s.target, k.better)];
  return (
    <button type="button" onClick={onJump} data-testid={`kpi-card-${k.id}`} className="flex min-w-0 flex-col gap-1 rounded-[3px] border border-slate-200 p-3 text-left shadow-sm hover:shadow-md"
      style={{ background: st.bg, borderLeft: `4px solid ${st.bar}` }} aria-label={`${k.sr}. ${k.name}: ${fmtKpi(v?.value, k.unit)}${s.target != null ? `, target ${fmtKpi(s.target, k.unit)}` : ''}`}>
      <span className="flex items-start gap-1.5">
        <span className="shrink-0 rounded-[2px] bg-[#1F3864] px-1.5 text-fs-11 font-bold text-white">{k.sr}</span>
        <span className="min-w-0 text-fs-13 font-extrabold leading-tight text-slate-800">{k.name}</span>
      </span>
      <span className="font-mono text-fs-22 font-extrabold tabular-nums leading-none" style={{ color: st.text }}>{fmtKpi(v?.value, k.unit)}<span className="ml-1 font-sans text-fs-12 font-bold text-slate-500">{unitText(k.unit)}</span></span>
      <span className="text-fs-12 font-semibold text-slate-600">{s.target != null ? <>Target <b className="font-mono">{fmtKpi(s.target, k.unit)}</b>{st.label ? <span style={{ color: st.text }}> · {st.label}</span> : null}</> : 'No target'}</span>
      <span className="line-clamp-2 text-fs-12 text-slate-600" title={v?.detail}>{v?.detail || ''}</span>
      <span className="mt-auto text-fs-11 font-bold uppercase tracking-wide text-slate-400">{SRC[k.src]}{s.owner ? ` · ${s.owner}` : ''}</span>
    </button>
  );
}

function TopList({ title, rows, unit = 'qty' }) {
  if (!rows?.length) return null;
  const max = Math.max(...rows.map((r) => r.qty || 0), 1);
  return (
    <div className="min-w-0 flex-1 rounded-[3px] border border-slate-200 bg-white p-2" style={{ minWidth: 240 }}>
      <div className="mb-1 text-fs-12 font-extrabold uppercase tracking-wide text-slate-500">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 py-0.5 text-fs-13">
          <span className="min-w-0 flex-1 truncate" title={r.name}>{r.name}</span>
          <span className="h-2 rounded-sm bg-[#1F3864]" style={{ width: `${Math.max(4, (80 * (r.qty || 0)) / max)}px` }} aria-hidden />
          <span className="w-16 text-right font-mono font-bold tabular-nums">{nf(r.qty)}{unit === 'min' ? ' min' : unit === 's' ? ' s' : ''}</span>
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
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: IDS }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const jump = (id) => { const el = document.getElementById(`kpi-${id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const setOne = (c) => (fn) => setRecs((r) => ({ ...r, [c]: fn(r[c] || []) }));
  const shownColls = new Set();
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => !!id && (me?.role === 'admin' || !pages.size || pages.has(id));
  if (!G) return null;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label={G.label}>
      <HeaderBar label={`${G.label} filters`}>
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
        <button type="button" disabled={!V} onClick={() => exportPanel(bodyRef.current, `${G.label} ${group}`, periodText)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" aria-label="Download the screen as Excel"><FileSpreadsheet size={15} aria-hidden /> Screen</button>
      </HeaderBar>
      {(K.err || recErr) && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{K.err || recErr}</div>}
      {!V ? <PageLoader label={`Reading ${G.name} KPIs…`} /> : (
        <div ref={bodyRef} className="flex flex-col gap-3">
          <section aria-label={`${G.name} KPIs`}>
            <div className="mb-2 flex flex-wrap items-baseline gap-2">
              <h2 className="text-fs-18 font-extrabold text-[#1F3864]">{G.name}</h2>
              <span className="text-fs-13 font-semibold text-slate-600">{group} · {periodText}{off > 0 ? ` · ${off} KPI switched off in KPI setup` : ''}</span>
            </div>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
              {kpis.map((k) => <KpiCard key={k.id} k={k} v={V[k.id]} s={kpiSetupOf(setup, k.id)} onJump={() => jump(k.id)} />)}
            </div>
          </section>
          {kpis.map((k) => {
            const v = V[k.id] || {};
            const mine = k.colls.filter((c) => !shownColls.has(c));
            mine.forEach((c) => shownColls.add(c));
            const others = k.colls.filter((c) => !mine.includes(c));
            return (
              <section key={k.id} id={`kpi-${k.id}`} className="scroll-mt-28 rounded-[3px] border border-slate-200 bg-white p-3 shadow-sm" aria-label={`${k.sr}. ${k.name}`}>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="rounded-[2px] bg-[#1F3864] px-1.5 text-fs-12 font-bold text-white">{k.sr}</span>
                  <h3 className="text-fs-16 font-extrabold text-slate-900">{k.name}</h3>
                  <span className="font-mono text-fs-16 font-extrabold" style={{ color: STATUS[kpiStatus(v.value, kpiSetupOf(setup, k.id).target, k.better)].text }}>{fmtKpi(v.value, k.unit)}</span>
                  <span className="text-fs-12 font-semibold text-slate-500">Phase {k.phase}</span>
                  {canOpen(k.link) && <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page: k.link } }))} className="ml-auto inline-flex items-center gap-1 text-fs-13 font-bold text-blue-700 hover:underline"><ExternalLink size={13} aria-hidden /> Detail page</button>}
                </div>
                <p className="mt-1 text-fs-13 text-slate-600"><b>How:</b> {k.formula}</p>
                {v.detail && <p className="text-fs-13 font-semibold text-slate-700">{v.detail}</p>}
                {(v.top?.length || v.stations?.length || v.models?.length || v.machines?.length) ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <TopList title={k.id === 'childpart' ? 'Refused scans by kind' : k.id === 'lossmin' ? 'Loss reasons' : k.id === 'bdreasons' ? 'Breakdown reasons' : k.id === 'shift' ? 'Shifts' : k.id === 'takt' ? 'Station cycle (s)' : k.id === 'spares' ? 'Below minimum (last count)' : k.id === 'modelwise' ? 'Models' : 'Defects'}
                      rows={v.top} unit={k.id === 'lossmin' ? 'min' : k.id === 'takt' ? 's' : 'qty'} />
                    <TopList title="Stations" rows={v.stations} />
                    <TopList title="Models" rows={v.models} />
                    <TopList title="Machines" rows={v.machines} />
                  </div>
                ) : null}
                {k.id === 'childpart' && <RefusedScans rows={v.recent} catNames={X?.sc?.catNames} failed={(scan || []).filter((x) => x && !x.ok)} />}
                {mine.map((c) => (
                  <div key={c} className="mt-2">
                    <KpiRecords coll={c} def={K.schema?.collections?.[c]} rows={recs[c] || []} setRows={setOne(c)} canFill={fill.has(c)} lines={IDS} masters={masters} models={models} defDate={range.end > today ? today : range.end} />
                  </div>
                ))}
                {others.length > 0 && <p className="mt-1 text-fs-12 text-slate-500">Worked out from the entries above: {others.map((c) => K.schema?.collections?.[c]?.label || c).join(', ')}.</p>}
              </section>
            );
          })}
          {!kpis.length && <p className="rounded-lg border border-slate-200 bg-white p-4 text-fs-14 text-slate-600">Every KPI of this area is switched off (KPI setup).</p>}
          <p className="text-fs-12 text-slate-500">Targets, masters and who owns each KPI: Setup → KPI setup (admin).</p>
        </div>
      )}
    </div>
  );
}
