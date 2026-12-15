/**
 * Monthly CAPA deck (14-12-2026) — the plant's "Top Defect Action" PowerPoint, made in the browser from monthlyCapa(...)
 * (utils/monthlyCapa.js). Native PowerPoint charts (they stay editable), tables, the CAPA sheets with the before / after
 * photos of the RCA. pptxgenjs is loaded only when the deck is made (its own chunk).
 */
import { nf, pc1, pc2, pc0, fyOf } from './monthlyCapa';

const NAVY = '1F3864', BLUE = '2E75B6', LIGHT = 'EAF1FB', GREY = '595959', LINE = 'BFBFBF', RED = 'C00000', GREEN = '0E6E2E';
const CAT_COLORS = ['1F3864', '2E75B6', '9DC3E6', 'F4B183', 'A9D18E', 'FFD966', 'C9C9C9', '8FAADC'];
const TREND_COLORS = ['1F3864', '2E75B6', '70AD47', 'ED7D31', '7F7F7F'];
const W = 13.333, H = 7.5;
const FONT = 'Calibri';

const titleOf = (s, t) => s.addText(t, { x: 0.4, y: 0.25, w: W - 0.8, h: 0.5, fontFace: FONT, fontSize: 22, bold: true, color: NAVY, margin: 0, isTextBox: true });
const subOf = (s, t) => s.addText(t, { x: 0.4, y: 0.75, w: W - 0.8, h: 0.32, fontFace: FONT, fontSize: 12, color: GREY, margin: 0, isTextBox: true });
function footer(s, foot, n) {
  s.addShape('line', { x: 0.4, y: H - 0.42, w: W - 0.8, h: 0, line: { color: 'D9D9D9', width: 0.75 } });
  s.addText(foot, { x: 0.4, y: H - 0.38, w: 8, h: 0.25, fontFace: FONT, fontSize: 8, color: '8C8C8C', margin: 0, isTextBox: true });
  s.addText(String(n), { x: W - 1.4, y: H - 0.38, w: 1, h: 0.25, fontFace: FONT, fontSize: 8, color: '8C8C8C', align: 'right', margin: 0, isTextBox: true });
}
function tile(s, x, y, w, h, big, small, dark = false) {
  s.addShape('rect', { x, y, w, h, fill: { color: dark ? NAVY : LIGHT }, line: { color: dark ? NAVY : 'D6E2F3', width: 0.75 } });
  s.addText(big, { x: x + 0.15, y: y + 0.1, w: w - 0.3, h: h * 0.55, fontFace: FONT, fontSize: 24, bold: true, color: dark ? 'FFFFFF' : NAVY, margin: 0, valign: 'middle', isTextBox: true });
  s.addText(small, { x: x + 0.15, y: y + h * 0.62, w: w - 0.3, h: h * 0.3, fontFace: FONT, fontSize: 9.5, color: dark ? 'D6E2F3' : GREY, margin: 0, valign: 'top', isTextBox: true });
}
const hc = (t, o = {}) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'center', valign: 'middle', ...o } });
const tc = (t, o = {}) => ({ text: t == null ? '' : String(t), options: { color: '262626', valign: 'middle', ...o } });
const chartAxis = { catAxisLabelColor: GREY, valAxisLabelColor: GREY, catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, valAxisLabelFontSize: 9, valGridLine: { color: 'E7E6E6', size: 0.5 }, catGridLine: { style: 'none' } };

/** an image file of the RCA as base64 for addImage (null when it cannot be read) */
async function imgData(url) {
  if (!url) return null;
  try {
    const b = await (await fetch(url)).blob();
    const d = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
    const size = await new Promise((ok) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok(null); i.src = d; });
    return size ? { data: String(d).replace(/^data:/, ''), ...size } : null;
  } catch { return null; }
}

/**
 * M = monthlyCapa(...), opts: { fileUrl(id) → Promise<url>, title, photos (true: put the RCA photos) } → Promise<Blob> of the .pptx
 */
