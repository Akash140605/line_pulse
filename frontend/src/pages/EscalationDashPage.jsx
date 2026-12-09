import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Siren, Clock3, CheckCircle2, ArrowUpCircle, Users } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import EscChart from '../components/EscChart';
import { serverToday, serverNow } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { spanMin } from '../utils/kpiCalc';
import { matrixFor, escState, fmtMin, openMinutes, LEVEL_COLORS, ESC_DEFAULT_TYPES, peopleFor } from '../utils/escalation';

/**
 * Breakdown escalation — tracing (09-12-2026, plant: "escalation matrix … dashboard for tracing, line ke according"):
 *   every open breakdown of the lines this login may see: how long it is down, which level it has reached, who has been
 *   told and who is told next (the matrix of its line, admin setup → Escalation matrix); click one to trace its path on
 *   the chart. Below: the breakdowns closed in the period with the highest level each one reached.
 * Tickets are the Maintenance system's (raised there, or from a station's Maintenance andon call).
 */
const card = 'rounded-lg border border-slate-200 bg-white';
const chip = (on) => `inline-flex h-9 items-center rounded-md px-3 text-fs-13 font-bold ${on ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`;
const PERIODS = [['1', 'Today'], ['7', '7 days'], ['30', '30 days']];

/** the escalation of one ticket: open (minutes till now) or closed (its down time) */
export function ticketEsc(cfg, t, nowMin) {
  const levels = matrixFor(cfg, t.line);
  const type = t.btype || cfg?.types?.[0]?.code || 'B1';
  const mins = t.end ? (spanMin(t.start, t.end) ?? 0) : nowMin;
  const st = escState(levels, type, mins);
  const lv = (n) => levels.find((l) => l.level === n);
  return { ...st, type, mins, levels, top: levels.length ? Math.max(...levels.map((l) => l.level)) : 0,
    nowWith: st.level ? lv(st.level)?.boxes || [] : [], nextLv: st.next ? lv(st.next.level) : null };
}

