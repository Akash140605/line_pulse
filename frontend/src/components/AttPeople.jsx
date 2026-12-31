import { ddt } from '../utils/fmt';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { api } from '../api';
import { openPage } from './useBudgetAtt';
import { unpackPersons, personSum, dayPay } from '../utils/attendance';
import { i0, f1, dm as dmy, wd2 as wd } from '../utils/fmt';

/**
 * Attendance — people and punches (19-12-2026, plant: "micro detail punch tk dekhna … kon se department me kon sa banda"):
 * every budget department with its people (from the uploaded attendance sheet), each person's days as coloured cells, and a
 * click opens the person's punch card — shift, IN, OUT, hours, status, OT and ₹ of every day. Also the revision history of
 * the month's uploads (AttRevisions): who joined, left, changed department, which punches changed.
 */
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
/** status → [short, bg, fg, name] */
export const ST = {
  'P-P': ['P', '#DCFCE7', '#166534', 'Present'], MIS: ['M', '#FEF3C7', '#92400E', 'Punch missing'], 'P-A': ['½', '#FEF9C3', '#854D0E', 'Half day'], 'A-P': ['½', '#FEF9C3', '#854D0E', 'Half day'],
  'A-A': ['A', '#FEE2E2', '#991B1B', 'Absent'], OFF: ['O', '#E2E8F0', '#475569', 'Weekly off'],
};
const stOf = (s) => ST[s] || [s ? s.slice(0, 2) : '·', '#F1F5F9', '#64748B', s || 'Not on rolls'];

function Chip({ s, title, size = 20, muted = false }) {
  const [t, bg, fg] = stOf(s);
  return <span title={title} style={{ display: 'inline-flex', width: size, height: size, alignItems: 'center', justifyContent: 'center', borderRadius: 4, background: bg, color: fg, fontSize: size < 20 ? 10 : 11, fontWeight: 800, opacity: muted ? 0.4 : 1 }}>{t}</span>;
}

