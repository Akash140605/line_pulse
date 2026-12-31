import DateField from '../components/DateField';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Save, UserX, Clock } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { useOleData, useOleLines } from '../components/OleParts';
import useDaySetups from '../hooks/useDaySetups';
import { SHIFT_PLANT } from '../utils/shift';
import useKpiSetup from '../hooks/useKpiSetup';
import useUiSettings from '../hooks/useUiSettings';
import { useAuth } from '../components/AuthGate';
import { stdMpOf } from '../utils/lossCost';
import { kpiSetupOf } from '../utils/kpiCatalog';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { rateOf, otRateOf } from '../utils/labourCost';
import { morningOf, tm, otPaid } from '../utils/otScan';
import { useAllLineSettings } from '../hooks/useLineSettings';
import AttSheetMp from '../components/AttSheetMp';
import { wageRow, WAGE_SEED } from '../utils/shiftRules';

// 22-12-2026 (plant: "manpower wale page bhi sahi kr do"): OT of a person as the shift rules pay it — nothing under 45 min after
// the OT time, then to the nearest half hour; without a wage rate in KPI setup, the budget's Unskilled rate (HR basic 13,134 →
// ₹ 65.81 / h, OT ₹ 115.20 / h) instead of ₹ 65 / ₹ 130
const otRule = otPaid;   // 31-12-2026: one rule with KPI 28 and the labour cost (utils/otScan)
const BUD = wageRow(WAGE_SEED[0], 30, 2);
export { morningOf };

