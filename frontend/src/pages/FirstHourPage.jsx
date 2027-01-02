import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Sunrise } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, useOleData, groupNameOf, LINE_COLOR } from '../components/OleParts';
import { exportPanel } from '../utils/domExcel';
import { useAuth } from '../components/AuthGate';
import { savedUi } from '../hooks/useUiSettings';
import { LINE_IDS } from '../api';
import { useSharedState } from '../utils/sharedFilter';
import { HOURS, firstHours, firstHoursShown, fullHourTarget, hourLossOf } from '../utils/firstHour';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';

/**
 * 02-12-2026 (plant: "a page with only the first hour production — 08 to 09 and 09 to 10, line by line"): the pieces of each
 * line in the hour 08:00–09:00 and 09:00–10:00, day by day for the period. The admin sees both hours; the other logins see
 * the hours the admin switched on (Setup → Access & entry → First hour page).
 * 01-01-2027 (plant: "kisi hour me loss hai to loss ke saath target qty dikhe, us par flag, click karne par loss reasons — usse pata
 * chal jayega kyun achieve nahi hua"): an hour with a loss written (Loss entry) carries a red corner — on the calendar box and on
 * its target in the table, with the loss minutes beside it; a click opens the reasons, as the loss panel of the Hourly analysis.
 * 02-01-2027 (plant: "is page pr target pure ghante ka aaye, loss bhi dikhe"): the 09–10 target here is the target of the full
 * hour (idle minutes not taken out) — the hour is judged against it, and the panel says how many pieces the loss is worth.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border-b border-slate-200 bg-slate-50 px-3 py-2 text-fs-13 font-extrabold text-slate-700 whitespace-nowrap';
const td = 'border-b border-slate-100 px-3 py-2 whitespace-nowrap';
// 02-12-2026 (plant: "take the Total out"): no 08–10 total column per line
const SHOW_TOTAL = false;
const SHOW_TILES = false;

/** 26-12-2026: the month calendar keeps readable day boxes (132 px) and scrolls sideways on a narrow screen — it opens at today */
function CalScroll({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; const t = el?.querySelector('[data-today="1"]');
    if (el && t && el.scrollWidth > el.clientWidth + 4) el.scrollLeft = Math.max(0, t.offsetLeft - (el.clientWidth - t.offsetWidth) / 2);
  }, []);
  return <div ref={ref} className="overflow-x-auto" data-testid="fh-cal-scroll">{children}</div>;
}

