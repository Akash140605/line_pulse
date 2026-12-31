import DateField from './DateField';
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Minus, UserPlus, UserMinus, Pencil, HelpCircle } from 'lucide-react';
import { BALLS } from '../utils/skillMatrix';

/**
 * 15-12-2026 (plant: "revision history ka tab do — kaun sa banda kab kab change hua, improve hua, sab manage ho"): every
 * change of the skill matrix, person by person — who changed what, when, from → to. Skill levels going up are
 * improvements (green), going down red. The quiz results (the level each quiz set) are in it too, also the older ones.
 * The changes are kept by the server from 15-12-2026 on (api/skill_matrix.php → changes).
 */
const KIND = {
  skill: { label: 'Skill level', icon: Pencil, c: '#1F3864' },
  quiz: { label: 'Quiz', icon: HelpCircle, c: '#7C3AED' },
  req: { label: 'Required level', icon: Pencil, c: '#475569' },
  field: { label: 'Details', icon: Pencil, c: '#475569' },
  added: { label: 'Added', icon: UserPlus, c: '#15803D' },
  removed: { label: 'Removed', icon: UserMinus, c: '#B91C1C' },
};
const dmyT = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)} ${s.slice(11, 16)}` : '');
const lvl = (n) => `${BALLS[Math.max(0, Math.min(4, Number(n) || 0))]} ${Math.max(0, Math.min(4, Number(n) || 0)) * 25}%`;

export default function SkillRevisions({ doc, m, mid }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [who, setWho] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const list = useMemo(() => {
    const ch = (Array.isArray(doc?.changes) ? doc.changes : []).filter((c) => c.matrix === mid && c.kind !== 'quiz');
    // the quiz results (all of them, older than the change log too): the level each quiz set
    const qz = (Array.isArray(doc?.quiz?.results) ? doc.quiz.results : []).filter((r) => r.mid === mid).map((r) => ({
      at: r.at, by: r.by, emp: r.emp, name: r.empName, code: r.code, kind: 'quiz', skill: r.skill, skillName: r.skillName,
      from: r.prev ?? null, to: r.level ?? null, note: `${r.right}/${r.n} right · ${r.pct}% · ${r.pass ? 'pass' : 'fail'}`,
    }));
    return [...ch, ...qz].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [doc, mid]);
  const people = useMemo(() => [...new Map(list.map((c) => [c.emp, c.name])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), [list]);
  const shown = list.filter((c) => (kind === 'all' || (kind === 'up' ? (c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) > Number(c.from) : kind === 'down' ? (c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) < Number(c.from) : c.kind === kind))
    && (!who || c.emp === who) && (!from || String(c.at).slice(0, 10) >= from) && (!to || String(c.at).slice(0, 10) <= to)
    && (!q || `${c.name} ${c.code} ${c.skillName || ''} ${c.field || ''} ${c.by}`.toUpperCase().includes(q.toUpperCase())));
  const up = shown.filter((c) => (c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) > Number(c.from)).length;
  const down = shown.filter((c) => (c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) < Number(c.from)).length;
  // person summary: first and present compliance of that person from the month record + improvements counted here
  const byPerson = useMemo(() => {
    const o = new Map();
    for (const c of list) {
      const x = o.get(c.emp) || { emp: c.emp, name: c.name, code: c.code, n: 0, up: 0, down: 0, last: c.at };
      x.n += 1; if ((c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) > Number(c.from)) x.up += 1; if ((c.kind === 'skill' || c.kind === 'quiz') && Number(c.to) < Number(c.from)) x.down += 1;
      if (String(c.at) > String(x.last)) x.last = c.at; o.set(c.emp, x);
    }
    return [...o.values()].sort((a, b) => b.up - a.up || b.n - a.n);
  }, [list]);
  const th = 'border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-left text-fs-12 font-extrabold text-slate-700';
  const td = 'border-b border-slate-100 px-2 py-1.5 text-fs-13 align-top';
  const inp = 'h-9 rounded-md border border-slate-300 px-2 text-fs-13';
  const hist = (m?.history || []);
  return (
    <div className="flex flex-col gap-2" data-testid="skill-revisions">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <label className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Person</span>
          <select value={who} onChange={(e) => setWho(e.target.value)} className={inp} style={{ minWidth: 200 }} aria-label="Person"><option value="">Everyone</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Change</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inp} aria-label="Kind of change">
            <option value="all">All changes</option><option value="up">Improved (level up)</option><option value="down">Level down</option>
            {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">From</span><DateField value={from} onChange={(e) => setFrom(e.target.value)} className={inp} aria-label="From" /></label>
        <label className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">To</span><DateField value={to} onChange={(e) => setTo(e.target.value)} className={inp} aria-label="To" /></label>
        <label className="flex flex-col"><span className="text-fs-11 font-bold uppercase text-slate-500">Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="name, code, skill, by…" className={inp} aria-label="Search" /></label>
        <div className="ml-auto flex gap-2 text-fs-13">
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-bold text-slate-700">{shown.length} changes</span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-700"><ArrowUp size={14} />{up} improved</span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 font-bold text-red-700"><ArrowDown size={14} />{down} down</span>
        </div>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'minmax(0, 2.2fr) minmax(0, 1fr)' }}>
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm" style={{ maxHeight: 560 }}>
          <table className="w-full border-collapse" data-testid="skill-rev-table">
            <thead className="sticky top-0 z-10"><tr>{['When', 'Person', 'Change', 'What', 'From', 'To', 'By'].map((h) => <th key={h} className={th} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.slice(0, 1500).map((c, i) => {
                const K = KIND[c.kind] || KIND.field; const I = K.icon;
                const isLvl = c.kind === 'skill' || c.kind === 'quiz' || c.kind === 'req';
                const dir = isLvl ? Number(c.to) - Number(c.from) : 0;
                return (
                  <tr key={`${c.at}|${c.emp}|${c.kind}|${c.skill || c.field || ''}|${i}`} style={dir > 0 && c.kind !== 'req' ? { background: '#F0FDF4' } : dir < 0 && c.kind !== 'req' ? { background: '#FEF2F2' } : undefined}>
                    <td className={`${td} whitespace-nowrap font-mono text-fs-12`}>{dmyT(c.at)}</td>
                    <td className={td}><b>{c.name}</b>{c.code && <span className="ml-1 text-fs-11 text-slate-500">{c.code}</span>}</td>
                    <td className={`${td} whitespace-nowrap`}><span className="inline-flex items-center gap-1 font-bold" style={{ color: K.c }}><I size={13} aria-hidden />{K.label}</span></td>
                    <td className={td}>{c.skillName || c.field || ''}{c.note && <div className="text-fs-11 text-slate-500">{c.note}</div>}</td>
                    <td className={`${td} whitespace-nowrap`}>{isLvl ? (c.from == null ? '—' : lvl(c.from)) : (c.from || '—')}</td>
                    <td className={`${td} whitespace-nowrap font-bold`}>
                      <span className="inline-flex items-center gap-1">{isLvl ? (c.to == null ? '—' : lvl(c.to)) : (c.to || '—')}
                        {isLvl && c.kind !== 'req' && (dir > 0 ? <ArrowUp size={14} className="text-emerald-600" aria-label="improved" /> : dir < 0 ? <ArrowDown size={14} className="text-red-600" aria-label="down" /> : <Minus size={14} className="text-slate-400" aria-hidden />)}</span></td>
                    <td className={`${td} text-fs-12 text-slate-600`}>{c.by}</td>
                  </tr>);
              })}
              {!shown.length && <tr><td colSpan={7} className={`${td} py-6 text-center text-slate-500`}>No change yet. From now on every save of the matrix and every quiz is written here — who, when, what, from → to.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-2">
          <div className="overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm" style={{ maxHeight: 330 }}>
            <b className="text-fs-14 text-[#1F3864]">Person by person</b>
            <table className="mt-1 w-full border-collapse">
              <thead><tr>{['Person', 'Changes', 'Improved', 'Down', 'Last'].map((h) => <th key={h} className={th} style={{ textTransform: 'none' }}>{h}</th>)}</tr></thead>
              <tbody>{byPerson.map((p) => (
                <tr key={p.emp} className="cursor-pointer hover:bg-sky-50" onClick={() => setWho(p.emp === who ? '' : p.emp)} style={p.emp === who ? { background: '#E0F2FE' } : undefined}>
                  <td className={td}><b>{p.name}</b></td><td className={`${td} text-right font-mono`}>{p.n}</td>
                  <td className={`${td} text-right font-mono font-bold text-emerald-700`}>{p.up || ''}</td><td className={`${td} text-right font-mono font-bold text-red-700`}>{p.down || ''}</td>
                  <td className={`${td} whitespace-nowrap font-mono text-fs-11`}>{dmyT(p.last).slice(0, 10)}</td></tr>))}
                {!byPerson.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>—</td></tr>}
              </tbody>
            </table>
          </div>
          {who && hist.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
              <b className="text-fs-14 text-[#1F3864]">Skill % month by month</b>
              <div className="mt-1 flex flex-wrap gap-1.5">{hist.map((h) => <span key={h.month} className="rounded-md bg-slate-100 px-2 py-1 text-fs-12"><b>{h.month}</b> · {h.people?.[who] != null ? `${h.people[who]}%` : '—'}</span>)}</div>
            </div>)}
        </div>
      </div>
    </div>
  );
}
