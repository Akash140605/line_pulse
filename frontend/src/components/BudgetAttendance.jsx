import { niceTicks } from '../utils/axisTicks';
import { ddt } from '../utils/fmt';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { api } from '../api';
import { readSheetFile } from '../utils/sheetRead';
import { parseMuster, attVsBudget, attOfPersons, placePersons, bySkill, packPersons, unpackPersons, cutAtt, cutPersons, partialOf, markPartial } from '../utils/attendance';
import { PartialNote } from './BudgetHead';
import { rulesAtt, hrRates, SHIFT_SEED } from '../utils/shiftRules';
import { monthLabel, lakh } from '../utils/budget';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { misPersons } from '../utils/mis';
import useMis from './useMis';
import useBoxWidth from '../hooks/useBoxWidth';
import BudgetSheetView from './BudgetSheetView';
import { i0, f1, dm as dmy, wd2 as wd } from '../utils/fmt';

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
const sign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}`;

/** a thin bar: value of max, coloured */
export function Bar({ v, max, color, h = 8, bg = "#E8EEF5" }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
  return <div style={{ height: h, borderRadius: h, background: bg, overflow: 'hidden' }}><div style={{ width: `${w}%`, height: h, borderRadius: h, background: color, transition: 'width .6s ease' }} /></div>;
}

/** small KPI card with a bar of actual against plan */
function Kpi({ label, value, of, sub, color = NAVY, bar = null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-white px-3 py-2.5 shadow-sm" style={{ border: '1px solid #DCE3EC' }}>
      <div className="text-fs-11 font-bold uppercase text-slate-500" style={{ letterSpacing: '.03em' }}>{label}</div>
      <div className="flex items-baseline gap-1"><span className="text-fs-20 font-extrabold tabular-nums" style={{ color }}>{value}</span>{of != null && <span className="text-fs-13 font-semibold text-slate-500">/ {of}</span>}</div>
      {bar}
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

/** day by day: actual ₹ bars (green within, red over the day's budget), the budget of every day as a dashed line. 29-12-2026 (plant: "Sunday ko alag se kyu aa raha hai"): a Sunday is a day like the others, against the budget of the departments that run on it; grey only without any budget */
export function DayChart({ daily, height = 300 }) {
  const [ref, bw0] = useBoxWidth(900);
  const n = daily.length || 1;
  const W = Math.max(bw0, 70 + n * 30), H = height;
  const flat = (W - 86) / n >= 62;   // room for ₹ 3,31,550 across a bar; else the figure stands upright
  const P = { l: 74, r: 12, t: flat ? 34 : 80, b: 40 };
  const top = Math.max(1, ...daily.map((d) => Math.max(d.rs, d.budget))), nice = niceTicks(top);   // 31-12-2026: round steps on the axis
  const max = Math.max(nice.top, top * 1.06);
  const step = (W - P.l - P.r) / n, bw = Math.min(38, step * 0.66);
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const ticks = nice.ticks;
  const fs = step >= 34 ? 12 : step >= 26 ? 11 : 10;
  return (
    <div ref={ref} style={{ width: '100%', overflowX: W > bw0 ? 'auto' : 'hidden' }}>
      <svg width={W} height={H} style={{ display: 'block' }} role="img" aria-label="Actual rupees a day against the budget of a working day">
        {ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#EEF2F7" /><text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748B">{i0(v)}</text></g>)}
        <text x={P.l} y={14} fontSize="12" fontWeight="700" fill="#64748B">₹</text>
        {daily.map((d, i) => {
          const x = P.l + i * step + (step - bw) / 2;
          const has = d.budget > 0, over = has && d.rs > d.budget;
          return (
            <g key={d.date}>
              <title>{`${dmy(d.date)} ${wd(d.date)} · actual ₹ ${i0(d.rs)}${has ? ` · budget ₹ ${i0(d.budget)}${d.work ? '' : ' (the departments that run 7 days)'}` : ' · no budget on this day'} · ${i0(d.p)} present · ${i0(d.ot)} OT h`}</title>
              <rect x={x} y={y(d.rs)} width={bw} height={Math.max(0, H - P.b - y(d.rs))} rx="4" fill={!has ? '#CBD5E1' : over ? RED : GREEN} />
              <text x={x + bw / 2} y={H - P.b + 16} textAnchor="middle" fontSize={fs + 1} fontWeight="800" fill={has ? '#1F2937' : '#94A3B8'}>{d.date.slice(8, 10)}</text>
              <text x={x + bw / 2} y={H - P.b + 30} textAnchor="middle" fontSize={fs - 1} fill={has ? '#64748B' : '#94A3B8'}>{wd(d.date)}</text>
              {has && <line x1={P.l + i * step + 1} x2={P.l + (i + 1) * step - 1} y1={y(d.budget)} y2={y(d.budget)} stroke={NAVY} strokeWidth="2" strokeDasharray="6 4" opacity="0.85" />}
              {/* after the budget line, so its dashes never run through the figure */}
              {d.rs > 0 && <text transform={flat ? `translate(${x + bw / 2},${y(d.rs) - 6})` : `translate(${x + bw / 2 + 4},${y(d.rs) - 6}) rotate(-90)`} textAnchor={flat ? 'middle' : 'start'} fontSize={fs + 1} fontWeight="800" stroke="#fff" strokeWidth="4" paintOrder="stroke" fill={over ? RED : '#1F2937'}>{i0(d.rs)}</text>}
            </g>
          );
        })}
        
      </svg>
    </div>
  );
}

const CAT_COL = { Unskilled: '#1F4E8C', Semiskilled: '#0891B2', Skilled: '#7C3AED', 'Team Lease': '#D97706' };

export default function BudgetAttendance({ month, plan, canUpload: canUpload0 = true, onMonth, range = null, onLast = null, clearRange = null }) {
  const canUpload = false && canUpload0;   // 26-12-2026 (plant: "ek jagah se attendance sheet upload hogi"): only in Attendance & people
  const [att, setAtt] = useState(undefined);   // undefined = loading, null = none
  const [draft, setDraft] = useState(null);    // { att, file } read, not saved yet
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null);
  const [sort, setSort] = useState('sl');
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => { setAtt(undefined); setDraft((d) => (d && d.att.month === month ? d : null)); api.budgetAtt(month).then((j) => setAtt(j?.att || null)).catch((e) => { setAtt(null); setMsg(e.message || String(e)); }); }, [month]);
  const full = draft?.att || att;
  const shown = useMemo(() => cutAtt(full, range), [full, range]);   // 26-12-2026: the days of the date range
  // 21-12-2026 (plant: "rules … punch hai sb lga kr tb budget vs actual do, jo rules se ot change hoga"): the actual from every
  // person's punches by the shift rules (default), or from the sheet's own STATUS / OT columns
  // 26-12-2026 (plant: "yeh do do kya hai"): one actual only — the punches by the shift rules; the sheet's own figure stays in the strip below
  const [savedP, setSavedP] = useState(null);
  const [rules, setRules] = useState(undefined);
  const shifts = rules?.shifts?.length ? rules.shifts : SHIFT_SEED;
  useEffect(() => { api.budgetRules().then((j) => setRules(j?.rules || null)).catch(() => setRules(null)); }, []);
  useEffect(() => { setSavedP(null); api.budgetAttP(month).then((j) => setSavedP(unpackPersons(j.rows, j.dates))).catch(() => setSavedP([])); }, [month, att]);
  const [people, setPeople] = useState(null);   // 26-12-2026: every person in the department of the people list
  useEffect(() => { api.budgetPeople().then((j) => setPeople(j?.people || {})).catch(() => setPeople({})); }, []);
  const [mis] = useMis(month);   // 26-12-2026: HR's MIS uploaded → every person's ₹ as the MIS
  const sheetP = useMemo(() => (savedP && people && plan && rules !== undefined ? placePersons(savedP, people, plan, hrRates(rules, plan.pct)) : null), [savedP, people, plan, rules]);
  const persons = useMemo(() => (!sheetP || mis === undefined ? null : mis ? placePersons(misPersons(savedP, { month, people, mis }), people, plan, hrRates(rules, plan.pct)) : sheetP), [sheetP, mis, savedP, people, plan, rules, month]);
  const placed = useMemo(() => (full && persons?.length ? cutAtt(attOfPersons(full, persons), range) : null), [full, persons, range]);
  const RA = useMemo(() => { if (!full || !persons?.length) return null; const x = rulesAtt(full, sheetP, shifts, range ? { range } : {}); return range ? { ...x, att: cutAtt({ ...x.att, workDays: placed.workDays, rotG: placed.rotG }, range) } : x; }, [full, persons, sheetP, shifts, range, placed]);
  const RS = useMemo(() => (shown && persons ? attVsBudget(placed || shown, plan) : null), [shown, plan, persons, placed]);
  const RR = useMemo(() => (RA ? attVsBudget({ ...RA.att, placed: true }, plan) : null), [RA, plan]);
  const R = mis ? RS : RR || RS;
  // 28-12-2026: the budget sheet table by the skill of the attendance sheet — the same people, days and ₹
  const RK = useMemo(() => {
    if (!full || !persons?.length || !plan) return null;
    if (mis || !RA) return attVsBudget(cutAtt(attOfPersons(full, bySkill(persons)), range), plan);
    const x = rulesAtt(full, bySkill(sheetP), shifts, range ? { range } : {}); return attVsBudget({ ...(range ? cutAtt({ ...x.att, workDays: placed.workDays, rotG: placed.rotG }, range) : x.att), placed: true }, plan);
  }, [full, persons, sheetP, RA, mis, plan, shifts, range, placed]);
  const partialAll = useMemo(() => partialOf(savedP), [savedP]); const partial = partialAll.filter((x) => !range || (x.date >= range.from && x.date <= range.to));
  const whyP = useMemo(() => (draft || !persons?.length ? null : markPartial(cutPersons(mis || !RA ? persons : RA.persons, range), partialAll)), [draft, persons, mis, RA, range, partialAll]);   // 28-12-2026: the same people and ₹ as the table
  useEffect(() => { onLast?.((att?.dates || []).filter((d) => !partialAll.some((x) => x.date === d)).pop() || att?.to || null); }, [att, partialAll]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showCh, setShowCh] = useState(false);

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
    try { const { persons, ...head } = draft.att; const j = await api.budgetAttSave(draft.att.month, head, draft.file, packPersons(draft.att), draft.att.dates); setAtt(j.att); setDraft(null); setMsg(`Saved — ${draft.file} (${dmy(j.att.from)} to ${dmy(j.att.to)}, ${j.att.people} people)`); }
    catch (e) { setMsg(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: Math.round(Number(v) || 0), s: 'int' }), D = (v) => ({ v: Number((Number(v) || 0).toFixed(1)), s: 'dec1' });
    downloadXlsx(buildXlsx([
      { name: 'Departments', freezeRow: 1, cols: [44, 8, 10, 12, 10, 10, 12, 12, 14, 14, 14, 14, 14].map((width) => ({ width })),
        rows: [['Budget department', 'Sl. No.', 'People', 'Avg present', 'Plan people', 'Absent %', 'OT h', 'OT h budget', 'Wages ₹', 'OT ₹', 'Actual ₹', 'Budget ₹', 'Over / under ₹'].map(H),
          ...R.rows.map((r) => [C(r.inBudget ? r.name : `${r.name} — not in budget`), N(r.sl), N(r.heads), D(r.avgP), N(r.planHc), D(r.short.pct), N(r.a.ot), N(r.otBudget), N(r.a.wage), N(r.a.otRs), N(r.actual), N(r.budget), r.inBudget ? N(r.variance) : C('—')])] },
      { name: 'Day by day', freezeRow: 1, cols: [12, 6, 10, 10, 14, 14].map((width) => ({ width })),
        rows: [['Date', 'Day', 'Present', 'OT h', 'Actual ₹', 'Budget ₹'].map(H), ...R.daily.map((d) => [C(d.date), C(d.work ? wd(d.date) : `${wd(d.date)} (off)`), D(d.p), N(d.ot), N(d.rs), N(d.budget)])] },
    ]), `Budget_vs_attendance_${monthLabel(shown.month || month)}${range ? `_${range.from.slice(8)}-${range.to.slice(8)}` : ''}.xlsx`);
  };

  if (att === undefined || (att && !persons)) return <div className="p-3 text-fs-13 text-slate-500">Reading the attendance sheet…</div>;
  if (range && full && !shown?.dates?.length) return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900" data-testid="bd-range-none">No attendance from {dmy(range.from)} to {dmy(range.to)} — the sheet has {dmy(full.from)} to {dmy(full.to)}. {clearRange && <button type="button" onClick={clearRange} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: NAVY }}>Full month</button>}</div>);
  const t = R?.t;
  const over = t && t.variance > 0;
  const missing = R ? (plan?.depts || []).filter((d) => !R.rows.some((r) => r.depts.includes(d))) : [];
  const used = t && t.budget ? t.actualIn / t.budget : 0;
  const inRows = R ? R.rows.filter((r) => r.inBudget) : [];
  const sorted = [...inRows].sort((a, b) => (sort === 'sl' ? a.sl - b.sl : sort === 'var' ? b.variance - a.variance : sort === 'actual' ? b.actual - a.actual : sort === 'abs' ? b.short.pct - a.short.pct : a.name.localeCompare(b.name)));
  const outRows = R ? R.rows.filter((r) => !r.inBudget) : [];
  const overs = [...inRows].filter((r) => r.variance > 0).sort((a, b) => b.variance - a.variance).slice(0, 4);
  const saves = [...inRows].filter((r) => r.variance < 0).sort((a, b) => a.variance - b.variance).slice(0, 4);
  const maxVar = Math.max(1, ...inRows.map((r) => Math.abs(r.variance)));
  const catTot = t ? Object.values(t.cats).reduce((s2, o) => s2 + o.rs, 0) : 0;
  const onDrop = (e) => { e.preventDefault(); setDrag(false); if (canUpload) pick(e.dataTransfer?.files?.[0]); };
  const dragProps = canUpload ? { onDragOver: (e) => { e.preventDefault(); setDrag(true); }, onDragLeave: () => setDrag(false), onDrop } : {};

  return (
    <div className="flex flex-col gap-3" data-testid="bd-att" {...dragProps} style={drag ? { outline: `3px dashed ${NAVY}`, outlineOffset: 4, borderRadius: 12 } : undefined}>
      {canUpload && <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="Attendance sheet file" data-testid="bd-att-file" />}

      {/* hero: budget vs actual of the period */}
      <section className="overflow-hidden rounded-2xl text-white shadow-md" style={{ background: 'linear-gradient(120deg,#0B2545 0%,#1F4E8C 70%,#2E6BB8 100%)' }}>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <span className="text-fs-16 font-extrabold">Budget vs actual · attendance</span>
          {shown && <span className="rounded-md px-2 py-0.5 text-fs-12 font-bold" style={{ background: 'rgba(255,255,255,.16)' }}>{dmy(R?.daily[0]?.date || shown.from)} – {dmy(R?.daily[R.daily.length - 1]?.date || shown.to)} · {i0(shown.people)} people{t ? ` · ${t.workDays} working days` : ''}</span>}
          {draft && <span className="rounded-md px-2 py-0.5 text-fs-12 font-extrabold" style={{ background: '#FCD34D', color: '#78350F' }}>Not saved yet</span>}
          <span className="ml-auto flex flex-wrap gap-1.5">
            {canUpload && !draft && <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold" style={{ background: '#fff', color: NAVY }}><Upload size={14} /> {shown ? 'Upload new sheet' : 'Upload attendance sheet'}</button>}
            {draft && <button type="button" disabled={busy} onClick={save} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold text-white disabled:opacity-60" style={{ background: GREEN }} data-testid="bd-att-save">{busy ? 'Saving…' : `Save for ${monthLabel(draft.att.month)}`}</button>}
            {draft && <button type="button" onClick={() => setDraft(null)} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-fs-13 font-bold" style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.35)' }}><X size={14} /> Cancel</button>}
            {R && <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold text-white" style={{ background: '#107C41' }}><Download size={14} /> Excel</button>}
          </span>
        </div>
        {R ? (
          <div className="grid gap-3 px-4 pb-4 pt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))' }}>
            {[['Budget', lakh(t.budget), `${t.workDays} working days · plan ${monthLabel(plan?.month || month)}`, '#fff'],
              ['Actual', lakh(t.actualIn), `wages ${lakh(t.wage)} · OT ${lakh(t.otRs)}`, '#fff'],
              [over ? 'Over budget' : 'Under budget', `${sign(t.variance)}${lakh(Math.abs(t.variance))}`, t.budget ? `${sign(t.variance)}${Math.abs((t.variance / t.budget) * 100).toFixed(1)}% of the budget` : '—', over ? '#FCA5A5' : '#86EFAC']].map(([k, v, sb, c]) => (
              <div key={k} className="min-w-0">
                <div className="text-fs-12 font-bold uppercase" style={{ opacity: 0.8, letterSpacing: '.04em' }}>{k}</div>
                <div className="font-extrabold tabular-nums" style={{ fontSize: 30, lineHeight: 1.1, color: c, whiteSpace: 'nowrap' }}>{v}</div>
                <div className="text-fs-12" style={{ opacity: 0.85 }}>{sb}</div>
              </div>))}
            <div style={{ gridColumn: '1 / -1' }}>
              <div className="mb-1 flex justify-between text-fs-12 font-bold" style={{ opacity: 0.9 }}><span>Budget used</span><span>{(used * 100).toFixed(1)}%</span></div>
              <div style={{ position: 'relative', height: 14, borderRadius: 14, background: 'rgba(255,255,255,.18)' }}>
                <div style={{ width: `${Math.min(100, used * 100)}%`, height: 14, borderRadius: 14, background: over ? 'linear-gradient(90deg,#F87171,#DC2626)' : 'linear-gradient(90deg,#4ADE80,#16A34A)', transition: 'width .8s ease' }} />
                <div style={{ position: 'absolute', left: '100%', top: -3, width: 2, height: 20, background: '#fff', transform: 'translateX(-2px)' }} />
              </div>
            </div>
          </div>
        ) : (
          <div className="px-4 pb-4 pt-2">
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page: 'bdentry' } }))} className="flex w-full flex-col items-center gap-1 rounded-xl px-4 py-8 text-center" style={{ border: '2px dashed rgba(255,255,255,.5)', background: 'rgba(255,255,255,.06)' }}>
              <Upload size={26} aria-hidden /><b className="text-fs-15">No attendance sheet for this month — upload it in Attendance & people</b>
            </button>
          </div>
        )}
      </section>
      <PartialNote days={partial} />
      {msg && <div role="status" className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-fs-13 font-semibold text-slate-700">{msg}</div>}

      {R && (<>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}>
          <Kpi label="People present a day" value={f1(t.avgP)} of={i0(t.planHc)} color={t.avgP > t.planHc ? RED : NAVY} bar={<Bar v={t.avgP} max={Math.max(t.avgP, t.planHc)} color={t.avgP > t.planHc ? RED : '#1F4E8C'} />} sub="average of the working days / plan" />
          <Kpi label="OT hours" value={i0(t.ot)} of={i0(t.otBudget)} color={t.ot > t.otBudget ? RED : GREEN} bar={<Bar v={t.ot} max={Math.max(t.ot, t.otBudget)} color={t.ot > t.otBudget ? RED : GREEN} />} sub={`OT ${lakh(t.otRs)} · ${t.wage + t.otRs ? ((t.otRs / (t.wage + t.otRs)) * 100).toFixed(0) : 0}% of the cost`} />
          <Kpi label="Absent" value={`${t.short.pct.toFixed(1)}%`} color={t.short.pct > 10 ? '#B45309' : GREEN} bar={<Bar v={t.short.pct} max={30} color={t.short.pct > 10 ? '#F59E0B' : GREEN} />} sub={`${i0(t.short.days)} man-days short of the plan`} />
          <Kpi label="Man-days present" value={i0(t.manDays)} of={i0(t.planManDays)} color={NAVY} bar={<Bar v={t.manDays} max={Math.max(t.manDays, t.planManDays)} color="#0891B2" />} sub={`${i0(t.mis)} punches missing, counted present`} />
        </div>

        {RA && RR && RS && (() => {
          const d = RA.diff; const dRs = RR.t.actualIn - RS.t.actualIn; const dOt = d.otRules - d.otSheet;
          const notUsed = [...RA.fit.entries()].filter(([k, f]) => k && !f.inMaster && !f.used);
          return (
            <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="bd-att-rules">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <b className="text-fs-15" style={{ color: NAVY }}>Check: shift rules vs the sheet's own OT</b>
                <span className="text-fs-13">OT <b>{i0(d.otSheet)} h</b> in the sheet → <b>{i0(d.otRules)} h</b> by the rules <b style={{ color: dOt > 0 ? RED : GREEN }}>({sign(dOt)}{f1(Math.abs(dOt))} h)</b></span>
                {mis ? <span className="text-fs-13">Actual ₹ by the MIS formulas on the attendance sheet (Budget → MIS → Formulas)</span> : <span className="text-fs-13">Actual <b>{lakh(RS.t.actualIn)}</b> → <b>{lakh(RR.t.actualIn)}</b> <b style={{ color: dRs > 0 ? RED : GREEN }}>({sign(dRs)}{lakh(Math.abs(dRs))})</b></span>}
                <span className="text-fs-13">Status as the sheet on <b>{d.days ? ((d.stSame / d.days) * 100).toFixed(1) : 0}%</b> of {i0(d.days)} person-days · <b>{i0(d.rows.length)}</b> days differ</span>
                <button type="button" onClick={() => setShowCh((v) => !v)} className="ml-auto h-8 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold" style={{ color: NAVY }}>{showCh ? 'Hide the days' : 'Show the days that differ'}</button>
              </div>
              <div className="mt-1 text-fs-11 text-slate-500">Rules: OT only after 45 min past the shift end, then to the nearest half hour; P-P on 7:30 h worked and within 30 min late; Sunday / holiday worked = all hours OT. More up: days the sheet gave less OT than the punches earn (e.g. a Sunday worked with 0 OT in the sheet). {notUsed.length ? `Shift codes kept as the sheet (their time could not be found from the punches): ${notUsed.map(([k]) => k).join(', ')}.` : ''}</div>
              {showCh && (
                <div className="mt-2 overflow-x-auto" style={{ maxHeight: 420, overflowY: 'auto' }}>
                  <table className="w-full border-collapse text-fs-12">
                    <thead style={{ position: 'sticky', top: 0 }}><tr>{['Date', 'Code', 'Name', 'Department', 'Shift', 'In', 'Out', 'Sheet', 'Rules', 'OT change'].map((h) => <th key={h} className="px-2 py-1.5 text-left" style={{ background: NAVY, color: '#fff' }}>{h}</th>)}</tr></thead>
                    <tbody>{d.rows.slice(0, 400).map((r, k) => { const dv = r.rules[1] - r.sheet[1]; return (
                      <tr key={`${r.c}|${r.date}`} style={{ background: k % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                        <td className="px-2 py-1 tabular-nums">{dmy(r.date)} {wd(r.date)}</td><td className="px-2 py-1">{r.c}</td><td className="px-2 py-1 font-semibold">{r.n}</td><td className="px-2 py-1 text-slate-600">{r.s}</td>
                        <td className="px-2 py-1">{r.shift}</td><td className="px-2 py-1 tabular-nums">{r.in || '—'}</td><td className="px-2 py-1 tabular-nums">{r.out || '—'}</td>
                        <td className="px-2 py-1 tabular-nums">{r.sheet[0]} · {r.sheet[1]} h</td><td className="px-2 py-1 font-bold tabular-nums">{r.rules[0]} · {r.rules[1]} h</td>
                        <td className="px-2 py-1 font-extrabold tabular-nums" style={{ color: dv > 0 ? RED : dv < 0 ? GREEN : '#64748B' }}>{dv ? `${sign(dv)}${Math.abs(dv)} h` : '—'}</td>
                      </tr>); })}</tbody>
                  </table>
                  {d.rows.length > 400 && <div className="p-1 text-fs-11 text-slate-500">First 400 of {i0(d.rows.length)} (largest OT change first).</div>}
                </div>
              )}
            </section>
          );
        })()}
        <BudgetSheetView R={RK || R} plan={plan} month={shown.month || month} src={mis ? 'mis' : RR ? 'rules' : 'sheet'} persons={whyP} dates={R.daily.map((d) => d.date)} />

        <div className="flex flex-wrap gap-3">
          <section className={`${card} min-w-0`} style={{ flex: '2 1 560px' }}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <b className="text-fs-14" style={{ color: NAVY }}>Day by day</b>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-fs-11 text-slate-500">
                <span>actual ₹ a day</span><span><b style={{ color: GREEN }}>■</b> within budget</span><span><b style={{ color: RED }}>■</b> over</span>{R.daily.some((d) => !(d.budget > 0)) && <span><b style={{ color: '#CBD5E1' }}>■</b> no budget on this day</span>}
                {R.daily.find((d) => d.work) && <span style={{ color: NAVY, fontWeight: 700 }}>– – budget of the day: ₹ {i0(R.daily.find((d) => d.work).budget)}{(() => { const x = R.daily.find((d) => !d.work && d.budget > 0); return x ? `, on a Sunday ₹ ${i0(x.budget)}` : ''; })()}</span>}
              </span>
            </div>
            <DayChart daily={R.daily} />
          </section>
          <section className={`${card} flex min-w-0 flex-col gap-3`} style={{ flex: '1 1 320px' }}>
            <div>
              <b className="text-fs-14" style={{ color: NAVY }}>Where it went over / saved</b>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {[...overs, ...saves].map((r) => (
                  <div key={r.key} className="grid items-center gap-2 text-fs-12" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(30px,70px) 84px' }}>
                    <span className="lp-nopill truncate font-semibold text-slate-700" title={r.name}>{r.name}</span>
                    <Bar v={Math.abs(r.variance)} max={maxVar} color={r.variance > 0 ? RED : GREEN} h={7} />
                    <b className="text-right tabular-nums" style={{ color: r.variance > 0 ? RED : GREEN }}>{sign(r.variance)}{i0(Math.abs(r.variance))}</b>
                  </div>))}
              </div>
            </div>
            <div>
              <b className="text-fs-14" style={{ color: NAVY }}>By category</b>
              <div className="mt-1.5 flex h-3 overflow-hidden rounded-full">{Object.entries(t.cats).map(([c, o]) => <span key={c} title={`${c} ${lakh(o.rs)}`} style={{ width: `${catTot ? (o.rs / catTot) * 100 : 0}%`, background: CAT_COL[c] || '#64748B' }} />)}</div>
              <table className="mt-1.5 w-full text-fs-12">
                <tbody>{Object.entries(t.cats).sort((a2, b2) => b2[1].rs - a2[1].rs).map(([c, o]) => (
                  <tr key={c}><td className="py-0.5"><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: CAT_COL[c] || '#64748B', marginRight: 6 }} />{c}</td>
                    <td className="py-0.5 text-right tabular-nums text-slate-600" style={{ whiteSpace: 'nowrap' }}>{i0(o.heads)} ppl · {i0(o.ot)} OT h</td><td className="py-0.5 text-right font-bold tabular-nums">{lakh(o.rs)}</td></tr>))}</tbody>
              </table>
            </div>
          </section>
        </div>

        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <b className="text-fs-14" style={{ color: NAVY }}>Department by department</b>
            <span className="text-fs-11 text-slate-500">click a row for its categories and days</span>
            <span className="ml-auto inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Sort">
              {[['sl', 'Plan order'], ['var', 'Over / under'], ['actual', 'Actual ₹'], ['abs', 'Absent %'], ['name', 'Name']].map(([k, l]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} className="h-8 px-2.5 text-fs-12 font-bold" style={sort === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="bd-att-table">
              <thead><tr style={{ background: NAVY, color: '#fff' }}>{['Department', 'Present a day / plan', 'Absent %', 'OT h / budget', 'Actual ₹', 'Budget ₹', 'Budget used', 'Over / under ₹'].map((h, k) => <th key={h} className={`${th} ${k ? 'text-right' : 'text-left'}`} style={{ background: NAVY, color: '#fff' }}>{h}</th>)}</tr></thead>
              <tbody>
                {[...sorted, ...outRows].map((r, i) => {
                  const on = open === r.key; const ov = r.inBudget && r.variance > 0.5; const u = r.budget ? r.actual / r.budget : 0;
                  return (
                    <React.Fragment key={r.key}>
                      <tr className="cursor-pointer hover:bg-sky-50" style={{ background: on ? '#EFF6FF' : !r.inBudget ? '#FFFBEB' : i % 2 ? '#FAFBFC' : '#fff' }} onClick={() => setOpen(on ? null : r.key)}>
                        <td className={td} style={{ borderLeft: `4px solid ${!r.inBudget ? '#F59E0B' : ov ? RED : GREEN}` }}><b className="lp-nopill">{r.name}</b>{r.rot && <span className="ml-1 whitespace-nowrap rounded px-1 text-fs-11 font-bold" style={{ background: '#E0EAF8', color: NAVY }} title="Runs all 7 days: the weekly off goes round. Its budget counts the Sundays too. Change it in Budget plan → the department → Weekly off" data-testid="bd-rot">7 days</span>}{!r.inBudget && <span className="ml-1 rounded px-1 text-fs-11 font-bold" style={{ background: '#FEF3C7', color: '#92400E' }}>not in budget</span>}<div className="text-fs-11 text-slate-500">{i0(r.heads)} people</div></td>
                        <td className={`${td} text-right tabular-nums`} style={{ color: r.inBudget && r.avgP > r.planHc ? RED : undefined }}>{f1(r.avgP)} / {r.inBudget ? i0(r.planHc) : '—'}</td>
                        <td className={`${td} text-right tabular-nums`}><span className="rounded px-1.5 py-0.5 font-bold" style={{ background: r.short.pct > 20 ? '#FEE2E2' : r.short.pct > 10 ? '#FEF3C7' : '#DCFCE7', color: r.short.pct > 20 ? RED : r.short.pct > 10 ? '#92400E' : GREEN }}>{r.short.pct.toFixed(1)}</span></td>
                        <td className={`${td} text-right tabular-nums`} style={{ color: r.inBudget && r.a.ot > r.otBudget ? RED : undefined }}>{i0(r.a.ot)} / {r.inBudget ? i0(r.otBudget) : '—'}</td>
                        <td className={`${td} text-right font-bold tabular-nums`}>{i0(r.actual)}</td>
                        <td className={`${td} text-right tabular-nums text-slate-600`}>{r.inBudget ? i0(r.budget) : '—'}</td>
                        <td className={td} style={{ minWidth: 130 }}>{r.inBudget ? <div className="flex items-center gap-1.5"><div className="flex-1"><Bar v={Math.min(u, 1.5)} max={1.5} color={u > 1 ? RED : GREEN} h={7} /></div><span className="text-fs-11 font-bold tabular-nums" style={{ color: u > 1 ? RED : '#334155', minWidth: 34, textAlign: 'right' }}>{Math.round(u * 100)}%</span></div> : <span className="text-slate-400">—</span>}</td>
                        <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: !r.inBudget ? '#94A3B8' : ov ? RED : GREEN }}>{r.inBudget ? `${sign(r.variance)}${i0(Math.abs(r.variance))}` : '—'}</td>
                      </tr>
                      {on && (
                        <tr><td colSpan={8} className="border border-sky-200 bg-sky-50/60 p-2">
                          {/* width 0 + min-width 100%: the long day table scrolls inside, it does not widen the department table */}
                          <div style={{ width: 0, minWidth: '100%' }}>
                          <div className="flex flex-wrap gap-3">
                            <table className="border-collapse bg-white text-fs-12">
                              <thead><tr className="bg-slate-100">{['Category', 'People', 'Man-days present', 'Absent days', 'OT h', '₹'].map((h) => <th key={h} className="border border-slate-200 px-2 py-1 text-left">{h}</th>)}</tr></thead>
                              <tbody>{Object.entries(r.cats).map(([c, o]) => <tr key={c}><td className="border border-slate-200 px-2 py-1 font-bold"><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: CAT_COL[c] || '#64748B', marginRight: 5 }} />{c}</td><td className="border border-slate-200 px-2 py-1 text-right">{i0(o.heads)}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(o.p)}</td><td className="border border-slate-200 px-2 py-1 text-right">{f1(o.a)}</td><td className="border border-slate-200 px-2 py-1 text-right">{i0(o.ot)}</td><td className="border border-slate-200 px-2 py-1 text-right font-bold">{i0(o.rs)}</td></tr>)}</tbody>
                            </table>
                            <div className="min-w-0 overflow-x-auto">
                              <div className="mb-1 text-fs-12 font-extrabold" style={{ color: NAVY }}>Day by day — {r.name}</div>
                              <table className="border-collapse bg-white text-fs-12">
                                <thead><tr><th className="border border-slate-200 px-2 py-1 text-left" style={{ background: '#F1F5F9' }}>Day</th>{R.daily.map((d) => <th key={d.date} className="border border-slate-200 px-1.5 py-1 text-center" style={{ background: r.workSet.has(d.date) ? '#F1F5F9' : '#E2E8F0', color: r.workSet.has(d.date) ? '#1F2937' : '#64748B', minWidth: 52 }}>{dmy(d.date)}<div className="text-fs-10 font-semibold">{r.workSet.has(d.date) ? wd(d.date) : `${wd(d.date)} · off`}</div></th>)}</tr></thead>
                                <tbody>
                                  {[['People present', (b) => i0(b?.p), null],
                                    ['Absent (plan − present)', (b, d) => { const v = !r.workSet.has(d.date) ? 0 : r.inBudget ? Math.max(0, r.planHc - (r.rot ? b?.off || 0 : 0) - (b?.p || 0)) : b?.a || 0; return v ? f1(v) : '—'; }, RED],
                                    ['Came on weekly off (OT)', (b) => (b?.wo ? i0(b.wo) : '—'), '#6D28D9'],
                                    ['OT hours', (b) => (b?.ot ? i0(b.ot) : '—'), null]].map(([k, f, c]) => (
                                    <tr key={k}><td className="border border-slate-200 px-2 py-1 font-bold" style={{ whiteSpace: 'nowrap' }}>{k}</td>{R.daily.map((d) => <td key={d.date} className="border border-slate-200 px-1.5 py-1 text-right tabular-nums" style={{ background: r.workSet.has(d.date) ? undefined : '#F8FAFC', color: c || undefined }}>{f(r.byDay[d.date], d)}</td>)}</tr>))}
                                  <tr><td className="border border-slate-200 px-2 py-1 font-bold" style={{ whiteSpace: 'nowrap' }}>Cost ₹ <span className="font-normal text-slate-500">(budget {i0(r.bDay)})</span></td>{R.daily.map((d) => { const b = r.byDay[d.date]; const v = b?.rs || 0; const ov = r.inBudget && r.workSet.has(d.date) && v > r.bDay; return <td key={d.date} className="border border-slate-200 px-1.5 py-1 text-right font-bold tabular-nums" style={{ background: !r.workSet.has(d.date) ? '#F8FAFC' : ov ? '#FEF2F2' : '#F0FDF4', color: ov ? RED : r.workSet.has(d.date) ? GREEN : '#6D28D9' }} title={r.workSet.has(d.date) ? `budget of a working day ₹ ${i0(r.bDay)}` : 'not a working day — the cost is the OT of people who came on their weekly off'}>{v ? i0(v) : '—'}</td>; })}</tr>
                                </tbody>
                              </table>
                              <div className="mt-1 text-fs-11 text-slate-500">{r.rot ? 'This department runs all 7 days and its weekly off goes round: a Sunday is a working day of it, and a person on weekly off is not absent.' : 'Grey column = Sunday / holiday: people are on weekly off, so "present" is low — whoever came is paid OT only (purple).'} Working day ₹ is green within the day's budget, red over it.</div>
                            </div>
                          </div>
                          </div>
                          <div className="mt-1 text-fs-11 text-slate-500">{r.inBudget ? `Budget a working day ₹ ${i0(r.bDay)} · plan ${i0(r.planHc)} people, ${i0(r.planOtDay)} OT h a day · budget of ${r.days.length} days` : 'People with no department in the people list — place them in Attendance & people → People.'}</div>
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
                <tr style={{ background: '#E8EEF7' }}>
                  <td className={`${td} font-extrabold`}>Total (budget departments)</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{f1(t.avgP)} / {i0(t.planHc)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{t.short.pct.toFixed(1)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.ot)} / {i0(t.otBudget)}</td>
                  <td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.actualIn)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.budget)}</td>
                  <td className={td}><div className="flex items-center gap-1.5"><div className="flex-1"><Bar v={Math.min(used, 1.5)} max={1.5} color={used > 1 ? RED : GREEN} h={7} /></div><span className="text-fs-11 font-bold" style={{ minWidth: 34, textAlign: 'right' }}>{Math.round(used * 100)}%</span></div></td>
                  <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: over ? RED : GREEN }}>{sign(t.variance)}{i0(Math.abs(t.variance))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <details className="mt-2 text-fs-12 text-slate-600">
            <summary className="cursor-pointer font-bold" style={{ color: NAVY }}>How it is worked out</summary>
            <div className="mt-1 flex flex-col gap-0.5">
              {mis ? <span>Actual ₹ as HR's MIS: gross ÷ days of the month × days (a half day = a day, an OFF on a week day = a day, a Sunday only when worked) + gross ÷ 30 ÷ 8 × OT hours × 2, with ESIC, EPF and service charges. Every person at their own BASIC. The MIS page shows it person by person.</span> : <span>Actual ₹ = every person's man-days × the HR day wage of their cadre (Shift & wage rules: Unskilled / Semiskilled / Skilled / Highly skilled) + OT hours × the OT hour of that cadre × {rules?.otX || 2}. Team Lease people go by their own cadre too. The budget keeps the budget sheet's own rates.</span>}
              <span>P-P = 1 day, P-A / A-P = half a day, MIS (punch missing, came in) = present, OFF = weekly off. Absent = plan − present of every working day (a department with its plan or more has none). Budget = budget of a working day × {t.workDays} working days (a day with fewer than 30% of the people is not a working day).</span>
              {t.unplacedN > 0 && <span><b>Not placed yet:</b> {t.unplacedN} {t.unplacedN === 1 ? 'person' : 'people'} of the sheet without a department — ₹ {i0(t.unplacedRs)}, in the actual total. Choose the department in Attendance &amp; People.</span>}
              {t.notIn.length > 0 && <span>Not in the budget: {t.notIn.map((r) => r.name).join(', ')} — ₹ {i0(t.unmappedRs)} shown, not in the totals.</span>}
              {missing.length > 0 && <span>Budget departments with nobody in the sheet: {missing.map((d) => d.name).join(', ')}.</span>}
              {!draft && att?.at && <span>Sheet: {att.file} · uploaded {ddt(att.at.slice(0, 16))} by {att.by}.</span>}
            </div>
          </details>
        </section>
      </>)}
    </div>
  );
}
