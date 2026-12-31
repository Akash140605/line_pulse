import DateField from './DateField';
import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useOleLines, useOleData } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { oleRange, oleSum, normEntry, planTargetOf } from '../utils/ole';
import { availDash, perfDash } from '../utils/factorDash';
import { lossCost } from '../utils/lossCost';
import { dayPlanOf } from '../utils/assemblyPlan';
import useUiSettings from '../hooks/useUiSettings';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { aiFindings } from '../utils/aiFindings';

/**
 * Dixon AI (18-12-2026, plant: "kal ka sab analysis stats mein, theory nahi — proper advance"): yesterday by default (or
 * this month / a date range), all in numbers: the plant's KPI tiles, every line side by side, hour by hour production
 * against the hour plan, the top idle reasons, the top defects and the slowest models. The same figures as Plant
 * Efficiency, Profit & Loss and the HPR (no text written from guesses).
 */
const nf = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
const p1 = (v) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);
const h1 = (m) => (m == null || !Number.isFinite(m) ? '—' : (m / 60).toFixed(1));
const rsS = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v); const t = a >= 1e5 ? `₹${(a / 1e5).toFixed(2)} L` : `₹${Math.round(a).toLocaleString('en-IN')}`; return Math.round(a) === 0 ? '₹0' : `${v > 0 ? '−' : '+'}${t}`; };
const GOOD = '#15803D', MID = '#B45309', BAD = '#C00000', NAVY = '#0B2545';
const tone = (v, ok = 0.95, w = 0.85) => (v == null ? '#64748B' : v >= ok ? GOOD : v >= w ? MID : BAD);
const bgTone = (v, ok = 1, w = 0.85) => (v == null ? '#F1F5F9' : v >= ok ? '#DCFCE7' : v >= w ? '#FEF3C7' : '#FEE2E2');
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const TH = { padding: '6px 8px', fontSize: 12, fontWeight: 800, color: '#fff', background: NAVY, textAlign: 'center', whiteSpace: 'nowrap' };
const TD = { padding: '5px 8px', fontSize: 13, borderBottom: '1px solid #E2E8F0', whiteSpace: 'nowrap' };

function Card({ title, children, right = null }) {
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm" style={{ border: '1px solid #CBD5E1' }}>
      <div className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: '1px solid #E2E8F0', background: '#F7F9FC' }}>
        <span style={{ width: 4, height: 16, borderRadius: 2, background: NAVY }} />
        <b className="text-fs-14" style={{ color: NAVY }}>{title}</b>
        <span className="ml-auto">{right}</span>
      </div>
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </section>
  );
}

/** the numbers of the page, short, for the model */
function contextOf(S, period) {
  const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 10);
  const L = S.lines.map((x) => ({ line: x.line, plan: x.plan, target: x.target, actual: x.qty, achievedPct: r1(x.ach), olePct: r1(x.ole), availabilityPct: r1(x.A), performancePct: r1(x.P), qualityPct: r1(x.Q),
    plannedH: x.planned ? +(x.planned / 60).toFixed(1) : 0, runH: x.run ? +(x.run / 60).toFixed(1) : 0, idleH: x.idle ? +(x.idle / 60).toFixed(1) : 0, stops: x.stops, topIdleReason: x.topReason,
    cycleActS: x.act ? +x.act.toFixed(2) : null, cycleStdS: x.std ? +x.std.toFixed(2) : null, rework: x.rework, fpyPct: x.fpy == null ? null : +(x.fpy * 100).toFixed(2),
    upph: x.achUpph != null ? +x.achUpph.toFixed(2) : null, upphTarget: x.tgtUpph != null ? +x.tgtUpph.toFixed(2) : null, pnlRupees: x.pl != null ? Math.round(x.pl) : null,
    hours: Object.fromEntries(Object.entries(S.hours.get(x.line) || {}).map(([h, o]) => [String(h).padStart(2, '0'), { actual: o.qty, plan: Math.round(o.plan) }])) }));
  const T = S.total;
  return JSON.stringify({ period, lines: L,
    allLines: { plan: T.plan, target: T.target, actual: T.qty, achievedPct: r1(T.ach), pePct: r1(T.ole), availabilityPct: r1(T.A), performancePct: r1(T.P), qualityPct: r1(T.Q), idleH: +(T.idle / 60).toFixed(1), rework: T.rework, pnlRupees: T.pl != null ? Math.round(T.pl) : null },
    topIdleReasons: S.reasons.map((r) => ({ reason: r.name, dept: r.dept, minutes: Math.round(r.min), lines: r.lines })),
    topDefects: S.defects.map((d) => ({ defect: d.name, qty: d.qty, lines: [...d.lines] })),
    slowestModels: S.slow.map((m) => ({ model: m.model, line: m.line, cycleActS: m.act ? +m.act.toFixed(2) : null, cycleStdS: m.std ? +m.std.toFixed(2) : null, lostMin: Math.round(m.lostMin || 0) })) });
}

