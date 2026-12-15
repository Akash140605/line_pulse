/**
 * 15-12-2026 (plant: "HVIR — Line 1, Line 2 alag sahi aa raha, All lines pe dono line ka data nahi aa raha"): All lines is
 * asked line by line (as the line buttons do) and added up, so All lines is always the sum of the lines. Read only.
 */
const dt = (v) => (v && typeof v === 'object' && v.date ? String(v.date) : String(v ?? ''));

/** All lines from the answers of each line — rows, totals and every group added up; the rest (last test of each line …) from `all` */
export function hvirMerge(all, parts, limit = 5000) {
  const cols = [...new Set(parts.flatMap((p) => p.cols || []))];
  const rows = parts.flatMap((p) => { const ix = Object.fromEntries((p.cols || []).map((c, i) => [c, i])); return (p.rows || []).map((r) => cols.map((c) => (ix[c] != null ? r[ix[c]] : null))); });
  const ti = cols.indexOf('TestDateTime'); if (ti >= 0) rows.sort((a, b) => dt(b[ti]).localeCompare(dt(a[ti])));
  const grp = (k) => { const m = new Map(); parts.forEach((p) => (p.summary?.[k] || []).forEach((g) => { const key = String(g.k); const o = m.get(key) || { k: g.k, n: 0, fail: 0 }; o.n += Number(g.n) || 0; o.fail += Number(g.fail) || 0; m.set(key, o); })); return [...m.values()]; };
  const S = { ...(all.summary || {}) };
  ['total', 'pass', 'fail', 'panels'].forEach((k) => { S[k] = parts.reduce((a, p) => a + (Number(p.summary?.[k]) || 0), 0); });
  S.byTest = {}; ['GT', 'IR', 'HV', 'RT', 'LC'].forEach((k) => { S.byTest[k] = parts.reduce((a, p) => a + (Number(p.summary?.byTest?.[k]) || 0), 0); });
  S.byLine = grp('byLine').sort((a, b) => String(a.k).localeCompare(String(b.k), undefined, { numeric: true }));
  S.byCustomer = grp('byCustomer').sort((a, b) => String(a.k).localeCompare(String(b.k)));
  S.byModel = grp('byModel').sort((a, b) => b.n - a.n).slice(0, 300);
  S.byDay = grp('byDay').sort((a, b) => String(a.k).localeCompare(String(b.k)));
  S.byHour = grp('byHour').sort((a, b) => Number(a.k) - Number(b.k));
  return { ...all, ...(cols.length ? { cols, rows: rows.slice(0, limit) } : {}), summary: S };
}

/** api.hvir(q); without a line: each line asked on its own and added up (the lines from the answer's last-test list) */
export async function hvirFetch(api, q) {
  const j = await api.hvir(q);
  if (!j?.ok || (q.line != null && q.line !== '')) return j;
  const ls = [...new Set([...(j.lastByLine || []), ...(j.summary?.byLine || [])].map((x) => String(x.k)).filter((x) => x && x !== 'null'))];
  // a short answer (no last-test list) may miss a line: ask the plant's lines too — a line without tests adds nothing
  const want = [...new Set([...ls, ...(ls.length < 2 ? ['1', '2', '3', '4'] : [])])];
  const parts = (await Promise.all(want.map((l) => api.hvir({ ...q, line: l }).catch(() => null)))).filter((x) => x?.ok);
  if (!parts.length) return j;
  const m = hvirMerge(j, parts, q.limit || 5000);
  // the lines added up never count fewer tests than the all-lines answer (a test without an assy line stays in that one)
  return (m.summary?.total || 0) >= (j.summary?.total || 0) ? m : j;
}
