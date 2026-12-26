import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { attVsBudget, attOfPersons, placePersons, unpackPersons, sheetView } from '../utils/attendance';
import { planFor } from './useBudgetAtt';
import { rulesAtt, hrRates, SHIFT_SEED } from '../utils/shiftRules';

/**
 * Manpower pages from the attendance sheet (22-12-2026, plant: "manpower wale page bhi sahi kr do"): OT and absenteeism of
 * every department from every person's punches by the shift rules — the same figures as Budget › Budget vs actual — against
 * the budget sheet. mode 'ot' | 'absent'; from / to: the report period (days of the stored sheets in it).
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const f1 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const pc = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`);
const rs = (v) => `₹ ${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}` : '');
const monthsOf = (a, b) => { const out = []; let [y, m] = a.slice(0, 7).split('-').map(Number); const [Y, M] = b.slice(0, 7).split('-').map(Number); while ((y < Y || (y === Y && m <= M)) && out.length < 24) { out.push(`${y}-${String(m).padStart(2, '0')}`); m += 1; if (m > 12) { m = 1; y += 1; } } return out; };

export default function AttSheetMp({ mode = 'ot', from, to, target = null }) {
  const isOt = mode === 'ot';
  const [doc, setDoc] = useState(null);
  const [rules, setRules] = useState(null);
  const shifts = rules?.shifts?.length ? rules.shifts : SHIFT_SEED;
  const [data, setData] = useState(undefined);   // [{ month, att, persons }]
  const [src, setSrc] = useState('rules');
  const [ppl, setPpl] = useState(null);   // the people list: every person in its own department (26-12-2026)
  const months = useMemo(() => monthsOf(from, to), [from, to]);
  useEffect(() => {
    api.budget().then((j) => setDoc(j.doc || { months: {} })).catch(() => setDoc({ months: {} }));
    api.budgetPeople().then((j) => setPpl(j?.people || {})).catch(() => setPpl({}));
    api.budgetRules().then((j) => setRules(j?.rules || null)).catch(() => {});
  }, []);
  useEffect(() => {
    let live = true; setData(undefined);
    Promise.all(months.map((m) => Promise.all([api.budgetAtt(m).catch(() => null), api.budgetAttP(m).catch(() => null)])
      .then(([a, p]) => ({ month: m, att: a?.att || null, persons: p?.rows ? unpackPersons(p.rows, p.dates) : [] }))))
      .then((xs) => { if (live) setData(xs.filter((x) => x.att)); }).catch(() => live && setData([]));
    return () => { live = false; };
  }, [months.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const M = useMemo(() => {
    if (!data || !doc || !ppl) return null;
    const plan = planFor(doc, to.slice(0, 7));
    if (!data.length) return { none: true };
    const merge = (useRules) => {
      const groups = {}; const dates = new Set(); let people = 0;
      for (const x of data) {
        const ps = x.persons.length ? placePersons(x.persons, ppl, plan, hrRates(rules, plan?.pct)) : [];
        const RA = useRules && ps.length ? rulesAtt(x.att, ps, shifts) : null;
        const att = RA ? RA.att : ps.length ? attOfPersons(x.att, ps) : x.att; people = Math.max(people, att.people || 0);
        for (const [k, g] of Object.entries(att.groups)) {
          const G = groups[k] || (groups[k] = { ...g, days: {} }); G.heads = Math.max(G.heads, g.heads);
          for (const [d, v] of Object.entries(g.days)) if (d >= from && d <= to) { G.days[d] = v; dates.add(d); }
        }
      }
      return { month: to.slice(0, 7), people, groups, dates: [...dates].sort(), placed: data.some((x) => x.persons.length) };
    };
    const hasP = data.some((x) => x.persons.length);
    const A = merge(src === 'rules' && hasP);
    if (!A.dates.length) return { none: true, empty: true };
    const R = attVsBudget(A, plan); const S = sheetView(R, plan);
    const hrs = Number(plan?.hrs) || 8;
    const bOf = new Map(S.rows.map((r) => [r.key, r]));
    const rows = R.rows.map((r) => {
      const b = bOf.get(r.key); const normal = r.a.p * hrs;
      return { ...r, normal, otPct: normal ? (r.a.ot / normal) * 100 : null, bOt: b?.tB.ot ?? null, bOtRs: b?.tB.otRs ?? null, bQ: b?.tB.q ?? null };
    });
    const T = { p: 0, a: 0, ot: 0, otRs: 0, wage: 0, wp: 0, wa: 0, bOt: 0, bOtRs: 0 };
    for (const r of rows) { T.p += r.a.p; T.a += r.a.a; T.ot += r.a.ot; T.otRs += r.a.otRs; T.wage += r.a.wage; T.wp += r.wp; T.wa += r.wa; if (r.inBudget) { T.bOt += r.bOt || 0; T.bOtRs += r.bOtRs || 0; } }
    T.normal = T.p * hrs; T.otPct = T.normal ? (T.ot / T.normal) * 100 : null; T.absPct = T.wp + T.wa ? (T.wa / (T.wp + T.wa)) * 100 : null;
    const days = R.daily.filter((d) => d.p > 0).map((d) => {
      const wa = R.rows.reduce((s, r) => s + (r.byDay[d.date]?.a || 0), 0);
      return { ...d, otPct: d.p ? (d.ot / (d.p * hrs)) * 100 : null, absPct: d.work && d.p + wa ? (wa / (d.p + wa)) * 100 : null };
    });
    return { R, rows: rows.sort((x, y) => (isOt ? y.a.ot - x.a.ot : y.absPct - x.absPct)), T, days, WD: R.workDays.length, plan, hasP, people: A.people, from: A.dates[0], to: A.dates[A.dates.length - 1] };
  }, [data, doc, ppl, rules, src, from, to, isOt]);

  const tone = (v) => (v == null || target == null ? NAVY : v <= target ? GREEN : v <= target * 1.5 ? AMBER : RED);
  const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
  const head = (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <b className="text-fs-15" style={{ color: NAVY }}>{isOt ? 'OT' : 'Absenteeism'} from the attendance sheet — every department</b>
      <span className="text-fs-12 text-slate-500">{M?.R ? `${dmy(M.from)} – ${dmy(M.to)} · ${i0(M.people)} people · ${M.WD} working days · ${src === 'rules' ? 'every punch by the shift rules' : 'the sheet\'s status / OT'}` : 'the C8 attendance sheet (Budget › Budget vs actual)'}</span>
      {M?.hasP && <span className="ml-auto inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="From">
        {[['rules', 'Punches × shift rules'], ['sheet', 'Sheet status / OT']].map(([k, l]) => <button key={k} type="button" aria-pressed={src === k} onClick={() => setSrc(k)} className="h-8 px-2.5 text-fs-12 font-bold" style={src === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
      </span>}
    </div>
  );
  if (!M) return <section className={card}>{head}<div className="p-2 text-fs-13 text-slate-500">Reading the attendance sheet…</div></section>;
  if (M.none) return <section className={card}>{head}<div className="p-2 text-fs-13 text-slate-500">No attendance sheet for {from} – {to}. Upload it in Budget › Attendance & people.</div></section>;
  const T = M.T; const maxDay = Math.max(target || 0, ...M.days.filter((d) => d.work).map((d) => (isOt ? d.otPct : d.absPct) || 0), 1);   // off days (all hours OT) stay off the scale

  const tiles = isOt ? [
    ['OT %', pc(T.otPct), `OT ÷ normal man-hours · target ${target != null ? `${target}%` : '—'}`, tone(T.otPct)],
    ['OT hours', i0(T.ot), `budget ${i0(T.bOt)} h · ${T.ot <= T.bOt ? 'under' : 'over'} by ${i0(Math.abs(T.ot - T.bOt))} h`, T.ot > T.bOt ? RED : GREEN],
    ['OT cost', rs(T.otRs), `budget ${rs(T.bOtRs)} · at the HR OT rate`, T.otRs > T.bOtRs ? RED : GREEN],
    ['Normal man-hours', i0(T.normal), `${f1(T.p)} man-days present × ${M.plan?.hrs || 8} h`, NAVY],
    ['OT share of wages', pc(T.wage + T.otRs ? (T.otRs / (T.wage + T.otRs)) * 100 : null), `wages ${rs(T.wage)} + OT`, NAVY],
  ] : [
    ['Absenteeism', pc(T.absPct), `absent ÷ (present + absent), working days · target ${target != null ? `${target}%` : '—'}`, tone(T.absPct)],
    ['Absent man-days', f1(T.wa), `of ${f1(T.wp + T.wa)} on the rolls, working days`, NAVY],
    ['Present a day', f1(M.R.t.avgP), `budget ${f1(M.rows.filter((r) => r.inBudget).reduce((s, r) => s + (r.bQ || 0), 0))} a day`, NAVY],
    ['People on the rolls', i0(M.people), `${M.rows.length} departments`, NAVY],
  ];
  const th = 'px-2 py-1.5 text-fs-12 font-bold whitespace-nowrap';
  return (
    <section className={card} data-testid={`att-sheet-${mode}`}>
      {head}
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))' }}>
        {tiles.map(([k, v, s, c]) => <div key={k} className="rounded-lg border border-slate-200 p-2.5" style={{ borderTop: `4px solid ${c}` }}><div className="text-fs-11 font-bold uppercase text-slate-500">{k}</div><b className="text-fs-22 tabular-nums" style={{ color: c }}>{v}</b><div className="text-fs-11 text-slate-500">{s}</div></div>)}
      </div>
      {M.days.length > 0 && (
        <div className="mt-3 flex items-end gap-1 overflow-x-auto pb-5" style={{ height: 150 }} role="img" aria-label={`${isOt ? 'OT %' : 'Absenteeism'} by day`}>
          {M.days.map((d) => { const v = isOt ? d.otPct : d.absPct; return (
            <div key={d.date} className="relative flex h-full flex-1 flex-col items-center justify-end" style={{ minWidth: 26 }} title={`${dmy(d.date)}: ${pc(v)}${isOt ? ` · ${i0(d.ot)} OT h · ${f1(d.p)} present` : ` · ${f1(d.p)} present`}${d.work ? '' : ' · off day'}`}>
              <span className="mb-0.5 text-fs-11 tabular-nums text-slate-500">{v == null ? '' : d.work ? v.toFixed(1) : `off · ${i0(d.ot)} h`}</span>
              <div className="w-full rounded-t" style={{ height: `${Math.min(100, Math.max(3, ((v || 0) / maxDay) * 100))}%`, background: d.work ? tone(v) : '#94A3B8' }} />
              <span className="absolute text-fs-11 tabular-nums" style={{ bottom: -17, color: d.work ? '#475569' : '#94A3B8' }}>{d.date.slice(8, 10)}</span>
            </div>); })}
        </div>)}
      <div className="mt-2 overflow-x-auto" style={{ maxHeight: 460, overflowY: 'auto' }}>
        <table className="w-full border-collapse text-fs-13">
          <thead style={{ position: 'sticky', top: 0 }}><tr>{(isOt ? ['Department', 'People', 'Present a day', 'Normal man-h', 'OT h', 'OT %', 'Budget OT h', 'OT ₹', 'Budget OT ₹', 'Over / under ₹'] : ['Department', 'People', 'Budget a day', 'Present a day', 'Absent man-days', 'Absent %', 'Came on off days (OT)']).map((h, k) => <th key={h} className={`${th} ${k ? 'text-right' : 'text-left'}`} style={{ background: NAVY, color: '#fff' }}>{h}</th>)}</tr></thead>
          <tbody>{M.rows.map((r, i) => {
            const v = r.inBudget && r.bOtRs != null ? r.a.otRs - r.bOtRs : null;
            return (
              <tr key={r.key} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                <td className="px-2 py-1.5"><b className="lp-nopill" style={{ color: NAVY }}>{r.name}</b>{!r.inBudget && <span className="ml-1 text-fs-11 text-slate-500">(not in the budget)</span>}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{i0(r.heads)}</td>
                {isOt ? <>
                  <td className="px-2 py-1.5 text-right tabular-nums">{f1(r.avgP)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{i0(r.normal)}</td>
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums">{i0(r.a.ot)}</td>
                  <td className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: tone(r.otPct) }}>{pc(r.otPct)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{r.inBudget ? i0(r.bOt) : '—'}</td>
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums">{rs(r.a.otRs)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{r.inBudget ? rs(r.bOtRs) : '—'}</td>
                  <td className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: v == null ? '#94A3B8' : v > 0.5 ? RED : GREEN }}>{v == null ? '—' : `${v > 0.5 ? '+' : v < -0.5 ? '−' : ''}${rs(Math.abs(v)).replace('₹ ', '₹')}`}</td>
                </> : <>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{r.inBudget ? f1(r.bQ) : '—'}</td>
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums">{f1(r.avgP)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{f1(r.wa)}</td>
                  <td className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: tone(r.absPct) }}>{pc(r.absPct)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{i0(Object.values(r.byDay).reduce((s, d) => s + (d.wo || 0), 0))}</td>
                </>}
              </tr>);
          })}</tbody>
        </table>
      </div>
      <div className="mt-1.5 text-fs-11 text-slate-500">{isOt ? 'OT by the shift rules: only after 45 min past the shift end, to the nearest half hour; a Sunday / holiday worked = every hour OT. ₹ at the HR OT rate of each cadre (basic + ESI + S.Charge ÷ 30 ÷ 8 × 2, Skilled × 1). The attendance sheet has one ASSEMBLY group for Line 1 and Line 2.' : 'Absent % over the working days only (Sundays / holidays left out); ½ day = P-A / A-P. Present a day = present man-days of the working days ÷ working days.'}</div>
    </section>
  );
}
