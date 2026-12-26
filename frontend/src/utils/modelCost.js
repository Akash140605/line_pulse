/**
 * Model-wise cost (19-12-2026, plant: "budget me model wise cost nikalo per hour machine ke according … master me cycle time
 * hai hi … phir plan vs actual model wise, ek standard wise proper").
 *
 * Every line (the "machine") costs a fixed ₹ an hour:
 *   budget  the line's own department of the budget plan (Line-1, Line-2 …): Σ people × day wage ÷ working hours of the day
 *   else    manpower (Morning entry, else the line's std manpower) × the wage rate an hour
 * A model's cost then follows its time on the line:
 *   Std ₹ / unit     = line ₹/h × Model master cycle time ÷ 3600
 *   Actual ₹ / unit  = line ₹/h × actual cycle time (as Plant Efficiency — modelPerf) ÷ 3600
 *   Plan cost        = plan qty (Assembly plan) × Std ₹/unit
 *   Std cost (made)  = actual qty × Std ₹/unit       — what the pieces made should have cost
 *   Actual cost      = actual qty × Actual ₹/unit     — what their line time cost
 *   Variance         = Actual cost − Std cost (made)  (+ = slower than the master, ₹ lost)
 * The line: paid hours × ₹/h = line cost; minus the time on models = idle / loss cost; full ₹/unit = line cost ÷ pieces.
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const deptRate = (d, hrs) => { let rate = 0, heads = 0; for (const c of d?.cols || []) { const q = num(c.qty); heads += q; if (num(c.wDiv)) rate += (q * num(c.wage)) / num(c.wDiv) / hrs; } return { rate, heads }; };
const isLine = (name, line) => new RegExp(`^line[\\s-]*0*${line}$`, 'i').test(String(name || '').trim());
const ofLine = (name, line) => new RegExp(`line[\\s-]*0*${line}(?!\\d)`, 'i').test(String(name || ''));

/** 21-12-2026: ₹ an hour of one person on a line, as the budget plan pays them (Σ of the Line-N departments) — null without one */
export function budgetHeadRate(plan) {
  const hrs = num(plan?.hrs) || 8; let rate = 0, heads = 0;
  for (const d of plan?.depts || []) if (/^line[\s-]*0*\d+$/i.test(String(d.name || '').trim())) { const x = deptRate(d, hrs); rate += x.rate; heads += x.heads; }
  return heads > 0 && rate > 0 ? rate / heads : null;
}

/**
 * the line's ₹ an hour: { rate, direct, support, mp, supMp, supNames, src, kind }
 *   budget   the line's own department of the budget plan (Line-1 …); withSupport adds the departments that work for that
 *            line only (Sub Assy Line-1, Logistics-Line-1, DA Store Line-1, QA Line-1 …)
 *   else     manpower (Morning entry, else the plant's std manpower) × ₹ an hour of a line person of the budget (else wageHr)
 */
export function lineRateOf({ line, plan, mp = null, mpSrc = 'Manpower', wageHr = 65, withSupport = false }) {
  const hrs = num(plan?.hrs) || 8;
  const d = (plan?.depts || []).find((x) => isLine(x.name, line));
  const sup = (plan?.depts || []).filter((x) => !isLine(x.name, line) && ofLine(x.name, line));
  const S = sup.reduce((t, x) => { const r = deptRate(x, hrs); return { rate: t.rate + r.rate, heads: t.heads + r.heads }; }, { rate: 0, heads: 0 });
  if (d) {
    const D = deptRate(d, hrs);
    if (D.rate > 0) {
      const support = withSupport ? S.rate : 0;
      return { rate: D.rate + support, direct: D.rate, support, mp: D.heads, supMp: withSupport ? S.heads : 0, supNames: sup.map((x) => x.name), kind: 'budget',
        src: `Budget · ${d.name} (${Math.round(D.heads)} people)${withSupport && S.heads ? ` + ${sup.length} support depts (${Math.round(S.heads)})` : ''}` };
    }
  }
  if (num(mp) > 0) {
    const hr = budgetHeadRate(plan); const w = hr || num(wageHr);
    return { rate: num(mp) * w, direct: num(mp) * w, support: 0, mp: num(mp), supMp: 0, supNames: [], kind: 'mp',
      src: `${mpSrc} ${Math.round(num(mp))} × ₹ ${w.toFixed(2)}/h${hr ? ' (budget ₹ of a line person)' : ' (wage rate)'}` };
  }
  return { rate: 0, direct: 0, support: 0, mp: null, supMp: 0, supNames: [], kind: 'none', src: 'No manpower' };
}

