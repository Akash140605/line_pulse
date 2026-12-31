import { dayAxis } from '../utils/dayAxis';
import { pctTicks } from '../utils/axisTicks';
import React, { useMemo, useState } from 'react';
import { rs } from '../utils/lossCost';
import { BarChart, Bar as RBar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine, ReferenceArea, LabelList, Cell } from 'recharts';
import { schedChartData, STATUS_KEYS } from '../utils/schedCharts';

/**
 * Loss in ₹ — the tabs next to the profit & loss matrix (09-12-2026, plant: "tab badao — actual punch ho rahe hain aur
 * manual ka difference, schedule adherence do tarah se, UPH jo cover na ho raha ya na dikh raha ho woh dikha do"):
 *   Manpower            standard (manual) head count vs the actual punched in the Morning entry, line by line and day by day
 *   UPH                 target and actual units per hour of every line-day, and the line-days the UPH does not cover (why)
 *   Schedule adherence  Assembly plan vs made — by quantity and by model mix (utils/prodBoard scheduleTwoWays)
 */
const th = 'border-b-2 border-slate-300 bg-slate-50 px-2 py-1.5 text-fs-12 font-bold text-slate-600 whitespace-nowrap';
const td = 'border-b border-slate-100 px-2 py-1.5';
const nf = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
const f1 = (v) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(1));
const pc = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`);
const dmy = (d) => d.split('-').reverse().join('-');
const tone = (v, good = 95, watch = 85) => (v == null ? '#64748B' : v >= good ? '#047857' : v >= watch ? '#B45309' : '#B91C1C');
const signed = (v) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(Math.abs(v))}`);

export const LOSS_TABS = [['pl', 'Profit & loss'], ['mp', 'Manpower: actual vs standard'], ['uph', 'UPH'], ['sched', 'Schedule adherence']];

