#!/usr/bin/env node
// Today's "Lately" list, in words, from real saves and from the record as it is on the site.
//     node admin/today.test.mjs
import { setup, checks, ACTOR } from './test-support.mjs';
import { updatePuppy, createLitter, createPuppy } from './worker/store.js';
import { undo } from './worker/publish.js';
import { todayData } from './worker/today.js';
import { lately, priceSet, statusMove, few } from './public/lately.js';

const { check, done } = checks();
const NAMES = { joshua: 'Joshua', caleb: 'Caleb', eden: 'Eden' };
const find = (file, key) => (file === 'puppies' && NAMES[key] ? { key, name: NAMES[key] } : file === 'litters' ? { key, name: 'Troy and Bip Finch' } : null);
const dayOf = (at) => at.slice(0, 10);
let id = 0;
const row = (day, key, action, detail, more = {}) => ({ id: ++id, file: 'puppies', key, action, detail, paid: 0, at: `${day}T15:00:00.000Z`, ...more });
const run = (...rows) => lately(rows.reverse(), find, dayOf);
const said = (r) => r.map((d) => d.events.map((e) => `${e.kind}: ${e.text}`));

check('the two ways a status has been written down', statusMove('status available to adopted')[1] === 'adopted' && statusMove('available to reserved; 2 new photos')[1] === 'reserved' && statusMove('color changed') === null);
check('every way a price has been', priceSet('price 1552, cash 1500, photos') === '$1,552' && priceSet('price $2,060 to $1,552; cash price $2,000 to $1,500') === '$1,552' && priceSet('price set to $900, was the litter\'s') === '$900' && priceSet('price back to the litter\'s, was $900') === null && priceSet('cash price $2,000 to $1,500') === undefined && priceSet('photos') === undefined);
check('long lists are cut', few(['A', 'B', 'C', 'D', 'E']) === 'A, B and 3 more' && few(['A', 'B', 'C']) === 'A, B and C');

let r = run(row('2026-11-26', 'eden', 'status', 'status available to adopted'), row('2026-12-16', 'joshua', 'save', 'price 1552, cash 1500, photos'), row('2026-12-16', 'caleb', 'save', 'price 1552, cash 1500, photos'),
  row('2026-12-16', 'joshua', 'upload', 'joshua-37'), row('2026-12-16', 'joshua', 'upload', 'joshua-38'), row('2026-12-16', 'caleb', 'upload', 'caleb-35'));
check('newest day first, puppies who share a price together', JSON.stringify(said(r)) === JSON.stringify([['Price: Joshua and Caleb are now $1,552', 'Photos: 2 of Joshua and 1 of Caleb'], ['Adopted: Eden']]), said(r));
check('with their faces', r[0].faces.join() === 'joshua,caleb');
r = run(row('2026-12-01', 'joshua', 'status', 'available to adopted'), row('2026-12-01', 'joshua', 'status', 'adopted to available'));
check('a tap taken back the same day is not news', r.length === 0, said(r));
r = run(row('2026-12-01', 'joshua', 'status', 'available to reserved'), row('2026-12-01', 'joshua', 'undo', 'put back to the site version'));
check('nor is one undone from Changes', r.length === 0, said(r));
r = run(row('2026-12-01', 'joshua', 'status', 'available to reserved'), row('2026-12-01', null, 'publish', 'abc', { file: null }), row('2026-12-02', 'joshua', 'save', 'color changed'), row('2026-12-02', 'joshua', 'undo', 'put back'));
check('but what had already gone to the site stays', JSON.stringify(said(r)) === '[["Reserved: Joshua"]]', said(r));
r = run(row('2026-12-03', 'joshua', 'status', 'status available to reserved by deposit payment', { paid: 1 }), row('2026-12-03', 'nobody', 'add-puppy', 'x'));
check('a payment says so, and a dog no longer here is left out', JSON.stringify(said(r)) === '[["Reserved: Joshua (paid online)"]]', said(r));

const t = await setup();
const v = (k) => t.sqlite.prepare("SELECT version v FROM records WHERE file='puppies' AND key=?").get(k).v;
await updatePuppy(t.env, 'joshua', { status: 'reserved', version: v('joshua') }, ACTOR);
await updatePuppy(t.env, 'caleb', { price: 1400, cash_price: 1350, version: v('caleb') }, ACTOR);
await createLitter(t.env, { dam: 'troy', sire: 'bip-finch', due: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }, ACTOR);
t.sqlite.prepare("INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES ('puppies', 'eden', 'status', 'status available to reserved by deposit payment, cs_live_abc123', 'stripe', ?)").run(new Date().toISOString());
let data = await todayData(t.env);
r = lately(data.rows, find, dayOf)[0].events.map((e) => `${e.kind}: ${e.text}`);
check('real saves come out in words', r.includes('Reserved: Joshua and Eden (paid online)') && r.includes('Price: Caleb is now $1,400') && r.includes('Expected: Troy and Bip Finch\u2019s litter'), r);
check('a payment reference never leaves the server', !JSON.stringify(data).includes('cs_live') && !JSON.stringify(data).includes('@'));
await undo(t.env, 'puppies', 'joshua', ACTOR);
data = await todayData(t.env);
check('undo takes it off the list', !JSON.stringify(lately(data.rows, find, dayOf)).includes('Joshua'));
done();
