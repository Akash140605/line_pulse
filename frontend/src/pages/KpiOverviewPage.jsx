import { hvirFetch } from '../utils/hvirAll';
import { buildKpiReport, dayCells } from '../utils/kraReport';
import { downloadXlsx } from '../utils/xlsxWriter';
import { plantOf } from '../components/OleParts';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, ArrowUpRight, PencilLine, Settings2, X, Cpu, Hammer, CheckCircle2, Hourglass, AlertTriangle, XCircle, Plus, Wrench } from 'lucide-react';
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
import { KPI_GROUPS, kpisOf, collsOfPage, kpiSetupOf, kpiStatus, KPI_ONLY_FLAG, KPI_ONLY_PAGES } from '../utils/kpiCatalog';
import { buildKpiContext, computeKpis, hvirKpiOf, skillMxOf } from '../utils/kpiCalc';
import { matrixSummary } from '../utils/skillMatrix';
import { fmtKpi } from './KpiGroupPage';
import { AREA, openKpi, openKpiInFrame } from '../components/KpiTrail';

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
const unitText = (u) => (u === '%' || u === '₹' || u === 'min' || u === 'count' ? '' : u);
const COLL_NAME = { stationct: 'Station cycle time', tests: 'Test results (function / HVIR / leak)', scrap: 'Scrap', trace: 'Traceability', childpart: 'Child part scans', fpa: 'FPA / LPA audits', manpower: 'Manpower & attendance', deploy: 'Station deployment', breakdown: 'Breakdowns', pm: 'PM done', spares: 'Spare stock count', sapord: 'SAP production orders', fg: 'FG transfer' };
const ALL_COLLS = [...new Set(KPI_GROUPS.flatMap((g) => collsOfPage(g.page)))];

/** how far the value is towards its target, 0 … 1 (lower-is-better: target ÷ value) */
function towards(v, t, better) {
  if (v == null || !Number.isFinite(v) || t == null || !(t > 0) || !better) return null;
  if (better === 'up') return Math.max(0, Math.min(1, v / t));
  return v <= 0 ? 1 : Math.max(0, Math.min(1, t / v));
}


// hover lift (the Tailwind build of the app has no hover:-translate / hover:shadow-lg)
const LIFT_CSS = '.kpia-lift{transition:transform .15s ease,box-shadow .15s ease}.kpia-lift:not(:disabled):hover{transform:translateY(-2px);box-shadow:0 12px 28px -8px rgba(15,23,42,.22)!important}.kpia-go{transition:gap .15s}.kpia-lift:hover .kpia-go{gap:6px}.kpia-lift:hover .kpia-arrow{color:#2563EB}';
const SCORE_C = (p) => (p == null ? '#94A3B8' : p >= 80 ? '#16A34A' : p >= 50 ? '#F59E0B' : '#DC2626');
const scoreOf = (c) => { const n = c.good + c.watch + c.bad; return n ? Math.round(((c.good + c.watch * 0.5) / n) * 100) : null; };

/** a health ring: how many KPIs with a target are on it (near counts half) */
function Ring({ pct, size = 60, stroke = 6, label = 'health' }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const col = SCORE_C(pct);
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={`${label} ${pct == null ? 'no data' : `${pct}%`}`}>
      <svg width={size} height={size} aria-hidden style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E8EDF4" strokeWidth={stroke} />
        {pct != null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <b className="font-mono font-extrabold tabular-nums" style={{ fontSize: size * 0.25, color: pct == null ? '#94A3B8' : '#0F172A' }}>{pct == null ? '—' : `${pct}%`}</b>
        {size >= 56 && <span className="mt-0.5 font-semibold text-slate-400" style={{ fontSize: 9, textTransform: 'none' }}>{label}</span>}
      </span>
    </span>
  );
}

/** on / near / below / no data as one thin bar */
function StatusBar({ counts, total, h = 6 }) {
  return (
    <div className="flex w-full overflow-hidden rounded-full" style={{ gap: 2, height: h, background: '#EEF2F7' }} aria-hidden>
      {['good', 'watch', 'bad', 'none'].map((k) => counts[k] > 0 && <span key={k} style={{ width: `${(counts[k] / (total || 1)) * 100}%`, background: k === 'none' ? '#CBD5E1' : STATUS[k].bar }} />)}
    </div>
  );
}
const Dot = ({ k, n, l }) => <span className="inline-flex items-center gap-1 whitespace-nowrap"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: k === 'none' ? '#CBD5E1' : STATUS[k].bar }} /><b className="tabular-nums text-slate-800">{n}</b><span className="text-slate-500">{l}</span></span>;

/**
 * 15-12-2026 (plant: "7 card dikhen, uske andar sub KPI card, phir uske andar page; jo under development ya hardware
 * requirement hai woh us tarah se dikhe; clean dashboard"): how far each KPI is — live (the MES works it out), hardware
 * required (a tester / scanner still to be connected; a value shown comes from the manual entry), under development.
 */
export const READY = {
  // 15-12-2026 (plant: "serial number traceability aur child part scan me hardware ki wajah se pending dikhao"): the third
  // field true = pending even with a value (the value so far is shown grey, the KPI is not counted in the health)
  trace: ['hw', 'Serial ↔ carton scanner link (hardware) pending — the value is from the line data so far', true],
  childpart: ['hw', 'Child-part scanning (spin motor, wash motor …) at the stations — hardware pending'],
  // functest / leak: taken by hand — the Quality entries (function / leakage inspection rework) give them
  fpalpa: ['pend', 'Pending — the FPA / LPA Audit page is ready; the KPI starts with the first audit rounds'],
  sapord: ['dev', 'SAP production order link under development'],
  scrappost: ['dev', 'SAP scrap posting link under development'],
  fgxfer: ['dev', 'SAP FG transfer link under development'],
};
const READY_UI = {
  live: { label: 'Live', icon: CheckCircle2, bg: '#ECFDF5', fg: '#166534' },
  hw: { label: 'Hardware pending', icon: Cpu, bg: '#F5F3FF', fg: '#5B21B6' },
  pend: { label: 'Pending', icon: Hourglass, bg: '#FFFBEB', fg: '#92400E' },
  dev: { label: 'Under development', icon: Hammer, bg: '#FFF7ED', fg: '#9A3412' },
  wait: { label: 'Waiting for data', icon: Hourglass, bg: '#F1F5F9', fg: '#475569' },
};
// a KPI the MES already works out (it has a value) is live — unless it is held pending (hardware); without a value:
// hardware / pending / development as above, else waiting for data
const readyOf = (k, v) => { const r = READY[k.id]; if (r?.[2]) return { key: r[0], why: r[1], held: true }; if (v?.value != null && Number.isFinite(v.value)) return { key: 'live', why: '' }; return r ? { key: r[0], why: r[1] } : { key: 'wait', why: 'No entry / data for this period yet' }; };
/** on / near / below target — 'none' for a KPI held pending (not counted in the health) */
export const stOf = (k, v, setup) => (READY[k.id]?.[2] ? 'none' : kpiStatus(v?.value, kpiSetupOf(setup, k.id).target, k.better));
const Badge = ({ r, n }) => { const U = READY_UI[r.key]; const I = U.icon; return <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: U.bg, color: U.fg }} title={r.why || U.label}><I size={11} aria-hidden />{n != null ? `${n} · ` : ''}{U.label}</span>; };