/**
 * Absenteeism (KPI 27) and OT % (KPI 28) — 15-12-2026, plant: "manpower ka ek main bana kar ... OT % ka alag se manage karna".
 * Both write the KPI manpower entry of a line-day (collection 'manpower': planned, present, normalHrs, otHrs, otPeople),
 * the rows the KPI pages read. A line-day without an entry shows what the Morning entry says (manpower at open; man-hours
 * before / after the OT time), marked so.
 *   mode 'absent'  planned headcount and present → absent, absent %
 *   mode 'ot'      present, normal man-hours, OT people × OT hours → OT man-hours, OT % = OT ÷ normal man-hours
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-2 py-1.5 text-left text-fs-12 font-bold whitespace-nowrap';
const td = 'border border-slate-200 px-2 py-1 text-fs-13';
const inp = 'h-9 w-24 rounded-md border border-slate-300 px-2 text-right font-mono text-fs-14';
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const f1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-IN'));
const pcT = (v) => (v == null ? '—' : `${(Math.round(v * 10) / 10).toFixed(1)}%`);
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const daysOf = (a, b) => { const out = []; const d = new Date(`${a}T00:00:00`), e = new Date(`${b}T00:00:00`); while (d <= e && out.length < 400) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); d.setDate(d.getDate() + 1); } return out; };

export default function AttendOtPage({ mode = 'absent' }) {
  const isOt = mode === 'ot';
  const ALL = useOleLines();
  const me = useAuth() || {};
  const K = useKpiSetup();
  const settings = useAllLineSettings(ALL);
  const { ui } = useUiSettings();
  const otFrom = ui?.hpr?.otFrom || '18:00';
  const canFill = me.role === 'admin' || (K.can?.fill || []).includes('manpower');
  const today = serverToday();
  const [date, setDate] = useState(today);
  const [rng, setRng] = useState({ from: `${today.slice(0, 8)}01`, to: today });
  const [recs, setRecs] = useState([]);
  const [form, setForm] = useState({});
  const [msg, setMsg] = useState('');
  const [cost, setCost] = useState(null);
  useEffect(() => { api.oleCost().then((r) => setCost(r?.cost || {})).catch(() => setCost({})); }, []);
  const from = rng.from < date ? rng.from : date, to = rng.to > date ? rng.to : date;
  const D = useOleData({ start: from, end: to, ids: ALL });
  // the first / last scan of every line-day (all_lines: per hour row, seconds of the day in [6] / [7])
  const scans = useMemo(() => {
    const o = {};
    for (const l of D.al?.lines || []) for (const r of l.dhm || []) {
      const k = `${r[0]}|${l.line}`; const f = Number(r[6]), e = Number(r[7]);
      if (!o[k]) o[k] = { first: null, last: null };
      if (r[6] != null && Number.isFinite(f)) o[k].first = o[k].first == null ? f : Math.min(o[k].first, f);
      if (r[7] != null && Number.isFinite(e)) o[k].last = o[k].last == null ? e : Math.max(o[k].last, e);
    }
    return o;
  }, [D.al]);
  const lastMinOf = (d, l) => { const x = scans[`${d}|${l}`]; return x?.last != null ? Math.ceil((x.last + 1) / 60) : null; };
  const hhmmOf = (m) => (m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const daySet = useDaySetups(date);   // the entry day's Morning entry (read the same way as the Morning entry page)
  const setup = { ...(D.ent?.setup || {}), ...daySet };
  // 15-12-2026 (plant: "standard to bata hi rakhi hai, morning entry se baaki cheezein le lo"): no Morning entry for a line-day →
  // its std manpower on the plant's day (09:00–21:00, lunch, tea break), so the OT and absent columns are never empty
  // 31-12-2026: … on the LINE's own shift (its lunch and tea break), as Plant Efficiency — the plant's day only when it has none
  const suOf = (d, l) => { const sh = settings[l]?.shift || SHIFT_PLANT; const mp = stdMpOf(cost, l); return setup[`${d}|${l}`] || (mp ? { ...sh, mp, breaks: (sh.breaks || []).map((b) => ({ start: b.start, end: b.end })), std: true } : null); };
  const read = () => api.kpiRecs(['manpower'], from, to).then((j) => setRecs(j.rows?.manpower || [])).catch(() => setRecs([]));
  useEffect(() => { read(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const target = kpiSetupOf(K.setup || {}, isOt ? 'ot' : 'absent').target;
  // 15-12-2026 (plant: "65 rupay per hour, 5:30 ke bad double OT"): OT in rupees — the line's wage rate (KPI setup → Wage rates,
  // else ₹ 65), OT = its OT rate, else double
  const wages = K.setup?.masters?.wages || [];
  const rateL = (l) => { const rt = rateOf(wages, l); if (!rt) return { n: Math.round(BUD.hr * 100) / 100, ot: Math.round(BUD.otHr * 100) / 100, std: true }; return { n: Number(rt.perHour) || BUD.hr, ot: otRateOf(rt) || BUD.otHr, std: false }; };
  const rs = (v) => (v == null ? '—' : `₹ ${Math.round(v).toLocaleString('en-IN')}`);
  const tone = (v) => (v == null || target == null ? '#334155' : v <= target ? '#15803D' : v <= target * 1.5 ? '#B45309' : '#B91C1C');
  const recOf = (d, l) => recs.find((r) => r.date === d && String(r.line) === String(l));
  // the day's form: saved entry, else the Morning entry / std manpower
  useEffect(() => {
    const f = {};
    for (const l of ALL) {
      const r = recOf(date, l); const m = morningOf(suOf(date, l), otFrom, lastMinOf(date, l) ?? tm(otFrom)); const std = stdMpOf(cost, l) || null;   // no scan yet: no OT
      const otP = num(r?.otPeople);
      // 15-12-2026 (plant: "OT simple: jitni manpower line par, 5:30 ke baad jis line par last scan tak"): with scans the
      // OT always comes from them — people at open × (OT time → the line's last scan, breaks out); a saved entry before
      // the line closed no longer holds it at 0. OT people of a saved entry (when given) still count instead of all.
      const last = lastMinOf(date, l);
      if (isOt && m && last != null) {
        const per = otRule(((m.otHrs || 0) / m.mp) * 60); const ppl = otP > 0 ? otP : m.mp;
        f[l] = {
          planned: r?.planned ?? std ?? m.mp, present: r?.present ?? m.mp,
          normalHrs: Math.round(m.normalHrs * 10) / 10, otPeople: ppl, otPer: Math.round(per * 100) / 100, otHrs: Math.round(ppl * per * 10) / 10,
          src: `${setup[`${date}|${l}`] ? 'Morning entry' : 'std manpower'} · last scan ${hhmmOf(last)}${last > tm(otFrom) ? ` · OT ${otFrom} → ${hhmmOf(last)}` : ` · OT starts ${otFrom}`}`,
        };
        continue;
      }
      f[l] = {
        planned: r?.planned ?? std ?? m?.mp ?? '', present: r?.present ?? m?.mp ?? '',
        normalHrs: r?.normalHrs ?? (m?.normalHrs != null ? Math.round(m.normalHrs * 10) / 10 : ''),
        // no entry: the OT of the Morning entry (everybody at open stays from the OT time to the shift close)
        // 15-12-2026 (plant: "OT sabki hota hai — line 5:30 ke baad jab band hoti tab tak sabki OT lagti hai"): every person
        // present is on OT from the OT time to the line's last scan
        otPeople: otP ?? (!r && m ? m.mp : ''),
        otPer: otP > 0 && num(r?.otHrs) != null ? Math.round((r.otHrs / otP) * 100) / 100 : !r && m ? Math.round(((m.otHrs || 0) / m.mp) * 100) / 100 : '',
        otHrs: r?.otHrs ?? (!r && m?.otHrs > 0 ? Math.round(m.otHrs * 10) / 10 : ''), src: r ? 'saved' : m ? `${setup[`${date}|${l}`] ? 'Morning entry' : 'std manpower'}${lastMinOf(date, l) != null ? ` · last scan ${hhmmOf(lastMinOf(date, l))}${lastMinOf(date, l) > tm(otFrom) ? ` · OT ${otFrom} → ${hhmmOf(lastMinOf(date, l))}` : ` · OT starts ${otFrom}`}` : ' · no scan yet'}` : '',
      };
    }
    setForm(f);
  }, [date, recs, D.ent, daySet, scans, cost, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (l, k, v) => setForm((o) => {
    const x = { ...o[l], [k]: v.replace(/[^\d.]/g, '') };
    if ((k === 'otPeople' || k === 'otPer') && num(x.otPeople) != null && num(x.otPer) != null) x.otHrs = String(Math.round(num(x.otPeople) * num(x.otPer) * 10) / 10);
    if (k === 'present' && isOt) { const m = morningOf(suOf(date, l), otFrom, lastMinOf(date, l) ?? tm(otFrom)); if (m?.perHead && num(x.present) != null) x.normalHrs = String(Math.round(num(x.present) * m.perHead * 10) / 10); }
    return { ...o, [l]: x };
  });
  const save = async () => {
    setMsg('Saving…');
    try {
      let n = 0;
      for (const l of ALL) {
        const f = form[l]; if (!f) continue;
        const old = recOf(date, l);
        const row = { ...(old || {}), date, line: Number(l), shift: old?.shift || '' };
        delete row.by; delete row.at;
        if (isOt) {
          if (num(f.normalHrs) == null && num(f.otHrs) == null) continue;
          Object.assign(row, { normalHrs: num(f.normalHrs) ?? 0, otHrs: num(f.otHrs) ?? 0, otPeople: num(f.otPeople) ?? 0 });
          if (num(row.present) == null) row.present = num(f.present) ?? 0;
          if (num(row.planned) == null) row.planned = num(form[l].planned) ?? num(f.present) ?? 0;
        } else {
          if (num(f.planned) == null || num(f.present) == null) continue;
          Object.assign(row, { planned: num(f.planned), present: num(f.present) });
        }
        await api.saveKpiRec('manpower', row); n += 1;
      }
      await read(); setMsg(`Saved · ${n} line(s) for ${dmy(date)}`);
    } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  // report: every line-day of the period — the entry, else the Morning entry
  const rows = useMemo(() => {
    const out = [];
    for (const d of daysOf(rng.from, rng.to)) for (const l of ALL) {
      const own = setup[`${d}|${l}`]; const r = recOf(d, l); const m = morningOf(own || (isOt && lastMinOf(d, l) != null ? suOf(d, l) : null), otFrom, lastMinOf(d, l)); const std = stdMpOf(cost, l) || null;   // report: the days the line ran — 31-12-2026: a day it ran without a Morning entry counts with the std manpower
      if (isOt) {
        // the scans first (people at open × OT time → last scan); a saved entry only for a day without scans
        const sc = m && lastMinOf(d, l) != null && m.normalHrs > 0; const ent = r && (num(r.normalHrs) || num(r.otHrs));
        const ppl = num(r?.otPeople) > 0 ? num(r.otPeople) : m?.mp;
        const nH = sc ? m.normalHrs : ent ? num(r.normalHrs) : null; const oH = sc ? otRule(((m.otHrs || 0) / m.mp) * 60) * ppl : ent ? num(r.otHrs) || 0 : 0;
        if (!(nH > 0)) continue;   // a day without scans and without an entry: no OT
        out.push({ date: d, line: l, src: sc ? `${own ? 'Morning entry' : 'std manpower'} · last scan ${hhmmOf(lastMinOf(d, l))}` : 'entry', a: nH, b: oH || 0, people: sc ? ppl : num(r?.otPeople), v: ((oH || 0) / nH) * 100, otRs: (oH || 0) * rateL(l).ot, nRs: nH * rateL(l).n });
      } else {
        const pl = r && num(r.planned) ? num(r.planned) : std; const pr = r && num(r.present) != null ? num(r.present) : m?.mp;
        if (!(pl > 0) || pr == null) continue;
        out.push({ date: d, line: l, src: r && num(r.planned) ? 'entry' : 'Morning entry / std', a: pl, b: pr, ab: Math.max(0, pl - pr), v: (Math.max(0, pl - pr) / pl) * 100 });
      }
    }
    return out;
  }, [recs, D.ent, daySet, scans, cost, rng.from, rng.to, ALL.join(), isOt, otFrom, wages]); // eslint-disable-line react-hooks/exhaustive-deps
  // 31-12-2026: the absent of a period = the shortage of every line and day added up — people to spare on one line do not hide another's
  const sumOf = (x) => { const o = x.reduce((t, r) => ({ a: t.a + r.a, b: t.b + r.b, ab: t.ab + (r.ab || 0), otRs: t.otRs + (r.otRs || 0), nRs: t.nRs + (r.nRs || 0) }), { a: 0, b: 0, ab: 0, otRs: 0, nRs: 0 }); return { ...o, v: o.a > 0 ? ((isOt ? o.b : o.ab) / o.a) * 100 : null }; };
  const tot = sumOf(rows), totV = tot.v;
  const byLine = ALL.map((l) => ({ l, ...sumOf(rows.filter((r) => r.line === l)) }));
  const byDay = daysOf(rng.from, rng.to).map((d) => ({ d, v: sumOf(rows.filter((r) => r.date === d)).v })).filter((x) => x.v != null);
  const maxDay = Math.max(target || 0, ...byDay.map((x) => x.v), 1);
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
    const head = isOt ? ['Date', 'Line', 'From', 'Normal man-h', 'OT people', 'OT man-h', 'OT %', 'OT ₹', 'Normal ₹'] : ['Date', 'Line', 'From', 'Planned', 'Present', 'Absent', 'Absent %'];
    downloadXlsx(buildXlsx([{ name: isOt ? 'OT %' : 'Absenteeism', freezeRow: 1, cols: [12, 8, 18, 12, 10, 10, 10, 12, 12].map((width) => ({ width })),
      rows: [head.map(H), ...rows.map((r) => (isOt ? [dmy(r.date), `Line ${r.line}`, r.src, f1(r.a), r.people ?? '', f1(r.b), pcT(r.v), Math.round(r.otRs), Math.round(r.nRs)] : [dmy(r.date), `Line ${r.line}`, r.src, r.a, r.b, Math.max(0, r.a - r.b), pcT(r.v)]).map(C)),
        ['Total', '', '', isOt ? f1(tot.a) : tot.a, isOt ? '' : tot.b, isOt ? f1(tot.b) : tot.ab, pcT(totV), ...(isOt ? [Math.round(tot.otRs), Math.round(tot.nRs)] : [])].map(H)] }]), `${isOt ? 'OT' : 'Absenteeism'}_${rng.from}_${rng.to}.xlsx`);
  };
  const Icon = isOt ? Clock : UserX;

  return (
    <div className="flex flex-col gap-3" data-testid={`att-${mode}`}>
      <div className={card}>
        <div className="flex flex-wrap items-end gap-3">
          <Icon size={20} className="mb-2 text-[#1F3864]" aria-hidden />
          <label className="text-fs-12 font-bold text-slate-600">Date<DateField value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="mt-0.5 block h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Entry date" /></label>
          {/* 26-12-2026 phones: the note takes its own row under the date (it was a 50 px column, one word a line) */}
          <div className="text-fs-12 text-slate-500" style={{ flex: '1 1 260px', minWidth: 0 }}>{isOt ? `Line estimate from the scans: everyone present × OT from ${otFrom} to the line's last scan — none under 45 min, then to the nearest half hour (the shift rules) · ₹ ${rateL(ALL[0]).ot}/h OT, ₹ ${rateL(ALL[0]).n}/h normal${rateL(ALL[0]).std ? ' (budget Unskilled rate)' : ''}` : 'Absenteeism = (planned − present) ÷ planned headcount × 100'} · target {target != null ? `${target}%` : '—'} (lower is better)</div>
          {canFill && <button type="button" onClick={save} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-fs-13 font-bold text-white" style={{ background: '#1F3864' }} data-testid="att-save"><Save size={15} /> Save {dmy(date)}</button>}
        </div>
        {msg && <p role="status" className="mt-1 text-fs-12 font-semibold text-emerald-700">{msg}</p>}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: isOt ? 900 : 700 }}>
            <thead><tr>{(isOt ? ['Line', 'Present', 'Normal man-h', 'OT people', 'OT hours / person', 'OT man-h', 'OT %', 'OT ₹', 'From'] : ['Line', 'Std manpower', 'Planned headcount', 'Present', 'Absent', 'Absent %', 'From']).map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{ALL.map((l) => { const f = form[l] || {}; const std = stdMpOf(cost, l);
              const v = isOt ? (num(f.normalHrs) > 0 ? ((num(f.otHrs) || 0) / num(f.normalHrs)) * 100 : null) : (num(f.planned) > 0 && num(f.present) != null ? (Math.max(0, num(f.planned) - num(f.present)) / num(f.planned)) * 100 : null);
              return (
                <tr key={l} data-testid={`att-row-${l}`}>
                  <td className={`${td} font-bold`}>Line {l}</td>
                  {isOt ? <>
                    <td className={td}><input value={f.present ?? ''} disabled={!canFill} inputMode="numeric" onChange={(e) => set(l, 'present', e.target.value)} className={inp} aria-label={`Present Line ${l}`} /></td>
                    <td className={td}><input value={f.normalHrs ?? ''} disabled={!canFill} inputMode="decimal" onChange={(e) => set(l, 'normalHrs', e.target.value)} className={inp} aria-label={`Normal man-hours Line ${l}`} /></td>
                    <td className={td}><input value={f.otPeople ?? ''} disabled={!canFill} inputMode="numeric" onChange={(e) => set(l, 'otPeople', e.target.value)} className={inp} aria-label={`OT people Line ${l}`} /></td>
                    <td className={td}><input value={f.otPer ?? ''} disabled={!canFill} inputMode="decimal" onChange={(e) => set(l, 'otPer', e.target.value)} className={inp} aria-label={`OT hours per person Line ${l}`} /></td>
                    <td className={td}><input value={f.otHrs ?? ''} disabled={!canFill} inputMode="decimal" onChange={(e) => set(l, 'otHrs', e.target.value)} className={inp} aria-label={`OT man-hours Line ${l}`} /></td>
                  </> : <>
                    <td className={`${td} text-right font-mono text-slate-500`}>{std || '—'}</td>
                    <td className={td}><input value={f.planned ?? ''} disabled={!canFill} inputMode="numeric" onChange={(e) => set(l, 'planned', e.target.value)} className={inp} aria-label={`Planned headcount Line ${l}`} /></td>
                    <td className={td}><input value={f.present ?? ''} disabled={!canFill} inputMode="numeric" onChange={(e) => set(l, 'present', e.target.value)} className={inp} aria-label={`Present Line ${l}`} /></td>
                    <td className={`${td} text-right font-mono font-bold`}>{num(f.planned) != null && num(f.present) != null ? Math.max(0, num(f.planned) - num(f.present)) : '—'}</td>
                  </>}
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(v) }} data-testid={`att-v-${l}`}>{pcT(v)}</td>
                  {isOt && <td className={`${td} text-right font-mono font-bold`} data-testid={`att-rs-${l}`} title={`${f1(num(f.otHrs))} OT man-h × ₹ ${rateL(l).ot}/h`}>{num(f.otHrs) > 0 ? rs(num(f.otHrs) * rateL(l).ot) : '—'}</td>}
                  <td className={`${td} text-fs-11 text-slate-500`} style={{ minWidth: 190 }}>{f.src || '—'}</td>
                </tr>); })}</tbody>
          </table>
        </div>
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-end gap-2">
          <b className="mr-2 text-fs-14 text-[#1F3864]">Report · line by line (estimate from the scans)</b>
          <label className="text-fs-12 font-bold text-slate-600">From<DateField value={rng.from} max={rng.to} onChange={(e) => e.target.value && setRng((r) => ({ ...r, from: e.target.value }))} className="mt-0.5 block h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="From" /></label>
          <label className="text-fs-12 font-bold text-slate-600">To<DateField value={rng.to} max={today} onChange={(e) => e.target.value && setRng((r) => ({ ...r, to: e.target.value }))} className="mt-0.5 block h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="To" /></label>
          <button type="button" onClick={excel} disabled={!rows.length} data-lp-xl="keep" className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700 disabled:opacity-40" data-testid="att-excel"><Download size={14} /> Excel</button>
        </div>
        <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
          <div className="rounded-lg border border-slate-200 p-2.5" style={{ borderTop: `4px solid ${tone(totV)}` }}><div className="text-fs-11 font-bold uppercase text-slate-500">{isOt ? 'OT %' : 'Absenteeism'}</div><b className="font-mono text-fs-24" style={{ color: tone(totV) }} data-testid="att-total">{pcT(totV)}</b><div className="text-fs-11 text-slate-500">target {target != null ? `${target}%` : '—'}</div></div>
          {isOt && <>
            <div className="rounded-lg border border-slate-200 p-2.5" data-testid="att-ot-hours"><div className="text-fs-11 font-bold uppercase text-slate-500">OT hours</div><b className="font-mono text-fs-24 text-[#1F3864]">{f1(tot.b)}</b><div className="text-fs-11 text-slate-500">man-h after {otFrom} · normal {f1(tot.a)}</div></div>
            <div className="rounded-lg border border-slate-200 p-2.5" style={{ borderTop: '4px solid #C2410C' }} data-testid="att-ot-rs"><div className="text-fs-11 font-bold uppercase text-slate-500">OT cost</div><b className="font-mono text-fs-24" style={{ color: '#C2410C' }}>{rs(tot.otRs)}</b><div className="text-fs-11 text-slate-500">at ₹ {rateL(ALL[0]).ot}/h OT{rateL(ALL[0]).std ? ' (budget rate)' : ''} · normal {rs(tot.nRs)}</div></div>
            <div className="rounded-lg border border-slate-200 p-2.5"><div className="text-fs-11 font-bold uppercase text-slate-500">OT share of wages</div><b className="font-mono text-fs-24 text-[#1F3864]">{tot.nRs + tot.otRs > 0 ? pcT((tot.otRs / (tot.nRs + tot.otRs)) * 100) : '—'}</b><div className="text-fs-11 text-slate-500">total {rs(tot.nRs + tot.otRs)}</div></div>
          </>}
          {byLine.map((x) => (
            <div key={x.l} className="rounded-lg border border-slate-200 p-2.5" style={{ borderTop: `4px solid ${tone(x.v)}` }}>
              <div className="flex items-center justify-between gap-2"><span className="text-fs-12 font-bold">Line {x.l}</span><b className="font-mono text-fs-20" style={{ color: tone(x.v) }}>{pcT(x.v)}</b></div>
              <div className="mt-1 text-fs-11 text-slate-500">{isOt ? <>{f1(x.b)} OT h of {f1(x.a)}<span className="block whitespace-nowrap font-bold text-slate-700">{rs(x.otRs)}</span></> : `${x.ab} absent of ${x.a.toLocaleString('en-IN')} man-days`}</div>
            </div>))}
        </div>
        {byDay.length > 0 && (
          <div className="mt-3 flex items-end gap-1 overflow-x-auto pb-5" style={{ height: 150 }} role="img" aria-label={`${isOt ? 'OT %' : 'Absenteeism'} by day`}>
            {byDay.map((x) => (
              <div key={x.d} className="relative flex h-full flex-1 flex-col items-center justify-end" style={{ minWidth: 24 }} title={`${dmy(x.d)}: ${pcT(x.v)}`}>
                <span className="mb-0.5 font-mono text-[9px] text-slate-500">{x.v.toFixed(1)}</span>
                <div className="w-full rounded-t" style={{ height: `${Math.max(3, (x.v / maxDay) * 100)}%`, background: tone(x.v), maxWidth: 64 }} />
                <span className="absolute font-mono text-[9px] text-slate-400" style={{ bottom: -16 }}>{x.d.slice(8, 10)}</span>
              </div>))}
          </div>)}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 560 }} data-testid="att-report">
            <thead><tr>{(isOt ? ['Date', 'Line', 'From', 'Normal man-h', 'OT people', 'OT man-h', 'OT %', 'OT ₹'] : ['Date', 'Line', 'From', 'Planned', 'Present', 'Absent', 'Absent %']).map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...rows].reverse().map((r) => <tr key={`${r.date}|${r.line}`}><td className={td}>{dmy(r.date)}</td><td className={td}>Line {r.line}</td><td className={`${td} text-fs-11 text-slate-500`}>{r.src}</td>
              {isOt ? <><td className={`${td} text-right font-mono`}>{f1(r.a)}</td><td className={`${td} text-right font-mono`}>{r.people ?? '—'}</td><td className={`${td} text-right font-mono`}>{f1(r.b)}</td></>
                : <><td className={`${td} text-right font-mono`}>{r.a}</td><td className={`${td} text-right font-mono`}>{r.b}</td><td className={`${td} text-right font-mono`}>{Math.max(0, r.a - r.b)}</td></>}
              <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(r.v) }}>{pcT(r.v)}</td>{isOt && <td className={`${td} text-right font-mono`}>{rs(r.otRs)}</td>}</tr>)}
              {!rows.length && <tr><td colSpan={7} className={`${td} text-slate-500`}>No entry and no Morning entry manpower in this period.</td></tr>}</tbody>
          </table>
        </div>
      </div>

      <AttSheetMp mode={mode} from={rng.from} to={rng.to} target={target} />
    </div>
  );
}
