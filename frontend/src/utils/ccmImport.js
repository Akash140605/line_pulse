/**
 * 26-12-2026 (plant: "import excel achhe se manage ho jaye"): the CCM Excel, read into a PLAN that is shown before anything changes.
 *   a sheet with "Part name" / "Part code"            → the part list (new parts, and what changes on the known ones)
 *   a sheet that also has a "Model" column + QPA      → the parts of the models
 * A blank cell keeps what is there; a 0 sets it to 0. Total weight = weight × QPA, so a sheet with only the total and the QPA works too.
 */
import { KINDS, GROUPS, qpaOf, grpOf, setQpa } from './ccm';
import { isAlt } from './ccmAlt';
import { SRC, srcOf, srcIn } from './ccmCmp';
import { readingsOf, readingRows, mergeSpecs } from './ccmSpec';

const txt = (v) => String(v ?? '').trim();
const key = (v) => txt(v).toLowerCase().replace(/\s+/g, ' ');
/** a number as people type it: "3,200", "₹ 120", "3 %", "2.5 kg" → number | null (blank) | NaN */
export const numIn = (v) => { const s = txt(v); if (!s || s === '-' || s === '—') return null; const x = s.replace(/[₹,\s]/g, '').replace(/^(rs\.?|inr|usd|\$)/i, '').replace(/(%|kgs?|gms?|grams?|g|pcs|nos?\.?)$/i, ''); return x !== '' && Number.isFinite(Number(x)) ? Number(x) : NaN; };

const COLS = [   // field, header — the first that matches wins, so the order matters
  ['ag', /^alternate group/], ['pri', /^priority/], ['strat', /^strateg/], ['use', /^usage/], ['alt', /^alternate/], ['skip', /^sub-|^(cost|₹|used|share|change|diff\w*)\b|in set|a piece|compet.*total/],
  // 28-12-2026: the competitor's columns before ours (both say weight / QPA / material)
  ['cSrc', /compet.*source/], ['cFrom', /compet.*(from|country|supplier)/], ['cWt', /compet.*(weight|\bwt\b)/], ['cQpa', /compet.*(qpa|qty)/], ['cMat', /compet.*material/], ['cSpec', /compet.*(spec|remark|note)/], ['skip', /compet/], ['spec', /\bspec/], ['src', /source|make.*buy|in.?house/], ['from', /\bfrom\b|country|origin|supplier|vendor/], ['total', /total.*(weight|wt)|(weight|wt).*(total|set|x qpa|× qpa)/],
  ['model', /model/], ['name', /part ?name|^name$|description|item name/], ['code', /part ?(code|no|number)|^code$|item ?code/], ['part', /^part$|^item$/], ['sap', /\bsap\b/],
  ['wt', /weight|\bwt\b/], ['qpa', /\bqpa\b|qty|quantity|per (assembly|machine|set)|^nos\.?$/], ['scrap', /scrap|runner/], ['grp', /group|category/],
  ['kind', /type|kind/], ['mat', /material|\brm\b|resin|grade/], ['cur', /curr|^cur$|ccy/], ['loss', /loss|attrition/], ['adder', /adder|freight|duty/],
  ['smt', /^smt/], ['tht', /^tht/], ['test', /^test/], ['proc', /process|conversion|mould(ing)? ?(cost|₹|charge)/], ['price', /price|rate|cost/], ['note', /note|remark/],
];
/** the header row of a sheet → { h, C: {field: column}, models: [columns], kgCol, kgTotal } | null */
export function headOf(rows) {
  for (let h = 0; h < Math.min(30, (rows || []).length); h++) {
    const H = (rows[h] || []).map(key); const C = {}; const models = [];
    H.forEach((x, i) => { if (!x) return; const f = COLS.find(([, re]) => re.test(x))?.[0]; if (!f || f === 'skip') return; if (f === 'model') models.push(i); else if (C[f] == null) C[f] = i; });
    if (C.part != null) { if (C.name == null) C.name = C.part; else if (C.code == null) C.code = C.part; delete C.part; }
    if (C.sap != null) { if (C.code == null && !models.length) C.code = C.sap; else if (models.length) models.push(C.sap); delete C.sap; }
    const known = Object.keys(C).filter((k) => k !== 'name' && k !== 'code').length;
    if ((C.name != null || C.code != null) && (known || models.length || C.name != null && C.code != null)) return { h, C, models, kgCol: /kg/.test(H[C.wt] || ''), kgTotal: /kg/.test(H[C.total] || '') };
  }
  return null;
}

