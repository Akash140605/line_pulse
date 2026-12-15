import React, { useEffect, useMemo, useState } from 'react';
import { Users, ChevronRight, IndianRupee, UserCheck, GraduationCap, PencilLine, Info } from 'lucide-react';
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
import { kpisOf, kpiSetupOf, kpiStatus } from '../utils/kpiCatalog';
import { buildKpiContext, computeKpis, skillMxOf } from '../utils/kpiCalc';
import { matrixSummary } from '../utils/skillMatrix';
import { fmtKpi } from './KpiGroupPage';

/**
 * Manpower KPIs (14-12-2026, plant: "alg se tab bna do jisme manpower ki sari kpi cover hon, proper ache se dikhe sb"):
 * the six manpower KPIs of the KPI list on one page — each big against its target, then line by line and day by day.
 * Worked out exactly as the KPI pages do (utils/kpiCalc.js), so the numbers are the same everywhere:
 *   units / man-hour · man / station · skill compliance (deployment entry, else the skill matrix) · absenteeism · OT % ·
 *   labour cost / unit (utils/labourCost.js, as the Labour cost tab).
 */
const STATUS = {
  good: { bar: '#16A34A', bg: '#ECFDF5', text: '#166534', label: 'On target' },
  watch: { bar: '#F59E0B', bg: '#FFFBEB', text: '#92400E', label: 'Near target' },
  bad: { bar: '#DC2626', bg: '#FEF2F2', text: '#991B1B', label: 'Below target' },
  none: { bar: '#94A3B8', bg: '#F8FAFC', text: '#334155', label: 'No target / data' },
};
// where each KPI is entered / seen in detail
const OPEN = { upmh: ['kpiman', 'Manpower entry'], manstation: ['mpstation', 'Man / Station'], skill: ['skillmx', 'Skill compliance'], absent: ['kpiman', 'Attendance entry'], ot: ['kpiman', 'OT entry'], labourcost: ['labourcost', 'Labour cost / unit'] };
const unitWord = (u) => (u === 'qty/man-h' ? 'qty / man-h' : u === '₹/pc' ? 'per unit' : '');
const towards = (v, t, better) => {
  if (v == null || !Number.isFinite(v) || t == null || !(t > 0)) return null;
  if (better === 'down') return v <= 0 ? 1 : Math.max(0, Math.min(1, t / v));
  return Math.max(0, Math.min(1, v / t));
};
const open = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
const nf = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));

export function KpiCard({ k, v, setup, canOpen, openMap = OPEN }) {
  const sv = kpiSetupOf(setup, k.id);
  // Man / station has no "better" direction in the catalog: 100 % is right, short is what matters
  const better = k.better || (k.id === 'manstation' ? 'up' : null);
  const sk = kpiStatus(v?.value, sv.target, better); const S = STATUS[sk];
  const has = v?.value != null && Number.isFinite(v.value);
  const f = towards(v?.value, sv.target, better);
  const [pg, lbl] = openMap[k.id] || openMap.default || ['kpiman', 'Open'];
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm" style={{ borderTop: `4px solid ${S.bar}` }} data-testid={`mpk-${k.id}`} aria-label={k.name}>
      <div className="flex items-start gap-2 px-4 pt-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">KPI {k.no}</div>
          <div className="text-fs-15 font-extrabold leading-tight" style={{ color: '#1F3864' }}>{k.name}</div>
        </div>
        <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: S.bg, color: S.text }}>{S.label}</span>
      </div>
      <div className="flex items-baseline gap-2 px-4 pt-2">
        <b className="font-mono font-extrabold leading-none tabular-nums" style={{ fontSize: 36, whiteSpace: 'nowrap', color: sk === 'none' ? '#1F3864' : S.text }}>{has ? fmtKpi(v.value, k.unit) : '—'}</b>
        {has && unitWord(k.unit) && <span className="text-fs-12 font-bold text-slate-400">{unitWord(k.unit)}</span>}
        <span className="ml-auto text-right font-mono text-fs-12 text-slate-500">{sv.target != null ? <>target <b className="text-slate-700">{fmtKpi(sv.target, k.unit)}</b><span className="block text-[10px]">{better === 'down' ? 'lower is better' : 'higher is better'}</span></> : 'no target'}</span>
      </div>
      <div className="px-4 pt-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>{f != null && <div className="h-full rounded-full" style={{ width: `${Math.round(f * 100)}%`, background: S.bar }} />}</div>
      </div>
      <p className="flex-1 px-4 pt-2 text-fs-12 leading-snug text-slate-600">{v?.detail || 'No data yet'}</p>
      <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-2">
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400" title={k.formula}>{k.formula}</span>
        {canOpen(pg) && <button type="button" onClick={() => open(pg)} className="inline-flex shrink-0 items-center gap-0.5 text-fs-12 font-bold text-blue-700 hover:underline" data-testid={`mpk-open-${k.id}`}>{lbl}<ChevronRight size={13} aria-hidden /></button>}
      </div>
    </section>
  );
}

