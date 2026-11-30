import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PageLoader } from '../components/Loader';
import { PeriodBar } from '../components/PeriodBar';
import { serverToday } from '../utils/serverTime';
import { nf, dmy, p2, useOleData, useOleLines, groupNameOf, DEFAULT_QUALITY } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange, stationsFor } from '../utils/ole';
import { reworkSheet, lineName, hourCol } from '../utils/reworkReport';
import { masterAnyFor } from '../utils/targetMethods';
import { Sparkline } from '../components/PbiParts';
import { qualityDash, qualitySheets } from '../utils/qualityDash';
import { ftyRows, stageSummary, stageDetail, KPI_STAGES, KPI_LINES } from '../utils/kpiStages';
import MesDrawer from '../components/MesDrawer';
import { ChevronRight, Layers } from 'lucide-react';
import { exportPanel } from '../utils/domExcel';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { fs } from '../theme';

/**
 * Quality dashboard (23-11-2026) — one page for quality: pieces made against pieces reworked (old rejection counted as
 * rework), rework % and PPM, dismantled, FPY / RTY against the admin's targets, RCA still to write, the trend,
 * each line, the defect Pareto, category (Production, Assy, Part, Process, Moulding, Kitting Store, Plastic Store),
 * stations, models and the hour of the day. Excel of all of it. (utils/qualityDash.js)
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4';
const NAVY = '#1F3864', GRID = '#E2E8F0', RED = '#EB5757';
const tick = () => ({ fontSize: fs(12), fill: '#334155' });
const pc = (v, d = 2) => (v == null ? '—' : `${v.toFixed(d)}%`);
const yp = (v) => (v == null ? '—' : `${(v * 100).toFixed(v >= 0.9995 && v < 1 ? 2 : 1)}%`);
const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-left text-fs-12 font-extrabold text-slate-700';
const td = 'border-b border-slate-100 px-2 py-1.5';

function Tile({ name, value, sub, tone = 'text-slate-900', onClick, testid, spark = null, status = null }) {
  const C = onClick ? 'button' : 'div';
  return (
    <C type={onClick ? 'button' : undefined} onClick={onClick} data-testid={testid} title={typeof sub === 'string' ? `${name}: ${value} — ${sub}` : undefined}
      className={`lp-tile min-w-0 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm ${status ? `lp-st-${status}` : ''} ${onClick ? 'lp-ed-hit cursor-pointer hover:bg-slate-50' : ''}`}>
      <div className="text-fs-13 font-bold text-slate-600">{name}</div>
      <div className={`mt-1 break-words font-extrabold leading-tight tabular-nums ${typeof value === 'string' && !/\d/.test(value) && value.length > 9 ? 'text-fs-18' : 'font-mono text-fs-28'} ${tone}`} title={String(value)}>{value}</div>   {/* 25-11-2026: a name (top stage, category) in a smaller font */}
      {spark}
      {sub && <div className="lp-tsub mt-1 break-words text-fs-12 text-slate-600">{sub}</div>}
    </C>
  );
}
// 30-11-2026: Power BI–style visual header (title, grey subtitle under it)
function Title({ children, right }) {
  return <div className="lp-vh mb-2"><h3 className="lp-vh-t text-fs-15 font-extrabold text-dixon-navy">{children}</h3>{right && <div className="lp-vh-s text-fs-12 font-semibold text-slate-500">{right}</div>}</div>;
}
const Empty = () => <p className="py-4 text-center text-fs-13 font-semibold text-slate-500">No defect in this period.</p>;

