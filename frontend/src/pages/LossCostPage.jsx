import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, IndianRupee, Save } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, useOleData, useOleLines, groupNameOf, plantOf } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { oleRange } from '../utils/ole';
import { lossCost, reworkRate, rs, rsShort, FREEZE_MP } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import { exportPanel } from '../utils/domExcel';
import { DataBar } from '../components/PbiParts';
import { useAuth } from '../components/AuthGate';
import { api } from '../api';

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
const hrs = (min) => `${(min / 60).toFixed(1)} h`;
const pc = (v) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);
const pcTone = (v) => (v == null ? '#64748B' : v >= 0.85 ? '#047857' : v >= 0.7 ? '#B45309' : '#B91C1C');
const LineName = ({ l }) => <span className="whitespace-nowrap font-bold text-slate-900">Line {l}{plantOf(l) ? <span className="ml-1 text-fs-12 font-semibold text-slate-500">({plantOf(l)})</span> : null}</span>;

function Kpi({ name, value, sub, color, testid, share = null, factor }) {
  return (
    <div data-testid={testid} className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderLeft: `4px solid ${color}` }} title={`${name}: ${value}${sub ? ` — ${sub}` : ''}`}>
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
  const [fz, setFz] = useState(cost?.freeze !== false);
  const [mp, setMp] = useState(() => ({ ...FREEZE_MP, ...(cost?.mp || {}) }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setV(String(reworkRate(cost))); setFz(cost?.freeze !== false); setMp({ ...FREEZE_MP, ...(cost?.mp || {}) }); }, [cost]);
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
  const [range, setRange] = useState({ start: `${today.slice(0, 8)}01`, end: today });
  const [sel, setSel] = useState('all');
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
  const X = useMemo(() => (R && rates ? lossCost(R, IDS, { setups: D.ent.setup, hpr, cost: rates }) : null), [R, IDS, rates, D.ent.setup, hpr.rate, hpr.otFrom, hpr.otX]); // eslint-disable-line react-hooks/exhaustive-deps
  const bodyRef = useRef(null);
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;

  if (!ALL.length) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>This login has no line.</div>;
  const t = X?.total;
  const share = (v) => (t && t.lossRs > 0 ? Math.round((v / t.lossRs) * 100) : null);
  const maxLine = X ? Math.max(1, ...X.lines.map((x) => x.lossRs)) : 1;
  const maxDept = X ? Math.max(1, ...X.depts.map((x) => x.rs)) : 1;
  const maxReason = X ? Math.max(1, ...X.reasons.slice(0, 8).map((x) => x.rs)) : 1;
  const stack = t && t.lossRs > 0 ? [['Availability', t.availRs, C.A], ['Performance', t.perfRs, C.P], ['Quality', t.qualRs, C.Q]] : [];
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
              {t.estMin > 0 && <span>{hrs(t.estMin)} of lost time is on days without a Morning entry — costed with the line's average manpower of the period (estimated). </span>}
              {t.noMpMin > 0 && <span>{hrs(t.noMpMin)} is on lines with no Morning entry at all in the period — counted in hours, no ₹. </span>}
              Fill the Morning entry of those days for the exact figure.
            </div>)}
          <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }} aria-label="Loss of the period in rupees">
            <Kpi testid="lc-total" name="Total loss · OLE" value={rsShort(t.lossRs)} sub={`${group} · ${periodText}`} color={C.T} factor={t.ole} />
            <Kpi testid="lc-avail" name="Availability" value={rsShort(t.availRs)} sub={`${hrs(t.idleMin)} idle time`} color={C.A} share={share(t.availRs)} factor={t.A} />
            <Kpi testid="lc-perf" name="Performance" value={rsShort(t.perfRs)} sub={`${hrs(t.speedMin)} speed loss`} color={C.P} share={share(t.perfRs)} factor={t.P} />
            <Kpi testid="lc-qual" name="Quality" value={rsShort(t.qualRs)} sub={`${nf(t.rework)} rework × ₹ ${nf(X.reworkRs)}`} color={C.Q} share={share(t.qualRs)} factor={t.Q} />
          </section>
          {stack.length > 0 && (
            <div className="flex h-5 w-full overflow-hidden rounded-md" role="img" aria-label="Share of the loss: availability, performance, quality" data-testid="lc-stack">
              {stack.map(([n, v, col]) => v > 0 && <div key={n} title={`${n}: ${rs(v)} (${share(v)}%)`} className="flex items-center justify-center overflow-hidden whitespace-nowrap text-fs-12 font-extrabold text-white" style={{ width: `${(v / t.lossRs) * 100}%`, background: col, minWidth: 2 }}>{share(v) >= 8 ? `${n} ${share(v)}%` : ''}</div>)}
            </div>)}
          <section className={card} aria-label="Loss matrix line by line">
              <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">Loss matrix · line × kind of loss <span className="ml-2 text-fs-12 font-semibold text-slate-500">click a line for its day-by-day calculation</span></h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-fs-13" data-testid="lc-matrix">
                  <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-right`}>OLE</th><th className={`${th} text-right`}>A %</th><th className={`${th} text-right`}>P %</th><th className={`${th} text-right`}>Q %</th><th className={`${th} text-right`} title="Target pieces ÷ man-hours (manpower × hours planned)">Tgt UPPH</th><th className={`${th} text-right`} title="Pieces made ÷ man-hours">Ach UPPH</th><th className={`${th} text-right`}>Availability ₹</th><th className={`${th} text-right`}>Performance ₹</th><th className={`${th} text-right`}>Quality ₹</th><th className={`${th} text-right`}>Total loss</th><th className={`${th} text-right`} title="People on the line: average of the Morning entries of the period">Avg manpower</th></tr></thead>
                  <tbody>
                    {X.lines.map((x) => (
                      <React.Fragment key={x.line}>
                      <tr data-testid={`lc-row-${x.line}`} role="button" tabIndex={0} aria-expanded={open === x.line} onClick={() => setOpen((o) => (o === x.line ? null : x.line))} onKeyDown={(e) => e.key === 'Enter' && setOpen((o) => (o === x.line ? null : x.line))}
                        className="cursor-pointer hover:bg-sky-50" style={open === x.line ? { background: '#E0F2FE' } : undefined} title="Click: day-by-day calculation of this line">
                        <td className={td}><LineName l={x.line} /></td>
                        {[x.ole, x.A, x.P, x.Q].map((v, i) => <td key={i} className={`${td} text-right font-mono ${i ? 'font-semibold' : 'font-extrabold'}`} style={{ color: pcTone(v) }}>{pc(v)}</td>)}
                        <td className={`${td} text-right font-mono`} data-testid={`lc-tupph-${x.line}`}>{x.tgtUpph == null ? '—' : x.tgtUpph.toFixed(2)}</td>
                        <td className={`${td} text-right font-mono font-bold`} data-testid={`lc-aupph-${x.line}`} style={{ color: x.tgtUpph != null && x.achUpph != null ? (x.achUpph >= x.tgtUpph ? '#047857' : '#B91C1C') : undefined }}>{x.achUpph == null ? '—' : x.achUpph.toFixed(2)}</td>
                        <td className={`${td} text-right font-mono`} title={`${hrs(x.idleMin)} idle`}>{rs(x.availRs)}</td>
                        <td className={`${td} text-right font-mono`} title={`${hrs(x.speedMin)} speed loss`}>{rs(x.perfRs)}</td>
                        <td className={`${td} text-right font-mono`} title={`${nf(x.rework)} rework`}>{rs(x.qualRs)}</td>
                        <td className={`${td} text-right font-mono font-extrabold text-slate-900`}><DataBar frac={x.lossRs / maxLine} color="#FCA5A5">{rs(x.lossRs)}</DataBar></td>
                        <td className={`${td} text-right font-mono text-slate-600`}>{x.avgMp == null ? '—' : Math.round(x.avgMp)}</td>
                      </tr>
                      {/* 01-12-2026: the day-by-day calculation opens right under the line that was clicked */}
                      {open === x.line && (
                      <tr data-testid="lc-detail-row"><td colSpan={12} style={{ padding: 0 }}>
              <div aria-label={`Line ${open} day by day`} data-testid="lc-detail" style={{ border: '2px solid #7DD3FC', borderTop: 0, background: '#F8FAFC', padding: '8px 10px' }}>
                <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3">
                  <h3 className="text-fs-15 font-extrabold text-dixon-navy">Line {open} · day-by-day calculation</h3>
                  <span className="text-fs-12 font-semibold text-slate-500">Time loss ₹ = (Tgt UPPH − Ach UPPH) × man-hours ÷ Tgt UPPH × ₹ {nf(X.rate)} — split into Availability / Performance as the lost minutes · rework × ₹ {nf(X.reworkRs)} · "est." = no Morning entry that day, the line's average manpower used</span>
                  <button type="button" onClick={() => setOpen(null)} className="ml-auto text-fs-13 font-bold text-blue-800 hover:underline">Close</button>
                </div>
                <div className="overflow-auto" style={{ maxHeight: 340 }}>
                  <table className="w-full border-collapse text-fs-13">
                    <thead><tr>{['Date', 'Manpower', 'Man-hours', 'Target', 'Made', 'Tgt UPPH', 'Ach UPPH', 'Time loss ₹', 'Idle time', 'Availability ₹', 'Speed loss', 'Performance ₹', 'Rework pcs', 'Quality ₹', 'Loss ₹'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
                    <tbody>
                      {x.days.map((d) => (
                        <tr key={d.date} data-testid="lc-day">
                          <td className={td}>{dmy(d.date)}</td>
                          <td className={`${td} text-right font-mono`}>{d.mp == null ? '—' : Math.round(d.mp)}{d.est && <span className="ml-1 font-sans text-fs-12 font-bold text-amber-700">est.</span>}</td>
                          <td className={`${td} text-right font-mono`}>{d.mh == null ? '—' : d.mh.toFixed(1)}</td>
                          <td className={`${td} text-right font-mono`}>{d.target == null ? '—' : nf(d.target)}</td>
                          <td className={`${td} text-right font-mono`}>{nf(d.qty)}</td>
                          <td className={`${td} text-right font-mono`}>{d.tgtUpph == null ? '—' : d.tgtUpph.toFixed(2)}</td>
                          <td className={`${td} text-right font-mono font-bold`} style={{ color: d.tgtUpph != null && d.achUpph != null ? (d.achUpph >= d.tgtUpph ? '#047857' : '#B91C1C') : undefined }}>{d.achUpph == null ? '—' : d.achUpph.toFixed(2)}</td>
                          <td className={`${td} text-right font-mono font-bold`} data-testid="lc-day-time">{d.timeRs == null ? '—' : rs(d.timeRs)}</td>
                          <td className={`${td} text-right font-mono`}>{d.idleMin ? hrs(d.idleMin) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.idleMin ? rs(d.availRs) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.speedMin ? hrs(d.speedMin) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.speedMin ? rs(d.perfRs) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.rework ? nf(d.rework) : '—'}</td>
                          <td className={`${td} text-right font-mono`}>{d.rework ? rs(d.qualRs) : '—'}</td>
                          <td className={`${td} text-right font-mono font-extrabold text-slate-900`}>{rs(d.lossRs)}</td>
                        </tr>))}
                      <tr className="bg-slate-50 font-extrabold">
                        <td className={td}>Total</td><td className={td} /><td className={`${td} text-right font-mono`}>{x.mh ? x.mh.toFixed(1) : '—'}</td><td className={`${td} text-right font-mono`}>{x.target ? nf(x.target) : '—'}</td><td className={`${td} text-right font-mono`}>{nf(x.qty)}</td><td className={`${td} text-right font-mono`}>{x.tgtUpph == null ? '—' : x.tgtUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{x.achUpph == null ? '—' : x.achUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{rs(x.availRs + x.perfRs)}</td><td className={`${td} text-right font-mono`}>{hrs(x.idleMin)}</td><td className={`${td} text-right font-mono`}>{rs(x.availRs)}</td>
                        <td className={`${td} text-right font-mono`}>{hrs(x.speedMin)}</td><td className={`${td} text-right font-mono`}>{rs(x.perfRs)}</td><td className={`${td} text-right font-mono`}>{nf(x.rework)}</td><td className={`${td} text-right font-mono`}>{rs(x.qualRs)}</td>
                        <td className={`${td} text-right font-mono text-slate-900`}>{rs(x.lossRs)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
                      </td></tr>)}
                      </React.Fragment>))}
                    {X.lines.length > 1 && (
                      <tr className="bg-slate-50 font-extrabold" data-testid="lc-row-total">
                        <td className={td}>Total</td>{[t.ole, t.A, t.P, t.Q].map((v, i) => <td key={i} className={`${td} text-right font-mono`} style={{ color: pcTone(v) }}>{pc(v)}</td>)}<td className={`${td} text-right font-mono`}>{t.tgtUpph == null ? '—' : t.tgtUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{t.achUpph == null ? '—' : t.achUpph.toFixed(2)}</td><td className={`${td} text-right font-mono`}>{rs(t.availRs)}</td><td className={`${td} text-right font-mono`}>{rs(t.perfRs)}</td><td className={`${td} text-right font-mono`}>{rs(t.qualRs)}</td>
                        <td className={`${td} text-right font-mono text-slate-900`}>{rs(t.lossRs)}</td><td className={td} />
                      </tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          {/* 30-11-2026: who and why of each kind of loss, side by side — idle time, slow models, defects */}
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))' }}>
            {[
              { key: 'A', title: 'Availability · idle time', color: C.A, tid: 'lc-why-a', lists: [['By department', X.depts.slice(0, 6)], ['Top reasons', X.reasons.slice(0, 6)]], unit: (r) => hrs(r.min), none: 'No idle time written in the period.' },
              { key: 'P', title: 'Performance · slow models', color: C.P, tid: 'lc-why-p', lists: [['Models over their standard cycle', X.slow.slice(0, 12).map((r) => ({ ...r, name: `${r.name}${X.lines.length > 1 ? ` · L${r.line}` : ''}` }))]], unit: (r) => hrs(r.min), none: 'No model ran slower than its standard cycle.' },
              { key: 'Q', title: 'Quality · rework', color: C.Q, tid: 'lc-why-q', lists: [['By stage', X.stages.slice(0, 6)], ['Top defects', X.defects.slice(0, 6)]], unit: (r) => `${nf(r.qty)} pcs`, none: 'No rework entered in the period.' },
            ].map((P) => (
              <section key={P.key} className={card} aria-label={P.title} data-testid={P.tid} style={{ borderTop: `3px solid ${P.color}` }}>
                <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">{P.title}</h3>
                {P.lists.every(([, rows]) => !rows.length) && <p className="py-2 text-fs-13 font-semibold text-slate-500">{P.none}</p>}
                {P.lists.map(([title, rows]) => rows.length > 0 && (() => { const mx = Math.max(1e-9, ...rows.map((r) => r.rs)); return (
                  <div key={title} className="mb-2">
                    <div className="mb-1 text-fs-12 font-extrabold uppercase tracking-wide text-slate-600">{title}</div>
                    {rows.map((r) => (
                      <div key={r.name} className="mb-1" title={`${r.name}: ${P.unit(r)} — ${rs(r.rs)}`}>
                        <div className="flex items-baseline justify-between gap-2 text-fs-13"><span className="min-w-0 truncate font-semibold text-slate-800">{r.name}</span><span className="shrink-0 font-mono font-bold text-slate-900">{rs(r.rs)}<span className="ml-1.5 font-sans text-fs-12 font-semibold text-slate-500">{P.unit(r)}</span></span></div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(r.rs / mx) * 100}%`, background: r.name === 'Not written' ? '#94A3B8' : P.color }} /></div>
                      </div>))}
                  </div>); })())}
              </section>))}
          </div>
          <section className={card} aria-label="How the loss is calculated" data-testid="lc-calc">
            <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">How it is calculated <span className="ml-2 text-fs-12 font-semibold text-slate-500">UPPH gap · ₹ {nf(X.rate)} per man-hour · rework ₹ {nf(X.reworkRs)} a piece</span></h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-13">
                <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-left`}>Time loss = (Tgt UPPH − Ach UPPH) × man-hours ÷ Tgt UPPH × ₹/man-hour</th><th className={`${th} text-left`}>split as the lost minutes</th><th className={`${th} text-left`}>Quality = rework × ₹/piece</th></tr></thead>
                <tbody>{X.lines.map((x) => (
                  <tr key={x.line}>
                    <td className={td}><LineName l={x.line} /></td>
                    <td className={`${td} font-mono`}>{x.tgtUpph == null ? 'no manpower / no target' : <>({x.tgtUpph.toFixed(2)} − {x.achUpph.toFixed(2)}) × {nf(Math.round(x.mh))} ÷ {x.tgtUpph.toFixed(2)} × ₹{nf(X.rate)} ≈ <b>{rs(x.availRs + x.perfRs)}</b></>}</td>
                    <td className={`${td} font-mono`}>idle {hrs(x.idleMin)} → <b>{rs(x.availRs)}</b> · slow {hrs(x.speedMin)} → <b>{rs(x.perfRs)}</b></td>
                    <td className={`${td} font-mono`}>{nf(x.rework)} × ₹{nf(X.reworkRs)} = <b>{rs(x.qualRs)}</b></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="mt-1.5 text-fs-12 font-semibold text-slate-500">Worked out day by day and added up (the line's figure above is "≈" for that reason; a day at or over its target has no loss). Man-hours = manpower of the Morning entry × the hours the line was planned to work; a day without a Morning entry takes the line's average manpower of the period. Target UPPH = target pieces ÷ man-hours, Actual UPPH = pieces made ÷ man-hours. Click a line in the matrix for every day's own figures. Total loss = Availability + Performance + Quality. Idle time and speed loss are the same as on the Availability and Performance dashboards; rework as entered on the Quality entry.</p>
          </section>
        </div>
      )}
    </div>
  );
}