const countsOf = (kpis, V, setup) => {
  const counts = { good: 0, watch: 0, bad: 0, none: 0 }; const rc = { live: 0, hw: 0, pend: 0, dev: 0, wait: 0 };
  kpis.forEach((k) => { counts[stOf(k, V?.[k.id], setup)] += 1; rc[readyOf(k, V?.[k.id]).key] += 1; });
  return { counts, rc, score: scoreOf(counts) };
};

/** level 1 (15-12-2026 redesign, plant: "simple, clean aur fancy, faltu cheezen hatao"): one white card per area */
function AreaCard({ g, i, kpis, V, setup, onOpen, tall = false }) {
  // 15-12-2026 (plant: "ek hi saath saaton dikh jayen"): compact — the 7 areas with every sub-KPI fit one screen
  const A = AREA[g.page] || AREA.kpiprod; const Icon = A.icon;
  const { counts, rc, score } = countsOf(kpis, V, setup);
  return (
    <button type="button" onClick={onOpen} className="group relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl border bg-white px-3 pb-2 pt-2.5 text-left shadow-sm kpia-lift focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
      style={{ borderColor: '#E2E8F0' }} data-testid={`kpia-${g.page}`} aria-label={`${g.name}: open its ${kpis.length} KPIs`}>
      <span aria-hidden className="absolute inset-x-0 top-0" style={{ height: 3, background: `linear-gradient(90deg, ${A.c1}, ${A.c2})` }} />
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }}><Icon size={16} aria-hidden /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">KPI {i + 1} · {kpis.length}</span>
          <h3 className="text-fs-14 font-extrabold leading-tight text-slate-900" style={{ textTransform: 'none' }} title={g.name}>{g.name}</h3>
        </div>
        <Ring pct={score} size={42} stroke={5} />
      </div>
      <StatusBar counts={counts} total={kpis.length} h={4} />
      <ul className={tall ? "flex flex-1 flex-col" : "flex flex-col"} data-testid={`kpia-sub-${g.page}`}>
        {kpis.map((k) => {
          const v = V?.[k.id]; const r = readyOf(k, v); const sk = stOf(k, v, setup);
          const has = v?.value != null && Number.isFinite(v.value) && !r.held;
          const col = !has ? '#94A3B8' : sk === 'none' ? '#1F3864' : STATUS[sk].text;
          const dotC = !has ? (r.key === 'hw' ? '#7C3AED' : r.key === 'dev' ? '#EA580C' : r.key === 'pend' ? '#D97706' : '#CBD5E1') : sk === 'none' ? '#2563EB' : STATUS[sk].bar;
          const numTxt = has ? fmtKpi(v.value, k.unit) : '';
          const uTxt = has ? (unitText(k.unit) || '').replace(/^₹\s*\/\s*/, '/') : '';
          const valTxt = has ? `${fmtKpi(v.value, k.unit)}${unitText(k.unit) ? ` ${unitText(k.unit)}` : ''}` : r.key === 'hw' ? 'Hardware' : r.key === 'dev' ? 'In dev' : r.key === 'pend' ? 'Pending' : '—';
          const f = has ? towards(v.value, kpiSetupOf(setup, k.id).target, k.better) : null;
          return (
            <li key={k.id} className="flex flex-col justify-center border-b border-slate-100 py-1 last:border-b-0" style={tall ? { flex: '1 1 0', maxHeight: 84 } : undefined}>
              {tall ? (<>
                {/* 15-12-2026 (plant: "standard nahi lag raha"): one row — name left (2 lines max), value right, unit small; bar under */}
                <span className="flex items-center gap-2">
                  <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dotC }} />
                  <span className="min-w-0 flex-1 text-fs-13 font-semibold leading-tight text-slate-700" title={k.name} style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{k.name}</span>
                  {has ? (
                    <span className="shrink-0 text-right leading-none" style={{ whiteSpace: 'nowrap' }}>
                      <span className="font-mono text-fs-16 font-extrabold tabular-nums" style={{ color: col }}>{numTxt}</span>
                      {uTxt && <span className="ml-0.5 text-fs-11 font-semibold text-slate-400">{uTxt}</span>}
                    </span>
                  ) : valTxt === '—' ? (
                    <span className="shrink-0 text-fs-14 font-bold text-slate-300">—</span>
                  ) : (
                    <span className="shrink-0 rounded px-1.5 py-0.5 text-fs-10 font-bold uppercase" style={{ color: dotC, background: `${dotC}14`, border: `1px solid ${dotC}40`, letterSpacing: '.04em' }}>{valTxt}</span>
                  )}
                </span>
                <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full" style={{ marginLeft: 14, background: f != null ? '#EEF2F7' : 'transparent' }}>{f != null && <span className="block h-full rounded-full" style={{ width: `${Math.max(3, Math.round(f * 100))}%`, background: STATUS[sk].bar }} />}</span>
              </>) : (
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dotC }} />
                  <span className="min-w-0 flex-1 truncate text-fs-12 font-semibold leading-4 text-slate-700" title={k.name}>{k.name}</span>
                  <span className="shrink-0 font-mono text-fs-12 font-extrabold leading-4 tabular-nums" style={{ color: col }}>{valTxt}</span>
                </span>)}
            </li>);
        })}
      </ul>
      <div className="mt-auto flex items-center gap-1 pt-0.5 text-fs-11">
        {counts.good > 0 && <Dot k="good" n={counts.good} l="on" />}
        {counts.bad > 0 && <Dot k="bad" n={counts.bad} l="below" />}
        {rc.hw > 0 && <span className="font-bold" style={{ color: '#5B21B6' }} title={`${rc.hw} KPI(s): hardware pending`}>· {rc.hw} HW</span>}
        {rc.dev > 0 && <span className="font-bold" style={{ color: '#9A3412' }} title={`${rc.dev} KPI(s) under development`}>· {rc.dev} dev</span>}
        <span className="ml-auto inline-flex items-center font-bold kpia-go" style={{ color: A.c2 }}>View <ChevronRight size={13} aria-hidden /></span>
      </div>
    </button>
  );
}

