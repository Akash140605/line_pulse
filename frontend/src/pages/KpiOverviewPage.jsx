import React, { useEffect, useMemo, useState } from 'react';
import { Boxes, Gauge, ShieldCheck, ScanLine, Users, Wrench, Database, ChevronRight, ChevronLeft, LayoutGrid, PencilLine, Settings2, X, Cpu, Hammer, CheckCircle2, Hourglass } from 'lucide-react';
import { KPI_SETUPS } from '../components/KpiNav';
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
import { buildKpiContext, computeKpis, hvirKpiOf } from '../utils/kpiCalc';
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
const COLL_NAME = { stationct: 'Station cycle time', tests: 'Test results (function / HVIR / leak)', scrap: 'Scrap', trace: 'Traceability', childpart: 'Child part scans', fpa: 'FPA / LPA audits', manpower: 'Manpower & attendance', deploy: 'Station deployment', breakdown: 'Breakdowns', pm: 'PM done', spares: 'Spare stock count', sapord: 'SAP production orders', fg: 'FG transfer' };
const ALL_COLLS = [...new Set(KPI_GROUPS.flatMap((g) => collsOfPage(g.page)))];

/** how far the value is towards its target, 0 … 1 (lower-is-better: target ÷ value) */
function towards(v, t, better) {
  if (v == null || !Number.isFinite(v) || t == null || !(t > 0) || !better) return null;
  if (better === 'up') return Math.max(0, Math.min(1, v / t));
  return v <= 0 ? 1 : Math.max(0, Math.min(1, t / v));
}

/** open an area page and jump to one of its KPIs */
function openKpi(page, id, prefix = 'kpi-') {
  window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
  if (!id) return;
  let n = 0;
  const t = setInterval(() => {
    const el = document.getElementById(`${prefix}${id}`);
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

/**
 * 15-12-2026 (plant: "7 card dikhen, uske andar sub KPI card, phir uske andar page; jo under development ya hardware
 * requirement hai woh us tarah se dikhe; clean dashboard"): how far each KPI is — live (the MES works it out), hardware
 * required (a tester / scanner still to be connected; a value shown comes from the manual entry), under development.
 */
export const READY = {
  childpart: ['hw', 'Child-part scanner (poka-yoke) at the station to be connected'],
  functest: ['hw', 'Function tester data link to be connected'],
  leak: ['hw', 'Leak / performance tester data link to be connected'],
  sapord: ['dev', 'SAP production order link under development'],
  scrappost: ['dev', 'SAP scrap posting link under development'],
  fgxfer: ['dev', 'SAP FG transfer link under development'],
};
const READY_UI = {
  live: { label: 'Live', icon: CheckCircle2, bg: '#ECFDF5', fg: '#166534' },
  hw: { label: 'Hardware required', icon: Cpu, bg: '#F5F3FF', fg: '#5B21B6' },
  dev: { label: 'Under development', icon: Hammer, bg: '#FFF7ED', fg: '#9A3412' },
  wait: { label: 'Waiting for data', icon: Hourglass, bg: '#F1F5F9', fg: '#475569' },
};
// a KPI the MES already works out (it has a value) is live; without a value: hardware / development as above, else waiting for data
const readyOf = (k, v) => { if (v?.value != null && Number.isFinite(v.value)) return { key: 'live', why: '' }; const r = READY[k.id]; return r ? { key: r[0], why: r[1] } : { key: 'wait', why: 'No entry / data for this period yet' }; };
const Badge = ({ r }) => { const U = READY_UI[r.key]; const I = U.icon; return <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: U.bg, color: U.fg }} title={r.why || U.label}><I size={11} aria-hidden />{U.label}</span>; };

/** level 1: one clean card per area — health, on / near / below and how many KPIs are live */
function AreaCard({ g, i, kpis, V, setup, onOpen }) {
  const A = AREA[g.page] || AREA.kpiprod;
  const Icon = A.icon;
  const counts = { good: 0, watch: 0, bad: 0, none: 0 };
  const rc = { live: 0, hw: 0, dev: 0, wait: 0 };
  kpis.forEach((k) => { counts[kpiStatus(V?.[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better)] += 1; rc[readyOf(k, V?.[k.id]).key] += 1; });
  const scored = counts.good + counts.watch + counts.bad;
  const score = scored ? Math.round(((counts.good + counts.watch * 0.5) / scored) * 100) : null;
  return (
    <button type="button" onClick={onOpen} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500" data-testid={`kpia-${g.page}`} aria-label={`${g.name}: open its ${kpis.length} KPIs`}>
      <div className="px-4 pb-3 pt-3 text-white" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }}>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon size={22} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/70">KPI {i + 1} · {kpis.length} {kpis.length === 1 ? 'measure' : 'measures'}</div>
            <h3 className="text-fs-17 font-extrabold leading-tight">{g.name}</h3>
          </div>
          <div className="text-right leading-none"><div className="font-mono font-extrabold tabular-nums" style={{ fontSize: 30 }}>{score == null ? '—' : `${score}%`}</div><div className="mt-1 text-[10px] font-semibold text-white/70">health</div></div>
        </div>
        <div className="mt-3"><Health counts={counts} total={kpis.length || 1} /></div>
      </div>
      <div className="grid grid-cols-4 divide-x divide-slate-100 border-b border-slate-100 text-center">
        {[['good', 'On'], ['watch', 'Near'], ['bad', 'Below'], ['none', 'No data']].map(([k, l]) => (
          <div key={k} className="py-2"><b className="block font-mono text-fs-17 tabular-nums" style={{ color: k === 'none' ? '#64748B' : STATUS[k].text }}>{counts[k]}</b><span className="text-[11px] font-semibold text-slate-500">{l}</span></div>))}
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-1.5 px-4 py-2.5">
        {rc.live > 0 && <span className="text-fs-12 font-semibold text-emerald-700">{rc.live} live</span>}
        {rc.wait > 0 && <span className="text-fs-12 font-semibold text-slate-500">· {rc.wait} waiting for data</span>}
        {rc.hw > 0 && <Badge r={{ key: 'hw', why: `${rc.hw} KPI(s) need a tester / scanner connected` }} />}
        {rc.dev > 0 && <Badge r={{ key: 'dev', why: `${rc.dev} KPI(s) under development` }} />}
        <span className="ml-auto inline-flex items-center gap-0.5 text-fs-12 font-bold text-blue-700 group-hover:underline">Open <ChevronRight size={14} aria-hidden /></span>
      </div>
    </button>
  );
}

