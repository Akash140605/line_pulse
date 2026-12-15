import React, { useEffect, useMemo, useState } from 'react';
import { Wrench, BellRing, Settings2, Info } from 'lucide-react';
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
import { buildKpiContext, computeKpis } from '../utils/kpiCalc';
import { KpiCard } from './MpKpiPage';

/**
 * Maintenance KPIs (15-12-2026, plant: "yeh aise page hatao, ache se banao, aur breakdown jo maintenance ke department me
 * line 1, 2 ke log ja rahe hain woh show hon") — in place of the KPI · Maintenance list page:
 *   the six maintenance KPIs as cards, then the breakdowns line by line, their reasons and every breakdown.
 * A breakdown = a ticket of the Maintenance system, or (a line-day without tickets) an idle loss the line wrote against the
 * Maintenance department in the Loss entry — so what the lines send to Maintenance shows here at once.
 */
const OPEN = { bdpct: ['mntsys', 'Breakdown tickets'], bdreasons: ['mntsys', 'Breakdown tickets'], mtbf: ['mntsys', 'Breakdown tickets'], mttr: ['mntsys', 'Breakdown tickets'], pm: ['mntsys', 'PM'], spares: ['mntsys', 'Spare parts'], default: ['mntsys', 'Maintenance system'] };
const open = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
const nf = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
const p2 = (n) => String(n).padStart(2, '0');

