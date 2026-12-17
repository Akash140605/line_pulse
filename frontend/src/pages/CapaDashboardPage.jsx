import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { serverToday } from '../utils/serverTime';
import { oleRange } from '../utils/ole';
import { nf, dmy, useOleData, useOleLines, groupNameOf } from '../components/OleParts';
import { exportPanel } from '../utils/domExcel';
import { useSharedState } from '../utils/sharedFilter';
import { capaPoints, capaTotals, capaByDept, capaByOwner, capaRepeats, capaByLine, capaByCat, capaRcaQuality } from '../utils/capaDash';
import { openPage } from '../components/NotificationBell';

/**
 * Daily CAPA dashboard (17-12-2026, plant: "quality or loss ka daily capa bn rha hai iska dashboard bnao") — the rows of the
 * Daily CAPA sheets (Rework / Idle time) of a period: pending / saved / closed, overdue, by department, by owner, the reasons
 * that come back and the open points ("Open" → that day's Daily CAPA sheet). Formulas: utils/capaDash.js.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4';
const th = 'border border-[#BFBFBF] px-2 py-1.5';
const td = 'border border-[#D4D4D4] px-2 py-1.5';
const pc = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);
const H3 = ({ children }) => <h3 className="lp-caps mb-2 border-l-4 border-dixon-navy pl-2 text-fs-15 font-extrabold tracking-wide text-dixon-navy">{children}</h3>;
const ST = { pending: ['pending', 'bg-slate-100 text-slate-700'], saved: ['saved', 'bg-amber-100 text-amber-800'], closed: ['closed', 'bg-emerald-100 text-emerald-800'] };
const COL = { closed: '#2E7D32', saved: '#D98E04', pending: '#9AA5B1' };
const CAPA_OPEN_KEY = 'lp:capa-open';
const MAX_DAYS = 31;

function Tile({ name, value, tone = 'text-slate-900', testid }) {
  return (
    <div className="lp-tile min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid={testid}>
      <div className="text-fs-13 font-bold text-slate-600">{name}</div>
      <div className={`mt-1 font-mono text-fs-28 font-extrabold leading-none tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

export default function CapaDashboardPage({ fixedKind = null, onOpenSheet = null, tabs = null }) {   // fixedKind: opened as the Dashboard tab of a Daily CAPA page
  const ALL = useOleLines();
  const today = serverToday();
  const [range0, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  // a longer period than a month: its last 31 days (as the Daily CAPA range)
  const range = useMemo(() => {
    const e = range0.end > today ? today : range0.end;
    const min = new Date(Date.parse(`${e}T00:00:00Z`) - (MAX_DAYS - 1) * 86400000).toISOString().slice(0, 10);
    return { start: range0.start < min ? min : range0.start, end: e };
  }, [range0.start, range0.end, today]);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const [kind, setKind] = useState(fixedKind || 'rework');
  const [dept, setDept] = useState(null);
  const IDS = sel === 'all' ? ALL : [sel];
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const days = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }).days || [] : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, ALL]);
  const P = useMemo(() => (days ? capaPoints({ days, kind, ids: IDS, rca: D.ent.rca || {}, stations: D.ent.reasons?.station || [], today }) : null),
    [days, kind, IDS.join(), D.ent.rca, D.ent.reasons, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = P?.points || [];
  const pts = dept ? all.filter((p) => p.dept === dept) : all;
  const T = capaTotals(pts);
  const byDept = useMemo(() => capaByDept(all), [all]);
  const byOwner = capaByOwner(pts);
  const repeats = capaRepeats(pts, 1, true);   // 17-12-2026: top reasons (most first), the days they came
  const byLine = useMemo(() => { const low = {}; for (const d of P?.perDay || []) for (const l of d.lowLines || []) low[l] = (low[l] || 0) + 1; return capaByLine(pts, low); }, [pts, P]);
  const byCat = capaByCat(pts);
  const RQ = capaRcaQuality(pts);
  const maxCat = Math.max(1, ...byCat.map((c) => c.n));
  const open = pts.filter((p) => p.st !== 'closed').sort((a, b) => (b.overdue - a.overdue) || String(a.date).localeCompare(String(b.date)));
  const chart = useMemo(() => {
    const m = new Map();
    for (const p of pts) { const o = m.get(p.date) || { date: p.date, day: dmy(p.date).slice(0, 5), closed: 0, saved: 0, pending: 0 }; o[p.st] += 1; m.set(p.date, o); }
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [pts]);
  const lowRty = (P?.perDay || []).reduce((a, d) => a + d.lowRty, 0);
  const val = (v) => (kind === 'idle' ? hm(v) : nf(v));
  const bodyRef = useRef(null);
  const oneDay = range.start === range.end;
  const periodText = oneDay ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const openSheet = (p) => {
    if (onOpenSheet) { onOpenSheet(p); return; }
    try { sessionStorage.setItem(CAPA_OPEN_KEY, JSON.stringify({ date: p.date, line: p.line })); } catch { /* private mode */ }
    openPage(kind === 'idle' ? 'idleday' : 'capaday');
  };

  if (!ALL.length) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>This login has no line.</div>;
  return (
    <div className="flex flex-col gap-3" aria-label="Daily CAPA dashboard" role="region" data-testid="capadash">
      <HeaderBar label="Daily CAPA dashboard filters">
        {tabs}
        {!fixedKind && <div className={segGroup} role="group" aria-label="Daily CAPA type">
          {[['rework', 'Rework'], ['idle', 'Idle time']].map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setDept(null); }} className={segBtn(kind === k, 'navy')}>{l}</button>)}
        </div>}
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!P} />
        <button type="button" disabled={!P} onClick={() => exportPanel(bodyRef.current, `Daily CAPA dashboard ${kind === 'idle' ? 'Idle time' : 'Rework'}`, periodText)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FileSpreadsheet size={14} aria-hidden /> Excel</button>
      </HeaderBar>
      {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
      {!P ? <PageLoader label="Reading the Daily CAPA" /> : (
        <div ref={bodyRef} className="flex flex-col gap-3">
          {dept && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-fs-13 font-semibold text-blue-900">
              Department: <b>{dept}</b><button type="button" onClick={() => setDept(null)} className="ml-auto rounded-md border border-blue-300 bg-white px-2 py-0.5 font-bold hover:bg-blue-100">All departments ✕</button>
            </div>
          )}
          <section className="lp-kpis grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7" aria-label="Daily CAPA totals">
            <Tile testid="cd-points" name="CAPA points" value={nf(T.n)} />
            <Tile testid="cd-pending" name="Pending" value={nf(T.pending)} tone={T.pending ? 'text-red-700' : 'text-slate-900'} />
            <Tile testid="cd-saved" name="Saved" value={nf(T.saved)} tone={T.saved ? 'text-amber-700' : 'text-slate-900'} />
            <Tile testid="cd-closed" name="Closed" value={nf(T.closed)} tone="text-emerald-700" />
            <Tile testid="cd-overdue" name="Overdue" value={nf(T.overdue)} tone={T.overdue ? 'text-red-700' : 'text-slate-900'} />
            <Tile testid="cd-closure" name="Closure" value={pc(T.closure)} tone={T.closure == null ? 'text-slate-500' : T.closure >= 0.9 ? 'text-emerald-700' : T.closure >= 0.6 ? 'text-amber-700' : 'text-red-700'} />
            {kind === 'rework'
              ? <Tile testid="cd-rty" name="Days RTY < 97%" value={nf(lowRty)} tone={lowRty ? 'text-red-700' : 'text-emerald-700'} />
              : <Tile testid="cd-idle" name="Idle time" value={hm(T.value)} tone="text-red-700" />}
          </section>

          {!all.length ? <div className={`${card} text-fs-14 font-semibold text-slate-600`}>No {kind === 'rework' ? 'rework or rejection' : 'idle time'} in {periodText}.</div> : (<>
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 560px), 1fr))' }}>
              <section className={card} aria-label="Daily CAPA day by day">
                <H3>Day by day</H3>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#E5E7EB" />
                      <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="closed" name="Closed" stackId="s" fill={COL.closed} isAnimationActive={false} />
                      <Bar dataKey="saved" name="Saved" stackId="s" fill={COL.saved} isAnimationActive={false} />
                      <Bar dataKey="pending" name="Pending" stackId="s" fill={COL.pending} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section className={card} aria-label="Daily CAPA by line">
                <H3>Line</H3>
                <table className="w-full border-collapse text-fs-13 tabular-nums" data-testid="cd-line">
                  <thead><tr className="bg-[#1F3864] text-center text-fs-12 text-white">{['Line', 'Points', kind === 'idle' ? 'Idle time' : 'Rework', 'Pending', 'Saved', 'Closed', 'Overdue', 'Closure', ...(kind === 'rework' ? ['RTY < 97%'] : [])].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                  <tbody>{byLine.map((l) => (
                    <tr key={l.line} onClick={() => setSel(sel === l.line ? 'all' : l.line)} className={`cursor-pointer text-center hover:bg-[#DDEBF7]/60 ${sel === l.line ? 'bg-[#DDEBF7]' : ''}`}>
                      <td className={`${td} text-left font-bold`}>Line {l.line}</td>
                      <td className={`${td} font-mono`}>{l.n}</td>
                      <td className={`${td} font-mono`}>{val(l.value)}</td>
                      <td className={`${td} font-mono ${l.pending ? 'font-bold text-red-700' : ''}`}>{l.pending}</td>
                      <td className={`${td} font-mono ${l.saved ? 'text-amber-700' : ''}`}>{l.saved}</td>
                      <td className={`${td} font-mono text-emerald-700`}>{l.closed}</td>
                      <td className={`${td} font-mono ${l.overdue ? 'font-bold text-red-700' : ''}`}>{l.overdue}</td>
                      <td className={`${td} font-mono font-bold`}>{pc(l.closure)}</td>
                      {kind === 'rework' && <td className={`${td} font-mono ${l.lowRty ? 'font-bold text-red-700' : 'text-emerald-700'}`}>{l.lowRty}</td>}
                    </tr>))}
                  </tbody>
                </table>
              </section>
            </div>

            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 560px), 1fr))' }}>
              <section className={card} aria-label="Daily CAPA by department">
                <H3>Department</H3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-fs-13 tabular-nums" data-testid="cd-dept">
                    <thead><tr className="bg-[#1F3864] text-center text-fs-12 text-white">{['Department', 'Points', kind === 'idle' ? 'Idle time' : 'Rework', 'Pending', 'Saved', 'Closed', 'Overdue', 'Closure'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody>{byDept.map((d) => (
                      <tr key={d.dept} onClick={() => setDept(dept === d.dept ? null : d.dept)} className={`cursor-pointer text-center hover:bg-[#DDEBF7]/60 ${dept === d.dept ? 'bg-[#DDEBF7]' : ''}`}>
                        <td className={`${td} text-left font-bold`}>{d.dept}</td>
                        <td className={`${td} font-mono`}>{d.n}</td>
                        <td className={`${td} font-mono`}>{val(d.value)}</td>
                        <td className={`${td} font-mono ${d.pending ? 'font-bold text-red-700' : ''}`}>{d.pending}</td>
                        <td className={`${td} font-mono ${d.saved ? 'text-amber-700' : ''}`}>{d.saved}</td>
                        <td className={`${td} font-mono text-emerald-700`}>{d.closed}</td>
                        <td className={`${td} font-mono ${d.overdue ? 'font-bold text-red-700' : ''}`}>{d.overdue}</td>
                        <td className={`${td} font-mono font-bold`}>{pc(d.closure)}</td>
                      </tr>))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className={card} aria-label="RCA 6M and completeness">
                <H3>RCA — 6M</H3>
                <div className="flex flex-col gap-1.5" data-testid="cd-cat">
                  {byCat.map((c) => (
                    <div key={c.cat} className="grid items-center gap-2 text-fs-13" style={{ gridTemplateColumns: '7.5rem minmax(0,1fr) 5.5rem' }} title={`${c.written} written on the RCA · ${c.closed} closed`}>
                      <span className="font-semibold text-slate-700">{c.cat}</span>
                      <div className="h-4 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-[#1F4E79]" style={{ width: `${(c.n / maxCat) * 100}%` }} /></div>
                      <span className="text-right font-mono"><b>{c.n}</b> <span className="text-fs-12 text-emerald-700">{c.closed}✓</span></span>
                    </div>))}
                </div>
                <h4 className="mt-3 mb-1 text-fs-13 font-extrabold text-[#1F3864]">RCA filled</h4>
                <div className="flex flex-col gap-1.5" data-testid="cd-rcaq">
                  {[['Why-why (3)', RQ.whys], ['Root cause', RQ.rootCause], ['Action', RQ.action]].map(([n, v]) => (
                    <div key={n} className="grid items-center gap-2 text-fs-13" style={{ gridTemplateColumns: '7.5rem minmax(0,1fr) 5.5rem' }}>
                      <span className="font-semibold text-slate-700">{n}</span>
                      <div className="h-4 overflow-hidden rounded bg-slate-100"><div className="h-full rounded" style={{ width: `${RQ.n ? (v / RQ.n) * 100 : 0}%`, background: RQ.n && v / RQ.n >= 0.9 ? '#2E7D32' : '#D98E04' }} /></div>
                      <span className="text-right font-mono"><b>{v}</b>/{RQ.n}</span>
                    </div>))}
                </div>
              </section>
            </div>

            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 560px), 1fr))' }}>
              <section className={card} aria-label="Repeat reasons">
                <H3>{kind === 'idle' ? 'Top reasons' : 'Top defects'}</H3>
                {!repeats.length ? <p className="text-fs-13 text-slate-500">None in this period.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-fs-13 tabular-nums" data-testid="cd-repeat">
                      <thead><tr className="bg-[#DDEBF7] text-center text-fs-12 text-[#1F3864]">{[kind === 'idle' ? 'Reason' : 'Defect', 'Department', 'Days', 'Lines', kind === 'idle' ? 'Idle time' : 'Rework', 'Open', 'Last'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                      <tbody>{repeats.slice(0, 10).map((r) => (
                        <tr key={`${r.kind}|${r.reason}`} className="text-center">
                          <td className={`${td} text-left font-bold`}>{r.reason}</td>
                          <td className={`${td} text-left`}>{r.dept}</td>
                          <td className={`${td} font-mono ${r.days > 1 ? 'font-bold text-red-700' : ''}`}>{r.days}</td>
                          <td className={`${td} font-mono`}>{r.lines.join(', ')}</td>
                          <td className={`${td} font-mono`}>{val(r.value)}</td>
                          <td className={`${td} font-mono ${r.open ? 'font-bold text-red-700' : 'text-emerald-700'}`}>{r.open}</td>
                          <td className={`${td} font-mono`}>{dmy(r.last)}</td>
                        </tr>))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className={card} aria-label="Open points by owner">
                <H3>Owner</H3>
                {!byOwner.length ? <p className="text-fs-13 text-emerald-700 font-semibold">Every point closed.</p> : (
                  <table className="w-full border-collapse text-fs-13 tabular-nums" data-testid="cd-owner">
                    <thead><tr className="bg-[#DDEBF7] text-center text-fs-12 text-[#1F3864]">{['Owner', 'Open', 'Pending', 'Overdue'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody>{byOwner.slice(0, 12).map((o) => (
                      <tr key={o.owner} className="text-center">
                        <td className={`${td} text-left font-bold`}>{o.owner}</td>
                        <td className={`${td} font-mono`}>{o.open}</td>
                        <td className={`${td} font-mono ${o.pending ? 'text-red-700' : ''}`}>{o.pending}</td>
                        <td className={`${td} font-mono ${o.overdue ? 'font-bold text-red-700' : ''}`}>{o.overdue}</td>
                      </tr>))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>

            <section className={card} aria-label="Open points">
              <H3>Open points</H3>
              {!open.length ? <p className="text-fs-13 font-semibold text-emerald-700">Every point closed.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-fs-13 tabular-nums" data-testid="cd-open">
                    <thead><tr className="bg-[#1F3864] text-center text-fs-12 text-white">{['Date', 'Line', kind === 'idle' ? 'Reason' : 'Defect', 'Department', kind === 'idle' ? 'Idle time' : 'Rework', 'Root cause', 'Action', 'Owner', 'Target date', 'RCA', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
                    <tbody>{open.slice(0, 30).map((p) => (
                      <tr key={p.key} className={`text-center ${p.overdue ? 'bg-red-50' : ''}`} data-testid="cd-open-row">
                        <td className={`${td} font-mono`}>{dmy(p.date)}</td>
                        <td className={`${td} font-mono`}>{p.line}</td>
                        <td className={`${td} text-left font-bold`}>{p.reason}</td>
                        <td className={`${td} text-left`}>{p.dept}</td>
                        <td className={`${td} font-mono text-red-700`}>{val(p.value)}</td>
                        <td className={`${td} max-w-[220px] text-left text-fs-12`}>{p.rootCause || '—'}</td>
                        <td className={`${td} max-w-[220px] text-left text-fs-12`}>{p.action || '—'}</td>
                        <td className={`${td} text-left`}>{p.owner || '—'}</td>
                        <td className={`${td} font-mono ${p.overdue ? 'font-bold text-red-700' : ''}`}>{p.targetDate ? dmy(p.targetDate) : '—'}</td>
                        <td className={td}><span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-bold ${ST[p.st][1]}`}>{p.overdue ? 'overdue' : ST[p.st][0]}</span></td>
                        <td className={td}><button type="button" onClick={() => openSheet(p)} className="whitespace-nowrap rounded-md bg-blue-800 px-2 py-1 text-fs-12 font-bold text-white hover:bg-blue-900">Open</button></td>
                      </tr>))}
                    </tbody>
                  </table>
                  {open.length > 30 && <p className="mt-1 text-fs-12 text-slate-500">First 30 of {open.length} — all are in the Excel.</p>}
                </div>
              )}
            </section>
          </>)}
        </div>
      )}
    </div>
  );
}
