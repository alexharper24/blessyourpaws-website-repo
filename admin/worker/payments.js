// A payment cleared in Stripe: mark the puppy, and put ONLY that change on the site.
//
// Called by the site Worker's /api/stripe-webhook through a service binding to the Internal
// entrypoint in index.js. It is not reachable from the internet, so it carries no Access
// check; the site Worker has already verified Stripe's signature before calling.
//
// A deposit marks the puppy reserved and a full payment marks it adopted. A balance changes
// nothing. The change goes into the database the way an owner's save does (version bump,
// audit row, actor "stripe"), and then into data/puppies.json at HEAD on main as a commit
// of that one field, so anything an owner has saved but not published stays unpublished.
//
// Repeat-safe: Stripe retries a webhook until it gets a 200 and may deliver one twice. A
// session already in the audit, or a puppy already at that status, changes nothing.
//
// NO BUYER DATA. Only the puppy, the kind of payment and Stripe's session id arrive here.

import { audit, db, getRecord, NOW } from './store.js';
import { alert } from './alerts.js';
import { findPuppy, linkPaid } from './paylinks.js';
import { gh, recordEditorCommit } from './publish.js';
import { FILES, dump } from '../lib/files.mjs';

const TARGET = { deposit: 'reserved', full: 'adopted' };
const RANK = { available: 0, reserved: 1, adopted: 2 };

