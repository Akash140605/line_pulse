import React from 'react';

/** 07-12-2026: a rate as asked — the target first, then the actual */
export default function RateVal({ target, actual, fmt, below = true, of = null }) {
  return (
    <span className="block" data-testid="rate-val">
      <span className="block font-sans text-fs-13 font-semibold text-slate-500">Target {below ? '≤ ' : ''}<b className="font-mono text-slate-800">{target == null ? '—' : `${Number(target).toFixed(1)}%`}</b></span>
      <span className="font-sans text-fs-11 font-bold uppercase text-slate-500">Actual </span>{fmt(actual)}
      {of && <span className="block font-sans text-fs-12 font-semibold text-slate-500" data-testid="rate-of">{of}</span>}
    </span>
  );
}
