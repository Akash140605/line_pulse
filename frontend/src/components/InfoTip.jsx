import { useEffect, useRef, useState } from 'react';

// 11-12-2026: small "i" bubble — opens ONLY on click (not on hover), closes on
// a second click, a click anywhere else, or Esc. Hover over the page never opens it.
export default function InfoTip({ text, place = 'below', width = 240 }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('touchstart', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', off);
      document.removeEventListener('touchstart', off);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const pos = place === 'above'
    ? { bottom: '100%', left: '50%', transform: 'translateX(-50%)', marginBottom: 8 }
    : { top: '100%', right: 0, marginTop: 6 };
  return (
    <span ref={ref} className="relative inline-flex align-middle ml-1">
      <button
        type="button"
        aria-label="How this is worked out"
        aria-expanded={open}
        title={open ? 'Close' : 'Click for info'}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="w-3.5 h-3.5 rounded-full border border-slate-400 text-slate-700 text-fs-12 leading-none flex items-center justify-center cursor-pointer select-none hover:border-sky-600 hover:text-sky-700 transition-colors"
        style={{ padding: 0, background: open ? '#e0f2fe' : 'transparent' }}
      >
        i
      </button>
      {open && (
        <span
          role="tooltip"
          style={{ ...pos, position: 'absolute', zIndex: 50, width }}
          className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-fs-13 leading-relaxed text-slate-600 shadow-lg shadow-slate-300/60"
        >
          {text}
        </span>
      )}
    </span>
  );
}
