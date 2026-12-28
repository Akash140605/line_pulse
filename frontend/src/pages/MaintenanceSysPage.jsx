import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, CalendarCheck2, Package, Plus, Check, Play, BellRing } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import useKpiSetup from '../hooks/useKpiSetup';
import PickOther, { machineGroups } from '../components/PickOther';
import MntExcel from '../components/MntExcel';
import { serverToday, serverNow } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { spanMin } from '../utils/kpiCalc';
import { matrixFor, escState, ESC_DEFAULT_TYPES, LEVEL_COLORS } from '../utils/escalation';

/**
 * Maintenance system (08-12-2026) — the work of the maintenance team, written into the same entries the KPI pages read
 * (Breakdown %, reasons, MTBF, MTTR, PM %, spare stock come by themselves):
 *   Breakdown tickets  raise (or take from a Maintenance andon call of a station) → attend → close; a closed ticket is a
 *                      breakdown row (stopped / attended / running again), its open time counts live
 *   PM                 the PM plan of KPI setup → what is due today and overdue, tick the checklist, mark done
 *   Spare parts        stock of each critical spare from its counts, In / Out movements, below-minimum alert
 * Masters (machines, PM plan, critical spares) are in KPI setup.
 */
const hm = () => { const d = serverNow(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '—');
const day = (s) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 86400000);
const inp = 'h-10 rounded-lg border border-slate-300 bg-white px-2 text-fs-14';
const btn = 'inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-fs-14 font-bold text-white disabled:opacity-40';
const TABS = [['bd', 'Breakdown tickets', Wrench], ['pm', 'Preventive maintenance', CalendarCheck2], ['sp', 'Spare parts', Package]];

/** last done date of each PM task, next due date and whether it is due today / overdue */
export function pmStatus(plan, done, today) {
  const last = new Map();
  for (const r of done) if (r.status === 'Done') { const k = `${r.machine}|${r.task}`; if (!last.has(k) || r.date > last.get(k)) last.set(k, r.date); }
  return plan.map((p) => {
    const f = Number(p.freqDays) || 0; const ld = last.get(`${p.machine}|${p.task}`) || null;
    let next = ld ? addDays(ld, f) : (p.from || today);
    const late = next < today ? day(today) - day(next) : 0;
    return { ...p, last: ld, next, late, due: next <= today };
  }).sort((a, b) => (a.next < b.next ? -1 : a.next > b.next ? 1 : 0));
}
/** stock of each spare: its last count row (rows sorted by date + time saved) */
export function spareStock(rows) {
  const m = new Map();
  for (const r of [...rows].sort((a, b) => `${a.date}${a.at || ''}`.localeCompare(`${b.date}${b.at || ''}`))) m.set(r.part, { stock: Number(r.stock) || 0, date: r.date, line: r.line });
  return m;
}

