/**
 * 28-12-2026 (plant: "maintenance ke liye ek main aur sub banao, jo KPI hai woh puri ho — breakdown percentage aur reason"): the tables of
 * the maintenance pages. list = the breakdowns of utils/kpiCalc (bdreasons.list: { date, line, reason, down, repair, machine, model, src }).
 */
const n0 = (v) => Number(v) || 0;

/** breakdown minutes and % of each day, line by line: [{ date, lines: { l: { min, avail, pct } }, min, avail, pct, n }] — newest day last */
export function bdDays(R, list, ids) {
  const by = new Map();
  for (const r of list || []) { const k = `${r.date}|${r.line}`; const o = by.get(k) || { min: 0, n: 0 }; o.min += n0(r.down); o.n += 1; by.set(k, o); }
  const out = [];
  for (const d of R?.days || []) {
    const o = { date: d.date, lines: {}, min: 0, avail: 0, n: 0 };
    for (const l of ids) {
      const avail = n0(d.byLine?.[l]?.total?.plannedMin), b = by.get(`${d.date}|${l}`);
      if (!(avail > 0) && !b) continue;
      o.lines[l] = { min: b?.min || 0, avail, pct: avail > 0 ? ((b?.min || 0) / avail) * 100 : null };
      o.min += b?.min || 0; o.avail += avail; o.n += b?.n || 0;
    }
    if (o.avail > 0 || o.min > 0) out.push({ ...o, pct: o.avail > 0 ? (o.min / o.avail) * 100 : null });
  }
  return out;
}

/** the reasons by minutes, with their share and the running share: [{ name, n, min, share, cum, lines, last }] */
export function bdPareto(list) {
  const m = new Map();
  for (const r of list || []) {
    const name = r.reason || 'Not written', o = m.get(name) || { name, n: 0, min: 0, lines: new Set(), last: '' };
    o.n += 1; o.min += n0(r.down); o.lines.add(String(r.line)); if (r.date > o.last) o.last = r.date; m.set(name, o);
  }
  const rows = [...m.values()].sort((a, b) => b.min - a.min || b.n - a.n), all = rows.reduce((a, r) => a + r.min, 0);
  let c = 0;
  return rows.map((r) => { c += r.min; return { ...r, lines: [...r.lines].sort(), share: all ? (r.min / all) * 100 : 0, cum: all ? (c / all) * 100 : 0 }; });
}

/** MTBF / MTTR of each line: running hours ÷ breakdowns, repair minutes ÷ breakdowns */
export function mtLines(VL, ids) {
  return ids.map((l) => {
    const x = VL?.[l], list = x?.V?.bdreasons?.list || [];
    return { line: l, n: list.length, min: list.reduce((a, r) => a + n0(r.down), 0), run: n0(x?.actual) / 60, avail: n0(x?.planned), pct: x?.planned > 0 ? (list.reduce((a, r) => a + n0(r.down), 0) / x.planned) * 100 : null,
      mtbf: n0(x?.actual) > 0 ? x?.V?.mtbf?.value ?? null : null, mttr: x?.V?.mttr?.value ?? null };
  });
}

/** the machines of the tickets: [{ machine, n, min, repair, mttr }] (a line's Loss entry names no machine) */
export function mtMachines(list) {
  const m = new Map();
  for (const r of list || []) if (r.src === 'Ticket') { const k = r.machine || '—', o = m.get(k) || { machine: k, line: r.line, n: 0, min: 0, repair: 0 }; o.n += 1; o.min += n0(r.down); o.repair += n0(r.repair); m.set(k, o); }
  return [...m.values()].map((o) => ({ ...o, mttr: o.repair / o.n })).sort((a, b) => b.min - a.min);
}

/**
 * one PM task for many machines at once: the plan with the missing ones added (machine + task already there: left as it is)
 *   → { rows, added }
 */
export function pmAddAll(plan, machines, { task, freqDays, from }) {
  const have = new Set((plan || []).map((p) => `${p.machine}|${String(p.task).trim().toLowerCase()}`));
  const t = String(task || '').trim(), f = Math.round(n0(freqDays));
  if (!t || !(f > 0)) return { rows: plan || [], added: 0 };
  const add = (machines || []).filter((m) => m.code && !have.has(`${m.code}|${t.toLowerCase()}`)).map((m) => ({ machine: m.code, task: t, freqDays: f, from }));
  return { rows: [...(plan || []), ...add], added: add.length };
}

