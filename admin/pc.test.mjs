// node admin/pc.test.mjs  -- automated listing on Puppy Connection (worker/pc.js), against a stand-in that
// answers as its portal does. Nothing leaves this machine.
import { checks, setup, ACTOR } from './test-support.mjs';
import * as P from './worker/pc.js';
import * as S from './worker/store.js';

const { check, done } = checks();
const no = async (fn) => { try { await fn(); return ''; } catch (e) { return `${e.status || ''} ${e.message}`; } };
const doc = (t, file, key) => JSON.parse(t.sqlite.prepare('SELECT doc FROM records WHERE file = ? AND key = ?').get(file, key).doc);
let n = 0;
/** A save as the editor makes it: the record and its history line. */
const save = (t, key, ch, file = 'puppies') => {
  t.sqlite.prepare('UPDATE records SET doc = ? WHERE file = ? AND key = ?').run(JSON.stringify({ ...doc(t, file, key), ...ch }), file, key);
  t.sqlite.prepare("INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, 'save', '', ?, ?)").run(file, key, ACTOR, new Date(Date.now() + (n += 1)).toISOString());
};
const row = (t, id) => t.sqlite.prepare('SELECT * FROM pc_listings WHERE source_id = ?').get(id);

/** Puppy Connection's side: puppies by source id, with what was asked of it. */
function theirs(t, { plan = false } = {}) {
  const pups = new Map(); const calls = []; const st = { down: false, key: 'k', hand: [], site: 200, docs: [], free: false };
  const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url); const m = init.method || 'GET';
    if (u.origin === 'https://s.test') { calls.push(`site ${u.pathname}`); return new Response(new Uint8Array(9), { status: st.site, headers: { 'Content-Type': /pdf$/.test(u.pathname) ? 'application/pdf' : 'image/jpeg' } }); }
    calls.push(`${m} ${u.pathname}`);
    if (st.down) return J({ error: 'x' }, 503);
    if (init.headers.Authorization !== `Bearer ${st.key}`) return J({ error: 'no' }, 401);
    const id = decodeURIComponent((u.pathname.match(/puppies\/([^/]+)/) || [])[1] || '');
    const state = (p) => ({ id: p.id, photos: p.photos, next_position: p.photos.length, max_photos: 15, publication_state: p.pub, payment_state: p.pay, availability: p.body.availability, is_public: p.pub === 'published', url: 'https://pc.test/x', mom: { id: 'm1', from_editor: true, has_photo: p.mom }, dad: { id: 'd1', from_editor: false, has_photo: true } });
    if (u.pathname === '/api/auto/listings') return J({ free: st.free, fee_cents: st.free ? 0 : 1499, plan: null, puppies: [...st.hand, ...[...pups].map(([k, p]) => ({ ...state(p), source_id: k, name: p.body.name, born_on: p.body.born_on }))] });
    if (u.pathname === '/api/auto/checkout') return J({ url: 'https://pay.test', count: 1, total_cents: 1499 });
    if (/documents/.test(u.pathname)) { st.docs.push([u.searchParams.get('source'), u.searchParams.get('title'), init.headers['Content-Type']]); return J({ id: 'd' }); }
    if (/parents/.test(u.pathname)) { for (const p of pups.values()) p.mom = true; return J({ ok: true }); }
    let p = pups.get(id);
    if (m === 'PUT') {
      const body = JSON.parse(init.body); let linked = false;
      if (p && p.gone) return J({ error: 'It was removed on Puppy Connection.' }, 409);
      if (!p) { const h = st.hand.findIndex((x) => x.name === body.name); linked = h >= 0; if (linked) st.hand.splice(h, 1); p = { id: `pc-${id}`, photos: linked ? [{ source_id: null }, { source_id: null }] : [], pub: linked ? 'published' : 'draft', pay: linked ? 'paid' : 'unpaid', mom: linked, puts: [] }; pups.set(id, p); }
      p.body = body; p.puts.push(body);
      return J({ ...state(p), linked });
    }
    if (!p) return J({ error: 'none' }, 404);
    if (/photos$/.test(u.pathname)) { const s = u.searchParams.get('source'); p.photos.push({ source_id: s, at: Number(u.searchParams.get('at')) }); return J({ quality: 'pass', messages: [] }); }
    if (/publish$/.test(u.pathname)) { if (plan) { p.pub = 'published'; p.pay = 'paid'; } return J({ ...state(p), reason: plan ? null : 'no_plan' }); }
    if (/unlist$/.test(u.pathname)) { p.un = JSON.parse(init.body); return J({ ok: true }); }
    if (/order$/.test(u.pathname)) { p.order = JSON.parse(init.body); return J({ ok: true }); }
    throw new Error(`unexpected ${m} ${url}`);
  };
  Object.assign(t.env, { PC_KEY: 'k', PC_ORIGIN: 'https://pc.test', SITE_URL: 'https://s.test' });
  return { pups, calls, st };
}
const run = async (t, times = 6) => { let r; for (let i = 0; i < times; i += 1) { r = await P.pcTick(t.env); if (!r.left) break; } return r; };
const ready = (t, key = 'caleb') => save(t, key, { status: 'available', off: undefined });

