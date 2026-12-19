import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { api } from '../api';
import { readSheetFile } from '../utils/sheetRead';
import { parseMuster, attVsBudget } from '../utils/attendance';
import { monthLabel, lakh } from '../utils/budget';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Budget vs actual from the attendance sheet (19-12-2026, plant: "Att. till 18 Dec — yse sheet hm upload kr skte hain, budget vs
 * actual aayega"): the month's attendance muster is uploaded (read here, kept as head counts — no names), and every budget
 * department is set against it: people present a day vs the plan, absent %, OT hours vs the budget's OT, ₹ actual (present ×
 * day wage + OT h × OT rate of the category) vs the budget of the working days. utils/attendance.js does the sums.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D';
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border border-slate-300 px-1.5 py-1.5 text-fs-12 font-bold whitespace-nowrap';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-13';
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const f1 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const L2 = (v) => `${((Number(v) || 0) / 100000).toFixed(2)}`;
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}` : '');
const wd = (d) => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(`${d}T00:00:00`).getDay()];
const sign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}`;

function Tile({ label, value, sub, color = NAVY }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderTop: `3px solid ${color}` }}>
      <div className="text-fs-11 font-bold text-slate-500">{label}</div>
      <div className="text-fs-18 font-extrabold tabular-nums" style={{ color }}>{value}</div>
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

