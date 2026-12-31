/**
 * 27-11-2026: Daily CAPA sheet — one day, one line, as the plant's daily sheet.
 *   kind 'rework' : the top 5 defects of the day (rework + rejection, pieces). When the day's RTY is under 97 %
 *                   the sheet is marked "CAPA needed".
 *   kind 'idle'   : the top 5 idle time reasons of the day (minutes).
 * Every row: department (never empty), 6M category, root cause, corrective action, preventive action, responsibility,
 * target date and status — saved as the RCA of that loss (same record as RCA Entry, so the RCA dashboard and the
 * CAPA register see it). Cause / action typed on the rework grid start the row.
 */
import DateField from '../components/DateField';
import { setDevTag } from '../components/Header';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { lazy } from '../utils/lazyRetry';
import { createPortal } from 'react-dom';
import { Save, Printer, FileSpreadsheet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import HeaderBar, { fieldCls } from '../components/HeaderBar';
import Evidence from '../components/Evidence';
import { api } from '../api';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { serverToday } from '../utils/serverTime';
import { oleRange, normEntry, rcaStatus, qualityOf, fx } from '../utils/ole';
import { deptName } from '../utils/lossan';
import { CAPA_VIEWS, VIEW_HEAD, capaGroups } from '../utils/capaGroups';
import { RCA_CATS, RCA_CAT_HINT, guessRcaCat, deptOfRow } from '../utils/deptRules';
import { nf, dmy, card, StatusChip, useOleLines, useOleData, groupNameOf } from '../components/OleParts';
import { PeriodBar } from '../components/PeriodBar';
import { exportPanel } from '../utils/domExcel';
import { addDaysYmd } from '../utils/rcaEffect';
import { capaHead, capaPdf, capaFileName, downloadBlob, withContainment } from '../utils/capaForm';
import { cmPdf, cmFileName, CM_TYPES, cmTypeOf } from '../utils/counterMeasure';
import useUiSettings from '../hooks/useUiSettings';

import { sharedGet, sharedSet } from '../utils/sharedFilter';
import { topOf } from '../utils/capaTop';
// 22-12-2026: the minutes sheets — Idle time (stops + losses) and Performance loss (loss rows of type perf)
const minLbl = (k) => (k === 'perf' ? 'Performance loss' : 'Idle time');
const RTY_MIN = 0.97;
// 27-11-2026: why-why on the sheet too — 3 at least, '+ Why' up to 7 (as the CAPA form)
const MIN_WHY = 3, MAX_WHY = 7;
const whys0 = (w) => { const a = (Array.isArray(w) ? w : []).slice(0, MAX_WHY).map((v) => String(v || '')); while (a.length < MIN_WHY) a.push(''); return a; };
const whyAsk = (prev) => (String(prev || '').trim() ? `Why ${String(prev).trim().replace(/[.?!]+$/, '')}?` : '');
const TOP = 5;
const tidy = (s) => String(s ?? '').trim();
const pc = (v) => (v == null ? '—' : `${fx(v, 2)}%`);
const hh = (h) => `${String(h).padStart(2, '0')}:00–${String((Number(h) + 1) % 24).padStart(2, '0')}:00`;
const hk = (h) => `${String(h).padStart(2, '0')}–${String((Number(h) + 1) % 24).padStart(2, '0')}`;   // 01-12-2026: the sheet's hour column, short (10–11)
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);

// 17-12-2026: topOf moved to utils/capaTop.js (the Daily CAPA dashboard counts the same points)

/**
 * 01-12-2026: Range — the days From … To one under the other, each with its own Top 5 (or all) defects / idle reasons:
 * date, how much, where, the state of its RCA; "Open" goes to that day's sheet with the row's RCA form open.
 */
const MAX_RANGE = 92;   // 17-12-2026: the period bar of the other pages (Month, Range up to 3 months)
/** 01-12-2026: what was written at the entry (cause seen / done at once): every text one under the other, "—" when none */
const textLines = (set) => (set && set.size ? <Cut>{[...set].map((x) => <div key={x}>{x}</div>)}</Cut> : <span className="text-slate-400">—</span>);
/**
 * 10-12-2026 (plant: "yeh phail ja raha hai, isko thoda standard rakho"): a long text keeps the row to a few lines —
 * "more" opens the whole text of that cell (the whole text is still in the Excel, the print and the RCA form)
 */