/**
 * 15-12-2026 (plant: "isko kisi aur tarah se show karo ki dekhne me achha lage"): the big-screen scorecard — one row per
 * area (its name, health and counts on the left), its KPIs as tiles across the row: name, the value large in its status
 * colour, the target and a bar towards it. Seven columns, so the tiles line up from row to row like a scoreboard.
 */
/**
 * 15-12-2026 (plant: "achhe wale meters lagao"): a speedometer — red / amber / green zones, a needle at the value, the
 * value under the hub. zones: the share of the dial where amber and green start (0 … 1).
 */
function Gauge({ p, w = 64, zones = [0.5, 0.8], dark = false, text = null, sub = null }) {
  const h = Math.round(w * 0.62), cx = w / 2, cy = Math.round(w * 0.5), r = w * 0.4, sw = Math.max(4, w * 0.1);
  const pt = (t, rr = r) => [cx - rr * Math.cos(Math.PI * t), cy - rr * Math.sin(Math.PI * t)];
  const arc = (t0, t1, col, op = 1) => { const [x0, y0] = pt(t0), [x1, y1] = pt(t1); return <path d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`} fill="none" stroke={col} strokeOpacity={op} strokeWidth={sw} />; };
  const has = p != null && Number.isFinite(p); const q = has ? Math.max(0, Math.min(1, p)) : 0;
  const [nx, ny] = pt(q, r * 0.92);
  const ink = dark ? '#fff' : '#0F172A';
  return (
    <svg width={w} height={h + (text != null ? Math.round(w * 0.2) : 0)} viewBox={`0 0 ${w} ${h + (text != null ? Math.round(w * 0.2) : 0)}`} aria-hidden style={{ overflow: 'visible' }}>
      {has ? (<>
        {arc(0, zones[0], '#EF4444', 1)}{arc(zones[0], zones[1], '#F59E0B', 1)}{arc(zones[1], 1, '#22C55E', 1)}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={ink} strokeWidth={Math.max(1.8, w * 0.035)} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={Math.max(2.5, w * 0.055)} fill={ink} />
      </>) : arc(0, 1, dark ? '#FFFFFF' : '#CBD5E1', dark ? 0.35 : 1)}
      {text != null && <text x={cx} y={h + Math.round(w * 0.16)} textAnchor="middle" fontSize={Math.round(w * 0.2)} fontWeight="800" fill={ink}>{text}</text>}
      {sub && <text x={cx} y={cy - r - 3} textAnchor="middle" fontSize={9} fill={ink}>{sub}</text>}
    </svg>
  );
}
/** the meter of a KPI tile: towards its target (full = on target), the target under it */
function Meter({ f, tgt, label }) {
  return (
    <span className="flex shrink-0 flex-col items-center justify-end" title={`${label}${tgt ? ` · target ${tgt}` : ''} · ${Math.round(f * 100)}% of the way to the target`} data-testid="kpia-meter">
      <Gauge p={f} w={46} zones={[0.85, 0.97]} />
      {tgt && <span className="whitespace-nowrap font-semibold leading-none text-slate-600" style={{ fontSize: 11, marginTop: 1 }}>Tgt <b className="text-slate-900">{tgt}</b></span>}
    </span>
  );
}

function AreaRow({ g, i, kpis, V, setup, cols, onArea, onKpi, canOpen }) {
  const A = AREA[g.page] || AREA.kpiprod; const Icon = A.icon;
  const { counts, score } = countsOf(kpis, V, setup);
  return (
    <div className="grid min-h-0" style={{ gap: 4, gridTemplateColumns: `244px repeat(${cols}, minmax(0, 1fr))`, flex: '1 1 0' }} data-testid={`kpia-row-${g.page}`}>
      <button type="button" onClick={onArea} className="relative flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl text-left text-white shadow-sm kpia-lift focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
        style={{ padding: '6px 8px 6px 12px', background: `linear-gradient(120deg, ${A.c1}, ${A.c2})` }} data-testid={`kpia-${g.page}`} aria-label={`${g.name}: open its ${kpis.length} KPIs`}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: 'rgba(255,255,255,.16)' }}><Icon size={16} aria-hidden /></span>
        {/* 15-12-2026 (plant: "KPI 2 upar ghusa"): the name up to 2 lines, the number and counts in one short line — nothing spills */}
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block font-extrabold" style={{ fontSize: 15, letterSpacing: '-0.01em', textTransform: 'none', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={g.name}>{g.name}</span>
          <span className="mt-0.5 block truncate font-semibold" style={{ fontSize: 11.5, color: 'rgba(255,255,255,.92)' }}>KPI {i + 1} · {kpis.length} KPIs</span>
        </span>
        {/* 15-12-2026 (plant: "meter samajh nahi aa raha"): the health as words — % on target, how many of how many, a split bar */}
        {(() => { const n = counts.good + counts.watch + counts.bad; return (
          <span className="flex shrink-0 flex-col items-end rounded-lg px-2 py-1 leading-none" style={{ background: 'rgba(255,255,255,.14)', width: 64 }} title="KPIs with a target and data: on target (near counts half)" data-testid="kpia-gauge">
            <b className="font-mono font-extrabold tabular-nums" style={{ fontSize: 19 }}>{score == null ? '—' : `${score}%`}</b>
            <span className="mt-0.5 whitespace-nowrap font-semibold" style={{ fontSize: 10, color: 'rgba(255,255,255,.9)' }}>{n ? `${counts.good}/${n} on target` : 'no data'}</span>
            {n > 0 && <span className="mt-1 flex w-full overflow-hidden rounded-full" style={{ height: 5, gap: 1, background: 'rgba(255,255,255,.25)' }} aria-hidden>
              {counts.good > 0 && <span style={{ flex: counts.good, background: '#4ADE80' }} />}{counts.watch > 0 && <span style={{ flex: counts.watch, background: '#FBBF24' }} />}{counts.bad > 0 && <span style={{ flex: counts.bad, background: '#F87171' }} />}
            </span>}
          </span>); })()}
      </button>
      {Array.from({ length: cols }, (_, j) => {
        const k = kpis[j]; if (!k) return <span key={`e${j}`} aria-hidden />;
        const v = V?.[k.id]; const r = readyOf(k, v); const sk = stOf(k, v, setup);
        const has = v?.value != null && Number.isFinite(v.value) && !r.held;
        const t = kpiSetupOf(setup, k.id).target;
        const f = has ? towards(v.value, t, k.better) : null;
        const S = STATUS[has ? sk : 'none'];
        const U = !has && r.key !== 'live' ? READY_UI[r.key] : null;
        const uTxt = (unitText(k.unit) || '').replace(/^₹\s*\/\s*/, '/');
        const edge = has ? (sk === 'none' ? '#3B82F6' : S.bar) : U ? U.fg : '#CBD5E1';
        const SI = has && sk !== 'none' ? (sk === 'good' ? CheckCircle2 : sk === 'watch' ? AlertTriangle : XCircle) : null;
        const go = () => onKpi(k.id);
        return (
          <div key={k.id} role="button" tabIndex={0} onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }} data-testid={`kpia-t-${k.id}`}
            title={`${k.no}. ${k.name}${k.formula ? `\n${k.formula}` : ''}${r.why ? `\n${r.why}` : ''}`}
            className="relative flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-xl border text-left shadow-sm kpia-lift focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
            style={{ padding: '5px 9px 5px 13px', gap: 2, borderColor: '#E2E8F0', background: '#fff' }}>
            <span aria-hidden className="absolute inset-y-0 left-0" style={{ width: 5, background: edge }} />
            {/* 15-12-2026 (plant: "har KPI ka meter lagao"): name and value on the left, a small meter towards the target on the right */}
            {/* 15-12-2026 (plant: "standard karo, clear"): the name on its own full-width line, under it the value and the meter */}
            <span className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate font-bold leading-tight" style={{ fontSize: k.name.replace(' (Poka-yoke)', '').length > 21 ? 12.5 : 13.5, color: '#1E293B', textTransform: 'none', letterSpacing: '-0.005em' }} title={k.name}>{k.name.replace(' (Poka-yoke)', '')}</span>
              {SI && <SI size={14} className="shrink-0" style={{ color: S.bar }} aria-label={S.label} />}
            </span>
            <span className="flex min-h-0 flex-1 items-end justify-between gap-1">
              <span className="min-w-0 flex-1">
                {has && v.companies?.length ? (
                  <span className="block whitespace-nowrap leading-none" data-testid="kpia-mw-cos" title={v.companies.map((c) => `${c.name}: ${c.models} models · ${fmtKpi(c.qty, 'qty')} qty`).join('\n')}>
                    <b className="font-mono font-extrabold tabular-nums" style={{ fontSize: 22, color: '#1E3A8A' }}>{v.companies.length}</b><span className="ml-1 text-[11px] font-semibold text-slate-500">co.</span>
                    <b className="ml-2 font-mono font-extrabold tabular-nums" style={{ fontSize: 22, color: '#1E3A8A' }}>{v.models}</b><span className="ml-1 text-[11px] font-semibold text-slate-500">models</span>
                  </span>
                ) : has ? (
                  <span className="block whitespace-nowrap leading-none"><b className="font-mono font-extrabold tabular-nums" style={{ fontSize: 25, letterSpacing: '-0.02em', color: sk === 'none' ? '#1E3A8A' : S.text }}>{fmtKpi(v.value, k.unit)}</b>{uTxt && <span className="ml-0.5 font-semibold text-slate-600" style={{ fontSize: 12 }}>{uTxt}</span>}</span>
                ) : U ? (
                  <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 font-bold" style={{ fontSize: 12, background: U.bg, color: U.fg }}><U.icon size={12} className="shrink-0" aria-hidden />{r.key === 'wait' ? (k.colls?.length ? 'No entry yet' : 'No data yet') : r.key === 'dev' ? 'In development' : r.key === 'hw' ? 'Hardware pending' : U.label}</span>
                ) : <b className="font-mono text-[20px] font-extrabold leading-none text-slate-300">—</b>}
              </span>
              {f != null && <Meter f={f} tgt={t != null && t !== '' ? fmtKpi(Number(t), k.unit) : ''} label={S.label} />}
            </span>
          </div>);
      })}
    </div>
  );
}

/** level 2: the KPIs of one area as cards — value against target; a click opens the KPI on its page */
function KpiCard({ k, g, v, setup, canOpen, onOpen }) {
  const sv = kpiSetupOf(setup, k.id);
  const sk = stOf(k, v, setup); const S = STATUS[sk];
  const has = v?.value != null && Number.isFinite(v.value);
  const r = readyOf(k, v);
  const f = r.held ? null : towards(v?.value, sv.target, k.better);
  const page = k.link && canOpen(k.link) ? k.link : g.page;
  const can = canOpen(page);
  const muted = r.key === 'hw' || r.key === 'dev' || r.key === 'pend';
  return (
    <button type="button" disabled={!can} onClick={() => onOpen(k.id)} data-testid={`kpia-k-${k.id}`}
      className="group flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-white p-4 text-left shadow-sm kpia-lift disabled:cursor-default"
      style={{ borderColor: '#E2E8F0', borderLeft: `4px solid ${muted ? READY_UI[r.key].fg : S.bar}` }} title={`${k.no}. ${k.name}\n${k.formula}`}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-500">{k.no}</span>
        <span className="min-w-0 flex-1 text-fs-15 font-extrabold leading-snug text-slate-800">{k.name}</span>
        {can && <ArrowUpRight size={17} className="kpia-arrow shrink-0 text-slate-300" aria-hidden />}
      </div>
      {/* 15-12-2026 (plant: "meters sab jagah sahi karo"): the value with a speedometer towards the target beside it */}
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <b className="font-mono font-extrabold leading-none tabular-nums" style={{ fontSize: 34, color: !has ? '#CBD5E1' : r.held ? '#94A3B8' : sk === 'none' ? '#1F3864' : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}</b>
          {has && unitText(k.unit) && <span className="text-fs-13 font-bold text-slate-500">{unitText(k.unit)}</span>}
        </div>
        {f != null && <span className="flex shrink-0 flex-col items-center" title={`${Math.round(f * 100)}% of the way to the target`}><Gauge p={f} w={78} zones={[0.85, 0.97]} text={`${Math.round(f * 100)}%`} /><span className="text-[10px] font-semibold text-slate-500">of target</span></span>}
      </div>
      <div>
        <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: '#EEF2F7' }} aria-hidden>{f != null && <div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.round(f * 100))}%`, background: S.bar }} />}</div>
        <div className="mt-1 flex justify-between text-fs-11 text-slate-500"><span>{f != null ? `${Math.round(f * 100)}% of target` : ' '}</span><span>{sv.target != null ? <>target <b className="font-mono text-slate-700">{fmtKpi(sv.target, k.unit)}</b></> : 'no target'}</span></div>
      </div>
      <p className="flex-1 text-fs-12 leading-snug text-slate-500" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{muted ? r.why : v?.detail || r.why || k.formula}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {has && !r.held && (sk === 'none'
          // 15-12-2026 (plant: "defects to aa rahe hain"): a KPI with its value but no target is live, not "no data"
          ? <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: '#EFF6FF', color: '#1D4ED8' }}><span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: '#2563EB' }} />Live · no target</span>
          : <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: S.bg, color: S.text }}><span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: S.bar }} />{S.label}</span>)}
        {r.key !== 'live' && <Badge r={r} />}
      </div>
    </button>
  );
}

