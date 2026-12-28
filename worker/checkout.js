/**
 * /api/checkout?puppy=<slug>&pay=deposit|full|balance
 *
 * Builds a Stripe Checkout Session for one puppy and sends the buyer to it (303). What it may
 * charge is the price saved in the editor at this moment (EDITOR.puppyNow), so a change counts at
 * once. If the editor does not answer, it is prices.json, which scripts/scaffold.py writes on every
 * build.
 *
 * - deposit and full: only for an available puppy. A deposit has no tax.
 * - balance: for a reserved puppy, or an available one (a deposit taken by phone).
 * - full and balance carry the sales tax as its own line, so the receipt shows it.
 *
 * Card only. Apple Pay and Google Pay ride on card; Link stays off because it brings back
 * pay-later methods (see the Stripe setup notes). ACH must never be enabled here, for the
 * reason written above M_PRICE_CASH in scaffold.py.
 *
 * Nothing about the buyer passes through or is kept by this Worker. Stripe collects what it
 * needs on its own page.
 */
import PRICES from "./prices.json";
import { SITE, plan, sessionForm, withNow } from "./pricing.js";
import { problem } from "./problem.js";
import { notice } from "./notice.js";

/** Ask Stripe for its payment page and send the buyer there. Shared with payment links (paylink.js). */
export async function toStripe(env, ctx, form) {
  if (!env.STRIPE_KEY) return new Response("Payments are not set up.", { status: 503 });
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) {
    // The message names the field Stripe disliked, never a key. No buyer data exists here yet.
    const why = `${res.status} ${(body.error && body.error.message) || ""}`;
    console.error("stripe checkout", why);
    ctx.waitUntil(problem(env, { key: "checkout", subject: "online payment is not working", lines: ["Stripe refused to open its payment page, so families cannot pay online.", "", `What it said: ${why.slice(0, 400)}`] }));
    return notice(PRICES, 502, "Online payment is not available right now", "Please call or text us to reserve.");
  }
  return new Response(null, { status: 303, headers: { Location: body.url, "Cache-Control": "no-store" } });
}

export async function checkout(request, env, ctx) {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET" } });
  // A prefetch or prerender must never create a session. The site's own warmer skips /api/,
  // and this covers browsers and link previewers that do not.
  const purpose = request.headers.get("Sec-Purpose") || request.headers.get("Purpose") || "";
  if (/prefetch|prerender/i.test(purpose)) return new Response(null, { status: 204 });

  const url = new URL(request.url);
  const slug = url.searchParams.get("puppy") || "";
  const pay = url.searchParams.get("pay") || "";
  let now = null;
  if (PRICES.puppies[slug] || (PRICES.moved || {})[slug]) {
    try { now = await env.EDITOR.puppyNow(slug); } catch (err) { console.error("price from the editor", String((err && err.message) || err)); }
  }
  const pl = plan(withNow(PRICES, slug, now), slug, pay);
  if (pl.error === 404) return Response.redirect(`${SITE}/puppies`, 303);
  // Spoken for. The page may not say so for another minute or two, so say it here.
  if (pl.error) {
    return notice(PRICES, 409, `${pl.puppy.name} is ${pl.puppy.status}`, "Nothing has been charged. Call or text us with any questions.", ["See who is available", "/puppies"]);
  }
  return toStripe(env, ctx, sessionForm(slug, pay, pl));
}
