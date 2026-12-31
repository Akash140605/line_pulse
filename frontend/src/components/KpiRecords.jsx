import DateField from './DateField';
import React, { useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Save, X, FileSpreadsheet } from 'lucide-react';
import { api } from '../api';
import { dmy } from './OleParts';
import { exportPanel } from '../utils/domExcel';

/**
 * 05-12-2026: the entries of a KPI page (one list of backend KPI_COLLECTIONS) — a form built from the schema the server
 * sends (the server checks the same fields), every choice a dropdown: shift, station, machine, operator and spare from
 * the masters of KPI setup, model from the MES models, line from the login's lines.
 */
export const inpCls = 'h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-fs-14 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500';

/** the choices of a picker field: [[value, label]] */
export function pickOptions(f, { masters = {}, models = [], lines = [], line = '' } = {}) {
  const byLine = (rows) => (rows || []).filter((r) => !r.line || !line || String(r.line) === String(line));
  switch (f.type) {
    case 'select': return (f.opts || []).map((o) => [o, o]);
    case 'shift': return (masters.shifts || []).map((s) => [s.code, `${s.code} (${s.start}–${s.end})`]);
    case 'station': return byLine(masters.stations).map((s) => [s.code, `${s.code} — ${s.name}`]);
    case 'machine': return byLine(masters.machines).map((s) => [s.code, `${s.code} — ${s.name}`]);
    case 'operator': return byLine(masters.operators).map((s) => [s.code, `${s.code} — ${s.name}`]);
    case 'spare': return (masters.spareparts || []).map((s) => [s.code, `${s.code} — ${s.name}`]);
    case 'model': return models.map((m) => [m, m]);
    case 'line': return lines.map((l) => [String(l), `Line ${l}`]);
    default: return null;
  }
}

const MASTER_OF = { shift: 'Shifts', station: 'Stations', machine: 'Machines / equipment', operator: 'Operators & skill matrix', spare: 'Critical spares' };

/** one input of a field */
export function FieldInput({ f, value, onChange, ctx, label }) {
  const v = value ?? '';
  const opts = pickOptions(f, ctx);
  const aria = label || f.label;
  if (opts) {
    const has = v === '' || opts.some(([o]) => String(o) === String(v));
    return (
      <select aria-label={aria} value={v} onChange={(e) => onChange(e.target.value)} className={inpCls} title={!opts.length && MASTER_OF[f.type] ? `No ${MASTER_OF[f.type].toLowerCase()} yet — the admin adds them in KPI setup → Masters` : undefined}>
        <option value="">{opts.length ? `${f.label}…` : MASTER_OF[f.type] ? `No ${MASTER_OF[f.type].toLowerCase()} in KPI setup` : '—'}</option>
        {opts.map(([o, t]) => <option key={o} value={o}>{t}</option>)}
        {!has && <option value={v}>{v}</option>}
      </select>
    );
  }
  const type = f.type === 'int' || f.type === 'num' ? 'number' : f.type === 'time' ? 'time' : f.type === 'date' ? 'date' : 'text';
  return <input type={type} aria-label={aria} value={v} step={f.type === 'num' ? 'any' : f.type === 'int' ? '1' : undefined} min={type === 'number' ? 0 : undefined} max={f.max} maxLength={type === 'text' ? 200 : undefined}
    inputMode={type === 'number' ? 'decimal' : undefined} onChange={(e) => onChange(e.target.value)} className={`${inpCls} ${type === 'number' ? 'text-right font-mono' : ''}`} />;
}

/** a field's value as text in a table (the master's name beside its code) */
export function fieldText(f, v, masters = {}) {
  if (v == null || v === '') return '';
  const m = { station: masters.stations, machine: masters.machines, operator: masters.operators, spare: masters.spareparts }[f.type];
  const hit = m ? m.find((r) => String(r.code) === String(v)) : null;
  if (hit) return `${v} — ${hit.name}`;
  if (f.type === 'num' || f.type === 'int') return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
  return String(v);
}

/** a field left empty that is needed */
export const missing = (fields, row) => fields.filter((f) => f.req && (row[f.k] == null || String(row[f.k]).trim() === ''));