/** level 2: the KPIs of one area as cards — value against target, readiness; a click opens the KPI's page */
function KpiCard({ k, g, v, setup, canOpen }) {
  const sv = kpiSetupOf(setup, k.id);
  const sk = kpiStatus(v?.value, sv.target, k.better); const S = STATUS[sk];
  const has = v?.value != null && Number.isFinite(v.value);
  const f = towards(v?.value, sv.target, k.better);
  const r = readyOf(k, v);
  const page = k.link && canOpen(k.link) ? k.link : g.page;
  const can = canOpen(page);
  const muted = r.key === 'hw' || r.key === 'dev';
  return (
    <button type="button" disabled={!can} onClick={() => (page === g.page ? openKpi(g.page, k.id) : openKpi(page))} data-testid={`kpia-k-${k.id}`}
      className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:cursor-default"
      style={{ borderTop: `4px solid ${muted ? READY_UI[r.key].fg : S.bar}`, opacity: muted && !has ? 0.92 : 1 }} title={`${k.no}. ${k.name}\n${k.formula}`}>
      <div className="flex items-start gap-2 px-3.5 pt-3">
        <span className="font-mono text-fs-12 font-bold text-slate-400">{k.no}</span>
        <span className="min-w-0 flex-1 text-fs-14 font-extrabold leading-tight" style={{ color: '#1F3864' }}>{k.name}</span>
      </div>
      <div className="px-3.5 pt-1.5"><Badge r={r} /></div>
      <div className="flex items-baseline gap-2 px-3.5 pt-2">
        <b className="font-mono font-extrabold leading-none tabular-nums" style={{ fontSize: 30, color: !has ? '#94A3B8' : sk === 'none' ? '#1F3864' : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}</b>
        {has && unitText(k.unit) && <span className="text-fs-12 font-bold text-slate-400">{unitText(k.unit)}</span>}
        <span className="ml-auto text-right font-mono text-fs-12 text-slate-500">{sv.target != null ? <>target <b className="text-slate-700">{fmtKpi(sv.target, k.unit)}</b></> : 'no target'}</span>
      </div>
      <div className="px-3.5 pt-2"><div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>{f != null && <div className="h-full rounded-full" style={{ width: `${Math.round(f * 100)}%`, background: S.bar }} />}</div></div>
      <p className="flex-1 px-3.5 pt-2 text-fs-12 leading-snug text-slate-600" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{muted ? r.why : v?.detail || r.why || k.formula}</p>
      <div className="flex items-center gap-2 border-t border-slate-100 px-3.5 py-2">
        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: S.bg, color: S.text }}>{S.label}</span>
        {can && <span className="ml-auto inline-flex items-center gap-0.5 text-fs-12 font-bold text-blue-700">Open page <ChevronRight size={13} aria-hidden /></span>}
      </div>
    </button>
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
  const can = canOpen(g.page);
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md" aria-label={g.name} data-testid={`kpia-${g.page}`}>
      <button type="button" disabled={!can} onClick={() => openKpi(g.page)} className="px-3 pb-2 pt-2 text-left text-white" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }} title={`Open ${g.label}`}>
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15"><Icon size={16} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">KPI {i + 1} · {kpis.length} {kpis.length === 1 ? "measure" : "measures"}</div>
            <h3 className="truncate text-fs-15 font-extrabold leading-tight">{g.name}</h3>
          </div>
          <div className="text-right leading-none">
            <div className="font-mono text-fs-20 font-extrabold tabular-nums">{score == null ? '—' : `${score}%`}</div>
            <div className="text-[10px] font-semibold text-white/70">health</div>
          </div>
        </div>
        <div className="mt-1.5"><Health counts={counts} total={kpis.length || 1} /></div>
        <div className="mt-1 flex flex-wrap gap-x-2.5 text-[10px] font-semibold text-white/85">
          <span>{counts.good} on</span><span>{counts.watch} near</span><span>{counts.bad} below</span>{counts.none > 0 && <span className="text-white/70">{counts.none} no target/data</span>}
        </div>
      </button>
      {kpis.length === 1 ? (() => {
        // 14-12-2026 (plant: "Testing & Traceability me bs HVIR test"): an area with one KPI shows it big
        const k = kpis[0]; const v = V?.[k.id] || {}; const sv = kpiSetupOf(setup, k.id); const sk = st(k); const S = STATUS[sk];
        const has = v.value != null && Number.isFinite(v.value); const f = towards(v.value, sv.target, k.better);
        return (
          <button type="button" onClick={() => openKpi(g.page, k.id)} disabled={!can} data-testid={`kpia-k-${k.id}`}
            className="flex flex-1 flex-col justify-center gap-2 px-4 py-4 text-left hover:bg-sky-50 disabled:cursor-default" title={`${k.no}. ${k.name}\n${k.formula}`}>
            <span className="flex items-center gap-2 text-fs-13 font-bold text-slate-700"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: S.bar }} /><span className="font-mono text-fs-11 text-slate-400">{k.no}</span>{k.name}</span>
            <span className="flex items-baseline gap-2">
              <b className="font-mono font-extrabold leading-none tabular-nums" style={{ fontSize: 42, color: sk === "none" ? "#1F3864" : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}</b>
              {has && unitText(k.unit) && <span className="text-fs-13 font-bold text-slate-400">{unitText(k.unit)}</span>}
              {sv.target != null && <span className="ml-auto font-mono text-fs-12 text-slate-500">target {fmtKpi(sv.target, k.unit)}</span>}
            </span>
            {f != null && <span className="h-2 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.round(f * 100)}%`, background: S.bar }} /></span>}
            <span className="text-fs-12 leading-snug text-slate-500">{v.detail || k.formula}</span>
          </button>);
      })() : (
      <ul className="flex flex-1 flex-col divide-y divide-slate-100">
        {kpis.map((k) => {
          const v = V?.[k.id] || {}; const sv = kpiSetupOf(setup, k.id); const sk = st(k); const S = STATUS[sk];
          const has = v.value != null && Number.isFinite(v.value);
          const f = towards(v.value, sv.target, k.better);
          return (
            <li key={k.id} className="relative">
              <button type="button" onClick={() => openKpi(g.page, k.id)} disabled={!can} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-sky-50 disabled:cursor-default"
                title={`${k.no}. ${k.name}\n${k.formula}${v.detail ? `\n${v.detail}` : ''}${sv.target != null ? `\nTarget ${fmtKpi(sv.target, k.unit)}` : ''}`} data-testid={`kpia-k-${k.id}`}>
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: S.bar }} />
                <span className="w-4 shrink-0 text-right font-mono text-[10px] text-slate-400">{k.no}</span>
                <span className="min-w-0 flex-1 truncate text-fs-12 font-semibold text-slate-800">{k.name}</span>
                <span className="shrink-0 font-mono text-fs-13 font-extrabold tabular-nums" style={{ color: sk === 'none' ? '#1F3864' : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}{has && unitText(k.unit) ? <span className="ml-0.5 font-sans text-[10px] font-bold text-slate-400">{unitText(k.unit)}</span> : null}</span>
                {sv.target != null && <span className="shrink-0 text-right font-mono text-[10px] text-slate-400" style={{ width: 52 }}>/ {fmtKpi(sv.target, k.unit)}</span>}
              </button>
              {f != null && <span aria-hidden className="absolute bottom-0 left-0 h-[2px]" style={{ width: `${Math.round(f * 100)}%`, background: S.bar, opacity: 0.7 }} />}
            </li>);
        })}
        {!kpis.length && <li className="px-3 py-2 text-fs-12 text-slate-500">Every KPI of this area is switched off (KPI setup).</li>}
      </ul>
      )}
    </section>
  );
}

