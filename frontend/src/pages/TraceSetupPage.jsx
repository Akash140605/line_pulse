import React, { useEffect, useMemo, useState } from 'react';
import { Save, Plus, Trash2, RotateCcw, Copy, ListChecks } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { MES_LABEL, TEST_LABEL, PART_LABEL } from '../utils/traceUi';

/**
 * Traceability setup (08-12-2026, admin) — the masters of unit traceability:
 *   Stations         every MP of the line layout: zone, MP, stage, task, CT, MES step (QR / part scan / marriage / test /
 *                    transfer / rework / label / pack), what it scans or tests, the stations it needs before (interlock), devices
 *   Child parts      which part QR fits which model (poka-yoke): prefixes "1MD,1VS" or a regex "/^SP\d+$/"
 *   Labels           MRP ₹, BEE star and capacity per model (MP50 / MP57)
 *   Escalation       who is called for an andon, level 1 at once, level 2 after n min, level 3 …
 *   Rules            strict part check, strict plan check, n NG in an hour → Quality call, FG serial prefix
 */
const TABS = [['stations', 'Stations'], ['parts', 'Child parts'], ['labels', 'Labels (MRP / BEE)'], ['esc', 'Escalation matrix'], ['rules', 'Rules']];
const cell = 'h-9 w-full rounded-md border border-slate-300 bg-white px-1.5 text-fs-13';
const th = 'px-1.5 py-2 text-left text-fs-12 font-bold whitespace-nowrap';
const listTxt = (a) => (a || []).join(', ');
const txtList = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

