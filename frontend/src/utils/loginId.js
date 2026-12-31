/** 31-12-2026: e-mail, phone and punch ID also log in — each belongs to one login. As backend/lib/auth.php auth_same_id / auth_id_taken. */
export function sameId(u, typed) {
  const t = String(typed || '').trim().toLowerCase(); if (!t || u?.role === 'tv') return false;
  if (String(u.email || '').trim().toLowerCase() === t) return true;
  const p = String(u.punch || '').toLowerCase(), num = (x) => /^\d+$/.test(x), z = (x) => x.replace(/^0+/, '');
  if (p && (p === t || (num(p) && num(t) && z(p) === z(t)))) return true;
  if (!/^[0-9+ -]+$/.test(t)) return false;
  const a = t.replace(/\D/g, ''), b = String(u.phone || '').replace(/\D/g, '');
  return a.length >= 10 && b.length >= 10 && a.slice(-10) === b.slice(-10);
}
/** what of a login is already another login's: a sentence, or '' */
export function idClash(users, self, { email = '', phone = '', punch = '' }) {
  for (const [name, v] of [['e-mail', email], ['phone', phone], ['punch ID', punch]]) { const t = String(v).trim().toLowerCase(); if (!t) continue;
    const o = (users || []).find((u) => u.user !== self && (u.user === t || sameId(u, t))); if (o) return `This ${name} is already used by ${o.display || o.user} (${o.user}).`; }
  return '';
}