/** the bottom strip of the big screen: every KPI below / near its target, worst first */
function Attention({ areas, V, setup, onOpen }) {
  const list = [];
  for (const { g, kpis } of areas) for (const k of kpis) {
    const v = V?.[k.id]; const sk = stOf(k, v, setup);
    if (sk !== 'bad' && sk !== 'watch') continue;
    const t = kpiSetupOf(setup, k.id).target; const f = towards(v?.value, t, k.better) ?? 0;
    list.push({ g, k, v, sk, t, f });
  }
  list.sort((a, b) => (a.sk === b.sk ? a.f - b.f : a.sk === 'bad' ? -1 : 1));
  return (
    <div className="flex items-center gap-2 overflow-hidden rounded-xl border bg-white px-3 py-2 shadow-sm" style={{ borderColor: '#E2E8F0' }} data-testid="kpia-attention">
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-fs-12 font-extrabold text-white" style={{ background: list.length ? '#B91C1C' : '#15803D' }}>{list.length ? `Needs attention · ${list.length}` : 'All KPIs with a target on target'}</span>
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
        {list.map(({ g, k, v, sk, t }) => (
          <button key={k.id} type="button" onClick={() => onOpen(g.page)} className="inline-flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1 text-left" style={{ borderColor: STATUS[sk].bar, background: STATUS[sk].bg }} title={`${g.name} · ${k.name}`}>
            <span className="text-fs-12 font-bold text-slate-800">{k.name}</span>
            <b className="font-mono text-fs-13 tabular-nums" style={{ color: STATUS[sk].text }}>{fmtKpi(v.value, k.unit)}</b>
            <span className="font-mono text-fs-11 text-slate-500">/ {fmtKpi(t, k.unit)}</span>
          </button>))}
      </div>
    </div>
  );
}

