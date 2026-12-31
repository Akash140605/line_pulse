import React, { forwardRef, useRef } from 'react';
import { dmy } from '../utils/fmt';
/**
 * 31-12-2026 (plant: "date ka ek hi format, DD-MM-YYYY, har jagah"): the browser's own date box follows the language of the PC
 * (12/31/2026 on one, 31/12/2026 on another). Same box, same props as <input type="date">, but it always reads 31-12-2026.
 * The text is the data-dmy of the box; the browser's own digits are hidden, a click opens the calendar, typing digits still works.
 */
const CSS = `input.lp-date{position:relative}
input.lp-date::-webkit-datetime-edit,input.lp-date::-webkit-date-and-time-value{opacity:0;min-width:5.6em;text-align:left}
input.lp-date::before{content:attr(data-dmy);position:absolute;left:var(--lp-date-x,8px);top:0;bottom:0;display:flex;align-items:center;white-space:nowrap;pointer-events:none;color:inherit;font-variant-numeric:tabular-nums}
input.lp-date.lp-date-0::before{opacity:.55}`;
if (typeof document !== 'undefined' && !document.getElementById('lp-date-css')) { const s = document.createElement('style'); s.id = 'lp-date-css'; s.textContent = CSS; document.head.appendChild(s); }
const DateField = forwardRef(function DateField({ value, className = '', onClick, ...p }, out) {
  const own = useRef(null); const set = (el) => { own.current = el; if (typeof out === 'function') out(el); else if (out) out.current = el; };
  const open = (e) => { onClick?.(e); const el = own.current; if (el && !el.disabled && !el.readOnly) try { el.showPicker?.(); } catch { /* the browser opens it itself */ } };
  return <input ref={set} type="date" value={value ?? ''} {...p} data-dmy={dmy(value) || 'dd-mm-yyyy'} onClick={open} className={`${className} lp-date${value ? '' : ' lp-date-0'}`} />;
});
export default DateField;
