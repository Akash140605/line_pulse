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
export const PM_TASKS = ['Monthly PM', 'Cleaning', 'Greasing / lubrication', 'Belt / chain tension check', 'Electrical check', 'Sensor check', 'Air leakage check', 'Bolt tightening', 'Calibration', 'Full service'];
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

/* ── 28-12-2026 (plant: "PM ka ek tracker Gantt chart type ka line wise, us date par click karke bhara jaye; delay ho to reason; checksheet bhi khule") ── */
const dn = (s) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 864e5), ds = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
/** 28-12-2026 (plant: "maintenance ne plan diya, har mahine"): a month is the same day of every month (09 → 09 → 09), not 30 days on */
const MONTHS = { 30: 1, 90: 3, 180: 6, 365: 12 };
export const everyText = (f) => PM_EVERY.find(([d]) => d === Number(f))?.[1] || `Every ${f} days`;
/** the k-th planned day of a plan line, and the planned day nearest to a date (day numbers) */
function pmDays(from, f) {
  const f0 = dn(from), mo = MONTHS[f]; if (!mo) return { at: (k) => f0 + k * f, near: (x) => Math.round((x - f0) / f) };
  const [y, m, d] = from.split('-').map(Number); const at = (k) => { const t = m - 1 + k * mo, last = new Date(Date.UTC(y, t + 1, 0)).getUTCDate(); return Math.floor(Date.UTC(y, t, Math.min(d, last)) / 864e5); };
  return { at, near: (x) => { const g = Math.round((x - f0) / (30.4375 * mo)); return [g - 1, g, g + 1].reduce((a, k) => (Math.abs(at(k) - x) < Math.abs(at(a) - x) ? k : a)); } };
}
/**
 * One line of the PM plan against what was done. The planned days are fixed: first due, then every `freqDays` — a PM done late does not
 * move the next one. A done PM belongs to the planned day it was filled for (due), else to the nearest one.
 *   → { slots: [{ due, st: done|late|over|today|plan, days, rec }] of start … end, last, next (first planned day after the last one done) }
 */
export function pmRow(p, done, today, start = null, end = null) {
  const f = Math.max(1, Math.round(n0(p.freqDays))); const mine = (done || []).filter((r) => r.status === 'Done' && r.machine === p.machine && r.task === p.task).sort((a, b) => a.date.localeCompare(b.date));
  const D = pmDays(p.from || mine[0]?.due || mine[0]?.date || today, f), by = new Map(); let top = -1;
  for (const r of mine) { const k = D.near(dn(r.due || r.date)); if (k < 0) continue; by.set(k, r); top = Math.max(top, k); }
  const slots = []; const t = dn(today);
  if (start && end) for (let k = Math.max(0, D.near(dn(start)) - 1); D.at(k) <= dn(end); k++) {
    const d = D.at(k), r = by.get(k) || null, late = r ? dn(r.date) - d : t - d;
    if (d >= dn(start)) slots.push({ due: ds(d), rec: r, days: Math.max(0, late), st: r ? (late > 0 ? 'late' : 'done') : late > 0 ? 'over' : late === 0 ? 'today' : 'plan' });
  }
  const next = ds(D.at(top + 1));
  return { slots, last: mine.length ? mine[mine.length - 1].date : null, next, rec: by.get(top) || null };
}
/** the whole plan: last done, next planned day, days late, due (today or before) — the most urgent first */
export function pmStatus(plan, done, today) {
  return (plan || []).map((p) => { const { last, next } = pmRow(p, done, today); return { ...p, last, next, late: Math.max(0, dn(today) - dn(next)), due: next <= today }; }).sort((a, b) => (a.next < b.next ? -1 : a.next > b.next ? 1 : 0));
}
/** the PM of a period, line by line → { groups: [{ line, rows: [{ p, m, slots, last, next }], n }], n } ; n = { plan, done, late, over, today, pct } */
export function pmBoard(plan, done, machines, today, start, end, ids = null) {
  const M = new Map((machines || []).map((m) => [m.code, m])); const g = new Map();
  const zero = () => ({ plan: 0, done: 0, late: 0, over: 0, today: 0, next: 0, pct: null }); const all = zero();
  for (const p of plan || []) {
    const m = M.get(p.machine) || null, line = m?.line ? String(m.line) : '', grp = line || m?.type || ''; if (ids && line && !ids.includes(line)) continue;
    const x = pmRow(p, done, today, start, end); const o = g.get(grp) || { line, name: line ? `Line ${line}` : /^Plant /.test(grp) ? grp : 'No line', rows: [], n: zero() }; o.rows.push({ p, m, line, ...x }); g.set(grp, o);
    for (const s of x.slots) for (const n of [o.n, all]) { n.plan += 1; if (s.st === 'plan') n.next += 1; else n[s.st] += 1; }
  }
  // PM % = the planned days up to today that are done (in time or late)
  for (const n of [all, ...[...g.values()].map((o) => o.n)]) { const upTo = n.done + n.late + n.over + n.today; n.pct = upTo ? ((n.done + n.late) / upTo) * 100 : null; }
  return { groups: [...g.values()].sort((a, b) => (a.line === '') - (b.line === '') || Number(a.line) - Number(b.line) || a.name.localeCompare(b.name)).map((o) => ({ ...o, rows: o.rows.sort((a, b) => (/^Plant /.test(a.m?.type || '') ? (a.slots[0]?.due || '9').localeCompare(b.slots[0]?.due || '9') : 0) || a.p.machine.localeCompare(b.p.machine) || a.p.task.localeCompare(b.p.task)) })), n: all };
}
/** the usual points of a check sheet, until the plant writes its own (Edit check points) */
const POINTS = [[/clean/i, ['Dust and chips removed', 'Guards and covers clean', 'Motor and panel outside clean', 'Filter / fan clean', 'Area around the machine clean']],
  [/greas|lubri|oil/i, ['Old grease wiped', 'Grease / oil filled at every point', 'No oil leakage', 'No abnormal sound after running']],
  [/belt|chain/i, ['Belt / chain tension right', 'No cut, crack or wear', 'Alignment right', 'Rollers and bearings run freely']],
  [/electr|panel/i, ['Terminals tight', 'No burnt or loose wire', 'Earthing connected', 'Emergency stop works', 'Panel fan and door right']],
  [/sensor/i, ['Sensor clean and tight', 'Sensing distance right', 'Cable and connector right', 'Working checked with a part']],
  [/air|leak|pneum/i, ['Air pressure right', 'No leakage in pipe and fittings', 'Water drained from the FRL', 'Cylinders move freely']],
  [/bolt|tight/i, ['Foundation bolts tight', 'Motor and gearbox bolts tight', 'Guards tight', 'No missing bolt']],
  [/calib/i, ['Checked with the master', 'Reading within limit', 'Calibration sticker and date right']]];
