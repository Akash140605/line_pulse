import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Smartphone, Mail, IdCard, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import { getAuth, setAuth } from '../auth';
import { detailsProblem, detailsMissing } from '../utils/loginId';

/**
 * My details (02-01-2027, plant: "sab apne login se apne aap apni mail, punch code, mobile number add kar payen"): every login writes its own
 * mobile number, e-mail and punch code — each of them also logs it in, with the same password. Position, lines and pages stay with the admin.
 */
const FIELDS = [['phone', 'Mobile number', Smartphone, { inputMode: 'tel', maxLength: 16, placeholder: '10 digits', autoComplete: 'tel' }], ['email', 'E-mail', Mail, { type: 'text', inputMode: 'email', maxLength: 80, placeholder: 'name@dixoninfo.com', autoComplete: 'email' }], ['punch', 'Punch code', IdCard, { maxLength: 15, placeholder: 'as on your card', autoComplete: 'off' }]];

export default function MyDetails({ me, onClose }) {
  const [f, setF] = useState(null); const [was, setWas] = useState(null); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false); const [master, setMaster] = useState(false);
  useEffect(() => { api.me().then((j) => { setMaster(!!j.master); const v = { phone: j.phone || '', email: j.email || '', punch: j.punch || '' }; setF(v); setWas(v); }).catch((x) => setMsg({ ok: false, text: `Could not read your details: ${x.message}` })); }, []);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const t = f && { phone: f.phone.trim(), email: f.email.trim(), punch: f.punch.trim() }; const diff = t && was ? Object.fromEntries(Object.entries(t).filter(([k, v]) => v !== was[k])) : {}; const dirty = Object.keys(diff).length > 0;
  const save = async (e) => {
    e.preventDefault(); const p = detailsProblem(diff); if (p) { setMsg({ ok: false, text: p }); return; }
    setBusy(true); setMsg(null);
    try { const j = await api.myDetails(diff); const v = { phone: j.phone || '', email: j.email || '', punch: j.punch || '' }; setF(v); setWas(v); const cur = getAuth(); if (cur) setAuth({ ...cur, miss: detailsMissing(v) }); setMsg({ ok: true, text: 'Saved. You can log in with any of these and your password.' }); }
    catch (x) { setMsg({ ok: false, text: x.message }); }
    setBusy(false);
  };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" style={{ zIndex: 200 }} onClick={onClose} data-back-box>
      <form role="dialog" aria-modal="true" aria-label="My details" noValidate onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:max-w-md sm:rounded-2xl" data-testid="my-details">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3"><div><div className="text-fs-18 font-bold text-dixon-ink">My details</div><div className="text-fs-13 text-slate-500">{me.display || me.user} · user ID {me.user}</div></div><button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-slate-200"><X size={20} /></button></div>
        <div className="grid gap-3 p-4">
          {master ? <div className="text-fs-14 text-slate-700">This login is open with the master password. Change its details in Setup → Users &amp; logins.</div> : !f ? !msg && <div className="text-fs-14 text-slate-500">Reading …</div> : <>
            {FIELDS.map(([k, l, Icon, more]) => <label key={k} className="grid gap-1 text-fs-13 font-bold text-slate-700"><span className="inline-flex items-center gap-1.5"><Icon size={14} aria-hidden />{l}{was[k] ? <CheckCircle2 size={13} style={{ color: '#16A34A' }} aria-label="saved" /> : <span className="text-fs-11 font-bold" style={{ color: '#B45309' }}>not added</span>}</span><input value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setMsg(null); }} className="h-11 w-full rounded-lg border border-slate-300 px-3 text-fs-16 font-semibold" aria-label={l} data-testid={`my-${k}`} {...more} /></label>)}
            <p className="text-fs-12 text-slate-500">Each one belongs to one login only. Your user ID and password stay as they are.</p></>}
          {msg && <div role="status" className="rounded-lg px-3 py-2 text-fs-13 font-bold" style={msg.ok ? { background: '#DCFCE7', color: '#166534' } : { background: '#FEE2E2', color: '#991B1B' }} data-testid="my-msg">{msg.text}</div>}
          {f && !master && <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-fs-14 font-bold text-slate-700">Close</button><button type="submit" disabled={busy || !dirty} className="h-11 rounded-lg px-5 text-fs-14 font-bold text-white disabled:opacity-50" style={{ background: '#1F3864' }} data-testid="my-save">{busy ? 'Saving …' : 'Save'}</button></div>}
        </div>
      </form>
    </div>, document.body);
}
