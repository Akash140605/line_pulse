import React, { useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import Popup from './Popup';
import { api } from '../api';
import { putKpiSetup } from '../hooks/useKpiSetup';
import { readSheetFile } from '../utils/sheetRead';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { spareIn, pmIn } from '../utils/mnt';
import { codeOf } from '../utils/mntSap';
import { serverToday } from '../utils/serverTime';

/**
 * 28-12-2026 (plant: "spare parts me excel export import ka option"): Export = the list as it is now, also the format to fill; Import shows
 * what is new / changed / wrong before anything is saved. kind 'spares' (with today's stock) or 'pm' (the PM plan).
 */
const NAVY = '#1F3864'; const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold disabled:opacity-40';
const ST = { new: ['New', '#15803D', '#F0FDF4'], upd: ['Change', '#1D4ED8', '#EFF6FF'], same: ['No change', '#64748B', '#fff'], bad: ['Not taken', '#B91C1C', '#FEF2F2'] };
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');

export default function MntExcel({ kind, list, stock = null, machines = [], line = 1, onDone }) {
  const sp = kind === 'spares'; const ref = useRef(null); const [plan, setPlan] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [file, setFile] = useState('');
  const out = () => {
    const H = sp ? ['Code', 'Spare part', 'Machine', 'Minimum stock', 'Unit', 'Stock now'] : ['Machine', 'Machine name', 'PM task', 'Every (days)', 'First due']; const nm = Object.fromEntries(machines.map((m) => [m.code, m.name]));
    const body = list.map((x) => (sp ? [{ v: x.code, s: 'text' }, { v: x.name, s: 'textBold' }, { v: x.machine || '', s: 'text' }, { v: Number(x.min) || 0, s: 'int' }, { v: x.uom || '', s: 'center' }, { v: stock?.get(x.code)?.stock ?? '', s: 'int' }]
      : [{ v: x.machine, s: 'textBold' }, { v: nm[x.machine] || '', s: 'text' }, { v: x.task, s: 'text' }, { v: Number(x.freqDays) || '', s: 'int' }, { v: dmy(x.from), s: 'center' }]));
    const how = sp ? [['Spare part', 'Name of the part. A known part is found by Code, else by the name.'], ['Code', 'Leave empty for a new part — it gets one.'], ['Minimum stock', 'At or below this the part is red.'], ['Stock now', 'Counted stock of today. Empty = no count.'], ['Empty cell', 'Keeps what is there.'], ['Example', 'Bearing 6204 · minimum 4 · pc · stock 10']]
      : [['Machine', 'The code or the name of the machine (sheet Machines). A machine that is not there may be written too.'], ['PM task', 'What is done, e.g. Greasing.'], ['Every (days)', '7 = every week, 30 = every month.'], ['First due', 'As 28-12-2026. Empty = today.']];
    downloadXlsx(buildXlsx([{ name: sp ? 'Spare parts' : 'PM plan', freezeRow: 1, headerRow: 1, cols: (sp ? [22, 36, 24, 15, 10, 12] : [18, 36, 34, 13, 14]).map((width) => ({ width })), rows: [H.map((v) => ({ v, s: 'head' })), ...body] },
      { name: 'How to fill', cols: [{ width: 18 }, { width: 90 }], rows: how.map(([a, b]) => [{ v: a, s: 'textBold' }, { v: b, s: 'text' }]) },
      ...(machines.length ? [{ name: 'Machines', cols: [{ width: 20 }, { width: 44 }, { width: 8 }], rows: [['Code', 'Machine', 'Line'].map((v) => ({ v, s: 'head' })), ...machines.map((m) => [{ v: m.code, s: 'textBold' }, { v: m.name, s: 'text' }, { v: m.line || '', s: 'center' }])] }] : [])]), sp ? 'Spare parts.xlsx' : 'PM plan.xlsx');
  };
  const read = async (f) => {
    if (!f) return; setErr(''); setFile(f.name); setPlan(null);
    try { const rows = await readSheetFile(f); const p = sp ? spareIn(rows, list, stock, codeOf) : pmIn(rows, list, machines, serverToday()); if (!p || !p.rows.length) setErr(`Nothing found in ${f.name}. Press Export, fill that sheet and import it.`); setPlan(p || { rows: [] }); }
    catch (e) { setErr(`${f.name}: ${e.message || e}`); setPlan({ rows: [] }); }
    if (ref.current) ref.current.value = '';
  };
  const n = (k) => (plan?.rows || []).filter((r) => r.st === k).length; const take = n('new') + n('upd');
  const put = async () => {
    setBusy(true); setErr('');
    try {
      const j = await api.saveKpiMaster(sp ? 'spareparts' : 'pmplan', plan.list); putKpiSetup(j.setup);
      if (sp) for (let i = 0; i < plan.counts.length; i += 100) await api.saveKpiRecs('spares', plan.counts.slice(i, i + 100).map((c) => ({ date: serverToday(), line: Number(line) || 1, part: c.part, stock: c.stock, move: 'Count' })));
      setPlan(null); onDone?.(`${file}: ${n('new')} new, ${n('upd')} changed${n('bad') ? `, ${n('bad')} not taken` : ''}. Saved.`, j.setup);
    } catch (e) { setErr(`Not saved: ${e.message}`); }
    setBusy(false);
  };
  const th = { position: 'sticky', top: 0, background: NAVY, color: '#fff' };
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <input ref={ref} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => read(e.target.files?.[0])} data-testid={`mx-${kind}-file`} />
      <button type="button" onClick={out} data-lp-xl="keep" className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} title="The list as it is now — also the format to fill" data-testid={`mx-${kind}-out`}><Download size={14} aria-hidden /> Export</button>
      <button type="button" onClick={() => ref.current?.click()} data-lp-xl="keep" className={`${btn} border-transparent text-white`} style={{ background: '#15803D' }} data-testid={`mx-${kind}-in`}><Upload size={14} aria-hidden /> Import</button>
      {plan && <Popup onClose={() => setPlan(null)} label="Import Excel" width={900}><div data-testid={`mx-${kind}-pop`}>
        <div className="mb-2 flex items-center gap-2"><b className="text-fs-16" style={{ color: NAVY }}>{sp ? 'Spare parts' : 'PM plan'} — {file}</b><button type="button" onClick={() => setPlan(null)} aria-label="Close" className="ml-auto text-slate-400 hover:text-slate-700"><X size={18} /></button></div>
        {err && <p role="alert" className="mb-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-900">{err}</p>}
        {plan.rows.length > 0 && <><div className="mb-2 flex flex-wrap gap-2 text-fs-13 font-bold">{Object.entries(ST).filter(([k]) => n(k)).map(([k, [l, c]]) => <span key={k} style={{ color: c }}>{l} {n(k)}</span>)}</div>
          <div className="overflow-auto border border-slate-200" style={{ maxHeight: '50vh' }}><table className="w-full border-collapse text-fs-13"><thead><tr>{(sp ? ['Row', 'Status', 'Spare part', 'Machine', 'Minimum', 'Stock', 'What changes'] : ['Row', 'Status', 'Machine', 'PM task', 'Every', 'First due', 'What changes']).map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left text-fs-12 font-bold" style={th}>{h}</th>)}</tr></thead>
            <tbody>{plan.rows.slice(0, 500).map((r) => <tr key={r.row} className="border-b border-slate-100" style={{ background: ST[r.st][2] }}><td className="px-2 py-1 font-mono text-slate-500">{r.row}</td><td className="whitespace-nowrap px-2 py-1 font-bold" style={{ color: ST[r.st][1] }}>{ST[r.st][0]}</td>
              {(sp ? [r.item.name || r.item.code, r.item.machine, r.item.min, r.stock ?? '—'] : [r.item.machine, r.item.task, r.item.freqDays ? `${r.item.freqDays} days` : '—', dmy(r.item.from)]).map((v, i) => <td key={i} className="px-2 py-1">{v ?? '—'}</td>)}<td className="px-2 py-1 text-fs-12" style={{ color: r.st === 'bad' ? '#B91C1C' : undefined }}>{r.why}</td></tr>)}</tbody></table></div></>}
        <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setPlan(null)} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button><button type="button" disabled={busy || !take} onClick={put} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid={`mx-${kind}-put`}>{busy ? 'Saving…' : `Put in ${take}`}</button></div>
      </div></Popup>}
    </span>);
}
