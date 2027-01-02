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
/** 02-01-2027: what is wrong with the details a login writes for itself — a sentence, or '' (the server checks the same: auth_my_details) */
export function detailsProblem({ phone, email, punch }) {
  if (phone) { const n = phone.replace(/\D/g, '').length; if (!/^[0-9+ -]+$/.test(phone) || n < 10 || n > 13) return 'Mobile number: 10 digits, e.g. 98765 43210.'; }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'The e-mail is not right.';
  if (punch && !/^[A-Za-z0-9-]{3,15}$/.test(punch)) return 'Punch code: 3 to 15 letters and digits, as on your card.';
  return '';
}
/** how many of mobile, e-mail and punch code a login has not added yet */
export const detailsMissing = (u) => ['phone', 'email', 'punch'].filter((k) => !String(u?.[k] || '').trim()).length;
