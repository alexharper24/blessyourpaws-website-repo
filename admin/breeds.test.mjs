#!/usr/bin/env node
// node admin/breeds.test.mjs -- breeds as the editor's fifth file: which breed a new litter
// takes and at what price, what stops a publish, how a change reads, and the live migration.

import { DatabaseSync } from 'node:sqlite';
import { setup, checks, who, ACTOR, read } from './test-support.mjs';
import { nodeDb } from './lib/db.mjs';
import { exportAll } from './lib/files.mjs';
import * as S from './worker/store.js';
import { plusDays } from './public/rules.js';
import { pending, publish, undo } from './worker/publish.js';

const { check, done } = checks();
const BORN = plusDays(new Date().toISOString().slice(0, 10), -3);
const NEW = { dam: 'troy', sire: 'bip-finch', born: BORN, home: plusDays(BORN, 56), size: '15 to 24 lbs' };
const refused = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const doc = async (t, file, key) => (await S.getRecord(t.env, file, key)).doc;
const put = (t, file, key, d) => t.sqlite.prepare('UPDATE records SET doc = ? WHERE file = ? AND key = ?').run(JSON.stringify(d), file, key);

// 1. The breed and the starting prices of a new litter
{
  const t = await setup();
  const last = (await S.all(t.env, 'litters')).pop().doc;
  check('a hidden breed is refused', /breed/.test(await refused(() => S.createLitter(t.env, { ...NEW, breed: 'havapoo' }, ACTOR))));
  const l = await S.createLitter(t.env, NEW, ACTOR);
  check('with one active breed the litter takes it by slug', l.doc.breed === 'munchkin-bernedoodle', l.doc.breed);
  check('and starts at that breed\'s newest prices', l.doc.price === last.price && l.doc.deposit === last.deposit, l.doc);
  check('an outside stud is not called ours', /^Troy, our .*, and Bip Finch, a Cavalier/.test(l.doc.parents_phrase), l.doc.parents_phrase);

  put(t, 'breeds', 'havapoo', { ...await doc(t, 'breeds', 'havapoo'), status: 'active' });
  const again = await S.createLitter(t.env, NEW, ACTOR);
  check('with two active, the same parents keep their breed', again.doc.breed === 'munchkin-bernedoodle', again.doc.breed);
  const troy = await doc(t, 'adults', 'troy');
  t.sqlite.prepare("INSERT INTO records VALUES ('adults', 'coco', ?, 9, 1, 'now', 't')").run(JSON.stringify({ ...troy, slug: 'coco', name: 'Coco', breed: 'Goldendoodle' }));
  const pair = { ...NEW, dam: 'coco' };
  check('new parents have to say which', /Choose which breed/.test(await refused(() => S.createLitter(t.env, pair, ACTOR))));
  check('a breed with no usual price needs one typed', /needs a price/.test(await refused(() => S.createLitter(t.env, { ...pair, breed: 'havapoo' }, ACTOR))));
  const h = await S.createLitter(t.env, { ...pair, breed: 'havapoo', price: 2500, cash_price: 2400, deposit: 600 }, ACTOR);
  check('and takes it', h.doc.breed === 'havapoo' && h.doc.price === 2500, h.doc);
  const r = await undo(t.env, 'breeds', 'havapoo', ACTOR);
  check('undo puts a breed back to the site\'s copy', r.restored && (await doc(t, 'breeds', 'havapoo')).status === 'hidden', r);
  put(t, 'adults', 'troy', { ...troy, status: 'hidden' });
  check('a hidden parent cannot have a new litter', /hidden/.test(await refused(() => S.createLitter(t.env, NEW, ACTOR))));
  const b = await publish(t.env, who);
  check('nor be hidden while a parent of a current litter', !b.ok && /Troy is hidden/.test(b.error), b);
}

// 2. What stops a publish
{
  const t = await setup();
  const lit = (await S.all(t.env, 'litters'))[0];
  put(t, 'litters', lit.key, { ...lit.doc, breed: 'poodle' });
  const r = await publish(t.env, who);
  check('a litter of a breed that is not there', !r.ok && /breed that is missing/.test(r.error), r);
  put(t, 'litters', lit.key, { ...lit.doc, breed: 'Munchkin Bernedoodle' });
  const n = await publish(t.env, who);
  check('a breed by its old name still publishes', n.ok, n);
  t.sqlite.exec("DELETE FROM records WHERE file = 'breeds'");
  const e = await publish(t.env, who);
  check('no breeds at all', !e.ok && /No breed is active/.test(e.error), e);
}

// 3. How a change reads
{
  const t = await setup();
  const b = await doc(t, 'breeds', 'havapoo');
  put(t, 'breeds', 'havapoo', { ...b, status: 'coming', price: 2500, kit: ['A blanket'] });
  const bip = await doc(t, 'adults', 'bip-finch');
  put(t, 'adults', 'bip-finch', { ...bip, status: 'retired', outside_stud: !bip.outside_stud });
  const w = (await pending(t.env)).changes.map((c) => c.what);
  check('a breed in plain words', w.includes('Havapoo: hidden to coming; usual price not set to $2,500; go-home kit changed'), w);
  check('a parent in plain words', w.some((x) => /^Bip Finch: .*retired; marked as/.test(x)), w);
  check('no raw field names', !/_/.test(w.join()), w);
}

// 4. The live migration, from the database as it was before it, run twice
{
  const old = new DatabaseSync(':memory:');
  old.exec(read('admin/schema.sql').replace(",'breeds')", ')'));
  const ins = old.prepare("INSERT INTO records VALUES (?, ?, ?, ?, 1, 'then', 'seed')");
  const load = (n) => JSON.parse(read(`data/${n}.json`));
  load('puppies').forEach((p, i) => ins.run('puppies', p.slug, JSON.stringify(p), i));
  load('litters').forEach((l, i) => ins.run('litters', l.slug, JSON.stringify({ ...l, breed: 'Munchkin Bernedoodle' }), i));
  load('adults').forEach(({ status, outside_stud, ...a }, i) => ins.run('adults', a.slug, JSON.stringify(a), i));
  load('reviews').forEach((r, i) => ins.run('reviews', `review-0${i + 1}`, JSON.stringify(r), i));
  const sql = read('admin/migrations/002-breeds.sql');
  old.exec(sql);
  const once = JSON.stringify([old.prepare('SELECT * FROM records ORDER BY file, key').all(), old.prepare('SELECT count(*) n FROM audit').all()]);
  old.exec(sql);
  const twice = JSON.stringify([old.prepare('SELECT * FROM records ORDER BY file, key').all(), old.prepare('SELECT count(*) n FROM audit').all()]);
  check('a second run changes nothing', once === twice);
  const out = await exportAll(nodeDb(old));
  const off = Object.keys(out).filter((p) => out[p] !== read(p));
  check('and the export is the files, byte for byte', off.length === 0, off);
}
done();
