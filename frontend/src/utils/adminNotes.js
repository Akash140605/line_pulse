// 11-12-2026: Admin notes — the sections (same as lib/adminnotes.php AN_CATS) and which notes are shown
export const NOTE_CATS = ['Servers', 'Database', 'Tasks', 'Tunnel', 'Updates', 'Security', 'Backups', 'HVIR', 'Pending', 'Other'];

/** the notes of a section and/or with the search words (all of them, in title or text), pinned first, then by section order */
export function notesShown(items, { q = '', cat = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const order = (c) => { const i = NOTE_CATS.indexOf(c); return i < 0 ? 99 : i; };
  return (items || [])
    .filter((n) => cat === 'all' || n.cat === cat)
    .filter((n) => { const t = `${n.title} ${n.body} ${n.cat}`.toLowerCase(); return words.every((w) => t.includes(w)); })
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (b.n.pinned ? 1 : 0) - (a.n.pinned ? 1 : 0) || order(a.n.cat) - order(b.n.cat) || a.i - b.i)
    .map((x) => x.n);
}
