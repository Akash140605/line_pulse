import React, { useMemo, useState } from 'react';
import { ChevronLeft, Download, X as Close } from 'lucide-react';
import Popup from './Popup';
import { PunchCard } from './AttPeople';
import { costDay, otSpan, peopleOfRow, whyAll, whyOf, whyText } from '../utils/budgetWhy';
import { personSum } from '../utils/attendance';
import { lastFullDay } from '../utils/mis';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { i0, f1, wd2 as wd } from '../utils/fmt';

/**
 * 28-12-2026 (plant: "yeh loss kahan, kaise, kyun hua, kis time se — aur drill down ho details ke liye"): the difference of a department
 * (or of the whole plant) opened up — Why (the reasons, adding up to it), Where (departments), When (every day), Who (people); a day
 * shows who was there with IN, OUT and the time of the OT, a person the punch card.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const dmy = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`; const sg = (v) => (v > 0.5 ? '+' : v < -0.5 ? '−' : ''); const rs = (v) => `${sg(v)}₹ ${i0(Math.abs(v))}`; const col = (v) => (v > 0.5 ? RED : v < -0.5 ? GREEN : '#64748B');
const td = 'border-b border-slate-100 px-2 py-1 text-fs-13', num = `${td} text-right tabular-nums`;
function Tbl({ heads, children, max = 380, testid }) {
  return <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: max }}><table className="w-full border-collapse" style={{ minWidth: 720 }} data-testid={testid}><thead><tr>{heads.map(([h, r]) => <th key={h} className={`whitespace-nowrap px-2 py-1.5 text-fs-12 font-bold ${r ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0, background: NAVY, color: '#fff', zIndex: 1 }}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
const REL = { othours: 'work', people: 'work', fullday: 'work', rate: 'work', sunot: 'off', sunwage: 'off', otrate: 'all' };

export default function BudgetWhy({ rows, start = null, persons, workDays, dates, plan, month, onClose }) {
  const [key, setKey] = useState(start); const [tab, setTab] = useState('why'); const [day, setDay] = useState(null); const [who, setWho] = useState(null); const [only, setOnly] = useState('all');
  const row = key ? rows.find((r) => r.key === key) : null;
  const X = useMemo(() => (row ? whyOf(row.depts, peopleOfRow(row, persons), row.days || workDays, dates) : whyAll(rows, persons, workDays, dates)), [row, rows, persons, workDays, dates]);
  const full = useMemo(() => lastFullDay(persons, month), [persons, month]); const half = (d) => d.slice(0, 7) === month && Number(d.slice(8)) > full;
  const go = (k) => { setKey(k); setTab('why'); setDay(null); setOnly('all'); };
  const plus = X.reasons.filter((r) => r.rs > 0.5), minus = X.reasons.filter((r) => r.rs < -0.5); const max = Math.max(1, ...X.reasons.map((r) => Math.abs(r.rs)));
  const woD = X.days.filter((d) => d.wo > 0);
  const off = X.days.filter((d) => !d.work && d.act > 0), offRs = off.reduce((a, d) => a + d.act, 0), offBud = off.reduce((a, d) => a + d.bud, 0), last = X.days.filter((d) => half(d.date) && d.act > 0);
  const days = X.days.filter((d) => only === 'all' || (only === 'off' ? !d.work : only === 'work' ? d.work : d.v > 0.5)); const maxD = Math.max(1, ...X.days.map((d) => Math.abs(d.v)));
  const list = useMemo(() => (day ? X.people.map((x) => ({ ...x, v: x.p.x?.[day], c: costDay(x.p, day) })).filter((x) => x.v && (x.c.p || x.c.ot || x.c.w || x.c.o)).sort((a, b) => b.c.ot - a.c.ot || b.c.w - a.c.w) : []), [day, X]);
  const dd = day && X.days.find((d) => d.date === day); const W = useMemo(() => row?.workSet || new Set(workDays), [row, workDays]);
  const excel = () => {
    const H = (a) => a.map((v) => ({ v, s: 'hprHead' })), C = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: Math.round(v), s: 'int' }), D = (v) => ({ v: Math.round(v * 10) / 10, s: 'dec1' }); const w = (a) => a.map((width) => ({ width }));
    downloadXlsx(buildXlsx([
      { name: 'Why', freezeRow: 1, cols: w([44, 16, 90]), rows: [H(['Reason', 'Over / under ₹', 'How']), ...X.reasons.map((r) => [C(r.name), N(r.rs), C(whyText(r.k, X.q))]), [C('Total'), N(X.v), C(`Actual ${i0(X.act)} against the budget ${i0(X.bud)}`)]] },
      { name: 'Day by day', freezeRow: 1, cols: w([12, 8, 10, 10, 10, 13, 13, 13, 13, 15]), rows: [H(['Date', 'Day', 'Present', 'OT people', 'OT h', 'Wages ₹', 'OT ₹', 'Budget ₹', 'Over / under ₹', 'Added up ₹']), ...X.days.map((d) => [C(dmy(d.date)), C(`${wd(d.date)}${d.work ? '' : ' off'}`), D(d.p), N(d.otP), D(d.ot), N(d.w), N(d.o), N(d.bud), N(d.v), N(d.cum)])] },
      { name: 'People', freezeRow: 1, cols: w([12, 28, 30, 16, 10, 10, 12, 13, 13, 13]), rows: [H(['Paycode', 'Name', 'Department', 'Cadre', 'Days', 'OT h', 'Sunday OT h', 'Wages ₹', 'OT ₹', 'Total ₹']), ...X.people.map((x) => [C(x.p.c), C(x.p.n), C(x.p.dn), C(x.p.k), D(x.days), D(x.ot), D(x.sunOt), N(x.w), N(x.o), N(x.rs)])] },
      { name: 'OT punches', freezeRow: 1, cols: w([12, 8, 12, 28, 30, 9, 9, 9, 10, 9, 18, 12]), rows: [H(['Date', 'Day', 'Paycode', 'Name', 'Department', 'Shift', 'IN', 'OUT', 'Status', 'OT h', 'OT time (about)', 'OT ₹']), ...X.days.flatMap((d) => X.people.map((x) => [x, x.p.x?.[d.date]]).filter(([, v]) => Number(v?.[5]) > 0).map(([x, v]) => [C(dmy(d.date)), C(wd(d.date)), C(x.p.c), C(x.p.n), C(x.p.dn), C(v[0]), C(v[1]), C(v[2]), C(v[4]), D(Number(v[5])), C(otSpan(v)), N(costDay(x.p, d.date).o)]))] },
    ]), `Why_${(row?.name || 'All departments').replace(/[^\w-]+/g, '_')}_${month}.xlsx`);
  };
  const Tab = ({ k, children }) => <button type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setDay(null); }} data-testid={`why-tab-${k}`} className="h-9 rounded-md border px-3 text-fs-13 font-bold" style={tab === k ? { background: NAVY, borderColor: NAVY, color: '#fff' } : { borderColor: '#CBD5E1', background: '#fff', color: '#334155' }}>{children}</button>;
  return (<>
    <Popup onClose={who ? undefined : onClose} label="Why over or under the budget" width={1080}><div className="flex flex-col gap-2.5" data-testid="bd-why">
      <div className="flex flex-wrap items-start gap-2">
        {row && start !== key && <button type="button" onClick={() => go(start)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2 text-fs-13 font-bold"><ChevronLeft size={14} /> All</button>}
        <div className="min-w-0 flex-1"><b className="text-fs-18" style={{ color: NAVY }}>{row?.name || 'All departments'}</b> <b className="ml-1 whitespace-nowrap text-fs-18 tabular-nums" style={{ color: col(X.v) }} data-testid="why-total">{rs(X.v)} {X.v > 0 ? 'over' : 'under'}</b><div className="text-fs-13 text-slate-600">{dmy(dates[0])} to {dmy(dates[dates.length - 1])} · actual ₹ {i0(X.act)} of budget ₹ {i0(X.bud)}</div></div>
        <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: GREEN }}><Download size={14} aria-hidden /> Excel</button><button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-700"><Close size={20} /></button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist"><Tab k="why">Why</Tab>{!row && <Tab k="where">Where (departments)</Tab>}<Tab k="when">When (day by day)</Tab><Tab k="who">Who (people)</Tab></div>

      {tab === 'why' && <>
        <div className="rounded-lg border px-3 py-2 text-fs-14" style={{ borderColor: X.v > 0 ? '#FCA5A5' : '#86EFAC', background: X.v > 0 ? '#FEF2F2' : '#F0FDF4' }} data-testid="why-say">
          {plus.length > 0 && <div><b style={{ color: RED }}>Costs more:</b> {plus.slice(0, 3).map((r) => `${r.name} ${rs(r.rs)}`).join(' · ')}</div>}{minus.length > 0 && <div><b style={{ color: GREEN }}>Saved:</b> {minus.slice(0, 3).map((r) => `${r.name} ${rs(r.rs)}`).join(' · ')}</div>}
          {off.length > 0 && <div className="mt-0.5 text-fs-13 text-slate-700"><b>{off.length} Sunday / holiday worked</b> ({off.map((d) => d.date.slice(8)).join(', ')}): ₹ {i0(offRs)} in all — {offBud > 0 ? <>the budget has ₹ {i0(offBud)} for these days, of the departments that run all 7 days.</> : 'the budget has nothing for these days.'}</div>}
          {row?.rot && <div className="mt-0.5 text-fs-13 text-slate-700"><b>Runs all 7 days:</b> its weekly off goes round, so its budget counts {row.days.length} days, Sundays too.</div>}
          {last.length > 0 && <div className="mt-0.5 text-fs-13" style={{ color: AMBER }}><b>{last.map((d) => dmy(d.date)).join(', ')}: the sheet is not complete</b> (OUT punches missing) — its {rs(last.reduce((a, d) => a + d.v, 0))} is not final.</div>}
        </div>
        <Tbl testid="why-reasons" heads={[['Reason'], ['Over / under', 1], [''], ['How']]}>{X.reasons.map((r) => (
          <tr key={r.k} className="cursor-pointer hover:bg-sky-50" title="The days of this reason" onClick={() => { setTab('when'); setOnly(REL[r.k]); }}><td className={`${td} font-bold`}>{r.name}</td><td className={`${num} whitespace-nowrap font-extrabold`} style={{ color: col(r.rs) }}>{rs(r.rs)}</td><td className={td} style={{ width: 120 }}><span aria-hidden style={{ display: 'block', height: 9, borderRadius: 4, width: `${Math.max(2, (Math.abs(r.rs) / max) * 100)}%`, background: r.rs > 0 ? RED : GREEN }} /></td><td className={`${td} text-slate-700`}>{whyText(r.k, X.q)}</td></tr>))}
          <tr style={{ background: '#E8EEF7' }}><td className={`${td} font-extrabold`}>Total</td><td className={`${num} whitespace-nowrap font-extrabold`} style={{ color: col(X.v) }}>{rs(X.v)}</td><td className={td} colSpan={2}>The reasons add up to the difference exactly. Click a reason for its days.</td></tr></Tbl>
      </>}

      {tab === 'where' && !row && <Tbl testid="why-where" max={460} heads={[['Department'], ['Budget ₹', 1], ['Actual ₹', 1], ['Over / under', 1], ['Main reason']]}>{X.where.map(({ row: r, w }) => { const m = w.reasons.find((x) => (w.v > 0 ? x.rs > 0 : x.rs < 0)); return <tr key={r.key} className="cursor-pointer hover:bg-sky-50" onClick={() => go(r.key)}><td className={`${td} font-bold`}>{r.name}</td><td className={num}>{i0(w.bud)}</td><td className={num}>{i0(w.act)}</td><td className={`${num} font-extrabold`} style={{ color: col(w.v) }}>{rs(w.v)}</td><td className={td}>{m ? `${m.name} ${rs(m.rs)}` : '—'}</td></tr>; })}</Tbl>}

      {tab === 'when' && !day && <>
        <div className="flex flex-wrap gap-1.5">{[['all', 'All days'], ['over', 'Only over'], ['off', 'Sundays / holidays'], ['work', 'Working days']].map(([k, l]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className="h-8 rounded-md border px-2.5 text-fs-13 font-bold" style={only === k ? { background: '#334155', color: '#fff', borderColor: '#334155' } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{l}</button>)}<span className="ml-auto self-center text-fs-13 text-slate-600">{days.length} days: <b style={{ color: col(days.reduce((a, d) => a + d.v, 0)) }}>{rs(days.reduce((a, d) => a + d.v, 0))}</b> · click a day for its people</span></div>
        {only !== 'work' && woD.length > 0 && <div className="rounded-lg border px-3 py-2 text-fs-13" style={{ borderColor: '#BFDBFE', background: '#EFF6FF', color: '#1E3A5F' }} data-testid="why-wo"><b>Sunday off is not in these ₹.</b> {woD.map((d) => `${d.date.slice(8)}: ${i0(d.wo)} people`).join(' · ')} on weekly off — a day's pay of them would be <b>₹ {i0(woD.reduce((a, d) => a + d.woRs, 0))}</b>. HR's MIS takes a Sunday off out of TTL Days and the budget has only the days a department works, so it is on neither side. The ₹ below is only of the people who came: the day + all their hours as OT × 2.</div>}
        <Tbl testid="why-days" max={440} heads={[['Date'], ['Came', 1], ['OT people', 1], ['OT h', 1], ['Wages ₹', 1], ['OT ₹', 1], ['Budget ₹', 1], ['Over / under', 1], [''], ['Added up', 1]]}>{days.map((d) => (
          <tr key={d.date} className="cursor-pointer hover:bg-sky-50" style={{ background: d.work ? undefined : '#FEF3C7' }} onClick={() => setDay(d.date)}><td className={`${td} whitespace-nowrap font-bold`}>{dmy(d.date)} <span className="font-normal text-slate-500">{wd(d.date)}{d.work ? '' : ' · off'}{half(d.date) ? ' · not complete' : ''}</span></td><td className={num}>{f1(d.work ? d.p : d.paid)}</td><td className={num}>{d.otP || '—'}</td><td className={num}>{d.ot ? f1(d.ot) : '—'}</td><td className={num}>{i0(d.w)}</td><td className={num}>{i0(d.o)}</td><td className={`${num} text-slate-500`}>{i0(d.bud)}</td><td className={`${num} whitespace-nowrap font-extrabold`} style={{ color: col(d.v) }}>{rs(d.v)}</td><td className={td} style={{ width: 90 }}><span aria-hidden style={{ display: 'block', height: 8, borderRadius: 4, width: `${(Math.abs(d.v) / maxD) * 100}%`, background: d.v > 0 ? RED : GREEN }} /></td><td className={`${num} whitespace-nowrap`} style={{ color: col(d.cum) }}>{rs(d.cum)}</td></tr>))}</Tbl></>}

      {tab === 'when' && dd && <>
        <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setDay(null)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2 text-fs-13 font-bold"><ChevronLeft size={14} /> Days</button><b className="text-fs-15" style={{ color: NAVY }}>{dmy(day)} {wd(day)}{dd.work ? '' : ' · weekly off / holiday'}</b><span className="text-fs-13 text-slate-600">{f1(dd.work ? dd.p : dd.paid)} came · {dd.otP} on OT, {f1(dd.ot)} h · <b style={{ color: col(dd.v) }}>{rs(dd.v)}</b></span></div>
        <Tbl testid="why-day" max={440} heads={[['Name'], ...(row ? [] : [['Department']]), ['Cadre'], ['Shift'], ['IN'], ['OUT'], ['Status'], ['OT h', 1], ['OT time (about)'], ['Wages ₹', 1], ['OT ₹', 1]]}>{list.slice(0, 600).map((x) => (
          <tr key={`${x.p.c}|${x.p.d}`} className="cursor-pointer hover:bg-sky-50" onClick={() => setWho(x.p)}><td className={`${td} font-bold`}>{x.p.n} <span className="font-normal text-slate-500">{x.p.c}</span></td>{!row && <td className={td}>{x.p.dn}</td>}<td className={td}>{x.p.k}</td><td className={td}>{x.v[0] || '—'}</td><td className={`${td} font-mono`}>{x.v[1] || '—'}</td><td className={`${td} font-mono`}>{x.v[2] || '—'}</td><td className={td}>{x.v[4]}</td><td className={`${num} font-bold`}>{x.c.ot ? f1(x.c.ot) : '—'}</td><td className={`${td} whitespace-nowrap font-mono`}>{otSpan(x.v) || '—'}</td><td className={num}>{i0(x.c.w)}</td><td className={`${num} font-bold`}>{i0(x.c.o)}</td></tr>))}</Tbl></>}

      {tab === 'who' && <Tbl testid="why-people" max={470} heads={[['Name'], ...(row ? [] : [['Department']]), ['Cadre'], ['Days', 1], ['OT h', 1], ['of it Sunday', 1], ['Wages ₹', 1], ['OT ₹', 1], ['Total ₹', 1]]}>{X.people.slice(0, 600).map((x) => (
        <tr key={`${x.p.c}|${x.p.d}`} className="cursor-pointer hover:bg-sky-50" onClick={() => setWho(x.p)}><td className={`${td} font-bold`}>{x.p.n} <span className="font-normal text-slate-500">{x.p.c}</span></td>{!row && <td className={td}>{x.p.dn}</td>}<td className={td}>{x.p.k}</td><td className={num}>{f1(x.days)}</td><td className={`${num} font-bold`}>{f1(x.ot)}</td><td className={num}>{x.sunOt ? f1(x.sunOt) : '—'}</td><td className={num}>{i0(x.w)}</td><td className={`${num} font-bold`}>{i0(x.o)}</td><td className={num}>{i0(x.rs)}</td></tr>))}</Tbl>}
    </div></Popup>
    {who && <PunchCard p={who} S={personSum(who, plan, row?.days || workDays)} dates={dates} workSet={W} onClose={() => setWho(null)} />}
  </>);
}
