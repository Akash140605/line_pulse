import DateField from '../components/DateField';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Save, Grid3x3 } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import useKpiSetup, { loadKpiSetup } from '../hooks/useKpiSetup';
import { serverToday } from '../utils/serverTime';

/**
 * Manpower system (08-12-2026) — the supervisor deploys the operators of the shift station by station; the page shows who
 * is trained for the station (skill matrix of KPI setup → Operators), what is short against the standard manpower, and
 * saves the day as the manpower and per-station entries the KPI pages read (Units / man-hour, Man / station, Skill
 * compliance, Absenteeism, OT %, Labour cost). Skill matrix tab: operators × stations, the admin ticks who is trained.
 */
const inp = 'h-10 rounded-lg border border-slate-300 bg-white px-2 text-fs-14';
const skillsOf = (o) => String(o?.skills || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const hrsOf = (sh) => { if (!sh) return 8; const t = (v) => { const [h, m] = String(v || '').split(':').map(Number); return h * 60 + (m || 0); }; let d = t(sh.end) - t(sh.start); if (d <= 0) d += 1440; return Math.max(0, (d - (Number(sh.breakMin) || 0)) / 60); };

/** the summary of one deployment: deployed, skilled, short stations */
export function deploySummary(stations, assign, operators) {
  const op = new Map(operators.map((o) => [o.code, o]));
  let deployed = 0, skilled = 0, short = 0; const people = new Set();
  for (const s of stations) {
    const list = assign[s.code] || [];
    deployed += list.length; list.forEach((c) => people.add(c));
    skilled += list.filter((c) => skillsOf(op.get(c)).includes(String(s.code).toUpperCase())).length;
    if (list.length < (Number(s.stdMan) || 0)) short += 1;
  }
  return { deployed, skilled, short, present: people.size, std: stations.reduce((a, s) => a + (Number(s.stdMan) || 0), 0) };
}

export default function ManpowerSysPage() {
  const me = useAuth();
  const isAdmin = me?.role === 'admin';
  const { setup, can, err: setupErr } = useKpiSetup();
  const [tab, setTab] = useState('dep');
  const [date, setDate] = useState(serverToday());
  const [line, setLine] = useState(String(LINE_IDS[0] || 1));
  const [shift, setShift] = useState('');
  const [saved, setSaved] = useState(null);
  const [assign, setAssign] = useState({});
  const [extra, setExtra] = useState({ planned: '', ot: '', wage: '', otCost: '', note: '' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [matrix, setMatrix] = useState(null);
  const M = setup?.masters || {};
  const shifts = M.shifts || [];
  const stations = useMemo(() => (M.stations || []).filter((s) => !s.line || String(s.line) === line), [M.stations, line]);
  const operators = useMemo(() => (M.operators || []).filter((o) => !o.line || String(o.line) === line), [M.operators, line]);
  const canFill = isAdmin || (can?.fill || []).includes('manpower');
  const sh = shifts.find((s) => s.code === shift) || shifts[0] || null;
  useEffect(() => { if (!shift && shifts[0]) setShift(shifts[0].code); }, [shifts, shift]);

  const read = useCallback(async () => {
    try {
      const j = await api.kpiRecs(['manpower', 'deploy'], date, date);
      const mp = (j.rows?.manpower || []).find((r) => String(r.line) === line && (r.shift || '') === (shift || ''));
      const dp = (j.rows?.deploy || []).filter((r) => String(r.line) === line && (r.shift || '') === (shift || ''));
      setSaved({ mp, dp });
      setAssign(Object.fromEntries(dp.map((r) => [r.station, String(r.note || '').replace(/^Operators: /, '').split(',').map((x) => x.trim()).filter(Boolean)])));
      setExtra({ planned: mp?.planned ?? '', ot: mp?.otHrs ?? '', wage: mp?.wage ?? '', otCost: mp?.otCost ?? '', note: mp?.note ?? '' });
    } catch (x) { setMsg(`Not read: ${x.message}`); }
  }, [date, line, shift]);
  useEffect(() => { setMsg(''); read(); }, [read]);

  const S = deploySummary(stations, assign, operators);
  const planned = extra.planned === '' ? S.std : Number(extra.planned);
  const nobody = !(S.present > 0);   // 31-12-2026: no operator put on a station yet — nothing is known about absence (it said "Absent 101 · 100%")
  const absent = nobody ? null : Math.max(0, planned - S.present);
  const add = (st, code) => setAssign((a) => ({ ...a, [st]: [...new Set([...(a[st] || []), code])] }));
  const rem = (st, code) => setAssign((a) => ({ ...a, [st]: (a[st] || []).filter((c) => c !== code) }));
  const used = new Set(Object.values(assign).flat());

  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const L = Number(line);
      await api.saveKpiRec('manpower', { ...(saved?.mp?.id ? { id: saved.mp.id } : {}), date, line: L, shift: shift || '', planned, present: S.present,
        normalHrs: Math.round(S.present * hrsOf(sh) * 10) / 10, otHrs: extra.ot === '' ? 0 : Number(extra.ot), deployed: S.deployed, skilled: S.skilled,
        ...(extra.wage !== '' ? { wage: Number(extra.wage) } : {}), ...(extra.otCost !== '' ? { otCost: Number(extra.otCost) } : {}), note: extra.note || '' });
      for (const s of stations) {
        const list = assign[s.code] || [];
        const old = (saved?.dp || []).find((r) => r.station === s.code);
        if (!list.length && !old) continue;
        await api.saveKpiRec('deploy', { ...(old ? { id: old.id } : {}), date, line: L, shift: shift || '', station: s.code, std: Number(s.stdMan) || 0, actual: list.length, note: `Operators: ${list.join(', ')}` });
      }
      setMsg(`Saved Line ${line} · ${date} · shift ${shift || '—'}: ${S.present} present, ${S.deployed} deployed, ${S.skilled} skilled.`);
      await read();
    } catch (x) { setMsg(`Not saved: ${x.message}`); } finally { setBusy(false); }
  };

  const allStations = M.stations || [];
  const mx = matrix || (M.operators || []).map((o) => ({ ...o }));
  const toggle = (oi, code) => setMatrix(mx.map((o, i) => (i !== oi ? o : { ...o, skills: (skillsOf(o).includes(code) ? skillsOf(o).filter((c) => c !== code) : [...skillsOf(o), code]).join(',') })));

  if (setupErr) return <p className="rounded-lg bg-red-50 p-3 font-semibold text-red-800">{setupErr}</p>;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Manpower system">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 flex items-center gap-2 text-fs-20 font-extrabold text-dixon-navy"><Users size={20} aria-hidden /> Manpower</h1>
        {[['dep', 'Deployment & attendance', Users], ['skill', 'Skill matrix', Grid3x3]].map(([k, l, I]) => <button key={k} type="button" onClick={() => setTab(k)} className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold ${tab === k ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}><I size={14} aria-hidden /> {l}</button>)}
        <span className="ml-auto" />
        <DateField className={`${inp} h-9`} value={date} max={serverToday()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Day" />
        <select className={`${inp} h-9`} value={line} onChange={(e) => setLine(e.target.value)} aria-label="Line">{LINE_IDS.map((l) => <option key={l} value={l}>Line {l}</option>)}</select>
        {shifts.length > 0 && <select className={`${inp} h-9`} value={shift} onChange={(e) => setShift(e.target.value)} aria-label="Shift">{shifts.map((s) => <option key={s.code} value={s.code}>Shift {s.code} {s.start}–{s.end}</option>)}</select>}
      </div>
      {msg && <p role="status" className={`text-fs-14 font-bold ${/^Not /.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</p>}
      {(!stations.length || !operators.length) && <p className="rounded-lg bg-amber-50 px-3 py-2 text-fs-14 font-semibold text-amber-900">{!stations.length ? 'No stations with standard manpower for this line — KPI setup → Stations. ' : ''}{!operators.length ? 'No operators — KPI setup → Operators & skill matrix.' : ''}</p>}

      {tab === 'dep' && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {[['Standard', S.std], ['Planned', planned], ['Present', S.present], ['Absent', absent ?? '—'], ['Absent %', planned && absent != null ? `${Math.round((absent / planned) * 1000) / 10}%` : '—'], ['Deployed', S.deployed], ['Skilled', S.deployed ? `${S.skilled} (${Math.round((S.skilled / S.deployed) * 100)}%)` : '—'], ['Stations short', nobody ? '—' : S.short]].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-fs-12 font-bold text-slate-500">{l}</div><div className={`text-fs-20 font-extrabold ${l === 'Stations short' && S.short ? 'text-red-700' : 'text-slate-900'}`}>{v}</div></div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-fs-13" aria-label="Deployment">
              <thead className="bg-[#1F3864] text-white"><tr><th className="px-2 py-2 text-left">Station</th><th className="px-2 text-right">Std</th><th className="px-2 text-right">Actual</th><th className="px-2 text-left">Operators (green = trained for it)</th><th className="px-2 text-left">Add</th></tr></thead>
              <tbody>{stations.map((s) => {
                const list = assign[s.code] || []; const shortS = list.length < (Number(s.stdMan) || 0);
                return (
                  <tr key={s.code} className={`border-b border-slate-100 ${shortS && !nobody ? 'bg-red-50' : ''}`}>
                    <td className="px-2 py-1.5"><b>{s.code}</b> <span className="text-slate-600">{s.name}</span></td>
                    <td className="px-2 text-right">{s.stdMan || 0}</td><td className={`px-2 text-right font-bold ${shortS ? 'text-red-700' : ''}`}>{list.length}</td>
                    <td className="px-2">{list.map((c) => { const o = operators.find((x) => x.code === c) || (M.operators || []).find((x) => x.code === c); const ok = skillsOf(o).includes(String(s.code).toUpperCase());
                      return <button key={c} type="button" disabled={!canFill} onClick={() => rem(s.code, c)} title={ok ? 'Trained — click to remove' : 'Not trained for this station — click to remove'} className={`mr-1 mb-1 rounded-full px-2 py-0.5 text-fs-12 font-bold ${ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-200 text-amber-900'}`}>{o?.name || c} ✕</button>; })}</td>
                    <td className="px-2">{canFill && <select className={`${inp} h-9`} value="" onChange={(e) => e.target.value && add(s.code, e.target.value)} aria-label={`Add operator to ${s.code}`}><option value="">+ operator</option>
                      {[...operators].sort((a, b) => Number(skillsOf(b).includes(String(s.code).toUpperCase())) - Number(skillsOf(a).includes(String(s.code).toUpperCase()))).map((o) => <option key={o.code} value={o.code} disabled={used.has(o.code)}>{skillsOf(o).includes(String(s.code).toUpperCase()) ? '✓ ' : ''}{o.name} ({o.code}){used.has(o.code) ? ' · deployed' : ''}</option>)}</select>}</td>
                  </tr>);
              })}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <label className="flex flex-col text-fs-13 font-bold text-slate-700">Planned headcount<input type="number" min="0" className={`${inp} w-28 text-right`} value={extra.planned} placeholder={String(S.std)} onChange={(e) => setExtra({ ...extra, planned: e.target.value })} /></label>
            <label className="flex flex-col text-fs-13 font-bold text-slate-700">OT man-hours<input type="number" min="0" step="0.5" className={`${inp} w-28 text-right`} value={extra.ot} onChange={(e) => setExtra({ ...extra, ot: e.target.value })} /></label>
            <label className="flex flex-col text-fs-13 font-bold text-slate-700">Wages ₹ (optional)<input type="number" min="0" className={`${inp} w-32 text-right`} value={extra.wage} onChange={(e) => setExtra({ ...extra, wage: e.target.value })} /></label>
            <label className="flex flex-col text-fs-13 font-bold text-slate-700">OT cost ₹ (optional)<input type="number" min="0" className={`${inp} w-32 text-right`} value={extra.otCost} onChange={(e) => setExtra({ ...extra, otCost: e.target.value })} /></label>
            <label className="flex min-w-[200px] flex-1 flex-col text-fs-13 font-bold text-slate-700">Note<input className={inp} value={extra.note} onChange={(e) => setExtra({ ...extra, note: e.target.value })} /></label>
            {canFill && <button type="button" disabled={busy} onClick={save} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-dixon-navy px-4 font-bold text-white disabled:opacity-40"><Save size={16} aria-hidden /> Save the shift</button>}
          </div>
          <p className="text-fs-12 text-slate-500">Normal man-hours = present × shift hours ({hrsOf(sh)} h). {saved?.mp ? `Saved by ${saved.mp.by || '—'} at ${String(saved.mp.at || '').slice(11, 16)}.` : 'Not saved for this shift yet.'}</p>
        </>
      )}

      {tab === 'skill' && (
        <div className="flex flex-col gap-2">
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="text-fs-12" aria-label="Skill matrix">
              <thead className="bg-[#1F3864] text-white"><tr><th className="sticky left-0 bg-[#1F3864] px-2 py-2 text-left">Operator</th>{allStations.map((s) => <th key={`${s.line}${s.code}`} className="px-1.5 py-2 text-center whitespace-nowrap" title={s.name}>{s.code}</th>)}<th className="px-2 text-right">Skills</th></tr></thead>
              <tbody>{mx.map((o, i) => (
                <tr key={o.code} className="border-b border-slate-100">
                  <td className="sticky left-0 bg-white px-2 py-1 whitespace-nowrap"><b>{o.name}</b> <span className="text-slate-500">{o.code}{o.line ? ` · L${o.line}` : ''}</span></td>
                  {allStations.map((s) => { const on = skillsOf(o).includes(String(s.code).toUpperCase()); return <td key={`${s.line}${s.code}`} className="px-1.5 text-center"><button type="button" disabled={!isAdmin} onClick={() => toggle(i, String(s.code).toUpperCase())} aria-label={`${o.name} ${s.code}`} className={`h-7 w-7 rounded ${on ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'}`}>{on ? '✓' : '·'}</button></td>; })}
                  <td className="px-2 text-right font-bold">{skillsOf(o).length}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {isAdmin && matrix && <button type="button" disabled={busy} className="inline-flex h-10 w-fit items-center gap-1.5 rounded-lg bg-dixon-navy px-4 font-bold text-white" onClick={async () => { setBusy(true); try { await api.saveKpiMaster('operators', matrix); await loadKpiSetup(); setMatrix(null); setMsg('Skill matrix saved.'); } catch (x) { setMsg(`Not saved: ${x.message}`); } finally { setBusy(false); } }}><Save size={16} aria-hidden /> Save skill matrix</button>}

        </div>
      )}
    </div>
  );
}
