/** The money rules for /api/checkout, kept free of imports so node can test them
 * (worker/test/amounts.mjs). See checkout.js for the route. */

export const SITE = "https://blessyourpawspuppies.com";
export const PAYS = ["deposit", "full", "balance"];

/**
 * The prices with one puppy as the editor has it now (EDITOR.puppyNow, whole dollars), so a price or a
 * status saved a moment ago counts before the site has rebuilt. A puppy the site does not list yet
 * stays unlisted.
 */
export function withNow(prices, slug, now) {
  const key = prices.puppies[slug] ? slug : (prices.moved || {})[slug];
  if (!now || !prices.puppies[key] || !Number.isInteger(now.price) || !Number.isInteger(now.deposit)) return prices;
  const price = now.price * 100;
  const p = { ...prices.puppies[key], name: now.name, status: now.status, price, tax: Math.round((price * prices.tax_pct) / 100), deposit: now.deposit * 100 };
  return { ...prices, puppies: { ...prices.puppies, [key]: p } };
}

/** What to charge, or a reason to refuse. Pure, so the amounts can be tested. */
export function plan(prices, slug, pay) {
  // `moved` holds the address a puppy had before she was named.
  const p = prices.puppies[slug] || prices.puppies[(prices.moved || {})[slug]];
  if (!p || !PAYS.includes(pay)) return { error: 404 };
  if (p.status === "adopted") return { error: 409, puppy: p };
  if ((pay === "deposit" || pay === "full") && p.status !== "available") return { error: 409, puppy: p };
  const lines = [];
  if (pay === "deposit") {
    lines.push([`Deposit for ${p.name}, ${p.breed}`, p.deposit]);
  } else if (pay === "full") {
    lines.push([`${p.name}, ${p.breed}`, p.price]);
    lines.push([prices.tax_label, p.tax]);
  } else {
    lines.push([`Balance for ${p.name}, ${p.breed}, after the ${dollars(p.deposit)} deposit`, p.price - p.deposit]);
    lines.push([prices.tax_label, p.tax]);
  }
  return { puppy: p, lines, total: lines.reduce((t, l) => t + l[1], 0) };
}

const dollars = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;

/** The form body Stripe's REST API takes. */
export function sessionForm(slug, pay, pl, { link = null, now = Date.now() } = {}) {
  const f = new URLSearchParams();
  f.set("mode", "payment");
  f.append("payment_method_types[]", "card");
  pl.lines.forEach(([name, cents], i) => {
    f.set(`line_items[${i}][quantity]`, "1");
    f.set(`line_items[${i}][price_data][currency]`, "usd");
    f.set(`line_items[${i}][price_data][unit_amount]`, String(cents));
    f.set(`line_items[${i}][price_data][product_data][name]`, name);
  });
  for (const k of ["metadata", "payment_intent_data[metadata]"]) {
    f.set(`${k}[puppy]`, slug);
    f.set(`${k}[pay]`, pay);
    if (link) f.set(`${k}[link]`, link);
  }
  // An hour, where Stripe's own limit is a day. A Stripe page keeps the amount it opened with, so one
  // left open must not take yesterday's price.
  f.set("expires_at", String(Math.floor(now / 1000) + 3600));
  f.set("success_url", pay === "other" ? `${SITE}/pay/${link}?done=1` : `${SITE}/thanks?pay=${pay}`);
  f.set("cancel_url", link ? `${SITE}/pay/${link}` : `${SITE}${pl.puppy.page}`);
  return f;
}