function b64ToText(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function textToB64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Commit one puppy's status to data/puppies.json at the head of the branch. */
async function commitStatus(env, slugs, status, message) {
  const path = FILES.puppies;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const cur = await gh(env, `/contents/${path}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`);
    const text = b64ToText(cur.content);
    const list = JSON.parse(text);
    // Only rewrite a file this code would have written byte for byte, so the commit is one line.
    if (dump(list) !== text) throw new Error('data/puppies.json is not in the editor\'s format; not touching it');
    const rec = list.find((p) => slugs.includes(p.slug));
    if (!rec) return { commit: null, note: 'not in the published file yet' };
    if (rec.status === status) return { commit: null, note: 'already on the site' };
    rec.status = status;
    const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'blessyourpaws-editor', 'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, content: textToB64(dump(list)), sha: cur.sha, branch: env.GITHUB_BRANCH }),
    });
    if (res.status === 409 || res.status === 422) continue;   // the branch moved under us: read it again
    if (!res.ok) throw new Error(`GitHub PUT ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const { commit } = await res.json();
    return { commit: commit.sha, parent: commit.parents && commit.parents[0] && commit.parents[0].sha };
  }
  throw new Error('data/puppies.json kept changing; gave up after three tries');
}

/** Whether the owner made this link while the puppy was already reserved. */
async function heldFor(env, link) {
  const [row] = await db(env).all('SELECT held FROM pay_links WHERE id = ?', [String(link)]);
  return !!row && row.held === 'reserved';
}

/**
 * @param {{slug: string, pay: string, session: string, live: boolean, link?: string}} p  link: the
 *   payment link it came through (paylinks.js), if any
 * @returns what happened, for the email and the webhook's log. Never throws for a
 *   payment it cannot apply; it says so instead, so the owner is told.
 */
export async function paymentCleared(env, p) {
  const r = await cleared(env, p);
  const look = {
    'marked-not-published': `${r.name} is marked ${r.now} in the editor, but that did not reach the site. The editor will try again by itself. ${r.error || ''}`,
    clash: `${r.name} was already ${r.was} when this payment came in, so two families may have paid.`,
    'paid-twice': `The same payment link for ${r.name} was paid twice.`,
    'unknown-puppy': `The payment names a puppy the editor does not have (${p.slug}).`,
    raced: `The status of ${r.name} changed while this payment was being recorded.`,
  }[r.outcome];
  if (look) await alert(env, { key: `payment:${r.outcome}:${p.session}`, subject: 'a payment needs a look', lines: [look, '', 'Find it in Stripe under Transactions.'] });
  return r;
}

async function cleared(env, { slug: paid, pay, session, live, link }) {
  const target = TARGET[pay];
  const writes = live || env.STRIPE_TEST_WRITES === 'on';
  // First, so a paid link stops working whatever else happens here.
  const twice = !!link && writes && !(await linkPaid(env, link, session));
  const rec = await findPuppy(env, paid);
  if (!rec) return { outcome: 'unknown-puppy' };
  const slug = rec.key;
  const name = rec.doc.name;
  const was = rec.doc.status;
  // instr, never LIKE: D1 refuses a LIKE pattern over 50 bytes and a live session id is longer, which
  // failed every live payment here until 2026-12-27.
  const seen = await db(env).all("SELECT id FROM audit WHERE actor = 'stripe' AND instr(detail, ?) > 0 LIMIT 1", [String(session)]);
  if (seen.length) return { outcome: 'repeat', name, was };
  if (twice) {
    await audit(env, { file: 'puppies', key: slug, action: 'stripe-clash', detail: `link ${link} paid twice, ${session}`, actor: 'stripe' });
    return { outcome: 'paid-twice', name, was };
  }
  if (!target) {
    await audit(env, { file: 'puppies', key: slug, action: live ? 'stripe-paid' : 'stripe-test', detail: `${pay}, ${session}`, actor: 'stripe' });
    return { outcome: 'no-change', name, was };
  }
  if (RANK[was] >= RANK[target]) {
    // Marked by a person and not by a payment: most likely for this same family, as with Joshua on
    // 2026-12-27. Hope is asked to make sure, rather than told to refund someone.
    const paidBefore = await db(env).all("SELECT id FROM audit WHERE file = 'puppies' AND key = ? AND actor = 'stripe' AND action IN ('status', 'stripe-paid', 'stripe-clash') LIMIT 1", [slug]);
    const [last] = await db(env).all("SELECT actor FROM audit WHERE file = 'puppies' AND key = ? AND action = 'status' ORDER BY id DESC LIMIT 1", [slug]);
    if (!paidBefore.length && last && last.actor !== 'stripe' && !link) {
      await audit(env, { file: 'puppies', key: slug, action: 'stripe-paid', detail: `${pay} while ${was} by hand, ${session}`, actor: 'stripe' });
      return { outcome: 'by-hand', name, was };
    }
    // A deposit on a puppy someone else has already reserved is the case the owner must hear about.
    // Not when the owner made the link for the family she was already holding this puppy for.
    const clash = was === 'adopted' || (pay === 'deposit' && !(link && await heldFor(env, link)));
    await audit(env, { file: 'puppies', key: slug, action: clash ? 'stripe-clash' : 'stripe-repeat', detail: `${pay} while ${was}, ${session}`, actor: 'stripe' });
    return { outcome: clash ? 'clash' : 'already', name, was };
  }

  // Test-mode payments do not change the live site unless writes are switched on for a
  // deliberate end-to-end run (wrangler.jsonc var STRIPE_TEST_WRITES). They still report
  // what they would have done.
  if (!writes) {
    await audit(env, { file: 'puppies', key: slug, action: 'stripe-test', detail: `would mark ${target}, ${pay}, ${session}`, actor: 'stripe' });
    return { outcome: 'test-dry', name, was, now: target };
  }

  const res = await db(env).run(
    `UPDATE records SET doc = json_set(doc, '$.status', ?), version = version + 1, updated_at = ?, updated_by = 'stripe'
      WHERE file = 'puppies' AND key = ? AND json_extract(doc, '$.status') = ?`, [target, NOW(), slug, was]);
  const changed = res && res.meta ? res.meta.changes : res && res.changes;
  if (!changed) return { outcome: 'raced', name, was };
  await audit(env, { file: 'puppies', key: slug, action: 'status', detail: `status ${was} to ${target} by ${pay} payment, ${session}`, actor: 'stripe' });

  if (!env.GITHUB_TOKEN) return { outcome: 'marked-not-published', name, was, now: target, error: 'no GitHub token' };
  try {
    const c = await commitStatus(env, [slug, ...(rec.doc.former || [])], target,
      `Mark ${name} ${target} after a Stripe ${pay === 'full' ? 'full payment' : 'deposit'}\n\nFrom the payment webhook${live ? '' : ' (TEST MODE)'}. Only this puppy's status changed.`);
    if (c.commit) await recordEditorCommit(env, { sha: c.commit, parent: c.parent, actor: 'stripe', summary: { files: [FILES.puppies], photos: 0 } });
    if (c.commit) await audit(env, { action: 'publish', detail: `${c.commit.slice(0, 7)}: ${name} ${target} (stripe)`, actor: 'stripe' });
    return { outcome: 'marked', name, was, now: target, commit: c.commit, note: c.note };
  } catch (err) {
    console.error('stripe commit', String(err.message || err));
    return { outcome: 'marked-not-published', name, was, now: target, error: String(err.message || err) };
  }
}
