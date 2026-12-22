import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { cycleDrill, secOfDay, BANDS } from '../utils/cycleDrill';

import { ct1 } from '../utils/ct';
import { masterFor } from '../utils/targetMethods';
/**
 * 01-12-2026: drill-down of the "Model cycle time" of a live line — a click on the row opens it.
 * Reads the scans of the hours the running model has been on the line (api hour_detail), keeps the scans of this run
 * (from its first scan) and shows: the sum (first scan, last scan, time, pieces → cycle), where the time went
 * (at target / slow / small stops / stoppages), 10-minute slots, the longest gaps and every scan with its gap.
 */
const MAX_HOURS = 16;   // 22-12-2026: a model that runs the whole day (up to 2 shifts) is read whole — the card counts every hour
const sec = (v) => (v == null ? '—' : v >= 3600 ? `${Math.floor(v / 3600)} h ${Math.round((v % 3600) / 60)} min` : v >= 120 ? `${Math.floor(v / 60)} min ${Math.round(v % 60)} s` : `${ct1(v)} s`);
const hmToSec = (t) => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 3600 + m * 60 : null; };
const COL = Object.fromEntries(BANDS.map(([k, , c]) => [k, c]));
const LAB = Object.fromEntries(BANDS.map(([k, l]) => [k, l]));

