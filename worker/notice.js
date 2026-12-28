/** The small pages the Worker writes itself: a payment link, and why a payment cannot go ahead. */

export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CSS = `:root{color-scheme:light only}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:#f4efe8;color:#223d2c;font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:min(30rem,100%);background:#fff;border:1px solid #e6dfd3;border-radius:4px;padding:26px 24px 28px}img{display:block;width:84px;height:auto;margin:0 0 14px}h1{font:600 26px/1.2 Georgia,serif;margin:0 0 10px}p{margin:0 0 14px}
table{width:100%;border-collapse:collapse;margin:0 0 18px}td,th{padding:9px 0;border-top:1px solid #e6dfd3;text-align:left;font-weight:400;vertical-align:top}td{text-align:right;white-space:nowrap;padding-left:16px}tr:last-child>*{font-weight:700;border-top:2px solid #223d2c}
button,.btn{display:block;width:100%;min-height:50px;border:0;border-radius:4px;background:#223d2c;color:#fff;font:650 17px/1.2 system-ui,sans-serif;cursor:pointer;text-align:center;text-decoration:none;padding:15px}:focus-visible{outline:3px solid #feb5bc;outline-offset:2px}.q{font-size:15px;color:#435047;margin:14px 0 0}a{color:#223d2c}`;

export function shell(prices, status, title, body) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} | Bless Your Paws Puppies</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><meta name="robots" content="noindex, nofollow">
<style>${CSS}</style></head><body><main><img src="/img/brand/logo-primary-168.png" alt="Bless Your Paws Puppies"><h1>${esc(title)}</h1>${body}
<p class="q">Questions? Call or text us at <a href="${esc(prices.phone_href)}">${esc(prices.phone)}</a>.</p></main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self' https://checkout.stripe.com; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

export const notice = (prices, status, title, text, go = null) => shell(prices, status, title, `<p>${esc(text)}</p>${go ? `<a class="btn" href="${esc(go[1])}">${esc(go[0])}</a>` : ""}`);
