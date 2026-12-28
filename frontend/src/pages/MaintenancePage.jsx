import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, LayoutDashboard, CalendarCheck2, Package, Settings2, Siren, FileSpreadsheet, ArrowRight, ListPlus, ClipboardList, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import useKpiSetup, { putKpiSetup } from '../hooks/useKpiSetup';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PeriodBar } from '../components/PeriodBar';
import { PageLoader } from '../components/Loader';
import { dmy, groupNameOf, useOleLines } from '../components/OleParts';
import DateInput from '../components/DateInput';
import MaintLineIdle from '../components/MaintLineIdle';
import useMnt from '../components/useMnt';
import MntCapa, { useCapaRows } from '../components/MntCapa';
import MntDashboard from '../components/MntDashboard';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { MNT_ORDER } from '../utils/uiSettings';
import { kpiSetupOf } from '../utils/kpiCatalog';
import { bdDays, bdPareto, lowSpares, mtLines, mtMachines, pmAddAll } from '../utils/mnt';
import { maintIdleRows } from '../utils/factorDash';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { MasterTab } from './KpiSetupPage';
import MntSapPage from './MntSapPage';
import MaintenanceSysPage, { pmStatus, spareStock } from './MaintenanceSysPage';

/**
 * Maintenance (28-12-2026, plant: "maintenance ke liye ek main aur sub banao, jo KPI hai woh puri ho — breakdown percentage aur reason to
 * mil hi jayega; main maintenance ko sirf uska hi access dunga"): the menu folder Maintenance, one component for its pages —
 *   maint   Dashboard            components/MntDashboard: health strip, downtime, reasons, PM calendar, to do, lines
 *   mntbd   Breakdown % & reasons  day × line, Pareto of the reasons, every breakdown of the lines: solved / not solved
 *   mntrep  Tickets · MTBF · MTTR   per line and machine; raise → attend → running again
 *   mntpm   Preventive maintenance  mntsp Spare parts   mntms Machines, PM plan, critical spares
 * Breakdown minutes and reasons come from the Loss entry of the lines (department Maintenance); a line-day with tickets takes the tickets.
 */