const QUICK = ['Poora analysis do', 'Kaunsi line peeche rahi aur kyun?', 'Sabse bada loss kahan hua?', 'Top 3 action kya hon?', 'Quality issues kya rahe?'];
const SUMMARY_Q = 'Give a short shift analysis from these numbers: one line verdict, then the 3 biggest problems with their numbers (line, minutes, pieces, rupees), then 3 clear actions for tomorrow. Bullet points only, no theory.';
const TONE = { bad: ['#C00000', '#FEF2F2', '#FECACA'], warn: ['#B45309', '#FFFBEB', '#FDE68A'], good: ['#15803D', '#F0FDF4', '#BBF7D0'] };
const cacheGet = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const cacheSet = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };

/** the model's own summary of the period: written once per period (kept for the session), then questions */
function AiPanel({ S, period }) {
  const key = `dxai:${period}:${S.total.qty}:${S.total.target}:${S.lines.map((x) => x.qty).join('/')}`;
  const [sum, setSum] = useState(() => cacheGet(key));   // { a, ms } | { err }
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [log, setLog] = useState([]);
  const run = async (question, toLog) => {
    setBusy(true);
    try {
      const j = await api.aiAsk(question, contextOf(S, period));
      const o = { a: String(j.answer || '').trim(), ms: j.ms };
      if (toLog) setLog((l) => [{ q: question, ...o }, ...l].slice(0, 4)); else { setSum(o); cacheSet(key, o); }
    } catch (e) {
      const o = { err: e.message || String(e) };
      if (toLog) setLog((l) => [{ q: question, ...o }, ...l].slice(0, 4)); else setSum(o);
    }
    setBusy(false);
  };
  // write the summary by itself once the numbers have settled (the last scans arrive a moment later)
  useEffect(() => {
    const c = cacheGet(key); if (c) { setSum(c); return undefined; }
    setSum(null);
    const t = setTimeout(() => { run(SUMMARY_Q, false); }, 2500);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = (t) => { const x = String(t || '').trim(); if (!x || busy) return; setQ(''); run(x, true); };
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm" style={{ border: '1px solid #BFD3EE' }} data-testid="ai-ask">
      <div className="flex items-center gap-2 px-3 py-2 text-white" style={{ background: 'linear-gradient(90deg,#0B2545,#1F4E8C)' }}>
        <Sparkles size={16} aria-hidden />
        <b className="shrink-0 text-fs-14">Dixon AI summary</b>
        <span className="min-w-0 flex-1 truncate text-fs-11" style={{ opacity: 0.8 }}>plant's own model · from these numbers only</span>
        <button type="button" disabled={busy} onClick={() => run(SUMMARY_Q, false)} className="ml-auto shrink-0 rounded-md px-2 py-0.5 text-fs-12 font-bold disabled:opacity-50" style={{ background: 'rgba(255,255,255,.15)', border: '1px solid rgba(255,255,255,.35)' }}>{busy ? 'Writing…' : 'Rewrite'}</button>
      </div>
      <div className="flex flex-col gap-2 p-3" style={{ maxHeight: 360, overflowY: 'auto' }}>
        {!sum && <div className="flex items-center gap-2 text-fs-13 font-semibold" style={{ color: '#1F4E8C' }} data-testid="ai-writing"><span className="dxai-pulse" />Dixon AI is reading the numbers… (10–40 s)</div>}
        {sum?.err && <div className="rounded-md p-2 text-fs-12" style={{ background: '#FEF2F2', color: BAD }}>AI server not reachable ({sum.err}). The analysis on the left is complete without it.</div>}
        {sum?.a && <div className="text-fs-13 leading-relaxed text-slate-800" style={{ whiteSpace: 'pre-wrap' }} data-testid="ai-summary">{sum.a}{sum.ms ? <span className="ml-1 text-fs-11 text-slate-400"> · {(sum.ms / 1000).toFixed(0)} s</span> : null}</div>}
        {log.map((x, i) => (
          <div key={i} className="rounded-lg p-2" style={{ background: x.err ? '#FEF2F2' : '#F7F9FC', border: `1px solid ${x.err ? '#FECACA' : '#E2E8F0'}` }} data-testid="ai-answer">
            <div className="text-fs-12 font-bold" style={{ color: NAVY }}>Q: {x.q}</div>
            <div className="text-fs-13 text-slate-800" style={{ whiteSpace: 'pre-wrap', ...(x.err ? { color: BAD } : {}) }}>{x.err || x.a}</div>
          </div>))}
      </div>
      <div className="flex flex-col gap-1.5 px-3 pb-3">
        <div className="flex flex-wrap gap-1">
          {QUICK.map((x) => <button key={x} type="button" disabled={busy} onClick={() => ask(x)} className="rounded-full px-2.5 py-0.5 text-fs-11 font-semibold disabled:opacity-50" style={{ border: '1px solid #BFD3EE', background: '#EEF4FC', color: NAVY }}>{x}</button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kuch bhi poochho, e.g. Line 4 peeche kyun rahi?" maxLength={300} disabled={busy}
            className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-fs-13" aria-label="Question for Dixon AI" />
          <button type="submit" disabled={busy || !q.trim()} className="h-9 rounded-md px-4 text-fs-13 font-bold text-white disabled:opacity-50" style={{ background: NAVY }}>{busy ? '…' : 'Ask'}</button>
        </form>
      </div>
    </section>
  );
}

/** a ranked list with a bar: rows [{ k, v, sub }] */
function BarList({ rows, unit, color = BAD, empty }) {
  if (!rows.length) return <p className="p-3 text-fs-13 text-slate-500">{empty}</p>;
  const mx = Math.max(...rows.map((r) => r.v), 1);
  return (
    <div className="flex flex-col gap-1.5 p-3">
      {rows.map((r, i) => (
        <div key={`${r.k}-${i}`} className="min-w-0">
          <div className="flex items-baseline gap-2 text-fs-12">
            <span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={r.k}>{r.k}</span>
            {r.sub && <span className="text-fs-11 text-slate-500" style={{ whiteSpace: 'nowrap' }}>{r.sub}</span>}
            <b className="font-mono tabular-nums" style={{ color, whiteSpace: 'nowrap' }}>{nf(r.v)}{unit}</b>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: '#EEF2F7', marginTop: 2 }}><div style={{ width: `${Math.max(3, (r.v / mx) * 100)}%`, height: 6, borderRadius: 3, background: color, opacity: 1 - i * 0.12 }} /></div>
        </div>))}
    </div>
  );
}

export default function DixonAiLines() {
  const ALL = useOleLines();
  const today = serverToday();
  const yest = addDays(today, -1);
  const [mode, setMode] = useState('yest');
  const [rng, setRng] = useState({ start: `${today.slice(0, 8)}01`, end: today });
  const range = mode === 'yest' ? { start: yest, end: yest } : mode === 'month' ? { start: `${today.slice(0, 8)}01`, end: today } : rng;
  const oneDay = range.start === range.end;
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: ALL, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL, lastScans }) : R0),
    [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const hpr = ui?.hpr || { rate: 65 };
  const [rates, setRates] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setRates(r?.cost || {}); }).catch(() => { if (!off) setRates({}); }); return () => { off = true; }; }, []);
  // the Assembly plan of the day (one day only)
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    let off = false; setPlan(null);
    if (!oneDay) return undefined;
    api.olePlan(range.start).then((j) => { if (!off) setPlan(j?.plan || null); }).catch(() => { if (!off) setPlan(null); });
    return () => { off = true; };
  }, [range.start, oneDay]);

  const S = useMemo(() => {
    if (!R) return null;
    let PL = null; try { PL = rates ? lossCost(R, ALL, { setups: D.ent.setup, hpr, cost: rates }) : null; } catch { PL = null; }
    const AD = availDash(R, ALL), PD = perfDash(R, ALL);
    const defects = new Map();   // defect → { qty, lines }
    const hours = new Map();     // line → hour → { qty, plan }
    const lines = ALL.map((l) => {
      const t = oleSum((R.days || []).map((d) => d.byLine?.[l]?.total));
      const a = AD.lines.find((x) => String(x.line) === String(l)) || {};
      const p = PD.lines.find((x) => String(x.line) === String(l)) || {};
      const c = (PL?.lines || []).find((x) => String(x.line) === String(l));
      let rw = 0;
      const H = {};
      for (const d of R.days || []) for (const r of d.byLine?.[l]?.rows || []) {
        if (r.future || r.closed) continue;
        if (r.qty > 0 || r.planQty > 0) { const o = H[r.hour] || { qty: 0, plan: 0 }; o.qty += r.qty || 0; o.plan += r.planQty > 0 ? r.planQty : 0; H[r.hour] = o; }
        const e = r.e || normEntry(r.entry);
        for (const x of e.rework || []) { const q = Number(x.qty) || 0; if (!q) continue; rw += q; const k = x.reason || 'Not given'; const o = defects.get(k) || { name: k, qty: 0, lines: new Set() }; o.qty += q; o.lines.add(l); defects.set(k, o); }
      }
      hours.set(l, H);
      const target = planTargetOf(t) ?? p.target ?? null;
      const dp = plan && oneDay ? dayPlanOf({ rows: plan.rows || [], totals: plan.totals || null, line: l, made: t.qty || 0 }) : null;
      return {
        line: l, plan: dp?.plan || null, target, qty: t.qty || 0, ach: target ? (t.qty || 0) / target : null,
        ole: t.ole ?? null, A: t.A ?? null, P: t.P ?? null, Q: t.Q ?? null,
        planned: a.planned || 0, run: a.run || 0, idle: a.idle || 0, stops: a.stops || 0, topReason: a.topReason?.name || null,
        rework: rw, fpy: t.qty > 0 ? 1 - rw / t.qty : null, std: p.std || null, act: p.act || null,
        tgtUpph: c?.tgtUpph ?? null, achUpph: c?.achUpph ?? null, pl: c ? c.lossRs : null,
      };
    });
    const sum = (k) => lines.reduce((s, x) => s + (Number(x[k]) || 0), 0);
    const T = oleSum((R.days || []).flatMap((d) => ALL.map((l) => d.byLine?.[l]?.total)));
    const tgt = sum('target');
    const total = { plan: lines.some((x) => x.plan) ? sum('plan') : null, target: tgt || null, qty: sum('qty'), ach: tgt ? sum('qty') / tgt : null, ole: T.ole ?? null, A: T.A ?? null, P: T.P ?? null, Q: T.Q ?? null,
      planned: sum('planned'), run: sum('run'), idle: sum('idle'), stops: sum('stops'), rework: sum('rework'), pl: PL ? PL.total.lossRs : null,
      tgtUpph: PL?.total?.tgtUpph ?? null, achUpph: PL?.total?.achUpph ?? null };
    total.fpy = total.qty > 0 ? 1 - total.rework / total.qty : null;
    const allHours = [...new Set([...hours.values()].flatMap((H) => Object.keys(H).map(Number)))].sort((a, b) => a - b);
    return {
      lines, total, hours, allHours,
      reasons: (AD.reasons || []).slice(0, 8),
      defects: [...defects.values()].sort((a, b) => b.qty - a.qty).slice(0, 8),
      slow: (PD.slow || []).slice(0, 8),
    };
  }, [R, rates, plan, ALL, D.ent.setup, oneDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const periodText = oneDay ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const T = S?.total;
  const F = useMemo(() => aiFindings(S), [S]);
  const [full, setFull] = useState(false);
  const tiles = T ? [
    ...(T.plan != null ? [['Plan', nf(T.plan), NAVY]] : []), ['Target', nf(T.target), NAVY], ['Actual', nf(T.qty), NAVY], ['Achieved', p1(T.ach), tone(T.ach, 1, 0.85)],
    ['PE', p1(T.ole), tone(T.ole)], ['Availability', p1(T.A), tone(T.A)], ['Performance', p1(T.P), tone(T.P)], ['Quality', p1(T.Q), tone(T.Q, 0.98, 0.95)],
    ['Idle h', h1(T.idle), T.idle > 0 ? BAD : GOOD], ['Rework', nf(T.rework), T.rework > 0 ? BAD : GOOD], ['UPPH', T.achUpph != null ? T.achUpph.toFixed(2) : '—', tone(T.tgtUpph ? T.achUpph / T.tgtUpph : null, 1, 0.9)],
    ['P&L', rsS(T.pl), T.pl == null ? '#64748B' : T.pl > 0 ? BAD : GOOD],
  ] : [];
  // rows of the full line-by-line table: [label, (x) => [text, colour, bg, big]]
  const ROWS = [
    ...(S?.lines.some((x) => x.plan) ? [['Plan', (x) => [nf(x.plan)]]] : []),
    ['Target', (x) => [nf(x.target)]],
    ['Actual', (x) => [nf(x.qty), null, null, true]],
    ['Achieved', (x) => [p1(x.ach), tone(x.ach, 1, 0.85), bgTone(x.ach)]],
    ['Short / excess', (x) => [x.target ? `${x.qty - x.target >= 0 ? '+' : ''}${nf(x.qty - x.target)}` : '—', x.target ? (x.qty >= x.target ? GOOD : BAD) : null]],
    ['OLE (line) / PE (all)', (x) => [p1(x.ole), tone(x.ole), bgTone(x.ole, 0.95)]],
    ['Availability', (x) => [p1(x.A), tone(x.A)]],
    ['Performance', (x) => [p1(x.P), tone(x.P)]],
    ['Quality', (x) => [p1(x.Q), tone(x.Q, 0.98, 0.95)]],
    ['Planned h', (x) => [h1(x.planned)]],
    ['Run h', (x) => [h1(x.run)]],
    ['Idle h', (x) => [h1(x.idle), x.idle > 0 ? BAD : null]],
    ['Stops', (x) => [nf(x.stops)]],
    ['Top idle reason', (x) => [x.topReason || '—']],
    ['Cycle act / std (s)', (x) => [x.act && x.std ? `${x.act.toFixed(2)} / ${x.std.toFixed(2)}` : '—', x.act && x.std ? (x.act <= x.std ? GOOD : BAD) : null]],
    ['Rework', (x) => [nf(x.rework), x.rework > 0 ? BAD : null]],
    ['FPY', (x) => [x.fpy == null ? '—' : `${(x.fpy * 100).toFixed(2)}%`, tone(x.fpy, 0.98, 0.95)]],
    ['UPPH act / tgt', (x) => [x.achUpph != null ? `${x.achUpph.toFixed(2)} / ${x.tgtUpph != null ? x.tgtUpph.toFixed(2) : '—'}` : '—', x.tgtUpph ? tone(x.achUpph / x.tgtUpph, 1, 0.9) : null]],
    ['P&L', (x) => [rsS(x.pl), x.pl == null ? null : x.pl > 0 ? BAD : GOOD]],
  ];
  const vt = F.verdict ? TONE[F.verdict.tone] : null;
  const MC = { padding: '6px 6px', fontSize: 13, borderBottom: '1px solid #E2E8F0', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: 'ui-monospace, monospace', fontWeight: 700 };

  return (
    <section className="flex flex-col gap-2.5" data-testid="dixon-ai-lines">
      <style>{'@keyframes dxaiP{0%,100%{opacity:.35;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}.dxai-pulse{display:inline-block;width:10px;height:10px;border-radius:50%;background:#1F4E8C;animation:dxaiP 1.1s ease-in-out infinite}'}</style>
      <div className="flex flex-wrap items-center gap-2 rounded-xl px-4 py-2 text-white shadow-sm" style={{ background: 'linear-gradient(90deg,#0B2545,#1F4E8C)' }}>
        <Sparkles size={20} aria-hidden />
        <h2 className="text-fs-18 font-extrabold">Dixon AI — {mode === 'yest' ? 'yesterday' : mode === 'month' ? 'this month' : 'date range'}</h2>
        <span className="rounded-md px-2 py-0.5 text-fs-13 font-bold" style={{ background: 'rgba(255,255,255,.15)' }}>{periodText}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {[['yest', 'Yesterday'], ['month', 'This month'], ['range', 'Date range']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className="h-8 rounded-md px-3 text-fs-13 font-bold"
              style={mode === k ? { background: '#fff', color: NAVY } : { background: 'rgba(255,255,255,.12)', color: '#fff', border: '1px solid rgba(255,255,255,.3)' }}>{l}</button>))}
          {mode === 'range' && (<>
            <DateField value={rng.start} max={rng.end} onChange={(e) => setRng((r) => ({ ...r, start: e.target.value || r.start }))} className="h-8 rounded-md px-2 text-fs-13 text-slate-900" aria-label="From" />
            <DateField value={rng.end} max={today} min={rng.start} onChange={(e) => setRng((r) => ({ ...r, end: e.target.value || r.end }))} className="h-8 rounded-md px-2 text-fs-13 text-slate-900" aria-label="To" />
          </>)}
        </div>
      </div>
      {!S ? <p className="rounded-xl bg-white py-8 text-center text-fs-14 text-slate-500">Reading the numbers…</p> : (<>
        <div className="lp-ai-tiles grid gap-2" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }} data-testid="ai-tiles">
          {tiles.map(([k, v, c]) => (
            <div key={k} className="flex flex-col items-center justify-center rounded-lg bg-white px-1 py-1.5 shadow-sm" style={{ border: '1px solid #CBD5E1', borderTop: `3px solid ${c}` }}>
              <span className="text-fs-10 font-bold uppercase text-slate-500" style={{ whiteSpace: 'nowrap' }}>{k}</span>
              <span className="font-mono text-fs-18 font-extrabold tabular-nums" style={{ color: c, whiteSpace: 'nowrap' }}>{v}</span>
            </div>))}
        </div>

        <div className="lp-stack-ph grid gap-2.5" style={{ gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', alignItems: 'start' }}>
          <div className="flex min-w-0 flex-col gap-2.5">
            <section className="overflow-hidden rounded-xl bg-white shadow-sm" style={{ border: '1px solid #CBD5E1' }} data-testid="ai-findings">
              {F.verdict && (
                <div className="flex items-start gap-3 px-3 py-2.5" style={{ background: vt[1], borderBottom: `2px solid ${vt[2]}` }}>
                  <span style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, background: vt[0] }} />
                  <div className="min-w-0">
                    <div className="text-fs-16 font-extrabold" style={{ color: vt[0] }}>{F.verdict.title}</div>
                    <div className="text-fs-13 text-slate-700">{F.verdict.text}</div>
                  </div>
                </div>)}
              <div className="lp-ai-2 grid gap-x-3" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
                {F.points.map((p) => (
                  <div key={p.key} className="flex items-start gap-2 px-3 py-2" style={{ borderBottom: '1px solid #EEF2F7' }}>
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: TONE[p.tone][0], marginTop: 5, flexShrink: 0 }} />
                    <div className="min-w-0">
                      <div className="text-fs-13 font-extrabold" style={{ color: TONE[p.tone][0] }}>{p.title}</div>
                      <div className="text-fs-12 text-slate-700">{p.text}</div>
                    </div>
                  </div>))}
              </div>
              {F.actions.length > 0 && (
                <div className="px-3 py-2" style={{ background: '#F7F9FC' }}>
                  <div className="mb-1 text-fs-12 font-extrabold uppercase" style={{ color: NAVY }}>Action points</div>
                  <ol className="flex flex-col gap-0.5" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                    {F.actions.map((a, i) => (
                      <li key={i} className="flex items-start gap-2 text-fs-13 text-slate-800">
                        <span className="font-extrabold text-white" style={{ background: NAVY, borderRadius: 999, minWidth: 18, height: 18, fontSize: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>{i + 1}</span>{a}</li>))}
                  </ol>
                </div>)}
            </section>
            <AiPanel S={S} period={periodText} />
          </div>

          <div className="flex min-w-0 flex-col gap-2.5">
            <Card title="Lines at a glance" right={<button type="button" onClick={() => setFull((v) => !v)} className="rounded-md px-2 py-0.5 text-fs-12 font-bold" style={{ border: '1px solid #BFD3EE', color: NAVY, background: '#fff' }}>{full ? 'Hide full table' : 'Full table'}</button>}>
              <table className="w-full border-collapse" data-testid="ai-line-table">
                <thead><tr>{['Line', 'Target', 'Actual', 'Ach.', 'OLE', 'Idle h', 'Rework', 'P&L'].map((h) => <th key={h} style={{ ...TH, padding: '5px 6px' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {[...S.lines, { ...T, line: 'all' }].map((x) => (
                    <tr key={x.line} style={x.line === 'all' ? { background: '#F1F5F9' } : undefined}>
                      <td style={{ ...MC, fontFamily: 'inherit', fontWeight: 800 }}>{x.line === 'all' ? <b style={{ color: NAVY }}>All</b> : `Line ${x.line}`}</td>
                      <td style={MC}>{nf(x.target)}</td>
                      <td style={{ ...MC, fontWeight: 800 }}>{nf(x.qty)}</td>
                      <td style={{ ...MC, color: tone(x.ach, 1, 0.85), background: bgTone(x.ach) }}>{p1(x.ach)}</td>
                      <td style={{ ...MC, color: tone(x.ole) }}>{p1(x.ole)}{x.line === 'all' && <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 800, color: '#fff', background: NAVY, borderRadius: 4, padding: '1px 4px', fontFamily: 'inherit' }}>PE</span>}</td>
                      <td style={{ ...MC, color: x.idle > 0 ? BAD : '#0F172A' }}>{h1(x.idle)}</td>
                      <td style={{ ...MC, color: x.rework > 0 ? BAD : '#0F172A' }}>{nf(x.rework)}</td>
                      <td style={{ ...MC, color: x.pl == null ? '#64748B' : x.pl > 0 ? BAD : GOOD }}>{rsS(x.pl)}</td>
                    </tr>))}
                </tbody>
              </table>
            </Card>
            {S.allHours.length > 0 && (
              <Card title="Hour by hour — actual / plan" right={<span className="text-fs-11 text-slate-500">{oneDay ? 'green ≥ plan · amber 85–99% · red < 85%' : 'all days added'}</span>}>
                <table className="w-full border-collapse" data-testid="ai-hour-table">
                  <thead><tr><th style={{ ...TH, padding: '4px 4px' }}>Line</th>{S.allHours.map((h) => <th key={h} style={{ ...TH, padding: '4px 2px', fontSize: 11 }}>{String(h).padStart(2, '0')}</th>)}</tr></thead>
                  <tbody>
                    {S.lines.map((x) => { const H = S.hours.get(x.line) || {}; return (
                      <tr key={x.line}>
                        <td style={{ ...TD, padding: '3px 4px', fontWeight: 800, fontSize: 12 }}>L{x.line}</td>
                        {S.allHours.map((h) => { const o = H[h]; const r = o && o.plan > 0 ? o.qty / o.plan : null;
                          return <td key={h} style={{ padding: '3px 1px', borderBottom: '1px solid #fff', borderRight: '1px solid #fff', textAlign: 'center', background: o ? bgTone(r) : '#F8FAFC', fontFamily: 'ui-monospace, monospace', lineHeight: 1.1 }} title={o ? `${nf(o.qty)} / ${nf(o.plan)}` : ''}>
                            {o ? <><b style={{ color: tone(r, 1, 0.85), fontSize: 12 }}>{nf(o.qty)}</b><div style={{ fontSize: 9.5, color: '#64748B' }}>{o.plan > 0 ? nf(o.plan) : '—'}</div></> : <span style={{ color: '#CBD5E1' }}>·</span>}</td>; })}
                      </tr>); })}
                  </tbody>
                </table>
              </Card>)}
            <div className="lp-ai-3 grid gap-2.5" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <Card title="Top stop reasons"><BarList rows={S.reasons.slice(0, 5).map((r) => ({ k: r.name, v: r.min, sub: `L${(r.lines || []).join(',')}` }))} unit=" min" empty="No idle time written." /></Card>
              <Card title="Top defects"><BarList rows={S.defects.slice(0, 5).map((r) => ({ k: r.name, v: r.qty, sub: `L${[...r.lines].sort().join(',')}` }))} unit=" pcs" color="#B45309" empty="No rework written." /></Card>
              <Card title="Slowest models"><BarList rows={S.slow.slice(0, 5).map((m) => ({ k: m.model, v: m.lostMin, sub: `L${m.line} · ${m.act ? m.act.toFixed(1) : '—'}/${m.std ? m.std.toFixed(1) : '—'} s` }))} unit=" min" color="#7C3AED" empty="No model slower than standard." /></Card>
            </div>
          </div>
        </div>

        {full && (
          <Card title="Line by line — full table" right={<span className="text-fs-12 text-slate-500">green = on target · amber = close · red = behind</span>}>
            <table className="w-full border-collapse" data-testid="ai-full-table">
              <thead><tr><th style={{ ...TH, textAlign: 'left' }}>Metric</th>{S.lines.map((x) => <th key={x.line} style={TH}>Line {x.line}</th>)}<th style={{ ...TH, background: '#1F4E8C' }}>All lines</th></tr></thead>
              <tbody>
                {ROWS.map(([k, f]) => {
                  const tv = f(T);
                  return (
                    <tr key={k}>
                      <td style={{ ...TD, fontWeight: 700, color: '#334155' }}>{k}</td>
                      {S.lines.map((x) => { const [v, c, bg, big] = f(x); return <td key={x.line} style={{ ...TD, textAlign: 'center', fontFamily: 'ui-monospace, monospace', fontWeight: big ? 800 : 700, color: c || '#0F172A', background: bg || undefined, fontSize: big ? 15 : 13 }}>{v}</td>; })}
                      <td style={{ ...TD, textAlign: 'center', fontFamily: 'ui-monospace, monospace', fontWeight: 800, color: tv[1] || NAVY, background: '#F1F5F9' }}>{k === 'Top idle reason' ? (S.reasons[0]?.name || '—') : k === 'Cycle act / std (s)' ? '—' : tv[0]}</td>
                    </tr>);
                })}
              </tbody>
            </table>
          </Card>)}
      </>)}
    </section>
  );
}
