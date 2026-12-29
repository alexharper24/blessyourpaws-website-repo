// The rules that keep an owner's edit from breaking the site, one function per save.
//
// Every edit is a merge into the stored record: a key that exists keeps its place, so the
// export keeps the file's key order without a shape table. core.js does the writing.

import { FILES } from '../lib/files.mjs';
import { breedOf } from '../lib/links.mjs';
import { changeWords } from '../lib/words.mjs';
import { andList, breedNeeds, breedOfPair, daysBetween, factOf, goHome, litterClash, longDate, plainStory } from '../public/rules.js';
import {
  NOW, all, already, audit, blank, clean, commit, db, differing, dollars, getRecord, isoDate, longText, merge, money, slugify, spot, text,
} from './core.js';
import { HttpError } from './http.js';

export { NOW, all, audit, db, getRecord, FILES };

export const STATUSES = ['available', 'reserved', 'adopted'];
export const SEXES = ['Boy', 'Girl'];
const PLACEHOLDER = /^(Boy|Girl) \d+$/;
// Slugs the site already uses for something else, so a new dog can never take one.
const RESERVED_SLUGS = new Set(['elowen', 'malcolm', 'griffin', 'mira', 'troy', 'bip-finch', 'cavalier-sire', 'litter', 'eden-poster',
  'index', 'puppies', 'parents', 'gallery', 'contact', 'apply', 'waitlist', 'sign']);

const no = (msg, code = 400) => { throw new HttpError(code, msg); };

export async function getPersonByEmail(env, email) {
  if (!email) return null;
  const rows = await db(env).all('SELECT * FROM people WHERE email = ? COLLATE NOCASE', [email]);
  return rows[0] || null;
}

/** One record changed, with its history line in plain words. */
function save(env, file, cur, ch, body, actor, action = 'save', extra = {}) {
  const diff = differing(cur.doc, ch);
  if (!Object.keys(diff).length && !extra.ops) return cur;
  const doc = merge(cur.doc, diff);
  return commit(env, [
    { save: file, key: cur.key, doc, version: Number(body.version), action, detail: extra.detail || changeWords(file, cur.doc, doc).join('; '), newKey: extra.newKey, last: extra.last },
    ...(extra.ops || []),
  ], actor);
}

/** An address nobody has used. Photos of puppies, parents and litters share one folder of sizes,
 *  so a dad called Samuel and a puppy called Samuel must not both be `samuel`. */
async function freeSlug(env, base, also = [], known = null) {
  if (!base) no('That name needs at least one letter.');
  const taken = new Set([...(known || await takenSlugs(env)), ...also]);
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}
async function takenSlugs(env) {
  const rows = await db(env).all("SELECT file, key, json_extract(doc, '$.former') AS former FROM records WHERE file IN ('puppies', 'adults', 'litters')");
  const taken = new Set(RESERVED_SLUGS);
  for (const r of rows) { taken.add(r.key); for (const f of JSON.parse(r.former || '[]')) taken.add(f); }
  for (const r of await db(env).all('SELECT DISTINCT owner_key FROM uploads')) taken.add(r.owner_key);
  return taken;
}

// ---- settings ------------------------------------------------------------------------------

const DEFAULTS = { go_home_weeks: 8 };

export async function getSettings(env) {
  const out = { ...DEFAULTS };
  for (const r of await db(env).all('SELECT name, value FROM settings')) if (r.name in DEFAULTS) out[r.name] = JSON.parse(r.value);
  return out;
}

export async function updateSettings(env, body, actor) {
  const n = Number(body.go_home_weeks);
  if (blank(body.go_home_weeks) || !Number.isInteger(n) || n < 7 || n > 16) no('Weeks before going home should be a whole number from 7 to 16.');
  const cur = await getSettings(env);
  if (n !== cur.go_home_weeks) {
    await db(env).run(
      'INSERT INTO settings (name, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by',
      ['go_home_weeks', JSON.stringify(n), NOW(), actor]);
    await audit(env, { action: 'settings', detail: `Puppies go home at ${n} weeks, was ${cur.go_home_weeks}`, actor });
  }
  return getSettings(env);
}

// ---- puppies -------------------------------------------------------------------------------

/** Stems a record may name: photos it already has, and photos uploaded for it. */
async function ownedStems(env, file, key, have) {
  const rows = await db(env).all('SELECT stem FROM uploads WHERE owner_file = ? AND owner_key = ?', [file, key]);
  return new Set([...have.filter(Boolean), ...rows.map((r) => r.stem)]);
}

