/**
 * Counter measure sheet (05-12-2026, plant: "the CAPA sheet in this format too" — Counter_measure_format.ppt, doc DIX/WM/PRD/03):
 * one A4 landscape page per RCA, laid out as the plant's PowerPoint:
 *   head      Line · Model name · Customer · Prod. date · Defect quantity · Detected stage | Verification: Result OK / NG · Verified by
 *   issue     Issue description · Defect type (Process · Part · Moulding · Others, the chosen one marked)
 *   body      Part name | Problem & reason: problem picture, root cause (4M + Why 1 … 5), inspection failure |
 *             Counter measure: temp countermeasure, hold machine treatment, radical countermeasure, before & after improvement
 *             (with the before / after photos) | Target | Status | After improvement qty
 * cmRows() works the sheet out of an RCA record (pure, tested: tests/countermeasure.calc.test.js); cmPdf() draws it.
 * What the line already wrote fills it (the RCA, its CAPA form, the loss / quality entry); the fields only this sheet has
 * are on the RCA form (Counter measure sheet).
 */
import logoUrl from '../assets/dixon-logo.svg';
import { capaHead, wrap, pageCanvas, loadImg, pagesToPdf } from './capaForm';

const tidy = (s) => String(s ?? '').trim();
const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : String(d || ''));
export const CM_TYPES = ['Process', 'Part', 'Moulding', 'Others'];
const STATUS_TEXT = { open: 'Open', closed: 'Closed', pending: 'Pending', submitted: 'Submitted' };

/** the defect type when the sheet does not say: from the department and the 6M category */
export function cmTypeOf(dept, cat) {
  const d = tidy(dept).toLowerCase();
  if (/mould/.test(d)) return 'Moulding';
  if (cat === 'Material' || /store|supplier|part|kitting|vendor/.test(d)) return 'Part';
  if (['Man', 'Machine', 'Method', 'Measurement'].includes(cat) || /prod|assy|assembly|process|quality|maint|engineering/.test(d)) return 'Process';
  return 'Others';
}

/**
 * The sheet of an RCA. r = ole_rca record (reason, line, date, dept, cat, whys, rootCause, action, preventive, owner,
 * targetDate, status, capa{…}); extra = what the day's entries say: {model, customer, qty, stage, unit}.
 */
export function cmRows(r = {}, extra = {}, head = {}) {
  const c = r.capa || {};
  const H = capaHead(head);
  const lastW = (r.whys || []).reduce((a, w, k) => (tidy(w) ? k : a), -1);
  const whys = Array.from({ length: Math.max(5, lastW + 1) }, (_, k) => tidy(r.whys?.[k]));
  const qty = extra.qty != null && extra.qty !== '' ? `${extra.qty}${extra.unit && extra.unit !== 'qty' && extra.unit !== 'pcs' ? ` ${extra.unit}` : ''}` : '';
  const result = c.cmResult === 'OK' || c.cmResult === 'NG' ? c.cmResult : c.implemented === 'yes' ? 'OK' : c.implemented === 'no' || c.implemented === 'partly' ? 'NG' : '';
  const radical = [tidy(r.action), tidy(r.preventive) ? `Preventive: ${tidy(r.preventive)}` : ''].filter(Boolean).join('\n');
  return {
    head: H,
    line: r.line != null && r.line !== '' ? `Line ${r.line}` : '',
    model: tidy(extra.model) || '',
    customer: tidy(extra.customer) || '',
    prodDate: dmy(r.date),
    qty,
    stage: tidy(extra.stage) || tidy(c.equip) || '',
    result,
    verifiedBy: [tidy(c.verifiedBy) || tidy(r.closedBy), dmy(c.verifyDate || r.closeDate)].filter(Boolean).join(' · '),
    issue: tidy(c.problem) || [tidy(r.reason), qty ? `— ${qty}` : '', extra.model ? `on ${tidy(extra.model)}` : ''].filter(Boolean).join(' '),
    type: CM_TYPES.includes(c.cmType) ? c.cmType : cmTypeOf(r.dept, r.cat),
    part: tidy(c.cmPart),
    cat: tidy(r.cat),
    rootCause: tidy(r.rootCause),
    whys,
    inspect: tidy(c.cmInspect),
    temp: tidy(c.correction),
    hold: tidy(c.cmHold),
    radical,
    before: tidy(c.cmBefore),
    after: tidy(c.cmAfter),
    target: dmy(c.caTarget || r.targetDate),
    status: [STATUS_TEXT[r.status] || tidy(r.status), tidy(c.caResp || r.owner)].filter(Boolean).join('\n'),
    afterQty: tidy(c.cmAfterQty),
    reason: tidy(r.reason),
  };
}

