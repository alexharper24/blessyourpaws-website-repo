/**
 * Leaves one of our own browsers out of the visit counts (Alex, 2026-12-28).
 *
 * Opening /api/staff once on a phone or computer sets the hs_staff cookie for 400 days, and the pages
 * then skip Google Analytics. /api/staff?on=0 undoes it. The cookie comes from the server because an
 * iPhone deletes a cookie written by a page's own script after 7 days, in Chrome as well as Safari.
 */
export const STAFF_COOKIE = "hs_staff";
const DOMAIN = "blessyourpawspuppies.com";

export function staffMark(request) {
  const url = new URL(request.url);
  const on = url.searchParams.get("on") !== "0";
  const age = on ? "1; Max-Age=34560000" : "; Max-Age=0";
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  });
  const live = url.hostname === DOMAIN || url.hostname.endsWith("." + DOMAIN);
  headers.append("Set-Cookie", `${STAFF_COOKIE}=${age}; ${live ? `Domain=${DOMAIN}; ` : ""}Path=/; Secure; SameSite=Lax`);
  // The older ?staff=1 links left a cookie for this exact host, so turning it off clears that one too.
  if (live && !on) headers.append("Set-Cookie", `${STAFF_COOKIE}=; Max-Age=0; Path=/; Secure; SameSite=Lax`);
  const line = on ? "This browser is no longer counted in the visit reports." : "This browser is counted in the visit reports again.";
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Visit reports</title></head><body style="font:18px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem"><p>${line}</p><p><a href="/">Go to the home page</a></p></body></html>`, { headers });
}
