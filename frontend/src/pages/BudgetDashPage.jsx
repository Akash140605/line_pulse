import { niceTicks } from '../utils/axisTicks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Filter, X } from 'lucide-react';
import useBudgetAtt, { openPage } from '../components/useBudgetAtt';
import BudgetHead, { PartialNote } from '../components/BudgetHead';
import { DayChart, Bar } from '../components/BudgetAttendance';
import { lakh } from '../utils/budget';
import { personSum } from '../utils/attendance';
import useBoxWidth from '../hooks/useBoxWidth';
import { i0, f1 } from '../utils/fmt';

/**
 * Budget dashboard (19-12-2026, plant: "ek dashboard bnao iska … department wise filter do, pareto sb do, proper visibility"):
 * the month's attendance against the budget on one screen, for all departments or the ones picked — KPI tiles, day by day
 * against the budget, the running total against the budget, and Pareto charts (over-budget ₹, cost, OT hours, absent days by
 * department; for one department: by category and by person). The figures come from utils/attendance.js.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const short = (s, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const CAT_COL = { Unskilled: '#1F4E8C', Semiskilled: '#0891B2', Skilled: '#7C3AED', 'Team Lease': '#D97706' };
const clean = (name) => name.replace(/Line-1 \+ Line-2/, 'Line 1 + 2').replace(/\s*\+\s*/g, ' + ');

