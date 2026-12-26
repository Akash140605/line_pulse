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
import { parseMis, misModel, misSums, misSheets, misFile, misDiff, misMoney, lastFullDay, MIS_DEPTS } from '../utils/mis';

/**
 * The MIS (26-12-2026, plant: "yeh mis isi format me hum bhi generate karenge"): HR's monthly workbook made here up to any day. HR's own
 * file is uploaded once (it brings every person's BASIC, scheme and department, and HR's figures of its days); the days after it come
 * from the attendance sheet. utils/mis.js does the sums and writes the four sheets.
 */
const NAVY = '#1F3864', GREEN = '#15803D', RED = '#B91C1C', AMBER = '#B45309';
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const f1 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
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

export default function BudgetMisPage() {
  const D = useBudgetAtt({ sheet: true });
  const [toS, setTo] = useState(null);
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
  const full = useMemo(() => Math.max(lastFullDay(D.raw, D.month), M?.hrTo || 0), [D.raw, D.month, M]);
  const attTo = D.att?.to ? Number(D.att.to.slice(8)) : 0; const maxTo = Math.max(attTo, M?.hrTo || 0);
  const to = Math.min(toS?.month === D.month ? toS.d : full, maxTo) || 0;
  const S = useMemo(() => (M && to ? misSums(M, to) : null), [M, to]);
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
      setTo(null); setMsg({ t: `Saved: ${draft.file} — ${Object.keys(people).length} people, to ${draft.to}-${draft.month.slice(5)}.` }); setDraft(null);
    } catch (e) { setMsg({ bad: true, t: `Not saved: ${e.message || e}` }); }
    setBusy(false);
  };
  const excel = () => { setBusy(true); setTimeout(() => { try { downloadXlsx(buildXlsx(misSheets(M, to)), misFile(D.month, to)); } catch (e) { setMsg({ bad: true, t: `Excel not made: ${e.message || e}` }); } setBusy(false); }, 30); };

  const people = useMemo(() => {
    if (!M || !to || open !== 'people') return [];
    const s = q.trim().toLowerCase();
    return M.rows.map((r) => { const d = r.w.slice(0, to).reduce((a, b) => a + b, 0), o = r.o.slice(0, to).reduce((a, b) => a + b, 0); return { r, d, o, m: misMoney(r, d, o, M.dim) }; })
      .filter((x) => (x.d || x.o) && (!s || `${x.r.n} ${x.r.code} ${x.r.de[to - 1]} ${x.r.co}`.toLowerCase().includes(s))).sort((a, b) => b.m.net - a.m.net);
  }, [M, to, open, q]);
  const paySaved = (k, person) => { D.setMis({ ...mis, master: { ...mis.master, [k]: person } }); setMsg({ t: `Saved: ${person.n} — BASIC ${rupee(person.b)}.` }); setPay(null); };
  const VIEW = { net: ['Wages + OT ₹', 'Summary'], otE: ['OT ₹', 'Department wise ot'], mp: ['People', 'MANPOWER DETAILS'], ot: ['OT hours', ''] };
  const names = S ? S.names.filter((x) => S.dept[x]) : []; const days = Array.from({ length: to }, (_, i) => i);
  const th = { background: NAVY, color: '#fff', whiteSpace: 'nowrap' }, stick = { position: 'sticky', left: 0, zIndex: 1 };

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdmis">
      <BudgetHead page="bdmis" month={D.month} months={D.months} setMonth={D.setMonth} info={M ? `${M.rows.length} people · attendance to ${attTo || '—'}-${mm}` : null}
        extra={<>
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="MIS file" data-testid="mis-file" />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold disabled:opacity-50" style={{ color: NAVY }} data-testid="mis-up"><Upload size={14} /> Upload HR's MIS</button>
        </>} />
      {msg && <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-fs-13 font-semibold" style={msg.bad ? { borderColor: '#FCA5A5', background: '#FEF2F2', color: RED } : { borderColor: '#86EFAC', background: '#F0FDF4', color: GREEN }} data-testid="mis-msg">{msg.bad ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />} {msg.t}</div>}
      {draft && (
        <section className={card} style={{ borderLeft: `5px solid ${AMBER}` }} data-testid="mis-draft">
          <b className="text-fs-15" style={{ color: NAVY }}>{draft.file} — not saved yet</b>
          <div className="mt-1 text-fs-13 text-slate-700">{monthLabel(draft.month)} to the {draft.to} · {Object.keys(draft.people).length} people · Net CTC in the file <b>{rupee(draft.total)}</b> · worked out here <b style={{ color: Math.abs(mine - draft.total) < 50 ? GREEN : RED }}>{rupee(mine)}</b></div>
          <div className="mt-0.5 text-fs-12 text-slate-500">Kept: every person's BASIC, DA, HRA, CON, scheme and department, and HR's days and OT hours to the {draft.to}. The days after it come from the attendance sheet.</div>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="h-9 rounded-md px-4 text-fs-13 font-bold text-white disabled:opacity-50" style={{ background: GREEN }} data-testid="mis-save">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setDraft(null)} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-fs-13 font-bold text-slate-700"><X size={14} /> Cancel</button>
          </div>
        </section>)}
      {(D.loading || mis === undefined) && !draft && <div className="p-4 text-fs-13 text-slate-500">Reading…</div>}
      {!D.loading && mis === null && !draft && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900" data-testid="mis-none">HR's MIS is not uploaded yet. Upload the latest one once (for example 24-Mis Dec-2026.xlsx): it brings every person's BASIC and department. After that the MIS is made here every day from the attendance sheet.</div>)}
      {S && (<>
        <section className={`${card} flex flex-wrap items-center gap-2`}>
          <b className="text-fs-15" style={{ color: NAVY }}>MIS up to</b>
          <select value={to} onChange={(e) => setTo({ month: D.month, d: Number(e.target.value) })} className="h-9 rounded-md border border-slate-300 px-2 text-fs-14 font-bold" aria-label="Up to day" data-testid="mis-to">{Array.from({ length: maxTo }, (_, i) => i + 1).reverse().map((d) => <option key={d} value={d}>{String(d).padStart(2, '0')}-{mm}{d <= M.hrTo ? ' · HR' : ''}</option>)}</select>
          <span className="text-fs-13 text-slate-600">{to <= M.hrTo ? `HR's own figures to the ${to}` : M.hrTo ? `HR's own figures to the ${M.hrTo}, the attendance sheet from the ${M.hrTo + 1}` : 'From the attendance sheet'}{to > full ? ' · the last day is still running (punch-outs missing)' : ''}</span>
          <button type="button" disabled={busy} onClick={excel} className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-fs-14 font-bold text-white disabled:opacity-50" style={{ background: GREEN }} data-testid="mis-excel" data-lp-xl="keep"><Download size={16} /> {busy ? 'Making…' : 'Excel (HR format)'}</button>
        </section>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }} data-testid="mis-tiles">
          <Tile label={`Net CTC 1–${to}`} value={rupee(S.net)} sub={`${i0(S.people)} people`} />
          <Tile label="Wages (with charges)" value={rupee(S.w)} sub={`${i0(S.manDays)} days · earn ${rupee(S.earn)}`} color="#0F766E" />
          <Tile label="OT (with charges)" value={rupee(S.o)} sub={`${f1(S.otH)} h · earn ${rupee(S.otE)}`} color="#7C3AED" />
          <Tile label="ESIC + EPF" value={rupee(S.esic + S.epf)} sub={`ESIC ${rupee(S.esic)} · EPF ${rupee(S.epf)}`} color={AMBER} />
          <Tile label="Service charges" value={rupee(S.sw + S.so + S.tl)} sub={`contractors ${rupee(S.sw + S.so)} · Team Lease ${rupee(S.tl)}`} color="#475569" />
          <Tile label="CTC of the month" value={rupee(S.ctc)} sub={`÷ ${to} × ${M.dim} days, as the MIS`} color={RED} />
        </div>
        {fresh.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="mis-new"><b>{fresh.length} people have no BASIC filled yet</b> — taken at the basic wage of their cadre. <span className="mt-1.5 flex flex-wrap gap-1.5">{fresh.map((r) => <button key={r.key} type="button" onClick={() => setPay(r)} className="rounded-md border border-amber-400 bg-white px-2 py-1 text-fs-12 font-bold" style={{ color: NAVY }}>{r.n} ({r.code}) · fill BASIC</button>)}</span></div>}
        <section className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-15" style={{ color: NAVY }}>Department by day</b>
            <span className="ml-auto inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-300">{Object.entries(VIEW).map(([k, [l]]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className="h-8 px-3 text-fs-12 font-bold" style={view === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}</span></div>
          <div style={{ overflowX: 'auto' }}><table className="w-full border-collapse text-fs-12" data-testid="mis-dept">
            <thead><tr><th className="px-2 py-1.5 text-left" style={{ ...th, ...stick }}>Department</th><th className="px-2 py-1.5 text-right" style={th}>Total</th>{days.map((i) => <th key={i} className="px-2 py-1.5 text-right" style={{ ...th, background: i + 1 > M.hrTo ? '#1D4ED8' : NAVY }} title={i + 1 > M.hrTo ? 'From the attendance sheet' : "HR's MIS"}>{String(i + 1).padStart(2, '0')}</th>)}</tr></thead>
            <tbody>
              {names.map((x, k) => { const a = S.dept[x][view]; const bg = k % 2 ? '#F8FAFC' : '#fff'; return (
                <tr key={x} style={{ background: bg, borderTop: '1px solid #EEF2F7' }}><td className="lp-nopill px-2 py-1 font-semibold" style={{ ...stick, background: bg, whiteSpace: 'nowrap' }}>{x}</td><td className="px-2 py-1 text-right font-bold tabular-nums">{view === 'ot' ? f1(a.reduce((t, v) => t + v, 0)) : i0(a.reduce((t, v) => t + v, 0))}</td>{days.map((i) => <td key={i} className="px-2 py-1 text-right tabular-nums" style={{ color: a[i] ? undefined : '#CBD5E1' }}>{a[i] ? (view === 'ot' ? f1(a[i]) : i0(a[i])) : '—'}</td>)}</tr>); })}
              <tr style={{ background: '#E8EEF6', borderTop: `2px solid ${NAVY}` }}><td className="px-2 py-1.5 font-extrabold" style={{ ...stick, background: '#E8EEF6', color: NAVY }}>Total</td>{[null, ...days].map((i) => { const v = names.reduce((t, x) => t + (i === null ? S.dept[x][view].reduce((p, c) => p + c, 0) : S.dept[x][view][i]), 0); return <td key={i ?? 't'} className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: NAVY }}>{view === 'ot' ? f1(v) : i0(v)}</td>; })}</tr>
            </tbody></table></div>
        </section>
        <section className={card}>
          <div className="flex flex-wrap gap-2">
            {[['people', `Person by person (${i0(S.people)})`], ['diff', `Where HR's MIS differs from the attendance sheet (${i0(diff.length)})`]].map(([k, l]) => <button key={k} type="button" aria-pressed={open === k} onClick={() => setOpen(open === k ? '' : k)} className="h-9 rounded-md border px-3 text-fs-13 font-bold" style={open === k ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: NAVY, borderColor: '#CBD5E1' }} data-testid={`mis-${k}`}>{l}</button>)}
            {open === 'people' && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, code, department" className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Find a person" />}
          </div>
          {open === 'people' && <div className="mt-2" style={{ overflow: 'auto', maxHeight: 520 }}><table className="w-full border-collapse text-fs-12"><thead style={{ position: 'sticky', top: 0, zIndex: 2 }}><tr>{['Name', 'Department', 'Gross', 'Days', 'OT h', 'Earn wages', 'OT earn', 'ESIC', 'EPF', 'S. charges', 'Net CTC'].map((h, k) => <th key={h} className={`px-2 py-1.5 ${k > 1 ? 'text-right' : 'text-left'}`} style={th}>{h}</th>)}</tr></thead>
            <tbody>{people.map(({ r, d, o, m }, k) => <tr key={r.key} onClick={() => setPay(r)} title="Change the BASIC" className="cursor-pointer hover:bg-sky-50" style={{ background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' }} data-testid="mis-person"><td className="px-2 py-1"><b style={{ color: '#1D4ED8' }}>{r.n}</b><div className="text-fs-11 text-slate-500">{r.code} · {r.co}</div></td><td className="lp-nopill px-2 py-1">{r.de[to - 1]}</td>{[r.b + r.da + r.hra + r.con].map((v) => <td key="g" className="px-2 py-1 text-right tabular-nums">{i0(v)}</td>)}<td className="px-2 py-1 text-right tabular-nums">{f1(d)}</td><td className="px-2 py-1 text-right tabular-nums">{f1(o)}</td>{[m.earn, m.otE, m.esic, m.epf, m.sw + m.so + m.tl].map((v, z) => <td key={z} className="px-2 py-1 text-right tabular-nums">{i0(v)}</td>)}<td className="px-2 py-1 text-right font-bold tabular-nums">{i0(m.net)}</td></tr>)}</tbody></table></div>}
          {open === 'diff' && <div className="mt-2" style={{ overflow: 'auto', maxHeight: 520 }}><p className="mb-1 text-fs-12 text-slate-600">HR's figures are the ones used. Together they are {rupee(diff.reduce((t, x) => t + x.rs, 0))} more than the sheet alone would give.</p><table className="w-full border-collapse text-fs-12"><thead style={{ position: 'sticky', top: 0 }}><tr>{['Day', 'Name', 'Department', 'In', 'Out', 'Sheet status', 'Day: sheet → HR', 'OT h: sheet → HR', '₹'].map((h, k) => <th key={h} className={`px-2 py-1.5 ${k > 5 ? 'text-right' : 'text-left'}`} style={th}>{h}</th>)}</tr></thead>
            <tbody>{diff.slice(0, 400).map((x, k) => <tr key={`${x.code}|${x.d}`} style={{ background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' }}><td className="px-2 py-1 tabular-nums">{String(x.d).padStart(2, '0')}-{mm}</td><td className="px-2 py-1"><b>{x.n}</b> <span className="text-slate-500">{x.code}</span></td><td className="lp-nopill px-2 py-1">{x.dept}</td><td className="px-2 py-1">{x.in || '—'}</td><td className="px-2 py-1">{x.out || '—'}</td><td className="px-2 py-1">{x.st}</td><td className="px-2 py-1 text-right tabular-nums">{x.att[0]} → <b>{x.hr[0]}</b></td><td className="px-2 py-1 text-right tabular-nums">{f1(x.att[1])} → <b>{f1(x.hr[1])}</b></td><td className="px-2 py-1 text-right font-bold tabular-nums" style={{ color: x.rs > 0 ? RED : GREEN }}>{x.rs > 0 ? '+' : ''}{i0(x.rs)}</td></tr>)}</tbody></table></div>}
        </section>
        {pay && <PayPopup r={pay} dim={M.dim} onClose={() => setPay(null)} onSaved={paySaved} />}
        <p className="px-1 text-fs-12 text-slate-500">Upload the attendance sheet and the MIS is ready to its last full day; HR's file is not needed again. Click a person to change the BASIC. Wages = gross ÷ {M.dim} (days of the month) × days. OT = gross ÷ 30 ÷ 8 × OT hours × 2, in every month. Contractors: ESIC 3.25%, EPF 13%, service charges 4% of wages and 2% of OT. Team Lease: 3.5%. A half day or a missing punch counts as a day, an OFF on a week day counts, a Sunday only when worked.</p>
      </>)}
    </div>
  );
}
