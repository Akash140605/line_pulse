/**
 * 18-12-2026 (plant: "jahan jahan Line 1 ya aisa hai, uska background Dixon blue oval shape mein karo, white text"):
 * every label whose whole text is "Line 1", "Line 2" … gets the Dixon navy pill with white text — on every page, without
 * touching each page. Only a class is added (no node is moved, so React keeps its own DOM). Not touched: buttons
 * (the line filters), menus, inputs, chart text (svg), table cells as a whole and the sidebar.
 */
const RE = /^Line\s\d{1,2}$/;
// 18-12-2026 (plant: "Line-1(C8) se C8 hatao, har jagah oval"): other spellings of a line label, shown as "Line N"
const RE2 = /^Line\s*[-\s]?\s*(\d{1,2})\s*(?:\(\s*C\d+\s*\)|C\d+)?$/i;
const SKIP_IN = 'select, option, svg, nav, aside, [role="tab"], [role="option"], [role="menu"], [role="listbox"], .lp-nopill, [contenteditable="true"], .recharts-wrapper';
const OWN_SKIP = new Set(['TD', 'TH', 'BUTTON', 'OPTION', 'SELECT', 'LABEL', 'A', 'TEXTAREA', 'INPUT']);
const CELL = new Set(['TD', 'TH']);

function clean(el) { el.classList.remove('lp-linepill', 'lp-linepill2'); el.removeAttribute('data-lppill'); }

function mark(root) {
  // a label that no longer says "Line N" loses its pill (React reuses elements)
  for (const el of root.querySelectorAll('.lp-linepill')) if (!RE.test((el.textContent || '').trim())) clean(el);
  for (const el of root.querySelectorAll('.lp-linepill2')) { const m = RE2.exec((el.textContent || '').trim()); if (!m || el.children.length) clean(el); else el.setAttribute('data-lppill', `Line ${Number(m[1])}`); }
  // 18-12-2026: by element, not by text node — JSX "Line {l}" is two text nodes ("Line " and "1")
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: (e) => (e.childElementCount === 0 && (e.textContent || '').length < 24 && RE2.test((e.textContent || '').trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  for (let el = walk.nextNode(); el; el = walk.nextNode()) {
    if (!el || el.classList.contains('lp-linepill') || el.classList.contains('lp-linepill2')) continue;
    const txt = (el.textContent || '').trim();
    const m = RE2.exec(txt); if (!m) continue;   // the element holds only the label
    if (el.closest(SKIP_IN)) continue;   // menus, inputs, chart text, sidebar, tabs, the Excel view
    // inside a button only when the button holds more than this label (a line card) — never a line filter button
    const btn = el.closest('button');
    if (btn && RE2.test((btn.textContent || '').trim())) continue;
    if (OWN_SKIP.has(el.tagName) && !CELL.has(el.tagName)) continue;
    if (RE.test(txt) && !CELL.has(el.tagName)) { el.classList.add('lp-linepill'); continue; }
    // a table cell or another spelling ("Line-1(C8)"): only an element with text alone — its text hidden, the pill drawn
    // over it (no node is moved or changed, so React keeps its own DOM and the copy / Excel stay as they are)
    if (el.children.length) continue;
    el.style.setProperty('--lp-pill-fs', getComputedStyle(el).fontSize);
    el.setAttribute('data-lppill', `Line ${Number(m[1])}`);
    el.classList.add('lp-linepill2');
  }
}

export function startLinePills() {
  if (typeof document === 'undefined' || document.getElementById('lp-linepill-css')) return;
  const st = document.createElement('style');
  st.id = 'lp-linepill-css';
  st.textContent = `html body:not(#lp-n1):not(#lp-n2) .lp-linepill.lp-linepill.lp-linepill{display:inline-block!important;background:rgb(11 37 69)!important;color:#fff!important;border-radius:9999px!important;
    padding:1px 10px!important;border:0!important;line-height:1.4!important;font-weight:700!important;white-space:nowrap!important;width:auto!important;box-shadow:none!important;
    justify-self:start!important;align-self:center!important;flex:none!important;text-transform:none!important;
    min-width:4.4em!important;text-align:center!important;font-variant-numeric:tabular-nums!important;box-sizing:border-box!important}
  html body:not(#lp-n1):not(#lp-n2) .lp-linepill.lp-linepill.lp-linepill *{color:#fff!important}
  html body:not(#lp-n1):not(#lp-n2) .lp-linepill2.lp-linepill2{font-size:0!important;letter-spacing:0!important}
  html body:not(#lp-n1):not(#lp-n2) .lp-linepill2.lp-linepill2::before{content:attr(data-lppill);display:inline-block;font-size:var(--lp-pill-fs,13px);background:rgb(11 37 69);color:#fff;
    border-radius:9999px;padding:1px 10px;line-height:1.4;font-weight:700;white-space:nowrap;letter-spacing:normal;text-transform:none;vertical-align:middle;
    min-width:4.4em;text-align:center;font-variant-numeric:tabular-nums;box-sizing:border-box}`;
  document.head.appendChild(st);
  let queued = false;
  const run = () => { queued = false; try { mark(document.body); } catch { /* never break the page */ } };
  const ob = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } });
  ob.observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
}
