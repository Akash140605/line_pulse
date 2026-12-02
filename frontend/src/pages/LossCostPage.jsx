import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, IndianRupee, Save } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, useOleData, useOleLines, groupNameOf, plantOf } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { oleRange, hm2 } from '../utils/ole';
import { lossCost, reworkRate, rs, rsShort, FREEZE_MP } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import { exportPanel } from '../utils/domExcel';
import { DataBar } from '../components/PbiParts';
import { useAuth } from '../components/AuthGate';
import { api } from '../api';

import { useSharedState } from '../utils/sharedFilter';
/**
 * 30-11-2026: "Loss in ₹" — every loss of the lines turned into rupees on one screen:
 * availability (idle time), performance (speed loss) and quality (rework, dismantle, rejection), line by line,
 * by department and by reason, with the calculation written out below — by the plant's HPR formula: minutes ÷ 60 ×
 * manpower of the Morning entry × ₹ per man-hour (Setup → HPR, overtime factor); rework × ₹ per piece (the admin's, 55).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const td = 'border-b border-slate-100 px-2 py-1.5 whitespace-nowrap';
const C = { A: '#2E75B6', P: '#D97706', Q: '#DC2626', T: '#1F3864' };
const hrs = (min) => { const h = (min || 0) / 60; return `${h <= -0.005 ? '−' : ''}${Math.abs(h).toFixed(2)} h`; };   // a minus (made up) with a real minus sign
const mins = (m) => `${Math.round(m)} min`;   // 01-12-2026: idle time in whole minutes — Availability ₹ = min ÷ 60 × manpower × ₹ can be checked
/** 01-12-2026: what every column of the day-by-day table is (on hover) */
const DAY_TIP = {
  'Man-hours': 'Manpower × the hours the line was planned to work (lunch and tea breaks out)',
  Target: "The day's target pieces: the hour plans of the HPR / SAWM KPI (an hour without a plan of its own at the pace of the other hours)",
  'Tgt UPPH': 'Target ÷ man-hours', 'Ach UPPH': 'Made ÷ man-hours',
  'Time loss ₹': '(Target − Made) ÷ Tgt UPPH × ₹ per man-hour — minus: more made than the target',
  'Idle time': 'Minutes the line stood (as on the Availability dashboard)',
  'Availability Profit/Loss ₹': 'Idle min ÷ 60 × manpower × ₹ per man-hour: the man-hours the line stood',
  'Performance Profit/Loss ₹': 'Time loss ₹ − Availability ₹: lost while the line ran (minus: it ran faster than the target and made up idle time)',
  'Rework pcs': 'Reworked pieces (Quality entry); rejected pieces are not costed', 'Quality Profit/Loss ₹': 'Reworked pieces × ₹ per piece', 'Loss ₹': 'Time loss ₹ + Quality ₹', 'Profit / Loss ₹': 'Time loss ₹ + Quality ₹ — Loss in red, Profit (made more than the target) in green',
};
const minus = (v) => (v != null && Math.round(v) < 0 ? { color: '#047857' } : undefined);   // a gain (more made than the target) in green
/** 02-12-2026 (plant: "profit green, loss red" — then "write it in the heading, keep it standard"): a ₹ figure in red (loss) or
 *  green (profit: made more than the target), no sign and no word on the figure — the heading says Profit / Loss */
export const plText = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const r = Math.round(v); return r > 0 ? `Loss ${rs(r)}` : r < 0 ? `Profit ${rs(-r)}` : rs(0); };
const pl = (v, { dark = false, short = false } = {}) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Math.round(v), a = Math.abs(v), txt = short ? rsShort(a) : rs(Math.abs(r));
  const col = r > 0 ? (dark ? '#FCA5A5' : '#B91C1C') : r < 0 ? (dark ? '#6EE7B7' : '#047857') : (dark ? '#E2E8F0' : '#64748B');
  return <span className="whitespace-nowrap" style={{ color: col }} data-pl={r > 0 ? 'loss' : r < 0 ? 'profit' : 'zero'} data-excel={rs(r)}>{r === 0 ? rs(0) : txt}</span>;
};
const pc = (v) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);
const pcTone = (v) => (v == null ? '#64748B' : v >= 0.85 ? '#047857' : v >= 0.7 ? '#B45309' : '#B91C1C');
const LineName = ({ l }) => <span className="whitespace-nowrap font-bold text-slate-900">Line {l}{plantOf(l) ? <span className="ml-1 text-fs-12 font-semibold text-slate-500">({plantOf(l)})</span> : null}</span>;

