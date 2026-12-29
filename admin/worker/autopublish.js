// Changes go to the site by themselves (Alex, 2026-12-25), adapted from Teapup's timer.
//
// A cron fires every minute. Once a save has come in since the last publish and nothing has
// been saved for SETTLE_SECONDS, everything waiting goes out as one commit, so a run of edits
// is one build. A publish with many photos carries on round by round on the next ticks, because
// publish() answers { partial: true } until every photo is staged. Send now still works.
//
// It is on only while AUTO_PUBLISH is "on" in wrangler.jsonc. The first tick after it is turned
// on, or back on, starts from the latest save and sends nothing. A publish always carries
// everything, though, so work left from before goes with the next save: read what is waiting first.

import { db, getPersonByEmail } from './store.js';
import { publish } from './publish.js';

export const SETTLE_SECONDS = 75;
export const GAP_SECONDS = 120;
export const LONGEST_WAIT = 600;   // a run of saves with no pause still goes out
export const RETRY_SECONDS = 600;

// Rows that change nothing a publish sends. A payment's own status row is not here: it commits
// itself (payments.js), and when that commit failed this is what carries it to the site.
const QUIET = "action NOT IN ('publish', 'people-add', 'people-remove', 'settings', 'stripe-test', 'stripe-clash', 'stripe-repeat', 'stripe-paid', 'pay-link', 'pay-link-off', 'pc-list', 'pc-unlist')";
const ago = (iso, now) => (now - Date.parse(iso)) / 1000;
export const autoOn = (env) => env.AUTO_PUBLISH === 'on' && !!env.GITHUB_TOKEN;

/** One tick. Answers what it did, for the log and the test, which moves `now`. */
export async function autoPublishTick(env, now = Date.now()) {
  const d = db(env);
  if (!autoOn(env)) { await d.run('DELETE FROM auto_publish'); return { did: 'off' }; }
  const [state] = await d.all('SELECT seen_audit_id, last_error_at FROM auto_publish WHERE id = 1');
  if (!state) {
    await d.run('INSERT OR IGNORE INTO auto_publish (id, seen_audit_id) SELECT 1, coalesce(max(id), 0) FROM audit');
    return { did: 'started' };
  }
  const [latest] = await d.all(
    `SELECT id, actor, created_at FROM audit WHERE id > ? AND ${QUIET} ORDER BY id DESC LIMIT 1`, [state.seen_audit_id]);
  if (!latest) return { did: 'nothing' };
  const [oldest] = await d.all(`SELECT created_at FROM audit WHERE id > ? AND ${QUIET} ORDER BY id LIMIT 1`, [state.seen_audit_id]);
  if (ago(latest.created_at, now) < SETTLE_SECONDS && ago(oldest.created_at, now) < LONGEST_WAIT) return { did: 'wait', why: 'still saving' };
  // A failed try waits before the next one, unless something was saved since, which may be the fix.
  if (state.last_error_at && latest.created_at < state.last_error_at && ago(state.last_error_at, now) < RETRY_SECONDS) return { did: 'wait', why: 'the last try failed' };
  const [last] = await d.all("SELECT finished_at FROM publishes WHERE outcome = 'ok' ORDER BY id DESC LIMIT 1");
  if (last && ago(last.finished_at, now) < GAP_SECONDS) return { did: 'wait', why: 'a build just started' };

  const person = await getPersonByEmail(env, latest.actor);
  const name = person ? person.display_name : latest.actor === 'stripe' ? 'A payment' : 'The editor';
  let r;
  try {
    r = await publish(env, { email: latest.actor, person: { display_name: name } });
  } catch (err) {
    r = { ok: false, error: `The site was not updated: ${err.message || err}` };
  }
  if (r.partial) return { did: 'round', staged: r.staged, total: r.total };
  if (!r.ok) {
    // Another commit landed in between, or Send now is running: the next minute starts afresh.
    // GitHub answers the same way when a rule on the branch refuses it, so three in a row is a failure.
    const tries = r.moved ? await d.all('SELECT outcome FROM publishes ORDER BY id DESC LIMIT 3') : [];
    if (r.running || (r.moved && !(tries.length === 3 && tries.every((t) => t.outcome === 'failed')))) return { did: 'wait', why: r.error };
    await d.run('UPDATE auto_publish SET last_error = ?, last_error_at = ? WHERE id = 1', [String(r.error).slice(0, 500), new Date(now).toISOString()]);
    return { did: 'failed', why: r.error, undone: r.undone };
  }
  // Only up to the save this run started from. One made while it ran has a higher id.
  await d.run(`UPDATE auto_publish SET seen_audit_id = ?, last_published_at = coalesce(?, last_published_at), last_error = NULL, last_error_at = NULL WHERE id = 1`,
    [latest.id, r.nothing ? null : new Date(now).toISOString()]);
  return r.nothing ? { did: 'nothing' } : { did: 'published', commit: r.commit };
}

/** What the status line says. A few one-row reads, so the page can ask every 15 seconds. */
export async function publishStatus(env, now = Date.now()) {
  const d = db(env);
  const auto = autoOn(env);
  const [state] = await d.all('SELECT seen_audit_id, last_error_at FROM auto_publish WHERE id = 1');
  const [ok] = await d.all(`SELECT p.started_at, p.finished_at, c.state FROM publishes p LEFT JOIN live_checks c ON c.publish_id = p.id
    WHERE p.outcome = 'ok' ORDER BY p.id DESC LIMIT 1`);
  const [latest] = state ? await d.all(
    `SELECT id FROM audit WHERE id > ? AND created_at >= ? AND ${QUIET} ORDER BY id DESC LIMIT 1`, [state.seen_audit_id, ok ? ok.started_at : '']) : [];
  const [running] = await d.all('SELECT started_at FROM publishes WHERE finished_at IS NULL ORDER BY id DESC LIMIT 1');
  const building = ok && (!ok.state || ok.state === 'retried') && ago(ok.finished_at, now) < 2400;
  const site = () => (ok.state === 'live' || ok.state === 'missing' ? ok.state : building ? 'building' : 'unknown');
  return {
    auto,
    waiting: auto && !!latest,
    sending: !!running && ago(running.started_at, now) < 300,
    failed: auto && !!latest && !!state.last_error_at,
    site: !auto || !ok ? null : site(),
  };
}
