import React, { useMemo, useState } from 'react';
import { rs } from '../utils/lossCost';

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
      <p className="text-fs-13 text-slate-700"><b>Standard</b> = the head count set for the line (Rates; the ₹ of this page uses it). <b>Actual</b> = the manpower punched in the <b>Morning entry</b> of that day. <b>Difference</b> = actual − standard: <span className="font-bold text-red-700">+ more people</span> than the standard, <span className="font-bold text-amber-700">− fewer</span>.</p>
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
                <td className={`${td} text-right font-mono`}>{r.entered ? signed(r.diffMh) : '—'}</td>
                <td className={`${td} text-right font-mono`}>{r.entered ? `${r.diffRs > 0 ? '+' : r.diffRs < 0 ? '−' : ''}${rs(Math.abs(Math.round(r.diffRs)))}` : '—'}</td>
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
      <div className={`rounded-lg border px-3 py-2 text-fs-13 ${missing.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} data-testid="lc-uph-missing">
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
export function ScheduleTab({ S, loading }) {
  if (loading) return <p className="text-fs-13 text-slate-500">Reading the Assembly plan of the period…</p>;
  if (!S || !S.lines.length) return <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 font-semibold text-amber-900" data-testid="lc-tab-sched">No Assembly plan in this period — put the plan in (Entry → Assembly Plan) to see the schedule adherence.</p>;
  const row = (r, k, label) => (
    <tr key={k} data-testid={k}>
      <td className={`${td} font-bold`}>{label}</td>
      <td className={`${td} text-right font-mono`}>{nf(r.plan)}</td>
      <td className={`${td} text-right font-mono`}>{nf(r.made)}</td>
      <td className={`${td} text-right font-mono font-extrabold`} style={{ color: tone(r.qtyPct) }}>{pc(r.qtyPct)}</td>
      <td className={`${td} text-right font-mono`}>{nf(r.met)}</td>
      <td className={`${td} text-right font-mono font-extrabold`} style={{ color: tone(r.mixPct) }}>{pc(r.mixPct)}</td>
      <td className={`${td} text-right font-mono`}>{r.days ?? ''}</td>
    </tr>
  );
  return (
    <div className="flex flex-col gap-3" data-testid="lc-tab-sched">
      <p className="text-fs-13 text-slate-700"><b>1. By quantity</b> = total actual ÷ total plan (all models together; above 100 % = actual more than the plan). <b>2. By model mix</b> = for every planned model, its actual up to its plan ÷ total plan — extra actual of one model does not cover a model short of its plan, so it never goes above 100 %. The gap between the two = actual of models not in the plan (or beyond their plan).</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{['Line', 'Plan', 'Actual', '1. By quantity', 'Actual within plan (per model)', '2. By model mix', 'Days with a plan'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {S.lines.map((r) => row(r, `lc-sched-${r.line}`, `Line ${r.line}`))}
            {S.lines.length > 1 && row(S.total, 'lc-sched-total', 'Total')}
          </tbody>
        </table>
      </div>
      <div className="overflow-auto" style={{ maxHeight: 360 }}>
        <table className="w-full border-collapse text-fs-13" aria-label="Schedule adherence day by day">
          <thead><tr>{['Date', 'Line', 'Plan', 'Actual', 'By quantity', 'By model mix', 'Models short of the plan (actual / plan)'].map((h, i) => <th key={h} className={`${th} ${i > 1 && i < 6 ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
          <tbody>
            {S.days.map((d) => (
              <tr key={`${d.date}|${d.line}`}>
                <td className={`${td} font-mono`}>{dmy(d.date)}</td><td className={td}>Line {d.line}</td>
                <td className={`${td} text-right font-mono`}>{nf(d.plan)}</td><td className={`${td} text-right font-mono`}>{nf(d.made)}</td>
                <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(d.qtyPct) }}>{pc(d.qtyPct)}</td>
                <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(d.mixPct) }}>{pc(d.mixPct)}</td>
                <td className={`${td} text-fs-12`}>{d.alias?.length ? <div className="text-slate-500" title="The plan writes the model a little differently from the line">Matched: {d.alias.map((a) => `${a.plan} = ${a.line}`).join(' · ')}</div> : null}{d.short.length ? d.short.slice(0, 4).map((s) => `${s.model} ${nf(s.made)}/${nf(s.plan)}`).join(' · ') + (d.short.length > 4 ? ` · +${d.short.length - 4} more` : '') : <span className="text-emerald-700">all as planned</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ModelTable S={S} />
      {S.noPlanDays.length > 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900"><b>Actual without a plan (not in the adherence):</b> {S.noPlanDays.map((x) => `${dmy(x.date)} Line ${x.line} — ${nf(x.made)} qty`).join(' · ')}</p>}
    </div>
  );
}

/** 09-12-2026 (plant: "proper table — plan mein tha kya, meet ki ya nahi"): every plan row with its actual and status */
const ST = { Met: 'bg-emerald-100 text-emerald-800', Over: 'bg-sky-100 text-sky-800', Short: 'bg-amber-100 text-amber-900', 'Not made': 'bg-red-100 text-red-800', 'Not in plan': 'bg-slate-200 text-slate-700' };
function ModelTable({ S }) {
  const [f, setF] = useState('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => [...S.models, ...S.extra.map((x) => ({ date: x.date, line: x.line, code: '', model: '—', lineModel: x.model, how: '', plan: 0, actual: x.actual, met: 0, gap: x.actual, status: 'Not in plan' }))], [S]);
  const cnt = useMemo(() => { const c = {}; for (const r of rows) c[r.status] = (c[r.status] || 0) + 1; return c; }, [rows]);
  const shown = rows.filter((r) => (f === 'all' || r.status === f) && (!q || `${r.code} ${r.model} ${r.lineModel} ${r.customer || ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="flex flex-col gap-2" data-testid="lc-sched-models">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="mr-1 text-fs-14 text-slate-800">Model by model — was it in the plan, was the plan met</b>
        {['all', 'Met', 'Over', 'Short', 'Not made', 'Not in plan'].map((k) => (k === 'all' || cnt[k]) && (
          <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`h-7 rounded-md px-2 text-fs-12 font-bold ${f === k ? 'bg-[#1F3864] text-white' : `border border-slate-300 ${ST[k] || 'bg-white text-slate-700'}`}`}>{k === 'all' ? `All ${rows.length}` : `${k} ${cnt[k]}`}</button>
        ))}
        <input className="ml-auto h-7 w-60 rounded-md border border-slate-300 px-2 text-fs-12" placeholder="Search SAP code / model" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the models" />
      </div>
      <div className="overflow-auto" style={{ maxHeight: 420 }}>
        <table className="w-full border-collapse text-fs-13">
          <thead><tr>{['Date', 'Line', 'SAP code', 'Model in the plan', 'Model on the line (scans)', 'Found by', 'Plan', 'Actual', 'Gap', 'Status'].map((h, i) => <th key={h} className={`${th} ${i >= 6 && i <= 8 ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i} data-status={r.status}>
                <td className={`${td} font-mono`}>{dmy(r.date)}</td><td className={td}>L{r.line}</td>
                <td className={`${td} font-mono text-fs-12`}>{r.code || '—'}</td>
                <td className={`${td} font-bold`}>{r.model}</td>
                <td className={`${td} ${r.lineModel && r.lineModel !== r.model ? 'text-amber-800' : ''}`}>{r.lineModel || <span className="text-slate-400">not made</span>}</td>
                <td className={`${td} text-fs-12 text-slate-500`}>{r.how || '—'}</td>
                <td className={`${td} text-right font-mono`}>{r.plan ? nf(r.plan) : '—'}</td>
                <td className={`${td} text-right font-mono font-bold`}>{nf(r.actual)}</td>
                <td className={`${td} text-right font-mono ${r.gap < 0 ? 'text-red-700' : r.gap > 0 ? 'text-sky-700' : 'text-emerald-700'}`}>{r.gap > 0 ? '+' : r.gap < 0 ? '−' : ''}{nf(Math.abs(r.gap))}</td>
                <td className={td}><span className={`rounded px-1.5 py-0.5 text-fs-11 font-extrabold ${ST[r.status]}`}>{r.status}</span></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={10} className={`${td} text-slate-500`}>No model here.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-fs-12 text-slate-500">Found by: same name · SAP code → Model master (the plan's SAP code and the line's model are the same master model) · similar name. Over = actual more than the plan of that model (it does not count in the model mix above its plan). Not in plan = made on a day with a plan, but no plan row has it.</p>
    </div>
  );
}
