import React, { useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowRight, CalendarCheck2, CheckCircle2, ClipboardList, Clock3, Package, Timer, Wrench } from 'lucide-react';
import { LINE_COLOR } from '../theme';
import { useAuth } from './AuthGate';
import { PmSheet } from './PmTracker';
import { CapaOpen } from './MntCapa';
import { addDays } from '../utils/mainFilter';
import { bdDays, bdPareto, everyText, lowSpares, mtLines, mtMachines, pmBoard, spareStock } from '../utils/mnt';

/**
 * 28-12-2026 (plant: "KPI 30, 31 … sab hatao, isko proper maintenance ka jaisa dashboard ho waisa banao"): the maintenance dashboard —
 * health strip (six figures against their target) · downtime day by day, a colour a line · where it stood (reasons, machines) · PM calendar of
 * the month · what to do now, each item opened with one click · one table of the lines with everything side by side.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const open = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
const nf = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d })); const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`);
const dm = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`; const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']; const wd = (d) => WD[new Date(`${d}T00:00:00Z`).getUTCDay()];
const card = 'min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm'; const lc = (l) => LINE_COLOR[l] || '#475569';
const link = 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-fs-13 font-bold hover:underline';
const Head = ({ children, sub, to, label }) => <div className="mb-2 flex items-baseline gap-2"><b className="text-fs-15" style={{ color: NAVY }}>{children}</b>{sub && <span className="min-w-0 truncate text-fs-12 text-slate-500">{sub}</span>}{to && <button type="button" onClick={() => open(to)} className={`${link} ml-auto`} style={{ color: '#1D4ED8' }}>{label} <ArrowRight size={13} aria-hidden /></button>}</div>;

/** one figure of the health strip */
export function Health({ icon: I, name, value, unit, note, state, to, testid }) {
  const c = state === 'bad' ? RED : state === 'good' ? GREEN : state === 'warn' ? AMBER : NAVY;
  return (
    <button type="button" onClick={() => (typeof to === 'function' ? to() : open(to))} data-testid={testid} className="flex min-w-0 items-center gap-3 px-3 py-3 text-left hover:bg-sky-50" style={{ borderLeft: `4px solid ${c}` }}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: `${c}14`, color: c }}><I size={20} aria-hidden /></span>
      <span className="min-w-0"><span className="block truncate text-fs-13 font-bold text-slate-600">{name}</span><b className="block whitespace-nowrap font-mono text-fs-24 leading-tight" style={{ color: c }}>{value}{unit && <span className="ml-1 text-fs-14">{unit}</span>}</b><span className="block text-fs-12 leading-tight text-slate-500">{note}</span></span>
    </button>);
}

