/**
 * Monthly CAPA (14-12-2026, plant: "yse ppt generate ho proper or monthly capa ka tab bnao") — the plant's
 * "Top Defect Action" deck from Dixon MES data, month by month:
 *   1  RTY performance trend        production and RTY of every month and line (RTY = 1 − defects ÷ production, as the plant's deck)
 *   2  IPQC defect summary          defects (rework + rejection rows of the Loss / Quality entry) by category and month
 *   per category (Moulding, Process, Part … as chosen):
 *      Pareto                       its defect types, most first, to ~80 % (6 … 12 rows) + Others
 *      Top 5                        quantity, month trend, main root cause / action (share of the pieces), worst line
 *      CAPA sheet                   defect % of every month (pieces ÷ production), cause (why-why), action, photos, resp., status
 * Cause / action / owner / status come from the RCA register of the defect (the newest, fullest one) and can be overwritten
 * on the page (store 'capa_month', key "cat|DEFECT").
 */
import { lineName } from './reworkReport';

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const CAPA_CATS = ['Moulding', 'Process', 'Part', 'Assy'];
export const CAPA_DEFAULT_CATS = ['Moulding', 'Process', 'Part'];
export const CAPA_RTY_TARGET = 97;
export const CAPA_TOP = 5;

const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const keyOf = (s) => tidy(s).toUpperCase();
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
/** 'Tub Scratch/Broken' style name of a defect (the most used spelling of it) */
const given = (s) => (s === 'Not given' ? '' : s);
const titleOf = (s) => tidy(s).toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

export function monthsOf(from, to) {
  const out = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) {
    out.push({ key: `${y}-${String(m).padStart(2, '0')}`, label: MONTH_NAMES[m - 1], short: MONTH_NAMES[m - 1].slice(0, 3), year: y });
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** 15-12-2026 (plant: "weekly ka bhi chahiye, week wise nikal len"): Monday-to-Sunday weeks of a period, as the months above */
const addD = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const mondayOf = (d) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return addD(d, -((w + 6) % 7)); };
const isoWeek = (d) => { const t = new Date(`${d}T00:00:00Z`); const th = new Date(t); th.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7)); const y0 = new Date(Date.UTC(th.getUTCFullYear(), 0, 4)); return 1 + Math.round(((th - y0) / 864e5 - 3 + ((y0.getUTCDay() + 6) % 7)) / 7); };
export function weeksOf(from, to) {
  const out = [];
  for (let m = mondayOf(from); m <= to; m = addD(m, 7)) {
    const a = m < from ? from : m, b = addD(m, 6) > to ? to : addD(m, 6);
    const dm = (x) => `${x.slice(8, 10)}-${x.slice(5, 7)}`;
    out.push({ key: m, label: `Week ${isoWeek(m)} (${dm(a)} – ${dm(b)})`, short: `W${isoWeek(m)}`, year: Number(m.slice(0, 4)), week: true, from: a, to: b });
  }
  return out;
}

/** 'Aug–Nov 2026', 'Nov 2026', 'Dec 2026–Jan 2027' */
export function periodLabel(months, long = false) {
  if (!months.length) return '';
  if (months[0].week) { const a = months[0], b = months[months.length - 1]; return a.key === b.key ? `${a.short} ${a.year} (${a.from.slice(8, 10)}-${a.from.slice(5, 7)} – ${a.to.slice(8, 10)}-${a.to.slice(5, 7)})` : `${a.short}–${b.short} ${b.year} (weekly)`; }
  const a = months[0], b = months[months.length - 1];
  const n = (x) => (long ? x.label : x.short);
  if (a.key === b.key) return `${n(a)} ${a.year}`;
  return a.year === b.year ? `${n(a)}–${n(b)} ${b.year}` : `${n(a)} ${a.year}–${n(b)} ${b.year}`;
}