const NAVY = '#1F3864';
const TAB = { maint: ['Dashboard', LayoutDashboard], mntent: ['Entry', ClipboardList], mntbd: ['Breakdown % & reasons', Siren], mntrep: ['Tickets · MTBF · MTTR', Wrench], mntpm: ['Preventive maintenance', CalendarCheck2], mntsp: ['Spare parts', Package], mntms: ['Machines & lists', Settings2] };
const open = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
const nf = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`);
const box = 'min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'whitespace-nowrap px-2.5 py-2 text-fs-12 font-bold';
const thS = { background: NAVY, color: '#fff', position: 'sticky', top: 0 };
const td = 'border-b border-slate-100 px-2.5 py-1.5 text-fs-13';
const num = `${td} text-right font-mono tabular-nums`;
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold';
const bad = (v, t) => (v == null ? '#475569' : v > t ? '#B91C1C' : '#15803D');

function Tabs({ page }) {
  return (
    <div className="lp-bdtabs grid gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" style={{ gridTemplateColumns: `repeat(${MNT_ORDER.length}, minmax(0, 1fr))` }} role="tablist" aria-label="Maintenance pages">
      {MNT_ORDER.map((id) => { const [label, Icon] = TAB[id], on = page === id; return (
        <button key={id} type="button" role="tab" aria-selected={on} onClick={() => !on && open(id)} data-testid={`mnt-tab-${id}`} className="flex h-12 items-center justify-center gap-1.5 rounded-lg px-1.5 text-fs-13 font-extrabold"
          style={on ? { background: 'linear-gradient(120deg,#0B2545,#1F4E8C)', color: '#fff' } : { background: '#F1F5FA', color: NAVY, border: '1px solid #DCE3EC' }}><Icon size={17} aria-hidden style={{ flexShrink: 0 }} /><span style={{ lineHeight: 1.1 }}>{label}</span></button>); })}
    </div>);
}
function Table({ heads, children, max = null, label, testid, min = 0 }) {
  return (
    <div className="mt-2 overflow-auto" style={max ? { maxHeight: max } : undefined}>
      <table className="w-full border-collapse" aria-label={label} data-testid={testid} style={min ? { minWidth: min } : undefined}>
        <thead><tr>{heads.map(([h, r]) => <th key={h} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={thS}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>);
}
function Title({ children, sub, right = null }) { return <div className="flex flex-wrap items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>{children}</b>{sub && <span className="text-fs-12 text-slate-500">{sub}</span>}{right && <span className="ml-auto">{right}</span>}</div>; }
const Empty = ({ n, children }) => <tr><td colSpan={n} className={`${td} text-slate-500`}>{children}</td></tr>;

function LineTable({ rows, target, sel, setSel }) {
  return (
    <Table label="Maintenance figures of the lines" testid="mnt-lines" heads={[['Line'], ['Breakdowns', 1], ['Minutes', 1], ['Breakdown %', 1], ['MTBF (h)', 1], ['MTTR (min)', 1]]}>
      {rows.map((r) => <tr key={r.line} style={sel === r.line ? { background: '#EFF6FF' } : undefined}>
        <td className={`${td} font-bold`}><button type="button" className="hover:underline" onClick={() => setSel(sel === r.line ? 'all' : r.line)}>Line {r.line}</button></td><td className={num}>{r.n}</td><td className={num}>{nf(r.min)}</td>
        <td className={`${num} font-bold`} style={{ color: bad(r.pct, target) }}>{pc(r.pct, 2)}</td><td className={num}>{nf(r.mtbf, 1)}</td><td className={num}>{nf(r.mttr, 1)}</td></tr>)}
    </Table>);
}
function ReasonTable({ rows, max = null }) {
  return (
    <Table label="Breakdown reasons" testid="mnt-reasons" max={max} heads={[['Reason'], ['Lines'], ['Times', 1], ['Minutes', 1], ['Share', 1], ['Running share', 1], ['Last on']]}>
      {rows.map((r) => <tr key={r.name}><td className={`${td} font-semibold`}>{r.name}<span aria-hidden className="mt-1 block h-1.5 rounded" style={{ width: `${Math.max(2, r.share)}%`, background: '#C2410C' }} /></td><td className={td}>{r.lines.join(', ')}</td><td className={num}>{r.n}</td><td className={`${num} font-bold`}>{nf(r.min)}</td><td className={num}>{pc(r.share)}</td><td className={num}>{pc(r.cum)}</td><td className={`${td} whitespace-nowrap`}>{dmy(r.last)}</td></tr>)}
      {!rows.length && <Empty n={7}>No breakdown in this period — the lines wrote no loss to Maintenance and there is no ticket.</Empty>}
    </Table>);
}

function Breakdown({ M, target, capas }) {
  const me = useAuth(); const canFill = me?.role === 'admin' || (M.K.can?.fill || []).includes('breakdown');
  const list = M.V.bdreasons?.list || [];
  const days = useMemo(() => [...bdDays(M.R, list, M.IDS)].reverse(), [M.R, list, M.IDS]); const par = useMemo(() => bdPareto(list), [list]);
  const tot = days.reduce((a, d) => ({ min: a.min + d.min, avail: a.avail + d.avail, n: a.n + d.n }), { min: 0, avail: 0, n: 0 });
  const excel = () => {
    const H = (a) => a.map((h) => ({ v: h, s: 'head' })); const text = `${dmy(M.range.start)} to ${dmy(M.range.end)} · ${M.sel === 'all' ? groupNameOf(M.ALL) : `Line ${M.sel}`}`; const r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100);
    const top = (t) => [[{ v: t, s: 'title' }], [{ v: text, s: 'text' }], []];
    downloadXlsx(buildXlsx([
      { name: 'Breakdown %', freezeRow: 4, headerRow: 4, cols: [12, ...M.IDS.map(() => 12), 12, 14, 14, 12].map((width) => ({ width })), rows: [...top('Breakdown % day by day'), H(['Date', ...M.IDS.map((l) => `Line ${l} min`), 'Total min', 'Available min', 'Breakdown %', 'Breakdowns']),
        ...days.map((d) => [{ v: dmy(d.date), s: 'center' }, ...M.IDS.map((l) => ({ v: d.lines[l]?.min ?? '', s: 'int' })), { v: d.min, s: 'int' }, { v: Math.round(d.avail), s: 'int' }, { v: r2(d.pct), s: 'dec2' }, { v: d.n, s: 'int' }]),
        [{ v: 'Total', s: 'textBold' }, ...M.IDS.map((l) => ({ v: days.reduce((a, d) => a + (d.lines[l]?.min || 0), 0), s: 'int' })), { v: tot.min, s: 'int' }, { v: Math.round(tot.avail), s: 'int' }, { v: r2(tot.avail ? (tot.min / tot.avail) * 100 : null), s: 'dec2' }, { v: tot.n, s: 'int' }]] },
      { name: 'Reasons', freezeRow: 4, headerRow: 4, cols: [44, 12, 9, 10, 10, 14, 13].map((width) => ({ width })), rows: [...top('Breakdown reasons'), H(['Reason', 'Lines', 'Times', 'Minutes', 'Share %', 'Running share %', 'Last on']), ...par.map((r) => [{ v: r.name, s: 'textBold' }, { v: r.lines.join(', '), s: 'center' }, { v: r.n, s: 'int' }, { v: r.min, s: 'int' }, { v: r2(r.share), s: 'dec2' }, { v: r2(r.cum), s: 'dec2' }, { v: dmy(r.last), s: 'center' }])] },
      { name: 'Every breakdown', freezeRow: 4, headerRow: 4, cols: [12, 8, 14, 44, 28, 10, 12].map((width) => ({ width })), rows: [...top('Every breakdown'), H(['Date', 'Line', 'Time', 'Reason', 'Machine / model', 'Minutes', 'From']), ...[...list].sort((a, b) => b.date.localeCompare(a.date)).map((r) => [{ v: dmy(r.date), s: 'center' }, { v: `Line ${r.line}`, s: 'center' }, { v: r.start ? `${r.start}–${r.end || ''}` : r.hour != null ? `${r.hour}:00–${r.hour + 1}:00` : '', s: 'center' }, { v: r.reason, s: 'textBold' }, { v: r.machine || r.model || '', s: 'text' }, { v: r.down, s: 'int' }, { v: r.src, s: 'center' }])] },
    ]), `Breakdown_${dmy(M.range.start)}_${dmy(M.range.end)}.xlsx`);
  };
  return (<>
    <section className={box}>
      <Title sub="minutes the lines stood for Maintenance ÷ the minutes the line was available (lunch and tea out)" right={<button type="button" className={btn} style={{ color: '#166534' }} onClick={excel} data-lp-xl="keep" data-testid="mnt-xl"><FileSpreadsheet size={15} aria-hidden /> Excel</button>}>Breakdown % — target {target}%</Title>
      <Table label="Breakdown % day by day" testid="mnt-days" max={360} heads={[['Date'], ...M.IDS.map((l) => [`Line ${l} (min)`, 1]), ['Total min', 1], ['Available min', 1], ['Breakdown %', 1]]}>
        {days.map((d) => <tr key={d.date} style={d.min > 0 ? { background: '#FEF2F2' } : undefined}><td className={`${td} whitespace-nowrap font-semibold`}>{dmy(d.date)}</td>{M.IDS.map((l) => <td key={l} className={num} title={d.lines[l] ? pc(d.lines[l].pct, 2) : ''}>{d.lines[l] ? nf(d.lines[l].min) : '—'}</td>)}<td className={`${num} font-bold`}>{nf(d.min)}</td><td className={num}>{nf(d.avail)}</td><td className={`${num} font-bold`} style={{ color: bad(d.pct, target) }}>{pc(d.pct, 2)}</td></tr>)}
        {!days.length && <Empty n={M.IDS.length + 4}>No production day in this period.</Empty>}
        {days.length > 0 && <tr style={{ background: '#E2E8F0' }}><td className={`${td} font-bold`}>Total</td>{M.IDS.map((l) => <td key={l} className={`${num} font-bold`}>{nf(days.reduce((a, d) => a + (d.lines[l]?.min || 0), 0))}</td>)}<td className={`${num} font-bold`}>{nf(tot.min)}</td><td className={`${num} font-bold`}>{nf(tot.avail)}</td><td className={`${num} font-bold`} style={{ color: bad(tot.avail ? (tot.min / tot.avail) * 100 : null, target) }}>{pc(tot.avail ? (tot.min / tot.avail) * 100 : null, 2)}</td></tr>}
      </Table>
    </section>
    <section className={box}><Title sub="the biggest first · running share: how much the reasons down to this one make together">Reasons</Title><ReasonTable rows={par} max={360} /></section>
    <MntCapa rows={capas} canFill={canFill} reload={() => M.D.reloadEnt()} />
    <MaintLineIdle period={M.range} pickLine={M.sel} />
  </>);
}

function Repair({ M, target }) {
  const list = M.V.bdreasons?.list || []; const lines = useMemo(() => mtLines(M.VL, M.ALL), [M.VL, M.ALL.join()]); const mc = useMemo(() => mtMachines(list), [list]); // eslint-disable-line react-hooks/exhaustive-deps
  return (<>
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
      <section className={box}><Title sub="MTBF = running hours ÷ breakdowns · MTTR = repair minutes ÷ breakdowns">Lines</Title><LineTable rows={lines} target={target} sel={M.sel} setSel={M.setSel} /></section>
      <section className={box}><Title sub="from the tickets — the Loss entry names no machine">Machines</Title>
        <Table label="Machines" testid="mnt-machines" heads={[['Machine'], ['Line'], ['Breakdowns', 1], ['Down min', 1], ['MTTR (min)', 1]]}>
          {mc.map((r) => <tr key={r.machine}><td className={`${td} font-semibold`}>{r.machine}</td><td className={td}>{r.line}</td><td className={num}>{r.n}</td><td className={`${num} font-bold`}>{nf(r.min)}</td><td className={num}>{nf(r.mttr, 1)}</td></tr>)}
          {!mc.length && <Empty n={5}>No ticket in this period. Raise a ticket below: it keeps the machine, the attend time and the repair time.</Empty>}
        </Table></section>
    </div>
    <MaintenanceSysPage key="bd" tab="bd" />
  </>);
}

/** one PM task for all machines (or one line / type) in one go */
function PmQuick({ setup }) {
  const machines = setup.masters?.machines || [], plan = setup.masters?.pmplan || [];
  const [line, setLine] = useState(''); const [type, setType] = useState(''); const [task, setTask] = useState('Cleaning & inspection'); const [f, setF] = useState(''); const [from, setFrom] = useState(serverToday()); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const pick = machines.filter((m) => (!line || String(m.line) === line) && (!type || m.type === type)); const next = pmAddAll(plan, pick, { task, freqDays: f, from });
  const uniq = (k) => [...new Set(machines.map((m) => m[k]).filter(Boolean).map(String))].sort(); const inp = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
  const save = async () => { setBusy(true); setMsg(''); try { const j = await api.saveKpiMaster('pmplan', next.rows); putKpiSetup(j.setup); setMsg(`Added ${next.added} PM tasks.`); } catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); } };
  if (!machines.length) return null;
  return (
    <section className={box} data-testid="mnt-pmquick"><Title sub="adds the task to every machine picked; a machine that has the task already stays as it is">PM plan for many machines at once</Title>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-fs-12 font-bold text-slate-600">
        <label className="flex flex-col gap-0.5">Line<select className={inp} value={line} onChange={(e) => setLine(e.target.value)}><option value="">All lines</option>{uniq('line').map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
        <label className="flex flex-col gap-0.5">Type<select className={inp} value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{uniq('type').map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="flex flex-col gap-0.5">PM task<input className={inp} value={task} maxLength={60} onChange={(e) => setTask(e.target.value)} style={{ width: 220 }} /></label>
        <label className="flex flex-col gap-0.5">Every (days)<input type="number" min="1" max="3650" className={inp} value={f} onChange={(e) => setF(e.target.value)} placeholder="e.g. 30" style={{ width: 90 }} /></label>
        <label className="flex flex-col gap-0.5">First due<DateInput value={from} onChange={setFrom} label="First due" /></label>
        <button type="button" disabled={busy || !next.added || !from} onClick={save} data-testid="mnt-pmquick-save" className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white disabled:opacity-40" style={{ background: NAVY }}><ListPlus size={15} aria-hidden /> Add for {Number(f) > 0 ? next.added : pick.length} machines</button>
        {msg && <span role="status" className={`text-fs-13 ${/^Not/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>}
      </div></section>);
}
function Lists() {
  const me = useAuth(); const K = useKpiSetup(); const lines = useOleLines(); const [models, setModels] = useState([]);
  useEffect(() => { api.modelMaster().then((j) => setModels([...new Set((j?.rows || []).map((r) => r.model).filter(Boolean))].sort())).catch(() => {}); }, []);
  if (!K.setup) return <PageLoader label="Reading the lists…" />;
  if (!(me?.role === 'admin' || K.can?.mntMasters)) return <p className={`${box} text-fs-14 text-slate-600`}>This login may not change the lists. The admin allows it in Users &amp; logins (page “Maintenance” + fill entries).</p>;
  return (<><PmQuick setup={K.setup} /><MasterTab setup={K.setup} schema={K.schema} lines={lines} models={models} only={['machines', 'pmplan', 'pmchecks', 'spareparts']} /></>);
}