const NUMS = [['wt', 'Weight g'], ['qpa', 'QPA'], ['scrap', 'Scrap %'], ['price', 'Price'], ['loss', 'Loss %'], ['adder', 'Adder %'], ['proc', 'Process ₹'], ['smt', 'SMT ₹'], ['tht', 'THT ₹'], ['test', 'Test ₹'], ['cWt', 'Competitor weight g'], ['cQpa', 'Competitor QPA'], ['pri', 'Priority'], ['use', 'Usage %']];
const TEXTS = [['spec', 'Our spec', 120], ['cMat', 'Competitor material', 40], ['cSpec', 'Competitor spec', 120], ['alt', 'Alternate parts', 400], ['from', 'From', 40], ['cFrom', 'Competitor from', 40], ['ag', 'Alternate group', 60], ['strat', 'Strategy', 4]];
const LABEL = { ...Object.fromEntries(NUMS), ...Object.fromEntries(TEXTS), code: 'Code', name: 'Name', kind: 'Type', mat: 'Material', grp: 'Group', cur: 'Currency', note: 'Note', src: 'Source', cSrc: 'Competitor source' };
const r4 = (v) => Math.round(v * 10000) / 10000;

/** one row of a sheet → { fields given, warn: [], bad: [] } */
function rowOf(r, H) {
  const { C, kgCol, kgTotal } = H; const g = {}; const warn = [], bad = [];
  const name = C.name != null ? txt(r[C.name]).slice(0, 80) : ''; const code = C.code != null ? txt(r[C.code]).slice(0, 40) : '';
  if (name) g.name = name; if (code) g.code = code;
  for (const [f, l] of NUMS) {
    if (C[f] == null) continue; const v = numIn(r[C[f]]); if (v == null) continue;
    if (Number.isNaN(v) || v < 0) { bad.push(`${l} "${txt(r[C[f]])}" is not a number`); continue; }
    const kg = (f === 'wt' && kgCol) || ((f === 'wt' || f === 'cWt') && /kg/i.test(txt(r[C[f]]))); g[f] = r4(kg ? v * 1000 : v);
    if (['scrap', 'loss', 'adder'].includes(f) && v > 0 && v < 0.1) warn.push(`${l} ${v} — meant ${r4(v * 100)} %?`);
  }
  if (C.total != null) {
    const t0 = numIn(r[C.total]);
    if (t0 != null && !Number.isNaN(t0) && t0 >= 0) {
      const t = kgTotal || /kg/i.test(txt(r[C.total])) ? t0 * 1000 : t0;
      if (g.wt == null) { if (g.qpa > 0) g.wt = r4(t / g.qpa); else g._total = t; }   // only the total given: the weight of one = total ÷ QPA
      else if (g.qpa > 0 && Math.abs(g.wt * g.qpa - t) > Math.max(1, t * 0.01)) warn.push(`Total weight ${r4(t)} g ≠ ${g.wt} × ${g.qpa} — weight × QPA is taken`);
    }
  }
  if (C.kind != null) { const t = key(r[C.kind]); if (t) { g.kind = /assy|assembl|pcba/.test(t) ? 'assy' : /mould|mold|in.?house/.test(t) ? 'mould' : /bop|bought|buy|import/.test(t) ? 'bop' : /other/.test(t) ? 'other' : undefined; if (!g.kind) { delete g.kind; warn.push(`Type "${txt(r[C.kind])}" not known`); } } }
  if (C.mat != null && txt(r[C.mat])) g._mat = txt(r[C.mat]).slice(0, 40);
  if (C.grp != null && txt(r[C.grp])) { const x = GROUPS.find((y) => key(y) === key(r[C.grp])); if (x) g.grp = x; else warn.push(`Group "${txt(r[C.grp])}" not known`); }
  if (C.cur != null && txt(r[C.cur])) { const c = txt(r[C.cur]).toUpperCase(); const k = c === '$' ? 'USD' : c === '₹' || c === 'RS' ? 'INR' : c; if (/^[A-Z]{3}$/.test(k)) g.cur = k; else warn.push(`Currency "${c}" not known`); }
  for (const [f, , max] of TEXTS) if (C[f] != null && txt(r[C[f]])) g[f] = txt(r[C[f]]).slice(0, max);
  for (const f of ['src', 'cSrc']) if (C[f] != null && txt(r[C[f]])) { const x = srcIn(r[C[f]]); if (x) g[f] = x; else warn.push(`Source "${txt(r[C[f]])}" not known: In-house, Outsource or Import`); }
  if (C.note != null && txt(r[C.note])) g.note = txt(r[C.note]).slice(0, 120);
  return { g, warn, bad };
}

