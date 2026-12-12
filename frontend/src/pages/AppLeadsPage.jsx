import React, { useEffect, useMemo, useState } from 'react';
import { Smartphone, Search, Trash2, RefreshCw, Printer } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { qrSvg } from '../utils/qr';
import { InstallAppButton } from '../components/InstallAppDialog';
import DesktopAppButtons from '../components/DesktopAppButtons';

/*
 * App downloads (12-12-2026, plant: "admin se download apk ka bhi button do … download krte time name email number le le").
 * Everyone who filled the Install app form (name, e-mail, mobile, phone, when), newest first; the secure install link of
 * this server with a QR code to scan; delete a row. Admin only.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const fmt = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}` : String(s || '—'); };
const devOf = (ua = '') => {
  const a = /Android [\d.]+; ([^;)]+)/.exec(ua); if (a) return `Android · ${a[1].replace(/ Build.*/, '')}`;
  if (/iPhone/.test(ua)) return 'iPhone'; if (/iPad/.test(ua)) return 'iPad'; if (/Windows/.test(ua)) return 'Windows PC'; if (/Mac OS/.test(ua)) return 'Mac';
  return ua ? ua.slice(0, 30) : '—';
};

export default function AppLeadsPage() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [link, setLink] = useState(null);
  const load = () => { setErr(''); api.appLeads().then((j) => setItems(j.items || [])).catch((e) => { setErr(e.message); setItems([]); }); };
  useEffect(() => {
    load();
    api.tunnel().then((j) => { const u = j?.tunnel?.url; setLink(u ? `${u.replace(/\/$/, '')}/ems-dashboard/frontend/dist/` : null); }).catch(() => setLink(null));
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (items || []).filter((r) => !t || `${r.name} ${r.email} ${r.mobile} ${r.device}`.toLowerCase().includes(t));
  }, [items, q]);
  const today = serverToday();
  const nToday = (items || []).filter((r) => String(r.last || r.at).startsWith(today)).length;
  const del = async (r) => {
    if (!window.confirm(`Delete ${r.name} (${r.mobile}) from the list?`)) return;
    try { await api.appLeadDelete(r.id); load(); } catch (e) { setErr(e.message); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={`${card} flex flex-wrap items-center gap-3 p-3`}>
        <Smartphone size={22} className="text-[#1F3864]" aria-hidden />
        <div className="min-w-0 flex-1"><h2 className="text-fs-17 font-extrabold text-[#1F3864]">App downloads</h2>
          <p className="text-fs-12 text-slate-500">Who installed the Line Pulse app — name, e-mail and mobile given before the download.</p></div>
        <div className="flex gap-2">
          <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-fs-13"><b className="font-mono text-fs-16 text-[#1F3864]">{items ? items.length : '…'}</b> people</span>
          <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-fs-13"><b className="font-mono text-fs-16 text-emerald-700">{items ? nToday : '…'}</b> today</span>
        </div>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-4 p-3`}>
        {link ? <span className="shrink-0 rounded-lg border border-slate-200 p-1" dangerouslySetInnerHTML={{ __html: qrSvg(link, 120) }} aria-label="QR code of the install link" /> : null}
        <div className="min-w-0 flex-1 text-fs-13 text-slate-700">
          <b className="block text-[#1F3864]">Install link (share it or scan the QR)</b>
          {link ? <><code className="mt-1 block break-all rounded bg-slate-100 px-2 py-1 text-fs-12">{link}</code>
            <p className="mt-1 text-fs-12 text-slate-500">Open on the phone → log in → ⋮ → <b>Install app</b>. The form asks the name, e-mail and mobile first. The quick-tunnel address changes when the tunnel restarts.</p></>
            : <p className="mt-1 text-fs-12 text-amber-800">No secure link right now — start Remote access (tunnel). On the plant Wi-Fi the phone can still add a shortcut.</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <InstallAppButton className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-fs-13 font-bold text-white hover:bg-blue-800" label="Install app (this device)" />
            {link && <button type="button" onClick={() => navigator.clipboard?.writeText(link)} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-semibold text-slate-700 hover:bg-slate-50">Copy link</button>}
          </div>
        </div>
      </div>

      <DesktopAppButtons link={link} />

      <div className={`${card} p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, e-mail, mobile" aria-label="Search" className="h-9 w-full rounded-lg border border-slate-300 pl-8 pr-2 text-fs-13" /></div>
          <button type="button" onClick={load} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-fs-13 font-semibold hover:bg-slate-50"><RefreshCw size={14} aria-hidden /> Refresh</button>
          <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-fs-13 font-semibold hover:bg-slate-50"><Printer size={14} aria-hidden /> Print</button>
        </div>
        {err && <div role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
        {items === null ? <p className="mt-3 text-fs-13 text-slate-500">Loading…</p> : shown.length === 0 ? <p className="mt-3 text-fs-13 text-slate-500">{items.length ? 'Nothing matches the search.' : 'Nobody has installed the app yet.'}</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-fs-13" aria-label="App downloads">
              <thead><tr className="text-left text-slate-500"><th className="py-1 pr-2">#</th><th className="pr-2">Name</th><th className="pr-2">Mobile</th><th className="pr-2">E-mail</th><th className="pr-2">Phone</th><th className="pr-2">First</th><th className="pr-2">Last</th><th className="pr-2 text-right">Times</th><th /></tr></thead>
              <tbody>{shown.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="py-1.5 pr-2 text-slate-400">{i + 1}</td>
                  <td className="whitespace-nowrap pr-2 font-bold text-slate-900">{r.name}</td>
                  <td className="whitespace-nowrap pr-2 font-mono"><a className="text-blue-700 hover:underline" href={`tel:+91${r.mobile}`}>{r.mobile}</a></td>
                  <td className="whitespace-nowrap pr-2"><a className="text-blue-700 hover:underline" href={`mailto:${r.email}`}>{r.email}</a></td>
                  <td className="whitespace-nowrap pr-2 text-slate-600" title={r.device}>{devOf(r.device)}</td>
                  <td className="whitespace-nowrap pr-2 font-mono text-fs-12">{fmt(r.at)}</td>
                  <td className="whitespace-nowrap pr-2 font-mono text-fs-12">{fmt(r.last)}</td>
                  <td className="pr-2 text-right font-mono">{r.n || 1}</td>
                  <td><button type="button" onClick={() => del(r)} aria-label={`Delete ${r.name}`} title="Delete" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"><Trash2 size={14} /></button></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
