import React, { useEffect, useMemo, useState } from 'react';
import { CheckCheck, ClipboardList, Download, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../api';
import { serverToday, serverNow } from '../utils/serverTime';
import { nf, useOleData, useOleLines, LINE_COLOR } from '../components/OleParts';
import { useAuth } from '../components/AuthGate';
import { FPA_POINTS, FPA_SLOTS, FPA_DOC } from '../utils/fpaTemplate';
import { MARKS, ROUND_TYPES, needsReading, slotOfHour, modelsBySlot, defaultType, roundResult, sheetSummary, ngRegister, docKey, fpaSheet } from '../utils/fpaAudit';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * FPA / LPA audit (14-12-2026, plant: "FPA LPA audit ka tab bnao iske base pe — model to mil ja rahe hai proper bna do").
 * The plant's Process audit check sheet (Doc No. DIX/WM/QAD/05) on the screen: pick the day and line, the model comes from
 * the line's scans (the model running in each round), mark every check point OK / NG / NA round by round (9–11 … 5–9),
 * readings for the gauges, a note for an NG. The first round of a model is FPA, the 5–9 round LPA (KPI 23 counts them),
 * the others the process audit. "Checked by" for the admin / a management login, Excel in the plant's layout.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1 text-left text-fs-12 font-bold';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-12 align-top';
const MARK_STYLE = { OK: { background: '#DCFCE7', color: '#166534', border: '1px solid #16A34A' }, NG: { background: '#FEE2E2', color: '#991B1B', border: '1px solid #DC2626' }, NA: { background: '#F1F5F9', color: '#334155', border: '1px solid #94A3B8' } };
const RES_STYLE = { OK: { background: '#16A34A', color: '#fff' }, NG: { background: '#DC2626', color: '#fff' }, Open: { background: '#F59E0B', color: '#fff' } };
const slotsOf = (d) => (d?.slots && !Array.isArray(d.slots) ? d.slots : {});
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const shiftDays = (d, k) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export default function FpaAuditPage() {
  const ALL = useOleLines();
  const me = useAuth() || {};
  const canFill = !!me.role && me.role !== 'tv' && me.role !== 'view';
  const canCheck = me.role === 'admin' || me.role === 'management';
  const today = serverToday();
  const nowH = (() => { try { return serverNow().getHours(); } catch { return new Date().getHours(); } })();
  const [date, setDate] = useState(today);
  const [line, setLine] = useState(ALL[0] || '1');
  const [model, setModel] = useState('');
  const [other, setOther] = useState('');
  const [slot, setSlot] = useState(date === today ? slotOfHour(nowH) : 's1');
  const [docs, setDocs] = useState([]);
  const [draft, setDraft] = useState(null);   // { type, model, marks } of the round being filled
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState('');
  const [hist, setHist] = useState({ from: shiftDays(today, -30), to: today });
  const [stage, setStage] = useState(1);   // 14-12-2026 (plant: "upar tab de do, category wise fill kar sake"): 0 = all stages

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

  const load = () => api.fpaAudit(hist.from < date ? hist.from : date, hist.to > date ? hist.to : date).then((j) => setDocs(j?.docs || [])).catch((e) => setMsg(`Audits could not be read: ${e.message}`));
  useEffect(() => { load(); }, [hist.from, hist.to, date]); // eslint-disable-line react-hooks/exhaustive-deps

  // the model of the sheet: chosen, else the one running in this round, else the day's first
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
  const setMark = (pid, patch) => setDraft((d) => { const m = { ...(d.marks[pid] || {}), ...patch }; const marks = { ...d.marks }; if (!m.r && !m.v && !m.n) delete marks[pid]; else marks[pid] = m; return { ...d, marks }; });
  const allOk = () => setDraft((d) => ({ ...d, marks: Object.fromEntries(FPA_POINTS.map((p) => [p.id, d.marks[p.id]?.r ? d.marks[p.id] : { ...(d.marks[p.id] || {}), r: 'OK' }])) }));
  const save = async () => {
    if (!sheetModel) { setMsg('Choose the model first'); return; }
    const miss = FPA_POINTS.filter((p) => needsReading(p) && draft.marks[p.id]?.r === 'OK' && !draft.marks[p.id]?.v);
    setMsg('Saving…');
    try {
      const j = await api.fpaAuditPost({ action: 'save', date, line: Number(line), model: sheetModel, mmId: dayModels.find((m) => m.model === sheetModel)?.mmId ?? null, brand, slot, remarks, round: { type: draft.type, model: draft.model || sheetModel, marks: draft.marks, result: res.result } });
      setDocs((list) => [...list.filter((d) => d.key !== j.doc.key), j.doc]);
      setMsg(`Saved · ${FPA_SLOTS.find((s) => s.k === slot).label} · ${draft.type} · ${res.result}${['FPA', 'LPA'].includes(draft.type) && res.result !== 'Open' ? ' · KPI 23 updated' : ''}${miss.length ? ` · ${miss.length} gauge reading(s) not written` : ''}`);
    } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const act = async (body, ok) => { try { const j = await api.fpaAuditPost({ ...body, key: doc.key }); if (j.doc) setDocs((list) => [...list.filter((d) => d.key !== j.doc.key), j.doc]); else load(); setMsg(ok); } catch (e) { setMsg(`Not done: ${e.message}`); } };

  const listDocs = useMemo(() => docs.filter((d) => d.date >= hist.from && d.date <= hist.to).sort((a, b) => b.date.localeCompare(a.date) || Number(a.line) - Number(b.line)), [docs, hist]);
  const exportSheet = (list, name) => {
    const used = new Set();
    const sheets = list.map((d) => { const sh = fpaSheet({ ...d, slots: slotsOf(d) }); let n = sh.name, i = 2; while (used.has(n)) n = `${sh.name.slice(0, 28)} ${i++}`; used.add(n); return { ...sh, name: n }; });
    const ng = ngRegister(list.map((d) => ({ ...d, slots: slotsOf(d) })));
    if (list.length > 1 || ng.length) {
      const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
      sheets.push({ name: 'NG register', cols: [11, 6, 24, 14, 9, 6, 20, 30, 30, 14, 12, 26, 14].map((width) => ({ width })), freezeRow: 1,
        rows: [['Date', 'Line', 'Model', 'Round', 'Type', 'S.No', 'Stage', 'Parameter', 'Specification', 'Method', 'Reading', 'Note', 'By'].map(H), ...ng.map((r) => [dmy(r.date), r.line, r.model, r.slot, r.type, r.sno, r.stage, r.param, r.spec, r.method, r.reading, r.note, r.by].map(C))] });
    }
    downloadXlsx(buildXlsx(sheets), name);
  };
  const S = doc ? sheetSummary({ ...doc, slots: slotsOf(doc) }) : null;

  // rows of the check sheet, with the S.No / Stage / Parameter cells spanning their rows
  const STAGES = useMemo(() => [...new Map(FPA_POINTS.map((p) => [p.sno, { sno: p.sno, stage: p.stage, ids: FPA_POINTS.filter((q) => q.sno === p.sno).map((q) => q.id) }])).values()], []);
  const visible = useMemo(() => (stage ? FPA_POINTS.filter((p) => p.sno === stage) : FPA_POINTS), [stage]);
  const spans = useMemo(() => {
    const st = {}, pa = {};
    visible.forEach((p, i) => { const a = `${p.sno}`, b = `${p.sno}|${p.param}`; st[a] = st[a] || { first: i, n: 0 }; st[a].n += 1; pa[b] = pa[b] || { first: i, n: 0 }; pa[b].n += 1; });
    return { st, pa };
  }, [visible]);

  if (!draft) return null;
  return (
    <div className="flex flex-col gap-3 p-3" data-testid="fpaaudit">
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <ClipboardList size={20} className="text-[#1F3864]" aria-hidden />
        <div className="mr-2">
          <b className="block text-fs-17 text-[#16324F]">FPA / LPA audit — Process audit report</b>
          <span className="text-fs-12 text-slate-500">{FPA_DOC.doc} · {FPA_DOC.rev} · first round of a model = FPA, 5–9 pm = LPA (KPI 23)</span>
        </div>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label="Date" />
        <div role="tablist" aria-label="Line" className="flex flex-wrap gap-1">
          {ALL.map((l) => <button key={l} type="button" role="tab" aria-selected={line === l} onClick={() => setLine(l)}
            className={`h-8 rounded-full border px-3 text-fs-12 font-bold ${line === l ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
            <span className="inline-flex items-center gap-1.5"><i style={{ width: 8, height: 8, borderRadius: 8, background: LINE_COLOR[l] || '#64748B', display: 'inline-block' }} />Line {l}</span></button>)}
        </div>
        <select value={model} onChange={(e) => setModel(e.target.value)} className="h-8 max-w-[22rem] rounded-md border border-slate-300 px-2 text-fs-12" aria-label="Model" data-testid="fpa-model">
          <option value="">{slotTop(slot) ? `Running in this round: ${slotTop(slot)}` : dayModels[0] ? `First of the day: ${dayModels[0].model}` : D.al ? 'No scan on this day' : 'Reading the line…'}</option>
          {dayModels.map((m) => <option key={m.model} value={m.model}>{m.model} · {m.company} · {nf(m.qty)} pcs from {String(m.first).padStart(2, '0')}:00</option>)}
          <option value="__other">Other model (type it)…</option>
        </select>
        {model === '__other' && <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Model" className="h-8 w-48 rounded-md border border-slate-300 px-2 text-fs-12" aria-label="Other model" />}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" disabled={!doc} onClick={() => exportSheet([doc], `Process audit L${line} ${date} ${sheetModel.replace(/[\\/:*?"<>|]/g, ' ')}.xlsx`)} data-lp-xl="keep" className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white disabled:opacity-40" data-testid="fpa-excel"><Download size={14} /> Excel (this sheet)</button>
        </div>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-3`}>
        <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Model</span><b className="text-fs-14 text-[#1F3864]" data-testid="fpa-sheet-model">{sheetModel || '—'}</b></div>
        <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Brand</span><b className="text-fs-14 text-[#1F3864]">{brand || '—'}</b></div>
        <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Date</span><b className="text-fs-14 text-[#1F3864]">{dmy(date)}</b></div>
        <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Inspected by</span><b className="text-fs-13 text-slate-800">{[...new Set(Object.values(slotsOf(doc)).map((x) => x?.by).filter(Boolean))].join(', ') || '—'}</b></div>
        <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Checked by</span><b className="text-fs-13 text-slate-800">{doc?.checkedBy ? `${doc.checkedBy} · ${String(doc.checkedAt || '').slice(0, 16)}` : '—'}</b></div>
        {S?.compliance != null && <div className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Compliance</span><b className="text-fs-14" style={{ color: S.ng ? '#B91C1C' : '#15803D' }}>{(S.compliance * 100).toFixed(1)}% · {S.ng} NG</b></div>}
        <div className="ml-auto flex flex-wrap gap-2">
          {doc && canCheck && (doc.checkedBy
            ? <button type="button" onClick={() => act({ action: 'check', undo: true }, 'Check removed')} className="h-8 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700">Remove check</button>
            : <button type="button" onClick={() => act({ action: 'check' }, 'Checked')} className="inline-flex h-8 items-center gap-1 rounded-md bg-[#1F3864] px-2.5 text-fs-12 font-bold text-white" data-testid="fpa-check"><ShieldCheck size={14} /> Mark checked</button>)}
          {doc && me.role === 'admin' && <button type="button" onClick={() => { if (window.confirm(`Delete the audit sheet of Line ${line}, ${dmy(date)}, ${sheetModel}? Its KPI 23 entries go too.`)) act({ action: 'delete' }, 'Deleted'); }} className="inline-flex h-8 items-center gap-1 rounded-md border border-red-300 px-2.5 text-fs-12 font-bold text-red-700"><Trash2 size={13} /> Delete</button>}
        </div>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <span className="text-fs-12 font-bold text-slate-600">Round:</span>
        {FPA_SLOTS.map((s) => {
          const x = roundResult(slotsOf(doc)[s.k]); const on = slot === s.k;
          return <button key={s.k} type="button" aria-pressed={on} onClick={() => setSlot(s.k)} data-testid={`fpa-slot-${s.k}`}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
            {s.label}{slotsOf(doc)[s.k] && <span className="rounded px-1 text-fs-11" style={RES_STYLE[x.result]}>{slotsOf(doc)[s.k].type} {x.result}</span>}</button>;
        })}
        <span className="h-6 w-px bg-slate-300" style={{ margin: "0 4px" }} />
        <select value={draft.type} disabled={!canFill} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className="h-8 rounded-md border border-slate-300 px-2 text-fs-12 font-bold" aria-label="Round type" data-testid="fpa-type">
          {ROUND_TYPES.map((t) => <option key={t} value={t}>{t === 'Process' ? 'Process audit' : t === 'FPA' ? 'FPA (first piece)' : 'LPA (last piece)'}</option>)}
        </select>
        <span className="text-fs-12 text-slate-600">{res.ok} OK · <b style={{ color: res.ng ? '#B91C1C' : undefined }}>{res.ng} NG</b> · {res.na} NA · {res.total - res.marked} left</span>
        <span className="rounded px-1.5 py-0.5 text-fs-12 font-bold" style={RES_STYLE[res.result]}>{res.result}</span>
        {canFill && <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={allOk} className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-600 px-2.5 text-fs-12 font-bold text-emerald-800" data-testid="fpa-allok"><CheckCheck size={14} /> Rest all OK</button>
          <button type="button" onClick={save} className="inline-flex h-8 items-center gap-1 rounded-md bg-[#1F3864] px-3 text-fs-12 font-bold text-white" data-testid="fpa-save"><Save size={14} /> Save round</button>
        </div>}
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}

      <div role="tablist" aria-label="Stage" className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" data-testid="fpa-stages">
        {[{ sno: 0, stage: 'All stages', ids: FPA_POINTS.map((p) => p.id) }, ...STAGES].map((g) => {
          const done = g.ids.filter((id) => draft.marks[id]?.r).length, ng = g.ids.filter((id) => draft.marks[id]?.r === 'NG').length;
          const on = stage === g.sno;
          return <button key={g.sno} type="button" role="tab" aria-selected={on} onClick={() => setStage(g.sno)} data-testid={`fpa-stage-${g.sno}`}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-fs-12 font-bold ${on ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            title={`${g.stage}: ${done} of ${g.ids.length} marked${ng ? `, ${ng} NG` : ''}`}>
            {g.sno ? `${g.sno}. ` : ''}{g.stage.length > 18 ? `${g.stage.slice(0, 17)}…` : g.stage}
            <span className="rounded px-1 text-fs-11" style={ng ? { background: '#DC2626', color: '#fff' } : done === g.ids.length ? { background: '#16A34A', color: '#fff' } : { background: on ? 'rgba(255,255,255,.2)' : '#E2E8F0' }}>{done}/{g.ids.length}</span></button>;
        })}
      </div>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full border-collapse" data-testid="fpa-table">
          <thead><tr>{['S.No', 'Resp.', 'Stage', 'Parameter', 'Specification', 'Method'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}
            {FPA_SLOTS.map((s) => <th key={s.k} className={`${th} text-center`} style={slot === s.k ? { ...TH, background: '#C55A11' } : TH}>{s.label}{slotsOf(doc)[s.k]?.type ? <span className="block text-fs-11 font-normal">{slotsOf(doc)[s.k].type}</span> : null}</th>)}</tr></thead>
          <tbody>
            {visible.map((p, i) => {
              const st = spans.st[`${p.sno}`], pa = spans.pa[`${p.sno}|${p.param}`];
              const m = draft.marks[p.id] || {};
              return (
                <React.Fragment key={p.id}>
                  {p.extra && i > 0 && !visible[i - 1].extra && <tr><td colSpan={11} className={`${td} font-bold`} style={{ background: '#F3F7FC' }}>Extra check point :-</td></tr>}
                  <tr data-testid={`fpa-row-${p.id}`}>
                    {st.first === i && <><td rowSpan={st.n} className={`${td} text-center font-bold`}>{p.sno}</td><td rowSpan={st.n} className={`${td} text-center`}>{p.resp}</td><td rowSpan={st.n} className={`${td} font-bold`} style={{ minWidth: 110 }}>{p.stage}</td></>}
                    {pa.first === i && <td rowSpan={pa.n} className={td} style={{ minWidth: 170 }}>{p.param}</td>}
                    <td className={td} style={{ minWidth: 190 }}>{p.spec}</td>
                    <td className={`${td} text-center`}>{p.method}</td>
                    {FPA_SLOTS.map((s) => {
                      if (s.k !== slot) {
                        const o = slotsOf(doc)[s.k]?.marks?.[p.id];
                        return <td key={s.k} className={`${td} text-center`} style={o?.r ? MARK_STYLE[o.r] : undefined} title={o?.n || ''}>{o ? [o.r, o.v].filter(Boolean).join(' · ') : ''}</td>;
                      }
                      return (
                        <td key={s.k} className={td} style={{ minWidth: 150, background: '#FFF7ED' }}>
                          <div className="flex gap-1">{MARKS.map((k) => <button key={k} type="button" disabled={!canFill} aria-pressed={m.r === k} onClick={() => setMark(p.id, { r: m.r === k ? '' : k })} data-testid={`fpa-${p.id}-${k}`}
                            className="h-7 flex-1 rounded text-fs-11 font-bold" style={m.r === k ? MARK_STYLE[k] : { border: '1px solid #CBD5E1', background: '#fff', color: '#475569' }}>{k}</button>)}</div>
                          {needsReading(p) && <input value={m.v || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { v: e.target.value })} placeholder={`Reading (${p.method})`} className="mt-1 h-7 w-full rounded border border-slate-300 px-1 text-fs-11" aria-label={`Reading of ${p.param}`} />}
                          {m.r === 'NG' && <input value={m.n || ''} disabled={!canFill} onChange={(e) => setMark(p.id, { n: e.target.value })} placeholder="What was wrong / action" className="mt-1 h-7 w-full rounded border border-red-300 px-1 text-fs-11" aria-label={`Note of ${p.param}`} />}
                        </td>
                      );
                    })}
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {stage > 0 && <div className="mt-2 flex flex-wrap gap-2">
          {canFill && <button type="button" onClick={() => setDraft((d) => ({ ...d, marks: { ...d.marks, ...Object.fromEntries(visible.filter((p) => !d.marks[p.id]?.r).map((p) => [p.id, { ...(d.marks[p.id] || {}), r: 'OK' }])) } }))} className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-600 px-2.5 text-fs-12 font-bold text-emerald-800" data-testid="fpa-stage-ok"><CheckCheck size={14} /> This stage: rest OK</button>}
          {stage < STAGES[STAGES.length - 1].sno ? <button type="button" onClick={() => setStage(STAGES[STAGES.findIndex((g) => g.sno === stage) + 1].sno)} className="h-8 rounded-md bg-[#1F3864] px-3 text-fs-12 font-bold text-white" data-testid="fpa-next">Next stage →</button>
            : canFill && <button type="button" onClick={save} className="inline-flex h-8 items-center gap-1 rounded-md bg-[#1F3864] px-3 text-fs-12 font-bold text-white"><Save size={14} /> Last stage — save round</button>}
        </div>}
        <label className="mt-2 block text-fs-12 font-bold text-slate-600">REMARKS
          <textarea rows={2} value={remarks} disabled={!canFill} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 text-fs-12 font-normal" aria-label="Remarks" /></label>
        {canFill && doc && remarks !== (doc.remarks || '') && <button type="button" onClick={() => act({ action: 'remarks', remarks }, 'Remarks saved')} className="mt-1 h-8 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700">Save remarks</button>}
      </div>

      <div className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <b className="text-fs-14 text-[#1F3864]">Audit sheets</b>
          <input type="date" value={hist.from} max={hist.to} onChange={(e) => e.target.value && setHist({ ...hist, from: e.target.value })} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label="History from" />
          –<input type="date" value={hist.to} min={hist.from} max={today} onChange={(e) => e.target.value && setHist({ ...hist, to: e.target.value })} className="h-8 rounded-md border border-slate-300 px-1.5 text-fs-12" aria-label="History to" />
          <span className="text-fs-12 text-slate-500">{listDocs.length} sheets · {listDocs.reduce((a, d) => a + sheetSummary({ ...d, slots: slotsOf(d) }).ng, 0)} NG</span>
          <button type="button" disabled={!listDocs.length} onClick={() => exportSheet(listDocs, `Process audit ${hist.from} to ${hist.to}.xlsx`)} data-lp-xl="keep" className="ml-auto inline-flex h-8 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white disabled:opacity-40" data-testid="fpa-excel-all"><Download size={14} /> Excel (all sheets + NG register)</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead><tr>{['Date', 'Line', 'Model', ...FPA_SLOTS.map((s) => s.label), 'Compliance', 'NG', 'Checked by'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {listDocs.map((d) => { const x = sheetSummary({ ...d, slots: slotsOf(d) }); return (
                <tr key={d.key} className="cursor-pointer hover:bg-sky-50" onClick={() => { setDate(d.date); setLine(String(d.line)); setTimeout(() => setModel(dayModels.some((m) => m.model === d.model) ? d.model : '__other'), 0); setOther(d.model); }}>
                  <td className={td}>{dmy(d.date)}</td><td className={td}>Line {d.line}</td><td className={`${td} font-bold`}>{d.model}</td>
                  {FPA_SLOTS.map((s) => { const rd = slotsOf(d)[s.k]; const r = roundResult(rd); return <td key={s.k} className={`${td} text-center`}>{rd ? <span className="rounded px-1 text-fs-11 font-bold" style={RES_STYLE[r.result]}>{rd.type} {r.result}</span> : ''}</td>; })}
                  <td className={`${td} text-right font-mono`}>{x.compliance == null ? '—' : `${(x.compliance * 100).toFixed(1)}%`}</td>
                  <td className={`${td} text-right font-mono`} style={{ color: x.ng ? '#B91C1C' : undefined }}>{x.ng}</td>
                  <td className={td}>{d.checkedBy || <span className="text-amber-700">not checked</span>}</td>
                </tr>); })}
              {!listDocs.length && <tr><td colSpan={11} className={`${td} text-slate-500`}>No audit sheet in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
