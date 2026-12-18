/**
 * 18-12-2026 (plant: "jahan jahan Line 1 ya aisa hai, uska background Dixon blue oval shape mein karo, white text"):
 * every label whose whole text is "Line 1", "Line 2" … gets the Dixon navy pill with white text — on every page, without
 * touching each page. Only a class is added (no node is moved, so React keeps its own DOM). Not touched: buttons
 * (the line filters), menus, inputs, chart text (svg), table cells as a whole and the sidebar.
 */
const RE = /^Line\s\d{1,2}$/;
const SKIP_IN = 'select, option, svg, nav, aside, [role="tab"], [role="option"], [role="menu"], [role="listbox"], .lp-nopill';
const OWN_SKIP = new Set(['TD', 'TH', 'BUTTON', 'OPTION', 'SELECT', 'LABEL', 'A', 'TEXTAREA', 'INPUT']);

function mark(root) {
  // a label that no longer says "Line N" loses its pill (React reuses elements)
  for (const el of root.querySelectorAll('.lp-linepill')) if (!RE.test((el.textContent || '').trim())) el.classList.remove('lp-linepill');
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (RE.test((n.nodeValue || '').trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || el.classList.contains('lp-linepill') || OWN_SKIP.has(el.tagName)) continue;
    if (!RE.test((el.textContent || '').trim())) continue;   // the element holds only "Line N"
    if (el.closest(SKIP_IN)) continue;   // menus, inputs, chart text, sidebar, tabs
    // inside a button only when the button holds more than this label (a line card) — never a line filter button
    const btn = el.closest('button');
    if (btn && RE.test((btn.textContent || '').trim())) continue;
    el.classList.add('lp-linepill');
  }
}

export function startLinePills() {
  if (typeof document === 'undefined' || document.getElementById('lp-linepill-css')) return;
  const st = document.createElement('style');
  st.id = 'lp-linepill-css';
  st.textContent = `html body:not(#lp-n1):not(#lp-n2) .lp-linepill.lp-linepill.lp-linepill{display:inline-block!important;background:rgb(11 37 69)!important;color:#fff!important;border-radius:9999px!important;
    padding:1px 10px!important;border:0!important;line-height:1.4!important;font-weight:700!important;white-space:nowrap!important;width:auto!important;box-shadow:none!important;
    justify-self:start!important;align-self:center!important;flex:none!important;text-transform:none!important}
  html body:not(#lp-n1):not(#lp-n2) .lp-linepill.lp-linepill.lp-linepill *{color:#fff!important}`;
  document.head.appendChild(st);
  let queued = false;
  const run = () => { queued = false; try { mark(document.body); } catch { /* never break the page */ } };
  const ob = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } });
  ob.observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
}