export async function capaDeck(M, { fileUrl = null, photos = true, outputType = 'blob' } = {}) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  pres.title = `Top Defect Action ${M.period}`;
  pres.company = 'Dixon Technologies';
  pres.author = 'Dixon MES';
  const foot = `IPQC MIS | Defect Analysis | ${M.period}`;
  let n = 0;
  const months = M.months;
  const single = months.length === 1;

  // ── 1 · RTY performance trend
  {
    const s = pres.addSlide(); n += 1;
    titleOf(s, `RTY PERFORMANCE TREND | ${M.periodLong.toUpperCase()}`);
    const r = M.rty;
    const tiles = [[`${M.period.toUpperCase()} PRODUCTION`, nf(r.prod)], ['PRODUCTION-WEIGHTED RTY', r.rty == null ? '—' : pc2(r.rty)], ['TARGET', `${r.target.toFixed(2)}%`], ['MONTHS ABOVE TARGET', `${r.above} / ${r.byMonth.filter((x) => x.rty != null).length}`]];
    tiles.forEach(([k, v], i) => {
      const x = 0.4 + i * 3.17;
      s.addShape('rect', { x, y: 0.95, w: 3.0, h: 0.95, fill: { color: LIGHT }, line: { color: 'D6E2F3', width: 0.75 } });
      s.addText(k, { x: x + 0.15, y: 1.0, w: 2.7, h: 0.28, fontFace: FONT, fontSize: 9, bold: true, color: GREY, margin: 0, isTextBox: true });
      s.addText(v, { x: x + 0.15, y: 1.3, w: 2.7, h: 0.5, fontFace: FONT, fontSize: 24, bold: true, color: i === 1 && r.rty != null ? (r.rty * 100 >= r.target ? GREEN : RED) : NAVY, margin: 0, isTextBox: true });
    });
    const withR = r.byMonth.filter((x) => x.rty != null);
    // 15-12-2026 (plant: "single month ka bhi option, graphs label ke saath"): one month → RTY line by line (and the
    // plant), more months → RTY month by month; columns with their value on top, the target as a line (no labels)
    const pts = single
      ? [...r.byLine.filter((x) => x.rty != null).map((x) => ({ label: x.name, v: x.rty })), ...(r.rty != null ? [{ label: 'Plant', v: r.rty }] : [])]
      : withR.map((x) => ({ label: x.label, v: x.rty }));
    if (pts.length) {
      const vals = pts.map((x) => Math.round(x.v * 10000) / 100);
      const lo = Math.min(r.target, ...vals), hi = Math.max(r.target, ...vals);
      s.addChart([
        { type: 'bar', data: [{ name: 'Actual RTY', labels: pts.map((x) => x.label), values: vals }], options: { barDir: 'col', chartColors: [BLUE], barGapWidthPct: 70, showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0.00"%"', dataLabelFontSize: 10, dataLabelFontBold: true, dataLabelColor: NAVY } },
        { type: 'line', data: [{ name: `Target ${r.target.toFixed(2)}%`, labels: pts.map((x) => x.label), values: pts.map(() => r.target) }], options: { chartColors: [RED], lineSize: 2, lineDataSymbol: 'none', showValue: false } },
      ], { x: 0.4, y: 2.1, w: 6.4, h: 3.6, showTitle: true, title: single ? `RTY LINE-WISE · ${M.period.toUpperCase()}` : 'MONTHLY RTY', titleFontFace: FONT, titleFontSize: 12, titleColor: NAVY, showLegend: true, legendPos: 'b', legendFontSize: 9,
        valAxisMinVal: Math.floor(lo - 1), valAxisMaxVal: Math.min(100, Math.ceil(hi + 0.6)), valAxisLabelFormatCode: '0.0"%"', ...chartAxis });
    }
    s.addText(single ? 'LINE-WISE RTY' : 'LINE-WISE MONTHLY RTY', { x: 7.1, y: 2.1, w: 5.8, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, margin: 0, isTextBox: true });
    const rows = [[hc(M.unit === 'week' ? 'Week' : 'Month'), hc('Line'), hc('Production'), hc('RTY')]];
    for (const x of r.byLine) rows.push([tc(x.label), tc(x.name), tc(nf(x.prod), { align: 'right' }), tc(x.rty == null ? '—' : pc2(x.rty), { align: 'right', color: x.rty != null && x.rty * 100 < r.target ? RED : '262626' })]);
    const fs = rows.length > 17 ? 7.5 : 9;
    s.addTable(rows, { x: 7.1, y: 2.45, w: 5.8, colW: [1.5, 1.6, 1.4, 1.3], fontFace: FONT, fontSize: fs, rowH: Math.min(0.26, 3.9 / rows.length), border: { type: 'solid', color: 'D9D9D9', pt: 0.5 }, margin: 0.03 });
    const obs = [];
    if (withR.length) {
      const below = withR.filter((x) => x.rty * 100 < r.target);
      if (single) { const bl = r.byLine.filter((x) => x.rty != null && x.rty * 100 < r.target); obs.push(bl.length ? `${bl.map((x) => `${x.name} (${pc2(x.rty)})`).join(', ')} below the ${r.target.toFixed(2)}% target.` : `Every line above the ${r.target.toFixed(2)}% target.`); }
      else obs.push(below.length ? `${below.length} of ${withR.length} months below the ${r.target.toFixed(2)}% target (${below.map((x) => x.label).join(', ')}).` : `All ${withR.length === 1 ? 'the month' : `${withR.length} months`} remained above the ${r.target.toFixed(2)}% target.`);
      if (r.best && withR.length > 1) obs.push(`Highest RTY: ${r.best.label} (${pc2(r.best.rty)}).`, `Lowest RTY: ${r.worst.label} (${pc2(r.worst.rty)}).`);
    }
    s.addText('KEY OBSERVATIONS', { x: 0.4, y: 5.85, w: 6.4, h: 0.28, fontFace: FONT, fontSize: 11, bold: true, color: NAVY, margin: 0, isTextBox: true });
    s.addText(obs.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < obs.length - 1 } })), { x: 0.4, y: 6.15, w: 6.4, h: 0.8, fontFace: FONT, fontSize: 10, color: '262626', margin: 0, valign: 'top', isTextBox: true });
    footer(s, foot, n);
  }

  // ── 2 · IPQC defect summary
  {
    const s = pres.addSlide(); n += 1;
    const D = M.defects;
    titleOf(s, `IPQC Defect Summary - ${M.period}`);
    subOf(s, `${nf(D.total)} defects logged ${M.from.split('-').reverse().join('-')} – ${M.to.split('-').reverse().join('-')} across ${D.cats.slice(0, 4).map((c) => c.cat).join(', ')}${D.cats.length > 4 ? ' and others' : ''}`);
    const [a, b, ...rest] = D.cats;
    const restQty = rest.reduce((x, c) => x + c.qty, 0);
    tile(s, 0.4, 1.2, 3.0, 1.05, nf(D.total), `Total defects  |  ${M.period}`, true);
    if (a) tile(s, 3.57, 1.2, 3.0, 1.05, nf(a.qty), `${a.cat}  |  ${pc1(a.share)} of total`);
    if (b) tile(s, 6.74, 1.2, 3.0, 1.05, nf(b.qty), `${b.cat}  |  ${pc1(b.share)} of total`);
    if (rest.length) tile(s, 9.91, 1.2, 3.0, 1.05, nf(restQty), `${rest.length > 2 ? `${rest[0].cat} + ${rest.length - 1} more` : rest.map((c) => c.cat).join(' + ')}  |  ${pc1(D.total ? restQty / D.total : 0)} of total`);
    const cats = D.cats.slice(0, 6);
    if (cats.length && single) {
      // one month: the categories side by side, qty on top of each
      s.addChart('bar', [{ name: 'Defects', labels: cats.map((c) => c.cat), values: cats.map((c) => c.qty) }],
        { x: 0.4, y: 2.45, w: 6.6, h: 4.45, barDir: 'col', chartColors: [BLUE], showTitle: true, title: `Defects by category · ${M.period}`, titleFontFace: FONT, titleFontSize: 12, titleColor: NAVY, showLegend: false, showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 11, dataLabelFontBold: true, dataLabelColor: NAVY, barGapWidthPct: 60, ...chartAxis, catAxisLabelFontSize: 10 });
    } else if (cats.length) {
      s.addChart('bar', cats.map((c) => ({ name: c.cat, labels: D.byMonthCat.map((m) => m.short), values: D.byMonthCat.map((m) => m[c.cat] || 0) })),
        { x: 0.4, y: 2.45, w: 6.6, h: 4.45, barDir: 'col', barGrouping: 'stacked', chartColors: CAT_COLORS.slice(0, cats.length), showTitle: true, title: 'Monthly defects by category', titleFontFace: FONT, titleFontSize: 12, titleColor: NAVY, showLegend: true, legendPos: 'b', legendFontSize: 9, showValue: true, dataLabelPosition: 'ctr', dataLabelFontSize: 8, dataLabelColor: 'FFFFFF', barGapWidthPct: 60, ...chartAxis });
    }
    D.insights.slice(0, 4).forEach((t, i) => {
      const y = 2.5 + i * 1.1;
      s.addShape('rect', { x: 7.3, y, w: 0.06, h: 0.9, fill: { color: BLUE }, line: { color: BLUE, width: 0 } });
      s.addText(t.title, { x: 7.5, y, w: 5.4, h: 0.32, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, margin: 0, isTextBox: true });
      s.addText(t.text, { x: 7.5, y: y + 0.34, w: 5.4, h: 0.58, fontFace: FONT, fontSize: 10, color: '262626', margin: 0, valign: 'top', isTextBox: true });
    });
    footer(s, foot, n);
  }

  // ── every chosen category: Pareto, Top 5, CAPA sheet
  for (const S of M.sections) {
    // Pareto
    {
      const s = pres.addSlide(); n += 1;
      titleOf(s, `Pareto Analysis ${S.cat} - Top Defects (${M.period})`);
      subOf(s, `Top ${S.k80.n} of ${S.typeCount} defect types make up ${pc1(S.k80.share)} of ${nf(S.total)} ${S.cat.toLowerCase()} defects`);
      const list = [...S.pareto, ...(S.others ? [S.others] : [])];
      const rows = [[hc('Defect', { align: 'left' }), hc('Qty'), hc('Contribution')]];
      list.forEach((p) => rows.push([tc(p.defect), tc(nf(p.qty), { align: 'right' }), tc(pc1(p.share), { align: 'right' })]));
      rows.push([tc('Grand Total', { bold: true, fill: { color: LIGHT } }), tc(nf(S.total), { bold: true, align: 'right', fill: { color: LIGHT } }), tc('100%', { bold: true, align: 'right', fill: { color: LIGHT } })]);
      s.addTable(rows, { x: 0.4, y: 1.25, w: 4.6, colW: [2.6, 0.9, 1.1], fontFace: FONT, fontSize: 9.5, rowH: Math.min(0.32, 5.6 / rows.length), border: { type: 'solid', color: 'D9D9D9', pt: 0.5 }, margin: 0.04 });
      let cum = 0;
      const labels = list.map((p) => (p.types ? 'Others' : p.defect));
      const cumv = list.map((p) => { cum += p.qty; return Math.round((cum / S.total) * 1000) / 10; });
      s.addChart([
        { type: 'bar', data: [{ name: 'Qty', labels, values: list.map((p) => p.qty) }], options: { barDir: 'col', chartColors: [BLUE], barGapWidthPct: 40, showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 9, dataLabelFontBold: true, dataLabelColor: NAVY } },
        { type: 'line', data: [{ name: 'Cumulative %', labels, values: cumv }], options: { chartColors: [RED], lineSize: 2, lineDataSymbolSize: 5, secondaryValAxis: true, secondaryCatAxis: true, showValue: true, dataLabelPosition: 't', dataLabelFontSize: 8, dataLabelColor: RED, dataLabelFormatCode: '0"%"' } },
      ], { x: 5.3, y: 1.2, w: 7.6, h: 5.75, showTitle: true, title: `Pareto · ${S.cat}`, titleFontFace: FONT, titleFontSize: 12, titleColor: NAVY, showLegend: true, legendPos: 'b', legendFontSize: 9,
        valAxes: [{ showValAxisTitle: false, valAxisLabelFontSize: 9, valGridLine: { color: 'E7E6E6', size: 0.5 } }, { showValAxisTitle: false, valAxisMaxVal: 100, valAxisMinVal: 0, valAxisLabelFormatCode: '0"%"', valAxisLabelFontSize: 9, valGridLine: { style: 'none' } }],
        catAxes: [{ catAxisLabelFontSize: 8, catAxisLabelRotate: -45 }, { catAxisHidden: true }] });
      footer(s, foot, n);
    }
    // Top 5
    {
      const s = pres.addSlide(); n += 1;
      titleOf(s, `Top ${S.top.length} Defects on Assembly (${M.period}) - ${S.cat}`);
      subOf(s, `Top ${S.top.length} = ${nf(S.topQty)} pcs, ${pc1(S.topShare)} of ${S.cat.toLowerCase()} defects (${M.period})`);
      s.addChart('bar', [{ name: 'Qty', labels: S.top.map((t) => t.defect), values: S.top.map((t) => t.qty) }],
        { x: 0.4, y: 1.15, w: 6.1, h: 3.0, barDir: 'col', chartColors: [BLUE], showTitle: true, title: `Quantity (${M.period})`, titleFontFace: FONT, titleFontSize: 11, titleColor: NAVY, showValue: true, dataLabelFontSize: 9, dataLabelPosition: 'outEnd', showLegend: false, barGapWidthPct: 50, ...chartAxis, catAxisLabelFontSize: 8 });
      if (single) {
        // one month: a trend of one point says nothing — the top defects line by line instead
        const lns = [...new Set(S.top.flatMap((t) => Object.keys(t.byLine || {})))].sort((a, b) => Number(a) - Number(b));
        if (lns.length) s.addChart('bar', lns.map((l) => ({ name: `Line-${l}`, labels: S.top.map((t) => t.defect), values: S.top.map((t) => t.byLine?.[l] || 0) })),
          { x: 6.8, y: 1.15, w: 6.1, h: 3.0, barDir: 'col', chartColors: TREND_COLORS, showTitle: true, title: `Line-wise (${M.period})`, titleFontFace: FONT, titleFontSize: 11, titleColor: NAVY, showLegend: true, legendPos: 'b', legendFontSize: 8, showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 8, dataLabelFormatCode: '#,##0;;;', barGapWidthPct: 60, ...chartAxis, catAxisLabelFontSize: 8 });
      } else {
        s.addChart('line', S.top.map((t) => ({ name: t.defect, labels: months.map((m) => m.short), values: months.map((m) => t.byMonth[m.key] || 0) })),
          { x: 6.8, y: 1.15, w: 6.1, h: 3.0, chartColors: TREND_COLORS, lineSize: 2, lineDataSymbolSize: 6, showTitle: true, title: 'Monthly trend', titleFontFace: FONT, titleFontSize: 11, titleColor: NAVY, showLegend: true, legendPos: 'r', legendFontSize: 8, showValue: months.length <= 6, dataLabelPosition: 't', dataLabelFontSize: 7, ...chartAxis });
      }
      const rows = [[hc('S.No'), hc('Defect', { align: 'left' }), hc('Qty'), hc('Cont. %'), hc('Main root cause', { align: 'left' }), hc('Main action taken', { align: 'left' }), hc('Worst line', { align: 'left' })]];
      S.top.forEach((t) => rows.push([tc(t.sr, { align: 'center' }), tc(t.defect, { bold: true }), tc(nf(t.qty), { align: 'right' }), tc(pc1(t.share), { align: 'right' }), tc(`${t.cause.name} (${pc0(t.cause.share)})`), tc(`${t.action.name} (${pc0(t.action.share)})`), tc(`${t.worst.name} (${pc0(t.worst.share)})`)]));
      s.addTable(rows, { x: 0.4, y: 4.4, w: W - 0.8, colW: [0.6, 2.6, 0.9, 0.9, 2.65, 2.65, 2.233], fontFace: FONT, fontSize: 10, rowH: 0.36, border: { type: 'solid', color: 'D9D9D9', pt: 0.5 }, margin: 0.05 });
      footer(s, foot, n);
    }
    // CAPA sheet
    {
      const s = pres.addSlide(); n += 1;
      const mcols = months.slice(-6);   // at most 6 month columns fit
      const head1 = [{ text: `Top ${S.top.length} defects on assembly (${fyOf(M.to.slice(0, 7))})-${S.cat}`, options: { colspan: 7 + mcols.length, bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'center', fontSize: 12 } }];
      const head2 = [hc('S.no'), hc('Defect'), ...mcols.map((m) => hc(m.short)), hc('Cause'), hc('Action'), hc('Improvement'), hc('Resp.'), hc('Status/Date')];
      const mW = 0.55, fixed = 0.45 + 1.25 + 2.0 + 1.0 + 0.9;
      const free = (W - 0.6) - fixed - mcols.length * mW;
      const causeW = free * 0.42, actionW = free * 0.58;
      const colW = [0.45, 1.25, ...mcols.map(() => mW), causeW, actionW, 2.0, 1.0, 0.9];
      const rowH = (H - 0.3 - 0.75 - 0.45) / Math.max(1, S.top.length);
      const cell = (t, o = {}) => tc(t, { fontSize: 7, valign: 'top', ...o });
      const rows = [head1, head2];
      S.top.forEach((t) => rows.push([cell(t.sr, { align: 'center', valign: 'middle', fontSize: 9 }), cell(t.defect.toUpperCase(), { bold: true, valign: 'middle', fontSize: 8.5 }),
        ...mcols.map((m) => cell(t.pctByMonth[m.key] == null ? '—' : pc2(t.pctByMonth[m.key]), { align: 'center', valign: 'middle', fontSize: 8 })),
        cell(t.capa.cause), cell(t.capa.action), cell(''), cell(t.capa.resp, { valign: 'middle', align: 'center' }), cell(t.capa.status, { valign: 'middle', align: 'center', color: /^Closed/.test(t.capa.status) ? GREEN : '262626', bold: /^Closed/.test(t.capa.status) })]));
      const x0 = 0.3, y0 = 0.3;
      s.addTable(rows, { x: x0, y: y0, w: W - 0.6, colW, fontFace: FONT, rowH: [0.4, 0.35, ...S.top.map(() => rowH)], border: { type: 'solid', color: '8C8C8C', pt: 0.5 }, margin: 0.03, autoPage: false });
      // the RCA photos (before / after) in the Improvement cell of each row
      if (photos && fileUrl) {
        const ix = x0 + colW.slice(0, 2 + mcols.length + 2).reduce((a, v) => a + v, 0);
        for (let i = 0; i < S.top.length; i++) {
          const ph = S.top[i].capa.photos || [];
          const y = y0 + 0.75 + i * rowH;
          const cw = 2.0 / Math.max(1, ph.length);
          for (let k = 0; k < ph.length; k++) {
            const url = await fileUrl(ph[k].id).catch(() => null);
            const im = await imgData(url);
            if (!im) continue;
            const bw = cw - 0.1, bh = rowH - (ph[k].tag ? 0.24 : 0.1);
            const r = Math.min(bw / im.w, bh / im.h), w = im.w * r, h = im.h * r;
            s.addImage({ data: im.data, x: ix + k * cw + 0.05 + (bw - w) / 2, y: y + 0.05 + (bh - h) / 2, w, h });
            if (ph[k].tag) s.addText(ph[k].tag === 'after' ? 'After' : 'Before', { x: ix + k * cw, y: y + rowH - 0.2, w: cw, h: 0.18, fontFace: FONT, fontSize: 7, bold: true, color: ph[k].tag === 'after' ? GREEN : RED, align: 'center', margin: 0, isTextBox: true });
          }
        }
      }
      footer(s, foot, n);
    }
  }
  // 15-12-2026: no folder entries in the ZIP (they make the file fail to open from OneDrive / SharePoint)
  const raw = await pres.write({ outputType: 'arraybuffer' });
  try {
    const { default: JSZip } = await import('jszip');
    const z = await JSZip.loadAsync(raw); const out = new JSZip();
    const names = Object.keys(z.files).filter((k) => !z.files[k].dir);
    // [Content_Types].xml first, as PowerPoint writes it
    names.sort((a, b) => (a === '[Content_Types].xml' ? -1 : b === '[Content_Types].xml' ? 1 : 0));
    for (const k of names) out.file(k, await z.files[k].async('uint8array'), { createFolders: false });
    return out.generateAsync({ type: outputType === 'nodebuffer' ? 'nodebuffer' : 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  } catch { return pres.write({ outputType }); }
}

export const capaFileName = (M) => `Top_Defect_Action_${M.period.replace(/[()]/g, '').replace(/[–·\s]+/g, '_').replace(/_+/g, '_')}.pptx`;
