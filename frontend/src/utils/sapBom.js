/**
 * 28-12-2026 (plant: "yeh BOM hai CCM ke liye, isse idea lekar daal do … SAWM me default cheezen to wahi hongi"): the SAP BOM export of a
 * model (Material · Sr. Number · Component/Item Code · Item Description · QPA · UOM · Group · Priority · Usage prob. …) → the sheets the CCM
 * import reads (Parts + Model BOM). Lines of the same Sr. Number AND Group are alternates of one part: the one SAP uses (highest usage
 * probability, then priority 1) is the part, the others are kept beside it as text — they are never added to the cost or the weight.
 * SAP has no weight and no price: those stay empty to fill.
 */
const txt = (v) => String(v ?? '').trim();
const low = (v) => txt(v).toLowerCase().replace(/\s+/g, ' ');
const num = (v) => (txt(v) !== '' && Number.isFinite(Number(v)) ? Number(v) : 0);

/** the header row of a SAP BOM sheet → { h, C } | null */
export function sapHead(rows) {
  for (let h = 0; h < Math.min(15, (rows || []).length); h++) {
    const H = (rows[h] || []).map(low); const at = (re) => H.findIndex((x) => re.test(x));
    const C = { model: at(/^material$/), sr: at(/^sr\.? ?(number|no)|item number/), code: at(/component|item code/), name: at(/item description|component description/), qpa: at(/^qpa$/) >= 0 ? at(/^qpa$/) : at(/component quantity|^quantity$|^qty$/), uom: at(/^uom$|unit/), grp: at(/^group$|alt.*item group/), pri: at(/^priority$/), use: at(/usage prob/), strat: at(/^strategy$/), desc: at(/^description$/) };
    if (C.model >= 0 && C.sr >= 0 && C.code >= 0 && C.name >= 0 && C.qpa >= 0) return { h, C };
  }
  return null;
}

const GRP = [
  ['Packing', /polybag|carton|thermocol|\beps\b|strap|bopp|sticker|label|\blbl\b|manual|guideline/],
  ['Electricals', /plastic bag wiring|^timer (spin|wash)|selector switch|program selector|^switcher|capacitor|mains cord|power cord|\bwire\b|connector|^fuse/],
  ['Hardware', /^(screw|bolt|nut)\b|\btape\b|glue|grease|anabond|threadlock|loctite|foil/],
  ['Motors', /^motor (spin|wash)|(wash|spin) motor/],
  ['Mechanical / drive', /pulley|gear|reducer|belt|brake|shaft|spring|bellow|seal|gasket|rubber|valve|hose|pipe|dv ass/],
  ['Glass', /toughened|glass lid/], ['Plastic parts', /mesh|cover|panel|knob|\blid\b|\btub\b/],
];
/** 2D… = made here (moulded), except its sub-assemblies; everything else is bought */
const inHouse = (code, name) => /^2D/i.test(code) && !/ass(y|embly)?\b|sub asm/i.test(name);
export const groupOfName = (code, name) => (inHouse(code, name) ? 'Plastic parts' : GRP.find(([, re]) => re.test(low(name)))?.[0] || 'Other');

/** the plastic named in a description; else by the colour code (4–5 digits), if the same file names one plastic with that code */
const named = (code, name) => (/\bpc\b/i.test(name) ? 'PC' : /\babs\b/i.test(name) || /ABS/.test(code.slice(3)) ? 'ABS' : /\bpp\b/i.test(name) ? 'PP' : '');
const shade = (name) => /\b(\d{4,5})\b/.exec(name)?.[1] || '';

/**
 * rows of the sheet → { models: [{ code, desc, lines: [{ sr, code, name, qty, uom, kind, grp, mat, alt }] }], alts } | null
 */
