#!/usr/bin/env node
// node admin/saves.test.mjs -- every save route of editor version 2: joining a litter, the
// save-together rule, double taps, expected litters, parents, breeds, settings and refusals.

import { setup, checks, who, ACTOR } from './test-support.mjs';
import { puppyWaits, plusDays, breedOfPair, plainStory } from './public/rules.js';
import * as S from './worker/store.js';
import { createLink, puppyNow } from './worker/paylinks.js';
import { pending, publish, undo } from './worker/publish.js';
import { handleUpload } from './worker/uploads.js';

const { check, done } = checks();
const no = async (fn) => { try { await fn(); return ''; } catch (e) { return e.status ? e.message : `CRASH ${e.stack}`; } };
const today = new Date().toISOString().slice(0, 10);
const BORN = plusDays(today, -3);
const PAIR = { dam: 'troy', sire: 'bip-finch' };
const PUP = { name: 'Micah', sex: 'Boy', color: 'Red' };
const count = async (t, file) => (await S.all(t.env, file)).length;
const get = (t, file, key) => S.getRecord(t.env, file, key);
const words = async (t) => (await pending(t.env)).changes.map((c) => c.what);
const put = (t, file, key, d) => t.sqlite.prepare('UPDATE records SET doc = ? WHERE file = ? AND key = ?').run(JSON.stringify(d), file, key);
const photo = (t, file, key) => handleUpload(new Request('https://x/api/uploads', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: 'jpeg' }),
  { ...t.env, FILES: { put: async () => {} } }, new URL(`https://x/api/uploads?file=${file}&key=${key}`), who).then((r) => r.json());

// 1. A puppy that starts its litter, one that joins, and a double tap
{
  const t = await setup();
  const n = [await count(t, 'puppies'), await count(t, 'litters')];
  const body = { ...PUP, once: 'form-0001', new_litter: { ...PAIR, born: BORN } };
  const a = await S.createPuppy(t.env, body, ACTOR);
  const lit = await get(t, 'litters', a.doc.litter);
  check('a puppy starts its litter', a.started && lit.doc.born === BORN && lit.doc.breed === 'munchkin-bernedoodle', lit.doc);
  check('home is eight weeks on', lit.doc.home === plusDays(BORN, 56), lit.doc.home);
  check('the pair keep the size they had last time', lit.doc.size === '15 to 24 lbs', lit.doc.size);
  const [x, y] = await Promise.all([S.createPuppy(t.env, body, ACTOR), S.createPuppy(t.env, body, ACTOR)]);
  check('a double tap gets the first puppy back', x.key === a.key && y.key === a.key && await count(t, 'puppies') === n[0] + 1);
  const b = await S.createPuppy(t.env, { ...PUP, name: 'Naomi', once: 'form-0002', new_litter: { ...PAIR, born: BORN, price: '1900', cash_price: '1850' } }, ACTOR);
  check('same mom, dad and day joins that litter', !b.started && b.doc.litter === a.doc.litter && await count(t, 'litters') === n[1] + 1);
  check('and the prices typed stay on that puppy', b.doc.price === 1900 && b.doc.cash_price === 1850, b.doc);
  check('a second Micah in the litter is refused', /already a puppy called Micah/.test(await no(() => S.createPuppy(t.env, { ...PUP, litter: a.doc.litter }, ACTOR))));
  check('a birth a week away is refused', /already has a litter/.test(await no(() => S.createPuppy(t.env, { ...PUP, name: 'Q', new_litter: { ...PAIR, born: plusDays(BORN, -7) } }, ACTOR))));
  check('a future birth is refused', /future/.test(await no(() => S.createLitter(t.env, { ...PAIR, born: plusDays(today, 9) }, ACTOR))));
  check('February 31 is not a date', /real date/.test(await no(() => S.createLitter(t.env, { ...PAIR, born: '2026-02-31' }, ACTOR))));
}