export default function MaintenanceSysPage({ tab: fixedTab = null }) {   // 11-12-2026: fixedTab = one part, inside the Maintenance page
  const me = useAuth();
  const { setup, can, err: setupErr } = useKpiSetup();
  const [tab0, setTab] = useState('bd');
  const tab = fixedTab || tab0;
  const today = serverToday();
  const [recs, setRecs] = useState(null);
  const [andon, setAndon] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const [esc, setEsc] = useState(null);   // 09-12-2026: breakdown types + escalation matrix
  useEffect(() => { api.escMatrix().then(setEsc).catch(() => setEsc(null)); }, []);
  const bTypes = esc?.types || ESC_DEFAULT_TYPES;
  const M = setup?.masters || {};
  const machines = M.machines || [], plan = M.pmplan || [], spares = M.spareparts || [];
  const canFill = me?.role === 'admin' || (can?.fill || []).includes('breakdown');
  const read = useCallback(async () => {
    try {
      const j = await api.kpiRecs(['bdopen', 'breakdown', 'pm', 'spares'], addDays(today, -400), today);
      setRecs(j.rows || {});
      api.traceAndon().then((x) => setAndon((x.andon || []).filter((a) => a.type === 'Maintenance'))).catch(() => setAndon([]));
    } catch (x) { setMsg(`Not read: ${x.message}`); }
  }, [today]);
  useEffect(() => { read(); const t = setInterval(read, 30_000); return () => clearInterval(t); }, [read]);
  const save = async (c, row, ok) => {
    setBusy(true); setMsg('');
    try { await api.saveKpiRec(c, row); if (ok) setMsg(ok); await read(); return true; } catch (x) { setMsg(`Not saved: ${x.message}`); return false; } finally { setBusy(false); }
  };
  const mLine = (code) => String(machines.find((m) => m.code === code)?.line || LINE_IDS[0] || 1);
  const open = recs?.bdopen || [];
  const closedToday = (recs?.breakdown || []).filter((r) => r.date === today);
  const pmList = useMemo(() => pmStatus(plan, recs?.pm || [], today), [plan, recs, today]);
  const stock = useMemo(() => spareStock(recs?.spares || []), [recs]);
  const low = spares.filter((s) => (stock.get(s.code)?.stock ?? null) !== null && stock.get(s.code).stock <= Number(s.min));

  const closeTicket = async (t) => {
    const end = hm();
    const ok = await save('breakdown', { date: t.date, line: t.line, machine: t.machine, btype: t.btype || '', reason: t.reason, start: t.start, attend: t.attend || t.start, end, by2: t.by2 || me?.display || '', note: [t.station && `Station ${t.station}`, t.note].filter(Boolean).join(' · ') }, '');
    if (ok) { try { await api.delKpiRec('bdopen', t.id); } catch { /* stays open: shown again */ } if (t.andon) api.traceDo({ line: Number(t.line), station: t.station, do: 'andon', step: 'close', id: Number(t.andon) }).catch(() => {}); setMsg(`Ticket closed: ${t.machine} down ${spanMin(t.start, end) ?? 0} min.`); read(); }
  };

  if (setupErr) return <p className="rounded-lg bg-red-50 p-3 font-semibold text-red-800">{setupErr}</p>;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Maintenance system">
      {!fixedTab && <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 flex items-center gap-2 text-fs-20 font-extrabold text-dixon-navy"><Wrench size={20} aria-hidden /> Maintenance</h1>
        {TABS.map(([k, l, I]) => <button key={k} type="button" onClick={() => { setTab(k); setForm(null); }} className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold ${tab === k ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}><I size={14} aria-hidden /> {l}{k === 'bd' && open.length ? ` (${open.length})` : k === 'pm' && pmList.filter((p) => p.due).length ? ` (${pmList.filter((p) => p.due).length} due)` : k === 'sp' && low.length ? ` (${low.length} low)` : ''}</button>)}
      </div>}
      {msg && <p role="status" className={`text-fs-14 font-bold ${/^Not /.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</p>}
      {!recs ? <p className="text-slate-600">Reading…</p> : null}

      {recs && tab === 'bd' && (
        <section className="flex flex-col gap-3">
          {andon.length > 0 && (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
              <h2 className="mb-2 flex items-center gap-1.5 text-fs-15 font-extrabold text-amber-900"><BellRing size={16} aria-hidden /> Maintenance calls from the stations</h2>
              {andon.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2 border-t border-amber-200 py-1.5 text-fs-14">
                  <b>Line {a.line} · {a.station}</b><span>{a.esc?.mins ?? 0} min open · level {a.esc?.level ?? 0}</span>{a.note && <span className="text-slate-600">{a.note}</span>}
                  {canFill && !open.some((t) => String(t.andon) === String(a.id)) && (
                    <button type="button" className={`${btn} ml-auto h-9 bg-amber-600`} onClick={() => setForm({ line: String(a.line), station: a.station, machine: '', btype: bTypes[0]?.code || 'B1', reason: a.note || '', start: String(a.opened_at).slice(11, 16), andon: String(a.id) })}><Plus size={15} aria-hidden /> Make ticket</button>
                  )}
                </div>
              ))}
            </div>
          )}
          {canFill && !form && <button type="button" className={`${btn} w-fit bg-red-600`} onClick={() => setForm({ line: String(LINE_IDS[0] || 1), machine: '', btype: bTypes[0]?.code || 'B1', reason: '', start: hm(), station: '' })}><Plus size={16} aria-hidden /> New breakdown ticket</button>}
          {form && (
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
              <span className="flex flex-col text-fs-13 font-bold text-slate-700">Machine
                <PickOther value={form.machine} groups={machineGroups(machines, form.line)} placeholder="Machine" label="Machine" testid="mt-machine" width="100%" onChange={(v, k) => setForm({ ...form, machine: v, line: k ? mLine(v) : form.line })} />
              </span>
              <label className="flex flex-col text-fs-13 font-bold text-slate-700">Breakdown type
                <select className={inp} value={form.btype || ''} onChange={(e) => setForm({ ...form, btype: e.target.value })}>{bTypes.map((t) => <option key={t.code} value={t.code}>{t.code} · {t.label}</option>)}</select>
              </label>
              <label className="flex flex-col text-fs-13 font-bold text-slate-700">Problem<input className={inp} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. conveyor motor trip" /></label>
              <label className="flex flex-col text-fs-13 font-bold text-slate-700">Stopped at<input type="time" className={inp} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
              <label className="flex flex-col text-fs-13 font-bold text-slate-700">Line<select className={inp} value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })}>{LINE_IDS.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
              {!machines.length && <p className="text-fs-13 text-amber-800 sm:col-span-4">No machine list yet — add it on Maintenance → Machines & lists.</p>}
              <div className="flex gap-2 sm:col-span-4">
                <button type="button" disabled={busy || !form.machine || !form.reason.trim() || !form.start} className={`${btn} bg-red-600`} onClick={async () => { if (await save('bdopen', { date: today, line: Number(form.line), machine: form.machine, btype: form.btype || '', station: form.station || '', reason: form.reason, start: form.start, raisedBy: me?.display || '', andon: form.andon || '' }, 'Ticket raised.')) setForm(null); }}>Raise ticket</button>
                <button type="button" className="h-10 rounded-lg border border-slate-300 px-3 font-bold text-slate-700" onClick={() => setForm(null)}>Cancel</button>
              </div>
            </div>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <h2 className="mb-2 text-fs-15 font-extrabold text-slate-800">Open tickets ({open.length})</h2>
            {!open.length && <p className="text-fs-14 text-slate-600">No open breakdown.</p>}
            {open.map((t) => {
              const mins = t.date === today ? spanMin(t.start, hm()) : null;
              return (
                <div key={t.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 py-2 text-fs-14">
                  <span className={`rounded-full px-2 py-0.5 text-fs-12 font-extrabold ${t.attend ? 'bg-amber-100 text-amber-900' : 'bg-red-600 text-white'}`}>{t.attend ? 'Attended' : 'Waiting'}</span>
                  {t.btype && <span className="rounded px-1.5 text-fs-12 font-extrabold text-white" style={{ background: bTypes.find((x) => x.code === t.btype)?.color || '#475569' }}>{t.btype}</span>}
                  <b>{t.machine}</b><span>Line {t.line}{t.station ? ` · ${t.station}` : ''}</span>
                  {esc && mins != null && (() => { const st = escState(matrixFor(esc, t.line), t.btype || bTypes[0]?.code, mins); return st.level ? <span className="rounded px-1.5 text-fs-12 font-extrabold text-white" style={{ background: LEVEL_COLORS[Math.min(9, st.level - 1)] }}>Escalated L{st.level}</span> : null; })()}<span className="text-slate-700">{t.reason}</span>
                  <span className="text-slate-600">down since {t.start}{mins != null ? ` (${mins} min)` : ` (${dmy(t.date)})`}{t.attend ? ` · attended ${t.attend}${t.by2 ? ` by ${t.by2}` : ''}` : ''}</span>
                  {canFill && (
                    <span className="ml-auto flex gap-2">
                      {!t.attend && <button type="button" disabled={busy} className={`${btn} h-9 bg-slate-700`} onClick={() => save('bdopen', { ...t, attend: hm(), by2: me?.display || '' }, 'Attended.')}><Play size={14} aria-hidden /> Attend</button>}
                      <button type="button" disabled={busy} className={`${btn} h-9 bg-emerald-600`} onClick={() => closeTicket(t)}><Check size={14} aria-hidden /> Running again</button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <h2 className="mb-2 text-fs-15 font-extrabold text-slate-800">Closed today ({closedToday.length}) · {closedToday.reduce((a, r) => a + (spanMin(r.start, r.end) || 0), 0)} min down</h2>
            <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Line</th><th>Machine</th><th>Problem</th><th>Stopped</th><th>Attended</th><th>Running</th><th className="text-right">Down min</th><th className="text-right">Repair min</th></tr></thead>
              <tbody>{closedToday.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="py-1">{r.line}</td><td className="font-semibold">{r.machine}</td><td>{r.reason}</td><td>{r.start}</td><td>{r.attend || '—'}</td><td>{r.end}</td><td className="text-right font-bold">{spanMin(r.start, r.end) ?? '—'}</td><td className="text-right">{spanMin(r.attend || r.start, r.end) ?? '—'}</td></tr>)}</tbody></table>
          </div>
        </section>
      )}

      {recs && tab === 'pm' && (
        <section className="rounded-xl border border-slate-200 bg-white p-3">
          {canFill && <div className="mb-2 flex justify-end"><MntExcel kind="pm" list={plan} machines={machines} onDone={(t) => { setMsg(t); read(); }} /></div>}
          {!plan.length && <p className="text-fs-14 text-amber-800">No PM plan yet — add it on Maintenance → Entry, or with Export → Import.</p>}
          <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Machine</th><th>Task</th><th>Every</th><th>Last done</th><th>Next due</th><th>Status</th><th /></tr></thead>
            <tbody>{pmList.map((p, i) => (
              <tr key={i} className={`border-t border-slate-100 ${p.late ? 'bg-red-50' : p.due ? 'bg-amber-50' : ''}`}>
                <td className="py-1.5 font-semibold">{p.machine}</td><td>{p.task}</td><td>{p.freqDays} d</td><td>{dmy(p.last)}</td><td>{dmy(p.next)}</td>
                <td className={`font-bold ${p.late ? 'text-red-700' : p.due ? 'text-amber-700' : 'text-emerald-700'}`}>{p.late ? `Overdue ${p.late} d` : p.due ? 'Due today' : 'OK'}</td>
                <td className="text-right">{canFill && p.due && (form?.pm === i ? (
                  <span className="flex flex-wrap items-center justify-end gap-2">
                    {['Cleaning', 'Lubrication', 'Tightening', 'Electrical check', 'Safety check'].map((c) => <label key={c} className="inline-flex items-center gap-1 text-fs-12"><input type="checkbox" checked={!!form.checks?.[c]} onChange={(e) => setForm({ ...form, checks: { ...form.checks, [c]: e.target.checked } })} /> {c}</label>)}
                    <button type="button" disabled={busy} className={`${btn} h-9 bg-emerald-600`} onClick={async () => { if (await save('pm', { date: today, line: Number(mLine(p.machine)), machine: p.machine, task: p.task, status: 'Done', checks: Object.keys(form.checks || {}).filter((k) => form.checks[k]).join(', '), doneBy: me?.display || '' }, `PM done: ${p.machine} · ${p.task}.`)) setForm(null); }}><Check size={14} aria-hidden /> Done</button>
                  </span>) : <button type="button" className={`${btn} h-9 bg-blue-700`} onClick={() => setForm({ pm: i, checks: {} })}>Do PM</button>)}</td>
              </tr>))}</tbody></table>
        </section>
      )}

      {recs && tab === 'sp' && (
        <section className="rounded-xl border border-slate-200 bg-white p-3">
          {canFill && <div className="mb-2 flex justify-end"><MntExcel kind="spares" list={spares} stock={stock} machines={machines} line={LINE_IDS[0]} onDone={(t) => { setMsg(t); read(); }} /></div>}
          {!spares.length && <p className="text-fs-14 text-amber-800">No critical spares list yet — add them on Maintenance → Entry, or with Export → Import.</p>}
          <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Code</th><th>Spare</th><th>Machine</th><th className="text-right">Min</th><th className="text-right">Stock</th><th>Counted</th><th /></tr></thead>
            <tbody>{spares.map((s) => {
              const st = stock.get(s.code); const isLow = st && st.stock <= Number(s.min);
              return (
                <tr key={s.code} className={`border-t border-slate-100 ${isLow ? 'bg-red-50' : ''}`}>
                  <td className="py-1.5 font-semibold">{s.code}</td><td>{s.name}</td><td>{s.machine || '—'}</td><td className="text-right">{s.min} {s.uom || ''}</td>
                  <td className={`text-right font-bold ${isLow ? 'text-red-700' : ''}`}>{st ? st.stock : '—'}{isLow ? ' · reorder' : ''}</td><td>{st?.date ? dmy(st.date) : 'never'}</td>
                  <td className="text-right">{canFill && (form?.sp === s.code ? (
                    <span className="flex items-center justify-end gap-2">
                      <select className={`${inp} h-9`} value={form.move} onChange={(e) => setForm({ ...form, move: e.target.value })}>{['In', 'Out', 'Count'].map((x) => <option key={x}>{x}</option>)}</select>
                      <input type="number" min="0" className={`${inp} h-9 w-24 text-right`} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} aria-label="Qty" />
                      <button type="button" disabled={busy || !(Number(form.qty) >= 0) || form.qty === ''} className={`${btn} h-9 bg-emerald-600`} onClick={async () => {
                        const q = Number(form.qty), cur = st?.stock || 0;
                        const nw = form.move === 'In' ? cur + q : form.move === 'Out' ? Math.max(0, cur - q) : q;
                        if (await save('spares', { date: today, line: Number(st?.line || mLine(s.machine)), part: s.code, stock: nw, move: form.move, mqty: q }, `${s.code}: stock ${nw}.`)) setForm(null);
                      }}>Save</button>
                    </span>) : <button type="button" className={`${btn} h-9 bg-blue-700`} onClick={() => setForm({ sp: s.code, move: 'In', qty: '' })}>In / Out / Count</button>)}</td>
                </tr>);
            })}</tbody></table>
        </section>
      )}
      {!canFill && <p className="text-fs-13 text-slate-500">This login can see; the admin can allow it to fill (Users &amp; logins: fill entries + the Maintenance page).</p>}
    </div>
  );
}
