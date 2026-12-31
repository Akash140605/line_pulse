import React, { useMemo, useRef, useState } from 'react';
import { Download, Upload, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { api } from '../api';
import useBudgetAtt from '../components/useBudgetAtt';
import { misOf } from '../components/useMis';
import Popup from '../components/Popup';
import BudgetHead from '../components/BudgetHead';
import { readWorkbook } from '../utils/sheetRead';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { monthLabel, rupee } from '../utils/budget';
import { normCode, parseMis, misModel, misSums, misSheets, misFile, misDiff, misCounts, misSay, misMoney, misSundays, lastFullDay, MIS_DEPTS } from '../utils/mis';
import { i0, f1 } from '../utils/fmt';

/**
 * The MIS (26-12-2026, plant: "yeh mis isi format me hum bhi generate karenge"): HR's monthly workbook made here up to any day. HR's own
 * file brings every person's BASIC, scheme and department. The days and OT are the attendance sheet's by the rules; what HR changed by
 * hand is shown apart (tab HR changes), and the tab Formulas shows every step with real numbers. utils/mis.js does the sums.
 */
const NAVY = '#1F3864', GREEN = '#15803D', RED = '#B91C1C', AMBER = '#B45309';
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const Tile = ({ label, value, sub, color = NAVY }) => (
  <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm" style={{ borderTop: `4px solid ${color}` }}>
    <div className="text-fs-12 font-bold text-slate-500">{label}</div>
    <div className="text-fs-20 font-extrabold tabular-nums" style={{ color, whiteSpace: 'nowrap' }}>{value}</div>
    {sub && <div className="text-fs-12 text-slate-500">{sub}</div>}
  </div>);

/** the pay of one person: BASIC, DA, HRA, CON, scheme, MIS department (26-12-2026: a new person needs no file of HR) */
function PayPopup({ r, dim, onClose, onSaved }) {
  const [v, setV] = useState({ b: r.b, da: r.da, hra: r.hra, con: r.con, tl: r.tl, dept: r.de[r.de.length - 1] });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const day = misMoney(v, 1, 0, dim).net, ot = misMoney(v, 0, 1, dim).net; const cls = 'h-10 w-full rounded-md border border-slate-300 px-2 text-fs-15 font-bold';
  const save = async () => { setBusy(true); setErr(''); try { const j = await api.budgetMisPerson({ key: r.key, code: r.code, n: r.n, co: r.co, ...v }); onSaved(r.key, j.person); } catch (e) { setErr(e.message || String(e)); setBusy(false); } };
  return (
    <Popup onClose={onClose} label="Pay of a person" width={480}>
      <b className="block text-fs-16" style={{ color: NAVY }}>{r.n}</b><div className="text-fs-12 text-slate-500">{r.code} · {r.co}</div>
      <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {[['b', 'BASIC ₹ a month'], ['da', 'DA'], ['hra', 'HRA'], ['con', 'CON']].map(([k, l]) => <label key={k} className="text-fs-12 font-bold text-slate-600">{l}<input type="number" min="0" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value === '' ? '' : Number(e.target.value) })} className={cls} data-testid={`pay-${k}`} /></label>)}
        <label className="text-fs-12 font-bold text-slate-600">Charges<select value={v.tl} onChange={(e) => setV({ ...v, tl: Number(e.target.value) })} className={cls}><option value={0}>Contractor (ESIC, EPF, 4% / 2%)</option><option value={1}>Team Lease (3.5%)</option></select></label>
        <label className="text-fs-12 font-bold text-slate-600">MIS department<select value={v.dept} onChange={(e) => setV({ ...v, dept: e.target.value })} className={cls}>{[...new Set([v.dept, ...MIS_DEPTS])].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="mt-2 text-fs-13 text-slate-700">A day <b>{rupee(day)}</b> · an OT hour <b>{rupee(ot)}</b> (with charges)</div>
      {err && <div className="mt-2 text-fs-13 font-semibold" style={{ color: RED }}>Not saved: {err}</div>}
      <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onClose} className="h-10 rounded-md border border-slate-300 bg-white px-4 text-fs-14 font-bold text-slate-700">Cancel</button><button type="button" disabled={busy || !(Number(v.b) > 0)} onClick={save} className="h-10 rounded-md px-5 text-fs-14 font-bold text-white disabled:opacity-50" style={{ background: GREEN }} data-testid="pay-save">{busy ? 'Saving…' : 'Save'}</button></div>
    </Popup>);
}