export default function TraceSetupPage() {
  const me = useAuth();
  const [tab, setTab] = useState('stations');
  const [data, setData] = useState(null);
  const [enums, setEnums] = useState({});
  const [line, setLine] = useState(2);
  const [draft, setDraft] = useState(null);   // { stations, parts, labels, esc, rules }
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const read = async () => {
    try { const j = await api.traceSetup(); setData(j.setup); setEnums(j.enums); setDraft(structuredClone(j.setup)); }
    catch (x) { setMsg(`Not read: ${x.message}`); }
  };
  useEffect(() => { read(); }, []);
  const lines = useMemo(() => [...new Set([1, 2, 3, 4, ...(draft?.stations || []).map((s) => s.line)])].sort((a, b) => a - b), [draft]);
  if (me && me.role !== 'admin') return <p className="rounded-lg bg-amber-50 p-3 font-semibold text-amber-900">Only the admin changes the traceability setup.</p>;
  if (!draft) return <p className="p-4 text-slate-600">{msg || 'Reading the traceability setup…'}</p>;

  const dirty = JSON.stringify(draft[tab]) !== JSON.stringify(data[tab]);
  const save = async () => {
    setBusy(true); setMsg('');
    try { const j = await api.saveTraceSetup({ [tab]: draft[tab] }); setData(j.setup); setDraft((d) => ({ ...d, [tab]: structuredClone(j.setup[tab]) })); setMsg('Saved.'); }
    catch (x) { setMsg(`Not saved: ${x.message}`); } finally { setBusy(false); }
  };
  const layout = async (from = 0) => {
    if (!window.confirm(from ? `Replace the stations of Line ${line} with a copy of Line ${from}?` : `Replace the stations of Line ${line} with the C8 layout (104 stations)?`)) return;
    setBusy(true); setMsg('');
    try { const j = await api.traceLayout(line, from); setData(j.setup); setDraft(structuredClone(j.setup)); setMsg(from ? `Line ${line} = copy of Line ${from}.` : `Line ${line} = C8 layout.`); }
    catch (x) { setMsg(`Not done: ${x.message}`); } finally { setBusy(false); }
  };
  const setRows = (k, rows) => { setMsg(''); setDraft((d) => ({ ...d, [k]: rows })); };
  const upd = (k, i, patch) => setRows(k, draft[k].map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const del = (k, i) => setRows(k, draft[k].filter((_, j) => j !== i));
  const stIdx = draft.stations.map((s, i) => [s, i]).filter(([s]) => s.line === line);

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Traceability setup">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 flex items-center gap-2 text-fs-20 font-extrabold text-dixon-navy"><ListChecks size={20} aria-hidden /> Traceability setup</h1>
        {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`h-9 rounded-md border px-3 text-fs-13 font-bold ${tab === k ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>)}
        <span className="ml-auto" />
        {dirty && <span className="text-fs-13 font-bold text-amber-700">Unsaved changes</span>}
        {tab !== 'rules' || dirty ? <button type="button" disabled={busy || !dirty} onClick={save} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-dixon-navy px-4 text-fs-13 font-bold text-white disabled:opacity-40"><Save size={15} aria-hidden /> Save</button> : null}
      </div>
      {msg && <p role="status" className={`text-fs-14 font-bold ${/not /i.test(msg) ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</p>}

      {tab === 'stations' && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-fs-13">
            <span className="font-bold text-slate-700">Line</span>
            {lines.map((l) => <button key={l} type="button" onClick={() => setLine(l)} className={`h-8 rounded-md border px-3 font-bold ${line === l ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-slate-300 bg-white'}`}>Line {l} · {draft.stations.filter((s) => s.line === l).length}</button>)}
            <button type="button" disabled={busy} onClick={() => layout(0)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 font-bold text-slate-700"><RotateCcw size={14} aria-hidden /> Load C8 layout</button>
            {lines.filter((l) => l !== line && draft.stations.some((s) => s.line === l)).map((l) => <button key={l} type="button" disabled={busy} onClick={() => layout(l)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 font-bold text-slate-700"><Copy size={14} aria-hidden /> Copy from Line {l}</button>)}
            <span className="text-slate-500">{stIdx.filter(([s]) => s.mes !== 'NONE').length} MES stations · interlock "MAIN-MP33|MAIN-MP34" = either</span>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-fs-13" aria-label={`Stations of Line ${line}`}>
              <thead className="bg-[#1F3864] text-white"><tr>
                <th className={th}>Seq</th><th className={th}>Zone</th><th className={th}>MP</th><th className={th}>Stage</th><th className={th}>Task</th><th className={th}>CT s</th>
                <th className={th}>MES step</th><th className={th}>Scans / tests</th><th className={th}>Needs before (interlock)</th><th className={th}>Devices</th><th className={th}>On</th><th className={th} />
              </tr></thead>
              <tbody>
                {stIdx.map(([s, i]) => (
                  <tr key={i} className={`border-b border-slate-100 ${s.mes !== 'NONE' ? 'bg-blue-50/40' : ''}`}>
                    <td className="px-1 py-1"><input className={`${cell} w-14 text-right`} type="number" value={s.seq} onChange={(e) => upd('stations', i, { seq: Number(e.target.value) })} /></td>
                    <td className="px-1"><select className={`${cell} w-20`} value={s.zone} onChange={(e) => upd('stations', i, { zone: e.target.value })}>{(enums.zones || []).map((z) => <option key={z}>{z}</option>)}</select></td>
                    <td className="px-1"><input className={`${cell} w-16 font-bold`} value={s.mp} onChange={(e) => upd('stations', i, { mp: e.target.value.toUpperCase() })} /></td>
                    <td className="px-1"><input className={`${cell} min-w-[130px]`} value={s.stage} onChange={(e) => upd('stations', i, { stage: e.target.value })} /></td>
                    <td className="px-1"><input className={`${cell} min-w-[220px]`} value={s.task} onChange={(e) => upd('stations', i, { task: e.target.value })} /></td>
                    <td className="px-1"><input className={`${cell} w-16 text-right`} type="number" step="0.1" value={s.ct} onChange={(e) => upd('stations', i, { ct: e.target.value })} /></td>
                    <td className="px-1"><select className={`${cell} w-32`} value={s.mes} onChange={(e) => upd('stations', i, { mes: e.target.value })}>{(enums.mes || []).map((m) => <option key={m} value={m}>{MES_LABEL[m] || m}</option>)}</select></td>
                    <td className="px-1">
                      {s.mes === 'SCAN' && <select className={`${cell} w-32`} value={s.part} onChange={(e) => upd('stations', i, { part: e.target.value })}><option value="">—</option>{(enums.parts || []).map((p) => <option key={p} value={p}>{PART_LABEL[p] || p}</option>)}</select>}
                      {s.mes === 'MARRY' && <select className={`${cell} w-32`} value={s.part} onChange={(e) => upd('stations', i, { part: e.target.value })}><option value="">—</option>{['TUB+BASE', 'CT', 'CP'].map((p) => <option key={p}>{p}</option>)}</select>}
                      {s.mes === 'QR_GEN' && <select className={`${cell} w-24`} value={s.gen} onChange={(e) => upd('stations', i, { gen: e.target.value })}><option value="">—</option>{(enums.kinds || []).map((p) => <option key={p}>{p}</option>)}</select>}
                      {s.mes === 'TEST' && <select className={`${cell} w-36`} value={s.test} onChange={(e) => upd('stations', i, { test: e.target.value })}><option value="">—</option>{(enums.tests || []).map((p) => <option key={p} value={p}>{TEST_LABEL[p] || p}</option>)}</select>}
                    </td>
                    <td className="px-1"><input className={`${cell} min-w-[160px] font-mono`} value={listTxt(s.requires)} onChange={(e) => upd('stations', i, { requires: txtList(e.target.value.toUpperCase()) })} placeholder="MAIN-MP27, …" /></td>
                    <td className="px-1"><input className={`${cell} min-w-[160px]`} value={listTxt(s.devices)} onChange={(e) => upd('stations', i, { devices: txtList(e.target.value) })} /></td>
                    <td className="px-1 text-center"><input type="checkbox" className="h-5 w-5" checked={s.on} onChange={(e) => upd('stations', i, { on: e.target.checked })} aria-label={`${s.code} on`} /></td>
                    <td className="px-1"><button type="button" onClick={() => del('stations', i)} aria-label={`Remove ${s.zone}-${s.mp}`} className="grid h-9 w-9 place-items-center rounded-md text-red-700 hover:bg-red-50"><Trash2 size={15} aria-hidden /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => setRows('stations', [...draft.stations, { line, zone: 'MAIN', mp: '', stage: '', seq: (stIdx.at(-1)?.[0].seq || 0) + 10, task: '', ct: 0, mes: 'NONE', part: '', gen: '', test: '', requires: [], devices: [], on: true }])}
            className="inline-flex h-9 w-fit items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><Plus size={14} aria-hidden /> Add station</button>
        </section>
      )}

      {tab === 'parts' && (
        <RowsTable k="parts" rows={draft.parts} setRows={setRows} upd={upd} del={del}
          help="The QR of a child part must start with one of the prefixes (comma separated) or match the regex. Without a rule a part is accepted unchecked (Rules → strict part check refuses it)."
          cols={[['model', 'Model (as in the Assembly plan)', 'min-w-[220px]'], ['part', 'Part', 'w-40', (enums.parts || []).filter((p) => p !== 'MODEL')], ['pattern', 'Prefixes or /regex/', 'min-w-[200px] font-mono'], ['partNo', 'Part no. (note)', 'w-40']]}
          blank={{ model: '', part: 'SPIN_TIMER', pattern: '', partNo: '' }} />
      )}
      {tab === 'labels' && (
        <RowsTable k="labels" rows={draft.labels} setRows={setRows} upd={upd} del={del}
          help="Printed on the BEE label / silver sticker (MP50) and the MRP label (MP57)."
          cols={[['model', 'Model', 'min-w-[240px]'], ['mrp', 'MRP ₹', 'w-32 text-right', null, 'number'], ['bee', 'BEE star', 'w-24'], ['capacity', 'Capacity', 'w-28']]}
          blank={{ model: '', mrp: '', bee: '', capacity: '' }} />
      )}
      {tab === 'esc' && (
        <RowsTable k="esc" rows={draft.esc} setRows={setRows} upd={upd} del={del}
          help="An andon call (operator button, or automatic after repeated NG) goes to level 1 at once, then to the next level when it is still open after its minutes. Line 0 = every line; a row for one line wins."
          cols={[['type', 'Call type', 'w-36', enums.andon || []], ['level', 'Level', 'w-20 text-right', null, 'number'], ['afterMin', 'After min', 'w-24 text-right', null, 'number'], ['name', 'Name', 'min-w-[160px]'], ['role', 'Role', 'min-w-[180px]'], ['phone', 'Phone', 'w-36'], ['line', 'Line (0 = all)', 'w-24 text-right', null, 'number']]}
          blank={{ type: 'Production', level: 1, afterMin: 0, name: '', role: '', phone: '', line: 0 }} />
      )}
      {tab === 'rules' && (
        <section className="flex max-w-2xl flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-fs-14">
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={draft.rules.strictParts} onChange={(e) => setRows('rules', { ...draft.rules, strictParts: e.target.checked })} />
            <span><b>Strict part check</b> — a part with no rule for its model is refused (off: accepted and marked "not checked").</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={draft.rules.strictPlan} onChange={(e) => setRows('rules', { ...draft.rules, strictPlan: e.target.checked })} />
            <span><b>Strict plan check</b> — a QR / barcode is generated only for a model in today's plan (the sub-assembly plan of the Supervisor desk, else the Assembly plan of the line).</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={!!draft.rules.stopAtPlan} onChange={(e) => setRows('rules', { ...draft.rules, stopAtPlan: e.target.checked })} />
            <span><b>Stop at plan</b> — no more QR / barcode for a model once its plan of the day is made (the supervisor raises the plan).</span></label>
          <label className="flex items-center gap-2"><span className="font-bold">NG in one hour at one station that call Quality (0 = off)</span>
            <input type="number" min="0" max="50" className={`${cell} w-20 text-right`} value={draft.rules.ngRepeat} onChange={(e) => setRows('rules', { ...draft.rules, ngRepeat: Number(e.target.value) })} /></label>
          <label className="flex items-center gap-2"><span className="font-bold">FG serial prefix</span>
            <input className={`${cell} w-32 font-mono uppercase`} value={draft.rules.fgPrefix} onChange={(e) => setRows('rules', { ...draft.rules, fgPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) })} /></label>
          <button type="button" disabled={busy || !dirty} onClick={save} className="inline-flex h-10 w-fit items-center gap-1.5 rounded-md bg-dixon-navy px-4 font-bold text-white disabled:opacity-40"><Save size={15} aria-hidden /> Save rules</button>
        </section>
      )}
    </div>
  );
}

function RowsTable({ k, rows, setRows, upd, del, cols, blank, help }) {
  return (
    <section className="flex flex-col gap-2">
      <p className="text-fs-13 text-slate-600">{help}</p>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-fs-13">
          <thead className="bg-[#1F3864] text-white"><tr>{cols.map(([c, l]) => <th key={c} className={th}>{l}</th>)}<th className={th} /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-slate-100">
                {cols.map(([c, l, w, opts, type]) => (
                  <td key={c} className="px-1 py-1">
                    {opts ? <select className={`${cell} ${w}`} value={r[c] ?? ''} aria-label={`${l} row ${i + 1}`} onChange={(e) => upd(k, i, { [c]: e.target.value })}>{opts.map((o) => <option key={o} value={o}>{PART_LABEL[o] || o}</option>)}</select>
                      : <input className={`${cell} ${w}`} type={type || 'text'} value={r[c] ?? ''} aria-label={`${l} row ${i + 1}`} onChange={(e) => upd(k, i, { [c]: type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value })} />}
                  </td>
                ))}
                <td className="px-1"><button type="button" onClick={() => del(k, i)} aria-label={`Remove row ${i + 1}`} className="grid h-9 w-9 place-items-center rounded-md text-red-700 hover:bg-red-50"><Trash2 size={15} aria-hidden /></button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={cols.length + 1} className="px-3 py-4 text-center text-slate-500">No rows yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => setRows(k, [...rows, { ...blank }])} className="inline-flex h-9 w-fit items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold text-slate-700"><Plus size={14} aria-hidden /> Add row</button>
    </section>
  );
}
