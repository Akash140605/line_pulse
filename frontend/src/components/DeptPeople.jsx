import { ddt } from '../utils/fmt';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Calculator, CalendarDays, CheckCircle2, ClipboardPaste, Database, Download, FileUp, History, Pencil, Search, ShieldCheck, UserMinus, UserPlus, UserCheck, Users, X } from 'lucide-react';
import { api } from '../api';
import { readSheetFile, parseDelimited } from '../utils/sheetRead';
import { readPeopleSheet, importPreview, importRecords, deptHeads, peopleSheetRows, PEOPLE_CATS, listFromAttendance, peopleCost, transfersOf, plantDepts, payCode } from '../utils/deptPeople';
import { unpackPersons, partialOf } from '../utils/attendance';
import { PartialNote } from './BudgetHead';
import { misPersons } from '../utils/mis';
import useMis from './useMis';
import { hrRates, rulesPersons } from '../utils/shiftRules';
import { monthLabel } from '../utils/budget';
import { planFor } from './useBudgetAtt';
import { serverToday } from '../utils/serverTime';
import AttRegister from './AttRegister';
import { DeptAccess, TransferAsk, TransferRequests } from './DeptFlow';
import { ConfirmPopup } from './Popup';
import { i0 as nf0, f1 as nf1 } from '../utils/fmt';