function photoFields(body, doc, owned) {
  const photos = 'photos' in body ? body.photos : doc.photos;
  const page = 'page_photos' in body ? body.page_photos : doc.page_photos;
  if (!Array.isArray(photos) || !Array.isArray(page)) no('Photos should be a list.');
  if (photos.some((p) => !owned.has(p))) no('A photo there does not belong to this puppy.');
  if (new Set(photos).size !== photos.length) no('A photo is listed twice.');
  // Nothing is ever removed: every photo the puppy had stays in its gallery list.
  for (const p of doc.photos) if (!photos.includes(p)) no('Photos cannot be removed, only hidden from the puppy page.');
  if (page.some((p) => !photos.includes(p))) no('The page can only show this puppy\'s own photos.');
  if (new Set(page).size !== page.length) no('A photo is shown twice.');
  if (photos.length && !page.length) no('Keep at least one photo on the puppy page.');
  return { photos, page_photos: page };
}

/** A puppy's own two prices: both, or neither to use the litter's. */
function ownPrice(body, deposit) {
  if (blank(body.price) && blank(body.cash_price)) return { price: undefined, cash_price: undefined };
  if (blank(body.price) || blank(body.cash_price)) no('Give this puppy both a price and a cash price, or leave both blank to use the litter\'s.');
  const m = money({ price: body.price, cash_price: body.cash_price }, { deposit });
  return { price: m.price, cash_price: m.cash_price };
}

function oneOf(v, list, msg) { if (!list.includes(v)) no(msg); return v; }

async function sameName(env, litter, name, not) {
  const same = (await all(env, 'puppies')).find((p) => p.doc.litter === litter && !p.doc.off && p.key !== not && p.doc.name.toLowerCase() === name.toLowerCase());
  if (same) no(`There is already a puppy called ${same.doc.name} in this litter.`);
}

/** Text that keeps its line breaks, one blank line at most between paragraphs. */
function paragraphs(v, label, max, was) {
  if (v === was) return was;
  if (typeof v !== 'string') no(`${label} should be text.`);
  const t = v.split(/\r?\n/).map((s) => text(s, label, max)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length > max) no(`${label} is longer than ${max} characters.`);
  return t;
}

export async function updatePuppy(env, slug, body, actor) {
  const cur = await getRecord(env, 'puppies', slug);
  const d = cur.doc;
  if (body.remove) {
    if (d.off) no(`${d.name} is already off the list.`);
    // One that has had photos keeps its record and its photos, so it can come back. The site is
    // built without it, and its page sends people to the list (scaffold.py, REMOVED).
    if (d.photos.length) return save(env, 'puppies', cur, { off: true }, body, actor, 'off');
    return commit(env, [{ remove: 'puppies', key: slug, version: Number(body.version), action: 'remove-puppy', detail: `${d.name}, added by mistake` }], actor);
  }
  if (body.restore) {
    if (!d.off) no(`${d.name} is already on the list.`);
    await sameName(env, d.litter, d.name, slug);
    return save(env, 'puppies', cur, { off: undefined }, body, actor, 'unretire');
  }
  if (d.off) no(`${d.name} was taken off the list. Bring ${d.name} back first, from the litter.`);
  const ch = {};
  if ('name' in body) {
    ch.name = text(body.name, 'Name', 40, { required: true, was: d.name });
    if (ch.name !== d.name) await sameName(env, d.litter, ch.name, slug);
  }
  if ('sex' in body) ch.sex = oneOf(body.sex, SEXES, 'Sex should be Boy or Girl.');
  // A puppy named in a batch may not have a color yet, but one that has a color keeps one.
  if ('color' in body) ch.color = text(body.color, 'Color', 60, { required: !!d.color, was: d.color });
  if ('note' in body) ch.note = text(body.note, 'Note', 200, { was: d.note });
  // Under About on the puppy's page, and the description of its listing on Puppy Connection.
  if ('about' in body) ch.about = paragraphs(body.about, 'Description', 1500, d.about || '') || undefined;
  if ('price' in body || 'cash_price' in body) {
    Object.assign(ch, ownPrice(body, (await getRecord(env, 'litters', d.litter)).doc.deposit));
  }
  if ('status' in body) ch.status = oneOf(body.status, STATUSES, 'That is not a status.');
  if (ch.status && ch.status !== d.status && ch.status !== 'adopted' && (await getRecord(env, 'litters', d.litter)).doc.status === 'past') {
    no(`${d.name}'s litter is in past litters. Bring the litter back first.`);
  }
  if ('photos' in body || 'page_photos' in body) Object.assign(ch, photoFields(body, d, await ownedStems(env, 'puppies', slug, d.photos)));
  if ('focus' in body) {
    const f = {};
    for (const [stem, at] of Object.entries(body.focus || {})) if ((ch.photos || d.photos).includes(stem)) f[stem] = spot(at);
    ch.focus = Object.keys(f).length ? f : undefined;
  }
  if ('video' in body && (body.video || null) !== (d.video || null)) {
    if (!body.video) ch.video = undefined;
    else {
      const [v] = await db(env).all('SELECT name FROM videos WHERE name = ? AND owner_key IN (SELECT value FROM json_each(?))', [String(body.video), JSON.stringify([slug, ...(d.former || [])])]);
      if (!v) no('That video does not belong to this puppy.');
      ch.video = v.name;
    }
  }
  const extra = {};
  // "Boy 1" gets a real name: the page address follows it, and the old one sends people on.
  if (ch.name && PLACEHOLDER.test(d.name) && !PLACEHOLDER.test(ch.name)) {
    const to = await freeSlug(env, slugify(ch.name));
    ch.slug = to;
    ch.former = [...(d.former || []), slug];
    extra.newKey = to;
    extra.ops = [{ sql: "UPDATE uploads SET owner_key = ? WHERE owner_file = 'puppies' AND owner_key = ?", params: [to, slug] }];
  }
  return save(env, 'puppies', cur, ch, body, actor, 'status' in ch && ch.status !== d.status ? 'status' : 'save', extra);
}