function Kpi({ name, value, vt, sub, color, testid, share = null, factor }) {
  return (
    <div data-testid={testid} className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderLeft: `4px solid ${color}` }} title={`${name}: ${vt ?? value}${sub ? ` — ${sub}` : ''}`}>
      <div className="flex items-baseline justify-between gap-2"><span className="text-fs-12 font-extrabold uppercase tracking-wide text-slate-600">{name}</span>{share != null && <span className="font-mono text-fs-12 font-bold text-slate-500">{share}%</span>}</div>
      <div className="mt-0.5 flex items-baseline justify-between gap-2 whitespace-nowrap"><span className="font-mono font-extrabold leading-tight tabular-nums text-slate-900" style={{ fontSize: 24 }}>{value}</span>
        {factor !== undefined && <span className="font-mono font-extrabold tabular-nums" style={{ fontSize: 18, color: pcTone(factor) }} title={`${name} of the period (as on the OLE pages)`}>{pc(factor)}</span>}</div>
      <div className="truncate text-fs-12 font-semibold text-slate-500">{sub}</div>
    </div>
  );
}

/** the admin's one rate: ₹ per reworked piece (the man-hour rate and the overtime factor are in Setup → HPR) */
function Rates({ cost, rate, ids, onSaved }) {
  const [v, setV] = useState(String(reworkRate(cost)));
  // 01-12-2026: frozen manpower — one fixed head count per line for every figure of this page (and the live UPPH)
  const [fz, setFz] = useState(cost?.freeze === true);
  const [mp, setMp] = useState(() => ({ ...FREEZE_MP, ...(cost?.mp || {}) }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setV(String(reworkRate(cost))); setFz(cost?.freeze === true); setMp({ ...FREEZE_MP, ...(cost?.mp || {}) }); }, [cost]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const n = Number(v);
      const r = await api.saveOleCost({ rework: Number.isFinite(n) && n >= 0 ? n : 55, freeze: fz, mp: Object.fromEntries(Object.entries(mp).map(([l, x]) => [l, Number(x)]).filter(([, x]) => Number.isInteger(x) && x > 0)) });
      onSaved(r?.cost || { rework: n, freeze: fz, mp }); setMsg({ text: 'Saved.' });
    } catch (e) { setMsg({ bad: true, text: e?.message || 'Could not save.' }); }
    setBusy(false);
  };
  return (
    <section className={card} aria-label="Cost rates" data-testid="lc-rates">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3"><h3 className="text-fs-15 font-extrabold text-dixon-navy">Rates and manpower</h3><span className="text-fs-12 font-semibold text-slate-500">admin only · used for every period</span></div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2 text-fs-13">
        <label className="font-bold text-slate-700">₹ per reworked piece
          <input type="number" min="0" step="any" inputMode="decimal" data-testid="lc-rate-rework" value={v} onChange={(e) => setV(e.target.value)} className="ml-2 h-8 rounded-md border border-slate-300 px-2 text-right font-mono text-fs-13" style={{ width: 110 }} /></label>
        <label className="inline-flex items-center gap-1.5 font-bold text-slate-700"><input type="checkbox" data-testid="lc-freeze" checked={fz} onChange={(e) => setFz(e.target.checked)} /> Freeze manpower</label>
        {(ids || []).map((l) => (
          <label key={l} className={`font-bold ${fz ? 'text-slate-700' : 'text-slate-400'}`}>Line {l}
            <input type="number" min="1" max="1000" step="1" inputMode="numeric" disabled={!fz} data-testid={`lc-freeze-${l}`} value={mp[l] ?? ''} onChange={(e) => setMp((o) => ({ ...o, [l]: e.target.value }))} className="ml-1.5 h-8 rounded-md border border-slate-300 px-2 text-right font-mono text-fs-13" style={{ width: 74, background: fz ? undefined : '#F1F5F9' }} /></label>))}
        <button type="button" disabled={busy} onClick={save} data-testid="lc-rates-save" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Save size={15} aria-hidden="true" /> Save</button>
        {msg && <span role="status" data-testid="lc-rates-msg" className={`font-semibold ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`}>{msg.text}</span>}
      </div>
      <p className="mt-1.5 text-fs-12 text-slate-600">Man-hour rate <b>₹ {nf(rate)}</b> — changed in Setup → HPR. With the freeze on, every loss and UPPH figure uses these head counts; with it off, the manpower of the Morning entry of each line and day.</p>
    </section>
  );
}

