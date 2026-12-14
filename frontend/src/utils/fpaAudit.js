/**
 * FPA / LPA audit (14-12-2026, plant: "FPA LPA audit ka tab bnao iske base pe — model to mil ja rahe hai") — the plant's
 * Process audit check sheet (utils/fpaTemplate.js) filled on the screen: one sheet per date, line and model, five rounds
 * (9–11, 11–1, 1–3, 3–5, 5–9). Every round marks each check point OK / NG / NA (+ the reading for a gauge, torque meter …).
 *   round type   first round of a model on the day = FPA (first piece approval: shift start / model change),
 *                the 5–9 round = LPA (last piece approval, shift end), the others = Process audit (patrol)
 *   round result NG when any point is NG · OK when every point of the sheet is marked (NA counts as marked) · else Open
 * An FPA / LPA round with a result also becomes an entry of KPI 23 "FPA / LPA Audit" (api/fpa_audit.php does that).
 */
import { FPA_POINTS, FPA_SLOTS, FPA_DOC } from './fpaTemplate';

export const MARKS = ['OK', 'NG', 'NA'];
export const ROUND_TYPES = ['FPA', 'Process', 'LPA'];
/** gauges whose reading is written down (not only OK / NG) */
export const needsReading = (p) => !!p.method && !/^visual$/i.test(p.method.trim());

export const slotOfHour = (h) => FPA_SLOTS.find((s) => h >= s.from && h < s.to)?.k || (h < 9 ? 's1' : 's5');

/**
 * the models of a line in each round from its hour rows ([{ hour, models: [{ mmId, model, company, quantity }] }])
 * → { s1: [{ mmId, model, company, qty }] most first, … } and the day's list
 */
export function modelsBySlot(hours = []) {
  const by = {}, day = new Map();
  for (const h of hours || []) {
    const k = slotOfHour(Number(h.hour));
    for (const m of h.models || []) {
      const q = Number(m.quantity ?? m.qty) || 0; if (!(q > 0) || !m.model) continue;
      by[k] = by[k] || new Map();
      const key = String(m.mmId ?? m.model);
      const o = by[k].get(key) || { mmId: m.mmId ?? null, model: m.model, company: m.company || m.companyTitle || '', qty: 0 };
      o.qty += q; by[k].set(key, o);
      const d = day.get(key) || { mmId: m.mmId ?? null, model: m.model, company: m.company || m.companyTitle || '', qty: 0, first: Number(h.hour) };
      d.qty += q; d.first = Math.min(d.first, Number(h.hour)); day.set(key, d);
    }
  }
  const out = Object.fromEntries(Object.entries(by).map(([k, m]) => [k, [...m.values()].sort((a, b) => b.qty - a.qty)]));
  out.day = [...day.values()].sort((a, b) => a.first - b.first || b.qty - a.qty);
  return out;
}

/** the type a round gets by default: the model's first round of the day FPA, 5–9 LPA, else Process audit */
export function defaultType(slotKey, doc) {
  if (slotKey === 's5') return 'LPA';
  const filled = FPA_SLOTS.filter((s) => doc?.slots?.[s.k] && Object.keys(doc.slots[s.k].marks || {}).length).map((s) => s.k);
  const first = filled.length ? filled[0] : slotKey;
  return FPA_SLOTS.findIndex((s) => s.k === slotKey) <= FPA_SLOTS.findIndex((s) => s.k === first) ? 'FPA' : 'Process';
}

/** { ok, ng, na, marked, total, result: 'OK' | 'NG' | 'Open', ngPoints: [point] } of one round */
export function roundResult(round, points = FPA_POINTS) {
  const marks = round?.marks || {};
  let ok = 0, ng = 0, na = 0;
  const ngPoints = [];
  for (const p of points) {
    const r = marks[p.id]?.r;
    if (r === 'OK') ok += 1; else if (r === 'NG') { ng += 1; ngPoints.push(p); } else if (r === 'NA') na += 1;
  }
  const marked = ok + ng + na, total = points.length;
  return { ok, ng, na, marked, total, result: ng > 0 ? 'NG' : marked >= total ? 'OK' : 'Open', ngPoints };
}

/** a whole sheet: rounds done, NG points, compliance = OK ÷ (OK + NG) */
export function sheetSummary(doc, points = FPA_POINTS) {
  const rounds = FPA_SLOTS.map((s) => ({ ...s, type: doc?.slots?.[s.k]?.type || null, ...roundResult(doc?.slots?.[s.k], points) })).filter((r) => r.marked > 0);
  const ok = rounds.reduce((a, r) => a + r.ok, 0), ng = rounds.reduce((a, r) => a + r.ng, 0);
  return { rounds, ok, ng, compliance: ok + ng ? ok / (ok + ng) : null, result: rounds.some((r) => r.result === 'NG') ? 'NG' : rounds.length && rounds.every((r) => r.result === 'OK') ? 'OK' : rounds.length ? 'Open' : '' };
}

/** every NG of a list of sheets, for the NG register: [{ date, line, model, slot, type, sno, stage, param, spec, method, reading, note, by }] */
export function ngRegister(docs = [], points = FPA_POINTS) {
  const out = [];
  for (const d of docs) for (const s of FPA_SLOTS) {
    const rd = d.slots?.[s.k]; if (!rd) continue;
    for (const p of points) {
      const m = rd.marks?.[p.id];
      if (m?.r === 'NG') out.push({ date: d.date, line: d.line, model: d.model, slot: s.label, type: rd.type || '', sno: p.sno, stage: p.stage, param: p.param, spec: p.spec, method: p.method, reading: m.v || '', note: m.n || '', by: rd.by || '' });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line));
}