/** ranked bars of one hue; `right` = the text after the bar */
function Ranked({ rows, label, max = 10, right, onPick = null }) {
  const top = rows.slice(0, max);
  const hi = Math.max(1, ...top.map((r) => r.bad));
  if (!top.length) return <Empty />;
  return (
    <div className="flex flex-col gap-1" role="list" aria-label={label}>
      {top.map((r) => (
        <div key={r.name} role="listitem" className={`grid items-center gap-2 rounded px-1 py-0.5 text-fs-13 ${onPick ? 'cursor-pointer hover:bg-blue-50' : ''}`} style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.2fr) 6.5rem' }} title={onPick ? `${r.title || r.name} — click for details` : r.title || r.name}
          {...(onPick ? { tabIndex: 0, 'data-testid': `qd-pick-${label}-${r.name}`, onClick: () => onPick(r), onKeyDown: (e) => { if (e.key === 'Enter') onPick(r); } } : {})}>
          <span className={`break-words font-semibold leading-tight ${onPick ? 'text-[#1F3864]' : 'text-slate-800'}`}>{r.label || r.name}</span>
          <span className="h-3 overflow-hidden rounded bg-slate-100"><span className="block h-full rounded" style={{ width: `${(r.bad / hi) * 100}%`, background: NAVY }} /></span>
          <span className="text-right font-mono font-bold text-slate-900">{right(r)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * 28-11-2026: the rework entries of a drawer — filter by stage, line, category, defect / model / cause text, and sort
 * by any column (click the head; again = the other way).
 */
function EntriesTable({ rows, stage = false, lineLbl, testid }) {
  const [f, setF] = useState({ stage: 'all', line: 'all', cat: 'all', q: '' });
  const [srt, setSrt] = useState({ k: 'date', d: 1 });
  const uniq = (k) => [...new Set((rows || []).map((r) => r[k] || '').filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true }));
  const stages = uniq('stage'), lines = uniq('line'), cats = uniq('cat');
  const hourOf = (r) => Math.min(...Object.keys(r.hours || {}).map(Number).concat(99));
  const val = { date: (r) => r.date, line: (r) => Number(r.line), hour: hourOf, stage: (r) => r.stage || '', model: (r) => r.model || '', defect: (r) => r.defect || '', cat: (r) => r.cat || '', total: (r) => r.total || 0, dismantle: (r) => r.dismantle || 0, cause: (r) => r.cause || '', action: (r) => r.action || '' };
  const q = f.q.trim().toLowerCase();
  const list = (rows || []).filter((r) => (f.stage === 'all' || r.stage === f.stage) && (f.line === 'all' || String(r.line) === f.line) && (f.cat === 'all' || r.cat === f.cat)
    && (!q || `${r.model} ${r.defect} ${r.cause} ${r.action}`.toLowerCase().includes(q)))
    .sort((a, b) => { const x = val[srt.k](a), y = val[srt.k](b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * srt.d || String(a.date).localeCompare(String(b.date)) || Number(a.line) - Number(b.line); });
  const pcs = list.reduce((a, r) => a + (r.total || 0), 0);
  const cols = [['date', 'Date'], ['line', 'Line'], ['hour', 'Hour'], ...(stage ? [['stage', 'Stage']] : []), ['model', 'Model'], ['defect', 'Defect'], ['cat', 'Category'], ['total', 'Pcs'], ['dismantle', 'Dismantle'], ['cause', 'Cause'], ['action', 'Corrective action']];
  const sel = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-semibold';
  return (
    <>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-fs-13 font-extrabold text-[#1F3864]">Entries · {nf(list.length)}{list.length !== (rows || []).length ? ` of ${nf((rows || []).length)}` : ''} <span className="font-semibold text-slate-500">· {nf(pcs)} pcs</span></span>
        {stage && stages.length > 1 && <select aria-label="Stage" value={f.stage} onChange={(e) => setF((o) => ({ ...o, stage: e.target.value }))} className={sel}><option value="all">All stages</option>{stages.map((x) => <option key={x} value={x}>{x}</option>)}</select>}
        {lines.length > 1 && <select aria-label="Line" value={f.line} onChange={(e) => setF((o) => ({ ...o, line: e.target.value }))} className={sel}><option value="all">All lines</option>{lines.map((x) => <option key={x} value={String(x)}>{lineLbl(x)}</option>)}</select>}
        {cats.length > 1 && <select aria-label="Category" value={f.cat} onChange={(e) => setF((o) => ({ ...o, cat: e.target.value }))} className={sel}><option value="all">All categories</option>{cats.map((x) => <option key={x} value={x}>{x}</option>)}</select>}
        <input aria-label="Search entries" value={f.q} onChange={(e) => setF((o) => ({ ...o, q: e.target.value }))} placeholder="Model, defect, cause …" className="h-8 min-w-[160px] flex-1 rounded-md border border-slate-300 px-2 text-fs-12" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-fs-12" data-testid={testid}>
          <thead><tr className="bg-[#DCE6F2] text-left text-[#1F3864]">{cols.map(([k, h]) => (
            <th key={k} className={`cursor-pointer select-none whitespace-nowrap px-1.5 py-1 hover:bg-blue-100 ${k === 'total' || k === 'dismantle' ? 'text-right' : ''}`} onClick={() => setSrt((o) => ({ k, d: o.k === k ? -o.d : k === 'total' || k === 'dismantle' ? -1 : 1 }))} aria-sort={srt.k === k ? (srt.d > 0 ? 'ascending' : 'descending') : 'none'} data-testid={`qe-sort-${k}`}>
              {h}{srt.k === k ? (srt.d > 0 ? ' ▲' : ' ▼') : ''}</th>))}</tr></thead>
          <tbody>
            {list.slice(0, 300).map((r, i) => (
              <tr key={i} className="border-b border-slate-100 align-top" data-testid="qe-row">
                <td className="whitespace-nowrap px-1.5 py-1 font-mono">{dmy(r.date)}</td>
                <td className="whitespace-nowrap px-1.5 py-1">{lineLbl(r.line)}</td>
                <td className="whitespace-nowrap px-1.5 py-1 font-mono">{Object.keys(r.hours || {}).map((h) => p2(Number(h))).join(', ')}</td>
                {stage && <td className="px-1.5 py-1">{r.stage || '—'}</td>}
                <td className="px-1.5 py-1">{r.model || '—'}</td>
                <td className="px-1.5 py-1 font-semibold">{r.defect || '—'}</td>
                <td className="px-1.5 py-1">{r.cat || '—'}</td>
                <td className="px-1.5 py-1 text-right font-mono font-bold text-red-700">{nf(r.total)}</td>
                <td className="px-1.5 py-1 text-right font-mono">{r.dismantle ? nf(r.dismantle) : ''}</td>
                <td className="px-1.5 py-1 text-slate-700">{r.cause ? r.cause : <span className="text-amber-700">not written</span>}</td>
                <td className="px-1.5 py-1 text-slate-700">{r.action ? r.action : <span className="text-amber-700">not written</span>}</td>
              </tr>))}
          </tbody>
        </table>
        {list.length > 300 && <div className="mt-1 text-fs-11 text-slate-500">First 300 of {nf(list.length)} — the Excel button has all of them.</div>}
      </div>
    </>
  );
}

export default function QualityDashboardPage({ onOpen = null, canOpen = [] }) {
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useState({ start: `${today.slice(0, 8)}01`, end: today });
  const [sel, setSel] = useState('all');
  const IDS = sel === 'all' ? ALL : [sel];
  const oneDay = range.start === range.end;
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  const stations = D.ent.reasons.station || [];
  const names = useMemo(() => stationsFor(stations, IDS, { all: true }), [stations, IDS.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheet = useMemo(() => (R ? reworkSheet({ entries: D.ent.entries || {}, start: range.start, end: range.end, ids: IDS, stations, kinds: ['rework', 'reject'] }).rows : null),
    [R, D.ent, range.start, range.end, IDS.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  // 28-11-2026: the company of a model — the row's brand (plant sheet), the line's model list, else the Model master
  const coOf = useMemo(() => {
    const m = new Map();
    for (const L of D.al?.lines || []) for (const x of L.models || []) if (x.model && x.company) m.set(x.model, x.company);
    for (const r of sheet || []) if (r.model && r.brand && !m.has(r.model)) m.set(r.model, r.brand);
    return (name) => String(m.get(name) || masterAnyFor({ model: name })?.company || '').toUpperCase();
  }, [D.al, sheet]);
  const Q = useMemo(() => (R && sheet ? qualityDash({ days: R.days, ids: IDS.map(String), stations: names, sheet, rca: D.ent.rca || {}, oneDay }) : null),
    [R, sheet, D.ent.rca, IDS.join(), names, oneDay]); // eslint-disable-line react-hooks/exhaustive-deps
  const [stage, setStage] = useState(null);   // { idx, line } of the stage drawer (click a stage)
  const [pick, setPick] = useState(null);   // 27-11-2026: { field: 'defect' | 'cat' | 'model', value } → its entries (drawer)
  const [mSort, setMSort] = useState({ k: 'bad', dir: -1 });
  const [mQ, setMQ] = useState('');
  // 25-11-2026: the assembly stages (HVIR → Leakage → Functional → Front → Pre-final → Final): stage FPY and RTY = Π, per line
  const S = useMemo(() => {
    if (!R) return null;
    const rows = ftyRows(R.days, IDS.map(String), stations, D.ent.kpi || {});
    return { rows, all: stageSummary(rows), lines: IDS.map((l) => ({ line: String(l), ...stageSummary(rows.filter((r) => r.line === String(l))) })) };
  }, [R, IDS.join(), stations, D.ent.kpi]); // eslint-disable-line react-hooks/exhaustive-deps
  // 30-11-2026: day by day for the sparklines of the cards (production, rejects, reject %, RTY)
  const dayQ = useMemo(() => {
    if (!S) return [];
    const m = new Map();
    for (const r of S.rows) { const o = m.get(r.date) || []; o.push(r); m.set(r.date, o); }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, rs]) => { const x = stageSummary(rs); const made = rs.reduce((a, r) => a + r.qty, 0), bad = rs.reduce((a, r) => a + r.defects, 0); return { date, made, bad, good: made - bad, pct: made ? (bad / made) * 100 : null, rty: x.rty }; });
  }, [S]);
  const qs = { ...DEFAULT_QUALITY, ...(D.ent.reasons.quality || {}) };
  const fpyT = qs.fpyTarget / 100, rtyT = qs.rtyTarget / 100;
  const limit = 100 - qs.fpyTarget;   // rework % allowed by the FPY target
  const bodyRef = useRef(null);
  const periodText = oneDay ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const group = sel === 'all' ? groupNameOf(ALL) : `Line ${sel}`;
  const go = (id) => (onOpen && canOpen.includes(id) ? () => onOpen(id) : undefined);
  const rateTone = (v) => (v == null ? 'text-slate-500' : v <= limit ? 'text-emerald-700' : 'text-red-700');
  const yTone = (v, t) => (v == null ? 'text-slate-500' : v >= t ? 'text-emerald-700' : 'text-red-700');
  const excel = () => downloadXlsx(buildXlsx(qualitySheets(Q, { title: `Quality — ${group}`, period: periodText, lineName, companyOf: coOf })), `Quality dashboard ${group} ${range.start}${oneDay ? '' : `_${range.end}`}.xlsx`);

  if (!ALL.length) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>This login has no line.</div>;
  const t = Q?.total;
  return (
    <div className="flex flex-col gap-3" aria-label="Quality dashboard" role="region">
      <HeaderBar label="Quality dashboard filters">
        <div className={segGroup} role="group" aria-label="Lines">
          {ALL.length > 1 && <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel('all')} className={segBtn(sel === 'all', 'navy')}>{groupNameOf(ALL)}</button>}
          {ALL.map((l) => <button key={l} type="button" aria-pressed={sel === l} onClick={() => setSel(l)} className={segBtn(sel === l, 'navy')}>Line {l}</button>)}
        </div>
        <PeriodBar header today={today} range={range} setRange={setRange} text={periodText} busy={D.loading && !!R} />
        <button type="button" disabled={!Q} onClick={() => exportPanel(bodyRef.current, `Quality dashboard ${group}`, periodText)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" aria-label="Download the screen as Excel">
          <FileSpreadsheet size={15} aria-hidden="true" /> Screen
        </button>
        <button type="button" disabled={!Q} onClick={excel} data-testid="qd-excel"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-700 bg-blue-700 px-2.5 text-fs-13 font-bold text-white hover:bg-blue-800 disabled:opacity-50" aria-label="Download the quality Excel">
          <Download size={15} aria-hidden="true" /> Excel
        </button>
      </HeaderBar>
      {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
      {!Q ? <PageLoader label="Reading the lines" sub="Production, defects, stages" /> : (
        <div ref={bodyRef} className="lp-pbi flex flex-col gap-3">
          {/* 27-11-2026: no PPM; Good Qty, Rework Passed and Dismantle beside the defects (as asked) */}
          <section className="lp-kpis grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Quality of the period">
            <Tile testid="qd-made" name="Total Production" value={nf(t.made)} sub={group} spark={<Sparkline label="Production by day" values={dayQ.map((d) => d.made)} />} />
            <Tile testid="qd-good" name="Good Qty" value={nf(Math.max(0, t.made - t.bad))} sub={t.made ? `${pc((t.made - t.bad) / t.made)} right first time` : '—'} tone="text-emerald-700" status="good" spark={<Sparkline label="Good qty by day" values={dayQ.map((d) => d.good)} color="#16A34A" />} />
            <Tile testid="qd-bad" name="Reject" value={nf(t.bad)} sub={`${nf(t.defects)} reasons`} tone={t.bad ? 'text-red-700' : 'text-slate-900'} status={t.bad ? 'bad' : 'good'} spark={<Sparkline label="Rejects by day" values={dayQ.map((d) => d.bad)} good="down" color="#DC2626" />} />
            <Tile testid="qd-pass" name="Rework Passed" value={nf(Math.max(0, (t.rwk || 0) - (t.dismantle || 0)))} sub={`passed after rework${t.rej ? ` · ${nf(t.rej)} rejected` : ''}`} tone="text-slate-900" />
            <Tile testid="qd-dis" name="Dismantle" value={nf(t.dismantle)} sub={t.bad ? `${Math.round((t.dismantle / t.bad) * 100)}% of the rejects` : '—'} tone={t.dismantle ? 'text-red-700' : 'text-slate-900'} />
            <Tile testid="qd-pct" name="Reject %" value={pc(t.pct)} sub={`reject ÷ production · limit ${limit.toFixed(1)}%`} tone={rateTone(t.pct)} status={t.pct == null ? null : t.pct <= limit ? 'good' : 'bad'} spark={<Sparkline label="Reject % by day" values={dayQ.map((d) => d.pct)} target={limit} good="down" color="#DC2626" />} />
            <Tile testid="qd-rty" name="RTY (%)" value={yp(S?.all.rty ?? t.rty)} sub={`Π of the 6 stages · target ${qs.rtyTarget}%`} tone={yTone(S?.all.rty ?? t.rty, rtyT)} status={(S?.all.rty ?? t.rty) == null ? null : (S?.all.rty ?? t.rty) >= rtyT ? 'good' : 'bad'} spark={<Sparkline label="RTY by day" values={dayQ.map((d) => d.rty)} target={rtyT} color="#16A34A" />} />
          </section>

          {S && <StageFlow S={S} fpyT={fpyT} rtyT={rtyT} qs={qs} onPick={(idx, line = '') => setStage({ idx, line })} />}
          {S && <FtyTable rows={S.rows} rtyT={rtyT} target={qs.rtyTarget} />}

          {/* 26-11-2026: as on OLE Quality — why parts are reworked (Pareto) and the share of every defect */}
          {/* 27-11-2026: the "Defects by reason" donut taken off (as asked) — the Pareto shows the same defects */}
          {/* 27-11-2026: "Why parts are reworked" taken off (as asked) — Top defects below opens every defect */}

          {pick && <PickDrawer pick={pick} sheet={sheet || []} onClose={() => setPick(null)} group={group} period={periodText} />}
          {S && stage && <StageDrawer S={S} sheet={sheet || []} stations={stations} pick={stage} setPick={setStage} onClose={() => setStage(null)} fpyT={fpyT} group={group} period={periodText} ids={IDS.map(String)} />}

          {/* 27-11-2026: Day by day (defect %) taken off (as asked) */}
          <div className="grid grid-cols-1 gap-3">
            <section className={card} aria-label="Lines">
              <Title right={worstText(Q.worstLine, lineName)}>Line by line</Title>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-fs-13">
                  <thead><tr><th className={th}>Line</th><th className={`${th} text-right`}>Production</th><th className={`${th} text-right`}>Defect</th><th className={`${th} text-right`}>%</th><th className={`${th} text-right`}>Dismantle</th><th className={`${th} text-right`}>FPY</th><th className={th}>Top defect</th><th className={`${th} text-right`}>RCA</th></tr></thead>
                  <tbody>
                    {Q.lines.map((r) => (
                      <tr key={r.line} className="cursor-pointer hover:bg-slate-50" title={`Only ${lineName(r.line)}`} onClick={() => setSel(sel === r.line ? 'all' : r.line)}>
                        <td className={`${td} whitespace-nowrap font-bold text-slate-800`}>{lineName(r.line)}</td>
                        <td className={`${td} text-right font-mono`}>{nf(r.made)}</td>
                        <td className={`${td} text-right font-mono font-bold`}>{nf(r.bad)}</td>
                        <td className={`${td} text-right font-mono font-bold ${rateTone(r.pct)}`}>{pc(r.pct)}</td>
                        <td className={`${td} text-right font-mono`}>{nf(r.dismantle)}</td>
                        <td className={`${td} text-right font-mono font-bold ${yTone(r.fpy, fpyT)}`}>{yp(r.fpy)}</td>
                        <td className={`${td} break-words text-slate-700`} title={r.top}>{r.top || '—'}</td>
                        <td className={`${td} text-right font-mono ${r.rcaOpen ? 'font-bold text-amber-700' : 'text-slate-500'}`}>{r.rcaOpen}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
            <section className={card} aria-label="Top defects">
              <Title right="pcs · share · Σ running">Top defects (Pareto)</Title>
              <Ranked rows={Q.defects} label="Top defects" onPick={(r) => setPick({ field: 'defect', value: r.name })} right={(r) => <>{nf(r.bad)} <span className="text-fs-11 font-semibold text-slate-500">{Math.round(r.share || 0)}% · Σ{Math.round(r.cum || 0)}</span></>} />
            </section>
            <section className={card} aria-label="Category">
              <Title right="pcs · share">Category</Title>
              <Ranked rows={Q.cats} label="Category" onPick={(r) => setPick({ field: 'cat', value: r.name })} right={(r) => <>{nf(r.bad)} <span className="text-fs-11 font-semibold text-slate-500">{Math.round(r.share || 0)}%</span></>} />
            </section>
            <section className={card} aria-label="Stations">
              <Title right="pcs · stage FPY · click for details">Stations</Title>
              {/* 27-11-2026: all six stages, 0 where nothing was found; a click opens the stage */}
              <Ranked rows={S ? KPI_STAGES.map((n, i) => ({ name: n, bad: S.all.stages?.[i] || 0, fpy: S.all.fpy?.[i] ?? (S.all.qty ? 1 : null), idx: i })) : Q.stations} label="Stations" onPick={S ? (r) => setStage({ idx: r.idx, line: sel === 'all' ? '' : String(sel) }) : null}
                right={(r) => <>{nf(r.bad)} <span className={`text-fs-11 font-semibold ${yTone(r.fpy, fpyT)}`}>{yp(r.fpy)}</span></>} />
            </section>
          </div>

          <div className="grid grid-cols-1 gap-3">   {/* 27-11-2026: Models full width (as asked) */}
            <section className={card} aria-label="Models">
              <Title right={worstText(Q.worstModel, (n) => n)}>Models</Title>
              {!Q.models.length ? <Empty /> : (() => {
                const q = mQ.trim().toLowerCase();
                const val = (r, k) => (k === 'name' || k === 'top' || k === 'company' ? String(r[k] || '') : r[k] ?? -1);
                const list = Q.models.map((r) => ({ ...r, company: coOf(r.name) })).filter((r) => !q || r.name.toLowerCase().includes(q) || r.company.toLowerCase().includes(q) || String(r.top || '').toLowerCase().includes(q))
                  .slice().sort((a, b) => { const x = val(a, mSort.k), y = val(b, mSort.k); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * mSort.dir || b.bad - a.bad; });
                const head = (k, l, right) => (
                  <th className={`${th} ${right ? 'text-right' : ''}`} aria-sort={mSort.k === k ? (mSort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" data-testid={`qd-msort-${k}`} onClick={() => setMSort((o) => ({ k, dir: o.k === k ? -o.dir : k === 'name' || k === 'top' || k === 'company' ? 1 : -1 }))} className={`inline-flex items-center gap-1 font-bold ${mSort.k === k ? 'text-[#2E75B6]' : ''}`}>{l}<span aria-hidden="true" className="text-fs-11">{mSort.k === k ? (mSort.dir > 0 ? '▲' : '▼') : '↕'}</span></button></th>);
                return (<>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <input type="search" value={mQ} onChange={(e) => setMQ(e.target.value)} placeholder="Search company, model or defect" aria-label="Search company, model or defect" data-testid="qd-mq"
                      className="h-8 w-56 rounded-md border border-slate-300 bg-white px-2 text-fs-13 focus:border-blue-500 focus:outline-none" />
                    <select aria-label="Sort models" value={`${mSort.k}|${mSort.dir}`} onChange={(e) => { const [k, d] = e.target.value.split('|'); setMSort({ k, dir: Number(d) }); }} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13" data-testid="qd-msort">
                      {[['bad|-1', 'Defect most first'], ['pct|-1', 'Defect % high → low'], ['pct|1', 'Defect % low → high'], ['made|-1', 'Production most first'], ['name|1', 'Model A → Z'], ['company|1', 'Company A → Z']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      {!['bad|-1', 'pct|-1', 'pct|1', 'made|-1', 'name|1', 'company|1'].includes(`${mSort.k}|${mSort.dir}`) && <option value={`${mSort.k}|${mSort.dir}`}>{mSort.k} {mSort.dir > 0 ? '↑' : '↓'}</option>}
                    </select>
                    <span className="ml-auto text-fs-12 text-slate-500">{list.length} of {Q.models.length} models · click a model for its defects</span>
                  </div>
                  <div className="max-h-[360px] overflow-auto">
                    <table className="w-full text-fs-13" style={{ borderCollapse: 'separate', borderSpacing: 0 }} data-testid="qd-models">
                      <thead className="sticky top-0 z-10 bg-[#EEF3FA] shadow-[0_1px_0_#CBD5E1]"><tr>{head('company', 'Company')}{head('name', 'Model')}{head('made', 'Production', true)}{head('bad', 'Defect', true)}{head('pct', '%', true)}{head('top', 'Top defect')}</tr></thead>
                      <tbody>
                        {list.map((r) => (
                          <tr key={r.name} className="cursor-pointer hover:bg-blue-50" title={`${r.name} — click for its defects`} onClick={() => setPick({ field: 'model', value: r.name })}>
                            <td className={`${td} whitespace-nowrap text-fs-12 font-bold uppercase text-slate-600`}>{r.company || '—'}</td>
                            <td className={`${td} whitespace-nowrap font-semibold text-[#1F3864]`}>{r.name}</td>
                            <td className={`${td} text-right font-mono`}>{nf(r.made)}</td>
                            <td className={`${td} text-right font-mono font-bold`}>{nf(r.bad)}</td>
                            <td className={`${td} text-right font-mono font-bold ${r.bad ? rateTone(r.pct) : 'text-slate-500'}`}>{pc(r.pct)}</td>
                            <td className={`${td} break-words text-slate-700`} title={r.top}>{r.top || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>);
              })()}
            </section>
            {/* 27-11-2026: Line × hour of the day taken off (as asked) */}
          </div>
        </div>
      )}
    </div>
  );
}

/* 25-11-2026: the assembly line's quality gates in their order — each stage's FPY, and RTY = their product */
/**
 * 26-11-2026: the plant's FPY / RTY sheet on screen, the same columns and words — day by day, line by line:
 * Date | Line | Line Wise Production | Total Production | Defect | Dismantle | STAGES (defects) | STAGE WISE FPY (%) | Target | RTY (%)
 */
function FtyTable({ rows, rtyT, target }) {
  const days = useMemo(() => {
    const m = new Map();
    for (const r of rows || []) { const a = m.get(r.date) || []; a.push(r); m.set(r.date, a); }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, rs]) => ({ date, rows: rs.sort((a, b) => Number(a.line) - Number(b.line)), total: rs.reduce((a, r) => a + r.qty, 0) }));
  }, [rows]);
  // the sheet's colours on every header cell (the app's table style would paint them light blue)
  const HS = { wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'none', background: NAVY, color: '#fff' };   // 27-11-2026: whole words only (no "Leaka ge")
  const H = 'border border-white/40 px-0.5 py-1 text-center text-fs-11 font-extrabold leading-tight text-white';
  const C = 'whitespace-nowrap border border-slate-300 px-0.5 py-[3px] text-center font-mono text-fs-12';
  const p2d = (v) => (v == null ? '—' : `${(v * 100).toFixed(2)}%`);
  // 30-11-2026: heat scale — the most defects of a stage on one line-day, and the largest FPY loss
  const hiN = Math.max(1, ...days.flatMap((d) => d.rows.flatMap((r) => r.stages)));
  const hiL = Math.max(1e-9, ...days.flatMap((d) => d.rows.flatMap((r) => r.fpy.map((v) => (v == null ? 0 : 1 - v)))));
  return (
    <section className={card} aria-label="Stage wise FPY and RTY" data-testid="qd-fty">
      <Title right={`stage FPY = 1 − stage defects ÷ production · Dismantle = Part (IQC) defects · RTY = product of the 6 stage FPYs · target ${target}%`}>Stage wise FPY &amp; RTY · day by day</Title>
      {!days.length ? <Empty /> : (
        <div className="max-h-[560px] overflow-auto">
          {/* fixed widths (as the sheet): the whole table fits a 1366 px screen; a long header word breaks like in Excel */}
          <table className="lp-navy-head w-full table-fixed border-collapse tabular-nums" style={{ minWidth: 1080 }} aria-label="Stage wise FPY and RTY table">
            <colgroup>
              <col style={{ width: '7%' }} /><col style={{ width: '6.5%' }} /><col style={{ width: '5%' }} /><col style={{ width: '5%' }} /><col style={{ width: '4.7%' }} /><col style={{ width: '5.3%' }} />
              {STAGE_SHORT.map((h) => <col key={`c${h}`} style={{ width: '4.3%' }} />)}
              {STAGE_SHORT.map((h) => <col key={`f${h}`} style={{ width: '5.05%' }} />)}
              <col style={{ width: '5.1%' }} /><col style={{ width: '5.3%' }} />
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr style={{ background: NAVY }}>
                <th rowSpan={2} style={HS} className={H}>Date</th>
                <th rowSpan={2} style={HS} className={H}>Line</th>
                <th rowSpan={2} style={HS} className={H}>Line prod.</th>
                <th rowSpan={2} style={HS} className={H}>Total prod.</th>
                <th rowSpan={2} style={HS} className={H}>Defect</th>
                <th rowSpan={2} style={HS} className={H} title="Dismantle — the Part (IQC) defects of the day, as the plant FPY sheet">Dismantle</th>
                <th colSpan={6} style={HS} className={H}>STAGES</th>
                <th colSpan={6} style={HS} className={H}>STAGE WISE FPY (%)</th>
                <th rowSpan={2} className={`${H} lp-h-target`} style={{ ...HS, background: '#C55A11' }}>Target</th>
                <th rowSpan={2} className={`${H} lp-h-rty`} style={{ ...HS, background: '#548235' }}>RTY (%)</th>
              </tr>
              <tr style={{ background: NAVY }}>{[...STAGE_HEAD, ...STAGE_HEAD].map((h, k) => <th key={k} className={H} style={HS} title={STAGE_SHORT[k % 6]}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {days.flatMap((d) => d.rows.map((r, k) => (
                <tr key={`${d.date}|${r.line}`} className={k === d.rows.length - 1 ? 'border-b-2 border-slate-500' : ''}>
                  {k === 0 && <td rowSpan={d.rows.length} className={`${C} bg-white align-middle font-sans font-extrabold text-slate-900`}>{dmy(d.date)}</td>}
                  <td className={`${C} font-sans font-semibold text-slate-800`}>{r.label}</td>
                  <td className={C}>{nf(r.qty)}</td>
                  {k === 0 && <td rowSpan={d.rows.length} className={`${C} bg-white align-middle font-extrabold`}>{nf(d.total)}</td>}
                  <td className={`${C} font-bold ${r.defects ? 'text-red-700' : 'text-slate-400'}`}>{nf(r.defects)}</td>
                  <td className={`${C} font-bold ${r.dismantle ? 'text-slate-900' : 'text-slate-400'}`}>{r.dismantle == null ? 0 : nf(r.dismantle)}</td>
                  {r.stages.map((n, s) => <td key={`n${s}`} className={`${C} ${n ? 'font-bold text-slate-900' : ''}`} style={n ? { background: `rgba(220, 38, 38, ${(0.07 + 0.38 * Math.min(1, n / hiN)).toFixed(3)})` } : undefined}>{n || ''}</td>)}
                  {r.fpy.map((v, s) => <td key={`f${s}`} className={`${C} ${v != null && v < 1 ? 'text-slate-900' : 'text-slate-400'}`} style={v != null && v < 1 ? { background: `rgba(217, 119, 6, ${(0.05 + 0.3 * Math.min(1, (1 - v) / hiL)).toFixed(3)})` } : undefined}>{p2d(v)}</td>)}
                  <td className={`${C} text-slate-500`}>{Number(target).toFixed(2)}%</td>
                  <td className={C}><span className={`lp-pill ${r.rty >= rtyT ? 'lp-pill-ok' : 'lp-pill-bad'}`}>{p2d(r.rty)}</span></td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const STAGE_SHORT = ['HVIR', 'Leakage', 'Functional', 'Front Inspect', 'Pre-Final', 'Final Inspect'];   // as the plant's sheet
const STAGE_HEAD = ['HVIR', 'Leak', 'Func.', 'Front Insp.', 'Pre-Final', 'Final Insp.'];   // 27-11-2026: short headers that fit the narrow columns (full name on hover)
const ypc = (v) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);   // as the SAWM KPI FTY & RTY sheet
function StageFlow({ S, fpyT, rtyT, qs, onPick }) {
  const a = S.all;
  const stT = fpyT;   // 28-11-2026: each stage against the FPY target (Setup → Quality stations, 96.7 %) — no 99.5 % floor
  const tone = (v, t) => (v == null ? 'text-slate-500' : v >= t ? 'text-emerald-700' : 'text-red-700');
  const bar = (v, t) => (v == null ? '#CBD5E1' : v >= t ? '#16A34A' : '#EB5757');
  const worst = a.fpy.map((v, i) => [v, i]).filter(([v]) => v != null && v < 1).sort((p, q) => p[0] - q[0])[0];
  const totalDef = a.stages.reduce((x, n) => x + n, 0);
  const hiLine = Math.max(1, ...S.lines.flatMap((x) => x.stages));   // 30-11-2026: heat of the line × stage cells
  const heat = (n, hi) => (n ? { background: `rgba(220, 38, 38, ${(0.06 + 0.3 * Math.min(1, n / hi)).toFixed(3)})` } : undefined);
  return (
    <section className={card} aria-label="Assembly stages">
      <div className="lp-vh mb-2">
        <h3 style={{ margin: 0 }} className="lp-vh-t text-fs-15 font-extrabold uppercase text-[#1F3864]">Assembly stages · FPY and RTY</h3>
        <span className="lp-vh-s text-fs-12 font-semibold text-slate-500">stage FPY = 1 − defects at the stage ÷ pieces made · <b>stage target {qs.fpyTarget}%</b> · RTY = product of the 6 stages{worst ? <> · weakest: <b className="text-red-700">{KPI_STAGES[worst[1]]}</b></> : ''}</span>
      </div>
      {/* 30-11-2026: the stages as a flow of cards — status bar on top, share of all the defects, the weakest marked; RTY as the result card */}
      <div className="lp-stflow flex items-stretch gap-1 overflow-x-auto pb-1" role="list" aria-label="Stages in line order">
        {KPI_STAGES.map((name, i) => {
          const share = totalDef ? a.stages[i] / totalDef : 0;
          const isWorst = worst && worst[1] === i;
          return (
            <React.Fragment key={name}>
              <button type="button" role="listitem" data-testid={`qd-stage-${i}`} onClick={() => onPick(i)} style={{ minWidth: 132, '--st': bar(a.fpy[i], stT) }} className={`lp-stcard flex-1 cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${isWorst ? 'lp-stcard-worst' : ''}`} title={`${name}: ${nf(a.stages[i])} pcs with a defect of ${nf(a.qty)} made — click for the details`}>
                <div className="flex items-center gap-1.5 text-fs-12 font-bold uppercase tracking-wide text-slate-600"><span className="lp-stnum">{i + 1}</span><span className="truncate">{STAGE_SHORT[i]}</span></div>
                <div className="mt-1.5 flex items-center gap-1.5"><span className={`font-mono text-fs-24 font-extrabold leading-none tabular-nums ${tone(a.fpy[i], stT)}`}>{ypc(a.fpy[i])}</span>{isWorst && <span className="lp-stbadge ml-auto">Weakest</span>}</div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" title={`${Math.round(share * 100)}% of all the defects`}><div className="h-full rounded-full" style={{ width: `${a.stages[i] ? Math.max(4, share * 100) : 0}%`, background: a.stages[i] ? '#F87171' : '#CBD5E1' }} /></div>
                <div className="mt-1.5 flex items-center justify-between gap-1 whitespace-nowrap text-fs-12 text-slate-600"><span><b className={a.stages[i] ? 'text-red-700' : 'text-slate-700'}>{nf(a.stages[i])}</b> defect{totalDef && a.stages[i] ? <span className="text-slate-500"> · {Math.round(share * 100)}%</span> : null}</span><span className="font-bold text-blue-700">Details ›</span></div>
              </button>
              <div className="lp-starrow grid place-items-center" aria-hidden="true"><ChevronRight size={18} /></div>
            </React.Fragment>
          );
        })}
        <div role="listitem" className={`lp-rtycard min-w-[150px] flex-1 ${a.rty != null && a.rty >= rtyT ? 'lp-rty-ok' : 'lp-rty-bad'}`} title="Rolled throughput yield: the share of pieces that pass all six stages first time">
          <div className="flex items-center gap-2 text-fs-12 font-extrabold uppercase tracking-wide text-white/80">RTY<span className="lp-rtypill ml-auto">{a.rty == null ? '—' : a.rty >= rtyT ? '▲ on target' : '▼ below target'}</span></div>
          <div className="mt-1.5 font-mono text-fs-28 font-extrabold leading-none tabular-nums text-white">{ypc(a.rty)}</div>
          <div className="mt-2 text-fs-12 font-semibold text-white/80">target {qs.rtyTarget}% · {nf(a.qty)} made</div>
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="lp-sttable w-full border-collapse text-fs-13" aria-label="Stage FPY by line">
          <thead><tr className="bg-[#DCE6F2] text-[#1F3864]">
            <th className="px-2 py-1.5 text-left">Line</th><th className="px-2 py-1.5 text-right">Production</th>
            {STAGE_SHORT.map((n) => <th key={n} className="px-2 py-1.5 text-right">{n}</th>)}
            <th className="px-2 py-1.5 text-right">RTY</th>
          </tr></thead>
          <tbody>
            {S.lines.map((r) => (
              <tr key={r.line} className="border-b border-slate-100">
                <td className="px-2 py-1.5 font-bold">{KPI_LINES.find((k) => k.line === r.line)?.label || `Line ${r.line}`}</td>
                <td className="px-2 py-1.5 text-right font-mono">{nf(r.qty)}</td>
                {r.fpy.map((v, i) => (
                  <td key={i} onClick={() => onPick(i, r.line)} style={heat(r.stages[i], hiLine)} className={`cursor-pointer px-2 py-1.5 text-right font-mono hover:bg-blue-50 ${r.stages[i] ? `font-bold ${tone(v, stT)}` : 'text-slate-400'}`} title={`${r.stages[i]} pcs — click for the details`}>
                    {r.qty ? ypc(v) : '—'}{r.stages[i] ? <span className="ml-1 text-fs-11 font-semibold text-slate-600">({r.stages[i]})</span> : null}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right"><span className={`lp-pill font-mono ${r.rty != null && r.rty >= rtyT ? 'lp-pill-ok' : 'lp-pill-bad'}`}>{ypc(r.rty)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * 25-11-2026: the side drawer of one assembly stage (click a stage card, a cell of the Line × Stage table or "no stage"):
 * stage FPY, pcs, PPM, dismantled, RCA written · the defects most first · by line · by model · by hour · day by day ·
 * category and station · every entry of the period. Line chips and stage chips switch it without closing.
 */
/** 27-11-2026: a defect, a category or a model clicked → what was found: by model / defect, line, stage and every entry */
function PickDrawer({ pick, sheet, onClose, group, period }) {
  const { field, value } = pick;
  const rows = useMemo(() => sheet.filter((r) => String(r[field] || '') === String(value)), [sheet, field, value]);
  const tot = rows.reduce((a, r) => a + (r.total || 0), 0), dis = rows.reduce((a, r) => a + (r.dismantle || 0), 0);
  const by = (k) => { const m = new Map(); for (const r of rows) { const key = String(r[k] || '—'); const o = m.get(key) || { key, total: 0, dismantle: 0 }; o.total += r.total || 0; o.dismantle += r.dismantle || 0; m.set(key, o); } return [...m.values()].sort((a, b) => b.total - a.total); };
  const lineLbl = (l) => KPI_LINES.find((k) => k.line === String(l))?.label || `Line ${l}`;
  const what = { defect: 'Defect', cat: 'Category', model: 'Model' }[field];
  const groups = [field === 'model' ? ['defect', 'Defect-wise'] : ['model', 'Model-wise'], ...(field === 'cat' ? [['defect', 'Defect-wise']] : []), ['line', 'Line-wise'], ['stage', 'Stage-wise']];
  const box = 'rounded-lg border border-slate-200 bg-white p-2.5', h4 = 'mb-1.5 text-fs-12 font-extrabold uppercase tracking-wide text-[#1F3864]';
  return (
    <MesDrawer title={`${what} · ${value}`} sub={`${group} · ${period} · ${nf(tot)} pcs${dis ? ` · ${nf(dis)} dismantled` : ''}`} icon={Layers} onClose={onClose} label={`${value} details`} width={64} bodyClass="p-3">
      <div className="flex flex-col gap-3" data-testid="qd-pick">
        <div className="grid grid-cols-3 gap-2">
          {[['Defect pcs', nf(tot), 'text-red-700'], ['Dismantle', nf(dis), dis ? 'text-red-700' : 'text-slate-900'], ['Entries', nf(rows.length), 'text-slate-900']].map(([k, v, c]) => (
            <div key={k} className={box}><div className="text-fs-12 font-semibold text-slate-500">{k}</div><div className={`font-mono text-fs-20 font-extrabold ${c}`}>{v}</div></div>))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {groups.map(([k, t]) => { const list = by(k); const hi = Math.max(1, ...list.map((x) => x.total)); return (
            <div key={k} className={box}><div className={h4}>{t}</div>
              {list.slice(0, 12).map((x) => (
                <div key={x.key} className="grid items-center gap-2 py-0.5 text-fs-12" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr) 72px' }}>
                  <span className="break-words font-semibold leading-tight text-slate-800">{k === 'line' ? lineLbl(x.key) : x.key}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-[#1F3864]" style={{ width: `${Math.max(3, (x.total / hi) * 100)}%` }} /></span>
                  <span className="text-right font-mono font-bold">{nf(x.total)} <span className="font-normal text-slate-500">{tot ? `${Math.round((x.total / tot) * 100)}%` : ''}</span></span>
                </div>))}
            </div>); })}
        </div>
        <div className={box}>
          <EntriesTable rows={rows} stage lineLbl={lineLbl} />
        </div>
      </div>
    </MesDrawer>
  );
}

function StageDrawer({ S, sheet, stations, pick, setPick, onClose, fpyT, group, period, ids }) {
  const { idx, line } = pick;
  const d = useMemo(() => stageDetail(sheet, stations, idx, line), [sheet, stations, idx, line]);
  const base = line ? S.lines.find((r) => r.line === String(line)) || S.all : S.all;
  const made = base.qty || 0;
  const fpy = idx >= 0 ? base.fpy[idx] : null;
  const stT = fpyT;   // 28-11-2026: the FPY target as it is
  const name = idx >= 0 ? KPI_STAGES[idx] : 'No stage';
  const lineLbl = (l) => KPI_LINES.find((k) => k.line === String(l))?.label || `Line ${l}`;
  const allDef = base.defects || 0;
  // 26-11-2026: PPM and "Cause written" taken off the stage tiles (as asked)
  const max = (a) => Math.max(1, ...a.map((x) => x.total));
  const chip = (on) => `rounded-md border px-2 py-0.5 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;
  const box = 'rounded-lg border border-slate-200 bg-white p-2.5';
  const h4 = 'mb-1.5 text-fs-12 font-extrabold uppercase tracking-wide text-[#1F3864]';
  const Bars = ({ list, label = (k) => k, top = 10, testid }) => (
    !list.length ? <div className="text-fs-12 text-slate-500">Nothing written</div> : (
      <div className="flex flex-col gap-1" data-testid={testid}>
        {list.slice(0, top).map((x) => (
          <div key={x.key} className="grid items-center gap-2 text-fs-12" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr) 64px' }} title={`${label(x.key)}: ${nf(x.total)} pcs${x.dismantle ? ` · ${nf(x.dismantle)} dismantled` : ''}`}>
            <span className="break-words font-semibold leading-tight text-slate-800">{label(x.key)}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-[#1F3864]" style={{ width: `${Math.max(3, (x.total / max(list)) * 100)}%` }} /></span>
            <span className="text-right font-mono font-bold text-slate-900">{nf(x.total)} <span className="font-normal text-slate-500">{d.total ? `${Math.round((x.total / d.total) * 100)}%` : ''}</span></span>
          </div>
        ))}
        {list.length > top && <div className="text-fs-11 text-slate-500">+ {list.length - top} more (in the entries below)</div>}
      </div>
    ));
  const Cols = ({ list, label, testid }) => (
    !list.length ? <div className="text-fs-12 text-slate-500">Nothing written</div> : (
      <div className="flex items-end gap-1 overflow-x-auto pb-0.5" style={{ height: 96 }} data-testid={testid}>
        {list.map((x) => (
          <div key={x.key} className="flex flex-1 flex-col items-center justify-end gap-0.5" style={{ height: "100%", minWidth: 30 }} title={`${label(x.key)}: ${nf(x.total)} pcs`}>
            <span className="font-mono text-fs-11 font-bold text-slate-800">{nf(x.total)}</span>
            <span className="w-full rounded-t bg-[#1F3864]" style={{ height: `${Math.max(4, (x.total / max(list)) * 60)}px` }} />
            <span className="whitespace-nowrap font-mono text-fs-11 text-slate-600">{label(x.key, true)}</span>
          </div>
        ))}
      </div>
    ));
  const tiles = [
    ['Stage FPY', idx >= 0 ? ypc(fpy) : '—', fpy == null ? 'text-slate-700' : fpy >= stT ? 'text-emerald-700' : 'text-red-700', idx >= 0 ? `target ${(stT * 100).toFixed(1)}%` : 'not one of the 6 stages'],
    ['Defect pcs', nf(d.total), d.total ? 'text-red-700' : 'text-slate-900', `of ${nf(made)} made`],
    ['Share', allDef ? `${Math.round((d.total / allDef) * 100)}%` : '—', 'text-slate-900', `of all ${nf(allDef)} defects`],
    ['Dismantle', nf(d.dismantle), d.dismantle ? 'text-red-700' : 'text-slate-900', d.total ? `${Math.round((d.dismantle / d.total) * 100)}% of these` : '—'],
  ];
  return (
    <MesDrawer title={`${name}${line ? ` · ${lineLbl(line)}` : ''}`} sub={`${line ? lineLbl(line) : group} · ${period} · stage ${idx >= 0 ? idx + 1 : '—'} of 6`} icon={Layers} onClose={onClose} label={`${name} stage details`} width={64} bodyClass="p-3">
      <div className="flex flex-col gap-2.5" data-testid="qd-stage-drawer">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Stage">
            {STAGE_SHORT.map((n, i) => <button key={n} type="button" aria-pressed={idx === i} onClick={() => setPick({ idx: i, line })} className={chip(idx === i)}>{i + 1}. {n}</button>)}
          </div>
          {ids.length > 1 && (
            <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Line">
              <button type="button" aria-pressed={!line} onClick={() => setPick({ idx, line: '' })} className={chip(!line)}>All lines</button>
              {ids.map((l) => <button key={l} type="button" aria-pressed={String(line) === l} onClick={() => setPick({ idx, line: l })} className={chip(String(line) === l)}>{lineLbl(l)}</button>)}
            </div>
          )}
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          {tiles.map(([n, v, tone, sub]) => (
            <div key={n} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{n}</div>
              <div className={`font-mono text-fs-18 font-extrabold tabular-nums ${tone}`}>{v}</div>
              <div className="break-words text-fs-11 text-slate-600" title={sub}>{sub}</div>
            </div>
          ))}
        </div>
        {!d.total ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-4 text-center text-fs-14 font-semibold text-emerald-800">No defect written at {name} in this period.</div>
        ) : (
          <>
            <div className="grid gap-2.5 lg:grid-cols-2">
              <div className={box}><div className={h4}>Defects · most first</div><Bars list={d.defects} testid="qd-sd-defects" /></div>
              <div className={box}><div className={h4}>Models</div><Bars list={d.models} top={8} /></div>
            </div>
            <div className="grid gap-2.5 lg:grid-cols-2">
              <div className={box}>
                <div className={h4}>By line</div>
                <table className="w-full border-collapse text-fs-12">
                  <thead><tr className="text-left text-slate-600"><th className="py-1">Line</th><th className="py-1 text-right">Production</th><th className="py-1 text-right">Pcs</th><th className="py-1 text-right">FPY</th><th className="py-1 text-right">Dismantle</th></tr></thead>
                  <tbody>
                    {S.lines.filter((r) => !line || r.line === String(line)).map((r) => {
                      const g = d.lines.find((x) => x.key === r.line);
                      const v = idx >= 0 ? r.fpy[idx] : null;
                      return (
                        <tr key={r.line} onClick={ids.length > 1 ? () => setPick({ idx, line: line ? '' : r.line }) : undefined} className={`border-t border-slate-100 ${ids.length > 1 ? 'cursor-pointer hover:bg-blue-50' : ''}`}>
                          <td className="py-1 font-bold">{lineLbl(r.line)}</td>
                          <td className="py-1 text-right font-mono">{nf(r.qty)}</td>
                          <td className={`py-1 text-right font-mono font-bold ${g?.total ? 'text-red-700' : 'text-slate-400'}`}>{nf(g?.total || 0)}</td>
                          <td className={`py-1 text-right font-mono font-bold ${v == null ? 'text-slate-400' : v >= stT ? 'text-emerald-700' : 'text-red-700'}`}>{idx >= 0 && r.qty ? ypc(v) : '—'}</td>
                          <td className="py-1 text-right font-mono">{nf(g?.dismantle || 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className={box}><div className={h4}>Hour of the day</div><Cols list={d.hours} label={(h, short) => (short ? p2(h) : hourCol(h))} testid="qd-sd-hours" /></div>
            </div>
            <div className="grid gap-2.5 lg:grid-cols-2">
              {d.days.length > 1 && <div className={box}><div className={h4}>Day by day</div><Cols list={d.days} label={(k, short) => (short ? k.slice(8, 10) : dmy(k))} /></div>}
              <div className={box}>
                <div className={h4}>Category · station</div>
                <div className="flex flex-wrap gap-1">
                  {d.cats.map((x) => <span key={`c${x.key}`} className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-fs-12"><b>{x.key}</b> {nf(x.total)}</span>)}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {d.stations.map((x) => <span key={`s${x.key}`} className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-fs-12 text-blue-900">{x.key} <b>{nf(x.total)}</b></span>)}
                </div>
              </div>
            </div>
            <div className={box}>
              <EntriesTable rows={d.rows} lineLbl={lineLbl} testid="qd-sd-rows" />
            </div>
          </>
        )}
      </div>
    </MesDrawer>
  );
}

function worstText(w, name) {
  return w ? `Highest: ${name(w.line || w.name)} ${w.pct.toFixed(2)}%` : '';
}