/**
 * sheets [{name, rows}] against the doc → the plan:
 *   parts: [{ key, sheet, row, st: 'new'|'upd'|'same'|'bad', id?, code, name, set: {field: value}, mat?, diff: [{l, a, b}], warn, bad }]
 *   boms:  [{ model id, name, rows: [{ key | id, qty }], had }]
 *   mats:  materials not in the list · curs: currencies not in the list · miss: models not found · sheets: what each sheet was read as
 */
export function planImport(sheets, doc, models = []) {
  const out = { parts: [], boms: [], mats: [], curs: [], miss: [], sheets: [], reads: [] };
  const byCode = new Map(), byName = new Map();
  for (const p of doc.parts || []) { if (p.code) byCode.set(key(p.code), p); if (!byName.has(key(p.name))) byName.set(key(p.name), p); }
  const matId = new Map((doc.mats || []).map((m) => [key(m.name), m]));
  const matName = Object.fromEntries((doc.mats || []).map((m) => [m.id, m.name]));
  const mBy = new Map(); for (const m of models) { if (m.code) mBy.set(key(m.code), m); if (!mBy.has(key(m.model))) mBy.set(key(m.model), m); }
  const seen = new Map();   // the parts of the file: code / name → plan row
  const newMat = new Map(), newCur = new Set(), miss = new Map(), bom = new Map();
  for (const s of sheets || []) {
    const rd = readingsOf(s.rows); if (rd) { out.reads.push(...rd); out.sheets.push({ name: s.name, as: 'reads', rows: rd.length }); continue; }   // 28-12-2026: the readings of the parts
    const H = headOf(s.rows); if (!H) { out.sheets.push({ name: s.name, as: null }); continue; }
    const isBom = H.models.length > 0; let cnt = 0;
    for (let i = H.h + 1; i < s.rows.length; i++) {
      const r = s.rows[i] || []; const { g, warn, bad } = rowOf(r, H);
      if (!g.name && !g.code) continue;
      if (/^(grand )?total$/i.test(g.name || g.code)) continue;
      cnt += 1;
      const kc = g.code ? `c:${key(g.code)}` : '', kn = g.name ? `n:${key(g.name)}` : '';
      let old = (g.code && byCode.get(key(g.code))) || null;
      if (!old && g.name) { const x = byName.get(key(g.name)); if (x && (!g.code || !x.code)) old = x; }
      if (!old && !g.name && g.code && byName.get(key(g.code))) { old = byName.get(key(g.code)); delete g.code; }   // a "Part" column with the name
      const prev = (kc && seen.get(kc)) || (!kc && kn && seen.get(kn)) || (old && seen.get(`i:${old.id}`)) || null;
      let row = prev;
      if (!prev || !isBom) {
        row = { key: `${s.name}|${i}`, sheet: s.name, row: i + 1, id: old?.id || null, code: g.code || old?.code || '', name: g.name || old?.name || '', set: {}, diff: [], warn, bad };
        const set = { ...g }; delete set._mat; delete set._total;
        if (isBom) delete set.qpa;   // the QPA of a model row belongs to the model
        if (g._total != null && set.wt == null) { const q = set.qpa ?? (old ? qpaOf(old) : 1); if (q > 0) set.wt = r4(g._total / q); }
        if (prev) { bad.push(`The same part is in row ${prev.row} too`); }
        if (!row.name) bad.push('Part name missing (and the code is not in the list)');
        if (g._mat) {
          const m = matId.get(key(g._mat));
          if (m) set.mat = m.id; else if ((g.kind || old?.kind || 'mould') === 'mould') { row.mat = g._mat; if (!newMat.has(key(g._mat))) newMat.set(key(g._mat), g._mat); }
        }
        if (!old) set.kind = set.kind || (g._mat ? 'mould' : set.price != null || set.cur ? 'bop' : set.wt ? 'mould' : 'other');
        const kind = set.kind || old?.kind;
        if (kind !== 'mould' && (set.grp || (old ? grpOf(old) : '')) !== 'Plastic parts') { delete set.mat; delete row.mat; }
        if (set.cur && set.cur !== 'INR' && !(set.cur in (doc.fx || {}))) newCur.add(set.cur);
        // the group of a part stays as its first BOM gave it; a part used somewhere does not become an alternate by the BOM of another model
        if (old && set.ag && set.ag !== old.ag && (old.ag || set.pri > 1)) { delete set.ag; delete set.pri; delete set.strat; delete set.use; }
        const was = (f) => (!old ? undefined : f === 'qpa' ? qpaOf(old) : f === 'grp' ? grpOf(old) : f === 'mat' ? old.mat : f === 'cur' ? old.cur || 'INR' : f === 'src' ? srcOf(old) : NUMS.some(([k]) => k === f) ? Number(old[f]) || 0 : old[f] || '');
        const show = (f, v) => (f === 'kind' ? KINDS[v] || v : f === 'src' || f === 'cSrc' ? SRC[v] || '—' : f === 'mat' ? matName[v] || '—' : v === '' || v == null ? '—' : v);
        if (old) for (const f of Object.keys(set)) { if (was(f) === set[f]) { delete set[f]; continue; } row.diff.push({ f, l: LABEL[f] || f, a: show(f, was(f)), b: show(f, set[f]) }); }
        if (old && row.mat) row.diff.push({ f: 'mat', l: 'Material', a: show('mat', old.mat), b: row.mat });
        row.set = set; row.kind = kind; row.wt = set.wt ?? old?.wt ?? 0; row.qpa = set.qpa ?? (old ? qpaOf(old) : 1);
        row.st = bad.length ? 'bad' : !old ? 'new' : row.diff.length ? 'upd' : 'same';
        out.parts.push(row);
        if (!prev) { for (const k of [kc, kn, old && `i:${old.id}`]) if (k && !seen.has(k)) seen.set(k, row); }
      }
      if (isBom) {
        const m = H.models.map((c) => mBy.get(key(r[c]))).find(Boolean); const label = H.models.map((c) => txt(r[c])).filter(Boolean)[0] || '';
        if (!label) { row.warn.push(`Row ${i + 1}: no model`); continue; }
        if (!m) { miss.set(label, (miss.get(label) || 0) + 1); continue; }
        const q = g.qpa ?? row.qpa; if (!(q > 0)) continue;
        const b = bom.get(m.id) || { model: m.id, name: m.model, code: m.code || '', rows: [], had: (doc.boms?.[m.id]?.rows || []).length }; bom.set(m.id, b);
        const x = b.rows.find((y) => y.key === row.key); if (x) x.qty = r4(x.qty + q); else b.rows.push({ key: row.key, qty: q });
      }
    }
    out.sheets.push({ name: s.name, as: isBom ? 'boms' : 'parts', rows: cnt });
  }
  out.boms = [...bom.values()]; out.mats = [...newMat.values()]; out.curs = [...newCur]; out.miss = [...miss.entries()].map(([name, rows]) => ({ name, rows }));
  return out;
}