/* ── 28-12-2026 (plant: "isme Other karke aur bhi likh payen, spare parts me excel export import, sab easy karo") ── */
export const MNT_REASONS = ['Power cut', 'Air pressure low', 'Gun not working', 'Pick & turn not working', 'Striping machine not working', 'Conveyor not working', 'Lift / pick & lift breakdown', 'Printer not working', 'Sensor / electrical fault', 'Tool / jig / fixture problem'];
export const PM_TASKS = ['Cleaning', 'Greasing / lubrication', 'Belt / chain tension check', 'Electrical check', 'Sensor check', 'Air leakage check', 'Bolt tightening', 'Calibration', 'Full service'];
export const PM_EVERY = [[1, 'Every day'], [7, 'Every week'], [15, 'Every 15 days'], [30, 'Every month'], [90, 'Every 3 months'], [180, 'Every 6 months'], [365, 'Every year']];
const t0 = (v) => String(v ?? '').trim(), k0 = (v) => t0(v).toLowerCase().replace(/\s+/g, ' ');
const isNum = (v) => { const x = t0(v).replace(/,/g, ''); return x !== '' && Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : null; };
/** '28-12-2026' | '28/12/26' | '2026-12-28' | an Excel day number → '2026-12-28' | null */
export function dayIn(v) {
  const s = t0(v); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y, mo, d;
  if (m) [, y, mo, d] = m; else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s))) { [, d, mo, y] = m; if (y.length === 2) y = `20${y}`; }
  else if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5).toISOString().slice(0, 10);
  else return null;
  const x = new Date(Date.UTC(+y, +mo - 1, +d)); return x.getUTCMonth() === +mo - 1 && x.getUTCDate() === +d ? x.toISOString().slice(0, 10) : null;
}
/** minutes after a clock time: ('10:50', 25) → '11:15'; null past midnight */
export const addMin = (hm, min) => { const m = /^(\d{2}):(\d{2})/.exec(hm || ''); const x = m ? +m[1] * 60 + +m[2] + Math.round(Number(min)) : NaN; return x >= 0 && x < 1440 ? `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` : null; };
/** the heading row of a sheet: { h, C } — cols [[field, pattern]] */
function headIn(rows, cols, need) {
  for (let h = 0; h < Math.min(15, (rows || []).length); h++) {
    const C = {}; (rows[h] || []).forEach((x, i) => { const f = cols.find(([k, re]) => C[k] == null && re.test(k0(x)))?.[0]; if (f && t0(x)) C[f] = i; });
    if (need(C)) return { h, C };
  }
  return null;
}
/**
 * the spare part Excel against the list → { rows: [{ row, st: new|upd|same|bad, item, stock, why }], list (all spares after it), counts [{ part, stock }] } | null
 * known by Code, else by Spare part; an empty cell keeps what is there
 */
