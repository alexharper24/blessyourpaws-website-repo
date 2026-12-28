// Payment links: an amount Hope chooses, for one family, on the fly (Alex, 2026-12-27).
//
// Teapup signs the amount into the address. Here the link is a row in this database and the address
// only names it, because the site can already ask this Worker (the EDITOR binding). So a link can be
// cancelled, works once, and shows as paid. The site's /pay/<id> page asks openLink() every time, and
// nothing in the address can change what is charged.
//
// NO BUYER DATA. The amount and what it is for are kept, never who it was sent to.

import { audit, db, getRecord, NOW } from './core.js';
import { HttpError } from './http.js';
import { linkLines } from '../public/rules.js';

export const LINK_DAYS = 14;
const LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';   // no 0, 1, i, l or o, for reading aloud
/** 12 of 31 letters, 59 bits, so an address cannot be guessed. */
function newId() {
  const out = [];
  while (out.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && out.length < 12) out.push(LETTERS[b % 31]);
  return out.join('');
}
export const ID = /^[2-9a-hjkmnp-z]{12}$/;

/** The puppy a payment names. Its page address may have changed since the family opened it. */
export async function findPuppy(env, slug) {
  const [row] = await db(env).all(
    `SELECT key FROM records WHERE file = 'puppies' AND (key = ?1 OR EXISTS
       (SELECT 1 FROM json_each(doc, '$.former') WHERE value = ?1)) ORDER BY key = ?1 DESC`, [slug]);
  return row ? getRecord(env, 'puppies', row.key) : null;
}

/** One taken off the list cannot be bought, whatever its status was. */
const statusOf = (rec) => (rec && !rec.doc.off ? rec.doc.status : 'adopted');

/** The puppy as saved this moment, for the site's checkout, or null. Whole dollars. */
export async function puppyNow(env, slug) {
  const rec = await findPuppy(env, String(slug));
  if (!rec) return null;
  const l = (await getRecord(env, 'litters', rec.doc.litter)).doc;
  return { slug: rec.key, name: rec.doc.name, status: statusOf(rec), price: rec.doc.price ?? l.price, deposit: l.deposit };
}

function state(r, status, now = NOW()) {
  if (r.paid_at) return 'paid';
  if (r.cancelled_at) return 'cancelled';
  if (r.expires_at < now) return 'expired';
  // Reserved or adopted since it was made, by someone else as far as the site can tell.
  const RANK = { available: 0, reserved: 1, adopted: 2 };
  if ((r.kind === 'deposit' || r.kind === 'full') && RANK[status] > RANK[r.held]) return 'taken';
  return 'open';
}
const shown = (env, r, status) => ({
  id: r.id, url: `${env.SITE_URL}/pay/${r.id}`, kind: r.kind, lines: JSON.parse(r.lines_json), total: r.total,
  state: state(r, status), created: r.created_at, expires: r.expires_at, paid: r.paid_at,
});

export async function createLink(env, slug, body, actor) {
  const rec = await getRecord(env, 'puppies', slug);
  const p = rec.doc;
  if (p.off) throw new HttpError(409, `${p.name} was taken off the list. Bring ${p.name} back first, from the litter.`);
  const made = linkLines(p.name, body);
  if (made.error) throw new HttpError(400, made.error);
  if (p.status === 'adopted' && (body.kind === 'deposit' || body.kind === 'full')) {
    throw new HttpError(409, `${p.name} is adopted. To take another payment, choose The rest or Something else.`);
  }
  const id = newId();
  const now = Date.now();
  await db(env).run(
    `INSERT INTO pay_links (id, puppy, kind, lines_json, total, held, created_at, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, slug, body.kind, JSON.stringify(made.lines), made.total, p.status, new Date(now).toISOString(), actor, new Date(now + LINK_DAYS * 864e5).toISOString()]);
  await audit(env, { file: 'puppies', key: slug, action: 'pay-link', detail: `$${(made.total / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, actor });
  const [row] = await db(env).all('SELECT * FROM pay_links WHERE id = ?', [id]);
  return shown(env, row, p.status);
}

/** This puppy's links, newest first, whatever her page address was when each was made. */
export async function listLinks(env, slug) {
  const rec = await getRecord(env, 'puppies', slug);
  const rows = await db(env).all(
    'SELECT * FROM pay_links WHERE puppy IN (SELECT value FROM json_each(?)) ORDER BY created_at DESC LIMIT 20',
    [JSON.stringify([slug, ...(rec.doc.former || [])])]);
  return rows.map((r) => shown(env, r, statusOf(rec)));
}

export async function cancelLink(env, id, actor) {
  const [row] = await db(env).all('SELECT * FROM pay_links WHERE id = ?', [id]);
  if (!row) throw new HttpError(404, 'That link is not here any more.');
  const res = await db(env).run('UPDATE pay_links SET cancelled_at = ? WHERE id = ? AND paid_at IS NULL AND cancelled_at IS NULL', [NOW(), id]);
  if (!res.meta.changes) throw new HttpError(409, row.paid_at ? 'That link has been paid, so it cannot be turned off.' : 'That link is already off.');
  await audit(env, { file: 'puppies', key: row.puppy, action: 'pay-link-off', actor });
}

/** What the site shows at /pay/<id>, or null when there is no such link. */
export async function openLink(env, id) {
  if (!ID.test(String(id))) return null;
  const [row] = await db(env).all('SELECT * FROM pay_links WHERE id = ?', [id]);
  if (!row) return null;
  const rec = await findPuppy(env, row.puppy);
  return { ...shown(env, row, statusOf(rec)), slug: rec ? rec.key : row.puppy, name: rec ? rec.doc.name : 'your puppy' };
}

/** Marks a link paid by this Stripe session. false when another session had already paid it. */
export async function linkPaid(env, id, session) {
  const res = await db(env).run(
    'UPDATE pay_links SET paid_at = coalesce(paid_at, ?1), paid_session = ?2 WHERE id = ?3 AND (paid_session IS NULL OR paid_session = ?2)',
    [NOW(), String(session), String(id)]);
  return res.meta.changes > 0;
}