/** downtime minutes of every day, a colour a line; the day pointed at is told in words above */
export function Trend({ days, ids, onDay = () => open('mntbd'), none = 'no breakdown' }) {
  const [at, setAt] = useState(null); const max = Math.max(10, ...days.map((d) => d.min)); const d0 = at != null ? days[at] : null; const step = max > 60 ? 30 : max > 20 ? 10 : 5, top = Math.ceil(max / step) * step;
  return (
    <div data-testid="md-trend">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-12 text-slate-600">{ids.map((l) => <span key={l} className="inline-flex items-center gap-1.5 font-semibold"><i aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: lc(l) }} />Line {l}</span>)}
        <span className="ml-auto" style={{ minHeight: 18 }}>{d0 ? <><b>{dm(d0.date)} {wd(d0.date)}</b>: {d0.min ? ids.filter((l) => d0.lines[l]?.min).map((l) => `Line ${l} ${nf(d0.lines[l].min)} min`).join(' · ') : none} · {pc(d0.pct, 2)} of the running time</> : 'point at a day'}</span></div>
      <div className="flex" style={{ height: 190 }}>
        <div className="relative shrink-0 text-fs-11 text-slate-500" style={{ width: 30 }}>{[0, 0.5, 1].map((f) => <span key={f} className="absolute right-1.5 font-mono" style={{ bottom: `calc(${f * 100}% - 7px)` }}>{nf(top * f)}</span>)}</div>
        <div className="relative flex min-w-0 flex-1 items-end gap-[3px]" style={{ borderBottom: '1px solid #94A3B8' }} onMouseLeave={() => setAt(null)}>
          {[0.5, 1].map((f) => <span key={f} aria-hidden className="absolute left-0 right-0" style={{ bottom: `${f * 100}%`, borderTop: '1px solid #E2E8F0' }} />)}
          {days.map((d, i) => (
            <button key={d.date} type="button" onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => onDay(d.date)} aria-label={`${dm(d.date)}: ${nf(d.min)} min`} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" style={{ background: at === i ? '#EFF6FF' : undefined }}>
              {d.min > 0 && <span className="font-mono text-fs-11 font-bold text-slate-700">{nf(d.min)}</span>}
              {ids.filter((l) => d.lines[l]?.min).map((l, k) => <span key={l} aria-hidden style={{ width: '72%', maxWidth: 26, height: `${(d.lines[l].min / top) * 88}%`, minHeight: 3, marginTop: k ? 2 : 0, background: lc(l), borderRadius: k ? 0 : '4px 4px 0 0' }} />)}
            </button>))}
        </div>
      </div>
      <div className="flex gap-[3px]" style={{ paddingLeft: 30 }}>{days.map((d) => <span key={d.date} className="min-w-0 flex-1 text-center font-mono text-fs-11 text-slate-600">{d.date.slice(8)}</span>)}</div>
    </div>);
}
/** bars with a name, a figure and what is behind it */
export function Bars({ rows, color = '#1F4E8C', empty }) {
  const max = Math.max(1, ...rows.map((r) => r.v)); if (!rows.length) return <p className="py-3 text-fs-13 text-slate-500">{empty}</p>;
  return <div className="flex flex-col gap-2">{rows.map((r) => <div key={r.name} title={r.tip || ''}><div className="flex items-baseline gap-2 text-fs-13"><span className="lp-nopill min-w-0 flex-1 truncate font-semibold text-slate-800">{r.name}</span><b className="whitespace-nowrap font-mono">{r.t}</b><span className="lp-nopill whitespace-nowrap text-fs-12 text-slate-500" style={{ minWidth: 64, textAlign: 'right' }}>{r.sub}</span></div><span aria-hidden className="mt-1 block" style={{ height: 8, background: '#EEF2F7', borderRadius: 4 }}><span style={{ display: 'block', height: 8, width: `${Math.max(1.5, (r.v / max) * 100)}%`, background: r.c || color, borderRadius: 4 }} /></span></div>)}</div>;
}
/** the month as a calendar: how many PM a day has and how they stand */
function PmCal({ month, board, today, onDay }) {
  const [y, m] = month.split('-').map(Number); const n = new Date(Date.UTC(y, m, 0)).getUTCDate(), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); const by = {};
  for (const g of board.groups) for (const r of g.rows) for (const s of r.slots) (by[s.due] = by[s.due] || []).push({ ...s, r });
  const tone = (L) => (L.some((s) => s.st === 'over') ? [RED, '#fff'] : L.some((s) => s.st === 'today') ? ['#1D4ED8', '#fff'] : L.every((s) => s.rec) ? (L.some((s) => s.st === 'late') ? [AMBER, '#fff'] : [GREEN, '#fff']) : ['#DCE6F2', NAVY]);
  return (
    <div data-testid="md-pmcal"><div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }} className="text-center text-fs-12 font-bold text-slate-500">{WD.map((w) => <span key={w}>{w}</span>)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 4 }}>{Array.from({ length: first }, (_, i) => <span key={`e${i}`} />)}{Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`, L = by[d]; const [bg, fg] = L ? tone(L) : ['transparent', '#94A3B8']; return (
        <button key={d} type="button" disabled={!L} onClick={() => onDay(d, L)} title={L ? `${dm(d)}: ${L.map((s) => `${s.r.m?.name || s.r.p.machine} — ${s.r.p.task}`).join('\n')}` : ''} className="flex items-center justify-center gap-1 rounded-md font-mono" style={{ height: 32, background: bg, color: fg, border: d === today ? `2px solid ${NAVY}` : '1px solid transparent', fontWeight: L ? 800 : 400 }}><span className="text-fs-12">{i + 1}</span>{L && <span className="rounded px-1 text-fs-11" style={{ background: 'rgba(255,255,255,.35)' }}>{L.length}</span>}</button>); })}</div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-fs-12 text-slate-600">{[[GREEN, 'done'], [AMBER, 'done late'], [RED, 'late, not done'], ['#1D4ED8', 'today'], ['#DCE6F2', 'planned']].map(([c, t]) => <span key={t} className="inline-flex items-center gap-1"><i aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{t}</span>)}</div></div>);
}

export default function MntDashboard({ M, capas, rec, unsolved, target, mttrTarget = 30 }) {
  const me = useAuth(); const canFill = me?.role === 'admin' || (M.K.can?.fill || []).includes('breakdown'); const ms = M.setup?.masters || {}; const [pm, setPm] = useState(null); const [cap, setCap] = useState(null); const [pick, setPick] = useState(null);
  const V = M.V, list = V.bdreasons?.list || [], today = M.today;
  const days = useMemo(() => bdDays(M.R, list, M.IDS), [M.R, list, M.IDS]); const par = useMemo(() => bdPareto(list), [list]); const mach = useMemo(() => mtMachines(list), [list]);
  const lines = useMemo(() => mtLines(M.VL, M.ALL), [M.VL, M.ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const tot = days.reduce((a, d) => ({ min: a.min + d.min, n: a.n + d.n }), { min: 0, n: 0 });
  const plan = ms.pmplan || [], done = M.recs.pm || [];
  // the PM of the month shown; when it has no planned day yet, the coming month
  const mon = M.range.end.slice(0, 7), nx = addDays(`${mon}-28`, 6).slice(0, 7); const endOf = (m) => `${m}-${new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate()}`;
  const B0 = useMemo(() => pmBoard(plan, done, ms.machines, today, `${mon}-01`, endOf(mon), M.IDS), [plan, done, ms.machines, today, mon, M.IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const [calM, setCalM] = useState(null); const calNow = calM || (B0.n.plan > 2 || mon < today.slice(0, 7) ? mon : nx); const Bc = useMemo(() => (calNow === mon ? B0 : pmBoard(plan, done, ms.machines, today, `${calNow}-01`, endOf(calNow), M.IDS)), [B0, calNow, mon, plan, done, ms.machines, today, M.IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = useMemo(() => pmBoard(plan, done, ms.machines, today, addDays(today, -60), addDays(today, 10), M.IDS).groups.flatMap((g) => g.rows.flatMap((r) => r.slots.filter((s) => !s.rec).map((s) => ({ ...s, r })))).sort((a, b) => a.due.localeCompare(b.due)), [plan, done, ms.machines, today, M.IDS]);
  const stock = useMemo(() => spareStock(rec?.spares || []), [rec]); const low = lowSpares(ms.spareparts, stock), nSp = (ms.spareparts || []).length; const tickets = (rec?.bdopen || []).filter((t) => M.IDS.includes(String(t.line)));
  const need = (capas || []).filter((c) => c.st === 'pending' || c.st === 'overdue'); const due = next.filter((s) => s.st !== 'plan'), late = due.filter((s) => s.st === 'over');
  const bd = V.bdpct?.value, mtbf = V.mtbf?.value, mttr = V.mttr?.value, B = B0.n;
  const todo = [
    ...tickets.map((t) => ({ k: `t${t.id}`, c: RED, tag: 'Breakdown', text: `${t.machine} — ${t.reason}`, sub: `Line ${t.line} · since ${t.start}${t.attend ? ' · attended' : ' · waiting'}`, go: () => open('mntrep') })),
    ...late.map((s) => ({ k: `p${s.r.p.machine}${s.due}`, c: RED, tag: 'PM late', text: `${s.r.m?.name || s.r.p.machine} — ${s.r.p.task}`, sub: `${s.days} day${s.days === 1 ? '' : 's'} late · planned ${dm(s.due)}`, go: () => setPm(s) })),
    ...low.map((s) => ({ k: `s${s.code}`, c: RED, tag: 'Spare low', text: s.name, sub: `${s.stock} left, minimum ${s.min}${s.uom ? ` ${s.uom}` : ''}`, go: () => open('mntsp') })),
    ...due.filter((s) => s.st === 'today').map((s) => ({ k: `d${s.r.p.machine}${s.due}`, c: '#1D4ED8', tag: 'PM today', text: `${s.r.m?.name || s.r.p.machine} — ${s.r.p.task}`, sub: everyText(s.r.p.freqDays), go: () => setPm(s) })),
    ...need.map((c) => ({ k: `c${c.key}`, c: AMBER, tag: c.st === 'overdue' ? 'Action late' : 'CAPA', text: c.reason, sub: `Line ${c.line} · ${dm(c.date)} · ${Math.round(c.value)} min`, go: () => setCap(c) })),
  ];
  const cn = (l, f) => (capas || []).filter((c) => String(c.line) === String(l) && f(c)).length; const pmOf = (l) => B0.groups.find((g) => g.line === String(l))?.n;
  const th = 'whitespace-nowrap px-2.5 py-2 text-fs-12 font-bold', thS = { background: NAVY, color: '#fff' }, td = 'border-b border-slate-100 px-2.5 py-2 text-fs-14', num = `${td} text-right font-mono`;
  return (<>
    <section className="grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))' }} aria-label="Maintenance health" data-testid="mnt-cards">
      <Health testid="md-bd" icon={Activity} name="Breakdown" value={pc(bd, 2)} note={`target ${target}% or less`} state={bd == null ? '' : bd <= target ? 'good' : 'bad'} to="mntbd" />
      <Health testid="md-down" icon={Clock3} name="Downtime" value={nf(tot.min)} unit="min" note={`${tot.n} breakdown${tot.n === 1 ? '' : 's'}`} state="" to="mntbd" />
      <Health testid="md-mtbf" icon={Timer} name="MTBF" value={nf(mtbf, 1)} unit={mtbf == null ? '' : 'h'} note={mtbf == null ? 'no breakdown in this period' : `runs between two breakdowns`} state="" to="mntrep" />
      <Health testid="md-mttr" icon={Wrench} name="MTTR" value={nf(mttr, 1)} unit={mttr == null ? '' : 'min'} note={`repair time · target ${mttrTarget}`} state={mttr == null ? '' : mttr <= mttrTarget ? 'good' : 'bad'} to="mntrep" />
      <Health testid="md-pm" icon={CalendarCheck2} name="PM done" value={B.pct == null ? `${plan.length}` : pc(B.pct, 0)} unit={B.pct == null && plan.length ? 'planned' : ''} note={!plan.length ? 'no PM plan yet' : late.length ? `${late.length} late, not done` : B.pct == null ? `next on ${next[0] ? dm(next[0].due) : '—'}` : `${B.done + B.late} of ${B.done + B.late + B.over + B.today} up to today`} state={late.length ? 'bad' : B.pct == null ? '' : B.pct >= 95 ? 'good' : 'warn'} to="mntpm" />
      <Health testid="md-sp" icon={Package} name="Spares below minimum" value={nSp ? nf(low.length) : '—'} note={nSp ? `of ${nSp} critical spares` : 'spares list not filled yet'} state={!nSp ? '' : low.length ? 'bad' : 'good'} to={nSp ? 'mntsp' : 'mntent'} />
    </section>

    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))' }}>
      <section className={card}><Head sub="minutes the lines stood for maintenance" to="mntbd" label="Day by day">Downtime</Head>{days.length ? <Trend days={days} ids={M.IDS} /> : <p className="py-3 text-fs-13 text-slate-500">No production day in this period.</p>}</section>
      <section className={`${card} flex flex-col`}><Head sub={todo.length ? `${todo.length} open` : ''}>To do now</Head>
        {!todo.length ? <p className="flex items-center gap-2 py-6 text-fs-15 font-bold" style={{ color: GREEN }}><CheckCircle2 size={20} aria-hidden /> Nothing waiting.</p> : <div className="overflow-auto" style={{ maxHeight: 232 }} data-testid="md-todo">{todo.slice(0, 80).map((t) => (
          <button key={t.k} type="button" onClick={t.go} className="flex w-full items-center gap-2.5 border-b border-slate-100 py-1.5 text-left hover:bg-sky-50"><span className="shrink-0 rounded px-1.5 py-0.5 text-center text-fs-12 font-extrabold" style={{ background: `${t.c}18`, color: t.c, width: 84 }}>{t.tag}</span><span className="min-w-0 flex-1"><b className="block truncate text-fs-14 text-slate-900">{t.text}</b><span className="block truncate text-fs-12 text-slate-500">{t.sub}</span></span><ArrowRight size={15} aria-hidden style={{ color: NAVY, flexShrink: 0 }} /></button>))}</div>}
        {unsolved > 0 && <button type="button" onClick={() => open('mntbd')} className="mt-2 flex items-center gap-1.5 text-left text-fs-13 font-bold" style={{ color: RED }}><AlertTriangle size={15} aria-hidden /> {unsolved} breakdown{unsolved > 1 ? 's' : ''} of the lines not marked solved <ArrowRight size={13} aria-hidden /></button>}
      </section>
    </div>

    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))' }}>
      <section className={card}><Head sub="by minutes" to="mntbd" label="All">Why it stood</Head><Bars empty="No breakdown in this period." rows={par.slice(0, 6).map((r) => ({ name: r.name, v: r.min, t: `${nf(r.min)} min`, sub: `${r.n} time${r.n > 1 ? 's' : ''}`, tip: `Lines ${r.lines.join(', ')} · ${pc(r.share, 0)} of the downtime`, c: '#C2410C' }))} /></section>
      <section className={card}><Head sub={mach.length ? 'machines, from the tickets' : 'lines'} to="mntrep" label="Tickets">Where it stood</Head>{mach.length ? <Bars rows={mach.slice(0, 6).map((r) => { const m = (ms.machines || []).find((x) => x.code === r.machine); return { name: m?.name || r.machine, v: r.min, t: `${nf(r.min)} min`, sub: `Line ${r.line}`, c: lc(r.line) }; })} /> : <Bars empty="No breakdown in this period." rows={lines.filter((l) => M.IDS.includes(l.line) && l.min > 0).sort((a, b) => b.min - a.min).map((l) => ({ name: `Line ${l.line}`, v: l.min, t: `${nf(l.min)} min`, sub: `${l.n} time${l.n > 1 ? 's' : ''}`, c: lc(l.line) }))} />}</section>
      <section className={card}>
        <div className="mb-2 flex items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>PM calendar</b><span className="inline-flex overflow-hidden rounded-md border border-slate-300">{[...new Set([mon, nx])].map((m) => <button key={m} type="button" aria-pressed={calNow === m} onClick={() => { setCalM(m); setPick(null); }} className="h-7 px-2.5 text-fs-12 font-bold" style={calNow === m ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{new Date(`${m}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}</button>)}</span><button type="button" onClick={() => open('mntpm')} className={`${link} ml-auto`} style={{ color: '#1D4ED8' }}>Tracker <ArrowRight size={13} aria-hidden /></button></div>
        {!plan.length ? <p className="py-3 text-fs-13 text-slate-500">No PM plan yet — add it on Entry.</p> : <PmCal month={calNow} board={Bc} today={today} onDay={(d, L) => (L.length === 1 ? setPm(L[0]) : setPick({ d, L }))} />}
        {pick && <div className="mt-2 rounded-lg border border-slate-200 p-1.5" data-testid="md-pick"><b className="px-1 text-fs-13">{dm(pick.d)} — {pick.L.length} PM</b>{pick.L.map((s) => <button key={`${s.r.p.machine}${s.r.p.task}`} type="button" onClick={() => setPm(s)} className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-fs-13 font-semibold hover:bg-sky-50"><ClipboardList size={14} aria-hidden style={{ color: NAVY }} /><span className="min-w-0 flex-1 truncate">{s.r.m?.name || s.r.p.machine}</span><ArrowRight size={13} aria-hidden /></button>)}</div>}
      </section>
    </div>

    <section className={card}><Head sub="click a line to see only it">Line by line</Head>
      <div className="overflow-x-auto"><table className="w-full border-collapse" style={{ minWidth: 820 }} data-testid="mnt-lines"><thead><tr>{[['Line'], ['Breakdowns', 1], ['Downtime', 1], ['Breakdown %', 1], ['MTBF', 1], ['MTTR', 1], ['PM done / planned', 1], ['PM late', 1], ['CAPA not filled', 1], ['Action open', 1]].map(([h, r]) => <th key={h} className={`${th} ${r ? 'text-right' : 'text-left'}`} style={thS}>{h}</th>)}</tr></thead><tbody>
        {lines.map((r) => { const p = pmOf(r.line), nf1 = cn(r.line, (c) => c.st === 'pending'), op = cn(r.line, (c) => c.st === 'open' || c.st === 'overdue'); const red = (v) => (v ? { color: RED, fontWeight: 800 } : { color: '#64748B' }); return (
          <tr key={r.line} className="cursor-pointer hover:bg-sky-50" style={M.sel === r.line ? { background: '#EFF6FF' } : undefined} onClick={() => M.setSel(M.sel === r.line ? 'all' : r.line)}><td className={`${td} lp-nopill font-bold`}><i aria-hidden style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: lc(r.line), marginRight: 7 }} />Line {r.line}</td><td className={num}>{r.n}</td><td className={num}>{nf(r.min)} min</td><td className={`${num} font-bold`} style={{ color: r.pct == null ? '#64748B' : r.pct > target ? RED : GREEN }}>{pc(r.pct, 2)}</td><td className={num}>{r.mtbf == null ? '—' : `${nf(r.mtbf, 1)} h`}</td><td className={num}>{r.mttr == null ? '—' : `${nf(r.mttr, 1)} min`}</td><td className={num}>{p ? `${p.done + p.late} / ${p.plan}` : '—'}</td><td className={num} style={red(p?.over)}>{p?.over || 0}</td><td className={num} style={red(nf1)}>{nf1}</td><td className={num}>{op}</td></tr>); })}
      </tbody></table></div></section>
    {pm && <PmSheet at={{ p: pm.r.p, m: pm.r.m, line: pm.r.line, due: pm.due, rec: pm.rec || null }} checks={ms.pmchecks || []} canFill={canFill} today={today} onClose={() => setPm(null)} onSaved={() => setPick(null)} />}
    {cap && <CapaOpen row={cap} canFill={canFill} onClose={() => setCap(null)} onSaved={async () => { setCap(null); await M.D.reloadEnt(); }} />}
  </>);
}