export default function BudgetAttendance({ month, plan, canUpload = true, onMonth }) {
  const [att, setAtt] = useState(undefined);   // undefined = loading, null = none
  const [draft, setDraft] = useState(null);    // { att, file } read, not saved yet
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null);
  const fileRef = useRef(null);
  useEffect(() => { setAtt(undefined); setDraft((d) => (d && d.att.month === month ? d : null)); api.budgetAtt(month).then((j) => setAtt(j?.att || null)).catch((e) => { setAtt(null); setMsg(e.message || String(e)); }); }, [month]);
  const shown = draft?.att || att;
  const R = useMemo(() => (shown ? attVsBudget(shown, plan) : null), [shown, plan]);

  const pick = async (f) => {
    if (!f) return; setMsg('');
    try {
      const a = parseMuster(await readSheetFile(f));
      setDraft({ att: a, file: f.name });
      if (a.month && a.month !== month) { setMsg(`The sheet is of ${monthLabel(a.month)} — the month above is changed to it.`); onMonth?.(a.month); }
    } catch (e) { setMsg(`Could not read the sheet: ${e.message || e}`); }
    if (fileRef.current) fileRef.current.value = '';
  };
  const save = async () => {
    setBusy(true);
    try { const j = await api.budgetAttSave(draft.att.month, draft.att, draft.file); setAtt(j.att); setDraft(null); setMsg(`Saved — ${draft.file} (${dmy(j.att.from)} to ${dmy(j.att.to)}, ${j.att.people} people)`); }
    catch (e) { setMsg(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: Math.round(Number(v) || 0), s: 'int' }), D = (v) => ({ v: Number((Number(v) || 0).toFixed(1)), s: 'dec1' });
    downloadXlsx(buildXlsx([
      { name: 'Departments', freezeRow: 1, cols: [34, 30, 10, 12, 10, 10, 12, 12, 14, 14, 14, 14, 14].map((width) => ({ width })),
        rows: [['Budget department', 'Sheet group', 'People', 'Avg present', 'Plan people', 'Absent %', 'OT h', 'OT h budget', 'Wages ₹', 'OT ₹', 'Actual ₹', 'Budget ₹', 'Over / under ₹'].map(H),
          ...R.rows.map((r) => [C(r.inBudget ? r.name : `${r.name} — not in budget`), C(r.sheet.join(', ')), N(r.heads), D(r.avgP), N(r.planHc), D(r.absPct), N(r.a.ot), N(r.otBudget), N(r.a.wage), N(r.a.otRs), N(r.actual), N(r.budget), r.inBudget ? N(r.variance) : C('—')])] },
      { name: 'Day by day', freezeRow: 1, cols: [12, 6, 10, 10, 14, 14].map((width) => ({ width })),
        rows: [['Date', 'Day', 'Present', 'OT h', 'Actual ₹', 'Budget ₹'].map(H), ...R.daily.map((d) => [C(d.date), C(d.work ? wd(d.date) : `${wd(d.date)} (off)`), D(d.p), N(d.ot), N(d.rs), N(d.budget)])] },
    ]), `Budget_vs_attendance_${monthLabel(shown.month || month)}.xlsx`);
  };

  if (att === undefined) return <div className="p-3 text-fs-13 text-slate-500">Reading the attendance sheet…</div>;
  const t = R?.t;
  const over = t && t.variance > 0;
  const missing = R ? (plan?.depts || []).filter((d) => !R.rows.some((r) => r.depts.includes(d))) : [];
  const maxRs = R ? Math.max(1, ...R.daily.map((d) => Math.max(d.rs, d.budget))) : 1;

  return (
    <div className="flex flex-col gap-3" data-testid="bd-att">
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <b className="text-fs-14" style={{ color: NAVY }}>Actual from the attendance sheet</b>
        {shown ? <span className="text-fs-12 text-slate-600">{draft ? <b style={{ color: '#B45309' }}>Not saved yet · </b> : null}{draft?.file || att?.file || 'sheet'} · {dmy(shown.from)} to {dmy(shown.to)} · {i0(shown.people)} people{!draft && att?.at ? ` · uploaded ${att.at.slice(0, 16)} by ${att.by}` : ''}</span>
          : <span className="text-fs-12 text-slate-500">No sheet for {monthLabel(month)} yet.</span>}
        <span className="ml-auto flex flex-wrap gap-1.5">
          {canUpload && <>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="Attendance sheet file" data-testid="bd-att-file" />
            {!draft && <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: NAVY }}><Upload size={14} /> Upload attendance sheet</button>}
            {draft && <button type="button" disabled={busy} onClick={save} className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white disabled:opacity-60" style={{ background: GREEN }} data-testid="bd-att-save">{busy ? 'Saving…' : `Save for ${monthLabel(draft.att.month)}`}</button>}
            {draft && <button type="button" onClick={() => setDraft(null)} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><X size={14} /> Cancel</button>}
          </>}
          {R && <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: '#107C41' }}><Download size={14} /> Excel</button>}
        </span>
      </section>
      {msg && <div role="status" className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-fs-13 font-semibold text-slate-700">{msg}</div>}
      {!R ? (
        <section className={`${card} text-fs-13 text-slate-600`}>
          Upload the month's attendance sheet (the HR muster: PAYCODE, NAME, COMPANY, DEPT, SUB-DEPT, CADRE and for every day DATE, SHIFT, IN, OUT, TOTAL, STATUS, OT).
          Only the head counts are kept — no names. Every budget department is then set against it: people present, absent %, OT hours and ₹.
        </section>
      ) : (<>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))' }}>
          <Tile label={`Budget · ${t.workDays} working days`} value={lakh(t.budget)} sub={`plan ${monthLabel(plan?.month || month)} · ${t.days} days in the sheet`} />
          <Tile label="Actual (attendance)" value={lakh(t.actualIn)} sub={`wages ${lakh(t.wage)} · OT ${lakh(t.otRs)}`} color={over ? RED : GREEN} />
          <Tile label="Over / under budget" value={`${sign(t.variance)}${lakh(Math.abs(t.variance))}`} sub={t.budget ? `${sign(t.variance)}${Math.abs((t.variance / t.budget) * 100).toFixed(1)}%` : '—'} color={over ? RED : GREEN} />
          <Tile label="People present a day" value={`${f1(t.avgP)} / ${i0(t.planHc)}`} sub="average of working days / plan" color="#0891B2" />
          <Tile label="OT hours" value={`${i0(t.ot)} / ${i0(t.otBudget)}`} sub="actual / budget of the working days" color={t.ot > t.otBudget ? RED : GREEN} />
          <Tile label="Absent" value={`${t.absPct.toFixed(1)}%`} sub={`${i0(t.mis)} punches missing (counted present)`} color={t.absPct > 10 ? '#D97706' : GREEN} />
        </div>

        <section className={card}>
          <div className="mb-1 text-fs-13 font-extrabold" style={{ color: NAVY }}>Day by day — actual ₹ against the budget of a working day</div>
          <div className="overflow-x-auto">
            <table className="border-collapse" data-testid="bd-att-days">
              <thead><tr><th className={`${th} text-left`} style={{ background: NAVY, color: '#fff' }}>Day</th>{R.daily.map((d) => <th key={d.date} className={th} style={{ background: d.work ? NAVY : '#94A3B8', color: '#fff', minWidth: 54 }}>{dmy(d.date)}<div className="text-fs-10 font-semibold" style={{ opacity: 0.85 }}>{wd(d.date)}</div></th>)}</tr></thead>
              <tbody>
                <tr><td className={`${td} font-bold`}>₹ (lakh)</td>{R.daily.map((d) => (
                  <td key={d.date} className={td} style={{ verticalAlign: 'bottom', height: 64, padding: '2px 6px' }} title={`Actual ₹${i0(d.rs)} · budget ₹${i0(d.budget)}`}>
                    <div className="flex items-end justify-center gap-0.5" style={{ height: 46 }}>
                      <span style={{ width: 9, height: `${(d.rs / maxRs) * 100}%`, background: d.budget && d.rs > d.budget ? RED : GREEN, borderRadius: 2 }} />
                      <span style={{ width: 9, height: `${(d.budget / maxRs) * 100}%`, background: '#CBD5E1', borderRadius: 2 }} />
                    </div>
                    <div className="text-center text-fs-11 font-bold tabular-nums">{L2(d.rs)}</div>
                  </td>))}</tr>
                <tr><td className={`${td} font-bold`}>Present</td>{R.daily.map((d) => <td key={d.date} className={`${td} text-center tabular-nums`}>{i0(d.p)}</td>)}</tr>
                <tr><td className={`${td} font-bold`}>OT h</td>{R.daily.map((d) => <td key={d.date} className={`${td} text-center tabular-nums`}>{i0(d.ot)}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <div className="mt-1 flex flex-wrap gap-3 text-fs-11 text-slate-500"><span><b style={{ color: GREEN }}>■</b> actual within budget</span><span><b style={{ color: RED }}>■</b> actual over budget</span><span><b style={{ color: '#CBD5E1' }}>■</b> budget of a working day</span><span>grey day = not a working day (fewer than 30% of the people)</span></div>
        </section>

        <section className={card}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="bd-att-table">
              <thead><tr style={{ background: NAVY, color: '#fff' }}>{['Budget department', 'People in sheet', 'Present a day / plan', 'Absent %', 'OT h / budget', 'Wages ₹', 'OT ₹', 'Actual ₹', 'Budget ₹', 'Over / under ₹'].map((h, k) => <th key={h} className={`${th} ${k ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>
                {R.rows.map((r, i) => {
                  const on = open === r.key; const ov = r.inBudget && r.variance > 0.5;
                  return (
                    <React.Fragment key={r.key}>
                      <tr className="cursor-pointer hover:bg-sky-50" style={{ background: on ? '#EFF6FF' : i % 2 ? '#FAFBFC' : '#fff' }} onClick={() => setOpen(on ? null : r.key)}>
                        <td className={td}><b>{r.name}</b>{!r.inBudget && <span className="ml-1 rounded px-1 text-fs-11 font-bold" style={{ background: '#FEF3C7', color: '#92400E' }}>not in budget</span>}<div className="text-fs-11 text-slate-500">{r.sheet.join(' + ')}</div></td>
                        <td className={`${td} text-right tabular-nums`}>{i0(r.heads)}</td>
                        <td className={`${td} text-right tabular-nums`} style={{ color: r.inBudget && r.avgP > r.planHc ? RED : undefined }}>{f1(r.avgP)} / {r.inBudget ? i0(r.planHc) : '—'}</td>
                        <td className={`${td} text-right tabular-nums`} style={{ color: r.absPct > 10 ? '#B45309' : undefined }}>{r.absPct.toFixed(1)}</td>
                        <td className={`${td} text-right tabular-nums`} style={{ color: r.inBudget && r.a.ot > r.otBudget ? RED : undefined }}>{i0(r.a.ot)} / {r.inBudget ? i0(r.otBudget) : '—'}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(r.a.wage)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(r.a.otRs)}</td>
                        <td className={`${td} text-right font-bold tabular-nums`}>{i0(r.actual)}</td>
                        <td className={`${td} text-right tabular-nums`}>{r.inBudget ? i0(r.budget) : '—'}</td>
                        <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: !r.inBudget ? '#94A3B8' : ov ? RED : GREEN }}>{r.inBudget ? `${sign(r.variance)}${i0(Math.abs(r.variance))}` : '—'}</td>
                      </tr>
                      {on && (
                        <tr><td colSpan={10} className="border border-sky-200 bg-sky-50/60 p-2">
                          <div className="flex flex-wrap gap-3">
                            <table className="border-collapse bg-white text-fs-12">
                              <thead><tr className="bg-slate-100">{['Category', 'People', 'Man-days present', 'Absent days', 'OT h', '₹'].map((h) => <th key={h} className="border border-slate-200 px-2 py-1 text-left">{h}</th>)}</tr></thead>
                              <tbody>{Object.entries(r.cats).map(([c, o]) => <tr key={c}><td className="border border-slate-200 px-2 py-1 font-bold">{c}</td><td className="border border-slate-200 px-2 py-1 text-right">{i0(o.heads)}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(o.p)}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(o.a)}</td><td className="border border-slate-200 px-2 py-1 text-right">{i0(o.ot)}</td><td className="border border-slate-200 px-2 py-1 text-right font-bold">{i0(o.rs)}</td></tr>)}</tbody>
                            </table>
                            <table className="border-collapse bg-white text-fs-12">
                              <thead><tr className="bg-slate-100"><th className="border border-slate-200 px-2 py-1 text-left">Day</th>{R.daily.map((d) => <th key={d.date} className="border border-slate-200 px-1 py-1" style={{ color: d.work ? undefined : '#94A3B8' }}>{dmy(d.date)}</th>)}</tr></thead>
                              <tbody>
                                <tr><td className="border border-slate-200 px-2 py-1 font-bold">Present</td>{R.daily.map((d) => <td key={d.date} className="border border-slate-200 px-1 py-1 text-right">{i0(r.byDay[d.date]?.p)}</td>)}</tr>
                                <tr><td className="border border-slate-200 px-2 py-1 font-bold">OT h</td>{R.daily.map((d) => <td key={d.date} className="border border-slate-200 px-1 py-1 text-right">{i0(r.byDay[d.date]?.ot)}</td>)}</tr>
                                <tr><td className="border border-slate-200 px-2 py-1 font-bold">₹</td>{R.daily.map((d) => { const v = r.byDay[d.date]?.rs || 0; return <td key={d.date} className="border border-slate-200 px-1 py-1 text-right font-bold" style={{ color: r.inBudget && d.work && v > r.bDay ? RED : undefined }}>{i0(v)}</td>; })}</tr>
                              </tbody>
                            </table>
                          </div>
                          <div className="mt-1 text-fs-11 text-slate-500">{r.inBudget ? `Budget a working day ₹${i0(r.bDay)} · plan ${i0(r.planHc)} people, ${i0(r.planOtDay)} OT h a day` : 'No budget department for this group — its ₹ is shown but not in the totals.'}</div>
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
                <tr style={{ background: '#E8EEF7' }}>
                  <td className={`${td} font-extrabold`}>Total (budget departments)</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.people)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{f1(t.avgP)} / {i0(t.planHc)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{t.absPct.toFixed(1)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.ot)} / {i0(t.otBudget)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.wage)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.otRs)}</td>
                  <td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.actualIn)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.budget)}</td>
                  <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: over ? RED : GREEN }}>{sign(t.variance)}{i0(Math.abs(t.variance))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-col gap-0.5 text-fs-12 text-slate-600">
            <span>Actual ₹ = man-days present × the category's day wage (wage ÷ days of the budget) + OT hours × OT rate ÷ days ÷ 8 × the OT multiple. Category: Team Lease by company, else by cadre (highly skilled = Skilled).</span>
            <span>P-P = 1 day, P-A / A-P = half a day, MIS (punch missing, came in) = present, A-A = absent, OFF = weekly off. Budget = budget of a working day × {t.workDays} working days.</span>
            {t.notIn.length > 0 && <span>Not in the budget: {t.notIn.map((r) => r.name).join(', ')} — ₹{i0(t.unmappedRs)} shown, not in the totals.</span>}
            {missing.length > 0 && <span>Budget departments with nobody in the sheet: {missing.map((d) => d.name).join(', ')}.</span>}
          </div>
        </section>
      </>)}
    </div>
  );
}
