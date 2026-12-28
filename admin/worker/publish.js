// The database back into the website, as one commit.
//
// Publish writes data/*.json and every photo those files name that has been uploaded but
// never committed, in a single commit on main. Workers Builds then runs scripts/ci-build.sh
// (encode_uploads.py, then scaffold.py) and deploys. Adapted from the Teapup editor, which
// has published this way since 2026-09-12.
//
// It refuses rather than guesses: with no token it says publishing is not set up, with
// nothing changed it says so, with another publish running it waits, and if any photo the
// data names exists neither on the site nor in the uploads it stops before committing,
// because that build would fail.

import { exportAll, FILES } from '../lib/files.mjs';
import { brokenLinks, dependents } from '../lib/links.mjs';
import { undoneOutside } from '../lib/outside.mjs';
import { changeWords, nameOf } from '../lib/words.mjs';
import { audit, db, NOW } from './store.js';
import { atVersion } from './core.js';

const API = 'https://api.github.com';

function headers(env) {
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'blessyourpaws-editor',
    'Content-Type': 'application/json',
  };
}

export async function gh(env, path, init = {}) {
  const res = await fetch(`${API}/repos/${env.GITHUB_REPO}${path}`, { ...init, headers: headers(env) });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub ${init.method || 'GET'} ${path}: ${res.status} ${body.slice(0, 300)}`);
  }
  return res.json();
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The sha git gives this content, so unchanged files drop out without asking GitHub. */
async function gitBlobSha(bytes) {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const joined = new Uint8Array(header.length + bytes.byteLength);
  joined.set(header, 0);
  joined.set(new Uint8Array(bytes), header.length);
  const digest = await crypto.subtle.digest('SHA-1', joined);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function tree(env, commitSha) {
  const commit = await gh(env, `/git/commits/${commitSha}`);
  const t = await gh(env, `/git/trees/${commit.tree.sha}?recursive=1`);
  const paths = new Map();
  for (const e of t.tree || []) if (e.type === 'blob') paths.set(e.path, e.sha);
  return { treeSha: commit.tree.sha, paths, truncated: !!t.truncated };
}

async function blobText(env, sha) {
  const blob = await gh(env, `/git/blobs/${sha}`);
  const raw = atob((blob.content || '').replace(/\n/g, ''));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Every photo stem the data names, with the folder it lives in. */
function stemsIn(files) {
  const out = [];
  for (const p of JSON.parse(files[FILES.puppies])) for (const s of p.photos) out.push(['puppies', s]);
  for (const a of JSON.parse(files[FILES.adults])) out.push(['dogs', a.photo]);
  for (const l of JSON.parse(files[FILES.litters])) out.push(['puppies', l.photo]);
  for (const b of JSON.parse(files[FILES.breeds])) out.push(['puppies', b.photo]);
  return out.filter(([, stem]) => stem);   // a new litter or breed has no photo until one is added
}

/** The site as it is now, and what a publish would change. Shared by preview and publish.
 *
 * Photo bytes are NOT read here. A batch of 46 photos once held every one in memory and then
 * sent one GitHub request per photo, which ran past the Workers limit of 50 outside requests in
 * one invocation (2026-10-18, "Too many subrequests"). Photos are now staged in rounds by
 * stagePhotos() below, and only their records are listed here.
 */
async function plan(env) {
  // The branch first, then the data. A payment that commits its own status in between then makes
  // GitHub refuse this commit. The other way round, this put a paid puppy back up for sale.
  const head = await gh(env, `/git/ref/heads/${env.GITHUB_BRANCH}`);
  const parent = head.object.sha;
  const files = await exportAll(db(env));
  const { treeSha, paths, truncated } = await tree(env, parent);
  if (truncated) throw new Error('The repository listing came back truncated, so what changed cannot be known.');

  const uploads = await db(env).all('SELECT key, repo_path, stem, committed, blob_sha, staged_at FROM uploads');
  const byStem = Object.fromEntries(uploads.map((u) => [u.stem, u]));
  const enc = new TextEncoder();
  const changed = [];
  const missing = [];
  const photos = [];
  for (const [folder, stem] of stemsIn(files)) {
    if (paths.has(`img/${folder}/${stem}.jpg`) || paths.has(`uploads/${folder}/${stem}.jpg`)) continue;
    const u = byStem[stem];
    if (!u) { missing.push(stem); continue; }
    photos.push(u);
  }
  for (const [path, text] of Object.entries(files)) {
    const bytes = enc.encode(text);
    if (paths.get(path) !== await gitBlobSha(bytes)) changed.push({ path, text });
  }
  return { files, parent, treeSha, paths, changed, photos, missing };
}

/**
 * What this publish would undo that somebody changed on the site outside the editor, by name. Free
 * when nothing was committed since the editor's own last commit, two reads when something was, and
 * two more for each data file it touched.
 */
async function outsideUndone(env, p) {
  const [last] = await db(env).all("SELECT commit_sha FROM publishes WHERE outcome IN ('ok', 'stripe') AND commit_sha IS NOT NULL ORDER BY id DESC LIMIT 1");
  if (!last || last.commit_sha === p.parent) return [];
  let before;
  try { before = await tree(env, last.commit_sha); } catch (err) {
    // That commit is gone from GitHub, so there is nothing to compare with.
    if (!/: 404 /.test(String(err.message))) throw err;
    console.warn('overwrite check skipped', last.commit_sha);
    return [];
  }
  const out = [];
  for (const { path, text } of p.changed) {
    const was = before.paths.get(path); const now = p.paths.get(path);
    if (was === now) continue;
    const list = async (sha) => (sha ? JSON.parse(await blobText(env, sha)) : []);
    out.push(...undoneOutside(path, await list(was), await list(now), JSON.parse(text)));
  }
  return out;
}
const undoneWords = (list) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''} changed on the site outside this editor, and sending now would undo that. Your saves are kept.`;

/**
 * Record a commit the editor made outside publish(), a payment's one-line status, so the check above
 * does not take it for somebody else's. Only when it sits straight on the last commit known here, so a
 * change by hand in between is still caught. Not 'ok', because "last published" reads that.
 */
export async function recordEditorCommit(env, { sha, parent, actor, summary }) {
  const [last] = await db(env).all("SELECT commit_sha FROM publishes WHERE outcome IN ('ok', 'stripe') AND commit_sha IS NOT NULL ORDER BY id DESC LIMIT 1");
  if (!last || !parent || last.commit_sha !== parent) return;
  await db(env).run("INSERT INTO publishes (actor, commit_sha, summary_json, started_at, finished_at, outcome) VALUES (?, ?, ?, ?, ?, 'stripe')",
    [actor, sha, JSON.stringify(summary), NOW(), NOW()]);
}

// How many photos one request sends to GitHub. Each is one outside request, the commit needs
// about six more, and the Free plan allows 50 per invocation.
const PHOTOS_PER_ROUND = 30;
// A blob GitHub has but no commit points at may be cleaned away eventually, so a staged photo
// older than this is sent again rather than trusted.
const STAGED_FRESH_HOURS = 24;

function isFresh(u) {
  return u.blob_sha && u.staged_at && (Date.now() - Date.parse(u.staged_at)) < STAGED_FRESH_HOURS * 3600e3;
}

/** Send up to one round of photos to GitHub as blobs, and record each blob's sha. */
async function stagePhotos(env, photos) {
  const todo = photos.filter((u) => !isFresh(u)).slice(0, PHOTOS_PER_ROUND);
  const missing = [];
  const done = {};
  try {
    for (const u of todo) {
      const obj = await env.FILES.get(u.key);
      if (!obj) { missing.push(u.stem); continue; }
      const blob = await gh(env, '/git/blobs', {
        method: 'POST',
        body: JSON.stringify({ content: toBase64(await obj.arrayBuffer()), encoding: 'base64' }),
      });
      done[u.key] = blob.sha;
      u.blob_sha = blob.sha;
      u.staged_at = NOW();
    }
  } finally {
    // One statement for the round, and kept when GitHub stops partway. D1 allows 50 queries a run
    // on the Free plan, so one per photo would run out.
    if (Object.keys(done).length) {
      await db(env).run('UPDATE uploads SET staged_at = ?1, blob_sha = (SELECT value FROM json_each(?2) j WHERE j.key = uploads.key) WHERE key IN (SELECT j.key FROM json_each(?2) j)', [NOW(), JSON.stringify(done)]);
    }
  }
  return { sent: todo.length - missing.length, missing };
}

// The key a change of order carries, so Undo can tell it from a record.
const ORDER = '*order*';

const PLURAL = { puppies: 'puppies', litters: 'litters', adults: 'parents', reviews: 'reviews', breeds: 'breeds' };

/** Record-level differences between the site's copy of a file and the editor's. */
export function diffFile(file, was, now, nowKeys = []) {
  // Puppies, litters and parents match on slug. Reviews have no slug in the file, so they
  // match on who the review is from, and each change carries the review's database key
  // (nowKeys, in export order) so Undo can find it.
  const out = [];
  const a = new Map((was || []).map((r) => [file === 'reviews' ? r.attribution : r.slug, r]));
  // A puppy whose page address moved is the same puppy, found on the site by the old one.
  const ident = (r) => (file === 'reviews' ? r.attribution : [r.slug, ...(r.former || [])].find((s) => a.has(s)) || r.slug);
  const seen = new Set();
  (now || []).forEach((rec, i) => {
    const id = ident(rec);
    seen.add(id);
    const key = file === 'reviews' ? (nowKeys[i] || id) : rec.slug;
    const old = a.get(id);
    if (!old) { out.push({ file, key, what: `${nameOf(file, rec)} added` }); return; }
    const bits = changeWords(file, old, rec);
    if (bits.length) out.push({ file, key, what: `${nameOf(file, rec)}: ${bits.join('; ')}` });
  });
  if (file !== 'reviews') for (const [id, rec] of a) if (!seen.has(id)) out.push({ file, key: id, what: `${nameOf(file, rec)} taken off the list` });
  // The records both copies have, in each one's order.
  const inNow = new Set((now || []).map(ident));
  const before = (was || []).map(ident).filter((id) => inNow.has(id));
  const after = (now || []).map(ident).filter((id) => a.has(id));
  if (JSON.stringify(before) !== JSON.stringify(after)) out.push({ file, key: ORDER, what: `The ${PLURAL[file]} are in a new order` });
  // The caller only asks about files that differ, so a difference none of the above can name
  // is still said out loud. An empty list here would leave Publish switched off.
  if (!out.length && JSON.stringify(was) !== JSON.stringify(now)) out.push({ file, key: null, what: `A small change to the ${PLURAL[file]}` });
  return out;
}

export async function pending(env) {
  if (!env.GITHUB_TOKEN) return { ok: false, notSetUp: true, error: 'Publishing is not set up yet. Alex needs to add the repository token.' };
  const p = await plan(env);
  const list = [];
  for (const [file, path] of Object.entries(FILES)) {
    const now = JSON.parse(p.files[path]);
    const sha = p.paths.get(path);
    const was = sha ? JSON.parse(await blobText(env, sha)) : [];
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    const keys = file === 'reviews' ? (await db(env).all("SELECT key FROM records WHERE file = 'reviews' ORDER BY sort_order, key")).map((r) => r.key) : [];
    list.push(...diffFile(file, was, now, keys));
  }
  const [last] = await db(env).all("SELECT actor, finished_at FROM publishes WHERE outcome = 'ok' ORDER BY id DESC LIMIT 1");
  const undone = await outsideUndone(env, p);
  const broken = [...brokenLinks(p.files), ...(undone.length ? [`${undoneWords(undone)} Tell Alex.`] : [])];
  return { ok: true, changes: list, photos: p.photos.length, missing: p.missing, broken, last: last || null };
}

/**
 * Publish, in rounds when there are many photos.
 *
 * Each call either sends the next round of photos to GitHub and answers { partial: true }, or,
 * once every photo is staged, writes the data and makes ONE commit with everything. The editor
 * calls again until it gets a commit, so the site still changes in a single step and never
 * names a photo it does not have.
 */
export async function publish(env, who) {
  if (!env.GITHUB_TOKEN) return { ok: false, code: 503, error: 'Publishing is not set up yet. Alex needs to add the repository token.' };
  // started_at is ISO text ("2026-12-25T..."), so the limit has to be ISO too. SQLite's
  // datetime() puts a space where the T goes, and every publish since midnight UTC compared as
  // later than that, so one cut off partway blocked the rest of the day.
  const limit = new Date(Date.now() - 5 * 60e3).toISOString();
  await db(env).run(
    "UPDATE publishes SET finished_at = ?, outcome = 'cut off' WHERE finished_at IS NULL AND started_at <= ?", [NOW(), limit]);
  const running = await db(env).all('SELECT id FROM publishes WHERE finished_at IS NULL AND started_at > ?', [limit]);
  if (running.length) return { ok: false, code: 409, running: true, error: 'A publish is already running. Give it a moment.' };

  // Before the data is read, so a save made while this runs counts as still waiting.
  const began = NOW();
  const p = await plan(env);
  if (p.missing.length) {
    return { ok: false, code: 409, error: `These photos are named but missing, so the site would not build: ${p.missing.join(', ')}. Nothing was published.` };
  }
  const broken = brokenLinks(p.files);
  if (broken.length) {
    return { ok: false, code: 409, error: `The site could not be built from this, so nothing was published. ${broken.join(' ')} Tell Alex.` };
  }
  const undone = await outsideUndone(env, p);
  if (undone.length) return { ok: false, code: 412, undone, error: `The site was not updated. ${undoneWords(undone)} Tell Alex.` };
  const total = p.photos.length;
  if (p.photos.some((u) => !isFresh(u))) {
    const r = await stagePhotos(env, p.photos);
    if (r.missing.length) {
      return { ok: false, code: 409, error: `These photos could not be found, so nothing was published: ${r.missing.join(', ')}.` };
    }
    const staged = p.photos.filter(isFresh).length;
    if (staged < total) return { ok: true, partial: true, staged, total };
  }
  if (!p.changed.length && !total) return { ok: true, nothing: true, message: 'Everything here is already on the site.' };

  const summary = { files: [...p.changed.map((c) => c.path), ...p.photos.map((u) => u.repo_path)], photos: total };
  const [{ id }] = await db(env).all(
    'INSERT INTO publishes (actor, summary_json, started_at) VALUES (?, ?, ?) RETURNING id',
    [who.email, JSON.stringify(summary), began]);
  let commit = null;
  try {
    // Text files go into the tree inline, so they cost no request of their own.
    const entries = [
      ...p.changed.map((c) => ({ path: c.path, mode: '100644', type: 'blob', content: c.text })),
      ...p.photos.map((u) => ({ path: u.repo_path, mode: '100644', type: 'blob', sha: u.blob_sha })),
    ];
    const newTree = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: p.treeSha, tree: entries }) });
    const n = total;
    const d = p.changed.length;
    commit = await gh(env, '/git/commits', {
      method: 'POST',
      body: JSON.stringify({
        message: `Update from the editor\n\nPublished by ${who.person.display_name || who.email} from the Bless Your Paws editor.\n`
          + `${d} data file${d === 1 ? '' : 's'}${n ? `, ${n} photo${n === 1 ? '' : 's'}` : ''}.`,
        tree: newTree.sha,
        parents: [p.parent],
      }),
    });
    try {
      await gh(env, `/git/refs/heads/${env.GITHUB_BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
    } catch (err) {
      // GitHub may have moved the branch and only the answer was lost, so look before saying it failed.
      const now = await gh(env, `/git/ref/heads/${env.GITHUB_BRANCH}`).catch(() => null);
      if (!now || now.object.sha !== commit.sha) throw err;
    }
    if (n) await db(env).run('UPDATE uploads SET committed = 1 WHERE key IN (SELECT value FROM json_each(?))', [JSON.stringify(p.photos.map((u) => u.key))]);
    await db(env).run("UPDATE publishes SET commit_sha = ?, finished_at = ?, outcome = 'ok' WHERE id = ?", [commit.sha, NOW(), id]);
    await audit(env, { action: 'publish', detail: `${commit.sha.slice(0, 7)}: ${d} files, ${n} photos`, actor: who.email });
    return { ok: true, commit: commit.sha, summary };
  } catch (err) {
    await db(env).run("UPDATE publishes SET finished_at = ?, outcome = 'failed', summary_json = ? WHERE id = ?",
      [NOW(), JSON.stringify({ ...summary, error: String(err.message || err) }), id]);
    // Someone else's commit landed first. Nothing is lost, and trying again starts from it.
    if (/PATCH .*: (409|422)/.test(String(err.message))) return { ok: false, code: 409, moved: true, error: 'The site was being updated at the same moment. Try again.' };
    return { ok: false, code: 502, error: `The site was not updated: ${err.message || err}` };
  }
}

/** Put one record back to the version on the site, or take away one the site never had. */
export async function undo(env, file, key, actor) {
  if (!env.GITHUB_TOKEN) return { ok: false, code: 503, error: 'Publishing is not set up yet.' };
  if (!FILES[file]) return { ok: false, code: 400, error: 'Nothing to undo there.' };
  const head = await gh(env, `/git/ref/heads/${env.GITHUB_BRANCH}`);
  const { paths } = await tree(env, head.object.sha);
  const sha = paths.get(FILES[file]);
  const list = sha ? JSON.parse(await blobText(env, sha)) : [];
  const rows = await db(env).all('SELECT key, doc, version FROM records WHERE file = ? ORDER BY sort_order, key', [file]);
  const mine = rows.find((r) => r.key === key);
  // Written only if the record is still the one looked at here. A payment can land in between.
  const write = async (list_) => {
    try { await db(env).batch([...(mine ? [atVersion(file, key, mine.version)] : []), ...list_]); return null; } catch (err) {
      if (!/once\.file|UNIQUE/.test(String(err && err.message))) throw err;
      return { ok: false, code: 409, error: 'That was changed again just now, so nothing was undone. Look at it and try again.' };
    }
  };
  if (key === ORDER) return undoOrder(env, file, list, rows, actor);
  let published = null;
  if (file === 'reviews') {
    const row = rows.find((r) => r.key === key);
    const doc = row && JSON.parse(row.doc);
    published = doc ? list.find((r) => r.attribution === doc.attribution) || null : null;
  } else {
    const row = rows.find((r) => r.key === key);
    const doc = row ? JSON.parse(row.doc) : {};
    published = list.find((r) => r.slug === key || (doc.former || []).includes(r.slug)) || null;
    // A family paid for this puppy. Putting it back to available would sell it twice.
    if (file === 'puppies' && published && doc.status !== published.status) {
      const [paid] = await db(env).all("SELECT actor FROM audit WHERE file = 'puppies' AND key = ? AND action = 'status' ORDER BY id DESC LIMIT 1", [key]);
      if (paid && paid.actor === 'stripe') return { ok: false, code: 409, error: `A family paid for ${doc.name} online, so this stays. Change the status on the puppy if it is wrong.` };
    }
  }
  if (!published && file === 'reviews' && /^review-\d+$/.test(key)) {
    // A review that came from the site but whose name was edited cannot be matched back to
    // its published copy, and taking it away would lose a real review. Refuse instead.
    return { ok: false, code: 409, error: 'That review cannot be put back automatically. Edit it back by hand.' };
  }
  if (!published) {
    // The build looks up every puppy's litter and every litter's parents, so a record that
    // others still name stays until they are gone.
    const needs = dependents(await exportAll(db(env)), file, key);
    if (needs.length) {
      const what = { litters: 'litter still has puppies', adults: 'parent is still named', breeds: 'breed still has litters' }[file];
      return { ok: false, code: 409, error: `This ${what}: ${needs.join(', ')}. Undo ${needs.length === 1 ? 'that' : 'those'} first.` };
    }
    if (!mine) return { ok: false, code: 409, error: 'That is already gone.' };
    return await write([['DELETE FROM records WHERE file = ? AND key = ?', [file, key]],
      ['INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)', [file, key, 'undo', 'not on the site, so taken away', actor, NOW()]]]) || { ok: true, removed: true };
  }
  if (mine && JSON.stringify(JSON.parse(mine.doc)) === JSON.stringify(file === 'reviews' ? { ...JSON.parse(mine.doc), ...published } : published)) {
    return { ok: false, code: 409, error: 'That is already on the site, so there is nothing to undo. Change it by hand if it is wrong.' };
  }
  const back = published.slug || key;
  const now = NOW();
  const said = ['INSERT INTO audit (file, key, action, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [file, back, 'undo', 'put back to the site version', actor, now]];
  if (!mine) {
    // Taken off the list since the last publish, so it goes back where it was.
    return await write([[`INSERT INTO records (file, key, doc, sort_order, version, updated_at, updated_by) VALUES (?, ?, ?, ?, 1, ?, ?)`,
      [file, key, JSON.stringify(published), list.indexOf(published), now, actor]], said]) || { ok: true, restored: true };
  }
  return await write([
    ['UPDATE records SET key = ?, doc = ?, version = version + 1, updated_at = ?, updated_by = ? WHERE file = ? AND key = ?',
      [back, JSON.stringify(published), now, actor, file, key]],
    ['UPDATE uploads SET owner_key = ? WHERE owner_file = ? AND owner_key = ?', [back, file, key]],
    said]) || { ok: true, restored: true };
}

/** The site's order again. Records the site does not have yet keep their order, after it. */
async function undoOrder(env, file, list, rows, actor) {
  const ident = (r) => (file === 'reviews' ? r.attribution : r.slug);
  const place = new Map(list.map((r, i) => [ident(r), i]));
  const at = (r) => place.get(ident(JSON.parse(r.doc))) ?? list.length;
  const order = rows.map((r, i) => [at(r), i, r.key]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  await db(env).run('UPDATE records SET sort_order = (SELECT j.key FROM json_each(?1) j WHERE j.value = records.key) WHERE file = ?2 AND key IN (SELECT value FROM json_each(?1))',
    [JSON.stringify(order.map((o) => o[2])), file]);
  await audit(env, { file, action: 'undo', detail: 'order put back to the site version', actor });
  return { ok: true, restored: true };
}

export async function history(env) {
  const publishes = await db(env).all(
    'SELECT id, actor, commit_sha, summary_json, started_at, finished_at, outcome FROM publishes ORDER BY id DESC LIMIT 15');
  const recent = await db(env).all('SELECT file, key, action, detail, actor, created_at FROM audit ORDER BY id DESC LIMIT 60');
  // Names instead of addresses, for the list Hope reads.
  const people = Object.fromEntries((await db(env).all('SELECT email, display_name FROM people')).map((p) => [p.email.toLowerCase(), p.display_name]));
  return { publishes, recent, people };
}
