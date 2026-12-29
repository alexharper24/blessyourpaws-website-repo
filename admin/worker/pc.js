// Automated listing on Puppy Connection (Alex and Amber, 2026-12-29), adapted from Teapup's.
//
// Hope presses List on Puppy Connection. The minute timer sends the puppy with its litter, parents and
// photos, and from then on carries a price, the deposit, the description, a reservation, an adoption or a
// new photo across by itself. Words changed on Puppy Connection are left alone. Everything else is edited there.
//
// NOTHING IS PAID THERE. A family applies on this site first, so a listing shows the deposit as a fact
// and its main button is the application here (apply_url), which then opens the puppy's page to pay.
//
// Puppy Connection is another Cloudflare account, so each request goes over HTTPS with this kennel's own
// key, the Worker secret PC_KEY. With no key every button for this is hidden and nothing is sent.
//
// Sending the same thing twice is safe. Puppy Connection knows a puppy by the address it had at its first
// send (pc_listings.source_id, which never changes) and a photo by its stem, and answers a repeat with
// what it already holds. So the work goes in rounds, and what one round cannot finish the next one does.

import { audit, db, NOW } from './core.js';
import { HttpError } from './http.js';
import { breedOf } from '../lib/links.mjs';
import { factOf } from '../public/rules.js';

/** This site's breeds to Puppy Connection's. One missing here cannot be listed, and the panel says so. */
export const PC_BREEDS = { 'munchkin-bernedoodle': 'munchkin-bernedoodle' };
/**
 * A parent's breed as Puppy Connection writes it. Generation words are left off, because its breeds do not
 * carry them. A breed it does not know is left out there.
 */
const parentBreed = (name) => String(name || '').toLowerCase().replace(/\bmulti[ -]?gen(eration)?\b/g, ' ').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || null;
/** The registration as its health line gives it, "AKC registered, TS65827904.", or nothing. */
function registration(d) {
  const line = ((d.health || []).find(([k]) => /^registration/i.test(k)) || [])[1] || '';
  const m = /^([A-Z]{2,5}) registered, ([A-Z0-9/-]{4,30})\.?$/.exec(line.trim());
  return m ? { registry: m[1], registration: m[2] } : {};
}
/** The parent's records on this site: [title, address]. One kept elsewhere is left out. */
const papers = (d) => (d.records || []).filter(([, u]) => /^records\/[\w.-]+\.pdf$/i.test(u));

const ROUND_MS = 25000;
const ROUND_SENDS = 32;       // of the 50 outside requests a run gets, leaving room for the site check
const ROUND_LISTINGS = 10;    // each costs up to three of the 50 database queries a run gets
const FILE_COST = 4;          // the most one photo can cost: three tries at the site and one send
const AT_ONCE = 4;
const AGENT = 'owner-editor-automated-listing/1.0';
// This module's own history lines, which never wake the timer.
const OWN = "('pc-list', 'pc-unlist')";

export const pcOn = (env) => !!(env.PC_KEY && env.PC_ORIGIN);
const j = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };
const over = (b) => Date.now() > b.at || b.n < FILE_COST;
const site = (env) => String(env.SITE_URL || '').replace(/\/$/, '');

/** Everything a listing is made from, in one read. */
async function book(env) {
  const rows = await db(env).all("SELECT file, key, doc FROM records WHERE file IN ('puppies', 'litters', 'adults', 'breeds')");
  const b = { puppies: new Map(), litters: new Map(), adults: new Map(), breeds: [] };
  for (const r of rows) { const d = JSON.parse(r.doc); if (r.file === 'breeds') b.breeds.push(d); else b[r.file].set(r.key, d); }
  // A puppy named after it was listed has a new address, and the old one is kept in `former`.
  b.find = (id) => b.puppies.get(id) || [...b.puppies.values()].find((p) => (p.former || []).includes(id)) || null;
  return b;
}
const listingOf = (rows, p) => rows.find((r) => r.source_id === p.slug || (p.former || []).includes(r.source_id)) || null;

