// The nightly backup, from Teapup's. Every table as JSON, gzipped, one file a day in the photo bucket
// under backups/, kept 90 days. The bucket is private, and the site's Worker only ever reads video/.
//
// It runs from the every-minute timer: once a day after HOUR, so a night that failed or was missed is
// taken on the next tick that works. Photos are not in it. They are in the repository once published.
//
// Restore by hand: download the day's file, gunzip it, and write the rows back with a migration
// rehearsed first.

import { db } from './core.js';

const KEEP_DAYS = 90;
const HOUR = 8;   // UTC, 3 or 4 in the morning in Indiana
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

export async function backupDue(env, now = Date.now()) {
  const [last] = await db(env).all("SELECT last_at FROM jobs WHERE name = 'backup'");
  return !last || (day(now) > last.last_at.slice(0, 10) && new Date(now).getUTCHours() >= HOUR);
}

export async function backup(env, now = Date.now()) {
  const names = await db(env).all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 7) <> 'sqlite_' AND substr(name, 1, 4) <> '_cf_' AND substr(name, 1, 3) <> 'd1_' ORDER BY name");
  const dump = { taken_at: new Date(now).toISOString(), tables: {} };
  let rows = 0;
  for (const { name } of names) {
    dump.tables[name] = await db(env).all(`SELECT * FROM "${name}"`);
    rows += dump.tables[name].length;
  }
  if (!dump.tables.records || !dump.tables.records.length) throw new Error('The backup came out with no records in it, so it was not kept.');
  const gz = new Response(new Blob([JSON.stringify(dump)]).stream().pipeThrough(new CompressionStream('gzip')));
  const bytes = await gz.arrayBuffer();
  const key = `backups/${day(now)}.json.gz`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'application/gzip' } });
  const detail = `${key}, ${names.length} tables, ${rows} rows, ${bytes.byteLength} bytes`;
  await db(env).run('INSERT INTO jobs (name, last_at, detail) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET last_at = excluded.last_at, detail = excluded.detail',
    ['backup', dump.taken_at, detail]);
  // Only this job's own dated files are ever dropped.
  const old = (await env.FILES.list({ prefix: 'backups/' })).objects.map((o) => o.key)
    .filter((k) => /^backups\/\d{4}-\d\d-\d\d\.json\.gz$/.test(k) && k < `backups/${day(now - KEEP_DAYS * 864e5)}`);
  if (old.length) await env.FILES.delete(old);
  return { key, tables: names.length, rows, bytes: bytes.byteLength, pruned: old.length };
}