/** a small bar chart of one value by day */
function DayBars({ title, rows, val, fmt, color, unit, testid }) {
  const vals = rows.map(val).filter((x) => x != null && Number.isFinite(x));
  const max = Math.max(1e-9, ...vals);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid={testid}>
      <div className="flex items-baseline gap-2"><b className="text-fs-13 text-[#1F3864]">{title}</b><span className="ml-auto text-fs-11 text-slate-500">{avg != null ? `average ${fmt(avg)}${unit ? ` ${unit}` : ''}` : 'no data'}</span></div>
      {rows.length ? (
        <div className="mt-2 flex items-end gap-1 overflow-x-auto pb-5" style={{ height: 150 }} role="img" aria-label={`${title} by day`}>
          {rows.map((r) => { const x = val(r); const h = x != null && Number.isFinite(x) ? Math.max(3, (x / max) * 100) : 0; return (
            <div key={r.key} className="relative flex h-full flex-1 flex-col items-center justify-end" style={{ minWidth: 22 }} title={`${dmy(r.key)}: ${x == null ? '—' : fmt(x)}`}>
              {x != null && <span className="mb-0.5 font-mono text-[9px] text-slate-500">{fmt(x)}</span>}
              <div className="w-full rounded-t" style={{ height: `${h}%`, background: color, minHeight: x != null ? 3 : 0 }} />
              <span className="absolute font-mono text-[9px] text-slate-400" style={{ bottom: -16 }}>{r.key.slice(8, 10)}</span>
            </div>); })}
        </div>) : <p className="mt-2 text-fs-12 text-slate-500">No production in this period.</p>}
    </section>
  );
}

