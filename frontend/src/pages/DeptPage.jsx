import React, { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, ClipboardList, Clock3, FileSpreadsheet, Repeat, ShieldAlert, Building2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../components/AuthGate';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PeriodBar } from '../components/PeriodBar';
import { PageLoader } from '../components/Loader';
import { dmy, groupNameOf, normReasons } from '../components/OleParts';
import useMnt from '../components/useMnt';
import MntCapa, { CapaOpen, wroteOf } from '../components/MntCapa';
import { Trend, Bars, Health } from '../components/MntDashboard';
import DeptManage from '../components/DeptManage';
import DeptMaster from '../components/DeptMaster';
import { reasonList, taskDue, useDeptMaster } from '../utils/deptMaster';
import { LINE_COLOR } from '../theme';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { dFull, dName, deptCapas, deptEvents, deptTable, deptTabs, deptView, deptLoss, deptMc, deptQual, deptMenu, DEPT_SUBS, MASTER, setDept, setDeptTabs, setDeptMine, useDept } from '../utils/deptDash';

/**
 * Department dashboard (29-12-2026, plant: "maintenance ki tarah aur department ka bhi bana do, jo nahi hai unke liye"): All departments side by
 * side, and one page a department — health strip, minutes lost day by day, to do now, reasons, hours, lines, rejection / rework, CAPA. All of it
 * from what the lines write (utils/deptDash). A login with a department of its own sees only that one.
 */
const NAVY = '#1F3864', RED = '#B91C1C', AMBER = '#B45309', GREEN = '#15803D';
const nf = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d })), pc = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`);
const card = 'min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm', th = 'whitespace-nowrap px-2.5 py-2 text-fs-12 font-bold', thS = { background: NAVY, color: '#fff' }, td = 'border-b border-slate-100 px-2.5 py-2 text-fs-14', num = `${td} text-right font-mono`;
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold';
const hh = (h) => `${String(h).padStart(2, '0')}–${String(h + 1).padStart(2, '0')}`; const dm = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const Head = ({ children, sub, right }) => <div className="mb-2 flex items-baseline gap-2"><b className="whitespace-nowrap text-fs-15" style={{ color: NAVY }}>{children}</b>{sub && <span className="min-w-0 truncate text-fs-12 text-slate-500">{sub}</span>}{right && <span className="ml-auto">{right}</span>}</div>;
const red = (v, c = RED) => (v ? { color: c, fontWeight: 800 } : { color: '#64748B' });
const go = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));

function All({ table, total, mc }) {
  return (<>
    <section className={card}><Head sub="minutes the lines lost because of each department · click one to open it" right={mc > 0 && <span className="text-fs-13 text-slate-600" data-testid="dept-mc">Total {nf(total)} min = idle time {nf(total - mc)} + model change {nf(mc)} (OLE counts it in Performance)</span>}>All departments</Head>
      <div className="overflow-x-auto"><table className="w-full border-collapse" style={{ minWidth: 980 }} data-testid="dept-all"><thead><tr>{[['Department'], ['Lost min', 1], ['Share', 1], ['Times', 1], ['Biggest reason'], ['Rejection', 1], ['Rework', 1], ['CAPA not filled', 1], ['Action late', 1], ['Action open', 1], ['Closed', 1]].map(([h, r]) => <th key={h} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={thS}>{h}</th>)}</tr></thead><tbody>
        {table.map((o) => <tr key={o.dept} className="cursor-pointer hover:bg-sky-50" onClick={() => setDept(o.dept)} data-testid="dept-row"><td className={`${td} font-bold`} style={{ color: NAVY }}><button type="button" className="hover:underline">{dFull(o.dept)}</button><span aria-hidden className="mt-1 block h-1.5 rounded" style={{ width: `${Math.max(o.min ? 3 : 0, (o.min / Math.max(1, table[0].min)) * 100)}%`, background: '#1F4E8C' }} /></td>
          <td className={`${num} font-bold`}>{nf(o.min)}</td><td className={num}>{pc(o.share, 1)}</td><td className={num}>{o.n}</td><td className={td}>{o.top || '—'}</td><td className={num}>{nf(o.rej)}</td><td className={num}>{nf(o.rw)}</td><td className={num} style={red(o.pending)}>{o.pending}</td><td className={num} style={red(o.overdue)}>{o.overdue}</td><td className={num} style={red(o.open, AMBER)}>{o.open}</td><td className={num} style={{ color: GREEN }}>{o.closed}</td></tr>)}
        <tr style={{ background: '#E2E8F0' }}><td className={`${td} font-bold`}>Total</td>{['min', null, 'n', '', 'rej', 'rw', 'pending', 'overdue', 'open', 'closed'].map((k, i) => <td key={i} className={`${num} font-bold`}>{k === null ? (total ? '100%' : '—') : k ? nf(table.reduce((a, o) => a + o[k], 0)) : ''}</td>)}</tr>
      </tbody></table></div>
    </section>
  </>);
}

const Tbl = ({ heads, children, min = 700, testid, h }) => <div className="overflow-auto" style={h ? { maxHeight: h } : undefined}><table className="w-full border-collapse" style={{ minWidth: min }} data-testid={testid}><thead><tr>{heads.map(([x, r], i) => <th key={i} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={{ ...thS, position: 'sticky', top: 0 }}>{x}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
const None = ({ n, children }) => <tr><td colSpan={n} className={`${td} text-slate-500`}>{children}</td></tr>;
/** rejection and rework pieces, day by day */
function QTrend({ days, onDay }) {
  const max = Math.max(1, ...days.map((d) => d.rej + d.rw)); return (
    <div><div className="mb-1 flex gap-3 text-fs-12 font-semibold text-slate-600">{[['#B45309', 'Rework'], ['#B91C1C', 'Rejection']].map(([c, l]) => <span key={l} className="inline-flex items-center gap-1.5"><i aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{l}</span>)}</div>
      <div className="flex items-end gap-[3px]" style={{ height: 180, borderBottom: '1px solid #94A3B8' }}>{days.map((d) => { const q = d.rej + d.rw; return <button key={d.date} type="button" onClick={() => onDay(d.date)} title={`${dm(d.date)}: rework ${nf(d.rw)}, rejection ${nf(d.rej)}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">{q > 0 && <span className="font-mono text-fs-11 font-bold text-slate-700">{nf(q)}</span>}{[['rej', '#B91C1C'], ['rw', '#B45309']].map(([k, c]) => (d[k] > 0 ? <span key={k} aria-hidden style={{ width: '72%', maxWidth: 26, height: `${(d[k] / max) * 86}%`, minHeight: 2, background: c }} /> : null))}</button>; })}</div>
      <div className="flex gap-[3px]">{days.map((d) => <span key={d.date} className="min-w-0 flex-1 text-center font-mono text-fs-11 text-slate-600">{d.date.slice(8)}</span>)}</div></div>);
}

