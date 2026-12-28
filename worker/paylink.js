/**
 * /pay/<id>: a payment link the owners made for one family (admin/worker/paylinks.js).
 *
 * The page says what it is for and what it comes to, and its button opens Stripe. It is a page and
 * not a redirect because texting apps open every link they are sent to draw a preview, and each of
 * those would start a Stripe payment. The editor is asked every time, on the page and again on the
 * button, so a link that was paid, turned off or ran out stops at once. If the editor does not answer
 * nothing is charged: there is no other copy of the amount.
 */
import PRICES from "./prices.json";
import { toStripe } from "./checkout.js";
import { esc, notice, shell } from "./notice.js";
import { sessionForm } from "./pricing.js";

const usd = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SHUT = {
  paid: ["This has been paid", "Thank you. Nothing more is due on this link."],
  cancelled: ["This link is off", "Nothing has been charged. Ask us for a new one."],
  expired: ["This link has run out", "Nothing has been charged. Ask us for a new one."],
  taken: ["This link is off", "This puppy\u2019s status has changed since the link was made. Nothing has been charged. Call or text us and we will sort it out."],
};

export async function paylink(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
  const url = new URL(request.url);
  const id = url.pathname.slice("/pay/".length).replace(/\/$/, "");
  let k;
  try { k = await env.EDITOR.openLink(id); } catch (err) {
    console.error("payment link", String((err && err.message) || err));
    return notice(PRICES, 503, "This page is not working right now", "Nothing has been charged. Try again in a few minutes.");
  }
  if (!k) return notice(PRICES, 404, "This link is not one of ours", "Check that you have the whole link, or ask us to send it again.");
  // Back from Stripe. The notice that marks it paid can be a few seconds behind the family.
  if (url.searchParams.get("done")) return notice(PRICES, 200, "Thank you", "Your payment went through.");
  if (k.state !== "open") return notice(PRICES, k.state === "paid" ? 200 : 410, ...SHUT[k.state]);
  if (request.method === "POST") {
    return toStripe(env, ctx, sessionForm(k.slug, k.kind, { lines: k.lines }, { link: k.id }));
  }
  const rows = k.lines.map(([t, c]) => `<tr><th scope="row">${esc(t)}</th><td>${usd(c)}</td></tr>`).join("");
  const terms = k.kind === "deposit" ? "<p class=\"q\">The deposit is non-refundable. You can move it to another available puppy.</p>" : "";
  return shell(PRICES, 200, `Payment for ${k.name}`, `<table>${rows}<tr><th scope="row">Total</th><td>${usd(k.total)}</td></tr></table>
<form method="post"><button type="submit">Pay ${usd(k.total)} by card</button></form>${terms}`);
}
