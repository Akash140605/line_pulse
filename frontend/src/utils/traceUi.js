/**
 * traceUi.js (08-12-2026) — small helpers of the traceability pages: label printing (QR + text, 50 × 30 mm), the OK /
 * refused sounds of the station PC, station / unit wording.
 */
import { qrSvg } from './qr';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const LABEL_NAME = { CP_QR: 'Control panel QR', CT_QR: 'Control table QR', BASE_QR: 'Base QR', TUB_QR: 'Tub QR', OK: 'OK sticker', BEE: 'BEE label', SILVER: 'Silver sticker', MRP: 'MRP label' };

/** HTML of the labels (one per page) — also used by the preview on the screen */
export function labelHtml(labels) {
  const one = (l) => `<div class="lbl"><div class="q">${qrSvg(l.code, 96)}</div><div class="t"><b>${esc(LABEL_NAME[l.type] || l.type)}</b><div class="c">${esc(l.code)}</div>${(l.lines || []).filter(Boolean).map((x) => `<div>${esc(x)}</div>`).join('')}</div></div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Label</title><style>
@page{size:50mm 30mm;margin:0}html,body{margin:0;padding:0;font-family:Arial,sans-serif}
.lbl{width:50mm;height:30mm;box-sizing:border-box;padding:1.5mm;display:flex;gap:1.5mm;align-items:center;page-break-after:always;overflow:hidden}
.lbl:last-child{page-break-after:auto}.q svg{width:25mm;height:25mm;display:block}.t{font-size:6.5pt;line-height:1.2;min-width:0}
.t b{font-size:6pt;text-transform:uppercase;letter-spacing:.02em}.t .c{font-size:8pt;font-weight:700;word-break:break-all;margin:.5mm 0}
</style></head><body>${labels.map(one).join('')}</body></html>`;
}

/** prints the labels through a hidden frame (the station PC's default printer; Chrome --kiosk-printing prints without the dialog) */
export function printLabels(labels) {
  const list = (Array.isArray(labels) ? labels : [labels]).filter((l) => l && l.code);
  if (!list.length) return false;
  try {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(f);
    const d = f.contentWindow.document;
    d.open(); d.write(labelHtml(list)); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* no printer */ } setTimeout(() => f.remove(), 60_000); }, 150);
    return true;
  } catch { return false; }
}

let ctx = null;
/** short beep (ok) or the buzzer (refused / NG) of the station */
export function beep(kind = 'ok') {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const tones = kind === 'ok' ? [[880, 0.09]] : [[220, 0.25], [0, 0.08], [220, 0.25], [0, 0.08], [220, 0.35]];
    let t = ctx.currentTime;
    for (const [f, d] of tones) {
      if (f) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = kind === 'ok' ? 'sine' : 'square'; o.frequency.value = f; g.gain.value = 0.18; o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + d); }
      t += d;
    }
  } catch { /* no sound on this PC */ }
}

export const MES_LABEL = { NONE: 'No MES device', QR_GEN: 'QR generate', SCAN: 'Part scan', MARRY: 'Marriage', TEST: 'Test OK / NG', AUTO: 'Auto transfer', REWORK: 'Rework', LABEL: 'BEE + silver label', PACK: 'Final QR & MRP' };
export const TEST_LABEL = { CONT: 'Continuity', QC: 'Quality check', HVIR1: 'HVIR 1', LQC: 'LQC (leak)', HVIR2: 'HVIR 2', FT: 'Functional test', VIS: 'Visual check', FI_F: 'Final inspection front', FI_R: 'Final inspection rear' };
export const PART_LABEL = { SPIN_TIMER: 'Spin timer', WASH_TIMER: 'Wash timer', SPIN_MOTOR: 'Spin motor', WASH_MOTOR: 'Wash motor', CAPACITOR: 'Capacitor', GEAR_BOX: 'Gear box', MODEL: 'Model + timers check' };
export const ZONE_LABEL = { CP: 'CP sub-assembly', CT: 'CT sub-assembly', BASE: 'Base sub-assembly', TUB: 'Tub sub-assembly', MAIN: 'Main line', RW: 'Rework line' };
export const STATUS_TONE = { WIP: 'bg-sky-100 text-sky-800', OK: 'bg-emerald-100 text-emerald-800', MARRIED: 'bg-violet-100 text-violet-800', REWORK: 'bg-amber-100 text-amber-800', NG: 'bg-red-100 text-red-800', SCRAP: 'bg-slate-200 text-slate-700', FG: 'bg-emerald-600 text-white', PENDING: 'bg-slate-100 text-slate-600' };

/** what the operator scans next at a station, given the codes already scanned */
export function scanPrompt(st, codes) {
  const n = codes.length;
  switch (st?.mes) {
    case 'QR_GEN': return st.gen === 'BASE' ? 'Scan the capacitor QR, then Generate' : 'Choose the model and press Generate';
    case 'SCAN': return st.part === 'MODEL' ? `Scan the ${st.zone} QR` : n === 0 ? `Scan the ${st.zone} QR` : `Scan the ${PART_LABEL[st.part] || st.part} QR`;
    case 'MARRY': return st.part === 'TUB+BASE' ? (n === 0 ? 'Scan the Tub or Base QR' : 'Scan the other one (Base / Tub)') : st.part === 'CT' ? (n === 0 ? 'Scan the Tub QR of the machine' : 'Scan the Control Table QR') : (n === 0 ? 'Scan the Control Table QR' : 'Scan the Control Panel QR');
    case 'TEST': return n === 0 ? (['CP', 'CT', 'BASE'].includes(st.zone) ? `Scan the ${st.zone} QR` : 'Scan the CP QR') : 'Press OK or NG';
    case 'AUTO': case 'REWORK': case 'LABEL': return 'Scan the CP QR';
    case 'PACK': return n === 0 ? 'Scan the BEE label' : 'Scan the serial number';
    default: return 'No scan at this station';
  }
}

/** how many codes the action needs before it goes to the server (0 = a button sends it) */
export function codesNeeded(st) {
  switch (st?.mes) {
    case 'SCAN': return st.part === 'MODEL' ? 1 : 2;
    case 'MARRY': case 'PACK': return 2;
    case 'AUTO': case 'LABEL': return 1;
    default: return 0;
  }
}
