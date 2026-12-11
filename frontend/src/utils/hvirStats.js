/**
 * HVIR analysis (11-12-2026, plant: "is page ko advance bnao — model counter, timing, fail analysis, live TV screen; tab bna
 * dena, sb admin me"). Worked out from the tests the HVIR API sent (api/hvir.php rows) — the HVIR database is only read.
 */

export const HVIR_TESTS = [
  ['GT', 'Ground test', ['GroundTest'], 'GTResult'],
  ['IR', 'Insulation (IR)', ['IR'], 'IRResult'],
  ['HV', 'High voltage (HV)', ['HVLeakageCurrent'], 'HVResult'],
  ['RT', 'Run test', ['RunTestWattage', 'RunTestCurrent', 'RunTestVoltage'], 'RTResult'],
  ['LC', 'Leakage current', ['LeakageCurrent'], 'LCResult'],
];

const low = (v) => String(v ?? '').trim().toLowerCase();
const str = (v) => (v == null ? '' : typeof v === 'object' && v.date ? String(v.date) : String(v)).trim();

/** the first number of a reading ("80.2 mOhms" → 80.2, "1.150 mA · 1305 V" → 1.15), null when there is none */
export function numOf(v) {
  const m = /-?\d+(?:\.\d+)?/.exec(str(v));
  return m ? Number(m[0]) : null;
}

/** 'YYYY-MM-DD HH:MM:SS' → seconds since 1970 as local time (no time zone shift), null when not a time */
export function secOf(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(str(v));
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) / 1000;
}