function puppyDoc(slug, litter, f) {
  return { slug, litter, name: f.name, sex: f.sex, color: f.color, note: f.note || '', status: f.status || 'available', photos: [], page_photos: [] };
}

/** Add a puppy to a litter, or start the litter with it. Both are saved, or neither. */
export async function createPuppy(env, body, actor) {
  const before = await already(env, body.once);
  if (before) return before;
  const f = {
    name: text(body.name, 'Name', 40, { required: true }),
    sex: oneOf(body.sex, SEXES, 'Sex should be Boy or Girl.'),
    color: text(body.color, 'Color', 60, { required: true }),
    note: text(body.note, 'Note', 200),
    status: 'status' in body ? oneOf(body.status, STATUSES, 'That is not a status.') : 'available',
  };
  let litter; let started = null; let own = {};
  if (body.new_litter) {
    const l = await planLitter(env, body.new_litter);
    litter = l.joined || { key: l.doc.slug, doc: l.doc };
    if (!l.joined) started = l.doc;
    // Prices typed for a litter that turns out to be here already are this puppy's own.
    else {
      const n = body.new_litter;
      const m = money(n, litter.doc);
      if (m.price !== litter.doc.price || m.cash_price !== litter.doc.cash_price) own = ownPrice(m, litter.doc.deposit);
    }
  } else {
    litter = await getRecord(env, 'litters', text(body.litter, 'Litter', 80, { required: true }));
    if (litter.doc.status !== 'current') no('New puppies go in a current litter.');
    own = ownPrice(body, litter.doc.deposit);
  }
  if (!started) await sameName(env, litter.key, f.name);
  const slug = await freeSlug(env, slugify(f.name), started ? [started.slug] : []);
  const doc = merge(puppyDoc(slug, litter.key, f), own);
  const ops = [{ add: 'puppies', key: slug, doc, action: 'add-puppy', detail: `${f.name}, ${f.color}` }];
  if (started) ops.unshift({ add: 'litters', key: started.slug, doc: started, action: 'add-litter', detail: `started with ${f.name}` });
  const rec = await commit(env, ops, actor, { once: body.once, main: ops.length - 1 });
  return { ...rec, started: !!started };
}

/** Name the puppies: a whole litter in one save. An empty name becomes "Boy 1" until she has one. */
export async function addPuppies(env, slug, body, actor) {
  const before = await already(env, body.once);
  if (before) return { added: 0, again: true };
  const litter = await getRecord(env, 'litters', slug);
  if (litter.doc.status !== 'current') no('New puppies go in a current litter.');
  const rows = body.rows;
  if (!Array.isArray(rows) || !rows.length) no('Add at least one puppy.');
  if (rows.length > 16) no('That is more than 16 puppies. Check the count.');
  const here = (await all(env, 'puppies')).filter((p) => p.doc.litter === slug && !p.doc.off);
  // Named from two phones at once, an unnamed litter would come out twice over.
  if (Number.isInteger(body.had) && body.had !== here.length) no('Puppies were added to this litter since you opened this. Close it and check the litter first.', 409);
  const names = new Set(here.map((p) => p.doc.name.toLowerCase()));
  const used = [];
  const known = await takenSlugs(env);
  const ops = [];
  for (const r of rows) {
    const sex = oneOf(r.sex, SEXES, 'Choose boy or girl for each puppy.');
    let name = text(r.name, 'Name', 40);
    if (!name) for (let n = 1; !name; n += 1) if (!names.has(`${sex} ${n}`.toLowerCase())) name = `${sex} ${n}`;
    if (names.has(name.toLowerCase())) no(`Two puppies in this litter are called ${name}.`);
    names.add(name.toLowerCase());
    const key = await freeSlug(env, slugify(name), used, known);
    used.push(key);
    const color = text(r.color, 'Color', 60);
    ops.push({ add: 'puppies', key, doc: puppyDoc(key, slug, { name, sex, color }), action: 'add-puppy', detail: [name, color].filter(Boolean).join(', ') });
  }
  const added = ops.length;
  // The same check inside the save, for two that arrive together. once.file cannot be empty.
  ops.unshift({ sql: "INSERT INTO once (id, file, key, created_at) SELECT 'stale', NULL, '', '' WHERE (SELECT count(*) FROM records WHERE file = 'puppies' AND json_extract(doc, '$.litter') = ?) <> ?", params: [slug, here.length] });
  const r = await commit(env, ops, actor, { once: body.once, main: 1 });
  return r.again ? { added: 0, again: true } : { added, keys: used };
}

