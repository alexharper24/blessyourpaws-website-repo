// Did the last publish reach the site? Adapted from Teapup, where two publishes never started a
// build and the editor said they were on the site.
//
// Every build writes /build.json naming its commit (scripts/ci-build.sh). Each minute the newest
// publish is checked against it, and GitHub says whether the live commit carries it. When it has
// not landed after WAIT_SECONDS, one empty commit starts another build. A second miss marks it
// `missing` and the status line says so. The request needs a User-Agent, or the zone answers 403.

import { audit, db } from './core.js';
import { gh } from './publish.js';
import { autoOn } from './autopublish.js';

export const FIRST_LOOK = 60;
export const WAIT_SECONDS = 900;
export const LOOK_AGAIN = 600;   // after a miss, or when the site could not be read
const ago = (iso, now) => (now - Date.parse(iso)) / 1000;

async function liveCommit(env) {
  try {
    const res = await fetch(`${env.SITE_URL}/build.json?t=${Date.now()}`, { cache: 'no-store', headers: { 'User-Agent': 'blessyourpaws-editor live check' } });
    const { commit } = res.ok ? await res.json() : {};
    return /^[0-9a-f]{40}$/.test(String(commit)) ? commit : null;
  } catch { return null; }
}
/** true or false, or null when GitHub cannot say just now. */
async function carries(env, sha, live) {
  if (live === sha) return true;
  const c = await gh(env, `/compare/${sha}...${live}`).catch(() => null);
  if (!c) return null;
  return c.status === 'identical' || c.status === 'ahead';
}
async function rebuild(env, sha) {
  const ref = await gh(env, `/git/ref/heads/${env.GITHUB_BRANCH}`);
  const top = await gh(env, `/git/commits/${ref.object.sha}`);
  const commit = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({
    message: `Rebuild the site: ${sha.slice(0, 7)} did not reach it\n\nThe editor checked 15 minutes after publishing and the site was still on an older build.`,
    tree: top.tree.sha, parents: [ref.object.sha] }) });
  await gh(env, `/git/refs/heads/${env.GITHUB_BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
  return commit.sha;
}

export async function liveCheckTick(env, now = Date.now()) {
  if (!autoOn(env)) return { did: 'off' };
  const d = db(env);
  const [p] = await d.all(`SELECT p.id, p.commit_sha, p.finished_at, c.state, c.checked_at FROM publishes p LEFT JOIN live_checks c ON c.publish_id = p.id
    WHERE p.outcome = 'ok' AND p.commit_sha IS NOT NULL ORDER BY p.id DESC LIMIT 1`);
  if (!p || p.state === 'live') return { did: 'nothing' };
  if (['missing', 'unknown'].includes(p.state) && ago(p.checked_at, now) < LOOK_AGAIN) return { did: 'nothing' };
  const since = ago(p.state === 'retried' ? p.checked_at : p.finished_at, now);
  if (since < FIRST_LOOK) return { did: 'wait' };
  const mark = (state, retry = null) => d.run(
    'INSERT INTO live_checks (publish_id, state, checked_at, retry_sha) VALUES (?, ?, ?, ?) ON CONFLICT(publish_id) DO UPDATE SET state = excluded.state, checked_at = excluded.checked_at, retry_sha = coalesce(excluded.retry_sha, retry_sha)',
    [p.id, state, new Date(now).toISOString(), retry]);
  const live = await liveCommit(env);
  const has = live ? await carries(env, p.commit_sha, live) : null;
  if (has) { await mark('live'); return { did: 'live' }; }
  if (since < WAIT_SECONDS) return { did: 'wait' };
  if (p.state === 'missing') { await mark('missing'); return { did: 'missing' }; }
  if (has === null) { if (p.state !== 'retried') await mark('unknown'); return { did: 'unknown' }; }
  if (p.state === 'retried') { await mark('missing'); return { did: 'missing' }; }
  // Marked first, so a failure partway never pushes a second empty commit.
  await mark('retried');
  const sha = await rebuild(env, p.commit_sha);
  await mark('retried', sha);
  await audit(env, { action: 'publish', detail: `${p.commit_sha.slice(0, 7)} was not on the site, so it was built again`, actor: 'editor' });
  return { did: 'retried', commit: sha };
}
