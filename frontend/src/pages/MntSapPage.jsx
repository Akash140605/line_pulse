import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, CalendarCheck2, Package, ClipboardList, Truck, Trash2, Plus, Save, Check, ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import useKpiSetup from '../hooks/useKpiSetup';
import useUiSettings from '../hooks/useUiSettings';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useOleData } from '../components/OleParts';
import { ConfirmPopup } from '../components/Popup';
import DateInput from '../components/DateInput';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { oleRange } from '../utils/ole';
import { buildKpiContext, computeKpis } from '../utils/kpiCalc';
import { KPI_BY_ID, kpiSetupOf, kpiStatus } from '../utils/kpiCatalog';
import { fmtKpi } from './KpiGroupPage';
import { pmStatus, spareStock } from './MaintenanceSysPage';
import { madeOf, orderRows, fgRows, scrapRows, lossBreakdowns, codeOf } from '../utils/mntSap';

/**
 * Maintenance & SAP entry (26-12-2026, plant: "maintenance and SAP ka admin me bana do jisse simple sari KPI cover ho jaye linkage ke
 * sath"): ONE page of the admin for the 9 KPIs of the areas Maintenance and SAP / compliance. Each block shows the KPIs it feeds with
 * their value of the month (a click opens the KPI). What the MES knows is there already: the breakdowns of the Loss entry, the Assembly
 * plan, the pieces made, the pieces dismantled. Everything goes into the same lists the KPI pages and Maintenance read.
 */
const NAVY = '#1F3864';
const card = 'flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-1.5 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const td = 'px-2 py-1 border-b border-slate-100';
const btn = 'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold disabled:opacity-40';
const TONE = { good: ['#ECFDF5', '#166534'], watch: ['#FFFBEB', '#92400E'], bad: ['#FEF2F2', '#991B1B'], none: ['#F1F5F9', '#334155'] };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '—');
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const openPage = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));

/** the KPIs a block feeds: value of the month against the target; a click opens the KPI */
const MNT_OF = { bdpct: 'mntbd', bdreasons: 'mntbd', mtbf: 'mntrep', mttr: 'mntrep', pm: 'mntpm', spares: 'mntsp' };
function Feeds({ ids, V, setup }) {
  const me = useAuth();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {ids.map((id) => { const k = KPI_BY_ID[id]; const v = V?.[id]?.value; const has = v != null && Number.isFinite(v); const t = kpiSetupOf(setup, id).target; const [bg, fg] = TONE[has ? kpiStatus(v, t, k.better) : 'none']; return (
        <button key={id} type="button" onClick={() => (MNT_OF[id] || me?.role === 'admin') && openPage(MNT_OF[id] || k.page)} title={`${k.name}: ${V?.[id]?.detail || k.formula}\nOpen the KPI`} data-testid={`ms-kpi-${id}`} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-fs-12 font-semibold" style={{ background: bg, color: fg }}>
          {k.name} <b className="font-mono text-fs-14">{has ? fmtKpi(v, k.unit) : '—'}</b>{k.unit === 'h' && has ? 'h' : ''}<ArrowUpRight size={12} aria-hidden /></button>); })}
    </span>);
}
function Block({ no, icon: I, title, sub, feeds, V, setup, right, children, testid }) {
  return (
    <section className={card} data-testid={testid}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-white" style={{ background: NAVY }}><I size={15} aria-hidden /></span>
        <div className="min-w-0 flex-1 leading-tight"><b className="text-fs-15" style={{ color: NAVY }}>{no}. {title}</b><div className="text-fs-12 text-slate-500">{sub}</div></div>
        {right}
      </div>
      <Feeds ids={feeds} V={V} setup={setup} />
      {children}
    </section>);
}