/** the plan into a doc (changed in place) — opt { skip: Set of keys, addMats, replace, model } → { add, upd, boms, followed, lost (model rows whose part was not taken) } */
export function applyImport(doc, plan, mk, opt = {}) {
  const r = { add: 0, upd: 0, boms: 0, followed: 0, lost: 0 }; const idOf = {}; const skip = opt.skip || new Set();
  const mats = new Map((doc.mats || []).map((m) => [key(m.name), m.id]));
  if (opt.addMats !== false) for (const nm of plan.mats) if (!mats.has(key(nm))) { const id = mk(); doc.mats.push({ id, name: nm, rate: 0 }); mats.set(key(nm), id); }
  doc.fx = doc.fx || {}; for (const c of plan.curs) if (!(c in doc.fx)) doc.fx[c] = 0;
  for (const p of plan.parts) {
    if (p.id) idOf[p.key] = p.id;   // a known part with a wrong cell is not changed, but it stays in its models
    if (p.st === 'bad') continue;
    if (skip.has(p.key)) continue;
    const set = { ...p.set }; if (p.mat && mats.has(key(p.mat))) set.mat = mats.get(key(p.mat));
    if (p.id) {
      const o = doc.parts.find((x) => x.id === p.id); if (!o || !Object.keys(set).length) continue;
      if (set.qpa != null) { r.followed += setQpa(doc, o, set.qpa); delete set.qpa; }
      Object.assign(o, set); r.upd += 1;
    } else {
      const id = mk(); doc.parts.push({ id, code: '', name: p.name, kind: 'other', mat: '', wt: 0, scrap: 0, proc: 0, price: 0, cur: 'INR', loss: 0, adder: 0, qpa: 1, ...set }); idOf[p.key] = id; r.add += 1;
    }
  }
  // the readings: by code, else by name — also of the parts this file adds
  r.reads = 0; r.readParts = 0; r.readMiss = 0;
  for (const x of plan.reads || []) { const p = (x.code && doc.parts.find((y) => key(y.code) === key(x.code))) || (x.name && doc.parts.find((y) => key(y.name) === key(x.name))); if (!p) { if (x.rows.some((y) => y.o || y.c || y.s)) r.readMiss += 1; continue; } const k = mergeSpecs(p, x.rows); if (k) { r.reads += k; r.readParts += 1; } }
  const put = (mid, rows) => {
    const b = doc.boms[mid] || (doc.boms[mid] = { rows: [], extra: 0 }); const got = rows.filter((x) => idOf[x.key] && x.qty > 0).map((x) => ({ part: idOf[x.key], qty: x.qty }));
    r.lost += rows.length - got.length;
    if (!got.length) return;
    if (opt.replace !== false) b.rows = got; else for (const g of got) { const o = (b.rows || []).find((y) => y.part === g.part); if (o) o.qty = g.qty; else b.rows.push(g); }
    r.boms += 1;
  };
  doc.boms = doc.boms || {};
  for (const b of plan.boms) put(b.model, b.rows);
  if (opt.model) put(opt.model, plan.parts.filter((p) => p.st !== 'bad' && !skip.has(p.key) && !(p.set.pri > 1 || (p.set.pri == null && isAlt(doc.parts.find((x) => x.id === p.id))))).map((p) => ({ key: p.key, qty: p.qpa })));
  return r;
}

