import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
/**
 * 26-12-2026 (plant: "popup upar chipak ja raha hai"): a popup in the middle of the SCREEN. It is drawn on the page body — inside a
 * page (the pages open with an animation) "fixed" was measured from the page, so the popup stood at its top, out of sight.
 */
export default function Popup({ children, onClose, label, width = 520 }) {
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose?.(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 grid place-items-center overflow-y-auto p-4" style={{ background: 'rgba(15,23,42,.5)', zIndex: 1000, gridTemplateColumns: 'minmax(0, 1fr)' }} onClick={onClose} role="dialog" aria-modal="true" aria-label={label} data-testid="popup">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>, document.body);
}
/** a yes / no popup: { title, text, ok, tone, onOk } */
export function ConfirmPopup({ ask, onClose }) {
  if (!ask) return null;
  return (
    <Popup onClose={onClose} label={ask.title} width={440}>
      <b className="block text-fs-16" style={{ color: ask.tone === 'red' ? '#991B1B' : '#1F3864' }}>{ask.title}</b>
      <div className="mt-1.5 text-fs-14 text-slate-700">{ask.text}</div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" autoFocus onClick={onClose} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-fs-14 font-bold text-slate-700" data-testid="cf-no">No</button>
        <button type="button" onClick={() => { onClose(); ask.onOk(); }} className="inline-flex h-10 items-center rounded-md px-4 text-fs-14 font-bold text-white" style={{ background: ask.tone === 'red' ? '#B91C1C' : '#1F3864' }} data-testid="cf-yes">{ask.ok || 'Yes'}</button>
      </div>
    </Popup>);
}
