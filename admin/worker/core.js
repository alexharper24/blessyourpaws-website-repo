// How every save reaches the database, and the checks on what an owner typed.
//
// commit() is the one way records are written. It takes a list of changes and D1 runs them as one
// transaction, so a puppy and the litter it starts are both saved or neither is. Each change
// checks the version it was made from, so a second person's save is refused rather than lost,
// and a form's `once` id is stored in the same transaction, so a double tap finds the first
// save instead of making a second puppy.

import { d1Db } from '../lib/db.mjs';
import { listOf } from '../lib/files.mjs';
import { isDate } from '../public/rules.js';
import { HttpError } from './http.js';

export const NOW = () => new Date().toISOString();
export const db = (env) => d1Db(env.DB);

export async function audit(env, { file = null, key = null, action, detail = '', actor }) {
  await db(env).run(
    'INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [file, key, action, String(detail).slice(0, 500), actor, NOW()]);
}

export async function all(env, file) {
  return listOf(db(env), file);
}

export async function getRecord(env, file, key) {
  const rows = await db(env).all(
    'SELECT key, doc, version, sort_order FROM records WHERE file = ? AND key = ?', [file, key]);
  if (!rows.length) throw new HttpError(404, 'That is not here any more. Reload and try again.');
  return { key: rows[0].key, version: rows[0].version, sort: rows[0].sort_order, doc: JSON.parse(rows[0].doc) };
}

const ONCE = /^[\w-]{8,64}$/;
/** The record a form already made, when the same form arrives twice. */
export async function already(env, once) {
  if (!once) return null;
  if (typeof once !== 'string' || !ONCE.test(once)) throw new HttpError(400, 'Reload the page and try again.');
  const [row] = await db(env).all('SELECT file, key FROM once WHERE id = ?', [once]);
  return row ? { ...await getRecord(env, row.file, row.key), again: true } : null;
}

/** Fails the whole transaction when the record is not at this version: once.file cannot be empty. */
export const atVersion = (file, key, version) => [
  "INSERT INTO once (id, file, key, created_at) SELECT 'stale', NULL, '', '' WHERE NOT EXISTS (SELECT 1 FROM records WHERE file = ? AND key = ? AND version = ?)",
  [file, key, version]];

/**
 * Save several changes together, or none of them.
 *   { save: file, key, doc, version, action, detail, newKey?, last? }   change a record
 *   { add: file, key, doc, action, detail }                            a new record, at the end
 *   { remove: file, key, version, action, detail }                     one the site never showed
 *   { sql, params }                                                    anything that goes with it
 * Answers with the record `main` points at (the first change unless told otherwise).
 */
export async function commit(env, ops, actor, { once = null, main = 0 } = {}) {
  const now = NOW();
  const list = [];
  const note = (file, key, o) => list.push([
    'INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [file, key, o.action, String(o.detail || '').slice(0, 500), actor, now]]);
  const guard = (file, o) => list.push(atVersion(file, o.key, o.version));
  const target = ops[main];
  const at = { file: target.save || target.add, key: target.newKey || target.key };
  if (once) list.push(['INSERT INTO once (id, file, key, created_at) VALUES (?, ?, ?, ?)', [once, at.file, at.key, now]]);
  for (const o of ops) {
    if (o.sql) list.push([o.sql, o.params || []]);
    else if (o.add) {
      list.push([`INSERT INTO records (file, key, doc, sort_order, version, updated_at, updated_by)
        SELECT ?, ?, ?, coalesce(max(sort_order), -1) + 1, 1, ?, ? FROM records WHERE file = ?`,
      [o.add, o.key, JSON.stringify(o.doc), now, actor, o.add]]);
      note(o.add, o.key, o);
    } else if (o.remove) {
      guard(o.remove, o);
      list.push(['DELETE FROM records WHERE file = ? AND key = ?', [o.remove, o.key]]);
      note(o.remove, o.key, o);
    } else {
      guard(o.save, o);
      list.push([`UPDATE records SET key = ?, doc = ?, version = version + 1, updated_at = ?, updated_by = ?${o.last
        ? ', sort_order = (SELECT max(sort_order) + 1 FROM records WHERE file = ?)' : ''} WHERE file = ? AND key = ?`,
      [o.newKey || o.key, JSON.stringify(o.doc), now, actor, ...(o.last ? [o.save] : []), o.save, o.key]]);
      note(o.save, o.newKey || o.key, o);
    }
  }
  try {
    await db(env).batch(list);
  } catch (err) {
    const m = String(err && err.message);
    const first = once && await already(env, once);
    if (first) return first;
    if (/once\.file/.test(m)) throw new HttpError(409, 'Someone else saved this a moment ago. Close this and open it again to see their change, then make yours.');
    if (/UNIQUE/.test(m)) throw new HttpError(409, 'Two saves arrived at the same moment. Nothing was saved from this one, so try again.');
    throw err;
  }
  return target.remove ? { removed: true, key: target.key } : getRecord(env, at.file, at.key);
}

// ---- what an owner typed -----------------------------------------------------------------

/** Text as the site can hold it. It lands inside HTML attributes, so a straight quote becomes a
 *  curly one and angle brackets are refused, and the page builder stops on a long dash. */
export function clean(v, label) {
  if (/[<>]/.test(v)) throw new HttpError(400, `${label} cannot have < or > in it.`);
  return v.replace(/\s*[\u2014\u2015]\s*/g, ', ').replace(/\s\u2013\s/g, ', ')
    .replace(/(^|[\s(])"/g, '$1\u201c').replace(/"/g, '\u201d');
}

/** `was` is the stored value: text nobody changed is kept exactly as it is. */
export function text(v, label, max, { required = false, was } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new HttpError(400, `${label} should be text.`);
  if (was !== undefined && v === was && (v || !required)) return was;
  const t = clean(v, label).replace(/\s+/g, ' ').trim();
  if (required && !t) throw new HttpError(400, `${label} cannot be empty.`);
  if (t.length > max) throw new HttpError(400, `${label} is longer than ${max} characters.`);
  return t;
}

export const longText = (v, label, max, opts = {}) => text(v, label, max, { required: true, ...opts });

export function isoDate(v, label) {
  if (!isDate(v)) throw new HttpError(400, `${label} should be a real date.`);
  return v;
}

/** Whole dollars in a sensible range. The site shows them as $2,060, so no cents. */
export function dollars(v, label, min, max) {
  const n = typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '') || NaN) : v;
  if (!Number.isInteger(n)) throw new HttpError(400, `${label} should be whole dollars, like 2060.`);
  if (n < min || n > max) throw new HttpError(400, `${label} should be between $${min.toLocaleString('en-US')} and $${max.toLocaleString('en-US')}.`);
  return n;
}

export const blank = (v) => v === undefined || v === null || v === '';

/** The three amounts on a litter, checked against each other. A box left empty keeps `cur`. */
export function money(body, cur = {}) {
  const one = (k, label, min, max) => (blank(body[k]) ? cur[k] : dollars(body[k], label, min, max));
  const price = one('price', 'Price', 300, 20000);
  const cash = one('cash_price', 'Cash price', 300, 20000);
  const deposit = one('deposit', 'Deposit', 50, 5000);
  if (blank(price) || blank(cash) || blank(deposit)) throw new HttpError(400, 'A litter needs a price, a cash price and a deposit.');
  if (cash > price) throw new HttpError(400, 'The cash price should not be more than the price.');
  if (deposit >= cash) throw new HttpError(400, 'The deposit should be less than the cash price.');
  return { price, cash_price: cash, deposit };
}

export function slugify(name) {
  return name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** Where the face is, as whole percents across and down. */
export function spot(v) {
  if (!Array.isArray(v) || v.length !== 2 || v.some((n) => !Number.isInteger(n) || n < 0 || n > 100)) {
    throw new HttpError(400, 'Tap the face again.');
  }
  return v;
}

/** Merge `changes` into `doc`: existing keys keep their place, so the file keeps its key order.
 *  A key changed to undefined is taken out. */
export function merge(doc, changes) {
  const out = { ...doc };
  for (const [k, v] of Object.entries(changes)) if (v === undefined) delete out[k]; else out[k] = v;
  return out;
}

/** Only the fields whose value is really different. */
export function differing(doc, ch) {
  return Object.fromEntries(Object.entries(ch).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(doc[k])));
}
