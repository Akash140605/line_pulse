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