/**
 * perf      modelPerf(R, ids) rows: { line, model, qty, std, act, actSec }
 * plans     Assembly plan rows of the period: { line, model, code, customer, plan }
 * lines     { [line]: { rate, src, mp, paidH, qty } }
 * keyOf(x)  the model's master key (code or name) of a perf row ({ model }) or a plan row ({ model, code, customer })
 * cycleOf(x) the Model master cycle (s) of a row, or null
 */
export function modelCost({ perf = [], plans = [], lines = {}, keyOf = (x) => norm(x.code || x.model), cycleOf = () => null }) {
  const m = new Map();
  const get = (line, k, seed) => { const id = `${line}|${k}`; let o = m.get(id); if (!o) { o = { id, line: String(line), key: k, model: seed.model || '—', code: seed.code || '', customer: seed.customer || '', planQty: 0, qty: 0, runSec: 0, std: null, act: null }; m.set(id, o); } return o; };
  for (const p of plans) {
    const q = num(p.plan); if (!q) continue;
    const o = get(p.line, keyOf(p), p); o.planQty += q;
    if (!o.code && p.code) o.code = p.code; if (!o.customer && p.customer) o.customer = p.customer;
    if (o.std == null) o.std = cycleOf(p);
  }
  for (const x of perf) {
    if (!(num(x.qty) > 0)) continue;
    const o = get(x.line, keyOf(x), x);
    o.qty += num(x.qty);
    const sec = num(x.act) > 0 ? num(x.act) * num(x.qty) : num(x.actSec);
    o.runSec += sec;
    if (o.model === '—' || !o.scanName) { o.scanName = x.model; }
    if (num(x.std) > 0) o.std = num(x.std); else if (o.std == null) o.std = cycleOf(x);
  }
  const rows = [...m.values()].map((o) => {
    const L = lines[o.line] || {}; const rate = num(L.rate);
    const act = o.qty > 0 && o.runSec > 0 ? o.runSec / o.qty : null;
    const stdU = o.std > 0 && rate ? (rate * o.std) / 3600 : null;
    const actU = act && rate ? (rate * act) / 3600 : null;
    const planCost = stdU != null ? o.planQty * stdU : null;
    const stdMade = stdU != null ? o.qty * stdU : null;
    const actCost = rate ? (o.runSec / 3600) * rate : null;
    return { ...o, act, rate, stdU, actU, planCost, stdMade, actCost, variance: stdMade != null && actCost != null && o.qty > 0 ? actCost - stdMade : null,
      ach: o.planQty > 0 ? o.qty / o.planQty : null, qtyGap: o.qty - o.planQty, varPct: o.std && act ? (act - o.std) / o.std : null };
  }).sort((a, b) => a.line.localeCompare(b.line) || (b.actCost || b.planCost || 0) - (a.actCost || a.planCost || 0));
  const lineRows = Object.entries(lines).map(([l, L]) => {
    const mine = rows.filter((r) => r.line === String(l));
    const runH = mine.reduce((s, r) => s + r.runSec, 0) / 3600;
    const qty = mine.reduce((s, r) => s + r.qty, 0);
    const lineCost = num(L.paidH) * num(L.rate);
    const onModels = runH * num(L.rate);
    const sum = (k) => mine.reduce((s, r) => s + (num(r[k]) || 0), 0);
    return { line: String(l), rate: num(L.rate), direct: num(L.direct ?? L.rate), support: num(L.support), supNames: L.supNames || [], src: L.src, mp: L.mp, paidH: num(L.paidH), runH, qty, planQty: sum('planQty'),
      lineCost, onModels, idleCost: Math.max(0, lineCost - onModels), fullU: qty > 0 && lineCost ? lineCost / qty : null,
      planCost: sum('planCost'), stdMade: sum('stdMade'), actCost: sum('actCost'), models: mine.length };
  });
  const T = lineRows.reduce((t, r) => { for (const k of ['paidH', 'runH', 'qty', 'planQty', 'lineCost', 'onModels', 'idleCost', 'planCost', 'stdMade', 'actCost']) t[k] = (t[k] || 0) + r[k]; return t; }, {});
  T.variance = rows.reduce((t, r) => t + (r.variance || 0), 0);   // the models with a master cycle only
  T.fullU = T.qty > 0 ? T.lineCost / T.qty : null;
  T.stdU = T.qty > 0 ? T.stdMade / T.qty : null;
  T.actU = T.qty > 0 ? T.actCost / T.qty : null;
  T.planU = T.planQty > 0 ? T.planCost / T.planQty : null;
  T.noStd = rows.filter((r) => !(r.std > 0)).length;
  return { rows, lines: lineRows, total: T };
}
