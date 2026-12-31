/**
 * Dixon AI findings (18-12-2026, plant: "single view page pr proper analysis"): the written analysis of a period, worked out
 * from the page's numbers only (no model, instant): a verdict, the findings ranked by size, and action points.
 * S is the summary built by DixonAiLines (lines, total, hours, reasons, defects, slow).
 */
const fin = (v) => v != null && Number.isFinite(v);
const nf = (v) => (fin(v) ? Math.round(v).toLocaleString('en-IN') : '—');
const pc = (v) => (fin(v) ? `${(v * 100).toFixed(1)}%` : '—');
const hh = (m) => (fin(m) ? `${(m / 60).toFixed(1)} h` : '—');
const rs = (v) => { const a = Math.abs(v); return a >= 1e5 ? `₹${(a / 1e5).toFixed(2)} L` : `₹${Math.round(a).toLocaleString('en-IN')}`; };
const two = (h) => String(h).padStart(2, '0');

export function aiFindings(S) {
  if (!S || !S.total) return { verdict: null, points: [], actions: [] };
  const T = S.total;
  const lines = (S.lines || []).filter((x) => x.qty > 0 || x.target > 0);
  const points = [];   // { key, tone: 'bad'|'warn'|'good', title, text, weight }
  const actions = [];

  // verdict
  let verdict = null;
  if (T.target > 0) {
    const short = T.target - T.qty;
    const tone = T.ach >= 1 ? 'good' : T.ach >= 0.9 ? 'warn' : 'bad';
    verdict = {
      tone,
      title: T.ach >= 1 ? 'Target achieved' : `${nf(short)} pcs short of target`,
      text: `${nf(T.qty)} made against a target of ${nf(T.target)} (${pc(T.ach)})${T.plan ? ` and a plan of ${nf(T.plan)} (${pc(T.qty / T.plan)})` : ''}. Plant Efficiency ${pc(T.ole)} — Availability ${pc(T.A)}, Performance ${pc(T.P)}, Quality ${pc(T.Q)}.`,
    };
  } else if (T.qty > 0) verdict = { tone: 'warn', title: `${nf(T.qty)} made`, text: `No target set for the period.${fin(T.ole) ? ` Plant Efficiency ${pc(T.ole)}.` : ''}` };

  // the line that lost most / the best line
  if (lines.length > 1 && T.target > 0) {
    const sh = lines.map((x) => ({ x, s: (x.target || 0) - x.qty })).sort((a, b) => b.s - a.s);
    const tot = sh.reduce((s, o) => s + Math.max(0, o.s), 0);
    if (sh[0].s > 0) {
      const w = sh[0].x;
      points.push({ key: 'line', tone: 'bad', weight: sh[0].s,
        title: `Line ${w.line} is the weakest`,
        text: `${nf(w.qty)} of ${nf(w.target)} (${pc(w.ach)}), ${nf(sh[0].s)} pcs short${tot > sh[0].s ? ` — ${Math.round((sh[0].s / tot) * 100)}% of all the shortfall` : ''}. OLE ${pc(w.ole)}${w.topReason ? `, most idle: ${w.topReason}` : ''}.` });
      actions.push(`Line ${w.line}: review with the line leader first — it carries the biggest gap (${nf(sh[0].s)} pcs).`);
    }
    const b = [...lines].filter((x) => fin(x.ach)).sort((a, c) => c.ach - a.ach)[0];
    if (b && b.ach >= 0.95) points.push({ key: 'best', tone: 'good', weight: 0, title: `Line ${b.line} did best`, text: `${nf(b.qty)} of ${nf(b.target)} (${pc(b.ach)}), OLE ${pc(b.ole)}.` });
  }

  // where the time went: idle (availability) or slow running (performance)
  const idleMin = T.idle || 0;
  const slowMin = fin(T.P) && T.run > 0 ? T.run * (1 - T.P) : 0;
  if (idleMin > 0 || slowMin > 0) {
    const avail = idleMin >= slowMin;
    points.push({ key: 'factor', tone: (avail ? T.A : T.P) >= 0.95 ? 'warn' : 'bad', weight: Math.max(idleMin, slowMin) / 10,
      title: avail ? `Biggest loss: stopped time (Availability ${pc(T.A)})` : `Biggest loss: slow running (Performance ${pc(T.P)})`,
      text: `${hh(idleMin)} idle in ${nf(T.stops)} stops${slowMin >= 3 ? `, and about ${hh(slowMin)} lost to running slower than the standard cycle` : ''}.` });
  }

  // top idle reason
  const r = (S.reasons || [])[0];
  if (r && r.min > 0) {
    points.push({ key: 'reason', tone: 'bad', weight: r.min / 10,
      title: `Top stop reason: ${r.name}`,
      text: `${nf(r.min)} min${idleMin > 0 ? ` (${Math.round((r.min / idleMin) * 100)}% of all idle)` : ''}${r.dept ? ` · ${r.dept}` : ''} · Line ${(r.lines || []).join(', ')}.${(S.reasons[1] && S.reasons[1].min > 0) ? ` Next: ${S.reasons[1].name} ${nf(S.reasons[1].min)} min.` : ''}` });
    actions.push(`${r.dept ? `${r.dept}: ` : ''}fix "${r.name}" — it cost ${nf(r.min)} min.`);
  }

  // the worst hour of the plant
  const byH = new Map();
  for (const H of (S.hours?.values?.() || [])) for (const [h, o] of Object.entries(H)) { const a = byH.get(+h) || { qty: 0, plan: 0 }; a.qty += o.qty || 0; a.plan += o.plan || 0; byH.set(+h, a); }
  const hs = [...byH.entries()].filter(([, o]) => o.plan > 0).map(([h, o]) => ({ h, ...o, gap: o.plan - o.qty })).sort((a, b) => b.gap - a.gap);
  if (hs[0] && hs[0].gap > 0 && hs[0].qty / hs[0].plan < 0.9) {
    const w = hs[0];
    points.push({ key: 'hour', tone: 'warn', weight: w.gap / 2,
      title: `Weakest hour: ${two(w.h)}:00–${two(w.h + 1)}:00`,
      text: `${nf(w.qty)} of the hour plan ${nf(w.plan)} (${pc(w.qty / w.plan)}), ${nf(w.gap)} pcs behind.${hs[1] && hs[1].gap > 0 ? ` Next: ${two(hs[1].h)}:00 (${nf(hs[1].gap)} pcs behind).` : ''}` });
    actions.push(`Check what happens at ${two(w.h)}:00 (start-up, break, change-over or material).`);
  }

  // slowest model
  const m = (S.slow || [])[0];
  if (m && m.lostMin > 0) {
    points.push({ key: 'model', tone: 'warn', weight: m.lostMin / 10,
      title: `Slowest model: ${m.model}`,
      text: `Line ${m.line}: ${fin(m.act) ? m.act.toFixed(2) : '—'} s per piece against a standard of ${fin(m.std) ? m.std.toFixed(2) : '—'} s — about ${nf(m.lostMin)} min lost.` });
    actions.push(`${m.model} on Line ${m.line}: balance the line or check the standard cycle (${nf(m.lostMin)} min lost).`);
  }

  // quality
  const d = (S.defects || [])[0];
  if (T.rework > 0) {
    points.push({ key: 'quality', tone: T.fpy >= 0.98 ? 'warn' : 'bad', weight: T.rework,
      title: `${nf(T.rework)} pcs rework (FPY ${pc(T.fpy)})`,
      text: d ? `Top defect: ${d.name} — ${nf(d.qty)} pcs (Line ${[...d.lines].sort().join(', ')}).` : 'No defect named.' });
    if (d) actions.push(`Quality: root cause of "${d.name}" (${nf(d.qty)} pcs).`);
  } else if (T.qty > 0) points.push({ key: 'quality', tone: 'good', weight: 0, title: 'No rework written', text: `Quality ${pc(T.Q)}.` });

  // money and manpower
  if (fin(T.pl) && Math.round(T.pl) !== 0) {
    const byPl = [...lines].filter((x) => fin(x.pl)).sort((a, b) => b.pl - a.pl), wl = byPl[0], bl = byPl[byPl.length - 1];   // pl > 0 = loss
    // 31-12-2026: a profit names the line that earned most (it named the one that lost: "Profit ₹18,718 — most from Line 4 (₹481)")
    const from = T.pl > 0 ? (wl && wl.pl > 0 ? `Most from Line ${wl.line} (${rs(wl.pl)}).` : '')
      : bl && bl.pl < 0 ? `Most from Line ${bl.line} (${rs(bl.pl)})${wl && wl.pl > 0 ? `; Line ${wl.line} lost ${rs(wl.pl)}` : ''}.` : '';
    points.push({ key: 'pl', tone: T.pl > 0 ? 'bad' : 'good', weight: T.pl > 0 ? T.pl / 500 : 0,
      title: T.pl > 0 ? `Loss ${rs(T.pl)}` : `Profit ${rs(T.pl)}`,
      text: [from, fin(T.achUpph) && fin(T.tgtUpph) ? `UPPH ${T.achUpph.toFixed(2)} against ${T.tgtUpph.toFixed(2)}.` : ''].filter(Boolean).join(' ') || 'From the P&L page.' });
  }

  const order = { bad: 0, warn: 1, good: 2 };
  points.sort((a, b) => order[a.tone] - order[b.tone] || b.weight - a.weight);
  return { verdict, points, actions: actions.slice(0, 5) };
}