// 2. Together or not at all
{
  const t = await setup();
  const n = [await count(t, 'puppies'), await count(t, 'litters')];
  const bad = await no(() => S.createPuppy(t.env, { ...PUP, name: '', new_litter: { ...PAIR, born: BORN } }, ACTOR));
  check('no name, no litter either', /Name/.test(bad) && await count(t, 'litters') === n[1]);
  t.sqlite.exec("CREATE TRIGGER stop BEFORE INSERT ON records WHEN new.file = 'puppies' BEGIN SELECT RAISE(ABORT, 'no'); END");
  await no(() => S.createPuppy(t.env, { ...PUP, new_litter: { ...PAIR, born: BORN } }, ACTOR));
  check('a puppy that fails to save leaves no litter behind', await count(t, 'litters') === n[1] && await count(t, 'puppies') === n[0]);
}

// 3. Expected, born, named
{
  const t = await setup();
  const e = await S.createLitter(t.env, { ...PAIR, due: plusDays(today, 30), once: 'form-0003' }, ACTOR);
  check('an expected litter has a due date and no birth date', e.doc.status === 'expecting' && e.doc.born === null && e.doc.home === null, e.doc);
  check('it publishes', (await publish(t.env, who)).ok);
  check('a second one for the same mom is refused', /already has a litter expected/.test(await no(() => S.createLitter(t.env, { ...PAIR, due: plusDays(today, 40) }, ACTOR))));
  check('no puppy goes in before the birth', /current litter/.test(await no(() => S.createPuppy(t.env, { ...PUP, litter: e.key }, ACTOR))));
  check('nor starts another beside it', /Record that birth first/.test(await no(() => S.createPuppy(t.env, { ...PUP, new_litter: { ...PAIR, born: BORN } }, ACTOR))));
  const b = await S.updateLitter(t.env, e.key, { birth: true, born: BORN, version: e.version }, ACTOR);
  check('the birth sets both dates and drops the due date', b.doc.status === 'current' && b.doc.home === plusDays(BORN, 56) && !('due' in b.doc), b.doc);
  check('and it is now the newest litter', (await S.all(t.env, 'litters')).pop().key === e.key);
  const rows = [{ name: '', sex: 'Boy' }, { name: 'Ruth', sex: 'Girl', color: 'Black' }, { name: '', sex: 'Boy' }];
  const r = await S.addPuppies(t.env, e.key, { rows, once: 'form-0004' }, ACTOR);
  const again = await S.addPuppies(t.env, e.key, { rows, once: 'form-0004' }, ACTOR);
  const names = (await S.all(t.env, 'puppies')).filter((p) => p.doc.litter === e.key).map((p) => p.doc.name);
  check('three saved at once, unnamed ones numbered, tapped twice', r.added === 3 && again.added === 0 && names.join() === 'Boy 1,Ruth,Boy 2', names);
  const same = await no(() => S.addPuppies(t.env, e.key, { rows: [{ name: 'Leah', sex: 'Girl' }, { name: 'ruth', sex: 'Girl' }] }, ACTOR));
  check('one bad row saves none', /called ruth/.test(same) && await no(() => get(t, 'puppies', 'leah')) !== '', same);

  // a real name moves the address, and the photos and the old address come along
  const s = await photo(t, 'puppies', 'boy-1');
  let boy = await get(t, 'puppies', 'boy-1');
  boy = await S.updatePuppy(t.env, 'boy-1', { photos: [s.stem], page_photos: [s.stem], color: 'Red', version: boy.version }, ACTOR);
  Object.assign(t.published, await t.files());
  const m = await S.updatePuppy(t.env, 'boy-1', { name: 'Micah', version: boy.version }, ACTOR);
  check('Boy 1 becomes Micah at a new address', m.key === 'micah' && m.doc.slug === 'micah' && m.doc.former.join() === 'boy-1', m.doc);
  const w = await words(t);
  check('and it reads as one change', w.join() === 'Micah: name Boy 1 to Micah', w);
  check('the next photo is numbered under the new name', (await photo(t, 'puppies', 'micah')).stem === 'micah-01');
  const u = await undo(t.env, 'puppies', 'micah', ACTOR);
  check('undo puts Boy 1 back', u.ok && (await get(t, 'puppies', 'boy-1')).doc.name === 'Boy 1' && (await words(t)).length === 0, u);

  const ruth = await get(t, 'puppies', 'ruth');
  await S.updatePuppy(t.env, 'ruth', { remove: true, version: ruth.version }, ACTOR);
  check('a puppy added by mistake comes off', /Ruth taken off/.test((await words(t)).join()), await words(t));
  await undo(t.env, 'puppies', 'ruth', ACTOR);
  check('and undo brings it back in place', (await words(t)).length === 0, await words(t));
  const eden = await get(t, 'puppies', 'eden');
  const gone = await S.updatePuppy(t.env, 'eden', { remove: true, version: eden.version }, ACTOR);
  check('one with photos comes off and keeps its record', gone.doc.off === true && gone.doc.photos.length === eden.doc.photos.length && (await words(t)).join() === 'Eden: taken off the list', await words(t));
  check('while off it cannot be edited', /Bring Eden back/.test(await no(() => S.updatePuppy(t.env, 'eden', { note: 'x', version: gone.version }, ACTOR))));
  check('or bought', (await puppyNow(t.env, 'eden')).status === 'adopted' && /Bring Eden back/.test(await no(() => createLink(t.env, 'eden', { kind: 'other', what: 'x', amount: '20' }, ACTOR))));
  const back = await S.updatePuppy(t.env, 'eden', { restore: true, version: gone.version }, ACTOR);
  check('and bringing it back changes nothing on the site', !('off' in back.doc) && (await words(t)).length === 0, await words(t));
}