// ---- litters -------------------------------------------------------------------------------

const a_an = (words) => `${/^[aeio]/i.test(words) ? 'an' : 'a'} ${words}`;
const phraseOf = (dam, sire) => [dam, sire].map((a) => `${a.name}, ${a.outside_stud ? a_an(a.breed) : `our ${a.breed}`}`).join(', and ');
const today = () => NOW().slice(0, 10);

function bornDate(v) {
  const born = isoDate(v, 'Born');
  // A day of slack, because the clock here is ahead of Indiana's.
  if (daysBetween(today(), born) > 1) no('Born is in the future. Start the litter as expected, with a due date, and record the birth when they arrive.');
  if (daysBetween(born, today()) > 730) no('Born is more than two years ago. Check the year.');
  return born;
}
function dueDate(v) {
  const due = isoDate(v, 'Due');
  const off = daysBetween(today(), due);
  if (off < -21 || off > 200) no('Due should be within the next few months. Check the date.');
  return due;
}
function homeDate(v, born) {
  const home = isoDate(v, 'Can go home');
  if (home < born) no('Can go home should be after Born.');
  if (daysBetween(born, home) > 365) no('Can go home is more than a year after Born. Check the date.');
  return home;
}

/** The breed of a new litter: the one chosen, else what these parents make, else the only active
 *  one. Anything less certain is asked rather than guessed. */
function breedFor(body, dam, sire, breeds, litters) {
  if (!blank(body.breed)) {
    const b = breeds.find((x) => x.slug === body.breed);
    if (!b || b.status === 'hidden') no('Choose a breed that is on the site or coming soon.');
    return b;
  }
  const b = breedOfPair(dam, sire, breeds, litters);
  if (b && b.status === 'hidden') no(`${dam.name} and ${sire.name} make a ${b.name}, and that breed is hidden. Turn it on in Breeds first.`);
  if (!b) no('Choose which breed this litter is.');
  return b;
}

/** A new litter ready to save, or the one these dates and parents already belong to. */
async function planLitter(env, body) {
  const adults = Object.fromEntries((await all(env, 'adults')).map((a) => [a.key, a.doc]));
  const pick = (k) => (typeof body[k] === 'string' ? adults[body[k]] : null);
  const dam = pick('dam');
  const sire = pick('sire');
  if (!dam || dam.role !== 'Mom') no('Choose the mom from the parents on the site.');
  if (!sire || sire.role !== 'Dad') no('Choose the dad from the parents on the site.');
  for (const a of [dam, sire]) if (a.status === 'hidden') no(`${a.name} is hidden from the site, so choose another parent.`);
  const rows = await all(env, 'litters');
  const litters = rows.map((l) => l.doc);
  const pair = `${dam.name} and ${sire.name}`;
  const expecting = blank(body.born) && !blank(body.due);
  const born = expecting ? null : bornDate(body.born);
  const due = expecting ? dueDate(body.due) : null;
  if (expecting) {
    const other = litters.find((l) => l.status === 'expecting' && l.dam === body.dam);
    if (other) no(`${dam.name} already has a litter expected ${longDate(other.due)}.`);
  } else {
    const c = litterClash(litters, { dam: body.dam, sire: body.sire, born });
    if (c && c.kind === 'join') return { joined: rows.find((r) => r.key === c.litter.slug) };
    if (c && c.kind === 'past') no(`${pair}'s litter born ${longDate(born)} is in past litters. Bring it back first.`);
    if (c && c.kind === 'expecting') no(`${dam.name} has a litter expected ${longDate(c.litter.due)}. Record that birth first, then add the puppies to it.`);
    if (c) no(`${dam.name} already has a litter born ${longDate(c.litter.born)}, too close to this one. Check the mom, the dad and the date.`);
  }
  const breeds = (await all(env, 'breeds')).map((b) => b.doc);
  const breed = breedFor(body, dam, sire, breeds, litters);
  // A new litter starts at its breed's newest prices, or the breed's usual ones for a first
  // litter, unless the form says otherwise.
  const prev = litters.filter((l) => l.status !== 'off' && breedOf(l, [breed])).pop() || breed;
  const m = money(body, Object.fromEntries(['price', 'cash_price', 'deposit'].map((k) => [k, prev[k] ?? undefined])));
  // What these same two parents had last time. Another pair's puppies say nothing about size.
  const same = litters.filter((l) => l.dam === body.dam && l.sire === body.sire && l.size).pop();
  const { go_home_weeks: weeks } = await getSettings(env);
  const doc = {
    slug: await freeSlug(env, `${body.dam}-${body.sire}-${(born || due).slice(0, 7)}`),
    breed: breed.slug,
    dam: body.dam,
    sire: body.sire,
    born,
    home: expecting ? null : blank(body.home) ? goHome(born, weeks) : homeDate(body.home, born),
    size: blank(body.size) ? (same ? same.size : '') : text(body.size, 'Expected adult size', 40),
    parents_phrase: text(body.parents_phrase || phraseOf(dam, sire), 'Parents sentence', 200, { required: true }),
    parents_short: text(body.parents_short || `${a_an(dam.breed)} mom and ${a_an(sire.breed)} dad`, 'Short parents line', 120, { required: true }),
    photo: null,   // none until one is added; the site shows the first puppy instead
    status: expecting ? 'expecting' : 'current',
    ...m,
  };
  if (expecting) doc.due = due;
  return { doc };
}