/* ───────────────────────── drawing (A4 landscape, points; the layout of the PowerPoint) ───────────────────────── */
const PW = 842, PH = 595;
const FONT = 'Arial, Helvetica, sans-serif';
const BLUE = '#4F81BD', BLUE_L = '#DCE6F1', CYAN = '#DAEEF3', INK = '#0000CC', NAVY = '#1F3864';
// x of the columns (points), from the PowerPoint (2000 px wide → 842 pt)
const X = (px) => 4 + (px * (PW - 8)) / 2000;
const Y = (px) => 6 + (px * (PH - 12)) / 1089;
const font = (ctx, size, bold = false, italic = false) => { ctx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${FONT}`; };

function rect(ctx, x, y, w, h, fill, stroke = '#7F7F7F') {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.6; ctx.strokeRect(x, y, w, h); }
}

/** text in a box: wrapped, shrunk until it fits (min 5.5 pt); returns the y under it */
function fit(ctx, s, x, y, w, h, { size = 9, bold = false, color = '#000', align = 'left', italic = false, min = 5.5, mid = false } = {}) {
  const text = String(s ?? '');
  if (!text) return y;
  let sz = size, lines;
  for (;;) {
    font(ctx, sz, bold, italic);
    lines = wrap(ctx, text, w);
    const wide = Math.max(...text.split(/\s+/).map((wd) => ctx.measureText(wd).width));   // a word must not be cut (10-12-2026, Submitted)
    if ((lines.length * sz * 1.22 <= h && wide <= w) || sz <= min) break;
    sz -= 0.5;
  }
  const lh = sz * 1.22;
  const maxL = Math.max(1, Math.floor(h / lh));
  if (lines.length > maxL) { lines = lines.slice(0, maxL); lines[maxL - 1] = `${lines[maxL - 1].replace(/.{0,2}$/, '')}…`; }
  let yy = mid ? y + Math.max(0, (h - lines.length * lh) / 2) : y;
  ctx.fillStyle = color; ctx.textBaseline = 'top';
  for (const l of lines) {
    const tx = align === 'center' ? x + (w - ctx.measureText(l).width) / 2 : x;
    ctx.fillText(l, tx, yy); yy += lh;
  }
  return yy;
}

function check(ctx, x, y, s, label, color = INK) {
  ctx.strokeStyle = color; ctx.lineWidth = 0.7; ctx.strokeRect(x, y + 1, s, s);
  font(ctx, s + 1.5, true); ctx.fillStyle = color; ctx.fillText(label, x + s + 4, y);
  return x + s + 4 + ctx.measureText(label).width;
}

function drawImg(ctx, im, x, y, w, h) {
  if (!im) return;
  const k = Math.min(w / im.width, h / im.height);
  const iw = im.width * k, ih = im.height * k;
  ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

/** one sheet on a page; P = {problem, before, after} images */
export function drawCm(ctx, F, P = {}) {
  ctx.textBaseline = 'top';
  // logo
  // logo: the original file; the words only if the picture did not load
  if (P.logo) drawImg(ctx, P.logo, X(12), Y(14), X(222) - X(12), Y(92) - Y(14));
  else { font(ctx, 26, true); ctx.fillStyle = NAVY; ctx.fillText('Dixon', X(14), Y(18)); font(ctx, 6.5); ctx.fillStyle = '#333'; ctx.fillText('The Brand Behind Brands', X(26), Y(66)); }
  // head: six facts
  const hc = [[230, 443, 'Line', F.line], [443, 676, 'Model Name', F.model], [676, 808, 'Customer', F.customer], [808, 970, 'Prod. date', F.prodDate], [970, 1185, 'Defect Quantity', F.qty], [1185, 1435, 'Detected stage', F.stage]];
  for (const [a, b, t, v] of hc) {
    rect(ctx, X(a), Y(12), X(b) - X(a), Y(50) - Y(12), BLUE, '#FFFFFF');
    fit(ctx, t, X(a) + 2, Y(12), X(b) - X(a) - 4, Y(50) - Y(12), { size: 8, bold: true, color: '#FFFFFF', align: 'center', mid: true });
    rect(ctx, X(a), Y(50), X(b) - X(a), Y(90) - Y(50), BLUE_L, '#FFFFFF');
    fit(ctx, v, X(a) + 2, Y(50) + 1, X(b) - X(a) - 4, Y(90) - Y(50) - 2, { size: 8, bold: true, align: 'center', mid: true });
  }
  // verification
  rect(ctx, X(1448), Y(12), X(1580) - X(1448), Y(97) - Y(12));
  fit(ctx, 'Verification', X(1448) + 2, Y(12), X(1580) - X(1448) - 4, Y(97) - Y(12), { size: 7.5, bold: true, align: 'center', mid: true });
  rect(ctx, X(1580), Y(12), X(1798) - X(1580), Y(55) - Y(12)); fit(ctx, 'Result', X(1580), Y(12), X(1798) - X(1580), Y(55) - Y(12), { size: 9, bold: true, align: 'center', mid: true });
  rect(ctx, X(1798), Y(12), X(1990) - X(1798), Y(55) - Y(12)); fit(ctx, 'Verified BY', X(1798), Y(12), X(1990) - X(1798), Y(55) - Y(12), { size: 9, bold: true, align: 'center', mid: true });
  rect(ctx, X(1580), Y(55), X(1798) - X(1580), Y(97) - Y(55)); rect(ctx, X(1798), Y(55), X(1990) - X(1798), Y(97) - Y(55));
  {
    font(ctx, 9.5, F.result === 'OK'); const okW = ctx.measureText('OK').width;
    font(ctx, 9.5); const slW = ctx.measureText(' / ').width;
    font(ctx, 9.5, F.result === 'NG'); const ngW = ctx.measureText('NG').width;
    let x = X(1580) + (X(1798) - X(1580) - okW - slW - ngW) / 2; const y = Y(64);
    if (F.result === 'OK') { ctx.strokeStyle = '#00A651'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + okW / 2, y + 5.5, okW / 2 + 4, 7.5, 0, 0, Math.PI * 2); ctx.stroke(); }
    font(ctx, 9.5, F.result === 'OK'); ctx.fillStyle = '#00A651'; ctx.fillText('OK', x, y); x += okW;
    font(ctx, 9.5); ctx.fillStyle = '#000'; ctx.fillText(' / ', x, y); x += slW;
    if (F.result === 'NG') { ctx.strokeStyle = '#E00000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + ngW / 2, y + 5.5, ngW / 2 + 4, 7.5, 0, 0, Math.PI * 2); ctx.stroke(); }
    font(ctx, 9.5, F.result === 'NG'); ctx.fillStyle = '#E00000'; ctx.fillText('NG', x, y);
    fit(ctx, F.verifiedBy, X(1798) + 3, Y(55) + 2, X(1990) - X(1798) - 6, Y(97) - Y(55) - 4, { size: 7.5, align: 'center', mid: true });
  }
  // issue + defect type
  rect(ctx, X(8), Y(97), X(868) - X(8), Y(156) - Y(97));
  const ix = check(ctx, X(18), Y(112), 9, 'Issue description :');
  fit(ctx, F.issue, ix + 6, Y(100), X(862) - ix - 6, Y(154) - Y(100), { size: 9, bold: true, mid: true });
  rect(ctx, X(868), Y(97), X(1108) - X(868), Y(156) - Y(97));
  fit(ctx, 'Defect type', X(868), Y(97), X(1108) - X(868), Y(156) - Y(97), { size: 9.5, align: 'center', mid: true });
  const types = [[1108, 1267, 'Process'], [1267, 1443, 'Part'], [1443, 1576, 'Moulding'], [1576, 1798, 'Others']];
  for (const [a, b, t] of types) {
    rect(ctx, X(a), Y(97), X(b) - X(a), Y(124) - Y(97)); rect(ctx, X(a), Y(124), X(b) - X(a), Y(156) - Y(124));
    fit(ctx, t, X(a), Y(98), X(b) - X(a), Y(124) - Y(98), { size: 8.5, align: 'center', mid: true });
    if (F.type === t) { ctx.fillStyle = '#00B050'; ctx.beginPath(); ctx.arc((X(a) + X(b)) / 2, (Y(124) + Y(156)) / 2, 4.5, 0, Math.PI * 2); ctx.fill(); }
  }
  rect(ctx, X(1798), Y(97), X(1993) - X(1798), Y(156) - Y(97));
  // column heads
  const heads = [[8, 129, 'Part Name'], [129, 868, '(Problem & Reason)'], [868, 1798, '(Counter Measure)'], [1798, 1898, 'Target'], [1898, 1993, 'Status']];
  for (const [a, b, t] of heads) { rect(ctx, X(a), Y(156), X(b) - X(a), Y(220) - Y(156), CYAN); fit(ctx, t, X(a) + 2, Y(156), X(b) - X(a) - 4, Y(220) - Y(156), { size: 9, bold: true, align: 'center', mid: true }); }
  // body frame
  rect(ctx, X(8), Y(220), X(129) - X(8), Y(990) - Y(220));
  rect(ctx, X(129), Y(220), X(868) - X(129), Y(990) - Y(220));
  rect(ctx, X(868), Y(220), X(1798) - X(868), Y(825) - Y(220));
  rect(ctx, X(1798), Y(220), X(1898) - X(1798), Y(833) - Y(220));
  rect(ctx, X(1898), Y(220), X(1993) - X(1898), Y(833) - Y(220));
  fit(ctx, F.part || '------', X(8) + 3, Y(220) + 4, X(129) - X(8) - 6, Y(990) - Y(220) - 8, { size: 8.5, bold: !!F.part, align: 'center', mid: true });
  fit(ctx, F.target || '--------', X(1798) + 2, Y(220) + 4, X(1898) - X(1798) - 4, Y(833) - Y(220) - 8, { size: 8.5, bold: !!F.target, align: 'center', mid: true });
  fit(ctx, F.status, X(1898) + 2, Y(220) + 4, X(1993) - X(1898) - 4, Y(833) - Y(220) - 8, { size: 8, bold: true, align: 'center', mid: true, color: /closed/i.test(F.status) ? '#00803C' : '#000' });
  // problem & reason
  check(ctx, X(134), Y(230), 8, 'Problem picture  :');
  if (P.problem) drawImg(ctx, P.problem, X(150), Y(268), X(850) - X(150), Y(680) - Y(268));
  else fit(ctx, F.reason, X(150), Y(268), X(850) - X(150), Y(680) - Y(268), { size: 10, bold: true, color: '#555', align: 'center', mid: true });
  let y = Y(692);
  check(ctx, X(134), y, 8, 'Root Cause:');
  y += 13;
  y = fit(ctx, `4M ${F.cat || ''}:- ${F.rootCause}`.replace(/\s+:-/, ':-'), X(132), y, X(864) - X(132), 24, { size: 8.5, bold: true });
  const whyH = Math.max(9, (Y(955) - y) / F.whys.length);
  F.whys.forEach((w, k) => { fit(ctx, `Why${k + 1}: ${w}`, X(132), y + k * whyH, X(864) - X(132), whyH, { size: 8 }); });
  fit(ctx, `Inspection Failure:- ${F.inspect}`, X(132), Y(958), X(864) - X(132), Y(990) - Y(958) - 1, { size: 8.5, color: INK });
  // counter measure
  const cx = X(874), cw = X(1792) - X(874);
  check(ctx, X(876), Y(228), 8, 'Temp Countermeasure :');
  fit(ctx, F.temp || '-', cx, Y(258), cw, Y(445) - Y(258), { size: 8.5 });
  check(ctx, X(884), Y(452), 8, 'Hold Machine Treatment :');
  fit(ctx, F.hold, cx, Y(482), cw, Y(580) - Y(482), { size: 8.5 });
  check(ctx, X(870), Y(585), 8, 'Radical Countermeasure  : -');
  fit(ctx, F.radical, cx, Y(615), cw, Y(725) - Y(615), { size: 8.5 });
  check(ctx, X(870), Y(730), 8, 'Before & After Improvement: -');
  fit(ctx, [F.before ? `Before: ${F.before}` : '', F.after ? `After: ${F.after}` : ''].filter(Boolean).join('\n'), cx, Y(758), cw, Y(822) - Y(758), { size: 8 });
  // before / after
  ctx.setLineDash([3, 2]);
  rect(ctx, X(868), Y(825), X(1303) - X(868), Y(1027) - Y(825), null, '#4F6FA8'); rect(ctx, X(1303), Y(825), X(1798) - X(1303), Y(1027) - Y(825), null, '#4F6FA8');
  ctx.setLineDash([]);
  ctx.strokeStyle = '#999'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(X(868), Y(930)); ctx.lineTo(X(1798), Y(930)); ctx.stroke();
  fit(ctx, 'Before Improvement', X(868), Y(825), X(1303) - X(868), Y(930) - Y(825), { size: 9, bold: true, align: 'center', mid: true });
  fit(ctx, 'After Improvement', X(1303), Y(825), X(1798) - X(1303), Y(930) - Y(825), { size: 9, bold: true, align: 'center', mid: true });
  if (P.before) drawImg(ctx, P.before, X(872), Y(933), X(1299) - X(872), Y(1024) - Y(933));
  if (P.after) drawImg(ctx, P.after, X(1307), Y(933), X(1794) - X(1307), Y(1024) - Y(933));
  rect(ctx, X(1798), Y(833), X(1993) - X(1798), Y(930) - Y(833));
  fit(ctx, 'After improvement Qty.', X(1800), Y(833), X(1991) - X(1800), Y(930) - Y(833), { size: 8.5, bold: true, align: 'center', mid: true });
  rect(ctx, X(1798), Y(930), X(1993) - X(1798), Y(990) - Y(930));
  fit(ctx, F.afterQty, X(1800), Y(930), X(1991) - X(1800), Y(990) - Y(930), { size: 9, bold: true, align: 'center', mid: true });
  // footer
  fit(ctx, `Doc no:- ${F.head.docNo} ,     Effective date :- ${F.head.effective},   Rev-${F.head.revNo}, Rev date:- ${F.head.revDate || '00'}`, X(34), Y(1046), 600, 14, { size: 8.5, italic: true });
}

/** RCAs → the sheet pages (canvases); items: [{rec, extra}] */
export async function cmPages(items, head, fileUrl = async () => null) {
  const out = [];
  for (const { rec, extra } of items) {
    const F = cmRows(rec, extra, head);
    const imgs = (rec.evidence || []).filter((e) => /^image\//.test(e.type || '') || /\.(jpe?g|png|webp|gif)$/i.test(e.name || ''));
    const pick = async (e) => (e ? loadImg(await fileUrl(e.id).catch(() => null)) : null);
    const before = imgs.find((e) => e.tag === 'before') || null, after = imgs.find((e) => e.tag === 'after') || null;
    const problem = imgs.find((e) => e !== before && e !== after && e.tag !== 'after') || before || null;
    const P = { logo: await loadImg(logoUrl).catch(() => null), problem: await pick(problem), before: await pick(before), after: await pick(after) };
    const { cv, ctx } = pageCanvas();
    drawCm(ctx, F, P);
    out.push(cv);
  }
  return out;
}

export async function cmPdf(items, head, fileUrl) {
  const pages = await cmPages(items, head, fileUrl);
  const r = items[0]?.rec || {};
  return pagesToPdf(pages, items.length === 1 ? `Counter measure ${r.date} Line ${r.line} ${r.reason}` : `Counter measure ${items.length} RCAs`);
}
export const cmFileName = (r) => `CounterMeasure_${r.date}_Line${r.line}_${String(r.reason || '').replace(/[^\w-]+/g, '_').slice(0, 40)}.pdf`;