const TH = { background: NAVY, color: '#fff', whiteSpace: 'nowrap' };
const Head = ({ list, left = 1 }) => <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr>{list.map((h, k) => <th key={h} className={`px-2 py-1.5 ${k >= left ? 'text-right' : 'text-left'}`} style={TH}>{h}</th>)}</tr></thead>;
const zebra = (k) => ({ background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' });

/** what HR changed by hand: our MIS → HR's MIS, day by day, then every change (26-12-2026: shown, not used) */
function HrTab({ M, diff: all, mm, raw, month, from, to: to0 }) {
  const to = Math.min(to0, M.hrTo); const diff = useMemo(() => all.filter((x) => x.d >= from && x.d <= to), [all, from, to]);
  const [day, setDay] = useState(0);
  const mine = useMemo(() => (to >= from ? misSums(M, to, from).net : 0), [M, to, from]); const span = from === to ? `${to}` : `${from}–${to}`;
  const sum = diff.reduce((t, x) => t + x.rs, 0);
  const days = useMemo(() => { const m = new Map(); for (const x of diff) { const o = m.get(x.d) || { d: x.d, n: 0, day: 0, ot: 0, rs: 0, g: new Map() }; o.n += 1; o.day += x.hr[0] - x.att[0]; o.ot += x.hr[1] - x.att[1]; o.rs += x.rs; const w = misSay(x).say; o.g.set(w, (o.g.get(w) || 0) + 1); m.set(x.d, o); } return [...m.values()].sort((a, b) => a.d - b.d); }, [diff]);
  const list = day && days.some((o) => o.d === day) ? diff.filter((x) => x.d === day) : diff;
  if (!M.hrTo) return <section className={card}>HR's MIS of {monthLabel(month)} is not uploaded, so there is nothing to compare.</section>;
  if (to < from) return <section className={card} data-testid="mis-hr-none">HR's MIS is only to the {M.hrTo}-{mm}. Take a From date up to that day to compare.</section>;
  const sg = (v, f = i0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v))}`;
  const excel = () => { const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v, s: 'hprText' }), N = (v) => ({ v, s: 'dec1' });
    downloadXlsx(buildXlsx([{ name: 'HR changes', freezeRow: 1, cols: [8, 12, 26, 22, 9, 9, 10, 24, 24, 10, 10, 12].map((width) => ({ width })), rows: [['Date', 'Paycode', 'Name', 'Department', 'In', 'Out', 'Status', 'By the attendance', 'HR wrote', 'OT: ours', 'OT: HR', '₹'].map(H), ...list.map((x) => [C(`${String(x.d).padStart(2, '0')}-${mm}`), C(x.code), C(x.n), C(x.dept), C(x.in), C(x.out), C(x.st), C(misSay(x).from), C(misSay(x).to), N(x.att[1]), N(x.hr[1]), { v: Math.round(x.rs), s: 'int' }])] }]), `HR_changes_${month}_${from}-${to}.xlsx`); };
  return (
    <section className={card} data-testid="mis-hr">
      <b className="text-fs-16" style={{ color: NAVY }}>What HR changed by hand, {span} {monthLabel(month)}</b>
      <div className="text-fs-13 text-slate-600">These changes are not in our MIS. Our MIS is the attendance sheet by the rules.</div>
      <div className="mt-1 text-fs-13 text-slate-700"><b>Present → Absent</b>: the punches are there, HR wrote absent. <b>Absent → Present</b>: no punch, HR wrote present. <b>OT 2 h → 3 h</b>: the punches give 2 h, HR wrote 3 h.</div>
      <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }} data-testid="mis-hr-tiles">
        <Tile label={`Our MIS ${span}`} value={rupee(mine)} sub="attendance + formulas" />
        <Tile label="HR's hand changes" value={`${sum >= 0 ? '+' : '−'} ${rupee(Math.abs(sum))}`} sub={`${i0(diff.length)} person-days`} color={AMBER} />
        <Tile label={`HR's MIS ${span}`} value={rupee(mine + sum)} sub="the two together" color={GREEN} />
      </div>
      <b className="mt-3 block text-fs-14" style={{ color: NAVY }}>Day by day — click a day for its people</b>
      <div className="mt-1" style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-12"><Head list={['Day', 'What HR did', 'People', 'Paid days', 'OT hours', '₹']} left={2} />
        <tbody>{days.map((o, k) => <tr key={o.d} onClick={() => setDay(day === o.d ? 0 : o.d)} className="cursor-pointer hover:bg-sky-50" style={{ ...zebra(k), ...(day === o.d ? { background: '#DBEAFE' } : {}) }}><td className="px-2 py-1 font-bold tabular-nums" style={{ color: '#1D4ED8', whiteSpace: 'nowrap' }}>{String(o.d).padStart(2, '0')}-{mm}</td><td className="px-2 py-1">{[...o.g.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w, c]) => <span key={w} className="inline-block" style={{ whiteSpace: 'nowrap', marginRight: 16 }}>{w}: <b>{c}</b></span>)}{o.g.size > 4 ? <span className="text-slate-500">+ {o.g.size - 4} more</span> : null}</td><td className="px-2 py-1 text-right tabular-nums">{o.n}</td><td className="px-2 py-1 text-right tabular-nums">{sg(o.day)}</td><td className="px-2 py-1 text-right tabular-nums">{sg(o.ot, f1)}</td><td className="px-2 py-1 text-right font-bold tabular-nums" style={{ color: o.rs > 0 ? RED : GREEN }}>{sg(o.rs)}</td></tr>)}</tbody></table></div>
      <div className="mt-3 flex flex-wrap items-center gap-2"><b className="text-fs-14" style={{ color: NAVY }}>{day ? `${String(day).padStart(2, '0')}-${mm}: ` : 'Every change: '}{i0(list.length)}</b>{day ? <button type="button" onClick={() => setDay(0)} className="h-8 rounded-md border border-slate-300 bg-white px-3 text-fs-12 font-bold" style={{ color: NAVY }}>All days</button> : null}
        <button type="button" onClick={excel} data-lp-xl="keep" className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: GREEN }}><Download size={14} /> Excel</button></div>
      <div className="mt-1" style={{ overflow: 'auto', maxHeight: 520 }}><table className="w-full border-collapse text-fs-12" data-testid="mis-hr-list"><Head list={['Day', 'Name', 'Department', 'In', 'Out', 'By the attendance', 'HR wrote', '₹']} left={7} />
        <tbody>{list.slice(0, 500).map((x, k) => <tr key={`${x.code}|${x.d}`} style={zebra(k)}><td className="px-2 py-1 tabular-nums" style={{ whiteSpace: 'nowrap' }}>{String(x.d).padStart(2, '0')}-{mm}</td><td className="px-2 py-1"><b>{x.n}</b> <span className="text-slate-500">{x.code}</span></td><td className="lp-nopill px-2 py-1">{x.dept}</td><td className="px-2 py-1">{x.in || '—'}</td><td className="px-2 py-1">{x.out || '—'}</td><td className="px-2 py-1">{misSay(x).from}</td><td className="px-2 py-1 font-bold" style={{ color: AMBER }}>{misSay(x).to}</td><td className="px-2 py-1 text-right font-bold tabular-nums" style={{ color: x.rs > 0 ? RED : GREEN }}>{sg(x.rs)}</td></tr>)}</tbody></table></div>
      {!raw?.length && <div className="text-fs-12 text-slate-500">The attendance sheet of this month has no punches.</div>}
    </section>);
}

