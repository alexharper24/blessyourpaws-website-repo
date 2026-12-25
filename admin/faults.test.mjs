#!/usr/bin/env node
// node admin/faults.test.mjs -- the editor faults found in the 2026-12-25 review, each
// reproduced against the real publish and store code with stand-ins for D1 and GitHub.

import { setup, checks, who, ACTOR, read } from './test-support.mjs';
import * as S from './worker/store.js';
import { plusDays } from './public/rules.js';
import { pending, publish, undo } from './worker/publish.js';

const { check, done } = checks();
const what = (r) => (r.changes || []).map((c) => c.what);
const usd = (n) => `$${n.toLocaleString('en-US')}`;
const BORN = plusDays(new Date().toISOString().slice(0, 10), -3);
const LITTER = { dam: 'troy', sire: 'bip-finch', born: BORN, home: plusDays(BORN, 56), size: '15 to 24 lbs' };

// A published puppy that carries its own price, whatever the data holds on the day.
async function withPricedPuppy() {
  const t = await setup();
  const row = (await S.all(t.env, 'puppies')).find((p) => !('price' in p.doc) && p.doc.status === 'adopted');
  await S.updatePuppy(t.env, row.key, { price: 1552, cash_price: 1500, version: row.version }, ACTOR);
  Object.assign(t.published, await t.files());
  return { ...t, slug: row.key };
}

// 1. Clearing a puppy's own price is a change by itself
{
  const { env, slug } = await withPricedPuppy();
  const rec = await S.getRecord(env, 'puppies', slug);
  await S.updatePuppy(env, slug, { price: '', cash_price: '', version: rec.version }, ACTOR);
  const r = await pending(env);
  check('clearing a price is listed', what(r).length === 1 && /back to the litter/.test(what(r)[0]), what(r));
  const u = await undo(env, 'puppies', slug, ACTOR);
  check('and undo puts the price back', u.ok && (await pending(env)).changes.length === 0, u);
}

// 1b. So is a new review order
{
  const t = await setup();
  await S.createReview(t.env, { title: 'A', quote: 'Lovely.', attribution: 'A' }, ACTOR);
  Object.assign(t.published, await t.files());
  const keys = (await S.all(t.env, 'reviews')).map((r) => r.key);
  await S.move(t.env, 'reviews', keys[1], 'up', ACTOR);
  const r = await pending(t.env);
  check('a new review order is listed', what(r).length === 1 && /order/.test(what(r)[0]), what(r));
  const u = r.changes[0] ? await undo(t.env, r.changes[0].file, r.changes[0].key, ACTOR) : {};
  check('and undo puts the order back', u.ok && (await pending(t.env)).changes.length === 0, u);
}

// 2. A publish cut off partway stops blocking after five minutes
{
  const { env, sqlite } = await setup();
  const cut = (min) => sqlite.prepare('INSERT INTO publishes (actor, started_at) VALUES (?, ?)')
    .run('hope', new Date(Date.now() - min * 60e3).toISOString());
  cut(6);
  const r = await publish(env, who);
  check('a publish cut off 6 minutes ago does not block', r.ok, r);
  cut(1);
  const r2 = await publish(env, who);
  check('one started a minute ago still does', !r2.ok && r2.code === 409, r2);
}

// 3. Undoing a new litter never strands its puppies
{
  const { env, sqlite } = await setup();
  const setDoc = (file, key, doc) => sqlite.prepare('UPDATE records SET doc = ? WHERE file = ? AND key = ?').run(JSON.stringify(doc), file, key);
  const l = await S.createLitter(env, LITTER, ACTOR);
  const p = await S.createPuppy(env, { litter: l.key, name: 'Test Pup', sex: 'Boy', color: 'Red' }, ACTOR);
  const r = await undo(env, 'litters', l.key, ACTOR);
  check('undo of a litter with puppies is refused by name', !r.ok && /Test Pup/.test(r.error || ''), r);
  await undo(env, 'puppies', p.key, ACTOR);
  const r2 = await undo(env, 'litters', l.key, ACTOR);
  check('and allowed once the puppies are undone', r2.ok && r2.removed, r2);

  // a record already stranded in the database is stopped at publish
  const eden = (await S.getRecord(env, 'puppies', 'eden')).doc;
  setDoc('puppies', 'eden', { ...eden, litter: 'gone' });
  const r3 = await publish(env, who);
  check('publish refuses a puppy whose litter is missing', !r3.ok && /Eden/.test(r3.error || ''), r3);
  setDoc('puppies', 'eden', eden);
  const l2 = await S.createLitter(env, LITTER, ACTOR);
  setDoc('litters', l2.key, { ...l2.doc, sire: 'nobody' });
  const r4 = await publish(env, who);
  check('publish refuses a litter whose parent is missing', !r4.ok && /dad/i.test(r4.error || ''), r4);
}

// 4. Price changes read in plain words with before and after
{
  const { env, slug } = await withPricedPuppy();
  const lit = (await S.all(env, 'litters'))[0];
  await S.updateLitter(env, lit.key, { price: 2100, cash_price: 2040, deposit: 600, photo_alt: 'The litter on a blanket', version: lit.version }, ACTOR);
  const rec = await S.getRecord(env, 'puppies', slug);
  await S.updatePuppy(env, slug, { price: 1700, cash_price: 1650, version: rec.version }, ACTOR);
  const w = what(await pending(env)).join(' | ');
  check('litter price before and after', w.includes(`price ${usd(lit.doc.price)} to $2,100`), w);
  check('litter cash price before and after', w.includes(`cash price ${usd(lit.doc.cash_price)} to $2,040`), w);
  check('litter deposit before and after', w.includes(`deposit ${usd(lit.doc.deposit)} to $600`), w);
  check('puppy price before and after', w.includes('price $1,552 to $1,700'), w);
  check('photo description', w.includes('photo description') && w.includes('The litter on a blanket'), w);
  check('no raw field names', !/_/.test(w), w);
}

// 5. A new litter has no photo until one is added
{
  const { env } = await setup();
  const l = await S.createLitter(env, LITTER, ACTOR);
  check('a new litter starts with no photo', l.doc.photo === null, l.doc.photo);
  const r = await pending(env);
  check('and that does not count as a missing photo', r.ok && r.missing.length === 0, r.missing);
}

// 6. The message box is out of sight until it has something to say
{
  const css = read('admin/public/admin.css');
  const rule = (sel) => (css.match(new RegExp(`${sel.replace('.', '\\.')}\\s*\\{[^}]*\\}`)) || [''])[0];
  check('the empty message box is invisible', /opacity:\s*0[;}]/.test(rule('.toast')) && /opacity:\s*1[;}]/.test(rule('.toast.show')));
}
done();