/** Why a puppy cannot be listed, in words for Hope, or null when it can. */
export function cannotList(b, p) {
  const l = b.litters.get(p.litter); const breed = l && breedOf(l, b.breeds);
  if (p.off) return `${p.name} was taken off your list.`;
  if (p.status === 'adopted') return `${p.name} has gone to a family.`;
  if (p.status === 'reserved') return `${p.name} is reserved for a family.`;
  if (!l || !l.born) return 'The litter needs a birth date first.';
  if (/^(Boy|Girl) \d+$/.test(p.name)) return 'Give this puppy a name first.';
  if (!breed || !PC_BREEDS[breed.slug]) return `Puppy Connection has no page for ${breed ? breed.plural : 'this breed'} yet. Ask Alex to add one.`;
  if (!p.page_photos.length) return 'Add a photo first.';
  if (!(p.price ?? l.price)) return 'Add a price first.';
  return null;
}

const theirStatus = (p) => ({ adopted: 'placed', reserved: 'pending' }[p.status] || 'available');
/** The litter's flat deposit, sent only while the puppy is available, so one a family has paid never moves. */
const depositOf = (p, l) => (p.status === 'available' ? l.deposit ?? null : null);
const applyUrl = (env, p) => `${site(env)}/apply?puppy=${encodeURIComponent(p.name)}`;

function payload(env, b, p) {
  const l = b.litters.get(p.litter); const breed = breedOf(l, b.breeds);
  const dog = (d) => (d ? { source_id: d.slug, name: d.name, breed: parentBreed(d.breed), ...registration(d), weight_lb: Number((String(factOf(d, 'Weight') || '').match(/\d+(\.\d+)?/) || [])[0]) || null } : null);
  return {
    name: p.name, sex: p.sex === 'Girl' ? 'female' : 'male', color: p.color || null,
    // The card price. The cash price is shown on this site only.
    price: p.price ?? l.price, deposit: depositOf(p, l), availability: theirStatus(p),
    breed: PC_BREEDS[breed && breed.slug] || null, born_on: l.born, ready_on: l.home,
    breeder_url: `${site(env)}/puppy-${p.slug}`, apply_url: applyUrl(env, p),
    includes: (breed && breed.kit) || [], description: p.about || null, mom: dog(b.adults.get(l.dam)), dad: dog(b.adults.get(l.sire)),
  };
}

/** What this editor keeps current on a listing, so a change to any of it is noticed. */
function print(env, b, p) {
  const l = b.litters.get(p.litter);
  return JSON.stringify({ price: p.price ?? l.price, deposit: depositOf(p, l), status: p.status, photos: p.page_photos, apply: applyUrl(env, p), about: p.about });
}

// ---- talking to Puppy Connection -----------------------------------------------------------

class PcError extends Error { constructor(message, status, data) { super(message); this.status = status; this.data = data || {}; } }
/** Not answered, or their own fault: worth another try. */
const again = (err) => !(err instanceof PcError) || err.status === 0 || err.status === 401 || err.status === 429 || err.status >= 500;

async function pc(env, method, path, { json, bytes, type } = {}) {
  let res;
  try {
    res = await fetch(`${String(env.PC_ORIGIN).replace(/\/$/, '')}${path}`, {
      method, body: json !== undefined ? JSON.stringify(json) : bytes,
      headers: { Authorization: `Bearer ${env.PC_KEY}`, 'User-Agent': AGENT, ...(json !== undefined ? { 'Content-Type': 'application/json' } : bytes ? { 'Content-Type': type || 'image/jpeg' } : {}) },
    });
  } catch { throw new PcError('Puppy Connection could not be reached. It will be tried again.', 0); }
  const data = j(await res.text(), null);
  if (!res.ok) throw new PcError(res.status === 401 ? 'Puppy Connection did not accept this kennel\u2019s key. Ask Alex to check it.' : (data && data.error) || `Puppy Connection answered ${res.status}.`, res.status, data);
  return data || {};
}

/** A photo's bytes: the upload as it arrived, or else the JPEG the site serves. Throws when the site did not answer, so it is tried again. */
async function photoBytes(env, folder, stem, cost) {
  const obj = env.FILES ? await env.FILES.get(`pending/${folder}/${stem}.jpg`) : null;
  if (obj) return obj.arrayBuffer();
  cost.n -= 1;
  const res = await fetch(`${site(env)}/img/${folder}/${stem}.jpg`, { headers: { 'User-Agent': AGENT } });
  if (res.status >= 500) throw new Error('the site did not answer');
  const bytes = await res.arrayBuffer();
  return res.ok && /^image\/jpeg/.test(res.headers.get('Content-Type') || '') ? bytes : null;
}