export default function CycleDrill({ lineId, lineName, date, model, company, run, target, cycle, offTimes = [], hourModels = null, onClose }) {
  const via = useMemo(() => { try { const r = masterFor({ model, company }); return r?.viaCode ? r : null; } catch { return null; } }, [model, company]);   // 11-12-2026: cycle time by model code
  const [st, setSt] = useState({ loading: true, err: '', scans: [], capped: false });
  const [only, setOnly] = useState('all');
  const [slotMin, setSlotMin] = useState(10);
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onClose]);
  const from = run?.runFirst || null;
  useEffect(() => {
    let alive = true;
    const h0 = from ? Number(String(from).slice(11, 13)) : null;
    const h1 = run?.lastScan ? Number(String(run.lastScan).slice(11, 13)) : new Date().getHours();
    if (h0 == null || !lineId || !date) { setSt({ loading: false, err: 'The start of this run is not known yet (needs 2 qty in a row).', scans: [], capped: false }); return undefined; }
    // every hour the model ran in today (a model that ran before and runs again is added up), else the hours of this run
    const mine = (hourModels || []).filter((x) => x.model === model && Number(x.qty) > 0).map((x) => Number(x.hour));
    let hrs = []; if (mine.length) hrs = [...new Set(mine)].sort((a, b) => a - b); else for (let h = h0; h <= h1; h += 1) hrs.push(h);
    const capped = hrs.length > MAX_HOURS; if (capped) hrs = hrs.slice(-MAX_HOURS);
    Promise.allSettled(hrs.map((h) => api.hourDetail(date, h, { line: lineId }))).then((rs) => {
      if (!alive) return;
      const scans = rs.flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value?.scans) ? r.value.scans : []));
      const bad = rs.filter((r) => r.status !== 'fulfilled').length;
      setSt({ loading: false, err: bad === rs.length ? 'Could not read the scans.' : '', scans, capped, bad });
    });
    return () => { alive = false; };
  }, [lineId, date, from, run?.lastScan, model, (hourModels || []).filter((x) => x.model === model).length]); // eslint-disable-line react-hooks/exhaustive-deps
  const breaks = useMemo(() => (offTimes || []).map((b) => [hmToSec(b.start), hmToSec(b.end)]).filter(([a, b]) => a != null && b != null && b > a), [JSON.stringify(offTimes)]); // eslint-disable-line react-hooks/exhaustive-deps
  const D = useMemo(() => cycleDrill(st.scans, { target, breaks, slotMin, mmId: run?.mmId ?? null, model }), [st.scans, run?.mmId, model, target, breaks, slotMin]);
  const shown = only === 'all' ? D.rows : D.rows.filter((r) => r.band && r.band !== 'ok' && (only === 'slow' || r.band === 'minor' || r.band === 'stop'));
  const totalBand = Math.max(1, Object.values(D.bands).reduce((a, b) => a + b.sec, 0));
  const lost = D.yard ? Math.max(0, D.workSec - D.nGaps * D.yard) : null;
  const box = { border: '1px solid #E2E8F0', borderRadius: 8, padding: '6px 10px', background: '#F8FAFC' };
  const cap = { fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: '#64748B' };
  const val = { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 18, fontWeight: 800, color: '#0F172A' };
  const th = { textAlign: 'left', padding: '5px 8px', fontSize: 12, fontWeight: 800, color: '#1F3864', background: '#DDEBF7', borderBottom: '1px solid #BFBFBF', position: 'sticky', top: 0 };
  const td = { padding: '4px 8px', fontSize: 13, borderBottom: '1px solid #EEF2F6' };
  const mono = { fontFamily: 'ui-monospace, Consolas, monospace' };
  const h3 = { margin: '14px 0 6px', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: '#1F3864' };
  const seg = (on) => ({ height: 28, padding: '0 10px', fontSize: 12, fontWeight: 700, border: '1px solid #BFBFBF', background: on ? '#1F4E79' : '#fff', color: on ? '#fff' : '#1F3864', cursor: 'pointer' });
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Model cycle time of ${model || 'the running model'}`} data-testid="cycle-drill" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(15,23,42,.4)', display: 'flex', justifyContent: 'flex-end' }}>
      <aside style={{ width: 'min(760px, 100%)', height: '100%', background: '#fff', color: '#0F172A', display: 'flex', flexDirection: 'column', boxShadow: '-12px 0 32px rgba(15,23,42,.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: '#1F3864', color: '#fff' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Model cycle time — {model || '—'}</div>
            <div style={{ fontSize: 12, opacity: 0.85 }}>{[lineName, company, date && date.split('-').reverse().join('-'), 'scan by scan'].filter(Boolean).join(' · ')}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" data-testid="cycle-drill-close" style={{ marginLeft: 'auto', border: '1px solid rgba(255,255,255,.4)', background: 'transparent', color: '#fff', borderRadius: 6, padding: '2px 10px', fontSize: 16, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px 20px' }}>
          {st.loading && <div style={{ ...box, fontWeight: 700 }}>Reading the scans …</div>}
          {!st.loading && st.err && <div role="alert" style={{ ...box, background: '#FEF2F2', borderColor: '#FECACA', color: '#991B1B', fontWeight: 700 }}>{st.err}</div>}
          {!st.loading && !st.err && D.n < 2 && <div style={{ ...box, fontWeight: 700 }}>Fewer than 2 scans in this run — no cycle yet.</div>}
          {!st.loading && !st.err && D.n >= 2 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }} data-testid="cycle-drill-sum">
                <div style={box}><div style={cap}>Model cycle time</div><div style={{ ...val, color: target && D.cycle > target * 1.005 ? '#B91C1C' : '#047857' }} data-testid="cycle-drill-cycle">{sec(D.cycle)}</div><div style={{ fontSize: 12, color: '#475569' }}>target {target ? `${ct1(target)} s` : '— (none)'}</div>{via && <div style={{ fontSize: 11, color: '#1D4ED8', fontWeight: 700 }} data-testid="cycle-drill-via" title={`This name is not in the Model master; ${via.viaCode} has the same model code ${via.viaCodeNo}`}>CT by code · same as {via.viaCode}</div>}</div>
                <div style={box}><div style={cap}>Qty today</div><div style={val}>{D.n}</div><div style={{ fontSize: 12, color: '#475569' }}>{D.runs} run{D.runs > 1 ? 's' : ''} · {D.nGaps} gaps</div></div>
                <div style={box}><div style={cap}>First → last scan</div><div style={{ ...val, fontSize: 15 }}>{D.rows[0].at} → {D.rows[D.rows.length - 1].at}</div><div style={{ fontSize: 12, color: '#475569' }}>on this model {sec(D.spanSec)}{D.breakSec > 0 ? ` − ${sec(D.breakSec)} break` : ''}</div></div>
                <div style={box}><div style={cap}>Time lost against target</div><div style={{ ...val, color: lost > 0 ? '#B91C1C' : '#047857' }}>{lost == null ? '—' : sec(lost)}</div><div style={{ fontSize: 12, color: '#475569' }}>{lost != null && D.yard ? `≈ ${Math.floor(lost / D.yard)} qty` : ''}</div></div>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 12, color: '#475569' }}>
                <b>Model cycle time</b> = time on this model today (every run of it added up, lunch / tea break out) ÷ gaps between its qty = {sec(D.workSec)} ÷ {D.nGaps} = <b>{sec(D.cycle)}</b>. Every gap inside a run is counted; the time the line made another model is not.
                {cycle != null && Math.abs(cycle - D.cycle) > 0.6 ? ` The card shows ${sec(cycle)} — it is read a few seconds apart.` : ''}
                {!D.usedTarget ? ` No target cycle for this model: the gaps are judged against the middle gap of the run (${sec(D.yard)}).` : ''}
                {st.capped ? ` The run is longer than ${MAX_HOURS} hours — the last ${MAX_HOURS} hours are shown.` : ''}{st.bad ? ` ${st.bad} hour(s) could not be read.` : ''}
              </p>

              {D.runList.length > 1 && (() => {
                // 01-12-2026 (plant): the sums can be checked — Gaps = Pieces − 1 of the run, Cycle = Time ÷ Gaps, a total row, and
                // first → last scan = time on this model + the time between the runs (another model on the line)
                const tP = D.runList.reduce((a, r) => a + r.n, 0), tG = D.runList.reduce((a, r) => a + r.gaps, 0), tS = D.runList.reduce((a, r) => a + r.sec, 0);
                const last = D.runList[D.runList.length - 1], wall = last.toSec - D.runList[0].fromSec;
                const big = D.runList.find((r) => r.gaps > 1) || D.runList[0];
                const num = { ...td, ...mono, textAlign: 'right' };
                return (<>
                  <h3 style={h3}>Runs of this model today · {D.runList.length}</h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="cycle-drill-runs">
                    <thead><tr>{[['Run'], ['First scan'], ['Last scan'], ['Qty'], ['Gaps', 'The gaps between the qty of the run: qty − 1'], ['Time', 'From the first to the last scan of the run (lunch / tea break out)'], ['Cycle', 'Time ÷ Gaps']].map(([h, tt], i) => <th key={h} title={tt} style={{ ...th, position: 'static', textAlign: i > 2 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                    <tbody>{D.runList.map((r) => (
                      <tr key={r.run}><td style={{ ...td, fontWeight: 700 }}>{r.run}{r.run === D.runList.length ? ' · now' : ''}</td><td style={{ ...td, ...mono }}>{r.from}</td><td style={{ ...td, ...mono }}>{r.to}</td>
                        <td style={{ ...num, fontWeight: 700 }}>{r.n}</td><td style={num}>{r.gaps}</td><td style={num}>{sec(r.sec)}{r.breakSec > 0 ? <span style={{ color: '#64748B' }}> (−{sec(r.breakSec)} break)</span> : ''}</td>
                        <td style={{ ...num, fontWeight: 700, color: r.cycle != null && D.yard && r.cycle > D.yard * 1.005 ? '#B91C1C' : '#047857' }}>{sec(r.cycle)}</td></tr>))}
                      <tr data-testid="cycle-drill-runs-total" style={{ background: '#F3F3F3' }}><td style={{ ...td, fontWeight: 800 }}>Total</td><td style={{ ...td, ...mono }}>{D.runList[0].from}</td><td style={{ ...td, ...mono }}>{last.to}</td>
                        <td style={{ ...num, fontWeight: 800 }}>{tP}</td><td style={{ ...num, fontWeight: 800 }}>{tG}</td><td style={{ ...num, fontWeight: 800 }}>{sec(tS)}</td><td style={{ ...num, fontWeight: 800 }}>{sec(tG ? tS / tG : null)}</td></tr></tbody>
                  </table>
                  <p style={{ margin: '6px 0 0', fontSize: 12, color: '#475569' }} data-testid="cycle-drill-runs-note">
                    Cycle = Time ÷ Gaps: run {big.run} has {big.n} qty, so {big.gaps} gaps between them — {sec(big.sec)} ÷ {big.gaps} = {sec(big.cycle)}.
                    {' '}All runs: {tP} qty in {D.runList.length} runs = {tG} gaps; {sec(tS)} ÷ {tG} = <b>{sec(tG ? tS / tG : null)}</b>.
                    {' '}{D.runList[0].from} → {last.to} = {sec(wall)}: {sec(tS)} on this model{D.breakSec > 0 ? ` + ${sec(D.breakSec)} break` : ''} + {sec(D.betweenSec)} between the runs (the line made another model) — not counted.
                  </p>
                </>);
              })()}

              <h3 style={h3}>Where the time went</h3>
              <div style={{ display: 'flex', height: 16, borderRadius: 4, overflow: 'hidden', border: '1px solid #CBD5E1' }} aria-hidden="true">
                {BANDS.map(([k]) => (D.bands[k].sec > 0 ? <span key={k} title={`${LAB[k]}: ${sec(D.bands[k].sec)}`} style={{ width: `${(D.bands[k].sec / totalBand) * 100}%`, background: COL[k] }} /> : null))}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }} data-testid="cycle-drill-bands">
                <thead><tr>{['Kind of gap', 'Gaps', 'Time', 'Share of time', 'Average gap'].map((h, i) => <th key={h} style={{ ...th, position: 'static', textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                <tbody>{BANDS.filter(([k]) => D.bands[k].n > 0).map(([k]) => (
                  <tr key={k}><td style={td}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: COL[k], marginRight: 6 }} />{LAB[k]}</td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{D.bands[k].n}</td><td style={{ ...td, ...mono, textAlign: 'right' }}>{sec(D.bands[k].sec)}</td>
                    <td style={{ ...td, ...mono, textAlign: 'right' }}>{((D.bands[k].sec / totalBand) * 100).toFixed(1)}%</td><td style={{ ...td, ...mono, textAlign: 'right' }}>{sec(D.bands[k].sec / D.bands[k].n)}</td></tr>))}</tbody>
              </table>

              {D.worst.length > 0 && (<>
                <h3 style={h3}>Longest gaps</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid="cycle-drill-worst">
                  {D.worst.map((r) => <span key={r.n} style={{ ...mono, fontSize: 12, fontWeight: 700, border: `1px solid ${COL[r.band]}`, color: COL[r.band], borderRadius: 6, padding: '2px 8px', background: '#fff' }}>{D.rows[r.n - 2]?.at} → {r.at} · {sec(r.work)}</span>)}
                </div></>)}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 6px' }}>
                <h3 style={{ ...h3, margin: 0 }}>Every {slotMin} minutes</h3>
                <span style={{ marginLeft: 'auto', display: 'inline-flex' }} role="group" aria-label="Slot size">{[5, 10, 30].map((m) => <button key={m} type="button" aria-pressed={slotMin === m} onClick={() => setSlotMin(m)} style={seg(slotMin === m)}>{m} min</button>)}</span>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="cycle-drill-slots">
                <thead><tr>{['From', 'Qty', 'Average cycle', 'Longest gap', ''].map((h, i) => <th key={h || 'bar'} style={{ ...th, position: 'static', textAlign: i && i < 4 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                <tbody>{D.slots.map((s) => { const slow = D.yard && s.avg > D.yard * 1.005; return (
                  <tr key={s.from}><td style={{ ...td, ...mono }}>{s.from}</td><td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{s.n}</td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700, color: slow ? '#B91C1C' : '#047857' }}>{sec(s.avg)}</td><td style={{ ...td, ...mono, textAlign: 'right' }}>{sec(s.max)}</td>
                    <td style={{ ...td, width: '32%' }}><span style={{ display: 'block', height: 8, borderRadius: 2, background: slow ? '#F87171' : '#34D399', width: `${Math.min(100, (s.avg / Math.max(...D.slots.map((x) => x.avg || 0), 1)) * 100)}%` }} /></td></tr>); })}</tbody>
              </table>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 6px' }}>
                <h3 style={{ ...h3, margin: 0 }}>Scan by scan · {shown.length}</h3>
                <span style={{ marginLeft: 'auto', display: 'inline-flex' }} role="group" aria-label="Show">{[['all', 'All scans'], ['slow', 'Over target'], ['stops', 'Stops only']].map(([k, l]) => <button key={k} type="button" aria-pressed={only === k} data-testid={`cycle-drill-only-${k}`} onClick={() => setOnly(k)} style={seg(only === k)}>{l}</button>)}</span>
              </div>
              <div style={{ maxHeight: 420, overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: 6 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="cycle-drill-scans">
                  <thead><tr>{['#', 'Scan time', 'Gap from the scan before', 'Against target', 'Kind'].map((h, i) => <th key={h} style={{ ...th, textAlign: i === 2 || i === 3 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                  <tbody>{shown.map((r) => (
                    <tr key={r.n} data-testid="cycle-drill-scan" style={{ background: r.start ? '#EFF6FF' : r.band === 'stop' ? '#FEF2F2' : r.band === 'minor' ? '#FFF7ED' : undefined }}>
                      <td style={{ ...td, ...mono, color: '#64748B' }}>{r.n}</td><td style={{ ...td, ...mono, fontWeight: 700 }}>{r.at}</td>
                      <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{r.gap == null ? `run ${r.run} starts` : sec(r.work)}{r.gap != null && r.gap !== r.work ? <span style={{ color: '#64748B', fontWeight: 400 }}> (+{sec(r.gap - r.work)} break)</span> : null}</td>
                      <td style={{ ...td, ...mono, textAlign: 'right', color: r.gap != null && D.yard && r.work > D.yard * 1.005 ? '#B91C1C' : '#047857' }}>{r.gap == null || !D.yard ? '—' : `${r.work - D.yard > 0 ? '+' : '−'}${sec(Math.abs(r.work - D.yard))}`}</td>
                      <td style={td}>{r.band ? <span style={{ fontSize: 12, fontWeight: 700, color: COL[r.band] }}>{LAB[r.band].split(' (')[0]}</span> : ''}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>, document.body);
}
