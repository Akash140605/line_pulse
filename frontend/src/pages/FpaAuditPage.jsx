import React, { useEffect, useMemo, useState } from 'react';
import { FileText, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Download, FileCheck2, ListChecks, Save, ShieldCheck, Trash2, LayoutDashboard } from 'lucide-react';
import { api } from '../api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts';
import { serverToday, serverNow } from '../utils/serverTime';
import { nf, useOleData, useOleLines } from '../components/OleParts';
import { useAuth } from '../components/AuthGate';
import { FPA_POINTS, FPA_SLOTS, FPA_DOC, FPA_MUST, mustMissing } from '../utils/fpaTemplate';
import { MARKS, ROUND_TYPES, needsReading, slotOfHour, modelsBySlot, defaultType, roundResult, sheetSummary, ngRegister, docKey, fpaSheet } from '../utils/fpaAudit';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { sheetTable, printPages, pageOf, tableHtml } from '../utils/fpaPdf';

/**
 * FPA / LPA audit (14-12-2026, plant: "FPA LPA audit ka tab bnao iske base pe"; then: "easy UI, full responsive, checked by
 * ke liye proper sheet, phir ek jagah sab register type se download") — the Process audit check sheet DIX/WM/QAD/05 in three
 * parts:
 *   Fill audit           date, line, model (from the line's scans), round; one card per check point (OK / NG / NA, reading,
 *                        note), stage by stage, a bar at the bottom with the progress and Save round — works on a phone
 *   Check                the sheets waiting for "Checked by": the whole sheet in the plant's layout, NG in red, the
 *                        checker's note and Approve (admin / management)
 *   Register & download  every sheet of a period: rounds, compliance, NG, inspected / checked by; Excel of the register, the
 *                        NG register and all the sheets in the plant's layout
 * FPA / LPA rounds count in KPI 23 (api/fpa_audit.php).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1 text-left text-fs-12 font-bold';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-12 align-top';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
const MARK_STYLE = { OK: { background: '#16A34A', color: '#fff', border: '1px solid #15803D' }, NG: { background: '#DC2626', color: '#fff', border: '1px solid #B91C1C' }, NA: { background: '#64748B', color: '#fff', border: '1px solid #475569' } };
const SOFT = { OK: { background: '#DCFCE7', color: '#166534' }, NG: { background: '#FEE2E2', color: '#991B1B' }, NA: { background: '#F1F5F9', color: '#334155' } };
const RES_STYLE = { OK: { background: '#16A34A', color: '#fff' }, NG: { background: '#DC2626', color: '#fff' }, Open: { background: '#F59E0B', color: '#fff' } };
const slotsOf = (d) => (d?.slots && !Array.isArray(d.slots) ? d.slots : {});
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const shiftDays = (d, k) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const STAGES = [...new Map(FPA_POINTS.map((p) => [p.sno, { sno: p.sno, stage: p.stage, ids: FPA_POINTS.filter((q) => q.sno === p.sno).map((q) => q.id) }])).values()];
const inspectors = (d) => [...new Set(Object.values(slotsOf(d)).map((x) => x?.by).filter(Boolean))].join(', ');
const Pill = ({ r, children }) => <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-bold" style={RES_STYLE[r] || { background: '#E2E8F0' }}>{children}</span>;

/** the whole sheet as the plant writes it (read only): every round in its column, NG in red */
function SheetView({ doc }) {
  const slots = slotsOf(doc);
  const spans = useMemo(() => {
    const st = {}, pa = {};
    FPA_POINTS.forEach((p, i) => { const a = `${p.sno}`, b = `${p.sno}|${p.param}`; st[a] = st[a] || { first: i, n: 0 }; st[a].n += 1; pa[b] = pa[b] || { first: i, n: 0 }; pa[b].n += 1; });
    return { st, pa };
  }, []);
  return (
    <div className="overflow-x-auto" data-testid="fpa-sheetview">
      <table className="w-full border-collapse" style={{ minWidth: 980 }}>
        <thead>
          <tr><td colSpan={3} className={td}><b>MODEL</b> {doc.model}<br /><b>BRAND</b> {doc.brand || '—'}<br /><b>DATE</b> {dmy(doc.date)} · Line {doc.line}</td>
            <td colSpan={3} className={`${td} text-center`}><b className="text-fs-14">{FPA_DOC.title}</b><br />{FPA_DOC.company}</td>
            <td colSpan={2} className={td}><b>INSPECTED BY</b><br />{inspectors(doc) || '—'}</td>
            <td colSpan={2} className={td}><b>CHECKED BY</b><br />{doc.checkedBy ? `${doc.checkedBy} · ${String(doc.checkedAt || '').slice(0, 16)}` : <span className="text-amber-700">not checked</span>}</td>
            <td className={`${td} text-fs-11`}>{FPA_DOC.doc}<br />{FPA_DOC.rev}</td></tr>
          <tr>{['S.No', 'Resp.', 'Stage', 'Parameter', 'Specification', 'Method'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}
            {FPA_SLOTS.map((s) => <th key={s.k} className={`${th} text-center`} style={TH}>{s.label}{slots[s.k] && <span className="block text-fs-11 font-normal">{slots[s.k].type} · {slots[s.k].by}</span>}</th>)}</tr>
        </thead>
        <tbody>
          {FPA_POINTS.map((p, i) => {
            const st = spans.st[`${p.sno}`], pa = spans.pa[`${p.sno}|${p.param}`];
            return (
              <tr key={p.id}>
                {st.first === i && <><td rowSpan={st.n} className={`${td} text-center font-bold`}>{p.sno}</td><td rowSpan={st.n} className={td}>{p.resp}</td><td rowSpan={st.n} className={`${td} font-bold`}>{p.stage}</td></>}
                {pa.first === i && <td rowSpan={pa.n} className={td}>{p.param}</td>}
                <td className={td}>{p.spec}</td><td className={`${td} text-center`}>{p.method}</td>
                {FPA_SLOTS.map((s) => { const m = slots[s.k]?.marks?.[p.id]; return <td key={s.k} className={`${td} text-center font-bold`} style={m?.r ? SOFT[m.r] : undefined} title={m?.n || ''}>{m ? [m.r, m.v].filter(Boolean).join(' · ') : ''}{m?.n && <span className="block text-fs-11 font-normal">{m.n}</span>}</td>; })}
              </tr>
            );
          })}
          <tr><td colSpan={6} className={`${td} font-bold`}>Round result</td>
            {FPA_SLOTS.map((s) => { const x = roundResult(slots[s.k]); return <td key={s.k} className={`${td} text-center`}>{x.marked ? <Pill r={x.result}>{x.result} · {x.ok} OK · {x.ng} NG</Pill> : ''}</td>; })}</tr>
          <tr><td colSpan={11} className={td}><b>REMARKS - </b>{doc.remarks || ''}{doc.checkNote && <><br /><b>CHECKER'S NOTE - </b>{doc.checkNote}</>}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

/** Excel downloads: the sheets in the plant's layout (+ NG register), the register of sheets */
function downloadSheets(list, name) {
  const used = new Set();
  const sheets = list.map((d) => { const sh = fpaSheet({ ...d, slots: slotsOf(d), inspectedBy: inspectors(d) }); let n = sh.name, i = 2; while (used.has(n)) n = `${sh.name.slice(0, 28)} ${i++}`; used.add(n); return { ...sh, name: n }; });
  const ng = ngRegister(list.map((d) => ({ ...d, slots: slotsOf(d) })));
  const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
  sheets.unshift({ name: 'NG register', cols: [11, 6, 24, 14, 9, 6, 20, 30, 30, 14, 12, 26, 14].map((width) => ({ width })), freezeRow: 1,
    rows: [['Date', 'Line', 'Model', 'Round', 'Type', 'S.No', 'Stage', 'Parameter', 'Specification', 'Method', 'Reading', 'Note', 'By'].map(H), ...ng.map((r) => [dmy(r.date), r.line, r.model, r.slot, r.type, r.sno, r.stage, r.param, r.spec, r.method, r.reading, r.note, r.by].map(C))] });
  downloadXlsx(buildXlsx(sheets), name);
}
/** PDF (16-12-2026): the same plant-format sheets / register as print pages — "Save as PDF" in the print window */
function pdfSheets(list, title) {
  const pages = list.map((d) => pageOf(sheetTable(fpaSheet({ ...d, slots: slotsOf(d), inspectedBy: inspectors(d) }), 5)));
  const ng = ngRegister(list.map((d) => ({ ...d, slots: slotsOf(d) })));
  if (list.length > 1 || ng.length) pages.push(pageOf(`<h1>NG register</h1><p class="sub">${list.length} sheet(s) · ${ng.length} NG point(s)</p>${ng.length ? tableHtml(['Date', 'Line', 'Model', 'Round', 'Type', 'Stage', 'Parameter', 'Specification', 'Reading', 'Note', 'By'], ng.map((r) => [dmy(r.date), r.line, r.model, r.slot, r.type, r.stage, r.param, r.spec, r.reading, r.note, r.by])) : '<p class="sub">No NG point.</p>'}`));
  printPages(title, pages.join(''));
}
function pdfRegister(list, title, rng) {
  const rows = registerRows(list).map(({ d, x, rounds }) => [dmy(d.date), `Line ${d.line}`, d.model, ...rounds.map((r) => (r ? `${r.type} ${r.result} (${r.ok} OK / ${r.ng} NG)` : '')), x.compliance == null ? '' : `${(x.compliance * 100).toFixed(1)}%`, x.ng, inspectors(d), d.checkedBy || '', d.checkedBy ? 'Checked' : 'Pending']);
  printPages(title, pageOf(`<h1>Process audit register (FPA / LPA)</h1><p class="sub">${dmy(rng.from)} to ${dmy(rng.to)} · ${list.length} sheet(s) · ${FPA_DOC.doc}</p>${tableHtml(['Date', 'Line', 'Model', ...FPA_SLOTS.map((s) => s.label), 'Compliance', 'NG', 'Inspected by', 'Checked by', 'Status'], rows)}`));
}
function registerRows(list) {
  return list.map((d) => { const x = sheetSummary({ ...d, slots: slotsOf(d) }); return { d, x, rounds: FPA_SLOTS.map((s) => { const rd = slotsOf(d)[s.k]; return rd ? { type: rd.type, ...roundResult(rd) } : null; }) }; });
}
function downloadRegister(list, name) {
  const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
  const rows = registerRows(list).map(({ d, x, rounds }) => [dmy(d.date), `Line ${d.line}`, d.model, d.brand || '', ...rounds.map((r) => (r ? `${r.type} ${r.result} (${r.ok} OK / ${r.ng} NG)` : '')), x.compliance == null ? '' : `${(x.compliance * 100).toFixed(1)}%`, x.ng, inspectors(d), d.checkedBy || '', d.checkedAt ? String(d.checkedAt).slice(0, 16) : '', d.checkedBy ? 'Checked' : 'Pending', d.remarks || '', d.checkNote || ''].map(C));
  downloadXlsx(buildXlsx([{ name: 'Audit register', freezeRow: 1, cols: [11, 8, 24, 12, 20, 20, 20, 20, 20, 11, 6, 18, 16, 16, 10, 30, 30].map((width) => ({ width })),
    rows: [['Date', 'Line', 'Model', 'Brand', ...FPA_SLOTS.map((s) => s.label), 'Compliance', 'NG', 'Inspected by', 'Checked by', 'Checked at', 'Status', 'Remarks', "Checker's note"].map(H), ...rows] }]), name);
}

export default function FpaAuditPage() {
  const ALL = useOleLines();
  const me = useAuth() || {};
  const canFill = !!me.role && me.role !== 'tv' && me.role !== 'view';
  const canCheck = me.role === 'admin' || me.role === 'management';
  const today = serverToday();
  const nowH = (() => { try { return serverNow().getHours(); } catch { return new Date().getHours(); } })();
  const [mode, setMode] = useState('fill');
  const [date, setDate] = useState(today);
  const [line, setLine] = useState(ALL[0] || '1');
  const [model, setModel] = useState('');
  const [other, setOther] = useState('');
  // 15-12-2026 (plant: "other me hamare model master se hi model aaye"): the Model master's models to pick from
  const [mm, setMm] = useState([]);
  useEffect(() => { let on = true; api.modelMaster().then((j) => { if (!on) return; const m = new Map(); (j?.rows || []).forEach((r) => { const n = String(r?.model || '').trim(); if (n && !m.has(n.toUpperCase())) m.set(n.toUpperCase(), { model: n, company: String(r.company || '').trim() }); }); setMm([...m.values()]); }).catch(() => {}); return () => { on = false; }; }, []);
  const [slot, setSlot] = useState(slotOfHour(nowH));
  const [docs, setDocs] = useState([]);
  const [draft, setDraft] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState('');
  const [rng, setRng] = useState({ from: shiftDays(today, -30), to: today, line: 'all', status: 'all', q: '' });
  const [openKey, setOpenKey] = useState('');
  const [note, setNote] = useState('');

  // the line's scans of the day: the models in each round
  const D = useOleData({ start: date, end: date, ids: [line] });
  const L = (D.al?.lines || []).find((x) => String(x.line) === String(line));
  const MS = useMemo(() => {
    if (!L) return { day: [] };
    const names = new Map((L.models || []).map((m) => [String(m.mmId), m]));
    const byHour = new Map();
    for (const r of L.dhm || []) {
      if (r[0] !== date) continue;
      const m = names.get(String(r[2])) || { mmId: r[2], model: `#${r[2]}` };
      const h = byHour.get(r[1]) || { hour: r[1], models: [] };
      h.models.push({ mmId: m.mmId, model: m.model, company: m.company || m.companyTitle || '', quantity: r[3] });
      byHour.set(r[1], h);
    }
    return modelsBySlot([...byHour.values()]);
  }, [L, date]);
  const dayModels = MS.day || [];
  const slotTop = (k) => (MS[k] || [])[0]?.model || '';

  const from = rng.from < date ? rng.from : date, to = rng.to > date ? rng.to : date;
  const load = () => api.fpaAudit(from, to).then((j) => setDocs(j?.docs || [])).catch((e) => setMsg(`Audits could not be read: ${e.message}`));
  useEffect(() => { load(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const upsert = (doc) => setDocs((list) => [...list.filter((d) => d.key !== doc.key), doc]);

  const sheetModel = (model === '__other' ? other.trim() : model) || slotTop(slot) || dayModels[0]?.model || '';
  useEffect(() => { setModel(''); setOther(''); }, [date, line]);
  const doc = useMemo(() => docs.find((d) => d.key === docKey(date, line, sheetModel)) || null, [docs, date, line, sheetModel]);
  const brand = doc?.brand || dayModels.find((m) => m.model === sheetModel)?.company || '';
  const cur = slotsOf(doc)[slot];
  useEffect(() => {
    setDraft({ type: cur?.type || defaultType(slot, doc), model: cur?.model || sheetModel, marks: { ...(cur?.marks || {}) } });
    setRemarks(doc?.remarks || '');
  }, [doc?.key, doc?.updatedAt, slot, sheetModel]); // eslint-disable-line react-hooks/exhaustive-deps

  const res = roundResult(draft);
  const [mustOpen, setMustOpen] = useState(false);   // after a refused save: the empty red points get a red border
  const setMark = (pid, patch) => setDraft((d) => { const m = { ...(d.marks[pid] || {}), ...patch }; const marks = { ...d.marks }; if (!m.r && !m.v && !m.n) delete marks[pid]; else marks[pid] = m; return { ...d, marks }; });
  const restOk = (ids) => setDraft((d) => ({ ...d, marks: { ...d.marks, ...Object.fromEntries(ids.filter((id) => !d.marks[id]?.r).map((id) => [id, { ...(d.marks[id] || {}), r: 'OK' }])) } }));
  const save = async () => {
    if (!sheetModel) { setMsg('Choose the model first'); return; }
    const must = Object.keys(draft.marks || {}).length ? mustMissing(draft.marks) : [];
    if (must.length) { setMustOpen(true); setMsg(`Not saved: ${must.length} red (mandatory) point(s) not filled — ${must.map((id) => FPA_POINTS.findIndex((p) => p.id === id) + 1).join(', ')}. Mark each and write its value.`); return; }
    const miss = FPA_POINTS.filter((p) => needsReading(p) && draft.marks[p.id]?.r === 'OK' && !draft.marks[p.id]?.v).length;
    setMsg('Saving…');
    try {
      const j = await api.fpaAuditPost({ action: 'save', date, line: Number(line), model: sheetModel, mmId: dayModels.find((m) => m.model === sheetModel)?.mmId ?? null, brand, slot, remarks, round: { type: draft.type, model: draft.model || sheetModel, marks: draft.marks, result: res.result } });
      upsert(j.doc);
      setMsg(`Saved · ${FPA_SLOTS.find((s) => s.k === slot).label} · ${draft.type} · ${res.result}${['FPA', 'LPA'].includes(draft.type) && res.result !== 'Open' ? ' · KPI 23 updated' : ''}${miss ? ` · ${miss} gauge reading(s) not written` : ''}`);
    } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const act = async (key, body, ok) => { try { const j = await api.fpaAuditPost({ ...body, key }); if (j.doc) upsert(j.doc); else load(); setMsg(ok); } catch (e) { setMsg(`Not done: ${e.message}`); } };

  // register / check lists
  const listDocs = useMemo(() => docs.filter((d) => d.date >= rng.from && d.date <= rng.to && (rng.line === 'all' || String(d.line) === rng.line)
    && (rng.status === 'all' || (rng.status === 'pending' ? !d.checkedBy : rng.status === 'checked' ? !!d.checkedBy : sheetSummary({ ...d, slots: slotsOf(d) }).ng > 0))
    && (!rng.q || String(d.model).toUpperCase().includes(rng.q.toUpperCase())))
    .sort((a, b) => b.date.localeCompare(a.date) || Number(a.line) - Number(b.line)), [docs, rng]);
  const pending = docs.filter((d) => !d.checkedBy && Object.keys(slotsOf(d)).length).sort((a, b) => b.date.localeCompare(a.date));
  const openDoc = docs.find((d) => d.key === openKey) || null;
  useEffect(() => { setNote(openDoc?.checkNote || ''); }, [openKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) return null;
  const tabBtn = (k, label, icon, extra) => (
    <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} data-testid={`fpa-mode-${k}`}
      className={`inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold ${mode === k ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`} style={{ minWidth: 140 }}>{icon}{label}{extra}</button>);

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="fpaaudit" >
      <div role="tablist" aria-label="Part" title={`${FPA_DOC.title} · ${FPA_DOC.doc} · first round of a model = FPA · 5–9 pm = LPA`} className="sticky top-0 z-20 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {tabBtn('fill', 'Fill audit', <ClipboardList size={15} />)}
        {tabBtn('check', 'Check', <ShieldCheck size={15} />, pending.length ? <span className="rounded px-1.5 text-fs-11" style={{ background: '#F59E0B', color: '#fff' }}>{pending.length} pending</span> : null)}
        {tabBtn('dash', 'Dashboard', <LayoutDashboard size={15} />)}
        {tabBtn('register', 'Register & download', <ListChecks size={15} />)}
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}

      {mode === 'fill' && (<>
        {/* 15-12-2026 (plant: "isko single page me easy Excel format me kar do, ek hi screen par pura page dikhe"): the
            heading in one row, every check point of every stage in one Excel-like sheet, OK / NG / NA in their own columns */}
        <div className={`${card} flex flex-wrap items-end gap-2`} style={{ padding: 8 }}>
          <label style={{ width: 150 }}><span className={lbl}>Date</span><input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={inp} aria-label="Date" /></label>
          <label style={{ width: 100 }}><span className={lbl}>Line</span><select value={line} onChange={(e) => setLine(e.target.value)} className={inp} aria-label="Line" data-testid="fpa-line">{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
          <label style={{ flex: '1 1 260px' }}><span className={lbl}>Model {brand ? `· ${brand}` : ''}</span>
            <select value={model} onChange={(e) => setModel(e.target.value)} className={inp} aria-label="Model" data-testid="fpa-model">
              <option value="">{slotTop(slot) ? `Running now: ${slotTop(slot)}` : dayModels[0] ? `First of the day: ${dayModels[0].model}` : D.al ? 'No scan on this day' : 'Reading the line…'}</option>
              {dayModels.map((m) => <option key={m.model} value={m.model}>{m.model} · {m.company} · {nf(m.qty)} pcs from {String(m.first).padStart(2, '0')}:00</option>)}
              <option value="__other">Other model (type it)…</option>
            </select></label>
          {model === '__other' && (() => {
            const cos = [...new Set(mm.map((x) => x.company || 'Other'))].sort((a, b) => (a === brand ? -1 : b === brand ? 1 : a.localeCompare(b)));
            return (
              <label style={{ width: 280 }}><span className={lbl}>Model (Model master · {mm.length})</span>
                <select value={other} onChange={(e) => setOther(e.target.value)} className={inp} aria-label="Other model" data-testid="fpa-other">
                  <option value="">{mm.length ? 'Pick the model…' : 'Reading the Model master…'}</option>
                  {cos.map((c) => <optgroup key={c} label={c}>{mm.filter((x) => (x.company || 'Other') === c).sort((a, b) => a.model.localeCompare(b.model)).map((x) => <option key={x.model} value={x.model}>{x.model}</option>)}</optgroup>)}
                </select></label>);
          })()}
          <label style={{ width: 170 }}><span className={lbl}>Round type</span><select value={draft.type} disabled={!canFill} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className={inp} aria-label="Round type" data-testid="fpa-type">
            {ROUND_TYPES.map((t) => <option key={t} value={t}>{t === 'Process' ? 'Process audit' : t === 'FPA' ? 'FPA (first piece)' : 'LPA (last piece)'}</option>)}</select></label>
          <div style={{ flex: '2 1 420px', minWidth: 0 }}>
            <span className={lbl}>Round</span>
            <div className="flex gap-1 overflow-x-auto">
              {FPA_SLOTS.map((s) => { const rd = slotsOf(doc)[s.k]; const x = roundResult(rd); const on = slot === s.k; return (
                <button key={s.k} type="button" aria-pressed={on} onClick={() => setSlot(s.k)} data-testid={`fpa-slot-${s.k}`} title={rd ? `${rd.type} ${x.result}` : 'not done'}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border px-2 text-fs-12 font-bold"
                  style={on ? { background: '#1F3864', borderColor: '#1F3864', color: '#fff' } : { background: '#fff', borderColor: '#CBD5E1', color: '#334155' }}>
                  {s.label}{rd && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: RES_STYLE[x.result]?.background || '#94A3B8' }} />}</button>); })}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 px-3 py-1.5" style={{ background: '#F8FAFC' }}>
            <b className="text-fs-14" style={{ color: '#1F3864' }} data-testid="fpa-sheet-model">{sheetModel || '—'}</b>
            <span className="text-fs-12 text-slate-500">Line {line} · {dmy(date)} · {FPA_SLOTS.find((s) => s.k === slot).label} · {draft.type}</span>
            <span className="ml-auto text-fs-12 font-bold text-slate-700">{res.marked}/{res.total} · <span style={{ color: '#15803D' }}>{res.ok} OK</span> · <span style={{ color: '#B91C1C' }}>{res.ng} NG</span> · {res.na} NA</span>
            <span className="h-2 overflow-hidden rounded-full bg-slate-200" style={{ width: 120 }} aria-label={`${res.marked} of ${res.total} marked`}><span className="block h-full" style={{ width: `${(res.marked / res.total) * 100}%`, background: res.ng ? '#DC2626' : '#16A34A' }} /></span>
            <Pill r={res.result}>{res.result}</Pill>
          </div>
          <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 340px)', minHeight: 320 }} data-testid="fpa-cards">
            <table className="w-full border-collapse" style={{ minWidth: 860 }}>
              <thead className="sticky top-0 z-10"><tr style={TH}>
                <th className={th} style={{ width: 40 }}>#</th>
                <th className={th} style={{ width: '24%' }}>Check point</th>
                <th className={th}>Specification</th>
                <th className={th} style={{ width: 90 }}>Method</th>
                <th className={th} style={{ width: 120 }}>Other rounds</th>
                {MARKS.map((k) => <th key={k} className={`${th} text-center`} style={{ width: 52 }}>{k}</th>)}
                <th className={th} style={{ width: 190 }}>Reading / NG note</th>
              </tr></thead>
              <tbody>
                {STAGES.map((g) => {
                  const pts = FPA_POINTS.filter((p) => p.sno === g.sno);
                  const done = g.ids.filter((id) => draft.marks[id]?.r).length, ng = g.ids.filter((id) => draft.marks[id]?.r === 'NG').length;
                  return (
                    <React.Fragment key={g.sno}>
                      <tr style={{ background: '#E8EEF7' }} data-testid={`fpa-stage-${g.sno}`}>
                        <td colSpan={9} className="border border-slate-300 px-2 py-1">
                          <div className="flex items-center gap-2">
                            <b className="text-fs-12 uppercase" style={{ color: '#1F3864' }}>{g.sno}. {g.stage}</b>
                            <span className="rounded px-1.5 text-fs-11 font-bold" style={ng ? { background: '#DC2626', color: '#fff' } : done === g.ids.length ? { background: '#16A34A', color: '#fff' } : { background: '#fff', color: '#475569' }}>{done}/{g.ids.length}</span>
                            {canFill && done < g.ids.length && <button type="button" onClick={() => restOk(g.ids)} className="ml-auto inline-flex h-6 items-center gap-1 rounded border border-emerald-600 bg-white px-2 text-fs-11 font-bold text-emerald-800" data-testid={`fpa-stage-ok-${g.sno}`}><CheckCheck size={12} /> Rest OK</button>}
                          </div>
                        </td>
                      </tr>
                      {pts.map((p, i) => {
                        const m = draft.marks[p.id] || {};
                        const must = FPA_MUST.has(p.id);
                        const mustBad = must && mustOpen && (!m.r || (m.r !== 'NA' && !String(m.v || '').trim()));
                        const same = i > 0 && pts[i - 1].param === p.param;   // like a merged cell in Excel
                        const rowBg = m.r === 'NG' ? '#FEF2F2' : m.r === 'OK' ? '#F0FDF4' : i % 2 ? '#FAFBFC' : '#fff';
                        return (
                          <tr key={p.id} style={{ background: rowBg, ...(must ? { boxShadow: 'inset 4px 0 0 #DC2626' } : {}) }} data-testid={`fpa-row-${p.id}`} data-must={must ? '1' : undefined}>
                            <td className={`${td} text-center font-mono ${must ? 'font-bold text-red-700' : 'text-slate-500'}`} title={must ? 'Mandatory (red on the plant sheet)' : undefined}>{FPA_POINTS.indexOf(p) + 1}{must && <span className="block text-fs-11 font-extrabold" style={{ color: '#DC2626' }}>*</span>}</td>
                            <td className={`${td} font-semibold`} style={{ color: must ? '#B91C1C' : '#1E293B', ...(same && !must ? { borderTopColor: 'transparent', color: 'transparent' } : {}) }}>{p.param}{must && <span className="ml-1 rounded px-1 text-fs-11 font-bold" style={{ background: '#FEE2E2', color: '#B91C1C' }}>Mandatory</span>}</td>
                            <td className={`${td} text-slate-700`}>{p.spec}</td>
                            <td className={td}>{p.method && <span className="rounded bg-slate-100 px-1 text-fs-11 font-bold text-slate-700">{p.method}</span>}</td>
                            <td className={td}>{FPA_SLOTS.filter((s) => s.k !== slot && slotsOf(doc)[s.k]?.marks?.[p.id]?.r).map((s) => { const o = slotsOf(doc)[s.k].marks[p.id]; return <span key={s.k} className="mr-0.5 inline-block rounded px-1 text-fs-11" style={SOFT[o.r]} title={`${s.label}: ${o.r}${o.v ? ` · ${o.v}` : ''}`}>{s.label.split(' ').slice(0, 2).join('')} {o.r}</span>; })}</td>
                            {MARKS.map((k) => (
                              <td key={k} className="border border-slate-200 p-0.5 text-center">
                                <button type="button" disabled={!canFill} aria-pressed={m.r === k} aria-label={`${k}: ${p.spec || p.param}`} onClick={() => setMark(p.id, { r: m.r === k ? '' : k })} data-testid={`fpa-${p.id}-${k}`}
                                  className="h-7 w-full rounded text-fs-12 font-extrabold" style={m.r === k ? MARK_STYLE[k] : { border: '1px solid #E2E8F0', background: 'transparent', color: '#94A3B8' }}>{m.r === k ? '✓' : k}</button>
                              </td>))}
                            <td className="border border-slate-200 p-0.5">
                              {/* 15-12-2026 (plant: "value likhne ka option sab me do, OK ke saath"): a gauge check needs its reading; every
                                  other check takes an optional value — the make / spec seen (motors, timers, gear box, V-belt …) or any value */}
                              {must ? <input value={m.v || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { v: e.target.value })} placeholder={needsReading(p) ? `Reading (${p.method}) — required` : 'Make / spec / value — required'} required aria-required="true" className="h-7 w-full rounded border-2 px-1.5 text-fs-12" style={{ borderColor: mustBad || (m.r && m.r !== 'NA' && !String(m.v || '').trim()) ? '#DC2626' : '#FCA5A5', background: mustBad ? '#FEF2F2' : '#fff' }} aria-label={`Value of ${p.param} (mandatory)`} data-testid={`fpa-val-${p.id}`} />
                                : needsReading(p) ? <input value={m.v || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { v: e.target.value })} placeholder={`Reading (${p.method})`} inputMode="decimal" className="h-7 w-full rounded border border-slate-300 px-1.5 text-fs-12" aria-label={`Reading of ${p.param}`} />
                                : <input value={m.v || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { v: e.target.value })} placeholder={/\b(MAKE|TIMER|MOTOR|GEAR ?BOX|V-?BELT|CAPACITOR|PUMP|SWITCH|SENSOR)\b/i.test(p.param) ? 'Make / spec / value (optional)' : 'Value (optional)'} className="h-7 w-full rounded border border-slate-200 bg-slate-50 px-1.5 text-fs-12 focus:bg-white" aria-label={`Value of ${p.param} (optional)`} data-testid={`fpa-val-${p.id}`} />}
                              {m.r === 'NG' && <input value={m.n || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { n: e.target.value })} placeholder="What was wrong / action" className="mt-0.5 h-7 w-full rounded border px-1.5 text-fs-12" style={{ borderColor: '#FCA5A5' }} aria-label={`Note of ${p.param}`} />}
                            </td>
                          </tr>);
                      })}
                    </React.Fragment>);
                })}
              </tbody>
            </table>
          </div>
        </div>

        {canFill && <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-lg" data-testid="fpa-savebar">
          <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks (optional)" className="h-10 rounded-lg border border-slate-300 px-2 text-fs-13" style={{ flex: '1 1 260px' }} aria-label="Remarks" />
          <button type="button" onClick={() => restOk(FPA_POINTS.map((p) => p.id))} className="inline-flex h-10 items-center gap-1 rounded-lg border border-emerald-600 px-3 text-fs-13 font-bold text-emerald-800" data-testid="fpa-allok"><CheckCheck size={15} /> Rest all OK</button>
          <button type="button" onClick={save} className="inline-flex h-10 items-center gap-1 rounded-lg px-4 text-fs-14 font-bold text-white" style={{ background: '#1F3864' }} data-testid="fpa-save"><Save size={16} /> Save round</button>
        </div>}
      </>)}

      {mode === 'check' && (
        <div className="flex flex-wrap items-start gap-3">
          <div className={card} style={{ flex: '1 1 300px', maxWidth: openDoc ? 400 : undefined }}>
            <b className="block text-fs-14 text-[#1F3864]">Waiting for "Checked by" · {pending.length}</b>
            <span className="text-fs-12 text-slate-500">last 30 days · newest first · click a sheet to see it whole</span>
            <div className="mt-2 flex flex-col gap-1.5">
              {pending.map((d) => { const x = sheetSummary({ ...d, slots: slotsOf(d) }); return (
                <button key={d.key} type="button" onClick={() => setOpenKey(d.key)} data-testid="fpa-pending"
                  className={`rounded-lg border px-2.5 py-2 text-left ${openKey === d.key ? 'border-[#1F3864] bg-sky-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                  <div className="flex flex-wrap items-center gap-1.5"><b className="text-fs-13">{dmy(d.date)} · Line {d.line}</b><span className="ml-auto"><Pill r={x.result}>{x.ng} NG</Pill></span></div>
                  <span className="block truncate text-fs-12 text-slate-700">{d.model}</span>
                  <span className="text-fs-11 text-slate-500">{x.rounds.map((r) => `${r.type} ${r.result}`).join(' · ')} · by {inspectors(d)}</span>
                </button>); })}
              {!pending.length && <span className="text-fs-13 text-slate-500">Every sheet is checked.</span>}
            </div>
          </div>
          {openDoc && <div className={card} style={{ flex: '999 1 560px', minWidth: 0 }} data-testid="fpa-open">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <FileCheck2 size={18} className="text-[#1F3864]" aria-hidden /><b className="text-fs-15 text-[#1F3864]">{openDoc.model} · Line {openDoc.line} · {dmy(openDoc.date)}</b>
              {(() => { const x = sheetSummary({ ...openDoc, slots: slotsOf(openDoc) }); return <span className="text-fs-12 text-slate-600">compliance {x.compliance == null ? '—' : `${(x.compliance * 100).toFixed(1)}%`} · {x.ng} NG</span>; })()}
              <button type="button" onClick={() => downloadSheets([openDoc], `Process audit L${openDoc.line} ${openDoc.date} ${String(openDoc.model).replace(/[\\/:*?"<>|]/g, ' ')}.xlsx`)} data-lp-xl="keep" className="ml-auto inline-flex h-8 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white"><Download size={14} /> Excel</button>
              <button type="button" onClick={() => pdfSheets([openDoc], `Process audit L${openDoc.line} ${openDoc.date} ${String(openDoc.model).replace(/[\\/:*?"<>|]/g, ' ')}`)} className="inline-flex h-8 items-center gap-1 rounded-md bg-red-700 px-2.5 text-fs-12 font-bold text-white" style={{ background: '#B91C1C' }} data-testid="fpa-pdf-one"><FileText size={14} /> PDF</button>
            </div>
            <SheetView doc={openDoc} />
            {canCheck ? <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1"><span className={lbl}>Checker's note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} className={inp} aria-label="Checker's note" /></label>
              {openDoc.checkedBy
                ? <button type="button" onClick={() => act(openDoc.key, { action: 'check', undo: true }, 'Check removed')} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">Remove check</button>
                : <button type="button" onClick={() => act(openDoc.key, { action: 'check', note }, `Checked · ${openDoc.model} · Line ${openDoc.line}`)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-4 text-fs-13 font-bold text-white" data-testid="fpa-approve"><ShieldCheck size={15} /> Approve — checked</button>}
              {me.role === 'admin' && <button type="button" onClick={() => { if (window.confirm(`Delete this audit sheet (Line ${openDoc.line}, ${dmy(openDoc.date)}, ${openDoc.model})? Its KPI 23 entries go too.`)) { act(openDoc.key, { action: 'delete' }, 'Deleted'); setOpenKey(''); } }} className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-300 px-3 text-fs-13 font-bold text-red-700"><Trash2 size={14} /> Delete</button>}
            </div> : <span className="mt-2 block text-fs-12 text-slate-500">Only the admin or a management login checks the sheets.</span>}
          </div>}
        </div>
      )}

      {mode === 'dash' && <FpaDashboard docs={docs} rng={rng} setRng={setRng} ALL={ALL} today={today} lbl={lbl} inp={inp} />}
      {mode === 'register' && (<>
        <div className={card}>
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
            <label><span className={lbl}>From</span><input type="date" value={rng.from} max={rng.to} onChange={(e) => e.target.value && setRng({ ...rng, from: e.target.value })} className={inp} aria-label="Register from" /></label>
            <label><span className={lbl}>To</span><input type="date" value={rng.to} min={rng.from} max={today} onChange={(e) => e.target.value && setRng({ ...rng, to: e.target.value })} className={inp} aria-label="Register to" /></label>
            <label><span className={lbl}>Line</span><select value={rng.line} onChange={(e) => setRng({ ...rng, line: e.target.value })} className={inp} aria-label="Register line"><option value="all">All lines</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
            <label><span className={lbl}>Status</span><select value={rng.status} onChange={(e) => setRng({ ...rng, status: e.target.value })} className={inp} aria-label="Register status"><option value="all">All</option><option value="pending">Not checked</option><option value="checked">Checked</option><option value="ng">With NG</option></select></label>
            <label><span className={lbl}>Model</span><input value={rng.q} onChange={(e) => setRng({ ...rng, q: e.target.value })} placeholder="search" className={inp} aria-label="Register model" /></label>
          </div>
          {(() => { const R = registerRows(listDocs); const rounds = R.flatMap((x) => x.rounds.filter(Boolean)); return (
            <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
              {[['Sheets', listDocs.length], ['Rounds', rounds.length], ['FPA OK / NG', `${rounds.filter((r) => r.type === 'FPA' && r.result === 'OK').length} / ${rounds.filter((r) => r.type === 'FPA' && r.result === 'NG').length}`], ['LPA OK / NG', `${rounds.filter((r) => r.type === 'LPA' && r.result === 'OK').length} / ${rounds.filter((r) => r.type === 'LPA' && r.result === 'NG').length}`], ['NG points', R.reduce((a, x) => a + x.x.ng, 0)], ['Not checked', listDocs.filter((d) => !d.checkedBy).length]].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"><span className={lbl}>{k}</span><b className="font-mono text-fs-17 text-[#1F3864]">{v}</b></div>))}
            </div>); })()}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={!listDocs.length} onClick={() => downloadRegister(listDocs, `Audit register ${rng.from} to ${rng.to}.xlsx`)} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-fs-13 font-bold text-white disabled:opacity-40" data-testid="fpa-dl-register"><Download size={15} /> Register (Excel)</button>
            <button type="button" disabled={!listDocs.length} onClick={() => downloadSheets(listDocs, `Process audit sheets ${rng.from} to ${rng.to}.xlsx`)} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white disabled:opacity-40" data-testid="fpa-dl-sheets"><Download size={15} /> All sheets + NG register (plant format)</button>
            <button type="button" disabled={!listDocs.length} onClick={() => pdfRegister(listDocs, `Audit register ${rng.from} to ${rng.to}`, rng)} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-fs-13 font-bold text-white disabled:opacity-40" style={{ background: '#B91C1C' }} data-testid="fpa-pdf-register"><FileText size={15} /> Register (PDF)</button>
            <button type="button" disabled={!listDocs.length} onClick={() => pdfSheets(listDocs, `Process audit sheets ${rng.from} to ${rng.to}`)} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-fs-13 font-bold text-white disabled:opacity-40" style={{ background: '#B91C1C' }} data-testid="fpa-pdf-sheets"><FileText size={15} /> All sheets (PDF)</button>
          </div>
        </div>
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full border-collapse" style={{ minWidth: 960 }} data-testid="fpa-register">
            <thead><tr>{['Date', 'Line', 'Model', ...FPA_SLOTS.map((s) => s.label), 'Compliance', 'NG', 'Inspected by', 'Checked by', ''].map((h, i) => <th key={i} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {registerRows(listDocs).map(({ d, x, rounds }) => (
                <tr key={d.key} className="hover:bg-sky-50">
                  <td className={td}>{dmy(d.date)}</td><td className={td}>Line {d.line}</td><td className={`${td} font-bold`}>{d.model}<span className="block text-fs-11 font-normal text-slate-500">{d.brand}</span></td>
                  {rounds.map((r, i) => <td key={i} className={`${td} text-center`}>{r ? <Pill r={r.result}>{r.type} {r.result}</Pill> : ''}</td>)}
                  <td className={`${td} text-right font-mono`}>{x.compliance == null ? '—' : `${(x.compliance * 100).toFixed(1)}%`}</td>
                  <td className={`${td} text-right font-mono`} style={{ color: x.ng ? '#B91C1C' : undefined }}>{x.ng}</td>
                  <td className={td}>{inspectors(d)}</td>
                  <td className={td}>{d.checkedBy ? <span style={{ color: '#15803D' }}>{d.checkedBy}<span className="block text-fs-11 text-slate-500">{String(d.checkedAt || '').slice(0, 16)}</span></span> : <span className="text-amber-700">pending</span>}</td>
                  <td className={td}><button type="button" onClick={() => { setOpenKey(d.key); setMode('check'); }} className="h-7 rounded-md border border-slate-300 px-2 text-fs-11 font-bold text-slate-700">Open</button></td>
                </tr>))}
              {!listDocs.length && <tr><td colSpan={12} className={`${td} text-slate-500`}>No audit sheet in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </>)}
    </div>
  );
}

/**
 * 15-12-2026 (plant: "FPA LPA ka ek dashboard bhi daal do"): the audits of a period at a glance — sheets, rounds by type,
 * compliance (OK ÷ OK + NG), NG check points, line by line, day by day and the check points found NG most.
 */
function FpaDashboard({ docs, rng, setRng, ALL, today, lbl, inp }) {
  const D = useMemo(() => {
    const ds = docs.filter((d) => d.date >= rng.from && d.date <= rng.to && (rng.line === 'all' || String(d.line) === rng.line));
    const t = { sheets: ds.length, rounds: 0, FPA: 0, LPA: 0, Process: 0, fpaOk: 0, lpaOk: 0, ok: 0, ng: 0, ngRounds: 0, pending: 0 };
    const lines = new Map(), days = new Map(), pts = new Map();
    for (const d of ds) {
      const S = sheetSummary({ ...d, slots: slotsOf(d) });
      if (!d.checkedBy) t.pending += 1;
      const L = lines.get(String(d.line)) || { line: String(d.line), sheets: 0, FPA: 0, LPA: 0, Process: 0, ok: 0, ng: 0, ngRounds: 0, pending: 0 };
      const Dy = days.get(d.date) || { date: d.date, label: `${d.date.slice(8, 10)}-${d.date.slice(5, 7)}`, okR: 0, ngR: 0, openR: 0 };
      L.sheets += 1; if (!d.checkedBy) L.pending += 1;
      for (const r of S.rounds) {
        const ty = r.type || 'Process'; t.rounds += 1; t[ty] = (t[ty] || 0) + 1; L[ty] = (L[ty] || 0) + 1;
        if (r.result === 'OK') { if (ty === 'FPA') t.fpaOk += 1; if (ty === 'LPA') t.lpaOk += 1; Dy.okR += 1; } else if (r.result === 'NG') { t.ngRounds += 1; L.ngRounds += 1; Dy.ngR += 1; } else Dy.openR += 1;
        t.ok += r.ok; t.ng += r.ng; L.ok += r.ok; L.ng += r.ng;
        for (const p of r.ngPoints) { const k = `${p.stage} · ${p.param || p.spec}`; pts.set(k, (pts.get(k) || 0) + 1); }
      }
      lines.set(String(d.line), L); days.set(d.date, Dy);
    }
    return { t, lines: [...lines.values()].sort((a, b) => Number(a.line) - Number(b.line)), days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), pts: [...pts.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 10) };
  }, [docs, rng.from, rng.to, rng.line]);
  const { t } = D;
  const pc = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');
  const comp = t.ok + t.ng ? (t.ok / (t.ok + t.ng)) * 100 : null;
  const kpi23 = t.FPA + t.LPA ? ((t.fpaOk + t.lpaOk) / (t.FPA + t.LPA)) * 100 : null;
  const tone = (v) => (v == null ? '#475569' : v >= 100 ? '#15803D' : v >= 95 ? '#B45309' : '#B91C1C');
  const Card = ({ l, v, sub, c }) => (
    <div className="rounded-xl border bg-white px-3 py-2 shadow-sm" style={{ borderColor: '#E2E8F0', borderTop: `3px solid ${c || '#1F3864'}` }}>
      <div className="text-fs-12 font-bold text-slate-500">{l}</div>
      <div className="font-mono font-extrabold tabular-nums" style={{ fontSize: 26, color: c || '#0F172A' }}>{v}</div>
      {sub && <div className="text-fs-12 text-slate-500">{sub}</div>}
    </div>);
  const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-fs-12 font-extrabold text-slate-700';
  const td = 'border-b border-slate-100 px-2 py-1.5 text-fs-13';
  return (
    <div className="flex flex-col gap-2" data-testid="fpa-dash">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <label><span className={lbl}>From</span><input type="date" value={rng.from} max={rng.to} onChange={(e) => e.target.value && setRng({ ...rng, from: e.target.value })} className={inp} aria-label="Dashboard from" /></label>
        <label><span className={lbl}>To</span><input type="date" value={rng.to} min={rng.from} max={today} onChange={(e) => e.target.value && setRng({ ...rng, to: e.target.value })} className={inp} aria-label="Dashboard to" /></label>
        <label><span className={lbl}>Line</span><select value={rng.line} onChange={(e) => setRng({ ...rng, line: e.target.value })} className={inp} aria-label="Dashboard line"><option value="all">All lines</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
      </div>
      <section className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Card l="KPI 23 · FPA / LPA approved" v={kpi23 == null ? '—' : `${kpi23.toFixed(1)}%`} sub={`${t.fpaOk + t.lpaOk} OK of ${t.FPA + t.LPA} FPA / LPA rounds`} c={tone(kpi23)} />
        <Card l="FPA (first piece)" v={t.FPA} sub={`${t.fpaOk} OK · ${pc(t.fpaOk, t.FPA)}`} c="#2563EB" />
        <Card l="LPA (last piece)" v={t.LPA} sub={`${t.lpaOk} OK · ${pc(t.lpaOk, t.LPA)}`} c="#7C3AED" />
        <Card l="Process audit rounds" v={t.Process} sub={`${t.rounds} rounds in all · ${t.sheets} sheets`} c="#0D9488" />
        <Card l="Check point compliance" v={comp == null ? '—' : `${comp.toFixed(1)}%`} sub={`${t.ok} OK · ${t.ng} NG check points`} c={tone(comp)} />
        <Card l="NG rounds" v={t.ngRounds} sub="rounds with at least one NG" c={t.ngRounds ? '#B91C1C' : '#15803D'} />
        <Card l="Waiting for check" v={t.pending} sub="sheets not checked yet" c={t.pending ? '#B45309' : '#15803D'} />
      </section>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))' }}>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <b className="text-fs-14" style={{ color: '#1F3864' }}>Line by line</b>
          <table className="mt-1 w-full border-collapse" data-testid="fpa-dash-lines">
            <thead><tr>{['Line', 'Sheets', 'FPA', 'LPA', 'Process', 'Compliance', 'NG rounds', 'To check'].map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : 'text-left'}`} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
            <tbody>
              {D.lines.map((L) => { const c = L.ok + L.ng ? (L.ok / (L.ok + L.ng)) * 100 : null; return (
                <tr key={L.line}><td className={`${td} font-bold`}>Line {L.line}</td><td className={`${td} text-right font-mono`}>{L.sheets}</td><td className={`${td} text-right font-mono`}>{L.FPA || 0}</td><td className={`${td} text-right font-mono`}>{L.LPA || 0}</td><td className={`${td} text-right font-mono`}>{L.Process || 0}</td>
                  <td className={`${td} text-right font-mono font-bold`} style={{ color: tone(c) }}>{c == null ? '—' : `${c.toFixed(1)}%`}</td><td className={`${td} text-right font-mono`} style={{ color: L.ngRounds ? '#B91C1C' : undefined }}>{L.ngRounds}</td><td className={`${td} text-right font-mono`}>{L.pending}</td></tr>); })}
              {!D.lines.length && <tr><td colSpan={8} className={`${td} text-center text-slate-500`}>No audit in this period.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-baseline gap-2"><b className="text-fs-14" style={{ color: '#1F3864' }}>Rounds day by day</b>
            <span className="inline-flex items-center gap-3 text-[11px] font-semibold text-slate-600"><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#16A34A' }} />OK</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#DC2626' }} />NG</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: '#CBD5E1' }} />Open</span></span></div>
          <div style={{ height: 230 }}>
            <ResponsiveContainer><BarChart data={D.days} margin={{ top: 14, right: 8, left: -18, bottom: 0 }} maxBarSize={34}>
              <CartesianGrid stroke="#EEF2F7" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} /><YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Bar dataKey="okR" name="OK" stackId="r" fill="#16A34A" /><Bar dataKey="ngR" name="NG" stackId="r" fill="#DC2626" /><Bar dataKey="openR" name="Open" stackId="r" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" style={{ gridColumn: '1 / -1' }}>
          <b className="text-fs-14" style={{ color: '#1F3864' }}>Check points found NG most</b> <span className="text-fs-12 text-slate-500">times NG in the period</span>
          {D.pts.length ? (
            <div style={{ height: Math.max(140, D.pts.length * 28 + 30) }}>
              <ResponsiveContainer><BarChart data={D.pts} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 0 }}>
                <CartesianGrid stroke="#EEF2F7" horizontal={false} /><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} /><YAxis type="category" dataKey="name" width={360} tick={{ fontSize: 11.5, fill: '#334155' }} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Bar dataKey="n" name="Times NG" fill="#DC2626" radius={[0, 3, 3, 0]}><LabelList dataKey="n" position="right" style={{ fontSize: 11, fontWeight: 700, fill: '#334155' }} /></Bar>
              </BarChart></ResponsiveContainer>
            </div>) : <p className="mt-2 text-fs-13 font-semibold text-emerald-700">No check point found NG in this period.</p>}
        </div>
      </div>
    </div>
  );
}