/** A health record's PDF, from this site. */
async function recordBytes(env, path, cost) {
  cost.n -= 1;
  const res = await fetch(`${site(env)}/${path}`, { headers: { 'User-Agent': AGENT } });
  if (res.status >= 500) throw new Error('the site did not answer');
  const bytes = await res.arrayBuffer();
  return res.ok && /^application\/pdf/.test(res.headers.get('Content-Type') || '') ? bytes : null;
}

const setRow = (env, id, f) => db(env).run(`UPDATE pc_listings SET ${Object.keys(f).map((k) => `${k} = ?`).join(', ')} WHERE source_id = ?`, [...Object.values(f), id]);

/** The next part of one listing. Answers { done } and, when Puppy Connection did not take it, { stop } with why. */
async function workOne(env, b, row, until) {
  const p = b.find(row.source_id);
  const first = !row.pc_id;
  const why = p ? (first ? cannotList(b, p) : null) : 'This puppy is no longer in the editor.';
  if (why) { await setRow(env, row.source_id, { state: 'failed', error: why, checked_at: NOW() }); return { done: true }; }
  const src = encodeURIComponent(row.source_id);
  const was = j(row.pc_state_json, {});
  const before = j(row.sent_json, {});
  const body = payload(env, b, p);
  // The status sent last, so Puppy Connection undoes only what this editor set there.
  if (!first) body.was = was.sent || 'available';
  // And the description sent last, so words someone changed there are never written over.
  body.description_was = was.about || null;
  let state;
  until.n -= 1;
  try { state = await pc(env, 'PUT', `/api/auto/puppies/${src}`, { json: body }); } catch (err) {
    if (again(err)) { await setRow(env, row.source_id, { error: err.message, checked_at: NOW() }); return { done: false, stop: err.message }; }
    // Refused, or removed there. Nothing more is sent for it until it changes here.
    await setRow(env, row.source_id, { state: 'failed', error: err.message, checked_at: NOW(), sent_json: print(env, b, p) });
    return { done: true };
  }
  const max = state.max_photos || 15;
  const notes = []; let unread = 0; let left = 0; let full = false;
  const linked = !!state.linked || !!was.linked;
  const fresh = row.state !== 'listed' && !linked;
  // A listing typed in by hand already has its photos, so the ones this puppy had when the two were joined
  // are never sent, and only photos added afterward are.
  const skipped = state.linked ? p.photos : (was.skip || []);
  const have = new Set((state.photos || []).map((x) => x.source_id).filter(Boolean));
  const list = p.page_photos;
  const unsent = (fresh ? list.slice(0, max) : list).map((stem, at) => ({ stem, at })).filter((x) => !have.has(x.stem) && !skipped.includes(x.stem));
  const want = unsent.slice(0, Math.max(0, max - (state.photos || []).length)).map((x, i) => ({ stem: x.stem, at: fresh ? x.at : (state.next_position || 0) + i }));
  const queue = want.slice();
  const send = async () => {
    while (queue.length && !full) {
      if (over(until)) { left += queue.length; queue.length = 0; return; }
      const { stem, at } = queue.shift();
      // The whole cost is set aside first and the rest given back, so photos in flight cannot pass the limit together.
      until.n -= FILE_COST; const own = { n: FILE_COST };
      try {
        const bytes = await photoBytes(env, 'puppies', stem, own);
        if (!bytes) { unread += 1; continue; }
        const f = p.focus && p.focus[stem];
        own.n -= 1;
        const r = await pc(env, 'POST', `/api/auto/puppies/${src}/photos?source=${encodeURIComponent(stem)}&at=${at}${f ? `&fx=${f[0] / 100}&fy=${f[1] / 100}` : ''}`, { bytes });
        state.photos = [...(state.photos || []), { source_id: stem, quality: r.quality, messages: r.messages || [] }];
      } catch (err) {
        if (err.data && err.data.full) full = true; else if (again(err)) left += 1; else notes.push(`A photo was not accepted: ${err.message}`);
      } finally { until.n += own.n; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, want.length) }, send));
  if (unread) notes.push(`${unread === 1 ? 'One photo' : `${unread} photos`} could not be read, so ${unread === 1 ? 'it was' : 'they were'} not sent.`);
  const missed = fresh ? 0 : unsent.length - want.length;
  if (missed) notes.push(`${missed === 1 ? 'One new photo was' : `${missed} new photos were`} not sent, because Puppy Connection takes ${max} photos for each puppy and this listing is full.`);

  // The order follows the editor when the photos changed here. A price change leaves the order there alone.
  if (!fresh && !left && !state.linked && before.photos && JSON.stringify(before.photos) !== JSON.stringify(list)) {
    const there = new Set((state.photos || []).map((x) => x.source_id).filter(Boolean));
    const held = list.findIndex((s) => skipped.includes(s));
    const lead = list.filter((s, i) => there.has(s) && (held < 0 || i < held));
    const tail = list.filter((s, i) => there.has(s) && held >= 0 && i > held);
    if (there.size && until.n < 1) left += 1;
    else if (there.size) {
      until.n -= 1;
      try { await pc(env, 'POST', `/api/auto/puppies/${src}/order`, { json: { first: lead, last: tail } }); } catch (err) {
        if (again(err)) left += 1; else notes.push(`The photo order was not carried over: ${err.message}`);
      }
    }
  }
  // A mom or dad Puppy Connection did not have yet gets a photo and the health records this site shows, once.
  const l = b.litters.get(p.litter);
  for (const [side, d] of [[state.mom, b.adults.get(l.dam)], [state.dad, b.adults.get(l.sire)]]) {
    if (!side || !side.from_editor || !d || row.state === 'listed') continue;
    const to = `/api/auto/parents/${encodeURIComponent(side.id)}`;
    const jobs = side.has_photo || !d.photo ? [] : [['photo', () => photoBytes(env, 'dogs', d.photo, until), `${to}/photo`]];
    for (const [title, u] of papers(d)) {
      if (!(side.documents || []).includes(u)) jobs.push(['health record', () => recordBytes(env, u, until), `${to}/documents?source=${encodeURIComponent(u)}&title=${encodeURIComponent(title.replace(/\s*\(PDF\)$/i, ''))}`, 'application/pdf']);
    }
    for (const [what, file, path, type] of jobs) {
      if (over(until)) { left += 1; continue; }
      try {
        const bytes = await file();
        if (!bytes) { notes.push(`${d.name}\u2019s ${what} could not be read, so it was not sent.`); continue; }
        until.n -= 1;
        await pc(env, 'POST', path, { bytes, type });
      } catch (err) {
        if (again(err)) left += 1; else notes.push(`${d.name}\u2019s ${what} was not accepted: ${err.message}`);
      }
    }
  }
  const back = (state.photos || []).filter((x) => x.quality === 'sent_back' || x.quality === 'review');
  if (back.length) notes.push(`${back.length === 1 ? 'One photo was' : `${back.length} photos were`} sent back by Puppy Connection\u2019s photo check: ${[...new Set(back.flatMap((x) => x.messages || []))].join(' ')}`.trim());

  let done = left === 0;
  // Once everything has arrived, ask for it to go up. It does at once where Puppy Connection lists this kennel
  // free or its plan has room, and otherwise waits for its payment.
  if (done && fresh && state.publication_state === 'draft') {
    until.n -= 1;
    try {
      const r = await pc(env, 'POST', `/api/auto/puppies/${src}/publish`, { json: {} });
      Object.assign(state, { publication_state: r.publication_state, payment_state: r.payment_state, is_public: r.is_public, url: r.url, blocked: r.blocked });
      if (r.reason === 'at_limit') notes.push('Every place on your Puppy Connection plan is in use, so this listing waits for a single listing payment.');
      else if (r.reason === 'past_due') notes.push('Your last Puppy Connection plan payment did not go through, so this listing waits until the card is updated there.');
      else if (r.reason === 'not_ready') notes.push(`Puppy Connection could not put this listing up yet: ${(r.problems || []).map((x) => x.reason).join(' ') || r.blocked || 'it needs a look there.'}`);
    } catch (err) { if (again(err)) done = false; }
  }
  await setRow(env, row.source_id, {
    pc_id: state.id, state: done ? 'listed' : 'sending', error: notes.join(' ') || null, checked_at: NOW(),
    pc_state_json: JSON.stringify({ ...theirs(state), linked, sent: body.availability, about: body.description, ...(skipped.length ? { skip: skipped } : {}) }),
    ...(done ? { sent_json: print(env, b, p), sent_at: NOW() } : {}),
  });
  if (first) await audit(env, { file: 'puppies', key: p.slug, action: 'pc-list', detail: linked ? 'joined to the listing already on Puppy Connection' : 'sent to Puppy Connection', actor: row.queued_by });
  return { done };
}
const theirs = (s) => ({ publication_state: s.publication_state, payment_state: s.payment_state, availability: s.availability, is_public: !!s.is_public, url: s.url || null, hold: s.hold || null, blocked: s.blocked || null });