/** wide screen: the areas as a list beside the KPI cards; narrow: as chips above */
function useWide(px = 1100) {
  const q = `(min-width: ${px}px)`;
  const [w, setW] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : true));
  useEffect(() => { if (!window.matchMedia) return undefined; const m = window.matchMedia(q); const f = () => setW(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, [q]);
  return w;
}

/** the edit panel: every entry list of the KPIs, area by area — a click opens it on its area page */
/**
 * 15-12-2026 (plant: "jo KPI reh gayi hain unko hum apne end se setup bana lete hain, karne ka proper option do"): every KPI
 * that is not live yet, area by area — why it waits, and the buttons to start it: the entry list that feeds it (opens on its
 * area page ready to fill), its own page, and the KPI setup for its target.
 */
function PendingPanel({ onClose, areas, V, setup, schema, canOpen, onKpi }) {
  const rows = areas.map(({ g, kpis }, i) => ({ g, i, list: kpis.map((k) => ({ k, r: readyOf(k, V?.[k.id]) })).filter(({ k, r }) => r.key !== 'live' || r.held || kpiSetupOf(setup, k.id).target == null) })).filter((x) => x.list.length);
  const n = rows.reduce((a, x) => a + x.list.length, 0);
  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-slate-900/40" onClick={onClose} role="dialog" aria-modal="true" aria-label="Set up pending KPIs">
      <div className="flex h-full w-full flex-col bg-white shadow-2xl" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} data-testid="kpia-pending">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <Wrench size={18} className="text-[#1F3864]" aria-hidden /><b className="text-fs-16 text-[#1F3864]">Set up the remaining KPIs</b>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-600">{n}</span>
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="mb-3 text-fs-12 text-slate-500">Each KPI below is not live yet or has no target. <b>Open its page</b> opens the KPI's own page (FPA / LPA Audit, Skill matrix …) inside the KPI view, where its data is entered; <b>Target</b> opens KPI setup. Once the first entry is saved the tile turns live on its own.</p>
          {rows.map(({ g, i, list }) => { const A = AREA[g.page] || AREA.kpiprod; const Icon = A.icon; return (
            <div key={g.page} className="mb-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-fs-12 font-extrabold uppercase tracking-wide" style={{ color: A.c1 }}><Icon size={13} aria-hidden />KPI {i + 1} · {g.name}</div>
              <div className="flex flex-col gap-1.5">
                {list.map(({ k, r }) => { const U = READY_UI[r.held ? r.key : r.key === 'live' ? 'live' : r.key]; const noT = kpiSetupOf(setup, k.id).target == null; return (
                  <div key={k.id} className="rounded-lg border border-slate-200 px-3 py-2" data-testid={`kpia-pend-${k.id}`}>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-400">{k.no}</span>
                      <b className="min-w-0 flex-1 text-fs-13 text-slate-800">{k.name}</b>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: U.bg, color: U.fg }}><U.icon size={11} aria-hidden />{r.key === 'live' ? (noT ? 'No target set' : 'Live') : r.key === 'wait' ? 'No entry yet' : U.label}</span>
                    </div>
                    {(r.why || k.formula) && <div className="mt-0.5 text-fs-11 text-slate-500">{r.why || k.formula}</div>}
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => { onClose(); onKpi(g, i, k.id); }} className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-fs-12 font-bold text-white hover:opacity-90" style={{ background: '#2563EB' }} data-testid={`kpia-pend-open-${k.id}`}><ArrowUpRight size={13} aria-hidden />Open its page</button>
                      {canOpen('kpisetup') && <button type="button" onClick={() => { onClose(); openKpi('kpisetup', k.id); }} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-fs-12 font-bold text-slate-700 hover:bg-slate-50"><Settings2 size={13} aria-hidden />Target</button>}
                    </div>
                  </div>); })}
              </div>
            </div>); })}
          {!n && <p className="text-fs-13 font-semibold text-emerald-700">Every KPI is live with a target.</p>}
        </div>
      </div>
    </div>
  );
}