const ST_TXT = { 'P-P': 'Full day', 'P-A': 'Half day (left early)', 'A-P': 'Half day (came late)', MIS: 'Miss punch', OFF: 'Weekly off', 'A-A': 'Absent' };
/** 28-12-2026: a Sunday — what goes to who came, and the weekly off that is in no total */
function SundayCard({ M, S, from, to, mm, n = '' }) {
  const L = useMemo(() => misSundays(M, to, from), [M, to, from]); if (!L.length) return null;
  const T = L.reduce((a, x) => { for (const k of Object.keys(a)) a[k] += x[k]; return a; }, { came: 0, day: 0, otP: 0, otH: 0, ot: 0, off: 0, offRs: 0 });
  const row = (x, h) => <><td className="px-2 py-1.5 text-right tabular-nums">{i0(x.came)}</td><td className="px-2 py-1.5 text-right tabular-nums">{i0(x.day)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f1(x.otH)}</td><td className="px-2 py-1.5 text-right tabular-nums">{i0(x.ot)}</td><td className={`px-2 py-1.5 text-right tabular-nums ${h}`} style={{ color: NAVY }}>{i0(x.day + x.ot)}</td><td className="px-2 py-1.5 text-right tabular-nums" style={{ background: '#FFFBEB' }}>{i0(x.off)}</td><td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ background: '#FFFBEB', color: AMBER }}>{i0(x.offRs)}</td></>;
  return (
    <section className={card} data-testid="mis-sunday">
      <b className="text-fs-16" style={{ color: NAVY }}>{n ? `${n} · ` : ''}Sunday — where the money goes</b>
      <div className="mt-2" style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-13"><Head list={['Sunday', 'Came', 'Day ₹', 'OT h', 'OT ₹', 'In the MIS ₹', 'Weekly off', 'Not in the MIS ₹']} left={1} />
        <tbody>{L.map((x, k) => <tr key={x.d} style={zebra(k)}><td className="px-2 py-1.5 font-bold">{String(x.d).padStart(2, '0')}-{mm}</td>{row(x, 'font-bold')}</tr>)}
          <tr style={{ background: '#E8EEF6', borderTop: `2px solid ${NAVY}` }}><td className="px-2 py-1.5 font-extrabold" style={{ color: NAVY }}>Total</td>{row(T, 'font-extrabold')}</tr></tbody></table></div>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-fs-13 text-slate-700">
        <li><b>Came on Sunday</b>: 1 day (gross ÷ {M.dim}) and every hour worked as OT × 2. This is in the MIS.</li>
        <li><b>Weekly off</b>: HR writes 1 in the second Sunday column, but TTL Days = SUM(all days) <b>−</b> the weekly-off columns, so the off is <b>not paid in the Net CTC</b>. The budget has only working days too; the departments that run all 7 days (moulding …) have a budget for the Sundays they work. Their weekly off falls on a week day: HR's MIS pays that one as 1 day.</li>
        <li>With the off paid, the MIS of these days would be {rupee(S.net)} + {rupee(T.offRs)} = <b>{rupee(S.net + T.offRs)}</b>.</li>
      </ul>
    </section>);
}