/** the edit panel: every entry list of the KPIs, area by area — a click opens it on its area page */
function EditPanel({ onClose, schema, canOpen }) {
  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-slate-900/40" onClick={onClose} role="dialog" aria-modal="true" aria-label="KPI entries">
      <div className="flex h-full w-full flex-col bg-white shadow-2xl" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()} data-testid="kpia-edit">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <PencilLine size={18} className="text-[#1F3864]" aria-hidden /><b className="text-fs-16 text-[#1F3864]">Edit — KPI entries</b>
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="mb-2 text-fs-12 text-slate-500">What the scans cannot know is entered here — pick a list, it opens on its area page ready to fill.</p>
          {KPI_GROUPS.map((g) => {
            const cs = collsOfPage(g.page);
            if (!cs.length || !canOpen(g.page)) return null;
            const A = AREA[g.page]; const Icon = A.icon;
            return (
              <div key={g.page} className="mb-3">
                <div className="mb-1 flex items-center gap-1.5 text-fs-12 font-extrabold uppercase tracking-wide" style={{ color: A.c1 }}><Icon size={13} aria-hidden />{g.name}</div>
                <div className="flex flex-col gap-1">
                  {cs.map((c) => (
                    <button key={c} type="button" onClick={() => { onClose(); openKpi(g.page, c, 'kpi-entry-'); }} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-fs-13 font-semibold text-slate-800 hover:border-slate-400 hover:bg-sky-50" data-testid={`kpia-e-${c}`}>
                      <span><span className="block">{schema?.collections?.[c]?.label || COLL_NAME[c] || c}</span><span className="block text-fs-11 font-normal text-slate-500">feeds {kpisOf(g.page).filter((k) => k.colls.includes(c)).map((k) => k.name).join(', ')}</span></span><ChevronRight size={14} className="text-slate-400" aria-hidden />
                    </button>))}
                </div>
              </div>);
          })}
        </div>
      </div>
    </div>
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
  // 14-12-2026: KPI 21 HVIR / safety test from the HVIR tester (read only, api/hvir.php summary)
  const [hv, setHv] = useState(null);
  useEffect(() => { let live = true; api.hvir({ from: range.start, to: endT, limit: 1 }).then((j) => live && setHv(j?.ok ? j.summary : null)).catch(() => live && setHv(null)); return () => { live = false; }; }, [range.start, range.end, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const X = useMemo(() => (R ? buildKpiContext({
    R, lines: D.al?.lines || [], ent: D.ent, ids: IDS, start: range.start, end: range.end, recs, setup, plans,
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(IDS.map((l) => [l, stdMpOf(cost, l)])), scan, trace, hvir: hvirKpiOf(hv, sel === 'all' ? null : IDS),
  }) : null), [R, D.al, D.ent, IDS, range.start, range.end, recs, setup, plans, ui?.hpr?.rate, cost, scan, trace, hv]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => me?.role === 'admin' || !pages.size || pages.has(id);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const [edit, setEdit] = useState(false);
  const [area, setArea] = useSharedState('kpiArea', null, (v) => v == null || KPI_GROUPS.some((g) => g.page === v));   // level 2: one area open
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
          <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-2.5 text-white shadow-sm" style={{ background: 'linear-gradient(120deg,#0B1F3F,#1F3864 55%,#2E5C9A)' }} aria-label="All KPIs">
            <LayoutGrid size={20} aria-hidden />
            <div className="leading-tight">
              <h2 className="text-fs-17 font-extrabold">MES KPIs — 7 areas</h2>
              <div className="text-fs-11 text-white/75">{group} · {periodText} · {tot.all} KPIs</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['good', 'watch', 'bad', 'none'].map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: k === 'none' ? '#CBD5E1' : STATUS[k].bar }} />
                  <b className="font-mono text-fs-15 tabular-nums">{tot[k]}</b><span className="text-[11px] font-semibold text-white/80">{STATUS[k].label}</span>
                </span>))}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {/* 15-12-2026 (clean dashboard): the systems are in the KPI bar above, not repeated here */}
              <button type="button" onClick={() => setEdit(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-fs-12 font-extrabold text-white shadow hover:bg-emerald-700" data-testid="kpia-editbtn"><PencilLine size={14} aria-hidden />Edit</button>
              {KPI_SETUPS.filter(([id]) => canOpen(id)).map(([id, l]) => (
                <button key={id} type="button" onClick={() => openKpi(id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-fs-12 font-extrabold text-slate-900 shadow" data-testid={`kpia-set-${id}`}><Settings2 size={14} aria-hidden />{l === 'KPI setup' ? 'Setup' : l}</button>))}
            </div>
            <div className="basis-full"><div className="flex h-1.5 overflow-hidden rounded-full bg-white/15">{['good', 'watch', 'bad', 'none'].map((k) => tot[k] > 0 && <span key={k} style={{ width: `${(tot[k] / (tot.all || 1)) * 100}%`, background: k === 'none' ? 'rgba(255,255,255,.3)' : STATUS[k].bar }} />)}</div></div>
          </section>
          {(() => {
            const cur = areas.find((a) => a.g.page === area);
            if (!cur) return (
              <div className="grid items-stretch gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }} data-testid="kpia-boxes">
                {areas.map(({ g, kpis }, i) => <AreaCard key={g.page} g={g} i={i} kpis={kpis} V={V} setup={setup} onOpen={() => setArea(g.page)} />)}
              </div>);
            const i = areas.indexOf(cur); const A = AREA[cur.g.page] || AREA.kpiprod; const Icon = A.icon;
            return (
              <section className="flex flex-col gap-3" data-testid="kpia-area" aria-label={cur.g.name}>
                <div className="flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-white shadow-sm" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }}>
                  <button type="button" onClick={() => setArea(null)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/15 px-3 text-fs-13 font-bold hover:bg-white/25" data-testid="kpia-back"><ChevronLeft size={16} aria-hidden /> All areas</button>
                  <Icon size={20} aria-hidden />
                  <h2 className="text-fs-17 font-extrabold">KPI {i + 1} · {cur.g.name}</h2>
                  <span className="text-fs-12 text-white/80">{cur.kpis.length} measures · {group} · {periodText}</span>
                  <div className="ml-auto flex flex-wrap gap-1">
                    {areas.map((a, j) => <button key={a.g.page} type="button" onClick={() => setArea(a.g.page)} aria-pressed={a.g.page === area} title={a.g.name} className={`h-8 min-w-8 rounded-lg px-2 text-fs-12 font-extrabold ${a.g.page === area ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25'}`} style={a.g.page === area ? { color: A.c1 } : undefined}>{j + 1}</button>)}
                    {canOpen(cur.g.page) && <button type="button" onClick={() => openKpi(cur.g.page)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-3 text-fs-12 font-extrabold" style={{ color: A.c1 }}>Entries & details <ChevronRight size={13} aria-hidden /></button>}
                  </div>
                </div>
                <div className="grid items-stretch gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))' }} data-testid="kpia-cards">
                  {cur.kpis.map((k) => <KpiCard key={k.id} k={k} g={cur.g} v={V[k.id]} setup={setup} canOpen={canOpen} />)}
                </div>
              </section>);
          })()}
          <p className="text-fs-11 text-slate-500">Health = KPIs on target (near counts half) ÷ KPIs with a target · click an area for its KPIs, a KPI for its page · Live = worked out by the MES · Hardware required = a tester / scanner still to be connected · Under development = being built.</p>
          {edit && <EditPanel onClose={() => setEdit(false)} schema={K.schema} canOpen={canOpen} />}
        </>
      )}
    </div>
  );
}