/** a full PM (Monthly PM …): by what the machine is */
const POINTS_M = [[/lift|material fg/i, ['Rope / chain tension and wear right', 'Brake holds the load', 'Limit switches and door lock work', 'Guide rails clean and greased', 'Overload and emergency stop work', 'Motor and gearbox: no oil leakage, heat or sound', 'Panel terminals tight', 'Safety gate and warning board right', 'Trial run up and down right']],
  [/pump/i, ['Pressure / flow right', 'No leakage at seal and joints', 'Motor current and heat right', 'Bearing: no sound or vibration', 'Valves and gauge work', 'Starter and panel terminals tight', 'Auto start / stop works', 'Trial run right']],
  [/panel$|lt panel|stabili[sz]er/i, ['Shutdown and lock-out taken', 'Dust cleaned from inside', 'Terminals and busbar tight', 'No heat mark or burnt smell', 'Breakers and relays work', 'Meters, voltage and current right', 'Earthing connected', 'Cooling fan and door right']],
  [/hvir/i, ['Probe and test leads right', 'HV output checked with the master', 'IR reading checked with the master', 'Trip on a fault works', 'Earthing connected', 'Interlock and warning lamp work', 'Calibration sticker and date right']],
  [/strapping/i, ['Heater and cutter clean and right', 'Strap feeding right', 'Rollers and belts clean', 'Tension and sealing right', 'Sensors work', 'Wiring and emergency stop right', 'Trial strapping right']],
  [/conveyor|assembly/i, ['Belt / chain tension and tracking right', 'Rollers and bearings run freely', 'Motor and gearbox: no oil leakage, heat or sound', 'Chain and bearings greased', 'Sensors and stoppers work', 'Emergency stop and guards work', 'Panel terminals tight', 'Bolts and structure tight', 'Trial run right']]];
