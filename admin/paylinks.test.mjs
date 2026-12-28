// node admin/paylinks.test.mjs  -- payment links, the price checkout asks for, the emails to Alex, the
// nightly backup, and refusing to undo a change made outside the editor. Nothing leaves this machine.
import { gunzipSync } from 'node:zlib';
import { checks, setup, ACTOR, who } from './test-support.mjs';
import * as L from './worker/paylinks.js';
import * as A from './worker/alerts.js';
import { backup, backupDue } from './worker/backup.js';
import { paymentCleared } from './worker/payments.js';
import { publish } from './worker/publish.js';
import { undoneOutside } from './lib/outside.mjs';
import { linkLines, toCents } from './public/rules.js';
import { plan, sessionForm, withNow } from '../worker/pricing.js';
import { compose } from '../worker/message.js';

const { check, done } = checks();
const no = async (fn) => { try { await fn(); return ''; } catch (e) { return `${e.status || ''} ${e.message}`; } };
const set = (t, key, ch) => { const r = t.sqlite.prepare("SELECT doc FROM records WHERE file = 'puppies' AND key = ?").get(key); t.sqlite.prepare("UPDATE records SET doc = ? WHERE file = 'puppies' AND key = ?").run(JSON.stringify({ ...JSON.parse(r.doc), ...ch }), key); };
const status = (t, key) => JSON.parse(t.sqlite.prepare("SELECT doc FROM records WHERE file = 'puppies' AND key = ?").get(key).doc).status;
const sess = (n) => `cs_live_${String(n).repeat(58).slice(0, 58)}`;
const mail = (env) => { const sent = []; A.setMessageClass(class { constructor(f, t, raw) { this.raw = raw; } }); Object.assign(env, { ALERT_FROM: 'a@x.test', ALERT_TO: 'b@x.test', ALERT_MAIL: { send: async (m) => { sent.push(Buffer.from(m.raw.split('\r\n\r\n')[1], 'base64').toString()); } } }); return sent; };