/** 15-12-2026: a KPI without a page of its own — its value, target, how it is worked out and what it waits for */
function KpiDetail({ id, areas, V, setup, onClose }) {
  const hit = areas.map((a, i) => ({ ...a, i, k: a.kpis.find((x) => x.id === id) })).find((a) => a.k); if (!hit) return null;
  const { k, g, i } = hit; const v = V?.[k.id]; const r = readyOf(k, v); const sk = stOf(k, v, setup); const S = STATUS[sk];
  const has = v?.value != null && Number.isFinite(v.value) && !r.held; const t = kpiSetupOf(setup, k.id).target;
  const A = AREA[g.page] || AREA.kpiprod; const U = READY_UI[r.key];
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={k.name}>
      <div className="w-full overflow-hidden rounded-2xl bg-white shadow-2xl" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()} data-testid="kpia-detail">
        <div className="flex items-center gap-2 px-4 py-3 text-white" style={{ background: `linear-gradient(120deg, ${A.c1}, ${A.c2})` }}>
          <div className="min-w-0 flex-1 leading-tight"><div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,.75)' }}>KPI {i + 1} · {g.name} · No. {k.no}</div><div className="text-fs-18 font-extrabold" style={{ textTransform: 'none' }}>{k.name}</div></div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/20" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex flex-col gap-3 px-4 py-4 text-fs-14">
          <div className="flex flex-wrap items-end gap-4">
            <div><div className="text-fs-12 font-bold text-slate-500">Value</div><b className="font-mono font-extrabold tabular-nums" style={{ fontSize: 32, color: has ? (sk === 'none' ? '#1E3A8A' : S.text) : '#94A3B8' }}>{has ? `${fmtKpi(v.value, k.unit)}${unitText(k.unit) ? ` ${unitText(k.unit)}` : ''}` : '—'}</b></div>
            <div><div className="text-fs-12 font-bold text-slate-500">Target</div><b className="font-mono text-fs-20 text-slate-800">{t != null && t !== '' ? fmtKpi(Number(t), k.unit) : '—'}</b></div>
            <span className="mb-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-fs-12 font-bold" style={has ? { background: S.bg, color: S.text } : { background: U.bg, color: U.fg }}>{has ? S.label : U.label}</span>
          </div>
          {v?.detail && <p className="text-slate-700">{v.detail}</p>}
          {r.why && <p className="rounded-lg px-3 py-2 font-semibold" style={{ background: U.bg, color: U.fg }}>{r.why}</p>}
          <p className="border-l-4 border-slate-300 pl-3 text-fs-13 text-slate-600"><b>How it is worked out:</b> {k.formula}</p>
        </div>
      </div>
    </div>
  );
}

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
  useEffect(() => { let live = true; hvirFetch(api, { from: range.start, to: endT, limit: 1 }).then((j) => live && setHv(j?.ok ? j.summary : null)).catch(() => live && setHv(null)); return () => { live = false; }; }, [range.start, range.end, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // 15-12-2026 (plant: "skill compliance ka jo page banaya hai woh kar do"): KPI 26 from the skill matrix when there is no deployment entry
  const [smx, setSmx] = useState(null);
  useEffect(() => { let live = true; api.skillMatrix().then((j) => live && setSmx(skillMxOf(j?.doc, matrixSummary))).catch(() => live && setSmx(null)); return () => { live = false; }; }, [tick]);
  const { ui } = useUiSettings();
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const X = useMemo(() => (R ? buildKpiContext({
    R, lines: D.al?.lines || [], ent: D.ent, ids: IDS, start: range.start, end: range.end, recs, setup, plans,
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(IDS.map((l) => [l, stdMpOf(cost, l)])), scan, trace, hvir: hvirKpiOf(hv, sel === 'all' ? null : IDS), skillMx: smx,
  }) : null), [R, D.al, D.ent, IDS, range.start, range.end, recs, setup, plans, ui?.hpr?.rate, cost, scan, trace, hv, smx]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  // 15-12-2026 (plant: "KPI-Nov-26 jaisi report generate kar do"): the plant's monthly KPI sheet, one sheet per line, every day
  const [repBusy, setRepBusy] = useState(false);
  const kpiReport = async () => {
    if (!D.al || repBusy) return;
    setRepBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const days = []; for (let d = range.start; d <= endT && days.length < 31; d = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)) days.push(d);
      const tg = (id, def, f = (x) => x) => { const t = kpiSetupOf(setup, id).target; return t != null && t !== '' && Number.isFinite(Number(t)) ? f(Number(t)) : def; };
      const targets = { oee: tg('ole', 0.85, (x) => x / 100), scrap: tg('rejpct', 0.5), defect: 0.033, trc: 0.035, loss: 75 };
      const lines = IDS.map((l) => {
        const cells = {};
        for (const d of days) {
          try {
            const Rd = oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: d, end: d, today, nowMin: D.endMin, ids: [l], lastScans });
            const Xd = buildKpiContext({ R: Rd, lines: D.al.lines || [], ent: D.ent, ids: [l], start: d, end: d, recs, setup, plans, rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: { [l]: stdMpOf(cost, l) } });
            const Vd = computeKpis(Xd);
            const rows = (Rd?.days || []).flatMap((dd) => dd.byLine?.[l]?.rows || dd.byLine?.[String(l)]?.rows || []);
            cells[d] = dayCells({ X: Xd, V: Vd, rows, targets });
          } catch { cells[d] = null; }
        }
        return { line: l, floor: plantOf(l), cells };
      });
      const bytes = buildKpiReport({ lines, days });
      const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(range.start.slice(5, 7)) - 1];
      downloadXlsx(bytes, `KPI-${m}-${range.start.slice(2, 4)}${days.length ? ` (${days[0].slice(8, 10)}-${days[days.length - 1].slice(8, 10)})` : ''}.xlsx`);
    } finally { setRepBusy(false); }
  };
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => me?.role === 'admin' || !pages.size || pages.has(id) || (pages.has(KPI_ONLY_FLAG) && KPI_ONLY_PAGES.includes(id));
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const [edit, setEdit] = useState(false);
  const [pend, setPend] = useState(false);
  const [detailId, setDetailId] = useSharedState('kpiDetail', null, (v) => v == null || typeof v === 'string');
  const [area, setArea] = useSharedState('kpiArea', null, (v) => v == null || KPI_GROUPS.some((g) => g.page === v));   // level 2: one area open
  const areas = KPI_GROUPS.map((g) => ({ g, kpis: kpisOf(g.page).filter((k) => kpiSetupOf(setup, k.id).on) }));
  const pendN = V ? areas.reduce((a, x) => a + x.kpis.filter((k) => { const r = readyOf(k, V[k.id]); return r.key !== 'live' || r.held; }).length, 0) : 0;
  const tot = { good: 0, watch: 0, bad: 0, none: 0, all: 0 };
  if (V) for (const a of areas) for (const k of a.kpis) { tot[stOf(k, V[k.id], setup)] += 1; tot.all += 1; }
  const allScore = scoreOf(tot);
  // the KPI frame a KPI opens in: its area and every KPI of it with the value and status shown here
  const trailOf = (a, i) => ({
    area: a.g.page, areaNo: i + 1, areaName: a.g.name, period: periodText,
    items: a.kpis.map((k) => {
      const sv = kpiSetupOf(setup, k.id); const v = V?.[k.id]?.value; const has = v != null && Number.isFinite(v);
      return { id: k.id, no: k.no, name: k.name, page: k.link && canOpen(k.link) ? k.link : a.g.page, at: k.link && canOpen(k.link) ? k.at || null : null, v: has ? `${fmtKpi(v, k.unit)}${unitText(k.unit) ? ` ${unitText(k.unit)}` : ''}` : '', t: sv.target != null ? fmtKpi(sv.target, k.unit) : '', sk: stOf(k, V?.[k.id], setup) };
    }),
  });
  const wide = useWide();
  const seven = useWide(1380);
  // 15-12-2026 (plant: "isko neeche tak manage kar do, badi screen par chalta rahe"): the 7 areas fill the screen down to the bottom bar
  const fillRef = React.useRef(null);
  const [fillH, setFillH] = useState(null);
  useEffect(() => {
    if (!seven) { setFillH(null); return undefined; }
    const f = () => { const el = fillRef.current; if (!el) return; const top = el.getBoundingClientRect().top + window.scrollY; setFillH(Math.max(540, Math.round(window.innerHeight - top - 44))); };
    f(); const t = setTimeout(f, 300); window.addEventListener('resize', f);
    return () => { clearTimeout(t); window.removeEventListener('resize', f); };
  }, [seven, area, !!V]); // eslint-disable-line react-hooks/exhaustive-deps   // 15-12-2026 (plant: "ek hi saath saaton dikh jayen"): the 7 areas side by side on a wide screen

  return (
    <div className="flex flex-col gap-2" role="region" aria-label="KPI overview" data-testid="kpiall">
      <style>{LIFT_CSS}</style>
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
          <section className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-white px-3 py-1 shadow-sm" style={{ borderColor: '#E2E8F0' }} aria-label="All KPIs">
            <span className="flex flex-col items-center rounded-lg px-2 py-0.5 leading-none" style={{ background: allScore == null ? '#F1F5F9' : allScore >= 80 ? '#DCFCE7' : allScore >= 50 ? '#FEF3C7' : '#FEE2E2' }} title="KPIs on target (near counts half)">
              <b className="font-mono font-extrabold tabular-nums" style={{ fontSize: 20, color: allScore == null ? '#475569' : allScore >= 80 ? '#15803D' : allScore >= 50 ? '#B45309' : '#B91C1C' }}>{allScore == null ? '—' : `${allScore}%`}</b>
              <span className="font-semibold text-slate-600" style={{ fontSize: 10 }}>on target</span>
            </span>
            <div className="min-w-0 leading-tight">
              <h2 className="font-extrabold text-slate-900" style={{ fontSize: 17, textTransform: 'none' }}>Assembly Lines KPIs <span className="ml-1 text-fs-12 font-semibold text-slate-500">{group} · {periodText} · {tot.all} KPIs in 7 areas</span></h2>
              {/* 15-12-2026 (plant: "yeh live update hota rahe"): the page reads the lines again every 20 s when today is in the period */}
              {range.end >= today && <div className="inline-flex items-center gap-1.5 text-fs-11 font-bold text-emerald-700" data-testid="kpia-live"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />Live · updated {D.updatedAt ? [D.updatedAt.getHours(), D.updatedAt.getMinutes(), D.updatedAt.getSeconds()].map((x) => String(x).padStart(2, '0')).join(':') : '…'}</div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {['good', 'watch', 'bad', 'none'].map((k) => (
                <div key={k} className="flex items-baseline gap-1.5 rounded-lg px-2.5 py-1" style={{ background: STATUS[k].bg }}>
                  <b className="font-mono text-fs-17 font-extrabold leading-none tabular-nums" style={{ color: k === 'none' ? '#475569' : STATUS[k].bar }}>{tot[k]}</b>
                  <span className="text-[11px] font-semibold" style={{ color: STATUS[k].text }}>{STATUS[k].label}</span>
                </div>))}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {/* 15-12-2026 (plant: "yeh bhi remove kar do"): no Set up pending / Entries buttons on the overview */}
              <button type="button" disabled={!D.al || repBusy} onClick={kpiReport} data-testid="kpia-report" data-lp-xl="keep" title="The plant's monthly KPI sheet (as KPI-Nov-26): one sheet per line, Plan · Actual · % achieved for every day of the period"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 text-fs-12 font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{repBusy ? 'Making the report…' : 'KPI report (Excel)'}</button>
              {KPI_SETUPS.filter(([id]) => canOpen(id)).map(([id, l]) => (
                <button key={id} type="button" onClick={() => openKpi(id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-12 font-bold text-slate-700 hover:bg-slate-50" data-testid={`kpia-set-${id}`}><Settings2 size={14} aria-hidden />{l === 'KPI setup' ? 'Setup' : l}</button>))}
            </div>
          </section>
          {(() => {
            const cur = areas.find((a) => a.g.page === area);
            if (!cur) return (
              <div ref={fillRef} className="flex flex-col" style={{ gap: 6, ...(seven && fillH ? { height: fillH } : {}) }} >
                {seven && fillH ? (
                  <div className="flex min-h-0 flex-1 flex-col" style={{ gap: 4 }} data-testid="kpia-boxes">
                    {areas.map(({ g, kpis }, i) => <AreaRow key={g.page} g={g} i={i} kpis={kpis} V={V} setup={setup} cols={Math.max(...areas.map((a) => a.kpis.length), 1)} onArea={() => setArea(g.page)} onKpi={(id) => openKpiInFrame(trailOf({ g, kpis }, i), id)} canOpen={canOpen} />)}
                  </div>
                ) : (
                <div className="grid min-h-0 flex-1 items-stretch gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))' }} data-testid="kpia-boxes">
                  {areas.map(({ g, kpis }, i) => <AreaCard key={g.page} g={g} i={i} kpis={kpis} V={V} setup={setup} onOpen={() => setArea(g.page)} />)}
                </div>)}
                {seven && <Attention areas={areas} V={V} setup={setup} onOpen={(a) => setArea(a)} />}
              </div>);
            const i = areas.indexOf(cur); const A = AREA[cur.g.page] || AREA.kpiprod; const Icon = A.icon;
            const cs = countsOf(cur.kpis, V, setup);
            const nav = areas.map((a, j) => {
              const AA = AREA[a.g.page] || AREA.kpiprod; const I2 = AA.icon; const on = a.g.page === area; const sc = countsOf(a.kpis, V, setup).score;
              return (
                <button key={a.g.page} type="button" onClick={() => setArea(a.g.page)} aria-pressed={on} title={a.g.name} data-testid={`kpia-nav-${a.g.page}`}
                  className={`flex items-center gap-2.5 rounded-xl text-left transition ${wide ? 'w-full px-2.5 py-2' : 'shrink-0 px-3 py-1.5'} ${on ? 'shadow-sm' : 'hover:bg-slate-100'}`}
                  style={on ? { background: '#fff', boxShadow: `inset 3px 0 0 ${AA.c2}, 0 1px 3px rgba(15,23,42,.08)` } : undefined}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: `linear-gradient(135deg, ${AA.c1}, ${AA.c2})`, opacity: on ? 1 : 0.85 }}><I2 size={15} aria-hidden /></span>
                  <span className={`min-w-0 flex-1 text-fs-13 leading-tight ${on ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-600'}`}>{wide ? a.g.name : `${j + 1}. ${a.g.name}`}</span>
                  {wide && <span className="font-mono text-fs-12 font-bold tabular-nums" style={{ color: SCORE_C(sc) }}>{sc == null ? '—' : `${sc}%`}</span>}
                </button>);
            });
            return (
              <section className={wide ? 'flex items-start gap-4' : 'flex flex-col gap-3'} data-testid="kpia-area" aria-label={cur.g.name}>
                {wide ? (
                  <nav className="sticky top-2 flex shrink-0 flex-col gap-1 rounded-2xl p-2" style={{ width: 250, background: '#F1F5F9' }} aria-label="KPI areas">
                    <button type="button" onClick={() => setArea(null)} className="mb-1 inline-flex h-9 items-center gap-1 rounded-lg px-2 text-fs-13 font-bold text-slate-600 hover:bg-white" data-testid="kpia-back"><ChevronLeft size={16} aria-hidden /> All areas</button>
                    {nav}
                  </nav>
                ) : (
                  <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5" style={{ background: '#F1F5F9' }}>
                    <button type="button" onClick={() => setArea(null)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-fs-13 font-bold text-slate-600 hover:bg-white" data-testid="kpia-back"><ChevronLeft size={16} aria-hidden /> All</button>
                    {nav}
                  </div>)}
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl px-4 py-3 text-white shadow-sm" style={{ background: `linear-gradient(120deg, ${A.c1}, ${A.c2})` }}>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon size={22} aria-hidden /></span>
                    <div className="min-w-0 leading-tight">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-white/70">KPI {i + 1}</div>
                      <h2 className="text-fs-20 font-extrabold" style={{ textTransform: 'none' }}>{cur.g.name}</h2>
                      <div className="text-fs-12 text-white/80">{cur.kpis.length} measures · {group} · {periodText}</div>
                    </div>
                    {cs.score != null && <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-fs-12 font-semibold" style={{ background: 'rgba(255,255,255,.12)' }}>
                      <span>{cs.counts.good} on target</span><span>{cs.counts.watch} near</span><span>{cs.counts.bad} below</span>
                    </div>}
                    <div className="ml-auto flex items-center gap-3">
                      <span className="text-right leading-none"><b className="block font-mono font-extrabold tabular-nums" style={{ fontSize: 28 }}>{cs.score == null ? '—' : `${cs.score}%`}</b><span className="text-[10px] font-semibold text-white/70">health</span></span>
                    </div>
                  </div>
                  <div className="grid items-stretch gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 270px), 1fr))' }} data-testid="kpia-cards">
                    {cur.kpis.map((k) => <KpiCard key={k.id} k={k} g={cur.g} v={V[k.id]} setup={setup} canOpen={canOpen} onOpen={(id) => openKpiInFrame(trailOf(cur, i), id)} />)}
                    {!cur.kpis.length && <p className="text-fs-13 text-slate-500">Every KPI of this area is switched off (KPI setup).</p>}
                  </div>
                </div>
              </section>);
          })()}
          {detailId && <KpiDetail id={detailId} areas={areas} V={V} setup={setup} onClose={() => setDetailId(null)} />}
          {pend && <PendingPanel onClose={() => setPend(false)} areas={areas} V={V} setup={setup} schema={K.schema} canOpen={canOpen} onKpi={(g, i, id) => openKpiInFrame(trailOf(areas[i], i), id)} />}
          {edit && <EditPanel onClose={() => setEdit(false)} schema={K.schema} canOpen={canOpen} />}
        </>
      )}
    </div>
  );
}