export default function FirstHourPage() {
  const today = serverToday();
  const role = useAuth()?.role;
  const ALL = LINE_IDS;
  // 19-12-2026 (plant: "yeh data kyun nhi aa rha"): a range kept from an earlier day that starts on the 1st of this month and
  // ends on a past day is this month to date — it runs on to today (else yesterday and today stay out of the calendar)
  const mStart = `${today.slice(0, 8)}01`;
  const [range0, setRange] = useSharedState('range', { start: mStart, end: today }, (r) => r.end <= today);
  const range = range0.start === mStart && range0.end < today && range0.end >= mStart ? { ...range0, end: today } : range0;
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownH = firstHoursShown(role, savedUi().live);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const F = useMemo(() => (D.al ? firstHours(D.al.lines, [8, 9]) : null), [D.al]);
  // 02-12-2026: the target of 09:00–10:00, line by line and day by day
  const settings = useAllLineSettings(ALL);
  const R = useMemo(() => (D.al && F ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, F, settings, today, D.ent, D.endMin, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const TG = useMemo(() => {
    // 26-12-2026: the run-time target (idle minutes out), as the HPR / SAWM KPI / Plant Efficiency
    // 02-01-2027 (plant: "is page pr target pure ghante ka aaye, loss bhi dikhe"): on this page the target of the FULL hour — the
    // idle minutes are not taken out; the loss is flagged beside it with its reasons, so a short first hour shows why
    const out = {};
    for (const d of R?.days || []) for (const l of ALL) { const t = fullHourTarget(d.byLine[l], 9); if (t) (out[d.date] = out[d.date] || {})[l] = t; }
    return out;
  }, [R]); // eslint-disable-line react-hooks/exhaustive-deps
  // 01-01-2027: the losses written in the two hours (Loss entry) — date → line → hour → { idleMin, perfMin, fullPlan, runPlan, reasons }
  const LS = useMemo(() => {
    const out = {};
    for (const d of R?.days || []) for (const l of ALL) for (const [h] of HOURS) { const o = hourLossOf(d.byLine[l], h); if (o) ((out[d.date] = out[d.date] || {})[l] = out[d.date][l] || {})[h] = o; }
    return out;
  }, [R]); // eslint-disable-line react-hooks/exhaustive-deps
  const lossOf = (d, l, h) => LS[d]?.[l]?.[h] || null;
  const lossMinOf = (o) => Math.round(o.idleMin + o.perfMin) || o.reasons.reduce((a, x) => a + x.min, 0);
  const lossTip = (o) => `loss ${lossMinOf(o)} min${o.reasons.length ? ` — ${o.reasons.slice(0, 3).map((x) => `${x.reason || 'Not given'} ${x.min}m`).join(', ')}` : ''} · click for the reasons`;
  const [lossAt, setLossAt] = useState(null);   // the hour whose loss reasons are open in the side panel { date, line, hour }
  useEffect(() => {
    if (!lossAt) return undefined;
    const k = (e) => { if (e.key === 'Escape') setLossAt(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [lossAt]);
  const corner = <span aria-hidden="true" className="pointer-events-none absolute right-0 top-0" style={{ width: 0, height: 0, borderTop: '9px solid #DC2626', borderLeft: '9px solid transparent', borderTopRightRadius: 3 }} />;
  // 02-12-2026 (plant: "take the target out of this" — on a management login): the 09–10 target only for the admin, unless
  // the admin shows it to the others too (Setup → Access & entry → First hour page: the 09–10 target)
  const showTgt = role === 'admin' || savedUi().live.firstHTgt === true;
  const tg = (d, l) => (showTgt ? TG[d]?.[l] ?? null : null);
  const ach = (q, t) => (t ? Math.round((q / t) * 100) : null);
  const achCls = (a) => (a == null ? 'text-slate-400' : a >= 100 ? 'text-emerald-700' : a >= 85 ? 'text-amber-700' : 'text-red-700');
  const bodyRef = useRef(null);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const H = HOURS.filter(([h]) => shownH.includes(h));
  // 17-12-2026 (plant: "starting date ke according, upar start date"): oldest day first
  // 01-01-2027: a day whose first hour made nothing but has a loss written is shown too (0 with the flag)
  const lossDays = Object.keys(LS).filter((d) => IDS.some((l) => H.some(([h]) => lossOf(d, l, h))));
  const dates = F ? [...new Set([...Object.keys(F), ...lossDays])].filter((d) => d >= range.start && d <= range.end).sort() : [];
  const val = (d, l, h) => F?.[d]?.[l]?.[h] ?? 0;
  const sumL = (l, h) => dates.reduce((a, d) => a + val(d, l, h), 0);
  const days = (l) => dates.filter((d) => H.some(([h]) => val(d, l, h) > 0)).length;
  const latest = dates[dates.length - 1] || null;
  const has9 = showTgt && H.some(([h]) => h === 9);
  const sumT = (l) => dates.reduce((a, d) => a + (tg(d, l) || 0), 0);
  const sumQT = (l) => dates.reduce((a, d) => a + (tg(d, l) ? val(d, l, 9) : 0), 0);   // pieces of the days with a target
  const tDays = (l) => dates.filter((d) => tg(d, l)).length;
  // 01-01-2027: a figure of an hour with a loss written — the loss minutes beside it, a red corner, and a click opens the reasons.
  // The Excel takes the figure alone (data-excel)
  const flagged = (d, l, h, text) => {
    const o = lossOf(d, l, h);
    if (!o) return text;
    return (
      <button type="button" data-excel={text} data-testid="fh-loss-flag" onClick={() => setLossAt({ date: d, line: l, hour: h })} title={`Line ${l} · ${dmy(d)} · ${lossTip(o)}`}
        aria-label={`Line ${l}, ${dmy(d)}: ${text}, ${lossTip(o)}`} className="relative inline-block rounded font-mono tabular-nums"
        style={{ padding: '0 12px 0 7px', margin: '-3px 0', lineHeight: '18px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: 'inherit', fontWeight: 'inherit', cursor: 'pointer' }}>
        {text}<span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: '#B91C1C' }}>{lossMinOf(o)} min</span>{corner}
      </button>);
  };
  return (
    <div className="flex flex-col gap-2" role="region" aria-label="First hour production" data-testid="fh-page">
      <HeaderBar label="First hour production filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!F} />
        <button type="button" disabled={!F || !H.length} onClick={() => exportPanel(bodyRef.current, 'First hour production', periodText)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-700 bg-blue-700 px-2.5 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50">
          <FileSpreadsheet size={15} aria-hidden="true" /> Excel</button>
      </HeaderBar>
      {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
      {!H.length ? (
        <div className={`${card} text-fs-14 font-semibold text-slate-600`} data-testid="fh-none">The first hour production is not switched on for this login. The admin switches it on in Setup → Access &amp; entry.</div>
      ) : !F ? <PageLoader label="Reading the first hours" /> : (
        <div ref={bodyRef} className="flex flex-col gap-2">
          {/* the latest day of the period, line by line, as tiles */}
          {/* 02-12-2026 (plant: "remove this"): the tiles of the latest day are not shown — the table only */}
          {SHOW_TILES && latest && (
            <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }} aria-label={`First hours of ${dmy(latest)}`}>
              {IDS.map((l) => (
                <div key={l} data-testid={`fh-tile-${l}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderLeft: '4px solid #1F3864' }}>
                  <div className="flex items-baseline justify-between"><span className="text-fs-14 font-extrabold text-dixon-navy">Line {l}</span><span className="text-fs-12 font-semibold text-slate-500">{dmy(latest)}</span></div>
                  <div className="mt-1 grid gap-2" style={{ gridTemplateColumns: `repeat(${H.length}, minmax(0, 1fr))` }}>
                    {H.map(([h, label]) => (
                      <div key={h} className="rounded-lg bg-slate-50 px-2 py-1 text-center">
                        <div className="font-mono text-fs-12 font-bold text-slate-500">{label}</div>
                        <div className="font-mono font-extrabold tabular-nums text-slate-900" style={{ fontSize: 34, lineHeight: 1.1 }} data-testid={`fh-tile-${l}-${h}`}>{nf(val(latest, l, h))}</div>
                        {/* 02-12-2026 (plant: "the page looks empty"): the period's average and best day under each hour */}
                        <div className="mt-0.5 flex justify-center gap-3 text-fs-12 font-semibold text-slate-600" data-testid={`fh-tile-${l}-${h}-avg`}>
                          <span>Avg <b className="font-mono text-slate-800">{days(l) ? nf(Math.round(sumL(l, h) / days(l))) : '—'}</b></span>
                          <span>Best <b className="font-mono text-emerald-700">{nf(Math.max(0, ...dates.map((d) => val(d, l, h))))}</b></span>
                        </div>
                        {h === 9 && showTgt ? (
                          <div className="text-fs-12 font-bold text-slate-600" data-testid={`fh-tile-${l}-tgt`}>Target {tg(latest, l) == null ? '—' : nf(tg(latest, l))}{tg(latest, l) != null && <span className={`ml-1 ${achCls(ach(val(latest, l, 9), tg(latest, l)))}`}>{ach(val(latest, l, 9), tg(latest, l))}%</span>}</div>
                        ) : <div className="text-fs-11 font-semibold text-slate-500">qty</div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
          {/* 17-12-2026 (plant: "day by day hata do, bhara bhara lage, achhe se view"): each line's period at a glance + a chart */}
          {/* 17-12-2026 (plant: "isko hata do"): no line summary cards — the calendar and the table */}
          {/* 17-12-2026 (plant: "calendar proper calendar lage, kuch interesting karo"): a wall calendar per month —
              the date big, today ringed, Sunday in red, a day without production "Off"; each line: before 09 · 09–10 and a */}
          {dates.length > 0 && (() => {
            const HC = { 8: { bg: '#FFF2CC', bd: '#F4B183', fg: '#7F4F00' }, 9: { bg: '#DDEBF7', bd: '#9DC3E6', fg: '#1F3864' } };
            const wdOf = (d) => (new Date(`${d}T00:00:00`).getDay() + 6) % 7;
            const add = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
            const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            const months = []; for (let m = range.start.slice(0, 7); m <= range.end.slice(0, 7);) { months.push(m); const [y, mo] = m.split('-').map(Number); m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; }
            return months.map((m) => {
              const first = `${m}-01`; const lastD = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
              const cells = []; for (let k = 0; k < wdOf(first); k += 1) cells.push(null);
              for (let k = 0; k < lastD; k += 1) cells.push(add(first, k));
              while (cells.length % 7) cells.push(null);
              return (
                <section key={m} className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm" aria-label={`First hours calendar ${m}`} data-testid="fh-cal">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-[#1F3864] px-3 py-2 text-white">
                    <h3 className="text-fs-16 font-extrabold tracking-wide">{MN[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)}</h3>
                    {H.map(([h, label]) => <span key={h} className="inline-flex items-center gap-1.5 text-fs-13 font-bold"><i className="inline-block h-3.5 w-3.5 rounded" style={{ background: HC[h].bg, border: `1px solid ${HC[h].bd}` }} />{label}</span>)}
                    {H.some(([h]) => h === 9) && <span className="inline-flex items-center gap-3 text-fs-13 font-bold" data-testid="fh-cal-key"><span className="inline-flex items-center gap-1.5"><i className="inline-block h-3.5 w-3.5 rounded" style={{ background: '#C6EFCE', border: '1px solid #7BC88F' }} />FHP ≥ target</span><span className="inline-flex items-center gap-1.5"><i className="inline-block h-3.5 w-3.5 rounded" style={{ background: '#FFC7CE', border: '1px solid #F19AA6' }} />FHP below target</span></span>}
                    <span className="inline-flex items-center gap-1.5 text-fs-13 font-bold" data-testid="fh-cal-losskey"><i className="relative inline-block h-3.5 w-3.5 rounded" style={{ background: '#fff', border: '1px solid #CBD5E1' }}><i className="absolute right-0 top-0" style={{ width: 0, height: 0, borderTop: '8px solid #DC2626', borderLeft: '8px solid transparent' }} /></i>Loss in the hour — click for the reasons</span>
                  </div>
                  <CalScroll>
                  <div className="grid" style={{ gridTemplateColumns: `repeat(7, minmax(${IDS.length > 1 ? 132 : 96}px, 1fr))` }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w, i) => <div key={w} className={`border-b border-r border-slate-300 bg-slate-100 py-1.5 text-center text-fs-13 font-extrabold uppercase tracking-wide ${i === 6 ? 'text-red-700' : 'text-slate-700'}`}>{w}</div>)}
                    {cells.map((d, i) => {
                      if (!d) return <div key={`e${i}`} className="border-b border-r border-slate-200 bg-slate-50/60" />;
                      const inR = d >= range.start && d <= range.end && d <= today;
                      const any = inR && IDS.some((l) => H.some(([h]) => val(d, l, h) > 0 || lossOf(d, l, h)));
                      const sun = wdOf(d) === 6; const isToday = d === today;
                      return (
                        <div key={d} data-testid={any ? 'fh-cal-day' : undefined} data-today={isToday ? '1' : undefined} className="relative border-b border-r border-slate-200 px-1.5 pb-1.5 pt-1" style={{ minHeight: 60, background: isToday ? '#FFFBEB' : !inR ? '#F8FAFC' : '#fff', boxShadow: isToday ? 'inset 0 0 0 2px #C9821A' : undefined }}>
                          <div className="flex items-baseline justify-between">
                            <span className={`text-fs-15 font-extrabold leading-none ${sun ? 'text-red-700' : inR ? 'text-slate-800' : 'text-slate-500'}`}>{Number(d.slice(8))}</span>
                            {isToday && <span className="rounded px-1.5 text-fs-11 font-extrabold text-white" style={{ background: "#C9821A" }}>TODAY</span>}
                          </div>
                          {inR && !any && <div className="mt-1.5 text-center text-fs-12 font-bold text-slate-400">{sun ? 'Sunday off' : 'Off'}</div>}
                          {/* 18-12-2026 (plant): the boxes named — Pre Start (before 09:00) and FHP (09–10) */}
                          {any && <div className="mt-0.5 flex items-center gap-1" data-testid="fh-cal-heads">
                            {IDS.length > 1 && <span className="w-5 shrink-0" />}
                            {H.map(([h]) => <div key={h} className="min-w-0 flex-1 text-center font-extrabold uppercase" style={{ fontSize: 11, lineHeight: 1.05, letterSpacing: '.02em', color: HC[h].fg, flexGrow: h === 9 ? 1.4 : 1 }}>{h === 9 ? 'FHP' : 'Pre Start'}</div>)}
                          </div>}
                          {any && IDS.map((l) => (
                            <div key={l} className="mt-0.5">
                              <div className="flex items-center gap-1">
                                {IDS.length > 1 && <span className="w-5 shrink-0 text-fs-12 font-extrabold" style={{ color: LINE_COLOR[l] || '#1F3864' }}>L{l}</span>}
                                {/* 18-12-2026 (plant: "FHP target achieve ho to green, na ho to red, chhota sa target bhi"): the 09–10 box against its target */}
                                {H.map(([h]) => { const q = val(d, l, h); const t = h === 9 ? TG[d]?.[l] ?? null : null;
                                  const c = t ? (q >= t ? { bg: '#C6EFCE', bd: '#7BC88F', fg: '#006100' } : { bg: '#FFC7CE', bd: '#F19AA6', fg: '#9C0006' }) : HC[h];
                                  // 01-01-2027: an hour with a loss written is a button with a red corner — it opens the reasons
                                  const ls = lossOf(d, l, h); const Box = ls ? 'button' : 'div';
                                  return <Box key={h} {...(ls ? { type: 'button', onClick: () => setLossAt({ date: d, line: l, hour: h }), 'data-loss': '1', 'aria-label': `Line ${l}, ${dmy(d)}, ${h === 9 ? '09–10' : 'before 09:00'}: ${nf(q)} qty${t ? ` of ${nf(t)}` : ''}, ${lossTip(ls)}` } : {})} data-testid={h === 9 ? 'fh-cal-fhp' : undefined} data-met={t ? String(q >= t) : undefined} className="lp-tight relative flex flex-1 items-baseline justify-center gap-1 rounded text-center font-mono font-extrabold tabular-nums" style={{ background: c.bg, border: `1px solid ${c.bd}`, color: c.fg, fontSize: h === 9 ? 15 : 13, lineHeight: '20px', flexGrow: h === 9 ? 1.4 : 1, padding: 0, cursor: ls ? 'pointer' : undefined }} title={`Line ${l} · ${H.find(([x]) => x === h)[1]}${t ? ` · target ${nf(t)}` : ''}${ls ? ` · ${lossTip(ls)}` : ''}`}>
                                    {nf(q)}{t ? <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>/{nf(t)}</span> : null}{ls && corner}</Box>; })}
                              </div>
                              
                            </div>))}
                        </div>);
                    })}
                  </div>
                  </CalScroll>
                </section>);
            });
          })()}
          <section className={card} aria-label="First hour production day by day">
            <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">First hour production</h3>
            {!dates.length ? <p className="text-fs-13 font-semibold text-slate-500">No qty in these hours in the period.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-fs-15" data-testid="fh-table">
                  <thead>
                    <tr><th className={`${th} text-left`} rowSpan={2}>Date</th>{IDS.map((l) => <th key={l} className={`${th} text-center`} colSpan={H.length + (SHOW_TOTAL && H.length > 1 ? 1 : 0) + (has9 ? 2 : 0)}>Line {l}</th>)}</tr>
                    <tr>{IDS.map((l) => (
                      <React.Fragment key={l}>
                        {H.map(([h, label]) => <React.Fragment key={h}><th className={`${th} text-center`}>{label}</th>{h === 9 && has9 && <><th className={`${th} text-right`}>Target 09–10</th><th className={`${th} text-right`}>Ach. %</th></>}</React.Fragment>)}
                        {SHOW_TOTAL && H.length > 1 && <th className={`${th} text-right`}>Total</th>}
                      </React.Fragment>))}</tr>
                  </thead>
                  <tbody>
                    {dates.map((d) => (
                      <tr key={d} data-testid="fh-row">
                        <td className={`${td} font-bold text-slate-800`}>{dmy(d)}</td>
                        {IDS.map((l) => (
                          <React.Fragment key={l}>
                            {/* 01-01-2027: the loss flag sits on the 09–10 target when the target is shown, else on the hour's qty */}
                            {H.map(([h]) => <React.Fragment key={h}><td className={`${td} text-center font-mono font-semibold tabular-nums ${val(d, l, h) ? 'text-slate-900' : 'text-slate-400'}`}>{h === 9 && has9 ? nf(val(d, l, h)) : flagged(d, l, h, nf(val(d, l, h)))}</td>{h === 9 && has9 && <><td className={`${td} text-right font-mono tabular-nums text-slate-600`} data-testid="fh-tgt">{flagged(d, l, 9, tg(d, l) == null ? '—' : nf(tg(d, l)))}</td><td className={`${td} text-right font-mono font-bold tabular-nums ${achCls(ach(val(d, l, 9), tg(d, l)))}`}>{ach(val(d, l, 9), tg(d, l)) == null ? '—' : `${ach(val(d, l, 9), tg(d, l))}%`}</td></>}</React.Fragment>)}
                            {SHOW_TOTAL && H.length > 1 && <td className={`${td} text-right font-mono font-bold tabular-nums`}>{nf(H.reduce((a, [h]) => a + val(d, l, h), 0))}</td>}
                          </React.Fragment>))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold">
                      <td className={td}>Total</td>
                      {IDS.map((l) => (
                        <React.Fragment key={l}>
                          {H.map(([h]) => <React.Fragment key={h}><td className={`${td} text-center font-mono tabular-nums`}>{nf(sumL(l, h))}</td>{h === 9 && has9 && <><td className={`${td} text-right font-mono tabular-nums`}>{nf(sumT(l))}</td><td className={`${td} text-right font-mono tabular-nums ${achCls(ach(sumQT(l), sumT(l)))}`}>{ach(sumQT(l), sumT(l)) == null ? '—' : `${ach(sumQT(l), sumT(l))}%`}</td></>}</React.Fragment>)}
                          {SHOW_TOTAL && H.length > 1 && <td className={`${td} text-right font-mono tabular-nums`}>{nf(H.reduce((a, [h]) => a + sumL(l, h), 0))}</td>}
                        </React.Fragment>))}
                    </tr>
                    <tr className="bg-slate-50 font-semibold text-slate-700">
                      <td className={td} title="Average of the days the line made qty in these hours">Average a day</td>
                      {IDS.map((l) => (
                        <React.Fragment key={l}>
                          {H.map(([h]) => <React.Fragment key={h}><td className={`${td} text-center font-mono tabular-nums`}>{days(l) ? nf(Math.round(sumL(l, h) / days(l))) : '—'}</td>{h === 9 && has9 && <><td className={`${td} text-right font-mono tabular-nums`}>{tDays(l) ? nf(Math.round(sumT(l) / tDays(l))) : '—'}</td><td className={td} /></>}</React.Fragment>)}
                          {SHOW_TOTAL && H.length > 1 && <td className={`${td} text-right font-mono tabular-nums`}>{days(l) ? nf(Math.round(H.reduce((a, [h]) => a + sumL(l, h), 0) / days(l))) : '—'}</td>}
                        </React.Fragment>))}
                    </tr>
                  </tfoot>
                </table>
              </div>)}
          </section>
        </div>
      )}
      {/* 01-01-2027: the loss reasons of the hour and how its target was worked out — the side panel of the Hourly analysis */}
      {lossAt && (() => {
        const o = lossOf(lossAt.date, lossAt.line, lossAt.hour);
        if (!o) return null;
        const tot = o.reasons.reduce((a, x) => a + x.min, 0);
        const gap = o.fullPlan > 0 ? o.qty - o.fullPlan : null;   // 02-01-2027: against the target of the full hour
        const rowKV = (k, v, cls = '') => <div className="flex items-baseline justify-between border-b border-slate-100 py-1"><span className="text-fs-13 text-slate-600">{k}</span><span className={`font-mono text-fs-14 font-bold ${cls}`}>{v}</span></div>;
        return (
          <div className="fixed inset-0" style={{ zIndex: 400 }} role="dialog" aria-label="Loss reasons of the hour" data-testid="fh-loss-panel">
            <button type="button" aria-label="Close" className="absolute inset-0 h-full w-full cursor-default" style={{ background: 'rgba(15,23,42,.2)' }} onClick={() => setLossAt(null)} />
            <aside className="absolute bottom-0 right-0 top-0 flex max-w-[92vw] flex-col overflow-y-auto bg-white shadow-2xl" style={{ borderLeft: '4px solid #DC2626', width: 380 }}>
              <div className="flex items-start gap-2 border-b border-slate-200 px-4 py-3" style={{ background: '#1F3864', color: '#fff' }}>
                <div className="min-w-0 flex-1">
                  <div className="text-fs-16 font-extrabold">Loss · Line {lossAt.line} · {lossAt.hour === 9 ? '09:00–10:00' : 'before 09:00'}</div>
                  <div className="text-fs-12 opacity-80">{dmy(lossAt.date)}</div>
                </div>
                <button type="button" onClick={() => setLossAt(null)} className="rounded px-2 text-fs-18 font-bold" aria-label="Close panel">×</button>
              </div>
              <div className="px-4 py-3">
                {o.plannedMin > 0 ? <>
                  {rowKV('Planned time', `${Math.round(o.plannedMin)} min`)}
                  {rowKV('Idle / loss time', `${Math.round(o.idleMin)} min`, o.idleMin > 0 ? 'text-red-700' : '')}
                  {o.perfMin > 0 && rowKV('Performance loss (model change)', `${Math.round(o.perfMin)} min`, 'text-amber-700')}
                  {rowKV('Run time', `${Math.round(o.runMin)} min`)}
                </> : rowKV('Loss written', `${tot} min`, 'text-red-700')}
                {o.fullPlan > 0 && rowKV('Target of the full hour', nf(o.fullPlan), 'text-[#1F3864]')}
                {rowKV('Actual qty', nf(o.qty))}
                {gap != null && rowKV(gap >= 0 ? 'Target reached' : 'Short of the target', gap >= 0 ? (gap > 0 ? `+${nf(gap)}` : '✓') : nf(-gap), gap >= 0 ? 'text-emerald-700' : 'text-red-700')}
                {o.idleQty > 0 && rowKV(`Qty lost in the idle time (${Math.round(o.idleMin)} min)`, nf(o.idleQty), 'text-red-700')}
                {o.perfQty > 0 && rowKV(`Qty lost in the model change (${Math.round(o.perfMin)} min)`, nf(o.perfQty), 'text-amber-700')}
                <div className="mt-3 text-fs-12 font-extrabold text-slate-500">Reasons (Loss entry)</div>
                {o.reasons.length ? (
                  <table className="mt-1 w-full border-collapse text-fs-13" data-testid="fh-loss-reasons">
                    <thead><tr className="bg-slate-100 text-left"><th className="px-1.5 py-1">Reason</th><th className="px-1.5 py-1">Dept.</th><th className="px-1.5 py-1 text-right">Min</th></tr></thead>
                    <tbody>{o.reasons.map((x, i) => (
                      <tr key={i} className="border-b border-slate-100 align-top">
                        <td className="px-1.5 py-1"><b>{x.reason || 'Not given'}</b>{x.model && <span className="block text-fs-11 text-slate-500">{x.model}</span>}{x.perf && <span className="block text-fs-11 text-amber-700">Performance loss (the line counts as running)</span>}</td>
                        <td className="px-1.5 py-1">{x.dept || '—'}</td>
                        <td className={`px-1.5 py-1 text-right font-mono font-bold ${x.perf ? 'text-amber-700' : 'text-red-700'}`}>{x.min}</td>
                      </tr>))}
                      <tr className="bg-slate-50"><td className="px-1.5 py-1 font-bold" colSpan={2}>Total</td><td className="px-1.5 py-1 text-right font-mono font-extrabold">{tot}</td></tr>
                    </tbody>
                  </table>
                ) : <p className="mt-1 rounded-md bg-amber-50 px-2 py-1.5 text-fs-13 font-semibold text-amber-800">No reason written for this hour yet.</p>}
                {o.note && <p className="mt-2 text-fs-12 text-slate-600">Note: {o.note}</p>}
              </div>
            </aside>
          </div>
        );
      })()}
    </div>
  );
}