const POINTS_ALL = ['Machine clean', 'No loose bolt or part', 'Lubrication right', 'Belt / chain / roller right', 'Wiring and panel right', 'Sensors and switches work', 'Air pressure right, no leakage', 'Emergency stop and guards work', 'No abnormal sound or heat', 'Trial run right'];
/** the points for a machine and task: written for this machine, else its type, else all machines, else the usual ones → { points, scope, own } */
export function pmPoints(checks, task, m) {
  const t = k0(task), of = (s) => (checks || []).filter((c) => k0(c.task) === t && k0(c.scope) === k0(s)).map((c) => c.point);
  for (const s of [m?.code, m?.type]) if (s && of(s).length) return { points: of(s), scope: s, own: true };
  if (of('').length) return { points: of(''), scope: '', own: true };
  return { points: POINTS.find(([re]) => re.test(task || ''))?.[1] || POINTS_M.find(([re]) => re.test(m?.name || ''))?.[1] || POINTS_ALL, scope: '', own: false };
}
/** the check points of a task + scope replaced by these */
export const pmPointsPut = (checks, task, scope, points) => [...(checks || []).filter((c) => !(k0(c.task) === k0(task) && k0(c.scope) === k0(scope))), ...points.map((x) => t0(x)).filter(Boolean).map((point) => ({ task: t0(task), ...(scope ? { scope } : {}), point }))];
const safe = (s) => t0(s).replace(/;/g, ',').replace(/[()]/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ');
/** the filled sheet as one text, and back: "Belt tension right: OK; Guard tight: NG (bolt missing)" */
export const sheetOut = (rows) => rows.map((r) => `${safe(r.point)}: ${r.v}${t0(r.note) ? ` (${safe(r.note).slice(0, 120)})` : ''}`).join('; ');
export const sheetIn = (text) => t0(text).split(/;\s*/).map((x) => /^(.*): (OK|NG|NA)(?: \((.*)\))?$/.exec(x.trim())).filter(Boolean).map(([, point, v, note]) => ({ point, v, note: note || '' }));

/** the spares at or below their minimum (counted ones), the emptiest first */
export const lowSpares = (list, stock) => (list || []).map((s) => ({ ...s, stock: stock.get(s.code)?.stock ?? null })).filter((s) => s.stock != null && s.stock <= n0(s.min)).sort((a, b) => (a.stock - n0(a.min)) - (b.stock - n0(b.min)) || a.name.localeCompare(b.name));

/* ── the CAPA of each breakdown ── */
/** a ticket's name in the CAPA list — the same words as the server looks for (api/ole.php, kind bd) */
export const bdName = (t) => `${t.machine || ''}: ${t.reason || ''}`.trim().slice(0, 60).trim();
const clock = (s) => { const m = /^(\d{2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
/**
 * every breakdown that can have a CAPA: the Maintenance losses the lines wrote (one reason of a line and day) and the tickets.
 * issues = issuesOf(R.days) · facts(issue) = what the line wrote (cause, done at once, owner) · rca = saved CAPAs
 */
export function capaList({ issues, tickets, rca = {}, facts = () => ({}), today }) {
  const out = (issues || []).filter((i) => (i.kind === 'loss' || i.kind === 'stop') && /^maint/i.test(i.dept || '') && i.value > 0).map((i) => { const F = facts(i) || {}; return { ...i, hours: [...i.hours].sort((a, b) => a - b), wrote: { cause: F.cause || '', action: F.action || '', owner: F.owner || '' } }; });
  const T = new Map();
  for (const t of tickets || []) {
    const reason = bdName(t), key = `${t.date}|${t.line}|bd|${reason}`, a = clock(t.start), b = clock(t.end), min = a != null && b != null && b > a ? b - a : 0;
    const o = T.get(key) || { key, date: t.date, line: String(t.line), kind: 'bd', reason, dept: 'Maint', value: 0, unit: 'min', hours: [], models: [], machine: t.machine, wrote: { cause: t.reason, action: t.note || '', owner: t.by2 || '' }, time: [] };
    o.value += min; o.time.push(`${t.start}–${t.end}`); if (a != null && !o.hours.includes(Math.floor(a / 60))) o.hours.push(Math.floor(a / 60)); T.set(key, o);
  }
  return [...out, ...T.values()].map((i) => { const r = rca[i.key] || null, target = r?.capa?.caTarget || r?.targetDate || ''; return { ...i, rec: r, st: !r ? 'pending' : r.status === 'closed' ? 'closed' : target && target < today ? 'overdue' : 'open' }; })
    .sort((a, b) => b.date.localeCompare(a.date) || b.value - a.value);
}
/** stock of each spare: its last count row (rows sorted by date + time saved) */
export function spareStock(rows) {
  const m = new Map();
  for (const r of [...rows].sort((a, b) => `${a.date}${a.at || ''}`.localeCompare(`${b.date}${b.at || ''}`))) m.set(r.part, { stock: Number(r.stock) || 0, date: r.date, line: r.line });
  return m;
}