export default function KpiRecords({ coll, def, rows, setRows, canFill, lines, masters, models, defDate, title, compact = false }) {
  const [form, setForm] = useState(null);   // { id?, date, line, …fields } being written
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(false);
  const tblRef = useRef(null);
  const fields = def?.fields || [];
  const shown = useMemo(() => (more ? rows : rows.slice(0, 50)), [rows, more]);
  if (!def) return null;
  const ctx = { masters, models, lines, line: form?.line || '' };
  const start = (row = null) => { setMsg(''); setForm(row ? { ...row, line: String(row.line) } : { date: defDate, line: lines.length === 1 ? String(lines[0]) : '' }); };
  const save = async () => {
    const miss = [...(form.line ? [] : [{ label: 'Line' }]), ...missing(fields, form)];
    if (miss.length) { setMsg(`Please fill: ${miss.map((f) => f.label).join(', ')}`); return; }
    setBusy(true); setMsg('');
    try {
      const r = await api.saveKpiRec(coll, { ...form, line: Number(form.line) });
      setRows((list) => [r.row, ...list.filter((x) => x.id !== r.row.id)].sort((a, b) => `${b.date}${b.at || ''}`.localeCompare(`${a.date}${a.at || ''}`)));
      setForm(null); setMsg(`Saved (${dmy(r.row.date)}, Line ${r.row.line}).`);
    } catch (e) { setMsg(`Not saved: ${e.message}`); } finally { setBusy(false); }
  };
  const del = async (row) => {
    if (!window.confirm(`Remove this entry of ${dmy(row.date)}, Line ${row.line}?`)) return;
    setBusy(true); setMsg('');
    try { await api.delKpiRec(coll, row.id); setRows((list) => list.filter((x) => x.id !== row.id)); setMsg('Entry removed.'); }
    catch (e) { setMsg(`Not removed: ${e.message}`); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-[3px] border border-slate-200 bg-white" data-testid={`kpi-rec-${coll}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-fs-14 font-extrabold text-[#1F3864]">{title || def.label}</span>
        <span className="text-fs-12 font-semibold text-slate-500">{rows.length} {rows.length === 1 ? 'entry' : 'entries'} in this period</span>
        <span className="ml-auto flex items-center gap-2">
          {rows.length > 0 && <button type="button" onClick={() => exportPanel(tblRef.current, def.label, '')} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold text-slate-700 hover:bg-slate-50" aria-label={`Download ${def.label} as Excel`}><FileSpreadsheet size={14} aria-hidden /> Excel</button>}
          {canFill && !form && <button type="button" onClick={() => start()} data-testid={`kpi-add-${coll}`} className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-700 px-3 text-fs-13 font-bold text-white hover:bg-blue-800"><Plus size={14} aria-hidden /> Add entry</button>}
        </span>
      </div>
      {form && (
        <div className="border-b border-blue-200 bg-blue-50/40 p-3" role="group" aria-label={`${form.id ? 'Change' : 'New'} entry: ${def.label}`}>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
            <label className="flex flex-col gap-0.5 text-fs-12 font-bold text-slate-600">Date *
              <DateField aria-label="Date" value={form.date || ''} max={defDate} onChange={(e) => setForm((x) => ({ ...x, date: e.target.value }))} className={inpCls} /></label>
            <label className="flex flex-col gap-0.5 text-fs-12 font-bold text-slate-600">Line *
              <select aria-label="Line" value={form.line || ''} onChange={(e) => setForm((x) => ({ ...x, line: e.target.value }))} className={inpCls}>
                <option value="">Line…</option>{lines.map((l) => <option key={l} value={l}>Line {l}</option>)}
              </select></label>
            {fields.map((f) => (
              <label key={f.k} className="flex flex-col gap-0.5 text-fs-12 font-bold text-slate-600" style={f.k === 'note' || f.k === 'values' ? { gridColumn: 'span 2' } : undefined}>{f.label}{f.req ? ' *' : ''}
                <FieldInput f={f} value={form[f.k]} ctx={ctx} onChange={(v) => setForm((x) => ({ ...x, [f.k]: v }))} />
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={save} data-testid={`kpi-save-${coll}`} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-4 text-fs-14 font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Save size={15} aria-hidden /> {busy ? 'Saving…' : 'Save'}</button>
            <button type="button" disabled={busy} onClick={() => { setForm(null); setMsg(''); }} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-14 font-bold text-slate-700 hover:bg-slate-50"><X size={15} aria-hidden /> Cancel</button>
            <span className="text-fs-12 text-slate-500">* needed</span>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`px-3 py-1.5 text-fs-13 font-bold ${/^Not |Please/.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</p>}
      {rows.length === 0 ? (
        <p className="px-3 py-3 text-fs-13 text-slate-500">{canFill ? 'Nothing entered in this period yet — "Add entry" to start.' : 'Nothing entered in this period.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table ref={tblRef} className="w-full border-collapse text-fs-13" aria-label={def.label}>
            <thead>
              <tr className="bg-[#1F3864] text-left text-fs-12 text-white">
                <th className="px-2 py-1.5 font-bold whitespace-nowrap">Date</th><th className="px-2 py-1.5 font-bold">Line</th>
                {fields.map((f) => <th key={f.k} className={`px-2 py-1.5 font-bold whitespace-nowrap ${f.type === 'int' || f.type === 'num' ? 'text-right' : ''}`}>{f.label}</th>)}
                {!compact && <th className="px-2 py-1.5 font-bold">By</th>}
                {canFill && <th className="px-2 py-1.5" aria-label="Change" />}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 align-top hover:bg-slate-50">
                  <td className="px-2 py-1 font-mono whitespace-nowrap">{dmy(r.date)}</td><td className="px-2 py-1 font-bold whitespace-nowrap">L{r.line}</td>
                  {fields.map((f) => <td key={f.k} className={`px-2 py-1 ${f.type === 'int' || f.type === 'num' ? 'text-right font-mono' : ''} ${(f.k === 'result' && /NG|Fail/.test(r[f.k] || '')) || (f.k === 'posted' && r[f.k] === 'No') ? 'font-bold text-red-700' : ''}`}>{fieldText(f, r[f.k], masters)}</td>)}
                  {!compact && <td className="px-2 py-1 text-fs-12 text-slate-500 whitespace-nowrap">{r.by}</td>}
                  {canFill && (
                    <td className="px-1 py-1 whitespace-nowrap">
                      <button type="button" disabled={busy} onClick={() => start(r)} aria-label={`Change entry of ${dmy(r.date)} Line ${r.line}`} className="inline-grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-200"><Pencil size={14} aria-hidden /></button>
                      <button type="button" disabled={busy} onClick={() => del(r)} aria-label={`Remove entry of ${dmy(r.date)} Line ${r.line}`} className="inline-grid h-7 w-7 place-items-center rounded-md text-red-600 hover:bg-red-50"><Trash2 size={14} aria-hidden /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 50 && <button type="button" onClick={() => setMore((m) => !m)} className="m-2 text-fs-13 font-bold text-blue-700 hover:underline">{more ? 'Show the last 50' : `Show all ${rows.length}`}</button>}
        </div>
      )}
    </div>
  );
}