/**
 * The minute timer. It reads two rows, and does more only when something was saved since it last looked or a
 * send is unfinished. Answers { did, problem } where problem is why Puppy Connection did not take a send.
 */
export async function pcTick(env) {
  if (!pcOn(env)) return { did: 'off' };
  const d = db(env);
  const [seen] = await d.all('SELECT seen_audit_id, busy FROM pc_sync WHERE id = 1');
  const [latest] = await d.all(`SELECT coalesce(max(id), 0) AS id FROM audit WHERE action NOT IN ${OWN}`);
  if (seen && latest.id <= seen.seen_audit_id && !seen.busy) return { did: 'nothing' };
  const rows = await d.all("SELECT * FROM pc_listings ORDER BY state = 'listed', queued_at, source_id");
  const until = { at: Date.now() + ROUND_MS, n: ROUND_SENDS };
  const b = rows.length ? await book(env) : null;
  let left = 0; let worked = 0; let problem = null;
  for (const row of rows) {
    if (row.state === 'failed' && !row.pc_id) continue;          // waits for Hope to press List again
    const p = b.find(row.source_id);
    if (row.pc_id && row.state !== 'sending' && (!p || p.off || print(env, b, p) === row.sent_json)) continue;
    if (problem || worked >= ROUND_LISTINGS || over(until)) { left += 1; continue; }
    worked += 1;
    const r = await workOne(env, b, row, until);
    if (!r.done) left += 1;
    if (r.stop) problem = r.stop;                                // not answering, so the rest wait for the next minute
  }
  await d.run(`INSERT INTO pc_sync (id, seen_audit_id, busy) VALUES (1, ?1, ?2) ON CONFLICT(id) DO UPDATE SET seen_audit_id = ?1, busy = ?2`, [latest.id, left ? 1 : 0]);
  return { did: worked ? 'carried' : 'nothing', worked, left, problem };
}

