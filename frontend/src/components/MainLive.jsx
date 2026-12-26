import { describeLoadError } from '../utils/offline';
import { liveTitle, LiveBadge, HeaderTotal } from './LiveBanner';
import logoNavy from '../assets/dixon-logo.png';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, LINE_COLOR, fs } from '../theme';
import { ComposedChart, Bar, Cell, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList, ReferenceLine } from 'recharts';
import { Pause, Play, BarChart3 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useHeaderSlot } from './HeaderBar';
import LiveLine from './LiveLine';
import { TV_LOOKS } from './TvStage';
import useMediaQuery from '../hooks/useMediaQuery';
import { api, LINE_IDS as LOGIN_LINE_IDS, ALL_LINE_IDS } from '../api';
import { savedUi } from '../hooks/useUiSettings';
import { setHeaderLines } from './Header';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { targetOf, pphOf, hourPlanOf } from '../utils/targets';
import { withMasterFallback } from '../utils/targetMethods';
import useDaySetups from '../hooks/useDaySetups';
import { workSecInHour, hourSpanLabel, SHIFT_PLANT, realCycleSec, runCycleOf, shiftOfDay, shiftHours, normShift, closeAtLastScan } from '../utils/shift';
import { frozenOf, upphNow, stdMpOf } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import { serverNow, serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { useAuth } from './AuthGate';
import { dayPlanOf } from '../utils/assemblyPlan';
import { masterAnyFor } from '../utils/targetMethods';

// 22-12-2026: the TV corner — the weekday of the shown day and a ticking plant clock
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdayOf = (ymd) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || '')); return m ? WEEKDAYS[new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()] : ''; };
function TvClock({ size }) {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(t); }, []);
  const h = now.getHours(), p2 = (n) => String(n).padStart(2, '0');
  return <div className="whitespace-nowrap font-mono font-bold tabular-nums text-amber-200" style={{ fontSize: size }} data-testid="tv-clock">{p2(h % 12 || 12)}:{p2(now.getMinutes())}:{p2(now.getSeconds())} {h < 12 ? 'AM' : 'PM'}</div>;
}
import PhoneLineCards from './PhoneLineCards';

const LIVE_MS = 10000; // every 10 s (the server keeps a 4 s shared copy for several viewers)
const pad = (n) => String(n).padStart(2, '0');
const nf = (v) => (v == null ? '—' : Number(v).toLocaleString());
const COLORS = LINE_COLOR;
const tick = { fontSize: fs(13), fill: '#1E293B', fontFamily: '"IBM Plex Mono", ui-monospace, monospace' };
// 24-11-2026: the same strip in the light filter row of the page header (not on the TV)
const STATUS_LIGHT = {
  connecting: 'bg-sky-50 text-sky-800 border-sky-200',
  live: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  stale: 'bg-slate-100 text-slate-700 border-slate-300',
  offline: 'bg-red-50 text-red-800 border-red-200',
};
const STATUS = {
  connecting: { cls: 'bg-sky-400/20 text-sky-200', text: 'Connecting…' },
  live: { cls: 'bg-sky-500/25 text-sky-300', text: 'Live' },
  stale: { cls: 'bg-slate-400/25 text-slate-200', text: 'Connection lost' },
  offline: { cls: 'bg-red-500/25 text-red-200', text: 'Offline · retrying' },
};

/** All four production lines on one screen: four live animated lines + combined hourly output. */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const whenText = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || ''); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}, ${m[4]}:${m[5]}` : '—'; };

/** A line whose server does not answer and has not produced today: OFFLINE, no old numbers. */
export function OfflineToday({ l, tv, accent = '#64748B', noPlan = false }) {
  // no answer from the line (or nothing from today): calm card in the screen's own style, no error text
  const msg = String(l.error || l.offlineError || '');
  const slow = /took longer|timeout|timed out/i.test(msg) && !/Login|08001|not reachable|TCP Provider|Named Pipes/i.test(msg);
  const last = l.backup?.upTo;
  const reading = !!l.waiting;   // first answer of a slow line still on its way: not offline, just reading
  return (
    <section aria-label={`${l.name} offline`} className={`relative rounded-2xl overflow-hidden border border-dixon-navy shadow-lg lp-tv-bg text-white min-w-0 flex flex-col ${tv ? 'h-full' : 'min-h-[260px] lg:h-full'}`}
      style={{ borderTop: `4px solid ${accent}` }}>
      <style>{`
        .lp-ping{position:absolute;inset:0;border-radius:9999px;border:2px solid rgba(56,189,248,.55);animation:lpPing 2.4s cubic-bezier(.2,.6,.3,1) infinite}
        .lp-ping.d2{animation-delay:.8s}.lp-ping.d3{animation-delay:1.6s}
        .lp-run{animation:lpRun 1.3s ease-in-out infinite}@keyframes lpRun{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}
        @keyframes lpPing{0%{transform:scale(.35);opacity:1}100%{transform:scale(1.25);opacity:0}}
        @media (prefers-reduced-motion:reduce){.lp-ping{animation:none;opacity:.3}}
      `}</style>
      <div className="flex items-center justify-between gap-3 px-4 pt-3">
        <h2 className="text-lg font-extrabold tracking-tight">{l.name}</h2>
        {!noPlan && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/60 px-3 py-1 text-fs-13 font-extrabold text-sky-200 ring-1 ring-sky-300/40"><span className="h-2 w-2 rounded-full bg-sky-300 animate-pulse" />{reading ? 'READING' : slow ? 'WAITING FOR LINE' : 'OFFLINE'}</span>}
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-2 px-4 pb-4 text-center">
        {/* radar: the screen keeps calling the line */}
        {!noPlan && (
        <div className="relative h-24 w-24 grid place-items-center" aria-hidden>
          <span className="lp-ping" /><span className="lp-ping d2" /><span className="lp-ping d3" />
          <svg viewBox="0 0 24 24" className="relative h-10 w-10 text-sky-300" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
        </div>
        )}
        {/* 02-12-2026 (plant): a line with no Assembly plan today says so first — it is not meant to run */}
        {noPlan && <div data-testid="offline-noplan" className="rounded-lg px-3 py-1 text-fs-20 font-extrabold" style={{ color: '#92400E', background: '#FEF3C7', border: '2px dashed #F59E0B' }}>No production plan for this line</div>}
        {/* 02-12-2026 (plant: "show only No production plan, nothing else") */}
        {!noPlan && (<>
        <div className="text-fs-20 font-extrabold">{reading ? `Reading ${l.name} data…` : slow ? 'Line server is answering slowly' : 'Line server not connected'}</div>
        {reading && <div className="h-1.5 w-56 max-w-full overflow-hidden rounded bg-white/15" aria-hidden><i className="block h-full w-1/3 rounded bg-gradient-to-r from-sky-300 via-blue-500 to-red-500 lp-run" /></div>}
        <div className="text-fs-14 font-semibold text-sky-100">{reading ? 'This line is responding slowly. Its figures will appear here automatically.' : last ? 'No production data from this line today.' : 'Reconnecting to the line automatically…'}</div>
        {last && <div className="text-fs-13 text-slate-300">Last data: <b className="text-white">{whenText(last)}</b></div>}
        {msg && !reading && (() => {
          const why = describeLoadError(msg, l.name);
          const short = why.kind === 'login' ? 'Reason: the line server refused the login (user / password changed)'
            : why.kind === 'offline' ? 'Reason: no network answer from the line PC (PC off, cable / Wi-Fi, SQL Server stopped or IP changed)'
            : why.kind === 'slow' ? 'Reason: the line server answers too slowly' : 'Reason: the line data could not be read';
          return <div className="max-w-[44ch] rounded-md bg-slate-900/60 px-2.5 py-1 text-fs-12 font-semibold text-amber-200 ring-1 ring-amber-300/30" title={msg}>{short}</div>;
        })()}
        </>)}
        {!noPlan && <div className="text-fs-12 text-slate-400">Other lines are not affected · the connection is restored automatically</div>}
      </div>
    </section>
  );
}

/** 09-12-2026: the admin's day pick on the overview — Today (live) · Yesterday · any earlier date */
/** 18-12-2026: after the cards are drawn, their Today target summed (the TV bar shows it big) */
/** 18-12-2026: a number that counts up (or down) to its new value in ~0.7 s — JS, so it moves on the TV too */
function CountUp({ value, dec = 0, suffix = '' }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = Number(from.current) || 0, b = Number(value) || 0;
    if (a === b) { setShown(b); return undefined; }
    const t0 = performance.now(), dur = 700; let raf = 0;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - (1 - k) ** 3; setShown(a + (b - a) * e); if (k < 1) raf = requestAnimationFrame(step); else from.current = b; };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value]);
  const n = Number(shown) || 0;
  return <>{dec ? n.toFixed(dec) : Math.round(n).toLocaleString('en-IN')}{suffix}</>;
}

function TgtSync({ rows, set }) {
  useEffect(() => {
    const t = rows.filter((r) => !r.offline && Number(r.target) > 0).reduce((a, r) => a + Number(r.target), 0);
    const p = rows.filter((r) => !r.offline && Number(r.plan) > 0).reduce((a, r) => a + Number(r.plan), 0);
    const n = { t: t > 0 ? Math.round(t) : null, p: p > 0 ? Math.round(p) : null };
    set((v) => (v && v.t === n.t && v.p === n.p ? v : n));
  });
  return null;
}

function DayPick({ day, setDay }) {
  const today = serverToday(), yest = addDays(today, -1);
  const b = (on) => `inline-flex h-8 items-center whitespace-nowrap rounded-[3px] border px-2.5 text-fs-13 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-[#BFBFBF] bg-white text-[#1F3864] hover:bg-[#EAF2FB]'}`;
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label="Day" data-daypick="1">
      <button type="button" aria-pressed={!day} onClick={() => setDay(null)} className={b(!day)}>Today</button>
      <button type="button" aria-pressed={day === yest} onClick={() => setDay(yest)} className={b(day === yest)}>Yesterday</button>
      <input type="date" aria-label="Pick a day" max={today} value={day || today} onChange={(e) => { const v = e.target.value; setDay(!v || v >= today ? null : v); }}
        className={`h-8 rounded-[3px] border px-1.5 text-fs-13 font-semibold ${day && day !== yest ? 'border-[#1F3864] text-[#1F3864]' : 'border-[#BFBFBF] text-slate-700'}`} />
    </span>
  );
}

