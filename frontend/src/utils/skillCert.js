/**
 * Skill certificate (15-12-2026, plant: "quiz me certificate ka bhi option ho generate karne ka — kis kis skill ke liye
 * bana rahe woh select karke"): one A4 landscape page per person, the skills chosen with the best passing score and its
 * date, English + Hindi heading, three signatures. Printed (or saved as PDF) from the browser's print.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');

/** the best passing result of every person × skill: { 'emp|skill': result } */
export function passedBest(results = []) {
  const o = {};
  for (const r of results) { if (!r?.pass) continue; const k = `${r.emp}|${r.skill}`; if (!o[k] || r.pct > o[k].pct || (r.pct === o[k].pct && r.at < o[k].at)) o[k] = r; }
  return o;
}

/** certificate number: SC-<matrix>-<code or person>-<date of issue> */
export const certNo = (mid, p, today) => `SC-${String(mid || '').slice(0, 6).toUpperCase()}-${String(p.code || p.id || '').toUpperCase()}-${String(today || '').replace(/-/g, '')}`;

/** the page HTML: certs = [{ name, code, skills: [{ name, pct, at }] }] */
export function certHtml({ certs, matrix = '', mid = '', today = '', company = 'Dixon Technologies (India) Ltd.', plant = '' }) {
  const page = (c) => `
  <section class="page">
    <div class="frame">
      <div class="top"><div class="co">${esc(company)}</div><div class="pl">${esc(plant)}</div></div>
      <h1>Certificate of Skill Competency</h1>
      <div class="hi" lang="hi">कौशल योग्यता प्रमाण पत्र</div>
      <p class="lead">This is to certify that</p>
      <div class="name">${esc(c.name)}</div>
      ${c.code ? `<div class="code">Code / Punch: ${esc(c.code)}</div>` : ''}
      <p class="lead">has successfully passed the skill assessment (pass mark 80%) for the following ${c.skills.length === 1 ? 'skill' : 'skills'}${matrix ? ` of the <b>${esc(matrix)}</b> skill matrix` : ''}:</p>
      <p class="lead hi2" lang="hi">ने नीचे दिए गए कौशल का मूल्यांकन सफलतापूर्वक पास किया है:</p>
      <table><thead><tr><th>#</th><th>Skill</th><th>Score</th><th>Passed on</th></tr></thead>
      <tbody>${c.skills.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.pct)}%</td><td>${esc(dmy(s.at))}</td></tr>`).join('')}</tbody></table>
      <div class="meta"><span>Certificate no. <b>${esc(certNo(mid, c, today))}</b></span><span>Date of issue <b>${esc(dmy(today))}</b></span></div>
      <div class="sign"><div><span></span>Trainer</div><div><span></span>Quality Head</div><div><span></span>Plant Head / HR</div></div>
    </div>
  </section>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Skill certificate</title><style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; } body { margin: 0; font-family: Arial, 'Nirmala UI', 'Mangal', sans-serif; color: #0F172A; }
  .page { page-break-after: always; height: 188mm; padding: 0; } .page:last-child { page-break-after: auto; }
  .frame { height: 100%; border: 3px solid #1F3864; outline: 1px solid #C9A227; outline-offset: -9px; padding: 12mm 16mm; text-align: center; position: relative; }
  .top { display: flex; justify-content: space-between; font-size: 12px; color: #475569; } .co { font-weight: 700; color: #1F3864; font-size: 14px; letter-spacing: .5px; }
  h1 { margin: 6mm 0 0; font-size: 30px; color: #1F3864; letter-spacing: 1px; text-transform: uppercase; } .hi { font-size: 18px; color: #9A7B0A; margin-top: 2px; }
  .lead { margin: 4mm 0 0; font-size: 14px; color: #334155; } .hi2 { margin-top: 1mm; font-size: 13px; }
  .name { margin-top: 3mm; font-size: 30px; font-weight: 700; color: #0F172A; border-bottom: 2px solid #C9A227; display: inline-block; padding: 0 10mm 1mm; }
  .code { font-size: 12px; color: #475569; margin-top: 1mm; }
  table { margin: 4mm auto 0; border-collapse: collapse; min-width: 60%; font-size: 13px; } th { background: #1F3864; color: #fff; padding: 4px 10px; } td { border: 1px solid #CBD5E1; padding: 3px 10px; } td:nth-child(2) { text-align: left; }
  .meta { margin-top: 4mm; display: flex; justify-content: center; gap: 14mm; font-size: 12px; color: #334155; }
  .sign { position: absolute; left: 16mm; right: 16mm; bottom: 12mm; display: flex; justify-content: space-between; font-size: 12px; color: #334155; }
  .sign div { width: 30%; } .sign span { display: block; border-top: 1px solid #0F172A; margin-bottom: 3px; }
  </style></head><body>${certs.map(page).join('')}</body></html>`;
}
