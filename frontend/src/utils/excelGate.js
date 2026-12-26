/**
 * 11-12-2026 (plant: "excel ke option hata do, admin ko right do lagane hatane ke"): the Excel export buttons of every page
 * are hidden unless the admin switches them on (Setup → Access & entry → "Excel buttons on the pages"). One watcher for the
 * whole app: a button that EXPORTS to Excel (its text "Excel" / "Export Excel" / "Excel (…)", or a title / label
 * "Download Excel…", "Export to Excel…") is hidden; buttons that READ Excel ("Excel file", "Paste from Excel") stay.
 * 26-12-2026: two buttons that READ an Excel were hidden as exports — Department people → Upload sheet "Choose Excel" and
 * CCM "Parts Excel" (the plant keeps the switch off, so the file could not be chosen at all). A button with "choose" in its
 * text, or with the upload / file-up / paste icon, reads a file and stays.
 */
import { savedUi } from '../hooks/useUiSettings';

const TEXT = /excel/i;   // a short button label with "Excel" (Excel, Export Excel, Download Excel, CT summary Excel, Excel of this view …)
const READS = /paste|file|import|upload|revision|read|choose|browse/i;
const READ_ICON = 'svg.lucide-upload, svg.lucide-file-up, svg.lucide-clipboard-paste';   // the icon of a button that reads a file
const TIP = /^(download excel|export to excel|excel:|export excel)/i;

export function isExportButton(el) {
  if (!el || el.tagName !== 'BUTTON') return false;
  if (el.dataset?.lpXl === 'keep') return false;   // 14-12-2026: exports that always show: the MES roadmap tracker, Reports (its access is per report, like its CSV)
  const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (READS.test(t)) return false;
  if (typeof el.querySelector === 'function' && el.querySelector(READ_ICON)) return false;
  if (t && t.length <= 40 && TEXT.test(t)) return true;
  if (t.length > 40) return false;   // a report card / long text that only mentions Excel
  const tip = `${el.getAttribute('title') || ''}`.trim() || `${el.getAttribute('aria-label') || ''}`.trim();
  return TIP.test(tip) && !/paste|file|import|upload/i.test(tip);
}

const on = () => { try { return savedUi()?.live?.excel === true; } catch { return false; } };

function sweep(root = document) {
  const show = on();
  root.querySelectorAll('button').forEach((b) => {
    if (!isExportButton(b)) return;
    if (show) { if (b.dataset.lpXlHid) { b.style.display = b.dataset.lpXlHid === '-' ? '' : b.dataset.lpXlHid; delete b.dataset.lpXlHid; } }
    else if (!b.dataset.lpXlHid) { b.dataset.lpXlHid = b.style.display || '-'; b.style.display = 'none'; }
  });
}

let started = false;
export function startExcelGate() {
  if (started || typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  started = true;
  let t = null;
  const later = () => { if (t) return; t = setTimeout(() => { t = null; sweep(); }, 60); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('ems:ui-settings', () => setTimeout(sweep, 300));
  window.addEventListener('storage', later);
  setInterval(sweep, 5000);   // the switch changed on the server (read every few minutes by the app)
  sweep();
}