export default function MpKpiPage() {
  const me = useAuth();
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const tick = String(D.updatedAt || '');
  const rangeOf = (ids, lastScans) => oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids, lastScans });
  const R0 = useMemo(() => (D.al ? rangeOf(IDS) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: IDS, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? rangeOf(IDS, lastScans) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  // each line on its own (the line-wise table)
  const RL = useMemo(() => (D.al ? Object.fromEntries(ALL.map((l) => [l, rangeOf([l], lastScans)])) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, ALL.join(), lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const K = useKpiSetup();
  const setup = K.setup || {};
  const [recs, setRecs] = useState({});
  useEffect(() => { let off = false; api.kpiRecs(['manpower', 'deploy'], range.start, range.end).then((j) => { if (!off) setRecs(j?.rows || {}); }).catch(() => { if (!off) setRecs({}); }); return () => { off = true; }; }, [range.start, range.end, tick]);
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const [skillDoc, setSkillDoc] = useState(null);
  useEffect(() => { let off = false; api.skillMatrix().then((j) => { if (!off) setSkillDoc(j?.doc || null); }).catch(() => { if (!off) setSkillDoc(null); }); return () => { off = true; }; }, []);
  const skillMx = useMemo(() => skillMxOf(skillDoc, matrixSummary), [skillDoc]);
  const { ui } = useUiSettings();
  const ctxOf = (Rx, ids) => buildKpiContext({
    R: Rx, lines: D.al?.lines || [], ent: D.ent, ids, start: range.start, end: range.end, recs, setup, plans: {},
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(ids.map((l) => [l, stdMpOf(cost, l)])), skillMx,
  });
  const X = useMemo(() => (R ? ctxOf(R, IDS) : null), [R, D.al, D.ent, IDS, recs, setup, ui?.hpr?.rate, ui?.hpr?.otFrom, cost, skillMx]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  const VL = useMemo(() => {
    if (!RL) return null;
    const o = {};
    for (const l of ALL) { try { const x = ctxOf(RL[l], [l]); o[l] = { V: computeKpis(x), qty: x.qty, mh: x.lab?.total?.mh, cost: x.lab?.total?.cost }; } catch { o[l] = null; } }
    return o;
  }, [RL, D.al, D.ent, recs, setup, ui?.hpr?.rate, ui?.hpr?.otFrom, cost, skillMx]); // eslint-disable-line react-hooks/exhaustive-deps
  const kpis = kpisOf('kpiman');
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => me?.role === 'admin' || !pages.size || pages.has(id);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const counts = { good: 0, watch: 0, bad: 0, none: 0 };
  if (V) kpis.forEach((k) => { counts[kpiStatus(V[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better || (k.id === 'manstation' ? 'up' : null))] += 1; });
  const byDay = X?.lab?.byDay || [];
  const T = X?.lab?.total;
  const th = 'whitespace-nowrap px-2 py-1.5 text-left text-fs-12 font-bold';
  const thS = { background: '#1F3864', color: '#fff' };
  const cellOf = (l, k) => {
    const v = VL?.[l]?.V?.[k.id]; const sv = kpiSetupOf(setup, k.id);
    const sk = kpiStatus(v?.value, sv.target, k.better || (k.id === 'manstation' ? 'up' : null));
    return <td key={k.id} className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-fs-13 font-bold tabular-nums" style={{ color: sk === 'none' ? '#334155' : STATUS[sk].text, background: sk === 'bad' ? '#FEF2F2' : undefined }} title={v?.detail || ''}>{fmtKpi(v?.value, k.unit)}</td>;
  };

  return (
    <div className="flex flex-col gap-3" data-testid="mpkpi">
      <HeaderBar label="Manpower KPI filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
      </HeaderBar>
      {!V ? <PageLoader label="Reading the manpower KPIs…" /> : (<>
        <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 text-white shadow-sm" style={{ background: 'linear-gradient(120deg,#7C2D12,#C2410C 60%,#EA580C)' }} aria-label="Manpower KPIs">
          <Users size={22} aria-hidden />
          <div className="leading-tight">
            <h2 className="text-fs-17 font-extrabold">Manpower KPIs — {kpis.length} measures</h2>
            <div className="text-fs-11 text-white/80">{sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`} · {periodText}{T ? ` · ${nf(T.qty)} qty · ${nf(T.mh)} paid man-h` : ''}</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['good', 'watch', 'bad', 'none'].map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2 py-1">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: k === 'none' ? '#E2E8F0' : STATUS[k].bar }} />
                <b className="font-mono text-fs-15 tabular-nums">{counts[k]}</b><span className="text-[11px] font-semibold text-white/85">{STATUS[k].label}</span>
              </span>))}
          </div>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {[['kpiman', 'Entries', PencilLine], ['mpstation', 'Man / Station', UserCheck], ['labourcost', 'Labour cost / unit', IndianRupee], ['skillmx', 'Skill compliance', GraduationCap], ['mpwsys', 'Manpower system', Users]].filter(([id]) => canOpen(id)).map(([id, l, I]) => (
              <button key={id} type="button" onClick={() => open(id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-fs-12 font-bold hover:bg-white/25" data-testid={`mpk-go-${id}`}><I size={13} aria-hidden />{l}</button>))}
          </div>
        </section>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 400px), 1fr))' }} data-testid="mpk-cards">
          {kpis.map((k) => <KpiCard key={k.id} k={k} v={V[k.id]} setup={setup} canOpen={canOpen} />)}
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <b className="text-fs-14 text-[#1F3864]">Line by line</b>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse" data-testid="mpk-lines">
              <thead><tr className="text-white" style={{ background: '#1F3864' }}><th className={th} style={thS}>Line</th><th className={`${th} text-right`} style={thS}>Qty</th><th className={`${th} text-right`} style={thS} title="normal + OT man-hours, as the labour cost counts them">Paid man-h<span className="block text-[10px] font-normal" style={{ color: 'rgba(255,255,255,.75)' }}>with OT</span></th>{kpis.map((k) => <th key={k.id} className={`${th} text-right`} style={thS}>{k.name}<span className="block text-[10px] font-normal" style={{ color: 'rgba(255,255,255,.75)' }}>target {fmtKpi(kpiSetupOf(setup, k.id).target, k.unit)}</span></th>)}</tr></thead>
              <tbody>
                {ALL.map((l) => (
                  <tr key={l} className={`border-b border-slate-100 ${sel === l ? 'bg-sky-50' : ''}`}>
                    <td className="whitespace-nowrap px-2 py-1.5 text-fs-13 font-bold"><button type="button" onClick={() => setSel(l)} className="hover:underline">Line {l}</button></td>
                    <td className="px-2 py-1.5 text-right font-mono text-fs-13 tabular-nums">{nf(VL?.[l]?.qty)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-fs-13 tabular-nums">{nf(VL?.[l]?.mh)}</td>
                    {kpis.map((k) => cellOf(l, k))}
                  </tr>))}
                <tr className="bg-slate-50 font-bold">
                  <td className="px-2 py-1.5 text-fs-13">{sel === 'all' ? 'All lines' : `Line ${sel}`}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-fs-13">{nf(X?.qty)}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-fs-13">{nf(T?.mh)}</td>
                  {kpis.map((k) => <td key={k.id} className="px-2 py-1.5 text-right font-mono text-fs-13">{fmtKpi(V[k.id]?.value, k.unit)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          <DayBars title="Units per paid man-hour (with OT)" rows={byDay} val={(r) => r.upmh} fmt={(x) => x.toFixed(2)} color="#2563EB" unit="qty / man-h" testid="mpk-day-upmh" />
          <DayBars title="Labour cost per unit (₹)" rows={byDay} val={(r) => r.perUnit} fmt={(x) => x.toFixed(1)} color="#C2410C" testid="mpk-day-cost" />
          <DayBars title="OT share of man-hours (%)" rows={byDay} val={(r) => (r.otShare == null ? null : r.otShare * 100)} fmt={(x) => x.toFixed(1)} color="#7C3AED" testid="mpk-day-ot" />
        </div>
        <p className="flex items-start gap-1.5 text-fs-11 text-slate-500"><Info size={13} className="mt-0.5 shrink-0" aria-hidden />Same numbers as the KPI pages. Man-hours: manpower entry, else the Morning entry manpower (lunch and breaks out), else the line's std manpower. Labour cost: the wages entered, else man-hours × the wage rates of KPI setup. Skill compliance: the deployment entry, else the skill matrix. Point at a value in the table to see how it is worked out.</p>
      </>)}
    </div>
  );
}