/** how the MIS is worked out: every step as its formula, with one person's numbers and the plant's total */
function CalcTab({ M, S, from, to, mm, raw, who, setWho }) {
  const list = useMemo(() => [...M.rows].sort((a, b) => a.n.localeCompare(b.n)), [M]);
  const r = M.rows.find((x) => x.key === who) || M.rows.reduce((a, x) => { const v = x.o.slice(from - 1, to).reduce((p, c) => p + c, 0); return !a || v > a.v ? { v, x } : a; }, null)?.x;
  const counts = useMemo(() => misCounts(M, raw, to, from), [M, raw, to, from]);
  if (!r) return null;
  const nD = to - from + 1, d = r.w.slice(from - 1, to).reduce((a, b) => a + b, 0), o = r.o.slice(from - 1, to).reduce((a, b) => a + b, 0), m = misMoney(r, d, o, M.dim), g = r.b + r.da + r.hra + r.con;
  const e = m.earn, x = m.otE, z = (v) => i0(v); const T = S;
  const steps = [
    ['Gross', 'M', 'BASIC + DA + HRA + CON', `${z(r.b)} + ${z(r.da)} + ${z(r.hra)} + ${z(r.con)}`, g, null],
    ['Earn wages', 'CL', `Gross ÷ ${M.dim} (days of the month) × days`, `${z(g)} ÷ ${M.dim} × ${f1(d)}`, e, T.earn],
    ['OT earn', 'CM', 'Gross ÷ 30 ÷ 8 × OT hours × 2 (every month)', `${z(g)} ÷ 30 ÷ 8 × ${f1(o)} × 2`, x, T.otE],
    ['Gross earn', 'CN', 'Earn wages + OT earn', `${z(e)} + ${z(x)}`, e + x, T.earn + T.otE],
    ['ESIC', 'CO', '3.25% of Gross earn (contractors)', r.tl ? 'Team Lease scheme: none' : `${z(e + x)} × 3.25%`, m.esic, T.esic],
    ['EPF', 'CP', '13% of earned BASIC + DA + CON, without HRA and OT (contractors)', r.tl ? 'Team Lease scheme: none' : `${z(m.basic + m.da + m.con)} × 13%`, m.epf, T.epf],
    ['S. charges 4%', 'CQ', '4% of Earn wages (contractors)', r.tl ? 'Team Lease scheme: none' : `${z(e)} × 4%`, m.sw, T.sw],
    ['S. charges 2%', 'CR', '2% of OT earn (contractors)', r.tl ? 'Team Lease scheme: none' : `${z(x)} × 2%`, m.so, T.so],
    ['S. charges 3.5%', 'CS', '3.5% of Gross earn, instead of the four above (Team Lease, Pawan Hans)', r.tl ? `${z(e + x)} × 3.5%` : 'contractor: none', m.tl, T.tl],
  ];
  return (<>
    <section className={card} data-testid="mis-calc">
      <div className="flex flex-wrap items-center gap-2"><b className="text-fs-16" style={{ color: NAVY }}>1 · The money, step by step</b>
        <label className="ml-auto flex items-center gap-1 text-fs-13 font-bold text-slate-600">Person <select value={r.key} onChange={(ev) => setWho(ev.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" style={{ maxWidth: 240 }} data-testid="calc-who">{list.map((p) => <option key={p.key} value={p.key}>{p.n} · {p.code}</option>)}</select></label></div>
      <div className="text-fs-13 text-slate-600"><b>{r.n}</b> · {r.co} · {r.tl ? 'Team Lease scheme' : 'contractor scheme'} · {String(from).padStart(2, "0")} to {String(to).padStart(2, "0")}-{mm}: <b>{f1(d)}</b> days, <b>{f1(o)}</b> OT hours</div>
      <div className="mt-2" style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-13"><Head list={['Step', 'Excel col.', 'Formula', 'With the numbers', `${r.n.split(' ')[0]} ₹`, 'All people ₹']} left={4} />
        <tbody>{steps.map(([a, col, f, w, v, t], k) => <tr key={a} style={zebra(k)}><td className="px-2 py-1.5 font-bold" style={{ color: NAVY, whiteSpace: 'nowrap' }}>{a}</td><td className="px-2 py-1.5 font-mono text-slate-500">{col}</td><td className="px-2 py-1.5">{f}</td><td className="px-2 py-1.5 tabular-nums text-slate-700" style={{ whiteSpace: 'nowrap' }}>{w}</td><td className="px-2 py-1.5 text-right font-bold tabular-nums">{z(v)}</td><td className="px-2 py-1.5 text-right tabular-nums">{t == null ? '' : z(t)}</td></tr>)}
          <tr style={{ background: '#E8EEF6', borderTop: `2px solid ${NAVY}` }}><td className="px-2 py-2 font-extrabold" style={{ color: NAVY }}>Net CTC</td><td className="px-2 py-2 font-mono text-slate-500">CT</td><td className="px-2 py-2" colSpan={2}>Gross earn + ESIC + EPF + S. charges</td><td className="px-2 py-2 text-right font-extrabold tabular-nums" style={{ color: NAVY }}>{z(m.net)}</td><td className="px-2 py-2 text-right font-extrabold tabular-nums" style={{ color: NAVY }} data-testid="calc-total">{z(T.net)}</td></tr>
          <tr style={{ borderTop: '1px solid #EEF2F7' }}><td className="px-2 py-1.5 font-bold" style={{ color: NAVY }}>CTC of the month</td><td className="px-2 py-1.5 font-mono text-slate-500">Summary B3</td><td className="px-2 py-1.5">Net CTC of everybody ÷ {nD} days × {M.dim}</td><td className="px-2 py-1.5 tabular-nums text-slate-700" style={{ whiteSpace: 'nowrap' }}>{z(T.net)} ÷ {nD} × {M.dim}</td><td /><td className="px-2 py-1.5 text-right font-bold tabular-nums">{z(T.ctc)}</td></tr></tbody></table></div>
    </section>
    <SundayCard M={M} S={S} from={from} to={to} mm={mm} />
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))' }}>
      <section className={card}>
        <b className="text-fs-16" style={{ color: NAVY }}>2 · What counts as a day</b>
        <div className="mt-2" style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-13" data-testid="calc-days"><Head list={['Status in the sheet', 'On', 'Counted', 'Person-days', 'Paid days']} left={2} />
          <tbody>{counts.map((c, k) => <tr key={`${c.st}${c.sun}${c.day}`} style={zebra(k)}><td className="px-2 py-1.5"><b>{c.st}</b> {ST_TXT[c.st] || ''}{c.sun ? (c.day ? ', worked' : '') : ''}</td><td className="px-2 py-1.5">{c.sun ? 'Sunday' : 'week day'}</td><td className="px-2 py-1.5 text-right font-bold" style={{ color: c.day ? GREEN : '#94A3B8' }}>{c.day}</td><td className="px-2 py-1.5 text-right tabular-nums">{i0(c.n)}</td><td className="px-2 py-1.5 text-right font-bold tabular-nums">{i0(c.n * c.day)}</td></tr>)}
            <tr style={{ background: '#E8EEF6', borderTop: `2px solid ${NAVY}` }}><td className="px-2 py-1.5 font-extrabold" style={{ color: NAVY }} colSpan={3}>Total</td><td className="px-2 py-1.5 text-right font-extrabold tabular-nums">{i0(counts.reduce((t, c) => t + c.n, 0))}</td><td className="px-2 py-1.5 text-right font-extrabold tabular-nums">{i0(S.manDays)}</td></tr></tbody></table></div>
      </section>
      <section className={card}>
        <b className="text-fs-16" style={{ color: NAVY }}>3 · OT hours</b>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-fs-13 text-slate-700">
          <li>The OT hours are the OT column of the attendance sheet: <b>{f1(S.otH)} h</b> from the {from} to the {to}.</li>
          <li>The sheet gives OT from 45 min after the shift end, to the nearest half hour. G84 ends 17:30: out 19:31 = 2:01 after = <b>2 h</b>.</li>
          <li>On a weekly off or a Sunday every worked hour is OT, less the lunch.</li>
          <li>Miss punch: one evening punch of a day shift is read as the OUT and gets its OT. One morning punch counts the day, without OT.</li>
          <li>A night shift with one punch counts the day, without OT.</li>
        </ul>
        <b className="mt-3 block text-fs-14" style={{ color: NAVY }}>{r.n}: day by day</b>
        <div className="mt-1" style={{ overflow: 'auto', maxHeight: 300 }}><table className="w-full border-collapse text-fs-12"><Head list={['Day', 'Shift', 'In', 'Out', 'Status', 'Day', 'OT h', '₹']} left={5} />
          <tbody>{r.w.slice(from - 1, to).map((a, i0_) => { const i = i0_ + from - 1; const p = raw.find((q) => normCode(q.c) === r.key); const v = p?.x?.[`${M.month}-${String(i + 1).padStart(2, '0')}`] || []; return <tr key={i} style={zebra(i)}><td className="px-2 py-1 tabular-nums">{String(i + 1).padStart(2, '0')}-{mm}</td><td className="px-2 py-1">{v[0] || '—'}</td><td className="px-2 py-1">{v[1] || '—'}</td><td className="px-2 py-1">{v[2] || '—'}</td><td className="px-2 py-1">{v[4] || '—'}</td><td className="px-2 py-1 text-right tabular-nums">{a}</td><td className="px-2 py-1 text-right tabular-nums">{f1(r.o[i])}</td><td className="px-2 py-1 text-right font-bold tabular-nums">{i0(misMoney(r, a, r.o[i], M.dim).net)}</td></tr>; })}</tbody></table></div>
      </section>
    </div>
  </>);
}