function Cut({ children, lines = 4 }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => { const el = ref.current; if (el && !open) setOver(el.scrollHeight > el.clientHeight + 2); });
  return (
    <div>
      <div ref={ref} className="lp-cut" title={open ? undefined : (ref.current?.innerText || undefined)} style={open ? undefined : { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{children}</div>
      {(over || open) && <button type="button" className="lp-cut-more no-print text-fs-11 font-bold text-blue-700 hover:underline" onClick={() => setOpen((o) => !o)}>{open ? 'less' : 'more…'}</button>}
    </div>
  );
}
/** a list (models, hours) shows its first `max` lines; "+N more" opens the rest */
function ListCut({ items, max = 4 }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return <span className="text-slate-400">—</span>;
  return (<>
    {items.map((x, i) => <div key={i} className={i >= max ? 'lp-cut-hide' : undefined} style={!open && i >= max ? { display: 'none' } : undefined}>{x}</div>)}
    {items.length > max && <button type="button" className="lp-cut-more no-print text-fs-11 font-bold text-blue-700 hover:underline" onClick={() => setOpen((o) => !o)}>{open ? 'less' : `+${items.length - max} more`}</button>}
  </>);
}
const txt = (v) => (tidy(v) ? <Cut>{tidy(v)}</Cut> : <span className="text-slate-400">—</span>);
// short column heads (the full name in the tool tip) — every head on one line
const HEAD_SHORT = { Dismantle: 'Dism.', 'Corrective action': 'Action', Department: 'Dept.', Responsible: 'Owner' };
const headCell = (h, i) => <th key={i} className="border-b border-slate-200 px-1 py-1.5 align-bottom" title={h === 'Cause seen' || h === 'Done at once' ? ENTRY_TIP : h} style={{ fontSize: 'clamp(10px, 0.78vw, 12px)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'normal' }}>{HEAD_SHORT[h] || h}</th>;
const ENTRY_TIP = 'Written by the line at the entry (quality / loss entry)';
const sameDeptAs = (a, b) => deptName(a || '').toLowerCase() === deptName(b || '').toLowerCase();
/**
 * 05-12-2026 (plant: "Daily CAPA in several ways — day wise, category wise, top 5, stage wise"): how the range is grouped —
 * by day (as before), department, 6M category, stage (a defect seen at two stages: one row per stage) or model; All / Top 5
 * counts in each group. Every row keeps its day: "Start RCA" / "Open" fills the RCA of that day's row.
 */
function RangeView({ kind, line, IDS, settings, today, from, to, top5, onOpen, view = 'day', dept = '', tools = null }) {
  const D = useOleData({ start: from, end: to, ids: IDS });
  const days = useMemo(() => (D.al ? (oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: from, end: to, today, nowMin: D.endMin, ids: IDS }).days || []) : []),
    [D.al, settings, D.ent.entries, from, to, today, D.endMin, IDS]);
  const unit = kind === 'rework' ? 'qty' : 'min';
  const perDay = useMemo(() => days.map((d) => {
    // 17-12-2026 (plant: "filter jo plant efficiency pr lga rhy in pr bhi lge"): All lines — every line's rows of the day
    return (line === 'all' ? IDS : [line]).map((ln) => {
      const rows = d.byLine?.[ln]?.rows || [];
      // 17-12-2026 (plant: "yahan total 28, dashboard pe 39 — sab theek karo"): the CAPA points are the top 5 of each day and line
      // (as the dashboard counts them); the views group these, never the reasons outside a day's top 5
      const every = topOf(rows, kind, top5 ? TOP : 0).filter((t) => !dept || sameDeptAs(D.ent.rca?.[`${d.date}|${ln}|${t.kind}|${t.reason}`]?.dept || t.dept, dept));   // 10-12-2026: one department only
      return { date: d.date, line: String(ln), made: rows.reduce((a, r) => a + (Number(r.qty) || 0), 0), every };
    });
  }).flat().filter((d) => d.every.length), [days, line, kind, dept, D.ent.rca, IDS.join(), top5]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocksAll = useMemo(() => capaGroups(perDay, view, top5, (date, t, ln) => D.ent.rca?.[`${date}|${ln}|${t.kind}|${t.reason}`]), [perDay, view, top5, D.ent.rca]);
  // 17-12-2026 (plant: "yahan se navigate bhi kar payen, us type se bhi"): a click on the summary shows only those rows
  // (Pending · RCA filled · Closed · Not needed) and / or one type (Rework / Rejection · Loss / Stop); a second click: all
  const [stF, setStF] = useState('');
  const [kindF, setKindF] = useState('');
  const stOf = (it) => (it.t.free ? 'free' : !it.x ? 'pending' : 'closed');
  const blocks = useMemo(() => (!stF && !kindF ? blocksAll : blocksAll.map((b) => {
    const list = b.list.filter((it) => (!kindF || it.t.kind === kindF) && (!stF || (stF === 'filled' ? ['filled', 'closed'].includes(stOf(it)) : stOf(it) === stF)));
    return { ...b, list, total: list.reduce((a, it) => a + it.value, 0) };
  }).filter((b) => b.list.length)), [blocksAll, stF, kindF]); // eslint-disable-line react-hooks/exhaustive-deps
  const isDay = view === 'day';
  // 17-12-2026 (plant: "yahan summary dikha do kitne RCA bhare hain, kitne nahi, uske types se total kitne"): the rows listed
  const S = useMemo(() => {
    const seen = new Map();
    // every CAPA point of the period (not only the rows a view shows) — the same count as the dashboard
    for (const b of capaGroups(perDay, view, false, (date, t, ln) => D.ent.rca?.[`${date}|${ln}|${t.kind}|${t.reason}`])) for (const it of b.list) { const k = `${it.date}|${it.line}|${it.t.kind}|${it.t.reason}`; if (!seen.has(k)) seen.set(k, it); }
    const o = { n: 0, filled: 0, pending: 0, closed: 0, free: 0, value: 0, kinds: {}, saved: [] };
    for (const [k, it] of seen) if (it.x) o.saved.push({ k, t: it.t, x: it.x });
    for (const it of seen.values()) {
      const st = it.t.free ? 'free' : !it.x ? 'pending' : 'closed';   // a model change of 10 min or less is no CAPA point (as the dashboard)
      if (st !== 'free') { o.n += 1; o.value += it.t.value; } o[st] += 1;
      const K = o.kinds[it.t.kind] || (o.kinds[it.t.kind] = { n: 0, filled: 0, pending: 0, closed: 0, free: 0, value: 0 });
      if (st !== 'free') { K.n += 1; K.value += it.t.value; } K[st] += 1;
    }
    return o;
  }, [perDay, view, D.ent.rca]); // eslint-disable-line react-hooks/exhaustive-deps
  // 18-12-2026 (plant: "quality wale mein PDF aur CM download ka option nahi aa raha"): the saved RCA of the period go up to the page's PDF / CM buttons
  useEffect(() => { tools?.onSaved?.(S.saved); }, [S]); // eslint-disable-line react-hooks/exhaustive-deps
  const KIND_NAME = { rework: 'Rework', reject: 'Rejection', loss: 'Loss', stop: 'Stop' };
  const c = 'border-b border-slate-100 px-1.5 py-1.5 align-top';
  const heads = [VIEW_HEAD[view] || 'Date', '#', ...(isDay ? [] : ['Date']), kind === 'rework' ? 'Defect' : 'Reason', 'Department', ...(kind === 'rework' ? ['Rework', 'Passed', 'Dismantle', 'Stage'] : [kind === 'perf' ? 'Perf. loss' : 'Idle time']), 'Model', ...(kind === 'rework' ? ['Cause seen', 'Done at once'] : []), 'Root cause', 'Corrective action', 'RCA'];   // 17-12-2026 (plant: "Owner name remove"): no Responsible column
  const widths0 = kind === 'rework' ? [7, 2.2, 8.2, 6.5, 4.3, 4.3, 5.4, 5.8, 9.5, 7.6, 7.6, 11.3, 11.3, 9] : [8, 2.5, 13.5, 9, 7, 16, 17.5, 17.5, 9];
  const widths = isDay ? widths0 : [widths0[0], widths0[1], 6, ...widths0.slice(2)];
  return (
    <section className="flex flex-col gap-2" aria-label="CAPA rows of the range" data-testid="capa-range">
      <div className={card}>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <div className="text-fs-18 font-extrabold text-[#1F3864]">Daily CAPA</div>{/* 16-12-2026 (plant: "yahan sirf daily capa likho") */}
          {S.n > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-fs-13" data-testid="capa-range-summary">
              {[['', 'Total', S.n, 'border border-slate-200 bg-slate-50 text-slate-700'], ['closed', 'Closed', S.closed, 'bg-emerald-100 text-emerald-800'], ['pending', 'Pending', S.pending, S.pending ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-600'], ...(S.free ? [['free', 'RCA not needed', S.free, 'bg-sky-100 text-sky-800']] : [])].map(([k, l, v, cl]) => (
                <button key={l} type="button" aria-pressed={stF === k} data-testid={`capa-st-${k || 'all'}`} onClick={() => { setStF(k === '' || stF === k ? '' : k); if (k === '') setKindF(''); }}
                  className={`rounded-md px-2 py-1 font-bold hover:brightness-95 ${cl} ${stF === k && (k || !kindF) ? 'ring-2 ring-[#1F3864] ring-offset-1' : ''}`}>{l} <b className="font-mono">{v}</b></button>))}
              <span className="text-slate-400">|</span>
              {Object.entries(S.kinds).map(([k, K]) => (
                <button key={k} type="button" aria-pressed={kindF === k} onClick={() => setKindF(kindF === k ? '' : k)} className={`rounded-md border bg-white px-2 py-1 text-left font-semibold text-slate-700 hover:bg-slate-50 ${kindF === k ? 'border-[#1F3864] ring-2 ring-[#1F3864] ring-offset-1' : 'border-slate-200'}`} data-testid={`capa-sum-${k}`}>
                  <b className="text-[#1F3864]">{KIND_NAME[k] || k}</b> {K.n} · {unit === 'min' ? hm(K.value) : `${nf(K.value)} qty`} · <span className="text-emerald-700">{K.closed} closed</span> · <span className={K.pending ? 'text-red-700' : ''}>{K.pending} pending</span>{K.free ? <span className="text-sky-700"> · {K.free} not needed</span> : null}
                </button>))}
            </div>
          )}
        </div>
      </div>
      {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
      {!D.al && !D.err && <div className={`${card} text-fs-14 font-semibold text-slate-500`}>Reading the days …</div>}
      {D.al && !blocks.length && blocksAll.length > 0 && <div className={`${card} text-fs-14 font-semibold text-slate-600`}>No row for this choice — click it again (or Total) for all.</div>}
      {D.al && !blocksAll.length && <div className={`${card} text-fs-14 font-semibold text-slate-600`}>No {kind === 'rework' ? 'rework or rejection' : minLbl(kind).toLowerCase()}{dept ? ` of ${dept}` : ''} written for {line === 'all' ? 'these lines' : `Line ${line}`} {from === to ? `on ${dmy(from)}` : `from ${dmy(from)} to ${dmy(to)}`}.</div>}
      {blocks.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full border-collapse text-fs-13" data-testid="capa-range-list" style={{ tableLayout: 'fixed', minWidth: 1040, overflowWrap: 'anywhere' }}>
            <colgroup>{widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
            <thead><tr className="bg-slate-50 text-left font-extrabold text-slate-700">{heads.map(headCell)}</tr></thead>
            <tbody>{blocks.map((b) => b.list.map((it, i) => {
              const t = it.t;
              const k = `${it.date}|${it.line}|${t.kind}|${t.reason}`, x = it.x;
              const state = x ? ['closed', 'bg-emerald-100 text-emerald-800'] : ['pending', 'bg-slate-100 text-slate-700'];   // 17-12-2026: written = closed
              return (
                <tr key={`${b.key}|${k}|${it.part || ''}`} data-testid="capa-range-row" style={i === 0 ? { borderTop: '2px solid #94A3B8' } : undefined}>
                  {i === 0 && <td rowSpan={b.list.length} className={`${c} bg-slate-50`} data-testid="capa-range-day"><div className={`font-extrabold text-[#1F3864] ${isDay ? 'font-mono' : ''}`}>{isDay ? dmy(b.date) : b.key}</div>{isDay && b.line && <div className="text-fs-12 font-extrabold text-[#1F3864]">Line {b.line}</div>}
                    <div className="text-fs-12 text-slate-600">{unit === 'min' ? hm(b.total) : `${nf(b.total)} qty`}{isDay && kind === 'rework' && b.made > 0 ? <> · made {nf(b.made)}</> : null}</div>
                    {b.n > b.list.length && <div className="text-fs-11 text-slate-500">top {b.list.length} of {b.n}</div>}</td>}
                  <td className={`${c} font-mono font-bold text-slate-500`}>{i + 1}</td>
                  {!isDay && <td className={`${c} font-mono text-fs-12 font-bold text-[#1F3864]`}>{dmy(it.date)}</td>}
                  <td className={`${c} font-extrabold text-slate-900`}>{line === 'all' && <span className="mr-1 rounded bg-[#1F3864] px-1 text-fs-11 font-bold text-white">L{it.line}</span>}{t.reason}</td>
                  <td className={`${c} font-semibold`}>{deptName(x?.dept || t.dept)}</td>
                  <td className={`${c} font-mono font-bold text-red-700`}>{unit === 'min' ? hm(it.value) : nf(it.value)}</td>
                  {kind === 'rework' && <><td className={`${c} font-mono font-bold text-emerald-700`}>{nf(Math.max(0, it.value - it.dis))}</td><td className={`${c} font-mono font-bold ${it.dis ? 'text-amber-700' : 'text-slate-400'}`}>{nf(it.dis)}</td><td className={c}>{view === 'stage' && it.part ? it.part : [...t.stages.keys()].join(', ')}</td></>}
                  <td className={`${c} font-mono text-fs-12`}>{view === 'model' && it.part ? <div>{it.part}</div> : [...t.models.entries()].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([m, v]) => <div key={m}>{m} <b>{unit === 'min' ? hm(v) : nf(v)}</b></div>)}</td>
                  {kind === 'rework' && <><td className={`${c} text-slate-700`}>{textLines(t.causes)}</td>
                  <td className={`${c} text-slate-700`}>{textLines(t.actions)}</td></>}
                  <td className={c}>{txt(x?.rootCause)}</td>
                  <td className={c}>{txt(x?.action)}</td>
                  <td className={c} style={{ overflowWrap: 'normal', paddingLeft: 4, paddingRight: 4 }}>{t.free && !x ? <span className="inline-block whitespace-nowrap rounded bg-sky-100 px-1 py-0.5 text-fs-11 font-bold text-sky-800" title="Model change of 10 min or less in the day">RCA not needed</span> : <><span className={`inline-block whitespace-nowrap rounded px-1 py-0.5 text-fs-11 font-bold ${state[1]}`}>{state[0]}</span>
                    <button type="button" data-testid="capa-range-open" onClick={() => onOpen(it.date, k, it.line)} className={`mt-1 block whitespace-nowrap rounded-md px-2 py-1 text-fs-12 font-bold ${x ? 'border border-slate-300 bg-white text-slate-700' : 'bg-blue-800 text-white hover:bg-blue-900'}`}>{x ? 'Open' : 'Start RCA'}</button>
                    {x && tools && <button type="button" data-testid="capa-range-pdf" disabled={!!tools.busy} onClick={() => tools.pdf([{ k, t, x }], capaFileName({ key: k, ...x }), k)} title="The CAPA form of this RCA as PDF" className="mt-1 block whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-fs-12 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">{tools.busy === k ? '…' : 'PDF'}</button>}
                    {x && tools && kind === 'rework' && <button type="button" data-testid="capa-range-cm" disabled={!!tools.busy} onClick={() => tools.cm([{ k, t, x }], cmFileName({ key: k, ...x }), `cm${k}`)} title="The Counter measure sheet of this RCA as PDF" className="mt-1 block whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-fs-12 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">{tools.busy === `cm${k}` ? '…' : 'CM'}</button>}</>}</td>
                </tr>);
            }))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * 05-12-2026 (plant: "the entry as the Counter measure sheet"): the RCA of a row filled in the layout of the plant's
 * Counter measure sheet (DIX/WM/PRD/03) — the same boxes as the standard form plus the sheet's own (part name, defect type,
 * hold machine treatment, inspection failure, before / after, after improvement qty, result), so what is written here is
 * what the sheet prints.
 */
/**
 * 17-12-2026 (plant: "availability loss ke liye isko simple kro"): the Idle time RCA — only what a stop needs:
 * 6M, department, why-why, root cause, corrective / preventive action, responsibility and target date (no part, defect
 * type, photos or before / after of the Counter measure sheet).
 */
function SimpleEntry({ i, t, r, k, can, miss, set, setWhy, addWhy, dropWhy, deptList, inp }) {
  const lbl = 'lp-capa-lbl';
  const nW = (r.whys || []).filter((w) => tidy(w)).length;
  return (
    <div className="grid gap-3 p-1" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }} data-testid="capa-simple-entry">
      <div className="lp-capa-col">
        <label className={lbl}>4M / 6M
          <select aria-label={`Row ${i + 1} category`} disabled={!can} value={r.cat || ''} title={RCA_CAT_HINT[r.cat] || ''} onChange={(e) => set(k, 'cat', e.target.value)} className={inp}>
            {RCA_CATS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select></label>
        <label className={lbl}>Responsible department
          <select aria-label={`Row ${i + 1} department`} disabled={!can} value={r.dept || t.dept || ''} onChange={(e) => set(k, 'dept', e.target.value)} className={inp}>
            {[...new Set([r.dept, t.dept, ...deptList].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
          </select></label>
        <label className={lbl}>Responsibility<input aria-label={`Row ${i + 1} responsibility`} disabled={!can} maxLength={60} value={r.owner || ''} onChange={(e) => set(k, 'owner', e.target.value)} placeholder="Name" className={`${inp} ${miss.includes('responsibility') ? 'lp-capa-miss' : ''}`} /></label>
        <label className={lbl}>Target date<DateField aria-label={`Row ${i + 1} target date`} disabled={!can} value={r.targetDate || ''} onChange={(e) => set(k, 'targetDate', e.target.value)} className={inp} /></label>
        <div className={lbl}>Status<span className="text-fs-13 font-extrabold text-slate-800">{r.status || 'pending'}</span></div>
      </div>
      <fieldset className="lp-capa-col" data-testid="capa-whys">
        <legend className={lbl}>Why-why <span className={`font-mono ${nW >= MIN_WHY ? 'text-emerald-700' : 'text-red-700'}`}>{nW}/{MIN_WHY}</span></legend>
        {(r.whys || []).map((w, j) => (
          <div key={j} className="flex items-center gap-1">
            <span className="w-12 shrink-0 text-fs-12 font-extrabold text-[#1F3864]">Why{j + 1}:</span>
            <input aria-label={`Row ${i + 1} why ${j + 1}`} disabled={!can} maxLength={300} value={w} placeholder={j === 0 ? 'Why did it stop?' : whyAsk(r.whys[j - 1]) || `Why? (from Why${j})`}
              onChange={(e) => setWhy(k, j, e.target.value)} className={`${inp} ${j < MIN_WHY && r.dirty && !tidy(w) ? 'lp-capa-miss' : ''}`} />
          </div>))}
        <div className="flex items-center gap-3">
          {can && <button type="button" disabled={(r.whys || []).length >= MAX_WHY} onClick={() => addWhy(k)} className="text-fs-13 font-bold text-blue-800 hover:underline disabled:opacity-40">+ Why</button>}
          {can && (r.whys || []).length > MIN_WHY && <button type="button" onClick={() => dropWhy(k)} className="text-fs-13 font-bold text-slate-500 hover:underline">− last</button>}
        </div>
      </fieldset>
      <div className="lp-capa-col">
        <label className={lbl}>Root cause<textarea aria-label={`Row ${i + 1} rootCause`} disabled={!can} rows={2} maxLength={1000} value={r.rootCause || ''} onChange={(e) => set(k, 'rootCause', e.target.value)} placeholder="The last why if left empty" className={inp} /></label>
        <label className={lbl}>Corrective action<textarea aria-label={`Row ${i + 1} action`} disabled={!can} rows={2} maxLength={1000} value={r.action || ''} onChange={(e) => set(k, 'action', e.target.value)} className={`${inp} ${miss.includes('corrective action') ? 'lp-capa-miss' : ''}`} /></label>
        <label className={lbl}>Preventive action<textarea aria-label={`Row ${i + 1} preventive`} disabled={!can} rows={2} maxLength={1000} value={r.preventive || ''} onChange={(e) => set(k, 'preventive', e.target.value)} placeholder="So it does not come again" className={inp} /></label>
      </div>
    </div>
  );
}

function CmEntry({ i, t, r, k, can, miss, set, setCm, setWhy, addWhy, dropWhy, deptList, inp, kind }) {
  const c = r.capa0 || {};
  const lbl = 'lp-capa-lbl';
  const head = 'lp-cm-head';
  const nW = (r.whys || []).filter((w) => tidy(w)).length;
  const autoType = cmTypeOf(r.dept || t.dept, r.cat);
  return (
    <div className="lp-cm" data-testid="capa-cm-entry">
      <div className="lp-cm-issue">
        <label className={lbl}><span className="lp-cm-title">☐ Issue description</span>
          <textarea aria-label={`Row ${i + 1} issue description`} disabled={!can} rows={2} maxLength={1000} value={c.problem || ''} onChange={(e) => setCm(k, 'problem', e.target.value)}
            placeholder={`${t.reason} — ${nf(t.value)} ${kind === 'rework' ? 'qty' : 'min'}${[...t.models.keys()][0] ? ` on ${[...t.models.keys()][0]}` : ''} (written like this when left empty)`} className={inp} /></label>
      </div>
      <div className="lp-cm-type">
        <fieldset className="lp-capa-col" data-testid="capa-cm-type">
          <legend className={lbl}>Defect type</legend>
          <div className="flex flex-wrap gap-1">
            {CM_TYPES.map((ty) => { const on = (c.cmType || autoType) === ty; return (
              <button key={ty} type="button" disabled={!can} aria-pressed={on} onClick={() => setCm(k, 'cmType', c.cmType === ty ? '' : ty)}
                className={`h-8 rounded-full border px-3 text-fs-13 font-bold ${on ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`} title={!c.cmType && on ? 'Chosen from the department / 6M — click another to change' : ''}>{on ? '● ' : ''}{ty}</button>); })}
          </div>
        </fieldset>
        <fieldset className="lp-capa-col">
          <legend className={lbl}>Verification result</legend>
          <div className="flex gap-1">
            {[['OK', 'border-emerald-600 bg-emerald-600'], ['NG', 'border-red-600 bg-red-600']].map(([v, cl]) => (
              <button key={v} type="button" disabled={!can} aria-pressed={c.cmResult === v} data-testid={`capa-cm-${v}`} onClick={() => setCm(k, 'cmResult', c.cmResult === v ? '' : v)}
                className={`h-8 rounded-md border px-3 text-fs-13 font-extrabold ${c.cmResult === v ? `${cl} text-white` : 'border-slate-300 bg-white text-slate-700'}`}>{v}</button>))}
          </div>
        </fieldset>
      </div>
      <div className={`${head} lp-cm-c1`}>Part Name</div>
      <div className={`${head} lp-cm-c2`}>(Problem &amp; Reason)</div>
      <div className={`${head} lp-cm-c3`}>(Counter Measure)</div>
      <div className={`${head} lp-cm-c4`}>Target · Status</div>
      <div className="lp-cm-cell lp-cm-c1">
        <label className={lbl}>Part name<input aria-label={`Row ${i + 1} part name`} disabled={!can} maxLength={80} value={c.cmPart || ''} onChange={(e) => setCm(k, 'cmPart', e.target.value)} className={inp} /></label>
      </div>
      <div className="lp-cm-cell lp-cm-c2">
        <Evidence testid="capa-ev-before" title="☐ Problem picture (before)" empty="No photo yet — add the photo of the defect" max={5} canEdit={can}
          list={(r.evidence || []).filter((e) => (e.tag || 'before') === 'before')}
          onChange={(l) => set(k, 'evidence', [...(r.evidence || []).filter((e) => (e.tag || 'before') !== 'before'), ...l.map((e) => ({ ...e, tag: 'before' }))])} />
        <div className="lp-cm-title mt-1">☐ Root cause</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
          <label className={lbl}>4M / 6M
            <select aria-label={`Row ${i + 1} category`} disabled={!can} value={r.cat || ''} title={RCA_CAT_HINT[r.cat] || ''} onChange={(e) => set(k, 'cat', e.target.value)} className={inp}>
              {RCA_CATS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select></label>
          <label className={lbl}>Responsible department
            <select aria-label={`Row ${i + 1} department`} disabled={!can} value={r.dept || t.dept || ''} onChange={(e) => set(k, 'dept', e.target.value)} className={inp}>
              {[...new Set([r.dept, t.dept, ...deptList].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
            </select></label>
        </div>
        <fieldset className="lp-capa-col" data-testid="capa-whys">
          <legend className={lbl}>Why-why <span className={`font-mono ${nW >= MIN_WHY ? 'text-emerald-700' : 'text-red-700'}`}>{nW}/{MIN_WHY}</span></legend>
          {(r.whys || []).map((w, j) => (
            <div key={j} className="flex items-center gap-1">
              <span className="w-12 shrink-0 text-fs-12 font-extrabold text-[#1F3864]">Why{j + 1}:</span>
              <input aria-label={`Row ${i + 1} why ${j + 1}`} disabled={!can} maxLength={300} value={w} placeholder={j === 0 ? 'Why did it happen?' : whyAsk(r.whys[j - 1]) || `Why? (from Why${j})`}
                onChange={(e) => setWhy(k, j, e.target.value)} className={`${inp} ${j < MIN_WHY && r.dirty && !tidy(w) ? 'lp-capa-miss' : ''}`} />
            </div>))}
          <div className="flex items-center gap-3">
            {can && <button type="button" disabled={(r.whys || []).length >= MAX_WHY} onClick={() => addWhy(k)} className="text-fs-13 font-bold text-blue-800 hover:underline disabled:opacity-40">+ Why</button>}
            {can && (r.whys || []).length > MIN_WHY && <button type="button" onClick={() => dropWhy(k)} className="text-fs-13 font-bold text-slate-500 hover:underline">− last</button>}
          </div>
        </fieldset>
        <label className={lbl}>Root cause (from the why-why)<textarea aria-label={`Row ${i + 1} rootCause`} disabled={!can} rows={2} maxLength={1000} value={r.rootCause || ''} onChange={(e) => set(k, 'rootCause', e.target.value)} placeholder="The last why if left empty" className={inp} /></label>
        <label className={lbl}><span style={{ color: '#0000CC' }}>Inspection failure</span><input aria-label={`Row ${i + 1} inspection failure`} disabled={!can} maxLength={300} value={c.cmInspect || ''} onChange={(e) => setCm(k, 'cmInspect', e.target.value)} placeholder="Why the inspection did not catch it" className={inp} /></label>
      </div>
      <div className="lp-cm-cell lp-cm-c3">
        <label className={lbl}><span className="lp-cm-title">☐ Temp countermeasure</span><textarea aria-label={`Row ${i + 1} containment`} disabled={!can} rows={2} maxLength={1000} value={r.containment || ''} onChange={(e) => set(k, 'containment', e.target.value)} placeholder="What was done at once (rework, segregation, adjustment …)" className={inp} /></label>
        <label className={lbl}><span className="lp-cm-title">☐ Hold machine treatment</span><textarea aria-label={`Row ${i + 1} hold machine treatment`} disabled={!can} rows={2} maxLength={500} value={c.cmHold || ''} onChange={(e) => setCm(k, 'cmHold', e.target.value)} placeholder="Machine / fixture / stock put on hold" className={inp} /></label>
        <label className={lbl}><span className="lp-cm-title">☐ Radical countermeasure</span><textarea aria-label={`Row ${i + 1} action`} disabled={!can} rows={2} maxLength={1000} value={r.action || ''} onChange={(e) => set(k, 'action', e.target.value)} placeholder="What removes this root cause" className={`${inp} ${miss.includes('corrective action') ? 'lp-capa-miss' : ''}`} /></label>
        <label className={lbl}>Preventive action<textarea aria-label={`Row ${i + 1} preventive`} disabled={!can} rows={1} maxLength={1000} value={r.preventive || ''} onChange={(e) => set(k, 'preventive', e.target.value)} placeholder="So it does not come again" className={inp} /></label>
        <div className="lp-cm-title">☐ Before &amp; after improvement</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <label className={lbl}>Before improvement<textarea aria-label={`Row ${i + 1} before improvement`} disabled={!can} rows={2} maxLength={500} value={c.cmBefore || ''} onChange={(e) => setCm(k, 'cmBefore', e.target.value)} className={inp} /></label>
          <label className={lbl}>After improvement<textarea aria-label={`Row ${i + 1} after improvement`} disabled={!can} rows={2} maxLength={500} value={c.cmAfter || ''} onChange={(e) => setCm(k, 'cmAfter', e.target.value)} className={inp} /></label>
        </div>
        <Evidence testid="capa-ev-after" title="After improvement photo" empty="No photo yet — add the photo after the action" max={5} canEdit={can}
          list={(r.evidence || []).filter((e) => (e.tag || 'before') === 'after')}
          onChange={(l) => set(k, 'evidence', [...(r.evidence || []).filter((e) => (e.tag || 'before') !== 'after'), ...l.map((e) => ({ ...e, tag: 'after' }))])} />
      </div>
      <div className="lp-cm-cell lp-cm-c4">
        <label className={lbl}>Target date<DateField aria-label={`Row ${i + 1} target date`} disabled={!can} value={r.targetDate || ''} onChange={(e) => set(k, 'targetDate', e.target.value)} className={inp} /></label>
        <label className={lbl}>Responsibility<input aria-label={`Row ${i + 1} responsibility`} disabled={!can} maxLength={60} value={r.owner || ''} onChange={(e) => set(k, 'owner', e.target.value)} placeholder="Name" className={`${inp} ${miss.includes('responsibility') ? 'lp-capa-miss' : ''}`} /></label>
        <div className={lbl}>Status<span className="text-fs-13 font-extrabold text-slate-800">{r.status || 'pending'}</span></div>
        <label className={lbl}>After improvement qty<input aria-label={`Row ${i + 1} after improvement qty`} disabled={!can} maxLength={20} value={c.cmAfterQty || ''} onChange={(e) => setCm(k, 'cmAfterQty', e.target.value)} className={inp} /></label>
      </div>
    </div>
  );
}

// 17-12-2026 (plant: "Daily CAPA mein ek tab de do dashboard ka, proper charts, Daily CAPA wale page pe hi upar"): Sheet · Dashboard
const CapaDashboardPage = lazy(() => import('./CapaDashboardPage'));
export default function DailyCapaPage(props) {
  // 17-12-2026 (plant: "dashboard by default khule, dashboard aage ho, under development bhi likh do"): Dashboard first and open
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('lp:capa-open') ? 'sheet' : 'dash'; } catch { return 'dash'; } });   // a point sent here to be filled opens the sheet
  const [seen, setSeen] = useState(true);   // the dashboard is made when first opened, then kept (as the sheet: unsaved rows stay)
  const pick = (t) => { setTab(t); if (t === 'dash') setSeen(true); };
  const [sheetKey, setSheetKey] = useState(0);
  // a point opened on the Dashboard tab: the sheet of its day and line (the sheet reads it when it starts again)
  const openSheet = (p) => { try { sessionStorage.setItem('lp:capa-open', JSON.stringify({ date: p.date, line: String(p.line) })); } catch { /* private mode */ } setSheetKey((k) => k + 1); setTab('sheet'); };
  // 17-12-2026 (plant: "yeh top do line mein hi aa jaye"): the two tabs sit in the filter bar of the view
  const tabs = (
      <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white" role="tablist" aria-label="Daily CAPA view">
        {[['dash', 'Dashboard'], ['sheet', 'Daily CAPA']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`capa-tab-${k}`} onClick={() => pick(k)} className={`h-9 px-4 text-fs-14 font-bold ${tab === k ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`}>{l}</button>)}
      </div>
  );
  // 17-12-2026 (plant: "under development upar neele wale mein likho"): the tag sits beside the page title while the Dashboard is open
  useEffect(() => { setDevTag(tab === 'dash'); return () => setDevTag(false); }, [tab]);
  const tabsDev = tabs;
  return (
    <div className="flex flex-col gap-2">
      {/* one view at a time: each has its own filter bar in the page header */}
      {tab === 'sheet' && <DailyCapaSheet key={sheetKey} {...props} tabs={tabsDev} />}
      {seen && tab === 'dash' && <div><React.Suspense fallback={<div className={`${card} text-fs-14 font-semibold text-slate-500`}>Loading …</div>}><CapaDashboardPage fixedKind={props.kind || 'rework'} onOpenSheet={openSheet} tabs={tabsDev} /></React.Suspense></div>}
    </div>
  );
}

function DailyCapaSheet({ kind = 'rework', isAdmin = true, myDept = '', tabs = null }) {
  const IDS = useOleLines();
  const today = serverToday();
  // 27-11-2026: opened from the CAPA tracker → that day and line
  const hand = useMemo(() => { try { const v = JSON.parse(sessionStorage.getItem('lp:capa-open') || 'null'); sessionStorage.removeItem('lp:capa-open'); return v; } catch { return null; } }, []);
  // 02-12-2026: the same filter as every other page — the day / range and the line picked there open here too, and back
  const sR = sharedGet('range'); const sOk = sR && /^\d{4}-\d\d-\d\d$/.test(sR.start || '') && /^\d{4}-\d\d-\d\d$/.test(sR.end || '') && sR.start <= sR.end && sR.start <= today;
  const sDay = !hand?.date && sOk && sR.start === sR.end ? sR.start : null, sRange = !hand?.date && sOk && sR.start !== sR.end;
  const [date, setDate] = useState(hand?.date || sDay || today);
  // 01-12-2026: Day (one day's sheet) or Range (the days From … To, each with its own Top 5)
  const [mode, setMode] = useState(sRange ? 'range' : 'day');
  const [from, setFrom] = useState(() => (sRange ? (addDaysYmd(sR.end > today ? today : sR.end, -(MAX_RANGE - 1)) > sR.start ? addDaysYmd(sR.end > today ? today : sR.end, -(MAX_RANGE - 1)) : sR.start) : addDaysYmd(today, -6)));
  const [to, setTo] = useState(sRange ? (sR.end > today ? today : sR.end) : today);
  const putRange = (a, b) => { let x = a > today ? today : a, y = b > today ? today : b; if (x > y) [x, y] = [y, x]; if (addDaysYmd(y, -(MAX_RANGE - 1)) > x) x = addDaysYmd(y, -(MAX_RANGE - 1)); setFrom(x); setTo(y); };
  const wantOpen = useRef(null);   // a row chosen in the Range view: its RCA form opens when that day is on the sheet
  const backTo = useRef(null);     // 17-12-2026: the list it was opened from (back to it when the form closes)
  // 17-12-2026: All lines too (as Plant Efficiency) — the days' rows of every line, a row opens its line's sheet
  // 17-12-2026 (plant: "by default Line 1 & 2 khule, par top 5"): opens on all lines (a row opened from elsewhere: its line)
  const [line, setLine] = useState(hand?.line && IDS.includes(String(hand.line)) ? String(hand.line) : IDS.length > 1 ? 'all' : IDS[0] || '1');
  const many = mode === 'range' || line === 'all';   // the list of days / lines, not one line's sheet
  const shareOn = useRef(false);   // not on the first render: opening this page does not change the other pages' filter
  useEffect(() => { if (!shareOn.current) return; if (mode === 'day') sharedSet('range', { start: date, end: date }); else sharedSet('range', { start: from, end: to }); }, [mode, date, from, to]);
  useEffect(() => { if (shareOn.current) sharedSet('line', line); }, [line]);
  useEffect(() => { shareOn.current = true; }, []);
  useEffect(() => { if (!IDS.includes(line) && !(line === 'all' && IDS.length > 1)) setLine(IDS[0]); }, [IDS.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(IDS);
  const D = useOleData({ start: date, end: date, ids: IDS });
  const day = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: date, end: date, today, nowMin: D.endMin, ids: IDS }).days?.[0] : null),
    [D.al, settings, D.ent.entries, date, today, D.endMin, IDS]);
  const rows = day?.byLine?.[line]?.rows || [];
  // 10-12-2026 (plant: "by default top 5 hi aaye"): the Top 5 by default; All on a click (opened from the CAPA tracker: all, so its row is there)
  const [all0, setAll] = useState(!!hand?.date);
  const all = kind === 'rework' ? false : all0;   // 17-12-2026 (plant: "quality wale Daily CAPA mein All hata do, bas Top 5")
  // 10-12-2026 (plant: "department wise filter de do"): one department's defects / reasons only ('' = every department)
  const [dept, setDept] = useState('');
  // 05-12-2026: how the range is grouped (Day by day · Department · Category · Stage · Model) — kept for the session
  const [view, setView0] = useState(() => { try { const v = sessionStorage.getItem('lp:capa-view'); return CAPA_VIEWS.some(([k]) => k === v) ? v : 'day'; } catch { return 'day'; } });
  const setView = (v) => { setView0(v); try { sessionStorage.setItem('lp:capa-view', v); } catch { /* storage off */ } };
  const deptOfT = (t) => deptName(D.ent.rca?.[`${date}|${line}|${t.kind}|${t.reason}`]?.dept || t.dept) || 'No department';
  const dayDepts = useMemo(() => { const m = new Map(); for (const t of topOf(rows, kind, 0)) { const d = deptOfT(t); m.set(d, (m.get(d) || 0) + t.value); } return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [rows, kind, D.ent.rca, date, line]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = useMemo(() => { const every = topOf(rows, kind, 0).filter((t) => !dept || sameDeptAs(deptOfT(t), dept)); return all ? every : every.slice(0, TOP); }, [rows, kind, all, dept, D.ent.rca, date, line]); // eslint-disable-line react-hooks/exhaustive-deps
  const Q = useMemo(() => (kind === 'rework' ? qualityOf(rows, D.ent.reasons.station || []) : null), [rows, kind, D.ent.reasons]);
  const made = rows.reduce((a, r) => a + (Number(r.qty) || 0), 0);
  const lowRty = Q?.rty != null && Q.rty < RTY_MIN;
  const rcaKey = (t) => `${date}|${line}|${t.kind}|${t.reason}`;
  // 27-11-2026: the RCAs of the 60 days before — a reason seen before starts its row with what was written last time
  const [hist, setHist] = useState({});
  useEffect(() => {
    let live = true;
    api.oleEntries(addDaysYmd(date, -60), addDaysYmd(date, -1)).then((e) => { if (live) setHist(e?.rca || {}); }).catch(() => {});
    return () => { live = false; };
  }, [date]);
  const lastOf = useMemo(() => {
    const by = new Map(), byDept = new Map();
    const list = Object.values(hist || {}).filter((x) => x && tidy(x.rootCause)).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (String(a.line) === line ? 1 : -1));
    for (const x of list) {   // later wins: newest date, this line first
      by.set(`${x.kind}|${tidy(x.reason).toLowerCase()}`, x); by.set(`*|${tidy(x.reason).toLowerCase()}`, x);
      if (tidy(x.owner) && x.dept) byDept.set(deptName(x.dept).toLowerCase(), tidy(x.owner));
    }
    return { reason: (t) => by.get(`${t.kind}|${t.reason.toLowerCase()}`) || by.get(`*|${t.reason.toLowerCase()}`) || null, owner: (dept) => byDept.get(deptName(dept).toLowerCase()) || '' };
  }, [hist, line]);

  // the form: one entry per top row, from the saved RCA, else from the grid's cause / action and the guesses
  const [f, setF] = useState({});
  useEffect(() => {
    const o = {};
    for (const t of top) {
      const x = D.ent.rca?.[rcaKey(t)] || null;
      if (x) { o[rcaKey(t)] = { cat: x.cat || guessRcaCat(t.reason, t.dept), rootCause: x.rootCause || '', whys: whys0(x.whys), action: x.action || '', preventive: x.preventive || '', owner: x.owner || '', targetDate: x.targetDate || '', status: rcaStatus(x), saved: true, dirty: false, from: !tidy(x.capa?.correction) && tidy(t.action) ? { containment: 'Done at once — from the loss entry' } : {}, evidence: Array.isArray(x.evidence) ? x.evidence : [], dept: deptName(x.dept || t.dept), containment: tidy(x.capa?.correction) || tidy(t.action) || '', capa0: x.capa || null }; continue; }
      // 27-11-2026: not saved yet → everything that is known fills itself: the grid's cause / action / owner, else the
      // last RCA of the same reason, the owner of the department last time, and a target date a week after the day
      const L = lastOf.reason(t), from = {};
      const pick = (field, grid, last) => { if (tidy(grid)) { from[field] = 'From the loss entry'; return tidy(grid); } if (tidy(last)) { from[field] = `Last time (${dmy(L.date)}, Line ${L.line})`; return tidy(last); } return ''; };
      // 30-11-2026: what the line wrote at the entry (cause seen, action taken at once) is NOT the root cause — it is shown above the
      // form as it was written; the root cause comes out of the why-why, then its corrective and preventive action
      const rootCause = pick('rootCause', '', L?.rootCause), action = pick('action', '', L?.action), preventive = pick('preventive', '', L?.preventive);
      // 17-12-2026 (plant: "owner jo fill kiye hain uske according aaye, jo by default set kiya wese mat uthao"): no owner
      // filled in from the reason list or an earlier RCA — the person writing the RCA types it
      const owner = '';
      const cat = t.cat && RCA_CATS.includes(t.cat) ? t.cat : L?.cat && RCA_CATS.includes(L.cat) ? (from.cat = 'Last time', L.cat) : guessRcaCat(t.reason, t.dept);
      const targetDate = addDaysYmd(date, 7); from.targetDate = 'A week after the day';
      // 01-12-2026 (plant): the containment action = what the line did at once ("Done at once" of the loss / quality entry)
      const containment = tidy(t.action); if (containment) from.containment = 'Done at once — from the loss entry';
      const whys = whys0(L?.whys); if (L?.whys?.some((w) => tidy(w))) from.whys = `Last time (${dmy(L.date)}, Line ${L.line})`;
      o[rcaKey(t)] = { cat, rootCause, whys, action, preventive, owner, targetDate, status: 'pending', saved: false, dirty: false, evidence: [], dept: t.dept, containment, capa0: null, auto: Object.keys(from).some((x) => x !== 'targetDate'), from };   // 27-11-2026: filled-in suggestions are saved only after someone completes the row
    }
    // a row someone is typing in is kept when the day is read again (every 20 s for today)
    setF((prev) => { for (const k of Object.keys(o)) if (prev[k]?.dirty && !o[k].saved) o[k] = prev[k]; return o; });
  }, [top.map((t) => rcaKey(t)).join(), D.ent.rca, lastOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, field, v) => setF((o) => ({ ...o, [k]: { ...o[k], [field]: v, dirty: true, auto: false, from: { ...(o[k]?.from || {}), [field]: undefined } } }));
  // 05-12-2026: the sheet's own boxes live in the RCA's CAPA part (capa0 → saved as capa)
  const setCm = (k, field, v) => setF((o) => ({ ...o, [k]: { ...o[k], capa0: { ...(o[k]?.capa0 || {}), [field]: v }, dirty: true, auto: false } }));
  const setWhy = (k, j, v) => setF((o) => ({ ...o, [k]: { ...o[k], whys: o[k].whys.map((w, z) => (z === j ? v : w)), dirty: true, auto: false, from: { ...(o[k].from || {}), whys: undefined } } }));
  const addWhy = (k) => setF((o) => ({ ...o, [k]: { ...o[k], whys: [...o[k].whys, ''] } }));
  const dropWhy = (k) => setF((o) => ({ ...o, [k]: { ...o[k], whys: o[k].whys.slice(0, -1) } }));
  // the RCA form's layout: the plant's Counter measure sheet (standard) or the earlier form — kept on this PC
  const [layout, setLayout0] = useState(() => { try { return localStorage.getItem('lp:capa-layout') === 'std' ? 'std' : 'cm'; } catch { return 'cm'; } });
  const setLayout = (v) => { setLayout0(v); try { localStorage.setItem('lp:capa-layout', v); } catch { /* storage off */ } };
  const [openK, setOpenK] = useState(() => new Set());   // 30-11-2026: the rows whose RCA form is open (the table above stays as the summary)
  useEffect(() => { setOpenK(new Set()); }, [date, line, kind]);
  useEffect(() => { const k = wantOpen.current; if (k && mode === 'day' && f[k]) { wantOpen.current = null; setOpenK(new Set([k])); } }, [f, mode]);
  // 17-12-2026 (plant: "jab hum open karte hain to yeh switch hokar aisa ho jata hai"): a row opened from the list (Month /
  // Range / all lines) goes back to that list when its RCA form is closed — same lines, same period
  const closeForm = () => {
    setOpenK(new Set());
    const b = backTo.current; backTo.current = null;
    if (!b) return;
    setLine(b.line); setAll(b.all);
    if (b.mode === 'range') { setFrom(b.from); setTo(b.to); setMode('range'); } else setMode(b.mode);
  };
  const toggleOpen = (k) => setOpenK((o) => (o.has(k) ? new Set() : new Set([k])));   // one form at a time, in a pop-up over the table
  // 30-11-2026: the CAPA form as PDF (the register's form) — one saved RCA, or all saved ones of the day
  const { ui: uiSet } = useUiSettings();
  const [pdfBusy, setPdfBusy] = useState('');
  const pdfOf = async (list, name, key) => {
    setPdfBusy(key); setMsg(null);
    try { downloadBlob(await capaPdf(list, capaHead(uiSet?.capa), api.fileUrl), name); }
    catch (e) { setMsg({ bad: true, text: `PDF could not be made: ${e.message}` }); } finally { setPdfBusy(''); }
  };
  // 05-12-2026: the plant's Counter measure sheet — model, customer, quantity and stage from the day's entries
  const coOf = useMemo(() => {
    const l = (D.al?.lines || []).find((x) => String(x.line) === String(line));
    const m = new Map(); for (const x of l?.models || []) m.set(x.model, l?.mmCo?.[String(x.mmId)] || x.company || '');
    return m;
  }, [D.al, line]);
  const cmExtraOf = (t) => { const md = [...(t?.models || new Map()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; return { model: md, customer: coOf.get(md) || '', qty: t?.value, unit: kind === 'rework' ? 'qty' : 'min', stage: [...(t?.stages || new Map()).keys()].join(', ') }; };
  const cmOf = async (items, name, key) => {
    setPdfBusy(key); setMsg(null);
    try { downloadBlob(await cmPdf(items, capaHead(uiSet?.capa), api.fileUrl), name); }
    catch (e) { setMsg({ bad: true, text: `PDF could not be made: ${e.message}` }); } finally { setPdfBusy(''); }
  };
  // 01-12-2026: the CAPA form's containment action — saved with the RCA, else what the line did at once (the entry)
  const withContain = withContainment;
  const [rangeSaved, setRangeSaved] = useState([]);
  const pdfIt = (its, name, key) => pdfOf(its.map(({ k, t, x }) => ({ key: k, ...withContain(x, t) })), name, key);
  const cmIt = (its, name, key) => cmOf(its.map(({ k, t, x }) => ({ rec: { key: k, ...withContain(x, t) }, extra: cmExtraOf(t) })), name, key);
  const savedRecs = top.map((t) => { const k = rcaKey(t), x = D.ent.rca?.[k]; return x ? { key: k, ...withContain(x, t) } : null; }).filter(Boolean);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // 01-12-2026: the departments to choose from — those of the reason masters, then the usual ones
  const deptList = useMemo(() => {
    const out = new Set();
    for (const list of Object.values(D.ent.reasons || {})) for (const x of Array.isArray(list) ? list : []) if (tidy(x?.dept)) out.add(deptName(x.dept));
    for (const d of ['Prod', 'Quality', 'Maint', 'Kitting Store', 'Moulding Store', 'Moulding QA', 'Supplier', 'PPC', 'Engineering', 'IT', 'HR / Admin']) out.add(d);
    return [...out].sort((a, b) => a.localeCompare(b));
  }, [D.ent.reasons]);
  const sameDept = (a, b) => deptName(a).toLowerCase() === deptName(b).toLowerCase();
  // 01-12-2026 (plant): the Quality CAPA (rework / rejection) is open to every login, of any department; idle time stays with its department
  const canWrite = () => true;   // 17-12-2026 (plant: "loss wala RCA sb bhar saken"): every login writes the Daily CAPA (Rework and Idle time)
  const dirty = top.filter((t) => f[rcaKey(t)]?.dirty && canWrite(t));
  // 27-11-2026: a row is saved only when it is complete — 6M, 3 whys, root cause (or the last why), corrective action,
  // responsibility and target date. The sheet never closes a CAPA: the action is marked done later (CAPA loop).
  const missingOf = (r) => { const m = []; const ws = (r.whys || []).filter((w) => tidy(w)).length; if (!r.cat) m.push('6M'); if (ws < MIN_WHY) m.push(`${MIN_WHY - ws} why`); if (!tidy(r.action)) m.push('corrective action'); if (!tidy(r.owner)) m.push('responsibility'); if (!r.targetDate) m.push('target date'); return m; };
  const save = async () => {
    setMsg(null);
    const items = [], skipped = [];
    for (const t of dirty) {
      const r = f[rcaKey(t)]; if (!r || !canWrite(t)) continue;
      const ws = (r.whys || []).map((w) => tidy(w));
      const rc = tidy(r.rootCause) || [...ws].reverse().find(Boolean) || '';   // the last why is the root cause when the box is empty
      const miss = missingOf(r);
      if (miss.length || !rc) { skipped.push(`${t.reason} (${miss.join(', ') || 'root cause'})`); continue; }
      while (ws.length && !ws[ws.length - 1]) ws.pop();
      items.push({ date, line: Number(line), kind: t.kind, reason: t.reason, cat: r.cat, rootCause: rc, whys: ws, action: tidy(r.action), preventive: tidy(r.preventive),
        // 17-12-2026 (plant: "bas abhi jab yeh bhar jaye tabhi close maan liya jaye"): an Idle time RCA with every box filled
        // (6M, department, responsibility, target date, 3 whys, root cause, corrective and preventive action) is closed when saved
        owner: tidy(r.owner), targetDate: r.targetDate, status: 'closed',   // 17-12-2026 (plant: "saved hata kar close kar do"): a complete RCA saved on the sheet is closed (Rework too)
        evidence: (r.evidence || []).map((e) => ({ id: e.id, tag: e.tag })), dept: tidy(r.dept) || undefined,
        ...(tidy(r.containment) || r.capa0 ? { capa: { ...(r.capa0 || {}), correction: tidy(r.containment) } } : {}) });   // 01-12-2026: the before / after photos
    }
    if (!items.length) { setMsg({ bad: true, text: skipped.length ? `Not saved — fill the row first: ${skipped.join(' · ')}` : 'Nothing changed.' }); return; }
    setBusy(true);
    try {
      await api.saveRca(items);
      setMsg({ bad: false, text: `${items.length} saved as RCA${skipped.length ? ` · not complete, not saved: ${skipped.join(' · ')}` : ''}` });
      D.reloadEnt?.();
    } catch (e) { setMsg({ bad: true, text: e?.message || 'Could not save.' }); }
    setBusy(false);
  };

  const bodyRef = useRef(null);
  const title = kind === 'rework' ? 'Daily CAPA sheet — Rework / Rejection' : `Daily CAPA sheet — ${minLbl(kind)}`;
  const th = 'border border-slate-300 bg-[#DCE6F2] px-1.5 py-1.5 text-left text-fs-12 font-bold text-[#1F3864] whitespace-nowrap';
  const td = 'border border-slate-200 px-1 py-1 align-top';
  const inp = 'w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-fs-13 focus:border-blue-500 focus:outline-none disabled:bg-slate-50';
  const unit = kind === 'rework' ? 'qty' : 'min';
  const total = top.reduce((a, t) => a + t.value, 0);
  const everyRow = useMemo(() => topOf(rows, kind, 0), [rows, kind]);
  const disAll = everyRow.reduce((a, t) => a + t.dis, 0), allQty = everyRow.reduce((a, t) => a + t.value, 0);

  return (
    <div className="flex flex-col gap-3" data-testid={`daily-capa-${kind}`}>
      <HeaderBar label="Daily CAPA filters">
        {tabs}
        <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Line">
          {IDS.length > 1 && <button type="button" aria-pressed={line === 'all'} data-testid="capa-line-all" onClick={() => setLine('all')} className={`h-9 px-3 text-fs-13 font-bold ${line === 'all' ? 'bg-blue-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{groupNameOf(IDS)}</button>}
          {IDS.map((l) => <button key={l} type="button" aria-pressed={line === l} onClick={() => setLine(l)} className={`h-9 px-3 text-fs-13 font-bold ${line === l ? 'bg-blue-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>Line {l}</button>)}
        </div>
        {/* 17-12-2026 (plant: "jo filter plant efficiency pr lga rhy in pr bhi lge"): Yesterday · Day · Week · Month · Range */}
        <PeriodBar header today={today} range={mode === 'day' ? { start: date, end: date } : { start: from, end: to }} text={mode === 'day' ? dmy(date) : `${dmy(from)} – ${dmy(to)}`}
          setRange={(r) => { if (r.start === r.end) { setDate(r.start); setMode('day'); } else { putRange(r.start, r.end); if (mode !== 'range') setAll(false); setMode('range'); } }} />
        {kind !== 'rework' && <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Rows">
          {[[true, 'All'], [false, `Top ${TOP}`]].map(([v, t]) => <button key={t} type="button" aria-pressed={all === v} data-testid={`capa-${v ? 'all' : 'top'}`} onClick={() => setAll(v)} className={`h-9 px-3 text-fs-13 font-bold ${all === v ? 'bg-blue-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{t}</button>)}
        </div>}
        <select aria-label="Department" data-testid="capa-dept-filter" value={dept} onChange={(e) => setDept(e.target.value)} className={`${fieldCls} h-9 font-bold ${dept ? 'border-blue-800 text-blue-900' : ''}`} style={{ maxWidth: 220 }}>
          <option value="">All departments</option>
          {!many
            ? [...dayDepts, ...(dept && !dayDepts.some(([d]) => sameDeptAs(d, dept)) ? [[dept, 0]] : [])].map(([d, v]) => <option key={d} value={d}>{d}{v ? ` · ${unit === 'min' ? hm(v) : nf(v)}` : ''}</option>)
            : [...new Set([...deptList, ...(dept ? [dept] : [])])].map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        {many && (
          <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Group the rows by">
            {CAPA_VIEWS.filter(([v]) => kind === 'rework' || v !== 'stage').map(([v, t]) => <button key={v} type="button" aria-pressed={view === v} data-testid={`capa-view-${v}`} onClick={() => setView(v)} className={`h-9 px-3 text-fs-13 font-bold ${view === v ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{t}</button>)}
          </div>
        )}
        {/* 01-12-2026 (plant): the page is still being built — said on the page (the note about the RCA / register is gone) */}
        <div className="flex gap-2 no-print">
          <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-100"><Printer size={15} />Print</button>
          <button type="button" data-testid="capa-pdf-all" disabled={(many ? !rangeSaved.length : !savedRecs.length) || !!pdfBusy} onClick={() => (many ? pdfIt(rangeSaved.slice(0, 40), `CAPA_${mode === 'range' ? `${from}_${to}` : date}_${line === 'all' ? 'all_lines' : `Line${line}`}.pdf`, 'all') : pdfOf(savedRecs.slice(0, 40), `CAPA_${date}_Line${line}.pdf`, 'all'))} title={savedRecs.length ? `The CAPA form of the ${savedRecs.length} saved RCA of this day as one PDF` : 'No RCA saved yet for this day'} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"><FileSpreadsheet size={15} />{pdfBusy === 'all' ? 'Making…' : 'PDF'}</button>
          {kind === 'rework' && <button type="button" data-testid="capa-cm-all" disabled={(many ? !rangeSaved.length : !savedRecs.length) || !!pdfBusy} onClick={() => many ? cmIt(rangeSaved.slice(0, 40), `CounterMeasure_${mode === 'range' ? `${from}_${to}` : date}_${line === 'all' ? 'all_lines' : `Line${line}`}.pdf`, 'cmall') : cmOf(top.map((t) => { const k = rcaKey(t), x = D.ent.rca?.[k]; return x ? { rec: { key: k, ...withContain(x, t) }, extra: cmExtraOf(t) } : null; }).filter(Boolean).slice(0, 40), `CounterMeasure_${date}_Line${line}.pdf`, 'cmall')} title={savedRecs.length ? `The Counter measure sheet of the ${savedRecs.length} saved RCA of this day as one PDF` : 'No RCA saved yet for this day'} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"><FileSpreadsheet size={15} />{pdfBusy === 'cmall' ? 'Making…' : 'Counter measure'}</button>}
          <button type="button" onClick={() => exportPanel(bodyRef.current, title, `${line === 'all' ? groupNameOf(IDS) : `Line ${line}`} · ${mode === 'range' ? `${dmy(from)} – ${dmy(to)}` : dmy(date)}`)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-100"><FileSpreadsheet size={15} />Excel</button>
        </div>
      </HeaderBar>

      <div ref={bodyRef} className="flex flex-col gap-3">
        {many && <RangeView kind={kind} line={line} IDS={IDS} settings={settings} today={today} from={mode === 'range' ? from : date} to={mode === 'range' ? to : date} top5={!all} dept={dept} view={kind !== 'rework' && view === 'stage' ? 'day' : view} tools={{ pdf: pdfIt, cm: cmIt, busy: pdfBusy, onSaved: setRangeSaved }}
          onOpen={(d, k, ln) => { backTo.current = { mode, from, to, line, all }; wantOpen.current = k; setAll(true); setDate(d); if (ln) setLine(String(ln)); setMode('day'); }} />}
        {!many && (<>
        <section className={card} aria-label="Sheet head">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="text-fs-18 font-extrabold text-[#1F3864]">Daily CAPA</div>{/* 16-12-2026 (plant: "yeh sb faltu text hta do bs daily capa likho") */}
            {kind === 'rework' ? (<>
              <div className="text-fs-13"><span className="text-slate-500">Made</span> <b className="font-mono">{nf(made)}</b></div>
              <div className="text-fs-13"><span className="text-slate-500">Rework + rejection</span> <b className="font-mono text-red-700">{nf(Q ? Q.rej + Q.rwk : 0)}</b></div>
              <div className="text-fs-13"><span className="text-slate-500">Passed</span> <b className="font-mono text-emerald-700" data-testid="capa-head-pass">{nf(Math.max(0, allQty - disAll))}</b></div>
              <div className="text-fs-13"><span className="text-slate-500">Dismantle</span> <b className="font-mono text-amber-700" data-testid="capa-head-dis">{nf(disAll)}</b></div>
              <div className="text-fs-13"><span className="text-slate-500">RTY</span> <b className={`font-mono ${lowRty ? 'text-red-700' : 'text-emerald-700'}`}>{pc(Q?.rty)}</b> <span className="text-slate-500">(min {RTY_MIN * 100}%)</span></div>
            </>) : <div className="text-fs-13"><span className="text-slate-500">{minLbl(kind)}</span> <b className="font-mono text-red-700">{hm(total)}</b></div>}
            {kind === 'rework' && Q?.rty != null && (lowRty
              ? <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-fs-13 font-bold text-white" data-testid="rty-low"><AlertTriangle size={15} />RTY under 97% — CAPA needed</span>
              : <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-fs-13 font-bold text-white"><CheckCircle2 size={15} />RTY 97% or more</span>)}
          </div>
        </section>

        {D.err && <div role="alert" className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-fs-14 font-semibold text-slate-700">{D.err}</div>}
        {!D.al && !D.err && <div className={`${card} text-fs-14 font-semibold text-slate-500`}>Reading the day …</div>}
        {D.al && !top.length && <div className={`${card} text-fs-14 font-semibold text-slate-600`}>No {kind === 'rework' ? 'rework or rejection' : minLbl(kind).toLowerCase()}{dept ? ` of ${dept}` : ''} written for Line {line} on {dmy(date)}.</div>}

        {top.length > 0 && (
          <section className="flex flex-col gap-2" aria-label="CAPA rows" data-testid="capa-table">
            {/* 30-11-2026: the day's defects / reasons as ONE table (the summary stays on top); "Start RCA" opens the form of that row below */}
            <div className="no-print overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* 01-12-2026: every column on the screen at once — fixed column shares, long text wraps inside its cell */}
              <table className="w-full border-collapse text-fs-13" data-testid="capa-list" style={{ tableLayout: 'fixed', minWidth: 1040, overflowWrap: 'anywhere' }}>
                {/* 01-12-2026 (plant): "Written at the entry" in two columns — Cause seen · Done at once; still every column on one screen */}
                <colgroup>{(kind === 'rework' ? [2.2, 8, 6.6, 4.4, 4.4, 5.4, 5.8, 10.4, 7, 7.6, 7.6, 11.3, 11.3, 8] : [2.2, 12, 9, 7, 13, 10, 18.5, 18.5, 9.8]).map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead><tr className="bg-slate-50 text-left text-fs-12 font-extrabold text-slate-700">
                  {['#', kind === 'rework' ? 'Defect' : 'Reason', 'Department', ...(kind === 'rework' ? ['Rework', 'Passed', 'Dismantle', 'Stage'] : [kind === 'perf' ? 'Perf. loss' : 'Idle time']), 'Model', 'Hour', ...(kind === 'rework' ? ['Cause seen', 'Done at once'] : []), 'Root cause', 'Corrective action', 'RCA'].map(headCell)}
                </tr></thead>
                <tbody>{top.map((t, i) => {
                  const k = rcaKey(t), r = f[k] || {}, isOpen = openK.has(k);
                  const c = 'border-b border-slate-100 px-1.5 py-1.5 align-top';
                  const state = r.dirty ? ['not saved', 'bg-amber-100 text-amber-800'] : r.saved ? ['closed', 'bg-emerald-100 text-emerald-800'] : ['pending', 'bg-slate-100 text-slate-700'];
                  return (
                    <tr key={k} data-testid="capa-list-row" className="hover:bg-slate-50" style={isOpen ? { background: '#EFF6FF' } : i % 2 ? { background: '#FBFCFE' } : undefined}>
                      <td className={`${c} font-mono font-bold text-slate-500`}>{i + 1}</td>
                      <td className={`${c} font-extrabold text-slate-900`}>{t.reason}</td>
                      <td className={`${c} font-semibold`}>{r.dept || t.dept}</td>
                      <td className={`${c} font-mono font-bold text-red-700`}>{unit === 'min' ? hm(t.value) : nf(t.value)}</td>
                      {kind === 'rework' && <><td className={`${c} font-mono font-bold text-emerald-700`}>{nf(Math.max(0, t.value - t.dis))}</td><td className={`${c} font-mono font-bold ${t.dis ? 'text-amber-700' : 'text-slate-400'}`}>{nf(t.dis)}</td><td className={c}>{[...t.stages.keys()].join(', ')}</td></>}
                      <td className={`${c} font-mono text-fs-12`}><ListCut items={[...t.models.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => <>{m} <b>{unit === 'min' ? hm(v) : nf(v)}</b></>)} /></td>
                      <td className={`${c} font-mono`}><ListCut items={[...t.hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => <span className="whitespace-nowrap" title={hh(h)}>{hk(h)} <b>{unit === 'min' ? hm(v) : nf(v)}</b></span>)} /></td>
                      {kind === 'rework' && <><td className={`${c} text-slate-700`} data-testid="capa-cause">{textLines(t.causes)}</td>
                      <td className={`${c} text-slate-700`} data-testid="capa-done">{textLines(t.actions)}</td></>}
                      <td className={c}>{txt(r.rootCause)}</td>
                      <td className={c}>{txt(r.action)}</td>
                      <td className={c} style={{ overflowWrap: 'normal', paddingLeft: 4, paddingRight: 4 }}>{t.free && !D.ent.rca?.[k] ? <span className="inline-block whitespace-nowrap rounded bg-sky-100 px-1 py-0.5 text-fs-11 font-bold text-sky-800" title="Model change of 10 min or less in the day">RCA not needed</span> : <><span className={`inline-block whitespace-nowrap rounded px-1 py-0.5 text-fs-11 font-bold ${state[1]}`}>{state[0]}</span>
                        <button type="button" data-testid="capa-start" aria-expanded={isOpen} onClick={() => toggleOpen(k)} className={`mt-1 block whitespace-nowrap rounded-md px-2 py-1 text-fs-12 font-bold ${isOpen ? 'border border-slate-300 bg-white text-slate-700' : 'bg-blue-800 text-white hover:bg-blue-900'}`}>{isOpen ? 'Close' : r.saved ? 'Open RCA' : canWrite(t) ? 'Start RCA' : 'View'}</button>
                        {D.ent.rca?.[k] && <button type="button" data-testid="capa-pdf" disabled={!!pdfBusy} onClick={() => pdfOf([{ key: k, ...withContain(D.ent.rca[k], t) }], capaFileName({ key: k, ...D.ent.rca[k] }), k)} title="The CAPA form of this RCA as PDF" className="mt-1 block whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-fs-12 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">{pdfBusy === k ? '…' : 'PDF'}</button>}
                        {kind === 'rework' && D.ent.rca?.[k] && <button type="button" data-testid="capa-cm" disabled={!!pdfBusy} onClick={() => cmOf([{ rec: { key: k, ...withContain(D.ent.rca[k], t) }, extra: cmExtraOf(t) }], cmFileName({ key: k, ...D.ent.rca[k] }), `cm${k}`)} title="The Counter measure sheet of this RCA as PDF" className="mt-1 block whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-fs-12 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">{pdfBusy === `cm${k}` ? '…' : 'CM sheet'}</button>}</>}</td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
            {/* 30-11-2026: the form of the row opens as a pop-up over the table (the summary stays where it is) */}
            {/* 01-12-2026: drawn on the page body — inside the page a moving / clipped parent cut the pop-up to the table's height */}
            {openK.size > 0 && createPortal(
            <div className="no-print" role="dialog" aria-modal="true" aria-label="RCA form" data-testid="capa-popup" onMouseDown={(e) => { if (e.target === e.currentTarget) closeForm(); }}
              style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(15,23,42,.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '6vh 16px 16px', overflowY: 'auto' }}>
              <div style={{ width: 'min(1180px, 100%)' }}>
            {top.map((t, i) => {
              const k = rcaKey(t), r = f[k] || {}, can = canWrite(t);
              if (!openK.has(k)) return null;
              const nW = (r.whys || []).filter((w) => tidy(w)).length;
              // 01-12-2026 (plant): no ready-made options under the boxes any more — the form stays clean
              const miss = r.dirty ? missingOf(r) : [];
              const facts = 'text-fs-11 font-bold uppercase tracking-wide text-slate-500';
              return (
                <article key={k} className={`lp-capa-card ${r.dirty ? 'lp-capa-dirty' : r.saved ? 'lp-capa-saved' : ''}`} data-testid="capa-row">
                  <header className="lp-capa-head">
                    <span className="lp-capa-no">{i + 1}</span>
                    <div className="min-w-0" style={{ flex: '1 1 220px' }}>
                      <div className="text-fs-15 font-extrabold text-slate-900">{t.reason}</div>
                      <div className="text-fs-12 font-semibold text-slate-500">{t.kind === 'reject' ? 'Rejection' : t.kind === 'rework' ? 'Rework' : t.kind === 'stop' ? 'Stoppage' : t.kind === 'perf' ? 'Performance loss' : 'Idle time'} · <b className="text-slate-700">{r.dept || t.dept}</b></div>
                    </div>
                    <div className="lp-capa-fact"><div className={facts}>{kind === 'rework' ? 'Rework' : minLbl(kind)}</div><b className="font-mono text-fs-16 text-red-700" data-testid="capa-qty">{unit === 'min' ? hm(t.value) : nf(t.value)}</b></div>
                    {kind === 'rework' && <>
                      <div className="lp-capa-fact"><div className={facts}>Passed</div><b className="font-mono text-fs-16 text-emerald-700" data-testid="capa-pass">{nf(Math.max(0, t.value - t.dis))}</b></div>
                      <div className="lp-capa-fact"><div className={facts}>Dismantle</div><b className={`font-mono text-fs-16 ${t.dis ? 'text-amber-700' : 'text-slate-400'}`} data-testid="capa-dis">{t.dis ? nf(t.dis) : '0'}</b></div>
                      <div className="lp-capa-fact" style={{ minWidth: 120 }}><div className={facts}>Stage</div><div className="text-fs-13 font-semibold">{[...t.stages.entries()].sort((a, b) => b[1] - a[1]).map(([st, v]) => <div key={st}>{st}{t.stages.size > 1 && <span className="font-mono text-slate-500"> · {v}</span>}</div>)}{!t.stages.size && '—'}</div></div>
                    </>}
                    <div className="lp-capa-fact" style={{ minWidth: 170 }}><div className={facts}>Model</div><div className="text-fs-13">{[...t.models.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => <div key={m} className="flex justify-between gap-2"><span className="font-mono" title={t.guessed.has(m) ? 'Not written on the loss entry — the model running in that hour' : ''}>{m}{t.guessed.has(m) && <span className="ml-1 text-fs-10 font-sans font-semibold text-slate-500">(running)</span>}</span><b className="font-mono">{unit === 'min' ? hm(v) : nf(v)}</b></div>)}{!t.models.size && '—'}</div></div>
                    <div className="lp-capa-fact" data-testid="capa-hours"><div className={facts}>Hour</div><div className="text-fs-13">{[...t.hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => <div key={h} className="flex justify-between gap-2"><span className="font-mono">{hh(h)}</span><b className="font-mono">{unit === 'min' ? hm(v) : nf(v)}</b></div>)}</div></div>
                    <div className="ml-auto self-start text-right">
                      {r.dirty ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-fs-12 font-bold text-amber-800">not saved</span> : r.auto && !r.saved ? <span className="rounded bg-sky-100 px-1.5 py-0.5 text-fs-12 font-bold text-sky-800" title="Suggestions from the loss entry / last time — complete it, then save">suggested · complete it</span> : <StatusChip st={r.saved ? 'closed' : (r.status || 'pending')} />}
                      {miss.length > 0 && <div className="mt-1 text-fs-12 font-semibold text-red-700" data-testid="capa-missing">Fill: {miss.join(', ')}</div>}
                    </div>
                  </header>
                  {(tidy(t.cause) || tidy(t.action)) && (
                    <div data-testid="capa-entry" className="mb-2 flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-fs-13" title="Written on the line when the loss was entered — the starting point of the why-why">
                      <span className="font-extrabold uppercase tracking-wide text-amber-800" style={{ fontSize: 11 }}>Written at the entry</span>
                      {tidy(t.cause) && <span><span className="font-bold text-slate-500">Cause seen: </span><span className="font-semibold text-slate-900">{tidy(t.cause)}</span></span>}
                      {tidy(t.action) && <span><span className="font-bold text-slate-500">Done at once: </span><span className="font-semibold text-slate-900">{tidy(t.action)}</span></span>}
                      <span className="text-slate-500">→ ask why, the last why is the root cause</span>
                    </div>)}
                  {kind !== 'rework' ? <SimpleEntry i={i} t={t} r={r} k={k} can={can} miss={miss} set={set} setWhy={setWhy} addWhy={addWhy} dropWhy={dropWhy} deptList={deptList} inp={inp} /> : layout === 'cm' ? <CmEntry i={i} t={t} r={r} k={k} can={can} miss={miss} set={set} setCm={setCm} setWhy={setWhy} addWhy={addWhy} dropWhy={dropWhy} deptList={deptList} inp={inp} kind={kind} /> : (<>
                  <div className="lp-capa-form">
                    <div className="lp-capa-col">
                      <label className="lp-capa-lbl">Category (6M)
                        <select aria-label={`Row ${i + 1} category`} disabled={!can} value={r.cat || ''} title={RCA_CAT_HINT[r.cat] || ''} onChange={(e) => set(k, 'cat', e.target.value)} className={inp}>
                          {RCA_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select></label>
                      <label className="lp-capa-lbl">Responsible department
                        <select aria-label={`Row ${i + 1} department`} data-testid="capa-dept" disabled={!can} value={r.dept || t.dept || ''} onChange={(e) => set(k, 'dept', e.target.value)} title="The department that owns this CAPA — from the loss entry to start with; choose another when it belongs elsewhere" className={inp}>
                          {[...new Set([r.dept, t.dept, ...deptList].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}
                        </select></label>
                      <label className="lp-capa-lbl">Responsibility
                        <input aria-label={`Row ${i + 1} responsibility`} disabled={!can} maxLength={60} value={r.owner || ''} onChange={(e) => set(k, 'owner', e.target.value)} placeholder="Name" title={r.from?.owner || ''} className={`${inp} ${r.from?.owner ? 'lp-autofill' : ''} ${miss.includes('responsibility') ? 'lp-capa-miss' : ''}`} />
                        {r.from?.owner && <span className="text-fs-10 font-normal text-slate-500">{r.from.owner}</span>}</label>
                      <label className="lp-capa-lbl">Target date
                        <DateField aria-label={`Row ${i + 1} target date`} disabled={!can} value={r.targetDate || ''} onChange={(e) => set(k, 'targetDate', e.target.value)} title={r.from?.targetDate || ''} className={`${inp} ${r.from?.targetDate ? 'lp-autofill' : ''}`} /></label>
                    </div>
                    <fieldset className="lp-capa-col" data-testid="capa-whys">
                      <legend className="lp-capa-lbl">Why-why <span className={`font-mono ${nW >= MIN_WHY ? 'text-emerald-700' : 'text-red-700'}`}>{nW}/{MIN_WHY}</span></legend>
                      {(r.whys || []).map((w, j) => (
                        <div key={j} className="flex items-center gap-1">
                          <span className="w-7 shrink-0 text-fs-12 font-extrabold text-[#1F3864]">W{j + 1}</span>
                          <input aria-label={`Row ${i + 1} why ${j + 1}`} disabled={!can} maxLength={300} value={w}
                            placeholder={j === 0 ? 'Why did it happen?' : whyAsk(r.whys[j - 1]) || `Why? (from W${j})`}
                            onChange={(e) => setF((o) => ({ ...o, [k]: { ...o[k], whys: o[k].whys.map((v, z) => (z === j ? e.target.value : v)), dirty: true, auto: false, from: { ...(o[k].from || {}), whys: undefined } } }))}
                            className={`${inp} ${j < MIN_WHY && r.dirty && !tidy(w) ? 'lp-capa-miss' : r.from?.whys ? 'lp-autofill' : ''}`} />
                        </div>))}
                      <div className="flex items-center gap-3">
                        {can && <button type="button" disabled={(r.whys || []).length >= MAX_WHY} data-testid="capa-why-add" onClick={() => setF((o) => ({ ...o, [k]: { ...o[k], whys: [...o[k].whys, ''] } }))} className="text-fs-13 font-bold text-blue-800 hover:underline disabled:opacity-40">+ Why</button>}
                        {can && (r.whys || []).length > MIN_WHY && <button type="button" onClick={() => setF((o) => ({ ...o, [k]: { ...o[k], whys: o[k].whys.slice(0, -1) } }))} className="text-fs-13 font-bold text-slate-500 hover:underline">− last</button>}
                        {r.from?.whys && <span className="text-fs-10 text-slate-500">{r.from.whys}</span>}
                      </div>
                    </fieldset>
                    <div className="lp-capa-col">
                      {['containment', 'rootCause', 'action', 'preventive'].map((fl) => (
                        <label key={fl} className="lp-capa-lbl">{fl === 'containment' ? 'Containment action (done at once on the line)' : fl === 'rootCause' ? 'Root cause (from the why-why)' : fl === 'action' ? 'Corrective action (on the root cause)' : 'Preventive action'}
                          <textarea aria-label={`Row ${i + 1} ${fl}`} disabled={!can} rows={2} maxLength={1000} value={r[fl] || ''} onChange={(e) => set(k, fl, e.target.value)}
                            placeholder={fl === 'containment' ? 'What was done at once (rework, segregation, adjustment …)' : fl === 'rootCause' ? 'The last why if left empty' : fl === 'action' ? 'What removes this root cause' : 'So it does not come again'} title={r.from?.[fl] || ''}
                            className={`${inp} ${r.from?.[fl] ? 'lp-autofill' : ''} ${fl === 'action' && miss.includes('corrective action') ? 'lp-capa-miss' : ''}`} />
                          {r.from?.[fl] && <span className="text-fs-10 font-normal text-slate-500">{r.from[fl]}</span>}</label>))}
                    </div>
                  </div>
                  {/* 01-12-2026: photos before (the defect as found) and after (the correction done) — kept with the RCA, printed on its CAPA form */}
                  <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }} data-testid="capa-photos">
                    {[['before', 'Before — the defect as found', 'No photo yet — add the photo of the defect'], ['after', 'After — the correction done', 'No photo yet — add the photo after the action']].map(([tag, ttl, none]) => (
                      <Evidence key={tag} testid={`capa-ev-${tag}`} title={ttl} empty={none} max={5} canEdit={can}
                        list={(r.evidence || []).filter((e) => (e.tag || 'before') === tag)}
                        onChange={(l) => set(k, 'evidence', [...(r.evidence || []).filter((e) => (e.tag || 'before') !== tag), ...l.map((e) => ({ ...e, tag }))])} />))}
                  </div>
                  </>)}
                </article>
              );
            })}
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                  {kind === 'rework' && <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Form layout">
                    {[['cm', 'Counter measure'], ['std', 'Standard']].map(([v, tx]) => <button key={v} type="button" aria-pressed={layout === v} data-testid={`capa-layout-${v}`} onClick={() => setLayout(v)} className={`h-9 px-3 text-fs-13 font-bold ${layout === v ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{tx}</button>)}
                  </div>}
                  <button type="button" disabled={busy || !dirty.length} onClick={save} data-testid="capa-popup-save" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-800 px-4 text-fs-14 font-bold text-white hover:bg-blue-900 disabled:opacity-50"><Save size={16} /> Save</button>
                  {msg && <span role="status" className={`text-fs-13 font-semibold ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`}>{msg.text}</span>}
                  <button type="button" onClick={closeForm} data-testid="capa-popup-close" className="ml-auto h-9 rounded-lg border border-slate-300 bg-white px-4 text-fs-14 font-bold text-slate-700 hover:bg-slate-100">Close</button>
                </div>
              </div>
            </div>, document.body)}
            {/* the same sheet as one table — for Print and Excel */}
            <table className="lp-print-only w-full border-collapse" aria-label="Daily CAPA sheet">
              <thead><tr>{['#', kind === 'rework' ? 'Defect' : 'Reason', ...(kind === 'rework' ? ['Rework', 'Passed', 'Dismantle', 'Stage'] : [kind === 'perf' ? 'Perf. loss' : 'Idle time']), 'Model', 'Hour', 'Department', '6M', 'Containment action', 'Why-why', 'Root cause', 'Corrective action', 'Preventive action', 'Responsibility', 'Target date', 'Status'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{top.map((t, i) => { const r = f[rcaKey(t)] || {}; return (
                <tr key={rcaKey(t)}>
                  <td className={td}>{i + 1}</td><td className={td}>{t.reason}</td><td className={td}>{unit === 'min' ? hm(t.value) : nf(t.value)}</td>
                  {kind === 'rework' && <><td className={td}>{nf(Math.max(0, t.value - t.dis))}</td><td className={td}>{nf(t.dis)}</td><td className={td}>{[...t.stages.keys()].join(', ')}</td></>}
                  <td className={td}>{[...t.models.entries()].map(([m, v]) => `${m} ${unit === 'min' ? hm(v) : nf(v)}`).join(', ')}</td>
                  <td className={td}>{[...t.hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => `${hh(h)} ${unit === 'min' ? hm(v) : nf(v)}`).join(', ')}</td>
                  <td className={td}>{r.dept || t.dept}</td><td className={td}>{r.cat}</td><td className={td}>{r.containment}</td><td className={td}>{(r.whys || []).filter((w) => tidy(w)).map((w, j) => `W${j + 1}: ${w}`).join(' | ')}</td>
                  <td className={td}>{r.rootCause}</td><td className={td}>{r.action}</td><td className={td}>{r.preventive}</td><td className={td}>{r.owner}</td><td className={td}>{r.targetDate ? dmy(r.targetDate) : ''}</td><td className={td}>{r.saved ? r.status : 'not saved'}</td>
                </tr>); })}</tbody>
            </table>
            <div className="lp-capa-bar no-print">
              <button type="button" disabled={busy || !dirty.length} onClick={save} data-testid="capa-save" className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-800 px-4 text-fs-14 font-bold text-white hover:bg-blue-900 disabled:opacity-50"><Save size={16} />Save sheet{dirty.length ? ` (${dirty.length})` : ''}</button>
              {msg && <span role="status" className={`text-fs-13 font-semibold ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`}>{msg.text}</span>}
            </div>
          </section>
        )}
        </>)}
      </div>
    </div>
  );
}