// 4. An expected litter that is not happening
{
  const t = await setup();
  const e = await S.createLitter(t.env, { ...PAIR, due: plusDays(today, 30) }, ACTOR);
  const off = await S.updateLitter(t.env, e.key, { status: 'off', version: e.version }, ACTOR);
  check('it can be called off', off.doc.status === 'off');
  check('and another expected after it', (await S.createLitter(t.env, { ...PAIR, due: plusDays(today, 60) }, ACTOR)).doc.status === 'expecting');
}

// 5. One new price for the whole litter
{
  const t = await setup();
  const [l] = await S.all(t.env, 'litters');
  const own = (await S.all(t.env, 'puppies')).filter((p) => p.doc.litter === l.key);
  put(t, 'puppies', own[0].key, { ...own[0].doc, status: 'available', price: 1552, cash_price: 1500 });
  await S.updateLitter(t.env, l.key, { price: 1800, cash_price: 1750, clear_prices: true, version: l.version }, ACTOR);
  const p = (await get(t, 'puppies', own[0].key)).doc;
  check('separate prices come off with the new litter price', !('price' in p) && (await get(t, 'litters', l.key)).doc.price === 1800, p);
  const stale = await no(() => S.updateLitter(t.env, l.key, { price: 1700, cash_price: 1650, clear_prices: true, version: l.version }, ACTOR));
  check('an old version is refused', /Someone else saved/.test(stale), stale);
  const l2 = await get(t, 'litters', l.key);
  const moved = await S.updateLitter(t.env, l.key, { born: plusDays(l.doc.born, 1), version: l2.version }, ACTOR);
  check('a corrected birth date moves the go-home date', moved.doc.home === plusDays(l.doc.born, 57), moved.doc.home);
}

