#!/usr/bin/env node
// Changes going to the site by themselves: they wait until she has stopped saving, go once, try
// again after a failure, never carry something half finished, and the site is checked afterward.
// Also a puppy's video, in and out of the bucket. Everything outside is a stand-in.
//
//     node admin/autopublish.test.mjs

import { setup, checks } from './test-support.mjs';
import { autoPublishTick, publishStatus, SETTLE_SECONDS, RETRY_SECONDS } from './worker/autopublish.js';
import { liveCheckTick, WAIT_SECONDS } from './worker/livecheck.js';
import { updatePuppy, createLitter } from './worker/store.js';
import { undo, publish } from './worker/publish.js';
import { handleVideo } from './worker/videos.js';
import { ownerVideo } from '../worker/video.js';

const { check, done } = checks();
const HOPE = 'hope@example.test';
const at = (s) => Date.now() + s * 1000;
const status = (t, slug) => JSON.parse(t.sqlite.prepare("SELECT doc FROM records WHERE file='puppies' AND key=?").get(slug).doc).status;
const save = (t, status_, slug = 'joshua') => updatePuppy(t.env, slug, { status: status_, version: t.sqlite.prepare("SELECT version v FROM records WHERE file='puppies' AND key=?").get(slug).v }, HOPE);
async function on() {
  const t = await setup();
  t.env.AUTO_PUBLISH = 'on'; t.env.SITE_URL = 'https://site.test';
  t.sqlite.prepare("INSERT INTO people (email, display_name, is_admin, added_at, added_by) VALUES (?, 'Hope', 0, 'x', 'x')").run(HOPE);
  t.first = await autoPublishTick(t.env);
  return t;
}
/** Wrap the stand-in GitHub: `fn(url, init)` may answer first. */
function intercept(fn) { const f = globalThis.fetch; globalThis.fetch = async (u, i = {}) => (await fn(String(u), i)) || f(u, i); return () => { globalThis.fetch = f; }; }

