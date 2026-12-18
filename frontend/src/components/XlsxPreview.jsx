import React, { useMemo, useState } from 'react';
import { readWorkbook, cellLook } from '../utils/xlsxView';

/**
 * 17-12-2026 (plant: "report view karne par jaise download ho rahi hai, view par bhi waise hi dikhao"): the report's own
 * .xlsx drawn as Excel shows it — every sheet (tabs), merged cells, fonts, fills, borders, number formats, column widths,
 * row heights, frozen rows / columns. Nothing is dropped: the screen is the file.
 */
export default function XlsxPreview({ bytes, height = '70vh' }) {
  const W = useMemo(() => { try { return bytes ? readWorkbook(bytes) : null; } catch (e) { return { err: e.message }; } }, [bytes]);
  const [si, setSi] = useState(0);
  if (!W) return null;
  if (W.err) return <p className="text-fs-13 font-semibold text-red-700">The report could not be shown: {W.err}</p>;
  const sh = W.sheets[Math.min(si, W.sheets.length - 1)];
  if (!sh) return <p className="text-fs-13 text-slate-500">The report is empty.</p>;
  return (
    <div className="lp-nopill flex flex-col overflow-hidden rounded-md border border-slate-300" data-testid="xlsx-preview">
      <SheetGrid key={sh.name} sh={sh} st={W.styles} height={height} />
      {/* the sheet tabs, at the foot as in Excel */}
      <div className="flex gap-0.5 overflow-x-auto border-t border-slate-300 bg-slate-100 px-1 pt-0.5" role="tablist" aria-label="Sheets">
        {W.sheets.map((s, i) => (
          <button key={`${s.name}${i}`} type="button" role="tab" aria-selected={i === si} onClick={() => setSi(i)}
            className={`shrink-0 rounded-b border border-t-0 px-3 py-1 text-fs-13 font-bold ${i === si ? 'border-slate-300 bg-white text-emerald-800' : 'border-transparent text-slate-600 hover:bg-white'}`}>{s.name}</button>
        ))}
      </div>
    </div>
  );
}

function SheetGrid({ sh, st, height }) {
  const nRows = sh.rows.length;
  const nCols = sh.cols.length;
  const hOf = (r) => sh.heights[r] ?? sh.defH;
  // merged cells: the top-left one spans, the others are not drawn
  const span = {}; const skip = new Set();
  for (const m of sh.merges) {
    span[`${m.r}|${m.c}`] = { rs: m.r2 - m.r + 1, cs: m.c2 - m.c + 1 };
    for (let r = m.r; r <= m.r2; r += 1) for (let c = m.c; c <= m.c2; c += 1) if (r !== m.r || c !== m.c) skip.add(`${r}|${c}`);
  }
  // "centre across selection": a heading with empty cells of the same alignment to its right spans them (SAWM KPI headers)
  const hOfCell = (c) => st.xfs[c?.s ?? 0]?.h;
  sh.rows.forEach((row, r) => {
    if (!row) return;
    for (let c = 0; c < row.length; c += 1) {
      const cell = row[c];
      if (!cell || cell.v == null || cell.v === '' || hOfCell(cell) !== 'centerContinuous' || span[`${r}|${c}`] || skip.has(`${r}|${c}`)) continue;
      let k = c + 1;
      while (k < nCols && (!row[k] || row[k].v == null || row[k].v === '') && hOfCell(row[k]) === 'centerContinuous' && !span[`${r}|${k}`] && !skip.has(`${r}|${k}`)) k += 1;
      if (k > c + 1) { span[`${r}|${c}`] = { rs: 1, cs: k - c }; for (let j = c + 1; j < k; j += 1) skip.add(`${r}|${j}`); }
    }
  });
  // frozen rows / columns stay in view (sticky), as in Excel
  const top = []; let acc = 0; for (let r = 0; r < sh.freezeRow; r += 1) { top[r] = acc; acc += hOf(r); }
  const left = []; acc = 0; for (let c = 0; c < sh.freezeCol; c += 1) { left[c] = acc; acc += sh.cols[c] || 0; }
  const width = sh.cols.reduce((a, w) => a + w, 0);
  return (
    <div className="overflow-auto bg-white" style={{ maxHeight: height }}>
      <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width }}>
        <colgroup>{sh.cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
        <tbody>
          {Array.from({ length: nRows }, (_, r) => {
            const h = hOf(r);
            if (h === 0) return null;
            const row = sh.rows[r] || [];
            return (
              <tr key={r} style={{ height: h }}>
                {Array.from({ length: nCols }, (_, c) => {
                  if (skip.has(`${r}|${c}`)) return null;
                  const sp = span[`${r}|${c}`];
                  const { text, css } = cellLook(row[c] || { v: null, s: row[c]?.s ?? 0 }, st);
                  const fr = r < sh.freezeRow; const fc = c < sh.freezeCol;
                  const style = { ...css, padding: '1px 3px', overflow: 'hidden', lineHeight: 1.2,
                    ...(fr || fc ? { position: 'sticky', top: fr ? top[r] : undefined, left: fc ? left[c] : undefined, zIndex: fr && fc ? 3 : 2, background: css.background || '#fff' } : {}) };
                  return <td key={c} rowSpan={sp?.rs} colSpan={sp?.cs} style={style} title={text.length > 30 ? text : undefined}>{text}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {sh.cut && <div className="bg-amber-50 px-3 py-1 text-fs-12 font-semibold text-amber-800">The first 3,000 rows are shown — the download has them all.</div>}
    </div>
  );
}