function One({ M, dept, V, capas, reload, sub, m, can, admin, names, onReasons }) {
  const due = taskDue(m, M.today), prod = V.days.filter((d) => d.avail > 0).length, perDay = prod ? V.min / prod : null, over = m.target != null && perDay != null && perDay > m.target;
  const [cap, setCap] = useState(null); const [day, setDay] = useState(''); const [kind, setKind] = useState(''); const [q, setQ] = useState(''); const X = useMemo(() => ({ ...deptLoss(V.E), q: deptQual(V.E, V.days.map((d) => d.date)) }), [V]); const toRows = (d, k = '') => { setDay(d); setKind(k); setDept(dept, 'rows'); }; const xl = <button type="button" className={btn} style={{ color: '#166534' }} onClick={() => excel()} data-lp-xl="keep" data-testid="dept-xl"><FileSpreadsheet size={15} /> Excel</button>; const need = capas.filter((c) => c.st === 'overdue' || c.st === 'pending').sort((a, b) => (a.st === 'overdue' ? 0 : 1) - (b.st === 'overdue' ? 0 : 1) || b.value - a.value);
  const n = (st) => capas.filter((c) => c.st === st).length; const text = `${dmy(M.range.start)} to ${dmy(M.range.end)} · ${M.sel === 'all' ? groupNameOf(M.ALL) : `Line ${M.sel}`}`;
  const ql = q.trim().toLowerCase(); const rows = V.E.filter((e) => (!day || e.date === day) && (!kind || e.kind === kind) && (!ql || `${e.reason} ${e.model} ${e.note}`.toLowerCase().includes(ql))).sort((a, b) => b.date.localeCompare(a.date) || b.hour - a.hour || a.line.localeCompare(b.line)); const KIND = { loss: 'Loss', reject: 'Rejection', rework: 'Rework' };
  const excel = () => { const H = (a) => a.map((v) => ({ v, s: 'head' })), t = (v) => ({ v: v || '', s: 'text' }), top = (x) => [[{ v: `${dFull(dept)} — ${x}`, s: 'title' }], [t(text)], []], r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100); const sh = (name, title, cols, heads, body) => ({ name, freezeRow: 4, headerRow: 4, cols: cols.map((width) => ({ width })), rows: [...top(title), H(heads), ...body] });
    downloadXlsx(buildXlsx([
      sh('Day by day', 'minutes lost day by day', [12, ...M.IDS.map(() => 12), 12, 14, 12], ['Date', ...M.IDS.map((l) => `Line ${l} min`), 'Total min', 'Available min', '%'], V.days.map((d) => [t(dmy(d.date)), ...M.IDS.map((l) => ({ v: d.lines[l]?.min ?? '', s: 'int' })), { v: d.min, s: 'int' }, { v: Math.round(d.avail), s: 'int' }, { v: r2(d.pct), s: 'dec2' }])),
      sh('Reasons', 'reasons', [44, 12, 9, 10, 10, 13], ['Reason', 'Lines', 'Times', 'Minutes', 'Share %', 'Last on'], V.why.map((r) => [{ v: r.name, s: 'textBold' }, t(r.lines.join(', ')), { v: r.n, s: 'int' }, { v: r.min, s: 'int' }, { v: r2(r.share), s: 'dec2' }, t(dmy(r.last))])),
      sh('Rejection and rework', 'rejection and rework', [44, 12, 12, 12], ['Defect', 'Lines', 'Rejection', 'Rework'], V.defects.map((r) => [{ v: r.name, s: 'textBold' }, t(r.lines.join(', ')), { v: r.rej, s: 'int' }, { v: r.rw, s: 'int' }])),
      sh('Every entry', 'every entry', [12, 8, 9, 11, 44, 26, 10, 40], ['Date', 'Line', 'Hour', 'Type', 'Reason', 'Model', 'Min / qty', 'Written by the line'], V.E.map((e) => [t(dmy(e.date)), t(e.line), t(hh(e.hour)), t(KIND[e.kind]), { v: e.reason, s: 'textBold' }, t(e.model), { v: e.v, s: 'int' }, t(e.note)])),
    ]), `${dFull(dept).replace(/[^\w ]/g, ' ')} dashboard.xlsx`); };
  return (<>
    {sub === 'dash' && <>
    <section className="grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))' }} aria-label={`${dFull(dept)} health`} data-testid="dept-cards">
      <Health testid="dd-min" icon={Clock3} name="Lines stood" value={nf(V.min)} unit="min" note={m.target != null && perDay != null ? `${nf(perDay, 1)} min a day · target ${nf(m.target, 1)}` : `${V.n} time${V.n === 1 ? '' : 's'} because of ${dFull(dept)}`} state={m.target != null ? (over ? 'bad' : 'good') : V.min ? 'bad' : 'good'} to={() => setDept(dept, 'loss')} />
      <Health testid="dd-pct" icon={Activity} name="Of the running time" value={pc(V.pct)} note={`of ${nf(V.avail / 60)} available hours`} state="" to={() => setDept(dept, 'loss')} />
      <Health testid="dd-rej" icon={ShieldAlert} name="Rejection" value={nf(V.rej)} unit="pcs" note="written on this department" state={V.rej ? 'warn' : 'good'} to={() => setDept(dept, 'qual')} />
      <Health testid="dd-rw" icon={Repeat} name="Rework" value={nf(V.rw)} unit="pcs" note="written on this department" state={V.rw ? 'warn' : 'good'} to={() => setDept(dept, 'qual')} />
      <Health testid="dd-pend" icon={ClipboardList} name="CAPA not filled" value={nf(n('pending'))} note={`of ${capas.length} losses`} state={!capas.length ? '' : n('pending') ? 'bad' : 'good'} to={() => setDept(dept, 'capa')} />
      <Health testid="dd-late" icon={AlertTriangle} name="Action late" value={nf(n('overdue'))} note={`${n('open')} open · ${n('closed')} closed`} state={n('overdue') ? 'bad' : 'good'} to={() => setDept(dept, 'capa')} />
    </section>
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))' }}>
      <section className={card}><Head sub={`minutes the lines stood because of ${dFull(dept)}`}>Day by day</Head>{V.days.length ? <Trend days={V.days} ids={M.IDS} none="no loss" onDay={(d) => toRows(d, 'loss')} /> : <p className="py-3 text-fs-13 text-slate-500">No production day in this period.</p>}</section>
      <section className={`${card} flex flex-col`}><Head sub={need.length ? `${need.length} open, the late ones and the biggest first` : ''}>To do now</Head>
        {due.length > 0 && <button type="button" onClick={() => setDept(dept, 'manage')} className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-fs-14 font-bold" style={{ background: '#FEF2F2', color: RED }} data-testid="dept-taskdue"><ClipboardList size={16} aria-hidden /> {due.length} task{due.length > 1 ? 's' : ''} due: {due.slice(0, 2).map((t) => t.title).join(', ')}{due.length > 2 ? '…' : ''}</button>}
        {!need.length && !due.length ? <p className="flex items-center gap-2 py-6 text-fs-15 font-bold" style={{ color: GREEN }}><CheckCircle2 size={20} aria-hidden /> Nothing waiting.</p> : <div className="overflow-auto" style={{ maxHeight: 238 }} data-testid="dept-todo">{need.slice(0, 80).map((c) => { const late = c.st === 'overdue', col = late ? RED : AMBER; return (
          <button key={c.key} type="button" onClick={() => setCap(c)} className="flex w-full items-center gap-2.5 border-b border-slate-100 py-1.5 text-left hover:bg-sky-50"><span className="shrink-0 rounded px-1.5 py-0.5 text-center text-fs-12 font-extrabold" style={{ background: `${col}18`, color: col, width: 84 }}>{late ? 'Action late' : 'CAPA'}</span><span className="min-w-0 flex-1"><b className="lp-nopill block truncate text-fs-14 text-slate-800">{c.reason}</b><span className="block text-fs-12 text-slate-500">Line {c.line} · {dm(c.date)}{late && c.rec?.owner ? ` · ${c.rec.owner}` : ''}</span></span><b className="whitespace-nowrap font-mono text-fs-14">{nf(c.value)} min</b></button>); })}</div>}
      </section>
    </div>
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))' }}>
      <section className={card}><Head sub="by minutes">Why the lines stood</Head><Bars empty="No loss in this period." rows={V.why.slice(0, 7).map((r) => ({ name: r.name, v: r.min, t: `${nf(r.min)} min`, sub: `${r.n} time${r.n > 1 ? 's' : ''}`, tip: `Lines ${r.lines.join(', ')} · ${pc(r.share, 0)}` }))} /></section>
      <section className={card}><Head sub="by minutes">In which hour</Head><Bars color="#0891B2" empty="No loss in this period." rows={[...V.hours].sort((a, b) => b.v - a.v).slice(0, 7).map((r) => ({ name: `${hh(r.h)} h`, v: r.v, t: `${nf(r.v)} min`, sub: V.min ? pc((r.v / V.min) * 100, 0) : '' }))} /></section>
      <section className={card}><Head sub="rejection + rework, pieces">Which defects</Head><Bars color="#B45309" empty="No rejection or rework on this department." rows={V.defects.slice(0, 7).map((r) => ({ name: r.name, v: r.qty, t: `${nf(r.qty)} pcs`, sub: r.rej ? `${nf(r.rej)} rejected` : '', tip: `Lines ${r.lines.join(', ')} · ${nf(r.rej)} rejection, ${nf(r.rw)} rework` }))} /></section>
    </div>
    <section className={card}><Head sub="click a line to see only it">Line by line</Head><div className="overflow-x-auto"><table className="w-full border-collapse" style={{ minWidth: 760 }} data-testid="dept-lines"><thead><tr>{[['Line'], ['Times', 1], ['Lost min', 1], ['% of running time', 1], ['Biggest reason'], ['Rejection', 1], ['Rework', 1], ['CAPA not filled', 1], ['Action late', 1]].map(([h, r]) => <th key={h} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={thS}>{h}</th>)}</tr></thead><tbody>
      {V.lines.map((r) => { const c = (st) => capas.filter((x) => x.line === r.line && x.st === st).length; return <tr key={r.line} className="cursor-pointer hover:bg-sky-50" onClick={() => M.setSel(M.sel === r.line ? 'all' : r.line)}><td className={`${td} lp-nopill font-bold`}><i aria-hidden style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, marginRight: 7, background: LINE_COLOR[r.line] || '#475569' }} />Line {r.line}</td><td className={num}>{r.n}</td><td className={`${num} font-bold`}>{nf(r.min)}</td><td className={num}>{pc(r.pct)}</td><td className={td}>{r.top || '—'}</td><td className={num}>{nf(r.rej)}</td><td className={num}>{nf(r.rw)}</td><td className={num} style={red(c('pending'))}>{c('pending')}</td><td className={num} style={red(c('overdue'))}>{c('overdue')}</td></tr>; })}
    </tbody></table></div></section>
    </>}
    {sub === 'loss' && <>
      <section className={card}><Head sub={`${nf(V.min)} min in ${V.n} times · ${pc(V.pct)} of the running time`} right={xl}>Lost minutes, day by day</Head>{V.days.length ? <Trend days={V.days} ids={M.IDS} none="no loss" onDay={(d) => toRows(d, 'loss')} /> : <p className="py-3 text-fs-13 text-slate-500">No production day in this period.</p>}</section>
      <section className={card}><Head sub="minutes on each line">Reasons</Head><Tbl testid="dept-why" min={820} heads={[['Reason'], ...M.IDS.map((l) => [`Line ${l}`, 1]), ['Total min', 1], ['Share', 1], ['Times', 1], ['Last on']]}>
        {X.why.map((r) => <tr key={r.name}><td className={`${td} font-bold`}>{r.name}</td>{M.IDS.map((l) => <td key={l} className={num}>{r.lines[l] ? nf(r.lines[l]) : '—'}</td>)}<td className={`${num} font-bold`}>{nf(r.min)}</td><td className={num}>{pc((r.min / (V.min || 1)) * 100, 1)}</td><td className={num}>{r.n}</td><td className={`${td} whitespace-nowrap`}>{dmy(r.last)}</td></tr>)}
        {!X.why.length && <None n={M.IDS.length + 5}>No line stood because of {dFull(dept)} in this period.</None>}</Tbl></section>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
        <section className={card}><Head sub="by minutes">In which hour</Head><Bars color="#0891B2" empty="No loss in this period." rows={V.hours.map((r) => ({ name: `${hh(r.h)} h`, v: r.v, t: `${nf(r.v)} min`, sub: V.min ? pc((r.v / V.min) * 100, 0) : '' }))} /></section>
        <section className={card}><Head sub="by minutes">On which model</Head><Bars color="#7C3AED" empty="No loss in this period." rows={X.models.slice(0, 12).map((r) => ({ name: r.name, v: r.min, t: `${nf(r.min)} min`, sub: `${r.n} time${r.n > 1 ? 's' : ''}` }))} /></section>
      </div>
    </>}
    {sub === 'qual' && <>
      <section className={card}><Head sub={`rework ${nf(V.rw)} · rejection ${nf(V.rej)} pieces`} right={xl}>Rejection and rework, day by day</Head>{V.rw + V.rej ? <QTrend days={X.q.days} onDay={(d) => toRows(d)} /> : <p className="py-3 text-fs-13 text-slate-500">No rejection or rework on {dFull(dept)} in this period.</p>}</section>
      <section className={card}><Head sub="pieces">Defects</Head><Tbl testid="dept-defects" min={680} h={460} heads={[['Defect'], ['Lines'], ['Rework', 1], ['Rejection', 1], ['Total', 1], ['Share', 1]]}>
        {V.defects.map((r) => <tr key={r.name}><td className={`${td} font-bold`}>{r.name}</td><td className={td}>{r.lines.join(', ')}</td><td className={num}>{nf(r.rw)}</td><td className={num}>{nf(r.rej)}</td><td className={`${num} font-bold`}>{nf(r.qty)}</td><td className={num}>{pc((r.qty / (V.rw + V.rej || 1)) * 100, 1)}</td></tr>)}
        {!V.defects.length && <None n={6}>Nothing written.</None>}</Tbl></section>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>{[['Found at which stage', X.q.stations, '#0891B2'], ['On which model', X.q.models, '#7C3AED']].map(([t, L, c]) => <section key={t} className={card}><Head sub="pieces">{t}</Head><Bars color={c} empty="Nothing written." rows={L.slice(0, 12).map((r) => ({ name: r.name, v: r.qty, t: `${nf(r.qty)} pcs`, sub: r.rej ? `${nf(r.rej)} rejected` : '' }))} /></section>)}</div>
    </>}
    {sub === 'manage' && <DeptManage dept={dept} m={m} can={can} admin={admin} names={names} today={M.today} reasons={M.D.ent.reasons} onReasons={onReasons} />}
    {sub === 'capa' && <div data-testid="dept-capa"><MntCapa rows={capas} canFill mnt={false} noun="loss" file={dFull(dept).replace(/\W+/g, '_')} title={`CAPA — ${dFull(dept)}`} reload={reload} /></div>}
    {sub === 'rows' && <section className={card} data-testid="dept-rows"><Head sub={day ? '' : 'as the lines wrote it'} right={<span className="flex flex-wrap items-center gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find reason, model, note" aria-label="Find" className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" style={{ width: 190 }} /><select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type" className="h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold"><option value="">All types</option><option value="loss">Loss</option><option value="rework">Rework</option><option value="reject">Rejection</option></select>{day && <button type="button" onClick={() => setDay('')} className="text-fs-13 font-bold underline" style={{ color: NAVY }}>{dmy(day)} only — show all days</button>}<button type="button" className={btn} style={{ color: '#166534' }} onClick={excel} data-lp-xl="keep" data-testid="dept-xl"><FileSpreadsheet size={15} /> Excel</button></span>}>Every entry ({rows.length})</Head>
      <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 290px)', minHeight: 260 }}><table className="w-full border-collapse" style={{ minWidth: 900 }}><thead><tr>{[['Date'], ['Line'], ['Hour'], ['Type'], ['Reason'], ['Model'], ['Min / qty', 1], ['Written by the line']].map(([h, r]) => <th key={h} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={{ ...thS, position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead><tbody>
        {rows.slice(0, 500).map((e, i) => <tr key={i}><td className={`${td} whitespace-nowrap font-semibold`}>{dmy(e.date)}</td><td className={td}>{e.line}</td><td className={`${td} whitespace-nowrap font-mono`}>{hh(e.hour)}</td><td className={td} style={{ color: e.kind === 'loss' ? NAVY : AMBER, fontWeight: 700 }}>{KIND[e.kind]}</td><td className={`${td} font-semibold`}>{e.reason}</td><td className={td}>{e.model || '—'}</td><td className={`${num} font-bold`}>{nf(e.v)}</td><td className={td}>{e.note || '—'}</td></tr>)}
        {!rows.length && <tr><td colSpan={8} className={`${td} text-slate-500`}>Nothing written on {dFull(dept)} in this period.</td></tr>}
      </tbody></table></div>{rows.length > 500 && <p className="mt-1 text-fs-12 text-slate-500">The newest 500 are shown; Excel has all {rows.length}.</p>}
    </section>}
    {cap && <CapaOpen mnt={false} row={cap} canFill onClose={() => setCap(null)} onSaved={async () => { setCap(null); await reload(); }} />}
  </>);
}