export default function LossCostPage() {
  const isAdmin = useAuth()?.role === 'admin';
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);   // 01-12-2026: the same period on every page
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));   // 01-12-2026: the same line on every page
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: ALL, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL, lastScans }) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const hpr = ui?.hpr || { rate: 65, otFrom: '18:00', otX: 2 };
  const [rates, setRates] = useState(null);
  const [ratesErr, setRatesErr] = useState('');
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setRates(r?.cost || {}); }).catch((e) => { if (!off) { setRates({}); setRatesErr(e?.message || 'The cost rates could not be read.'); } }); return () => { off = true; }; }, []);
  const [showRates, setShowRates] = useState(false);
  const [open, setOpen] = useState(null);   // a line clicked → its day-by-day calculation
  const [treeOpen, setTreeOpen] = useState(() => new Set());   // 01-12-2026: the opened rows of the bifurcation ('all' = every row)
  const [treeMore, setTreeMore] = useState(() => new Set());
  const toggleTree = (id) => setTreeOpen((o) => { const n = new Set(o === 'all' ? [] : o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const X = useMemo(() => (R && rates ? lossCost(R, IDS, { setups: D.ent.setup, hpr, cost: rates }) : null), [R, IDS, rates, D.ent.setup, hpr.rate, hpr.otFrom, hpr.otX]); // eslint-disable-line react-hooks/exhaustive-deps
  const bodyRef = useRef(null);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;

  if (!ALL.length) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>This login has no line.</div>;
  const t = X?.total;
  const posSum = t ? Math.max(0, t.availRs) + Math.max(0, t.perfRs) + Math.max(0, t.qualRs) : 0;   // 01-12-2026: a gain (minus) has no share
  const share = (v) => (posSum > 0 && v > 0 ? Math.round((v / posSum) * 100) : null);
  const maxLine = X ? Math.max(1, ...X.lines.map((x) => x.lossRs)) : 1;
  const maxDept = X ? Math.max(1, ...X.depts.map((x) => x.rs)) : 1;
  const maxReason = X ? Math.max(1, ...X.reasons.slice(0, 8).map((x) => x.rs)) : 1;
  const stack = posSum > 0 ? [['Availability', t.availRs, C.A], ['Performance', t.perfRs, C.P], ['Quality', t.qualRs, C.Q]].filter(([, v]) => v > 0) : [];
  return (
    <div className="flex flex-col gap-2" aria-label="Loss in rupees" role="region" data-testid="lc-page">
      <HeaderBar label="Loss in rupees filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
        {isAdmin && <button type="button" aria-pressed={showRates} onClick={() => setShowRates((s) => !s)} data-testid="lc-rates-open" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-800 hover:bg-slate-50"><IndianRupee size={15} aria-hidden="true" /> Rates</button>}
        <button type="button" disabled={!X} onClick={() => exportPanel(bodyRef.current, `Loss in rupees ${group}`, periodText)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-700 bg-blue-700 px-2.5 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50" aria-label="Download the screen as Excel"><FileSpreadsheet size={15} aria-hidden="true" /> Excel</button>
      </HeaderBar>
      {(D.err || ratesErr) && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-fs-14 font-semibold text-slate-700">{D.err || ratesErr}</div>}
      {isAdmin && showRates && <Rates cost={rates} rate={hpr.rate ?? 65} ids={IDS} onSaved={(c) => setRates(c)} />}
      {!X ? <PageLoader label="Reading the period" /> : (
        <div ref={bodyRef} className="flex flex-col gap-2">
          {X.frozen && <div role="status" data-testid="lc-frozen" className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-fs-13 font-semibold text-sky-900">Manpower frozen — {IDS.filter((l) => X.frozen[l] > 0).map((l) => `Line ${l}: ${X.frozen[l]}`).join(' · ')}. Every loss and UPPH figure uses these head counts (not the Morning entry){isAdmin ? ' — change or switch off in Rates.' : '.'}</div>}
          {(t.noMpMin > 0 || t.estMin > 0) && (
            <div role="status" data-testid="lc-nomp" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-fs-13 font-semibold text-amber-900">
              {t.estMin > 0 && <span>{hrs(t.estMin)} of lost time is on days without a Morning entry — costed with the standard manpower ({IDS.filter((l) => X.stdMp?.[l]).map((l) => `L${l} ${X.stdMp[l]}`).join(' · ')}; marked "std."). </span>}
              {t.noMpMin > 0 && <span>{hrs(t.noMpMin)} is on lines with no Morning entry at all in the period — counted in hours, no ₹. </span>}
              Fill the Morning entry of those days for the exact figure.
            </div>)}
          <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }} aria-label="Loss of the period in rupees">
            <Kpi testid="lc-total" name={`Total ${Math.round(t.lossRs) < 0 ? 'profit' : 'loss'} · OLE`} value={pl(t.lossRs, { short: true })} vt={plText(t.lossRs)} sub={`${group} · ${periodText}`} color={C.T} factor={t.ole} />
            <Kpi testid="lc-avail" name={`Availability · ${Math.round(t.availRs) < 0 ? 'Profit' : 'Loss'}`} value={pl(t.availRs, { short: true })} vt={plText(t.availRs)} sub={`${hm2(t.idleMin)} idle time`} color={C.A} share={share(t.availRs)} factor={t.A} />
            <Kpi testid="lc-perf" name={`Performance · ${Math.round(t.perfRs) < 0 ? 'Profit' : 'Loss'}`} value={pl(t.perfRs, { short: true })} vt={plText(t.perfRs)} sub={t.perfRs < 0 ? `ran faster than the target: a gain of ${hrs(-t.perfMin)}` : `${hrs(t.perfMin)} lost while running`} color={C.P} share={share(t.perfRs)} factor={t.P} />
            <Kpi testid="lc-qual" name={`Quality · ${Math.round(t.qualRs) < 0 ? 'Profit' : 'Loss'}`} value={pl(t.qualRs, { short: true })} vt={plText(t.qualRs)} sub={`${nf(t.rework)} rework × ₹ ${nf(X.reworkRs)}`} color={C.Q} share={share(t.qualRs)} factor={t.Q} />
          </section>
          {stack.length > 0 && (
            <div className="flex h-5 w-full overflow-hidden rounded-md" role="img" aria-label="Share of the loss: availability, performance, quality" data-testid="lc-stack">
              {stack.map(([n, v, col]) => v > 0 && <div key={n} title={`${n}: ${rs(v)} (${share(v)}%)`} className="flex items-center justify-center overflow-hidden whitespace-nowrap text-fs-12 font-extrabold text-white" style={{ width: `${(v / posSum) * 100}%`, background: col, minWidth: 2 }}>{share(v) >= 8 ? `${n} ${share(v)}%` : ''}</div>)}
            </div>)}
          <section className={card} aria-label="Profit and loss matrix line by line">
              <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">Profit &amp; loss matrix · line × kind <span className="ml-2 text-fs-12 font-bold"><span style={{ color: '#047857' }}>Profit</span> · <span style={{ color: '#B91C1C' }}>Loss</span></span> <span className="ml-2 text-fs-12 font-semibold text-slate-500">click a line for its day-by-day calculation</span></h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-fs-13" data-testid="lc-matrix">
                  <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-right`}>OLE</th><th className={`${th} text-right`}>A %</th><th className={`${th} text-right`}>P %</th><th className={`${th} text-right`}>Q %</th><th className={`${th} text-right`} title="Target pieces ÷ man-hours (manpower × hours planned)">Tgt UPPH</th><th className={`${th} text-right`} title="Pieces made ÷ man-hours">Ach UPPH</th><th className={`${th} text-right`}>Availability Profit/Loss ₹</th><th className={`${th} text-right`}>Performance Profit/Loss ₹</th><th className={`${th} text-right`}>Quality Profit/Loss ₹</th><th className={`${th} text-right`}>Profit / Loss</th><th className={`${th} text-right`} title="People on the line: average of the Morning entries of the period">Avg manpower</th></tr></thead>
                  <tbody>
                    {X.lines.map((x) => (
                      <React.Fragment key={x.line}>
                      <tr data-testid={`lc-row-${x.line}`} role="button" tabIndex={0} aria-expanded={open === x.line} onClick={() => setOpen((o) => (o === x.line ? null : x.line))} onKeyDown={(e) => e.key === 'Enter' && setOpen((o) => (o === x.line ? null : x.line))}
                        className="cursor-pointer hover:bg-sky-50" style={open === x.line ? { background: '#E0F2FE' } : undefined} title="Click: day-by-day calculation of this line">
                        <td className={td}><LineName l={x.line} /></td>
                        {[x.ole, x.A, x.P, x.Q].map((v, i) => <td key={i} className={`${td} text-right font-mono ${i ? 'font-semibold' : 'font-extrabold'}`} style={{ color: pcTone(v) }}>{pc(v)}</td>)}
                        <td className={`${td} text-right font-mono`} data-testid={`lc-tupph-${x.line}`}>{x.tgtUpph == null ? '—' : x.tgtUpph.toFixed(2)}</td>
                        <td className={`${td} text-right font-mono font-bold`} data-testid={`lc-aupph-${x.line}`} style={{ color: x.tgtUpph != null && x.achUpph != null ? (x.achUpph >= x.tgtUpph ? '#047857' : '#B91C1C') : undefined }}>{x.achUpph == null ? '—' : x.achUpph.toFixed(2)}</td>
                        <td className={`${td} text-right font-mono`} title={`${hrs(x.idleMin)} idle`}>{pl(x.availRs)}</td>
                        <td className={`${td} text-right font-mono`} title={x.perfRs < 0 ? `Ran faster than the target while running: a gain of ${hrs(-x.perfMin)} of the line` : `Lost while running: ${hrs(x.perfMin)} of the line`} style={minus(x.perfRs)}>{pl(x.perfRs)}</td>
                        <td className={`${td} text-right font-mono`} title={`${nf(x.rework)} rework`}>{pl(x.qualRs)}</td>
                        <td className={`${td} text-right font-mono font-extrabold text-slate-900`}><DataBar frac={x.lossRs / maxLine} color="#FCA5A5">{pl(x.lossRs)}</DataBar></td>
                        <td className={`${td} text-right font-mono text-slate-600`}>{x.avgMp == null ? '—' : Math.round(x.avgMp)}</td>
                      </tr>
                      {/* 01-12-2026: the day-by-day calculation opens right under the line that was clicked */}
                      {open === x.line && (
                      <tr data-testid="lc-detail-row"><td colSpan={12} style={{ padding: 0 }}>
              <div aria-label={`Line ${open} day by day`} data-testid="lc-detail" style={{ border: '2px solid #7DD3FC', borderTop: 0, background: '#F8FAFC', padding: '8px 10px' }}>
                <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3">
                  <h3 className="text-fs-15 font-extrabold text-dixon-navy">Line {open} · day-by-day calculation</h3>
                  <span className="text-fs-12 font-semibold text-slate-500" data-testid="lc-formula">Time loss ₹ = (Target − Made) ÷ Tgt UPPH × ₹ {nf(X.rate)} · Availability ₹ = idle min ÷ 60 × manpower × ₹ {nf(X.rate)} · Performance ₹ = Time loss ₹ − Availability ₹ · Quality ₹ = rework × ₹ {nf(X.reworkRs)} · Loss ₹ = Time loss ₹ + Quality ₹ · <b className="text-emerald-700">−₹ (green)</b> = gained: more made than the target, or idle time made up by running faster · "std." = no Morning entry that day, the standard manpower of the line used</span>
                  <button type="button" onClick={() => setOpen(null)} className="ml-auto text-fs-13 font-bold text-blue-800 hover:underline">Close</button>
                </div>
                <div className="overflow-auto" style={{ maxHeight: 340 }}>
                  <table className="w-full border-collapse text-fs-13">
                    <thead><tr>{['Date', 'Manpower', 'Man-hours', 'Target', 'Made', 'Tgt UPPH', 'Ach UPPH', 'Time loss ₹', 'Idle time', 'Availability Profit/Loss ₹', 'Performance Profit/Loss ₹', 'Rework pcs', 'Quality Profit/Loss ₹', 'Profit / Loss ₹'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0 }} title={DAY_TIP[h]}>{h}</th>)}</tr></thead>
                    <tbody>
                      {x.days.map((d) => (
                        <tr key={d.date} data-testid="lc-day">
                          <td className={td}>{dmy(d.date)}</td>
                          <td className={`${td} text-right font-mono`}>{d.mp == null ? '—' : Math.round(d.mp)}{d.est && <span className="ml-1 font-sans text-fs-12 font-bold text-amber-700" title={d.std ? 'No Morning entry that day — the standard manpower of the line is used' : 'No Morning entry that day — the line\'s average manpower of the period is used'}>{d.std ? 'std.' : 'est.'}</span>}</td>
                          <td className={`${td} text-right font-mono`}>{d.mh == null ? '—' : d.mh.toFixed(1)}</td>
                          <td className={`${td} text-right font-mono`}>{d.target == null ? '—' : nf(d.target)}</td>
                          <td className={`${td} text-right font-mono`}>{nf(d.qty)}</td>
                          <td className={`${td} text-right font-mono`}>{d.tgtUpph == null ? '—' : d.tgtUpph.toFixed(2)}</td>
                          <td className={`${td} text-right font-mono font-bold`} style={{ color: d.tgtUpph != null && d.achUpph != null ? (d.achUpph >= d.tgtUpph ? '#047857' : '#B91C1C') : undefined }}>{d.achUpph == null ? '—' : d.achUpph.toFixed(2)}</td>
                          <td className={`${td} text-right font-mono font-bold`} data-testid="lc-day-time" style={minus(d.timeRs)}>{d.timeRs == null ? '—' : pl(d.timeRs)}</td>
                          <td className={`${td} text-right font-mono`} data-testid="lc-day-idle">{d.idleMin ? mins(d.idleMin) : '—'}</td>
                          <td className={`${td} text-right font-mono`} data-testid="lc-day-avail">{d.timeRs == null ? '—' : d.idleMin ? pl(d.availRs) : '—'}</td>
                          <td className={`${td} text-right font-mono`} data-testid="lc-day-perf" style={minus(d.perfRs)}>{d.timeRs == null ? '—' : pl(d.perfRs)}</td>
                          <td className={`${td} text-right font-mono`}>{d.rework ? nf(d.rework) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.rework ? pl(d.qualRs) : '—'}</td>
                          <td className={`${td} text-right font-mono font-extrabold text-slate-900`} data-testid="lc-day-loss" style={minus(d.lossRs)}>{pl(d.lossRs)}</td>
                        </tr>))}
                      <tr className="bg-slate-50 font-extrabold">
                        <td className={td}>Total</td><td className={td} /><td className={`${td} text-right font-mono`}>{x.mh ? x.mh.toFixed(1) : '—'}</td><td className={`${td} text-right font-mono`}>{x.target ? nf(x.target) : '—'}</td><td className={`${td} text-right font-mono`} title={x.qty > x.made ? `${nf(x.qty - x.made)} pcs more on days without man-hours or a target (not in the UPPH) — ${nf(x.qty)} in all` : undefined}>{nf(x.made)}{x.qty > x.made ? '*' : ''}</td><td className={`${td} text-right font-mono`}>{x.tgtUpph == null ? '—' : x.tgtUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{x.achUpph == null ? '—' : x.achUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`} style={minus(x.availRs + x.perfRs)}>{pl(x.availRs + x.perfRs)}</td><td className={`${td} text-right font-mono`}>{mins(x.idleMin)}</td><td className={`${td} text-right font-mono`}>{pl(x.availRs)}</td>
                        <td className={`${td} text-right font-mono`} style={minus(x.perfRs)}>{pl(x.perfRs)}</td><td className={`${td} text-right font-mono`}>{nf(x.rework)}</td><td className={`${td} text-right font-mono`}>{pl(x.qualRs)}</td>
                        <td className={`${td} text-right font-mono text-slate-900`} style={minus(x.lossRs)}>{pl(x.lossRs)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
                      </td></tr>)}
                      </React.Fragment>))}
                    {X.lines.length > 1 && (
                      <tr className="bg-slate-50 font-extrabold" data-testid="lc-row-total">
                        <td className={td}>Total</td>{[t.ole, t.A, t.P, t.Q].map((v, i) => <td key={i} className={`${td} text-right font-mono`} style={{ color: pcTone(v) }}>{pc(v)}</td>)}<td className={`${td} text-right font-mono`}>{t.tgtUpph == null ? '—' : t.tgtUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{t.achUpph == null ? '—' : t.achUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{pl(t.availRs)}</td><td className={`${td} text-right font-mono`} style={minus(t.perfRs)}>{pl(t.perfRs)}</td><td className={`${td} text-right font-mono`}>{pl(t.qualRs)}</td>
                        <td className={`${td} text-right font-mono text-slate-900`} style={minus(t.lossRs)}>{pl(t.lossRs)}</td><td className={td} />
                      </tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          {/* 01-12-2026: the loss bifurcated in one table — Total → kind of loss → department / model / stage → reason / defect;
              every level adds up to the one above it (a click on a row with a ▸ opens its reasons / defects) */}
          <section className={card} aria-label="Profit and loss" data-testid="lc-tree">
            <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3">
              <h3 className="text-fs-15 font-extrabold text-dixon-navy">Profit &amp; Loss</h3>
              <span className="text-fs-12 font-semibold text-slate-500">kind of profit / loss → department / model / stage → reason / defect · every level adds up to the one above · click a row with ▸ for its reasons</span>
              <button type="button" data-testid="lc-tree-all" onClick={() => setTreeOpen((o) => (o === 'all' ? new Set() : 'all'))} className="ml-auto text-fs-13 font-bold text-blue-800 hover:underline">{treeOpen === 'all' ? 'Close all' : 'Open all'}</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-13" data-testid="lc-tree-table">
                <thead><tr><th className={`${th} text-left`}>Profit / Loss</th><th className={`${th} text-right`} style={{ width: 150 }} title="Availability and Performance: lost hours · Quality: reworked pieces">Lost time (Quality: pieces)</th><th className={`${th} text-right`} style={{ width: 130 }}>₹</th><th className={`${th} text-right`} style={{ width: 90 }}>% of total</th><th className={`${th} text-left`} style={{ width: '26%' }}>Share</th></tr></thead>
                <tbody>
                  {X.tree.map((K) => {
                    const color = C[K.key]; const u = (q) => (K.unit === 'min' ? hrs(q) : `${nf(q)} pcs`); const pct = (v) => (t.lossRs > 0 ? `${((v / t.lossRs) * 100).toFixed(1)}%` : '—');
                    const bar = (v, c, op = 1) => <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-100"><div className="h-full" style={{ width: `${t.lossRs > 0 ? Math.min(100, (v / t.lossRs) * 100) : 0}%`, background: c, opacity: op }} /></div>;
                    const more = treeMore.has(K.key); const rows = more ? K.rows : K.rows.slice(0, 8);
                    return (
                      <React.Fragment key={K.key}>
                        <tr className="font-extrabold" data-testid={`lc-tree-${K.key}`} style={{ background: '#F1F5F9', borderTop: '2px solid #CBD5E1' }}>
                          <td className={td} style={{ borderLeft: `5px solid ${color}` }}>{K.name}</td><td className={`${td} text-right font-mono`}>{u(K.qty)}</td><td className={`${td} text-right font-mono`}>{pl(K.rs)}</td><td className={`${td} text-right font-mono`}>{pct(K.rs)}</td><td className={td}>{bar(K.rs, color)}</td>
                        </tr>
                        {!K.rows.length && <tr><td className={`${td} text-slate-500`} colSpan={5} style={{ paddingLeft: 28 }}>{K.key === 'A' ? 'No idle time in the period.' : K.key === 'P' ? (K.rs < 0 ? 'The line ran faster than its target while running — a gain, not a loss.' : 'No time lost while running in the period.') : 'No rework entered in the period.'}</td></tr>}
                        {rows.map((r) => { const id = `${K.key}|${r.name}`; const isOpen = treeOpen === 'all' || treeOpen.has(id); const has = r.rows.length > 0; return (
                          <React.Fragment key={id}>
                            <tr data-testid="lc-tree-row" role={has ? 'button' : undefined} tabIndex={has ? 0 : undefined} aria-expanded={has ? isOpen : undefined} onClick={has ? () => toggleTree(id) : undefined} onKeyDown={has ? (e) => e.key === 'Enter' && toggleTree(id) : undefined} className={has ? 'cursor-pointer hover:bg-sky-50' : ''}>
                              <td className={`${td} font-semibold text-slate-800`} style={{ paddingLeft: 24 }}><span className="inline-block text-slate-500" style={{ width: 16 }}>{has ? (isOpen ? '▾' : '▸') : ''}</span>{r.name}</td>
                              <td className={`${td} text-right font-mono`}>{u(r.qty)}</td><td className={`${td} text-right font-mono font-bold text-slate-900`}>{pl(r.rs)}</td><td className={`${td} text-right font-mono`}>{pct(r.rs)}</td><td className={td}>{bar(r.rs, /^(Not written|Other|Not entered|Short of)/.test(r.name) ? '#94A3B8' : color, 0.8)}</td>
                            </tr>
                            {isOpen && r.rows.map((x) => (
                              <tr key={`${id}|${x.name}`} data-testid="lc-tree-leaf" className="text-slate-700">
                                <td className={td} style={{ paddingLeft: 58 }}>{x.name}</td><td className={`${td} text-right font-mono`}>{u(x.qty)}</td><td className={`${td} text-right font-mono`}>{pl(x.rs)}</td><td className={`${td} text-right font-mono`}>{pct(x.rs)}</td><td className={td}>{bar(x.rs, color, 0.45)}</td>
                              </tr>))}
                          </React.Fragment>); })}
                        {K.rows.length > 8 && <tr><td className={td} colSpan={5} style={{ paddingLeft: 40 }}><button type="button" onClick={() => setTreeMore((o) => { const n = new Set(o); if (n.has(K.key)) n.delete(K.key); else n.add(K.key); return n; })} className="text-fs-13 font-bold text-blue-800 hover:underline">{more ? 'Show the top 8 only' : `+ ${K.rows.length - 8} more`}</button></td></tr>}
                      </React.Fragment>);
                  })}
                </tbody>
                {/* 02-12-2026 (plant): the total at the bottom */}
                <tfoot>
                  <tr className="font-extrabold" style={{ background: '#1F3864', color: '#fff' }} data-testid="lc-tree-total">
                    <td className="px-2 py-1.5">Total</td><td className="px-2 py-1.5 text-right font-mono" title="Lost time: idle time + the time lost while running (minus: made up). The reworked pieces are counted under Quality.">{hrs(t.idleMin + (t.perfMin || 0))}</td><td className="px-2 py-1.5 text-right font-mono">{pl(t.lossRs, { dark: true })}</td><td className="px-2 py-1.5 text-right font-mono">100%</td><td className="px-2 py-1.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
          <section className={card} aria-label="How the loss is calculated" data-testid="lc-calc">
            <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">How it is calculated <span className="ml-2 text-fs-12 font-semibold text-slate-500">UPPH gap · ₹ {nf(X.rate)} per man-hour · rework ₹ {nf(X.reworkRs)} a piece</span></h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-13">
                <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-left`}>Time loss = (Tgt UPPH − Ach UPPH) × man-hours ÷ Tgt UPPH × ₹/man-hour</th><th className={`${th} text-left`}>Availability = idle min ÷ 60 × manpower × ₹ · Performance = time loss − Availability</th><th className={`${th} text-left`}>Quality = rework × ₹/piece</th></tr></thead>
                <tbody>{X.lines.map((x) => (
                  <tr key={x.line}>
                    <td className={td}><LineName l={x.line} /></td>
                    <td className={`${td} font-mono`}>{x.tgtUpph == null ? 'no manpower / no target' : <>({x.tgtUpph.toFixed(2)} − {x.achUpph.toFixed(2)}) × {nf(Math.round(x.mh))} ÷ {x.tgtUpph.toFixed(2)} × ₹{nf(X.rate)} ≈ <b>{rs(x.availRs + x.perfRs)}</b></>}</td>
                    <td className={`${td} font-mono`}>idle {mins(x.idleMin)} → <b>{rs(x.availRs)}</b> · {rs(x.availRs + x.perfRs)} − {rs(x.availRs)} = <b style={minus(x.perfRs)}>{rs(x.perfRs)}</b>{x.perfRs < 0 ? ' (gain)' : ''}</td>
                    <td className={`${td} font-mono`}>{nf(x.rework)} × ₹{nf(X.reworkRs)} = <b>{rs(x.qualRs)}</b></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="mt-1.5 text-fs-12 font-semibold text-slate-500">Worked out day by day and added up (the line's figure above is "≈" for that reason — every day has its own UPPH). A day that made more than its target counts as a gain (minus, green), so the days add up to the period. Availability ₹ is the man-hours the line stood (the same idle time costs the same on every day); Performance ₹ is the rest of the UPPH gap — lost while running, or (minus) idle time made up by running faster — so the ₹ follow A % and P % of the OLE. Man-hours = manpower of the Morning entry × the hours the line was planned to work; a day without a Morning entry takes the standard manpower of the line (Rates). Target UPPH = target pieces ÷ man-hours, Actual UPPH = pieces made ÷ man-hours. Click a line in the matrix for every day's own figures. Total loss = Availability + Performance + Quality. Idle time is the same as on the Availability dashboard; rework as entered on the Quality entry.</p>
          </section>
        </div>
      )}
    </div>
  );
}
