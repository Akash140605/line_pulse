import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/**
 * 28-12-2026 (plant: "isme Other karke aur bhi likh payen"): a drop-down whose last choice "Other — type it" turns into a text box.
 * groups = [[label, [[value, text]]]]; a value that is not in the lists shows as typed.
 */
const OTHER = '\u0000other';
export default function PickOther({ value, onChange: put, groups, placeholder, label, testid, width = 190, max = 120, none = null }) {
  const known = groups.some(([, l]) => l.some(([v]) => String(v) === String(value)));
  const [typing, setTyping] = useState(false);
  const own = useRef(false); const onChange = (v, k) => { own.current = true; put(v, k); };
  useEffect(() => { if (!value && !own.current) setTyping(false); own.current = false; }, [value]);   // emptied by the form (saved): the list again
  const cls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13'; const style = { width, maxWidth: '100%' };
  if (typing || (value && !known)) return (
    <span className="relative inline-block" style={style}>
      <input autoFocus={typing} value={value} maxLength={max} onChange={(e) => { setTyping(true); onChange(e.target.value, false); }} placeholder={`Type ${placeholder.toLowerCase()}`} className={`${cls} w-full pr-7`} aria-label={label} data-testid={testid} />
      <button type="button" onClick={() => { setTyping(false); onChange('', false); }} aria-label={`${label}: back to the list`} title="Back to the list" className="absolute right-1.5 top-2.5 text-slate-400 hover:text-slate-700"><X size={14} /></button>
    </span>);
  return (
    <select value={value || ''} onChange={(e) => { if (e.target.value === OTHER) { setTyping(true); onChange('', false); } else onChange(e.target.value, true); }} className={cls} style={style} aria-label={label} data-testid={testid}>
      <option value="">{none || `${placeholder} …`}</option>
      <option value={OTHER}>✎ Other — type it</option>
      {groups.filter(([, l]) => l.length).map(([g, l]) => (g ? <optgroup key={g} label={g}>{l.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</optgroup> : l.map(([v, t]) => <option key={v} value={v}>{t}</option>)))}
    </select>);
}
/** the machines as groups: the line picked first, then the other lines */
export function machineGroups(machines, line) {
  const by = new Map(); for (const m of machines || []) { const k = m.line ? String(m.line) : /^Plant /.test(m.type || '') ? m.type : ''; by.set(k, [...(by.get(k) || []), [m.code, m.name && m.name !== m.code ? `${m.name} (${m.code})` : m.code]]); }
  return [...by.entries()].sort((a, b) => (b[0] === String(line)) - (a[0] === String(line)) || a[0].localeCompare(b[0])).map(([l, x]) => [l ? (/^Plant /.test(l) ? l : `Line ${l}`) : 'Every line', x]);
}
