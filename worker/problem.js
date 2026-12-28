/**
 * Tell Alex something here failed. The editor sends it, once per problem (admin/worker/alerts.js).
 * With `must`, a problem the editor could not send is mailed from here, because the editor being
 * down is exactly when a payment goes unrecorded (2026-12-27).
 */
import { EmailMessage } from "cloudflare:email";

export async function problem(env, spec, { must = false } = {}) {
  try {
    const r = await env.EDITOR.problem(spec);
    if (r !== "failed" && r !== "off") return;
  } catch (err) { console.error("alert through the editor", String((err && err.message) || err)); }
  if (!must || !env.ALERT_MAIL || !env.ALERT_TO) return;
  const from = "alerts@blessyourpawspuppies.com";
  const text = [...spec.lines].join("\r\n").replace(/[^\x20-\x7e\r\n]/g, "'");
  const raw = [`From: Bless Your Paws alerts <${from}>`, `To: ${env.ALERT_TO}`, `Subject: Bless Your Paws: ${spec.subject}`,
    `Message-ID: <${crypto.randomUUID()}@blessyourpawspuppies.com>`, `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n");
  await env.ALERT_MAIL.send(new EmailMessage(from, env.ALERT_TO, raw)).catch((err) => console.error("alert mail", String((err && err.message) || err)));
}