export default function MaintKpiPage() {
  const me = useAuth();
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL, pollEntries: true });
  const tick = String(D.updatedAt || '');
  const rangeOf = (ids, lastScans) => oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids, lastScans });
  const R0 = useMemo(() => (D.al ? rangeOf(IDS) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: IDS, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? rangeOf(IDS, lastScans) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const RL = useMemo(() => (D.al ? Object.fromEntries(ALL.map((l) => [l, rangeOf([l], lastScans)])) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, ALL.join(), lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const K = useKpiSetup();
  const setup = K.setup || {};
  const [recs, setRecs] = useState({});
  useEffect(() => { let off = false; api.kpiRecs(['breakdown', 'pm', 'spares'], range.start, range.end).then((j) => { if (!off) setRecs(j?.rows || {}); }).catch(() => { if (!off) setRecs({}); }); return () => { off = true; }; }, [range.start, range.end, tick]);
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const { ui } = useUiSettings();
  const ctxOf = (Rx, ids) => buildKpiContext({
    R: Rx, lines: D.al?.lines || [], ent: D.ent, ids, start: range.start, end: range.end, recs, setup, plans: {},
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(ids.map((l) => [l, stdMpOf(cost, l)])),
  });
  const X = useMemo(() => (R ? ctxOf(R, IDS) : null), [R, D.ent, IDS, recs, setup, cost]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  const VL = useMemo(() => {
    if (!RL) return null;
    const o = {};
    for (const l of ALL) { try { const x = ctxOf(RL[l], [l]); o[l] = { V: computeKpis(x), planned: x.plannedMin }; } catch { o[l] = null; } }
    return o;
  }, [RL, D.ent, recs, setup, cost]); // eslint-disable-line react-hooks/exhaustive-deps
  const kpis = kpisOf('kpimnt');
  const pages = new Set((me?.role === 'admin' ? null : me?.pages) || []);
  const canOpen = (id) => me?.role === 'admin' || !pages.size || pages.has(id);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const list = useMemo(() => [...(V?.bdreasons?.list || [])].sort((a, b) => `${b.date}${p2(b.hour ?? 0)}`.localeCompare(`${a.date}${p2(a.hour ?? 0)}`)), [V]);
  const reasons = useMemo(() => { const m = new Map(); for (const r of list) { const k = r.reason || 'Not written'; const x = m.get(k) || { name: k, n: 0, min: 0 }; x.n += 1; x.min += r.down || 0; m.set(k, x); } return [...m.values()].sort((a, b) => b.min - a.min).slice(0, 10); }, [list]);
  const maxR = Math.max(1, ...reasons.map((r) => r.min));
  const counts = { good: 0, watch: 0, bad: 0, none: 0 };
  if (V) kpis.forEach((k) => { counts[kpiStatus(V[k.id]?.value, kpiSetupOf(setup, k.id).target, k.better)] += 1; });
  const th = 'whitespace-nowrap px-2 py-1.5 text-left text-fs-12 font-bold';
  const thS = { background: '#374151', color: '#fff' };
  const td = 'border-b border-slate-100 px-2 py-1.5 text-fs-13';
  const S = { good: '#16A34A', watch: '#F59E0B', bad: '#DC2626', none: '#E2E8F0' };

  return (
    <div className="flex flex-col gap-3" data-testid="mntkpi">
      <HeaderBar label="Maintenance KPI filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
      </HeaderBar>
      {!V ? <PageLoader label="Reading the maintenance KPIs…" /> : (<>
        <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 text-white shadow-sm" style={{ background: 'linear-gradient(120deg,#1F2937,#374151 60%,#5B6474)' }} aria-label="Maintenance KPIs">
          <Wrench size={22} aria-hidden />
          <div className="leading-tight">
            <h2 className="text-fs-17 font-extrabold">Maintenance — {kpis.length} measures</h2>
            <div className="text-fs-11 text-white/80">{sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`} · {periodText} · {list.length} breakdown{list.length === 1 ? '' : 's'} · {nf(list.reduce((a, r) => a + (r.down || 0), 0))} min</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['good', 'watch', 'bad', 'none'].map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2 py-1"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: S[k] }} /><b className="font-mono text-fs-15 tabular-nums">{counts[k]}</b><span className="text-[11px] font-semibold text-white/85">{{ good: 'On target', watch: 'Near', bad: 'Below', none: 'No data' }[k]}</span></span>))}
          </div>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {[['mntsys', 'Breakdown tickets · PM · spares', Wrench], ['escdash', 'Breakdown escalation', BellRing], ['kpisetup', 'Machines · PM plan · spares', Settings2]].filter(([id]) => canOpen(id)).map(([id, l, I]) => (
              <button key={id} type="button" onClick={() => open(id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-fs-12 font-bold hover:bg-white/25" data-testid={`mnt-go-${id}`}><I size={13} aria-hidden />{l}</button>))}
          </div>
        </section>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))' }} data-testid="mnt-cards">
          {kpis.map((k) => <KpiCard key={k.id} k={k} v={V[k.id]} setup={setup} canOpen={canOpen} openMap={OPEN} />)}
        </div>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <b className="text-fs-14 text-[#1F3864]">Breakdowns line by line</b>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse" data-testid="mnt-lines">
                <thead><tr>{['Line', 'Breakdowns', 'Minutes', 'Breakdown %', 'MTTR', 'Top reason'].map((h) => <th key={h} className={th} style={thS}>{h}</th>)}</tr></thead>
                <tbody>{ALL.map((l) => { const x = (VL?.[l]?.V?.bdreasons?.list || []); const mins = x.reduce((a, r) => a + (r.down || 0), 0); const top = VL?.[l]?.V?.bdreasons?.top?.[0]; return (
                  <tr key={l} className={sel === l ? 'bg-sky-50' : ''}>
                    <td className={`${td} font-bold`}><button type="button" onClick={() => setSel(l)} className="hover:underline">Line {l}</button></td>
                    <td className={`${td} text-right font-mono font-bold`}>{x.length}</td>
                    <td className={`${td} text-right font-mono`}>{nf(mins)}</td>
                    <td className={`${td} text-right font-mono font-bold`} style={{ color: mins > 0 ? '#B91C1C' : '#15803D' }}>{VL?.[l]?.planned > 0 ? `${((mins / VL[l].planned) * 100).toFixed(1)}%` : '—'}</td>
                    <td className={`${td} text-right font-mono`}>{x.length ? `${nf(mins / x.length, 0)} min` : '—'}</td>
                    <td className={td}>{top ? `${top.name} (${nf(top.min ?? top.qty)}${top.min != null ? ' min' : ''})` : '—'}</td>
                  </tr>); })}</tbody>
              </table>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="mnt-reasons">
            <b className="text-fs-14 text-[#1F3864]">Breakdown reasons</b>
            {!reasons.length ? <p className="mt-2 text-fs-13 text-slate-500">No breakdown in this period — no ticket and no loss written to Maintenance.</p> : (
              <div className="mt-2 flex flex-col gap-1.5">
                {reasons.map((r) => (
                  <div key={r.name} className="flex items-center gap-2 text-fs-13">
                    <span className="w-44 shrink-0 truncate font-semibold text-slate-700" title={r.name}>{r.name}</span>
                    <span className="h-4 flex-1 overflow-hidden rounded bg-slate-100"><span className="block h-full rounded" style={{ width: `${(r.min / maxR) * 100}%`, background: '#B45309' }} /></span>
                    <span className="w-24 shrink-0 text-right font-mono text-fs-12">{nf(r.min)} min · {r.n}×</span>
                  </div>))}
              </div>)}
          </section>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-baseline gap-2"><b className="text-fs-14 text-[#1F3864]">Every breakdown</b><span className="text-fs-12 text-slate-500">newest first · from the Maintenance tickets, else the losses the lines wrote to Maintenance (Loss entry)</span></div>
          <div className="mt-2 overflow-x-auto" style={{ maxHeight: 480 }}>
            <table className="w-full border-collapse" style={{ minWidth: 680 }} data-testid="mnt-list">
              <thead><tr>{['Date', 'Line', 'Time', 'Reason', 'Machine / model', 'Minutes', 'From'].map((h) => <th key={h} className={th} style={{ ...thS, position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
              <tbody>{list.slice(0, 300).map((r, i) => (
                <tr key={`${r.id || ''}${i}`}>
                  <td className={td}>{dmy(r.date)}</td><td className={`${td} font-bold`}>Line {r.line}</td>
                  <td className={`${td} font-mono`}>{r.start ? `${r.start}${r.end ? `–${r.end}` : ''}` : r.hour != null ? `${p2(r.hour)}:00–${p2((r.hour + 1) % 24)}:00` : '—'}</td>
                  <td className={`${td} font-semibold`}>{r.reason || '—'}</td><td className={td}>{r.machine || r.model || '—'}</td>
                  <td className={`${td} text-right font-mono font-bold`}>{nf(r.down)}</td>
                  <td className={`${td} text-fs-11`}><span className="rounded px-1.5 py-0.5 font-bold" style={{ background: r.src === 'Ticket' ? '#E0F2FE' : '#FEF3C7', color: r.src === 'Ticket' ? '#075985' : '#92400E' }}>{r.src}</span></td>
                </tr>))}
                {!list.length && <tr><td colSpan={7} className={`${td} text-slate-500`}>No breakdown in this period.</td></tr>}</tbody>
            </table>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-fs-11 text-slate-500"><Info size={13} className="mt-0.5 shrink-0" aria-hidden />A loss the line writes in the Loss entry with the department Maintenance (or a reason like machine / jig / fixture / conveyor / tester / power breakdown) is a breakdown here. When Maintenance raises a ticket for that line-day, the ticket is used instead.</p>
        </section>
      </>)}
    </div>
  );
}
