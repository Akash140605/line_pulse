import { useEffect, useRef, useState } from 'react';

/** 19-12-2026: the pixel width of a box (a chart drawn at its real width keeps its text at the real font size) */
export default function useBoxWidth(fallback = 800) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const set = () => { const x = Math.floor(el.getBoundingClientRect().width); if (x > 0) setW(x); };
    set();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', set); return () => window.removeEventListener('resize', set); }
    const ro = new ResizeObserver(set); ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, w];
}