export async function createLitter(env, body, actor) {
  const before = await already(env, body.once);
  if (before) return before;
  const l = await planLitter(env, body);
  if (l.joined) return { ...l.joined, joined: true };
  return commit(env, [{ add: 'litters', key: l.doc.slug, doc: l.doc, action: 'add-litter',
    detail: l.doc.due ? `expected ${longDate(l.doc.due)}` : `born ${longDate(l.doc.born)}` }], actor, { once: body.once });
}

/** An expected litter has arrived. It joins the end of the list, where the newest litter goes. */
async function recordBirth(env, cur, body, actor) {
  const born = bornDate(body.born);
  if (Math.abs(daysBetween(cur.doc.due, born)) > 45) no(`That is a long way from the due date, ${longDate(cur.doc.due)}. Check the birth date, or change the due date first.`);
  const breed = (await all(env, 'breeds')).map((b) => b.doc).find((b) => breedOf(cur.doc, [b]));
  if (breed && breed.status === 'hidden') no(`${breed.plural || breed.name} are hidden. Turn the breed on in Breeds first.`);
  const rest = (await all(env, 'litters')).map((l) => l.doc).filter((l) => l.slug !== cur.key);
  const c = litterClash(rest, { dam: cur.doc.dam, sire: cur.doc.sire, born });
  if (c && c.kind !== 'expecting') no(`There is already a litter from that mom born ${longDate(c.litter.born)}. Check the date.`);
  const { go_home_weeks: weeks } = await getSettings(env);
  const ch = { born, home: blank(body.home) ? goHome(born, weeks) : homeDate(body.home, born), status: 'current', due: undefined };
  return save(env, 'litters', cur, ch, body, actor, 'birth', { last: true, detail: `born ${longDate(born)}` });
}

export async function updateLitter(env, slug, body, actor) {
  const cur = await getRecord(env, 'litters', slug);
  const d = cur.doc;
  if (body.birth) {
    // Pressed again after the answer was lost: it is done.
    if (d.status === 'current' && body.born === d.born) return cur;
    if (d.status !== 'expecting') no(`That birth is already recorded, on ${longDate(d.born)}.`);
    return recordBirth(env, cur, body, actor);
  }
  const ch = {};
  if (d.status === 'expecting' || d.status === 'off') {
    if ('due' in body) ch.due = dueDate(body.due);
  } else {
    if ('born' in body) ch.born = body.born === d.born ? d.born : bornDate(body.born);
    const born = ch.born || d.born;
    if ('home' in body && !blank(body.home)) ch.home = body.home === d.home && born === d.born ? d.home : homeDate(body.home, born);
    else if (born !== d.born || 'home' in body) ch.home = goHome(born, (await getSettings(env)).go_home_weeks);
    if (ch.born && ch.born !== d.born) {
      const rest = (await all(env, 'litters')).map((l) => l.doc).filter((l) => l.slug !== slug && l.status !== 'expecting');
      const c = litterClash(rest, { dam: d.dam, sire: d.sire, born });
      if (c) no(`There is already a litter from that mom born ${longDate(c.litter.born)}. Check the date.`);
    }
  }
  if ('size' in body) ch.size = text(body.size, 'Expected adult size', 40, { required: !!d.size, was: d.size });
  if ('parents_phrase' in body) ch.parents_phrase = text(body.parents_phrase, 'Parents sentence', 200, { required: true, was: d.parents_phrase });
  if ('parents_short' in body) ch.parents_short = text(body.parents_short, 'Short parents line', 120, { required: true, was: d.parents_short });
  if ('photo' in body && body.photo !== d.photo) {
    if (!(await ownedStems(env, 'litters', slug, [])).has(body.photo)) no('That photo does not belong to this litter.');
    ch.photo = body.photo;
    ch.photo_alt = text(body.photo_alt, 'Photo description', 140, { required: true });
  } else if ('photo_alt' in body && (body.photo_alt || d.photo_alt)) {
    ch.photo_alt = text(body.photo_alt, 'Photo description', 140, { required: true, was: d.photo_alt });
  }
  if ('price' in body || 'cash_price' in body || 'deposit' in body) Object.assign(ch, money(body, d));
  const pups = (await all(env, 'puppies')).filter((p) => p.doc.litter === slug && !p.doc.off);
  // The deposit is always the litter's, so it has to stay under each puppy's own cash price too.
  const deposit = ch.deposit || d.deposit;
  const low = body.clear_prices ? null : pups.find((p) => p.doc.cash_price && p.doc.status !== 'adopted' && deposit >= p.doc.cash_price);
  if (low && ch.deposit) no(`The deposit should be less than ${low.doc.name}'s cash price.`);
  let action = 'save';
  if ('status' in body && body.status !== d.status) {
    const ok = { current: ['past'], past: ['current'], expecting: ['off'], off: ['expecting'] }[d.status] || [];
    if (!ok.includes(body.status)) no(d.status === 'expecting' ? 'Record the birth first.' : 'That is not a litter status.');
    if (body.status === 'past') {
      const left = pups.filter((p) => p.doc.status !== 'adopted');
      if (left.length) no(`Every puppy needs to be adopted first. Still to go: ${left.map((p) => p.doc.name).join(', ')}.`);
      if (!pups.length) no('This litter has no puppies yet.');
    }
    ch.status = body.status;
    action = { past: 'retire', current: 'unretire', off: 'litter-off', expecting: 'litter-on' }[body.status];
  }
  // One new price for the whole litter: the separate prices on its puppies come off with it.
  const ops = body.clear_prices ? pups.filter((p) => 'price' in p.doc && p.doc.status !== 'adopted').map((p) => ({
    save: 'puppies', key: p.key, version: p.version, doc: merge(p.doc, { price: undefined, cash_price: undefined }),
    action: 'save', detail: 'price back to the litter\'s',
  })) : [];
  return save(env, 'litters', cur, ch, body, actor, action, ops.length ? { ops } : {});
}