export function sapBom(rows) {
  const H = sapHead(rows); if (!H) return null; const { C } = H;
  const all = rows.slice(H.h + 1).map((r, i) => ({ i, model: txt(r[C.model]), sr: txt(r[C.sr]), code: txt(r[C.code]), name: txt(r[C.name]).replace(/\s+/g, ' '), qty: num(r[C.qpa]), uom: C.uom >= 0 ? txt(r[C.uom]).toUpperCase() : '', grp: C.grp >= 0 ? txt(r[C.grp]) : '', pri: C.pri >= 0 ? num(r[C.pri]) : 0, use: C.use >= 0 ? num(r[C.use]) : 0, strat: C.strat >= 0 ? txt(r[C.strat]) : '', desc: C.desc >= 0 ? txt(r[C.desc]) : '' })).filter((x) => x.code && x.name && x.qty > 0);
  const by = {}; for (const x of all) { const s = shade(x.name), m = named(x.code, x.name); if (s && m) (by[s] = by[s] || new Set()).add(m); }
  const matOf = (x) => { const m = named(x.code, x.name); if (m) return m; const s = by[shade(x.name)]; return s?.size === 1 ? [...s][0] : ''; };
  const models = new Map(); let alts = 0;
  for (const x of all) {
    const m = models.get(x.model) || { code: x.model, desc: x.desc, sets: new Map() }; models.set(x.model, m);
    const k = x.grp ? `${x.sr}|${x.grp}` : `${x.sr}|#${x.i}`; if (!m.sets.has(k)) m.sets.set(k, []); m.sets.get(k).push(x);
  }
  return { models: [...models.values()].map((m) => ({ code: m.code, desc: m.desc, lines: [...m.sets.values()].map((g) => {
    const s = g.slice().sort((a, b) => b.use - a.use || (a.pri || 99) - (b.pri || 99) || a.i - b.i); const p = s[0]; alts += s.length - 1;
    const kind = inHouse(p.code, p.name) ? 'mould' : 'bop';
    const of = (a) => ({ code: a.code, name: a.name, qty: a.qty, uom: a.uom, pri: a.pri, strat: a.strat, use: a.use, kind: inHouse(a.code, a.name) ? 'mould' : 'bop', mat: matOf(a) });
    return { ag: s.length > 1 ? `${p.sr} ${p.grp}` : '', all: s.map(of), sr: p.sr, code: p.code, name: p.name, qty: p.qty, uom: p.uom, kind, grp: groupOfName(p.code, p.name), mat: kind === 'mould' ? matOf(p) || s.slice(1).map(matOf).find(Boolean) || '' : '', alt: s.slice(1).map((a) => `${a.code} ${a.name}`).join('; ') };
  }) })), alts };
}

const UOM = { M: 'QPA in metres', G: 'QPA in grams', ML: 'QPA in ml', KG: 'QPA in kg' };
/** the workbook with every SAP BOM sheet turned into the Parts + Model BOM sheets → { sheets, sap: { models, lines, alts } | null } */
export function sapSheets(sheets) {
  const parts = new Map(), bom = []; const sap = { models: [], lines: 0, alts: 0 }; const rest = [];
  for (const s of sheets || []) {
    const b = sapBom(s.rows); if (!b || !b.models.length) { rest.push(s); continue; }
    sap.alts += b.alts;
    for (const m of b.models) {
      sap.models.push({ code: m.code, desc: m.desc }); sap.lines += m.lines.length;
      const sum = new Map(); for (const l of m.lines) sum.set(l.code, (sum.get(l.code) || 0) + l.qty);   // the same part on two lines of a BOM: one part, the QPA added
      for (const l of m.lines) {
        const note = (u) => UOM[u] || '';
        if (!parts.has(l.code)) parts.set(l.code, [l.code, l.name, l.kind, l.grp, l.mat, sum.get(l.code), note(l.uom), l.alt, l.ag ? `${m.code} ${l.ag}` : '', l.ag ? 1 : '', l.ag ? l.all[0].strat : '', l.ag ? l.all[0].use : '']);
        // 28-12-2026: the alternates too, with their priority: in the list, not in the BOM of the model
        l.all.slice(1).forEach((a, i) => { if (!parts.has(a.code)) parts.set(a.code, [a.code, a.name, a.kind, l.grp, a.mat || l.mat, a.qty, note(a.uom), '', `${m.code} ${l.ag}`, i + 2, a.strat, a.use]); });
        if (sum.has(l.code)) { bom.push([m.code, l.code, l.name, sum.get(l.code)]); sum.delete(l.code); }
      }
    }
  }
  if (!sap.models.length) return { sheets, sap: null };
  return { sap, sheets: [{ name: 'Parts', rows: [['Part code', 'Part name', 'Type', 'Group', 'Material', 'QPA', 'Note', 'Alternate parts', 'Alternate group', 'Priority', 'Strategy', 'Usage %'], ...parts.values()] }, { name: 'Model BOM', rows: [['Model code', 'Part code', 'Part name', 'QPA'], ...bom] }, ...rest] };
}
