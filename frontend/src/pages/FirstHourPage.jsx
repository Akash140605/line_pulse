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
          {/* 17-12-2026 (plant: "OLE calendar ki type se, concise, ek hi screen par"): a compact month calendar — the day's 09–10 qty big
              (coloured against its target, else the period's average), each line under it, a week column and the month at a glance */}
          {dates.length > 0 && (() => {
            const wdOf = (d) => (new Date(`${d}T00:00:00`).getDay() + 6) % 7;
            const add = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
            const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            const has8 = H.some(([h]) => h === 8); const main = H.some(([h]) => h === 9) ? 9 : 8;
            const q = (d, h) => IDS.reduce((a, l) => a + val(d, l, h), 0);
            const prod = dates.filter((d) => q(d, main) > 0);
            const avg = prod.length ? prod.reduce((a, d) => a + q(d, main), 0) / prod.length : 0;
            const tgtOf = (d) => (main === 9 ? IDS.reduce((a, l) => a + (tg(d, l) || 0), 0) : 0);
            const pctOf = (d) => { const t = tgtOf(d); return t ? q(d, main) / t : avg ? q(d, main) / avg : null; };
            const byT = prod.some((d) => tgtOf(d) > 0);
            const band = (p) => (p == null ? null : byT ? (p >= 1 ? 'g' : p >= 0.85 ? 'a' : 'r') : (p >= 1 ? 'g' : p >= 0.9 ? 'a' : 'r'));
            const BC = { g: ['#E8F7EE', '#1E9E4A', '#0F6B33'], a: ['#FFF6E0', '#E0A100', '#8A5A00'], r: ['#FDECEC', '#D92D20', '#B42318'] };
            const best = prod.length ? prod.reduce((x, d) => (q(d, main) > q(x, main) ? d : x)) : null;
            const worst = prod.length ? prod.reduce((x, d) => (q(d, main) < q(x, main) ? d : x)) : null;
            const m = range.end.slice(0, 7); const first = `${m}-01`;
            const lastD = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
            const cells = []; for (let k = 0; k < wdOf(first); k += 1) cells.push(null);
            for (let k = 0; k < lastD; k += 1) cells.push(add(first, k));
            while (cells.length % 7) cells.push(null);
            const weeks = []; for (let k = 0; k < cells.length; k += 7) weeks.push(cells.slice(k, k + 7));
            const okDays = prod.filter((d) => band(pctOf(d)) === 'g').length;
            const tot = (h) => prod.reduce((a, d) => a + q(d, h), 0);
            const cellH = 78;
            return (
              <div className="grid gap-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) 280px' }} data-testid="fh-cal">
                <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="First hours calendar">
                  <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-1.5">
                    <h3 className="border-l-4 border-[#1F3864] pl-2 text-fs-16 font-extrabold text-dixon-navy">{MN[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)} <span className="text-fs-13 font-semibold text-slate-500">· {H.find(([h]) => h === main)[1]}{has8 && main === 9 ? ' (+ before 09:00)' : ''}</span></h3>
                    <span className="ml-auto flex gap-1 text-fs-12 font-bold">
                      {[['g', byT ? '≥ target' : '≥ average'], ['a', byT ? '85–100 %' : '90–100 %'], ['r', byT ? '< 85 %' : '< 90 %']].map(([k, t]) => <span key={k} className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: BC[k][1] }} />{t}</span>)}
                    </span>
                  </div>
                  <div className="grid gap-1 p-1.5" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr)) 92px' }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Week'].map((w, i) => <div key={w} className={`text-center text-fs-12 font-extrabold uppercase tracking-wide ${i === 6 ? 'text-red-700' : 'text-slate-600'}`}>{w}</div>)}
                    {weeks.map((wk, wi) => {
                      const wd = wk.filter((d) => d && prod.includes(d));
                      const wq = wd.reduce((a, d) => a + q(d, main), 0);
                      return (
                        <React.Fragment key={wi}>
                          {wk.map((d, i) => {
                            if (!d) return <div key={`e${wi}${i}`} />;
                            const on = prod.includes(d); const future = d > today || d < range.start || d > range.end;
                            const bd = on ? band(pctOf(d)) : null; const c = bd ? BC[bd] : null; const sun = wdOf(d) === 6;
                            return (
                              <div key={d} data-testid={on ? 'fh-cal-day' : undefined} className="flex flex-col rounded-md border px-1.5 py-1" style={{ height: cellH, background: c ? c[0] : future ? '#F8FAFC' : '#fff', borderColor: c ? `${c[1]}55` : '#E2E8F0', borderTop: c ? `3px solid ${c[1]}` : undefined }}>
                                <div className="flex items-baseline justify-between leading-none">
                                  {d === today ? <span className="rounded-full px-1.5 text-fs-12 font-extrabold text-white" style={{ background: '#1F3864' }}>{Number(d.slice(8))}</span>
                                    : <span className={`text-fs-13 font-extrabold ${future ? 'text-slate-300' : sun ? 'text-red-700' : 'text-slate-800'}`}>{Number(d.slice(8))}</span>}
                                  {on && has8 && main === 9 && <span className="font-mono text-fs-11 font-bold" style={{ color: '#8A5A00' }} title="Before 09:00 (extra)">+{nf(q(d, 8))}</span>}
                                </div>
                                {on ? <>
                                  <div className="text-center font-mono font-extrabold tabular-nums leading-tight" style={{ fontSize: 22, color: c ? c[2] : '#0F172A' }}>{nf(q(d, main))}</div>
                                  {IDS.length > 1 && <div className="mt-auto grid gap-0.5" style={{ gridTemplateColumns: `repeat(${IDS.length}, minmax(0, 1fr))` }}>
                                    {IDS.map((l) => <div key={l} className="rounded border border-slate-200 bg-white text-center leading-none" style={{ padding: '1px 0' }}><div className="text-fs-11 font-bold" style={{ color: LINE_COLOR[l] || '#1F3864' }}>L{l}</div><div className="font-mono text-fs-12 font-extrabold text-slate-800">{nf(val(d, l, main))}</div></div>)}
                                  </div>}
                                </> : !future && <div className="m-auto text-fs-12 font-bold text-slate-400">{sun ? 'Sunday' : 'Off'}</div>}
                              </div>);
                          })}
                          <div className="flex flex-col items-center justify-center rounded-md border border-slate-200 bg-white" style={{ height: cellH, borderBottom: wd.length ? '3px solid #1E9E4A' : undefined }}>
                            <div className="text-fs-12 font-extrabold text-slate-600">W{wi + 1}</div>
                            {wd.length ? <><div className="font-mono text-fs-16 font-extrabold" style={{ color: '#0F6B33' }}>{nf(Math.round(wq / wd.length))}</div><div className="text-fs-11 font-semibold text-slate-500">avg · {nf(wq)} qty</div></> : <div className="text-slate-400">—</div>}
                          </div>
                        </React.Fragment>);
                    })}
                  </div>
                </section>
                <aside className="flex min-w-0 flex-col gap-2" aria-label="Month at a glance">
                  <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
                    <h3 className="border-b border-slate-200 px-3 py-1.5 text-fs-14 font-extrabold uppercase text-dixon-navy">Month at a glance</h3>
                    <div className="grid grid-cols-2">
                      {[['Avg a day', avg ? nf(Math.round(avg)) : '—', H.find(([h]) => h === main)[1], '#1F3864'],
                        ['Total', nf(tot(main)), `${prod.length} ${prod.length === 1 ? 'day' : 'days'}`, '#1F3864'],
                        ...(has8 && main === 9 ? [['Before 09:00', nf(tot(8)), `avg ${prod.length ? nf(Math.round(tot(8) / prod.length)) : '—'} a day`, '#8A5A00']] : []),
                        ['On / above', `${okDays} of ${prod.length}`, byT ? 'days at target' : 'days at average', '#0F6B33'],
                        ['Best day', best ? nf(q(best, main)) : '—', best ? dmy(best) : '', '#0F6B33'],
                        ['Lowest day', worst ? nf(q(worst, main)) : '—', worst ? dmy(worst) : '', '#B42318']].map(([k, v, sub, col]) => (
                        <div key={k} className="border-b border-r border-slate-100 px-3 py-1.5">
                          <div className="text-fs-11 font-extrabold uppercase tracking-wide text-slate-500">{k}</div>
                          <div className="font-mono text-fs-18 font-extrabold" style={{ color: col }}>{v}</div>
                          <div className="text-fs-11 text-slate-500">{sub}</div>
                        </div>))}
                    </div>
                  </section>
                  {IDS.length > 1 && <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
                    <h3 className="border-b border-slate-200 px-3 py-1.5 text-fs-14 font-extrabold uppercase text-dixon-navy">Lines</h3>
                    {IDS.map((l) => (
                      <div key={l} className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 last:border-b-0">
                        <span className="text-fs-14 font-extrabold" style={{ color: LINE_COLOR[l] || '#1F3864' }}>Line {l}</span>
                        <span className="text-right"><b className="font-mono text-fs-16 text-slate-900">{days(l) ? nf(Math.round(sumL(l, main) / days(l))) : '—'}</b><span className="text-fs-11 text-slate-500"> avg</span>{has8 && main === 9 && <div className="text-fs-11 font-semibold" style={{ color: '#8A5A00' }}>+{days(l) ? nf(Math.round(sumL(l, 8) / days(l))) : '—'} before 09</div>}</span>
                      </div>))}
                  </section>}
                </aside>
              </div>);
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
