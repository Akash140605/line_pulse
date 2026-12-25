import React, { useEffect, useRef } from 'react';

/**
 * 26-12-2026 (plant: "overlapping text … on every resolution"): a chart whose bars need `need` px to keep their numbers
 * apart. On a wide screen it is as wide as its card (as before); on a narrow one it keeps the `need` px and scrolls
 * sideways — it opens at the right end, where the newest days are — instead of printing the numbers over each other.
 */
export default function ChartScroll({ need = 0, height, end = true, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el && end && el.scrollWidth > el.clientWidth + 4) el.scrollLeft = el.scrollWidth;
  }, [need, end]);
  return (
    <div ref={ref} className="overflow-x-auto" style={{ height }} data-noswipe data-testid="chart-scroll">
      <div style={{ height: '100%', minWidth: need || undefined }}>{children}</div>
    </div>
  );
}