export function spareIn(sheet, list, stock, mk) {
  const H = headIn(sheet, [['code', /code/], ['stock', /stock|qty now|count/], ['min', /min/], ['machine', /machine/], ['uom', /unit|uom/], ['name', /spare|part|name|item/]].map(([k, r]) => [k, k === 'stock' ? /^(?!.*min).*(stock|count)/ : r]), (C) => C.name != null && (C.min != null || C.stock != null || C.code != null));
  if (!H) return null;
  const out = (list || []).map((x) => ({ ...x })), rows = [], counts = [], seen = new Set();
  for (let i = H.h + 1; i < sheet.length; i++) {
    const g = (f) => (H.C[f] == null ? '' : t0(sheet[i][H.C[f]])); const name = g('name').slice(0, 120), code = g('code').slice(0, 40); if (!name && !code) continue;
    const old = (code && out.find((x) => k0(x.code) === k0(code))) || (name && out.find((x) => k0(x.name) === k0(name))) || null;
    const why = [], id = old ? k0(old.code) : k0(code || name); const r = { row: i + 1, item: { code: old?.code || code, name: name || old?.name || '' }, stock: null };
    const min = isNum(g('min')), st = isNum(g('stock'));
    if (g('min') && min == null) why.push(`Minimum "${g('min')}" is not a number`); if (g('stock') && st == null) why.push(`Stock "${g('stock')}" is not a number`);
    if (!name && !old) why.push('Spare part name missing'); if (!old && min == null) why.push('Minimum stock missing'); if (seen.has(id)) why.push('The same spare part is there twice');
    if (why.length) { rows.push({ ...r, st: 'bad', why: why.join(' · ') }); continue; }
    seen.add(id); const now = { name: name || old.name, min: min ?? Number(old?.min), machine: g('machine') || old?.machine || '', uom: g('uom') || old?.uom || '' };
    const had = old ? stock?.get?.(old.code)?.stock ?? null : null; const L = { name: 'Name', min: 'Minimum', machine: 'Machine', uom: 'Unit' };
    const ch = old ? Object.keys(now).filter((k) => String(old[k] ?? '') !== String(now[k] ?? '')).map((k) => `${L[k]} ${t0(old[k]) || '—'} → ${now[k]}`) : [];
    let it = old; if (old) Object.assign(old, now); else { it = { code: code || mk(now.name, out), ...now }; out.push(it); }
    if (st != null && st !== had) { counts.push({ part: it.code, stock: st }); ch.push(`Stock ${had ?? '—'} → ${st}`); }
    rows.push({ ...r, item: { ...it }, stock: st, st: !old ? 'new' : ch.length ? 'upd' : 'same', why: old ? ch.join(' · ') : '' });
  }
  return { rows, list: out, counts };
}
/** the PM plan Excel against the plan → { rows, list } | null — known by machine + task; a machine is found by code or by name */
export function pmIn(sheet, plan, machines, today) {
  const H = headIn(sheet, [['task', /task|work|what/], ['freqDays', /every|days|freq/], ['from', /due|first|from|start/], ['code', /machine code|^code/], ['machine', /machine|equipment/]], (C) => (C.machine != null || C.code != null) && C.task != null);
  if (!H) return null;
  const out = (plan || []).map((x) => ({ ...x })), rows = [], seen = new Set();
  for (let i = H.h + 1; i < sheet.length; i++) {
    const g = (f) => (H.C[f] == null ? '' : t0(sheet[i][H.C[f]])); const mt = g('code') || g('machine'), task = g('task').slice(0, 200); if (!mt && !task) continue;
    const m = (machines || []).find((x) => k0(x.code) === k0(mt)) || (machines || []).find((x) => k0(x.name) === k0(g('machine') || mt)); const machine = (m?.code || mt).slice(0, 120);
    const old = out.find((x) => k0(x.machine) === k0(machine) && k0(x.task) === k0(task)), f = isNum(g('freqDays')), d = g('from') ? dayIn(g('from')) : null, why = [], id = `${k0(machine)}|${k0(task)}`;
    if (!machine) why.push('Machine missing'); if (!task) why.push('PM task missing'); if (g('freqDays') && !(f >= 1 && f <= 3650)) why.push(`Every "${g('freqDays')}" is not a number of days`); if (!old && !g('freqDays')) why.push('Every (days) missing');
    if (g('from') && !d) why.push(`Date "${g('from')}" not read — write 28-12-2026`); if (seen.has(id)) why.push('The same machine and task is there twice');
    const r = { row: i + 1, item: { machine, task, freqDays: f ?? old?.freqDays, from: d || old?.from || today } };
    if (why.length) { rows.push({ ...r, st: 'bad', why: why.join(' · ') }); continue; }
    seen.add(id); const ch = [];
    if (old) { if (f != null && f !== Number(old.freqDays)) ch.push(`Every ${old.freqDays} → ${f} days`); if (d && d !== old.from) ch.push('First due changed'); Object.assign(old, { freqDays: Math.round(r.item.freqDays), from: r.item.from }); } else out.push({ ...r.item, freqDays: Math.round(f) });
    rows.push({ ...r, st: !old ? 'new' : ch.length ? 'upd' : 'same', why: ch.join(' · ') || (!m && !old ? 'Machine is not in the list — taken as written' : '') });
  }
  return { rows, list: out };
}