{ // off, and switching on
  const t = await setup();
  await save(t, 'reserved');
  check('off until it is turned on', (await autoPublishTick(t.env, at(500))).did === 'off');
  t.env.AUTO_PUBLISH = 'on';
  check('turning it on sends nothing that was already waiting', (await autoPublishTick(t.env, at(500))).did === 'started' && (await autoPublishTick(t.env, at(600))).did === 'nothing' && t.site.commits === 0);
}
{ // the ordinary run
  const t = await on();
  check('nothing saved, nothing sent', (await autoPublishTick(t.env, at(500))).did === 'nothing');
  await save(t, 'reserved'); await save(t, 'adopted', 'caleb');
  check('waits while she is still saving', (await autoPublishTick(t.env, at(SETTLE_SECONDS - 5))).did === 'wait');
  check('the status line says waiting', (await publishStatus(t.env)).waiting === true);
  const r = await autoPublishTick(t.env, at(SETTLE_SECONDS + 5));
  check('then two saves go as one commit', r.did === 'published' && t.site.commits === 1, r);
  check('that holds both', JSON.stringify(t.site.lastTree).includes('puppies.json') && t.site.lastTree.tree.length === 1);
  const s = await publishStatus(t.env);
  check('the status line says the site is updating', !s.waiting && s.site === 'building', s);
  Object.assign(t.published, await t.files());
  check('and it does not send again', (await autoPublishTick(t.env, at(900))).did === 'nothing' && t.site.commits === 1);
  await save(t, 'available');
  check('a save right after a build waits for the gap', (await autoPublishTick(t.env, at(SETTLE_SECONDS + 5))).why === 'a build just started');
  check('and then goes', (await autoPublishTick(t.env, at(200))).did === 'published');
}
{ // undo, and Send now
  const t = await on();
  const was = status(t, 'joshua');
  await save(t, 'reserved');
  await undo(t.env, 'puppies', 'joshua', HOPE);
  check('undone before it went, nothing is sent', (await autoPublishTick(t.env, at(200))).did === 'nothing' && t.site.commits === 0 && status(t, 'joshua') === was);
  await save(t, 'reserved');
  await new Promise((r) => setTimeout(r, 5));   // a person cannot save and send in one millisecond
  await publish(t.env, { email: HOPE, person: { display_name: 'Hope' } });
  Object.assign(t.published, await t.files());
  check('after Send now the status line stops saying waiting', !(await publishStatus(t.env)).waiting);
  check('and the timer has nothing left', (await autoPublishTick(t.env, at(300))).did === 'nothing' && t.site.commits === 1);
}
{ // failures
  const t = await on();
  await save(t, 'reserved');
  let undoIt = intercept((u) => (u.includes('api.github.com') ? new Response('bad credentials', { status: 401 }) : null));
  const r = await autoPublishTick(t.env, at(100));
  check('a failure is noticed', r.did === 'failed' && (await publishStatus(t.env)).failed === true, r);
  undoIt();
  check('not hammered every minute', (await autoPublishTick(t.env, at(160))).did === 'wait');
  check('tried again after ten minutes, and it goes', (await autoPublishTick(t.env, at(105 + RETRY_SECONDS))).did === 'published');
  check('and the failure is forgotten', (await publishStatus(t.env)).failed === false);
  const b = await on();
  await save(b, 'reserved');
  undoIt = intercept((u, i) => (u.includes('/git/refs/heads/') && i.method === 'PATCH' ? new Response('not a fast forward', { status: 422 }) : null));
  const m = await autoPublishTick(b.env, at(100)); undoIt();
  check('another commit landing first is not a failure', m.did === 'wait' && !(await publishStatus(b.env)).failed, m);
  check('it goes on the next minute', (await autoPublishTick(b.env, at(160))).did === 'published');
}
{ // half finished
  const t = await on();
  const doc = JSON.parse(t.sqlite.prepare("SELECT doc FROM records WHERE file='litters' LIMIT 1").get().doc);
  await createLitter(t.env, { dam: doc.dam, sire: doc.sire, due: '2027-03-01' }, HOPE);
  t.sqlite.prepare("UPDATE records SET doc = json_set(doc, '$.photos[#]', 'joshua-99') WHERE file='puppies' AND key='joshua'").run();
  const r = await autoPublishTick(t.env, at(100));
  check('a photo that never arrived stops the send', r.did === 'failed' && t.site.commits === 0, r);
  t.sqlite.prepare("UPDATE records SET doc = json_remove(doc, '$.photos[#-1]') WHERE file='puppies' AND key='joshua'").run();
  await save(t, 'reserved');
  t.sqlite.prepare('UPDATE audit SET created_at = ? WHERE id = (SELECT max(id) FROM audit)').run(new Date(at(110)).toISOString());
  check('a new save tries again without the ten minutes', (await autoPublishTick(t.env, at(SETTLE_SECONDS + 110))).did === 'published');
}
{ // a payment whose own commit failed
  const t = await on();
  t.sqlite.prepare("UPDATE records SET doc = json_set(doc, '$.status', 'reserved') WHERE file='puppies' AND key='joshua'").run();
  t.sqlite.prepare("INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES ('puppies','joshua','status','paid','stripe',?)").run(new Date().toISOString());
  check('a payment the site missed is carried by the timer', (await autoPublishTick(t.env, at(100))).did === 'published');
}
{ // did it reach the site
  const sha = 'a'.repeat(40); const old = 'b'.repeat(40);
  const t = await on(); let live = old; let ahead = 'behind';
  const row = () => t.sqlite.prepare('INSERT INTO publishes (actor, commit_sha, summary_json, started_at, finished_at, outcome) VALUES (?, ?, ?, ?, ?, ?)').run(HOPE, sha, '{}', new Date().toISOString(), new Date().toISOString(), 'ok');
  let agent = '';
  const back = intercept((u, i) => {
    if (u.startsWith('https://site.test/build.json')) { agent = i.headers['User-Agent']; return live ? new Response(JSON.stringify({ commit: live })) : new Response('no', { status: 404 }); }
    return u.includes('/compare/') ? new Response(JSON.stringify({ status: ahead })) : null;
  });
  row();
  check('not looked at in the first minute', (await liveCheckTick(t.env, at(20))).did === 'wait');
  check('still on the old build', (await liveCheckTick(t.env, at(120))).did === 'wait' && !!agent);
  check('one rebuild after fifteen minutes', (await liveCheckTick(t.env, at(WAIT_SECONDS + 5))).did === 'retried' && t.site.commits === 1);
  check('and only one', (await liveCheckTick(t.env, at(WAIT_SECONDS + 100))).did === 'wait' && t.site.commits === 1);
  check('then it says so', (await liveCheckTick(t.env, at(2 * WAIT_SECONDS + 20))).did === 'missing' && (await publishStatus(t.env)).site === 'missing');
  row(); ahead = 'ahead';
  check('a later commit counts', (await liveCheckTick(t.env, at(120))).did === 'live' && (await publishStatus(t.env)).site === 'live');
  row(); live = null;
  check('a site with no stamp is left alone', (await liveCheckTick(t.env, at(WAIT_SECONDS + 5))).did === 'unknown' && t.site.commits === 1);
  back();
}
{ // video
  const t = await setup(); const store = new Map();
  const bytes = (v) => (v instanceof Uint8Array ? v : new Uint8Array(v));
  const FILES = {
    put: async (k, v) => { store.set(k, bytes(v)); }, head: async (k) => (store.has(k) ? { size: store.get(k).length } : null),
    get: async (k, o) => (store.has(k) ? { body: o?.range ? store.get(k).slice(o.range.offset, o.range.offset + o.range.length) : store.get(k) } : null),
  };
  t.env.FILES = FILES;
  const clip = new Uint8Array(1000).map((_, i) => i % 251); clip.set([0, 0, 0, 24, 102, 116, 121, 112]);
  const send = (key, v = clip, p = new Uint8Array([255, 216, 1])) => {
    const f = new FormData(); f.append('video', new Blob([v]), 'v.mp4'); f.append('poster', new Blob([p]), 'p.jpg');
    return handleVideo(new Request('https://x/api/video', { method: 'POST', body: f }), t.env, new URL(`https://x/api/video?key=${key}`), { email: HOPE });
  };
  const no = async (fn) => { try { await fn(); return 0; } catch (e) { return e.status; } };
  const { name } = await (await send('joshua')).json();
  check('a video is stored under a name nobody can guess', /^joshua-[0-9a-f]{12}$/.test(name) && store.has(`video/${name}.mp4`) && store.has(`video/${name}.jpg`), name);
  check('something else is refused', await no(() => send('joshua', new Uint8Array(50))) === 415 && await no(() => send('nobody')) === 404);
  const v = t.sqlite.prepare("SELECT version v FROM records WHERE file='puppies' AND key='joshua'").get().v;
  check('another puppy cannot take it', await no(() => updatePuppy(t.env, 'caleb', { video: name, version: t.sqlite.prepare("SELECT version v FROM records WHERE file='puppies' AND key='caleb'").get().v }, HOPE)) === 400);
  const r = await updatePuppy(t.env, 'joshua', { video: name, version: v }, HOPE);
  check('the puppy keeps its name, and taking it off leaves no trace', r.doc.video === name && !('video' in (await updatePuppy(t.env, 'joshua', { video: null, version: r.version }, HOPE)).doc));
  const get = (p, h = {}, method = 'GET') => ownerVideo(new Request(`https://x${p}`, { headers: h, method }), { FILES });
  const two = await get(`/video/${name}.mp4`, { Range: 'bytes=0-1' });
  check('an iPhone\'s first question gets a 206 with two bytes', two.status === 206 && two.headers.get('Content-Range') === 'bytes 0-1/1000' && (await two.arrayBuffer()).byteLength === 2);
  const tail = await get(`/video/${name}.mp4`, { Range: 'bytes=-10' });
  check('the last bytes', tail.status === 206 && bytes(await tail.arrayBuffer())[9] === clip[999]);
  check('the whole file, and just its size', (await get(`/video/${name}.mp4`)).status === 200 && (await get(`/video/${name}.mp4`, {}, 'HEAD')).headers.get('Content-Length') === '1000');
  check('past the end', (await get(`/video/${name}.mp4`, { Range: 'bytes=5000-' })).status === 416);
  store.set('pending/puppies/x.jpg', new Uint8Array(3));
  check('nothing else in the bucket can be read', (await get('/video/../pending/puppies/x.jpg')).status === 404 && (await get('/video/%2e%2e/pending/puppies/x.jpg')).status === 404 && (await get('/video/pending/puppies/x.jpg')).status === 404);
}
{ // a payment landing in the middle, from the second try at breaking it
  const paid = (t, slug = 'joshua') => {
    t.sqlite.prepare("UPDATE records SET doc = json_set(doc, '$.status', 'reserved'), version = version + 1 WHERE file='puppies' AND key=?").run(slug);
    t.sqlite.prepare("INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES ('puppies', ?, 'status', 'reserved', 'stripe', ?)").run(slug, new Date().toISOString());
  };
  const t = await on();
  await save(t, 'adopted', 'caleb');
  let hit = false;
  let off = intercept((u) => { if (!hit && u.includes('/git/ref/heads/')) { hit = true; paid(t); } return null; });
  await publish(t.env, { email: HOPE, person: { display_name: 'Hope' } }); off();
  const sent = JSON.parse(t.site.lastTree.tree.find((e) => e.path.endsWith('puppies.json')).content);
  check('the branch is read before the data, so a payment in between goes along', hit && sent.find((p) => p.slug === 'joshua').status === 'reserved');
  const b = await on();
  await save(b, 'reserved');
  const all = b.env.DB.prepare.bind(b.env.DB); hit = false;
  b.env.DB.prepare = (q) => { if (!hit && /actor FROM audit WHERE file = 'puppies'/.test(q)) { hit = true; const st = all(q); const bind = st.bind.bind(st); st.bind = (...a) => { const x = bind(...a); const go = x.all.bind(x); x.all = async () => { const r = await go(); paid(b); return r; }; return x; }; return st; } return all(q); };
  const r = await undo(b.env, 'puppies', 'joshua', HOPE);
  check('Undo never writes over a payment that lands while it looks', hit && !r.ok && r.code === 409 && status(b, 'joshua') === 'reserved', r);
}
{ // saved while it runs, undo of what already went, and a lost answer
  const t = await on();
  await save(t, 'reserved');
  let hit = false;
  let off = intercept(async (u, i) => { if (!hit && u.endsWith('/git/trees') && i.method === 'POST') { hit = true; await new Promise((r) => setTimeout(r, 5)); await save(t, 'adopted', 'caleb'); } return null; });
  await autoPublishTick(t.env, at(100)); off();
  check('a save made while it runs still says waiting', hit && (await publishStatus(t.env)).waiting === true);
  Object.assign(t.published, JSON.parse(JSON.stringify(await t.files())));
  const u = await undo(t.env, 'puppies', 'joshua', HOPE);
  check('undoing something already on the site says so', !u.ok && /already on the site/.test(u.error), u);
  const b = await on();
  await save(b, 'reserved');
  let moved = null;
  off = intercept((x, i) => {
    if (x.includes('/git/refs/heads/') && i.method === 'PATCH') { moved = JSON.parse(i.body).sha; return new Response('gone', { status: 502 }); }
    if (moved && x.includes('/git/ref/heads/')) return Response.json({ object: { sha: moved } });
    return null;
  });
  const r = await autoPublishTick(b.env, at(100)); off();
  check('a commit GitHub took is not called a failure when the answer is lost', r.did === 'published' && !(await publishStatus(b.env)).failed, r);
}
{ // refused for good, never pausing, off and on again
  const t = await on();
  await save(t, 'reserved');
  const off = intercept((u, i) => (u.includes('/git/refs/heads/') && i.method === 'PATCH' ? new Response('rule', { status: 422 }) : null));
  const did = [];
  for (let n = 0; n < 6; n += 1) did.push((await autoPublishTick(t.env, at(100 + 60 * n))).did);
  off();
  check('a refusal that never ends becomes a failure and slows down', did[2] === 'failed' && did[3] === 'wait' && t.sqlite.prepare("SELECT count(*) n FROM publishes").get().n === 3, did);
  const b = await on();
  await save(b, 'reserved');
  b.sqlite.prepare("UPDATE audit SET created_at = ? WHERE id = (SELECT max(id) FROM audit)").run(new Date(at(-700)).toISOString());
  await save(b, 'adopted', 'caleb');
  check('saves with no pause still go after ten minutes', (await autoPublishTick(b.env, at(5))).did === 'published');
  const c = await on();
  c.env.AUTO_PUBLISH = 'off'; await autoPublishTick(c.env);
  await save(c, 'reserved');
  c.env.AUTO_PUBLISH = 'on';
  check('switching it back on starts from there', (await autoPublishTick(c.env, at(300))).did === 'started' && (await autoPublishTick(c.env, at(400))).did === 'nothing');
}
{ // the live check does not give up, or guess
  const t = await on();
  await save(t, 'reserved');
  await autoPublishTick(t.env, at(100));
  const sha = 'a'.repeat(40);
  t.sqlite.prepare('UPDATE publishes SET commit_sha = ?').run(sha);
  let answer = () => new Response('down', { status: 503 });
  const off = intercept((u) => (u.startsWith('https://site.test/build.json') ? answer() : null));
  await liveCheckTick(t.env, at(WAIT_SECONDS + 200));
  check('a site nobody could read is not called up to date', (await publishStatus(t.env)).site === 'unknown');
  t.sqlite.prepare("UPDATE live_checks SET state = 'missing'").run();
  answer = () => Response.json({ commit: sha });
  await liveCheckTick(t.env, at(WAIT_SECONDS + 260));
  check('it waits before looking again', (await publishStatus(t.env)).site === 'missing');
  await liveCheckTick(t.env, at(WAIT_SECONDS + 1000));
  check('and "tell Alex" clears once the site has it', (await publishStatus(t.env)).site === 'live');
  off();
}
done();
