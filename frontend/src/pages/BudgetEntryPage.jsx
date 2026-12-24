import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Copy, Plus, Save, Trash2, UserCog, Users } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { serverToday } from '../utils/serverTime';
import { BUDGET_SEED } from '../utils/budget';
import { rowTime } from '../utils/budgetActual';
import DeptPeople from '../components/DeptPeople';
import { deptHeads, rowsFromPeople } from '../utils/deptPeople';

/**
 * Manpower entry (16-12-2026, plant: "har department se har manpower, line start / ending time dalwana hai supervisor se"):
 * the supervisor of a department writes the day's people of each category with their start and end time — a category
 * whose people worked different times takes more rows. Normal hours (up to 8) and OT are worked out (lunch 13:00–13:30 out).
 * Saved per day and department (api/budget.php, action entry); Budget vs actual reads it live.
 * 24-12-2026: a second tab "Department people" keeps who works in which department (Excel import with preview, by hand);
 * the day's entry can be filled from the people of the department.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-14';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700';
const addDay = (d, k) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const h2 = (m) => (m ? `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}` : '—');
const DEF = { start: '09:00', end: '17:30' };

export default function BudgetEntryPage() {
  const me = useAuth() || {};
  const today = serverToday();
  const [date, setDate] = useState(today);
  const [depts, setDepts] = useState(null);
  const [dept, setDept] = useState('');
  const [entries, setEntries] = useState({});
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState('entry');
  const [people, setPeople] = useState({});
  const [plog, setPlog] = useState([]);

  const month = date.slice(0, 7);
  useEffect(() => {
    let on = true;
    api.budgetDepts(month).then((j) => { if (!on) return; setDepts(j?.depts?.length ? j.depts : BUDGET_SEED.depts.map((d) => ({ id: d.id, name: d.name, plant: d.plant, cats: d.cols.map((c) => c.label), qty: d.cols.map((c) => Number(c.qty) || 0) }))); })
      .catch((e) => { if (on) { setDepts([]); setMsg({ ok: false, text: `Departments not read: ${e.message}` }); } });
    return () => { on = false; };
  }, [month]);
  useEffect(() => { api.budgetPeople().then((j) => { setPeople(j?.people || {}); setPlog(j?.log || []); }).catch(() => {}); }, []);
  const load = () => api.budgetEntries(addDay(date, -40), date).then((j) => setEntries(j?.entries || {})).catch((e) => setMsg({ ok: false, text: `Entries not read: ${e.message}` }));
  useEffect(() => { load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  // the department of the login (its Department in Users) when it is one of the budget's
  useEffect(() => {
    if (!depts?.length || dept) return;
    const mine = depts.find((d) => me.dept && d.name.trim().toLowerCase() === String(me.dept).trim().toLowerCase());
    setDept((mine || depts[0]).id);
  }, [depts]); // eslint-disable-line react-hooks/exhaustive-deps
  const D = depts?.find((d) => d.id === dept) || null;
  const saved = entries[`${date}|${dept}`] || null;
  // the form: the saved entry of the day, else the categories of the department (empty people)
  useEffect(() => {
    if (!D) return;
    setRows(saved ? saved.rows.map((r) => ({ ...r, qty: String(r.qty) })) : D.cats.filter(Boolean).map((c) => ({ cat: c, qty: '', ...DEF })));
    setNote(saved?.note || ''); setDirty(false);
  }, [dept, date, saved?.at, D?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMsg(null); }, [dept, date]);
  const lastOf = useMemo(() => Object.values(entries).filter((e) => e.dept === dept && e.date < date).sort((a, b) => b.date.localeCompare(a.date))[0] || null, [entries, dept, date]);
  const set = (i, k, v) => { setRows((l) => l.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setDirty(true); };
  const tot = rows.reduce((o, r) => { const q = Number(r.qty) || 0; const t = rowTime(r); return { q: o.q + q, n: o.n + q * t.normal, ot: o.ot + q * t.ot }; }, { q: 0, n: 0, ot: 0 });
  const change = (d) => { if (dirty && !window.confirm('Not saved — leave this entry?')) return; setDate(d); };
  const save = async () => {
    const bad = rows.find((r) => Number(r.qty) > 0 && (!r.start || !r.end));
    if (bad) { setMsg({ ok: false, text: `Write the start and end time of ${bad.cat || 'every row'}.` }); return; }
    setMsg({ ok: true, text: 'Saving…' });
    try {
      await api.budgetPost({ action: 'entry', date, dept, deptName: D?.name || '', rows: rows.map((r) => ({ cat: r.cat, qty: Number(r.qty) || 0, start: r.start, end: r.end })).filter((r) => r.qty > 0), note });
      await load(); setDirty(false);
      setMsg({ ok: true, text: `Saved · ${D?.name} · ${dmy(date)} · ${tot.q} people` });
    } catch (e) { setMsg({ ok: false, text: `Not saved: ${e.message}` }); }
  };
  if (!depts) return <div className="p-4 text-fs-13 text-slate-500">Loading…</div>;
  const doneToday = depts.filter((d) => entries[`${date}|${d.id}`]);
  const ph = D ? deptHeads(people, D.id) : { total: 0, cats: {} };
  const nOpen = Object.values(people).filter((p) => p.act !== false && (!p.bd || !depts.some((d) => d.id === p.bd))).length;
  const tabBtn = (k, icon, label, extra) => (
    <button type="button" onClick={() => { if (k !== tab && dirty && !window.confirm('Not saved — leave this entry?')) return; setTab(k); }} data-testid={`bde-tab-${k}`}
      className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-fs-14 font-bold" style={tab === k ? { background: '#1F3864', color: '#fff', borderColor: '#1F3864' } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>
      {icon}{label}{extra}</button>);

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdentry">
      <div className="flex flex-wrap gap-2">
        {tabBtn('entry', <ClipboardList size={16} />, 'Daily entry')}
        {tabBtn('people', <UserCog size={16} />, 'Department people', <span className="ml-1 rounded px-1.5 text-fs-12" style={{ background: tab === 'people' ? 'rgba(255,255,255,.2)' : '#F1F5F9' }}>{Object.values(people).filter((p) => p.act !== false).length}</span>)}
        {nOpen > 0 && <span className="self-center rounded bg-red-100 px-2 py-1 text-fs-12 font-bold text-red-800">{nOpen} people without a department</span>}
      </div>
      {tab === 'people' ? <DeptPeople depts={depts} people={people} setPeople={setPeople} log={plog} setLog={setPlog} /> : (<>
      <section className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-2 flex items-center gap-2 text-fs-16 font-extrabold" style={{ color: '#1F3864' }}><Users size={18} /> Manpower entry</div>
        <label><span className={lbl}>Date</span>
          <span className="flex items-center gap-1">
            <button type="button" onClick={() => change(addDay(date, -1))} className="grid h-9 w-8 place-items-center rounded-md border border-slate-300 bg-white" aria-label="Day before"><ChevronLeft size={16} /></button>
            <input type="date" value={date} max={today} onChange={(e) => e.target.value && change(e.target.value)} className={`${inp} w-auto`} data-testid="bde-date" />
            <button type="button" disabled={date >= today} onClick={() => change(addDay(date, 1))} className="grid h-9 w-8 place-items-center rounded-md border border-slate-300 bg-white disabled:opacity-40" aria-label="Day after"><ChevronRight size={16} /></button>
          </span></label>
        <label style={{ flex: '1 1 280px' }}><span className={lbl}>Department</span>
          <select value={dept} onChange={(e) => { if (dirty && !window.confirm('Not saved — leave this entry?')) return; setDept(e.target.value); }} className={inp} data-testid="bde-dept">
            {depts.map((d) => <option key={d.id} value={d.id}>{entries[`${date}|${d.id}`] ? '✓ ' : ''}{d.name}</option>)}
          </select></label>
        <span className="rounded-md px-2 py-1 text-fs-13 font-bold" style={{ background: doneToday.length === depts.length ? '#DCFCE7' : '#FEF3C7', color: doneToday.length === depts.length ? '#166534' : '#92400E' }} data-testid="bde-count">{doneToday.length} of {depts.length} departments written</span>
      </section>
      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="bde-msg">{msg.text}</div>}

      {D && (
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <b className="text-fs-15" style={{ color: '#1F3864' }}>{D.name}</b>
            {saved ? <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-fs-12 font-bold text-emerald-800"><CheckCircle2 size={13} /> saved by {saved.by} · {String(saved.at).slice(11, 16)}</span> : <span className="rounded bg-amber-50 px-2 py-0.5 text-fs-12 font-bold text-amber-800">not written yet</span>}
            {dirty && <span className="rounded bg-amber-100 px-2 py-0.5 text-fs-12 font-bold text-amber-800">Not saved</span>}
            {ph.total > 0 && <button type="button" onClick={() => { setRows(rowsFromPeople(people, D.id, D.cats, DEF)); setDirty(true); }} className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 text-fs-12 font-bold text-emerald-800" title={Object.entries(ph.cats).map(([c, v]) => `${c} ${v}`).join(' · ')} data-testid="bde-frompeople"><Users size={13} /> From people list · {ph.total}</button>}
            {!saved && lastOf && <button type="button" onClick={() => { setRows(lastOf.rows.map((r) => ({ ...r, qty: String(r.qty) }))); setDirty(true); }} className={`${ph.total > 0 ? '' : 'ml-auto '}inline-flex h-8 items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 text-fs-12 font-bold text-blue-800`} data-testid="bde-copy"><Copy size={13} /> Same as {dmy(lastOf.date)}</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" style={{ minWidth: 760 }}>
              <thead><tr>{['Category', 'People', 'Start', 'End', 'Worked', 'Normal', 'OT', ''].map((h, k) => <th key={k} className={`${th} ${k >= 4 && k <= 6 ? 'text-right' : ''}`} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => { const t = rowTime(r); return (
                  <tr key={i} className="border-b border-slate-100" data-testid="bde-row">
                    <td className="px-1.5 py-1" style={{ width: 220 }}><select value={r.cat} onChange={(e) => set(i, 'cat', e.target.value)} className={inp} aria-label={`Category row ${i + 1}`}>{[...new Set([...D.cats.filter(Boolean), r.cat].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}</select></td>
                    <td className="px-1.5 py-1" style={{ width: 110 }}><input type="number" min="0" inputMode="numeric" value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} className={`${inp} text-right font-mono font-bold`} aria-label={`People ${r.cat}`} data-testid={`bde-qty-${i}`} /></td>
                    <td className="px-1.5 py-1" style={{ width: 130 }}><input type="time" value={r.start} onChange={(e) => set(i, 'start', e.target.value)} className={`${inp} font-mono`} aria-label={`Start ${r.cat}`} /></td>
                    <td className="px-1.5 py-1" style={{ width: 130 }}><input type="time" value={r.end} onChange={(e) => set(i, 'end', e.target.value)} className={`${inp} font-mono`} aria-label={`End ${r.cat}`} data-testid={`bde-end-${i}`} /></td>
                    <td className="px-2 py-1 text-right font-mono text-fs-13">{h2(t.work)}</td>
                    <td className="px-2 py-1 text-right font-mono text-fs-13">{h2(t.normal)}</td>
                    <td className={`px-2 py-1 text-right font-mono text-fs-13 font-bold ${t.ot ? 'text-amber-700' : 'text-slate-400'}`}>{h2(t.ot)}</td>
                    <td className="px-1 py-1 text-center"><button type="button" onClick={() => { setRows((l) => l.filter((_, j) => j !== i)); setDirty(true); }} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700" aria-label={`Remove row ${i + 1}`}><Trash2 size={15} /></button></td>
                  </tr>); })}
                <tr className="bg-slate-50"><td className="px-2 py-1.5 font-extrabold">Total</td><td className="px-2 py-1.5 text-right font-mono font-extrabold" data-testid="bde-total">{tot.q}</td><td colSpan={3} /><td className="px-2 py-1.5 text-right font-mono font-bold">{h2(tot.n)} man-h</td><td className="px-2 py-1.5 text-right font-mono font-bold text-amber-700">{h2(tot.ot)} OT</td><td /></tr>
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { setRows((l) => [...l, { cat: D.cats[0] || '', qty: '', ...DEF }]); setDirty(true); }} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><Plus size={14} /> Row (other timing)</button>
            <input value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} placeholder="Note (optional)" className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" style={{ flex: '1 1 260px' }} aria-label="Note" />
            <button type="button" onClick={save} className="ml-auto inline-flex h-10 items-center gap-1 rounded-lg px-5 text-fs-14 font-bold text-white" style={{ background: '#1F3864' }} data-testid="bde-save"><Save size={16} /> Save</button>
          </div>
        </section>
      )}

      <section className={card}>
        <div className="mb-1 text-fs-13 font-extrabold" style={{ color: '#1F3864' }}>{dmy(date)} · departments</div>
        <div className="flex flex-wrap gap-1.5">
          {depts.map((d) => { const e = entries[`${date}|${d.id}`]; const q = e ? e.rows.reduce((a, r) => a + (Number(r.qty) || 0), 0) : null; return (
            <button key={d.id} type="button" onClick={() => setDept(d.id)} className="rounded-md border px-2 py-1 text-left text-fs-12 font-semibold" style={e ? { borderColor: '#86EFAC', background: '#F0FDF4', color: '#166534' } : { borderColor: '#FCD34D', background: '#FFFBEB', color: '#92400E' }}>
              {d.name}{e ? ` · ${q}` : ' · —'}</button>); })}
        </div>
      </section>
      </>)}
    </div>
  );
}
