import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { sheetView, SHEET_CATS } from '../utils/attendance';
import { monthLabel } from '../utils/budget';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { i0, f1 } from '../utils/fmt';
import BudgetWhy from './BudgetWhy';

/**
 * Budget vs actual as the plant's budget sheet (21-12-2026, plant: "budget jo maine sheets di thi uske according do yrr …
 * budget vs actual bhi"): the sheet's own lay-out — Sl. No., department, the 4 columns (Unskilled / Semiskilled / Skilled / Highly skilled /
 * Team Lease), the rows Qty · Normal Working Hrs · OT hrs · Wages · OT, and the plant totals of its last rows — each with the
 * budget of the working days of the attendance sheet and the actual from it.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const METRICS = [
  ['q', 'Qty (people a day)', f1, false],
  ['hr', 'Normal working hrs', i0, false],
  ['ot', 'OT hrs', i0, true],
  ['wage', 'Wages ₹', i0, true],
  ['otRs', 'OT ₹', i0, true],
];
const varCol = (v, money = true) => (Math.abs(v) < 0.5 ? '#64748B' : v > 0 ? (money ? RED : AMBER) : GREEN);
const sg = (v) => (v > 0.5 ? '+' : v < -0.5 ? '−' : '');

function Used({ a, b }) {
  const u = b ? a / b : 0; const over = u > 1;
  return (
    <div className="flex items-center gap-1.5" title={`${(u * 100).toFixed(0)}% of the budget`}>
      <div style={{ position: 'relative', height: 8, width: 90, background: '#E8EEF5', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, width: `${Math.min(100, u * 100)}%`, background: over ? RED : GREEN, borderRadius: 99 }} />
      </div>
      <b className="tabular-nums text-fs-12" style={{ color: over ? RED : GREEN, minWidth: 36 }}>{(u * 100).toFixed(0)}%</b>
    </div>
  );
}

export default function BudgetSheetView({ R, plan, month, src = 'sheet', persons = null, dates = null }) {
  const [why, setWhy] = useState(null);   // 28-12-2026: { key } — a department, key null = all of them
  const S = useMemo(() => sheetView(R, plan), [R, plan]);
  const [open, setOpen] = useState(() => new Set());
  const [all, setAll] = useState(false);
  if (!S || !S.rows.length) return null;
  const T = S.T;
  const isOpen = (k) => all || open.has(k);
  const toggle = (k) => setOpen((o) => { const x = new Set(o); if (x.has(k)) x.delete(k); else x.add(k); return x; });

  const tiles = [
    ['Total head count (a day)', T.B.q, T.A.q, f1, false],
    ['Total man hr.', T.B.hr, T.A.hr, i0, false],
    ['Total OT hr.', T.B.ot, T.A.ot, i0, true],
    ['Total wages (₹)', T.B.wage, T.A.wage, i0, true],
    ['Total OT (₹)', T.B.otRs, T.A.otRs, i0, true],
    ['Total wages + OT (₹)', T.budget, T.actual, i0, true],
  ];

  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: Math.round(Number(v) || 0), s: 'int' }), D = (v) => ({ v: Number((Number(v) || 0).toFixed(1)), s: 'dec1' });
    const head = ['Sl.No.', 'Department', 'Row', ...SHEET_CATS.flatMap((c) => [`${c} budget`, `${c} actual`]), 'Total budget', 'Total actual', 'Over / under'];
    const rows = [head.map(H)];
    for (const r of S.rows) {
      for (const [k, lab, , money] of METRICS) {
        const fm = k === 'q' ? D : N;
        rows.push([r.unplaced ? C('') : N(r.sl), C(r.name), C(lab), ...r.B.flatMap((b, i) => [fm(b[k]), fm(r.A[i][k])]), fm(r.tB[k]), fm(r.tA[k]), fm(r.tA[k] - r.tB[k])]);
        void money;
      }
      rows.push([r.unplaced ? C('') : N(r.sl), C(r.name), C('Wages + OT ₹'), ...r.B.flatMap((b, i) => [N(b.wage + b.otRs), N(r.A[i].wage + r.A[i].otRs)]), N(r.budget), N(r.actual), N(r.actual - r.budget)]);
    }
    rows.push([]);
    for (const [lab, b, a] of tiles) rows.push([C(''), C(lab), C(''), ...SHEET_CATS.flatMap(() => [C(''), C('')]), N(b), N(a), N(a - b)]);
    downloadXlsx(buildXlsx([{ name: 'Budget sheet vs actual', freezeRow: 1, cols: [7, 34, 20, ...SHEET_CATS.flatMap(() => [12, 12]), 14, 14, 14].map((width) => ({ width })), rows }]),
      `Budget_sheet_vs_actual_${monthLabel(month)}.xlsx`);
  };

  const cellB = 'px-2 py-1 text-right tabular-nums text-fs-12 text-slate-600';
  const cellA = 'px-2 py-1 text-right tabular-nums text-fs-12 font-bold';
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="bd-sheet">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <b className="text-fs-16" style={{ color: NAVY }}>As the budget sheet — budget vs actual</b>
        <span className="text-fs-12 text-slate-500">{plan?.title || 'Budget sheet'} · budget = a working day of the sheet × {S.WD} working days{(() => { const x = S.rows.filter((r) => r.rot && r.wd !== S.WD); return x.length ? ` (${Math.max(...x.map((r) => r.wd))} for the ${x.length} departments that run all 7 days)` : ''; })()} · actual = {src === 'mis' ? 'the attendance by the MIS formulas' : src === 'rules' ? 'every punch by the shift rules' : 'the attendance sheet\'s status / OT'}</span>
        <span className="ml-auto flex gap-2">
          {persons && <button type="button" onClick={() => setWhy({ key: null })} className="h-8 rounded-md px-2.5 text-fs-12 font-bold text-white" style={{ background: NAVY }}>Why over / under?</button>}
          <button type="button" onClick={() => { setAll((v) => !v); setOpen(new Set()); }} className="h-8 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold" style={{ color: NAVY }}>{all ? 'Close all' : 'Open all'}</button>
          <button type="button" onClick={excel} className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-fs-12 font-bold text-white" style={{ background: GREEN }}><Download size={14} aria-hidden /> Excel (sheet format)</button>
        </span>
      </div>

      <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}>
        {tiles.map(([lab, b, a, fm, money]) => {
          const v = a - b; const pct = b ? (v / b) * 100 : 0;
          return (
            <div key={lab} className="rounded-lg border border-slate-200 p-2.5" style={{ borderTop: `4px solid ${lab.startsWith('Total wages +') ? NAVY : '#CBD5E1'}` }}>
              <div className="text-fs-12 font-bold text-slate-500">{lab}</div>
              <div className="mt-0.5 flex items-baseline gap-1.5"><span className="text-fs-20 font-extrabold tabular-nums" style={{ color: NAVY }}>{fm(a)}</span><span className="text-fs-12 text-slate-500">of {fm(b)}</span></div>
              <div className="text-fs-12 font-bold tabular-nums" style={{ color: varCol(v, money) }}>{sg(v)}{fm(Math.abs(v))} ({sg(v)}{Math.abs(pct).toFixed(1)}%)</div>
            </div>
          );
        })}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full border-collapse" data-testid="bd-sheet-table">
          <thead>
            <tr style={{ background: NAVY, color: '#fff' }}>
              <th rowSpan={2} className="px-2 py-1.5 text-left text-fs-12" style={{ background: NAVY, color: '#fff', width: 44 }}>Sl.</th>
              <th rowSpan={2} className="px-2 py-1.5 text-left text-fs-12" style={{ background: NAVY, color: '#fff', minWidth: 220 }}>Department · row</th>
              {SHEET_CATS.map((c) => <th key={c} colSpan={2} className="border-l border-white/30 px-2 py-1 text-center text-fs-12" style={{ background: NAVY, color: '#fff' }}>{c}</th>)}
              <th colSpan={3} className="border-l border-white/30 px-2 py-1 text-center text-fs-12" style={{ background: '#0B2545', color: '#fff' }}>Total</th>
              <th rowSpan={2} className="px-2 py-1.5 text-left text-fs-12" style={{ background: '#0B2545', color: '#fff' }}>Budget used</th>
            </tr>
            <tr>
              {[...SHEET_CATS.flatMap((c) => [[`${c}b`, 'Budget'], [`${c}a`, 'Actual']]), ['tb', 'Budget'], ['ta', 'Actual'], ['tv', 'Over / under']].map(([k, l], i) => (
                <th key={k} className={`px-2 py-1 text-right text-fs-11 ${i % 2 === 0 && i < 2 * SHEET_CATS.length ? 'border-l border-slate-300' : ''}`} style={{ background: i >= 2 * SHEET_CATS.length ? '#DCE6F2' : '#EEF2F7', color: NAVY }}>{l}</th>))}
            </tr>
          </thead>
          <tbody>
            {S.rows.map((r) => {
              const on = isOpen(r.key); const v = r.actual - r.budget;
              return (
                <React.Fragment key={r.key}>
                  <tr onClick={() => toggle(r.key)} className="cursor-pointer" style={{ background: on ? '#F1F5FB' : '#fff', borderTop: '2px solid #CBD5E1' }}>
                    <td className="px-2 py-1.5 text-fs-13 font-bold text-slate-500">{r.unplaced ? '' : r.sl}</td>
                    <td className="lp-nopill px-2 py-1.5 text-fs-13 font-extrabold" style={{ color: NAVY }}><span className="inline-flex items-center gap-1">{on ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}{r.name}{r.rot && <span className="whitespace-nowrap rounded px-1 text-fs-11 font-bold" style={{ background: '#E0EAF8', color: '#1F3864' }} title="Runs all 7 days: the weekly off goes round, so its budget counts the Sundays too">7 days</span>}</span>
                      <div className="text-fs-11 font-normal text-slate-500">{r.none ? <b style={{ color: AMBER }}>nobody of the attendance sheet in this department · </b> : null}{r.unplaced ? <b style={{ color: AMBER }}>no department yet — choose it in Attendance &amp; People · </b> : null}{f1(r.tA.q)} of {f1(r.tB.q)} people a day · OT {i0(r.tA.ot)} of {i0(r.tB.ot)} h</div></td>
                    {r.B.map((b, i) => (<React.Fragment key={i}>
                      <td className={`${cellB} border-l border-slate-200`}>{b.wage + b.otRs ? i0(b.wage + b.otRs) : '—'}</td>
                      <td className={cellA}>{r.A[i].wage + r.A[i].otRs ? i0(r.A[i].wage + r.A[i].otRs) : '—'}</td>
                    </React.Fragment>))}
                    <td className={`${cellB} border-l border-slate-300`} style={{ background: '#F8FAFC' }}>{i0(r.budget)}</td>
                    <td className={cellA} style={{ background: '#F8FAFC' }}>{i0(r.actual)}</td>
                    <td className="px-2 py-1 text-right text-fs-13 font-extrabold tabular-nums" style={{ background: '#F8FAFC', color: varCol(v) }}>{sg(v)}{i0(Math.abs(v))}{persons && <button type="button" onClick={(e) => { e.stopPropagation(); setWhy({ key: r.key }); }} data-testid={`why-${r.key}`} title="Why, when and who" className="ml-1.5 rounded border px-1.5 py-0.5 text-fs-11 font-bold" style={{ borderColor: NAVY, color: NAVY, background: '#fff' }}>Why?</button>}</td>
                    <td className="px-2 py-1">{r.unplaced ? <span className="text-fs-12 text-slate-500">no budget</span> : <Used a={r.actual} b={r.budget} />}</td>
                  </tr>
                  {on && METRICS.map(([k, lab, fm, money]) => {
                    const vv = r.tA[k] - r.tB[k];
                    return (
                      <tr key={k} style={{ background: '#FBFCFE', borderTop: '1px solid #EEF2F7' }}>
                        <td />
                        <td className="px-2 py-1 pl-7 text-fs-12 text-slate-600">{lab}</td>
                        {r.B.map((b, i) => (<React.Fragment key={i}>
                          <td className={`${cellB} border-l border-slate-200`}>{b[k] ? fm(b[k]) : '—'}</td>
                          <td className={cellA}>{r.A[i][k] ? fm(r.A[i][k]) : '—'}</td>
                        </React.Fragment>))}
                        <td className={`${cellB} border-l border-slate-300`}>{fm(r.tB[k])}</td>
                        <td className={cellA}>{fm(r.tA[k])}</td>
                        <td className="px-2 py-1 text-right text-fs-12 font-bold tabular-nums" style={{ color: varCol(vv, money) }}>{sg(vv)}{fm(Math.abs(vv))}</td>
                        <td />
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
            <tr style={{ background: '#0B2545', color: '#fff', borderTop: '2px solid #0B2545' }}>
              <td />
              <td className="px-2 py-2 text-fs-13 font-extrabold">Total wages + OT</td>
              {SHEET_CATS.map((c, i) => {
                const b = S.rows.reduce((t, r) => t + r.B[i].wage + r.B[i].otRs, 0), a = S.rows.reduce((t, r) => t + r.A[i].wage + r.A[i].otRs, 0);
                return (<React.Fragment key={c}><td className="border-l border-white/20 px-2 py-2 text-right text-fs-12 tabular-nums" style={{ color: '#CBD5E1' }}>{i0(b)}</td><td className="px-2 py-2 text-right text-fs-12 font-bold tabular-nums">{i0(a)}</td></React.Fragment>);
              })}
              <td className="border-l border-white/20 px-2 py-2 text-right text-fs-13 tabular-nums" style={{ color: '#CBD5E1' }}>{i0(T.budget)}</td>
              <td className="px-2 py-2 text-right text-fs-13 font-extrabold tabular-nums">{i0(T.actual)}</td>
              <td className="px-2 py-2 text-right text-fs-13 font-extrabold tabular-nums" style={{ color: T.actual > T.budget ? '#FCA5A5' : '#86EFAC' }}>{sg(T.actual - T.budget)}{i0(Math.abs(T.actual - T.budget))}{persons && <button type="button" onClick={() => setWhy({ key: null })} data-testid="why-all" className="ml-1.5 rounded px-1.5 py-0.5 text-fs-11 font-bold" style={{ color: NAVY, background: '#fff' }}>Why?</button>}</td>
              <td className="px-2 py-2"><Used a={T.actual} b={T.budget} /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-1.5 text-fs-11 text-slate-500"><b>Actual = the CADRE of the attendance sheet</b> (Unskilled / Semiskilled / Skilled / Highly skilled); Team Lease people stand under their own cadre too. The budget sheet has no Highly skilled column and gives Team Lease one, so compare those two in the Total. Click a department for its sheet rows (Qty, normal hrs, OT hrs, wages, OT) by column. Budget: the sheet's figures of a day (qty × wage ÷ days, qty × OT hrs × OT rate ÷ days ÷ 8 × 1 or 2) × the working days. {src === 'mis' ? "Actual: the attendance sheet by the MIS formulas, every person at their own BASIC." : "Actual: present days × the HR day wage of each person's cadre, OT hours × its OT hour (× 2), as Shift & wage rules."} The attendance sheet has one ASSEMBLY group for both lines, so Line-1 and Line-2 are one row (and so on for the other line-wise departments the sheet does not split).</div>
      {why && <BudgetWhy rows={R.rows.filter((r) => r.counted)} start={why.key} persons={persons} workDays={R.workDays} dates={dates} plan={plan} month={month} onClose={() => setWhy(null)} />}
    </section>
  );
}