// 6. Moms and dads
{
  const t = await setup();
  const a = await S.createAdult(t.env, { role: 'Mom', name: 'Ada', breed: 'Bernedoodle', weight: '25 lbs', color: 'Black', once: 'form-0005' }, ACTOR);
  check('a new mom', a.doc.facts.join('|') === 'Weight,25 lbs|Color,Black' && a.doc.photo === null && a.doc.health.length === 0 && !a.doc.outside_stud, a.doc);
  check('twice is one mom', (await S.createAdult(t.env, { role: 'Mom', name: 'Ada', breed: 'Bernedoodle', once: 'form-0005' }, ACTOR)).key === a.key);
  check('a second Ada is refused', /already in Moms/.test(await no(() => S.createAdult(t.env, { role: 'Mom', name: 'ada', breed: 'X' }, ACTOR))));
  const b = await S.createAdult(t.env, { role: 'Dad', name: 'Eden', breed: 'Cavalier King Charles Spaniel', outside_stud: true }, ACTOR);
  check('a dad never takes a puppy\'s address', b.key === 'eden-2', b.key);
  const l = await S.createLitter(t.env, { dam: a.key, sire: b.key, born: BORN }, ACTOR);
  check('the breed comes from the parents\' breeds', l.doc.breed === 'munchkin-bernedoodle' && l.doc.size === '', l.doc);
  check('a stud is not called ours', l.doc.parents_phrase === 'Ada, our Bernedoodle, and Eden, a Cavalier King Charles Spaniel', l.doc.parents_phrase);
  const troy = await get(t, 'adults', 'troy');
  const typed = plainStory(troy.doc.story).replace('small, easygoing', 'sweet, easygoing');
  const r = await S.updateAdult(t.env, 'troy', { story: typed, weight: '23 lbs', status: 'retired', version: troy.version }, ACTOR);
  check('her story keeps its link', r.doc.story.includes('<a href="what-is-a-munchkin-bernedoodle.html">Munchkin Bernedoodle</a>') && r.doc.story.includes('sweet'), r.doc.story);
  check('her weight agrees in both places', r.doc.facts[0][1] === '23 lbs' && r.doc.health[0][1].startsWith('23 lbs'), r.doc.health[0]);
  check('opened and saved unchanged is no change', (await S.updateAdult(t.env, 'troy', { story: plainStory(r.doc.story), weight: '23 lbs', version: r.version }, ACTOR)).version === r.version);
}

// 7. Breeds and what they still need
{
  const t = await setup();
  const h = await get(t, 'breeds', 'havapoo');
  const m = await no(() => S.updateBreed(t.env, 'havapoo', { status: 'active', version: h.version }, ACTOR));
  check('an unfinished breed is refused with the list', /Havapoo still needs what the breed page says, a photo, a price, a cash price, a deposit, what every puppy goes home with and who families call/.test(m), m);
  check('coming soon too', /coming soon, Havapoo still needs/.test(await no(() => S.updateBreed(t.env, 'havapoo', { status: 'coming', version: h.version }, ACTOR))));
  check('half of it can be saved while hidden', (await S.updateBreed(t.env, 'havapoo', { price: '2000', kit: ['A blanket'], version: h.version }, ACTOR)).doc.price === 2000);
  const s = await photo(t, 'breeds', 'havapoo');
  const v = (await get(t, 'breeds', 'havapoo')).version;
  const on = await S.updateBreed(t.env, 'havapoo', { intro: 'Sweet.', photo: s.stem, status: 'coming', version: v }, ACTOR);
  check('and coming soon once it has words and a photo', on.doc.status === 'coming', on.doc);
  check('then emptying what it needs is refused', /still needs/.test(await no(() => S.updateBreed(t.env, 'havapoo', { intro: '', version: on.version }, ACTOR))));
  const mb = await get(t, 'breeds', 'munchkin-bernedoodle');
  check('a breed with a current litter stays on', /current litter/.test(await no(() => S.updateBreed(t.env, mb.key, { status: 'hidden', version: mb.version }, ACTOR))));
  check('the guides\' breed keeps its name', /Alex/.test(await no(() => S.updateBreed(t.env, mb.key, { name: 'Tiny', version: mb.version }, ACTOR))));
  const db = await get(t, 'breeds', 'doberman-pinscher');
  check('Dobermans are Alex\'s to turn on', /Ask Alex/.test(await no(() => S.updateBreed(t.env, db.key, { status: 'coming', version: db.version }, ACTOR))));
  const n = await S.createBreed(t.env, { name: 'Cavapoo', plural: 'Cavapoos', mix: ['Cavalier King Charles Spaniel', 'Miniature Poodle'], status: 'active' }, ACTOR);
  check('a new breed starts hidden', n.doc.status === 'hidden' && n.doc.photo === null, n.doc);
  check('one parent breed alone is refused', /both parent breeds/.test(await no(() => S.createBreed(t.env, { name: 'Z', mix: ['A'] }, ACTOR))));
  check('and nothing stops the next publish', (await pending(t.env)).broken.length === 0, (await pending(t.env)).broken);
}

