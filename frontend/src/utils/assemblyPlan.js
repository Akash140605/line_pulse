import { workSecInHour, normShift } from './shift';

/**
 * 30-11-2026: the day's Assembly Plan (the planning sheet: Line · Customer · Segment · Model Code · Model · Backlog ·
 * Fresh · Plan). Entered by the admin on the Assembly plan page (typed, or pasted from Excel); the live line card of
 * the admin shows the day's plan next to the hour bars: plan, made so far, what should be made by now, and the %.
 */

const num = (v) => { const n = Number(String(v ?? '').replace(/[, ]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
/** 'L-1', 'Line 2', 'line-3 (C3)', 4 → the line number (null when it is not a line) */
export function lineOf(v) {
  const m = /^\s*(?:l(?:ine)?\s*[-–.]?\s*)?(\d{1,2})\b/i.exec(String(v ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 20 ? n : null;
}

/**
 * The sheet as rows of cells (an .xlsx / .csv file, or text copied from Excel) → the plan rows.
 * The columns are found by the header row (Line · Customer · Segment · Model Code · Model · Backlog · Fresh · Plan);
 * without a header they are taken in that order from the cell that holds the line. Title, header, "Total" and
 * "Grand Total" rows are left out. An empty Plan is Backlog + Fresh. A row whose line differs from the other rows of
 * its block (the rows between two Total rows) is marked odd — the sheet may hold a typing mistake there.
 * → { rows: [{line, customer, segment, code, model, backlog, fresh, plan, odd?}], bad: [{n, text, why}] }
 */
export function parsePlanRows(cells) {
  const rows = [], bad = [];
  const norm = (x) => String(x ?? '').trim();
  let col = null, block = [];
  const closeBlock = () => {
    const cnt = {}; for (const r of block) cnt[r.line] = (cnt[r.line] || 0) + 1;
    const main = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    if (block.length >= 3) for (const r of block) if (String(r.line) !== main && cnt[r.line] * 2 < block.length) r.odd = Number(main);
    block = [];
  };
  (cells || []).forEach((raw, i) => {
    const c = (raw || []).map(norm);
    if (!c.some(Boolean)) return;
    const low = c.map((x) => x.toLowerCase());
    const hi = low.findIndex((x) => x === 'line');
    if (hi >= 0 && low.some((x) => x === 'model' || x === 'plan')) {   // the header row: where each column is
      const at = (re) => low.findIndex((x) => re.test(x));
      col = { line: hi, customer: at(/^customer|^brand|^company/), segment: at(/^segment/), code: at(/model code|^code/), model: low.findIndex((x) => x === 'model'), backlog: at(/^backlog/), fresh: at(/^fresh/), plan: at(/^plan/) };
      return;
    }
    if (c.some((x) => /^(grand\s+)?total$/i.test(x))) { closeBlock(); return; }
    if (c.some((x) => /assembly plan/i.test(x))) return;
    let k = col;
    if (!k) { const s0 = c.findIndex((x) => lineOf(x) != null && /^l/i.test(x)); if (s0 >= 0) k = { line: s0, customer: s0 + 1, segment: s0 + 2, code: s0 + 3, model: s0 + 4, backlog: s0 + 5, fresh: s0 + 6, plan: s0 + 7 }; }
    const get = (f) => (k && k[f] >= 0 ? c[k[f]] || '' : '');
    const line = k ? lineOf(get('line')) : null;
    const text = c.filter(Boolean).join(' · ').slice(0, 80);
    if (line == null) { if (c.filter(Boolean).length >= 3) bad.push({ n: i + 1, text, why: 'no line (L-1, L-2 …) in the Line column' }); return; }
    const model = get('model');
    if (!model) { bad.push({ n: i + 1, text, why: 'no model' }); return; }
    const backlog = num(get('backlog')), fresh = num(get('fresh'));
    const plan = get('plan') === '' ? backlog + fresh : num(get('plan'));
    const r = { line, customer: get('customer'), segment: get('segment'), code: get('code'), model, backlog, fresh, plan };
    rows.push(r); block.push(r);
  });
  closeBlock();
  return { rows, bad };
}

/** Text copied from the Excel sheet (tab separated; a comma / semicolon file works too) → parsePlanRows */
export function parsePlan(text) {
  return parsePlanRows(String(text || '').replace(/\r/g, '').split('\n').map((raw) => raw.split(raw.includes('\t') ? '\t' : raw.includes(';') ? ';' : ',')));
}

/** totals of the plan: by line and for the plant → { lines: {1: {backlog, fresh, plan, models}}, all: {backlog, fresh, plan} } */
export function planTotals(rows = []) {
  const lines = {}, all = { backlog: 0, fresh: 0, plan: 0 };
  for (const r of rows) {
    const o = lines[r.line] || (lines[r.line] = { backlog: 0, fresh: 0, plan: 0, models: 0 });
    o.backlog += Number(r.backlog) || 0; o.fresh += Number(r.fresh) || 0; o.plan += Number(r.plan) || 0; o.models += 1;
    all.backlog += Number(r.backlog) || 0; all.fresh += Number(r.fresh) || 0; all.plan += Number(r.plan) || 0;
  }
  return { lines, all };
}

/** share of the shift's working time (lunch and tea out) that is over at nowMin (minutes of the day); null = the whole day */
export function shiftDoneShare(shift, nowMin = null) {
  const s = normShift(shift);
  let total = 0, done = 0;
  for (let h = Math.floor(s.start / 60); h <= Math.floor((s.end - 1) / 60); h++) {
    total += workSecInHour(shift, h, null);
    done += workSecInHour(shift, h, nowMin);
  }
  return total > 0 ? Math.min(1, done / total) : 0;
}

/**
 * The line's day plan against what is made: plan = the line's plan total; should = the plan × the share of the working
 * time over so far (a finished day: the whole plan); pct = made ÷ should; dayPct = made ÷ plan.
 */
export function dayPlanOf({ rows = [], line, made = 0, shift, nowMin = null, totals = null }) {
  // 30-11-2026: the sheet's own Total of the line (when it was entered with the plan) is the plan of the line — the sheet
  // groups its rows in blocks, a row's line label can differ from its block; without it: the rows of the line added
  const sheet = Number(totals?.[String(line)] ?? totals?.[Number(line)]);
  const plan = sheet > 0 ? sheet : rows.filter((r) => Number(r.line) === Number(line)).reduce((a, r) => a + (Number(r.plan) || 0), 0);
  if (!plan) return null;
  const share = nowMin == null ? 1 : shiftDoneShare(shift, nowMin);
  const should = Math.round(plan * share);
  return { plan, made: Number(made) || 0, should, share, pct: should > 0 ? (Number(made) || 0) / should : null, dayPct: (Number(made) || 0) / plan, left: Math.max(0, plan - (Number(made) || 0)) };
}

/** the clock (minutes of the day) at which `sec` seconds of working time are over, counted from fromMin — lunch and tea breaks are skipped */
export function clockAfterWork(shift, fromMin, sec) {
  const s = normShift(shift);
  let t = Math.max(fromMin, s.start), rem = Math.max(0, sec) / 60;
  for (const [a, z] of s.off) {
    if (z <= t) continue;
    if (t < a) { if (rem <= a - t) return t + rem; rem -= a - t; }
    t = z;
  }
  return t + rem;
}

/**
 * 30-11-2026: when the day's plan of a line is finished — the line starts with the shift (09:00), every model takes
 * plan × its Model master cycle time, lunch and tea breaks add no pieces. cycleOf(row) → the cycle in seconds (null =
 * not in the Model master: the line's average cycle of its other models is used and the row is marked).
 * → { rows: [{...row, cycle, guessed, sec, from, to}], sec, start, end, shiftEnd, over (min past the shift end, < 0 = spare), noCycle }
 */
export function planSchedule({ rows = [], line, shift, cycleOf = () => null }) {
  const s = normShift(shift);
  const mine = rows.filter((r) => Number(r.line) === Number(line) && Number(r.plan) > 0);
  const known = mine.map((r) => ({ r, c: Number(cycleOf(r)) || null }));
  const kp = known.filter((x) => x.c).reduce((a, x) => a + x.r.plan, 0);
  const avg = kp ? known.filter((x) => x.c).reduce((a, x) => a + x.c * x.r.plan, 0) / kp : null;
  let t = s.start, total = 0, noCycle = 0;
  const out = known.map(({ r, c }) => {
    const cycle = c || avg; if (!c) noCycle += 1;
    const sec = cycle ? r.plan * cycle : 0;
    const from = t; t = clockAfterWork(shift, t, sec); total += sec;
    return { ...r, cycle, guessed: !c, sec, from, to: t };
  });
  return { rows: out, sec: total, start: s.start, end: mine.length && (avg || kp) ? t : null, shiftEnd: s.end, over: mine.length && (avg || kp) ? Math.round(t - s.end) : null, noCycle };
}
