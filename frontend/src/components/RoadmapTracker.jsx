import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, GanttChartSquare } from 'lucide-react';
import { DEADLINE, TRACK_COLOR, actualRange, addDays, chartSpan, daysBetween, dmy, exportTracker, groupSummary, groupsOf, ms, overall, pctOf, trackOf } from '../utils/roadmapTracker';

/**
 * MES roadmap — project tracker under the slide (14-12-2026): an Excel-like table (plan start / end, actual start / end,
 * % done, status) and a Gantt chart beside it, the 15-Feb-2027 target line, today line, and an Excel export.
 * The actual dates and % are typed straight into the table (saved at once, like a sheet); the plan dates too.
 */
const W = { '#': 30, kpi: 210, owner: 92, ps: 98, pe: 98, as: 110, ae: 110, pct: 64, st: 100 };
const LEFT = (() => { let x = 0; return Object.fromEntries(Object.entries(W).map(([k, w]) => { const l = x; x += w; return [k, l]; })); })();
const FIXED_W = Object.values(W).reduce((a, b) => a + b, 0);
const ZOOM = { day: 16, week: 6 };

/** a date cell like a sheet: shows 14-12-26; a click opens the calendar (the browser's own date box shows mm/dd/yyyy on some PCs) */
function DateCell({ value, onChange, label, disabled, testid, actual }) {
  const ref = useRef(null);
  const open = () => { const el = ref.current; if (!el || disabled) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <span className="relative block">
      <button type="button" disabled={disabled} onClick={open} style={{ borderColor: actual ? '#E0F2FE' : 'transparent' }} aria-label={`${label}: ${value ? dmy(value) : 'not set'} — change`}
        className={`h-7 w-full rounded border px-1.5 text-left font-mono text-fs-12 hover:border-sky-400 ${actual ? 'bg-sky-50/70' : ''} ${value ? 'text-slate-800' : 'text-slate-400'}`}>
        {value ? dmy(value) : actual ? '+ date' : '—'}</button>
      <input ref={ref} type="date" tabIndex={-1} aria-hidden value={value || ''} onChange={(e) => onChange(e.target.value)} data-testid={testid}
        style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 }} />
    </span>
  );
}

const sticky = (k, extra = {}) => ({ position: 'sticky', left: LEFT[k], width: W[k], minWidth: W[k], maxWidth: W[k], zIndex: 2, ...extra });
const cellIn = 'h-7 w-full rounded border border-transparent bg-transparent px-1 font-mono text-fs-12 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:outline-none';

function Bars({ it, t, span, dw, today }) {
  const x = (d) => daysBetween(span.from, d) * dw;
  const act = actualRange(it, today);
  const plan = it.pstart && it.target;
  const col = t.key === 'done' ? TRACK_COLOR.done : t.key === 'late' || (act && it.target && act[1] > it.target) ? TRACK_COLOR.late : t.key === 'hold' ? TRACK_COLOR.hold : TRACK_COLOR.wip;
  return (
    <>
      {plan && <div title={`Plan ${dmy(it.pstart)} → ${dmy(it.target)} (${daysBetween(it.pstart, it.target) + 1} days)`}
        style={{ position: 'absolute', left: x(it.pstart), width: Math.max(dw, x(it.target) - x(it.pstart) + dw), top: 6, height: 9, borderRadius: 3, background: '#BFDBFE', border: '1px solid #60A5FA' }} />}
      {act && <div title={`Actual ${dmy(act[0])} → ${it.live ? dmy(act[1]) : 'today'} · ${t.pct}%`}
        style={{ position: 'absolute', left: x(act[0]), width: Math.max(dw, x(act[1]) - x(act[0]) + dw), top: 18, height: 9, borderRadius: 3, background: col, opacity: t.key === 'done' ? 1 : 0.9 }} />}
      {(plan || act) && <span className="font-mono text-fs-11 font-bold" style={{ position: 'absolute', left: Math.max(x(it.target || act?.[1] || it.pstart), act ? x(act[1]) : 0) + dw + 4, top: 7, color: TRACK_COLOR[t.key], whiteSpace: 'nowrap' }}>
        {t.key === 'done' ? '✓ 100%' : `${t.pct}%`}</span>}
    </>
  );
}