export const docKey = (date, line, model) => `${date}|${line}|${String(model || '').trim().toUpperCase()}`;

/** the plant's sheet as an Excel sheet (same columns and merged cells), the marks of every round in its column */
export function fpaSheet(doc, points = FPA_POINTS) {
  const rows = [], merges = [];
  const put = (r, c, cell) => { rows[r] = rows[r] || []; rows[r][c] = cell; };
  const T = (v, s = 'hprText') => ({ v: v ?? '', s });
  const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
  // header (rows 0–4 as the plant's sheet)
  put(0, 0, T('MODEL', 'hprLabel')); put(0, 2, T(doc.model, 'hprText'));
  put(1, 0, T('BRAND', 'hprLabel')); put(1, 2, T(doc.brand || '', 'hprText'));
  put(2, 0, T('DATE', 'hprLabel')); put(2, 2, T(dmy(doc.date), 'hprText'));
  merges.push('A1:B1', 'A2:B2', 'A3:B3', 'D1:E3', 'F1:G1', 'F2:G3', 'H1:I1', 'H2:I3', 'J1:K3', 'D4:F4', 'G4:K4');
  put(0, 3, T(`${FPA_DOC.title}\nLine ${doc.line}`, 'hprHead'));
  put(0, 5, T('INSPECTED BY', 'hprHead')); put(1, 5, T(doc.inspectedBy || [...new Set(Object.values(doc.slots || {}).map((x) => x?.by).filter(Boolean))].join(', '), 'hprCenter'));
  put(0, 7, T('CHECKED BY', 'hprHead')); put(1, 7, T(doc.checkedBy ? `${doc.checkedBy}${doc.checkedAt ? `\n${doc.checkedAt.slice(0, 16)}` : ''}` : '', 'hprCenter'));
  put(0, 9, T(`${FPA_DOC.doc}\n${FPA_DOC.rev}\n${FPA_DOC.issue}`, 'hprText'));
  put(3, 3, T(FPA_DOC.company, 'hprHead')); put(3, 6, T('OBSERVATION', 'hprHead'));
  ['S.No.', 'Resp.', 'Stage', 'Parameter', 'Specification', 'Method', ...FPA_SLOTS.map((s) => {
    const rd = doc.slots?.[s.k];
    return `${s.label}${rd?.type ? `\n${rd.type}` : ''}${rd?.model && rd.model !== doc.model ? `\n${rd.model}` : ''}`;
  })].forEach((h, c) => put(4, c, T(h, 'hprHead')));
  // body: one row per check point; S.No / Resp / Stage (and a shared parameter) merged over their rows
  let r = 5;
  const first = new Map(), last = new Map(), pFirst = new Map(), pLast = new Map();
  for (const p of points) {
    if (p.extra && !rows.some((x) => x?.[0]?.v === 'Extra Check point : -')) { put(r, 0, T('Extra Check point : -', 'hprLabel')); merges.push(`A${r + 1}:K${r + 1}`); r += 1; }
    const sk = `${p.sno}`; if (!first.has(sk)) first.set(sk, r); last.set(sk, r);
    const pk = `${p.sno}|${p.param}`; if (!pFirst.has(pk)) pFirst.set(pk, r); pLast.set(pk, r);
    put(r, 0, T(first.get(sk) === r ? p.sno : '', 'hprCenter')); put(r, 1, T(first.get(sk) === r ? p.resp : '', 'hprCenter')); put(r, 2, T(first.get(sk) === r ? p.stage : '', 'hprCenter'));
    put(r, 3, T(pFirst.get(pk) === r ? p.param : '', 'hprText')); put(r, 4, T(p.spec, 'hprText')); put(r, 5, T(p.method, 'hprCenter'));
    FPA_SLOTS.forEach((s, i) => {
      const m = doc.slots?.[s.k]?.marks?.[p.id];
      const txt = m ? [m.r, m.v, m.n].filter(Boolean).join(' · ') : '';
      put(r, 6 + i, T(txt, m?.r === 'OK' ? 'gDone' : m?.r === 'NG' ? 'gLate' : 'hprCenter'));
    });
    r += 1;
  }
  const L = (c) => 'ABCDEFGHIJK'[c];
  for (const [k, a] of first) { const b = last.get(k); if (b > a) for (const c of [0, 1, 2]) merges.push(`${L(c)}${a + 1}:${L(c)}${b + 1}`); }
  for (const [k, a] of pFirst) { const b = pLast.get(k); if (b > a) merges.push(`D${a + 1}:D${b + 1}`); }
  // round results and remarks
  put(r, 0, T('Round result', 'hprLabel')); merges.push(`A${r + 1}:F${r + 1}`);
  FPA_SLOTS.forEach((s, i) => { const x = roundResult(doc.slots?.[s.k], points); put(r, 6 + i, T(x.marked ? `${x.result} (${x.ok} OK · ${x.ng} NG)` : '', x.result === 'NG' ? 'gLate' : x.result === 'OK' && x.marked ? 'gDone' : 'hprCenter')); });
  r += 1;
  put(r, 0, T(`REMARKS - ${doc.remarks || ''}`, 'hprText')); merges.push(`A${r + 1}:K${r + 1}`);
  const rowHeights = { 1: 20, 2: 20, 3: 20, 4: 24, 5: 42, [r + 1]: 40 };   // 1-based rows
  for (let i = 6; i < r; i++) rowHeights[i] = 30;
  return { name: `L${doc.line} ${doc.date} ${doc.model}`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), cols: [6, 9, 20, 40, 40, 13, 16, 16, 16, 16, 16].map((width) => ({ width })), rows, merges, rowHeights };
}
