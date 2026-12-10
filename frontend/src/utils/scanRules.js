/**
 * Scanning rules of the Dixon Scan Station (10-12-2026) — the same checks and texts as lib/scanrules.php and the desktop
 * program's Rules.cs, run in the page for an instant answer; the server checks the finished piece again before saving.
 * model: { mmId, companyId, company, model, code, len, clen, np, nc, vs, ve, mBlocked, cBlocked, panel }
 * session: { step: 1|2|3, component, product, productScans, cartons: [] }
 */
export const ERR = {
  component: 'Component and Model do not match.',
  productLength: 'Wrong Length Product Barcode Scanned.',
  componentNotInProduct: 'Component Code not found in Product barcode.',
  modelCodeNotInProduct: 'Model Code not found in Product barcode.',
  duplicate: 'Product barcode is already scanned.',
  cartonLength: 'Wrong Length Carton Barcode Scanned.',
  cartonMatch: 'Product and Carton Barcode does not matched.',
  blocked: 'Model or company is blocked.',
  productRepeat: 'Product label does not match the first product label.',
};

export const clean = (raw) => String(raw ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
const has = (text, part) => !part || text.toLowerCase().includes(String(part).toLowerCase());
const eq = (a, b) => a.toLowerCase() === b.toLowerCase();

export const newSession = (m) => ({ step: m && !m.panel ? 2 : 1, component: '', product: '', productScans: 0, cartons: [] });

export function codeInProduct(m, p) {
  const code = m.code || '';
  if (!code) return true;
  if (m.vs > 0 && m.ve >= m.vs) {
    const start = m.vs - 1; const len = m.ve - m.vs + 1;
    if (start + len > p.length) return false;
    return eq(p.substr(start, len), code);
  }
  return has(p, code);
}

export const cartonMatches = (p, c) => !!p && !!c && (p.toLowerCase().startsWith(c.toLowerCase()) || c.toLowerCase().startsWith(p.toLowerCase()));

/**
 * One scan for the session's step; isDup(product) → true when the serial was packed before (may be undefined: no check).
 * → { ok, error (text for Tab_FalseScan or null), message, complete, scanned, session (moved on when ok) }
 */
export function scan(m, s0, raw, isDup) {
  const code = clean(raw);
  const s = { ...s0, cartons: [...(s0.cartons || [])] };
  const fail = (error, message) => ({ ok: false, error, message, complete: false, scanned: code, session: s0 });
  const pass = (message, complete = false) => ({ ok: true, error: null, message, complete, scanned: code, session: s });
  if (!m) return fail(null, 'Select a model first.');
  if (!code) return fail(null, 'Empty scan.');
  if (m.mBlocked || m.cBlocked) return fail(ERR.blocked, 'This model or its company is blocked in the master. Ask the supervisor.');
  if (s.step === 1) {
    if (!has(code, m.code) || (m.len > 0 && code.length >= m.len)) return fail(ERR.component, `Wrong model label. Expected model code ${m.code}.`);
    s.component = code; s.step = 2;
    return pass('Model OK. Scan the serial number (product barcode).');
  }
  if (s.step === 2) {
    if (s.productScans > 0) {
      if (!eq(code, s.product)) return fail(ERR.productRepeat, `This label is not the same piece. Scan product label ${s.productScans + 1} of ${m.np} again.`);
    } else {
      if (m.len > 0 && code.length !== m.len) return fail(ERR.productLength, `Serial number must have ${m.len} characters, scanned ${code.length}.`);
      if (m.panel) {
        if (!has(code, s.component || m.code)) return fail(ERR.componentNotInProduct, `Serial number does not contain the model code ${m.code}.`);
      } else if (!codeInProduct(m, code)) return fail(ERR.modelCodeNotInProduct, `Serial number does not contain the model code ${m.code}.`);
      if (isDup && isDup(code)) return fail(ERR.duplicate, 'This serial number is already packed.');
      s.product = code;
    }
    s.productScans += 1;
    if (s.productScans < Math.max(1, m.np)) return pass(`Product label ${s.productScans} of ${m.np} OK. Scan the next product label.`);
    s.step = 3;
    return pass('Serial number OK. Scan the carton barcode.');
  }
  if (m.clen > 0 && code.length !== m.clen) return fail(ERR.cartonLength, `Carton barcode must have ${m.clen} characters, scanned ${code.length}.`);
  if (!cartonMatches(s.product, code)) return fail(ERR.cartonMatch, 'Carton does not belong to this serial number.');
  s.cartons.push(code);
  if (s.cartons.length < Math.max(1, m.nc)) return pass(`Carton label ${s.cartons.length} of ${m.nc} OK. Scan the next carton label.`);
  return pass('Piece OK — saved.', true);
}

/** the rules of a model in plain words */
export function describe(m) {
  if (!m) return [];
  const o = [];
  if (m.mBlocked || m.cBlocked) o.push(`BLOCKED — this model cannot be scanned (${m.cBlocked ? 'company' : 'model'} blocked in the master).`);
  const serialLen = m.len > 0 ? `exactly ${m.len} characters` : 'any length';
  const cartonLen = m.clen > 0 ? `exactly ${m.clen} characters` : 'any length';
  o.push(m.panel ? `1. Model label: must contain the code ${m.code}${m.len > 0 ? ` and be shorter than ${m.len} characters` : ''}.` : '1. Model label: not scanned (company setting) — scanning starts at the serial number.');
  const where = m.panel ? 'must contain the scanned model label' : (m.vs > 0 && m.ve >= m.vs ? `must have the code ${m.code} at characters ${m.vs}–${m.ve}` : `must contain the code ${m.code}`);
  o.push(`2. Serial number: ${serialLen}, ${where}, and must not be packed before.`);
  if (m.np > 1) o.push(`   The serial label is scanned ${m.np} times; all scans must be the same serial number.`);
  o.push(`3. Carton: ${cartonLen}; must be the serial number or its start (for example the serial without its last check letter).`);
  if (m.nc > 1) o.push(`   ${m.nc} carton labels per piece, each checked the same way.`);
  o.push('After the last carton label the piece is saved. A wrong label is rejected and recorded; the operator scans the right label again.');
  return o;
}

/** checks before a model is saved (same as the server): { errors, warnings } */
export function validate(m, others = []) {
  const e = []; const w = [];
  const name = (m.model || '').trim(); const code = (m.code || '').trim();
  if (!(m.companyId > 0)) e.push('Select a company.');
  if (!name) e.push('Enter the model name.');
  if (!code) e.push('Enter the model code (the part of the serial number that identifies this model).');
  if (m.len < 0 || m.len > 200) e.push('Serial number length must be 0 (any) to 200.');
  if (m.clen < 0 || m.clen > 200) e.push('Carton barcode length must be 0 (any) to 200.');
  if (m.np < 1 || m.np > 10) e.push('Serial labels per piece must be 1 to 10.');
  if (m.nc < 1 || m.nc > 10) e.push('Carton labels per piece must be 1 to 10.');
  if (code && m.len > 0 && code.length >= m.len) e.push(`Model code (${code.length} characters) must be shorter than the serial number (${m.len}).`);
  if (m.clen > 0 && m.len > 0 && Math.abs(m.clen - m.len) > 3) w.push(`Carton length ${m.clen} is far from the serial length ${m.len}. The carton must be the serial number or its start.`);
  if (m.vs > 0 || m.ve > 0) {
    if (!(m.vs > 0) || !(m.ve > 0) || m.ve < m.vs) e.push("Code position: 'from' and 'to' must both be set, and 'to' must not be before 'from'.");
    else {
      if (code && m.ve - m.vs + 1 !== code.length) e.push(`Code position ${m.vs}–${m.ve} is ${m.ve - m.vs + 1} characters, but the model code has ${code.length}.`);
      if (m.len > 0 && m.ve > m.len) e.push(`Code position ends at ${m.ve}, after the end of the serial number (${m.len}).`);
    }
  }
  for (const o of others) {
    if (o.mmId === m.mmId) continue;
    if (name && eq((o.model || '').trim(), name) && o.companyId === m.companyId) e.push(`Model ${name} already exists for this company (MMId ${o.mmId}). Edit that model instead.`);
    else if (code && eq((o.code || '').trim(), code)) w.push(`Model code ${code} is also used by ${o.model} (MMId ${o.mmId}).`);
  }
  if (m.len === 0) w.push('Serial length 0: serial numbers of any length are accepted.');
  if (m.clen === 0) w.push('Carton length 0: cartons of any length are accepted.');
  return { errors: e, warnings: w };
}

/** one real set of labels → lengths (and the code / its place) */
export function learn(m, modelLabel, serial, carton, fixPosition) {
  const n = { ...m }; const notes = [];
  const se = clean(serial); const ca = clean(carton); const ml = clean(modelLabel);
  if (se) { n.len = se.length; notes.push(`Serial length set to ${se.length}.`); }
  if (ca) { n.clen = ca.length; notes.push(`Carton length set to ${ca.length}.`); }
  if (!n.code && ml && se && has(se, ml)) { n.code = ml; notes.push(`Model code set to ${ml} (the model label is part of the serial number).`); }
  if (n.code && se) {
    const at = se.toLowerCase().indexOf(n.code.toLowerCase());
    if (at < 0) notes.push(`Note: the code ${n.code} is NOT in the sample serial number.`);
    else if (fixPosition) { n.vs = at + 1; n.ve = at + n.code.length; notes.push(`Code position set to ${n.vs}–${n.ve}.`); }
    else notes.push(`The code ${n.code} is at characters ${at + 1}–${at + n.code.length} of the sample serial.`);
  }
  if (se && ca && !cartonMatches(se, ca)) notes.push('Note: the sample carton does not belong to the sample serial (neither is the start of the other).');
  return { model: n, notes };
}

/** a sample piece through the real rules (no duplicate check, nothing saved) → { ok, lines } */
export function trySamples(m, modelLabel, serial, carton) {
  let s = newSession(m); const lines = []; let ok = true;
  const labels = [];
  if (m.panel) labels.push(['Model label', modelLabel]);
  for (let i = 0; i < Math.max(1, m.np); i++) labels.push(['Serial', serial]);
  for (let i = 0; i < Math.max(1, m.nc); i++) labels.push(['Carton', carton]);
  for (const [k, v] of labels) {
    if (!clean(v)) { ok = false; lines.push(`–  ${k}: no sample entered`); break; }
    const r = scan(m, s, v);
    lines.push(`${r.ok ? '✓' : '✗'}  ${k} ${clean(v)} — ${r.ok ? (r.complete ? 'piece complete' : 'accepted') : r.message}`);
    if (!r.ok) { ok = false; break; }
    s = r.session;
  }
  return { ok, lines };
}