/** 28-12-2026 (plant: "maintenance and SAP ka alag alag banao"): part 'sap' = the page SAP entry, 'mnt' = Maintenance → Entry */
export default function MntSapPage({ part = 'sap' }) {
  const sap = part === 'sap';
  const me = useAuth(); const today = serverToday();
  const [date, setDate] = useState(today); const [ln, setLn] = useState('all');
  const ALL = LINE_IDS; const from = `${date.slice(0, 8)}01`;
  const K = useKpiSetup(); const setup = K.setup || {}; const M = setup.masters || {};
  const { ui } = useUiSettings(); const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: from, end: date, ids: ALL });
  const [recs, setRecs] = useState(null); const [plan, setPlan] = useState(null);
  const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false); const [ask, setAsk] = useState(null);
  const [masters, setMasters] = useState(null);   // the lists as saved here (the setup hook reads them once)
  const mach = masters?.machines || M.machines || [], pmplan = masters?.pmplan || M.pmplan || [], spares = masters?.spareparts || M.spareparts || [];
  const read = useCallback(async () => { try { const j = await api.kpiRecs(['breakdown', 'pm', 'spares', 'sapord', 'scrap', 'fg'], addDays(date, -400), date); setRecs(j.rows || {}); } catch (e) { setRecs((r) => r || {}); setMsg({ ok: false, text: `Entries not read: ${e.message}` }); } }, [date]);
  useEffect(() => { read(); }, [read]);
  useEffect(() => { let on = true; setPlan(null); api.olePlan(date).then((j) => on && setPlan(j?.plan?.rows || [])).catch(() => on && setPlan([])); return () => { on = false; }; }, [date]);
  const run = async (fn, ok) => { setBusy(true); setMsg(null); try { await fn(); await read(); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: `Not saved: ${e.message}` }); return false; } finally { setBusy(false); } };
  const saveMaster = (name, rows, ok) => run(async () => { const j = await api.saveKpiMaster(name, rows); setMasters({ ...(masters || M), ...(j?.setup?.masters || {}), [name]: j?.setup?.masters?.[name] || [] }); }, ok);

  // the 9 KPIs of the month up to the date, with the entries as they are now
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: from, end: date, today, nowMin: D.endMin, ids: ALL }) : null), [D.al, D.ent, D.endMin, settings, from, date]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => {
    if (!R || !recs) return null;
    try { return computeKpis(buildKpiContext({ R, lines: D.al?.lines || [], ent: D.ent, ids: ALL, start: from, end: date, recs, setup: { ...setup, masters: { ...M, machines: mach, pmplan, spareparts: spares } }, plans: {}, rate: Number(ui?.hpr?.rate ?? 65) })); } catch { return null; }
  }, [R, recs, setup, masters]); // eslint-disable-line react-hooks/exhaustive-deps
  const made = useMemo(() => madeOf(D.al?.lines, date), [D.al, date]);
  const L = (r) => ln === 'all' || String(r.line) === ln;

  // the admin, or a login with the page and the right to fill (the server checks every save again)
  if (me?.role !== 'admin' && !K.setup) return <p className="rounded-lg bg-white p-4 text-fs-14">Reading…</p>;
  if (me?.role !== 'admin' && !(K.can?.fill || []).includes(sap ? 'sapord' : 'breakdown')) return <p className="rounded-lg bg-white p-4 text-fs-14">This login can see only — the admin allows filling in Users &amp; logins (fill entries).</p>;
  const P = { admin: me?.role === 'admin', V, setup, date, busy, run, L, recs: recs || {} };
  return (
    <div className={`flex flex-col gap-3 ${sap ? 'p-3' : ''}`} data-testid={sap ? 'mntsap' : 'mntentry'}>
      <section className={`${card} lp-nopill`} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="mr-auto leading-tight"><b className="text-fs-17" style={{ color: NAVY }}>{sap ? 'SAP entry' : 'Maintenance entry'}</b><div className="text-fs-12 text-slate-500">{sap ? 3 : 6} KPIs · the values are of {dmy(from)} – {dmy(date)}</div></div>
        <span className="inline-flex items-center gap-1"><button type="button" aria-label="Day before" onClick={() => setDate(addDays(date, -1))} className={`${btn} border-slate-300 bg-white px-2`}><ChevronLeft size={15} /></button>
          <DateInput value={date} max={today} onChange={(v) => { if (v && v <= today) setDate(v); }} label="Date" testid="ms-date" />
          <button type="button" aria-label="Day after" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} className={`${btn} border-slate-300 bg-white px-2`}><ChevronRight size={15} /></button></span>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Lines">{['all', ...ALL].map((l) => <button key={l} type="button" aria-pressed={ln === l} onClick={() => setLn(l)} className="h-8 px-3 text-fs-13 font-bold" style={ln === l ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l === 'all' ? 'All' : `Line ${l}`}</button>)}</span>
        {me?.role === 'admin' && sap && <button type="button" onClick={() => openPage('kpisap')} className={`${btn} border-slate-300 bg-white text-slate-700`}>SAP KPIs <ArrowUpRight size={13} /></button>}
      </section>
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} role="status" data-testid="ms-msg">{msg.text}</div>}
      {K.err && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 text-red-900">{K.err}</div>}
      {D.err && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">{String(D.err)}</div>}
      <div className="grid items-start gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 560px), 1fr))' }}>
        {!sap && <>
          <div className="flex min-w-0 flex-col gap-3">
          <Breakdown {...P} mach={mach} setAsk={setAsk} />
          <Spares {...P} list={spares} saveMaster={saveMaster} setAsk={setAsk} />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
          <Pm {...P} mach={mach} plan={pmplan} today={today} saveMaster={saveMaster} me={me} setAsk={setAsk} />
          </div>
        </>}
        {sap && <>
          <div className="flex min-w-0 flex-col gap-3">
          <Orders key={`o${date}`} {...P} plan={plan} lines={D.al?.lines} ready={!!D.al && !!recs} />
          <Posting key={`s${date}`} {...P} kind="scrap" entries={D.ent.entries} ready={!!D.al && !!recs} />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
          <Posting key={`f${date}`} {...P} kind="fg" made={made} ready={!!D.al && !!recs} />
          </div>
        </>}
      </div>
      <ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

/* ───────── 1 Breakdowns ───────── */
function Breakdown({ V, setup, date, busy, run, L, recs, mach, setAsk }) {
  const E0 = { line: String(LINE_IDS[0] || 1), machine: '', reason: '', start: '', end: '' };
  const [f, setF] = useState(E0); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const own = (recs.breakdown || []).filter((r) => r.date === date && L(r));
  const auto = lossBreakdowns(V?.bdreasons?.list, date).filter(L);
  const ok = f.machine.trim() && f.reason.trim() && f.start && f.end && f.end > f.start;
  const reasons = [...new Set((V?.bdreasons?.top || []).map((x) => x.name))];
  return (
    <Block no={1} icon={Wrench} title="Breakdowns" sub="The Maintenance losses of the Loss entry count by themselves. Add here only what is not there." feeds={['bdpct', 'bdreasons', 'mtbf', 'mttr']} V={V} setup={setup} testid="ms-bd">
      <div className="flex flex-wrap items-end gap-1.5">
        <select value={f.line} onChange={(e) => set('line', e.target.value)} className={inp} aria-label="Line">{LINE_IDS.map((l) => <option key={l} value={l}>Line {l}</option>)}</select>
        <input list="ms-mach" value={f.machine} onChange={(e) => { const m = mach.find((x) => x.code === e.target.value); setF((x) => ({ ...x, machine: e.target.value, line: m?.line ? String(m.line) : x.line })); }} placeholder="Machine" className={inp} style={{ width: 130 }} aria-label="Machine" data-testid="ms-bd-machine" /><datalist id="ms-mach">{mach.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</datalist>
        <input list="ms-why" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="Reason" className={`${inp} flex-1`} style={{ minWidth: 120 }} aria-label="Reason" data-testid="ms-bd-reason" /><datalist id="ms-why">{reasons.map((r) => <option key={r} value={r} />)}</datalist>
        <label className="text-fs-11 font-bold text-slate-500">Stopped<input type="time" value={f.start} onChange={(e) => set('start', e.target.value)} className={`${inp} block`} data-testid="ms-bd-start" /></label>
        <label className="text-fs-11 font-bold text-slate-500">Running again<input type="time" value={f.end} onChange={(e) => set('end', e.target.value)} className={`${inp} block`} data-testid="ms-bd-end" /></label>
        <button type="button" disabled={busy || !ok} onClick={async () => { if (await run(() => api.saveKpiRec('breakdown', { date, line: Number(f.line), machine: f.machine.trim(), reason: f.reason.trim(), start: f.start, attend: f.start, end: f.end }), 'Breakdown saved.')) setF({ ...E0, line: f.line }); }} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ms-bd-add"><Plus size={14} /> Add</button>
      </div>
      {(own.length > 0 || auto.length > 0) ? (
        <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13"><thead><tr>{['Line', 'Machine', 'Reason', 'Time', 'Min', 'From', ''].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead><tbody>
          {own.map((r) => { const m = (Number(r.end.slice(0, 2)) * 60 + Number(r.end.slice(3))) - (Number(r.start.slice(0, 2)) * 60 + Number(r.start.slice(3))); return <tr key={r.id}><td className={td}>{r.line}</td><td className={td}>{r.machine}</td><td className={td}>{r.reason}</td><td className={`${td} font-mono`}>{r.start}–{r.end}</td><td className={`${td} text-right font-mono font-bold`}>{m}</td><td className={td}>Ticket</td><td className={td}><button type="button" aria-label="Remove" disabled={busy} onClick={() => setAsk({ title: 'Remove this breakdown?', text: `${r.machine} · ${r.reason} · ${m} min`, ok: 'Remove', tone: 'red', onOk: () => run(() => api.delKpiRec('breakdown', r.id), 'Breakdown removed.') })} className="text-slate-400 hover:text-red-600"><Trash2 size={14} /></button></td></tr>; })}
          {auto.map((r, i) => <tr key={`a${i}`} className="text-slate-600"><td className={td}>{r.line}</td><td className={td}>—</td><td className={td}>{r.reason}</td><td className={`${td} font-mono`}>{String(r.hour).padStart(2, '0')}:00</td><td className={`${td} text-right font-mono font-bold`}>{r.min}</td><td className={td} colSpan={2}>Loss entry</td></tr>)}
        </tbody></table></div>) : <p className="text-fs-13 text-slate-500">No breakdown on {dmy(date)}.</p>}
      {own.length > 0 && <p className="text-fs-12 text-slate-500">A line with a ticket on a day counts its tickets only, not its Loss entry of that day (nothing is counted twice).</p>}
    </Block>);
}

/* ───────── 2 PM ───────── */
function Pm({ V, setup, date, busy, run, L, recs, mach, plan, saveMaster, me, setAsk }) {
  const E0 = { machine: '', task: '', freqDays: 30, from: date }; const [f, setF] = useState(null);
  const lineOf = (c) => String(mach.find((m) => m.code === c)?.line || LINE_IDS[0] || 1);
  const list = useMemo(() => pmStatus(plan, recs.pm || [], date).filter((p) => L({ line: lineOf(p.machine) }) || !mach.find((m) => m.code === p.machine)?.line), [plan, recs, date, L]); // eslint-disable-line react-hooks/exhaustive-deps
  const doneToday = (p) => (recs.pm || []).find((r) => r.date === date && r.machine === p.machine && r.task === p.task && r.status === 'Done');
  return (
    <Block no={2} icon={CalendarCheck2} title="Preventive maintenance (PM)" sub="Give the plan once — then only press Done on the day it is done." feeds={['pm']} V={V} setup={setup} testid="ms-pm"
      right={<button type="button" onClick={() => setF(f ? null : E0)} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ms-pm-new"><Plus size={14} /> PM plan</button>}>
      {f && <div className="flex flex-wrap items-end gap-1.5 rounded-md bg-slate-50 p-2">
        <input list="ms-mach" value={f.machine} onChange={(e) => setF({ ...f, machine: e.target.value })} placeholder="Machine" className={inp} style={{ width: 130 }} aria-label="PM machine" data-testid="ms-pm-machine" />
        <input value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} placeholder="What to do (e.g. Conveyor greasing)" className={`${inp} flex-1`} style={{ minWidth: 160 }} aria-label="PM task" data-testid="ms-pm-task" />
        <label className="text-fs-11 font-bold text-slate-500">Every (days)<input type="number" min={1} value={f.freqDays} onChange={(e) => setF({ ...f, freqDays: e.target.value })} className={`${inp} block w-20 text-right`} /></label>
        <label className="text-fs-11 font-bold text-slate-500">First due<input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={`${inp} block`} /></label>
        <button type="button" disabled={busy || !f.machine.trim() || !f.task.trim() || !(Number(f.freqDays) > 0)} onClick={async () => { if (await saveMaster('pmplan', [...plan, { machine: f.machine.trim(), task: f.task.trim(), freqDays: Number(f.freqDays), from: f.from }], 'PM plan saved.')) setF({ ...E0, machine: f.machine }); }} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ms-pm-save"><Save size={14} /> Save</button>
      </div>}
      {!list.length ? <p className="text-fs-13 text-slate-500">No PM plan yet — press <b>PM plan</b> and add the machines with how often.</p> : (
        <div className="overflow-auto" style={{ maxHeight: 300 }}><table className="w-full border-collapse text-fs-13"><thead><tr>{['Machine', 'PM', 'Every', 'Last done', 'Next due', '', ''].map((h, i) => <th key={i} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead><tbody>
          {list.map((p, i) => { const d = doneToday(p); return (
            <tr key={`${p.machine}|${p.task}|${i}`}><td className={`${td} font-semibold`}>{p.machine}</td><td className={td}>{p.task}</td><td className={`${td} whitespace-nowrap`}>{p.freqDays} days</td><td className={`${td} whitespace-nowrap font-mono`}>{dmy(p.last)}</td>
              <td className={`${td} whitespace-nowrap font-mono font-bold`} style={{ color: d ? '#475569' : p.late > 0 ? '#B91C1C' : p.due ? '#B45309' : '#475569' }}>{dmy(p.next)}{!d && p.late > 0 ? ` · ${p.late} days late` : !d && p.due ? ' · today' : ''}</td>
              <td className={td}>{d ? <button type="button" disabled={busy} onClick={() => run(() => api.delKpiRec('pm', d.id), 'PM taken back.')} className={`${btn} h-7 border-emerald-300 bg-emerald-50 text-emerald-800`} title="Done on this day — press to take it back"><Check size={13} /> Done</button>
                : <button type="button" disabled={busy} onClick={() => run(() => api.saveKpiRec('pm', { date, line: Number(lineOf(p.machine)), machine: p.machine, task: p.task, status: 'Done', doneBy: me?.display || me?.user || '' }), `${p.machine} · ${p.task}: done.`)} className={`${btn} h-7 border-transparent text-white`} style={{ background: p.due ? '#15803D' : '#64748B' }} data-testid="ms-pm-done">Mark done</button>}</td>
              <td className={td}><button type="button" aria-label="Remove from the plan" disabled={busy} onClick={() => setAsk({ title: 'Remove from the PM plan?', text: `${p.machine} · ${p.task}. The days already done stay.`, ok: 'Remove', tone: 'red', onOk: () => saveMaster('pmplan', plan.filter((x) => !(x.machine === p.machine && x.task === p.task && String(x.from || '') === String(p.from || ''))), 'Removed from the PM plan.') })} className="text-slate-400 hover:text-red-600"><Trash2 size={14} /></button></td></tr>); })}
        </tbody></table></div>)}
    </Block>);
}

/* ───────── 3 Spares ───────── */
function Spares({ V, setup, date, busy, run, recs, list, saveMaster, setAsk }) {
  const stock = useMemo(() => spareStock(recs.spares || []), [recs]);
  const [t, setT] = useState({}); const [f, setF] = useState({ name: '', min: '' });
  const changed = list.filter((s) => t[s.code] != null && t[s.code] !== '' && Number(t[s.code]) >= 0 && Number(t[s.code]) !== stock.get(s.code)?.stock);
  const save = async () => { if (await run(() => api.saveKpiRecs('spares', changed.map((s) => ({ date, line: Number(LINE_IDS[0] || 1), part: s.code, stock: Number(t[s.code]), move: 'Count' }))), `${changed.length} stock count(s) saved.`)) setT({}); };
  return (
    <Block no={3} icon={Package} title="Critical spare parts" sub="Type today's stock. Red = at or below the minimum." feeds={['spares']} V={V} setup={setup} testid="ms-sp"
      right={<button type="button" disabled={busy || !changed.length} onClick={save} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ms-sp-save"><Save size={14} /> Save stock{changed.length ? ` (${changed.length})` : ''}</button>}>
      {list.length > 0 && <div className="overflow-auto" style={{ maxHeight: 280 }}><table className="w-full border-collapse text-fs-13"><thead><tr>{['Spare part', 'Minimum', 'Stock now', 'Counted on', ''].map((h, i) => <th key={i} className={`${th} ${i === 1 || i === 2 ? 'text-right' : ''}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead><tbody>
        {list.map((s) => { const c = stock.get(s.code); const v = t[s.code] ?? (c ? String(c.stock) : ''); const low = v !== '' && Number(v) <= Number(s.min); return (
          <tr key={s.code} style={{ background: low ? '#FEF2F2' : undefined }}><td className={`${td} font-semibold`} title={s.code}>{s.name}</td><td className={`${td} text-right font-mono`}>{i0(s.min)}{s.uom ? ` ${s.uom}` : ''}</td>
            <td className={`${td} text-right`}><input type="number" min={0} value={v} placeholder="—" onChange={(e) => setT({ ...t, [s.code]: e.target.value })} className={`${inp} w-24 text-right font-mono font-bold`} style={{ color: low ? '#B91C1C' : undefined }} aria-label={`Stock ${s.name}`} data-testid={`ms-sp-${s.code}`} /></td><td className={`${td} font-mono text-slate-500`}>{c ? dmy(c.date) : 'not yet'}</td>
            <td className={td}><button type="button" aria-label={`Remove ${s.name}`} disabled={busy} onClick={() => setAsk({ title: 'Remove this spare part?', text: `${s.name} goes out of the critical list. Its counts stay.`, ok: 'Remove', tone: 'red', onOk: () => saveMaster('spareparts', list.filter((x) => x.code !== s.code), 'Spare part removed.') })} className="text-slate-400 hover:text-red-600"><Trash2 size={14} /></button></td></tr>); })}
      </tbody></table></div>}
      <div className="flex flex-wrap items-end gap-1.5"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="New spare part" className={`${inp} flex-1`} style={{ minWidth: 150 }} aria-label="New spare part" data-testid="ms-sp-name" /><input type="number" min={0} value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} placeholder="Minimum" className={`${inp} w-24 text-right`} aria-label="Minimum stock" data-testid="ms-sp-min" />
        <button type="button" disabled={busy || !f.name.trim() || f.min === ''} onClick={async () => { if (await saveMaster('spareparts', [...list, { code: codeOf(f.name, list), name: f.name.trim(), min: Number(f.min) }], 'Spare part added.')) setF({ name: '', min: '' }); }} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ms-sp-add"><Plus size={14} /> Add</button></div>
    </Block>);
}

/* ───────── 4 Production orders ───────── */
function Orders({ admin, V, setup, date, busy, run, L, recs, plan, lines, ready }) {
  const rows = useMemo(() => (ready && plan ? orderRows(plan, recs.sapord, lines, date) : null), [ready, plan, recs, lines, date]);
  const [t, setT] = useState({}); const set = (k, f, v) => setT((x) => ({ ...x, [k]: { ...x[k], [f]: v } }));
  const val = (r) => ({ order: t[r.key]?.order ?? r.order, qty: t[r.key]?.qty ?? r.qty });
  const ch = (rows || []).filter((r) => { const v = val(r); return String(v.order).trim() && Number(v.qty) > 0 && (!r.id || String(v.order).trim() !== r.order || Number(v.qty) !== r.qty); });
  const gone = (rows || []).filter((r) => r.id && !String(val(r).order).trim());
  const n = ch.length + gone.length; const shown = (rows || []).filter(L);
  const save = async () => { if (await run(async () => { if (ch.length) await api.saveKpiRecs('sapord', ch.map((r) => ({ ...(r.rec || {}), id: r.id || undefined, date, line: Number(r.line), order: String(val(r).order).trim(), model: r.model, qty: Math.round(Number(val(r).qty)) }))); for (const r of gone) await api.delKpiRec('sapord', r.id); }, `${n} production order(s) saved.`)) setT({}); };
  return (
    <Block no={1} icon={ClipboardList} title="SAP production orders" sub="Models and qty come from the Assembly plan of the day — type only the order number." feeds={['sapord']} V={V} setup={setup} testid="ms-ord"
      right={<button type="button" disabled={busy || !n} onClick={save} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ms-ord-save"><Save size={14} /> Save{n ? ` (${n})` : ''}</button>}>
      {!rows ? <p className="text-fs-13 text-slate-500">Reading the plan…</p> : !shown.length ? <p className="text-fs-13 text-slate-500">No Assembly plan for {dmy(date)}. {admin && <button type="button" className="font-bold underline" style={{ color: NAVY }} onClick={() => openPage('asmplan')}>Open Assembly plan</button>}</p> : (
        <div className="overflow-auto" style={{ maxHeight: 340 }}><table className="w-full border-collapse text-fs-13"><thead><tr>{['Line', 'Model', 'Plan', 'Made', 'Order no.', 'Order qty', ''].map((h, i) => <th key={i} className={`${th} ${[2, 3, 5].includes(i) ? 'text-right' : ''}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead><tbody>
          {shown.map((r) => { const v = val(r); return (
            <tr key={r.key} style={{ background: r.id ? '#F0FDF4' : undefined }}><td className={td}>{r.line}</td><td className={`${td} font-semibold`} title={r.code}>{r.model}</td><td className={`${td} text-right font-mono`}>{i0(r.plan)}</td><td className={`${td} text-right font-mono`}>{i0(r.made)}</td>
              <td className={td}><input value={v.order} onChange={(e) => set(r.key, 'order', e.target.value)} placeholder="Order no." className={`${inp} w-28 font-mono`} aria-label={`Order no. ${r.model}`} data-testid={`ms-ord-${r.key}`} /></td>
              <td className={`${td} text-right`}><input type="number" min={0} value={v.qty} onChange={(e) => set(r.key, 'qty', e.target.value)} className={`${inp} w-20 text-right font-mono`} aria-label={`Order qty ${r.model}`} /></td><td className={td}>{r.id && <Check size={15} color="#15803D" aria-label="Saved" />}</td></tr>); })}
        </tbody></table></div>)}
    </Block>);
}

/* ───────── 5 FG transfer · 6 Scrap ───────── */
function Posting({ kind, V, setup, date, busy, run, L, recs, made, entries, ready }) {
  const fg = kind === 'fg';
  const rows = useMemo(() => (ready ? (fg ? fgRows(recs.fg, made, date) : scrapRows(entries, recs.scrap, date)) : null), [ready, recs, made, entries, date, fg]);
  const [t, setT] = useState({}); const set = (k, f, v) => setT((x) => ({ ...x, [k]: { ...x[k], [f]: v } }));
  const [doc, setDoc] = useState('');
  const val = (r) => ({ posted: t[r.key]?.posted ?? r.posted, qty: t[r.key]?.qty ?? r.qty, doc: t[r.key]?.doc ?? r.doc });
  const shown = (rows || []).filter(L);
  const ch = (rows || []).filter((r) => { const v = val(r); return Number(v.qty) > 0 && (v.posted !== r.posted || (r.id && Number(v.qty) !== Number(r.rec?.qty)) || String(v.doc) !== r.doc); });
  // the scrap KPI = posted ÷ all scrap: the pieces not posted are saved too, so they count as open
  const open = fg ? [] : (rows || []).filter((r) => !r.id && !ch.includes(r) && r.qty > 0);
  const list = fg ? ch : ch.length ? [...ch, ...open] : open; const n = list.length;
  const save = async () => { if (await run(() => api.saveKpiRecs(fg ? 'fg' : 'scrap', list.map((r) => { const v = val(r); return { ...(r.rec || {}), id: r.id || undefined, date, line: Number(r.line), model: r.model, qty: fg ? Math.round(Number(v.qty)) : Number(v.qty), posted: v.posted ? 'Yes' : 'No', doc: String(v.doc || '').trim(), ...(fg ? {} : { reason: r.reason }) }; })), fg ? `${n} FG transfer(s) saved.` : `${n} scrap row(s) saved.`)) { setT({}); setDoc(''); } };
  const all = shown.length > 0 && shown.every((r) => val(r).posted);
  const tick = (on) => setT((x) => { const y = { ...x }; for (const r of shown) y[r.key] = { ...y[r.key], posted: on, ...(on && doc.trim() && !(y[r.key]?.doc ?? r.doc) ? { doc: doc.trim() } : {}) }; return y; });
  const id = fg ? 'ms-fg' : 'ms-scrap';
  return (
    <Block no={fg ? 2 : 3} icon={fg ? Truck : Trash2} title={fg ? 'FG transfer to SAP' : 'Scrap posting to SAP'} sub={fg ? 'What each line made comes by itself — tick what is posted in SAP.' : 'The pieces dismantled in the Quality entry come by themselves — tick what is posted in SAP.'} feeds={[fg ? 'fgxfer' : 'scrappost']} V={V} setup={setup} testid={id}
      right={<button type="button" disabled={busy || !n} onClick={save} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid={`${id}-save`}><Save size={14} /> Save{n ? ` (${n})` : ''}</button>}>
      {!rows ? <p className="text-fs-13 text-slate-500">Reading…</p> : !shown.length ? <p className="text-fs-13 text-slate-500">{fg ? `Nothing made on ${dmy(date)}.` : `No piece dismantled on ${dmy(date)}.`}</p> : (<>
        <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-1.5 text-fs-13 font-bold" style={{ color: NAVY }}><input type="checkbox" checked={all} onChange={(e) => tick(e.target.checked)} data-testid={`${id}-all`} /> All posted</label><input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="SAP document no. for all" className={inp} style={{ width: 190 }} aria-label="SAP document for all" />
          <span className="ml-auto text-fs-13 text-slate-600">{i0(shown.filter((r) => val(r).posted).reduce((a, r) => a + Number(val(r).qty), 0))} of {i0(shown.reduce((a, r) => a + (fg ? r.made || r.qty : r.qty), 0))} posted</span></div>
        <div className="overflow-auto" style={{ maxHeight: 320 }}><table className="w-full border-collapse text-fs-13"><thead><tr>{['Posted', 'Line', 'Model', fg ? 'Made' : 'Reason', 'Qty', 'SAP document', ''].map((h, i) => <th key={i} className={`${th} ${(fg && i === 3) || i === 4 ? 'text-right' : ''}`} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead><tbody>
          {shown.map((r) => { const v = val(r); return (
            <tr key={r.key} style={{ background: r.id && r.posted ? '#F0FDF4' : undefined }}><td className={td}><input type="checkbox" checked={v.posted} onChange={(e) => set(r.key, 'posted', e.target.checked)} aria-label={`Posted ${r.model}`} data-testid={`${id}-${r.key}`} /></td><td className={td}>{r.line}</td><td className={`${td} font-semibold`}>{r.model || '—'}</td>
              {fg ? <td className={`${td} text-right font-mono`}>{i0(r.made)}</td> : <td className={`${td} text-fs-12`}>{r.reason}</td>}
              <td className={`${td} text-right`}><input type="number" min={0} value={v.qty} onChange={(e) => set(r.key, 'qty', e.target.value)} className={`${inp} w-20 text-right font-mono`} aria-label={`Qty ${r.model}`} /></td><td className={td}><input value={v.doc} onChange={(e) => set(r.key, 'doc', e.target.value)} placeholder="—" className={`${inp} w-28 font-mono`} aria-label={`SAP document ${r.model}`} /></td><td className={td}>{r.id && <Check size={15} color={r.posted ? '#15803D' : '#94A3B8'} aria-label="Saved" />}</td></tr>); })}
        </tbody></table></div></>)}
    </Block>);
}
