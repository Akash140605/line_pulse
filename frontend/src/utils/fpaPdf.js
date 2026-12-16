/**
 * FPA / LPA audit as PDF (16-12-2026, plant: "pdf ka option or do"): the same sheets the Excel download writes
 * (fpaSheet layout, merged cells as row/col spans) and the register, drawn as print pages (A4 landscape).
 * The browser's print window opens with only these pages; "Save as PDF" there saves the file.
 */
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\n/g, '<br>');

const colOf = (s) => [...s].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
function parseRef(ref) { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { c: colOf(m[1]), r: Number(m[2]) - 1 }; }

/** one sheet ({ rows, merges, cols }) as an HTML table; style names as the Excel writer's */
export function sheetTable(sh, headRows = 0) {   // headRows: first rows repeated on every printed page
  const span = new Map(), hidden = new Set();
  for (const m of sh.merges || []) {
    const [a, b] = m.split(':').map(parseRef);
    span.set(`${a.r}|${a.c}`, { rs: b.r - a.r + 1, cs: b.c - a.c + 1 });
    for (let r = a.r; r <= b.r; r++) for (let c = a.c; c <= b.c; c++) if (r !== a.r || c !== a.c) hidden.add(`${r}|${c}`);
  }
  const nc = (sh.cols || []).length || Math.max(...sh.rows.map((r) => (r || []).length));
  const tot = (sh.cols || []).reduce((a, c) => a + (c.width || 10), 0) || nc * 10;
  const cg = (sh.cols || []).map((c) => `<col style="width:${((c.width || 10) / tot * 100).toFixed(2)}%">`).join('');
  const trs = sh.rows.map((row, r) => {
    const tds = [];
    for (let c = 0; c < nc; c++) {
      const k = `${r}|${c}`; if (hidden.has(k)) continue;
      const cell = row?.[c] || { v: '' }; const sp = span.get(k);
      tds.push(`<td class="${cell.s || ''}"${sp?.rs > 1 ? ` rowspan="${sp.rs}"` : ''}${sp?.cs > 1 ? ` colspan="${sp.cs}"` : ''}>${esc(cell.v)}</td>`);
    }
    return `<tr>${tds.join('')}</tr>`;
  });
  return `<table class="sh"><colgroup>${cg}</colgroup><thead>${trs.slice(0, headRows).join('')}</thead><tbody>${trs.slice(headRows).join('')}</tbody></table>`;
}

const CSS = `@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}
h1{font-size:14px;margin:0 0 4px;color:#1F3864}.sub{font-size:10px;color:#475569;margin:0 0 6px}
table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border:1px solid #64748b;padding:2px 4px;font-size:8.5px;vertical-align:middle;word-wrap:break-word;overflow-wrap:anywhere}
tr{page-break-inside:avoid;break-inside:avoid}thead{display:table-header-group}
.hprHead,th{background:#1F3864;color:#fff;font-weight:700;text-align:center}.hprLabel{font-weight:700}.hprCenter{text-align:center}
.gDone{background:#DCFCE7;color:#166534;font-weight:700;text-align:center}.gLate{background:#FEE2E2;color:#991B1B;font-weight:700;text-align:center}
.foot{font-size:8px;color:#64748b;margin-top:4px}`;

export function printPages(title, pagesHtml) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${pagesHtml}</body></html>`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  const oldTitle = document.title; document.title = title;   // the PDF's file name in "Save as PDF"
  let removed = false;
  const cleanup = () => { if (!removed) { removed = true; document.title = oldTitle; frame.remove(); } };
  const go = () => {
    frame.contentWindow.addEventListener('afterprint', () => setTimeout(cleanup, 100));
    frame.contentWindow.focus(); frame.contentWindow.print();
    setTimeout(cleanup, 120000);
  };
  if (doc.readyState === 'complete') setTimeout(go, 150); else frame.onload = () => setTimeout(go, 150);
}

export const pageOf = (inner) => `<div class="page">${inner}</div>`;
export function tableHtml(head, rows) {
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