/** Pareto: bars high to low, the running % as a line, the 80 % mark */
export function Pareto({ title, sub, items, unit = '', color = NAVY, money = false, onPick, people = false }) {
  const list = items.filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  // departments: every one; people: the top 15 only (an Others bar of hundreds would flatten them), % still of all
  const cap = people ? 15 : 30;   // 26-12-2026 (plant): all 24 departments, no Others bar
  const top = list.slice(0, cap); const rest = list.slice(cap).reduce((s, x) => s + x.v, 0);
  const data = rest > 0 && !people ? [...top, { name: `Others (${list.length - cap})`, v: rest, other: true }] : top;
  const total = list.reduce((s, x) => s + x.v, 0);
  const [ref, W0] = useBoxWidth(640);
  const W = Math.max(W0, people ? 0 : data.length * 30 + 122);   // a narrow screen: the chart scrolls sideways (31-12-2026: 30 px a bar — 23 models in half a page ran past the card)
  const flat = !money || (W - 122) / (data.length || 1) >= 66;   // whole rupees across the bar, else upright
  const H = flat ? 374 : 414, P = { l: money ? 76 : 58, r: 46, t: flat ? 24 : 70, b: 110 };
  const n = data.length || 1; const step = (W - P.l - P.r) / n; const bw = Math.min(48, step * 0.66);
  const topV = Math.max(1, ...data.map((d) => d.v)), nice = niceTicks(topV);
  const max = Math.max(nice.top, topV * 1.06);
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const yp = (p) => P.t + (H - P.t - P.b) * (1 - p / 100);
  let cum = 0;
  const pts = data.map((d, i) => { cum += d.v; return [P.l + i * step + step / 2, yp((cum / total) * 100), (cum / total) * 100]; });
  const fmt = (v) => i0(v);   // 26-12-2026 (plant): whole rupees
  const vital = Math.max(0, pts.findIndex((p) => p[2] >= 80)) + 1 || data.length;
  return (
    <section className={`${card} min-w-0`} data-testid="bd-pareto">
      <div className="flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>{title}</b><span className="text-fs-12 text-slate-500">{sub}</span>
        {data.length > 1 && <span className="ml-auto rounded-full px-2 py-0.5 text-fs-11 font-bold" style={{ background: '#EEF4FC', color: NAVY }}>{people && list.length > cap ? `top ${cap} of ${list.length} · ${pts[pts.length - 1][2].toFixed(0)}% of the total` : `${vital} of ${list.length} make 80%`}</span>}</div>
      {!data.length ? <p className="py-10 text-center text-fs-13 text-slate-500">Nothing to show.</p> : (
        <div ref={ref} style={{ width: '100%', overflowX: 'auto' }}>
        <svg width={W} height={H} style={{ display: 'block' }} role="img" aria-label={title}>
          {nice.ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#EEF2F7" /><text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748B">{fmt(v)}</text></g>)}
          {[0, 50, 80, 100].map((p) => <text key={p} x={W - P.r + 6} y={yp(p) + 4} fontSize="12" fontWeight={p === 80 ? 800 : 400} fill={p === 80 ? AMBER : '#64748B'}>{p}%</text>)}
          <line x1={P.l} x2={W - P.r} y1={yp(80)} y2={yp(80)} stroke={AMBER} strokeDasharray="4 4" strokeWidth="1.2" />
          {data.map((d, i) => {
            const x = P.l + i * step + (step - bw) / 2;
            return (
              <g key={d.name} style={{ cursor: onPick && !d.other ? 'pointer' : undefined }} onClick={() => onPick && !d.other && onPick(d)}>
                <title>{`${d.name}: ${money ? `₹ ${i0(d.v)}` : `${i0(d.v)}${unit}`} · ${((d.v / total) * 100).toFixed(1)}% · running ${pts[i][2].toFixed(0)}%`}</title>
                <rect x={x} y={y(d.v)} width={bw} height={H - P.b - y(d.v)} rx="3" fill={d.other ? '#94A3B8' : color} opacity={i < vital ? 1 : 0.55} />
                <text transform={flat ? `translate(${x + bw / 2},${y(d.v) - 6})` : `translate(${x + bw / 2 + 4},${y(d.v) - 6}) rotate(-90)`} textAnchor={flat ? 'middle' : 'start'} fontSize={step > 44 ? 12 : 11} fontWeight="800" fill="#1F2937">{fmt(d.v)}</text>
                <text transform={`translate(${x + bw / 2},${H - P.b + 14}) rotate(-35)`} textAnchor="end" fontSize="12" fontWeight="600" fill="#334155">{short(d.name, 20)}</text>
              </g>);
          })}
          <polyline points={pts.map((p) => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke={RED} strokeWidth="2.5" />
          {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="#fff" stroke={RED} strokeWidth="2" />)}
        </svg>
        </div>)}
    </section>
  );
}

/** running total of the actual against the running budget */
function BurnUp({ daily }) {
  const [ref, W] = useBoxWidth(500);
  const H = 300, P = { l: 80, r: 16, t: 16, b: 34 };
  let a = 0, b = 0;
  const pts = daily.map((d) => { a += d.rs; b += d.budget; return { d: d.date, a, b }; });
  const nice = niceTicks(Math.max(1, ...pts.map((p) => Math.max(p.a, p.b))));
  const max = nice.top * 1.02;
  const n = Math.max(1, pts.length - 1);
  const x = (i) => P.l + ((W - P.l - P.r) * i) / n; const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const last = pts[pts.length - 1] || { a: 0, b: 0 };
  return (
    <>
    <div className="flex flex-wrap gap-3 text-fs-14 font-extrabold"><span style={{ color: last.a > last.b ? RED : GREEN }}>━ actual ₹ {i0(last.a)}</span><span style={{ color: NAVY }}>╍ budget ₹ {i0(last.b)}</span><span style={{ color: last.a > last.b ? RED : GREEN }}>{last.a > last.b ? 'over' : 'under'} by ₹ {i0(Math.abs(last.a - last.b))}</span></div>
    <div ref={ref} style={{ width: '100%' }}>
    <svg width={W} height={H} style={{ display: 'block' }} role="img" aria-label="Running total against the budget">
      {nice.ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#EEF2F7" /><text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748B">{i0(v)}</text></g>)}
      <polygon points={`${x(0)},${y(0)} ${pts.map((p, i) => `${x(i)},${y(p.a)}`).join(' ')} ${x(pts.length - 1)},${y(0)}`} fill={last.a > last.b ? '#FEE2E2' : '#DCFCE7'} opacity="0.7" />
      <polyline points={pts.map((p, i) => `${x(i)},${y(p.b)}`).join(' ')} fill="none" stroke={NAVY} strokeWidth="2.5" strokeDasharray="7 5" />
      <polyline points={pts.map((p, i) => `${x(i)},${y(p.a)}`).join(' ')} fill="none" stroke={last.a > last.b ? RED : GREEN} strokeWidth="3" />
      {pts.map((p, i) => (i % Math.ceil(pts.length / 10) === 0 || i === pts.length - 1) && <text key={p.d} x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fontWeight="700" fill="#64748B">{p.d.slice(8, 10)}</text>)}
    </svg>
    </div>
    </>
  );
}

/** department filter: a dropdown with tick boxes, search, all / clear */
function DeptFilter({ rows, pick, setPick }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const flip = (k) => setPick((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const label = !pick.length ? 'All departments' : pick.length === 1 ? clean(rows.find((r) => r.key === pick[0])?.name || '') : `${pick.length} departments`;
  const list = rows.filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div ref={box} className="relative" data-testid="bd-filter">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-fs-14 font-bold" style={{ background: pick.length ? NAVY : '#fff', color: pick.length ? '#fff' : NAVY, border: `1px solid ${pick.length ? NAVY : '#BFD3EE'}`, maxWidth: 420 }} data-testid="bd-filter-btn">
        <Filter size={16} aria-hidden /><span className="text-fs-12 font-semibold" style={{ opacity: 0.8 }}>Department:</span><span className="truncate">{label}</span><ChevronDown size={16} aria-hidden />
      </button>
      {pick.length > 0 && <button type="button" onClick={() => setPick([])} className="ml-1.5 inline-flex h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-fs-12 font-bold text-slate-700" aria-label="Clear the department filter"><X size={14} /> Clear</button>}
      {open && (
        <div className="absolute left-0 flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl" style={{ zIndex: 40, top: 48, width: 400, maxWidth: '90vw' }}>
          <div className="flex items-center gap-2 border-b border-slate-100 p-2">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a department" className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Search a department" />
            <button type="button" onClick={() => setPick([])} className="h-9 rounded-md px-2 text-fs-12 font-bold" style={{ color: NAVY }}>All</button>
          </div>
          <div className="flex flex-col overflow-y-auto p-1" style={{ maxHeight: 340 }}>
            {list.map((r) => {
              const on = pick.includes(r.key); const ov = r.inBudget && r.variance > 0;
              return (
                <label key={r.key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-fs-13 hover:bg-sky-50" data-testid="bd-dept-chip">
                  <input type="checkbox" checked={on} onChange={() => flip(r.key)} className="h-4 w-4 accent-blue-700" />
                  <span style={{ width: 8, height: 8, borderRadius: 8, background: !r.inBudget ? '#F59E0B' : ov ? RED : GREEN, flexShrink: 0 }} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={r.name}>{clean(r.name)}</span>
                  <span className="text-fs-11 font-bold tabular-nums" style={{ color: !r.inBudget ? '#94A3B8' : ov ? RED : GREEN }}>{r.inBudget ? `${sign(r.variance)}₹ ${i0(Math.abs(r.variance))}` : 'no budget'}</span>
                </label>);
            })}
          </div>
          <div className="flex justify-between border-t border-slate-100 p-2 text-fs-11 text-slate-500"><span><b style={{ color: RED }}>●</b> over · <b style={{ color: GREEN }}>●</b> within · <b style={{ color: '#F59E0B' }}>●</b> not in budget</span><button type="button" onClick={() => setOpen(false)} className="font-bold" style={{ color: NAVY }}>Done</button></div>
        </div>)}
    </div>
  );
}

function Tile({ label, value, sub, color = NAVY, bar }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-white px-3 py-2.5 shadow-sm" style={{ border: '1px solid #DCE3EC', borderTop: `3px solid ${color}` }}>
      <div className="text-fs-11 font-bold uppercase text-slate-500">{label}</div>
      <div className="font-extrabold tabular-nums" style={{ fontSize: 24, lineHeight: 1.1, color }}>{value}</div>
      {bar}
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

/** 26-12-2026 (plant: "24 department dikhao, alag alag"): every department of the plan on a card, in the plan's order */
function DeptGrid({ rows, onPick }) {
  const list = [...rows].sort((a, b) => a.sl - b.sl);
  return (
    <section className={card} data-testid="bd-deptgrid">
      <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Departments</b><span className="text-fs-12 text-slate-500">{list.filter((r) => r.inBudget).length} departments of the plan · click one to open it · <b style={{ color: GREEN }}>within</b> / <b style={{ color: RED }}>over</b> the budget</span></div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 235px), 1fr))' }}>
        {list.map((r) => { const u = r.budget ? r.actual / r.budget : 0; const c = !r.inBudget ? '#D97706' : u > 1 ? RED : GREEN; return (
          <button key={r.key} type="button" onClick={() => onPick(r.key)} className="lp-nopill rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:bg-sky-50" style={{ borderLeft: `4px solid ${c}` }} data-testid="bd-deptcard">
            <span className="block truncate text-fs-14 font-extrabold" style={{ color: NAVY }} title={r.name}>{r.name}</span>
            <span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2"><b className="text-fs-17 tabular-nums" style={{ color: c }}>{lakh(r.actual)}</b><span className="text-fs-12 text-slate-500">{r.inBudget ? `of ${lakh(r.budget)}` : 'no budget'}</span></span>
            <span className="my-1 block"><Bar v={Math.min(u, 1.5)} max={1.5} color={c} h={6} /></span>
            {/* 31-12-2026: three small columns with their own heads — the line broke in the middle of "OT 6,676 h" on most cards */}
            <span className="mt-1 grid gap-x-2" style={{ gridTemplateColumns: '1.15fr 1fr .8fr' }}>
              {[['People', r.unplaced ? i0(r.heads) : `${f1(r.avgP)} / ${i0(r.planHc)}`, undefined, 'present a day / plan'], ['OT', `${i0(r.a.ot)} h`], ['Absent', r.unplaced ? '—' : `${r.short.pct.toFixed(r.short.pct > 0 && r.short.pct < 1 ? 1 : 0)}%`, r.short.pct > 10 ? RED : undefined, r.inBudget ? 'plan − present, day by day' : 'not in ÷ on roll']].map(([k, v, col, tip]) => (
                <span key={k} className="min-w-0" title={tip}><span className="block text-fs-11 text-slate-500">{k}</span><b className="block whitespace-nowrap text-fs-12 tabular-nums" style={{ color: col || '#334155' }}>{v}</b></span>))}
            </span>
          </button>); })}
      </div>
    </section>);
}

export default function BudgetDashPage() {
  const D = useBudgetAtt({ ranged: true });
  const [pick, setPick] = useState([]);   // the budget rows (keys) picked; none = all
  const R = D.R;
  const rows = useMemo(() => (!R ? [] : !pick.length ? R.rows : R.rows.filter((r) => pick.includes(r.key))), [R, pick]);
  const S = useMemo(() => {
    if (!R) return null;
    const inB = rows.filter((r) => r.inBudget), cnt = rows.filter((r) => r.counted);   // counted (31-12-2026): the departments of the budget + the people not placed yet
    const sum = (f, list = cnt) => list.reduce((t, r) => t + f(r), 0);
    const wd = R.workDays.length;
    const daily = R.daily.map((d) => { const o = cnt.reduce((t, r) => { const b = r.byDay[d.date]; return b ? { p: t.p + b.p, ot: t.ot + b.ot, rs: t.rs + b.rs } : t; }, { p: 0, ot: 0, rs: 0 }); return { ...d, ...o, budget: sum((r) => (r.workSet.has(d.date) ? r.bDay : 0), inB) }; });
    const cats = {};
    for (const r of cnt) for (const [c, o] of Object.entries(r.cats)) { const x = cats[c] || (cats[c] = { heads: 0, p: 0, a: 0, ot: 0, rs: 0, wage: 0, otRs: 0 }); x.wage += o.wage; x.otRs += o.otRs; x.heads += o.heads; x.p += o.p; x.a += o.a; x.ot += o.ot; x.rs += o.rs; }
    const wp = sum((r) => r.wp || 0), wa = sum((r) => r.wa || 0);
    const actualIn = sum((r) => r.actual), budget = sum((r) => r.budget, inB), open = rows.filter((r) => r.unplaced);
    const sun = inB.filter((r) => r.rot).length, dn = Math.max(0, ...inB.map((r) => r.days.length));   // departments that run all 7 days
    return { daily, cats, wd, sun, dn, openN: sum((r) => r.heads, open), openRs: sum((r) => r.actual, open), people: sum((r) => r.heads), actual: sum((r) => r.actual), actualIn, budget, variance: actualIn - budget, wage: sum((r) => r.a.wage), otRs: sum((r) => r.a.otRs),
      ot: sum((r) => r.a.ot), otBudget: sum((r) => r.otBudget, inB), avgP: sum((r) => r.avgP), planHc: sum((r) => r.planHc, inB), absPct: inB.length ? (sum((r) => r.short.days, inB) / Math.max(1, sum((r) => r.planHc * r.days.length, inB))) * 100 : wp + wa ? (wa / (wp + wa)) * 100 : 0, absDays: inB.length ? sum((r) => r.short.days, inB) : wa };
  }, [R, rows]);
  // people of the picked rows (for the person Paretos and the top lists)
  const people = useMemo(() => {
    if (!R || !D.persons?.length) return [];
    const groups = new Set(rows.flatMap((r) => r.sheet));
    return D.persons.filter((p) => groups.has(`${p.d} · ${p.s}`)).map((p) => ({ p, S: personSum(p, D.plan, rows.find((r) => r.sheet.includes(`${p.d} · ${p.s}`))?.days || R.workDays) }));
  }, [R, rows, D.persons, D.plan]);

  const one = pick.length === 1 ? R?.rows.find((r) => r.key === pick[0]) : null;
  const head0 = <BudgetHead page="bddash" month={D.month} months={D.months} setMonth={(m) => { setPick([]); D.setMonth(m); }} range={D.range} setRange={D.setRange} last={D.lastDay}
    info={D.att ? `${D.att.file || 'sheet'} · ${(R?.daily[0]?.date || D.range?.from || D.att.from)?.slice(8, 10)}–${(R?.daily[R.daily.length - 1]?.date || D.range?.to || D.att.to)?.slice(8, 10)} · ${i0(D.att.people)} people · ${R?.workDays.length || 0} working days` : null} />;
  const head = <>{head0}<PartialNote days={D.partial} /></>;
  if (D.loading) return <div className="flex flex-col gap-3 p-2" data-testid="bddash">{head}<div className="p-4 text-fs-13 text-slate-500">Reading…</div></div>;
  if (D.range && !R?.daily.length && D.att) return (
    <div className="flex flex-col gap-3 p-2" data-testid="bddash">{head}<div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900">No attendance in these days. <button type="button" onClick={() => D.setRange(null)} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: NAVY }}>Full month</button></div></div>);
  if (!R) return (
    <div className="flex flex-col gap-3 p-2" data-testid="bddash">{head}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900">No attendance sheet for this month yet. <button type="button" onClick={() => openPage('bdentry')} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: NAVY }}>Upload it</button></div>
    </div>);
  const over = S.variance > 0; const used = S.budget ? S.actualIn / S.budget : 0;
  const topOt = [...people].sort((a, b) => b.S.ot - a.S.ot).slice(0, 10);
  const topAbs = [...people].filter((o) => o.S.aW > 0).sort((a, b) => b.S.aW - a.S.aW).slice(0, 10);

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bddash">
      {head}
      {/* department filter */}
      <section className={`${card} flex flex-wrap items-center gap-2`} style={{ position: 'relative', zIndex: 5 }}>
        <DeptFilter rows={R.rows} pick={pick} setPick={setPick} />
        <span className="text-fs-12 text-slate-500">{pick.length ? `showing ${rows.length} of ${R.rows.length} departments` : `${R.rows.filter((r) => r.inBudget).length} departments`} · a bar of a Pareto picks a department too</span>
        {S.openN > 0 && <button type="button" onClick={() => openPage('bdentry')} className="lp-nopill inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-fs-12 font-bold" style={{ borderColor: '#FCD34D', background: '#FFFBEB', color: '#92400E' }} data-testid="bd-open-people">{S.openN} {S.openN === 1 ? 'person' : 'people'} without a department · {lakh(S.openRs)} (in the actual) — place now</button>}
      </section>

      <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))' }}>
        <Tile label={`Budget · ${S.dn || S.wd} days`} value={lakh(S.budget)} sub={S.sun && S.dn > S.wd ? (rows.filter((r) => r.inBudget).length > S.sun ? `${S.sun} departments ${S.dn} days, the others ${S.wd}` : 'runs on Sundays too') : pick.length ? `${pick.length} department${pick.length > 1 ? 's' : ''}` : 'all departments'} />
        <Tile label="Actual" value={lakh(S.actualIn)} sub={`wages ${lakh(S.wage)} · OT ${lakh(S.otRs)}`} color={over ? RED : GREEN} />
        <Tile label={over ? 'Over budget' : 'Under budget'} value={`${sign(S.variance)}${lakh(Math.abs(S.variance))}`} sub={`${(used * 100).toFixed(1)}% of the budget used`} color={over ? RED : GREEN} bar={<Bar v={Math.min(used, 1.5)} max={1.5} color={over ? RED : GREEN} h={6} />} />
        <Tile label="Present a day / plan" value={`${f1(S.avgP)} / ${i0(S.planHc)}`} sub={`${i0(S.people)} people in the sheet`} color={S.avgP > S.planHc ? RED : NAVY} />
        <Tile label="OT hours / budget" value={`${i0(S.ot)} / ${i0(S.otBudget)}`} sub={S.wage + S.otRs ? `OT is ${((S.otRs / (S.wage + S.otRs)) * 100).toFixed(0)}% of the cost` : ''} color={S.ot > S.otBudget ? RED : GREEN} bar={<Bar v={S.ot} max={Math.max(S.ot, S.otBudget)} color={S.ot > S.otBudget ? RED : GREEN} h={6} />} />
        <Tile label="Absent" value={`${S.absPct.toFixed(1)}%`} sub={`${f1(S.absDays)} man-days short of the plan`} color={S.absPct > 10 ? AMBER : GREEN} />
      </div>

      <div className="flex flex-wrap gap-3">
        <section className={`${card} min-w-0`} style={{ flex: '1 1 100%' }}>
          <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5"><b className="text-fs-14" style={{ color: NAVY }}>Day by day</b><span className="text-fs-11 text-slate-500"><b style={{ color: GREEN }}>■</b> within · <b style={{ color: RED }}>■</b> over the day's budget{S.daily.some((d) => !(d.budget > 0)) ? <> · <b style={{ color: '#CBD5E1' }}>■</b> no budget on this day</> : null} · <b style={{ color: NAVY }}>– – budget of the day</b>{S.sun ? ` · a Sunday has the budget of the ${S.sun} department${S.sun > 1 ? 's' : ''} that run${S.sun > 1 ? '' : 's'} all 7 days` : ''}</span></div>
          <DayChart daily={S.daily} />
        </section>
        <section className={`${card} min-w-0`} style={{ flex: '1 1 100%' }}>
          <div className="mb-1 flex flex-wrap items-center gap-2"><b className="text-fs-14" style={{ color: NAVY }}>Running total</b><span className="text-fs-11 text-slate-500">actual (line) against the budget (dashed), day after day</span></div>
          <BurnUp daily={S.daily} />
        </section>
      </div>

      {!one && <DeptGrid rows={rows} onPick={(k) => setPick([k])} />}

      {!one ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <Pareto title="Over budget ₹ — by department" sub="departments over their budget · click a bar to open it" money color={RED} onPick={(d) => setPick([d.key])} items={rows.filter((r) => r.inBudget && r.variance > 0).map((r) => ({ key: r.key, name: clean(r.name), v: r.variance }))} />
          <Pareto title="Actual cost ₹ — by department" sub="wages + OT" money color={NAVY} onPick={(d) => setPick([d.key])} items={rows.map((r) => ({ key: r.key, name: clean(r.name), v: r.actual }))} />
          <Pareto title="OT hours — by department" sub="all days of the sheet" unit=" h" color="#7C3AED" onPick={(d) => setPick([d.key])} items={rows.map((r) => ({ key: r.key, name: clean(r.name), v: r.a.ot }))} />
          <Pareto title="Absent man-days — by department" sub="plan − present of every working day" unit=" days" color={AMBER} onPick={(d) => setPick([d.key])} items={rows.map((r) => ({ key: r.key, name: clean(r.name), v: r.short.days }))} />
        </div>
      ) : (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 600px), 1fr))' }}>
          <Pareto title={`Cost ₹ by category — ${clean(one.name)}`} sub="wages + OT" money color={NAVY} items={Object.entries(one.cats).map(([c, o]) => ({ name: c, v: o.rs }))} />
          <Pareto people title={`OT hours by person — ${clean(one.name)}`} sub="click the People page for the punches" unit=" h" color="#7C3AED" items={people.map((o) => ({ name: o.p.n, v: o.S.ot }))} />
          <Pareto people title={`Absent days by person — ${clean(one.name)}`} sub="working days" unit=" days" color={AMBER} items={people.map((o) => ({ name: o.p.n, v: o.S.aW }))} />
          <Pareto people title={`Cost ₹ by person — ${clean(one.name)}`} sub="wages + OT of the period" money color={GREEN} items={people.map((o) => ({ name: o.p.n, v: o.S.rs }))} />
        </div>
      )}

      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))' }}>
        <section className={card}>
          <b className="text-fs-14" style={{ color: NAVY }}>By category</b>
          <div className="mt-2 flex h-4 overflow-hidden rounded-full">{Object.entries(S.cats).map(([c, o]) => <span key={c} title={`${c} ${lakh(o.rs)}`} style={{ width: `${S.actual ? (o.rs / S.actual) * 100 : 0}%`, background: CAT_COL[c] || '#64748B' }} />)}</div>
          <div style={{ overflowX: 'auto' }}><table className="mt-2 w-full text-fs-12" data-testid="bd-cats"><thead><tr style={{ color: '#64748B' }}>{['Category', 'People', 'OT hours', 'Wages ₹', 'OT ₹', 'Total ₹'].map((h, k) => <th key={h} className={`py-1 pl-2 text-fs-11 font-bold ${k ? 'text-right' : 'text-left'}`} style={{ whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead><tbody>{Object.entries(S.cats).sort((a, b) => b[1].rs - a[1].rs).map(([c, o]) => (
            <tr key={c} style={{ borderTop: '1px solid #EEF2F7' }}><td className="py-1" style={{ whiteSpace: 'nowrap' }}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: CAT_COL[c] || '#64748B', marginRight: 6 }} /><b>{c}</b></td><td className="py-1 text-right tabular-nums">{i0(o.heads)}</td><td className="py-1 text-right tabular-nums">{i0(o.ot)}</td><td className="py-1 pl-2 text-right tabular-nums">{i0(o.wage)}</td><td className="py-1 pl-2 text-right tabular-nums">{i0(o.otRs)}</td><td className="py-1 text-right font-bold tabular-nums">{i0(o.rs)}</td></tr>))}</tbody></table></div>
        </section>
        <section className={card}>
          <b className="text-fs-14" style={{ color: NAVY }}>Most OT — people</b>
          {!people.length ? <p className="py-3 text-fs-12 text-slate-500">Upload the sheet again to keep every person's punches.</p> : (
            <div style={{ overflowX: 'auto' }}><table className="mt-1 w-full text-fs-12" data-testid="bd-topot"><thead><tr style={{ color: '#64748B' }}>{['', 'Name', 'OT hours', 'Wages ₹', 'OT ₹', 'Total ₹'].map((h, k) => <th key={h || k} className={`py-1 text-fs-11 font-bold ${k > 1 ? 'text-right' : 'text-left'}`} style={{ whiteSpace: 'nowrap', paddingLeft: k > 1 ? 8 : 0 }}>{h}</th>)}</tr></thead><tbody>{topOt.map((o, i) => (
              <tr key={o.p.c} style={{ borderTop: '1px solid #EEF2F7' }}><td className="py-1 text-slate-400">{i + 1}</td><td className="py-1"><b>{o.p.n}</b><div className="lp-nopill text-fs-11 text-slate-500">{o.p.dn || o.p.s} · {o.p.c}</div></td><td className="py-1 text-right font-bold tabular-nums" style={{ color: '#7C3AED' }}>{f1(o.S.ot)} h</td><td className="py-1 pl-2 text-right tabular-nums">{i0(o.S.wage)}</td><td className="py-1 pl-2 text-right tabular-nums">{i0(o.S.otRs)}</td><td className="py-1 pl-2 text-right font-bold tabular-nums">{i0(o.S.rs)}</td></tr>))}</tbody></table></div>)}
        </section>
        <section className={card}>
          <b className="text-fs-14" style={{ color: NAVY }}>Most absent — people</b>
          {!people.length ? <p className="py-3 text-fs-12 text-slate-500">Upload the sheet again to keep every person's punches.</p> : (
            <table className="mt-1 w-full text-fs-12"><tbody>{topAbs.map((o, i) => (
              <tr key={o.p.c} style={{ borderTop: '1px solid #EEF2F7' }}><td className="py-1 text-slate-400">{i + 1}</td><td className="py-1"><b>{o.p.n}</b><div className="lp-nopill text-fs-11 text-slate-500">{o.p.dn || o.p.s} · {o.p.c}</div></td><td className="py-1 text-right font-bold tabular-nums" style={{ color: AMBER }}>{f1(o.S.aW)} / {o.S.due}</td><td className="py-1 text-right tabular-nums">{o.S.absPct.toFixed(0)}%</td></tr>))}</tbody></table>)}
        </section>
      </div>
    </div>
  );
}