/** the punch card of one person */
export function PunchCard({ p, S, dates, workSet, onClose }) {
  return createPortal(
    <div role="dialog" aria-label={`Punches of ${p.n}`} className="fixed inset-0 flex items-start justify-center overflow-y-auto p-4" style={{ background: 'rgba(15,23,42,.45)', zIndex: 1010 }} onClick={onClose}>
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()} data-testid="att-punchcard">
        <div className="flex items-start gap-3 px-4 py-3 text-white" style={{ background: 'linear-gradient(120deg,#0B2545,#1F4E8C)' }}>
          <div className="min-w-0 flex-1">
            <div className="text-fs-18 font-extrabold">{p.n} <span className="text-fs-13 font-bold" style={{ opacity: 0.8 }}>· {p.c}</span></div>
            <div className="text-fs-12" style={{ opacity: 0.9 }}>{p.dn || `${p.s} (${p.d})`}{p.hr ? ` · HR ${p.hr}` : ''} · {p.g} · {p.k} → {p.cat} · {p.co}{p.j ? ` · joined ${p.j}` : ''}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1" style={{ background: 'rgba(255,255,255,.15)' }}><X size={18} /></button>
        </div>
        <div className="grid gap-2 px-4 py-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))' }}>
          {[['Present days', f1(S.p), GREEN], ['Absent', f1(S.a), S.a ? RED : GREEN], ['Weekly off', i0(S.off), '#475569'], ['Punch missing', i0(S.mis), S.mis ? AMBER : GREEN], ['OT hours', f1(S.ot), NAVY], ['Wages ₹', i0(S.wage), NAVY], ['OT ₹', i0(S.otRs), NAVY], ['Wages + OT ₹', i0(S.rs), NAVY]].map(([k, v, c]) => (
            <div key={k} className="rounded-lg px-2 py-1.5 text-center" style={{ background: '#F7F9FC', border: '1px solid #E2E8F0' }}><div className="text-fs-10 font-bold uppercase text-slate-500">{k}</div><div className="text-fs-16 font-extrabold tabular-nums" style={{ color: c }}>{v}</div></div>))}
        </div>
        <div className="px-4 pb-4">
          <table className="w-full border-collapse text-fs-13">
            <thead><tr style={{ background: NAVY, color: '#fff' }}>{['Date', 'Day', 'Shift', 'IN', 'OUT', 'Hours', 'Status', 'OT h', '₹'].map((h) => <th key={h} className="px-2 py-1.5 text-left text-fs-12" style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
            <tbody>
              {dates.map((d) => {
                const v = p.x[d]; const pay = v ? dayPay(v[4]) : 0; const rs = !v ? 0 : p.mc ? (p.mc[d]?.w || 0) + (p.mc[d]?.o || 0) : pay * S.dayWage + (Number(v[5]) || 0) * S.otHr;   // 28-12-2026: with HR's MIS the day as the MIS costs it
                const [, bg, fg, nm] = stOf(v?.[4]);
                const short = v && v[4] === 'P-P' && v[3] && Number(v[3].split(':')[0]) < 8;
                return (
                  <tr key={d} style={{ background: workSet.has(d) ? undefined : '#F8FAFC', borderBottom: '1px solid #EEF2F7' }}>
                    <td className="px-2 py-1 font-bold">{dmy(d)}</td>
                    <td className="px-2 py-1 text-slate-500">{wd(d)}</td>
                    <td className="px-2 py-1">{v?.[0] || '—'}</td>
                    <td className="px-2 py-1 font-mono">{v?.[1] || <span className="text-slate-300">—</span>}</td>
                    <td className="px-2 py-1 font-mono">{v?.[2] || <span className="text-slate-300">—</span>}</td>
                    <td className="px-2 py-1 font-mono" style={{ color: short ? AMBER : undefined, fontWeight: short ? 800 : 400 }} title={short ? 'Present, less than 8 hours' : ''}>{v?.[3] || '—'}</td>
                    <td className="px-2 py-1"><span className="rounded px-1.5 py-0.5 text-fs-12 font-bold" style={{ background: bg, color: fg }}>{v ? `${v[4]} · ${nm}` : 'not on rolls'}</span></td>
                    <td className="px-2 py-1 text-right tabular-nums">{v && Number(v[5]) ? f1(v[5]) : '—'}</td>
                    <td className="px-2 py-1 text-right font-bold tabular-nums">{rs ? i0(rs) : '—'}</td>
                  </tr>);
              })}
            </tbody>
          </table>
          <div className="mt-2 text-fs-11 text-slate-500">₹ a day = pay of the day (P-P 1, half day ½, MIS 1) × day wage ₹ {i0(S.dayWage)} ({p.cat}) + OT h × ₹ {f1(S.otHr)} an OT hour · amber hours = present, less than 8 h · grey row = not a working day</div>
        </div>
      </div>
    </div>, document.body
  );
}

export function AttPeople({ month, draftPersons, R, plan }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [flt, setFlt] = useState('all');
  const [openG, setOpenG] = useState(() => new Set());
  const [card, setCard] = useState(null);
  const [sort, setSort] = useState('name');
  useEffect(() => {
    if (draftPersons) { setRows(draftPersons); return; }
    setRows(null); setErr('');
    api.budgetAttP(month).then((j) => setRows(unpackPersons(j.rows, j.dates))).catch((e) => { setRows([]); setErr(e.message || String(e)); });
  }, [month, draftPersons]);
  const dates = [...R.daily, ...(R.partial || [])].map((d) => d.date).sort();   // a day without its OUT punches is shown, not summed
  const workSet = useMemo(() => new Set(R.workDays), [R]);
  const last = [...R.workDays].pop();
  // every person with their sums and their budget row
  const P = useMemo(() => (rows || []).map((p) => {
    const g = `${p.d} · ${p.s}`; const row = R.rows.find((r) => r.sheet.includes(g));
    return { p, S: personSum(p, plan, row?.days || R.workDays), row: row?.key || g, rowName: row?.name || g };
  }), [rows, R, plan]);
  if (rows === null) return <div className="p-3 text-fs-13 text-slate-500">Reading the people of the sheet…</div>;
  if (!rows.length) return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-amber-900" data-testid="att-nopunch">
      <b className="text-fs-16">Punches of every person are not kept for this month yet</b>
      <span className="text-fs-13">{err || 'This month\'s sheet was uploaded before the punches were kept. Upload the same attendance sheet once more — every person, every day\'s IN / OUT / status / OT then shows here.'}</span>
      <button type="button" onClick={() => openPage('bdentry')} className="mt-1 rounded-lg px-4 py-2 text-fs-14 font-bold text-white" style={{ background: NAVY }}>Upload the attendance sheet</button>
    </div>);
  const ql = q.trim().toLowerCase();
  const pass = (o) => (!ql || o.p.n.toLowerCase().includes(ql) || o.p.c.toLowerCase().includes(ql))
    && (!dept || o.row === dept)
    && (flt === 'all' || (flt === 'abs' && o.p.x[last]?.[4] === 'A-A') || (flt === 'mis' && o.S.mis > 0) || (flt === 'high' && o.S.absPct > 20) || (flt === 'ot' && o.S.ot >= 40) || (flt === 'zero' && o.S.p === 0));
  const shown = P.filter(pass);
  const groups = [...R.rows].sort((a, b) => (a.sl || 0) - (b.sl || 0)).map((r) => ({ key: r.key, name: r.name, list: shown.filter((o) => o.row === r.key) })).filter((g) => g.list.length);
  const expandAll = !!ql || flt !== 'all' || !!dept;
  const flip = (k) => setOpenG((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const cnt = (f) => P.filter(f).length;
  const chips = [['all', `All (${P.length})`], ['abs', `Absent on ${dmy(last)} (${cnt((o) => o.p.x[last]?.[4] === 'A-A')})`], ['mis', `Punch missing (${cnt((o) => o.S.mis > 0)})`], ['high', `Absent > 20% (${cnt((o) => o.S.absPct > 20)})`], ['ot', `OT ≥ 40 h (${cnt((o) => o.S.ot >= 40)})`], ['zero', `Never came (${cnt((o) => o.S.p === 0)})`]];

  return (
    <section className="flex flex-col gap-2.5" data-testid="att-people">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-300 px-2" style={{ maxWidth: 300 }}>
          <Search size={15} className="text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or pay code" className="min-w-0 flex-1 text-fs-13 outline-none" aria-label="Search a person" data-testid="att-search" />
        </label>
        <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Department" style={{ maxWidth: 280 }}>
          <option value="">All departments</option>{R.rows.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Sort people">
          {[['name', 'Sort: name'], ['abs', 'Sort: absent % ↓'], ['ot', 'Sort: OT hours ↓'], ['rs', 'Sort: ₹ ↓'], ['p', 'Sort: present ↑']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="flex flex-wrap gap-1">
          {chips.map(([k, l]) => <button key={k} type="button" aria-pressed={flt === k} onClick={() => setFlt(k)} className="h-8 rounded-full px-2.5 text-fs-12 font-bold" style={flt === k ? { background: NAVY, color: '#fff' } : { background: '#EEF4FC', color: NAVY, border: '1px solid #BFD3EE' }}>{l}</button>)}
        </div>
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-fs-11 text-slate-500">{Object.entries({ 'P-P': 0, MIS: 0, 'P-A': 0, 'A-A': 0, OFF: 0 }).map(([s]) => <span key={s} className="inline-flex items-center gap-1"><Chip s={s} />{stOf(s)[3]}</span>)}</span>
      </div>
      <div className="text-fs-12 text-slate-600">{i0(shown.length)} of {i0(P.length)} people · click a department to open it, a person for the punch card · grey column = Sunday / holiday (not a working day)</div>
      {groups.map((g) => {
        const on = expandAll || openG.has(g.key);
        const pr = g.list.filter((o) => dayPay(o.p.x[last]?.[4] || '') > 0).length;
        const ab = g.list.filter((o) => o.p.x[last]?.[4] === 'A-A').length;
        const due = g.list.reduce((t, o) => t + o.S.due, 0), aw = g.list.reduce((t, o) => t + o.S.aW, 0);
        const ot = g.list.reduce((t, o) => t + o.S.ot, 0), rs = g.list.reduce((t, o) => t + o.S.rs, 0);
        const cmp = { name: (a2, b2) => a2.p.n.localeCompare(b2.p.n), abs: (a2, b2) => b2.S.absPct - a2.S.absPct, ot: (a2, b2) => b2.S.ot - a2.S.ot, rs: (a2, b2) => b2.S.rs - a2.S.rs, p: (a2, b2) => a2.S.p - b2.S.p }[sort];
        const stick = (left, w, bg) => ({ position: 'sticky', left, zIndex: 2, background: bg, minWidth: w, maxWidth: w });
        return (
          <div key={g.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => flip(g.key)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left" style={{ background: on ? 'linear-gradient(90deg,#EEF4FC,#fff)' : '#fff', borderLeft: `4px solid ${NAVY}` }} aria-expanded={on}>
              <span className="text-fs-12" style={{ color: NAVY }}>{on ? '▾' : '▸'}</span>
              <b className="lp-nopill text-fs-14" style={{ color: NAVY }}>{g.name}</b>
              <span className="rounded-full px-2 text-fs-12 font-bold" style={{ background: '#E2E8F0', color: '#334155' }}>{g.list.length} people</span>
              <span className="text-fs-12 font-semibold" style={{ color: GREEN }}>{pr} present on {dmy(last)}</span>
              {ab > 0 && <span className="text-fs-12 font-semibold" style={{ color: RED }}>{ab} absent</span>}
              <span className="ml-auto flex flex-wrap gap-1.5 text-fs-11 font-bold">
                <span className="rounded px-1.5 py-0.5" style={{ background: due && (aw / due) > 0.1 ? '#FEF3C7' : '#DCFCE7', color: due && (aw / due) > 0.1 ? AMBER : GREEN }}>absent {due ? ((aw / due) * 100).toFixed(1) : 0}%</span>
                <span className="rounded px-1.5 py-0.5" style={{ background: '#EDE9FE', color: '#6D28D9' }}>OT {i0(ot)} h</span>
                <span className="rounded px-1.5 py-0.5" style={{ background: '#E0E7FF', color: NAVY }}>wages + OT ₹ {i0(rs)}</span>
              </span>
            </button>
            {on && (
              <div className="overflow-x-auto">
                <table className="border-collapse text-fs-12" style={{ minWidth: '100%' }}>
                  <thead><tr style={{ background: '#F1F5F9', color: '#475569' }}>
                    <th className="px-2 py-1 text-left font-bold" style={{ ...stick(0, 190, '#F1F5F9') }}>Name · code</th>
                    <th className="px-2 py-1 text-left font-bold" style={{ minWidth: 150 }}>Role · contractor</th>
                    {['Present / due', 'Abs %', 'OT h', 'Wages ₹', 'OT ₹', 'Total ₹'].map((h) => <th key={h} className="px-2 py-1 text-right font-bold" style={{ whiteSpace: 'nowrap' }}>{h}</th>)}
                    {dates.map((d) => { const w = workSet.has(d); return <th key={d} data-off={w ? undefined : ''} className="py-1 text-center font-bold" style={{ minWidth: 21, padding: '2px 1px', background: w ? '#F1F5F9' : '#E2E8F0', color: w ? '#334155' : '#94A3B8', lineHeight: 1.05 }}>{d.slice(8, 10)}<div style={{ fontSize: 9, fontWeight: 600 }}>{wd(d)[0]}</div></th>; })}
                  </tr></thead>
                  <tbody>
                    {[...g.list].sort(cmp).map((o, i) => {
                      const bg = i % 2 ? '#FAFBFC' : '#fff';
                      return (
                        <tr key={o.p.c} className="cursor-pointer hover:bg-sky-50" style={{ borderTop: '1px solid #EEF2F7', background: bg }} onClick={() => setCard(o)} data-testid="att-person">
                          <td className="px-2 py-1" style={stick(0, 190, bg)}><b className="block truncate" title={o.p.n}>{o.p.n}</b><span className="font-mono text-fs-11 text-slate-400">{o.p.c}</span></td>
                          <td className="px-2 py-1 text-slate-600"><span className="block truncate" style={{ maxWidth: 170 }}>{o.p.g} · {o.p.cat}</span><span className="block truncate text-fs-11 text-slate-400" style={{ maxWidth: 170 }}>{o.p.co}</span></td>
                          <td className="px-2 py-1 text-right tabular-nums">{f1(o.S.p)} / {o.S.due}</td>
                          <td className="px-2 py-1 text-right tabular-nums"><span className="rounded px-1 font-bold" style={{ background: o.S.absPct > 20 ? '#FEE2E2' : o.S.absPct > 10 ? '#FEF3C7' : 'transparent', color: o.S.absPct > 20 ? RED : o.S.absPct > 10 ? AMBER : GREEN }}>{o.S.absPct.toFixed(0)}</span></td>
                          <td className="px-2 py-1 text-right tabular-nums" style={{ color: o.S.ot >= 40 ? '#6D28D9' : undefined, fontWeight: o.S.ot >= 40 ? 800 : 400 }}>{f1(o.S.ot)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{i0(o.S.wage)}</td><td className="px-2 py-1 text-right tabular-nums">{i0(o.S.otRs)}</td>
                          <td className="px-2 py-1 text-right font-bold tabular-nums">{i0(o.S.rs)}</td>
                          {dates.map((d) => { const v = o.p.x[d]; const w = workSet.has(d); return <td key={d} className="text-center" style={{ padding: '2px 1px', background: w ? undefined : '#F1F5F9' }}><Chip size={18} muted={!w && v?.[4] !== 'P-P'} s={v?.[4]} title={v ? `${dmy(d)} ${wd(d)} · ${v[4]} · ${v[1] || '—'}–${v[2] || '—'} · ${v[3] || '0:00'} h · OT ${v[5] || 0}${w ? '' : ' · not a working day'}` : `${dmy(d)} not on rolls`} /></td>; })}
                        </tr>);
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
      {!groups.length && <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-fs-13 text-slate-500">Nobody matches.</div>}
      {card && <PunchCard p={card.p} S={card.S} dates={dates} workSet={workSet} onClose={() => setCard(null)} />}
    </section>
  );
}

/** the uploads of the month and what each changed */
export function AttRevisions({ att }) {
  const revs = att?.revs || [];
  const [open, setOpen] = useState(0);
  if (!revs.length) return <div className="rounded-xl border border-slate-200 bg-white p-4 text-fs-13 text-slate-600">No revisions yet — each upload of the attendance sheet adds one here, with who joined, who left, who changed department and which punches changed.</div>;
  const L = ({ title, list, render, color }) => (list?.length ? (
    <div className="min-w-0">
      <div className="mb-1 text-fs-12 font-extrabold" style={{ color }}>{title}</div>
      <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 text-fs-12">{list.map(render)}</div>
    </div>) : null);
  return (
    <section className="flex flex-col gap-2" data-testid="att-revs">
      {revs.map((r, i) => {
        const on = open === i;
        return (
          <div key={`${r.at}-${i}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => setOpen(on ? -1 : i)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left" style={{ background: on ? '#EEF4FC' : '#fff' }} aria-expanded={on}>
              <span className="rounded-md px-2 py-0.5 text-fs-12 font-extrabold text-white" style={{ background: i === 0 ? GREEN : '#64748B' }}>{i === 0 ? 'Current' : `Rev ${revs.length - i}`}</span>
              <b className="text-fs-13" style={{ color: NAVY }}>{ddt(r.at?.slice(0, 16))}</b>
              <span className="text-fs-12 text-slate-600">by {r.by} · {r.file} · {dmy(r.from)} – {dmy(r.to)} · {i0(r.people)} people</span>
              <span className="ml-auto flex flex-wrap gap-1 text-fs-11 font-bold">
                {r.first ? <span className="rounded-full px-2 py-0.5" style={{ background: '#E2E8F0', color: '#334155' }}>first upload</span> : <>
                  {r.newDays?.length > 0 && <span className="rounded-full px-2 py-0.5" style={{ background: '#DBEAFE', color: '#1E40AF' }}>+{r.newDays.length} new days</span>}
                  <span className="rounded-full px-2 py-0.5" style={{ background: '#DCFCE7', color: GREEN }}>+{r.nJoined || 0} joined</span>
                  <span className="rounded-full px-2 py-0.5" style={{ background: '#FEE2E2', color: RED }}>−{r.nLeft || 0} left</span>
                  <span className="rounded-full px-2 py-0.5" style={{ background: '#FEF3C7', color: AMBER }}>{r.nMoved || 0} moved</span>
                  <span className="rounded-full px-2 py-0.5" style={{ background: '#EDE9FE', color: '#6D28D9' }}>{r.nChanged || 0} punches changed</span>
                </>}
              </span>
            </button>
            {on && !r.first && (
              <div className="grid gap-3 p-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', background: '#F8FAFC' }}>
                <L title={`Joined (${r.nJoined || 0})`} color={GREEN} list={r.joined} render={(x) => <div key={x[0]}><span className="font-mono text-slate-500">{x[0]}</span> <b>{x[1]}</b> · {x[2]}</div>} />
                <L title={`Left / not in the sheet (${r.nLeft || 0})`} color={RED} list={r.left} render={(x) => <div key={x[0]}><span className="font-mono text-slate-500">{x[0]}</span> <b>{x[1]}</b> · {x[2]}</div>} />
                <L title={`Department / category changed (${r.nMoved || 0})`} color={AMBER} list={r.moved} render={(x) => <div key={x[0]}><span className="font-mono text-slate-500">{x[0]}</span> <b>{x[1]}</b>: {x[2]} → <b>{x[3]}</b></div>} />
                <L title={`Punches changed on earlier days (${r.nChanged || 0}${r.nChanged > (r.changed?.length || 0) ? `, first ${r.changed.length}` : ''})`} color="#6D28D9" list={r.changed} render={(x, k) => (
                  <div key={`${x[0]}-${x[2]}-${k}`}><span className="font-mono text-slate-500">{x[0]}</span> <b>{x[1]}</b> {dmy(x[2])}: <span className="text-slate-500">{x[3] ? `${x[3][0]} ${x[3][1] || '—'}–${x[3][2] || '—'} OT ${x[3][3] || 0}` : '—'}</span> → <b>{x[4] ? `${x[4][0]} ${x[4][1] || '—'}–${x[4][2] || '—'} OT ${x[4][3] || 0}` : '—'}</b></div>)} />
                {!(r.nJoined || r.nLeft || r.nMoved || r.nChanged) && <div className="text-fs-13 text-slate-600">No person changed — {r.newDays?.length ? `only ${r.newDays.length} new day${r.newDays.length > 1 ? 's' : ''} added (${r.newDays.map(dmy).join(', ')})` : 'the same sheet again'}.</div>}
              </div>
            )}
            {on && r.first && <div className="p-3 text-fs-13 text-slate-600" style={{ background: '#F8FAFC' }}>First sheet of the month — the next upload is compared with it.</div>}
          </div>
        );
      })}
    </section>
  );
}
