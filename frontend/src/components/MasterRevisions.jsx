import React, { useMemo, useRef, useState } from 'react';
import { Upload, History, X, Download, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../api';
import { readSheetFile } from '../utils/sheetRead';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Model master revisions (09-12-2026, plant: "model master ka revision de raha hoon — purana bhi dikhe, jo revise hoga
 * woh aaj se hoga, pichle par impact nahi; revision number, date, variance sab show ho; cycle 0 = inactive").
 *   Upload revision   the plant's master file (CUSTOMER · MATERIAL DESCRIPTION · SAP CODE · MODEL · COLOR · CT · SEGMENT ·
 *                     CAPACITY · GLASS/PLASTIC) → preview of every change (old CT → new CT, variance s and %), then apply.
 *                     New cycles count from today; the days before keep the old ones. CT 0 = inactive from today.
 *   Revisions         every revision: number, from which day, when and by whom, the file, the counts; open one for its changes.
 */
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold transition disabled:opacity-50';
const btnW = `${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
const btnB = `${btn} border-blue-700 bg-blue-700 text-white hover:bg-blue-800`;
const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '—');
/** the start of a revision: '' = every day (the past too) */
const fromText = (f) => (f === '' ? 'all days (past too)' : dmy(f));
const f2 = (v) => (v == null || v === '' ? '—' : Number(v).toFixed(2).replace(/\.?0+$/, ''));
const TYPE = {
  cycle: ['Cycle changed', 'bg-blue-100 text-blue-900'], inactive: ['Inactive (CT 0)', 'bg-red-100 text-red-800'], reactivated: ['Active again', 'bg-emerald-100 text-emerald-800'],
  new: ['New model', 'bg-emerald-100 text-emerald-800'], 'new-inactive': ['New, inactive (CT 0)', 'bg-slate-200 text-slate-700'], details: ['Details only', 'bg-slate-100 text-slate-700'], removed: ['Removed', 'bg-red-100 text-red-800'],
};
const typeOf = (t) => String(t || '').split('+');

/** the columns of the plant's master file, found by the header names (the header may be on row 1 … 6) */
const COLS = [
  ['company', /^(customer|company|brand)/i], ['desc', /material\s*desc|^desc/i], ['code', /sap\s*code|material\s*code|^code$/i], ['model', /^model$/i],
  ['color', /^colou?r/i], ['cycle', /^ct\b|cycle/i], ['pcsHr', /pcs\s*\/\s*h|per\s*hour/i], ['segment', /^segment/i], ['capacity', /capacit/i], ['type', /glass|plastic/i],
];
export function revisionItems(raw) {
  const hi = raw.slice(0, 8).findIndex((r) => (r || []).some((c) => /^model$/i.test(String(c).trim())) && (r || []).some((c) => /^ct\b|cycle/i.test(String(c).trim())));
  if (hi < 0) throw new Error('The header row (MODEL and CT columns) was not found in the first 8 rows');
  const head = raw[hi].map((c) => String(c || '').trim());
  const map = {};
  for (const [k, re] of COLS) { const i = head.findIndex((h, j) => re.test(h) && !Object.values(map).includes(j)); if (i >= 0) map[k] = i; }
  if (map.model == null || map.cycle == null) throw new Error('MODEL or CT column missing');
  return raw.slice(hi + 1).map((r) => Object.fromEntries(Object.entries(map).map(([k, i]) => [k, String(r[i] ?? '').trim()])))
    .filter((x) => x.model)
    .map((x) => ({ ...x, cycle: /^-?\d+(\.\d+)?$/.test(x.cycle) ? Number(x.cycle) : 0,   // #DIV/0!, blank → 0 (inactive)
      ...(x.capacity && /^\d+(\.\d+)?$/.test(x.capacity) ? { capacity: String(Number(x.capacity)) } : {}),
      ...(x.pcsHr !== undefined ? { pcsHr: /^\d+(\.\d+)?$/.test(x.pcsHr) ? Number(x.pcsHr) : null } : {}) }));   // 09-12-2026: PCS/HR of the Master Data   // 8.8000 → 8.8
}

function Changes({ rev }) {
  const [f, setF] = useState('all');
  const [q, setQ] = useState('');
  const [n, setN] = useState(200);
  const list = useMemo(() => (rev.changes || []).filter((c) => (f === 'all' || typeOf(c.type).includes(f)) && (!q || `${c.company} ${c.model} ${c.code}`.toLowerCase().includes(q.toLowerCase()))), [rev, f, q]);
  const kinds = [...new Set((rev.changes || []).flatMap((c) => typeOf(c.type)))];
  const xl = () => downloadXlsx(buildXlsx([{ name: `Rev ${rev.rev}`, cols: [{ width: 18 }, { width: 26 }, { width: 20 }, { width: 18 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 12 }],
    rows: [['Company', 'Model', 'SAP code', 'Change', 'Old CT (s)', 'New CT (s)', 'Variance (s)', 'Variance %', 'From'].map((v) => ({ v, s: 'head' })),
      ...(rev.changes || []).map((c) => [c.company, c.model, c.code || '', typeOf(c.type).map((t) => TYPE[t]?.[0] || t).join(' + '), c.old ?? '', c.new ?? '', c.diff ?? '', c.pct == null ? '' : c.pct / 100, rev.from].map((v, i) => ({ v, s: i === 7 && v !== '' ? 'hprPct' : i >= 4 && i <= 6 && v !== '' ? 'dec1' : 'text' })))],
    freezeRow: 1, headerRow: 1 }]), `Model master revision ${rev.rev} ${rev.from}.xlsx`);
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="mm-changes">
      <div className="flex flex-wrap items-center gap-1.5">
        {['all', ...kinds].map((k) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`h-7 rounded-md px-2 text-fs-12 font-bold ${f === k ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>{k === 'all' ? `All ${(rev.changes || []).length}` : `${TYPE[k]?.[0] || k} ${(rev.changes || []).filter((c) => typeOf(c.type).includes(k)).length}`}</button>)}
        <input className="h-7 w-56 rounded-md border border-slate-300 px-2 text-fs-12" placeholder="Search model / company / code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the changes" />
        <button type="button" className={`${btnW} ml-auto h-7`} onClick={xl}><Download size={14} />Excel</button>
      </div>
      <div className="max-h-[48vh] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-fs-13">
          <thead className="sticky top-0 bg-slate-100"><tr className="text-left text-fs-12 text-slate-600">{['Company', 'Model', 'SAP code', 'Change', 'Old CT (s)', 'New CT (s)', 'Variance (s)', 'Variance %'].map((h, i) => <th key={h} className={`px-2 py-1.5 font-bold whitespace-nowrap ${i >= 4 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {list.slice(0, n).map((c, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="px-2 py-1">{c.company}</td><td className="px-2 py-1 font-bold">{c.model}</td><td className="px-2 py-1 font-mono text-fs-12 text-slate-600">{c.code || '—'}</td>
                <td className="px-2 py-1">{typeOf(c.type).map((t) => <span key={t} className={`mr-1 rounded px-1.5 py-0.5 text-fs-11 font-bold ${TYPE[t]?.[1] || 'bg-slate-100'}`}>{TYPE[t]?.[0] || t}</span>)}{c.fields?.length ? <span className="text-fs-11 text-slate-500">{c.fields.join(', ')}</span> : null}</td>
                <td className="px-2 py-1 text-right font-mono">{f2(c.old)}</td>
                <td className="px-2 py-1 text-right font-mono font-bold">{typeOf(c.type).some((t) => t.includes('inactive')) ? '0' : f2(c.new)}</td>
                <td className={`px-2 py-1 text-right font-mono font-bold ${c.diff > 0 ? 'text-red-700' : c.diff < 0 ? 'text-emerald-700' : ''}`}>{c.diff == null ? '—' : `${c.diff > 0 ? '+' : ''}${f2(c.diff)}`}</td>
                <td className={`px-2 py-1 text-right font-mono ${c.pct > 0 ? 'text-red-700' : c.pct < 0 ? 'text-emerald-700' : ''}`}>{c.pct == null ? '—' : `${c.pct > 0 ? '+' : ''}${c.pct}%`}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="px-2 py-3 text-slate-500">No change here.</td></tr>}
          </tbody>
        </table>
        {list.length > n && <button type="button" className="w-full bg-slate-50 py-1.5 text-fs-12 font-bold text-blue-700" onClick={() => setN((x) => x + 300)}>Showing {n} of {list.length} — show more</button>}
      </div>
      <p className="text-fs-12 text-slate-500">Variance + = slower cycle (fewer pieces an hour), − = faster. {rev.from === '' ? 'The new cycle counts on every day — the past days too.' : <>The new cycle counts from {dmy(rev.from)}; every day before keeps the old one.</>}</p>
    </div>
  );
}

const Counts = ({ c }) => (
  <span className="flex flex-wrap gap-1.5 text-fs-12 font-bold">
    {[['cycle', 'cycle changed', 'bg-blue-100 text-blue-900'], ['inactive', 'inactive', 'bg-red-100 text-red-800'], ['reactivated', 'active again', 'bg-emerald-100 text-emerald-800'], ['new', 'new', 'bg-emerald-100 text-emerald-800'],
      ['details', 'details', 'bg-slate-100 text-slate-700'], ['same', 'same', 'bg-slate-100 text-slate-500'], ['notInFile', 'not in the file (kept)', 'bg-slate-100 text-slate-500'], ['removed', 'removed', 'bg-red-100 text-red-800']]
      .filter(([k]) => c?.[k] > 0).map(([k, l, cls]) => <span key={k} className={`rounded px-2 py-0.5 ${cls}`}>{c[k]} {l}</span>)}
  </span>
);

export default function MasterRevisions({ revs = [], today, readOnly = false, onApplied, rows = [] }) {
  const fileRef = useRef(null);
  const [prev, setPrev] = useState(null);   // { items, file, rev (dry) }
  const [note, setNote] = useState('');
  const [fromK, setFromK] = useState('today');   // today | all | date (09-12-2026: the plant chooses whether the past is counted with it)
  const [fromD, setFromD] = useState('');
  const fromArg = fromK === 'date' ? fromD : fromK;
  const [move, setMove] = useState(null);   // { rev, k, d } — change the start of a revision already made
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);   // { rev } with changes
  const onFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setErr(''); setBusy(true);
    try {
      const items = revisionItems(await readSheetFile(f));
      const j = await api.reviseModelMaster(items, { dry: true, file: f.name });
      setPrev({ items, file: f.name, rev: j.rev }); setNote('');
    } catch (x) { setErr(String(x.message || x)); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (fromK === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(fromD)) { setErr('Pick the date the revision counts from'); return; }
    if (fromK !== 'today' && !window.confirm(fromK === 'all' ? 'Count this revision on EVERY day, also the past? The targets, OLE, HPR and reports of earlier days change.' : `Count this revision from ${dmy(fromD)}? Every day from then changes.`)) return;
    setBusy(true); setErr('');
    try { const j = await api.reviseModelMaster(prev.items, { file: prev.file, note, from: fromArg }); setPrev(null); onApplied?.(j); } catch (x) { setErr(`Not applied: ${x.message || x}`); } finally { setBusy(false); }
  };
  // the revision template: the plant's master columns, filled with the master as it is now (change CT and upload)
  const template = () => downloadXlsx(buildXlsx([{ name: 'Master Data', cols: [8, 16, 44, 20, 26, 10, 8, 10, 12, 14].map((width) => ({ width })),
    rows: [['SR. NO', 'CUSTOMER', 'MATERIAL DESCRIPTION', 'SAP CODE', 'MODEL', 'COLOR', 'CT', 'SEGMENT', 'CAPACITY(KG)', 'GLASS/PLASTIC'].map((v) => ({ v, s: 'head' })),
      ...[...rows].sort((a, b) => `${a.company}|${a.model}`.localeCompare(`${b.company}|${b.model}`)).map((r, i) => [i + 1, r.company || '', r.desc || '', r.code || '', r.model || '', r.color || '', r.active === false ? 0 : (r.cycle ?? 0), r.segment || '', r.capacity || '', r.type || '']
        .map((v, j) => ({ v, s: j === 6 ? 'dec1' : j === 0 ? 'int' : 'text' })))],
    freezeRow: 1, headerRow: 1, autoFilter: `A1:J${rows.length + 1}` }]), `Model master revision template ${today || ''}.xlsx`);
  const doMove = async () => {
    const f = move.k === 'date' ? move.d : move.k;
    if (move.k === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(move.d)) { setErr('Pick the date'); return; }
    if (!window.confirm(move.k === 'all' ? `Count revision R${move.rev} on EVERY day, also the past? The targets, OLE, HPR and reports of earlier days change.` : `Count revision R${move.rev} from ${move.k === 'today' ? 'today' : dmy(move.d)}?`)) return;
    setBusy(true); setErr('');
    try { const j = await api.refromModelMaster(move.rev, f); setMove(null); setOpen(null); onApplied?.({ ...j, moved: { rev: move.rev, from: j.from, changed: j.changed } }); } catch (x) { setErr(`Not changed: ${x.message || x}`); } finally { setBusy(false); }
  };
  const show = async (r) => {
    if (open?.rev === r.rev) { setOpen(null); return; }
    try { const j = await api.modelMasterRev(r.rev); setOpen(j.rev); } catch (x) { setErr(String(x.message || x)); }
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Model master revisions" data-testid="mm-revs">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-2 text-fs-16 font-extrabold text-slate-900"><History size={17} aria-hidden /> Revisions</h3>
        <span className="text-fs-12 font-semibold text-slate-500">You choose for each revision: from today (the past keeps the old cycle), from a date, or every day (the past too). CT 0 = inactive.</span>
        {!readOnly && <>
          <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={onFile} aria-label="Revision file" />
          <button type="button" className={`${btnW} ml-auto`} onClick={template} title="The plant's master columns, filled with the master as it is now — change CT (0 = inactive) and upload"><Download size={15} />Revision template</button>
          <button type="button" className={btnB} disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={15} />Upload revision (Excel)</button>
        </>}
      </div>
      {err && <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</p>}

      {prev && (
        <div className="mt-3 rounded-lg border-2 border-blue-300 bg-blue-50/40 p-3" data-testid="mm-rev-preview">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-fs-15 text-slate-900">Revision {prev.rev.rev} — preview</b>
            
            <span className="text-fs-12 text-slate-600">{prev.file} · {prev.rev.counts.rows} rows</span>
            <Counts c={prev.rev.counts} />
            <button type="button" className="ml-auto" onClick={() => setPrev(null)} aria-label="Cancel the revision"><X size={18} /></button>
          </div>
          <Changes rev={prev.rev} />
          <fieldset className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-fs-13" data-testid="mm-rev-from">
            <legend className="px-1 text-fs-12 font-extrabold text-slate-700">Impact of this revision</legend>
            <label className="inline-flex items-center gap-1.5 font-semibold"><input type="radio" name="revfrom" checked={fromK === 'today'} onChange={() => setFromK('today')} />From today ({dmy(today)}) — the past days keep the old cycle</label>
            <label className="inline-flex items-center gap-1.5 font-semibold"><input type="radio" name="revfrom" checked={fromK === 'date'} onChange={() => setFromK('date')} />From a date
              <input type="date" className="h-8 rounded border border-slate-300 px-1" value={fromD} onChange={(e) => { setFromD(e.target.value); setFromK('date'); }} aria-label="Revision from date" /></label>
            <label className="inline-flex items-center gap-1.5 font-semibold text-red-800"><input type="radio" name="revfrom" checked={fromK === 'all'} onChange={() => setFromK('all')} />Every day — the past too (earlier reports change)</label>
          </fieldset>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input className="h-9 w-96 rounded-md border border-slate-300 px-2 text-fs-13" placeholder="Note (e.g. IE study Dec 2026)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Revision note" />
            <button type="button" className={btnB} disabled={busy} onClick={apply}><CheckCircle2 size={15} />Apply revision {prev.rev.rev} · {fromK === 'today' ? `from ${dmy(today)}` : fromK === 'all' ? 'every day (past too)' : `from ${dmy(fromD)}`}</button>
            <button type="button" className={btnW} onClick={() => setPrev(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="mt-3 overflow-x-auto">
        {!revs.length ? <p className="text-fs-13 text-slate-500">No revision yet — the master is as it was first saved{today ? ` (today ${dmy(today)})` : ''}.</p> : (
          <table className="w-full text-fs-13">
            <thead><tr className="bg-slate-50 text-left text-fs-12 text-slate-600">{['', 'Rev', 'From', 'Made', 'By', 'File / note', 'Changes'].map((h) => <th key={h} className="px-2 py-1.5 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {revs.map((r) => (
                <React.Fragment key={r.rev}>
                  <tr className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => show(r)} data-testid={`mm-rev-${r.rev}`}>
                    <td className="px-2">{open?.rev === r.rev ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</td>
                    <td className="px-2 py-1.5"><span className="rounded bg-[#1F3864] px-2 py-0.5 font-mono font-extrabold text-white">R{r.rev}</span></td>
                    <td className="px-2 font-mono font-bold">{fromText(r.from)}{r.moved?.length ? <div className="text-fs-11 font-semibold text-slate-500" title={r.moved.map((m) => `${m.at} ${m.by}: ${fromText(m.from)} → ${fromText(m.to)}`).join('\n')}>moved from {fromText(r.moved[0].from)}</div> : null}</td>
                    <td className="px-2 font-mono text-fs-12 text-slate-600">{String(r.at || '').replace(/^(\d{4})-(\d\d)-(\d\d)/, '$3-$2-$1')}</td>
                    <td className="px-2">{r.by}</td>
                    <td className="px-2 text-fs-12">{[r.file, r.note].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-2 py-1"><Counts c={r.counts} />
                      {!readOnly && (move?.rev === r.rev ? (
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-fs-12" onClick={(e) => e.stopPropagation()} data-testid={`mm-move-${r.rev}`}>
                          <b>Count from:</b>
                          <select className="h-7 rounded border border-slate-300 px-1" value={move.k} onChange={(e) => setMove({ ...move, k: e.target.value })} aria-label={`Revision ${r.rev} counts from`}>
                            <option value="all">every day (past too)</option><option value="date">a date</option><option value="today">today</option>
                          </select>
                          {move.k === 'date' && <input type="date" className="h-7 rounded border border-slate-300 px-1" value={move.d} onChange={(e) => setMove({ ...move, d: e.target.value })} aria-label="Date" />}
                          <button type="button" className={`${btnB} h-7`} disabled={busy} onClick={doMove}>Apply</button>
                          <button type="button" className={`${btnW} h-7`} onClick={() => setMove(null)}>Cancel</button>
                        </span>
                      ) : <button type="button" className="mt-1 text-fs-12 font-bold text-blue-700 hover:underline" onClick={(e) => { e.stopPropagation(); setMove({ rev: r.rev, k: 'all', d: '' }); }}>Change from which day it counts</button>)}
                    </td>
                  </tr>
                  {open?.rev === r.rev && <tr><td colSpan={7} className="bg-slate-50 px-2 pb-2"><Changes rev={open} /></td></tr>}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
