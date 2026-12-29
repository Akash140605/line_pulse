import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Download, IndianRupee, Plus, Save, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import BudgetHead from '../components/BudgetHead';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { BUDGET_SEED, budgetCalc, budgetSheets, deptCalc, monthLabel, newDept, nextMonth, rupee, lakh, salaryRow } from '../utils/budget';
import { i0 } from '../utils/fmt';

/**
 * Budget & Expenses (16-12-2026, plant: "Budget Expenses Nov26 Revised.xlsx yeh dal do … sb department ka ek tab bna kr sb
 * manage kro pehle"). Every department of the plant in one table: head count by category, man-hours, OT hours, wages, OT,
 * extras and the month's total — open a department to change its people and rates; add / remove departments; one month at a
 * time (Nov-26 from the plant's sheet), a new month copies the last; the loading plan, the salary rate card and Excel in the
 * plant's layout. Figures as the plant's sheet works them out (utils/budget.js). Admin only.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1.5 text-left text-fs-12 font-bold whitespace-nowrap';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-13';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
const cell = 'h-8 w-full min-w-[64px] rounded border border-slate-300 px-1.5 text-right text-fs-13 tabular-nums';
const clone = (o) => JSON.parse(JSON.stringify(o));
const TABS = [['depts', 'Departments'], ['loading', 'Loading plan'], ['salary', 'Salary rates'], ['month', 'Month settings']];

function Tile({ label, value, sub, color = '#1F3864' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" style={{ borderTop: `3px solid ${color}`, minWidth: 0 }}>
      <div className="text-fs-11 font-bold uppercase text-slate-500" style={{ textTransform: 'none' }}>{label}</div>
      <div className="text-fs-18 font-extrabold tabular-nums" style={{ color: '#0F172A' }}>{value}</div>
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

export default function BudgetPage() {
  const [doc, setDoc] = useState(null);
  const [month, setMonth] = useState(BUDGET_SEED.month);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState('depts');
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('sheet');
  const [msg, setMsg] = useState('');

  const load = () => api.budget().then((j) => setDoc(j.doc || { months: {} })).catch((e) => { setDoc({ months: {} }); setMsg(`Could not read the budget: ${e.message}`); });
  useEffect(() => { load(); }, []);
  const months = useMemo(() => [...new Set([BUDGET_SEED.month, ...Object.keys(doc?.months || {})])].sort().reverse(), [doc]);
  const saved = doc?.months?.[month] || null;
  useEffect(() => {
    if (!doc) return;
    setDraft(clone(saved || (month === BUDGET_SEED.month ? BUDGET_SEED : { ...BUDGET_SEED, month, depts: [], actuals: [] })));
    setDirty(false); setOpen(null);
  }, [doc, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const B = draft;
  const R = useMemo(() => (B ? budgetCalc(B) : null), [B]);
  if (!B || !R) return <div className="p-4 text-fs-13 text-slate-500">Loading the budget…</div>;
  const t = R.t;

  const edit = (fn) => { setDraft((d) => { const x = clone(d); fn(x); return x; }); setDirty(true); };
  const setDept = (id, fn) => edit((x) => { const d = x.depts.find((y) => y.id === id); if (d) fn(d); });
  const save = async () => {
    setMsg('Saving…');
    try { const j = await api.budgetPost({ action: 'save', month, data: B }); setDoc(j.doc); setMsg(`Saved · ${monthLabel(month)} · ${B.depts.length} departments`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const copyNext = () => {
    if (dirty && !window.confirm('This month has changes that are not saved. Copy anyway (the copy has them)?')) return;
    let m = nextMonth(month); while (months.includes(m)) m = nextMonth(m);
    const c = clone(B); c.month = m; c.title = `Budget Sheet - ${monthLabel(m)} (C8 Plant)`; c.actuals = [];
    c.depts.forEach((d) => { if (d.extra) { d.extra = 0; d.extraNote = ''; } });
    setDoc((d) => ({ ...d }));   // keep list
    setMonth(m); setTimeout(() => { setDraft(c); setDirty(true); setMsg(`${monthLabel(m)} made from ${monthLabel(month)} — change what differs and Save`); }, 0);
  };
  const delMonth = async () => {
    if (!saved || !window.confirm(`Delete the saved budget of ${monthLabel(month)}?`)) return;
    try { const j = await api.budgetPost({ action: 'delete', month }); setDoc(j.doc); setMonth(BUDGET_SEED.month); setMsg(`${monthLabel(month)} deleted`); } catch (e) { setMsg(`Not deleted: ${e.message}`); }
  };
  const excel = () => downloadXlsx(buildXlsx(budgetSheets(B)), `Budget_Expenses_${monthLabel(month)}.xlsx`);

  let rows = R.rows.map((r, i) => ({ ...r, i }));
  if (q.trim()) rows = rows.filter((r) => r.d.name.toUpperCase().includes(q.trim().toUpperCase()));
  if (sort === 'total') rows = [...rows].sort((a, b) => b.x.total - a.x.total);
  if (sort === 'hc') rows = [...rows].sort((a, b) => b.x.hc - a.x.hc);
  const maxTot = Math.max(1, ...R.rows.map((r) => r.x.total));
  const num = (v) => (v === '' ? '' : Number(v));

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="budget">
      <BudgetHead page="budget" />
      <div className={`${card} flex flex-wrap items-end gap-2`}>
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2 text-fs-16 font-extrabold" style={{ color: '#1F3864' }}><IndianRupee size={18} /> Budget &amp; Expenses</div>
          <div className="text-fs-12 text-slate-500">{B.title || `Budget Sheet - ${monthLabel(month)}`} · {B.depts.length} departments · {saved ? `saved by ${saved.by} · ${String(saved.at || '').slice(0, 16)}` : month === BUDGET_SEED.month ? 'from the plant sheet (not saved yet)' : 'new — not saved yet'}</div>
        </div>
        <label style={{ width: 130 }}><span className={lbl}>Month</span>
          <select value={month} onChange={(e) => { if (dirty && !window.confirm('Changes not saved — leave this month?')) return; setMonth(e.target.value); }} className={inp} data-testid="budget-month">
            {[...new Set([...months, month])].sort().reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select></label>
        <button type="button" onClick={copyNext} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700" data-testid="budget-copy"><Copy size={14} /> New month (copy)</button>
        <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: '#107C41' }} data-testid="budget-excel"><Download size={14} /> Excel</button>
        {saved && <button type="button" onClick={delMonth} className="inline-flex h-9 items-center gap-1 rounded-md border border-red-300 bg-white px-2 text-fs-13 font-bold text-red-700" title="Delete this month"><Trash2 size={14} /></button>}
        <button type="button" onClick={save} className="inline-flex h-9 items-center gap-1 rounded-md px-4 text-fs-13 font-bold text-white" style={{ background: dirty ? '#B45309' : '#1F3864' }} data-testid="budget-save"><Save size={14} /> {dirty ? 'Save changes' : 'Save'}</button>
      </div>
      {msg && <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-13 font-semibold text-slate-700" data-testid="budget-msg">{msg}</div>}

      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <Tile label="Head count" value={i0(t.hc)} sub={`${B.depts.length} departments`} color="#2563EB" />
        <Tile label="Man-hours (month)" value={i0(t.manHrM)} sub={`OT hours ${i0(t.otHrM)}`} color="#0891B2" />
        <Tile label="Wages (month)" value={lakh(t.wageM)} sub="every department" color="#16A34A" />
        <Tile label="OT (month)" value={lakh(t.otM)} sub={`${t.otShare.toFixed(1)}% of wages + OT`} color="#D97706" />
        <Tile label="Month total" value={lakh(t.total)} sub={t.extra ? `incl. extras ${lakh(t.extra)}` : 'wages + OT'} color="#1F3864" />
        <Tile label="₹ / unit (grand plan)" value={t.perUnit == null ? '—' : rupee(t.perUnit, 2)} sub={`plan ${i0(t.plan)} pcs`} color="#7C3AED" />
        {t.actuals.map((a) => <Tile key={a.label} label={`${a.label} + month`} value={lakh(a.grand)} sub={`actual ${lakh(a.amount)}`} color="#475569" />)}
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist">
        {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`budget-tab-${k}`} className={`h-9 flex-1 rounded-lg px-3 text-fs-13 font-bold ${tab === k ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`} style={{ minWidth: 120 }}>{l}</button>)}
      </div>

      {tab === 'depts' && (
        <div className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a department" className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" style={{ width: 220 }} aria-label="Find a department" />
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Order">
              <option value="sheet">Sheet order</option><option value="total">Highest ₹ first</option><option value="hc">Most people first</option>
            </select>

            <button type="button" onClick={() => { const d = newDept(B); edit((x) => { x.depts.push(d); }); setOpen(d.id); setQ(''); }} className="ml-auto inline-flex h-9 items-center gap-1 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: '#16A34A' }} data-testid="budget-add"><Plus size={14} /> Add department</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="budget-table">
              <thead><tr style={TH}>
                {['#', 'Department', 'Plant', 'People by category', 'Head count', 'Man-hr / month', 'OT hr / month', 'Wages ₹', 'OT ₹', 'Extra ₹', 'Month total ₹', 'Share'].map((h, k) => <th key={h} className={`${th} ${k >= 4 && k < 11 ? 'text-right' : ''}`} style={{ textTransform: 'none' }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map(({ d, x, i }) => {
                  const on = open === d.id;
                  return (
                    <React.Fragment key={d.id}>
                      <tr className="cursor-pointer hover:bg-sky-50" style={{ background: on ? '#EFF6FF' : i % 2 ? '#FAFBFC' : '#fff' }} onClick={() => setOpen(on ? null : d.id)} data-testid={`budget-row-${d.id}`}>
                        <td className={`${td} text-center text-slate-500`}>{i + 1}</td>
                        <td className={`${td} font-bold text-slate-800`}><span className="inline-flex items-center gap-1">{on ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{d.name}</span></td>
                        <td className={td}>{d.plant}</td>
                        <td className={td}><div className="flex flex-wrap gap-1">{d.cols.map((c, k) => (Number(c.qty) ? <span key={k} className="whitespace-nowrap rounded bg-slate-100 px-1.5 text-fs-12 font-semibold text-slate-700">{c.label} <b>{c.qty}</b></span> : null))}</div></td>
                        <td className={`${td} text-right font-bold tabular-nums`}>{i0(x.hc)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(x.manHrM)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(x.otHrM)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(x.wageM)}</td>
                        <td className={`${td} text-right tabular-nums`}>{i0(x.otM)}</td>
                        <td className={`${td} text-right tabular-nums`} title={d.extraNote || ''}>{x.extra ? i0(x.extra) : '—'}</td>
                        <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: '#1F3864' }}>{i0(x.total)}</td>
                        <td className={td} style={{ minWidth: 110 }}>
                          <div className="flex items-center gap-1"><div className="h-2 flex-1 rounded bg-slate-100"><div className="h-2 rounded" style={{ width: `${(x.total / maxTot) * 100}%`, background: '#2563EB' }} /></div><span className="w-10 text-right text-fs-11 tabular-nums text-slate-600">{t.total ? ((x.total / t.total) * 100).toFixed(1) : 0}%</span></div>
                        </td>
                      </tr>
                      {on && (
                        <tr><td colSpan={12} className="border border-sky-200 bg-sky-50/60 p-2" data-testid={`budget-edit-${d.id}`}>
                          <div className="mb-2 flex flex-wrap items-end gap-2">
                            <label style={{ flex: '1 1 260px' }}><span className={lbl}>Department name</span><input value={d.name} onChange={(e) => setDept(d.id, (y) => { y.name = e.target.value; })} className={inp} /></label>
                            <label style={{ width: 110 }}><span className={lbl}>Plant</span><input value={d.plant} onChange={(e) => setDept(d.id, (y) => { y.plant = e.target.value; })} className={inp} /></label>
                            <label style={{ width: 130 }}><span className={lbl}>Working days</span><input type="number" min="0" max="31" value={d.days ?? ''} placeholder={`${B.days} (month)`} onChange={(e) => setDept(d.id, (y) => { if (e.target.value === '') delete y.days; else y.days = Number(e.target.value); })} className={inp} /></label>
                            <label style={{ width: 210 }} title="By rotation: the department runs all 7 days, its budget counts the Sundays too and a person on weekly off is not absent"><span className={lbl}>Weekly off</span><select value={d.woff || ''} onChange={(e) => setDept(d.id, (y) => { if (e.target.value) y.woff = e.target.value; else delete y.woff; })} className={inp} data-testid={`budget-woff-${d.id}`}><option value="">Automatic{/moulding\s*prod/i.test(d.name) ? ' (rotation)' : ' (from attendance)'}</option><option value="rot">By rotation, runs 7 days</option><option value="sun">Sunday off</option></select></label>
                            <label style={{ width: 150 }}><span className={lbl}>Extra amount ₹</span><input type="number" value={d.extra || ''} onChange={(e) => setDept(d.id, (y) => { y.extra = num(e.target.value) || 0; })} className={inp} /></label>
                            <label style={{ width: 170 }}><span className={lbl}>Extra for</span><input value={d.extraNote || ''} placeholder="e.g. HD 7-11 Nov" onChange={(e) => setDept(d.id, (y) => { y.extraNote = e.target.value; })} className={inp} /></label>
                            <button type="button" onClick={() => { if (window.confirm(`Remove ${d.name} from ${monthLabel(month)}?`)) { edit((x2) => { x2.depts = x2.depts.filter((y) => y.id !== d.id); }); setOpen(null); } }} className="inline-flex h-9 items-center gap-1 rounded-md border border-red-300 bg-white px-3 text-fs-13 font-bold text-red-700"><Trash2 size={14} /> Remove</button>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="border-collapse bg-white">
                              <thead><tr style={{ background: '#E8EEF7' }}><th className={th} style={{ textTransform: 'none' }}>Category</th>{d.cols.map((c, k) => (
                                <th key={k} className={th} style={{ textTransform: 'none', minWidth: 120 }}><input value={c.label} onChange={(e) => setDept(d.id, (y) => { y.cols[k].label = e.target.value; })} className="h-8 w-full rounded border border-slate-300 px-1.5 text-fs-13 font-bold" aria-label={`Category ${k + 1} name`} /></th>))}
                                <th className={th} style={{ textTransform: 'none' }}>Total</th></tr></thead>
                              <tbody>
                                {[['tag', 'New / Old', 'text'], ['qty', 'Head count', 'n'], ['ot', 'OT hours a day', 'n'], ['wage', 'Monthly wage ₹', 'n'], ['wDiv', 'Wage ÷ days', 'n'], ['otRate', 'OT monthly rate ₹', 'n'], ['otDiv', 'OT ÷ days', 'n'], ['otX', 'OT × (1 or 2)', 'n']].map(([f, l, ty]) => (
                                  <tr key={f}><td className={`${td} font-semibold text-slate-700 whitespace-nowrap`}>{l}</td>
                                    {d.cols.map((c, k) => <td key={k} className="border border-slate-200 p-0.5"><input type={ty === 'n' ? 'number' : 'text'} step="any" value={c[f] ?? ''} onChange={(e) => setDept(d.id, (y) => { y.cols[k][f] = ty === 'n' ? num(e.target.value) : e.target.value; })} className={ty === 'n' ? cell : `${cell} text-left`} aria-label={`${l} — ${c.label}`} data-testid={`budget-${d.id}-${f}-${k}`} /></td>)}
                                    <td className={`${td} text-right font-bold tabular-nums`}>{f === 'qty' ? i0(x.hc) : ''}</td></tr>))}
                                <tr style={{ background: '#F0FDF4' }}><td className={`${td} font-bold`}>Wages a day ₹</td>{x.cols.map((c, k) => <td key={k} className={`${td} text-right tabular-nums`}>{i0(c.wage)}</td>)}<td className={`${td} text-right font-bold tabular-nums`}>{i0(x.wageDay)}</td></tr>
                                <tr style={{ background: '#FFFBEB' }}><td className={`${td} font-bold`}>OT a day ₹</td>{x.cols.map((c, k) => <td key={k} className={`${td} text-right tabular-nums`}>{i0(c.ot)}</td>)}<td className={`${td} text-right font-bold tabular-nums`}>{i0(x.otDay)}</td></tr>
                              </tbody>
                            </table>
                          </div>
                          <div className="mt-1.5 text-fs-12 text-slate-600">
                            {x.days} days × (wages {rupee(x.wageDay)} + OT {rupee(x.otDay)} a day){x.extra ? ` + extra ${rupee(x.extra)}` : ''} = <b style={{ color: '#1F3864' }}>{rupee(x.total)}</b> · wage a day = monthly wage ÷ days × head count · OT a day = OT rate ÷ days ÷ 8 × OT hours × head count × 1 or 2
                          </div>
                          <button type="button" onClick={() => setDept(d.id, (y) => { y.cols.push({ label: 'New category', tag: 'OLD', qty: 0, ot: 0, wage: 0, wDiv: 30, otRate: 0, otDiv: 30, otX: 1 }); })} className="mt-1.5 inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-bold text-slate-700" disabled={d.cols.length >= 8}><Plus size={13} /> Category</button>
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
                <tr style={{ background: '#E8EEF7' }}>
                  <td className={td} /><td className={`${td} font-extrabold`} colSpan={3}>Total · {R.rows.length} departments</td>
                  <td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.hc)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.manHrM)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.otHrM)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(t.wageM)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.otM)}</td><td className={`${td} text-right font-bold tabular-nums`}>{i0(t.extra)}</td>
                  <td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: '#1F3864' }} data-testid="budget-total">{i0(t.total)}</td><td className={td} />
                </tr>
                {t.actuals.map((a) => (
                  <tr key={a.label} style={{ background: '#F8FAFC' }}><td className={td} /><td className={`${td} font-bold`} colSpan={9}>{a.label} (actual) + this month</td><td className={`${td} text-right font-extrabold tabular-nums`}>{i0(a.grand)}</td><td className={`${td} text-fs-11 text-slate-500`}>{i0(a.amount)} + {i0(t.total)}</td></tr>))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'loading' && (
        <div className={card}>
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <label style={{ flex: '1 1 260px' }}><span className={lbl}>Note</span><input value={B.loading?.note || ''} onChange={(e) => edit((x) => { x.loading.note = e.target.value; })} className={inp} /></label>
            <button type="button" onClick={() => edit((x) => { x.loading.lines.push({ line: `Line-${x.loading.lines.length + 1}`, plant: '', perDay: 0, days: 0 }); })} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><Plus size={14} /> Line</button>
          </div>
          <table className="border-collapse">
            <thead><tr style={TH}>{['Line', 'Plant', 'Req. / day', 'Avl days', 'Month req.', ''].map((h) => <th key={h} className={th} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
            <tbody>
              {R.lines.map((l, k) => (
                <tr key={k}>
                  {[['line', 'text'], ['plant', 'text'], ['perDay', 'n'], ['days', 'n']].map(([f, ty]) => <td key={f} className="border border-slate-200 p-0.5"><input type={ty === 'n' ? 'number' : 'text'} value={B.loading.lines[k][f] ?? ''} onChange={(e) => edit((x) => { x.loading.lines[k][f] = ty === 'n' ? num(e.target.value) : e.target.value; })} className={ty === 'n' ? cell : `${cell} text-left`} aria-label={`${f} ${l.line}`} /></td>)}
                  <td className={`${td} text-right font-bold tabular-nums`}>{i0(l.month)}</td>
                  <td className={td}><button type="button" onClick={() => edit((x) => { x.loading.lines.splice(k, 1); })} className="text-red-600" aria-label={`Remove ${l.line}`}><Trash2 size={14} /></button></td>
                </tr>))}
              <tr style={{ background: '#E8EEF7' }}><td className={`${td} font-extrabold`} colSpan={4}>Month loading qty</td><td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.loadQty)}</td><td className={td} /></tr>
              <tr><td className={`${td} font-bold`} colSpan={4}>Month plan</td><td className="border border-slate-200 p-0.5"><input type="number" value={B.loading.monthPlan ?? ''} onChange={(e) => edit((x) => { x.loading.monthPlan = num(e.target.value); })} className={cell} aria-label="Month plan" /></td><td className={td} /></tr>
              <tr><td className={`${td} font-bold`} colSpan={4}>Balance last month</td><td className="border border-slate-200 p-0.5"><input type="number" value={B.loading.balance ?? ''} onChange={(e) => edit((x) => { x.loading.balance = num(e.target.value); })} className={cell} aria-label="Balance last month" /></td><td className={td} /></tr>
              <tr style={{ background: '#E8EEF7' }}><td className={`${td} font-extrabold`} colSpan={4}>Grand month plan</td><td className={`${td} text-right font-extrabold tabular-nums`}>{i0(t.plan)}</td><td className={td} /></tr>
              <tr><td className={`${td} font-bold`} colSpan={4}>Budget ₹ / unit (month total ÷ grand plan)</td><td className={`${td} text-right font-extrabold tabular-nums`} style={{ color: '#7C3AED' }}>{t.perUnit == null ? '—' : rupee(t.perUnit, 2)}</td><td className={td} /></tr>
            </tbody>
          </table>
        </div>
      )}

      {tab === 'salary' && (
        <div className={`${card} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-end gap-2">
            {[['pf', 'PF % (wages)'], ['esi', 'ESI %'], ['scW', 'Service charge % (wages)'], ['scOt', 'Service charge % (OT)']].map(([k, l]) => (
              <label key={k} style={{ width: 170 }}><span className={lbl}>{l}</span><input type="number" step="any" value={B.pct?.[k] ?? ''} onChange={(e) => edit((x) => { x.pct = { ...(x.pct || {}), [k]: num(e.target.value) }; })} className={inp} /></label>))}
            <span className="text-fs-12 text-slate-500">Total = basic + PF + ESI + service charge (OT: no PF). The department rates use these totals (e.g. 15,794 / 13,824).</span>
          </div>
          {(B.salary || []).map((blk, bi) => {
            const calc = blk.rows.map((r) => salaryRow(r, B.pct));
            return (
              <div key={bi} className="overflow-x-auto">
                <input value={blk.name} onChange={(e) => edit((x) => { x.salary[bi].name = e.target.value; })} className="mb-1 h-8 rounded border border-slate-300 px-2 text-fs-13 font-bold" style={{ width: 280 }} aria-label="Rate card name" />
                <table className="border-collapse">
                  <thead>
                    <tr style={TH}><th className={th} />{blk.rows.map((r, k) => <th key={k} colSpan={2} className={th} style={{ textTransform: 'none' }}><input value={r.cat} onChange={(e) => edit((x) => { x.salary[bi].rows[k].cat = e.target.value; })} className="h-7 w-full rounded px-1 text-fs-13 font-bold text-slate-800" aria-label="Category" /></th>)}</tr>
                    <tr style={{ background: '#E8EEF7' }}><th className={th} />{blk.rows.flatMap((r, k) => [<th key={`w${k}`} className={`${th} text-right`} style={{ textTransform: 'none' }}>Wages</th>, <th key={`o${k}`} className={`${th} text-right`} style={{ textTransform: 'none' }}>OT</th>])}</tr>
                  </thead>
                  <tbody>
                    <tr><td className={`${td} font-bold`}>Basic</td>{blk.rows.flatMap((r, k) => ['wage', 'ot'].map((f) => <td key={`${f}${k}`} className="border border-slate-200 p-0.5"><input type="number" step="any" value={r[f] ?? ''} onChange={(e) => edit((x) => { x.salary[bi].rows[k][f] = num(e.target.value); })} className={cell} aria-label={`Basic ${f} ${r.cat}`} /></td>))}</tr>
                    {[['pf', 'PF'], ['esi', 'ESI'], ['sc', 'S.Charge'], ['total', 'Total']].map(([k, l]) => (
                      <tr key={k} style={k === 'total' ? { background: '#E8EEF7' } : undefined}><td className={`${td} font-bold`}>{l}</td>{calc.flatMap((c, j) => [<td key={`w${j}`} className={`${td} text-right tabular-nums ${k === 'total' ? 'font-extrabold' : ''}`}>{i0(c.W[k])}</td>, <td key={`o${j}`} className={`${td} text-right tabular-nums ${k === 'total' ? 'font-extrabold' : ''}`}>{i0(c.O[k])}</td>])}</tr>))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'month' && (
        <div className={`${card} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-end gap-2">
            <label style={{ flex: '1 1 300px' }}><span className={lbl}>Sheet title</span><input value={B.title || ''} onChange={(e) => edit((x) => { x.title = e.target.value; })} className={inp} /></label>
            <label style={{ width: 150 }}><span className={lbl}>Working days</span><input type="number" min="0" max="31" value={B.days ?? ''} onChange={(e) => edit((x) => { x.days = num(e.target.value); })} className={inp} data-testid="budget-days" /></label>
            <label style={{ width: 170 }}><span className={lbl}>Normal hours a day</span><input type="number" step="any" value={B.hrs ?? ''} onChange={(e) => edit((x) => { x.hrs = num(e.target.value); })} className={inp} /></label>
            <label style={{ width: 170 }}><span className={lbl}>OT hours a day (man-hr)</span><input type="number" step="any" value={B.otHrs ?? ''} onChange={(e) => edit((x) => { x.otHrs = num(e.target.value); })} className={inp} /></label>
          </div>
          <div>
            <div className="mb-1 flex items-center gap-2"><b className="text-fs-13" style={{ color: '#1F3864' }}>Actual amount till date</b><span className="text-fs-12 text-slate-500">each is added to this month's total (as "Till 16 Nov" in the sheet)</span>
              <button type="button" onClick={() => edit((x) => { x.actuals = [...(x.actuals || []), { label: 'Till date', amount: 0 }]; })} className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-bold text-slate-700"><Plus size={13} /> Amount</button></div>
            {(B.actuals || []).map((a, k) => (
              <div key={k} className="mb-1 flex flex-wrap items-center gap-2">
                <input value={a.label} onChange={(e) => edit((x) => { x.actuals[k].label = e.target.value; })} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" style={{ width: 280 }} aria-label="Label" />
                <input type="number" value={a.amount ?? ''} onChange={(e) => edit((x) => { x.actuals[k].amount = num(e.target.value); })} className="h-9 rounded-md border border-slate-300 px-2 text-right text-fs-13" style={{ width: 160 }} aria-label="Amount" />
                <span className="text-fs-12 text-slate-600">+ month = <b>{rupee(Number(a.amount || 0) + t.total)}</b></span>
                <button type="button" onClick={() => edit((x) => { x.actuals.splice(k, 1); })} className="text-red-600" aria-label="Remove"><Trash2 size={14} /></button>
              </div>))}
          </div>
          <div className="flex items-center gap-2 text-fs-12 text-slate-500"><Users size={14} /> Man-hours a day = normal hours × head count; OT hours a day = OT hours × head count (as the plant sheet). Saved months: {months.filter((m) => doc?.months?.[m]).map(monthLabel).join(', ') || 'none yet'}.</div>
        </div>
      )}
    </div>
  );
}