// 8. Settings, and what typing can do to a page
{
  const t = await setup();
  await S.updateSettings(t.env, { go_home_weeks: 9 }, ACTOR);
  check('nine weeks moves the next litter', (await S.createLitter(t.env, { ...PAIR, born: BORN }, ACTOR)).doc.home === plusDays(BORN, 63));
  for (const v of ['', 'x', 2, 8.5]) check(`${JSON.stringify(v)} weeks is refused`, /whole number/.test(await no(() => S.updateSettings(t.env, { go_home_weeks: v }, ACTOR))));
  const e = await get(t, 'puppies', 'eden');
  const p = await S.updatePuppy(t.env, 'eden', { note: 'Loves "tug" \u2014 and naps', version: e.version }, ACTOR);
  check('quotes and long dashes are made safe', p.doc.note === 'Loves \u201ctug\u201d, and naps', p.doc.note);
  check('a tag is refused', /< or >/.test(await no(() => S.updatePuppy(t.env, 'eden', { note: '<b>hi', version: p.version }, ACTOR))));
  const f = await S.updatePuppy(t.env, 'eden', { focus: { 'eden-01': [40, 20], nope: [1, 1] }, version: p.version }, ACTOR);
  check('a face is kept for her own photos only', JSON.stringify(f.doc.focus) === '{"eden-01":[40,20]}', f.doc.focus);
  const g = await S.updatePuppy(t.env, 'eden', { focus: {}, version: f.version }, ACTOR);
  check('and leaves nothing behind when cleared', !('focus' in g.doc));
}

// 9. A paid puppy is not undone back to for sale
{
  const t = await setup();
  const { paymentCleared } = await import('./worker/payments.js');
  const e = await get(t, 'puppies', 'joshua');
  put(t, 'puppies', 'joshua', { ...e.doc, status: 'available' });
  Object.assign(t.published, await t.files());
  const r = await paymentCleared({ ...t.env, GITHUB_TOKEN: '' }, { slug: 'joshua', pay: 'deposit', session: 'cs_1', live: true });
  check('a deposit still marks reserved', r.outcome === 'marked-not-published' && (await get(t, 'puppies', 'joshua')).doc.status === 'reserved', r);
  const u = await undo(t.env, 'puppies', 'joshua', ACTOR);
  check('and undo leaves it', !u.ok && /paid for Joshua/.test(u.error), u);
}

// 9b. A payment with an id as long as Stripe's live ones (2026-12-27: D1 refused the lookup)
{
  const t = await setup();
  const { paymentCleared } = await import('./worker/payments.js');
  const e = await get(t, 'puppies', 'joshua');
  put(t, 'puppies', 'joshua', { ...e.doc, status: 'available' });
  const paid = { slug: 'joshua', pay: 'full', session: `cs_live_${'a1B2'.repeat(14)}`, live: true };
  const env = { ...t.env, GITHUB_TOKEN: '' };
  const r = await paymentCleared(env, paid).catch((err) => ({ error: err.message }));
  check('a full payment marks adopted', r.now === 'adopted' && (await get(t, 'puppies', 'joshua')).doc.status === 'adopted', r);
  const again = await paymentCleared(env, paid).catch((err) => ({ error: err.message }));
  check('and the same one again changes nothing', again.outcome === 'repeat', again);
}

// 10. The breed rule by itself
{
  const breeds = [{ slug: 'mb', name: 'Munchkin', mix: ['Mini Multi Gen Bernedoodle', 'Cavalier'] }, { slug: 'd', name: 'Doberman', mix: [] }];
  const dog = (slug, breed) => ({ slug, breed });
  check('either parent can be either side', breedOfPair(dog('a', 'Cavalier'), dog('b', 'Bernedoodle'), breeds, [])?.slug === 'mb');
  check('two of one breed are that breed', breedOfPair(dog('a', 'Doberman'), dog('b', 'doberman'), breeds, [])?.slug === 'd');
  check('two Bernedoodles are not guessed at', breedOfPair(dog('a', 'Bernedoodle'), dog('b', 'Bernedoodle'), breeds, []) === null);
}