function Figures({ page, rec }) {
  const M = useMnt(); const [ans, setAns] = useState(null); const capas = useCapaRows({ R: M.R, entries: M.D.ent.entries, rca: M.D.ent.rca, tickets: M.recs.breakdown, today: M.today, ids: M.IDS, start: M.range.start, end: M.range.end, ans });
  const read = useCallback(() => { api.mntLine().then((j) => setAns(j?.items || {})).catch(() => setAns({})); }, []);
  useEffect(() => { if (page !== 'maint' && page !== 'mntbd') return undefined; read(); const t = setInterval(read, 60_000); return () => clearInterval(t); }, [page, read]);
  const target = Number(kpiSetupOf(M.setup, 'bdpct').target ?? 2);
  const unsolved = useMemo(() => (M.R && ans ? maintIdleRows(M.R, M.IDS).filter((x) => !ans[x.key]).length : 0), [M.R, M.IDS, ans]);
  const text = M.range.start === M.range.end ? dmy(M.range.start) : `${dmy(M.range.start)} – ${dmy(M.range.end)}`;
  return (<>
    <HeaderBar label="Maintenance filters">
      <div className={segGroup} role="group" aria-label="Lines">
        {M.ALL.length > 1 && <button type="button" aria-pressed={M.sel === 'all'} onClick={() => M.setSel('all')} className={segBtn(M.sel === 'all', 'navy')}>{groupNameOf(M.ALL)}</button>}
        {M.ALL.map((l) => <button key={l} type="button" aria-pressed={M.sel === l} onClick={() => M.setSel(l)} className={segBtn(M.sel === l, 'navy')}>Line {l}</button>)}
      </div>
      <PeriodBar header today={M.today} range={M.range} setRange={M.setRange} text={text} busy={M.D.loading && !!M.R} />
    </HeaderBar>
    {!M.V ? <PageLoader label="Reading the maintenance figures…" /> : page === 'maint' ? <MntDashboard M={M} capas={capas} rec={rec} unsolved={unsolved} target={target} mttrTarget={Number(kpiSetupOf(M.setup, 'mttr').target ?? 30)} /> : page === 'mntbd' ? <Breakdown M={M} target={target} capas={capas} />
      : page === 'mntrep' ? <Repair M={M} target={target} /> : <MaintenanceSysPage key={page} tab={page === 'mntpm' ? 'pm' : 'sp'} ids={M.sel === 'all' ? null : M.IDS} />}
  </>);
}

