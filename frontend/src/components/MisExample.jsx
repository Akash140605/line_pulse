import React, { useState } from 'react';
import { misMoney, OT_DAYS, OT_HRS, OT_X } from '../utils/mis';
import { evalPunch, shiftLine, toMin, hm, dur } from '../utils/shiftRules';

/**
 * One person's pay worked out from the punch to the Net CTC, every step with its formula and its numbers (26-12-2026, plant: "isme sari
 * calculation details with 1 example de do"). The same rules as the MIS page (utils/mis.js); everything in the example can be changed.
 */
const NAVY = '#1F3864', GREEN = '#15803D';
const i0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const r2 = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const th = { background: NAVY, color: '#fff', whiteSpace: 'nowrap' };
const Box = ({ title, sub, children }) => <div className="rounded-lg border border-slate-200 p-3"><b className="text-fs-15" style={{ color: NAVY }}>{title}</b>{sub && <div className="text-fs-12 text-slate-600">{sub}</div>}<div className="mt-2" style={{ overflowX: 'auto' }}>{children}</div></div>;
const Steps = ({ rows, unit, testid }) => (
  <table className="w-full border-collapse text-fs-13" data-testid={testid}>
    <thead><tr>{['Step', 'Formula', 'With the numbers', unit].map((h, k) => <th key={h} className={`px-2 py-1.5 ${k === 3 ? 'text-right' : 'text-left'}`} style={th}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(([a, f, n, v, last], k) => <tr key={a} style={last ? { background: '#E8EEF6', borderTop: `2px solid ${NAVY}` } : { background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' }}><td className="px-2 py-1.5 font-bold" style={{ color: NAVY, whiteSpace: 'nowrap' }}>{a}</td><td className="px-2 py-1.5">{f}</td><td className="px-2 py-1.5 tabular-nums text-slate-700" style={{ whiteSpace: 'nowrap' }}>{n}</td><td className={`px-2 py-1.5 text-right tabular-nums ${last ? 'font-extrabold' : 'font-bold'}`} style={{ whiteSpace: 'nowrap', color: last ? NAVY : undefined }}>{v}</td></tr>)}</tbody>
  </table>);

/** the money rows of days and OT hours at a gross */
export function moneyRows(g, tl, days, ot, dim) {
  const m = misMoney({ b: g, tl }, days, ot, dim), all = m.earn + m.otE;
  const rows = [
    ['Wages', `Gross ÷ ${dim} (days of the month) × days`, `${i0(g)} ÷ ${dim} × ${days}`, r2(m.earn)],
    ['OT', `Gross ÷ ${OT_DAYS} ÷ ${OT_HRS} × OT hours × ${OT_X}`, `${i0(g)} ÷ ${OT_DAYS} ÷ ${OT_HRS} × ${ot} × ${OT_X}`, r2(m.otE)],
    ['Gross earn', 'Wages + OT', `${r2(m.earn)} + ${r2(m.otE)}`, r2(all)],
    ...(tl ? [['S. charges 3.5%', '3.5% of Gross earn', `${r2(all)} × 3.5%`, r2(m.tl)]] : [
      ['ESIC', '3.25% of Gross earn', `${r2(all)} × 3.25%`, r2(m.esic)],
      ['EPF', '13% of Wages, not of OT', `${r2(m.earn)} × 13%`, r2(m.epf)],
      ['S. charges 4%', '4% of Wages', `${r2(m.earn)} × 4%`, r2(m.sw)],
      ['S. charges 2%', '2% of OT', `${r2(m.otE)} × 2%`, r2(m.so)]]),
    ['Net CTC', tl ? 'Gross earn + S. charges' : 'Gross earn + ESIC + EPF + S. charges', '', `₹ ${r2(m.net)}`, true],
  ];
  return { rows, m };
}

export default function MisExample({ wages, dim, monthName, shifts, code, setCode, pin, setPin, pout, setPout, off, setOff }) {
  const [cat, setCat] = useState('Unskilled'); const [tl, setTl] = useState(0); const [md, setMd] = useState(24); const [mo, setMo] = useState(45);
  const s = shifts.find((x) => x.code === code) || shifts[0]; if (!s) return null;
  const g = Number((wages.find((w) => w.cat === cat) || wages[0])?.month) || 0;
  const a = toMin(pin), b = toMin(pout), R = evalPunch(s, a, b, { off }), L = shiftLine(s);
  const day = a == null && b == null ? 0 : off || R.status !== 'A-A' ? 1 : 0, ot = R.ot || 0;
  const at = a != null && b != null ? (b <= a ? b + 1440 : b) - a : 0, after = a != null && b != null ? (b <= a ? b + 1440 : b) - L.E : 0;
  const D = moneyRows(g, tl, day, ot, dim), M = moneyRows(g, tl, Number(md) || 0, Number(mo) || 0, dim);
  const sel = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold', lab = 'flex items-center gap-1 text-fs-12 font-bold text-slate-600';
  const dayRows = [
    ['Shift', `${s.code}`, `${hm(L.S)} – ${hm(L.E)}`, dur(L.span)],
    ['Time at the plant', 'Out − In', `${pout || '—'} − ${pin || '—'}`, dur(at)],
    ['Worked', L.breaks.length ? `less ${L.breaks.map(([l]) => l.toLowerCase()).join(', ')}` : 'no break in this shift', `${dur(at)} − ${dur(R.brk || 0)}`, dur(R.worked)],
    ['Status', off ? 'weekly off or Sunday, worked' : `full day from ${dur(s.fdHrs)}, half day from ${dur(s.hdHrs)}`, off ? '' : `${dur(R.worked)} ${R.worked >= (s.fdHrs || 0) ? '≥' : '<'} ${dur(R.worked >= (s.fdHrs || 0) || R.status !== 'A-A' ? s.fdHrs : s.hdHrs)}`, R.status],
    ['Paid day', 'full day, half day and miss punch = 1, absent = 0', '', String(day)],
    ['OT hours', off ? 'every worked hour, down to the half hour' : `from ${dur(s.otAfter ?? 45)} after the shift end, to the nearest half hour`, off ? dur(R.worked) : after > 0 ? `${pout} − ${hm(L.E)} = ${dur(after)}` : 'left by the shift end', `${ot} h`, true],
  ];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="mis-example">
      <b className="text-fs-16" style={{ color: NAVY }}>The whole calculation, with one example</b>
      <div className="text-fs-13 text-slate-600">From the punch to the Net CTC, as the MIS works it out. Change anything here and every step follows; nothing is saved.</div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className={lab}>Category <select value={cat} onChange={(e) => setCat(e.target.value)} className={sel}>{wages.map((w) => <option key={w.cat} value={w.cat}>{w.cat} · ₹ {i0(w.month)}</option>)}</select></label>
        <label className={lab}>Scheme <select value={tl} onChange={(e) => setTl(Number(e.target.value))} className={sel} data-testid="ex-tl"><option value={0}>Contractor</option><option value={1}>Team Lease, Pawan Hans</option></select></label>
        <label className={lab}>Shift <select value={s.code} onChange={(e) => setCode(e.target.value)} className={sel}>{shifts.map((x) => <option key={`${x.code}|${x.loc}`} value={x.code}>{x.code} · {hm(x.start)}–{hm(x.end)}</option>)}</select></label>
        <label className={lab}>In <input type="time" value={pin} onChange={(e) => setPin(e.target.value)} className={sel} data-testid="ex-in" /></label>
        <label className={lab}>Out <input type="time" value={pout} onChange={(e) => setPout(e.target.value)} className={sel} data-testid="ex-out" /></label>
        <label className={lab}><input type="checkbox" checked={off} onChange={(e) => setOff(e.target.checked)} /> weekly off / Sunday</label>
      </div>
      <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 500px), 1fr))' }}>
        <Box title="1 · The punch: one day" sub={`In ${pin || '—'}, out ${pout || '—'} on shift ${s.code}`}><Steps rows={dayRows} unit="Result" testid="ex-day" /></Box>
        <Box title="2 · The ₹ of that day" sub={`Gross ₹ ${i0(g)} a month · ${day} day + ${ot} OT hours`}><Steps rows={D.rows} unit="₹" testid="ex-rs" /></Box>
        <Box title={`3 · A whole month (${monthName}, ${dim} days)`} sub={<span className="flex flex-wrap items-center gap-2">Days worked <input type="number" min="0" max={dim} value={md} onChange={(e) => setMd(e.target.value)} className={`${sel} w-20`} data-testid="ex-md" /> OT hours <input type="number" min="0" step="0.5" value={mo} onChange={(e) => setMo(e.target.value)} className={`${sel} w-20`} data-testid="ex-mo" /></span>}><Steps rows={M.rows} unit="₹" testid="ex-month" /></Box>
        <Box title="4 · What counts as a day">
          <table className="w-full border-collapse text-fs-13"><thead><tr>{['In the attendance sheet', 'Week day', 'Sunday'].map((h, k) => <th key={h} className={`px-2 py-1.5 ${k ? 'text-right' : 'text-left'}`} style={th}>{h}</th>)}</tr></thead>
            <tbody>{[['P-P, full day', 1, 1], ['P-A or A-P, half day', 1, 1], ['MIS, one punch missing', 1, 1], ['OFF, not worked', 1, 0], ['OFF, worked', '1 + OT', '1 + OT'], ['A-A, absent', 0, 0]].map(([t, w, z], k) => <tr key={t} style={{ background: k % 2 ? '#F8FAFC' : '#fff', borderTop: '1px solid #EEF2F7' }}><td className="px-2 py-1.5">{t}</td>{[w, z].map((v, q) => <td key={q} className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: v ? GREEN : '#94A3B8' }}>{v}</td>)}</tr>)}</tbody></table>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-fs-13 text-slate-700">
            <li>One evening punch only on a day shift: it is read as the OUT, so the OT counts too. One morning punch: the day without OT.</li>
            <li>Wages are divided by the days of the month (28, 30 or 31). OT is always ÷ {OT_DAYS} ÷ {OT_HRS} × {OT_X}.</li>
            <li>A person with their own BASIC, HRA or CON is paid on that, not on the category (MIS page → the person's name). EPF leaves the HRA out.</li>
            <li>CTC of the month = Net CTC so far ÷ days so far × {dim}.</li>
          </ul>
        </Box>
      </div>
    </section>);
}