// ---- the panel -------------------------------------------------------------------------------

function words(row, s) {
  if (row.state === 'failed') return ['bad', row.pc_id ? 'Needs a look' : 'Not sent'];
  if (row.state !== 'listed') return ['busy', 'Sending'];
  if (s.availability === 'placed') return ['done', 'Marked adopted there'];
  if (s.hold) return ['bad', 'Paused by Puppy Connection'];
  if (s.is_public) return ['live', s.availability === 'pending' ? 'Live, marked Pending' : 'Live'];
  if (s.publication_state === 'draft' && s.payment_state === 'unpaid') return ['pay', 'Waiting for payment'];
  return ['busy', 'Sent, not showing yet'];
}

/** Where each of these puppies stands. Asks Puppy Connection once, so the answer is what is there now. */
export async function pcLook(env, keys) {
  if (!pcOn(env)) return { on: false, rows: [] };
  const b = await book(env);
  const listings = await db(env).all('SELECT * FROM pc_listings');
  const out = { on: true, rows: [], note: null, fee: null, plan: null, free: false };
  let there = null;
  try {
    there = await pc(env, 'GET', '/api/auto/listings');
    out.fee = there.fee_cents ?? null;
    out.plan = there.plan || null;
    out.free = there.free === true;
  } catch (err) { out.note = err.message; }
  for (const key of keys.slice(0, 40)) {
    const p = b.puppies.get(key);
    if (!p) continue;
    const row = listingOf(listings, p);
    const live = there && row && there.puppies.find((x) => x.source_id === row.source_id);
    const s = { ...j(row && row.pc_state_json, {}), ...(live ? { ...theirs(live), blocked: j(row.pc_state_json, {}).blocked } : {}) };
    // Typed in there by hand: the same name in a litter born the same day.
    const born = (b.litters.get(p.litter) || {}).born;
    const hand = !row && there ? there.puppies.filter((x) => !x.source_id && String(x.name).trim().toLowerCase() === p.name.toLowerCase() && x.born_on === born) : [];
    const gone = !!(there && row && row.pc_id && !live);
    const why = cannotList(b, p);
    const [state, say] = row ? (gone ? ['bad', 'Taken off Puppy Connection'] : words(row, s)) : ['none', hand.length === 1 ? 'Listed there by hand' : 'Not listed'];
    out.rows.push({
      key, name: p.name, photo: p.page_photos[0] || null, state, say, hand: hand.length === 1,
      can: !why && (!row || (row.state === 'failed' && !row.pc_id)), why: row && row.pc_id ? null : why,
      note: row ? row.error || (s.is_public ? null : s.blocked) || null : null, url: (row ? s.url : hand[0] && hand[0].url) || null, stop: !!row,
    });
  }
  return out;
}

