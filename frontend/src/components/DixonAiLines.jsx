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
  const tiles = T ? [
    ...(T.plan != null ? [['Plan', nf(T.plan), NAVY]] : []), ['Target', nf(T.target), NAVY], ['Actual', nf(T.qty), NAVY], ['Achieved', p1(T.ach), tone(T.ach, 1, 0.85)],
    ['PE', p1(T.ole), tone(T.ole)], ['Availability', p1(T.A), tone(T.A)], ['Performance', p1(T.P), tone(T.P)], ['Quality', p1(T.Q), tone(T.Q, 0.98, 0.95)],
    ['Idle h', h1(T.idle), T.idle > 0 ? BAD : GOOD], ['Rework', nf(T.rework), T.rework > 0 ? BAD : GOOD], ['UPPH', T.achUpph != null ? T.achUpph.toFixed(2) : '—', tone(T.tgtUpph ? T.achUpph / T.tgtUpph : null, 1, 0.9)],
    ['P&L', rsS(T.pl), T.pl == null ? '#64748B' : T.pl > 0 ? BAD : GOOD],
  ] : [];
  // rows of the line-by-line table: [label, (x) => [text, colour, bg, big]]
  const ROWS = [
    ...(S?.lines.some((x) => x.plan) ? [['Plan', (x) => [nf(x.plan)]]] : []),
    ['Target', (x) => [nf(x.target)]],
    ['Actual', (x) => [nf(x.qty), null, null, true]],
    ['Achieved', (x) => [p1(x.ach), tone(x.ach, 1, 0.85), bgTone(x.ach)]],
    ['Short / excess', (x) => [x.target ? `${x.qty - x.target >= 0 ? '+' : ''}${nf(x.qty - x.target)}` : '—', x.target ? (x.qty >= x.target ? GOOD : BAD) : null]],
    ['PE', (x) => [p1(x.ole), tone(x.ole), bgTone(x.ole, 0.95)]],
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
  const best = S ? [...S.lines].filter((x) => x.ole != null).sort((a, b) => b.ole - a.ole) : [];

  return (
    <section className="flex flex-col gap-3" data-testid="dixon-ai-lines">
      <div className="flex flex-wrap items-center gap-2 rounded-xl px-4 py-3 text-white shadow-sm" style={{ background: 'linear-gradient(90deg,#0B2545,#1F4E8C)' }}>
        <Sparkles size={20} aria-hidden />
        <h2 className="text-fs-18 font-extrabold">Dixon AI — {mode === 'yest' ? 'yesterday' : mode === 'month' ? 'this month' : 'date range'} in numbers</h2>
        <span className="rounded-md px-2 py-0.5 text-fs-13 font-bold" style={{ background: 'rgba(255,255,255,.15)' }}>{periodText}</span>
        {best.length > 1 && <span className="text-fs-13 font-semibold" style={{ opacity: 0.9 }}>Best: Line {best[0].line} ({p1(best[0].ole)}) · Lowest: Line {best[best.length - 1].line} ({p1(best[best.length - 1].ole)})</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {[['yest', 'Yesterday'], ['month', 'This month'], ['range', 'Date range']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className="h-9 rounded-md px-3 text-fs-13 font-bold"
              style={mode === k ? { background: '#fff', color: NAVY } : { background: 'rgba(255,255,255,.12)', color: '#fff', border: '1px solid rgba(255,255,255,.3)' }}>{l}</button>))}
          {mode === 'range' && (<>
            <input type="date" value={rng.start} max={rng.end} onChange={(e) => setRng((r) => ({ ...r, start: e.target.value || r.start }))} className="h-9 rounded-md px-2 text-fs-13 text-slate-900" aria-label="From" />
            <input type="date" value={rng.end} max={today} min={rng.start} onChange={(e) => setRng((r) => ({ ...r, end: e.target.value || r.end }))} className="h-9 rounded-md px-2 text-fs-13 text-slate-900" aria-label="To" />
          </>)}
        </div>
      </div>
      {!S ? <p className="rounded-xl bg-white py-8 text-center text-fs-14 text-slate-500">Reading the numbers…</p> : (<>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))' }} data-testid="ai-tiles">
          {tiles.map(([k, v, c]) => (
            <div key={k} className="flex flex-col items-center justify-center rounded-xl bg-white px-2 py-2 shadow-sm" style={{ border: '1px solid #CBD5E1', borderTop: `3px solid ${c}` }}>
              <span className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{k}</span>
              <span className="font-mono text-fs-20 font-extrabold tabular-nums" style={{ color: c }}>{v}</span>
            </div>))}
        </div>

        <Card title="Line by line" right={<span className="text-fs-12 text-slate-500">green = on target · amber = close · red = behind</span>}>
          <table className="w-full border-collapse" data-testid="ai-line-table">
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
        </Card>

        {S.allHours.length > 0 && (
          <Card title="Hour by hour — actual / plan" right={<span className="text-fs-12 text-slate-500">{oneDay ? 'the day' : 'all days of the period added'}</span>}>
            <table className="w-full border-collapse" data-testid="ai-hour-table">
              <thead><tr><th style={{ ...TH, textAlign: 'left' }}>Line</th>{S.allHours.map((h) => <th key={h} style={TH}>{String(h).padStart(2, '0')}</th>)}<th style={{ ...TH, background: '#1F4E8C' }}>Total</th></tr></thead>
              <tbody>
                {S.lines.map((x) => { const H = S.hours.get(x.line) || {}; return (
                  <tr key={x.line}>
                    <td style={{ ...TD, fontWeight: 800 }}>Line {x.line}</td>
                    {S.allHours.map((h) => { const o = H[h]; const r = o && o.plan > 0 ? o.qty / o.plan : null;
                      return <td key={h} style={{ ...TD, textAlign: 'center', background: o ? bgTone(r) : undefined, fontFamily: 'ui-monospace, monospace' }} title={o ? `${nf(o.qty)} / ${nf(o.plan)}` : ''}>
                        {o ? <><b style={{ color: tone(r, 1, 0.85), fontSize: 13 }}>{nf(o.qty)}</b><div style={{ fontSize: 10.5, color: '#64748B' }}>{o.plan > 0 ? `/${nf(o.plan)}` : 'no plan'}</div></> : <span style={{ color: '#CBD5E1' }}>·</span>}</td>; })}
                    <td style={{ ...TD, textAlign: 'center', fontWeight: 800, background: '#F1F5F9', fontFamily: 'ui-monospace, monospace' }}>{nf(x.qty)}</td>
                  </tr>); })}
              </tbody>
            </table>
          </Card>
        )}

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
          <Card title="Top idle reasons">
            {!S.reasons.length ? <p className="p-3 text-fs-13 text-slate-500">No idle time written.</p> : (
              <table className="w-full border-collapse"><thead><tr>{['Reason', 'Dept', 'Min', 'Lines'].map((h) => <th key={h} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{S.reasons.map((r) => <tr key={r.name}><td style={TD}>{r.name}</td><td style={{ ...TD, color: '#475569' }}>{r.dept}</td><td style={{ ...TD, textAlign: 'right', fontWeight: 800, color: BAD, fontFamily: 'ui-monospace, monospace' }}>{nf(r.min)}</td><td style={{ ...TD, textAlign: 'center' }}>{(r.lines || []).join(', ')}</td></tr>)}</tbody></table>)}
          </Card>
          <Card title="Top defects (rework)">
            {!S.defects.length ? <p className="p-3 text-fs-13 text-slate-500">No rework written.</p> : (
              <table className="w-full border-collapse"><thead><tr>{['Defect', 'Qty', 'Lines'].map((h) => <th key={h} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{S.defects.map((r) => <tr key={r.name}><td style={TD}>{r.name}</td><td style={{ ...TD, textAlign: 'right', fontWeight: 800, color: BAD, fontFamily: 'ui-monospace, monospace' }}>{nf(r.qty)}</td><td style={{ ...TD, textAlign: 'center' }}>{[...r.lines].sort().join(', ')}</td></tr>)}</tbody></table>)}
          </Card>
          <Card title="Slowest models (vs standard cycle)">
            {!S.slow.length ? <p className="p-3 text-fs-13 text-slate-500">No model slower than its standard.</p> : (
              <table className="w-full border-collapse"><thead><tr>{['Model', 'Line', 'Act / std s', 'Lost min'].map((h) => <th key={h} style={TH}>{h}</th>)}</tr></thead>
                <tbody>{S.slow.map((m, i) => <tr key={`${m.model}-${m.line}-${i}`}><td style={TD}>{m.model}</td><td style={{ ...TD, textAlign: 'center' }}>{m.line}</td><td style={{ ...TD, textAlign: 'center', fontFamily: 'ui-monospace, monospace' }}>{m.act ? m.act.toFixed(2) : '—'} / {m.std ? m.std.toFixed(2) : '—'}</td><td style={{ ...TD, textAlign: 'right', fontWeight: 800, color: BAD, fontFamily: 'ui-monospace, monospace' }}>{nf(m.lostMin)}</td></tr>)}</tbody></table>)}
          </Card>
        </div>
      </>)}
    </section>
  );
}