/** tv = TV mode: only the strip and the four line cards (no chart below). */
export default function MainLive({ tv = false, lines: onlyLines = null }) {
  // 02-12-2026 (plant: "all four lines on Live lines, even for a login with two lines"): the live wall shows every line
  // unless the admin switched it off (Setup → Access & entry); the server lets the live reads through for that
  // 02-12-2026 (plant): "Live lines [2]" shows Line 1 and 2 only, in the big two-card layout with the hour bars
  const LINE_IDS = onlyLines || (savedUi().live.allLines ? ALL_LINE_IDS : LOGIN_LINE_IDS);
  // the header (Plant / Lines) shows the lines of this screen while it is open
  useEffect(() => { if (tv) return undefined; setHeaderLines(LINE_IDS); return () => setHeaderLines(null); }, [LINE_IDS.join(','), tv]); // eslint-disable-line react-hooks/exhaustive-deps
  // 30-11-2026: two lines on a wide page — the cards reach from under the strip to the status bar (no band above or below)
  const gridRef = useRef(null);
  const [fillH, setFillH] = useState(0);
  const [tvTot, setTvTot] = useState(null);
  const tvTgt = tvTot?.t ?? null, tvPlan = tvTot?.p ?? null;   // 18-12-2026: the lines' target so far (the sum of their cards' Today target)
  const headSlot = useHeaderSlot();   // the light filter row of the page header (wide screens)
  // 22-12-2026 (plant: "full responsive, badi badi screens pr chal rhy hain"): the TV bar fits its width on every screen — when its
  // pieces need more room than the bar has (a 16:9 TV, long numbers, 3 shifts), they are all drawn a little smaller (CSS zoom)
  const tvBarRef = useRef(null);
  useLayoutEffect(() => {
    const b = tvBarRef.current; if (!b) return undefined;
    const fit = () => {
      b.style.setProperty('--tvz', '1');
      // 22-12-2026 (plant: "top bar ka size change ho rha"): sized as if all four lines were in it — a login with two lines
      // gets the same size of boxes as one with four (the room of the missing chips is counted in). Measured once at zoom 1.
      // 23-12-2026 (plant: "percentage zyada km hoti hai tb cut, bell ke piche ghus jata"): the room is what the bar's holder
      // gives (in the navy header that is the space before the bell), not the bar's own width — the boxes keep it from shrinking
      const P = b.parentElement;
      const have = Math.min(b.clientWidth, P ? P.clientWidth - (parseFloat(getComputedStyle(P).paddingLeft) || 0) - (parseFloat(getComputedStyle(P).paddingRight) || 0) : b.clientWidth);
      const sw = b.style.width, sf = b.style.flex;
      b.style.width = 'max-content'; b.style.flex = 'none';
      const content = b.offsetWidth;
      b.style.width = sw; b.style.flex = sf;
      const chip = b.querySelector('[data-testid=tv-line-chip]')?.closest('button');
      const nCh = chip ? chip.parentElement.children.length : 4;
      const need = content + (chip && nCh < 4 ? (4 - nCh) * (chip.offsetWidth + 6) : 0);
      if (need > have - 12) b.style.setProperty('--tvz', String(Math.max(0.3, (have - 30) / need)));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null;
    ro?.observe(b); if (b.parentElement) ro?.observe(b.parentElement);
    return () => ro?.disconnect();
  });
  const [hdrLive, setHdrLive] = useState(null);   // 22-12-2026: the navy bar's spot for the shifts and LIVE (Header.jsx #lp-header-live)
  useEffect(() => { setHdrLive(document.getElementById('lp-header-live')); }, []);
  const wide = useMediaQuery('(min-width: 1024px)');
  const phone = useMediaQuery('(max-width: 767px)');   // 12-12-2026: the app-like line cards on a phone   // big screens: the short management card (same as TV), phones: stacked card
  const [data, setData] = useState(null);
  // 30-11-2026: the day's assembly plan — the admin only, never on the TV (read with the day, then every minute)
  const role = useAuth()?.role;
  // 22-12-2026 (plant: "management login pr bhi tv jesa kr do bilkul same"): the TV bar on top and the cards with their heads
  // 24-12-2026 (plant: "jese tv me design hai wesa hi login pr bhi aaye"): the admin too — every login sees the TV bar in its header
  const tvLook = !tv && (role === 'management' || role === 'admin');
  const big = tv || tvLook;
  // 22-12-2026 (plant: "double double topbar na aaye"): the management TV bar goes INTO the navy page header (one bar, not two)
  const inHdr = tvLook && wide && !!hdrLive;
  const wrapBar = (node) => (inHdr ? createPortal(node, hdrLive) : node);
  const isAdmin = ['admin', 'management'].includes(role);
  // 09-12-2026 (plant: "admin ke liye yahan bhi filter do — today, yesterday, date-wise"): the admin can open an earlier day;
  // null = today, live. A day picked is read once (it does not change) and the live update stops until Today again.
  const canPick = !tv && role === 'admin';
  const [pickDay, setPickDay] = useState(null);   // 30-11-2026: the day plan box for management too (never on the TV)
  const [asmPlan, setAsmPlan] = useState(null);
  const [asmRead, setAsmRead] = useState(null);   // 02-12-2026: the day whose plan was read (a line without a plan then shows "No plan")
  // 11-12-2026 (plant): the day plan on the TV too — every login reads it; "No plan" only on the admin's screen
  const planDay = data?.focus || null;
  const showNoPlan = !tv && isAdmin;
  useEffect(() => {
    if (!planDay) { setAsmPlan(null); return undefined; }
    let off = false;
    const read = () => api.olePlan(planDay).then((r) => { if (!off) { setAsmPlan(r?.plan?.date === planDay ? r.plan : null); setAsmRead(planDay); } }).catch(() => {});
    read(); const id = setInterval(read, 60000);
    return () => { off = true; clearInterval(id); };
  }, [planDay]);
  // 01-12-2026: UPPH and the UPPH-gap loss of each line so far today (admin and management, never on the TV) — the frozen
  // manpower and the ₹ per man-hour of the Loss in ₹ page
  const [costCfg, setCostCfg] = useState(null);
  useEffect(() => { if (tv || !isAdmin) return undefined; let off = false; api.oleCost().then((r) => { if (!off) setCostCfg(r?.cost || null); }).catch(() => {}); return () => { off = true; }; }, [tv, isAdmin]);
  const mhRate = Number(useUiSettings()?.ui?.hpr?.rate ?? 65) || 65;
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [live, setLive] = useState(true);
  const [updated, setUpdated] = useState('');
  const [pickHour, setPickHour] = useState(null);
  const busy = useRef(false);
  const lastOkRef = useRef(Date.now());
  const settings = useAllLineSettings(LINE_IDS);   // shift + model targets of every line (shared on the server)
  // scans made during lunch, per line and clock hour (window_counts.php): shown in the lunch column, not in the next bar.
  // Read again every minute (they only change during lunch).
  const [lunchQ, setLunchQ] = useState({});
  const linesRef = useRef([]);
  linesRef.current = data?.lines || [];
  const focusDay = data?.focus;
  // the morning entry of the day (supervisor) replaces the shift master of that line for the day
  const daySetups = useDaySetups(focusDay);
  // 17-12-2026 (plant: "kal se pehle wale … shift close last scan ke barabar"): an earlier day closes at the line's last scan
  const shiftOf = (l) => {
    const s = shiftOfDay(daySetups, focusDay, String(l), settings[l]?.shift);
    if (!focusDay || !data?.today || focusDay >= data.today) return s;
    const L = linesRef.current.find((x) => String(x.line) === String(l));
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(L?.lastScan || ''));
    return m && m[1] === focusDay ? closeAtLastScan(s || SHIFT_PLANT, Number(m[2]) * 60 + Number(m[3]) + 1) : s;
  };
  // no line that answered has a scan today yet: the screen shows the last day with scans — say so, never "running"
  const oldDay = !!(data?.focus && data?.today && data.focus < data.today) || !!pickDay;
  useEffect(() => {
    if (!focusDay) return undefined;
    let alive = true;
    const load = () => LINE_IDS.forEach((l) => {
      const sh = shiftOf(l) || SHIFT_PLANT;   // same shift as the chart's time axis when a line has no shift master
      if (!sh?.lunchStart || !sh?.lunchEnd) return;
      const row = linesRef.current.find((x) => String(x.line) === l);
      if (!row || !row.ok || row.backup) return;   // a line that does not answer is not asked for its lunch scans
      api.windowCounts(focusDay, focusDay, sh.lunchStart, sh.lunchEnd, { line: l }, { noCache: true })
        .then((j) => { if (alive) setLunchQ((q) => ({ ...q, [l]: { day: focusDay, hours: j?.days?.[focusDay] || {} } })); })
        .catch(() => {});
    });
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [focusDay, JSON.stringify(LINE_IDS.map((l) => [(shiftOf(l) || SHIFT_PLANT).lunchStart, (shiftOf(l) || SHIFT_PLANT).lunchEnd]))]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayRef = useRef(null);
  dayRef.current = pickDay;
  const again = useRef(false);
  const fetchNow = useCallback(async () => {
    if (busy.current) { again.current = true; return; }   // a day picked while a read runs: read again after it
    busy.current = true; setLoading(true);
    const want = dayRef.current;
    try {
      const j = await api.liveLinesParallel({ cmin: 1, cmax: 22, lines: LINE_IDS, ...(want ? { date: want } : {}) });
      if (j?.error) throw new Error(j.error);
      if (want !== dayRef.current) { again.current = true; return; }   // the day changed meanwhile: this answer is not shown
      if (want && j) j.focus = want;
      setData(j); setErr(''); lastOkRef.current = Date.now();
      setUpdated(serverNow().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (e) {
      const m = String(e.message || e);
      setErr(m === 'Failed to fetch' ? 'The server did not respond (live_lines.php not found or timed out).' : m);
    } finally {
      busy.current = false; setLoading(false);
      if (again.current) { again.current = false; setTimeout(() => fetchRef.current?.(), 0); }
    }
  }, []);
  const fetchRef = useRef(null);
  fetchRef.current = fetchNow;

  useEffect(() => { setData(null); fetchNow(); }, [fetchNow, pickDay]);
  useEffect(() => {
    if (!live || pickDay) return undefined;
    const id = setInterval(() => { if (!document.hidden) fetchNow(); }, LIVE_MS);
    return () => clearInterval(id);
  }, [live, fetchNow, pickDay]);

  const lines = data?.lines || [];
  // which lines are shown as cards: all four by default; click a line in the strip to show / hide it.
  // Remembered in this browser; a TV link can fix it with ?lines=1,3
  const [sel, setSel] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('lines');
      // 02-12-2026 (plant: "all four lines on Live lines"): every opening shows all four — a line hidden by a click stays hidden
      // only until the page is opened again (it was remembered in the browser, so a hidden Line 4 never came back)
      const v = q ? q.split(',') : null;
      const ok = (Array.isArray(v) ? v : []).map(String).filter((x) => LINE_IDS.includes(x));
      return ok.length ? ok : LINE_IDS;
    } catch { return LINE_IDS; }
  });
  // 11-12-2026 (plant: "management se line hide / show na ho"): only the admin hides or shows a line; every other login sees all its lines
  const canToggle = role === 'admin';
  const toggleLine = (id) => setSel((cur) => {
    if (!canToggle) return cur;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : LINE_IDS.filter((x) => cur.includes(x) || x === id);
    if (!next.length) return cur;   // at least one line stays
    try { localStorage.removeItem('ems.mainLines'); } catch { /* storage blocked */ }
    return next;
  });
  const showAll = () => { setSel(LINE_IDS); try { localStorage.removeItem('ems.mainLines'); } catch { /* storage blocked */ } };
  const shown = lines.filter((l) => sel.includes(String(l.line)));
  const n = shown.length;
  useEffect(() => {
    if (tv || n < 2 || n > 4 || typeof window === 'undefined') { setFillH(0); return undefined; }   // 18-12-2026: 3 / 4 lines fill the screen too (two rows)
    const go = () => {
      const el = gridRef.current; if (!el || window.innerWidth < 1024) { setFillH(0); return; }
      const bar = document.querySelector('.lp-status')?.getBoundingClientRect().height || 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const rowsN = n <= 2 ? 1 : 2;
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      const h = Math.floor((window.innerHeight - top - bar - 4 - gap * (rowsN - 1)) / rowsN);
      const x = h >= (rowsN > 1 ? 300 : 420) ? h : 0;
      // the page's CSS sets the row height with !important — so does this
      if (x) el.style.setProperty('grid-auto-rows', `${x}px`, 'important'); else el.style.removeProperty('grid-auto-rows');
      setFillH((v) => (v === x ? v : x));
    };
    go();
    window.addEventListener('resize', go);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(go) : null; ro?.observe(document.body);
    return () => { window.removeEventListener('resize', go); ro?.disconnect(); };
  }, [tv, n, wide]);
  const single = n === 1;
  // lines shown from the local backup (server offline) are an older day: not part of today's total
  const grand = lines.reduce((s, l) => s + (l.backup && (l.day || '') !== data?.today ? 0 : (l.total || 0)), 0);   // an offline line counts when its saved data is of today
  // 23-12-2026 (plant: "LIVE 60 second pr hide hota, flicker"): one slow or failed read (a line taking long now and then) no
  // longer turns LIVE into PAUSED for a moment — only when no read has come for 45 s
  const status = !data ? (err ? 'offline' : 'connecting') : err && Date.now() - lastOkRef.current > 45_000 ? 'stale' : 'live';

  const hourRows = useMemo(() => {
    const by = {}; let lo = 24, hi = -1;
    // only lines whose numbers are of the day shown: an offline line answered with an older day (backup) is left out
    const shown = lines.filter((l) => !l.backup || (l.day || String(l.backup.upTo || '').slice(0, 10)) === data?.focus);
    // scans made during lunch (23-11-2026): out of the hour bar, into their own Lunch bar
    const lunch = { hour: 'lunch', total: 0 };
    for (const l of shown) {
      const lq = lunchQ[l.line]?.day === data?.focus ? lunchQ[l.line].hours : null;
      for (const r of l.hours || []) {
        const lz = Math.min(r.quantity, Number(lq?.[String(r.hour)]) || 0);
        const q = r.quantity - lz;
        const o = (by[r.hour] = by[r.hour] || { total: 0 }); o[`L${l.line}`] = q; o.total += q; lo = Math.min(lo, r.hour); hi = Math.max(hi, r.hour);
        if (lz) { lunch[`L${l.line}`] = (lunch[`L${l.line}`] || 0) + lz; lunch.total += lz; o[`lunch${l.line}`] = lz; }
      }
    }
    if (hi < 0) return [];
    const out = [];
    const sh = shiftOf(LINE_IDS[0]) || SHIFT_PLANT;   // one time axis for the four lines: the shift of Line 1
    // the whole shift on the axis (09–21), so three hours of a morning are three slim bars, not three giant blocks
    const hm = (t, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) : d; };
    lo = Math.min(lo, hm(sh.start, 9)); hi = Math.max(hi, hm(sh.end, 21) - 1);
    const lh = hm(sh.lunchStart, null);
    for (let h = lo; h <= hi; h++) {
      if (h === lh && sh.lunchEnd) out.push({ ...lunch, label: 'Lunch', title: `Lunch ${sh.lunchStart}-${sh.lunchEnd}`, isLunch: true });
      out.push({ hour: h, label: hourSpanLabel(sh, h), total: 0, ...(by[h] || {}) });
    }
    return out;
  }, [lines, settings, data?.focus, daySetups, lunchQ]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickRow = pickHour != null ? hourRows.find((r) => r.hour === pickHour) : null;

  // 12-12-2026: a phone starts with the app-like line cards (PhoneLineCards); filled while the line cards are drawn below
  const phoneRows = [];
  const openLine = (id) => { const el = document.getElementById(`lp-line-${id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    // on the page the live cards use the MES light colours; in TV mode the look chosen on the TV applies
    <div className={tv ? 'h-full flex flex-col gap-2' : 'flex flex-col gap-2'} data-tv-light={tv ? undefined : '1'} style={tv ? undefined : TV_LOOKS.mes.vars}>
      <style>{`
        .lp-shimmer{background:linear-gradient(90deg,#F1F5F9 0%,#FFFFFF 50%,#F1F5F9 100%);background-size:200% 100%;animation:lpShimmer 1.6s linear infinite}
        @keyframes lpShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
        @media (prefers-reduced-motion:reduce){.lp-shimmer{animation:none}}
      `}</style>
      {/* 24-11-2026: on the page (wide screen) the all-lines strip sits in the header's filter row — one line, no navy band */}
      <TgtSync rows={phoneRows} set={setTvTot} />
      <HeaderTotal value={!tv && !tvLook && headSlot ? grand : null} rows={phoneRows} sub={(() => { const hs = lines.filter((l) => l.ok && l.lastHour != null).map((l) => l.lastHour); if (!hs.length || !data?.focus) return null; const h = Math.max(...hs); const p = (n) => String(n).padStart(2, '0'); return `${fmtDate(data.focus)} · Hour ${p(h)}–${p(h + 1)}`; })()} />
      {!tv && !tvLook && headSlot && createPortal(
        <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="All lines">
          {/* 18-12-2026 (plant: "All lines upar neeli patti par, line-wise to cards mein dikh hi raha hai"): the total sits in the header */}
          {canToggle && lines.length > 0 && sel.length < LINE_IDS.length && <button type="button" onClick={showAll} className="h-8 rounded-[3px] border border-[#BFBFBF] bg-white px-2.5 text-fs-13 font-bold text-[#1F4E79] hover:bg-[#EAF2FB]">Show all</button>}
          {data?.focus && data.focus !== data.today && <span className="whitespace-nowrap text-fs-13 font-bold text-[#1F3864]">Day {fmtDate(data?.focus)}</span>}
          {(() => { const hs = lines.filter((l) => l.ok && l.lastHour != null).map((l) => l.lastHour); if (!hs.length || !data?.focus) return null; const h = Math.max(...hs); const p = (n) => String(n).padStart(2, '0');
            return <span data-testid="live-day-hour" className="whitespace-nowrap text-fs-13 font-semibold text-slate-600">{fmtDate(data.focus)} · Hour {p(h)}–{p(h + 1)}</span>; })()}
          {oldDay && !pickDay && <span className="rounded bg-amber-500 px-2 py-0.5 text-fs-12 font-extrabold text-white" role="note">No scans today ({fmtDate(data?.today)})</span>}
          {canPick && <DayPick day={pickDay} setDay={setPickDay} />}
        </div>, headSlot)}
      {/* 24-12-2026: with the TV bar the admin keeps only its day picker in the filter row (an earlier day) */}
      {!tv && tvLook && canPick && headSlot && createPortal(<div className="flex items-center gap-2" data-daypick><DayPick day={pickDay} setDay={setPickDay} /></div>, headSlot)}
      {/* 22-12-2026 (plant: "management login krne pr details missing hai jese shift time … live bhi lga do"): every line's shift
          (open – close, working hours less lunch) and the LIVE in the navy bar, as the TV bar shows them — every login */}
      {!tv && !tvLook && hdrLive && createPortal(
        <>
          {(() => {   // lines on the same shift share one chip (most days all four: one chip)
            const m = (t) => { const x = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
            const g = new Map();
            for (const l of lines) { const sh = shiftOf(l.line) || SHIFT_PLANT; const a2 = m(sh.start), b2 = m(sh.end); if (a2 == null || b2 == null || b2 <= a2) continue; const k = `${String(sh.start).slice(0, 5)}–${String(sh.end).slice(0, 5)}`; const o = g.get(k) || { k, w: (b2 - a2 - 30) / 60, ls: [] }; o.ls.push(l); g.set(k, o); }
            // 22-12-2026 (plant: "management login pr overlap ho rha"): one box, a row per shift (most days 1–3 rows) — not a chip each
            const G = [...g.values()];
            if (!G.length) return null;
            const one = G.length === 1;
            // 22-12-2026 (plant: "isko sahi se dikhao"): a small table — line(s) · open–close · working hours, in straight columns
            const hrsOf = (o) => (Number.isInteger(o.w) ? o.w : o.w.toFixed(1));
            const fs = G.length > 2 ? 12 : 13, lh = G.length > 2 ? 14 : G.length > 1 ? 18 : 20;
            return (
              <span data-testid="hdr-line-shift" className="whitespace-nowrap rounded-lg" style={{ display: 'inline-grid', gridTemplateColumns: 'auto auto auto', alignItems: 'center', alignContent: 'center', columnGap: 8, height: 46, padding: '0 10px', background: 'rgba(255,255,255,.10)', border: '1px solid rgba(255,255,255,.30)', color: '#fff' }}
                title={G.map((o) => `${o.ls.map((l) => l.name).join(', ')}: shift ${o.k}, ${hrsOf(o)} working hours (30 min lunch less)`).join('\n')}>
                {G.map((o) => {
                  const who = one && lines.length > 1 ? 'All lines' : o.ls.map((l) => l.name.replace(/^Line\s*/i, 'L')).join(' · ');
                  return (
                    <React.Fragment key={o.k}>
                      <span className="font-extrabold" style={{ fontSize: fs - 1, lineHeight: `${lh}px`, color: '#BFD3EE' }}>{who}</span>
                      <span className="font-mono font-extrabold" style={{ fontSize: fs, lineHeight: `${lh}px` }}>{o.k}</span>
                      <span className="font-mono font-bold" style={{ fontSize: fs - 1, lineHeight: `${lh}px`, color: '#FDE68A', textAlign: 'right' }}>{hrsOf(o)} h</span>
                    </React.Fragment>);
                })}
              </span>);
          })()}
          <span style={{ display: 'flex' }} data-testid="hdr-live">
            <LiveBadge big paused={!live || status !== 'live'} size={16} style={{ height: 40, padding: '0 .7em', fontWeight: 900, letterSpacing: '.05em' }} />
          </span>
        </>, hdrLive)}
      {inHdr && <style>{`
        header [aria-label="Server time"], header [data-testid=live-hdr-totals]{display:none!important}
        #lp-header-live{flex:1 1 auto!important;min-width:0!important;justify-content:flex-end;overflow:hidden}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar.lp-tvbar--hdr{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important;min-width:0;flex:1 1 auto;justify-content:flex-start}
      `}</style>}
      {(tv || tvLook || !headSlot) && <style>{`
        /* 18-12-2026 (plant: "is patti ko Dixon blue background par"): the TV / all-lines bar navy in every TV look, white text */
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar{background:#0B2545!important;border-color:#0B2545!important;box-shadow:0 4px 14px rgba(11,37,69,.25)!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar > *{zoom:var(--tvz,1)}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar *:not(.lp-newslive):not(.lp-newslive *):not([data-testid=tv-total-ach]){color:#fff!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar .lp-tvlogo.lp-tvlogo .lp-tvlogo-tag.lp-tvlogo-tag{color:#1F3864!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar .lp-tvbar-dim{color:#BFD3EE!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar button[aria-pressed]{background:rgba(255,255,255,.10)!important;border-color:rgba(255,255,255,.35)!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar .lp-linepill.lp-linepill.lp-linepill{background:#fff!important;color:#0B2545!important}
        html body:not(#lp-n1):not(#lp-n2) .lp-tvbar .lp-linepill2.lp-linepill2::before{background:#fff;color:#0B2545}
      `}</style>}
      {(tv || tvLook || !headSlot) && wrapBar(<div ref={tvBarRef} className={`lp-tvbar ${inHdr ? 'lp-tvbar--hdr ' : ''}${phone && !tv ? 'hidden ' : ''}shrink-0 rounded-2xl border border-dixon-navy bg-dixon-navy text-white shadow-md px-3 py-1.5 flex ${big ? 'flex-nowrap' : 'flex-wrap'} items-center gap-x-4 gap-y-1`}>
        {/* 18-12-2026 (plant: TV login bhi): the title of the screen and a blinking news-style LIVE */}
        <div className="flex shrink-0 items-stretch gap-3 pr-2" data-testid="tv-live-title" style={inHdr ? { display: 'none' } : { alignSelf: 'stretch' }}>
          {/* 24-12-2026 (plant: "wese hi white background me full height lekr logo"): the Dixon logo as in the side menu — a white
              panel the full height of the bar, navy logo and the tagline; then MES Assembly and the lines on the navy */}
          {/* 24-12-2026 (plant: "pura chokor me ache se"): a white rectangle the full height of the bar, the logo filling it, the
              tagline under it as wide as the logo (as the plant's other screens) */}
          <div className="lp-nopill lp-tvlogo flex shrink-0 flex-col justify-center bg-white" data-testid="tv-logo"
            style={{ borderRadius: 0, padding: '.18em .6em .2em', fontSize: big ? 'clamp(17px, 1.35vw, 26px)' : 19, alignSelf: 'stretch', margin: '-2px 0' }}>
            <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'stretch', width: 'max-content' }}>
              <img src={logoNavy} alt="Dixon" draggable={false} style={{ height: '1.6em', width: 'auto', maxWidth: 'none', display: 'block' }} />
              <span className="lp-tvlogo-tag whitespace-nowrap font-semibold" style={{ color: '#1F3864', fontSize: '.6em', marginTop: '.2em', lineHeight: 1, letterSpacing: '.01em', paddingLeft: '.1em' }}>The brand behind brands</span>
            </span>
          </div>
          <div className="flex shrink-0 flex-col justify-center leading-tight" data-testid="tv-title">
            <div className="lp-nopill whitespace-nowrap font-black" style={{ fontSize: big ? 'clamp(17px, 1.35vw, 26px)' : 19, letterSpacing: '.01em' }}>MES Assembly</div>
            <div className="lp-tvbar-dim whitespace-nowrap font-bold text-sky-100" style={{ fontSize: big ? 'clamp(12px, 0.9vw, 17px)' : 13 }}>{liveTitle(lines.length ? lines.map((l) => l.line) : LINE_IDS).replace(/^Dixon MES Assembly /, '')}</div>
          </div>
        </div>
        {/* 18-12-2026 (plant: "total target aur actual bada bada"): the lines' target so far, the qty made and the achieved % */}
        {/* 18-12-2026 (plant: "Achieved likho, sab barabar space, target actual bada, animated"): four equal boxes, counting up */}
        {/* 23-12-2026 (plant, TV: "top bar pura bhra bhra aaye"): on the TV the totals and the line boxes share out the whole bar */}
        <div className="grid shrink-0 gap-2" style={{ ...(big ? { flex: `${tvPlan != null ? 4 : 3} 1 0`, minWidth: 'max-content' } : {}), gridTemplateColumns: `repeat(${tvPlan != null ? 4 : 3}, minmax(${big ? 'clamp(84px, 6vw, 128px)' : '90px'}, ${big ? '1fr' : 'auto'}))` }} data-testid="tv-totals">
          {[...(tvPlan != null ? [['Plan', tvPlan, 'tv-total-plan', null]] : []), ['Target', tvTgt, 'tv-total-target', null], ['Actual', grand, 'tv-total-actual', null],
            ['Achieved', tvTgt > 0 ? (grand / tvTgt) * 100 : null, 'tv-total-ach', 'pct']].map(([k, v, id, kind]) => {
            const c = kind === 'pct' && v != null ? (v >= 100 ? '#16A34A' : v >= 85 ? '#D97706' : '#DC2626') : null;
            return (
              <div key={k} data-testid={id} className="flex flex-col items-center justify-center rounded-xl px-2 py-1 leading-none"
                style={{ background: c || 'rgba(255,255,255,.08)', border: `1px solid ${c || 'rgba(255,255,255,.22)'}` }}>
                <div className="text-fs-12 font-bold uppercase tracking-wide text-sky-100">{k}{k === 'Actual' && oldDay ? ` · ${fmtDate(data?.focus)}` : ''}</div>
                <div className="font-mono tabular-nums font-extrabold text-slate-300" style={{ fontSize: big ? 'clamp(22px, 1.7vw, 34px)' : 24, lineHeight: 1.1 }}>
                  {v == null ? '—' : <CountUp value={v} dec={kind === 'pct' ? 1 : 0} suffix={kind === 'pct' ? '%' : ''} />}
                </div>
              </div>
            );
          })}
        </div>
        <div className={`flex ${big ? "flex-nowrap gap-1.5" : "flex-wrap gap-2"}`} style={big ? { flex: `${Math.max(1, lines.length)} 1 0`, minWidth: 'max-content' } : undefined}>
          {lines.map((l) => (
            <button type="button" key={l.line} aria-pressed={sel.includes(String(l.line))} disabled={!canToggle} onClick={() => toggleLine(String(l.line))}
              title={!canToggle ? l.name : sel.includes(String(l.line)) ? `Hide ${l.name}` : `Show ${l.name}`}
              // 22-12-2026 (plant: "inme box ki formatting ek jese kro"): the line boxes look like the Plan / Target / Actual boxes
              className={`shrink-0 rounded-xl px-2 py-1 leading-none transition ${sel.includes(String(l.line)) ? '' : 'opacity-45 hover:opacity-80'}`}
              style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.22)', minWidth: big ? 'clamp(84px, 6vw, 128px)' : 90, ...(big ? { flex: '1 1 0' } : {}) }}>
              {/* 22-12-2026 (plant: "Line wale oval ke just niche qty aaye, har screen pe"): the line's name with its qty right under
                  it (one column, centred), the working hours beside them */}
              <div className="flex flex-col items-center whitespace-nowrap leading-none" data-testid="tv-line-chip">
                <div className="lp-nopill text-fs-12 font-bold uppercase tracking-wide text-sky-100">{l.name}</div>
                <div className="flex items-baseline justify-center gap-1.5">
                  {(() => { const old = l.backup && (l.day || String(l.backup.upTo || '').slice(0, 10)) !== data?.today;   // offline, nothing today
                return <div style={{ fontSize: big ? 'clamp(22px, 1.7vw, 34px)' : 24, lineHeight: 1.1 }} className={`font-mono tabular-nums font-extrabold ${l.ok && !old ? '' : 'text-red-300'}`}>{l.ok && !old ? nf(l.total) : 'offline'}</div>; })()}
                {/* 18-12-2026 (plant: "box bade karke working hour dikha do"): shift open → close, 30 min less (lunch) */}
                {(() => { const sh = shiftOf(l.line) || SHIFT_PLANT; const m = (t) => { const x = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
                  const a = m(sh.start), b = m(sh.end); if (a == null || b == null || b <= a) return null; const w = (b - a - 30) / 60;
                  return <span data-testid="tv-line-work" className="whitespace-nowrap font-mono font-bold text-sky-100" style={{ fontSize: big ? 'clamp(12px, 0.9vw, 16px)' : 12, opacity: 0.85 }} title={`Working hours: ${sh.start}–${sh.end}, 30 min less`}>{Number.isInteger(w) ? w : w.toFixed(1)} h</span>; })()}
                </div>
              </div>
              {l.backup && String(l.backup.upTo || '').slice(0, 10) === data?.today && <div className="text-fs-11 font-bold text-red-300 leading-tight">offline{String(l.backup.upTo || '').slice(0, 10) === data?.today ? ` · data ${String(l.backup.upTo).slice(11, 16)}` : ''}</div>}
            </button>
          ))}
          {lines.length > 0 && sel.length < LINE_IDS.length && (
            <button type="button" onClick={showAll} className="self-center rounded-lg border border-white/25 px-2.5 py-1 text-fs-12 font-bold text-sky-100 hover:bg-white/10">Show all</button>
          )}
        </div>
        {/* 22-12-2026 (plant: "right corner pr sirf LIVE aaye pure top ki height me, uske left me date"): the day on the left, a LIVE
            as tall as the bar in the corner */}
        <div className="ml-auto flex shrink-0 gap-2" style={{ alignSelf: 'stretch', alignItems: 'stretch' }} data-testid="tv-corner">
          <div className="flex flex-col items-end justify-center text-right leading-tight">
            {/* 22-12-2026 (plant: "today hta do, date aaye phir day kon sa hai, uske niche time"): date · weekday, the clock below */}
            <div className="whitespace-nowrap font-mono font-extrabold tabular-nums" style={{ fontSize: big ? 'clamp(14px, 1.05vw, 21px)' : 15 }} data-testid="tv-day">{fmtDate(data?.focus)}</div>
            <div className="lp-tvbar-dim whitespace-nowrap font-bold uppercase tracking-wide text-sky-100" style={{ fontSize: big ? 'clamp(11px, 0.8vw, 15px)' : 11 }} data-testid="tv-weekday">{weekdayOf(data?.focus)}</div>
            <TvClock size={big ? 'clamp(12px, 0.9vw, 18px)' : 12} />
            {oldDay && <div className="mt-0.5 rounded bg-amber-500 px-2 py-0.5 text-fs-12 font-extrabold text-white" role="note">No scans today ({fmtDate(data?.today)})</div>}
          </div>
          {/* 22-12-2026 (plant: "yeh clickable na ho"): the LIVE only shows, it is no button */}
          <span style={{ display: 'flex', alignItems: 'stretch' }} data-testid="tv-live">
            <LiveBadge big paused={!live || status !== 'live'} size={big ? 'clamp(15px, 1.15vw, 23px)' : 15} style={{ height: '100%', padding: '0 .6em', fontWeight: 900, letterSpacing: '.06em' }} />
          </span>
        </div>
      </div>)}

      {err && (
        <div role="alert" className={`flex flex-wrap items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-fs-14 font-semibold break-all ${data ? 'border-slate-200 bg-slate-50 text-slate-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          <span className="flex-1 min-w-[12rem]">{data ? `Connection problem. Showing the last update from ${updated}. ` : ''}{err}</span>
          <button type="button" onClick={fetchNow} disabled={loading}
            className="h-8 rounded-lg bg-white px-3 text-fs-13 font-extrabold text-slate-800 border border-slate-300 hover:bg-slate-50 disabled:opacity-50">
            {loading ? 'Retrying…' : 'Retry now'}
          </button>
        </div>
      )}

      {/* Until the first successful response, show four placeholder line cards so the layout never looks empty. */}
      {!data && (
        <div className="grid gap-2 grid-cols-1 lg:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3 overflow-hidden" style={{ borderTop: `5px solid ${COLORS[n]}` }}>
              <div className="flex items-center justify-between">
                <div className="text-fs-16 font-extrabold text-slate-800">Line {n}</div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-fs-12 font-bold text-slate-600">{err ? 'No connection' : 'Connecting…'}</span>
              </div>
              <div className="lp-shimmer flex-1 rounded-xl" />
              <div className="text-fs-13 font-semibold text-slate-600">
                {err ? 'This line will appear automatically when the server responds. Retrying every 5 seconds.' : 'Loading live data for this line…'}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* four animated lines — on lg screens exactly one screen (2×2); on small screens they stack.
          Tweak 10.5rem if your header/strip is taller or shorter. */}
      {/* the cards grow when fewer lines are chosen: 1 = whole width (big line view), 2 = side by side, 3 = two + one wide */}
      <div className={tv
        ? `flex-1 min-h-0 grid gap-2 ${n === 1 ? 'grid-cols-1 grid-rows-1' : n === 2 ? 'grid-cols-2 grid-rows-1' : 'grid-cols-2 grid-rows-2'}`
        // 26-11-2026: responsive — two cards a row only where each card is wide enough for every hour's target and made
          // number side by side (≥ 1800 px); a laptop gets one line card a row, full width
          : `grid grid-cols-1 lp-flatgrid ${n === 1 ? '' : n === 2 ? 'lp-live-2 lp-live-2h' : 'lp-live-2'}`}
        ref={gridRef} style={!tv ? { marginTop: 0 } : undefined}>
        {shown.map((l, i) => {
          const span = n === 3 && i === 2 ? (tv ? 'col-span-2' : 'lp-live-wide') : '';
          if (!l.ok) {
            phoneRows.push({ line: l.line, name: l.name, color: COLORS[l.line], offline: true });
            return (
              <div key={l.line} className={`min-h-0 h-full ${span}`}><OfflineToday l={l} tv={tv} accent={COLORS[l.line]} noPlan={!!(showNoPlan && planDay && asmRead === planDay && !(asmPlan && dayPlanOf({ rows: asmPlan.rows, line: l.line, made: 0, shift: SHIFT_PLANT, nowMin: null })))} /></div>
            );
          }
          // offline and nothing from today: no old numbers on the live screen, just OFFLINE with the time of its last data
          if (l.backup && (l.day || String(l.backup.upTo || '').slice(0, 10)) !== data.today) {
            phoneRows.push({ line: l.line, name: l.name, color: COLORS[l.line], offline: true });
            return <div key={l.line} className={`min-h-0 h-full ${span}`}><OfflineToday l={l} tv={tv} accent={COLORS[l.line]} noPlan={!!(showNoPlan && planDay && asmRead === planDay && !(asmPlan && dayPlanOf({ rows: asmPlan.rows, line: l.line, made: 0, shift: SHIFT_PLANT, nowMin: null })))} /></div>;
          }
          // 22-12-2026 (plant: "yeh lunch wala dekho, gadbad ho rha"): during lunch an hour that has only lunch scans so far (a line that
          // scanned a few pieces in the lunch break) is not "this hour" yet — the last worked hour stays this hour until the lunch ends,
          // as on a line with no lunch scans (its 13:30 part, empty, showed 0 / 0 in the table)
          const h = (() => {
            const h0 = l.lastHour; if (h0 == null || l.backup) return h0;
            const d0 = data.focus; if (d0 !== data.today) return h0;
            const sh0 = shiftOf(l.line); if (!sh0) return h0;
            const n0 = serverNow(); const nowM = n0.getHours() * 60 + n0.getMinutes();
            if (Math.floor(nowM / 60) !== h0 || (workSecInHour(sh0, h0, nowM) || 0) > 0) return h0;
            const q0 = Number(l.hours.find((x) => x.hour === h0)?.quantity) || 0;
            const lq0 = lunchQ[l.line]?.day === d0 ? Number(lunchQ[l.line].hours?.[String(h0)]) || 0 : 0;
            if (q0 - lq0 > 0) return h0;
            const prev = l.hours.filter((x) => x.hour < h0 && Number(x.quantity) > 0).map((x) => x.hour);
            return prev.length ? Math.max(...prev) : h0;
          })();
          // 01-12-2026 (plant): a line that made nothing yet today — "now" for its hour chart is the plant's hour (the other
          // lines'), so the hours still to come stay empty (it showed 0 over every hour up to 20:00)
          const hBars = h ?? (() => { const hs = lines.filter((x) => x.ok && x.lastHour != null).map((x) => x.lastHour); return hs.length ? Math.max(...hs) : null; })();
          const hqAll = h != null ? (l.hours.find((x) => x.hour === h)?.quantity ?? 0) : null;
          const ls0 = settings[l.line] || {};
          // 27-11-2026: a model of today with no target in the line's set takes the master's (Method D) — Line 3 / 4 never blank
          const ls = { ...ls0, shift: shiftOf(l.line), targets: withMasterFallback(ls0.targets, l.line, [...(l.hourModels || []), ...(l.running ? [l.running] : []), ...(l.mmId != null ? [{ mmId: l.mmId, model: l.model, company: l.company }] : [])]) };
          const tc = targetOf(ls.targets, l.mmId ?? l.running?.mmId);
          // this hour's target for the running model: working seconds of the hour so far (lunch excluded) ÷ target cycle
          const now = serverNow();
          const isToday = data.focus === data.today;
          // target pieces of every hour so far (bars: target next to actual, andon colours); offline line: up to its saved data
          const up = l.backup?.upTo || '';
          const day = l.backup ? (l.day || data.focus) : data.focus;
          // 09-12-2026 (plant: "jis time line ka last scan ho utna hi target"): an earlier day ends at the line's last scan —
          // the hour of the last scan has a target only up to that minute, the hours after it none (as the HPR)
          const lastM = (() => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(l.lastScan || '')); return m && m[1] === day ? Number(m[2]) * 60 + Number(m[3]) + 1 : null; })();
          // 15-12-2026 (plant: "Line 4 pe target 180 kyon — 17:32 pe line band ho gayi"): today, a line with no scan for 20 min or
          // more has stopped — its target ends at its last scan (as an earlier day), not at the clock; a new scan starts it again
          const nowMinT = now.getHours() * 60 + now.getMinutes();
          // 15-12-2026 (plant: "Line 4 ki closing 5:30, uske 10 minute aas-paas line ruki matlab close ho gayi"): stopped within
          // 10 min of the line's closing time (its shift end) = closed at its last scan, at once (no 20-min wait)
          const closeM = ls.shift ? normShift(ls.shift).end : null;
          const nearClose = closeM != null && lastM != null && lastM >= closeM - 10 && nowMinT - lastM >= 2;   // 16-12-2026: Shift close of the Morning entry; stopped from 10 min before it (or after it, overtime) = closed
          const stopped = day === data.today && !l.backup && lastM != null && (nowMinT - lastM >= 20 || nearClose);
          const tMin = day !== data.today ? (l.backup ? null : lastM) : l.backup ? (up.slice(0, 10) === day ? Number(up.slice(11, 13)) * 60 + Number(up.slice(14, 16)) : null) : stopped ? lastM : nowMinT;
          const wsec = h != null && ls.shift ? workSecInHour(ls.shift, h, (!isToday || stopped) && tMin != null && h === Math.floor(tMin / 60) ? tMin : isToday && h === now.getHours() ? nowMinT : null) : null;
          let hourTarget = tc && wsec != null ? Math.round(wsec / tc) : null;
          const lq = lunchQ[l.line]?.day === day ? lunchQ[l.line].hours : null;   // lunch scans of this day per hour
          const lunchTotal = lq ? Object.values(lq).reduce((a, b) => a + (Number(b) || 0), 0) : null;
          // this hour's pieces as on its bar (17-11-2026): the scans made during lunch are in the lunch column, not in the hour
          const hq = hqAll != null ? Math.max(0, hqAll - (Number(lq?.[String(h)]) || 0)) : null;
          const plan = ls.targets ? hourPlanOf({ hours: l.hours, hourModels: l.hourModels, shift: ls.shift, targets: ls.targets, nowMin: tMin, fallbackCycle: tc, lunchByHour: lq }) : null;
          const hourTargets = plan?.targets || null;
          // a model without a target also ran in this hour: the hour's target covers only the time of the models with one
          if (hourTarget != null && h != null && plan?.noTarget?.[h]) hourTarget = hourTargets?.[h] ?? null;
          // 22-12-2026 (plant: "live lines or this hour target me change kyu h, line 2 4 me"): This hour = the hour's bar target — every
          // model of the hour by its own share and cycle — not the whole hour at the running model's cycle (lines that change model)
          else if (h != null && hourTargets?.[h] != null) hourTarget = Math.round(Number(hourTargets[h]));
          // UPPH so far: the shift hours only (pieces made before / after the shift have no target and no planned hours)
          let upph = null;
          // manpower: the day's Morning entry of the line; the frozen head count only when the admin switched the freeze on
          const entMp = Number(daySetups?.[`${focusDay}|${l.line}`]?.mp);
          const frz = frozenOf(costCfg, l.line);
          const hasEnt = Number.isFinite(entMp) && entMp > 0;
          // 22-12-2026 (plant: "manpower manual wali aaye tv screen pr"): the Morning entry (manual) first; the frozen head count, then the
          // standard, only when the line has no Morning entry for the day
          const fmp = (tv || isAdmin) && !l.backup ? (hasEnt ? entMp : (frz || stdMpOf(costCfg, l.line))) : null;   // 18-12-2026: the TV login too (plant)   // no Morning entry yet today: the standard manpower
          if (!tv && isAdmin && !l.backup && !fmp) upph = { none: true };   // no Morning entry yet today: say so instead of a number
          if (fmp && ls.shift && hourTargets) {
            const sh = shiftHours(ls.shift); const endH = tMin != null ? Math.floor(tMin / 60) : 99;
            let made = 0, target = 0, secs = 0;
            // 10-12-2026 (plant: "UPH bhi actual first scan aur last scan ke base pe ho"): the hours from the first scan
            const fm = (() => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(l.firstScan || '')); return m ? Number(m[2]) * 60 + Number(m[3]) : null; })();
            for (const hh of sh) {
              if (hh > endH) continue;
              if (fm != null && (hh + 1) * 60 <= fm) continue;
              const q = Number(l.hours.find((x) => x.hour === hh)?.quantity) || 0;
              made += Math.max(0, q - (Number(lq?.[String(hh)]) || 0)); target += Number(hourTargets[hh]) || 0;
              secs += Math.max(0, (workSecInHour(ls.shift, hh, tMin != null && hh === endH ? tMin : null) || 0) - (fm != null && fm > hh * 60 ? workSecInHour(ls.shift, hh, fm) || 0 : 0));
            }
            // 26-12-2026 (plant: "sab jagah same ho"): every piece of the day counts, as the UPH page and Plant Efficiency (the pieces
            // made before the shift and in the lunch were left out here: 186 on the live card against 189 on Plant Efficiency)
            if (Number(l.total) > made) made = Number(l.total);
            const u = upphNow({ made, target, hours: secs / 3600, mp: fmp, rate: mhRate });
            if (u) upph = { ...u, mp: fmp, manual: hasEnt, frozen: !hasEnt && !!frz, stdUsed: !frz && !hasEnt, made, target: Math.round(target), hours: secs / 3600, rate: mhRate };
          }
          phoneRows.push({ line: l.line, name: l.name, color: COLORS[l.line], offline: !!l.backup, made: l.total, target: hourTargets ? Object.values(hourTargets).reduce((a, b) => a + (Number(b) || 0), 0) : null,
            hourMade: hq, hourTarget, model: l.running?.model || l.model, company: l.company || l.running?.company });
          return (
            <div key={l.line} id={`lp-line-${l.line}`} className={`min-h-0 min-w-0 h-full ${span}`} style={{ scrollMarginTop: 'calc(var(--lp-top-h, 120px) + 8px)', border: '2px solid #0B2545', borderRadius: 16, overflow: 'hidden' }}>
            <LiveLine fitGroup={single ? null : 'live-wall'} title={l.name} offline={l.backup || null} lag={l.lag || null} accent={COLORS[l.line]} compact={!single} wall={!single && (tv || wide)} tv={single && tv} tvWall={!!tv} noHead={!tv && !tvLook && !!headSlot && !single && wide}
              total={l.total} hourLabel={h != null ? hourSpanLabel(ls.shift, h) : ''} hourQty={hq} model={l.model} company={l.company || l.running?.company}
              avgCycle={realCycleSec(ls.shift, l.firstScan, l.lastScan, l.total) ?? l.avgCycle} hours={l.hours} hourModels={l.hourModels} nowHour={h} barsHour={hBars}
              targetPph={tc ? pphOf(tc) : null} targetCycle={tc} hourTarget={hourTarget} currentCycle={null} modelCycle={l.backup ? null : runCycleOf(ls.shift, l.running)} run={l.backup ? null : l.running}
              upph={upph} lineId={l.line} shiftEnd={(ls.shift || SHIFT_PLANT)?.end || null} shiftText={(() => { const sh = ls.shift || SHIFT_PLANT; return sh?.start && sh?.end ? `${sh.start}–${sh.end}` : null; })()} offTimes={[ls.shift?.lunchStart && ls.shift?.lunchEnd ? { start: ls.shift.lunchStart, end: ls.shift.lunchEnd } : null, ...(ls.shift?.breaks || [])].filter((b) => b && b.start && b.end)}
              lunch={ls.shift?.lunchStart ? { from: ls.shift.lunchStart, to: ls.shift.lunchEnd, qty: lunchTotal } : null}
              dayPlan={(() => { const dp = (asmPlan ? dayPlanOf({ rows: asmPlan.rows, line: l.line, made: l.total, shift: ls.shift || SHIFT_PLANT, nowMin: tMin }) : null) || (showNoPlan && planDay && asmRead === planDay ? { none: true, line: l.line } : null); if (dp && dp.plan > 0 && !l.backup) { const pr = phoneRows.find((x) => String(x.line) === String(l.line)); if (pr) pr.plan = dp.plan; }   // 18-12-2026: the day's plan in the header
              return dp && onlyLines ? { ...dp, bars: true } : dp; })()}
              hourTargets={hourTargets} hourNoTarget={plan?.noTarget || null} active={live && !l.backup && !oldDay} oldDay={oldDay && !l.backup ? data.focus : null} pickedDay={!!pickDay} lastScanAt={l.lastScan ? String(l.lastScan).slice(11, 16) : null} refreshing={loading} updated={updated} focusDate={l.backup ? (l.day || data.focus) : data.focus} intervalSec={LIVE_MS / 1000} />
            </div>
          );
        })}
      </div>

      {/* 12-12-2026: phones — the line cards first (drawn here, after the cards above were counted; order puts it on top) */}
      {phone && !tv && <div style={{ order: -1 }}><PhoneLineCards rows={phoneRows} grand={grand} onOpen={openLine} day={data?.focus} live={live && !oldDay} /></div>}

      {/* combined hourly output (below the fold — scroll down): lines stacked, total on top; a click on a bar opens its models */}
      {false && !tv && hourRows.length > 0 && (() => {   // 27-11-2026: "All lines — output by hour" taken off (as asked): the line cards alone, one screen
        const worked = hourRows.filter((r) => !r.isLunch && r.total > 0);
        const peak = worked.reduce((b, r) => (!b || r.total > b.total ? r : b), null);
        const avg = worked.length ? Math.round(worked.reduce((t, r) => t + r.total, 0) / worked.length) : 0;
        const dayTot = hourRows.reduce((t, r) => t + (r.total || 0), 0);
        const topLine = [...lines].reverse().map((l) => `L${l.line}`);
        const HourTip = ({ active, payload }) => {
          const r = active && payload?.[0]?.payload;
          if (!r) return null;
          return (
            <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-lg shadow-slate-300/40 backdrop-blur" style={{ minWidth: 170 }}>
              <div className="mb-1 flex items-baseline justify-between gap-3"><b className="text-fs-14 text-slate-900">{r.title || r.label}</b><span className="font-mono text-fs-14 font-extrabold text-slate-900">{nf(r.total || 0)}</span></div>
              {lines.map((l) => (
                <div key={l.line} className="flex items-center justify-between gap-3 text-fs-13">
                  <span className="inline-flex items-center gap-1.5 text-slate-700"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[l.line] }} />{l.name}</span>
                  <span className="font-mono font-bold text-slate-900">{nf(r[`L${l.line}`] || 0)}</span>
                </div>
              ))}
              <div className="mt-1 border-t border-slate-100 pt-1 text-fs-12 font-semibold text-slate-500">Click for models</div>
            </div>
          );
        };
        return (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md shadow-slate-300/40">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-3" style={{ background: 'linear-gradient(90deg,#EEF4FF 0%,#FFFFFF 70%)' }}>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl shadow-sm" style={{ background: '#1F3864', color: '#fff' }}><BarChart3 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h3 className="text-fs-16 font-extrabold leading-tight text-slate-950">All lines — output by hour</h3>
                <div className="text-fs-13 font-semibold text-slate-500">{fmtDate(data?.focus)}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lines.map((l) => (
                <span key={l.line} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-fs-13 font-semibold text-slate-700">
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[l.line] }} />{l.name}<b className="font-mono text-slate-900">{nf(hourRows.reduce((t, r) => t + (r[`L${l.line}`] || 0), 0))}</b>
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-fs-13 font-semibold" style={{ background: '#1F3864', color: '#fff' }}>Total <b className="font-mono">{nf(dayTot)}</b></span>
              {peak && <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-fs-13 font-semibold text-emerald-800">Peak {peak.label} <b className="font-mono">{nf(peak.total)}</b></span>}
              {worked.length > 1 && <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-fs-13 font-semibold text-slate-700">Avg / hour <b className="font-mono">{nf(avg)}</b></span>}
            </div>
          </div>
          <div className="px-3 pb-2 pt-3">
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={hourRows} margin={{ top: 24, right: 12, left: 0, bottom: 4 }} barCategoryGap="22%"
              onClick={(st) => { const p = st?.activePayload?.[0]?.payload; if (p) setPickHour((h) => (h === p.hour ? null : p.hour)); }} style={{ cursor: 'pointer' }}>
              <defs>
                {lines.map((l) => (
                  <linearGradient key={l.line} id={`lpHourG${l.line}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS[l.line]} stopOpacity={1} />
                    <stop offset="100%" stopColor={COLORS[l.line]} stopOpacity={0.72} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval="preserveStartEnd" minTickGap={8} />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={48} allowDecimals={false} />
              <Tooltip content={<HourTip />} cursor={{ fill: 'rgba(31,56,100,0.06)', radius: 8 }} />
              {avg > 0 && worked.length > 1 && <ReferenceLine y={avg} stroke="#94A3B8" strokeDasharray="5 4" ifOverflow="extendDomain" />}
              {lines.map((l) => <Bar key={l.line} dataKey={`L${l.line}`} name={l.name} stackId="a" fill={`url(#lpHourG${l.line})`} maxBarSize={56} isAnimationActive={false}>
                {hourRows.map((r) => {
                  // round only the top of the stack: the highest line with pieces in that hour
                  const top = topLine.find((k) => (r[k] || 0) > 0);
                  return <Cell key={r.hour} fillOpacity={r.isLunch ? 0.4 : r.hour === pickHour || pickHour == null ? 1 : 0.55} radius={top === `L${l.line}` ? [6, 6, 0, 0] : 0} stroke="#fff" strokeWidth={1} />;
                })}
              </Bar>)}
              <Line dataKey="total" stroke="none" dot={false} activeDot={false} isAnimationActive={false} legendType="none" tooltipType="none">
                <LabelList dataKey="total" position="top" offset={8} formatter={(v) => (v ? nf(v) : '')} style={{ fontSize: fs(13), fill: '#0F172A', fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontWeight: 800 }} />
              </Line>
            </ComposedChart>
          </ResponsiveContainer>
          </div>

          {pickHour != null && (
            <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="text-fs-14 font-extrabold text-slate-900" data-testid="hour-pick-title">{pickRow?.title || pickRow?.label || (pickHour === 'lunch' ? 'Lunch' : `${pad(pickHour)}-${pad(pickHour + 1)}`)} <span className="font-mono text-slate-600">· {pickRow?.total ?? 0} qty{pickHour === 'lunch' ? ' scanned in lunch' : ''}</span></div>
                <button type="button" onClick={() => setPickHour(null)} className="text-fs-13 font-bold text-blue-600 hover:underline">Close</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {lines.map((l) => {
                  const isL = pickHour === 'lunch';
                  const ms = isL ? [] : (l.hourModels || []).filter((m) => m.hour === pickHour).sort((a, b) => b.qty - a.qty);
                  const lq = pickRow?.[`L${l.line}`] || 0;          // worked pieces of the hour (lunch scans out)
                  const lz = isL ? 0 : pickRow?.[`lunch${l.line}`] || 0;
                  return (
                    <div key={l.line} className="rounded-lg bg-white border border-slate-200 p-2" style={{ borderTop: `3px solid ${COLORS[l.line]}` }}>
                      <div className="flex justify-between text-fs-13 font-extrabold"><span>{l.name}</span><span className="font-mono">{lq}</span></div>
                      {lz > 0 && <div className="text-fs-12 font-semibold text-amber-700">+ {lz} scanned in lunch (in the Lunch bar; the models below include them)</div>}
                      <div className="mt-1 space-y-0.5 max-h-32 overflow-auto">
                        {ms.length ? ms.map((m) => <div key={m.model} className="flex justify-between gap-2 text-fs-13"><span className="break-words text-slate-900" title={[m.company, m.model].filter(Boolean).join(' · ')}>{m.company && <b className="text-slate-800">{m.company} · </b>}{m.model}</span><span className="font-mono font-bold">{m.qty}</span></div>)
                          : <div className="text-fs-13 text-slate-600">{!l.ok ? 'offline' : isL ? (lq ? 'Scanned during lunch' : 'No lunch scans') : 'No scans'}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        );
      })()}
    </div>
  );
}