/** standard vs the actual punched manpower */
export function ManpowerTab({ X, setups, rate }) {
  const rows = useMemo(() => X.lines.map((x) => {
    const std = Number(X.frozen?.[x.line] || X.stdMp?.[x.line]) || null;
    const days = x.days.filter((d) => d.qty > 0 || d.idleMin > 0).map((d) => {
      const a = Number(setups?.[`${d.date}|${x.line}`]?.mp);
      const act = Number.isFinite(a) && a > 0 ? a : null;
      return { date: d.date, hours: d.hours || 0, act, std, diff: act != null && std ? act - std : null };
    });
    const withAct = days.filter((d) => d.act != null);
    const avgAct = withAct.length ? withAct.reduce((s, d) => s + d.act, 0) / withAct.length : null;
    const diffMh = withAct.reduce((s, d) => s + d.diff * d.hours, 0);
    return { line: x.line, std, avgAct, diff: avgAct != null && std ? avgAct - std : null, days, entered: withAct.length, diffMh, diffRs: diffMh * rate };
  }), [X, setups, rate]);
  const dates = [...new Set(rows.flatMap((r) => r.days.map((d) => d.date)))].sort();
  const ex = rows.map((r) => ({ line: r.line, d: r.days.find((d) => d.diff) })).find((x) => x.d) || null;
  return (
    <div className="flex flex-col gap-3" data-testid="lc-tab-mp">
      <p className="text-fs-13 text-slate-700"><b>Standard</b> = the head count set for the line (Rates){X.frozen ? '; the ₹ of the Profit & Loss tab use it' : ''}. <b>Actual</b> = the manpower punched in the <b>Morning entry</b> of that day{X.frozen ? '' : ' — the UPPH and the ₹ of the Profit & Loss tab use it'}. <b>Difference</b> = actual − standard: <span className="font-bold text-red-700">+ more people</span> than the standard, <span className="font-bold text-amber-700">− fewer</span>.</p>
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-fs-13 text-sky-900" data-testid="lc-mh-help"><b>Man-hours more / less</b> = the people more (or fewer) than the standard × the hours the line was planned to work that day, added up over the days. <b>₹</b> = those man-hours × ₹ {nf(rate)} per man-hour — <b>+</b> = more paid for people than the standard, <b>−</b> = less.{ex ? <> Example: <b>Line {ex.line}</b> on {dmy(ex.d.date)} had {nf(Math.abs(ex.d.diff))} {Math.abs(ex.d.diff) === 1 ? 'person' : 'people'} {ex.d.diff > 0 ? 'more' : 'fewer'} than the standard ({nf(ex.d.act)} against {nf(ex.d.std)}) for {ex.d.hours.toFixed(1)} h → {(Math.abs(ex.d.diff) * ex.d.hours).toFixed(1)} man-hours {ex.d.diff > 0 ? 'more' : 'less'} → {rs(Math.round(Math.abs(ex.d.diff) * ex.d.hours * rate))} {ex.d.diff > 0 ? 'more' : 'less'}.</> : null}</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{['Line', 'Standard', 'Actual (avg of the Morning entries)', 'Difference', 'Days punched', 'Man-hours more / less', '₹ more / less'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.line} data-testid={`lc-mp-${r.line}`}>
                <td className={`${td} font-bold`}>Line {r.line}</td>
                <td className={`${td} text-right font-mono`}>{nf(r.std)}</td>
                <td className={`${td} text-right font-mono font-bold`}>{r.avgAct == null ? 'not punched' : f1(r.avgAct)}</td>
                <td className={`${td} text-right font-mono font-extrabold`} style={{ color: r.diff > 0.05 ? '#B91C1C' : r.diff < -0.05 ? '#B45309' : '#047857' }}>{r.diff == null ? '—' : `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${Math.abs(r.diff).toFixed(1)}`}</td>
                <td className={`${td} text-right font-mono`}>{r.entered} of {r.days.length}</td>
                <td className={`${td} text-right font-mono`}>{r.entered ? `${r.diffMh > 0.05 ? '+' : r.diffMh < -0.05 ? '−' : ''}${Math.abs(r.diffMh).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : '—'}</td>
                <td className={`${td} text-right font-mono`}>{r.entered ? `${r.diffRs > 0 ? '+' : r.diffRs < 0 ? '−' : ''}${rs(Math.round(Math.abs(r.diffRs)))}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dates.length > 0 && (
        <div className="overflow-auto" style={{ maxHeight: 360 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Manpower day by day">
            <thead><tr><th className={`${th} text-left`} style={{ position: 'sticky', top: 0 }}>Date</th>{rows.map((r) => <th key={r.line} className={`${th} text-right`} style={{ position: 'sticky', top: 0 }}>Line {r.line} · actual / std (diff)</th>)}</tr></thead>
            <tbody>
              {dates.map((d) => (
                <tr key={d}>
                  <td className={`${td} font-mono`}>{dmy(d)}</td>
                  {rows.map((r) => {
                    const x = r.days.find((y) => y.date === d);
                    if (!x) return <td key={r.line} className={`${td} text-right text-slate-400`}>—</td>;
                    return <td key={r.line} className={`${td} text-right font-mono`}>{x.act == null ? <span className="text-amber-700">not punched / {nf(x.std)}</span> : <>{nf(x.act)} / {nf(x.std)} <b style={{ color: x.diff > 0 ? '#B91C1C' : x.diff < 0 ? '#B45309' : '#047857' }}>({x.diff > 0 ? '+' : x.diff < 0 ? '−' : ''}{nf(Math.abs(x.diff))})</b></>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** target and actual UPH, and the line-days the UPH does not cover */
export function UphTab({ X }) {
  const rows = useMemo(() => X.lines.map((x) => {
    const days = x.days.filter((d) => d.qty > 0).map((d) => {
      const why = !(d.hours > 0) ? 'no shift hours that day' : !(d.target > 0) ? 'no target (no plan / no cycle time)' : null;
      return { date: d.date, qty: d.qty, hours: d.hours || 0, target: d.target || 0, tgt: d.hours > 0 && d.target > 0 ? d.target / d.hours : null, ach: d.hours > 0 ? d.qty / d.hours : null, why };
    });
    const cov = days.filter((d) => !d.why);
    const h = cov.reduce((s, d) => s + d.hours, 0), t = cov.reduce((s, d) => s + d.target, 0), q = cov.reduce((s, d) => s + d.qty, 0);
    const lostQty = days.filter((d) => d.why).reduce((s, d) => s + d.qty, 0);
    return { line: x.line, days, cov: cov.length, tgt: h > 0 ? t / h : null, ach: h > 0 ? q / h : null, hours: h, lostQty };
  }), [X]);
  const missing = rows.flatMap((r) => r.days.filter((d) => d.why).map((d) => ({ ...d, line: r.line })));
  const dates = [...new Set(rows.flatMap((r) => r.days.map((d) => d.date)))].sort();
  return (
    <div className="flex flex-col gap-3" data-testid="lc-tab-uph">
      <p className="text-fs-13 text-slate-700"><b>UPH</b> = units per hour of the line. <b>Target UPH</b> = the day's target ÷ the planned hours (lunch and tea out). <b>Actual UPH</b> = actual qty ÷ the same hours. A line-day with production but no target or no hours is <b>not covered</b> — it is listed below with the reason.</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{['Line', 'Target UPH', 'Actual UPH', 'Gap / hr', '% of target', 'Hours counted', 'Days covered', 'Qty not covered'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => {
              const p = r.tgt ? (r.ach / r.tgt) * 100 : null;
              return (
                <tr key={r.line} data-testid={`lc-uph-${r.line}`}>
                  <td className={`${td} font-bold`}>Line {r.line}</td>
                  <td className={`${td} text-right font-mono`}>{f1(r.tgt)}</td>
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(p) }}>{f1(r.ach)}</td>
                  <td className={`${td} text-right font-mono`}>{r.tgt == null ? '—' : `${r.ach - r.tgt >= 0 ? '+' : '−'}${Math.abs(r.ach - r.tgt).toFixed(1)}`}</td>
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(p) }}>{pc(p)}</td>
                  <td className={`${td} text-right font-mono`}>{r.hours.toFixed(1)} h</td>
                  <td className={`${td} text-right font-mono`}>{r.cov} of {r.days.length}</td>
                  <td className={`${td} text-right font-mono ${r.lostQty ? 'font-bold text-amber-700' : ''}`}>{r.lostQty ? nf(r.lostQty) : '0'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* 26-12-2026: a month without targets listed 80 line-days — a wall of text; the box now keeps six lines and scrolls inside */}
      <div className={`rounded-lg border px-3 py-2 text-fs-13 ${missing.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} style={{ maxHeight: 132, overflowY: 'auto' }} data-testid="lc-uph-missing">
        {missing.length ? <><b>UPH not covered ({missing.length} line-days):</b> {missing.map((m) => `${dmy(m.date)} Line ${m.line} — ${nf(m.qty)} qty, ${m.why}`).join(' · ')}</> : <b>Every line-day with production has a UPH.</b>}
      </div>
      {dates.length > 0 && (
        <div className="overflow-auto" style={{ maxHeight: 360 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="UPH day by day">
            <thead><tr><th className={`${th} text-left`} style={{ position: 'sticky', top: 0 }}>Date</th>{rows.map((r) => <th key={r.line} className={`${th} text-right`} style={{ position: 'sticky', top: 0 }}>Line {r.line} · actual / target</th>)}</tr></thead>
            <tbody>
              {dates.map((d) => (
                <tr key={d}>
                  <td className={`${td} font-mono`}>{dmy(d)}</td>
                  {rows.map((r) => {
                    const x = r.days.find((y) => y.date === d);
                    if (!x) return <td key={r.line} className={`${td} text-right text-slate-400`}>—</td>;
                    if (x.why) return <td key={r.line} className={`${td} text-right text-amber-700`} title={x.why}>{f1(x.ach)} / not covered</td>;
                    return <td key={r.line} className={`${td} text-right font-mono`} style={{ color: tone((x.ach / x.tgt) * 100) }}>{f1(x.ach)} / {f1(x.tgt)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Assembly plan vs made — quantity and model mix */
/** 09-12-2026 (plant: "isko aur clean format mein do, proper"): a card per line (both ways of the adherence with a bar),
 *  the day table only for a period, then the model table — no long text in the tables */
const countOf = (S, line = null) => {
  const c = { Met: 0, Over: 0, Short: 0, 'Not made': 0, 'Not in plan': 0 };
  for (const r of S.models) if (line == null || r.line === line) c[r.status] += 1;
  for (const x of S.extra) if (line == null || x.line === line) c['Not in plan'] += 1;
  return c;
};
const Bar = ({ v }) => <span className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, v || 0))}%`, background: tone(v) }} /></span>;
function LineCard({ r, label, c, total, ct = false }) {
  return (
    <div className={`flex flex-col gap-2 rounded-xl border p-3 ${total ? 'border-[#1F3864] bg-[#F4F7FC]' : 'border-slate-200 bg-white'}`} data-testid={total ? 'lc-sched-total' : `lc-sched-${r.line}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><b className="whitespace-nowrap text-fs-15 text-[#1F3864]">{label}</b><span className="whitespace-nowrap font-mono text-fs-12 text-slate-500">Plan {nf(r.plan)} · Actual {nf(r.made)}</span></div>
      <div className="grid grid-cols-2 gap-3">
        <div><div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">By quantity</div><div className="font-mono text-fs-22 font-extrabold" style={{ color: tone(r.qtyPct) }}>{pc(r.qtyPct)}</div><Bar v={r.qtyPct} /></div>
        <div><div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">By model mix</div><div className="font-mono text-fs-22 font-extrabold" style={{ color: tone(r.mixPct) }}>{pc(r.mixPct)}</div><Bar v={r.mixPct} /></div>
      </div>
      {ct && (
        <div className="border-t border-slate-200 pt-2" data-testid="lc-sched-ct">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="text-fs-11 font-bold uppercase tracking-wide text-slate-500" title="Actual ÷ the cycle-time target: the run time of each model ÷ its cycle time (as the Performance card's Plan Target Qty)">By cycle-time target</span><span className="whitespace-nowrap font-mono text-fs-12 text-slate-500">CT target {r.ct > 0 ? nf(Math.round(r.ct)) : '—'}</span></div>
          <div className="flex items-center gap-2"><span className="font-mono text-fs-20 font-extrabold" style={{ color: tone(r.ctPct) }}>{pc(r.ctPct)}</span><span className="flex-1"><Bar v={r.ctPct} /></span></div>
        </div>
      )}
      {(r.bl > 0 || r.fr > 0) && (
        <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-2" data-testid="lc-sched-blfr">
          {[['Backlog', r.blMet, r.bl, r.blPct, 'made first from the actual'], ['Fresh', r.frMet, r.fr, r.frPct, 'what is left after the backlog']].map(([k, m, p, v, t]) => (
            <div key={k} title={`${k}: ${t}`}>
              <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{k}</span><span className="font-mono text-fs-15 font-extrabold" style={{ color: p > 0 ? tone(v) : '#94A3B8' }}>{p > 0 ? pc(v) : '—'}</span><span className="ml-auto whitespace-nowrap font-mono text-fs-11 text-slate-500">{nf(m)} / {nf(p)}</span></div>
              <Bar v={p > 0 ? v : 0} />
            </div>))}
        </div>
      )}
      <div className="flex flex-wrap gap-1 text-fs-11 font-bold">
        {['Met', 'Over', 'Short', 'Not made', 'Not in plan'].filter((k) => c[k]).map((k) => <span key={k} className={`rounded px-1.5 py-0.5 ${ST[k]}`}>{k} {c[k]}</span>)}
        <span className="ml-auto font-mono font-semibold text-slate-500">within plan {nf(r.met)}</span>
      </div>
    </div>
  );
}
export function ScheduleTab({ S, loading }) {
  const [why, setWhy] = useState(false);
  if (loading) return <p className="text-fs-13 text-slate-500">Reading the Assembly plan of the period…</p>;
  if (!S || !S.lines.length) return <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 font-semibold text-amber-900" data-testid="lc-tab-sched">No Assembly plan in this period — put the plan in (Entry → Assembly Plan) to see the schedule adherence.</p>;
  const many = new Set(S.days.map((d) => d.date)).size > 1;
  return (
    <div className="flex flex-col gap-3" data-testid="lc-tab-sched">
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 205px), 1fr))' }}>
        {S.lines.length > 1 && <LineCard r={S.total} label="All lines" c={countOf(S)} total ct={S.hasCt} />}
        {S.lines.map((r) => <LineCard key={r.line} r={r} label={`Line ${r.line}`} c={countOf(S, r.line)} ct={S.hasCt} />)}
      </div>
      {/* 15-12-2026 (plant: "yeh page clear karke do"): the formulas behind one small "How it is worked out" link */}
      <div className="text-fs-12 text-slate-600">
        <button type="button" className="font-bold text-blue-700 hover:underline" onClick={() => setWhy((v) => !v)} aria-expanded={why} data-testid="sched-how">{why ? 'Hide' : 'How it is worked out ›'}</button>
        {why && <span className="block pt-1"><b>By quantity</b> = actual ÷ plan (all models together) · <b>By model mix</b> = each planned model counted only up to its plan ÷ plan (never above 100 %) · <b>By CT target</b> = actual ÷ (run time of each model ÷ its cycle time) · <b>Backlog / Fresh</b> = of each model the actual goes to its backlog first, the rest to its fresh plan. Extra pieces of one model do not make up for a model short of its plan.</span>}
      </div>
      <SchedCharts S={S} many={many} />
      {many && (
        <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 320 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Schedule adherence day by day">
            <thead><tr>{['Date', 'Line', 'Plan', 'Actual', 'By quantity', 'By model mix', 'Backlog', 'Fresh', ...(S.hasCt ? ['CT target', 'By CT target'] : []), 'Met', 'Short', 'Not made'].map((h, i) => <th key={h} className={`${th} ${i > 1 ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
            <tbody>
              {S.days.map((d) => { const ms = S.models.filter((m) => m.date === d.date && m.line === d.line); const n = (k) => ms.filter((m) => m.status === k).length; return (
                <tr key={`${d.date}|${d.line}`}>
                  <td className={`${td} font-mono`}>{dmy(d.date)}</td><td className={td}>Line {d.line}</td>
                  <td className={`${td} text-right font-mono`}>{nf(d.plan)}</td><td className={`${td} text-right font-mono`}>{nf(d.made)}</td>
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(d.qtyPct) }}>{pc(d.qtyPct)}</td>
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(d.mixPct) }}>{pc(d.mixPct)}</td>
                  <td className={`${td} text-right font-mono`} title={`${nf(d.blMet)} of ${nf(d.bl)} backlog made`}>{d.bl > 0 ? <span style={{ color: tone(d.blPct) }}>{nf(d.blMet)}/{nf(d.bl)}</span> : '—'}</td>
                  <td className={`${td} text-right font-mono`} title={`${nf(d.frMet)} of ${nf(d.fr)} fresh made`}>{d.fr > 0 ? <span style={{ color: tone(d.frPct) }}>{nf(d.frMet)}/{nf(d.fr)}</span> : '—'}</td>
                  {S.hasCt && <><td className={`${td} text-right font-mono`}>{d.ct > 0 ? nf(Math.round(d.ct)) : '—'}</td><td className={`${td} text-right font-mono font-bold`} style={{ color: tone(d.ctPct) }}>{pc(d.ctPct)}</td></>}
                  <td className={`${td} text-right font-mono text-emerald-700`}>{n('Met') + n('Over') || '—'}</td>
                  <td className={`${td} text-right font-mono text-amber-800`}>{n('Short') || '—'}</td>
                  <td className={`${td} text-right font-mono text-red-700`}>{n('Not made') || '—'}</td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      )}
      <ModelTable S={S} many={many} />
      {S.noPlanDays.length > 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900"><b>Actual without a plan (not in the adherence):</b> {S.noPlanDays.map((x) => `${dmy(x.date)} Line ${x.line} — ${nf(x.made)} qty`).join(' · ')}</p>}
    </div>
  );
}

/** 09-12-2026 (plant: "proper table — plan mein tha kya, meet ki ya nahi"): every plan row with its actual and status */
const ORDER = { 'Not made': 0, Short: 1, Met: 2, Over: 3, 'Not in plan': 4 };
const ST = { Met: 'bg-emerald-100 text-emerald-800', Over: 'bg-sky-100 text-sky-800', Short: 'bg-amber-100 text-amber-900', 'Not made': 'bg-red-100 text-red-800', 'Not in plan': 'bg-slate-200 text-slate-700' };
function ModelTable({ S, many = false }) {
  const [f, setF] = useState('all');
  const [ln, setLn] = useState('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => [...S.models, ...S.extra.map((x) => ({ date: x.date, line: x.line, code: '', model: '', lineModel: x.model, how: '', plan: 0, actual: x.actual, met: 0, gap: x.actual, status: 'Not in plan', ctTarget: x.ctTarget ?? null }))]
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line) || ORDER[a.status] - ORDER[b.status] || a.gap - b.gap), [S]);
  const inLine = rows.filter((r) => ln === 'all' || r.line === ln);
  const cnt = useMemo(() => { const c = {}; for (const r of inLine) c[r.status] = (c[r.status] || 0) + 1; return c; }, [inLine]);
  const shown = inLine.filter((r) => (f === 'all' || r.status === f) && (!q || `${r.code} ${r.model} ${r.lineModel} ${r.customer || ''}`.toLowerCase().includes(q.toLowerCase())));
  const lines = [...new Set(rows.map((r) => r.line))].sort((a, b) => Number(a) - Number(b));
  const chip = (on) => `h-7 rounded-md px-2.5 text-fs-12 font-bold ${on ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3" data-testid="lc-sched-models">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="mr-2 text-fs-15 text-[#1F3864]">Plan vs actual — model by model</b>
        {['all', ...lines].map((l) => <button key={l} type="button" aria-pressed={ln === l} onClick={() => setLn(l)} className={chip(ln === l)}>{l === 'all' ? 'All lines' : `Line ${l}`}</button>)}
        <input className="ml-auto h-7 w-56 rounded-md border border-slate-300 px-2 text-fs-12" placeholder="Search SAP code / model" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the models" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {['all', 'Met', 'Over', 'Short', 'Not made', 'Not in plan'].map((k) => (k === 'all' || cnt[k]) && (
          <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`h-7 rounded-md px-2 text-fs-12 font-bold ${f === k ? 'bg-[#1F3864] text-white ring-2 ring-[#1F3864]/30' : `border border-transparent ${ST[k] || 'border-slate-300 bg-white text-slate-700'}`}`}>{k === 'all' ? `All ${inLine.length}` : `${k} ${cnt[k]}`}</button>
        ))}
      </div>
      <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 520 }}>
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{[...(many ? ['Date'] : []), 'Line', 'SAP code', 'Model in the plan', 'Made on the line as', 'Backlog', 'Fresh', 'Plan', 'Actual', 'Gap', 'Done', ...(S.hasCt ? ['CT target', 'vs CT'] : []), 'Status'].map((h) => <th key={h} className={`${th} ${['Backlog', 'Fresh', 'Plan', 'Actual', 'Gap', 'CT target', 'vs CT'].includes(h) ? 'text-right' : 'text-left'}`} title={h === 'CT target' ? 'Run time of the model ÷ its cycle time (as the Performance card)' : undefined} style={{ position: 'sticky', top: 0, zIndex: 1 }}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((r, i) => {
              const same = !r.lineModel || r.lineModel === r.model, done = r.plan ? (r.actual / r.plan) * 100 : null;
              return (
                <tr key={i} data-status={r.status} className={i % 2 ? 'bg-slate-50/60' : ''}>
                  {many && <td className={`${td} whitespace-nowrap font-mono`}>{dmy(r.date)}</td>}
                  <td className={`${td} whitespace-nowrap font-bold`}>L{r.line}</td>
                  <td className={`${td} whitespace-nowrap font-mono text-fs-12 text-slate-600`}>{r.code || '—'}</td>
                  <td className={`${td} font-bold`}>{r.model || <span className="font-normal text-slate-400">not in the plan</span>}</td>
                  <td className={td}>{!r.lineModel ? <span className="text-slate-400">—</span> : same && r.model ? <span className="text-slate-500">same</span>
                    : <span><span className="font-semibold text-slate-800">{r.lineModel}</span>{r.how && <span className="ml-1 rounded bg-slate-100 px-1 text-fs-11 text-slate-500" title="How the plan row was matched to the line's model">{r.how}</span>}</span>}</td>
                  <td className={`${td} whitespace-nowrap text-right font-mono`} title="made / backlog (the actual goes to the backlog first)">{r.backlog > 0 ? <span style={{ color: tone((r.blMet / r.backlog) * 100) }}>{nf(r.blMet)}/{nf(r.backlog)}</span> : <span className="text-slate-400">—</span>}</td>
                  <td className={`${td} whitespace-nowrap text-right font-mono`} title="made / fresh (what is left after the backlog)">{r.fresh > 0 ? <span style={{ color: tone((r.frMet / r.fresh) * 100) }}>{nf(r.frMet)}/{nf(r.fresh)}</span> : <span className="text-slate-400">—</span>}</td>
                  <td className={`${td} text-right font-mono`}>{r.plan ? nf(r.plan) : '—'}</td>
                  <td className={`${td} text-right font-mono font-bold`}>{nf(r.actual)}</td>
                  <td className={`${td} text-right font-mono ${r.gap < 0 ? 'text-red-700' : r.gap > 0 ? 'text-sky-700' : 'text-emerald-700'}`}>{r.gap > 0 ? '+' : r.gap < 0 ? '−' : ''}{nf(Math.abs(r.gap))}</td>
                  <td className={`${td} w-28`}>{done == null ? <span className="text-slate-400">—</span> : <span className="flex items-center gap-1.5"><Bar v={done} /><span className="w-10 shrink-0 text-right font-mono text-fs-11 text-slate-600">{Math.round(done)}%</span></span>}</td>
                  {S.hasCt && (() => { const cp = r.ctTarget > 0 ? (r.actual / r.ctTarget) * 100 : null; return <>
                    <td className={`${td} text-right font-mono`}>{r.ctTarget > 0 ? nf(Math.round(r.ctTarget)) : <span className="text-slate-400">—</span>}</td>
                    <td className={`${td} text-right font-mono font-bold`} style={cp != null ? { color: tone(cp) } : undefined}>{cp == null ? <span className="font-normal text-slate-400">—</span> : `${Math.round(cp)}%`}</td>
                  </>; })()}
                  <td className={td}><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-extrabold ${ST[r.status]}`}>{r.status}</span></td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={14} className={`${td} text-slate-500`}>No model here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * 15-12-2026 (plant: "is par ek proper analysis ke liye graphs bhi do"): the graphs of Schedule adherence — the trend day by
 * day (by quantity, by model mix, by cycle-time target, against 95 %), plan vs actual day by day, line by line, the model
 * status of each line and the 10 models furthest short of their plan.
 */
// 15-12-2026 (plant: "legend lagao, data points dikhen, colour coding industry standard"): plan grey, actual blue, short red;
// status green ≥ 95 % (target) · amber 85–95 % · red < 85 %; each series its own hue, every chart with its legend and labels
const C = { qty: '#2563EB', mix: '#0D9488', ct: '#7C3AED', plan: '#94A3B8', made: '#2563EB', short: '#DC2626' };
const STC = { Met: '#16A34A', Over: '#0284C7', Short: '#F59E0B', 'Not made': '#DC2626', 'Not in plan': '#CBD5E1' };
const TGT = 95, NEAR = 85;
const band = (v) => (v == null ? '#94A3B8' : v >= TGT ? '#16A34A' : v >= NEAR ? '#F59E0B' : '#DC2626');
const ax = { fontSize: 11, fill: '#64748B' };
const tip = { contentStyle: { fontSize: 12, borderRadius: 8, border: '1px solid #E2E8F0' } };
const lg = { fontSize: 12, paddingTop: 4 };
const Key = ({ c, t, line = false, dash = false }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap">
    {line ? <svg width="18" height="8" aria-hidden><line x1="0" y1="4" x2="18" y2="4" stroke={c} strokeWidth="2" strokeDasharray={dash ? '4 3' : undefined} /></svg> : <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />}
    {t}
  </span>);
const BANDS = <><Key c="#16A34A" t={`≥ ${TGT}% on target`} /><Key c="#F59E0B" t={`${NEAR}–${TGT}% near`} /><Key c="#DC2626" t={`< ${NEAR}% below`} /><Key c="#16A34A" t={`target ${TGT}%`} line dash /></>;
function ChartBox({ title, sub, children, h = 280, wide = false, keys = null, stats = null, minW = 0 }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3" style={wide ? { gridColumn: '1 / -1' } : undefined}>
      <div className="mb-0.5 flex flex-wrap items-baseline gap-2"><b className="text-fs-14" style={{ color: '#1F3864' }}>{title}</b></div>
      {stats && <div className="mb-1 flex flex-wrap gap-x-4 gap-y-0.5 text-fs-13" data-testid="sched-stats">{stats}</div>}
      {keys && <div className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 rounded-md bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600" data-testid="sched-key">{keys}</div>}
      <div style={{ overflowX: minW ? 'auto' : undefined }}><div style={{ height: h, minWidth: minW || undefined }}>{children}</div></div>{/* minW: a month of days on a phone scrolls sideways */}
    </div>
  );
}
/** a dot coloured by its band, with its value above (the main series of the trend) */
const barPct = (p) => {
  // 15-12-2026 (plant: "page clear karo"): one label per line (By quantity), small and dark above its bar; the rest on hover
  const w = Number(p.width), x = Number(p.x), y = Number(p.y);
  if (p.value == null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return <text x={x + (Number.isFinite(w) ? w / 2 : 0)} y={y - 4} textAnchor="middle" fontSize={10.5} fontWeight={800} fill="#0F172A">{`${Math.round(p.value)}%`}</text>;
};
const BandDot = ({ cx, cy, value }) => (cx == null || cy == null || value == null ? null : <circle cx={cx} cy={cy} r={4.5} fill={band(value)} stroke="#fff" strokeWidth={1.5} />);
function SchedCharts({ S, many }) {
  const [ln, setLn] = useState('all');
  const D = useMemo(() => schedChartData(S, ln), [S, ln]);
  if (!D) return null;
  const lines = (S.lines || []).map((x) => x.line);
  const pctTick = (v) => `${v}%`;
  // 15-12-2026 (plant: "clutter ho raha hai"): the numbers as one summary line over the graph, no label on every point
  const dd = D.days.filter((x) => x.qtyPct != null);
  const best = dd.reduce((m, x) => (m == null || x.qtyPct > m.qtyPct ? x : m), null), worst = dd.reduce((m, x) => (m == null || x.qtyPct < m.qtyPct ? x : m), null);
  const sum = (k) => D.days.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const P = sum('plan'), M = sum('made'), SH = sum('short');
  const Stat = ({ l, v, c }) => <span className="whitespace-nowrap"><span className="text-slate-500">{l} </span><b style={{ color: c || '#0F172A' }}>{v}</b></span>;
  const trendStats = dd.length ? <><Stat l="Period" v={P ? `${Math.round((M / P) * 1000) / 10}%` : '—'} /><Stat l="On target" v={`${dd.filter((x) => x.qtyPct >= TGT).length} of ${dd.length} days`} c="#15803D" /><Stat l="Best" v={`${Math.round(best.qtyPct)}% (${best.label})`} c={band(best.qtyPct)} /><Stat l="Worst" v={`${Math.round(worst.qtyPct)}% (${worst.label})`} c={band(worst.qtyPct)} /></> : null;
  const planStats = P ? <><Stat l="Plan" v={nf(P)} /><Stat l="Actual" v={`${nf(M)} (${Math.round((M / P) * 100)}%)`} c={band((M / P) * 100)} /><Stat l="Short model-wise" v={nf(SH)} c="#B91C1C" /></> : null;
  const fmtPct = (v) => (v == null ? '—' : `${v}%`);
  return (
    <div className="flex flex-col gap-2" data-testid="sched-charts">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="mr-1 text-fs-15" style={{ color: '#1F3864' }}>Analysis</b>
        {['all', ...lines].map((l) => <button key={l} type="button" aria-pressed={ln === l} onClick={() => setLn(l)} className="h-7 rounded-md px-2.5 text-fs-12 font-bold" style={ln === l ? { background: '#1F3864', color: '#fff' } : { border: '1px solid #CBD5E1', background: '#fff', color: '#334155' }}>{l === 'all' ? 'All lines' : `Line ${l}`}</button>)}
      </div>
      {/* 31-12-2026: never more than two columns — with three, the fourth chart stood alone beside an empty two thirds */}
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, max(460px, 40%)), 1fr))' }}>
        {many && (
          <ChartBox title="Adherence trend — day by day" sub="% of the plan made, each day · hover a day for its numbers" keys={<>{BANDS}<span className="text-slate-400">· dot colour = By quantity band</span></>} stats={trendStats}>
            <ResponsiveContainer><LineChart data={D.days} margin={{ top: 18, right: 64, left: -8, bottom: 0 }}>
              <CartesianGrid stroke="#EEF2F7" vertical={false} /><XAxis dataKey="label" tick={ax} {...dayAxis(D.days.map((d) => d.label))} /><YAxis tick={ax} tickFormatter={pctTick} {...pctTicks(D.days.flatMap((d) => [d.qtyPct, d.mixPct, d.ctPct]))} />
              <Tooltip {...tip} formatter={(v) => fmtPct(v)} />
              <ReferenceArea y1={TGT} y2={200} fill="#16A34A" fillOpacity={0.05} ifOverflow="hidden" />
              <ReferenceLine y={TGT} stroke="#16A34A" strokeDasharray="5 4" label={{ value: `Target ${TGT}%`, position: 'right', fontSize: 10, fill: '#15803D', fontWeight: 700 }} />
              <Line type="monotone" dataKey="qtyPct" name="By quantity" stroke={C.qty} strokeWidth={2.5} dot={<BandDot />} activeDot={{ r: 6 }} connectNulls />
              <Line type="monotone" dataKey="mixPct" name="By model mix" stroke={C.mix} strokeWidth={2} dot={{ r: 3, fill: C.mix }} connectNulls />
              {D.hasCt && <Line type="monotone" dataKey="ctPct" name="By CT target" stroke={C.ct} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 3, fill: C.ct }} connectNulls />}
            </LineChart></ResponsiveContainer>
          </ChartBox>)}
        {many && (
          <ChartBox minW={D.days.length > 12 ? D.days.length * 22 : 0} title="Plan vs actual — day by day" sub="qty · hover a day for its numbers" stats={planStats} keys={<><Key c={C.plan} t="Plan qty" /><Key c={C.made} t="Actual qty" /><Key c={C.short} t="Short — planned models not made" /></>}>
            <ResponsiveContainer><BarChart data={D.days} maxBarSize={28} margin={{ top: 18, right: 12, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid stroke="#EEF2F7" vertical={false} /><XAxis dataKey="label" tick={ax} {...dayAxis(D.days.map((d) => d.label))} /><YAxis tick={ax} tickFormatter={(v) => nf(v)} />
              <Tooltip {...tip} formatter={(v) => nf(v)} />
              <RBar dataKey="plan" name="Plan" fill={C.plan} radius={[3, 3, 0, 0]} />
              <RBar dataKey="made" name="Actual" fill={C.made} radius={[3, 3, 0, 0]} />
              <RBar dataKey="short" name="Short (model-wise)" fill={C.short} radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer>
          </ChartBox>)}
        {D.lines.length > 0 && (
          <ChartBox title="Line by line" sub="the whole period · % of the plan made" keys={<><Key c={C.qty} t="By quantity" /><Key c={C.mix} t="By model mix" />{D.hasCt && <Key c={C.ct} t="By CT target" />}<Key c="#16A34A" t={`target ${TGT}%`} line dash /></>}>
            <ResponsiveContainer><BarChart data={D.lines} maxBarSize={54} margin={{ top: 18, right: 64, left: -8, bottom: 0 }} barGap={4} barCategoryGap="18%">
              <CartesianGrid stroke="#EEF2F7" vertical={false} /><XAxis dataKey="label" tick={ax} /><YAxis tick={ax} tickFormatter={pctTick} />
              <Tooltip {...tip} formatter={(v) => fmtPct(v)} />
              <ReferenceLine y={TGT} stroke="#16A34A" strokeDasharray="5 4" label={{ value: `Target ${TGT}%`, position: 'right', fontSize: 10, fill: '#15803D', fontWeight: 700 }} />
              <RBar dataKey="qtyPct" name="By quantity" fill={C.qty} radius={[3, 3, 0, 0]}><LabelList dataKey="qtyPct" content={barPct} /></RBar>
              <RBar dataKey="mixPct" name="By model mix" fill={C.mix} radius={[3, 3, 0, 0]}></RBar>
              {D.hasCt && <RBar dataKey="ctPct" name="By CT target" fill={C.ct} radius={[3, 3, 0, 0]}></RBar>}
            </BarChart></ResponsiveContainer>
          </ChartBox>)}
        {D.status.length > 0 && (
          <ChartBox title="Plan rows — status per line" sub="model rows of the plan · number in each block" keys={<><Key c={STC.Met} t="Met — made the plan qty" /><Key c={STC.Over} t="Over — made more" /><Key c={STC.Short} t="Short — made less" /><Key c={STC['Not made']} t="Not made — planned, 0 made" /><Key c={STC['Not in plan']} t="Not in plan — made, not planned" /></>}>
            <ResponsiveContainer><BarChart data={D.status} maxBarSize={56} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
              <CartesianGrid stroke="#EEF2F7" vertical={false} /><XAxis dataKey="label" tick={ax} /><YAxis tick={ax} allowDecimals={false} />
              <Tooltip {...tip} />
              {STATUS_KEYS.map((k, i) => (
                <RBar key={k} dataKey={k} stackId="s" fill={STC[k]} stroke="#fff" strokeWidth={1} radius={i === STATUS_KEYS.length - 1 ? [3, 3, 0, 0] : 0}>
                  <LabelList dataKey={k} content={(p) => (!p.value || p.height < 17 ? null : <text x={p.x + p.width / 2} y={p.y + p.height / 2 + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill={k === 'Not in plan' || k === 'Short' ? '#1F2937' : '#fff'}>{p.value}</text>)} />
                </RBar>))}
            </BarChart></ResponsiveContainer>
          </ChartBox>)}
        {D.topShort.length > 0 && (
          <ChartBox title="Top 10 short models" sub={`plan − actual${ln === 'all' ? '' : ` · Line ${ln}`}`} h={Math.max(200, D.topShort.length * 28 + 40)} wide keys={<><Key c={C.short} t="Qty short of the plan (label = short qty)" /></>}>
            <ResponsiveContainer><BarChart data={D.topShort} layout="vertical" margin={{ top: 4, right: 40, left: 8, bottom: 0 }}>
              <CartesianGrid stroke="#EEF2F7" horizontal={false} /><XAxis type="number" tick={ax} tickFormatter={(v) => nf(v)} />
              <YAxis type="category" dataKey="model" tick={{ ...ax, fill: '#334155' }} width={190} />
              <Tooltip {...tip} formatter={(v, n, p) => [`${nf(v)} short (plan ${nf(p.payload.plan)}, made ${nf(p.payload.actual)})`, 'Gap']} />
              <RBar dataKey="gap" name="Short" fill={C.short} radius={[0, 3, 3, 0]} label={{ position: 'right', fontSize: 11, fill: '#334155', formatter: (v) => nf(v) }} />
            </BarChart></ResponsiveContainer>
          </ChartBox>)}
      </div>
    </div>
  );
}
