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
import { lossCost, COST_FIELDS, rs, rsShort } from '../utils/lossCost';
import { exportPanel } from '../utils/domExcel';
import { DataBar } from '../components/PbiParts';
import { useAuth } from '../components/AuthGate';
import { api } from '../api';

/**
 * 30-11-2026: "Loss in ₹" — every loss of the lines turned into rupees on one screen:
 * availability (idle time), performance (speed loss) and quality (rework, dismantle, rejection), line by line,
 * by department and by reason, with the calculation written out below. Rates are the admin's (per line).
 * The pieces that were not made (and what they would have earned) are shown beside — never added to the loss.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const td = 'border-b border-slate-100 px-2 py-1.5 whitespace-nowrap';
const C = { A: '#2E75B6', P: '#D97706', Q: '#DC2626', T: '#1F3864' };
const hrs = (min) => `${(min / 60).toFixed(1)} h`;
const LineName = ({ l }) => <span className="whitespace-nowrap font-bold text-slate-900">Line {l}{plantOf(l) ? <span className="ml-1 text-fs-12 font-semibold text-slate-500">({plantOf(l)})</span> : null}</span>;

function Kpi({ name, value, sub, color, testid, share = null }) {
  return (
    <div data-testid={testid} className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderLeft: `4px solid ${color}` }} title={`${name}: ${value}${sub ? ` — ${sub}` : ''}`}>
      <div className="flex items-baseline justify-between gap-2"><span className="text-fs-12 font-extrabold uppercase tracking-wide text-slate-600">{name}</span>{share != null && <span className="font-mono text-fs-12 font-bold text-slate-500">{share}%</span>}</div>
      <div className="mt-0.5 whitespace-nowrap font-mono font-extrabold leading-tight tabular-nums text-slate-900" style={{ fontSize: 24 }}>{value}</div>
      <div className="truncate text-fs-12 font-semibold text-slate-500">{sub}</div>
    </div>
  );
}

/** the admin's rates: one row a line */
function Rates({ lines, rates, onSaved }) {
  const fresh = () => Object.fromEntries(lines.map((l) => [l, Object.fromEntries(COST_FIELDS.map(([k]) => [k, rates?.lines?.[l]?.[k] ? String(rates.lines[l][k]) : '']))]));
  const [v, setV] = useState(fresh);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setV(fresh()); }, [rates, lines.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const out = Object.fromEntries(lines.map((l) => [l, Object.fromEntries(COST_FIELDS.map(([k]) => [k, Number(v[l]?.[k]) > 0 ? Number(v[l][k]) : 0]))]));
      const r = await api.saveOleCost(out);
      onSaved(r?.cost || { lines: out }); setMsg({ text: 'Rates saved.' });
    } catch (e) { setMsg({ bad: true, text: e?.message || 'Could not save the rates.' }); }
    setBusy(false);
  };
  return (
    <section className={card} aria-label="Cost rates" data-testid="lc-rates">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3"><h3 className="text-fs-15 font-extrabold text-dixon-navy">Cost rates of the lines</h3><span className="text-fs-12 font-semibold text-slate-500">admin only · used for every period · empty = 0</span></div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-13">
          <thead><tr><th className={`${th} text-left`}>Line</th>{COST_FIELDS.map(([k, name, hint]) => <th key={k} className={`${th} text-right`} title={hint}>{name}</th>)}</tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l}><td className={td}><LineName l={l} /></td>
              {COST_FIELDS.map(([k, name]) => (
                <td key={k} className={`${td} text-right`}><input type="number" min="0" step="any" inputMode="decimal" aria-label={`Line ${l} ${name}`} data-testid={`lc-rate-${l}-${k}`} value={v[l]?.[k] ?? ''}
                  onChange={(e) => setV((o) => ({ ...o, [l]: { ...o[l], [k]: e.target.value } }))} className="h-8 rounded-md border border-slate-300 px-2 text-right font-mono text-fs-13" style={{ width: 110 }} /></td>))}
            </tr>))}</tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" disabled={busy} onClick={save} data-testid="lc-rates-save" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Save size={15} aria-hidden="true" /> Save rates</button>
        {msg && <span role="status" data-testid="lc-rates-msg" className={`text-fs-13 font-semibold ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`}>{msg.text}</span>}
      </div>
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
  const [rates, setRates] = useState(null);
  const [ratesErr, setRatesErr] = useState('');
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setRates(r?.cost || { lines: {} }); }).catch((e) => { if (!off) { setRates({ lines: {} }); setRatesErr(e?.message || 'The cost rates could not be read.'); } }); return () => { off = true; }; }, []);
  const [showRates, setShowRates] = useState(false);
  const X = useMemo(() => (R && rates ? lossCost(R, IDS, rates) : null), [R, IDS, rates]);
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
      {isAdmin && showRates && <Rates lines={ALL} rates={rates} onSaved={(c) => setRates(c)} />}
      {!X ? <PageLoader label="Reading the period" /> : (
        <div ref={bodyRef} className="flex flex-col gap-2">
          {X.noRates.length > 0 && (
            <div role="status" data-testid="lc-norates" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 font-semibold text-amber-900">
              No cost rates yet for Line {X.noRates.join(', ')} — their loss shows as ₹ 0. {isAdmin ? 'Open "Rates" above and fill them.' : 'The admin fills the rates.'}
            </div>)}
          <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }} aria-label="Loss of the period in rupees">
            <Kpi testid="lc-total" name="Total loss" value={rsShort(t.lossRs)} sub={`${group} · ${periodText}`} color={C.T} />
            <Kpi testid="lc-avail" name="Availability" value={rsShort(t.availRs)} sub={`${hrs(t.idleMin)} idle time`} color={C.A} share={share(t.availRs)} />
            <Kpi testid="lc-perf" name="Performance" value={rsShort(t.perfRs)} sub={`${hrs(t.speedMin)} speed loss`} color={C.P} share={share(t.perfRs)} />
            <Kpi testid="lc-qual" name="Quality" value={rsShort(t.qualRs)} sub={`${nf(t.passed)} rework · ${nf(t.dismantle)} dismantle · ${nf(t.rejects)} reject`} color={C.Q} share={share(t.qualRs)} />
            <Kpi testid="lc-notearned" name="Not earned (beside)" value={rsShort(t.notEarnedRs)} sub={t.lostPcs == null ? 'no standard cycle' : `${nf(t.lostPcs)} pieces not made`} color="#64748B" />
          </section>
          {stack.length > 0 && (
            <div className="flex h-5 w-full overflow-hidden rounded-md" role="img" aria-label="Share of the loss: availability, performance, quality" data-testid="lc-stack">
              {stack.map(([n, v, col]) => v > 0 && <div key={n} title={`${n}: ${rs(v)} (${share(v)}%)`} className="flex items-center justify-center overflow-hidden whitespace-nowrap text-fs-12 font-extrabold text-white" style={{ width: `${(v / t.lossRs) * 100}%`, background: col, minWidth: 2 }}>{share(v) >= 8 ? `${n} ${share(v)}%` : ''}</div>)}
            </div>)}
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))' }}>
            <section className={card} aria-label="Loss matrix line by line">
              <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">Loss matrix · line × kind of loss</h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-fs-13" data-testid="lc-matrix">
                  <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-right`}>Availability</th><th className={`${th} text-right`}>Performance</th><th className={`${th} text-right`}>Quality</th><th className={`${th} text-right`}>Total loss</th><th className={`${th} text-right`} title="Pieces the lost time would have made at the standard cycle">Pcs not made</th><th className={`${th} text-right`} title="Pieces not made × ₹ per piece — not added to the loss">Not earned</th></tr></thead>
                  <tbody>
                    {X.lines.map((x) => (
                      <tr key={x.line} data-testid={`lc-row-${x.line}`}>
                        <td className={td}><LineName l={x.line} /></td>
                        <td className={`${td} text-right font-mono`} title={`${hrs(x.idleMin)} idle`}>{rs(x.availRs)}</td>
                        <td className={`${td} text-right font-mono`} title={`${hrs(x.speedMin)} speed loss`}>{rs(x.perfRs)}</td>
                        <td className={`${td} text-right font-mono`} title={`${nf(x.passed)} rework · ${nf(x.dismantle)} dismantle · ${nf(x.rejects)} reject`}>{rs(x.qualRs)}</td>
                        <td className={`${td} text-right font-mono font-extrabold text-slate-900`}><DataBar frac={x.lossRs / maxLine} color="#FCA5A5">{rs(x.lossRs)}</DataBar></td>
                        <td className={`${td} text-right font-mono text-slate-600`}>{x.lostPcs == null ? '—' : nf(x.lostPcs)}</td>
                        <td className={`${td} text-right font-mono text-slate-600`}>{rs(x.notEarnedRs)}</td>
                      </tr>))}
                    {X.lines.length > 1 && (
                      <tr className="bg-slate-50 font-extrabold" data-testid="lc-row-total">
                        <td className={td}>Total</td><td className={`${td} text-right font-mono`}>{rs(t.availRs)}</td><td className={`${td} text-right font-mono`}>{rs(t.perfRs)}</td><td className={`${td} text-right font-mono`}>{rs(t.qualRs)}</td>
                        <td className={`${td} text-right font-mono text-slate-900`}>{rs(t.lossRs)}</td><td className={`${td} text-right font-mono`}>{t.lostPcs == null ? '—' : nf(t.lostPcs)}</td><td className={`${td} text-right font-mono`}>{rs(t.notEarnedRs)}</td>
                      </tr>)}
                  </tbody>
                </table>
              </div>
            </section>
            <section className={card} aria-label="Idle time loss by department and reason">
              <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">Idle-time loss · who and why</h3>
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
                {[['By department', X.depts.slice(0, 8), maxDept, 'lc-depts'], ['Top reasons', X.reasons.slice(0, 8), maxReason, 'lc-reasons']].map(([title, rows, mx, tid]) => (
                  <div key={title} data-testid={tid}>
                    <div className="mb-1 text-fs-12 font-extrabold uppercase tracking-wide text-slate-600">{title}</div>
                    {!rows.length && <p className="py-2 text-fs-13 font-semibold text-slate-500">No idle time written in the period.</p>}
                    {rows.map((r) => (
                      <div key={r.name} className="mb-1" title={`${r.name}: ${hrs(r.min)} — ${rs(r.rs)}`}>
                        <div className="flex items-baseline justify-between gap-2 text-fs-13"><span className="min-w-0 truncate font-semibold text-slate-800">{r.name}</span><span className="shrink-0 font-mono font-bold text-slate-900">{rs(r.rs)}<span className="ml-1.5 font-sans text-fs-12 font-semibold text-slate-500">{hrs(r.min)}</span></span></div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(r.rs / mx) * 100}%`, background: r.name === 'Not written' ? '#94A3B8' : C.A }} /></div>
                      </div>))}
                  </div>))}
              </div>
            </section>
          </div>
          <section className={card} aria-label="How the loss is calculated" data-testid="lc-calc">
            <h3 className="mb-1.5 text-fs-15 font-extrabold text-dixon-navy">How it is calculated</h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-13">
                <thead><tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-left`}>Availability = idle hours × people × ₹/man-hour</th><th className={`${th} text-left`}>Performance = speed-loss hours × people × ₹/man-hour</th><th className={`${th} text-left`}>Quality = rework × ₹ + dismantle × ₹ + reject × ₹</th><th className={`${th} text-left`}>Not earned = lost time ÷ std cycle × ₹/piece</th></tr></thead>
                <tbody>{X.lines.map((x) => (
                  <tr key={x.line}>
                    <td className={td}><LineName l={x.line} /></td>
                    <td className={`${td} font-mono`}>{hrs(x.idleMin)} × {nf(x.c.men)} × ₹{nf(x.c.manHour)} = <b>{rs(x.availRs)}</b></td>
                    <td className={`${td} font-mono`}>{hrs(x.speedMin)} × {nf(x.c.men)} × ₹{nf(x.c.manHour)} = <b>{rs(x.perfRs)}</b></td>
                    <td className={`${td} font-mono`}>{nf(x.passed)} × ₹{nf(x.c.rework)} + {nf(x.dismantle)} × ₹{nf(x.c.dismantle)} + {nf(x.rejects)} × ₹{nf(x.c.reject)} = <b>{rs(x.qualRs)}</b></td>
                    <td className={`${td} font-mono text-slate-600`}>{x.lostPcs == null ? 'no standard cycle' : <>{hrs(x.idleMin + x.speedMin)} ÷ {Math.round(x.stdSec * 10) / 10}s = {nf(x.lostPcs)} pcs × ₹{nf(x.c.piece)} = <b>{rs(x.notEarnedRs)}</b></>}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="mt-1.5 text-fs-12 font-semibold text-slate-500">Total loss = Availability + Performance + Quality (money spent without output). "Not earned" is what the pieces not made would have earned — shown beside, not added. Idle time and speed loss are the same as on the Availability and Performance dashboards; rework, dismantle and rejects as entered on the Quality entry.</p>
          </section>
        </div>
      )}
    </div>
  );
}