/** the API rows as tests: { at, day, sec, line, model, pass, fail, fails: ['HV', …], read: { GT: 80.2, … } } — oldest first */
export function testsOf(rows, ci) {
  const g = (r, c) => (ci[c] == null ? null : r[ci[c]]);
  const out = [];
  for (const r of rows || []) {
    const at = str(g(r, 'TestDateTime')).slice(0, 19);
    const sec = secOf(at);
    if (sec == null) continue;
    const code = str(g(r, 'PanelCode'));
    const fails = HVIR_TESTS.filter(([, , , res]) => low(g(r, res)) === 'fail').map(([k]) => k);
    const read = {};
    for (const [k, , cols, res] of HVIR_TESTS) read[k] = { v: numOf(g(r, cols[0])), raw: cols.map((c) => str(g(r, c))).filter(Boolean).join(' · '), fail: low(g(r, res)) === 'fail', pass: low(g(r, res)) === 'pass' };
    out.push({
      at, day: at.slice(0, 10), sec, line: str(g(r, 'AssyLine')) || '—', code, model: code.split('-')[0] || '—',
      pass: low(g(r, 'FinalResult')) === 'pass', fail: low(g(r, 'FinalResult')) === 'fail', fails, read,
    });
  }
  return out.sort((a, b) => a.sec - b.sec);
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * timing: the gap between one test and the next of the same assy line on the same day.
 * idleMin: a gap of at least that many minutes is a stop (kept apart: it is not a test time).
 */
export function hvirTiming(tests, idleMin = 10) {
  const idle = idleMin * 60;
  const byLine = new Map();
  for (const t of tests) { if (!byLine.has(t.line)) byLine.set(t.line, []); byLine.get(t.line).push(t); }
  const lines = []; const stops = []; const modelGaps = new Map(); const hours = new Map();
  for (const [line, ts] of byLine) {
    const gaps = []; let span = 0; const days = new Map();
    for (let i = 0; i < ts.length; i += 1) {
      const t = ts[i];
      const h = `${line}|${t.at.slice(11, 13)}`; hours.set(h, (hours.get(h) || 0) + 1);
      if (!days.has(t.day)) days.set(t.day, { first: t.at, last: t.at, n: 0 });
      const dd = days.get(t.day); dd.last = t.at; dd.n += 1;
      const p = ts[i - 1];
      if (!p || p.day !== t.day) continue;
      const gap = t.sec - p.sec;
      if (gap >= idle) { stops.push({ line, from: p.at, to: t.at, min: Math.round(gap / 60), before: p.model, after: t.model }); continue; }
      gaps.push(gap);
      if (p.model === t.model) {
        const k = `${t.model}|${line}`;
        if (!modelGaps.has(k)) modelGaps.set(k, { model: t.model, line, gaps: [] });
        modelGaps.get(k).gaps.push(gap);
      }
    }
    for (const d of days.values()) span += Math.max(0, secOf(d.last) - secOf(d.first));
    const stopMin = stops.filter((s) => s.line === line).reduce((x, s) => x + s.min, 0);
    lines.push({
      line, tests: ts.length, avg: avg(gaps), median: median(gaps), min: gaps.length ? Math.min(...gaps) : null, max: gaps.length ? Math.max(...gaps) : null,
      first: ts[0]?.at || '', last: ts[ts.length - 1]?.at || '', spanMin: Math.round(span / 60), stopMin, stops: stops.filter((s) => s.line === line).length,
      perHour: span > 0 ? (ts.length / (span / 3600)) : null,
    });
  }
  const models = [...modelGaps.values()].map((m) => ({ model: m.model, line: m.line, n: m.gaps.length + 1, avg: avg(m.gaps), median: median(m.gaps), min: Math.min(...m.gaps), max: Math.max(...m.gaps) }))
    .sort((a, b) => b.n - a.n);
  const hourRows = [...new Set([...hours.keys()].map((k) => k.split('|')[1]))].sort().map((hh) => ({ h: hh, by: Object.fromEntries([...byLine.keys()].map((l) => [l, hours.get(`${l}|${hh}`) || 0])) }));
  return { lines: lines.sort((a, b) => a.line.localeCompare(b.line, undefined, { numeric: true })), models, stops: stops.sort((a, b) => b.min - a.min), hours: hourRows, lineIds: [...byLine.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
}

/** fail analysis: per model the tests, fails and which test failed; per test the readings of the fails against the passes */
export function hvirFails(tests) {
  const models = new Map();
  for (const t of tests) {
    if (!models.has(t.model)) models.set(t.model, { model: t.model, n: 0, fail: 0, by: Object.fromEntries(HVIR_TESTS.map(([k]) => [k, 0])), lines: new Set(), lastFail: '' });
    const m = models.get(t.model); m.n += 1; m.lines.add(t.line);
    if (t.fail || t.fails.length) { m.fail += 1; m.lastFail = t.at; }
    for (const k of t.fails) m.by[k] += 1;
  }
  const byModel = [...models.values()].map((m) => ({ ...m, lines: [...m.lines].sort(), pct: m.n ? (m.fail / m.n) * 100 : 0 })).sort((a, b) => b.fail - a.fail || b.pct - a.pct || b.n - a.n);
  const readings = HVIR_TESTS.map(([k, name]) => {
    const pass = tests.filter((t) => t.read[k].pass && t.read[k].v != null).map((t) => t.read[k].v);
    const fail = tests.filter((t) => t.read[k].fail);
    return {
      k, name, passN: pass.length, passMin: pass.length ? Math.min(...pass) : null, passMax: pass.length ? Math.max(...pass) : null, passAvg: avg(pass),
      fails: fail.map((t) => ({ at: t.at, line: t.line, model: t.model, v: t.read[k].v, raw: t.read[k].raw })).reverse(),
    };
  });
  const days = new Map();
  for (const t of tests) { if (!days.has(t.day)) days.set(t.day, { day: t.day, n: 0, fail: 0 }); const d = days.get(t.day); d.n += 1; if (t.fail || t.fails.length) d.fail += 1; }
  return { byModel, readings, days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) };
}

/** live screen: per assy line today's tests, pass, fail, the last 12 results, the model now, minutes since the last test */
export function hvirLive(tests, nowSec) {
  const by = new Map();
  for (const t of tests) { if (!by.has(t.line)) by.set(t.line, []); by.get(t.line).push(t); }
  return [...by.entries()].map(([line, ts]) => {
    const last = ts[ts.length - 1];
    const lastFail = [...ts].reverse().find((t) => t.fail || t.fails.length) || null;
    const pass = ts.filter((t) => t.pass).length; const fail = ts.filter((t) => t.fail || t.fails.length).length;
    return {
      line, n: ts.length, pass, fail, last, model: last?.model || '—', agoMin: last && nowSec != null ? Math.max(0, Math.round((nowSec - last.sec) / 60)) : null,
      strip: ts.slice(-12).map((t) => ({ at: t.at, model: t.model, ok: !(t.fail || t.fails.length) })), lastFail,
      alert: !!lastFail && nowSec != null && nowSec - lastFail.sec <= 15 * 60,
    };
  }).sort((a, b) => a.line.localeCompare(b.line, undefined, { numeric: true }));
}