/**
 * Department people (24-12-2026, plant: "har department me jo jo hain unki details bhi to dalni pdhegi … upload kren sheet to apni
 * apni jgh chle jayenge but manual bhi manage … pehli bar import excel preview … jo reh jayenge unko manual department ka option").
 * The people of every budget department: import an Excel (preview first: new / moved / changed / left / not placed, each row's
 * department can be chosen before saving), download the list (it reads back), add / edit / move / mark left by hand.
 * 26-12-2026 (the plant's own list: S.NO · PAY CODE · NAME · F/H NAME · COMPANY · DEPT · DOJ, 534 people, sent as pasted cells):
 *   · the cells can be pasted (Upload sheet → Paste from Excel) — the same preview follows
 *   · the department in the plant's words (LINE-1, Logistics, App Store …) is kept with the person and shown; a person not
 *     placed is offered the departments of that name first (Logistics → Logistics L1 / L2 / the warehouses), and the list can
 *     be narrowed to one plant department (tick all → Move)
 *   · a pay code typed as a number is written with 6 digits, as the attendance sheet writes it (12345 → 012345)
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-9 rounded-md border border-slate-300 px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold';
const ST = {
  new: ['New', '#DBEAFE', '#1E40AF'], moved: ['Moved', '#EDE9FE', '#5B21B6'], changed: ['Details changed', '#FEF3C7', '#92400E'],
  back: ['Back (was left)', '#DCFCE7', '#166534'], gone: ['Left (in sheet)', '#FEE2E2', '#991B1B'], same: ['No change', '#F1F5F9', '#475569'],
};
const HOW = { sheet: 'from sheet', kept: 'as before', rule: 'by rule', '': '' };
const PAGE = 250;

function DeptSelect({ value, onChange, depts, options, disabled, testid }) {
  const first = (options || []).map((id) => depts.find((d) => d.id === id)).filter(Boolean);
  return (
    <select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} data-testid={testid}
      className={`${inp} w-full min-w-[190px] ${value ? '' : 'border-red-400 bg-red-50 font-bold text-red-800'}`} aria-label="Budget department">
      <option value="">— choose department —</option>
      {first.length > 0 && <optgroup label="Suggested">{first.map((d) => <option key={`s${d.id}`} value={d.id}>{d.name}</option>)}</optgroup>}
      <optgroup label="All departments">{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>
    </select>
  );
}

function PersonForm({ init, depts, onSave, onClose, busy }) {
  const [f, setF] = useState(init);
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const isNew = !init.code;
  const ok = String(f.code || '').trim() && String(f.name || '').trim();
  // 26-12-2026: a new pay code is kept as the attendance sheet writes it (6 digits), so the same person is one record
  const code6 = isNew ? payCode(f.code) : String(f.code || '').trim();
  const fam = useMemo(() => (f.pd ? plantDepts(f.pd, depts).map((d) => d.id) : []), [f.pd, depts]);
  return (
    <div className={`${card} border-blue-300`} data-testid="dp-form">
      <div className="mb-2 flex items-center gap-2"><b className="text-fs-14" style={{ color: '#1F3864' }}>{isNew ? 'Add person' : `Edit ${init.code}`}</b>
        <button type="button" onClick={onClose} className="ml-auto grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" aria-label="Close"><X size={16} /></button></div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {[['code', 'PAYCODE *'], ['name', 'Name *'], ['company', 'Company'], ['desig', 'Designation'], ['pd', 'Plant department'], ['dept', 'Sheet DEPT'], ['sub', 'Sheet SUB-DEPT'], ['doj', 'Date of joining']].map(([k, l]) => (
          <label key={k}><span className="block text-fs-11 font-bold uppercase text-slate-500">{l}</span>
            <input value={f[k] || ''} disabled={k === 'code' && !isNew} onChange={(e) => set(k, e.target.value)} className={`${inp} w-full`} data-testid={`dp-f-${k}`}
              placeholder={k === 'pd' ? 'e.g. LINE-1, Logistics, App Store' : undefined} maxLength={k === 'pd' ? 40 : undefined} />
            {k === 'code' && isNew && code6 !== String(f.code || '').trim() && <span className="block text-fs-11 text-slate-500" data-testid="dp-f-code6">kept as <b className="font-mono">{code6}</b> (6 digits, as the attendance sheet)</span>}</label>))}
        <label><span className="block text-fs-11 font-bold uppercase text-slate-500">Category</span>
          <select value={f.cat || 'Unskilled'} onChange={(e) => set('cat', e.target.value)} className={`${inp} w-full`}>{PEOPLE_CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label style={{ gridColumn: 'span 2' }}><span className="block text-fs-11 font-bold uppercase text-slate-500">Budget department</span>
          <DeptSelect value={f.bd} disabled={!isNew && !!init.bd} onChange={(v) => set('bd', v)} depts={depts} options={fam} testid="dp-f-bd" />{!isNew && init.bd ? <span className="block text-fs-11 text-slate-500">Another department: use Transfer (⇄)</span> : null}</label>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button>
        <button type="button" disabled={!ok || busy} onClick={() => onSave({ ...f, code: code6, name: String(f.name).trim() })} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-f-save">Save person</button>
      </div>
    </div>
  );
}


/** 24-12-2026 (plant: "ek tab jisme calculation ho unke OT hour cost bagera"): the month's punches × the people list × budget rates */
function CostTab({ people, depts, name }) {
  const [month, setMonth] = useState(serverToday().slice(0, 7));
  const [months, setMonths] = useState([]);
  const [persons, setPersons] = useState(null);
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState('');
  const [by, setBy] = useState('dept');
  const [fd, setFd] = useState('');
  const [rules, setRules] = useState(null);
  const [mis] = useMis(month);
  useEffect(() => { api.budgetRules().then((j) => setRules(j?.rules || null)).catch(() => {}); }, []);
  useEffect(() => { api.budgetAttMonths().then((j) => { const ms = j?.months || []; setMonths(ms); if (ms.length && !ms.includes(month)) setMonth(ms[ms.length - 1]); }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPersons(null); setErr('');
    api.budgetAttP(month).then((j) => setPersons(unpackPersons(j.rows, j.dates))).catch((e) => { setPersons([]); setErr(e.message || String(e)); });
    api.budget().then((j) => setPlan(planFor(j.doc || { months: {} }, month))).catch((e) => setErr(e.message || String(e)));
  }, [month]);
  const hr = useMemo(() => (plan ? hrRates(rules, plan.pct) : null), [plan, rules]);
  const rateFor = (cat, bd, cadre) => (hr ? hr(cat, cadre) : null);   // 26-12-2026: the HR rate of the person's cadre (Shift & wage rules)
  const partial = useMemo(() => partialOf(persons), [persons]);   // 28-12-2026: a day without its OUT punches is not summed
  const rows = useMemo(() => { if (!persons || !plan || mis === undefined) return []; const no = new Set(partial.map((x) => x.date)); const ps = no.size ? persons.map((p) => ({ ...p, x: Object.fromEntries(Object.entries(p.x || {}).filter(([d]) => !no.has(d))) })) : persons;
    return peopleCost(mis ? misPersons(ps, { month, people, mis }) : rulesPersons(ps, rules), people, rateFor); }, [persons, plan, people, rules, mis, partial]); // eslint-disable-line react-hooks/exhaustive-deps
  const D = useMemo(() => { const m = new Map(); for (const r of rows) { const k = r.bd || ''; const o = m.get(k) || { bd: k, n: 0, days: 0, ot: 0, wage: 0, otRs: 0 }; o.n += 1; o.days += r.days; o.ot += r.ot; o.wage += r.wage; o.otRs += r.otRs; m.set(k, o); } const ix = (bd) => { const i = depts.findIndex((d) => d.id === bd); return i < 0 ? 999 : i; }; return [...m.values()].sort((a, b) => ix(a.bd) - ix(b.bd)); }, [rows, depts]);
  const T = rows.reduce((a, r) => ({ n: a.n + 1, days: a.days + r.days, ot: a.ot + r.ot, wage: a.wage + r.wage, otRs: a.otRs + r.otRs }), { n: 0, days: 0, ot: 0, wage: 0, otRs: 0 });
  const nm = (bd) => (bd ? name[bd] || bd : 'Not placed');
  const shown = rows.filter((r) => !fd || (r.bd || '') === (fd === '-' ? '' : fd)).sort((a, b) => b.total - a.total);
  const excel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(D.map((o) => ({ Department: nm(o.bd), People: o.n, 'Paid days': +o.days.toFixed(1), 'Normal h': +(o.days * 8).toFixed(1), 'OT hours': +o.ot.toFixed(1), 'Wage ₹': Math.round(o.wage), 'OT ₹': Math.round(o.otRs), 'Total ₹': Math.round(o.wage + o.otRs) }))), 'By department');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shown.map((r) => ({ PAYCODE: r.code, NAME: r.name, Department: nm(r.bd), Category: r.cat, Present: r.pres, Absent: r.abs, 'Paid days': +r.days.toFixed(1), 'OT hours': +r.ot.toFixed(1), 'Day wage ₹': +r.dayWage.toFixed(2), 'OT ₹ / h': +r.otHr.toFixed(2), 'Wage ₹': Math.round(r.wage), 'OT ₹': Math.round(r.otRs), 'Total ₹': Math.round(r.total) }))), 'By person');
    XLSX.writeFile(wb, `OT and cost ${month}.xlsx`);
  };
  return (
    <div className="flex flex-col gap-3" data-testid="dp-cost">
      <section className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-auto"><b className="text-fs-15" style={{ color: '#1F3864' }}>OT hours & cost</b>
          <div className="text-fs-12 text-slate-500">{mis ? "Wages and OT as HR's MIS: every person's own BASIC, days and OT hours, in the department of the list." : "The month's attendance (uploaded sheet) by the shift rules (punches) × each person's department in the list × the HR rate of the person's cadre (Shift & wage rules)."}</div></div>
        <label className="text-fs-11 font-bold uppercase text-slate-500">Month<select value={month} onChange={(e) => setMonth(e.target.value)} className={`${inp} block`} data-testid="dp-cost-month">{[...new Set([month, ...months])].sort().reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <div className="flex gap-1">{[['dept', 'By department'], ['person', 'By person']].map(([k, l]) => <button key={k} type="button" onClick={() => setBy(k)} className={`${btn} h-8 ${by === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>)}</div>
        <button type="button" onClick={excel} disabled={!rows.length} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800 disabled:opacity-50`}><Download size={14} /> Export</button>
      </section>
      {err && <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{/403/.test(err) || /admin/i.test(err) ? 'The ₹ figures need a login with Budget vs actual (the budget rates).' : `Not read: ${err}`}</div>}
      {persons && !persons.length && !err && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">No attendance sheet uploaded for {monthLabel(month)} yet (Budget vs actual → upload the attendance sheet).</div>}
      <PartialNote days={partial} here />
      {rows.length > 0 && (
        <section className={card}>
          <div className="mb-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {[['People', nf0(T.n)], ['Paid days', nf1(T.days)], ['OT hours', nf1(T.ot)], ['Wage ₹', nf0(T.wage)], ['OT ₹', nf0(T.otRs)], ['Total ₹', nf0(T.wage + T.otRs)]].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-11 font-bold uppercase text-slate-500">{l}</div><div className="font-mono text-fs-20 font-extrabold" style={{ color: '#1F3864' }}>{v}</div></div>))}
          </div>
          {by === 'dept' ? (
            <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="dp-cost-dept">
              <thead><tr>{['Department', 'People', 'Paid days', 'Normal h', 'OT hours', 'Wage ₹', 'OT ₹', 'Total ₹'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{D.map((o) => (
                <tr key={o.bd || '-'} className={`border-b border-slate-100 hover:bg-slate-50 ${o.bd ? '' : 'text-red-700'}`} style={{ cursor: 'pointer' }} onClick={() => { setFd(o.bd || '-'); setBy('person'); }}>
                  <td className="px-2 py-1.5 font-semibold">{nm(o.bd)}</td><td className="px-2 py-1.5 text-right font-mono">{o.n}</td><td className="px-2 py-1.5 text-right font-mono">{nf1(o.days)}</td>
                  <td className="px-2 py-1.5 text-right font-mono">{nf1(o.days * 8)}</td>
                  <td className="px-2 py-1.5 text-right font-mono font-bold">{nf1(o.ot)}</td><td className="px-2 py-1.5 text-right font-mono">{nf0(o.wage)}</td><td className="px-2 py-1.5 text-right font-mono">{nf0(o.otRs)}</td><td className="px-2 py-1.5 text-right font-mono font-extrabold">{nf0(o.wage + o.otRs)}</td>
                </tr>))}</tbody>
            </table><div className="mt-1 text-fs-11 text-slate-500">Click a department for its people · paid days: present 1, half day ½, punch missing 1 · not placed = not in the people list or no department yet (rate of the category in the budget)</div></div>
          ) : (
            <div className="overflow-x-auto">
              <div className="mb-2 flex items-center gap-2"><select value={fd} onChange={(e) => setFd(e.target.value)} className={inp} aria-label="Department"><option value="">All departments</option><option value="-">Not placed</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><span className="text-fs-12 text-slate-500">{shown.length} people</span></div>
              <table className="w-full border-collapse text-fs-13" style={{ minWidth: 1000 }} data-testid="dp-cost-person">
                <thead><tr>{['PAYCODE', 'Name', 'Department', 'Category', 'Present', 'Absent', 'Paid days', 'OT h', '₹ / day', 'OT ₹ / h', 'Wage ₹', 'OT ₹', 'Total ₹'].map((h, i) => <th key={h} className={`${th} ${i > 3 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{shown.slice(0, 600).map((r) => (
                  <tr key={r.code} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-2 py-1 font-mono text-fs-12">{r.code}</td><td className="px-2 py-1 font-semibold">{r.name}</td><td className={`px-2 py-1 text-fs-12 ${r.bd ? '' : 'font-bold text-red-700'}`}>{nm(r.bd)}</td><td className="px-2 py-1 text-fs-12">{r.cat}</td>
                    <td className="px-2 py-1 text-right font-mono">{r.pres}</td><td className="px-2 py-1 text-right font-mono">{r.abs}</td><td className="px-2 py-1 text-right font-mono">{nf1(r.days)}</td><td className="px-2 py-1 text-right font-mono font-bold">{nf1(r.ot)}</td>
                    <td className="px-2 py-1 text-right font-mono">{nf0(r.dayWage)}</td><td className="px-2 py-1 text-right font-mono">{nf1(r.otHr)}</td><td className="px-2 py-1 text-right font-mono">{nf0(r.wage)}</td><td className="px-2 py-1 text-right font-mono">{nf0(r.otRs)}</td><td className="px-2 py-1 text-right font-mono font-extrabold">{nf0(r.total)}</td>
                  </tr>))}</tbody>
              </table>
            </div>)}
        </section>)}
    </div>
  );
}

export default function DeptPeople({ depts, people, setPeople, log, setLog, admin = false, readPeople = () => {} }) {
  // 26-12-2026: the departments' part — transfer requests and the days they checked
  const [flow, setFlow] = useState({ reqs: [], checks: {} });
  useEffect(() => { api.budgetFlow().then((j) => setFlow({ reqs: j.reqs || [], checks: j.checks || {} })).catch(() => {}); }, []);
  const waiting = flow.reqs.filter((r) => r.status === 'wait').length;
  const [q, setQ] = useState('');
  const [fd, setFd] = useState('all');
  const [showLeft, setShowLeft] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const [moveTo, setMoveTo] = useState('');
  const [pv, setPv] = useState(null);          // import preview { file, rows, left, n }
  const [pvF, setPvF] = useState('all');
  const [markLeft, setMarkLeft] = useState(true);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [grp, setGrp] = useState('');
  const [sub, setSub] = useState('register');   // register · list · moves · access · cost · upload (26-12-2026: opens on the attendance)
  const [cf, setCf] = useState(null);       // the yes / no popup
  const [tr, setTr] = useState(null);       // people to transfer
  const [attMonths, setAttMonths] = useState([]);
  const [attM, setAttM] = useState('');
  useEffect(() => { api.budgetAttMonths().then((j) => { const ms = j?.months || []; setAttMonths(ms); setAttM(ms[ms.length - 1] || ''); }).catch(() => {}); }, []);
  const lastClick = useRef(-1);
  const fileRef = useRef(null);
  const [paste, setPaste] = useState('');   // 26-12-2026: cells pasted from Excel (the plant's own list)
  const name = useMemo(() => Object.fromEntries(depts.map((d) => [d.id, d.name])), [depts]);
  useEffect(() => { setSel(new Set()); setLimit(PAGE); lastClick.current = -1; }, [fd, q, showLeft, pv, pvF, grp]);
  useEffect(() => { setGrp(''); }, [pv?.file, fd, pvF]);

  const all = useMemo(() => Object.values(people || {}), [people]);
  const working = all.filter((p) => p.act !== false);
  const open = working.filter((p) => !p.bd || !name[p.bd]);
  const nLeft = all.length - working.length;

  const save = async (set, what) => {
    setBusy(true); setMsg({ ok: true, text: 'Saving…' });
    try {
      let j = null;
      for (let i = 0; i < set.length; i += 1500) j = await api.budgetPost({ action: 'people', set: set.slice(i, i + 1500), what });
      setPeople(j?.people || {}); setLog(j?.log || []);
      setMsg({ ok: true, text: `Saved · ${what}` }); return true;
    } catch (e) { setMsg({ ok: false, text: `Not saved: ${e.message}` }); return false; } finally { setBusy(false); }
  };

  const onFile = async (f) => {
    if (!f) return;
    setMsg(null);
    try {
      const list = readPeopleSheet(await readSheetFile(f));
      const p = importPreview(list, people, depts);
      setPv({ file: f.name, ...p }); setPvF(p.n.open ? 'open' : 'all'); setMarkLeft(true); setSub('upload');
    } catch (e) { setMsg({ ok: false, text: `Sheet not read: ${e.message}` }); }
    if (fileRef.current) fileRef.current.value = '';
  };
  // 26-12-2026 (the plant sent its list as pasted cells): the same preview from cells pasted from Excel
  const fromPaste = () => {
    setMsg(null);
    try {
      const rows = parseDelimited(paste);
      if (!rows.length) throw new Error('nothing pasted');
      const list = readPeopleSheet(rows);
      const p = importPreview(list, people, depts);
      // a pasted list is often a part of the plant (one department's people): nobody is marked left unless ticked
      setPv({ file: 'pasted list', ...p }); setPvF(p.n.open ? 'open' : 'all'); setMarkLeft(false); setSub('upload'); setPaste('');
    } catch (e) { setMsg({ ok: false, text: `Pasted cells not read: ${e.message} — copy the cells in Excel with their heading row (PAY CODE, NAME, DEPT …) and paste them.` }); }
  };
  const moves = useMemo(() => transfersOf(people), [people]);
  const goSub = (k) => { if (k === sub) return; if (pv && !window.confirm('Leave the import preview? Nothing of it is saved.')) return; setPv(null); setSub(k); };
  const fromAttendance = async () => {
    if (!attM) return;
    setMsg({ ok: true, text: `Reading the attendance sheet of ${attM}…` });
    try {
      const j = await api.budgetAttP(attM);
      const list = listFromAttendance(unpackPersons(j.rows, j.dates));
      if (!list.length) throw new Error('nobody in that sheet');
      const p = importPreview(list, people, depts);
      setSub('upload'); setPv({ file: `attendance ${attM}`, ...p }); setPvF(p.n.open ? 'open' : 'all'); setMarkLeft(false); setMsg(null);
    } catch (e) { setMsg({ ok: false, text: `Attendance not read: ${e.message}` }); }
  };
  // 26-12-2026 (plant: "jis department me jayega wahan receive bhi karna padega"): a placed person changes department only by a
  // transfer the other department receives; somebody not placed yet is placed at once
  const askTransfer = (list, to = '') => setTr({ list: list.map((p) => ({ code: p.code, name: p.name, now: name[p.bd] ? p.bd : '' })), to });
  const placeOrAsk = (list, to) => {
    const placed = list.filter((p) => name[p.bd]);
    if (placed.length) { askTransfer(list, to); return; }
    save(list.map((p) => ({ code: p.code, bd: to })), `${list.length === 1 ? `${list[0].code} ${list[0].name}` : `${list.length} people`} → ${name[to] || 'not placed'}`).then((ok) => { if (ok) setSel(new Set()); });
  };
  const askLeft = (list, back = false) => setCf({ title: back ? 'Working again?' : 'Mark as LEFT?', tone: back ? '' : 'red', ok: back ? 'Yes, working' : 'Yes, left',
    text: `${list.slice(0, 6).map((p) => `${p.name} (${p.code})`).join(', ')}${list.length > 6 ? ` +${list.length - 6}` : ''} ${back ? 'will be in the department again.' : `ha${list.length === 1 ? 's' : 've'} left the company? They go out of the department (nothing is deleted; "show left" brings them back).`}`,
    onOk: async () => { if (await save(list.map((p) => ({ code: p.code, act: back })), list.length === 1 ? `${list[0].code} ${list[0].name} ${back ? 'working again' : 'left'}` : `${list.length} people ${back ? 'working again' : 'marked left'}`)) setSel(new Set()); } });
  const pvSet = (codes, bd) => setPv((o) => ({ ...o, rows: o.rows.map((r) => (codes.has(r.code) ? { ...r, bd } : r)), n: { ...o.n, open: o.rows.filter((r) => !r.left && !(codes.has(r.code) ? bd : r.bd)).length } }));
  const applyImport = async () => {
    const set = importRecords(pv, markLeft);
    // 26-12-2026: after the save the list is shown — the people still to place first (it stayed on the empty upload cards)
    const toPlace = pv.n.open;
    if (await save(set, `import ${pv.file} · ${pv.n.all} people${markLeft && pv.n.left ? ` · ${pv.n.left} left` : ''}`)) { setPv(null); setSub('list'); setFd(toPlace > 0 ? 'none' : 'all'); }
  };
  const download = async () => {
    const XLSX = await import('xlsx');
    const rows = peopleSheetRows(people, depts);
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ PAYCODE: '', NAME: '', COMPANY: '', DEPT: '', 'SUB-DEPT': '', DESIG: '', CADRE: '', DOJ: '', 'PLANT DEPARTMENT': '', 'BUDGET DEPARTMENT': '', STATUS: '' }]);
    ws['!cols'] = [10, 26, 24, 12, 16, 16, 14, 12, 20, 34, 10].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Department people');
    const dl = XLSX.utils.json_to_sheet(depts.map((d) => ({ 'BUDGET DEPARTMENT': d.name })));
    XLSX.utils.book_append_sheet(wb, dl, 'Departments');
    XLSX.writeFile(wb, 'department_people.xlsx');
  };

  // ---------- the list (or the preview) on screen
  const ql = q.trim().toLowerCase();
  const hit = (p) => !ql || [p.code, p.name, p.company, p.desig, p.pd, p.dept, p.sub, name[p.bd]].some((v) => String(v || '').toLowerCase().includes(ql));
  // 26-12-2026: the group of a person = the plant's department when the list knows it (Logistics, App Store …), else HR's
  // DEPT · SUB-DEPT of the sheet. "MOULDING" and "moulding" are one group.
  const gOf = (p) => (p.pd ? String(p.pd).trim().replace(/\s+/g, ' ').toUpperCase() : [p.dept, p.sub].filter(Boolean).join(' · ') || '—');
  // the budget departments of a plant department name (one, or a family to choose from) — offered first in the selects
  const famOf = useMemo(() => { const m = new Map(); return (pd) => { const k = String(pd || '').trim().toLowerCase(); if (!k) return undefined; if (!m.has(k)) m.set(k, plantDepts(pd, depts).map((d) => d.id)); return m.get(k); }; }, [depts]);
  const base = pv
    ? pv.rows.filter((r) => (pvF === 'all' || (pvF === 'open' ? !r.bd && !r.left : r.status === pvF)))
    : all.filter((p) => (showLeft ? true : p.act !== false) && (fd === 'all' || (fd === 'none' ? (!p.bd || !name[p.bd]) && p.act !== false : p.bd === fd)))
      .sort((a, b) => (a.act === false) - (b.act === false) || String(a.name).localeCompare(String(b.name)));
  const groups = useMemo(() => { const m = new Map(); for (const p of base) m.set(gOf(p), (m.get(gOf(p)) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = base.filter((p) => (!grp || gOf(p) === grp) && hit(p));
  const page = shown.slice(0, limit);
  const allSel = shown.length > 0 && shown.every((p) => sel.has(p.code));
  // the ticked people of one plant department: its budget departments first in the Move select
  const selFam = useMemo(() => {
    if (!sel.size) return undefined;
    const src = pv ? pv.rows : all; let k = null;
    for (const p of src) { if (!sel.has(p.code)) continue; const g = String(p.pd || '').trim().toLowerCase(); if (!g || (k !== null && g !== k)) return undefined; k = g; }
    return k ? famOf(k) : undefined;
  }, [sel, pv, all, famOf]);
  // a click selects one; shift + click selects the run from the last click (e.g. the first 100 of Assembly → Line-1)
  const toggle = (c, i, shift) => {
    const from = lastClick.current;
    setSel((s) => {
      const n = new Set(s); const on = !n.has(c);
      if (shift && from >= 0) { const [a, b] = [Math.min(from, i), Math.max(from, i)]; for (const p of page.slice(a, b + 1)) { if (on) n.add(p.code); else n.delete(p.code); } }
      else if (on) n.add(c); else n.delete(c);
      return n;
    });
    lastClick.current = i;
  };

  return (
    <div className="flex flex-col gap-3" data-testid="deptpeople">
      {/* 28-12-2026 (plant: "isko aur sahi karo"): one bar — what to do, and the buttons of that tab; the page name is already above */}
      <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {[['register', <CalendarDays size={14} key="i" />, 'Attendance'], ['list', <Users size={14} key="i" />, `People (${working.length})`], ['moves', <History size={14} key="i" />, 'Transfers'], ...(admin ? [['access', <ShieldCheck size={14} key="i" />, 'Users & departments']] : []), ['cost', <Calculator size={14} key="i" />, 'OT & cost'], ['upload', <FileUp size={14} key="i" />, 'Upload people list']].map(([k, ic, l]) => (
            <button key={k} type="button" role="tab" aria-selected={sub === k} onClick={() => goSub(k)} data-testid={`dp-sub-${k}`}
              className={`${btn} h-9 ${sub === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{ic}{l}{k === 'moves' && waiting ? <span className="ml-1 rounded bg-red-600 px-1.5 text-fs-11 text-white" data-testid="dp-waiting">{waiting}</span> : null}</button>))}
        </div>
        {open.length > 0 && <button type="button" onClick={() => { if (pv && !window.confirm('Leave the import preview? Nothing of it is saved.')) return; setPv(null); setSub('list'); setFd('none'); }} title="Show the people who have no department yet" className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-fs-12 font-bold text-red-800" data-testid="dp-open"><AlertTriangle size={12} /> {open.length} not placed</button>}
        {sub === 'list' && nLeft > 0 && <span className="rounded bg-slate-100 px-2 py-0.5 text-fs-12 font-semibold text-slate-500">{nLeft} left</span>}
        <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="dp-file" />
        {sub === 'list' && <span className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={download} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="dp-download"><Download size={15} /> Download list</button>
          <button type="button" onClick={() => { goSub('list'); setForm({ code: '', name: '', cat: 'Unskilled', bd: fd !== 'all' && fd !== 'none' ? fd : '' }); }} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="dp-add"><UserPlus size={15} /> Add person</button>
        </span>}
      </section>

      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="dp-msg">{msg.text}</div>}
      <ConfirmPopup ask={cf} onClose={() => setCf(null)} />
      {tr && <TransferAsk people={tr.list} to0={tr.to} depts={depts} onClose={() => setTr(null)} onDone={(j, once, to) => { setTr(null); setSel(new Set()); setFlow((o) => ({ ...o, reqs: j.reqs || [] })); setMsg({ ok: true, text: `Request sent to ${to} — they move when that department receives them (Transfers)` }); }} />}
      {form && <PersonForm init={form} depts={depts} busy={busy} onClose={() => setForm(null)}
        onSave={async (f) => { if (!form.code && people[f.code] && !window.confirm(`${f.code} is already in the list (${people[f.code].name}). Overwrite?`)) return; if (await save([{ ...f, act: true }], `${form.code ? 'edit' : 'add'} ${f.code} ${f.name} → ${name[f.bd] || 'not placed'}`)) setForm(null); }} />}

      {sub === 'register' && <AttRegister people={people} depts={depts} name={name} onSavePeople={save} checks={flow.checks} />}
      {sub === 'access' && admin && <DeptAccess depts={depts} />}
      {sub === 'moves' && <TransferRequests reqs={flow.reqs} depts={depts} onChange={(r, moved) => { setFlow((o) => ({ ...o, reqs: r })); if (moved) readPeople(); }} onMsg={setMsg} />}
      {sub === 'cost' && <CostTab people={people} depts={depts} name={name} />}
      {sub === 'moves' && (
        <section className={card} data-testid="dp-moves">
          <div className="mb-2 flex items-center gap-2"><b className="text-fs-15" style={{ color: '#1F3864' }}>Transfers</b><span className="text-fs-12 text-slate-500">every department change of a person already in the list (newest first)</span></div>
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13">
            <thead><tr>{['From date', 'PAYCODE', 'Name', 'From', 'To', 'Reason', 'By', 'Done at'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>{moves.length ? moves.slice(0, 500).map((m, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="px-2 py-1 font-mono text-fs-12">{String(m.date || '').split('-').reverse().join('-')}</td><td className="px-2 py-1 font-mono text-fs-12">{m.code}</td><td className="px-2 py-1 font-semibold">{m.name}</td>
                <td className="px-2 py-1 text-fs-12">{name[m.from] || m.from}</td><td className="px-2 py-1 text-fs-12 font-bold text-blue-800">{name[m.to] || m.to}</td><td className="px-2 py-1 text-fs-12 text-slate-600">{m.why || '—'}</td>
                <td className="px-2 py-1 text-fs-12">{m.by}</td><td className="px-2 py-1 font-mono text-fs-11 text-slate-500">{ddt(String(m.at || '').slice(0, 16))}</td>
              </tr>)) : <tr><td colSpan={8} className="px-2 py-6 text-center text-slate-500">No transfer yet — People → tick people (or the ⇄ button of a row) → Transfer.</td></tr>}</tbody>
          </table></div>
        </section>)}
      {sub === 'upload' && !pv && (
        <section className={card} data-testid="dp-upload">
          <b className="text-fs-15" style={{ color: '#1F3864' }}>Upload the people</b>
          <div className="mt-1 mb-3 text-fs-13 text-slate-600">Everyone of the sheet is checked first (preview): new, moved, changed, left — and goes to their department by itself. Whoever cannot be placed (e.g. Assembly → Line-1 or Line-2) waits in red: choose the department there (tick many → Move), then Save.</div>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1 flex items-center gap-2 font-bold text-slate-800"><Database size={16} /> From the attendance sheet already uploaded</div>
              <div className="mb-2 text-fs-12 text-slate-500">The sheet given in Budget vs actual → attendance (the people are already there).</div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={attM} onChange={(e) => setAttM(e.target.value)} className={inp} aria-label="Attendance month" data-testid="dp-att-month">{attMonths.length ? [...attMonths].reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>) : <option value="">no sheet uploaded</option>}</select>
                <button type="button" disabled={!attM} onClick={fromAttendance} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-from-att"><Users size={15} /> Check these people</button>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1 flex items-center gap-2 font-bold text-slate-800"><FileUp size={16} /> From an Excel file</div>
              <div className="mb-2 text-fs-12 text-slate-500">The attendance muster, or any list with PAYCODE and NAME — a <b>BUDGET DEPARTMENT</b> column (as in Download list) places everyone exactly. The plant's own list (PAY CODE · NAME · COMPANY · <b>DEPT</b> · DOJ, DEPT as the plant says it: LINE-1, App QA Line-2, Logistics …) is read too.</div>
              <button type="button" onClick={() => fileRef.current?.click()} className={`${btn} border-transparent text-white`} style={{ background: '#1F3864' }} data-testid="dp-import" data-lp-xl="keep"><FileUp size={15} /> Choose Excel</button>
            </div>
            <div className="rounded-xl border border-slate-200 p-3" data-testid="dp-pastebox">
              <div className="mb-1 flex items-center gap-2 font-bold text-slate-800"><ClipboardPaste size={16} /> Paste from Excel</div>
              <div className="mb-2 text-fs-12 text-slate-500">Copy the cells in Excel <b>with their heading row</b> (PAY CODE, NAME, COMPANY, DEPT, DOJ …) and paste here — the whole plant or a few people.</div>
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={4} spellCheck={false} placeholder={'S.NO\tPAY CODE\tNAME\tCOMPANY\tDEPT\tDOJ\n1\t12345\t…'} aria-label="Cells pasted from Excel"
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-fs-12" style={{ resize: 'vertical', whiteSpace: 'pre', overflowWrap: 'normal', overflowX: 'auto' }} data-testid="dp-paste" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" disabled={!paste.trim()} onClick={fromPaste} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-paste-go"><Users size={15} /> Check these people</button>
                {paste.trim() ? <span className="text-fs-12 text-slate-500">{paste.split(/\r?\n/).filter((l) => l.trim()).length} lines</span> : null}
              </div>
            </div>
          </div>
        </section>)}
      {(sub === 'list' || (sub === 'upload' && pv)) && (<>
      {pv ? (
        <section className={`${card} border-blue-300`} data-testid="dp-preview">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <b className="text-fs-15" style={{ color: '#1F3864' }}>Import preview · {pv.file}</b>
            <span className="text-fs-12 text-slate-500">{pv.n.all} people in the sheet · nothing is saved until you press Save</span>
            <button type="button" disabled={busy} onClick={applyImport} className={`${btn} ml-auto border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-apply-top">Save {pv.n.all} people{markLeft && pv.n.left ? ` · ${pv.n.left} left` : ''}</button>
            <button type="button" onClick={() => setPv(null)} className="grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" aria-label="Close preview"><X size={16} /></button>
          </div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {[['all', `All · ${pv.n.all}`, '#F1F5F9', '#334155'], ['open', `Not placed · ${pv.n.open}`, '#FEE2E2', '#991B1B'],
              ...Object.entries(ST).filter(([k]) => pv.n[k]).map(([k, [l, bg, fg]]) => [k, `${l} · ${pv.n[k]}`, bg, fg])].map(([k, l, bg, fg]) => (
              <button key={k} type="button" onClick={() => setPvF(k)} className="rounded-md px-2.5 py-1 text-fs-12 font-bold" style={{ background: bg, color: fg, outline: pvF === k ? `2px solid ${fg}` : 'none' }} data-testid={`dp-pvf-${k}`}>{l}</button>))}
          </div>
          {pv.n.left > 0 && (
            <label className="mb-2 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-fs-13 text-amber-900">
              <input type="checkbox" checked={markLeft} onChange={(e) => setMarkLeft(e.target.checked)} className="mt-0.5" data-testid="dp-markleft" />
              <span><b>{pv.n.left} people of the list are not in this sheet</b> — mark them as left (they stay in the list, shown as Left; nothing is deleted).
                <span className="block text-fs-12 text-amber-800">{pv.left.slice(0, 12).map((p) => `${p.code} ${p.name || ''}`).join(' · ')}{pv.left.length > 12 ? ` · +${pv.left.length - 12} more` : ''}</span></span>
            </label>)}
        </section>
      ) : (
        <section className={card} data-testid="dp-depts">
          {/* 24-12-2026 (plant: "isko proper sahi se do"): every department as an even card — people / plan, a bar, the colour of the gap */}
          <div className="mb-2 flex flex-wrap items-center gap-2 text-fs-12 text-slate-600"><b className="text-fs-13 text-slate-800">Departments</b> · people / plan heads
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#16A34A' }} />as plan</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#D97706' }} />short</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#7C3AED' }} />more</span></div>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(178px, 1fr))' }}>
            {(() => {
              const planAll = depts.reduce((a, d) => a + (d.qty || []).reduce((x, v) => x + (Number(v) || 0), 0), 0);
              const Card = ({ k, title, h, plan, onClick, on, red }) => {
                const c = red ? '#B91C1C' : !plan ? '#64748B' : h === plan ? '#16A34A' : h < plan ? '#D97706' : '#7C3AED';
                const pct = plan ? Math.min(100, (h / plan) * 100) : h ? 100 : 0;
                return (
                  <button key={k} type="button" onClick={onClick} title={plan ? `${title}: ${h} people · plan ${plan}` : `${title}: ${h} people`} data-testid={`dp-chip-${k}`}
                    className="flex flex-col rounded-lg border px-2.5 py-1.5 text-left transition-colors" style={on ? { background: '#1F3864', borderColor: '#1F3864', color: '#fff' } : { background: red ? '#FEF2F2' : '#fff', borderColor: red ? '#FCA5A5' : '#E2E8F0' }}>
                    <span className="lp-nopill truncate text-fs-12 font-bold" style={{ color: on ? "#fff" : red ? "#991B1B" : "#334155" }}>{title}</span>
                    <span className="mt-0.5 flex items-baseline gap-1"><b className="font-mono text-fs-18" style={{ color: on ? '#fff' : c }}>{h}</b>{plan ? <span className="font-mono text-fs-12" style={{ color: on ? '#CBD5E1' : '#64748B' }}>/ {plan}</span> : null}
                      {plan && h !== plan ? <span className="ml-auto font-mono text-fs-11 font-bold" style={{ color: on ? '#fff' : c }}>{h > plan ? '+' : ''}{h - plan}</span> : null}</span>
                    <span className="mt-1 block h-1 w-full overflow-hidden rounded" style={{ background: on ? 'rgba(255,255,255,.25)' : '#F1F5F9' }}><span className="block h-full rounded" style={{ width: `${pct}%`, background: on ? '#fff' : c }} /></span>
                  </button>);
              };
              return [
                <Card key="all" k="all" title="All departments" h={working.length - open.length} plan={planAll} on={fd === 'all'} onClick={() => setFd('all')} />,
                open.length > 0 ? <Card key="none" k="none" title="Not placed" h={open.length} plan={0} red on={fd === 'none'} onClick={() => setFd('none')} /> : null,
                ...depts.map((d) => <Card key={d.id} k={d.id} title={d.name} h={deptHeads(people, d.id).total} plan={(d.qty || []).reduce((a, v) => a + (Number(v) || 0), 0)} on={fd === d.id} onClick={() => setFd(d.id)} />),
              ];
            })()}
          </div>
        </section>
      )}

      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="relative" style={{ flex: '1 1 240px', maxWidth: 360 }}><Search size={14} className="absolute left-2 top-2.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, company, department…" className={`${inp} w-full pl-7`} data-testid="dp-search" /></span>
          {groups.length > 1 && <select value={grp} onChange={(e) => setGrp(e.target.value)} className={inp} style={{ maxWidth: 280 }} aria-label="Sheet group" data-testid="dp-grp">
            <option value="">All groups (plant dept / sheet)</option>{groups.map(([g, c]) => <option key={g} value={g}>{g} · {c}</option>)}</select>}
          {!pv && <label className="flex items-center gap-1 text-fs-12 font-semibold text-slate-600"><input type="checkbox" checked={showLeft} onChange={(e) => setShowLeft(e.target.checked)} /> show left</label>}
          <span className="text-fs-12 text-slate-500">{shown.length} shown · shift + click selects a run</span>
          {sel.size > 0 && (
            <span className="ml-auto flex flex-wrap items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1" data-testid="dp-bulk">
              <b className="text-fs-12 text-blue-900">{sel.size} selected</b>
              <span style={{ width: 220 }}><DeptSelect value={moveTo} onChange={setMoveTo} depts={depts} options={selFam} testid="dp-moveto" /></span>
              <button type="button" disabled={!moveTo || busy} onClick={async () => {
                if (pv) { pvSet(sel, moveTo); setSel(new Set()); return; }
                placeOrAsk(all.filter((p) => sel.has(p.code)), moveTo);
              }} className={`${btn} h-8 border-blue-300 bg-white text-blue-800 disabled:opacity-50`} data-testid="dp-move"><ArrowRightLeft size={14} /> Move</button>
              {!pv && <button type="button" disabled={busy} onClick={() => askTransfer(all.filter((p) => sel.has(p.code)))} className={`${btn} h-8 border-[#1F3864] bg-[#1F3864] text-white`} data-testid="dp-bulktr"><ArrowRightLeft size={14} /> Transfer…</button>}
              {!pv && <button type="button" disabled={busy} onClick={() => askLeft(all.filter((p) => sel.has(p.code)))} className={`${btn} h-8 border-red-300 bg-white text-red-700`} data-testid="dp-bulkleft"><UserMinus size={14} /> Left</button>}
            </span>)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 980 }}>
            <thead><tr>
              <th className={th} style={{ width: 34 }}><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(shown.map((p) => p.code)))} aria-label="Select all shown" title="Select all shown" /></th>
              {['PAYCODE', 'Name', 'Category', 'Company', 'Designation', 'Plant dept · sheet group', 'Budget department', pv ? 'Import' : 'Status', ''].map((h) => <th key={h} className={th}>{h}</th>)}
            </tr></thead>
            <tbody>
              {page.map((p, i) => {
                const left = pv ? p.left : p.act === false;
                return (
                  <tr key={p.code} className={`border-b border-slate-100 ${left ? 'opacity-60' : ''} ${sel.has(p.code) ? 'bg-blue-50' : ''}`} data-testid="dp-row">
                    <td className="px-2 py-1"><input type="checkbox" checked={sel.has(p.code)} onChange={() => {}} onClick={(e) => toggle(p.code, i, e.shiftKey)} aria-label={`Select ${p.code}`} /></td>
                    <td className="px-2 py-1 font-mono text-fs-12">{p.code}</td>
                    <td className="px-2 py-1 text-fs-13 font-semibold">{p.name}</td>
                    <td className="px-2 py-1 text-fs-12">{p.cat}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600">{p.company}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600">{p.desig}</td>
                    <td className="lp-nopill px-2 py-1 text-fs-12 text-slate-600">{p.pd ? <b className="lp-nopill block text-slate-800" data-testid={`dp-pd-${p.code}`}>{p.pd}</b> : null}{[p.dept, p.sub].filter(Boolean).join(' · ')}</td>
                    <td className="px-2 py-1" style={{ width: 250 }}>
                      {pv ? <div><DeptSelect value={p.bd} onChange={(v) => pvSet(new Set([p.code]), v)} depts={depts} options={p.options} disabled={p.left} testid={`dp-pvbd-${p.code}`} />
                        {p.bd && p.how && <span className="text-fs-11 text-slate-400">{HOW[p.how]}{p.status === 'moved' && p.prevBd ? ` · was ${name[p.prevBd] || p.prevBd}` : ''}</span>}</div>
                        : <DeptSelect value={name[p.bd] ? p.bd : ''} disabled={busy || left} onChange={(v) => { if (v) placeOrAsk([p], v); }} depts={depts} options={name[p.bd] ? undefined : famOf(p.pd)} testid={`dp-bd-${p.code}`} />}
                    </td>
                    <td className="px-2 py-1 whitespace-nowrap">
                      {pv ? <span className="rounded px-2 py-0.5 text-fs-11 font-bold" style={{ background: ST[p.status][1], color: ST[p.status][2] }}>{ST[p.status][0]}</span>
                        : left ? <span className="rounded bg-slate-200 px-2 py-0.5 text-fs-11 font-bold text-slate-600">Left</span>
                          : <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-fs-11 font-bold text-emerald-800"><CheckCircle2 size={11} /> Working</span>}
                    </td>
                    <td className="px-1 py-1 whitespace-nowrap">
                      {!pv && <>
                        <button type="button" onClick={() => askTransfer([p])} disabled={left} className="inline-grid h-8 w-8 place-items-center rounded-md text-blue-700 hover:bg-blue-50 disabled:opacity-30" aria-label={`Transfer ${p.code}`} title="Transfer to another department" data-testid={`dp-tr-${p.code}`}><ArrowRightLeft size={14} /></button>
                        <button type="button" onClick={() => setForm({ ...p })} className="inline-grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100" aria-label={`Edit ${p.code}`}><Pencil size={14} /></button>
                        <button type="button" disabled={busy} onClick={() => askLeft([p], left)} className={`inline-grid h-8 w-8 place-items-center rounded-md ${left ? 'text-emerald-700 hover:bg-emerald-50' : 'text-slate-500 hover:bg-red-50 hover:text-red-700'}`} aria-label={left ? `${p.code} working again` : `Mark ${p.code} left`} title={left ? 'Working again' : 'Mark left'}>{left ? <UserCheck size={15} /> : <UserMinus size={15} />}</button>
                      </>}
                    </td>
                  </tr>);
              })}
              {!page.length && <tr><td colSpan={10} className="px-2 py-8 text-center">
                {all.length || pv ? <span className="text-fs-13 text-slate-500">Nobody here.</span> : (
                  <div className="mx-auto flex max-w-md flex-col items-center gap-2" data-testid="dp-empty">
                    <Users size={34} className="text-slate-300" />
                    <div className="text-fs-15 font-bold text-slate-800">No people in the list yet</div>
                    <div className="text-fs-13 text-slate-500">Take them from the attendance sheet already uploaded (or an Excel), place each in a department, save — or add one by hand.</div>
                    <div className="mt-1 flex flex-wrap justify-center gap-2">
                      <button type="button" onClick={() => goSub('upload')} className={`${btn} border-transparent text-white`} style={{ background: '#1F3864' }} data-testid="dp-empty-upload"><FileUp size={15} /> Upload sheet</button>
                      <button type="button" onClick={() => setForm({ code: '', name: '', cat: 'Unskilled', bd: '' })} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`}><UserPlus size={15} /> Add person</button>
                    </div>
                  </div>)}
              </td></tr>}
            </tbody>
          </table>
        </div>
        {shown.length > limit && <button type="button" onClick={() => setLimit((l) => l + PAGE)} className={`${btn} mt-2 border-slate-300 bg-white text-slate-700`}>Show {Math.min(PAGE, shown.length - limit)} more</button>}
        {pv && (
          // 24-12-2026 (plant: "yeh chhip ja rha hai"): above the status bar at the foot of the screen, never behind it
          <div className="sticky mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2" style={{ bottom: 44, zIndex: 30, boxShadow: '0 -4px 14px rgba(15,23,42,.12)' }} data-testid="dp-savebar">
            {pv.n.open > 0 ? <span className="inline-flex items-center gap-1 text-fs-13 font-bold text-red-700"><AlertTriangle size={14} /> {pv.n.open} not placed — choose their department (select many → Move), or save and place them later</span>
              : <span className="inline-flex items-center gap-1 text-fs-13 font-bold text-emerald-700"><CheckCircle2 size={14} /> everyone has a department</span>}
            <button type="button" onClick={() => setPv(null)} className={`${btn} ml-auto border-slate-300 bg-white text-slate-700`}>Cancel</button>
            <button type="button" disabled={busy} onClick={applyImport} className={`${btn} h-10 border-transparent px-5 text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-apply">Save {pv.n.all} people{markLeft && pv.n.left ? ` · ${pv.n.left} left` : ''}</button>
          </div>)}
      </section>

      </>)}
      {sub === 'list' && !pv && log?.length > 0 && (
        <section className={card}>
          <div className="mb-1 text-fs-12 font-extrabold text-slate-600">Changes</div>
          <div className="max-h-40 overflow-y-auto text-fs-12 text-slate-600">
            {[...log].reverse().map((l, i) => <div key={i}><span className="font-mono text-slate-400">{ddt(String(l.at).slice(0, 16))}</span> · <b>{l.by}</b> · {l.what}</div>)}
          </div>
        </section>)}
    </div>
  );
}
