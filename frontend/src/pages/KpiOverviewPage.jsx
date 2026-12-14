import React, { useEffect, useMemo, useState } from 'react';
import { Boxes, Gauge, ShieldCheck, ScanLine, Users, Wrench, Database, ChevronRight, LayoutGrid } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { dmy, useOleData, useOleLines, groupNameOf } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';
import { reworkRate, stdMpOf } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import useKpiSetup from '../hooks/useKpiSetup';
import { useAuth } from '../components/AuthGate';
import { api } from '../api';
import { useSharedState } from '../utils/sharedFilter';
import { useLastScans } from '../hooks/useLastScans';
import { KPI_GROUPS, kpisOf, collsOfPage, kpiSetupOf, kpiStatus } from '../utils/kpiCatalog';
import { buildKpiContext, computeKpis } from '../utils/kpiCalc';
import { fmtKpi } from './KpiGroupPage';

/**
 * KPI overview (14-12-2026, plant: "jo 7 KPI hain ek page banao single, usme 7 box hon aur uski sub-details hon, UI/UX
 * achha karo"). One page: the seven areas of the plant's KPI list as seven boxes — each with its health (on / near /
 * below target), and every KPI of the area inside with its value of the period, target and a bar towards the target.
 * A click on a KPI opens its area page at that KPI. The same counting as the KPI pages (utils/kpiCalc).
 */
const STATUS = {
  good: { bar: '#16A34A', bg: '#ECFDF5', text: '#166534', label: 'On target' },
  watch: { bar: '#F59E0B', bg: '#FFFBEB', text: '#92400E', label: 'Near target' },
  bad: { bar: '#DC2626', bg: '#FEF2F2', text: '#991B1B', label: 'Below target' },
  none: { bar: '#94A3B8', bg: '#F8FAFC', text: '#475569', label: 'No target / data' },
};
const AREA = {
  kpiprod: { icon: Boxes, c1: '#1F3864', c2: '#2E5C9A' },
  kpiline: { icon: Gauge, c1: '#0F4C5C', c2: '#16798F' },
  kpiqual: { icon: ShieldCheck, c1: '#14532D', c2: '#1E7B44' },
  kpitest: { icon: ScanLine, c1: '#4C1D95', c2: '#6D3FC0' },
  kpiman: { icon: Users, c1: '#7C2D12', c2: '#B4541E' },
  kpimnt: { icon: Wrench, c1: '#374151', c2: '#5B6474' },
  kpisap: { icon: Database, c1: '#0C4A6E', c2: '#1A6FA3' },
};
const unitText = (u) => (u === '%' || u === '₹' || u === 'min' || u === 'count' ? '' : u);
const ALL_COLLS = [...new Set(KPI_GROUPS.flatMap((g) => collsOfPage(g.page)))];

/** how far the value is towards its target, 0 … 1 (lower-is-better: target ÷ value) */
function towards(v, t, better) {
  if (v == null || !Number.isFinite(v) || t == null || !(t > 0) || !better) return null;
  if (better === 'up') return Math.max(0, Math.min(1, v / t));
  return v <= 0 ? 1 : Math.max(0, Math.min(1, t / v));
}

/** open an area page and jump to one of its KPIs */
function openKpi(page, id) {
  window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
  if (!id) return;
  let n = 0;
  const t = setInterval(() => {
    const el = document.getElementById(`kpi-${id}`);
    if (el) { clearInterval(t); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('ring-2', 'ring-sky-400'); setTimeout(() => el.classList.remove('ring-2', 'ring-sky-400'), 2200); }
    if (++n > 60) clearInterval(t);
  }, 250);
}

function Health({ counts, total }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/20" aria-hidden>
      {['good', 'watch', 'bad', 'none'].map((k) => counts[k] > 0 && <span key={k} style={{ width: `${(counts[k] / total) * 100}%`, background: k === 'none' ? 'rgba(255,255,255,.35)' : STATUS[k].bar }} />)}
    </div>
  );
}

