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
  // 15-12-2026 (plant: "isko colored banao proper"): colours kept in print (print-color-adjust), no browser header / footer
  // (page margin 0), navy band, gold frame and seal
  const page = (c) => `
  <section class="page">
    <div class="frame">
      <div class="corner tl"></div><div class="corner br"></div>
      <div class="band"><span class="co">${esc(company)}</span><span class="pl">${esc(plant)}</span></div>
      <div class="body">
        <h1>Certificate of Skill Competency</h1>
        <div class="hi" lang="hi">कौशल योग्यता प्रमाण पत्र</div>
        <p class="lead">This is to certify that</p>
        <div class="name">${esc(c.name)}</div>
        ${c.code ? `<div class="code">Code / Punch: <b>${esc(c.code)}</b></div>` : ''}
        <p class="lead">has successfully passed the skill assessment (pass mark 80%) for the following ${c.skills.length === 1 ? 'skill' : 'skills'}${matrix ? ` of the <b>${esc(matrix)}</b> skill matrix` : ''}:</p>
        <p class="lead hi2" lang="hi">ने नीचे दिए गए कौशल का मूल्यांकन सफलतापूर्वक पास किया है:</p>
        <table><thead><tr><th>#</th><th>Skill</th><th>Score</th><th>Passed on</th></tr></thead>
        <tbody>${c.skills.map((s, i) => `<tr><td>${i + 1}</td><td class="sk">${esc(s.name)}</td><td><span class="sc">${esc(s.pct)}%</span></td><td>${esc(dmy(s.at))}</td></tr>`).join('')}</tbody></table>
        <div class="meta"><span>Certificate no. <b>${esc(certNo(mid, c, today))}</b></span><span>Date of issue <b>${esc(dmy(today))}</b></span></div>
      </div>
      <div class="foot">
        <div class="sig"><span></span>Trainer</div>
        <div class="seal"><div class="seal-in"><b>✓</b><small>CERTIFIED</small><small>SKILL</small></div></div>
        <div class="sig"><span></span>Quality Head</div>
        <div class="sig"><span></span>Plant Head / HR</div>
      </div>
    </div>
  </section>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Skill certificate</title><style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body { margin: 0; padding: 0; } body { font-family: Arial, 'Nirmala UI', 'Mangal', sans-serif; color: #0F172A; }
  .page { width: 297mm; height: 210mm; padding: 8mm; page-break-after: always; background: linear-gradient(135deg, #EAF1FB 0%, #FFFDF6 45%, #FFF7E0 100%); }
  .page:last-child { page-break-after: auto; }
  .frame { position: relative; height: 100%; border: 4px solid #1F3864; outline: 2px solid #C9A227; outline-offset: -10px; background: rgba(255,255,255,.72); overflow: hidden; display: flex; flex-direction: column; }
  .corner { position: absolute; width: 0; height: 0; border-style: solid; }
  .corner.tl { top: 0; left: 0; border-width: 26mm 26mm 0 0; border-color: #C9A227 transparent transparent transparent; opacity: .9; }
  .corner.br { bottom: 0; right: 0; border-width: 0 0 26mm 26mm; border-color: transparent transparent #1F3864 transparent; }
  .band { position: relative; z-index: 1; margin: 14px 14px 0; padding: 9px 26mm; display: flex; justify-content: space-between; align-items: center; background: linear-gradient(90deg, #1F3864, #2E5C9A); color: #fff; border-radius: 4px; }
  .band .co { font-weight: 700; font-size: 15px; letter-spacing: .6px; } .band .pl { font-size: 12px; color: #F3DC8A; font-weight: 700; }
  .body { flex: 1; text-align: center; padding: 2mm 22mm 4mm; display: flex; flex-direction: column; justify-content: center; align-items: center; }
  h1 { margin: 0; font-size: 34px; color: #1F3864; letter-spacing: 1.5px; text-transform: uppercase; }
  .hi { font-size: 19px; color: #A8810C; margin-top: 2px; font-weight: 700; }
  .lead { margin: 3.5mm 0 0; font-size: 14px; color: #334155; } .hi2 { margin-top: 1mm; font-size: 13px; color: #475569; }
  .name { margin-top: 3mm; font-size: 38px; font-weight: 800; color: #1F3864; display: inline-block; padding: 0 12mm 1.5mm; border-bottom: 3px solid #C9A227; font-family: Georgia, 'Times New Roman', serif; }
  .code { font-size: 12px; color: #475569; margin-top: 1.5mm; }
  table { margin: 4mm auto 0; border-collapse: separate; border-spacing: 0; min-width: 62%; font-size: 14px; border: 1px solid #1F3864; border-radius: 6px; overflow: hidden; }
  th { background: #1F3864; color: #fff; padding: 6px 12px; font-size: 12px; letter-spacing: .4px; }
  td { padding: 5px 12px; border-top: 1px solid #D6E0EE; background: #fff; } tbody tr:nth-child(even) td { background: #F1F6FD; }
  td.sk { text-align: left; font-weight: 700; color: #0F172A; }
  .sc { display: inline-block; min-width: 46px; padding: 1px 8px; border-radius: 999px; background: #DCFCE7; color: #166534; font-weight: 800; }
  .meta { margin-top: 4mm; display: flex; justify-content: center; gap: 14mm; font-size: 12px; color: #334155; } .meta b { color: #1F3864; }
  .foot { position: relative; display: flex; justify-content: space-between; align-items: flex-end; padding: 0 22mm 13mm; gap: 8mm; }
  .sig { flex: 1; text-align: center; font-size: 12px; color: #1F3864; font-weight: 700; } .sig span { display: block; border-top: 1.5px solid #1F3864; margin-bottom: 4px; }
  .seal { flex: 0 0 28mm; height: 28mm; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #F6E39A, #C9A227 60%, #9C7A12); display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 3px #fff, 0 0 0 5px #C9A227; margin-bottom: -4mm; }
  .seal-in { width: 22mm; height: 22mm; border-radius: 50%; border: 1.5px dashed #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #1F3864; line-height: 1.05; }
  .seal-in b { font-size: 22px; } .seal-in small { font-size: 8px; font-weight: 800; letter-spacing: 1px; }
  </style></head><body>${certs.map(page).join('')}</body></html>`;
}
