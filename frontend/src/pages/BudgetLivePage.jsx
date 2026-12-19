import React, { useEffect, useMemo, useState } from 'react';
import { Download, IndianRupee, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { BUDGET_SEED, monthLabel, rupee, lakh } from '../utils/budget';
import { budgetVsActual, entryCost } from '../utils/budgetActual';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import BudgetAttendance from '../components/BudgetAttendance';

/**
 * Budget vs actual (16-12-2026, plant: "budget ka main tab, sub tab — isko live krna hai"): the month's budget of every
 * department against the manpower its supervisor wrote day by day (Manpower entry) — people, man-hours, OT hours, ₹ —
 * the budget of the days written beside it, and which departments have not written today. Refreshes every minute.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border border-slate-300 px-1.5 py-1.5 text-left text-fs-12 font-bold whitespace-nowrap';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-13';
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const f1 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}` : '');
const endOf = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`; };

function Tile({ label, value, sub, color = '#1F3864' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderTop: `3px solid ${color}` }}>
      <div className="text-fs-11 font-bold uppercase text-slate-500" style={{ textTransform: 'none' }}>{label}</div>
      <div className="text-fs-18 font-extrabold tabular-nums">{value}</div>
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

export default function BudgetLivePage() {
  const today = serverToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [doc, setDoc] = useState(null);
  const [entries, setEntries] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  // 19-12-2026: the actual from the attendance sheet (uploaded) or from the supervisors' day entries
  const [src, setSrc] = useState(() => { try { return localStorage.getItem('bdSrc') || 'att'; } catch { return 'att'; } });
  const pickSrc = (v) => { setSrc(v); try { localStorage.setItem('bdSrc', v); } catch { /* private mode */ } };
  const from = `${month}-01`, to = [endOf(month), today].sort()[0];
  const load = () => {
    api.budget().then((j) => setDoc(j.doc || { months: {} })).catch((e) => { setDoc({ months: {} }); setErr(e.message); });
    api.budgetEntries(from, to).then((j) => setEntries(j?.entries || {})).catch((e) => { setEntries({}); setErr(e.message); });
  };
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  // the plan of the month (saved), else the latest saved month before it, else the plant's sheet (Nov-26)
  const plan = useMemo(() => {
    const ms = doc?.months || {};
    if (ms[month]) return ms[month];
    const k = Object.keys(ms).filter((x) => x <= month).sort().pop();
    return k ? { ...ms[k], month } : { ...BUDGET_SEED, month };
  }, [doc, month]);
  const days = useMemo(() => [...new Set(Object.values(entries || {}).map((e) => e.date))].sort(), [entries]);
  const R = useMemo(() => (entries ? budgetVsActual(plan, entries, days) : null), [plan, entries, days]);
  if (!R) return <div className="p-4 text-fs-13 text-slate-500">Loading…</div>;
  const t = R.t;
  const missToday = month === today.slice(0, 7) ? R.rows.filter((r) => !r.dates.has(today)) : [];
  const months = [...new Set([today.slice(0, 7), month, ...Object.keys(doc?.months || {}), BUDGET_SEED.month])].sort().reverse();
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: Math.round(Number(v) || 0), s: 'int' });
    downloadXlsx(buildXlsx([{ name: `Budget vs actual ${monthLabel(month)}`, freezeRow: 1, cols: [30, 10, 12, 12, 12, 12, 14, 14, 14, 14].map((width) => ({ width })),
      rows: [['Department', 'Days written', 'Avg people', 'Plan people', 'Man-hours', 'OT hours', 'Actual ₹', 'Budget ₹ (days written)', 'Variance ₹', 'Budget ₹ (month)'].map(H),
        ...R.rows.map((r) => [C(r.d.name), N(r.nd), { v: Number(r.avgHc.toFixed(1)), s: 'dec1' }, N(r.x.hc), N(r.a.manHr), N(r.a.otHr), N(r.a.total), N(r.budgetDays), N(r.var), N(r.x.total)])] }]), `Budget_vs_actual_${monthLabel(month)}.xlsx`);
  };

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdlive">
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <div className="mr-auto flex items-center gap-2 text-fs-16 font-extrabold" style={{ color: '#1F3864' }}><IndianRupee size={18} /> Budget vs actual · {monthLabel(month)}</div>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Actual from">
          {[['att', 'Attendance sheet'], ['entry', 'Supervisor entries']].map(([k, l]) => <button key={k} type="button" aria-pressed={src === k} onClick={() => pickSrc(k)} className="h-9 px-3 text-fs-13 font-bold" style={src === k ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={`bd-src-${k}`}>{l}</button>)}
        </span>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
        {src === 'entry' && <><button type="button" onClick={load} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><RefreshCw size={14} /> Refresh</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: '#107C41' }}><Download size={14} /> Excel</button></>}
      </section>
      {src === 'att' && <BudgetAttendance month={month} plan={plan} onMonth={setMonth} />}
      {src === 'entry' && <>
      {err && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-900">{err}</div>}
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Tile label="Budget (month)" value={lakh(t.budgetMonth)} sub={rupee(t.budgetMonth)} />
        <Tile label="Budget of the days written" value={lakh(t.budgetDays)} sub={`${days.length} day${days.length === 1 ? '' : 's'} with entries`} color="#475569" />
        <Tile label="Actual (written)" value={lakh(t.actual)} sub={`wages ${lakh(t.wage)} · OT ${lakh(t.ot)}`} color={t.actual > t.budgetDays ? '#DC2626' : '#16A34A'} />
        <Tile label="Over / under budget" value={`${t.actual - t.budgetDays > 0 ? '+' : ''}${lakh(t.actual - t.budgetDays)}`} sub={t.budgetDays ? `${(((t.actual - t.budgetDays) / t.budgetDays) * 100).toFixed(1)}%` : '—'} color={t.actual > t.budgetDays ? '#DC2626' : '#16A34A'} />
        <Tile label="Man-hours · OT hours" value={`${i0(t.manHr)} · ${i0(t.otHr)}`} sub="from the entries" color="#0891B2" />
        {month === today.slice(0, 7) && <Tile label="Not written today" value={`${missToday.length} of ${R.rows.length}`} sub={missToday.slice(0, 3).map((r) => r.d.name).join(', ') + (missToday.length > 3 ? ' …' : '')} color={missToday.length ? '#D97706' : '#16A34A'} />}
      </div>
      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" data-testid="bdlive-table">
            <thead><tr style={{ background: '#1F3864', color: '#fff' }}>{['Department', 'Today', 'Days', 'Avg people / plan', 'Man-hours', 'OT hours', 'Actual ₹', 'Budget ₹ (days)', 'Over / under ₹', 'Budget ₹ (month)'].map((h, k) => <th key={h} className={`${th} ${k >= 2 ? 'text-right' : ''}`} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
            <tbody>
              {R.rows.map((r, i) => {
                const on = open === r.d.id; const over = r.var > 0.5;
                return (
                  <React.Fragment key={r.d.id}>
                    <tr className="cursor-pointer hover:bg-sky-50" style={{ background: on ? '#EFF6FF' : i % 2 ? '#FAFBFC' : '#fff' }} onClick={() => setOpen(on ? null : r.d.id)}>
                      <td className={`${td} font-bold`}>{r.d.name}</td>
                      <td className={`${td} text-center`}>{r.dates.has(today) ? <span className="font-bold text-emerald-700">✓</span> : <span className="font-bold text-amber-700">—</span>}</td>
                      <td className={`${td} text-right tabular-nums`}>{r.nd}</td>
                      <td className={`${td} text-right tabular-nums`}>{r.nd ? f1(r.avgHc) : '—'} / {i0(r.x.hc)}</td>
                      <td className={`${td} text-right tabular-nums`}>{i0(r.a.manHr)}</td>
                      <td className={`${td} text-right tabular-nums`}>{i0(r.a.otHr)}</td>
                      <td className={`${td} text-right font-bold tabular-nums`}>{i0(r.a.total)}</td>
                      <td className={`${td} text-right tabular-nums`}>{i0(r.budgetDays)}</td>
                      <td className={`${td} text-right font-bold tabular-nums`} style={{ color: !r.nd ? '#94A3B8' : over ? '#B91C1C' : '#15803D' }}>{r.nd ? `${over ? '+' : ''}${i0(r.var)}` : '—'}</td>
                      <td className={`${td} text-right tabular-nums text-slate-600`}>{i0(r.x.total)}</td>
                    </tr>
                    {on && (
                      <tr><td colSpan={10} className="border border-sky-200 bg-sky-50/60 p-2">
                        {r.nd ? (
                          <table className="border-collapse bg-white text-fs-12">
                            <thead><tr className="bg-slate-100">{['Date', 'People', 'Man-h', 'OT h', 'Actual ₹', 'Budget ₹ / day', 'By'].map((h) => <th key={h} className="border border-slate-200 px-2 py-1 text-left" style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
                            <tbody>{Object.values(entries).filter((e) => e.dept === r.d.id).sort((a, b) => a.date.localeCompare(b.date)).map((e) => { const c = entryCost(e, r.d, plan); return (
                              <tr key={e.date}><td className="border border-slate-200 px-2 py-1">{dmy(e.date)}</td><td className="border border-slate-200 px-2 py-1 text-right">{c.hc}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(c.manHr)}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(c.otHr)}</td><td className="border border-slate-200 px-2 py-1 text-right font-bold" style={{ color: c.total > r.bDay ? '#B91C1C' : '#15803D' }}>{i0(c.total)}</td><td className="border border-slate-200 px-2 py-1 text-right">{i0(r.bDay)}</td><td className="border border-slate-200 px-2 py-1">{e.by}</td></tr>); })}</tbody>
                          </table>
                        ) : <span className="text-fs-13 text-slate-600">No entry this month yet.</span>}
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
              <tr style={{ background: '#E8EEF7' }}>
                <td className={`${td} font-extrabold`} colSpan={4}>Total</td>
                <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.manHr)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.otHr)}</td>
                <td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.actual)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.budgetDays)}</td>
                <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: t.actual > t.budgetDays ? '#B91C1C' : '#15803D' }}>{t.actual - t.budgetDays > 0 ? '+' : ''}{i0(t.actual - t.budgetDays)}</td>
                <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.budgetMonth)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      </>}
    </div>
  );
}
