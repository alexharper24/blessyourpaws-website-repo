// What the Today screen needs beyond the lists: the latest saves, and when each puppy last had a
// new photo. The page puts them in words (public/lately.js), in the days of whoever is looking.
import { db } from './store.js';

export async function todayData(env) {
  const rows = await db(env).all(
    `SELECT id, file, key, action, detail, actor = 'stripe' AS paid, created_at AS at FROM audit
     WHERE action IN ('status', 'save', 'upload', 'undo', 'publish', 'add-puppy', 'remove-puppy', 'add-litter', 'birth', 'off', 'add-parent', 'add-review')
     ORDER BY id DESC LIMIT 400`);
  // A payment's own reference is no use on this screen, so it stays on the server.
  for (const r of rows) if (r.paid) r.detail = String(r.detail).replace(/, cs_\S+/, '');
  const photos = await db(env).all("SELECT owner_key AS key, max(created_at) AS at FROM uploads WHERE owner_file = 'puppies' GROUP BY owner_key");
  return { rows, photos: Object.fromEntries(photos.map((p) => [p.key, p.at])) };
}