function AreaBox({ g, i, kpis, V, setup, canOpen }) {
  const A = AREA[g.page] || AREA.kpiprod;
  const Icon = A.icon;
  const st = (k) => kpiStatus(V?.[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better);
  const counts = { good: 0, watch: 0, bad: 0, none: 0 };
  kpis.forEach((k) => { counts[st(k)] += 1; });
  const scored = counts.good + counts.watch + counts.bad;
  const score = scored ? Math.round(((counts.good + counts.watch * 0.5) / scored) * 100) : null;
  return (
    <section className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg" aria-label={g.name} data-testid={`kpia-${g.page}`}>
      <button type="button" disabled={!canOpen(g.page)} onClick={() => openKpi(g.page)} className="relative px-4 pb-3 pt-3.5 text-left text-white" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }} title={`Open ${g.label}`}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25"><Icon size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-fs-11 font-bold uppercase tracking-widest text-white/70">KPI {i + 1} · {kpis.length} measures</div>
            <h3 className="truncate text-fs-18 font-extrabold leading-tight">{g.name}</h3>
          </div>
          <div className="text-right">
            <div className="font-mono text-fs-24 font-extrabold leading-none tabular-nums">{score == null ? '—' : `${score}%`}</div>
            <div className="text-fs-11 font-semibold text-white/70">health</div>
          </div>
        </div>
        <div className="mt-3"><Health counts={counts} total={kpis.length || 1} /></div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 text-fs-11 font-semibold text-white/85">
          <span>● {counts.good} on</span><span>● {counts.watch} near</span><span>● {counts.bad} below</span>{counts.none > 0 && <span className="text-white/60">{counts.none} no target / data</span>}
        </div>
      </button>
      <ul className="flex flex-1 flex-col divide-y divide-slate-100">
        {kpis.map((k) => {
          const v = V?.[k.id] || {}; const s = kpiSetupOf(setup, k.id); const sk = st(k); const S = STATUS[sk];
          const has = v.value != null && Number.isFinite(v.value);
          const f = towards(v.value, s.target, k.better);
          return (
            <li key={k.id}>
              <button type="button" onClick={() => openKpi(g.page, k.id)} disabled={!canOpen(g.page)} className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-slate-50 disabled:cursor-default" title={`${k.formula}${v.detail ? `\n${v.detail}` : ''}`} data-testid={`kpia-k-${k.id}`}>
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: S.bar }} />
                <span className="w-5 shrink-0 font-mono text-fs-11 text-slate-400">{k.sr}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-fs-13 font-semibold text-slate-800">{k.name}</span>
                  {f != null ? (
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${Math.round(f * 100)}%`, background: S.bar }} /></span>
                  ) : <span className="mt-0.5 block truncate text-fs-11 text-slate-400">{v.detail || (k.src === 'entry' ? 'from the entries of its page' : 'no target set')}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-fs-15 font-extrabold tabular-nums" style={{ color: sk === 'none' ? '#1F3864' : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}{has && unitText(k.unit) ? <span className="ml-0.5 font-sans text-fs-11 font-bold text-slate-400">{unitText(k.unit)}</span> : null}</span>
                  <span className="block text-fs-11 text-slate-400">{s.target != null ? `target ${fmtKpi(s.target, k.unit)}` : ' '}</span>
                </span>
                <ChevronRight size={14} className="shrink-0 text-slate-300 group-hover:text-slate-400" aria-hidden />
              </button>
            </li>);
        })}
        {!kpis.length && <li className="px-4 py-3 text-fs-13 text-slate-500">Every KPI of this area is switched off (KPI setup).</li>}
      </ul>
      {canOpen(g.page) && <button type="button" onClick={() => openKpi(g.page)} className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-fs-12 font-bold text-[#1F4E79] hover:bg-slate-100"><span className="truncate">Open {g.name} — details & entries</span> <ChevronRight size={14} aria-hidden /></button>}
    </section>
  );
}

export default function KpiOverviewPage() {
  const me = useAuth();
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const tick = String(D.updatedAt || '');
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: IDS }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: IDS, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: IDS, lastScans }) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const K = useKpiSetup();
  const setup = K.setup || {};
  const endT = range.end > today ? today : range.end;
  // the entries of every area, the Assembly plan of every day, the scanner checks and the station scans — as the area pages read them
  const [recs, setRecs] = useState({});
  useEffect(() => { let off = false; api.kpiRecs(ALL_COLLS, range.start, range.end).then((j) => { if (!off) setRecs(j?.rows || {}); }).catch(() => { if (!off) setRecs({}); }); return () => { off = true; }; }, [range.start, range.end, tick]);
  const [plans, setPlans] = useState({});
  useEffect(() => {
    let off = false; const days = []; for (let d = range.start; d <= endT && days.length < 62; d = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)) days.push(d);
    Promise.allSettled(days.map((d) => api.olePlan(d))).then((rs) => { if (off) return; const o = {}; rs.forEach((r, i) => { if (r.status === 'fulfilled' && r.value?.plan) o[days[i]] = r.value.plan; }); setPlans(o); });
    return () => { off = true; };
  }, [range.start, endT]);
  const [scan, setScan] = useState(null);
  useEffect(() => { let off = false; const s0 = new Date(Date.parse(`${endT}T00:00:00Z`) - 91 * 864e5).toISOString().slice(0, 10); const st = range.start < s0 ? s0 : range.start; Promise.allSettled(IDS.map((l) => api.scanChecks(l, st, endT))).then((rs) => { if (!off) setScan(rs.map((r, i) => (r.status === 'fulfilled' ? r.value : { line: IDS[i], ok: false, error: r.reason?.message || 'did not answer' }))); }); return () => { off = true; }; }, [IDS.join(), range.start, endT, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [trace, setTrace] = useState(null);
  useEffect(() => { let live = true; api.traceKpi(range.start, endT, IDS.map(Number)).then((j) => live && setTrace(j?.kpi || null)).catch(() => live && setTrace(null)); return () => { live = false; }; }, [IDS.join(), range.start, endT, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const X = useMemo(() => (R ? buildKpiContext({
    R, lines: D.al?.lines || [], ent: D.ent, ids: IDS, start: range.start, end: range.end, recs, setup, plans,
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(IDS.map((l) => [l, stdMpOf(cost, l)])), scan, trace,
  }) : null), [R, D.al, D.ent, IDS, range.start, range.end, recs, setup, plans, ui?.hpr?.rate, cost, scan, trace]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => me?.role === 'admin' || !pages.size || pages.has(id);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const areas = KPI_GROUPS.map((g) => ({ g, kpis: kpisOf(g.page).filter((k) => kpiSetupOf(setup, k.id).on) }));
  const tot = { good: 0, watch: 0, bad: 0, none: 0, all: 0 };
  if (V) for (const a of areas) for (const k of a.kpis) { tot[kpiStatus(V[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better)] += 1; tot.all += 1; }

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="KPI overview" data-testid="kpiall">
      <HeaderBar label="KPI overview filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
      </HeaderBar>
      {K.err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{K.err}</div>}
      {!V ? <PageLoader label="Reading the 7 KPI areas…" /> : (
        <>
          <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl px-5 py-4 text-white shadow-sm" style={{ background: 'linear-gradient(120deg,#0B1F3F,#1F3864 55%,#2E5C9A)' }} aria-label="All KPIs">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25"><LayoutGrid size={22} aria-hidden /></span>
              <div>
                <h2 className="text-fs-22 font-extrabold leading-tight">MES KPIs — 7 areas</h2>
                <div className="text-fs-13 text-white/75">{group} · {periodText} · {tot.all} KPIs</div>
              </div>
            </div>
            <div className="ml-auto flex flex-wrap gap-2">
              {['good', 'watch', 'bad', 'none'].map((k) => (
                <span key={k} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/15">
                  <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: k === 'none' ? '#CBD5E1' : STATUS[k].bar }} />
                  <b className="font-mono text-fs-20 tabular-nums">{tot[k]}</b><span className="text-fs-12 font-semibold text-white/80">{STATUS[k].label}</span>
                </span>))}
            </div>
            <div className="basis-full"><div className="flex h-2.5 overflow-hidden rounded-full bg-white/15">{['good', 'watch', 'bad', 'none'].map((k) => tot[k] > 0 && <span key={k} style={{ width: `${(tot[k] / (tot.all || 1)) * 100}%`, background: k === 'none' ? 'rgba(255,255,255,.3)' : STATUS[k].bar }} />)}</div></div>
          </section>
          <div className="grid items-stretch gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))' }} data-testid="kpia-boxes">
            {areas.map(({ g, kpis }, i) => <AreaBox key={g.page} g={g} i={i} kpis={kpis} V={V} setup={setup} canOpen={canOpen} />)}
          </div>
          <p className="text-fs-12 text-slate-500">Health = KPIs on target (near target counts half) ÷ KPIs with a target. Click a KPI to open it on its area page. Targets: Setup → KPI setup.</p>
        </>
      )}
    </div>
  );
}
