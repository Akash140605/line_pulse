import React, { useEffect, useMemo, useState } from 'react';
import { Upload, Save, Clock, IndianRupee, Search, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import useBudgetAtt from '../components/useBudgetAtt';
import BudgetHead from '../components/BudgetHead';
import { useAuth } from '../components/AuthGate';
import useBoxWidth from '../hooks/useBoxWidth';
import { SHIFT_SEED, WAGE_SEED, RULE_DEFAULTS, evalPunch, parseShiftCsv, shiftLine, wageRow, checkCode, hm, dur, toMin } from '../utils/shiftRules';

const NAVY = '#1F3864', GREEN = '#15803D', RED = '#B91C1C', AMBER = '#B45309', TEAL = '#0F766E';
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'px-2 py-2 text-fs-12 font-bold whitespace-nowrap';
const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
const inr0 = (v) => `₹${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
const ST = { 'P-P': ['Full day', GREEN, '1 day'], 'P-A': ['Left early', AMBER, '½ day'], 'A-P': ['Came late', AMBER, '½ day'], 'A-A': ['Absent', RED, '0'], MIS: ['Miss punch', '#7C3AED', 'till HR fixes'], OFF: ['Off day', '#475569', 'OT only'] };

/** the shift on a time line: punch-in window, late excuse / cut, breaks, half and full day, the OT zone */
function ShiftLine({ s, lateCut, lateEx, punch }) {
  const [ref, W0] = useBoxWidth(900);
  const L = shiftLine(s);
  const from = Math.floor((L.S - Math.max(s.inStart || 0, s.otBefore || 0) - 30) / 60) * 60;
  const to = Math.ceil((L.E + Math.max(150, (s.otAfter || 45) + 120)) / 60) * 60;
  const W = Math.max(W0, 620), P = { l: 14, r: 14 };
  const x = (m) => P.l + ((m - from) / (to - from)) * (W - P.l - P.r);
  const brkBefore = (t) => L.breaks.reduce((a, [, b0, b1]) => a + Math.max(0, Math.min(b1, t) - b0), 0);
  // the clock time at which worked time reaches n minutes (in at the start)
  const reach = (n) => { let t = L.S + n; for (let k = 0; k < 3; k += 1) t = L.S + n + brkBefore(t); return t; };
  const hd = reach(s.hdHrs || 0), fd = reach(s.fdHrs || 0), ot = L.E + (s.otAfter ?? 45);
  const Y = 62, H = 26;
  const ticks = []; for (let t = from; t <= to; t += 60) ticks.push(t);
  return (
    <div ref={ref} style={{ width: '100%', overflowX: W > W0 ? 'auto' : 'hidden' }}>
      <svg width={W} height={170} style={{ display: 'block' }} role="img" aria-label={`Shift ${s.code} on a time line`}>
        {ticks.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={40} y2={Y + H + 8} stroke="#EEF2F7" /><text x={x(t)} y={Y + H + 24} textAnchor="middle" fontSize="12" fill="#64748B">{hm(t).slice(0, 2)}</text></g>)}
        <rect x={x(L.S - (s.inStart || 0))} y={Y} width={x(L.S) - x(L.S - (s.inStart || 0))} height={H} fill="#DBEAFE" rx="3"><title>Punch-in window: from {hm(L.S - (s.inStart || 0))}</title></rect>
        <rect x={x(L.S)} y={Y} width={x(L.E) - x(L.S)} height={H} fill={NAVY} rx="3"><title>Shift {hm(L.S)} – {hm(L.E)}</title></rect>
        <rect x={x(L.S)} y={Y} width={x(L.S + lateEx) - x(L.S)} height={H} fill="#93C5FD" opacity="0.9"><title>Late excuse {lateEx} min</title></rect>
        <rect x={x(L.S + lateEx)} y={Y} width={x(L.S + lateCut) - x(L.S + lateEx)} height={H} fill="#FCD34D" opacity="0.9"><title>Late mark (till {lateCut} min)</title></rect>
        {L.breaks.map(([lab, a, b]) => <rect key={lab} x={x(a)} y={Y} width={Math.max(2, x(b) - x(a))} height={H} fill="#F59E0B"><title>{lab} {hm(a)} – {hm(b)} (not counted)</title></rect>)}
        <rect x={x(ot)} y={Y} width={Math.max(0, x(to) - x(ot))} height={H} fill="#BBF7D0" rx="3"><title>OT counts from {hm(ot)}</title></rect>
        <rect x={x(L.E)} y={Y} width={x(ot) - x(L.E)} height={H} fill="#F1F5F9"><title>No OT under {s.otAfter} min</title></rect>
        {[[L.S - (s.inStart || 0), 'punch-in opens', '#1D4ED8', 14], [L.S, 'start', NAVY, 30], [L.S + lateCut, `late > ${lateCut}m = ½`, AMBER, 14], [hd, 'half day', AMBER, 46], [fd, 'full day', GREEN, 30], [L.E, 'end', NAVY, 14], [ot, 'OT from', GREEN, 46]].map(([t, lab, col, yy]) => (
          <g key={lab}><line x1={x(t)} x2={x(t)} y1={yy + 4} y2={Y + H} stroke={col} strokeWidth="1.5" strokeDasharray="3 2" /><text x={x(t)} y={yy} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={col}>{lab} {hm(t)}</text></g>))}
        {punch && punch.i != null && <g><circle cx={x(punch.i)} cy={Y + H + 36} r="6" fill={TEAL} /><text x={x(punch.i) + 9} y={Y + H + 40} fontSize="11.5" fontWeight="700" fill={TEAL}>in</text></g>}
        {punch && punch.o != null && <g><circle cx={x(punch.o)} cy={Y + H + 36} r="6" fill={RED} /><text x={x(punch.o) + 9} y={Y + H + 40} fontSize="11.5" fontWeight="700" fill={RED}>out</text></g>}
        {punch && punch.i != null && punch.o != null && <line x1={x(punch.i)} x2={x(punch.o)} y1={Y + H + 36} y2={Y + H + 36} stroke="#94A3B8" strokeWidth="2" />}
      </svg>
    </div>
  );
}

export default function BudgetRulesPage() {
  const D = useBudgetAtt({ withPersons: true });
  const me = useAuth() || {};
  const canSave = me.role === 'admin' || (me.role === 'management' && (me.pages || []).includes('budget'));
  const [saved, setSaved] = useState(undefined);
  const [shifts, setShifts] = useState(SHIFT_SEED);
  const [wages, setWages] = useState(WAGE_SEED);
  const [days, setDays] = useState(RULE_DEFAULTS.days);
  const [otX, setOtX] = useState(RULE_DEFAULTS.otX);
  const [file, setFile] = useState('Shift_Mapping (Zeustech) · built in');
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [code, setCode] = useState('A13');
  const [q, setQ] = useState('');
  const [pin, setPin] = useState('07:55');
  const [pout, setPout] = useState('18:20');
  const [off, setOff] = useState(false);
  const lateCut = RULE_DEFAULTS.lateCut, lateEx = RULE_DEFAULTS.lateEx;

  useEffect(() => {
    api.budgetRules().then((j) => {
      const r = j?.rules; setSaved(r || null);
      if (r?.shifts?.length) setShifts(r.shifts);
      if (r?.wages?.length) setWages(r.wages);
      if (r?.days) setDays(r.days); if (r?.otX) setOtX(r.otX);
      if (r?.file) setFile(`${r.file} · saved ${r.at || ''} by ${r.by || ''}`);
    }).catch(() => setSaved(null));
  }, []);

  const s = shifts.find((x) => x.code === code) || shifts[0];
  const res = useMemo(() => (s ? evalPunch(s, toMin(pin), toMin(pout), { off, lateCut, lateEx }) : null), [s, pin, pout, off, lateCut, lateEx]);
  const W = wages.map((w) => wageRow(w, days, otX, D.plan?.pct || {}));
  const wOf = (cat) => W.find((w) => w.cat.toLowerCase().startsWith(String(cat || '').toLowerCase().slice(0, 4))) || W[0];
  const budCols = useMemo(() => {   // the budget plan's rate of each category (the Line-1 department, else the first with it)
    const m = {}; for (const d of D.plan?.depts || []) for (const c of d.cols || []) if (!m[c.label] && Number(c.wage)) m[c.label] = c; return m;
  }, [D.plan]);

  const onCsv = (f) => {
    if (!f) return; const rd = new FileReader();
    rd.onload = () => { const list = parseShiftCsv(rd.result); if (!list.length) { setMsg('That file has no shift rows (Shift Code, Start Time, End Time …).'); return; } setShifts(list); setFile(f.name); setDirty(true); setMsg(`${list.length} shifts read from ${f.name} — Save to keep them.`); };
    rd.readAsText(f);
  };
  const save = () => {
    setMsg('Saving…');
    api.budgetRulesSave({ shifts, wages, days, otX, file: file.split(' · ')[0] }).then((j) => { setSaved(j.rules); setDirty(false); setMsg(`Saved ${j.rules?.at || ''}`); }).catch((e) => setMsg(`Not saved: ${e.message || e}`));
  };

  // the sheet: every shift code with its day cells → how well the rules give the sheet's own status and OT
  const sheet = useMemo(() => {
    if (!D.persons?.length) return null;
    const by = new Map();
    for (const p of D.persons) for (const v of Object.values(p.x || {})) { const k = v[0] || '—'; if (!by.has(k)) by.set(k, []); by.get(k).push([v[1], v[2], v[4], v[5]]); }
    return [...by.entries()].map(([k, cells]) => ({ code: k, days: cells.length, ...checkCode(cells, shifts.find((x) => x.code === k)) })).sort((a, b) => b.days - a.days);
  }, [D.persons, shifts]);

  const shown = shifts.filter((x) => !q || `${x.code} ${x.loc} ${x.type}`.toLowerCase().includes(q.toLowerCase()));
  const pay = res && wOf('Unskilled') ? (res.status === 'P-P' ? 1 : res.status === 'P-A' || res.status === 'A-P' || res.status === 'MIS' ? (res.status === 'MIS' ? 1 : 0.5) : 0) : 0;

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdrules">
      <BudgetHead page="bdrules" month={D.month} months={D.months} setMonth={D.setMonth} info={`${shifts.length} shifts · HR wages ${saved ? 'saved' : 'built in'}`} />

      {/* HR wages */}
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <IndianRupee size={18} style={{ color: NAVY }} aria-hidden /><b className="text-fs-16" style={{ color: NAVY }}>HR wage rates</b>
          <span className="text-fs-12 text-slate-500">HR basic a month → paid = basic + PF {D.plan?.pct?.pf ?? 13}% + ESI {D.plan?.pct?.esi ?? 3.25}% + S.Charge {D.plan?.pct?.scW ?? 4}% · OT on basic + ESI + S.Charge {D.plan?.pct?.scOt ?? 2}% · ÷ {days} days · ÷ 8 h · OT × {otX} (as the budget's Salary sheet)</span>
          <span className="ml-auto flex items-center gap-2 text-fs-12 text-slate-600">
            <label className="flex items-center gap-1">Days <input type="number" min="20" max="31" value={days} disabled={!canSave} onChange={(e) => { setDays(Number(e.target.value) || 30); setDirty(true); }} className="h-8 w-16 rounded border border-slate-300 px-1 text-right" /></label>
            <label className="flex items-center gap-1">OT × <input type="number" min="1" max="3" step="0.5" value={otX} disabled={!canSave} onChange={(e) => { setOtX(Number(e.target.value) || 2); setDirty(true); }} className="h-8 w-14 rounded border border-slate-300 px-1 text-right" /></label>
          </span>
        </div>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))' }}>
          {W.map((w, k) => {
            const b = budCols[w.cat] || budCols[w.cat.replace('Highly skilled', 'Skilled')];
            return (
              <div key={w.cat} className="rounded-lg border border-slate-200 p-3" style={{ borderTop: `4px solid ${[NAVY, TEAL, '#7C3AED', AMBER][k % 4]}` }}>
                <div className="text-fs-13 font-bold text-slate-600">{w.cat}</div>
                <div className="flex items-baseline gap-1">
                  <span className="text-fs-22 font-extrabold" style={{ color: NAVY }}>₹</span>
                  <input type="number" value={w.month} disabled={!canSave} aria-label={`${w.cat} ₹ a month`} onChange={(e) => { const v = Number(e.target.value) || 0; setWages((ws) => ws.map((x) => (x.cat === w.cat ? { ...x, month: v } : x))); setDirty(true); }}
                    className="w-32 rounded border border-transparent bg-transparent text-fs-22 font-extrabold tabular-nums hover:border-slate-300" style={{ color: NAVY }} /><span className="text-fs-12 text-slate-500">basic a month</span>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1 text-fs-12">
                  <div><div className="text-slate-500">paid a month (CTC)</div><b className="tabular-nums">{inr(w.ctc)}</b></div>
                  <div><div className="text-slate-500">OT base a month</div><b className="tabular-nums">{inr(w.otBase)}</b></div>
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1 text-fs-12">
                  <div><div className="text-slate-500">a day</div><b className="tabular-nums">{inr(w.day)}</b></div>
                  <div><div className="text-slate-500">an hour</div><b className="tabular-nums">{inr(w.hr)}</b></div>
                  <div><div className="text-slate-500">OT hour</div><b className="tabular-nums" style={{ color: GREEN }}>{inr(w.otHr)}</b></div>
                </div>
                {b ? <div className="mt-1.5 rounded bg-slate-50 px-2 py-1 text-fs-11 text-slate-600">Budget plan {D.plan?.month}: wage {inr0(b.wage)} · OT on {inr0(b.otRate)} × {b.otX || 1}{Math.abs(Number(b.wage) - w.ctc) < 2 && Math.abs(Number(b.otRate) - w.otBase) < 2 ? <span className="font-bold" style={{ color: GREEN }}> · same as HR ✓</span> : <span className="font-bold" style={{ color: AMBER }}> · HR gives {inr0(w.ctc)} / {inr0(w.otBase)}</span>}</div> : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* shift master */}
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Clock size={18} style={{ color: NAVY }} aria-hidden /><b className="text-fs-16" style={{ color: NAVY }}>Shift master</b><span className="text-fs-12 text-slate-500">{file}</span>
          <label className="ml-auto flex h-9 items-center gap-2 rounded-md border border-slate-300 px-2" style={{ width: 220 }}><Search size={14} className="text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, location, type" className="min-w-0 flex-1 text-fs-13 outline-none" aria-label="Search a shift" /></label>
          {canSave && <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-3 text-fs-13 font-bold" style={{ color: NAVY }}><Upload size={15} aria-hidden /> Upload Shift Mapping CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onCsv(e.target.files?.[0])} /></label>}
          {canSave && <button type="button" onClick={save} disabled={!dirty} className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: dirty ? GREEN : '#94A3B8' }}><Save size={15} aria-hidden /> Save rules</button>}
        </div>
        {msg && <div className="mb-2 rounded bg-sky-50 px-2 py-1 text-fs-12 text-sky-900">{msg}</div>}
        <div className="overflow-x-auto" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table className="w-full border-collapse text-fs-13" data-testid="bdrules-shifts">
            <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}><tr>{['Code', 'Location', 'Type', 'Start', 'End', 'Long', 'Breaks', 'Half day', 'Full day', 'Half day time', 'Punch in from', 'Punch out till', 'OT before / after'].map((h) => <th key={h} className={`${th} text-left`} style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
            <tbody>{shown.map((x, i) => {
              const L = shiftLine(x); const on = x.code === s?.code;
              return (
                <tr key={`${x.code}|${x.loc}`} onClick={() => setCode(x.code)} className="cursor-pointer" style={{ background: on ? '#E0F2FE' : i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7', outline: on ? `2px solid ${NAVY}` : 'none' }}>
                  <td className="px-2 py-1.5 font-extrabold" style={{ color: NAVY }}>{x.code}</td>
                  <td className="px-2 py-1.5 text-fs-12">{x.loc}</td>
                  <td className="px-2 py-1.5 text-fs-12">{x.type}{x.flex ? ' · flexible' : ''}</td>
                  <td className="px-2 py-1.5 font-bold tabular-nums">{hm(x.start)}</td>
                  <td className="px-2 py-1.5 font-bold tabular-nums">{hm(x.end)}{L.E > 1440 ? <sup className="text-fs-11"> +1</sup> : null}</td>
                  <td className="px-2 py-1.5 tabular-nums">{dur(L.span)}</td>
                  <td className="px-2 py-1.5 text-fs-12">{x.breaks?.length ? x.breaks.map(([l, a, b]) => `${l} ${hm(a)}–${hm(b)}`).join(', ') : '—'}</td>
                  <td className="px-2 py-1.5 tabular-nums">{dur(x.hdHrs)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{dur(x.fdHrs)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{hm(x.hdTime)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{x.inStart != null ? `${dur(x.inStart)} before` : '—'}</td>
                  <td className="px-2 py-1.5 tabular-nums">{x.outEnd != null ? `${dur(x.outEnd)} after` : '—'}</td>
                  <td className="px-2 py-1.5 tabular-nums">{dur(x.otBefore)} / {dur(x.otAfter)}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </section>

      {/* how it works */}
      {s && (
        <section className={card} data-testid="bdrules-how">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <b className="text-fs-16" style={{ color: NAVY }}>How a day is worked out — shift</b>
            <select value={s.code} onChange={(e) => setCode(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-14 font-bold" style={{ color: NAVY }} aria-label="Shift">{shifts.map((x) => <option key={`${x.code}|${x.loc}`} value={x.code}>{x.code} · {hm(x.start)}–{hm(x.end)}</option>)}</select>
            <span className="text-fs-12 text-slate-500">hover the bar for each part · put a punch below to see where it falls</span>
          </div>
          <ShiftLine s={s} lateCut={lateCut} lateEx={lateEx} punch={res ? { i: toMin(pin), o: toMin(pout) != null && toMin(pin) != null && toMin(pout) <= toMin(pin) ? toMin(pout) + 1440 : toMin(pout) } : null} />
          <div className="mt-2 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
            <ol className="flex flex-col gap-1.5 text-fs-13 text-slate-700" style={{ listStyle: 'decimal', paddingLeft: 20 }}>
              <li><b>Punch in</b> is taken from {hm(s.start - (s.inStart || 0))} ({dur(s.inStart)} before the start); <b>punch out</b> till {hm(shiftLine(s).E + (s.outEnd || 0))} ({dur(s.outEnd)} after the end).</li>
              <li><b>Worked time</b> = out − in{s.breaks?.length ? `, less ${s.breaks.map(([l, a, b]) => `${l.toLowerCase()} ${hm(a)}–${hm(b)}`).join(', ')}` : ''}.</li>
              <li><b>Full day (P-P)</b>: worked ≥ {dur(s.fdHrs)} and came within {lateCut} min of the start (up to {lateEx} min is excused; {lateEx}–{lateCut} min is a late mark only).</li>
              <li><b>Half day</b>: worked ≥ {dur(s.hdHrs)} — <b>P-A</b> when the person left early, <b>A-P</b> when they came more than {lateCut} min late. Under {dur(s.hdHrs)} = <b>A-A</b>.</li>
              <li><b>OT</b>: only once the person stays {dur(s.otAfter)} or more after {hm(s.end)}; then all the time after the end counts, to the nearest half hour (stays 1:10 → 1 h, 1:20 → 1.5 h). Coming {dur(s.otBefore)} early would count too, but the punch-in window opens only {dur(s.inStart)} before{(s.inStart || 0) < (s.otBefore || 0) ? ', so early OT does not happen on this shift' : ''}.</li>
              <li><b>Off day / holiday</b>: no day's pay; every worked hour is OT, down to the half hour.</li>
              <li><b>Miss punch (MIS)</b>: in without out — counted present till HR corrects it.</li>
              <li><b>Pay</b>: P-P = 1 day, P-A / A-P = ½ day, A-A = 0, + OT hours × OT rate ({wOf('Unskilled').cat}: {inr(wOf('Unskilled').day)} a day, {inr(wOf('Unskilled').otHr)} an OT hour).</li>
            </ol>
            <div className="rounded-lg border border-slate-200 p-3" style={{ background: '#F8FAFC' }}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-fs-13 font-bold" style={{ color: NAVY }}>
                Try a punch
                <label className="flex items-center gap-1 font-normal">In <input type="time" value={pin} onChange={(e) => setPin(e.target.value)} className="h-8 rounded border border-slate-300 px-1" aria-label="Punch in" /></label>
                <label className="flex items-center gap-1 font-normal">Out <input type="time" value={pout} onChange={(e) => setPout(e.target.value)} className="h-8 rounded border border-slate-300 px-1" aria-label="Punch out" /></label>
                <label className="flex items-center gap-1 font-normal"><input type="checkbox" checked={off} onChange={(e) => setOff(e.target.checked)} /> off day</label>
                <button type="button" onClick={() => setPout('')} className="rounded border border-slate-300 px-2 py-0.5 text-fs-12 font-normal">no out</button>
              </div>
              {res && (<>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md px-2.5 py-1 text-fs-16 font-extrabold text-white" style={{ background: (ST[res.status] || ST['A-A'])[1] }}>{res.status}</span>
                  <span className="text-fs-14 font-bold">{(ST[res.status] || ['', ''])[0]} · {(ST[res.status] || ['', '', ''])[2]}</span>
                  <span className="text-fs-14">worked <b>{dur(res.worked)}</b></span>
                  <span className="text-fs-14">OT <b style={{ color: GREEN }}>{res.ot || 0} h</b></span>
                  <span className="ml-auto text-fs-13 text-slate-600">Unskilled pay ≈ <b>{inr(pay * wOf('Unskilled').day + (res.ot || 0) * wOf('Unskilled').otHr)}</b></span>
                </div>
                <ul className="mt-2 flex flex-col gap-1 text-fs-12 text-slate-700">{res.steps.map((t) => <li key={t}>• {t}</li>)}</ul>
              </>)}
            </div>
          </div>
        </section>
      )}

      {/* the sheet against the rules */}
      <section className={card} data-testid="bdrules-check">
        <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Attendance sheet {D.month} — checked against these rules</b><span className="text-fs-12 text-slate-500">every day cell of every person: is the sheet's P-P / P-A / A-P and its OT what the rules give?</span></div>
        {!D.persons ? <div className="p-3 text-fs-13 text-slate-500">Reading the sheet…</div> : !sheet?.length ? <div className="p-3 text-fs-13 text-slate-500">No attendance sheet with punches for {D.month}.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-fs-13">
              <thead><tr>{['Shift code (sheet)', 'Person-days', 'In the shift master?', 'Shift used', 'Status as the sheet', 'OT as the sheet'].map((h, k) => <th key={h} className={`${th} ${k === 1 || k > 3 ? 'text-right' : 'text-left'}`} style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
              <tbody>{sheet.map((r, i) => {
                const pc = (a) => (r.n ? (a / r.n) * 100 : null);
                const cell = (v) => (v == null ? '—' : <span className="font-extrabold" style={{ color: v >= 95 ? GREEN : v >= 85 ? AMBER : RED }}>{v.toFixed(1)}%</span>);
                return (
                  <tr key={r.code} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                    <td className="px-2 py-1.5 font-extrabold" style={{ color: NAVY }}>{r.code}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.days.toLocaleString('en-IN')}</td>
                    <td className="px-2 py-1.5">{r.inMaster ? <span className="inline-flex items-center gap-1 font-bold" style={{ color: GREEN }}><CheckCircle2 size={14} aria-hidden /> yes</span> : <span className="inline-flex items-center gap-1 font-bold" style={{ color: AMBER }}><AlertTriangle size={14} aria-hidden /> not in this master</span>}</td>
                    <td className="px-2 py-1.5 text-fs-12">{r.shift ? `${r.inMaster ? '' : 'looks like '}${hm(r.shift.start)} – ${hm(r.shift.end)}${r.inMaster ? '' : ' (from its punches)'}` : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.n ? <>{cell(pc(r.st))} <span className="text-fs-11 text-slate-500">of {r.n.toLocaleString('en-IN')}</span></> : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.n ? cell(pc(r.ot)) : '—'}</td>
                  </tr>);
              })}</tbody>
            </table>
            <div className="mt-1.5 text-fs-12 text-slate-500">The sheet's codes (G84, C82 …) are another plant's shift names than this master (A12, A13 …); for a code not in the master the start that fits its punches best is shown. Days the sheet marks with OT but no punch-in rule (off days, holidays) are left out of the check.</div>
          </div>
        )}
      </section>
    </div>
  );
}