// ---- parents -------------------------------------------------------------------------------

/** The story as she typed it, with the links it already had put back on the same words. */
function storyWith(cur, typed) {
  if (typed === cur || typed === plainStory(cur)) return cur;
  let out = text(typed, 'A few sentences', 1200);
  for (const [tag, words] of cur.matchAll(/<a [^>]*>([^<]+)<\/a>/g)) if (out.split(words).length === 2) out = out.replace(words, tag);
  return out;
}

/** The card facts, with one label set, added or left out when empty. */
function withFact(facts, label, value) {
  const at = facts.findIndex(([k]) => k === label);
  if (at >= 0) return value ? facts.map((f, i) => (i === at ? [label, value] : f)) : facts.filter((_, i) => i !== at);
  if (!value) return facts;
  const order = ['Weight', 'Color'];
  const n = label === 'Weight' ? 0 : facts.filter(([k]) => order.includes(k)).length;
  return [...facts.slice(0, n), [label, value], ...facts.slice(n)];
}

/** The parents page says the weight and color again in its health lines, so the two always agree. */
function weightLine(health, was, now) {
  const say = (a) => (factOf(a, 'Weight') ? `${[factOf(a, 'Weight'), factOf(a, 'Color').toLowerCase()].filter(Boolean).join(', ')}.` : '');
  if (say(was) === say(now)) return health;
  const at = health.findIndex(([k]) => k === 'Weight:');
  if (at < 0) { const n = health[0][0] === 'Registration:' ? 1 : 0; return say(now) ? [...health.slice(0, n), ['Weight:', say(now)], ...health.slice(n)] : health; }
  if (health[at][1] === say(was)) return say(now) ? health.map((h, i) => (i === at ? ['Weight:', say(now)] : h)) : health.filter((_, i) => i !== at);
  // Written another way: change only the words that changed.
  let v = health[at][1];
  for (const k of ['Weight', 'Color']) {
    const a = factOf(was, k); const b = factOf(now, k);
    if (a && b) v = v.includes(a) ? v.replace(a, b) : v.replace(a.toLowerCase(), b.toLowerCase());
  }
  return health.map((h, i) => (i === at ? ['Weight:', v] : h));
}