function Grid({ span, dw, today, head }) {
  const weeks = [];
  for (let i = 0; i < span.days; i += 7) weeks.push(i);
  return (
    <>
      {weeks.map((i) => <div key={i} style={{ position: 'absolute', left: i * dw, top: 0, bottom: 0, borderLeft: '1px solid #E2E8F0' }}>
        {head && <span className="font-mono text-fs-11 text-slate-500" style={{ position: 'absolute', left: 3, top: 22, whiteSpace: 'nowrap' }}>{dmy(addDays(span.from, i)).slice(0, 5)}</span>}</div>)}
      <div title={`Today ${dmy(today)}`} style={{ position: 'absolute', left: daysBetween(span.from, today) * dw, width: Math.max(2, dw), top: 0, bottom: 0, background: 'rgba(250,204,21,.35)', borderLeft: '2px solid #EAB308' }} />
      <div title="Target 15-02-27" style={{ position: 'absolute', left: daysBetween(span.from, DEADLINE) * dw + dw - 1, top: 0, bottom: 0, borderLeft: '2px dashed #DC2626' }} />
    </>
  );
}

function Months({ span, dw }) {
  const out = [];
  let d = span.from;
  while (d <= span.to) {
    const next = (() => { const t = new Date(ms(d)); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1)).toISOString().slice(0, 10); })();
    const a = daysBetween(span.from, d); const b = Math.min(span.days, daysBetween(span.from, next));
    out.push(<div key={d} className="truncate border-l border-slate-500 px-1 text-fs-11 font-bold text-white" style={{ position: 'absolute', left: a * dw, width: (b - a) * dw, top: 2 }}>
      {new Date(ms(d)).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</div>);
    d = next;
  }
  return out;
}