export default function BudgetMisPage() {
  const D = useBudgetAtt({ sheet: true, ranged: true });
  const [view, setView] = useState('net');
  const [draft, setDraft] = useState(null);   // a read MIS, not saved yet
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState('');
  const [q, setQ] = useState('');
  const fileRef = useRef(null);
  const [pay, setPay] = useState(null);
  const mis = D.mis;
  const M = useMemo(() => (mis && D.raw && D.people ? misModel({ month: D.month, persons: D.raw, people: D.people, mis }) : null), [mis, D.raw, D.people, D.month]);
  const full = useMemo(() => lastFullDay(D.raw, D.month), [D.raw, D.month]);
  const [tab, setTab] = useState('mis');
  const [who, setWho] = useState('');
  const attTo = D.att?.to ? Number(D.att.to.slice(8)) : 0; const maxTo = attTo;
  const to = Math.min(D.range ? Number(D.range.to.slice(8)) : full, maxTo) || 0, from = D.range ? Number(D.range.from.slice(8)) : 1; const ok = to >= from;   // 26-12-2026: From – To, the same range as the other budget pages
  const S = useMemo(() => (M && to && ok ? misSums(M, to, from) : null), [M, to, from, ok]);
  const diff = useMemo(() => (M && D.raw?.length ? misDiff(M, D.raw) : []), [M, D.raw]);
  const fresh = useMemo(() => (M ? M.rows.filter((r) => r.isNew) : []), [M]);
  const mm = D.month.slice(5);

  const pick = async (f) => {
    if (!f) return; setMsg(null); setBusy(true);
    try {
      const wb = await readWorkbook(await f.arrayBuffer(), ['MIS']);
      setDraft(parseMis(wb[0].rows, f.name));
    } catch (e) { setMsg({ bad: true, t: `Could not read the MIS: ${e.message || e}` }); }
    setBusy(false); if (fileRef.current) fileRef.current.value = '';
  };
  const mine = useMemo(() => { if (!draft) return 0; const dim = new Date(Number(draft.month.slice(0, 4)), Number(draft.month.slice(5)), 0).getDate(); return Object.values(draft.people).reduce((t, p) => t + misMoney(p, p.w.reduce((a, b) => a + b, 0), p.o.reduce((a, b) => a + b, 0), dim).net, 0); }, [draft]);
  const save = async () => {
    setBusy(true);
    try {
      const people = Object.fromEntries(Object.entries(draft.people).map(([k, { net, ...p }]) => [k, p]));   // eslint-disable-line no-unused-vars
      const j = await api.budgetMisSave({ month: draft.month, to: draft.to, file: draft.file, total: draft.total, people });
      if (draft.month !== D.month) D.setMonth(draft.month); else D.setMis(misOf(j));
      setMsg({ t: `Saved: ${draft.file} — ${Object.keys(people).length} people, to ${draft.to}-${draft.month.slice(5)}-${draft.month.slice(0, 4)}.` }); setDraft(null);
    } catch (e) { setMsg({ bad: true, t: `Not saved: ${e.message || e}` }); }
    setBusy(false);
  };
  const excel = () => { setBusy(true); setTimeout(() => { try { downloadXlsx(buildXlsx(misSheets(M, to, from)), misFile(D.month, to, from)); } catch (e) { setMsg({ bad: true, t: `Excel not made: ${e.message || e}` }); } setBusy(false); }, 30); };

  const people = useMemo(() => {
    if (!M || !to || open !== 'people') return [];
    const s = q.trim().toLowerCase();
    return M.rows.map((r) => { const d = r.w.slice(from - 1, to).reduce((a, b) => a + b, 0), o = r.o.slice(from - 1, to).reduce((a, b) => a + b, 0); return { r, d, o, m: misMoney(r, d, o, M.dim) }; })
      .filter((x) => (x.d || x.o) && (!s || `${x.r.n} ${x.r.code} ${x.r.de[to - 1]} ${x.r.co}`.toLowerCase().includes(s))).sort((a, b) => b.m.net - a.m.net);
  }, [M, to, from, open, q]);
  const paySaved = (k, person) => { D.setMis({ ...mis, master: { ...mis.master, [k]: person } }); setMsg({ t: `Saved: ${person.n} — BASIC ${rupee(person.b)}.` }); setPay(null); };
  const VIEW = { net: ['Wages + OT ₹', 'Summary'], otE: ['OT ₹', 'Department wise ot'], mp: ['People', 'MANPOWER DETAILS'], ot: ['OT hours', ''] };
  const names = S ? S.names.filter((x) => S.dept[x]) : []; const days = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => i + from - 1);
  const th = { background: NAVY, color: '#fff', whiteSpace: 'nowrap' }, stick = { position: 'sticky', left: 0, zIndex: 1 };

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdmis">
      <BudgetHead page="bdmis" month={D.month} months={D.months} setMonth={D.setMonth} range={D.range} setRange={D.setRange} last={full ? `${D.month}-${String(full).padStart(2, '0')}` : null} info={M ? `${M.rows.length} people · attendance to ${attTo || '—'}-${mm}-${D.month.slice(0, 4)}` : null}
        extra={<>
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="MIS file" data-testid="mis-file" />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold disabled:opacity-50" style={{ color: NAVY }} data-testid="mis-up"><Upload size={14} /> Upload HR's MIS</button>
        </>} />
      {msg && <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-fs-13 font-semibold" style={msg.bad ? { borderColor: '#FCA5A5', background: '#FEF2F2', color: RED } : { borderColor: '#86EFAC', background: '#F0FDF4', color: GREEN }} data-testid="mis-msg">{msg.bad ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />} {msg.t}</div>}
      {draft && (
        <section className={card} style={{ borderLeft: `5px solid ${AMBER}` }} data-testid="mis-draft">
          <b className="text-fs-15" style={{ color: NAVY }}>{draft.file} — not saved yet</b>
          <div className="mt-1 text-fs-13 text-slate-700">{monthLabel(draft.month)} to the {draft.to} · {Object.keys(draft.people).length} people · Net CTC in the file <b>{rupee(draft.total)}</b> · worked out here <b style={{ color: Math.abs(mine - draft.total) < 50 ? GREEN : RED }}>{rupee(mine)}</b></div>
          <div className="mt-0.5 text-fs-12 text-slate-500">Kept: every person's BASIC, DA, HRA, CON, scheme and department, and HR's days and OT hours to the {draft.to} to show what HR changed. The MIS itself is made from the attendance sheet.</div>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="h-9 rounded-md px-4 text-fs-13 font-bold text-white disabled:opacity-50" style={{ background: GREEN }} data-testid="mis-save">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setDraft(null)} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-fs-13 font-bold text-slate-700"><X size={14} /> Cancel</button>
          </div>
        </section>)}
      {(D.loading || mis === undefined) && !draft && <div className="p-4 text-fs-13 text-slate-500">Reading…</div>}
      {!D.loading && mis === null && !draft && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900" data-testid="mis-none">HR's MIS is not uploaded yet. Upload the latest one once (for example 24-Mis Dec-2026.xlsx): it brings every person's BASIC and department. After that the MIS is made here every day from the attendance sheet.</div>)}
      {M && !ok && <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900" data-testid="mis-range-none">No attendance in these days: the sheet is to the {maxTo}-{mm}. <button type="button" onClick={() => D.setRange(null)} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: NAVY }}>Full month</button></div>}
      {S && <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="tablist" aria-label="MIS">
        {[['mis', 'MIS'], ['hr', `HR changes (${i0(diff.filter((x) => x.d >= from && x.d <= to).length)})`], ['calc', 'Formulas']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="h-11 rounded-lg px-1 text-fs-14 font-extrabold" style={tab === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: NAVY, border: '1px solid #CBD5E1' }} data-testid={`mis-tab-${k}`}>{l}</button>)}
      </div>}
      {S && tab === 'hr' && <HrTab M={M} S={S} diff={diff} mm={mm} raw={D.raw} month={D.month} from={from} to={to} />}
      {S && tab === 'calc' && <CalcTab M={M} S={S} from={from} to={to} mm={mm} raw={D.raw} who={who} setWho={setWho} />}
      {S && tab === 'mis' && (<>
        <section className={`${card} flex flex-wrap items-center gap-2`}>
          <b className="text-fs-15" style={{ color: NAVY }} data-testid="mis-span">MIS {String(from).padStart(2, '0')}-{mm}-{D.month.slice(0, 4)} to {String(to).padStart(2, '0')}-{mm}-{D.month.slice(0, 4)}</b>
          <span className="text-fs-13 text-slate-600">From the attendance sheet by the MIS rules, no hand changes{to > full ? ' · the last day is still running (punch-outs missing)' : ''}</span>
          <button type="button" disabled={busy} onClick={excel} className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-fs-14 font-bold text-white disabled:opacity-50" style={{ background: GREEN }} data-testid="mis-excel" data-lp-xl="keep"><Download size={16} /> {busy ? 'Making…' : 'Excel (HR format)'}</button>
        </section>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }} data-testid="mis-tiles">
          <Tile label={`Net CTC ${from === to ? to : `${from}–${to}`}`} value={rupee(S.net)} sub={`${i0(S.people)} people`} />
          <Tile label="Wages (with charges)" value={rupee(S.w)} sub={`${i0(S.manDays)} days · earn ${rupee(S.earn)}`} color="#0F766E" />
          <Tile label="OT (with charges)" value={rupee(S.o)} sub={`${f1(S.otH)} h · earn ${rupee(S.otE)}`} color="#7C3AED" />
          <Tile label="ESIC + EPF" value={rupee(S.esic + S.epf)} sub={`ESIC ${rupee(S.esic)} · EPF ${rupee(S.epf)}`} color={AMBER} />
          <Tile label="Service charges" value={rupee(S.sw + S.so + S.tl)} sub={`contractors ${rupee(S.sw + S.so)} · Team Lease ${rupee(S.tl)}`} color="#475569" />
          {(() => { const w = misSundays(M, to, from).reduce((t, x) => ({ n: t.n + x.off, rs: t.rs + x.offRs }), { n: 0, rs: 0 }); return w.n ? <Tile label="Sunday off — not in the MIS" value={rupee(w.rs)} sub={`${i0(w.n)} weekly offs · see Formulas`} color="#94A3B8" /> : null; })()}
          <Tile label="CTC of the month" value={rupee(S.ctc)} sub={`÷ ${to - from + 1} × ${M.dim} days, as the MIS`} color={RED} />
        </div>
        {fresh.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="mis-new"><b>{fresh.length} people have no BASIC filled yet</b> — taken at the basic wage of their cadre. <span className="mt-1.5 flex flex-wrap gap-1.5">{fresh.map((r) => <button key={r.key} type="button" onClick={() => setPay(r)} className="rounded-md border border-amber-400 bg-white px-2 py-1 text-fs-12 font-bold" style={{ color: NAVY }}>{r.n} ({r.code}) · fill BASIC</button>)}</span></div>}
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>Department by day</b>
            <span className="ml-auto inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-300">{Object.entries(VIEW).map(([k, [l]]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className="h-8 px-3 text-fs-12 font-bold" style={view === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}</span></div>
          <div style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-12" data-testid="mis-dept">
            <thead><tr><th className="px-2 py-1.5 text-left" style={{ ...th, ...stick }}>Department</th><th className="px-2 py-1.5 text-right" style={th}>Total</th>{days.map((i) => <th key={i} className="px-2 py-1.5 text-right" style={th}>{String(i + 1).padStart(2, '0')}</th>)}</tr></thead>
            <tbody>
              {names.map((x, k) => { const a = S.dept[x][view]; const bg = k % 2 ? '#F8FAFC' : '#fff'; return (
                <tr key={x} style={{ background: bg, borderTop: '1px solid #EEF2F7' }}><td className="lp-nopill px-2 py-1 font-semibold" style={{ ...stick, background: bg, whiteSpace: 'nowrap' }}>{x}</td><td className="px-2 py-1 text-right font-bold tabular-nums">{view === 'ot' ? f1(a.reduce((t, v) => t + v, 0)) : i0(a.reduce((t, v) => t + v, 0))}</td>{days.map((i) => <td key={i} className="px-2 py-1 text-right tabular-nums" style={{ color: a[i] ? undefined : '#CBD5E1' }}>{a[i] ? (view === 'ot' ? f1(a[i]) : i0(a[i])) : '—'}</td>)}</tr>); })}
              <tr style={{ background: '#E8EEF6', borderTop: `2px solid ${NAVY}` }}><td className="px-2 py-1.5 font-extrabold" style={{ ...stick, background: '#E8EEF6', color: NAVY }}>Total</td>{[null, ...days].map((i) => { const v = names.reduce((t, x) => t + (i === null ? S.dept[x][view].reduce((p, c) => p + c, 0) : S.dept[x][view][i]), 0); return <td key={i ?? 't'} className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: NAVY }}>{view === 'ot' ? f1(v) : i0(v)}</td>; })}</tr>
            </tbody></table></div>
        </section>
        <section className={card}>
          <div className="flex flex-wrap gap-2">
            {[['people', `Person by person (${i0(S.people)})`]].map(([k, l]) => <button key={k} type="button" aria-pressed={open === k} onClick={() => setOpen(open === k ? '' : k)} className="h-9 rounded-md border px-3 text-fs-13 font-bold" style={open === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: NAVY, borderColor: '#CBD5E1' }} data-testid={`mis-${k}`}>{l}</button>)}
            {open === 'people' && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, code, department" className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Find a person" />}
          </div>
          {open === 'people' && <div className="mt-2" style={{ overflow: 'auto', maxHeight: 520 }}><table className="w-full border-collapse text-fs-12"><thead style={{ position: 'sticky', top: 0, zIndex: 2 }}><tr>{['Name', 'Department', 'Gross', 'Days', 'OT h', 'Earn wages', 'OT earn', 'ESIC', 'EPF', 'S. charges', 'Net CTC'].map((h, k) => <th key={h} className={`px-2 py-1.5 ${k > 1 ? 'text-right' : 'text-left'}`} style={th}>{h}</th>)}</tr></thead>
            <tbody>{people.map(({ r, d, o, m }, k) => <tr key={r.key} onClick={() => setPay(r)} title="Change the BASIC" className="cursor-pointer hover:bg-sky-50" style={{ background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' }} data-testid="mis-person"><td className="px-2 py-1"><b style={{ color: '#1D4ED8' }}>{r.n}</b><div className="text-fs-11 text-slate-500">{r.code} · {r.co}</div></td><td className="lp-nopill px-2 py-1">{r.de[to - 1]}</td>{[r.b + r.da + r.hra + r.con].map((v) => <td key="g" className="px-2 py-1 text-right tabular-nums">{i0(v)}</td>)}<td className="px-2 py-1 text-right tabular-nums">{f1(d)}</td><td className="px-2 py-1 text-right tabular-nums">{f1(o)}</td>{[m.earn, m.otE, m.esic, m.epf, m.sw + m.so + m.tl].map((v, z) => <td key={z} className="px-2 py-1 text-right tabular-nums">{i0(v)}</td>)}<td className="px-2 py-1 text-right font-bold tabular-nums">{i0(m.net)}</td></tr>)}</tbody></table></div>}
        </section>
        {pay && <PayPopup r={pay} dim={M.dim} onClose={() => setPay(null)} onSaved={paySaved} />}
        <p className="px-1 text-fs-12 text-slate-500">Upload the attendance sheet and the MIS is ready to its last full day. Click a person to change the BASIC. The tab Formulas shows how every figure is worked out.</p>
      </>)}
    </div>
  );
}
