import React, { useMemo, useRef } from 'react';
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

export default function FirstHourPage() {
  const today = serverToday();
  const role = useAuth()?.role;
  const ALL = LINE_IDS;
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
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
  const dates = F ? Object.keys(F).filter((d) => d >= range.start && d <= range.end).sort((a, b) => (a < b ? 1 : -1)) : [];
  const H = HOURS.filter(([h]) => shownH.includes(h));
  const val = (d, l, h) => F?.[d]?.[l]?.[h] ?? 0;
  const sumL = (l, h) => dates.reduce((a, d) => a + val(d, l, h), 0);
  const days = (l) => dates.filter((d) => H.some(([h]) => val(d, l, h) > 0)).length;
  const latest = dates[0] || null;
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
          {dates.length > 0 && (
            <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }} aria-label="First hours in the period" data-testid="fh-sum">
              {IDS.map((l) => (
                <div key={l} className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderTop: `4px solid ${LINE_COLOR[l] || '#1F3864'}` }}>
                  <div className="flex items-baseline justify-between"><span className="text-fs-16 font-extrabold text-dixon-navy">Line {l}</span><span className="text-fs-12 font-semibold text-slate-500">{days(l)} {days(l) === 1 ? 'day' : 'days'}</span></div>
                  <div className="mt-1 grid gap-2" style={{ gridTemplateColumns: `repeat(${H.length}, minmax(0, 1fr))` }}>
                    {H.map(([h, label]) => { const v = dates.map((d) => val(d, l, h)).filter((x) => x > 0); return (
                      <div key={h} className="rounded-lg bg-slate-50 px-2 py-1.5 text-center">
                        <div className="text-fs-12 font-bold text-slate-500">{label}</div>
                        <div className="font-mono font-extrabold tabular-nums text-slate-900" style={{ fontSize: 30, lineHeight: 1.15 }}>{days(l) ? nf(Math.round(sumL(l, h) / days(l))) : '—'}</div>
                        <div className="text-fs-11 font-semibold text-slate-500">average a day</div>
                        <div className="mt-1 flex justify-center gap-3 text-fs-12 font-semibold text-slate-600">
                          <span>Best <b className="font-mono text-emerald-700">{v.length ? nf(Math.max(...v)) : '—'}</b></span>
                          <span>Lowest <b className="font-mono text-red-700">{v.length ? nf(Math.min(...v)) : '—'}</b></span>
                          <span>Total <b className="font-mono text-slate-800">{nf(sumL(l, h))}</b></span>
                        </div>
                      </div>); })}
                  </div>
                </div>
              ))}
            </section>
          )}
          {/* 17-12-2026 (plant: "isko calendar ke form mein do"): the period as a calendar — each day, each line: 09–10 and the extra before 09 */}
          {dates.length > 0 && (() => {
            const wdOf = (d) => (new Date(`${d}T00:00:00`).getDay() + 6) % 7;
            const add = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
            const first = add(range.start, -wdOf(range.start));
            const cells = []; for (let d = first; d <= range.end || cells.length % 7; d = add(d, 1)) cells.push(d);
            const avg9 = Object.fromEntries(IDS.map((l) => [l, days(l) ? sumL(l, 9) / days(l) : 0]));
            return (
              <section className={card} aria-label="First hours calendar" data-testid="fh-cal">
                <div className="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <h3 className="text-fs-15 font-extrabold text-dixon-navy">Calendar</h3>
                  {IDS.map((l) => <span key={l} className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-700"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LINE_COLOR[l] || '#1F3864' }} />Line {l}</span>)}
                  <span className="text-fs-12 text-slate-500">big = 09:00 – 10:00 · small = before 09:00 · green above the line's average, red below</span>
                </div>
                <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <div key={w} className="bg-[#DDEBF7] py-1 text-center text-fs-12 font-bold text-[#1F3864]">{w}</div>)}
                  {cells.map((d) => {
                    const inR = d >= range.start && d <= range.end;
                    const any = inR && IDS.some((l) => H.some(([h]) => val(d, l, h) > 0));
                    return (
                      <div key={d} data-testid={any ? 'fh-cal-day' : undefined} style={{ minHeight: 68 }} className={`rounded border px-1.5 py-1 ${!inR ? 'border-transparent bg-transparent' : any ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50'}`}>
                        {inR && <div className="text-fs-12 font-bold text-slate-500">{d.slice(8)}</div>}
                        {any && IDS.map((l) => { const q9 = val(d, l, 9); const q8 = val(d, l, 8); const c = !q9 ? 'text-slate-400' : q9 >= avg9[l] ? 'text-emerald-700' : 'text-red-700'; return (
                          <div key={l} className="flex items-baseline gap-1 leading-tight">
                            <i className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: LINE_COLOR[l] || '#1F3864' }} />
                            <span className="text-fs-11 font-bold text-slate-500">L{l}</span>
                            {H.some(([h]) => h === 9) && <b className={`font-mono text-fs-15 tabular-nums ${c}`}>{nf(q9)}</b>}
                            {H.some(([h]) => h === 8) && <span className="font-mono text-fs-11 text-slate-500">+{nf(q8)}</span>}
                          </div>); })}
                      </div>);
                  })}
                </div>
              </section>);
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