/** the main value of a field over rows (by pieces): { name, share } */
function mainOf(rows, field, blank = 'Not given') {
  const m = new Map(); let all = 0;
  for (const r of rows) { const k = tidy(r[field]) || blank; m.set(k, (m.get(k) || 0) + r.total); all += r.total; }
  const best = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best && all > 0 ? { name: best[0] === blank ? blank : titleOf(best[0]), share: best[1] / all } : { name: blank, share: 0 };
}

/** the CAPA text of a defect from the RCA register: the newest record of that defect with the most written */
export function capaFromRca(rca = {}, defectKey, { from = '', to = '' } = {}) {
  let best = null, bestScore = -1;
  for (const [k, rec] of Object.entries(rca || {})) {
    if (!rec) continue;
    const [date, , , ...raw] = k.split('|');
    if (keyOf(raw.join('|')) !== defectKey) continue;
    const whys = (Array.isArray(rec.whys) ? rec.whys : []).map(tidy).filter(Boolean);
    const words = whys.join(' ').length + tidy(rec.rootCause).length + tidy(rec.action).length + tidy(rec.preventive).length;
    if (!words) continue;
    const inPeriod = (!from || date >= from) && (!to || date <= to);
    const score = (inPeriod ? 1e9 : 0) + words * 1e3 + Number(String(date).replace(/-/g, '')) / 1e5;
    if (score > bestScore) { bestScore = score; best = { date, rec, whys }; }
  }
  if (!best) return null;
  const { rec, whys } = best;
  const cause = whys.length ? whys.map((w, i) => `Why${i + 1}: ${w}`).join('\n') : tidy(rec.rootCause);
  const action = [tidy(rec.action), tidy(rec.preventive) ? `Preventive: ${tidy(rec.preventive)}` : ''].filter(Boolean).join('\n');
  const status = rec.status === 'closed' ? `Closed${rec.closeDate ? ` ${dmy(rec.closeDate)}` : ''}` : rec.targetDate ? `Target ${dmy(rec.targetDate)}` : 'Open';
  const photos = (rec.evidence || []).filter((e) => /^image\//.test(e.type || '') || /\.(jpe?g|png|webp|gif)$/i.test(e.name || ''))
    .sort((a, b) => (a.tag === 'after' ? 1 : 0) - (b.tag === 'after' ? 1 : 0)).slice(0, 2);
  return { cause, action, resp: tidy(rec.owner || rec.dept), status, photos, from: best.date };
}

/**
 * days = oleRange(...).days of the period, ids = lines, stations = stationsFor(...), sheet = reworkSheet(...).rows,
 * rca = RCA register, cats = categories that get their own slides, edits = { 'cat|DEFECT': { cause, action, resp, status } }
 */
/** Indian financial year of a month key: '2026-08' → '2026-27' */
export const fyOf = (m) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)); const a = mo >= 4 ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, '0')}`; };

export function monthlyCapa({ days = [], ids = [], stations = [], sheet = [], rca = {}, from, to, cats = CAPA_DEFAULT_CATS, edits = {}, top = CAPA_TOP, rtyTarget = CAPA_RTY_TARGET, unit = 'month', customer = '', lines = null } = {}) {
  // 15-12-2026 (plant: "week wise bhi nikal len, customer wise chahen to wese bhi"): months or weeks; one customer or all
  const months = unit === 'week' ? weeksOf(from, to) : monthsOf(from, to);
  const mk = unit === 'week' ? mondayOf : (d) => d.slice(0, 7);
  const cu = String(customer || '').trim().toUpperCase();
  const coOf = (x) => String(x || '').trim().toUpperCase();
  if (cu) sheet = (sheet || []).filter((r) => coOf(r.brand) === cu);
  // a customer's production: the line scans of that customer's models (the line rows have no model split)
  const custProd = cu && lines ? (() => {
    const m = new Map();
    for (const L of lines) {
      const co = Object.fromEntries((L.models || []).map((x) => [x.mmId, coOf(x.company || L.mmCo?.[x.mmId])]));
      for (const [d, , mm, q] of L.dhm || []) if (d >= from && d <= to && co[mm] === cu && q > 0) { const k = `${mk(d)}|${L.line}`; m.set(k, (m.get(k) || 0) + q); }
    }
    return m;
  })() : null;
  const lineIds = ids.map(String);

  // ── production and RTY of every month and line (14-12-2026, as the plant's deck: RTY = 1 − defects ÷ production; a
  //    line-month with no quality entry at all has no RTY — not 100 %)
  const prodOf = (m, l) => custProd ? (custProd.get(`${m}|${l}`) || 0) : days.filter((d) => mk(d.date) === m && d.date >= from && d.date <= to)
    .reduce((a, d) => a + (d.byLine?.[l]?.ok !== false ? (d.byLine?.[l]?.rows || []) : []).filter((r) => !r.closed && !r.future).reduce((b, r) => b + (r.qty || 0), 0), 0);
  const defRows = (sheet || []).filter((r) => r.date >= from && r.date <= to && r.total > 0);
  const rtyLine = [];
  for (const m of months) for (const l of lineIds) {
    const prod = prodOf(m.key, l);
    const R0 = defRows.filter((r) => String(r.line) === l && mk(r.date) === m.key);
    const def = R0.reduce((a, r) => a + r.total, 0);
    if (prod > 0) rtyLine.push({ month: m.key, label: m.label, line: l, name: lineName(l), prod, def, rty: R0.length ? Math.max(0, 1 - def / prod) : null });
  }
  const wRty = (list) => { const L = list.filter((x) => x.rty != null); const p = L.reduce((a, x) => a + x.prod, 0); return p > 0 ? L.reduce((a, x) => a + x.rty * x.prod, 0) / p : null; };
  const rtyMonth = months.map((m) => { const L = rtyLine.filter((x) => x.month === m.key); return { month: m.key, label: m.label, short: m.short, prod: L.reduce((a, x) => a + x.prod, 0), rty: wRty(L) }; });
  const prodAll = rtyMonth.reduce((a, x) => a + x.prod, 0);
  const rtyAll = wRty(rtyLine);
  const withRty = rtyMonth.filter((x) => x.rty != null);
  const above = withRty.filter((x) => x.rty * 100 >= rtyTarget).length;
  const best = [...withRty].sort((a, b) => b.rty - a.rty)[0] || null, worst = [...withRty].sort((a, b) => a.rty - b.rty)[0] || null;

  // ── defects (rework + rejection rows) of the period, by category and month
  const rows = (sheet || []).filter((r) => r.date >= from && r.date <= to && lineIds.includes(String(r.line)) && r.total > 0)
    .map((r) => ({ ...r, cat: tidy(r.cat) || 'Not set', dkey: keyOf(r.defect) || 'NOT GIVEN', m: mk(r.date) }));
  const total = rows.reduce((a, r) => a + r.total, 0);
  const catTotals = new Map();
  for (const r of rows) catTotals.set(r.cat, (catTotals.get(r.cat) || 0) + r.total);
  const catList = [...catTotals.entries()].sort((a, b) => b[1] - a[1]).map(([cat, qty]) => ({ cat, qty, share: total ? qty / total : 0 }));
  const byMonthCat = months.map((m) => ({ month: m.key, short: m.short, ...Object.fromEntries(catList.map((c) => [c.cat, rows.filter((r) => r.m === m.key && r.cat === c.cat).reduce((a, r) => a + r.total, 0)])) }));
  const monthDef = months.map((m) => { const def = rows.filter((r) => r.m === m.key).reduce((a, r) => a + r.total, 0); const prod = rtyMonth.find((x) => x.month === m.key)?.prod || 0; return { month: m.key, label: m.label, short: m.short, def, prod, rate: prod ? def / prod : null }; });

  // ── one section per chosen category
  const nameOf = new Map();   // the most used spelling of a defect
  { const c = new Map(); for (const r of rows) { const k = `${r.dkey}|${tidy(r.defect)}`; c.set(k, (c.get(k) || 0) + r.total); }
    for (const [k, n] of [...c.entries()].sort((a, b) => b[1] - a[1])) { const dk = k.split('|')[0]; if (!nameOf.has(dk)) nameOf.set(dk, titleOf(k.slice(dk.length + 1)) || 'Not given'); } }
  const sections = cats.filter((c) => catTotals.get(c) > 0).map((cat) => {
    const R = rows.filter((r) => r.cat === cat);
    const ct = R.reduce((a, r) => a + r.total, 0);
    const G = new Map();
    for (const r of R) { const g = G.get(r.dkey) || { key: r.dkey, defect: nameOf.get(r.dkey) || r.dkey, qty: 0, rows: [] }; g.qty += r.total; g.rows.push(r); G.set(r.dkey, g); }
    const types = [...G.values()].sort((a, b) => b.qty - a.qty || a.defect.localeCompare(b.defect));
    // Pareto rows: to 80 % of the pieces, at least 6 and at most 12, the rest as "Others"
    let run = 0, n = 0;
    for (const t of types) { n += 1; run += t.qty; if (n >= 12 || (n >= 6 && run / ct >= 0.8)) break; }
    n = Math.min(Math.max(n, Math.min(6, types.length)), 12);
    let cum = 0;
    const pareto = types.slice(0, n).map((t) => { cum += t.qty; return { defect: t.defect, qty: t.qty, share: t.qty / ct, cum: cum / ct }; });
    const rest = types.slice(n);
    const others = rest.length ? { defect: `Others (${rest.length} types)`, qty: rest.reduce((a, t) => a + t.qty, 0), share: rest.reduce((a, t) => a + t.qty, 0) / ct, cum: 1, types: rest.length } : null;
    const k80 = (() => { let s = 0; for (let i = 0; i < types.length; i++) { s += types[i].qty; if (s / ct >= 0.8) return { n: i + 1, share: s / ct }; } return { n: types.length, share: 1 }; })();
    const topList = types.slice(0, top).map((t, i) => {
      const byMonth = Object.fromEntries(months.map((m) => [m.key, t.rows.filter((r) => r.m === m.key).reduce((a, r) => a + r.total, 0)]));
      const pctByMonth = Object.fromEntries(months.map((m) => { const p = rtyMonth.find((x) => x.month === m.key)?.prod || 0; return [m.key, p ? byMonth[m.key] / p : null]; }));
      const lineSh = mainOf(t.rows.map((r) => ({ ...r, ln: `Line-${r.line}` })), 'ln');
      // 15-12-2026: qty of each line (the single-month deck shows the top 5 line by line instead of a one-point trend)
      const byLine = {}; for (const r of t.rows) byLine[String(r.line)] = (byLine[String(r.line)] || 0) + r.total;
      const auto = capaFromRca(rca, t.key, { from, to });
      const ed = edits?.[`${cat}|${t.key}`] || {};
      const pick = (f, fb) => (tidy(ed[f]) ? String(ed[f]) : fb);
      return {
        sr: i + 1, key: t.key, defect: t.defect, qty: t.qty, share: t.qty / ct, byMonth, pctByMonth, byLine,
        cause: mainOf(t.rows, 'cause'), action: mainOf(t.rows, 'action'), worst: lineSh,
        capa: { cause: pick('cause', auto?.cause || given(mainOf(t.rows, 'cause').name)), action: pick('action', auto?.action || given(mainOf(t.rows, 'action').name)), resp: pick('resp', auto?.resp || ''), status: pick('status', auto?.status || ''), photos: Array.isArray(ed.photos) && ed.photos.length ? ed.photos : auto?.photos || [], photosOwn: Array.isArray(ed.photos) && ed.photos.length > 0, fromRca: !!auto, edited: Object.keys(ed).some((f) => (f === 'photos' ? Array.isArray(ed.photos) && ed.photos.length > 0 : tidy(ed[f]))) },
      };
    });
    const topQty = topList.reduce((a, t) => a + t.qty, 0);
    return { cat, total: ct, share: total ? ct / total : 0, typeCount: types.length, pareto, others, k80, top: topList, topQty, topShare: ct ? topQty / ct : 0, trend: months.map((m) => ({ month: m.key, short: m.short, ...Object.fromEntries(topList.map((t) => [t.defect, t.byMonth[m.key]])) })) };
  });

  // ── what the summary slide says (worked out, not typed)
  const insights = [];
  if (catList.length >= 2 && total) {
    const [a, b] = catList;
    insights.push({ title: catList.length > 2 ? 'Two categories drive the problem' : 'Where the defects are', text: `${a.cat} (${pc1(a.share)}) and ${b.cat} (${pc1(b.share)}) account for ${pc1(a.share + b.share)} of all defects.` });
  }
  const allTypes = sections.flatMap((s) => s.top.map((t) => ({ ...t, cat: s.cat })));
  const big = [...allTypes].sort((x, y) => y.qty - x.qty)[0];
  if (big && total && big.cause.name !== 'Not given') insights.push({ title: `${big.defect} is the single biggest defect`, text: `${nf(big.qty)} pcs (${pc1(big.qty / total)} of total), ${big.cause.name.toLowerCase()} is the cause in ${pc0(big.cause.share)} of cases.` });
  const secMain = sections.map((s) => ({ s, c: mainOf(s.top.flatMap((t) => rows.filter((r) => r.cat === s.cat && r.dkey === t.key)), 'cause') })).sort((x, y) => y.s.total - x.s.total).find((x) => x.s.top.length >= 2 && x.c.name !== 'Not given');
  if (secMain) {
    const two = secMain.s.top.filter((t) => t.cause.name === secMain.c.name).slice(0, 2);
    insights.push({ title: `${secMain.s.cat} defects: ${secMain.c.name.toLowerCase()}`, text: two.length >= 2 ? `${two[0].defect} (${nf(two[0].qty)}) and ${two[1].defect} (${nf(two[1].qty)}) are both traced to ${secMain.c.name.toLowerCase()}.` : `${pc0(secMain.c.share)} of its top-${top} pieces are traced to ${secMain.c.name.toLowerCase()}.` });
  }
  const mDef = monthDef.filter((x) => x.def > 0);
  if (mDef.length >= 2) {
    const peak = [...mDef].sort((a, b) => b.def - a.def)[0], last = mDef[mDef.length - 1];
    const rates = mDef.filter((x) => x.rate != null).map((x) => x.rate * 100);
    const rr = rates.length ? ` · defect rate ${Math.min(...rates).toFixed(1)}–${Math.max(...rates).toFixed(1)} %` : '';
    insights.push(peak.month === last.month
      ? { title: `Volume highest in ${last.label}`, text: `${nf(last.def)} defects in ${last.label}${rr}.` }
      : { title: `Volume peaked in ${peak.label}${last.def < peak.def ? ', easing since' : ''}`, text: `${nf(peak.def)} in ${peak.label} vs ${nf(last.def)} in ${last.label} (${pc0(Math.abs(1 - last.def / peak.def))} ${last.def < peak.def ? 'lower' : 'higher'})${rr}.` });
  }

  return {
    from, to, months, unit, customer: customer || '', period: `${periodLabel(months)}${customer ? ` · ${customer}` : ''}`, periodLong: `${periodLabel(months, true)}${customer ? ` · ${customer}` : ''}`, ids: lineIds,
    rty: { byLine: rtyLine, byMonth: rtyMonth, prod: prodAll, rty: rtyAll, target: rtyTarget, above, best, worst },
    defects: { total, cats: catList, byMonthCat, byMonth: monthDef, insights },
    sections,
  };
}

export const nf = (n) => Number(n || 0).toLocaleString('en-IN');
export const pc1 = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);
export const pc0 = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
export const pc2 = (x) => (x == null ? '—' : `${(x * 100).toFixed(2)}%`);