export async function updateAdult(env, slug, body, actor) {
  const cur = await getRecord(env, 'adults', slug);
  const d = cur.doc;
  const ch = {};
  if ('name' in body) ch.name = text(body.name, 'Name', 40, { required: true, was: d.name });
  if ('registered_name' in body) ch.registered_name = text(body.registered_name, 'Registered name', 80, { was: d.registered_name || '' }) || null;
  if ('breed' in body) {
    ch.breed = text(body.breed, 'Breed', 60, { required: true, was: d.breed });
    if (ch.breed !== d.breed) ch.card_breed = ch.breed;
  }
  if ('outside_stud' in body) ch.outside_stud = !!body.outside_stud;
  if ('status' in body && body.status !== d.status) {
    oneOf(body.status, ['active', 'retired'], 'That is not a status for a parent.');
    if (d.status === 'hidden') no('Ask Alex to bring this parent back.');
    ch.status = body.status;
  }
  if ('story' in body) {
    ch.story = storyWith(d.story, body.story || '');
    if (!ch.story && d.story) no('A few sentences cannot be empty.');
  }
  if ('facts' in body) {
    if (!Array.isArray(body.facts) || body.facts.length !== d.facts.length) no('The card facts keep their labels.');
    ch.facts = d.facts.map(([k, was], i) => [k, text(body.facts[i], k, 80, { required: true, was })]);
  }
  if ('health' in body) {
    if (!Array.isArray(body.health) || body.health.length !== d.health.length) no('The health lines keep their labels.');
    ch.health = d.health.map(([k, was], i) => [k, longText(body.health[i], k, 400, { was })]);
  }
  for (const [field, label] of [['weight', 'Weight'], ['color', 'Color']]) {
    if (!(field in body)) continue;
    const was = factOf(d, label);
    const now = text(body[field], label, 60, { was });
    if (now === was) continue;
    ch.facts = withFact(ch.facts || d.facts, label, now);
  }
  if (ch.facts && (ch.health || d.health).length) ch.health = weightLine(ch.health || d.health, d, { ...d, ...ch });
  if ('photo' in body && body.photo !== d.photo) {
    const ok = await ownedStems(env, 'adults', slug, [d.photo, ...(d.photo_history || [])]);
    if (!ok.has(body.photo)) no('That photo does not belong to this parent.');
    ch.photo = body.photo;
    ch.focus = undefined;   // it was the old photo's face
  }
  if ('focus' in body) ch.focus = body.focus ? spot(body.focus) : undefined;
  return save(env, 'adults', cur, ch, body, actor);
}

export async function createAdult(env, body, actor) {
  const before = await already(env, body.once);
  if (before) return before;
  const role = oneOf(body.role, ['Mom', 'Dad'], 'Choose mom or dad.');
  const name = text(body.name, 'Name', 40, { required: true });
  const breed = text(body.breed, 'Breed', 60, { required: true });
  const twin = (await all(env, 'adults')).find((a) => a.doc.role === role && a.doc.name.toLowerCase() === name.toLowerCase());
  if (twin) no(`${twin.doc.name} is already in Moms and dads${twin.doc.status === 'retired' ? ', retired. Bring them back instead' : ''}.`);
  const slug = await freeSlug(env, slugify(name));
  const doc = {
    slug, name, role, breed, card_breed: breed, photo: null,
    registered_name: text(body.registered_name, 'Registered name', 80) || null,
    facts: withFact(withFact([], 'Weight', text(body.weight, 'Weight', 60)), 'Color', text(body.color, 'Color', 60)),
    story: text(body.story, 'A few sentences', 1200),
    health: [], records: [], status: 'active', outside_stud: !!body.outside_stud,
  };
  return commit(env, [{ add: 'adults', key: slug, doc, action: 'add-parent', detail: `${role}, ${breed}` }], actor, { once: body.once });
}

// ---- breeds --------------------------------------------------------------------------------

function kitList(v) {
  if (!Array.isArray(v)) no('What goes home should be a list.');
  if (v.length > 20) no('That is more than 20 things.');
  const out = v.map((k) => text(k, 'What goes home', 80, { required: true }));
  if (new Set(out.map((k) => k.toLowerCase())).size !== out.length) no('Something is on the go-home list twice.');
  return out;
}

function breedFields(body, d = {}) {
  const ch = {};
  if ('name' in body) ch.name = text(body.name, 'Name', 50, { required: true, was: d.name });
  if ('plural' in body) ch.plural = text(body.plural, 'More than one', 60, { was: d.plural });
  if ('mix' in body) {
    const mix = (Array.isArray(body.mix) ? body.mix : []).map((m) => text(m, 'Parent breed', 60)).filter(Boolean);
    if (mix.length === 1) no('Fill in both parent breeds, or leave both empty.');
    ch.mix = mix.slice(0, 2);
  }
  for (const [k, label, min, max] of [['price', 'Price', 300, 20000], ['cash_price', 'Cash price', 300, 20000], ['deposit', 'Deposit', 50, 5000]]) {
    if (k in body) ch[k] = blank(body[k]) ? null : dollars(body[k], label, min, max);
  }
  if ('kit' in body) ch.kit = kitList(body.kit);
  if ('intro' in body) ch.intro = text(body.intro, 'What the breed page says', 600, { was: d.intro });
  if ('contact' in body) ch.contact = blank(body.contact) ? null : oneOf(body.contact, ['hope', 'joy'], 'Choose Hope or Joy.');
  const m = { ...d, ...ch };
  if (m.price && m.cash_price && m.cash_price > m.price) no('The cash price should not be more than the price.');
  if (m.cash_price && m.deposit && m.deposit >= m.cash_price) no('The deposit should be less than the cash price.');
  return ch;
}