// 1. The sums
{
  check('amounts are read as typed', toCents('$1,449.50') === 144950 && toCents('1449') === 144900 && toCents('12.345') === null && toCents('') === null && toCents('-5') === null);
  check('full is price and tax', linkLines('J', { kind: 'full', price: '1449' }).total === 155043);
  const b = linkLines('J', { kind: 'balance', price: '1449', paid: '500' });
  check('the rest is taxed on the whole price', b.total === 105043 && b.lines[0][1] === 94900, b);
  check('a deposit has no tax', linkLines('J', { kind: 'deposit', amount: '300' }).total === 30000);
  check('something else, with and without tax', linkLines('J', { kind: 'other', amount: '185.25', what: 'Delivery' }).total === 18525 && linkLines('J', { kind: 'other', amount: '100', what: 'x', tax: true }).total === 10700);
  check('refusals', ['deposit', 'full', 'balance', 'other', 'tip'].every((kind) => linkLines('J', { kind }).error) && linkLines('J', { kind: 'balance', price: '500', paid: '500' }).error && linkLines('J', { kind: 'other', amount: '5', what: '<b>' }).error && linkLines('J', { kind: 'full', price: '999999' }).error);
}
// 2. A link's life
{
  const t = await setup(); t.env.SITE_URL = 'https://s.test'; const sent = mail(t.env);
  set(t, 'caleb', { status: 'available' }); set(t, 'joshua', { status: 'adopted' });
  Object.assign(t.published, await t.files());
  const k = await L.createLink(t.env, 'caleb', { kind: 'full', price: '1300' }, ACTOR);
  check('made with the typed price', k.total === 139100 && k.state === 'open' && k.url === `https://s.test/pay/${k.id}` && L.ID.test(k.id), k);
  const o = await L.openLink(t.env, k.id);
  check('the site can open it', o.slug === 'caleb' && o.total === 139100 && o.state === 'open');
  check('a made-up address opens nothing', await L.openLink(t.env, 'zzzzzzzzzzzz') === null && await L.openLink(t.env, "' OR 1=1") === null);
  const off = await L.createLink(t.env, 'caleb', { kind: 'deposit', amount: '250' }, ACTOR);
  await L.cancelLink(t.env, off.id, ACTOR);
  check('turned off', (await L.openLink(t.env, off.id)).state === 'cancelled' && /already off/.test(await no(() => L.cancelLink(t.env, off.id, ACTOR))));
  const old = await L.createLink(t.env, 'caleb', { kind: 'deposit', amount: '250' }, ACTOR);
  t.sqlite.prepare("UPDATE pay_links SET expires_at = '2026-01-01T00:00:00Z' WHERE id = ?").run(old.id);
  check('runs out', (await L.openLink(t.env, old.id)).state === 'expired');
  const dep = await L.createLink(t.env, 'caleb', { kind: 'deposit', amount: '250' }, ACTOR);
  const paid = { slug: 'caleb', pay: 'full', session: sess(1), live: true, link: k.id };
  const env = { ...t.env, GITHUB_TOKEN: '' };
  const r = await paymentCleared(env, paid);
  check('paying the full price marks adopted', r.now === 'adopted' && status(t, 'caleb') === 'adopted', r);
  check('and the link is spent', (await L.openLink(t.env, k.id)).state === 'paid' && /has been paid/.test(await no(() => L.cancelLink(t.env, k.id, ACTOR))));
  check('Stripe saying it again changes nothing', (await paymentCleared(env, paid)).outcome === 'repeat');
  check('a second payment on it is flagged', (await paymentCleared(env, { ...paid, session: sess(2) })).outcome === 'paid-twice' && sent.some((m) => /paid twice/.test(m)));
  check('a deposit link left over is shut', (await L.openLink(t.env, dep.id)).state === 'taken');
  check('no deposit link for an adopted puppy', /^409/.test(await no(() => L.createLink(t.env, 'joshua', { kind: 'deposit', amount: '5' }, ACTOR))));
  const x = await L.createLink(t.env, 'joshua', { kind: 'other', amount: '185.25', what: 'Delivery' }, ACTOR);
  const xr = { slug: 'joshua', pay: 'other', session: sess(3), live: true, link: x.id };
  check('a delivery changes no status', (await paymentCleared(env, xr)).outcome === 'no-change' && status(t, 'joshua') === 'adopted' && (await L.openLink(t.env, x.id)).state === 'paid');
  check('and is told once', (await paymentCleared(env, xr)).outcome === 'repeat');
  const eden = 'eden'; set(t, eden, { status: 'reserved' });
  const held = await L.createLink(t.env, eden, { kind: 'deposit', amount: '500' }, ACTOR);
  check('a deposit for a puppy she is holding is no clash', (await paymentCleared(env, { slug: eden, pay: 'deposit', session: sess(4), live: true, link: held.id })).outcome === 'already');
  check('a deposit off the site still is', (await paymentCleared(env, { slug: eden, pay: 'deposit', session: sess(5), live: true })).outcome === 'clash');
  const ts = await L.createLink(t.env, eden, { kind: 'balance', price: '1449', paid: '500' }, ACTOR);
  await paymentCleared(env, { slug: eden, pay: 'balance', session: 'cs_test_x', live: false, link: ts.id });
  check('a test payment does not spend a link', (await L.openLink(t.env, ts.id)).state === 'open');
  set(t, 'jordan', { status: 'adopted' });
  t.sqlite.prepare("INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES ('puppies', 'jordan', 'status', 'available to adopted', 'x@example.com', 'x')").run();
  const jp = { slug: 'jordan', pay: 'full', session: sess(6), live: true };
  const byHand = await paymentCleared(env, jp);
  check('one marked by hand first is not called two families', byHand.outcome === 'by-hand' && /nothing to do/.test(compose({ ...jp, amount: 155043, result: byHand }).body), byHand);
  check('but a second payment is', (await paymentCleared(env, jp)).outcome === 'repeat' && (await paymentCleared(env, { ...jp, session: sess(7) })).outcome === 'clash');
  check('all are listed', (await L.listLinks(t.env, 'caleb')).length === 4);
}
// 3. The price checkout asks for
{
  const t = await setup();
  set(t, 'caleb', { price: 1449, cash_price: 1400, status: 'available' });
  const now = await L.puppyNow(t.env, 'caleb');
  const P = { tax_label: 'T', tax_pct: 7, puppies: { caleb: { name: 'Caleb', status: 'available', breed: 'B', page: '/puppy-caleb', price: 155200, tax: 10864, deposit: 50000 } }, moved: { old: 'caleb' } };
  check('a price saved a moment ago is charged', plan(withNow(P, 'caleb', now), 'caleb', 'full').total === 155043, now);
  check('under an old address too', plan(withNow(P, 'old', now), 'old', 'full').total === 155043);
  check('a puppy just adopted is refused', plan(withNow(P, 'caleb', { ...now, status: 'adopted' }), 'caleb', 'full').error === 409);
  check('no answer falls back to the built price', plan(withNow(P, 'caleb', null), 'caleb', 'full').total === 166064);
  check('one the site does not list stays unlisted', plan(withNow(P, 'eden', { ...now, slug: 'eden' }), 'eden', 'full').error === 404);
  const f = sessionForm('caleb', 'other', { lines: [['x', 100]] }, { link: 'abc', now: 0 });
  check('Stripe pages last an hour and carry the link', f.get('expires_at') === '3600' && f.get('metadata[link]') === 'abc' && f.get('cancel_url').endsWith('/pay/abc'));
  check('the email to Hope reads right', /Payment link paid for Joshua: \$185\.25/.test(compose({ slug: 'j', pay: 'other', live: true, amount: 18525, result: { outcome: 'no-change', name: 'Joshua' } }).body));
}
// 4. Emails to Alex
{
  const t = await setup(); const sent = mail(t.env);
  const f = (id) => A.publishFailed(t.env, { error: `GitHub PATCH: 500 ${id}` });
  check('one failed publish says nothing', await f('abc1234def') === 'counted' && !sent.length);
  check('a second one emails', await f('9999999aaa') === 'sent' && sent.length === 1);
  await f(1); check('and not again', await f(2) === 'repeat' && sent.length === 1);
  await A.publishWorked(t.env, 'c1'); await A.publishWorked(t.env, 'c2');
  check('then says once that it cleared', sent.length === 2 && /cleared/.test(sent[1]));
  t.env.ALERT_MAIL = { send: async () => { throw new Error('no'); } };
  check('one that did not send is tried again', await A.alert(t.env, { key: 'k', subject: 's', lines: [] }) === 'failed' && t.sqlite.prepare("SELECT count(*) n FROM alerts WHERE key = 'k'").get().n === 0);
}
// 5. The backup
{
  const t = await setup(); const kept = new Map([['backups/2026-01-01.json.gz', 1], ['backups/notes.txt', 1], ['pending/a.jpg', 1]]);
  t.env.FILES = { put: async (k, b) => kept.set(k, b), list: async ({ prefix }) => ({ objects: [...kept.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }), delete: async (l) => l.forEach((k) => kept.delete(k)) };
  const at = Date.parse('2026-12-28T02:00:00Z');
  check('due at first', await backupDue(t.env, at));
  const b = await backup(t.env, at);
  const back = JSON.parse(gunzipSync(Buffer.from(kept.get('backups/2026-12-28.json.gz'))));
  check('every row comes back', back.tables.records.length === t.sqlite.prepare('SELECT count(*) n FROM records').get().n && 'pay_links' in back.tables && 'people' in back.tables, b);
  check('only its own old files go', b.pruned === 1 && kept.has('backups/notes.txt') && kept.has('pending/a.jpg'));
  check('then once a night', !await backupDue(t.env, at + 5 * 3600e3) && !await backupDue(t.env, Date.parse('2026-12-29T07:59:00Z')) && await backupDue(t.env, Date.parse('2026-12-29T08:01:00Z')));
}
// 6. What somebody changed outside the editor
{
  const P = 'data/puppies.json'; const a = { slug: 'a', name: 'A', price: 1, note: 'x' }; const b = { slug: 'b', name: 'B', price: 1 };
  const u = (h, n) => undoneOutside(P, [a, b], h, n).join('|');
  check('a price fixed by hand is kept', u([{ ...a, price: 2 }, b], [a, b]) === 'A');
  check('made in both places passes', u([{ ...a, price: 2 }, b], [{ ...a, price: 2, note: 'y' }, b]) === '');
  check('her own edit elsewhere passes', u([a, b], [a, { ...b, price: 3 }]) === '');
  check('added or taken out by hand is kept', u([a, b, { slug: 'c', name: 'C' }], [a, b]) === 'C' && u([a], [a, b]) === 'B');
  check('renamed in the editor meanwhile', u([{ ...a, price: 2 }, b], [{ ...a, slug: 'z', former: ['a'], price: 2 }, b]) === '' && u([{ ...a, price: 2 }, b], [{ ...a, slug: 'z', former: ['a'] }, b]) === 'A');
  check('a new order is kept', /order/.test(u([b, a], [a, b])) && u([b, a], [b, a]) === '');
  // and through publish()
  const t = await setup(); const real = globalThis.fetch;
  const was = JSON.parse(t.published['data/puppies.json']);
  t.sqlite.prepare("INSERT INTO publishes (actor, commit_sha, started_at, finished_at, outcome) VALUES ('t', 'before', 'x', 'x', 'ok')").run();
  set(t, was[1].slug, { note: 'hers' });
  const hand = `${JSON.stringify(was.map((p, i) => (i ? p : { ...p, color: 'by hand' })), null, 2)}\n`;
  const old = t.published['data/puppies.json'];
  let gone = false;
  globalThis.fetch = async (url, init) => {
    const s = String(url);
    if (s.includes('/git/commits/before')) return gone ? new Response('{}', { status: 404 }) : new Response('{"tree":{"sha":"oldtree"}}');
    if (s.includes('/git/trees/oldtree')) { t.published['data/puppies.json'] = old; const r = await real(url, init); t.published['data/puppies.json'] = hand; return r; }
    if (s.includes('/git/blobs/')) { const r = await real(url, init).catch(() => null); if (r && r.ok) return r; t.published['data/puppies.json'] = old; const q = await real(url, init); t.published['data/puppies.json'] = hand; return q; }
    return real(url, init);
  };
  t.published['data/puppies.json'] = hand;
  const r = await publish(t.env, who).catch((e) => ({ error: e.stack }));
  check('publish stops and names it', r.code === 412 && r.error.includes(was[0].name) && t.site.commits === 0, r);
  set(t, was[0].slug, { color: 'by hand' });
  const ok = await publish(t.env, who);
  check('and goes once the editor has it too', ok.ok && t.site.commits === 1, ok);
}
done();
