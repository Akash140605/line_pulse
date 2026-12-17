import React from 'react';
import { shiftDate } from '../api';
import { serverToday } from '../utils/serverTime';
import { PeriodBar } from './PeriodBar';
const dmyOf = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');

function presetRanges(latestDate) {
  if (!latestDate) return [];
  // 11-12-2026: local dates; toISOString() is UTC and gave the day before in India (This month began on the last day of the month before)
  const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const d = new Date(`${latestDate}T00:00:00`);
  const firstOfMonth = ymd(new Date(d.getFullYear(), d.getMonth(), 1));
  const lastMonthEnd = new Date(d.getFullYear(), d.getMonth(), 0);
  const lastMonthStart = new Date(lastMonthEnd.getFullYear(), lastMonthEnd.getMonth(), 1);

  // 15-12-2026 (plant: "today ka option bhi nahi hai"): Today first; Latest (the last day with scans) only when it is not today
  const today = serverToday();
  return [
    { label: 'Today', short: 'Today', start: today, end: today },
    ...(latestDate !== today ? [{ label: 'Latest day', short: 'Latest', start: latestDate, end: latestDate }] : []),
    { label: 'Last 7 days', short: '7 days', tiny: '7d', start: shiftDate(latestDate, -6), end: latestDate },
    { label: 'Last 10 days', short: '10 days', tiny: '10d', start: shiftDate(latestDate, -9), end: latestDate },
    { label: 'Last 30 days', short: '30 days', tiny: '30d', start: shiftDate(latestDate, -29), end: latestDate },
    { label: 'This month', short: 'This month', tiny: 'Month', start: firstOfMonth, end: latestDate },
    {
      label: 'Last month',
      short: 'Last month', tiny: 'Last mo.',
      start: ymd(lastMonthStart),
      end: ymd(lastMonthEnd),
    },
  ];
}

function Select({ value, onChange, options, placeholder, compact = false }) {
  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      style={compact ? { width: 136, flex: '0 0 136px' } : undefined}
      className="h-8 w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-2.5 text-fs-13 font-bold text-slate-900 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:max-w-[190px]"
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export default function FilterBar({ hideMinQty = false, compact = false,   // 11-12-2026: compact = one row (Hourly Analysis)
 
  companies,
  models,
  companyId,
  mmId,
  onCompanyChange,
  onModelChange,
  range,
  onRangeChange,
  minQty,
  onMinQtyChange,
  latestDate,
  bare = false,
  inline = false,   // inside the page's top row (no padding of its own)
}) {

  return (
    <div className={inline ? 'contents' : `${bare ? '' : 'rounded-xl border border-slate-200 bg-white shadow-sm'} px-2.5 py-1.5 flex flex-wrap items-center gap-1.5`}>

      {/* 17-12-2026 (plant: "yeh filter ek jaisa sab mein dikhe"): the same period bar as the dashboards —
          Yesterday · Day · Week · Month · Range, ‹ › and the month / year pickers */}
      <PeriodBar header today={serverToday()} range={range} setRange={onRangeChange} text={range.start === range.end ? dmyOf(range.start) : `${dmyOf(range.start)} – ${dmyOf(range.end)}`} />
      {/* 17-12-2026 (plant: "jo jis sequence mein hai usko standard kar do"): Lines · Period first, then company and model */}
      <Select
        value={companyId}
        onChange={onCompanyChange}
        placeholder="All companies"
        compact={compact}
        options={companies.map((c) => ({ value: c.CompanyId, label: c.CompanyTitle }))}
      />
      <Select
        value={mmId}
        onChange={onModelChange}
        placeholder="All models"
        compact={compact}
        options={models.map((m) => ({ value: m.mmId, label: `${m.model}${m.modelCode ? ` (${m.modelCode})` : ''}` }))}
      />


      {!hideMinQty && (<>
      <div className="hidden h-6 w-px bg-slate-200 sm:block" />

      <label
        className="ml-auto flex items-center gap-1.5 text-fs-12 font-bold text-slate-600"
        title="Models with fewer than this many qty across the selected range (rework, line setup, one-off scans) are excluded from cycle-time averages so they cannot skew the numbers."
      >
        <span>Min qty</span>
        <input
          type="number"
          min={1}
          value={minQty}
          onChange={(e) => onMinQtyChange(Math.max(1, Number(e.target.value) || 1))}
          className="h-8 w-14 rounded-lg border border-slate-300 bg-white px-2 text-fs-13 font-bold font-mono text-slate-900 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      </label>
      </>)}
    </div>
  );
}