export async function updateBreed(env, slug, body, actor) {
  const cur = await getRecord(env, 'breeds', slug);
  const d = cur.doc;
  const ch = breedFields(body, d);
  if (ch.name && ch.name !== d.name) {
    if (Object.keys(d.guides || {}).length) no(`The guide pages are written about the ${d.name}, so Alex changes its name.`);
    if ((await all(env, 'breeds')).some((b) => b.key !== slug && b.doc.name.toLowerCase() === ch.name.toLowerCase())) no(`${ch.name} is already here.`);
  }
  if ('photo' in body && body.photo !== d.photo) {
    if (!(await ownedStems(env, 'breeds', slug, [])).has(body.photo)) no('That photo does not belong to this breed.');
    ch.photo = body.photo;
  }
  const next = 'status' in body ? oneOf(body.status, ['active', 'coming', 'hidden'], 'That is not a status for a breed.') : d.status;
  if (next !== d.status) {
    // Its pages are written by hand and wait on a decision that is not made in here.
    if (slug === 'doberman-pinscher') no('Ask Alex to turn the Doberman Pinschers on. Their pages are set up by hand.');
    if (next !== 'active') {
      const mine = (await all(env, 'litters')).filter((l) => breedOf(l.doc, [d])).map((l) => l.doc.status);
      if (d.status === 'active' && mine.includes('current')) no(`${d.plural} have a current litter on the site, so the breed stays on until it is in past litters.`);
      if (next === 'hidden' && mine.includes('current')) no(`${d.plural} have a current litter, so the breed cannot be hidden until it is in past litters.`);
      if (next === 'hidden' && mine.includes('expecting')) no(`${d.plural} have a litter expected, so the breed cannot be hidden.`);
      if (d.status === 'active' && (await all(env, 'breeds')).filter((b) => b.doc.status === 'active').length === 1) no(`${d.plural} are the only breed on the site, so this one stays on.`);
    }
    ch.status = next;
  }
  const needs = breedNeeds({ ...d, ...ch }, next);
  if (needs.length && slug !== 'doberman-pinscher') no(`${next === 'active' ? 'To be on the site' : 'To be coming soon'}, ${ch.name || d.name} still needs ${andList(needs)}.`);
  return save(env, 'breeds', cur, ch, body, actor);
}

/** A new breed starts hidden, so nothing about it shows until everything the site needs is in. */
export async function createBreed(env, body, actor) {
  const before = await already(env, body.once);
  if (before) return before;
  const f = breedFields({ mix: [], kit: [], ...body });
  if (!f.name) no('Name cannot be empty.');
  const breeds = await all(env, 'breeds');
  const slug = slugify(f.name);
  if (!slug) no('That name needs at least one letter.');
  if (breeds.some((b) => b.key === slug || b.doc.name.toLowerCase() === f.name.toLowerCase())) no(`${f.name} is already here.`);
  const doc = {
    slug, name: f.name, plural: f.plural || '', status: 'hidden', mix: f.mix, price: f.price ?? null, cash_price: f.cash_price ?? null,
    deposit: f.deposit ?? null, kit: f.kit, intro: f.intro || '', photo: null, contact: f.contact ?? null, page: null, guides: {},
  };
  return commit(env, [{ add: 'breeds', key: slug, doc, action: 'add-breed', detail: 'hidden until it is ready' }], actor, { once: body.once });
}

// ---- reviews -------------------------------------------------------------------------------

function reviewFields(body, was = {}) {
  return {
    title: text(body.title, 'Title', 80, { was: was.title }),
    quote: longText(body.quote, 'Review', 1500, { was: was.quote }),
    attribution: text(body.attribution, 'Who it is from', 120, { required: true, was: was.attribution }),
  };
}

export async function updateReview(env, key, body, actor) {
  const cur = await getRecord(env, 'reviews', key);
  const ch = {};
  if ('quote' in body || 'title' in body || 'attribution' in body) Object.assign(ch, reviewFields({ ...cur.doc, ...body }, cur.doc));
  if ('hidden' in body) ch.hidden = !!body.hidden;
  return save(env, 'reviews', cur, ch, body, actor, 'hidden' in ch && ch.hidden !== !!cur.doc.hidden ? (ch.hidden ? 'hide' : 'show') : 'save');
}

export async function createReview(env, body, actor) {
  const before = await already(env, body.once);
  if (before) return before;
  const f = reviewFields(body);
  const key = `review-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  return commit(env, [{ add: 'reviews', key, doc: { ...f, hidden: false }, action: 'add-review', detail: f.attribution }], actor, { once: body.once });
}

/** Move one record up or down within its file. Order is site order. */
export async function move(env, file, key, dir, actor) {
  const rows = await db(env).all('SELECT key, sort_order FROM records WHERE file = ? ORDER BY sort_order, key', [file]);
  const i = rows.findIndex((r) => r.key === key);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0) no('That is not here any more.', 404);
  if (j < 0 || j >= rows.length) return;
  const order = rows.map((r) => r.key);
  [order[i], order[j]] = [order[j], order[i]];
  await db(env).batch([
    ...order.map((k, n) => ['UPDATE records SET sort_order = ? WHERE file = ? AND key = ?', [n, file, k]]),
    ['INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)', [file, key, 'move', dir, actor, NOW()]],
  ]);
}

export { clean };