export default function EscalationDashPage() {
  const me = useAuth();
  const today = serverToday();
  const [cfg, setCfg] = useState(null);
  const [recs, setRecs] = useState(null);
  const [err, setErr] = useState('');
  const [line, setLine] = useState('all');
  const [per, setPer] = useState('1');
  const [sel, setSel] = useState(null);
  const [, tick] = useState(0);
  const lines = (me?.lines?.length ? me.lines : LINE_IDS).map(String);
  const read = useCallback(async () => {
    try {
      const [c, r] = await Promise.all([api.escMatrix(), api.kpiRecs(['bdopen', 'breakdown'], addDays(today, -31), today)]);
      setCfg(c); setRecs(r.rows || {}); setErr('');
    } catch (e) { setErr(e.message || 'Could not read'); }
  }, [today]);
  useEffect(() => { read(); const t = setInterval(read, 30_000); const u = setInterval(() => tick((x) => x + 1), 15_000); return () => { clearInterval(t); clearInterval(u); }; }, [read]);

  const now = serverNow();
  const inLine = (t) => (line === 'all' ? lines.includes(String(t.line)) : String(t.line) === line);
  const open = useMemo(() => (recs?.bdopen || []).filter(inLine).map((t) => ({ ...t, esc: cfg ? ticketEsc(cfg, t, openMinutes(t.date, t.start, now)) : null }))
    .sort((a, b) => (b.esc?.level || 0) - (a.esc?.level || 0) || (b.esc?.mins || 0) - (a.esc?.mins || 0)), [recs, cfg, line, now]);   // eslint-disable-line react-hooks/exhaustive-deps
  const from = addDays(today, -(Number(per) - 1));
  const closed = useMemo(() => (recs?.breakdown || []).filter((t) => inLine(t) && t.date >= from).map((t) => ({ ...t, esc: cfg ? ticketEsc(cfg, t, 0) : null })), [recs, cfg, line, from]);   // eslint-disable-line react-hooks/exhaustive-deps
  const types = cfg?.types || ESC_DEFAULT_TYPES;
  const tColor = (c) => types.find((t) => t.code === c)?.color || '#475569';
  const selT = open.find((t) => t.id === sel) || closed.find((t) => t.id === sel) || null;
  const chartLine = selT ? selT.line : (line === 'all' ? '0' : line);
  const avgDown = closed.length ? Math.round(closed.reduce((a, t) => a + (t.esc?.mins || 0), 0) / closed.length) : null;
  const byLevel = useMemo(() => { const m = new Map(); for (const t of closed) m.set(t.esc?.level || 0, (m.get(t.esc?.level || 0) || 0) + 1); return [...m.entries()].sort((a, b) => a[0] - b[0]); }, [closed]);
  const maxBy = Math.max(1, ...byLevel.map(([, n]) => n));

  if (err) return <p className="rounded-lg bg-red-50 p-3 font-semibold text-red-800">{err}</p>;
  if (!cfg || !recs) return <p className="p-4 text-slate-600">Reading the breakdowns…</p>;
  const kpis = [
    ['Open now', open.length, Siren, open.length ? 'text-red-700' : 'text-emerald-700'],
    [`${types[0]?.code || 'B1'} line stopped`, open.filter((t) => t.esc?.type === types[0]?.code).length, Clock3, 'text-red-700'],
    ['Highest level now', open.length ? `L${Math.max(...open.map((t) => t.esc?.level || 0))}` : '—', ArrowUpCircle, 'text-amber-700'],
    [`Closed · ${PERIODS.find((p) => p[0] === per)[1].toLowerCase()}`, closed.length, CheckCircle2, 'text-emerald-700'],
    ['Avg down time', avgDown == null ? '—' : fmtMin(avgDown), Clock3, 'text-slate-800'],
    ['Reached L4 or above', closed.filter((t) => (t.esc?.level || 0) >= 4).length + open.filter((t) => (t.esc?.level || 0) >= 4).length, Users, 'text-red-700'],
  ];

  return (
    <div className="flex flex-col gap-3" data-testid="esc-dash">
      <section className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <h2 className="mr-2 flex items-center gap-2 text-fs-18 font-extrabold text-[#1F3864]"><Siren size={18} aria-hidden /> Breakdown escalation</h2>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Line">
          {(lines.length > 1 ? ['all', ...lines] : lines).map((l) => <button key={l} type="button" role="tab" aria-selected={line === l} onClick={() => { setLine(l); setSel(null); }} className={chip(line === l)}>{l === 'all' ? 'All lines' : `Line ${l}`}</button>)}
        </div>
        <div className="ml-auto flex gap-1.5" role="tablist" aria-label="Period">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={per === k} onClick={() => setPer(k)} className={chip(per === k)}>{l}</button>)}
        </div>
      </section>

      <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }} aria-label="Summary">
        {kpis.map(([l, v, I, cls]) => (
          <div key={l} className={`${card} flex items-center gap-3 p-3`}>
            <I size={22} className={cls} aria-hidden />
            <div><p className={`font-mono text-fs-24 font-extrabold ${cls}`}>{v}</p><p className="text-fs-12 font-semibold text-slate-600">{l}</p></div>
          </div>
        ))}
      </section>

      <div className="grid items-start gap-3 xl:grid-cols-[1fr_520px]">
        <section className={`${card} flex flex-col gap-2 p-3`} aria-label="Open breakdowns">
          <h3 className="text-fs-15 font-extrabold text-slate-800">Open breakdowns ({open.length})</h3>
          {!open.length && <p className="rounded-md bg-emerald-50 px-3 py-3 text-fs-14 font-semibold text-emerald-800">No line is down{line === 'all' ? '' : ` — Line ${line} is running`}.</p>}
          {open.map((t) => {
            const e = t.esc;
            return (
              <button key={t.id} type="button" onClick={() => setSel(t.id === sel ? null : t.id)} data-testid="esc-open"
                className={`flex flex-col gap-2 rounded-lg border-2 p-3 text-left ${sel === t.id ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 hover:border-slate-300'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded px-1.5 text-fs-12 font-extrabold text-white" style={{ background: tColor(e.type) }}>{e.type}</span>
                  <b className="text-fs-15 text-slate-900">Line {t.line}</b>
                  <span className="text-fs-13 text-slate-600">{[t.station, t.machine].filter(Boolean).join(' · ')}</span>
                  <span className="text-fs-13 text-slate-800">{t.reason}</span>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-fs-12 font-extrabold ${t.attend ? 'bg-amber-100 text-amber-900' : 'bg-red-600 text-white'}`}>{t.attend ? `Attended ${t.attend}${t.by2 ? ` · ${t.by2}` : ''}` : 'Not attended'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1" aria-label={`Level ${e.level} of ${e.top}`}>
                  {e.levels.map((l) => (
                    <span key={l.level} className="inline-flex h-7 min-w-[40px] items-center justify-center rounded text-fs-12 font-extrabold"
                      style={{ background: e.told.includes(l.level) ? LEVEL_COLORS[Math.min(9, l.level - 1)] : '#E2E8F0', color: e.told.includes(l.level) ? '#fff' : '#64748B' }}>L{l.level}</span>
                  ))}
                  <span className="ml-2 font-mono text-fs-14 font-extrabold text-red-700">{fmtMin(e.mins)} down</span>
                  <span className="text-fs-12 text-slate-500">since {t.start}{t.date !== today ? ` (${t.date})` : ''}</span>
                </div>
                <p className="text-fs-13 text-slate-700">
                  <b>Told:</b> {e.level ? e.levels.filter((l) => e.told.includes(l.level)).flatMap((l) => l.boxes.map((b) => `${b.role} (${peopleFor(cfg, b.role, t.line).people.map((p) => p.display).join(', ') || b.name || 'admin'})`)).join(', ') : 'nobody yet'}
                  {' · '}{e.next ? <><b>Next:</b> L{e.next.level} {e.nextLv?.boxes.map((b) => `${b.role} (${peopleFor(cfg, b.role, t.line).people.map((p) => p.display).join(', ') || 'admin'})`).join(', ')} in {fmtMin(e.next.inMin)}</> : <b className="text-red-700">Top level reached</b>}
                </p>
              </button>
            );
          })}
        </section>

        <section className={`${card} flex flex-col gap-2 p-3`} aria-label="Escalation path">
          <h3 className="text-fs-15 font-extrabold text-slate-800">{selT ? `Path of Line ${selT.line}${selT.machine ? ` · ${selT.machine}` : ''} · ${selT.esc.type}` : `Escalation matrix · ${chartLine === '0' ? 'every line' : `Line ${chartLine}`}`}</h3>
          <p className="text-fs-12 text-slate-500">{selT ? `Levels lit = told by now (${fmtMin(selT.esc.mins)} ${selT.end ? 'down' : 'so far'}).` : 'Click a breakdown to trace its path. Times = when the level is told if the line is not running again.'}</p>
          <EscChart levels={matrixFor(cfg, chartLine)} types={types} compact whoFor={(role) => peopleFor(cfg, role, chartLine)} told={selT ? selT.esc.told : null} current={selT ? selT.esc.level : 0} typeOn={selT ? selT.esc.type : null} />
        </section>
      </div>

      <section className={`${card} flex flex-col gap-2 p-3`} aria-label="Closed breakdowns">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-fs-15 font-extrabold text-slate-800">Closed breakdowns · {PERIODS.find((p) => p[0] === per)[1]} ({closed.length})</h3>
          <div className="ml-auto flex items-end gap-1.5" aria-label="Closed breakdowns by highest level reached">
            {byLevel.map(([lv, n]) => (
              <div key={lv} className="flex flex-col items-center gap-0.5" title={`${n} reached ${lv ? `L${lv}` : 'no level'}`}>
                <span className="text-fs-11 font-bold text-slate-700">{n}</span>
                <span className="w-8 rounded-t" style={{ height: `${Math.max(4, (n / maxBy) * 40)}px`, background: lv ? LEVEL_COLORS[Math.min(9, lv - 1)] : '#94A3B8' }} />
                <span className="text-fs-11 font-bold text-slate-600">{lv ? `L${lv}` : '—'}</span>
              </div>
            ))}
          </div>
        </div>
        {!closed.length ? <p className="text-fs-13 text-slate-500">No breakdown closed in this period.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-fs-13">
              <thead><tr className="bg-slate-50 text-left text-slate-600">{['Date', 'Line', 'Station / machine', 'Type', 'Problem', 'Stopped', 'Running again', 'Down', 'Highest level', 'Attended by'].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr></thead>
              <tbody>
                {closed.map((t) => (
                  <tr key={t.id} onClick={() => setSel(t.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${sel === t.id ? 'bg-amber-50' : ''}`}>
                    <td className="px-2 py-1.5 font-mono">{t.date.split('-').reverse().join('-')}</td><td className="px-2 py-1.5">Line {t.line}</td><td className="px-2 py-1.5 font-bold">{t.machine}</td>
                    <td className="px-2 py-1.5"><span className="rounded px-1.5 text-fs-12 font-extrabold text-white" style={{ background: tColor(t.esc.type) }}>{t.esc.type}</span></td>
                    <td className="px-2 py-1.5">{t.reason}</td><td className="px-2 py-1.5 font-mono">{t.start}</td><td className="px-2 py-1.5 font-mono">{t.end}</td>
                    <td className="px-2 py-1.5 font-mono font-bold">{fmtMin(t.esc.mins)}</td>
                    <td className="px-2 py-1.5"><span className="rounded px-1.5 py-0.5 text-fs-12 font-extrabold text-white" style={{ background: t.esc.level ? LEVEL_COLORS[Math.min(9, t.esc.level - 1)] : '#94A3B8' }}>{t.esc.level ? `L${t.esc.level}` : '—'}</span></td>
                    <td className="px-2 py-1.5">{t.by2 || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
