import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Database, RefreshCw, Download, Link2, Unlink, X, Search } from 'lucide-react';
import { api } from '../api';
import { setMasterRows, masterAnyFor } from '../utils/targetMethods';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Live DB master (10-12-2026, plant: "admin ek page banao jahan live DB ka pura sab dikhe master sahit, export bhi,
 * analyse bhi" + "live DB ka master code aur hamara SAP code — naam ki gadbad solve karo").
 * Every model of the four line databases (dbo.Tab_ModelMaster, every column, blocked ones too — read only, api/live_master.php)
 * next to the software's Model master row it goes to (SAP code, CT, PCS/HR). The line databases keep no SAP code
 * (ModelCode is the line's own short code, e.g. EFXU), so a line model is matched by its name; where the name is written
 * differently the admin links it to its master row by hand ("Link") — the link is kept on the master row (live names)
 * and from then on every target, report and plan match takes that row.
 */
const LINES = ['1', '2', '3', '4'];
const an = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const nf = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-IN'));
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold disabled:opacity-50';
const KEY_COLS = ['MMId', '_Company', 'Model', 'ModelCode', 'BlockStatus', 'UpdateDate'];
const LABEL = { _Company: 'Company (DB)', MMId: 'MMId', ModelCode: 'Model code (DB)', BlockStatus: 'Blocked', UpdateDate: 'Updated (DB)' };
const MATCH = {
  linked: ['Linked by hand', 'bg-violet-100 text-violet-900'],
  same: ['Same name', 'bg-emerald-100 text-emerald-900'],
  similar: ['Similar name', 'bg-sky-100 text-sky-900'],
  inactive: ['Inactive in master', 'bg-amber-100 text-amber-900'],
  none: ['Not in master', 'bg-red-100 text-red-800'],
};
const fmt = (v) => (v == null ? '' : typeof v === 'object' && v.date ? String(v.date).slice(0, 16) : String(v));

export default function LiveMasterPage() {
  const [db, setDb] = useState({});            // line → { cols, rows, at } | { error }
  const [master, setMaster] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ln, setLn] = useState('all');
  const [mf, setMf] = useState('all');
  const [blocked, setBlocked] = useState('open');   // open | blocked | all
  const [q, setQ] = useState('');
  const [allCols, setAllCols] = useState(false);
  const [link, setLink] = useState(null);           // the live row being linked
  const [msg, setMsg] = useState('');

  const load = useCallback(async (fresh = false) => {
    setBusy(true); setMsg('');
    try {
      const m = await api.modelMaster(fresh ? { noCache: true } : undefined);
      setMasterRows(m.rows || [], m.updatedAt); setMaster(m.rows || []);
    } catch (e) { setMsg(`Model master: ${e.message || e}`); }
    const out = {};
    await Promise.all(LINES.map(async (l) => {
      try { out[l] = await api.liveMaster(l, fresh ? { noCache: true } : undefined); } catch (e) { out[l] = { error: String(e.message || e) }; }
    }));
    setDb(out); setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  // every live model with the master row it goes to
  const rows = useMemo(() => {
    if (!master) return [];
    const out = [];
    for (const l of LINES) {
      const d = db[l]; if (!d?.cols) continue;
      const ix = Object.fromEntries(d.cols.map((c, i) => [c, i]));
      for (const r of d.rows) {
        const o = { line: l, raw: r, cols: d.cols };
        for (const c of d.cols) o[c] = r[ix[c]];
        const model = String(o.Model ?? ''), comp = String(o._Company ?? '');
        const hit = model ? masterAnyFor({ model, company: comp, modelCode: o.ModelCode }) : null;
        const how = !hit ? 'none' : (hit.live || []).some((x) => an(x) === an(model)) ? 'linked' : an(hit.model) === an(model) ? 'same' : 'similar';
        o.hit = hit; o.how = how;
        o.match = !hit ? 'none' : hit.active === false ? 'inactive' : how;
        o.blocked = Number(o.BlockStatus) ? 1 : 0;
        out.push(o);
      }
    }
    return out;
  }, [db, master]);

  const inLine = rows.filter((r) => (ln === 'all' || r.line === ln) && (blocked === 'all' || (blocked === 'open' ? !r.blocked : r.blocked)));
  const cnt = useMemo(() => { const c = {}; for (const r of inLine) c[r.match] = (c[r.match] || 0) + 1; return c; }, [inLine]);
  const shown = inLine.filter((r) => (mf === 'all' || r.match === mf)
    && (!q || `${r.Model} ${r.ModelCode} ${r._Company} ${r.hit?.model || ''} ${r.hit?.code || ''}`.toLowerCase().includes(q.toLowerCase())));
  const cols = useMemo(() => { const any = LINES.map((l) => db[l]?.cols).find(Boolean) || KEY_COLS; return allCols ? any : KEY_COLS.filter((c) => any.includes(c)); }, [db, allCols]);

  // the summary of each line, and the active master models no line database has
  const sum = useMemo(() => LINES.map((l) => {
    const R = rows.filter((r) => r.line === l), open = R.filter((r) => !r.blocked);
    const by = (k) => open.filter((r) => r.match === k).length;
    return { line: l, err: db[l]?.error, total: R.length, blocked: R.length - open.length, open: open.length, same: by('same'), similar: by('similar'), linked: by('linked'), inactive: by('inactive'), none: by('none') };
  }), [rows, db]);
  const notOnLines = useMemo(() => {
    if (!master) return [];
    const used = new Set(rows.filter((r) => r.hit).map((r) => r.hit.id));
    return master.filter((m) => m.active !== false && !used.has(m.id));
  }, [rows, master]);
  // the same name with different model codes / in another company on the lines: the names to tidy
  const codeClash = useMemo(() => {
    const m = new Map();
    for (const r of rows) { if (r.blocked) continue; const k = an(r.Model); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(`${r.ModelCode ?? ''}`); }
    return [...m.values()].filter((s) => s.size > 1).length;
  }, [rows]);

  const doLink = async (row, id) => {
    try {
      const j = await api.linkModel(String(row.Model), id);
      setMasterRows(j.rows || [], j.updatedAt); setMaster(j.rows || []); setLink(null);
      setMsg(id ? `${row.Model} linked to ${j.rows.find((x) => x.id === id)?.model}` : `${row.Model}: link removed`);
    } catch (e) { setMsg(`Not saved: ${e.message || e}`); }
  };

  const exportXl = () => {
    const H = ['Line', ...cols.map((c) => LABEL[c] || c), 'Match', 'Master model', 'SAP code', 'Company (master)', 'CT (s)', 'PCS/HR', 'Master status'];
    const live = {
      name: 'Live DB models', cols: [6, ...cols.map((c) => ({ Model: 30, _Company: 16, ModelCode: 16 }[c] || 12)), 18, 30, 20, 16, 8, 8, 12].map((width) => ({ width })),
      rows: [H.map((v) => ({ v, s: 'head' })), ...shown.map((r) => [{ v: `L${r.line}`, s: 'text' }, ...cols.map((c) => ({ v: c === 'BlockStatus' ? (r.blocked ? 'Blocked' : '') : fmt(r[c]), s: c === 'Model' ? 'textBold' : 'text' })),
        { v: MATCH[r.match][0], s: 'text' }, { v: r.hit?.model || '', s: 'textBold' }, { v: r.hit?.code || '', s: 'text' }, { v: r.hit?.company || '', s: 'text' },
        { v: r.hit && r.hit.active !== false && Number(r.hit.cycle) ? Number(r.hit.cycle) : '', s: 'dec1' }, { v: r.hit?.pcsHr ?? '', s: 'int' }, { v: !r.hit ? '' : r.hit.active === false ? 'Inactive' : 'Active', s: 'text' }])],
      freezeRow: 1, headerRow: 1, autoFilter: shown.length ? `A1:${String.fromCharCode(64 + H.length)}${shown.length + 1}` : null,
    };
    const nl = {
      name: 'Master not on lines', cols: [18, 30, 20, 8, 8].map((width) => ({ width })),
      rows: [['Company', 'Model', 'SAP code', 'CT (s)', 'PCS/HR'].map((v) => ({ v, s: 'head' })), ...notOnLines.map((m) => [{ v: m.company || '', s: 'text' }, { v: m.model, s: 'textBold' }, { v: m.code || '', s: 'text' }, { v: Number(m.cycle) || '', s: 'dec1' }, { v: m.pcsHr ?? '', s: 'int' }])],
      freezeRow: 1, headerRow: 1,
    };
    const sm = {
      name: 'Summary', cols: [8, 10, 10, 12, 12, 13, 13, 16, 14].map((width) => ({ width })),
      rows: [['Line', 'Models', 'Blocked', 'Same name', 'Similar name', 'Linked by hand', 'Inactive in master', 'Not in master', 'Read at'].map((v) => ({ v, s: 'head' })),
        ...sum.map((x) => [{ v: `L${x.line}`, s: 'textBold' }, ...[x.total, x.blocked, x.same, x.similar, x.linked, x.inactive, x.none].map((v) => ({ v, s: 'int' })), { v: x.err ? `not read: ${x.err}` : db[x.line]?.at || '', s: 'text' }])],
    };
    downloadXlsx(buildXlsx([sm, live, nl]), `Live DB master ${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const chip = (on) => `h-8 rounded-md px-3 text-fs-13 font-bold ${on ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`;
  return (
    <div className="flex flex-col gap-3 p-3" data-testid="livemaster">
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <Database size={18} className="text-[#1F3864]" aria-hidden /><b className="text-fs-17 text-[#1F3864]">Live DB master</b>
        <span className="text-fs-12 text-slate-500">every model of the 4 line databases (read only) with its Model master row</span>
        <span className="ml-auto flex gap-2">
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={() => load(true)} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> Refresh</button>
          <button type="button" className={`${btn} border-[#1F3864] bg-[#1F3864] text-white`} onClick={exportXl} disabled={!rows.length} data-testid="lm-export"><Download size={14} aria-hidden /> Excel</button>
        </span>
      </div>
      {msg && <p className="rounded-md bg-sky-50 px-3 py-2 text-fs-13 text-sky-900" role="status">{msg}</p>}

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {sum.map((x) => (
          <div key={x.line} className={`${card} p-3`} data-testid={`lm-sum-${x.line}`}>
            <div className="flex items-baseline justify-between"><b className="text-fs-15 text-[#1F3864]">Line {x.line}</b>
              <span className="font-mono text-fs-12 text-slate-500">{x.err ? 'not read' : `${nf(x.open)} models${x.blocked ? ` · ${nf(x.blocked)} blocked` : ''}`}</span></div>
            {x.err ? <p className="mt-1 text-fs-12 text-red-700">{x.err}</p> : (
              <div className="mt-2 flex flex-wrap gap-1 text-fs-11 font-bold">
                {['same', 'similar', 'linked', 'inactive', 'none'].filter((k) => x[k]).map((k) => <span key={k} className={`rounded px-1.5 py-0.5 ${MATCH[k][1]}`}>{MATCH[k][0]} {x[k]}</span>)}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-fs-12 text-slate-600">
        The line databases keep <b>no SAP code</b>: their Model code is the line&apos;s own short code (e.g. EFXU, 13WMB), so a line model finds its master row by its <b>name</b>.
        Where the name is written differently, <b>Link</b> it to its master row (search by SAP code) — every target, report and plan then uses that row.
        {' '}Active master models on no line database: <b>{nf(notOnLines.length)}</b> · names with more than one model code on the lines: <b>{nf(codeClash)}</b>.
      </p>

      <div className={`${card} flex flex-col gap-2 p-3`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', ...LINES].map((l) => <button key={l} type="button" aria-pressed={ln === l} className={chip(ln === l)} onClick={() => setLn(l)}>{l === 'all' ? 'All lines' : `Line ${l}`}</button>)}
          <select className="ml-2 h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={blocked} onChange={(e) => setBlocked(e.target.value)} aria-label="Blocked models">
            <option value="open">In use (not blocked)</option><option value="blocked">Blocked only</option><option value="all">All, blocked too</option>
          </select>
          <label className="ml-2 inline-flex items-center gap-1 text-fs-13"><input type="checkbox" checked={allCols} onChange={(e) => setAllCols(e.target.checked)} /> All DB columns</label>
          <span className="relative ml-auto"><Search size={13} className="absolute left-2 top-2.5 text-slate-400" aria-hidden />
            <input className="h-8 w-64 rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" placeholder="Search model / code / SAP code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['all', 'same', 'similar', 'linked', 'inactive', 'none'].map((k) => (k === 'all' || cnt[k]) && (
            <button key={k} type="button" aria-pressed={mf === k} onClick={() => setMf(k)} className={`h-7 rounded-md px-2 text-fs-12 font-bold ${mf === k ? 'bg-[#1F3864] text-white' : k === 'all' ? 'border border-slate-300 bg-white text-slate-700' : MATCH[k][1]}`}>
              {k === 'all' ? `All ${nf(inLine.length)}` : `${MATCH[k][0]} ${nf(cnt[k])}`}</button>
          ))}
          <span className="ml-auto self-center text-fs-12 text-slate-500">{nf(shown.length)} shown</span>
        </div>
        <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 600 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Live DB models">
            <thead><tr>{['Line', ...cols.map((c) => LABEL[c] || c), 'Match', 'Master model', 'SAP code', 'CT', 'PCS/HR', ''].map((h, i) => (
              <th key={`${h}${i}`} className="whitespace-nowrap border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]" style={{ position: 'sticky', top: 0, zIndex: 1 }}>{h}</th>))}</tr></thead>
            <tbody>
              {shown.slice(0, 1500).map((r, i) => (
                <tr key={`${r.line}|${r.MMId}|${i}`} className={`border-b border-slate-100 ${r.blocked ? 'text-slate-400' : ''} ${i % 2 ? 'bg-slate-50/60' : ''}`} data-match={r.match}>
                  <td className="px-2 py-1 font-bold">L{r.line}</td>
                  {cols.map((c) => <td key={c} className={`whitespace-nowrap px-2 py-1 ${c === 'Model' ? 'font-bold' : c === 'ModelCode' || c === 'MMId' ? 'font-mono text-fs-12' : ''}`}>{c === 'BlockStatus' ? (r.blocked ? 'Blocked' : '') : fmt(r[c])}</td>)}
                  <td className="px-2 py-1"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-extrabold ${MATCH[r.match][1]}`}>{MATCH[r.match][0]}</span></td>
                  <td className="px-2 py-1 font-semibold">{r.hit?.model || <span className="text-slate-400">—</span>}</td>
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-fs-12">{r.hit?.code || ''}</td>
                  <td className="px-2 py-1 text-right font-mono">{r.hit && r.hit.active !== false ? r.hit.cycle : ''}</td>
                  <td className="px-2 py-1 text-right font-mono">{r.hit?.pcsHr ?? ''}</td>
                  <td className="whitespace-nowrap px-2 py-1">
                    <button type="button" className="inline-flex items-center gap-0.5 rounded border border-violet-300 px-1.5 text-fs-11 font-bold text-violet-800 hover:bg-violet-50" onClick={() => setLink(r)} data-testid="lm-link"><Link2 size={11} aria-hidden />{r.how === 'linked' ? 'Change' : 'Link'}</button>
                    {r.how === 'linked' && <button type="button" title="Remove the hand link" aria-label="Remove the hand link" className="ml-1 rounded border border-slate-300 px-1 text-slate-500 hover:bg-slate-50" onClick={() => doLink(r, '')}><Unlink size={11} aria-hidden /></button>}
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={cols.length + 7} className="px-3 py-3 text-slate-500">{busy ? 'Reading the line databases…' : 'No model here.'}</td></tr>}
            </tbody>
          </table>
        </div>
        {shown.length > 1500 && <p className="text-fs-12 text-slate-500">First 1,500 rows shown — narrow it with the filters, or take the Excel (it has all {nf(shown.length)}).</p>}
      </div>
      {link && <LinkDialog row={link} master={master || []} onClose={() => setLink(null)} onPick={(id) => doLink(link, id)} />}
    </div>
  );
}

function LinkDialog({ row, master, onClose, onPick }) {
  const [q, setQ] = useState(String(row.Model || '').slice(0, 8));
  const list = useMemo(() => {
    const k = an(q); if (k.length < 2) return [];
    return master.filter((m) => an(m.code).includes(k) || an(m.model).includes(k) || an(m.desc).includes(k))
      .sort((a, b) => (a.active === false) - (b.active === false) || an(a.model).length - an(b.model).length).slice(0, 60);
  }, [q, master]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/70 p-4" role="dialog" aria-modal="true" aria-label="Link to a master row">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col gap-2 rounded-xl bg-white p-4 shadow-xl">
        <div className="flex items-start gap-2">
          <div><b className="text-fs-15 text-[#1F3864]">Link the line model to its master row</b>
            <div className="text-fs-13 text-slate-600">Line {row.line} · <b>{row.Model}</b> · {row._Company} · code {row.ModelCode}</div></div>
          <button type="button" className="ml-auto rounded p-1 hover:bg-slate-100" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <input autoFocus className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" placeholder="SAP code, model or description of the master" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the master" />
        <div className="overflow-auto rounded border border-slate-200">
          <table className="w-full text-fs-13">
            <thead><tr>{['SAP code', 'Model', 'Company', 'CT', 'Status', ''].map((h) => <th key={h} className="sticky top-0 bg-slate-100 px-2 py-1 text-left text-fs-12">{h}</th>)}</tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} className="border-t border-slate-100">
                  <td className="px-2 py-1 font-mono text-fs-12">{m.code}</td><td className="px-2 py-1 font-bold">{m.model}</td><td className="px-2 py-1">{m.company}</td>
                  <td className="px-2 py-1 font-mono">{m.active === false ? '' : m.cycle}</td><td className="px-2 py-1">{m.active === false ? 'Inactive' : 'Active'}</td>
                  <td className="px-2 py-1"><button type="button" className="rounded bg-[#1F3864] px-2 py-0.5 text-fs-12 font-bold text-white" onClick={() => onPick(m.id)}>Link</button></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={6} className="px-2 py-3 text-slate-500">Type at least 2 letters of the SAP code or the model.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-fs-11 text-slate-500">The link is kept on the master row (the line&apos;s name for it). A name is linked to one master row only; linking it again moves it.</p>
      </div>
    </div>
  );
}
