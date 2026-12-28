// Emails to Alex when something fails that nobody would otherwise see. Adapted from Teapup.
//
// On 2026-12-27 a family paid for Joshua and the site failed to record it three times, with nothing
// said to anyone. Now these each send one email:
//   a publish that failed twice in 30 minutes, or was refused because it would undo another change
//   a publish that never reached the site, after a rebuild was tried
//   a payment that could not be recorded, or needs a person to look at it
//   a checkout Stripe refused, the timer failing, or the nightly backup failing
//
// One email per problem per WINDOW_HOURS. The row is written before the send, so two runs in the same
// minute cannot both send, and taken out again if the send fails.
//
// Sent by Email Routing (ALERT_MAIL). ALERT_TO is a Worker secret, because the repository is public,
// and has to be a verified destination address. Without them the alert goes to the Worker's log only.

import { db } from './core.js';

// 'cloudflare:email' exists only in the Workers runtime, so index.js hands EmailMessage over.
let EmailMessage = null;
export const setMessageClass = (C) => { EmailMessage = C; };

export const WINDOW_HOURS = 12;
const now = () => new Date().toISOString();

/** The error with ids, numbers and times taken out, so a retry of one fault matches. */
export const errorKey = (t) => String(t || 'unknown').toLowerCase().replace(/reference\s*=\s*\S+/g, '').replace(/[0-9a-f]{7,40}/g, '#')
  .replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 160);

const b64 = (t) => btoa(Array.from(new TextEncoder().encode(t), (b) => String.fromCharCode(b)).join(''));
export function mime({ from, to, subject, body }) {
  return [
    `From: "Bless Your Paws alerts" <${from}>`, `To: ${to}`, `Subject: =?UTF-8?B?${b64(subject)}?=`,
    `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
    ...(b64(body).match(/.{1,76}/g) || ['']), '',
  ].join('\r\n');
}

/** Answers 'sent', 'repeat', 'off' (no mail set up) or 'failed'. Never throws. */
export async function alert(env, { key, subject, lines }) {
  const title = `Bless Your Paws: ${subject}`;
  const body = [...lines, '', `When: ${now()}`, 'Editor: https://admin.blessyourpawspuppies.com', '',
    `You get one email for this. Another comes only if it is still happening in ${WINDOW_HOURS} hours.`].join('\n');
  try {
    const cutoff = new Date(Date.now() - WINDOW_HOURS * 3600e3).toISOString();
    const claimed = await db(env).all(
      `INSERT INTO alerts (key, subject, sent_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE
       SET subject = excluded.subject, sent_at = excluded.sent_at WHERE alerts.sent_at < ? RETURNING key`, [key, title, now(), cutoff]);
    if (!claimed.length) return 'repeat';
    if (!env.ALERT_MAIL || !EmailMessage || !env.ALERT_FROM || !env.ALERT_TO) { console.warn('alert (no mail set up)', title, body); return 'off'; }
    try {
      await env.ALERT_MAIL.send(new EmailMessage(env.ALERT_FROM, env.ALERT_TO, mime({ from: env.ALERT_FROM, to: env.ALERT_TO, subject: title, body })));
      return 'sent';
    } catch (err) {
      await db(env).run('DELETE FROM alerts WHERE key = ?', [key]);
      throw err;
    }
  } catch (err) { console.error('alert failed', key, String((err && err.message) || err)); return 'failed'; }
}

/** Sends only once the same fault has been seen `times` times in `minutes`. A one-off blip says nothing. */
export async function alertIfRepeated(env, spec, { times = 3, minutes = 15 } = {}) {
  try {
    const strike = `strike:${spec.key}`;
    const cutoff = new Date(Date.now() - minutes * 60e3).toISOString();
    const [row] = await db(env).all(
      `INSERT INTO alerts (key, subject, sent_at) VALUES (?1, '1', ?2) ON CONFLICT(key) DO UPDATE SET
         subject = CASE WHEN alerts.sent_at < ?3 THEN '1' ELSE CAST(CAST(alerts.subject AS INTEGER) + 1 AS TEXT) END,
         sent_at = CASE WHEN alerts.sent_at < ?3 THEN excluded.sent_at ELSE alerts.sent_at END RETURNING subject`,
      [strike, now(), cutoff]);
    if (Number(row.subject) < times) return 'counted';
    await db(env).run('DELETE FROM alerts WHERE key = ?', [strike]);
    return alert(env, spec);
  } catch (err) { console.error('alert count failed', spec.key, String((err && err.message) || err)); return 'failed'; }
}

export function publishFailed(env, r) {
  const error = String(r.error || r.why || 'unknown');
  const spec = { key: `publish-failed:${errorKey(error)}`, subject: 'changes are not reaching the site', lines: [
    'What was saved in the editor could not be sent to the site. Nothing saved is lost, and the editor tries again every 10 minutes.', '', `What it said: ${error.slice(0, 600)}`] };
  return r.undone ? alert(env, spec) : alertIfRepeated(env, spec, { times: 2, minutes: 30 });
}
/** A publish worked: closes any failure that was emailed, and says so once. */
export async function publishWorked(env, commit) {
  try {
    await db(env).run("DELETE FROM alerts WHERE instr(key, 'strike:publish-failed:') = 1");
    const open = await db(env).all("DELETE FROM alerts WHERE instr(key, 'publish-failed:') = 1 RETURNING key");
    if (open.length) await alert(env, { key: `recovered:${commit}`, subject: 'changes are reaching the site again', lines: ['The problem emailed earlier has cleared. Nothing to do.'] });
  } catch (err) { console.error('recovery alert failed', String((err && err.message) || err)); }
}