export default function RoadmapTracker({ items, today, meta, onSave, busy }) {
  const [zoom, setZoom] = useState('day');
  const [only, setOnly] = useState('');
  const dw = ZOOM[zoom];
  const span = useMemo(() => chartSpan(items, today), [items, today]);
  const O = useMemo(() => overall(items, today), [items, today]);
  const groups = useMemo(() => groupsOf(items), [items]);
  const TW = span.days * dw;

  const save = (it, patch) => {
    const n = { ...it, ...patch };
    if ('live' in patch) {
      if (patch.live) { n.status = 'live'; n.pct = 100; if (!n.start) n.start = n.pstart && n.pstart <= patch.live ? n.pstart : patch.live; }
      else if (it.status === 'live') { n.status = 'wip'; n.pct = Math.min(90, pctOf(it)); }
    }
    if ('start' in patch && patch.start && (n.status === 'planned' || n.status === 'not')) n.status = 'wip';
    if ('pct' in patch) {
      const p = Math.max(0, Math.min(100, Math.round(Number(patch.pct) || 0)));
      n.pct = p;
      if (p >= 100) { n.status = 'live'; n.live = n.live || today; n.start = n.start || (n.pstart && n.pstart <= n.live ? n.pstart : n.live); }
      else { if (it.status === 'live') { n.status = 'wip'; n.live = ''; } if (p > 0 && (n.status === 'planned' || n.status === 'not')) { n.status = 'wip'; n.start = n.start || today; } }
    }
    onSave(n);
  };
  const show = (it) => !only || trackOf(it, today).key === only || (only === 'open' && trackOf(it, today).key !== 'done');
  const th = 'border-b border-r border-slate-600 px-1.5 text-left text-fs-11 font-extrabold uppercase tracking-wide text-white';
  const td = 'border-b border-r border-slate-200 px-1 align-middle';

  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm" style={{ maxWidth: '100%' }} data-testid="rm-tracker">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
        <GanttChartSquare size={18} className="text-[#1F3864]" aria-hidden />
        <b className="text-fs-15 text-[#1F3864]">Project tracker</b>
        <span className="text-fs-12 text-slate-500">plan till <b className="text-red-700">15-Feb-2027</b> · type actual dates / % straight in the table</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {[['', `All ${O.total}`], ['done', `Completed ${O.done}`], ['wip', `In progress ${O.wip}`], ['due', `Should start ${O.due}`], ['late', `Late ${O.late}`], ['todo', `Not started ${O.todo}`], ['open', 'Open only']].map(([k, l]) => (
            <button key={k || 'all'} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} data-testid={`rmt-f-${k || 'all'}`}
              className={`h-7 rounded-md border px-2 text-fs-12 font-bold ${only === k ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              style={k && only !== k ? { color: TRACK_COLOR[k] || undefined } : undefined}>{l}</button>))}
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <div role="group" aria-label="Chart scale" className="flex overflow-hidden rounded-md border border-slate-300">
            {[['day', 'Days'], ['week', 'Weeks']].map(([k, l]) => <button key={k} type="button" aria-pressed={zoom === k} onClick={() => setZoom(k)} className={`h-7 px-2 text-fs-12 font-bold ${zoom === k ? 'bg-slate-800 text-white' : 'bg-white text-slate-700'}`}>{l}</button>)}
          </div>
          <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white hover:bg-emerald-800" onClick={() => exportTracker(items, today, meta)} data-testid="rmt-excel" data-lp-xl="keep" title="Download the tracker as an Excel file">
            <FileSpreadsheet size={14} /> Excel</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2">
        <div className="flex min-w-[260px] flex-1 items-center gap-2">
          <b className="text-fs-12 text-slate-600">Overall</b>
          <span className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${O.pct}%`, background: 'linear-gradient(90deg,#16A34A,#22C55E)' }} /></span>
          <b className="font-mono text-fs-14" data-testid="rmt-overall">{O.pct}%</b>
        </div>
        <span className="text-fs-12 text-slate-600"><b className="font-mono text-fs-14 text-[#1F3864]">{O.daysLeft}</b> days left to 15-Feb</span>
        <span className="flex items-center gap-3 text-fs-11 text-slate-600">
          <span className="inline-flex items-center gap-1"><i style={{ width: 16, height: 8, background: '#BFDBFE', border: '1px solid #60A5FA', borderRadius: 2, display: 'inline-block' }} />Plan</span>
          {[['done', 'Completed'], ['wip', 'In progress'], ['late', 'Late']].map(([k, l]) => <span key={k} className="inline-flex items-center gap-1"><i style={{ width: 16, height: 8, background: TRACK_COLOR[k], borderRadius: 2, display: 'inline-block' }} />{l}</span>)}
          <span className="inline-flex items-center gap-1"><i style={{ width: 3, height: 12, background: '#EAB308', display: 'inline-block' }} />Today</span>
          <span className="inline-flex items-center gap-1"><i style={{ width: 0, height: 12, borderLeft: '2px dashed #DC2626', display: 'inline-block' }} />15-Feb</span>
        </span>
      </div>

      <div className="overflow-auto border-t border-slate-200" style={{ maxHeight: 680, maxWidth: '100%' }} data-testid="rmt-scroll">
        <table className="border-separate text-fs-12" style={{ borderSpacing: 0, width: FIXED_W + TW, tableLayout: 'fixed' }} aria-label="MES roadmap project tracker">
          <thead style={{ position: 'sticky', top: 0, zIndex: 5 }}>
            <tr style={{ background: '#0F1B2D', height: 44 }}>
              {[['#', '#'], ['kpi', 'KPI / point'], ['owner', 'Owner'], ['ps', 'Plan start'], ['pe', 'Plan end'], ['as', 'Actual start'], ['ae', 'Actual end'], ['pct', '% done'], ['st', 'Status']].map(([k, l]) => (
                <th key={k} className={th} style={sticky(k, { background: '#0F1B2D', zIndex: 6, color: '#fff' })}>{l}</th>))}
              <th className="border-b border-slate-600 p-0" style={{ width: TW, background: '#0F1B2D' }}>
                <div style={{ position: 'relative', width: TW, height: 44 }}><Months span={span} dw={dw} /><Grid span={span} dw={dw} today={today} head /></div>
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map(([g, list]) => {
              const S = groupSummary(list, today);
              const vis = list.filter(show);
              if (!vis.length) return null;
              return (
                <React.Fragment key={g}>
                  <tr style={{ background: '#ECE8E1', height: 28 }}>
                    <td className={td} style={sticky('#', { background: '#ECE8E1' })} />
                    <td className={`${td} font-extrabold text-slate-800`} style={sticky('kpi', { background: '#ECE8E1' })}>{g} <span className="font-mono text-fs-11 font-bold text-slate-500">{S.done}/{S.total}</span></td>
                    <td className={td} style={sticky('owner', { background: '#ECE8E1' })} />
                    <td className={`${td} font-mono font-bold`} style={sticky('ps', { background: '#ECE8E1' })}>{dmy(S.pstart)}</td>
                    <td className={`${td} font-mono font-bold`} style={sticky('pe', { background: '#ECE8E1' })}>{dmy(S.target)}</td>
                    <td className={td} style={sticky('as', { background: '#ECE8E1' })} />
                    <td className={td} style={sticky('ae', { background: '#ECE8E1' })} />
                    <td className={`${td} text-center font-mono font-bold`} style={sticky('pct', { background: '#ECE8E1' })}>{S.pct}%</td>
                    <td className={td} style={sticky('st', { background: '#ECE8E1' })} />
                    <td className="border-b border-slate-200 p-0">
                      <div style={{ position: 'relative', width: TW, height: 28 }}>
                        <Grid span={span} dw={dw} today={today} />
                        {S.pstart && S.target && <div style={{ position: 'absolute', left: daysBetween(span.from, S.pstart) * dw, width: (daysBetween(S.pstart, S.target) + 1) * dw, top: 10, height: 8, background: '#334155', borderRadius: 2 }}>
                          <div style={{ width: `${S.pct}%`, height: '100%', background: '#16A34A', borderRadius: 2 }} /></div>}
                      </div>
                    </td>
                  </tr>
                  {vis.map((it, i) => {
                    const t = trackOf(it, today);
                    const bg = i % 2 ? '#FAFAFA' : '#FFFFFF';
                    return (
                      <tr key={it.id} style={{ background: bg, height: 34 }} data-testid={`rmt-row-${it.id}`}>
                        <td className={`${td} text-center font-mono text-slate-500`} style={sticky('#', { background: bg })}>{it.order}</td>
                        <td className={td} style={sticky('kpi', { background: bg })} title={[it.remark, it.blocker && `Held: ${it.blocker}`].filter(Boolean).join('\n') || undefined}>
                          <div className="truncate font-semibold text-slate-800">{it.sub}</div></td>
                        <td className={td} style={sticky('owner', { background: bg })}>
                          <input key={`o${it.owner}`} className={`${cellIn} font-sans`} defaultValue={it.owner || ''} placeholder="—" aria-label={`${it.sub} owner`}
                            onBlur={(e) => { if (e.target.value.trim() !== (it.owner || '')) save(it, { owner: e.target.value.trim() }); }} /></td>
                        <td className={td} style={sticky('ps', { background: bg })}><DateCell value={it.pstart} disabled={busy} label={`${it.sub} plan start`} onChange={(v) => save(it, { pstart: v })} /></td>
                        <td className={td} style={sticky('pe', { background: bg })}><DateCell value={it.target} disabled={busy} label={`${it.sub} plan end`} onChange={(v) => save(it, { target: v })} /></td>
                        <td className={td} style={sticky('as', { background: bg })}><DateCell actual value={it.start} disabled={busy} label={`${it.sub} actual start`} onChange={(v) => save(it, { start: v })} testid={`rmt-as-${it.id}`} /></td>
                        <td className={td} style={sticky('ae', { background: bg })}><DateCell actual value={it.live} disabled={busy} label={`${it.sub} actual end`} onChange={(v) => save(it, { live: v })} testid={`rmt-ae-${it.id}`} /></td>
                        <td className={td} style={sticky('pct', { background: bg })}>
                          <input key={`p${t.pct}`} type="number" min="0" max="100" step="5" className={`${cellIn} bg-sky-50/60 text-right`} defaultValue={t.pct} aria-label={`${it.sub} % done`}
                            onBlur={(e) => { if (+e.target.value !== t.pct) save(it, { pct: e.target.value }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} data-testid={`rmt-pct-${it.id}`} /></td>
                        <td className={td} style={sticky('st', { background: bg })}>
                          <span className="inline-block rounded px-1.5 py-0.5 text-fs-11 font-extrabold text-white" style={{ background: TRACK_COLOR[t.key] }}>{t.label}</span>
                          {t.behind && <span className="ml-1 text-fs-11 font-bold text-red-700" title="Less done than the plan expects by now">behind</span>}</td>
                        <td className="border-b border-slate-200 p-0">
                          <div style={{ position: 'relative', width: TW, height: 34 }}>
                            <Grid span={span} dw={dw} today={today} />
                            <Bars it={it} t={t} span={span} dw={dw} today={today} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