/** spares at the minimum and PM due today or late, on the pages under the dashboard */
function Alerts({ rec, setup, today, page }) {
  const ms = setup?.masters || {}; const low = useMemo(() => (rec ? lowSpares(ms.spareparts, spareStock(rec.spares || [])) : []), [rec, ms]); const pm = useMemo(() => (rec ? pmStatus(ms.pmplan || [], rec.pm || [], today).filter((p) => p.due) : []), [rec, ms, today]);
  const late = pm.filter((p) => p.late > 0); if (!low.length && !pm.length) return null; const nm = (c) => (ms.machines || []).find((m) => m.code === c)?.name || c;
  const Row = ({ id, tone, head, items, more }) => <button type="button" onClick={() => open(id)} disabled={page === id} data-testid={`mnt-alert-${id}`} className="flex min-w-0 flex-1 items-start gap-2 rounded-xl border-2 px-3 py-2 text-left" style={{ borderColor: tone[0], background: tone[1], color: tone[2], minWidth: 300 }}><AlertTriangle size={18} aria-hidden style={{ flexShrink: 0, marginTop: 1 }} /><span className="min-w-0"><b className="text-fs-14">{head}</b><span className="block text-fs-13">{items.join(' · ')}{more > 0 ? ` · +${more} more` : ''}</span></span></button>;
  return <div className="flex flex-wrap gap-2" role="alert">
    {low.length > 0 && <Row id="mntsp" tone={['#DC2626', '#FEF2F2', '#991B1B']} head={`${low.length} spare part${low.length > 1 ? 's' : ''} at or below the minimum — order now`} items={low.slice(0, 4).map((s) => `${s.name}: ${s.stock} left (min ${s.min}${s.uom ? ` ${s.uom}` : ''})`)} more={low.length - 4} />}
    {pm.length > 0 && <Row id="mntpm" tone={late.length ? ['#DC2626', '#FEF2F2', '#991B1B'] : ['#F59E0B', '#FFFBEB', '#92400E']} head={`${pm.length} PM to do${late.length ? ` — ${late.length} late` : ' today'}`} items={pm.slice(0, 3).map((p) => `${nm(p.machine)}: ${p.task}${p.late ? ` (${p.late} d late)` : ''}`)} more={pm.length - 3} />}
  </div>;
}
export default function MaintenancePage({ page = 'maint' }) {
  const today = serverToday(); const K = useKpiSetup(); const [rec, setRec] = useState(null);
  useEffect(() => { let on = true; const f = () => api.kpiRecs(['bdopen', 'pm', 'spares'], addDays(today, -400), today).then((j) => on && setRec(j?.rows || {})).catch(() => on && setRec((r) => r || {})); f(); const t = setInterval(f, 60_000); window.addEventListener('ems:mnt', f); return () => { on = false; clearInterval(t); window.removeEventListener('ems:mnt', f); }; }, [today]);
  return <div className="flex flex-col gap-3" role="region" aria-label="Maintenance" data-testid={`mnt-${page}`}><Tabs page={page} />{page !== 'maint' && <Alerts rec={rec} setup={K.setup} today={today} page={page} />}{page === 'mntent' ? <MntSapPage part="mnt" /> : page === 'mntms' ? <Lists /> : <Figures page={page} rec={rec} />}</div>;
}
