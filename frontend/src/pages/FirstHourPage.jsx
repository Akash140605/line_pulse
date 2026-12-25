import React, { useEffect, useMemo, useRef } from 'react';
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
import { HOURS, firstHours, firstHoursShown, hourTargetOf } from '../utils/firstHour';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { SHIFT_PLANT, shiftOfDay } from '../utils/shift';
import { serverNow } from '../utils/serverTime';

/**
 * 02-12-2026 (plant: "a page with only the first hour production — 08 to 09 and 09 to 10, line by line"): the pieces of each
 * line in the hour 08:00–09:00 and 09:00–10:00, day by day for the period. The admin sees both hours; the other logins see
 * the hours the admin switched on (Setup → Access & entry → First hour page).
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
  // 02-12-2026: the target of 09:00–10:00, line by line and day by day (as Live lines)
  const settings = useAllLineSettings(ALL);
  const TG = useMemo(() => {
    if (!D.al || !F) return {};
    const now = serverNow(); const nowMin = now.getHours() * 60 + now.getMinutes();
    const out = {};
    for (const d of Object.keys(F)) for (const l of ALL) {
      const line = D.al.lines.find((x) => String(x.line) === String(l));
      const t = hourTargetOf(line, d, 9, { shift: shiftOfDay(D.ent.setup, d, String(l), settings[l]?.shift) || SHIFT_PLANT,   /* 16-12-2026: the Morning entry's shift */ targets: settings[l]?.targets, nowMin: d === today ? nowMin : null });
      if (t) (out[d] = out[d] || {})[l] = t;
    }
    return out;
  }, [D.al, F, settings, today, D.ent.setup]); // eslint-disable-line react-hooks/exhaustive-deps
  // 02-12-2026 (plant: "take the target out of this" — on a management login): the 09–10 target only for the admin, unless
  // the admin shows it to the others too (Setup → Access & entry → First hour page: the 09–10 target)
  const showTgt = role === 'admin' || savedUi().live.firstHTgt === true;
  const tg = (d, l) => (showTgt ? TG[d]?.[l] ?? null : null);
  const ach = (q, t) => (t ? Math.round((q / t) * 100) : null);
  const achCls = (a) => (a == null ? 'text-slate-400' : a >= 100 ? 'text-emerald-700' : a >= 85 ? 'text-amber-700' : 'text-red-700');
  const bodyRef = useRef(null);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const dates = F ? Object.keys(F).filter((d) => d >= range.start && d <= range.end).sort() : [];   // 17-12-2026 (plant: "starting date ke according, upar start date"): oldest day first
  const H = HOURS.filter(([h]) => shownH.includes(h));
  const val = (d, l, h) => F?.[d]?.[l]?.[h] ?? 0;
  const sumL = (l, h) => dates.reduce((a, d) => a + val(d, l, h), 0);
  const days = (l) => dates.filter((d) => H.some(([h]) => val(d, l, h) > 0)).length;
  const latest = dates[dates.length - 1] || null;
  const has9 = showTgt && H.some(([h]) => h === 9);
  const sumT = (l) => dates.reduce((a, d) => a + (tg(d, l) || 0), 0);
  const sumQT = (l) => dates.reduce((a, d) => a + (tg(d, l) ? val(d, l, 9) : 0), 0);   // pieces of the days with a target
  const tDays = (l) => dates.filter((d) => tg(d, l)).length;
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
                  </div>
                  <CalScroll>
                  <div className="grid" style={{ gridTemplateColumns: `repeat(7, minmax(${IDS.length > 1 ? 132 : 96}px, 1fr))` }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w, i) => <div key={w} className={`border-b border-r border-slate-300 bg-slate-100 py-1.5 text-center text-fs-13 font-extrabold uppercase tracking-wide ${i === 6 ? 'text-red-700' : 'text-slate-700'}`}>{w}</div>)}
                    {cells.map((d, i) => {
                      if (!d) return <div key={`e${i}`} className="border-b border-r border-slate-200 bg-slate-50/60" />;
                      const inR = d >= range.start && d <= range.end && d <= today;
                      const any = inR && IDS.some((l) => H.some(([h]) => val(d, l, h) > 0));
                      const sun = wdOf(d) === 6; const isToday = d === today;
                      return (
                        <div key={d} data-testid={any ? 'fh-cal-day' : undefined} data-today={isToday ? '1' : undefined} className="relative border-b border-r border-slate-200 px-1.5 pb-1.5 pt-1" style={{ minHeight: 60, background: isToday ? '#FFFBEB' : !inR ? '#F8FAFC' : '#fff', boxShadow: isToday ? 'inset 0 0 0 2px #C9821A' : undefined }}>
                          <div className="flex items-baseline justify-between">
                            <span className={`text-fs-15 font-extrabold leading-none ${sun ? 'text-red-700' : inR ? 'text-slate-800' : 'text-slate-300'}`}>{Number(d.slice(8))}</span>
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
                                  return <div key={h} data-testid={h === 9 ? 'fh-cal-fhp' : undefined} data-met={t ? String(q >= t) : undefined} className="flex flex-1 items-baseline justify-center gap-1 rounded text-center font-mono font-extrabold tabular-nums" style={{ background: c.bg, border: `1px solid ${c.bd}`, color: c.fg, fontSize: h === 9 ? 15 : 13, lineHeight: '20px', flexGrow: h === 9 ? 1.4 : 1 }} title={`Line ${l} · ${H.find(([x]) => x === h)[1]}${t ? ` · target ${nf(t)}` : ''}`}>
                                    {nf(q)}{t ? <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>/{nf(t)}</span> : null}</div>; })}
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
                            {H.map(([h]) => <React.Fragment key={h}><td className={`${td} text-center font-mono font-semibold tabular-nums ${val(d, l, h) ? 'text-slate-900' : 'text-slate-400'}`}>{nf(val(d, l, h))}</td>{h === 9 && has9 && <><td className={`${td} text-right font-mono tabular-nums text-slate-600`} data-testid="fh-tgt">{tg(d, l) == null ? '—' : nf(tg(d, l))}</td><td className={`${td} text-right font-mono font-bold tabular-nums ${achCls(ach(val(d, l, 9), tg(d, l)))}`}>{ach(val(d, l, 9), tg(d, l)) == null ? '—' : `${ach(val(d, l, 9), tg(d, l))}%`}</td></>}</React.Fragment>)}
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
    </div>
  );
}
