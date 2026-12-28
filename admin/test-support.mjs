// Stand-ins the tests share: a D1 binding over an in-memory SQLite seeded from data/*.json, and
// a GitHub that serves those same files as the published site. Nothing leaves this machine.

import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeDb } from './lib/db.mjs';
import { seedAll, exportAll } from './lib/files.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
export const ACTOR = 'test@example.com';
export const who = { email: ACTOR, person: { display_name: 'Test' } };

const blobSha = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest('hex');

/** A D1 binding over node:sqlite. batch() is one transaction, as D1's is. */
export function d1Stub(sqlite) {
  // D1 refuses a LIKE or GLOB pattern over 50 bytes, where node:sqlite allows 50,000.
  const limit = (sql, a) => {
    if (/\b(LIKE|GLOB)\b/i.test(sql) && a.some((v) => typeof v === 'string' && Buffer.byteLength(v) > 50)) throw new Error('D1_ERROR: LIKE or GLOB pattern too complex: SQLITE_ERROR');
  };
  const bound = (sql, a) => ({
    all: async () => ({ results: sqlite.prepare(sql).all(...a) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...a).changes) } }),
    now: () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...a).changes) } }),
  });
  return {
    prepare: (sql) => ({ bind: (...a) => { limit(sql, a); return bound(sql, a); } }),
    batch: async (list) => {
      sqlite.exec('BEGIN');
      try { const out = list.map((s) => s.now()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    },
  };
}

export async function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(read('admin/schema.sql'));
  await seedAll(nodeDb(sqlite), read);
  const DB = d1Stub(sqlite);
  const env = { DB, FILES: { get: async () => null }, GITHUB_TOKEN: 'x', GITHUB_REPO: 'o/r', GITHUB_BRANCH: 'main' };
  // The published site: the data files as seeded, plus every tracked path for the photo check.
  // A test can Object.assign to `published` to say what the site holds.
  const files = () => exportAll(nodeDb(sqlite));
  const published = await files();
  const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((p) => p && !(p in published)).map((path) => ({ path, type: 'blob', sha: 'x' }));
  const site = { commits: 0, lastTree: null };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const m = init.method || 'GET';
    const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes('/git/ref/heads/')) return ok({ object: { sha: 'head' } });
    if (u.includes('/git/commits/') && m === 'GET') return ok({ tree: { sha: 'tree' } });
    if (u.includes('/git/trees/') && m === 'GET') {
      return ok({ tree: [...tracked, ...Object.entries(published).map(([path, t]) => ({ path, type: 'blob', sha: blobSha(t) }))] });
    }
    if (u.includes('/git/blobs/') && m === 'GET') {
      const text = Object.values(published).find((t) => u.endsWith(blobSha(t)));
      return ok({ content: Buffer.from(text).toString('base64') });
    }
    if (u.endsWith('/git/trees') && m === 'POST') { site.lastTree = JSON.parse(init.body); return ok({ sha: 'newtree' }); }
    if (u.endsWith('/git/commits') && m === 'POST') { site.commits += 1; return ok({ sha: 'newcommit' }); }
    if (u.includes('/git/refs/heads/')) return ok({});
    throw new Error(`unexpected ${m} ${u}`);
  };
  return { sqlite, env, site, published, files };
}

/** Collect named checks. done() prints the count and sets the exit code. */
export function checks() {
  const out = [];
  return {
    check(label, ok, saw) {
      out.push(!!ok);
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || saw === undefined ? '' : `\n       saw ${JSON.stringify(saw)}`}`);
    },
    done() {
      const bad = out.filter((x) => !x).length;
      console.log(bad ? `\n${bad} of ${out.length} failed` : `\nall ${out.length} passed`);
      process.exit(bad ? 1 : 0);
    },
  };
}