export default function DeptPage() {
  const me = useAuth(); const mine = me?.role !== 'admin' && me?.dept ? dName(me.dept) : ''; const { pick, sub } = useDept(); const M = useMnt(); const admin = me?.role === 'admin', DM = useDeptMaster(), master = admin && pick === MASTER; const onReasons = (r) => M.D.setEnt((e) => ({ ...e, reasons: normReasons(r) }));
  const ent = M.D.ent, days = M.R?.days; const events = useMemo(() => deptEvents(days, ent.entries, ent.rca), [days, ent.entries, ent.rca]);
  const capas = useMemo(() => (days ? deptCapas(days, ent.rca, M.today, null, (i) => wroteOf(ent.entries, null, i)) : []), [days, ent.rca, ent.entries, M.today]);
  const table = useMemo(() => deptTable(events, capas), [events, capas]); const tabs = useMemo(() => (mine ? [mine] : ['', ...deptTabs(table)]), [mine, table]);
  useEffect(() => { if (M.R) setDeptTabs(tabs); }, [tabs, M.R]);
  const menu = useMemo(() => deptMenu(tabs, DM.depts), [tabs, DM.depts]); useEffect(() => { setDeptMine(mine); }, [mine]); const cur = mine || (menu.includes(pick) ? pick : ''); const V = useMemo(() => (cur && M.R ? deptView(M.R, events, cur, M.IDS) : null), [cur, M.R, events, M.IDS]); const own = useMemo(() => capas.filter((c) => c.dept === cur), [capas, cur]);
  const text = M.range.start === M.range.end ? dmy(M.range.start) : `${dmy(M.range.start)} – ${dmy(M.range.end)}`;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Department dashboard" data-testid="dept">
      <HeaderBar label="Department filters">
        <div className={segGroup} role="group" aria-label="Lines">{M.ALL.length > 1 && <button type="button" aria-pressed={M.sel === 'all'} onClick={() => M.setSel('all')} className={segBtn(M.sel === 'all', 'navy')}>{groupNameOf(M.ALL)}</button>}{M.ALL.map((l) => <button key={l} type="button" aria-pressed={M.sel === l} onClick={() => M.setSel(l)} className={segBtn(M.sel === l, 'navy')}>Line {l}</button>)}</div>
        <PeriodBar header today={M.today} range={M.range} setRange={M.setRange} text={text} busy={M.D.loading && !!M.R} />
      </HeaderBar>
      {!M.R ? <PageLoader label="Reading the figures of the departments…" /> : <>
        <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"><Building2 size={18} style={{ color: NAVY }} aria-hidden />
          {mine ? <b className="lp-nopill text-fs-16" style={{ color: NAVY }}>{dFull(mine)}</b> : <select value={master ? MASTER : cur} onChange={(e) => setDept(e.target.value, cur ? sub : 'dash')} aria-label="Department" data-testid="dept-pick" className="h-9 rounded-md border-2 bg-white px-2 text-fs-14 font-extrabold" style={{ borderColor: NAVY, color: NAVY }}><option value="">All departments</option>{admin && <option value={MASTER}>Department Master</option>}{menu.map((d) => <option key={d} value={d}>{dFull(d)}</option>)}</select>}
          {cur && <span className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={`Pages of ${dFull(cur)}`}>{DEPT_SUBS.map(([k, l]) => { const on = sub === k, n = k === 'capa' ? own.filter((c) => c.st === 'pending' || c.st === 'overdue').length : k === 'manage' ? taskDue(DM.depts[cur], M.today).length : 0; return <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setDept(cur, k)} data-testid={`dept-s-${k}`} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold" style={on ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{l}{n ? <span className="rounded px-1 text-fs-12" style={{ background: RED, color: '#fff' }}>{n}</span> : null}</button>; })}</span>}
          {cur === 'Maint' && !mine && <button type="button" onClick={() => go('maint')} className="ml-auto text-fs-13 font-bold underline" style={{ color: NAVY }}>Open Maintenance (PM, spares, tickets)</button>}</section>
        {master ? <DeptMaster names={[...new Set([...menu, ...Object.keys(DM.depts), ...reasonList(ent.reasons).map((r) => r.dept).filter(Boolean)])]} depts={DM.depts} err={DM.err} reasons={ent.reasons} today={M.today} onReasons={onReasons} /> : cur ? <One key={cur} m={DM.depts[cur] || {}} can={admin || cur === mine} admin={admin} names={menu} onReasons={onReasons} sub={sub} M={M} dept={cur} V={V} capas={own} reload={() => M.D.reloadEnt()} /> : table.length ? <All mc={deptMc(events)} table={table} total={table.reduce((a, o) => a + o.min, 0)} /> : <section className={`${card} text-fs-14 text-slate-600`}>The lines wrote no loss, rejection or rework in this period.</section>}
      </>}
    </div>);
}