// 11. What the first try to break the new screens found (2026-12-25)
{
  const t = await setup();
  const l = await S.createLitter(t.env, { ...PAIR, due: plusDays(today, -2), once: 'form-aaaa1' }, ACTOR);
  check('a form that arrives again says so', (await S.createLitter(t.env, { ...PAIR, due: plusDays(today, -2), once: 'form-aaaa1' }, ACTOR)).again === true);
  check('a dog sent as a list is refused', /Choose the mom/.test(await no(() => S.createLitter(t.env, { dam: ['troy'], sire: 'bip-finch', born: BORN }, ACTOR))));
  check('a birth far from the due date is refused', /long way from the due date/.test(await no(() => S.updateLitter(t.env, l.key, { birth: true, born: plusDays(today, -90), version: l.version }, ACTOR))));
  const b = await S.updateLitter(t.env, l.key, { birth: true, born: BORN, version: l.version }, ACTOR);
  const twice = await S.updateLitter(t.env, l.key, { birth: true, born: BORN, version: l.version }, ACTOR);
  check('recording the same birth again is fine', twice.version === b.version && twice.doc.born === BORN);
  check('another date is not', /already recorded/.test(await no(() => S.updateLitter(t.env, l.key, { birth: true, born: today, version: b.version }, ACTOR))));
  const rows = [{ name: '', sex: 'Boy' }, { name: '', sex: 'Girl' }];
  const both = await Promise.all(['form-bbbb1', 'form-bbbb2'].map((once) => no(() => S.addPuppies(t.env, l.key, { rows, once, had: 0 }, ACTOR))));
  check('two phones naming one litter save it once', (await S.all(t.env, 'puppies')).filter((p) => p.doc.litter === l.key).length === 2 && both.filter(Boolean).length === 1, both);
  check('and a form opened before is told', /Puppies were added/.test(await no(() => S.addPuppies(t.env, l.key, { rows, once: 'form-bbbb3', had: 0 }, ACTOR))));
}
{
  const t = await setup();
  let a = await get(t, 'adults', 'bip-finch');
  const line = (r) => (r.doc.health.find(([k]) => k === 'Weight:') || [])[1];
  const set = async (w) => { a = await S.updateAdult(t.env, 'bip-finch', { ...w, version: a.version }, ACTOR); };
  await set({ weight: '' });
  check('clearing a weight takes it off the parents page too', line(a) === undefined, a.doc.health);
  await set({ weight: '21 lbs' });
  check('and a new one shows the same in both places', line(a) === '21 lbs, ruby.' && a.doc.facts[0][1] === '21 lbs', a.doc.health);
  await set({ weight: '19 lbs' });
  check('back to how it was, the record is what it was', JSON.stringify(a.doc) === JSON.stringify(JSON.parse(t.published['data/adults.json']).find((x) => x.slug === 'bip-finch')));
}
{
  const t = await setup();
  const e = await get(t, 'puppies', 'eden');
  const l = await get(t, 'litters', e.doc.litter);
  put(t, 'litters', l.key, { ...l.doc, status: 'past' });
  check('a puppy in a past litter does not go back on sale', /past litters/.test(await no(() => S.updatePuppy(t.env, 'eden', { status: 'available', version: e.version }, ACTOR))));
  const h = await get(t, 'breeds', 'havapoo');
  put(t, 'breeds', 'havapoo', { ...h.doc, status: 'coming' });
  put(t, 'litters', l.key, { ...l.doc, breed: 'havapoo', status: 'expecting', due: today, born: null, home: null });
  check('a breed with a litter expected is not hidden', /litter expected/.test(await no(() => S.updateBreed(t.env, 'havapoo', { status: 'hidden', version: h.version }, ACTOR))));
  put(t, 'breeds', 'havapoo', h.doc);
  check('nor is a birth recorded in a hidden breed', /are hidden/.test(await no(() => S.updateLitter(t.env, l.key, { birth: true, born: today, version: l.version }, ACTOR))));
  check('a puppy in a breed that is not on says so', /are turned on in Breeds/.test(puppyWaits({ photos: ['a'], color: 'Red' }, { status: 'coming', plural: 'Havapoos' })) && puppyWaits({ photos: ['a'], color: 'Red' }, { status: 'active' }) === '');
  const n = await S.createBreed(t.env, { name: 'Eden', plural: 'Edens' }, ACTOR);
  t.env.FILES.put = async () => {};
  const u = await photo(t, 'breeds', n.key);
  check('a breed photo never takes a puppy\'s number', u.stem === 'breed-eden-01', u);
}
done();