/** the format to fill (with what is there now) as a workbook of the xlsx library: Parts · Model BOM · How to fill */
export function formatBook(XLSX, doc, models = []) {
  const by = Object.fromEntries((doc.parts || []).map((p) => [p.id, p])); const matName = Object.fromEntries((doc.mats || []).map((m) => [m.id, m.name]));
  const v = (x) => (Number(x) ? Number(x) : '');
  const sheet = (aoa, w) => { const s = XLSX.utils.aoa_to_sheet(aoa); s['!cols'] = w.map((wch) => ({ wch })); s['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, aoa.length - 1), c: aoa[0].length - 1 } }) }; return s; };
  const wb = XLSX.utils.book_new();
  const head = ['Part code', 'Part name', 'Type', 'Group', 'Material', 'Weight g', 'QPA', 'Total weight g', 'Scrap %', 'Price', 'Currency', 'Loss %', 'Adder %', 'Process ₹', 'SMT ₹', 'THT ₹', 'Test ₹', 'Note', 'Our spec', 'Competitor material', 'Competitor spec', 'Competitor weight g', 'Competitor QPA', 'Alternate parts', 'Our source', 'Our from', 'Competitor source', 'Competitor from', 'Alternate group', 'Priority', 'Strategy', 'Usage %'];
  const rows = (doc.parts || []).map((p, i) => [p.code || '', p.name, KINDS[p.kind] || '', grpOf(p), matName[p.mat] || '', p.kind === 'assy' ? '' : v(p.wt), qpaOf(p), p.kind === 'assy' ? '' : { t: 'n', f: `F${i + 2}*G${i + 2}`, v: (Number(p.wt) || 0) * qpaOf(p) },
    v(p.scrap), v(p.price), p.kind === 'bop' ? p.cur || 'INR' : '', v(p.loss), v(p.adder), v(p.proc), v(p.smt), v(p.tht), v(p.test), p.note || '', p.spec || '', p.cMat || '', p.cSpec || '', v(p.cWt), v(p.cQpa), p.alt || '', SRC[srcOf(p)] || '', p.from || '', SRC[p.cSrc] || '', p.cFrom || '', p.ag || '', v(p.pri), p.strat || '', p.ag ? Number(p.use) || 0 : '']);
  XLSX.utils.book_append_sheet(wb, sheet([head, ...rows], [14, 32, 20, 18, 14, 10, 7, 14, 9, 10, 9, 8, 9, 10, 8, 8, 8, 28, 30, 18, 30, 18, 14, 40, 12, 18, 18, 18, 26, 9, 9, 9]), 'Parts');
  XLSX.utils.book_append_sheet(wb, sheet(readingRows(doc.parts, doc.cmp?.our || 'Dixon'), [20, 38, 26, 10, 18, 18, 18]), 'Readings');
  const mrows = [];
  for (const m of models) for (const r of doc.boms?.[m.id]?.rows || []) { const p = by[r.part]; if (!p) continue; const k = mrows.length + 2; mrows.push([m.code || '', m.model, p.code || '', p.name, v(p.wt), r.qty, { t: 'n', f: `E${k}*F${k}`, v: (Number(p.wt) || 0) * r.qty }]); }
  XLSX.utils.book_append_sheet(wb, sheet([['Model code', 'Model', 'Part code', 'Part name', 'Weight g', 'QPA', 'Total weight g'], ...mrows], [20, 24, 14, 32, 10, 7, 14]), 'Model BOM');
  XLSX.utils.book_append_sheet(wb, sheet([['How to fill', ''],
    ['Parts', 'One row a part. Known parts are found by Part code (else by Part name) and changed; others are added.'],
    ['Model BOM', 'One row for each part of a model: Model code or Model, Part code or Part name, QPA. A model in this sheet gets exactly these parts.'],
    ['Readings', 'One row a parameter of a part: the spec of the drawing, the reading of ours and of the competitor. Add rows for other parameters. Spec: 2.0 ± 0.1, 1.9 - 2.1, min 40, max 5. Many readings: 2.1/2.2/2.0.'],
    ['Priority', 'Parts with the same Alternate group stand for one place: 1 = the one used, 2, 3 … instead of it. Only priority 1 counts in the weights and the summary.'],
    ['Source', 'In-house · Outsource · Import. From = the country or the supplier.'],
    ['QPA', 'Quantity per assembly: how many of the part one machine takes.'], ['Competitor', 'The same part of the competitor: its material, spec, weight and QPA. QPA empty = as ours.'], ['Total weight g', 'Weight g × QPA, worked out by itself. If you only have the total, leave Weight g empty.'],
    ['Type', Object.values(KINDS).join(' · ')], ['Group', GROUPS.join(' · ')], ['Material', (doc.mats || []).map((m) => m.name).join(' · ')], ['Blank cell', 'Keeps what is there. Write 0 to set it to 0.'], ['%', 'Write 3 for 3 %.']], [18, 110]), 'How to fill');
  return wb;
}