{ // Off until the key is in
  const t = await setup(); const pc = theirs(t); delete t.env.PC_KEY;
  check('with no key nothing shows, runs or sends', (await P.pcTick(t.env)).did === 'off' && !(await P.pcLook(t.env, ['caleb'])).on && /not switched on/.test(await no(() => P.pcList(t.env, ['caleb'], ACTOR))) && !pc.calls.length);
}
{ // A first send, and what follows
  const t = await setup(); const pc = theirs(t); ready(t);
  const p = doc(t, 'puppies', 'caleb'); const l = doc(t, 'litters', p.litter);
  const before = await P.pcLook(t.env, ['caleb']);
  check('the panel offers it, with the fee', before.rows[0].can && before.rows[0].say === 'Not listed' && before.fee === 1499, before);
  await P.pcList(t.env, ['caleb'], ACTOR); await P.pcList(t.env, ['caleb'], ACTOR);
  check('pressed twice, queued once', t.sqlite.prepare('SELECT count(*) AS n FROM pc_listings').get().n === 1);
  await run(t);
  const it = pc.pups.get('caleb'); const b = it.body;
  check('price, flat deposit and dates', b.price === (p.price ?? l.price) && b.deposit === l.deposit && b.born_on === l.born && b.ready_on === l.home, b);
  check('the application is where families go, by name', b.apply_url === 'https://s.test/apply?puppy=Caleb' && b.breeder_url === 'https://s.test/puppy-caleb');
  check('the cash price is not sent', !JSON.stringify(b).includes('cash') && b.price !== (p.cash_price ?? l.cash_price));
  check('both parents, and what goes home', b.mom.name === doc(t, 'adults', l.dam).name && b.mom.weight_lb > 0 && b.dad.name === doc(t, 'adults', l.sire).name && b.includes.length === doc(t, 'breeds', 'munchkin-bernedoodle').kit.length, b.mom);
  check('the photos on the page, in order, 15 at most', JSON.stringify([...it.photos].sort((a, z) => a.at - z.at).map((x) => x.source_id)) === JSON.stringify(p.page_photos.slice(0, 15)));
  check('mom\u2019s photo goes once', it.mom && pc.calls.filter((c) => /parents.*photo$/.test(c)).length === 1);
  check('waiting for payment', (await P.pcLook(t.env, ['caleb'])).rows[0].state === 'pay');
  check('one history line, which never starts a publish', t.sqlite.prepare("SELECT count(*) AS n FROM audit WHERE action = 'pc-list'").get().n === 1);
  let c = pc.calls.length; await P.pcTick(t.env); await P.pcTick(t.env);
  check('a quiet minute asks nothing', pc.calls.length === c, pc.calls.slice(c));
  save(t, 'joshua', { note: 'x' }); await P.pcTick(t.env);
  check('another puppy\u2019s save sends nothing', pc.calls.length === c);
  save(t, p.litter, { price: l.price + 100, deposit: l.deposit + 50 }, 'litters'); await run(t);
  check('a new litter price and deposit follow', it.body.price === (p.price ?? l.price + 100) && it.body.deposit === l.deposit + 50 && it.body.was === 'available', it.body);
  save(t, 'caleb', { status: 'reserved' }); await run(t);
  check('a reservation shows as pending, and the deposit is left alone', it.body.availability === 'pending' && it.body.deposit === null, it.body);
  save(t, 'caleb', { status: 'adopted' }); await run(t);
  check('an adoption follows, and says what it was', it.body.availability === 'placed' && it.body.was === 'pending');
  t.sqlite.prepare("UPDATE records SET key = 'caleb-b', doc = ? WHERE file = 'puppies' AND key = 'caleb'").run(JSON.stringify({ ...doc(t, 'puppies', 'caleb'), slug: 'caleb-b', status: 'available', former: ['caleb'] }));
  save(t, 'caleb-b', {}); await run(t);
  check('a new address keeps the same listing', pc.pups.size === 1 && it.body.breeder_url === 'https://s.test/puppy-caleb-b' && (await P.pcLook(t.env, ['caleb-b'])).rows[0].stop);
  await P.pcStop(t.env, 'caleb-b', false, ACTOR);
  check('stop following leaves it there', it.un.remove === false && !row(t, 'caleb'));
}
{ // Her words, the parents' details and their health records
  const t = await setup(); const pc = theirs(t, { plan: true }); pc.st.free = true;
  const cur = () => t.sqlite.prepare("SELECT version FROM records WHERE file = 'puppies' AND key = 'caleb'").get().version;
  ready(t); const told = 'He loves a lap.\n\nHe is the calm one.';
  await S.updatePuppy(t.env, 'caleb', { about: told, version: cur() }, ACTOR);
  check('a description is kept as typed', doc(t, 'puppies', 'caleb').about === told, doc(t, 'puppies', 'caleb').about);
  check('the panel says there is no fee', (await P.pcLook(t.env, ['caleb'])).free === true);
  await P.pcList(t.env, ['caleb'], ACTOR); await run(t);
  const b = pc.pups.get('caleb').body;
  check('it goes with the first send', b.description === told);
  check('Troy goes with her breed as it is named there', b.mom.breed === 'mini-bernedoodle' && !b.mom.registry, b.mom);
  check('and Bip Finch with his registration', b.dad.breed === 'cavalier-king-charles-spaniel' && b.dad.registry === 'AKC' && b.dad.registration === 'TS65827904', b.dad);
  check('the health records on this site go once, as PDFs with their names', JSON.stringify(pc.st.docs) === JSON.stringify([['records/troy-wisdom-panel-2026-02-21.pdf', 'Wisdom Panel report', 'application/pdf'], ['records/troy-ofa-eyes-2026-08-14.pdf', 'OFA eye certificate', 'application/pdf']]), pc.st.docs);
  const c = pc.calls.length;
  await S.updatePuppy(t.env, 'caleb', { about: 'New words.', version: cur() }, ACTOR); await run(t);
  const it = pc.pups.get('caleb');
  check('new words follow, with the words sent before', pc.calls.length > c && it.body.description === 'New words.' && it.body.description_was === told, it.body);
  await S.updatePuppy(t.env, 'caleb', { about: '', version: cur() }, ACTOR);
  check('emptied, it leaves no trace in the site\u2019s data', !('about' in doc(t, 'puppies', 'caleb')));
}
{ // Caleb's own case: typed in there by hand
  const t = await setup(); const pc = theirs(t); ready(t);
  const p = doc(t, 'puppies', 'caleb');
  pc.st.hand.push({ source_id: null, name: 'Caleb', born_on: doc(t, 'litters', p.litter).born, url: 'https://pc.test/hand' });
  check('the panel sees it', (await P.pcLook(t.env, ['caleb'])).rows[0].hand);
  await P.pcList(t.env, ['caleb'], ACTOR); await run(t);
  const it = pc.pups.get('caleb');
  check('joined, with no photo sent and no second payment', it.photos.length === 2 && !pc.calls.some((c) => /publish$/.test(c)) && (await P.pcLook(t.env, ['caleb'])).rows[0].state === 'live', it.photos);
  save(t, 'caleb', { photos: [...p.photos, 'caleb-99'], page_photos: ['caleb-99', ...p.page_photos] }); await run(t);
  check('a photo added later is sent', it.photos.length === 3 && it.photos[2].source_id === 'caleb-99', it.photos);
}
{ // On a plan it goes live, and taking it off is for good
  const t = await setup(); const pc = theirs(t, { plan: true }); ready(t);
  await P.pcList(t.env, ['caleb'], ACTOR); await run(t);
  check('on a plan it goes live by itself', (await P.pcLook(t.env, ['caleb'])).rows[0].say === 'Live');
  pc.pups.get('caleb').gone = true; save(t, 'caleb', { price: 1111, cash_price: 1100 }); await run(t);
  check('removed there: it says so and stops asking', row(t, 'caleb').state === 'failed' && (await P.pcTick(t.env)).did === 'nothing', row(t, 'caleb'));
  await P.pcStop(t.env, 'caleb', true, ACTOR);
  check('take it off asks for removal', pc.pups.get('caleb').un.remove === true && !row(t, 'caleb'));
}
{ // When it goes wrong
  const t = await setup(); const pc = theirs(t); ready(t);
  await P.pcList(t.env, ['caleb'], ACTOR);
  pc.st.down = true; const r = await P.pcTick(t.env);
  check('not answering: kept, and said', r.problem && r.left === 1 && row(t, 'caleb').state === 'queued', r);
  pc.st.down = false; await run(t);
  check('and sent when it is back', row(t, 'caleb').state === 'listed' && !row(t, 'caleb').error);
  pc.st.site = 503; save(t, 'caleb', { page_photos: ['caleb-99', ...doc(t, 'puppies', 'caleb').page_photos] });
  const m = await P.pcTick(t.env); pc.st.site = 200; await run(t);
  check('a photo the site could not give is tried again', m.left === 1 && pc.pups.get('caleb').photos.some((x) => x.source_id === 'caleb-99'), m);
  pc.st.key = 'new'; save(t, 'caleb', { price: 1111, cash_price: 1100 });
  check('a wrong key says so', /did not accept/.test((await P.pcTick(t.env)).problem) && /did not accept/.test((await P.pcLook(t.env, ['caleb'])).note));
  save(t, 'joshua', { status: 'adopted' });
  const why = await no(() => P.pcList(t.env, ['joshua'], ACTOR));
  check('an adopted puppy is refused in words', /gone to a family/.test(why), why);
}
done();
