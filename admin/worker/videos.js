// A puppy's video. The browser makes the small file (public/video.js), and it stays in R2 under
// video/ and never goes to GitHub: the site Worker serves it from there with byte ranges. The
// name is random, so a video is only found through the page that names it, and nothing is ever
// overwritten or deleted.

import { audit, db, getRecord, NOW } from './core.js';
import { HttpError, json } from './http.js';

export const MAX_VIDEO = 25 * 1024 * 1024;

export async function handleVideo(request, env, url, who) {
  if (request.method !== 'POST') throw new HttpError(405, 'Use POST to send a video.');
  if (Number(request.headers.get('Content-Length') || 0) > MAX_VIDEO + 2e6) throw new HttpError(413, 'That video is too big. Use a shorter part of it.');
  const rec = await getRecord(env, 'puppies', url.searchParams.get('key') || '');
  let form;
  try { form = await request.formData(); } catch { throw new HttpError(400, 'That video did not arrive whole. Try again.'); }
  const part = async (n) => { const f = form.get(n); return f && typeof f !== 'string' ? new Uint8Array(await f.arrayBuffer()) : new Uint8Array(); };
  const [mp4, jpg] = [await part('video'), await part('poster')];
  if (mp4.length > MAX_VIDEO) throw new HttpError(413, 'That video is too big. Use a shorter part of it.');
  if (String.fromCharCode(...mp4.subarray(4, 8)) !== 'ftyp') throw new HttpError(415, 'That is not a video the site can play.');
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg.length > 3e6) throw new HttpError(415, 'The picture for the video did not arrive. Try again.');
  const rand = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const name = `${rec.key}-${rand}`;
  await env.FILES.put(`video/${name}.jpg`, jpg, { httpMetadata: { contentType: 'image/jpeg' } });
  await env.FILES.put(`video/${name}.mp4`, mp4, { httpMetadata: { contentType: 'video/mp4' } });
  await db(env).run('INSERT INTO videos (name, owner_key, bytes, created_at, created_by) VALUES (?, ?, ?, ?, ?)', [name, rec.key, mp4.length, NOW(), who.email]);
  await audit(env, { file: 'puppies', key: rec.key, action: 'upload', detail: `video, ${(mp4.length / 1e6).toFixed(1)} MB`, actor: who.email });
  return json({ name });
}