/** Queue these puppies. Each is checked again here, so an old screen cannot list one that changed. */
export async function pcList(env, keys, actor) {
  if (!pcOn(env)) throw new HttpError(409, 'Listing on Puppy Connection is not switched on yet.');
  if (!Array.isArray(keys) || !keys.length || keys.length > 20) throw new HttpError(400, 'Choose up to 20 puppies.');
  const b = await book(env);
  const listings = await db(env).all('SELECT * FROM pc_listings');
  const ops = []; const refused = [];
  for (const key of [...new Set(keys.map(String))]) {
    const p = b.puppies.get(key);
    const why = p ? cannotList(b, p) : 'That puppy is not here any more.';
    if (why) { refused.push({ name: p ? p.name : key, why }); continue; }
    const row = listingOf(listings, p);
    if (row && (row.pc_id || row.state !== 'failed')) continue;
    ops.push([`INSERT INTO pc_listings (source_id, state, queued_at, queued_by) VALUES (?1, 'queued', ?2, ?3)
      ON CONFLICT(source_id) DO UPDATE SET state = 'queued', error = NULL, queued_at = ?2, queued_by = ?3 WHERE pc_id IS NULL`, [row ? row.source_id : key, NOW(), actor]]);
  }
  if (!ops.length && refused.length) throw new HttpError(400, `${refused[0].name}: ${refused[0].why}`);
  if (ops.length) await db(env).batch([...ops, ['INSERT INTO pc_sync (id, seen_audit_id, busy) VALUES (1, 0, 1) ON CONFLICT(id) DO UPDATE SET busy = 1', []]]);
  return { queued: ops.length, refused };
}

/** Stop following a listing, which leaves it there as it is, or with `remove` take it down, which cannot be undone. */
export async function pcStop(env, key, remove, actor) {
  if (!pcOn(env)) throw new HttpError(409, 'Listing on Puppy Connection is not switched on yet.');
  const p = (await book(env)).puppies.get(String(key));
  const row = p && listingOf(await db(env).all('SELECT * FROM pc_listings'), p);
  if (!row) throw new HttpError(404, 'This puppy is not listed from here.');
  if (row.state === 'sending' && Date.now() - Date.parse(row.checked_at || 0) < 60000) throw new HttpError(409, `${p.name} is being sent right now. Try again in a minute.`);
  try { await pc(env, 'POST', `/api/auto/puppies/${encodeURIComponent(row.source_id)}/unlist`, { json: { remove: !!remove } }); } catch (err) {
    if (err.status !== 404 && err.status !== 409) throw new HttpError(502, err.message);   // not there under this id, so nothing to let go of
  }
  await db(env).run('DELETE FROM pc_listings WHERE source_id = ?', [row.source_id]);
  await audit(env, { file: 'puppies', key: p.slug, action: 'pc-unlist', detail: remove ? 'taken off Puppy Connection' : 'no longer kept up to date on Puppy Connection', actor });
}

/** Puppy Connection's own payment page for the listings that are waiting for payment. */
export async function pcPay(env) {
  if (!pcOn(env)) throw new HttpError(409, 'Listing on Puppy Connection is not switched on yet.');
  try { const r = await pc(env, 'POST', '/api/auto/checkout', { json: {} }); return { url: r.url, count: r.count, total: r.total_cents, free: r.free === true }; } catch (err) {
    const f = (err.data && err.data.problems || [])[0];
    throw new HttpError(err.status === 400 ? 400 : 502, `${err.message}${f ? ` ${f.puppy}: ${f.reason}` : ''}`);
  }
}
