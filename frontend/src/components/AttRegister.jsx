import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Download, FileUp, Grid3x3, Building2, Save, Undo2, Search, MapPin, CheckCircle2, Wand2, ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../api';
import { readSheetFile, readWorkbook } from '../utils/sheetRead';
import { deptCalc } from '../utils/budget';
import { parseMuster, unpackPersons, planAbsent, partialOf } from '../utils/attendance';
import { PartialNote } from './BudgetHead';
import { CheckBar } from './DeptFlow';
import { misPersons } from '../utils/mis';
import useMis from './useMis';
import { hrRates, rulesPersons } from '../utils/shiftRules';
import { monthLabel } from '../utils/budget';
import { planFor } from './useBudgetAtt';
import { serverToday } from '../utils/serverTime';
import { autoPlace, STATUSES, ST_LABEL, ST_SHORT, mergeDays, setCell, packRegister, dayRegister, rotIds, monthByDept, SHIFT_HRS } from '../utils/attRegister';
import { i0 as nf0, f1 as nf1, dmy } from '../utils/fmt';

/**
 * Attendance register (25-12-2026, plant: "jahan hm attendence sheet or daily ka attendence register manage krenge for costing
 * ot normal hours and departmental cost").
 *   Day register   every person of a day: status and OT can be corrected, normal hours, ₹ — and the day's cost by department
 *   Month grid     person × day (P ½ A O M, OT hours) — a cell opens that day
 *   Dept × day     the month's ₹ / OT h / normal h / present of every department, day by day
 * Upload the month sheet (replaces the month) or a day sheet (only its days change). Saving keeps a revision of what changed.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-9 rounded-md border border-slate-300 px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold';
const NAVY = '#1F3864';
const ST_COL = { 'P-P': ['#DCFCE7', '#166534'], 'P-A': ['#FEF3C7', '#92400E'], 'A-P': ['#FEF3C7', '#92400E'], MIS: ['#DBEAFE', '#1E40AF'], 'A-A': ['#FEE2E2', '#991B1B'], OFF: ['#F1F5F9', '#475569'] };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const wd = (d) => WD[new Date(`${d}T00:00:00`).getDay()];
const daysOfMonth = (m, upto) => { const out = []; const [y, mo] = m.split('-').map(Number); const last = new Date(y, mo, 0).getDate(); for (let i = 1; i <= last; i += 1) { const d = `${m}-${String(i).padStart(2, '0')}`; if (!upto || d <= upto) out.push(d); } return out; };
const METRIC = { total: ['Total ₹', nf0], ot: ['OT hours', nf1], normal: ['Normal hours', nf1], pres: ['Present', nf0] };

export default function AttRegister({ people: master, depts, name, onSavePeople, checks = {} }) {
  const today = serverToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [months, setMonths] = useState([]);
  const [saved, setSaved] = useState(null);     // persons as kept
  const [draft, setDraft] = useState(null);     // persons with edits / an upload, not saved yet
  const [why, setWhy] = useState('');           // what the draft is: 'edit' or the file name
  const [info, setInfo] = useState(null);       // upload preview numbers
  const [plan, setPlan] = useState(null);
  const [noRs, setNoRs] = useState(false);
  const [view, setView] = useState('day');
  const [date, setDate] = useState('');
  const [fd, setFd] = useState('');
  const [q, setQ] = useState('');
  const [stF, setStF] = useState('');
  const [all, setAll] = useState(false);
  const [metric, setMetric] = useState('total');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const kindRef = useRef('day');

  useEffect(() => { api.budgetAttMonths().then((j) => { const ms = j?.months || []; setMonths(ms); }).catch(() => {}); }, []);
  const load = (m) => api.budgetAttP(m).then((j) => unpackPersons(j.rows, j.dates)).catch(() => []);
  useEffect(() => {
    setSaved(null); setDraft(null); setInfo(null); setPicks({}); setTick(new Set());
    load(month).then((ps) => {
      setSaved(ps);
      const ds = [...new Set(ps.flatMap((p) => Object.keys(p.x || {})))].sort();
      setDate((d) => (d && d.slice(0, 7) === month ? d : ds[ds.length - 1] || (today.slice(0, 7) === month ? today : `${month}-01`)));
    });
    api.budget().then((j) => { setPlan(planFor(j.doc || { months: {} }, month)); setNoRs(false); }).catch(() => { setPlan(null); setNoRs(true); });
  }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  const [rules, setRules] = useState(null);
  const [mis] = useMis(month);
  useEffect(() => { api.budgetRules().then((j) => setRules(j?.rules || null)).catch(() => {}); }, []);
  const persons = draft || saved || [];
  // 25-12-2026: people not in the list placed from the sheet's DEPT · SUB-DEPT; the rest picked here (group or person)
  const [picks, setPicks] = useState({});
  const [openG, setOpenG] = useState({});
  const [showMap, setShowMap] = useState(true);
  const [showAuto, setShowAuto] = useState(false);
  const AP = useMemo(() => autoPlace(persons, master, depts), [persons, master, depts]);
  const people = useMemo(() => {
    const e = { ...AP.eff };
    for (const g of AP.open) for (const r of g.people) if (picks[r.code]) e[r.code] = { ...r, bd: picks[r.code], auto: 'picked' };
    for (const a of AP.auto) if (picks[a.code]) e[a.code] = { ...e[a.code], bd: picks[a.code], auto: 'picked' };
    return e;
  }, [AP, picks]);
  const nOpen = AP.open.reduce((t, g) => t + g.people.filter((r) => !picks[r.code]).length, 0);
  const nPicked = Object.keys(picks).length;
  const placeGroup = (g, bd) => setPicks((o) => { const n = { ...o }; for (const r of g.people) { if (bd) n[r.code] = bd; else delete n[r.code]; } return n; });
  const pick1 = (code, bd) => setPicks((o) => { const n = { ...o }; if (bd) n[code] = bd; else delete n[code]; return n; });
  const [pBusy, setPBusy] = useState(false);
  const [tick, setTick] = useState(new Set());
  const [bulkTo, setBulkTo] = useState('');
  const placeTicked = (bd) => { if (!bd) return; setPicks((o) => { const n = { ...o }; for (const c of tick) n[c] = bd; return n; }); setTick(new Set()); setBulkTo(''); };
  const savePlaces = async () => {
    const set = [];
    for (const a of AP.auto) set.push({ ...a.rec, bd: picks[a.code] || a.bd, ...(master[a.code] ? { act: true } : {}) });
    for (const g of AP.open) for (const r of g.people) if (picks[r.code]) set.push({ ...r, bd: picks[r.code] });
    if (!set.length || !onSavePeople) return;
    setPBusy(true);
    const ok = await onSavePeople(set, `attendance register: ${set.length} people placed in departments (${AP.auto.length} from the sheet, ${nPicked} picked)`);
    setPBusy(false);
    if (ok) { setPicks({}); setMsg({ ok: true, text: `${set.length} people saved to the people list with their department — the next sheets place them by themselves.` }); }
  };
  const hr = useMemo(() => (plan ? hrRates(rules, plan.pct) : null), [plan, rules]);
  const rateFor = (cat, bd, cadre) => (hr ? hr(cat, cadre) : null);   // 26-12-2026: the HR rate of the person's cadre (Shift & wage rules)
  const nm = (bd) => (bd ? name[bd] || bd : 'Not placed');
  const ix = (bd) => { const i = depts.findIndex((d) => d.id === bd); return i < 0 ? 999 : i; };
  const dayList = daysOfMonth(month, today.slice(0, 7) === month ? today : null);
  const dataDays = useMemo(() => [...new Set(persons.flatMap((p) => Object.keys(p.x || {})))].filter((d) => d.slice(0, 7) === month).sort(), [persons, month]);

  // 28-12-2026: a day uploaded before the people went home (no OUT punches) — shown, never compared with the budget
  const partial = useMemo(() => partialOf(persons).filter((x) => x.date.slice(0, 7) === month), [persons, month]);
  const half = (d) => partial.some((x) => x.date === d); const hf = half(date);
  const fullDays = useMemo(() => dataDays.filter((d) => !partial.some((x) => x.date === d)), [dataDays, partial]);
  const costP = useMemo(() => (mis ? misPersons(persons, { month, people, mis }) : persons), [persons, people, mis, month]);   // ₹ as HR's MIS
  const ruled = mis ? costP : rulesPersons(persons, rules);
  const DR = useMemo(() => (date ? dayRegister(costP, date, people, rateFor, { all }) : null), [costP, date, people, plan, all, rules]); // eslint-disable-line react-hooks/exhaustive-deps
  const MD = useMemo(() => (view === 'dept' ? monthByDept(ruled, fullDays, people, rateFor) : null), [view, persons, dataDays, people, plan, rules, mis]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showChk, setShowChk] = useState(false);
  const chkDone = depts.filter((d) => checks[`${date}|${d.id}`]).length, chkNote = depts.filter((d) => checks[`${date}|${d.id}`]?.note).length;
  const stepTo = (k) => { const i = dayList.indexOf(date); return i < 0 ? null : dayList[i + k] || null; }; const step = (k) => { const d = stepTo(k); if (d) setDate(d); };
  const qq = q.trim().toLowerCase();
  const match = (code, nmv) => !qq || String(code).toLowerCase().includes(qq) || String(nmv || '').toLowerCase().includes(qq);
  const dayRows = (DR?.rows || []).filter((r) => (!fd || (r.bd || '-') === fd) && match(r.code, r.name)
    && (!stF || (stF === 'pres' ? r.pay > 0 : stF === 'abs' ? r.st === 'A-A' : stF === 'ot' ? r.ot > 0 : stF === 'none' ? !r.st : stF === 'np' ? !r.bd : true)))
    .sort((a, b) => ix(a.bd) - ix(b.bd) || String(a.name).localeCompare(String(b.name)));
  // 26-12-2026 (plant: "on roll, present, absent kya hai — plan ke according"): every department of the plan, with its plan beside the day
  const inList = useMemo(() => { const m = {}; for (const p of Object.values(master || {})) if (p.act !== false && p.bd) m[p.bd] = (m[p.bd] || 0) + 1; return m; }, [master]);
  const planOf = useMemo(() => { const m = {}; for (const d of depts) { const pd = (plan?.depts || []).find((x) => x.id === d.id); const c = pd ? deptCalc(pd, plan) : null;
    m[d.id] = { q: c ? c.hc : (d.qty || []).reduce((a, v) => a + (Number(v) || 0), 0), ot: pd ? (pd.cols || []).reduce((a, x) => a + (Number(x.qty) || 0) * (Number(x.ot) || 0), 0) : null, rs: c ? c.wageDay + c.otDay : null }; } return m; }, [depts, plan]);
  const Z = { n: 0, pres: 0, abs: 0, off: 0, pay: 0, normal: 0, ot: 0, otP: 0, wage: 0, otRs: 0, total: 0 };
  const dayDepts = DR ? [...depts.map((d) => [d.id, DR.D.get(d.id) || Z]), ...[...DR.D.entries()].filter(([k]) => !depts.some((d) => d.id === k))] : [];
  const PT0 = Object.values(planOf).reduce((a, p) => ({ q: a.q + p.q, ot: a.ot + (p.ot || 0), rs: a.rs + (p.rs || 0) }), { q: 0, ot: 0, rs: 0 });
  const rot = useMemo(() => rotIds(persons, fullDays, people, depts.map((d) => (plan?.depts || []).find((x) => x.id === d.id) || d)), [persons, fullDays, people, depts, plan]);   // 29-12-2026: moulding … run on Sundays too
  const plantDay = DR ? DR.T.pres >= 0.3 * PT0.q : false; const runs = (bd) => plantDay || (rot.has(bd) && (DR?.D.get(bd)?.pres || 0) > 0);
  const PT = plantDay ? PT0 : Object.entries(planOf).filter(([bd]) => runs(bd)).reduce((a, [, p]) => ({ q: a.q + p.q, ot: a.ot + (p.ot || 0), rs: a.rs + (p.rs || 0) }), { q: 0, ot: 0, rs: 0 });
  const workDay = PT.q > 0;   // a Sunday / holiday has no plan
  // 28-12-2026 (plant: "absent plan ke basis par aayega"): plan − present; on a day / department without a plan the sheet's own
  const abOf = (bd, o) => (!runs(bd) ? 0 : planOf[bd] ? planAbsent(planOf[bd].q - (rot.has(bd) ? o.off : 0), o.pres) : o.abs); const abT = dayDepts.reduce((a, [bd, o]) => a + abOf(bd, o), 0);
  const gap = (v) => (Math.abs(v) < 0.5 ? '0' : `${v > 0 ? '+' : '−'}${nf0(Math.abs(v))}`);

  const edit = (code, patch) => { setDraft(setCell(persons, code, date, patch, people)); if (!draft) { setWhy('edit'); setInfo(null); } };
  const nEdits = useMemo(() => {
    if (!draft || !saved) return 0;
    const S = new Map(saved.map((p) => [p.c, p])); let k = 0;
    for (const p of draft) { const o = S.get(p.c); const ds = new Set([...Object.keys(p.x || {}), ...Object.keys(o?.x || {})]); for (const d of ds) { const a = o?.x?.[d], b = p.x?.[d]; if (JSON.stringify(a || null) !== JSON.stringify(b || null)) k += 1; } }
    return k;
  }, [draft, saved]);

  const pickMonth = (m) => { if (draft && !window.confirm('Changes not saved — leave them?')) return; setMonth(m); };
  const upload = (kind) => { if (draft && !window.confirm('Changes not saved — leave them?')) return; kindRef.current = kind; fileRef.current?.click(); };
  const onFile = async (f) => {
    if (!f) return; setMsg(null);
    try {
      // 31-12-2026: a daily report can hold a sheet for each day (29.12.26, 30.12.26) — all of them are read
      const all = /\.xlsx$/i.test(f.name) && kindRef.current !== 'month' ? (await readWorkbook(await f.arrayBuffer())).map((s) => { try { return parseMuster(s.rows); } catch { return null; } }).filter((x) => x && x.dates.length) : [];
      const a = all.length ? all[all.length - 1] : parseMuster(await readSheetFile(f)); const days = all.length ? all : [a];
      const m = a.month || month;
      const base = m === month ? (saved || []) : await load(m);
      if (m !== month) { setMonth(m); setSaved(base); }
      if (kindRef.current === 'month') {
        setDraft(a.persons); setInfo({ kind: 'month', file: f.name, people: a.persons.length, days: a.dates, was: base.length, left: a.left.length });
      } else {
        const r = { persons: base, days: [], added: 0, changed: 0, same: 0, absent: 0 };
        for (const x of days.filter((y) => y.month === m)) { const k = mergeDays(r.persons, x.persons, m); r.persons = k.persons; r.days.push(...k.days); for (const z of ['added', 'changed', 'same', 'absent']) r[z] += k[z]; }
        setDraft(r.persons); setInfo({ kind: 'day', file: f.name, people: a.persons.length, days: [...new Set(r.days)].sort(), added: r.added, changed: r.changed, same: r.same, absent: r.absent });
      }
      setWhy(f.name);
      setDate(a.dates[a.dates.length - 1] || date); setView('day');
    } catch (e) { setMsg({ ok: false, text: `Could not read the sheet: ${e.message || e}` }); }
    if (fileRef.current) fileRef.current.value = '';
  };
  const save = async () => {
    setBusy(true); setMsg({ ok: true, text: 'Saving…' });
    try {
      const k = packRegister(draft, month);
      const file = why === 'edit' ? `register — ${nEdits} cell${nEdits === 1 ? '' : 's'} corrected` : why;
      await api.budgetAttSave(month, k.att, file, k.rows, k.dates);
      setSaved(draft); setDraft(null); setInfo(null);
      if (!months.includes(month)) setMonths((ms) => [...ms, month].sort());
      setMsg({ ok: true, text: `Saved — ${file}. Budget vs actual and OT & cost read it now.` });
    } catch (e) { setMsg({ ok: false, text: /403/.test(String(e.message)) ? 'This login cannot save the attendance (needs Budget vs actual).' : `Not saved: ${e.message || e}` }); }
    setBusy(false);
  };

  const excel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    if (DR) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dayDepts.map(([bd, o]) => ({ Department: nm(bd), Plan: workDay ? planOf[bd]?.q ?? '' : '', 'On roll': o.n, Present: o.pres, 'Absent (plan − present)': abOf(bd, o), 'Absent on roll': o.abs, Off: o.off, 'Paid days': o.pay, 'Normal h': +o.normal.toFixed(1), 'OT h': +o.ot.toFixed(1), 'OT people': o.otP, 'Wage ₹': Math.round(o.wage), 'OT ₹': Math.round(o.otRs), 'Total ₹': Math.round(o.total), 'Budget ₹': workDay && planOf[bd]?.rs != null ? Math.round(planOf[bd].rs) : '' }))), `Departments ${dmy(date)}`);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dayRows.map((r) => ({ PAYCODE: r.code, Name: r.name, Department: nm(r.bd), Category: r.cat, Shift: r.v?.[0] || '', In: r.v?.[1] || '', Out: r.v?.[2] || '', Worked: r.v?.[3] || '', Status: r.st, 'Normal h': r.normal, 'OT h': r.ot, 'Wage ₹': Math.round(r.wage), 'OT ₹': Math.round(r.otRs), 'Total ₹': Math.round(r.total) }))), `Register ${dmy(date)}`);
    }
    const M = MD || monthByDept(ruled, fullDays, people, rateFor);
    const [, fmt] = METRIC[metric];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...M.depts.entries()].sort((a, b) => ix(a[0]) - ix(b[0])).map(([bd, o]) => ({ Department: nm(bd), ...Object.fromEntries(dataDays.map((d) => [d.slice(8), Number(String(fmt(o.days[d]?.[metric] || 0)).replace(/,/g, ''))])), Total: Number(String(fmt(o.t[metric])).replace(/,/g, '')) }))), `Dept by day (${METRIC[metric][0].replace(/[^\w ]/g, '').trim()})`);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(persons.map((p) => ({ PAYCODE: p.c, Name: p.n, Department: nm(people[p.c]?.bd), ...Object.fromEntries(dataDays.map((d) => { const v = p.x?.[d]; return [d.slice(8), v ? `${ST_SHORT[v[4]] || v[4]}${Number(v[5]) ? `+${v[5]}` : ''}` : '']; })) }))), 'Month grid');
    XLSX.writeFile(wb, `Attendance register ${month}.xlsx`);
  };

  const Tile = ({ l, v, tone, s }) => <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-fs-12 font-bold text-slate-500">{l}</div><div className="font-mono text-fs-20 font-extrabold" style={{ color: tone || NAVY, whiteSpace: 'nowrap' }}>{v}</div>{s && <div className="text-fs-11 text-slate-500">{s}</div>}</div>;
  const rs = (v) => (noRs ? '—' : nf0(v));

  return (
    <div className="flex flex-col gap-3" data-testid="ar">
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="ar-file" />
      {/* 28-12-2026 (plant: "isko aur sahi karo"): one bar — the view, the day, the upload — and one line that says how the sheet stands */}
      <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap gap-1" role="tablist">
            {[['day', <CalendarDays size={14} key="i" />, 'Day register'], ['grid', <Grid3x3 size={14} key="i" />, 'Month grid'], ['dept', <Building2 size={14} key="i" />, 'Department × day']].map(([k, ic, l]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} data-testid={`ar-v-${k}`}
                className={`${btn} ${view === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{ic}{l}</button>))}
          </div>
          <select value={month} onChange={(e) => pickMonth(e.target.value)} className={inp} aria-label="Month" data-testid="ar-month">{[...new Set([month, today.slice(0, 7), ...months])].sort().reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
          {view === 'day' && persons.length > 0 && <span className="inline-flex items-center gap-1">
            <button type="button" onClick={() => step(-1)} disabled={!stepTo(-1)} className={`${btn} border-slate-300 bg-white px-2 text-slate-700 disabled:opacity-40`} aria-label="Day before" data-testid="ar-prev">‹</button>
            <select value={date} onChange={(e) => setDate(e.target.value)} className={`${inp} font-bold`} aria-label="Day" data-testid="ar-date">{dayList.slice().reverse().map((d) => <option key={d} value={d}>{dmy(d)} {wd(d)}{dataDays.includes(d) ? (half(d) ? ' — not complete' : '') : ' — no sheet'}</option>)}</select>
            <button type="button" onClick={() => step(1)} disabled={!stepTo(1)} className={`${btn} border-slate-300 bg-white px-2 text-slate-700 disabled:opacity-40`} aria-label="Next day" data-testid="ar-next">›</button></span>}
          <span className="ml-auto flex flex-wrap gap-1.5">
            <button type="button" onClick={() => upload('day')} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ar-up-day"><FileUp size={14} /> Upload day sheet</button>
            <button type="button" onClick={() => upload('month')} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ar-up-month"><FileUp size={14} /> Upload month sheet</button>
            <button type="button" onClick={excel} disabled={!persons.length} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800 disabled:opacity-50`} data-testid="ar-xl"><Download size={14} /> Export</button>
          </span>
        </div>
        {persons.length > 0 && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-1 pt-1.5 text-fs-13 text-slate-600" data-testid="ar-steps">
          <span>Sheet <b style={{ color: NAVY }}>{dataDays.length} days · {persons.length} people</b>{dataDays.length ? ` · last ${dmy(dataDays[dataDays.length - 1])}` : ''}</span>
          {nOpen ? <button type="button" onClick={() => setShowMap(true)} className="font-bold text-amber-700 underline">{nOpen} people without a department</button> : <span className="inline-flex items-center gap-1"><CheckCircle2 size={14} className="text-emerald-600" /> all in a department</span>}
          {draft && <b className="text-amber-700">changes not saved</b>}
          {view === 'day' && date && <button type="button" onClick={() => setShowChk((v) => !v)} aria-expanded={showChk} className="inline-flex items-center gap-1 font-bold" style={{ color: chkNote ? '#B91C1C' : NAVY }} data-testid="ar-chk">{showChk ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Checked by the departments: {chkDone} of {depts.length}{chkNote ? ` · ${chkNote} wrong` : ''}</button>}
        </div>}
      </section>
      {showChk && view === 'day' && <CheckBar date={date} depts={depts} checks={checks} />}
      <PartialNote days={view === 'day' ? partial.filter((x) => x.date === date) : partial} here />

      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="ar-msg">{msg.text}</div>}
      {noRs && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">₹ figures need a login with Budget vs actual (the budget rates) — hours and attendance are shown.</div>}

      {draft && (
        <div className="sticky flex flex-wrap items-center gap-2 rounded-lg border-2 px-3 py-2" style={{ bottom: 44, zIndex: 30, borderColor: NAVY, background: '#EEF2FF' }} data-testid="ar-savebar">
          <div className="mr-auto text-fs-13" style={{ color: NAVY }}>
            {info?.kind === 'month' && <><b>Month sheet {info.file}</b> — {info.people} people, {dmy(info.days[0])} to {dmy(info.days[info.days.length - 1])}. It <b>replaces</b> the month kept now ({info.was} people).{info.left ? ` ${info.left} people who had left and never came this month are not taken.` : ''}</>}
            {info?.kind === 'day' && <><b>Day sheet {info.file}</b> — {info.days.map((d) => dmy(d)).join(', ')} · {info.people} people · {info.added} new · {info.changed} days changed{info.absent ? ` · ${info.absent} not in the sheet, put absent` : ''} · other days stay as they are.</>}
            {!info && <><b>{nEdits} cell{nEdits === 1 ? '' : 's'} corrected</b> — not saved yet.</>}
          </div>
          <button type="button" onClick={() => { setDraft(null); setInfo(null); }} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="ar-undo"><Undo2 size={14} /> Discard</button>
          <button type="button" onClick={save} disabled={busy} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ar-save"><Save size={14} /> Save register</button>
        </div>
      )}


      {persons.length > 0 && (AP.open.length > 0 || AP.auto.length > 0) && showMap && (
        <section className={`${card} lp-nopill`} style={{ borderColor: nOpen ? '#FCD34D' : '#BBF7D0' }} data-testid="ar-map">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <MapPin size={18} style={{ color: NAVY }} />
            <b className="text-fs-15" style={{ color: NAVY }}>Department mapping</b>
            <span className="text-fs-12 text-slate-600" style={{ textTransform: 'none' }}>People of the sheet with no department in the people list yet — placed by the plant's department (the plant's list) or the sheet's DEPT · SUB-DEPT; pick the rest once, saved to the list for every next sheet.</span>
            <button type="button" onClick={() => setShowMap(false)} className="ml-auto text-fs-12 font-bold text-slate-500 hover:underline">Hide</button>
          </div>
          {AP.auto.length > 0 && (
            <div className="mb-2 border border-emerald-200 bg-emerald-50 px-3 py-2 text-fs-13 text-emerald-900">
              <button type="button" onClick={() => setShowAuto((v) => !v)} className="inline-flex items-center gap-1 font-bold" data-testid="ar-auto-toggle">{showAuto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<Wand2 size={14} /> {AP.auto.length} placed from the sheet automatically</button>
              <span className="ml-2">{Object.entries(AP.auto.reduce((o, a) => { const k = picks[a.code] || a.bd; o[k] = (o[k] || 0) + 1; return o; }, {})).map(([bd, k]) => `${nm(bd)} ${k}`).join(' · ')}</span>
              {showAuto && (
                <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(330px, 100%), 1fr))' }}>
                  {AP.auto.map((a) => (
                    <div key={a.code} className="flex items-center gap-2 bg-white px-2 py-1">
                      <span className="min-w-0 flex-1 truncate text-fs-12"><b>{a.rec.name}</b> <span className="font-mono text-slate-500">{a.code}</span><br /><span className="text-slate-500">{a.how === 'plant' ? `${master[a.code]?.pd || ''} · the plant's list` : `${a.rec.dept || '—'} · ${a.rec.sub || '—'} · ${a.how === 'learned' ? 'as the list' : 'by name'}`}</span></span>
                      <select value={picks[a.code] || a.bd} onChange={(e) => pick1(a.code, e.target.value === a.bd ? '' : e.target.value)} className={`${inp} h-8`} style={{ width: 170 }} aria-label={`Department ${a.code}`}>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                    </div>))}
                </div>)}
            </div>)}
          {AP.open.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ar-open">
              <thead><tr>{['Plant department · or sheet DEPT · SUB-DEPT', 'People', 'Budget department', ''].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{AP.open.map((g) => {
                const vals = new Set(g.people.map((r) => picks[r.code] || ''));
                const one = vals.size === 1 ? [...vals][0] : '';
                const left = g.people.filter((r) => !picks[r.code]).length;
                return (
                  <React.Fragment key={g.key}>
                    <tr className="border-b border-slate-100" style={{ background: left ? '#FFFBEB' : '#F0FDF4' }}>
                      <td className="px-2 py-1.5"><b>{g.plant ? g.dept : `${g.dept} · ${g.sub}`}</b>{g.plant && <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-fs-11 font-bold text-sky-800" title="The department as the plant's own list of people names it">plant's list</span>}{g.options.length > 1 && <div className="text-fs-11 text-slate-500">could be {g.options.map(nm).join(', ')}</div>}</td>
                      <td className="px-2 py-1.5 font-mono">{g.people.length}{left && left < g.people.length ? <span className="text-fs-11 text-amber-700"> · {left} left</span> : null}</td>
                      <td className="px-2 py-1.5">
                        <select value={one} onChange={(e) => placeGroup(g, e.target.value)} className={`${inp} w-full`} style={{ minWidth: 220, borderColor: one ? '#16A34A' : '#F59E0B' }} aria-label={`Department of ${g.key}`} data-testid={`ar-g-${g.key}`}>
                          <option value="">{vals.size > 1 ? '— mixed (per person) —' : `— place all ${g.people.length} in —`}</option>
                          {g.options.length > 0 && <optgroup label="Suggested">{g.options.map((id) => <option key={`s${id}`} value={id}>{nm(id)}</option>)}</optgroup>}
                          <optgroup label="All departments">{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>
                        </select></td>
                      <td className="px-2 py-1.5 text-right"><button type="button" onClick={() => setOpenG((o) => ({ ...o, [g.key]: !o[g.key] }))} className="inline-flex items-center gap-1 text-fs-12 font-bold" style={{ color: NAVY }} data-testid={`ar-gx-${g.key}`}>{openG[g.key] ? <ChevronDown size={14} /> : <ChevronRight size={14} />} per person</button></td>
                    </tr>
                    {openG[g.key] && (
                      <tr><td colSpan={4} className="bg-slate-50 px-2 py-2"><div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(330px, 100%), 1fr))' }}>
                        {g.people.map((r) => (
                          <div key={r.code} className="flex items-center gap-2 bg-white px-2 py-1">
                            <span className="min-w-0 flex-1 truncate text-fs-12"><b>{r.name}</b> <span className="font-mono text-slate-500">{r.code}</span><br /><span className="text-slate-500">{r.desig || r.cat}</span></span>
                            <select value={picks[r.code] || ''} onChange={(e) => pick1(r.code, e.target.value)} className={`${inp} h-8`} style={{ width: 170, borderColor: picks[r.code] ? '#16A34A' : '#F59E0B' }} aria-label={`Department ${r.code}`} data-testid={`ar-p-${r.code}`}>
                              <option value="">— choose —</option>{g.options.map((id) => <option key={`s${id}`} value={id}>{nm(id)}</option>)}<option disabled>──────────</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                          </div>))}
                      </div></td></tr>)}
                  </React.Fragment>); })}</tbody>
            </table></div>)}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="mr-auto text-fs-12 text-slate-600" style={{ textTransform: 'none' }}>{nOpen ? <><b className="text-amber-700">{nOpen} still to place</b> — their cost shows under "Not placed" till then.</> : <b className="text-emerald-700">Everyone has a department.</b>} The costing below already uses these choices.</span>
            <button type="button" onClick={savePlaces} disabled={pBusy || (!AP.auto.length && !nPicked)} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ar-map-save"><Save size={14} /> Save to people list ({AP.auto.length + nPicked})</button>
          </div>
        </section>
      )}
      {persons.length > 0 && (AP.open.length > 0 || AP.auto.length > 0) && !showMap && (
        <button type="button" onClick={() => setShowMap(true)} className={`${btn} self-start border-amber-300 bg-amber-50 text-amber-900`}><MapPin size={14} /> Department mapping{nOpen ? ` · ${nOpen} to place` : ''}</button>
      )}

      {saved && !persons.length && !draft && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-fs-13 text-amber-900">No attendance kept for {monthLabel(month)} yet. <b>Upload month sheet</b> for the month so far, or <b>Upload day sheet</b> every day — the days add up.</div>
      )}

      {view === 'day' && persons.length > 0 && DR && (<>
        <section className={card}>
          <div className="mb-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))' }} data-testid="ar-tiles">
            <Tile l="Present / plan" v={workDay ? `${nf0(DR.T.pres)} / ${nf0(PT.q)}` : nf0(DR.T.pres)} tone="#166534" s={workDay ? `${gap(DR.T.pres - PT.q)} against the plan` : 'Sunday / holiday: no plan'} />
            <Tile l="Absent" v={workDay ? nf0(abT) : '—'} tone="#991B1B" s="plan − present, department by department" />
            <Tile l="On roll" v={nf0(DR.T.n)} s={`${nf0(DR.T.abs)} not in · ${nf0(DR.T.off)} weekly off`} />
            <Tile l="OT hours / plan" v={hf ? '—' : `${nf0(DR.T.ot)}${workDay && plan ? ` / ${nf0(PT.ot)}` : ''}`} tone={workDay && plan && DR.T.ot > PT.ot ? '#B91C1C' : '#166534'} s={hf ? 'OUT punches missing' : `${nf0(DR.T.otP)} people on OT`} />
            <Tile l={hf ? 'Wages so far ₹' : 'Cost ₹'} v={rs(DR.T.total)} s={hf ? 'without OT' : `wages ${rs(DR.T.wage)} · OT ${rs(DR.T.otRs)}`} />
            <Tile l="Over / under the budget ₹" v={workDay && plan && !hf ? gap(DR.T.total - PT.rs) : '—'} tone={DR.T.total > PT.rs ? '#B91C1C' : '#15803D'} s={workDay && plan ? `budget of the day ${rs(PT.rs)}` : 'no budget on this day'} />
          </div>
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" data-testid="ar-day-dept">
            <thead><tr>{[['Department', ''], ['Plan', 'People of the budget plan'], ['In list', 'People of the department in the people list'], ['On roll', 'Marked in the attendance sheet on this day'], ['Present', 'Came: P, half day, punch missing'], ['vs plan', 'Present − plan'], ['Absent', 'Plan − present (0 when the plan is full)'], ['Off', 'Weekly off'], ['Normal h', ''], ['OT h', ''], ['OT plan', ''], ['Wage ₹', ''], ['OT ₹', ''], ['Total ₹', ''], ['Budget ₹', 'Budget of one working day'], ['Over / under ₹', '']].map(([h, tip], i) => <th key={h} title={tip} className={`${th} ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{[...dayDepts, ['=', DR.T]].map(([bd, o]) => { const all1 = bd === '='; const p = all1 ? PT : planOf[bd]; const w = (all1 ? workDay : runs(bd)) && p; const dv = w ? o.pres - p.q : null; const dr = w && plan && !hf ? o.total - p.rs : null; const N = 'px-2 py-1.5 text-right font-mono'; return (
              <tr key={bd || '-'} onClick={() => !all1 && setFd(fd === (bd || '-') ? '' : (bd || '-'))} style={{ cursor: all1 ? 'default' : 'pointer', background: all1 ? '#E8EEF7' : fd === (bd || '-') ? '#EEF2FF' : undefined }} className={`border-b border-slate-100 ${all1 ? 'font-extrabold' : 'hover:bg-slate-50'} ${bd ? '' : 'text-red-700'}`}>
                <td className="lp-nopill px-2 py-1.5 font-semibold">{all1 ? 'Total' : nm(bd)}</td>
                <td className={N}>{w ? nf0(p.q) : '—'}</td><td className={`${N} text-slate-500`}>{all1 ? nf0(Object.values(inList).reduce((a, v) => a + v, 0)) : nf0(inList[bd])}</td><td className={N}>{nf0(o.n)}</td><td className={`${N} font-bold`} style={{ color: '#166534' }}>{nf0(o.pres)}</td>
                <td className={`${N} font-bold`} style={{ color: dv == null || !dv ? '#64748B' : dv > 0 ? '#7C3AED' : '#B45309' }}>{dv == null ? '—' : gap(dv)}</td>
                <td className={N} style={{ color: (all1 ? abT : abOf(bd, o)) ? '#991B1B' : '#94A3B8' }} title={`On the roll but not in: ${nf0(o.abs)}`} data-testid={all1 ? 'ar-abs-total' : `ar-abs-${bd}`}>{(all1 ? workDay : runs(bd)) ? nf0(all1 ? abT : abOf(bd, o)) : '—'}</td><td className={`${N} text-slate-500`}>{nf0(o.off)}</td><td className={N}>{nf1(o.normal)}</td>
                <td className={`${N} font-bold`} style={{ color: w && p.ot != null && o.ot > p.ot ? '#B91C1C' : undefined }}>{nf1(o.ot)}</td><td className={`${N} text-slate-500`}>{w && p.ot != null ? nf0(p.ot) : '—'}</td>
                <td className={N}>{rs(o.wage)}</td><td className={N}>{rs(o.otRs)}</td><td className={`${N} font-extrabold`}>{rs(o.total)}</td><td className={`${N} text-slate-600`}>{w && plan ? rs(p.rs) : '—'}</td>
                <td className={`${N} font-extrabold`} style={{ color: dr == null ? '#94A3B8' : dr > 0 ? '#B91C1C' : '#15803D' }}>{dr == null ? '—' : gap(dr)}</td>
              </tr>); })}
            </tbody>
          </table><div className="mt-1 text-fs-11 text-slate-500">Plan = budget plan of a working day · On roll = marked in the sheet that day · Present = came (punch missing counts) · Absent = plan − present · a Sunday / holiday has a plan only for the departments that run all 7 days (moulding …), where a person on weekly off is not absent. Click a department to see its people below. Normal hours = paid day × {SHIFT_HRS} h (½ day ½, punch missing 1) · ₹ = {mis ? "as HR's MIS" : "the HR rate of the person's cadre (Shift & wage rules)"}.</div></div>
        </section>

        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="relative" style={{ width: 280 }}><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className={`${inp} w-full pl-7`} data-testid="ar-q" /></div>
            <select value={fd} onChange={(e) => setFd(e.target.value)} className={inp} aria-label="Department" data-testid="ar-fd"><option value="">All departments</option><option value="-">Not placed</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <div className="flex gap-1">{[['', 'All'], ['pres', 'Present'], ['abs', 'Not in (on roll)'], ['ot', 'OT'], ['none', 'Not marked'], ['np', `Not placed${DR.rows.filter((r) => !r.bd).length ? ` (${DR.rows.filter((r) => !r.bd).length})` : ''}`]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setStF(k)} className={`${btn} h-8 ${stF === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>))}</div>
            <label className="flex items-center gap-1 text-fs-12 font-semibold text-slate-600"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid="ar-all" /> people of the list not on the sheet too</label>
            <span className="ml-auto text-fs-12 text-slate-500">{dayRows.length} shown</span>
          </div>
          {(tick.size > 0 || nPicked > 0) && (
            <div className="mb-2 flex flex-wrap items-center gap-2 border px-3 py-2" style={{ borderColor: NAVY, background: '#EEF2FF' }} data-testid="ar-place-bar">
              {tick.size > 0 && <><b className="text-fs-13" style={{ color: NAVY }}>Place {tick.size} ticked in</b>
                <select value={bulkTo} onChange={(e) => placeTicked(e.target.value)} className={inp} style={{ minWidth: 220 }} aria-label="Place ticked in" data-testid="ar-bulk-to"><option value="">— choose department —</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                <button type="button" onClick={() => setTick(new Set())} className="text-fs-12 font-bold text-slate-500 hover:underline">clear ticks</button></>}
              {nPicked > 0 && <span className="ml-auto flex items-center gap-2 text-fs-13"><b style={{ color: NAVY }}>{nPicked} placed here, not saved yet</b>
                <button type="button" onClick={() => setPicks({})} className={`${btn} h-8 border-slate-300 bg-white text-slate-700`}>Undo</button>
                <button type="button" onClick={savePlaces} disabled={pBusy} className={`${btn} h-8 border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ar-place-save"><Save size={14} /> Save departments</button></span>}
            </div>)}
          <div className="overflow-x-auto"><table className="w-full border-collapse text-fs-13" style={{ minWidth: 1180 }} data-testid="ar-day">
            <thead><tr><th className={th} style={{ width: 30 }}><input type="checkbox" aria-label="Tick all not in the list" checked={tick.size > 0 && dayRows.filter((r) => !r.inList).every((r) => tick.has(r.code))} onChange={(e) => setTick(e.target.checked ? new Set(dayRows.filter((r) => !r.inList).map((r) => r.code)) : new Set())} data-testid="ar-tick-all" /></th>{['PAYCODE', 'Name', 'Department', 'Category', 'Shift', 'In', 'Out', 'Worked', 'Status', 'Normal h', 'OT h', 'Wage ₹', 'OT ₹', 'Total ₹'].map((h, i) => <th key={h} className={`${th} ${i > 8 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{dayRows.slice(0, 800).map((r) => { const c = ST_COL[r.st]; return (
              <tr key={r.code} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-2 py-1">{!r.inList && <input type="checkbox" checked={tick.has(r.code)} onChange={() => setTick((o) => { const n = new Set(o); if (n.has(r.code)) n.delete(r.code); else n.add(r.code); return n; })} aria-label={`Tick ${r.code}`} data-testid={`ar-tick-${r.code}`} />}</td>
                <td className="px-2 py-1 font-mono text-fs-12">{r.code}</td><td className="px-2 py-1 font-semibold">{r.name}</td>
                <td className="lp-nopill px-2 py-1 text-fs-12">{r.inList ? nm(r.bd) : (
                  <select value={r.bd || ''} onChange={(e) => pick1(r.code, e.target.value)} aria-label={`Department ${r.code}`} data-testid={`ar-d-${r.code}`}
                    className="h-8 w-full rounded border px-1 text-fs-12 font-bold" style={{ minWidth: 170, background: r.bd ? (picks[r.code] ? '#EEF2FF' : '#ECFDF5') : '#FEF2F2', color: r.bd ? NAVY : '#991B1B', borderColor: r.bd ? '#CBD5E1' : '#FCA5A5' }}
                    title={r.bd ? (picks[r.code] ? 'Placed here — save departments to keep it' : 'Placed from the sheet\'s DEPT · SUB-DEPT — not in the people list yet') : 'Not placed — choose the department'}>
                    <option value="">Not placed — choose</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>)}</td><td className="px-2 py-1 text-fs-12">{r.cat}</td>
                <td className="px-2 py-1 font-mono text-fs-12">{r.v?.[0] || ''}</td><td className="px-2 py-1 font-mono text-fs-12">{r.v?.[1] || ''}</td><td className="px-2 py-1 font-mono text-fs-12">{r.v?.[2] || ''}</td><td className="px-2 py-1 font-mono text-fs-12">{r.v?.[3] || ''}</td>
                <td className="px-2 py-1"><select value={r.st} onChange={(e) => edit(r.code, { st: e.target.value })} aria-label={`Status ${r.code}`} data-testid={`ar-st-${r.code}`}
                  className="h-8 rounded border px-1 text-fs-12 font-bold" style={{ background: c ? c[0] : '#fff', color: c ? c[1] : '#64748B', borderColor: '#CBD5E1' }}>
                  <option value="">— not marked —</option>{STATUSES.map((s) => <option key={s} value={s}>{s} · {ST_LABEL[s]}</option>)}</select></td>
                <td className="px-2 py-1 text-right font-mono">{nf1(r.normal)}</td>
                <td className="px-2 py-1 text-right"><input type="number" min={0} max={24} step={0.5} value={r.ot || ''} disabled={!r.st} placeholder="0" onChange={(e) => edit(r.code, { ot: e.target.value })} aria-label={`OT ${r.code}`} data-testid={`ar-ot-${r.code}`}
                  className="h-8 w-16 rounded border border-slate-300 px-1 text-right font-mono text-fs-13 disabled:bg-slate-50" /></td>
                <td className="px-2 py-1 text-right font-mono">{rs(r.wage)}</td><td className="px-2 py-1 text-right font-mono">{rs(r.otRs)}</td><td className="px-2 py-1 text-right font-mono font-bold">{rs(r.total)}</td>
              </tr>); })}</tbody>
          </table>{dayRows.length > 800 && <div className="mt-1 text-fs-12 text-slate-500">First 800 shown — search or pick a department.</div>}</div>
        </section>
      </>)}

      {view === 'grid' && persons.length > 0 && (
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="relative" style={{ width: 280 }}><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className={`${inp} w-full pl-7`} /></div>
            <select value={fd} onChange={(e) => setFd(e.target.value)} className={inp} aria-label="Department"><option value="">All departments</option><option value="-">Not placed</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <div className="ml-auto flex flex-wrap gap-2 text-fs-11">{Object.entries(ST_SHORT).filter(([s]) => s !== 'A-P').map(([s, l]) => <span key={s} className="inline-flex items-center gap-1"><span className="grid h-5 w-5 place-items-center font-bold" style={{ background: ST_COL[s][0], color: ST_COL[s][1] }}>{l}</span>{s === 'P-A' ? 'Half day' : ST_LABEL[s]}</span>)}<span>· small number = OT h · click a cell to open that day</span></div>
          </div>
          <div className="overflow-auto" style={{ maxHeight: '65vh' }}><table className="border-collapse text-fs-12" data-testid="ar-grid">
            <thead><tr><th className={th} style={{ position: 'sticky', left: 0, top: 0, zIndex: 3 }}>Person</th>
              {dataDays.map((d) => <th key={d} data-off={wd(d) === 'Sun' ? '' : undefined} className={`${th} text-center`} style={{ position: 'sticky', top: 0, zIndex: 2, padding: '4px 2px', minWidth: 30, color: wd(d) === 'Sun' ? '#991B1B' : undefined }}>{d.slice(8)}<div className="text-fs-10 font-semibold">{wd(d).slice(0, 2)}</div></th>)}
              {['P', 'A', 'OT h'].map((h) => <th key={h} className={`${th} text-right`} style={{ position: 'sticky', top: 0, zIndex: 2 }}>{h}</th>)}</tr></thead>
            <tbody>{persons.filter((p) => (!fd || (people[p.c]?.bd || '-') === fd) && match(p.c, p.n)).slice(0, 400).map((p) => { let P = 0, A = 0, O = 0; return (
              <tr key={p.c} className="border-b border-slate-100">
                <td className="whitespace-nowrap bg-white px-2 py-1" style={{ position: 'sticky', left: 0, zIndex: 1 }}><b>{p.n}</b> <span className="font-mono text-fs-11 text-slate-500">{p.c}</span></td>
                {dataDays.map((d) => { const v = p.x?.[d]; const st = v?.[4]; const c = ST_COL[st]; const ot = Number(v?.[5]) || 0; if (st) { P += st === 'P-P' || st === 'MIS' ? 1 : st === 'P-A' || st === 'A-P' ? 0.5 : 0; if (st === 'A-A') A += 1; O += ot; }
                  return <td key={d} onClick={() => { setDate(d); setQ(p.c); setView('day'); }} title={v ? `${dmy(d)} ${st}${ot ? ` · OT ${ot} h` : ''} ${v[1] || ''}–${v[2] || ''}` : `${dmy(d)} not on the sheet`}
                    className="cursor-pointer text-center font-bold" style={{ background: c ? c[0] : '#fff', color: c ? c[1] : '#CBD5E1', border: '1px solid #fff', padding: '2px 1px', lineHeight: 1.1 }}>
                    {st ? ST_SHORT[st] || st : '·'}{ot ? <div className="text-fs-10" style={{ color: '#B45309' }}>{nf1(ot)}</div> : null}</td>; })}
                <td className="px-2 text-right font-mono">{nf1(P)}</td><td className="px-2 text-right font-mono">{A}</td><td className="px-2 text-right font-mono font-bold">{nf1(O)}</td>
              </tr>); })}</tbody>
          </table></div>
        </section>
      )}

      {view === 'dept' && persons.length > 0 && MD && (
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <b className="mr-auto text-fs-14" style={{ color: NAVY }}>Departmental cost, day by day — {month}</b>
            <div className="flex gap-1">{Object.entries(METRIC).map(([k, [l]]) => <button key={k} type="button" onClick={() => setMetric(k)} className={`${btn} h-8 ${metric === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`} data-testid={`ar-m-${k}`}>{l}</button>)}</div>
          </div>
          <div className="mb-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
            <Tile l="Paid days" v={nf1(MD.T.pay)} /><Tile l="Normal h" v={nf1(MD.T.normal)} /><Tile l="OT h" v={nf1(MD.T.ot)} tone="#B45309" /><Tile l="Wage ₹" v={rs(MD.T.wage)} /><Tile l="OT ₹" v={rs(MD.T.otRs)} /><Tile l="Total ₹" v={rs(MD.T.total)} />
          </div>
          {(() => { const fmt = metric === 'total' || metric === 'pres' ? (v) => (metric === 'total' && noRs ? '—' : nf0(v)) : nf1; return (
            <div className="overflow-auto" style={{ maxHeight: '65vh' }}><table className="border-collapse text-fs-12" data-testid="ar-dept">
              <thead><tr><th className={th} style={{ position: 'sticky', left: 0, top: 0, zIndex: 3 }}>Department</th>
                {fullDays.map((d) => <th key={d} data-off={wd(d) === 'Sun' ? '' : undefined} className={`${th} text-right`} style={{ position: 'sticky', top: 0, zIndex: 2, color: wd(d) === 'Sun' ? '#991B1B' : undefined }}>{d.slice(8)}</th>)}
                <th className={`${th} text-right`} style={{ position: 'sticky', top: 0, zIndex: 2 }}>Month</th></tr></thead>
              <tbody>{[...MD.depts.entries()].sort((a, b) => ix(a[0]) - ix(b[0])).map(([bd, o]) => (
                <tr key={bd || '-'} className={`border-b border-slate-100 hover:bg-slate-50 ${bd ? '' : 'text-red-700'}`}>
                  <td className="lp-nopill whitespace-nowrap bg-white px-2 py-1 font-semibold" style={{ position: 'sticky', left: 0, zIndex: 1 }}>{nm(bd)}</td>
                  {fullDays.map((d) => <td key={d} onClick={() => { setDate(d); setFd(bd || '-'); setView('day'); }} className="cursor-pointer px-2 py-1 text-right font-mono">{o.days[d] ? fmt(o.days[d][metric]) : ''}</td>)}
                  <td className="px-2 py-1 text-right font-mono font-extrabold">{fmt(o.t[metric])}</td></tr>))}
                <tr className="font-extrabold" style={{ background: '#F8FAFC' }}><td className="px-2 py-1" style={{ position: 'sticky', left: 0, background: '#F8FAFC' }}>Total</td>
                  {fullDays.map((d) => <td key={d} className="px-2 py-1 text-right font-mono">{fmt(MD.days[d]?.[metric] || 0)}</td>)}<td className="px-2 py-1 text-right font-mono">{fmt(MD.T[metric])}</td></tr>
              </tbody>
            </table><div className="mt-1 text-fs-11 text-slate-500">Click a figure to open that department on that day. A transfer with a date moves the cost from that day on.</div></div>); })()}
        </section>
      )}
    </div>
  );
}
