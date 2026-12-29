---
name: blessyourpaws-website-repo
description: Project state for Bless Your Paws Puppies, read first every session
kind: breeder-site
updated: 2026-12-29
seo_run: {date: 2026-11-03, mode: plan, proposal: "C:\\Git_Repos\\hs-seo-data\\blessyourpaws\\2026-11-03\\proposal.md", held_back: [g1-money-searches, g1-competitors]}
gate: G5
review_url: ""
live_url: "https://blessyourpawspuppies.com"
context:
  written: 2026-11-03
  written_from: "scripts/scaffold.py constants, data/*.json, this file's closed items, repo CLAUDE.md"
  nap: {name: "Bless Your Paws Puppies", phone: "(574) 377-8023", address: "none published, home-based", service_area_text: "northern Indiana", source: published}
  service_area:
    - {value: "northern Indiana on the site; areaServed schema names Warsaw, Winona Lake and Indiana", source: published}
    - {value: "Business Profile lists 19 service areas led by Goshen and Warsaw (read 2026-09-23)", source: published}
    - {value: "delivery through Furry Freight to the 26 states on its rate map, listed on the puppies page", source: published}
  services:
    - {value: "Munchkin Bernedoodle puppies, one litter on the site (8 puppies: 5 available, 3 adopted in data/puppies.json on 2026-11-03)", source: published}
    - {value: "Doberman Pinscher line switched off on the site since 2026-08-23, may return", source: confirmed}
    - {value: "a Havapoo line to be added in the third quarter of 2027 (Alex, 2026-12-03), not on the site yet. It replaces the Maltipoo line planned at launch (Alex, 2026-12-04)", source: confirmed}
  conversion:
    - {value: "puppy application form (apply), waitlist form, inquiry form", source: published}
    - {value: "phone call or text to the number above", source: published}
    - {value: "online deposit and balance payment from each puppy page", source: published}
  market: {value: "national, because puppies ship to 26 states; how far buyers come from in practice is not recorded", source: published}
  facts:
    - {fact: "how buyers found Bless Your Paws for the puppies adopted so far", source: unknown}
    - {fact: "litters planned per year and when the next one is due", source: unknown}
    - {fact: "whether the Doberman line is meant to be searched for under this site (the Havapoo line is, Alex 2026-12-03)", source: unknown}
    - {fact: "one review published on the site, from a buyer who reserved a puppy from this litter", source: published}
open:
  # G1 Discovery, still owed by a live site (added by the seo-run of 2026-11-03)
  - {id: g1-business, gate: G1, blocked_on: alex, item: "Business model and audiences unanswered: litters per year and the next due date, whether the Doberman line belongs to this site (the Havapoo line, due Q3 2027, is confirmed for this site and replaces the Maltipoo line), which buyers (local or the 26 delivery states), what a good year looks like, which contact counts as the win, and what sets Hope and Joy apart. Questions in the 2026-11-03 proposal"}
  - {id: g1-sales-by-entity, gate: G1, blocked_on: client, item: "How each adopted or reserved family first found the business, and which puppies went first. Questions in the 2026-11-03 proposal"}
  - {id: g1-money-searches, gate: G1, blocked_on: alex, item: "HELD BACK until a keyword source is chosen (free Ahrefs Webmaster Tools cannot do it) and g1-business is answered"}
  - {id: g1-competitors, gate: G1, blocked_on: alex, item: "HELD BACK until g1-business is answered, because the competitor set depends on which lines and buyers the site is for"}
  - {id: g1-serp-class, proposal: P2, gate: G1, blocked_on: claude, item: "No page-one class recorded for any of the ten target searches. Google in a private window, one line per target to serp/serp-checks.txt in the run cache"}
  - {id: g1-names, proposal: P3, gate: G1, blocked_on: alex, item: "Name-variant check not run. GSC shows munchkin bernadoodle (18 impressions) and seven other variants the 2026-09-23 Semrush pull scored at 0. One Bulk Analysis once a keyword source exists"}
  - {id: g1-discovery, proposal: P4, gate: G1, blocked_on: alex, item: "Discovery covers part of one line only, with no Questions export. Waits on g1-business for the line list, then Keyword Magic broad and Questions per line"}
  # G2 Build, still owed by a live site
  # G4 Launch
  - {id: g4-analytics, proposal: P8, gate: G4, blocked_on: alex, item: "GA4 counts visits, no Cloudflare Web Analytics beacon on the site. Alex chooses GA4 as the count or turning on Web Analytics with a privacy-page line in the same commit"}
  - {id: joy-payment-email, gate: G5, blocked_on: alex, item: "Joy's email address, to verify in Email Routing and add to NOTIFY_TO and allowed_destination_addresses in wrangler.jsonc so she gets payment emails too"}
  - {id: g4-bing, runbook_task: g4-search-consoles, gate: G4, blocked_on: alex, item: "Bing Webmaster Tools not set up. Google Search Console is verified with the sitemap submitted. Asked again in the 2026-11-03 proposal: import from Search Console, or leave it off"}
  # G5 Grow
  - {id: g5-lancaster-link, proposal: P1, gate: G5, blocked_on: client, item: "Lancaster Puppies listing's Website link is http://Puppyconnection.com, not this site (read 2026-11-03), and Bing's AI summary quotes an old Smurf listing from it. Hope changes the field and removes old ads, or Alex confirms it is intended"}
  - {id: g5-instagram, proposal: P6, gate: G5, blocked_on: client, item: "@blessyourpawspuppies on Instagram carries the exact name and a northern Indiana bio. Hope and Joy confirm whether it is theirs; if so it joins sameAs and its bio links here, if not it is recorded beside g5-name-collision"}
  - {id: g5-areaserved-goshen, proposal: P11, gate: G5, blocked_on: claude, item: "Optional. Add Goshen, the profile's leading service area, to areaServed in scripts/scaffold.py. Name and phone already match exactly on all 32 pages, schema and profile. Awaits approval"}
  - {id: g5-gbp-listings, proposal: P5, gate: G5, blocked_on: alex, item: "Both Google reviews have no owner reply, and no Bing Places or Apple Maps listing found (Apple checked through DuckDuckGo only). Owners reply; Bing Places imported from Google and Apple Business Connect claimed, with sign-in by Alex or the client"}
  - {id: g5-local-links, proposal: P7, gate: G5, blocked_on: client, item: "Ask Furry Freight for a partner link, ask about a Kosciusko Chamber membership and which vet they use. Listing on Puppy Connection is Alex's call, not assumed. Lancaster and Instagram links are under g5-lancaster-link and g5-instagram"}
  - {id: g5-gbp-photos, gate: G5, blocked_on: client, item: "The profile carried ONE photo, owner-posted 29 days ago, on 2026-09-23. On 2026-11-03 the latest photo is the owner's from 7 days ago, but the photo count was not read, so this stays open until the count is confirmed. Hope and Joy already have the puppy sets used on the site"}
  - {id: g5-name-collision, gate: G5, blocked_on: alex, item: "At least four unrelated businesses trade as Bless Your Paws: a groomer in Shelbyville TN, a pet sitter in Asheville, a Yelp pet-sitting listing in New Mexico, and a Pup Strut Society account. They crowd page one for the bare brand name. The site ranks first for the full name, so the exposure is on the short form"}
  - {id: g5-reviews, gate: G5, blocked_on: client, item: "No review habit established. On 2026-11-03 the Business Profile shows 2 Google reviews at 5.0 (Brenda Wilkey, Don Williams) and the site publishes one buyer note. aggregateRating stays absent until real reviews are visible on the page. Questions for Hope (ask on go-home day, publish more notes) in the 2026-11-03 proposal"}
  - {id: g5-indexing, gate: G5, blocked_on: alex, item: "20 of 22 pages are Discovered - currently not indexed. Diagnosed 2026-09-23 as crawl priority, NOT a technical block: every page returns 200 to Googlebot with a self-canonical, robots allows all, the sitemap reads Success with 22 URLs, and Crawl Stats shows 183 requests, 100% OK, no host problems, 93ms. But 97% of those requests were refreshes of already-known pages and 3% discovery, so Google has barely tried the 20. Levers are manual Request Indexing on the evergreen pages first (puppies, parents, process, health-guarantee, about), body links from the two indexed pages, and external links, starting with Furry Freight linking back as a partner"}
  - {id: g5-money-pages, gate: G5, blocked_on: claude, item: "Two of the three breeder money pages earn nothing. Available puppies has drawn no impressions at all and parents is among the undiscovered pages, so the breed guide is carrying all three roles on its own"}
  - {id: g5-guide-converts, gate: G5, blocked_on: alex, item: "Buying block (available puppies, price lines, Apply and Waitlist) and four direct-answer FAQ items live on the breed guide since commit 64753bc, 2026-11-23. Stays open until Search Console shows the guide converting impressions to clicks; read at the next monthly check, against 227 impressions at 1.8% clicked in November 1-21"}
  - {id: g5-growth-data, gate: G5, blocked_on: client, item: "The size page has no growth-by-age section because no real figures exist. When this litter is weighed at intervals, or grows up, those numbers are what searchers want and what replaces the parents-based projection"}
  - {id: g5-agreement-cash, gate: G5, blocked_on: alex, item: "The purchase agreement page contradicts itself: its summary says the $2,000 price applies where the balance is paid in cash, its terms say the deposit and balance must both be cash. Legal copy, so not edited"}
  - {id: editor-v2, gate: G5, blocked_on: claude, item: "Editor version 2, log docs/editor-v2-build.md. All six steps are live 2026-12-25, including publishing by itself and the Today page Alex chose. Left: a video test on a real iPhone"}
  - {id: breed-wording, gate: G5, blocked_on: alex, item: "Price, legal and guarantee sentences that are wrong for two breeds or two prices, listed in docs/editor-v2-build.md. Two of them are wrong today, because two puppies have their own price"}
  - {id: havapoo-details, gate: G5, blocked_on: client, item: "Havapoo prices, deposit, go-home kit, introduction, photo, contact and page address are empty in data/breeds.json until Hope gives them. Due Q3 2027"}
  - {id: owner-editor, gate: G5, blocked_on: alex, item: "BUILT AND DEPLOYED 2026-10-16 at admin.blessyourpawspuppies.com (spec docs/owner-editor-spec.md, log docs/editor-build.md, guide docs/editor-guide.md). Waiting on Alex: GITHUB_TOKEN secret, one sign-in and test publish, then invite Hope and Joy. From the first publish the database owns data/puppies, litters, adults and reviews"}
  - {id: remote-signing, gate: G5, blocked_on: client, item: "Remote health guarantee signing built 2026-10-15 (sign.html, guarantee-links.html, PDF via self-hosted jsPDF). Waiting on Hope to confirm the site wording matches her paper guarantee, the new agreement sentence and the disclosure field, then a real test signing. The public guarantee page still describes itself as a summary of the signed copy"}
  - {id: g5-monthly, gate: G5, blocked_on: alex, item: "Monthly Search Console and profile check not running, and no content cluster in progress. A check ran 2026-12-03 (hs-seo-data/blessyourpaws/2026-12-03/summary.md) but no schedule exists yet"}
  - {id: g5-havapoo-page, gate: G5, blocked_on: alex, item: "Havapoo line due Q3 2027. A Havapoo guide and waitlist page should be live about three months before the first litter, so Google has found it by then. It replaces the Maltipoo line (Alex, 2026-12-04). Needs search volumes for the Havapoo terms, held by Alex on 2026-12-04 until he asks"}
  - {id: g5-ai-check, proposal: P12, gate: G5, blocked_on: alex, item: "AI visibility check never run. Ask the buying questions in ChatGPT, Perplexity and Gemini and record who gets named"}
  # Breeder-specific, from the lifecycle business-type table
  - {id: breeder-puppy-301, gate: G5, blocked_on: claude, item: "Retire the litter when every puppy is adopted: 301 each puppy-<slug> to /puppies in _redirects, remove the eight pages and their sitemap entries, and leave the photographs in the gallery. Not due until the last puppy is spoken for, and the per-puppy Adopted state already works. The colors page needs no edit at retirement, since its examples come from MUNCHKINS"}
  # Added by the 2026-12-22 review (hs-seo-data/blessyourpaws/2026-12-22/review.html)
  - {id: g5-no-contacts, gate: G5, blocked_on: alex, item: "GA4 recorded no generate_lead, contact, form_start or deposit_click from 2026-11-23 to 2026-12-21, with 65 people on /puppies and 3 on /apply. The submit code reads correct; one test application is still owed to prove delivery"}
  - {id: g5-core-update-dec, gate: G5, blocked_on: claude, item: "munchkin bernedoodle slipped from 13.2 (November) to 19.4 (December 1 to 20) across the December 2 to 18 core update while the other three breeder sites held. Reread after 2027-01-05 before changing the guide"}
  - {id: g4-cf-beacon, gate: G4, blocked_on: alex, item: "The live site loads a Cloudflare Web Analytics beacon (cdn-cgi/rum request seen in Lighthouse 2026-12-22), switched on in the dashboard and not in this repo. The privacy page names only Google Analytics. Alex keeps it, and the page gains a line, or turns it off"}
closed:
  - {id: pc-listing-key, closed: 2026-12-29, evidence: "Alex stored PC_KEY and pressed Connect it. Read back from both databases: pc_listings has caleb joined to seed-p-0054, no error, and Puppy Connection still holds one Caleb, published, $1,552, deposit $500, 6 photos. No later change has been carried on the live listing yet. Do not connect this kennel to Stripe on Puppy Connection"}
  - {id: editor-puppy-connection, closed: 2026-12-29, evidence: "PR 2. admin/worker/pc.js, migration 005 applied and read back, editor version 514fd57c deployed from main. 29 checks in admin/pc.test.mjs, and one listing carried end to end against the Puppy Connection portal code run locally. Shown only once PC_KEY is stored. The application starts with Puppy Connection chosen for families who came from there"}
  - {id: editor-description, closed: 2026-12-29, evidence: "Alex asked for one description rather than a separate one for Puppy Connection. The puppy panel has Description (about in data/puppies.json), shown under About on the puppy page ahead of the standard paragraph and sent as the listing description. New parents go there with breed, registration and the PDFs in records. 37 checks in admin/pc.test.mjs, and listings carried end to end against a local Puppy Connection portal"}
  - {id: editor-panels-as-teapup, closed: 2026-12-27, evidence: "Alex asked for the editor panels to follow the Teapup and Sweet Puppy Paws ones. Status, View on the site and Listing links in the header; Mark reserved, Payment link, Remove, Cancel and Save in the footer; columns end level; a tall record goes to three columns (admin/public/ui.js, fit). Measured at 1440x860, 1920x960, 1280x600, tablets both ways up and 375. Remove now works on a puppy with photos: data off:true, page 301s to the list, Bring back on the litter. Editor files are v=11"}
  - {id: alert-address, closed: 2026-12-27, evidence: "ALERT_TO stored on both Workers and the address shows verified in Email Routing. No real alert has been sent yet"}
  - {id: backup-deploy-token, closed: 2026-12-27, evidence: "Secret stored by Alex. Forced run 52209355247 built and deployed main, and the live build.json carried the commit"}
  - {id: g5-price-conflict, closed: 2026-12-22, evidence: "Commit d25f6f6: every page that quotes a price reads the puppies still for sale (one figure, a range when they differ, the litter price when none is left). Live crawl of all 28 pages found no old price. Tested locally with two different prices and with none left"}
  - {id: g5-carousel-eager, closed: 2026-12-22, evidence: "Commit f7bf1f0: the first photo carries is-on in the markup, because it had stayed at opacity 0 until main.js ran, which was the larger cause. Commit d25f6f6: photos after the first carry data-srcset and load as shown. Local build of puppy-caleb: phone LCP 3.8 s and score 88 to 89 over three runs, one photo at load plus the next one after it"}
  - {id: g5-pink-contrast, closed: 2026-12-22, evidence: "Commit d25f6f6: .fine and .facts .k on .band-pink are forest, 7.91:1"}
  - {id: g5-heard-about-dimension, closed: 2026-11-23, evidence: "Event-scoped custom dimension Heard about us on parameter heard_about created in GA4 Admin for property 551863174, listed in Custom definitions with last changed Nov 23, 2026"}
  - {id: g5-go-home-date, closed: 2026-11-23, evidence: "Commit 73df5e6: Can go home reads Ready now on /puppies, /puppy-eden, /puppy-joshua and /puppy-caleb by live fetch, and adopted puppies keep September 16, 2026 (live /puppy-shiloh) because Ready now would read as an offer"}
  - {id: g2-sitemap-images, closed: 2026-11-23, evidence: "build_meta() in scripts/scaffold.py writes image entries from the largest srcset candidate on each page. Live sitemap.xml carries 379 image entries, 218 unique files, every one returned 200 on a live fetch after commit 64753bc"}
  - {id: g4-html-301, closed: 2026-11-23, evidence: "build_retired() writes a 301 for every generated page .html address into _redirects (the fix belonged there, not the Worker). Live curl -sI: /puppies.html, /index.html, /what-is-a-munchkin-bernedoodle.html each 301 to the clean path, /apply.html?puppy=Eden 301 to /apply?puppy=Eden with the query kept, /puppies 200"}
  - {id: search-review-2026-11-23, closed: 2026-11-23, evidence: "All five approved changes live from commit 64753bc and checked by live fetch: guide buying block with 3 cards and FAQPage of 20, apply form heard_about required, Munchkin vs Mini size table, Mini size section and FAQPage of 3, puppies page leads with available puppies then waitlist then adopted, sitemap images and .html 301s. Review in hs-seo-data/blessyourpaws/2026-11-23"}
  - {id: g1-old-site, closed: 2026-11-03, evidence: "No site existed before this build, so there are no legacy URLs. All 27 URLs in the Search Console pull (reporting-d1/pages.json) are pages of the current domain, and docs/owner-editor-spec.md records the content never came from a Wix export"}
  - {id: g3-redirects, closed: 2026-11-03, evidence: "The only legacy URLs, /our-dogs and /our-dogs.html, are in _redirects and both returned 301 to https://blessyourpawspuppies.com/parents on a live fetch. Output in hs-seo-data/blessyourpaws/2026-11-03/technical/"}
  - {id: g4-legacy-check, closed: 2026-11-03, evidence: "Live fetches: http apex and www/puppies each 301 in one hop to the https apex, /our-dogs and /our-dogs.html 301 to /parents, sitemap.xml 200, unknown path 404, and /CLAUDE.md, /_claude-state.md, /scripts/scaffold.py and /data/puppies.json all 404. The .html 307 is carried separately as g4-html-301"}
  - {id: checkout-build, closed: 2026-10-17, evidence: "Live from commit 81a1496: puppy pages pay through /api/checkout on live keys, payments mark puppies reserved or adopted and email Hope, prices are on the litter in the editor, the three Payment Links are deactivated. Joy's payment emails wait on her address. Record in docs/checkout-build.md"}
  - {id: account-move, closed: 2026-10-16, evidence: "domain, zone, redirect, info@ forwarding and the Worker run in the Bless Your Paws Puppies account; test email delivered; Workers Builds there deployed 6e1396e. Record in docs/account-move.md"}
  - {id: g5-key-events, closed: 2026-10-15, evidence: "contact and generate_lead marked as key events in GA4 Admin, Events, once each had been received (contact from Alex's test tap, generate_lead from a real form send). Custom dimensions form_name, method, link_location, destination and link_text registered 2026-10-12"}
  - {id: g2-pages, closed: 2026-09-23, evidence: "Breed guide, available puppies and parents all exist as their own pages, which is the breeder money-page set"}
  - {id: g2-onpage-nap, closed: 2026-09-23, evidence: "Name, service area and phone as real text with a tel: link on all 23 pages, verified by grep"}
  - {id: g2-schema-depth, closed: 2026-09-23, evidence: "page() now emits a BreadcrumbList for every page that does not bring its own, so 21 of 23 pages carry one. Only index.html (the root of the trail) and 404.html do not, by design. Every block parses"}
  - {id: g2-schema-money, closed: 2026-09-23, evidence: "puppies.html has an ItemList of the eight puppies it visibly lists, parents.html and the breed guide have BreadcrumbList, the business node has an @id and the puppy Offers name it as seller"}
  - {id: g2-canonical-root, closed: 2026-09-23, evidence: "Homepage canonical is https://blessyourpawspuppies.com/ not /index.html, the trap the lifecycle names"}
  - {id: g2-house, closed: 2026-09-23, evidence: "Light-mode lock, ?v= cache-busting, lowercase relative paths, favicon, 404 page, sitemap and robots all present"}
  - {id: g2-checks, closed: 2026-09-23, evidence: "site-checks clean and audit.py reports 0 broken links, 0 missing images, 0 pages without exactly one H1"}
  - {id: g2-images, closed: 2026-09-23, evidence: "WebP with srcset and sizes throughout, source-photos gitignored, 100 decorative images correctly carry alt=\"\" and none are missing the attribute"}
  - {id: g3-noindex, closed: 2026-09-23, evidence: "n/a, site is live. noindex confirmed absent on the live puppies page"}
  - {id: g4-noindex-off, closed: 2026-09-23, evidence: "Live robots.txt returns 200 with Allow: / and the sitemap declared, and no page carries noindex"}
  - {id: g4-sitemap, closed: 2026-09-23, evidence: "Live sitemap.xml returns 200 with 22 locs against 22 real pages"}
  - {id: g4-gsc, closed: 2026-09-23, evidence: "Search Console verified as a domain property with sitemap.xml submitted and the homepage indexed"}
  - {id: g5-retarget, closed: 2026-09-23, evidence: "Live after commit 1773e08: homepage titled Munchkin Bernedoodle Breeder in Indiana, puppies titled Munchkin Bernedoodles for Sale in Indiana with H1 to match. Approved by Alex. Measured at 1440, 901, 375 and 320 with no overflow"}
  - {id: g5-cluster-colors, closed: 2026-09-23, evidence: "bernedoodle-colors live (200) and in the sitemap after commit 1773e08. Examples generated from each puppy's recorded color, so they drop away when the litter retires. Linked from puppies and the breed guide"}
  - {id: g5-cluster-size, closed: 2026-09-23, evidence: "munchkin-bernedoodle-size live (200) after commit 85ee95e, built only from published size facts, linked from ten pages through SIZE_NOTE and from the breed guide. H1 holds two lines 901 to 1920. Growth-by-age content deliberately absent until Hope supplies real figures"}
  - {id: g5-cluster-shedding, closed: 2026-09-23, evidence: "bernedoodle-shedding live (200) after commit 2e040b3. Never promises non-shedding or hypoallergenic; says nothing about this litter beyond existing site copy. Linked from the process FAQ and the breed guide coat section. Sitemap at 25"}
  - {id: g5-cluster-lifespan, closed: 2026-09-23, evidence: "bernedoodle-lifespan-temperament live (200) after commit 15a45d1. Only facts the guide already publishes, no health conditions, no shared sentences. Linked from the guide lifespan and temperament answers. Sitemap at 26"}
  - {id: g5-cluster-cost, closed: 2026-09-23, evidence: "munchkin-bernedoodle-price live (200) after commit c3a9508. Every figure from the price constants, terms in published wording as a table; does not state whether tax applies to the cash price because the site never has. Linked from the process payments answer and seven puppy reserve blocks. Sitemap at 27"}
  - {id: g5-guide-layout, closed: 2026-09-23, evidence: "Layout pass live after commit 4ce65e4 at v=178: all five guide pages rebuilt below the hero from the hand-built components (hic photo pairs, one forest band, cards and checklists, pink close). Measured 320 to 1920 with no overflow, sizes hints within 13%, contrast 5.8:1 minimum; reviewed in full-page captures at 1440"}
  - {id: g5-kids-fact, closed: 2026-09-24, evidence: "Alex: raised around nieces and nephews. The breed guide FAQ said our own kids and the lifespan page said children; both now say nieces and nephews, and no page says our own kids"}
  - {id: g5-cluster-sourced, closed: 2026-09-24, evidence: "Commit 8027937: all five spokes deepened with facts from AKC standards, ACAAI, JACI 2012, Science 2009, Nature Communications 2016, Scientific Reports 2024, JVIM 2019, VCA, UC Davis VGL and AAHA, ledgered privately; hub cards on the breed guide and sibling links on every spoke"}
  - {id: g5-compare-page, closed: 2026-09-24, evidence: "munchkin-vs-mini-bernedoodle live (200) after commit 4484f76; AKC parent-breed sizes, Mini and Micro described as breeder terms with no standard, puppies never labeled Mini. Sitemap at 28"}
  - {id: g5-delivery-states, closed: 2026-09-24, evidence: "Commit 92f81c6: puppies page lists the 26 states on Furry Freight's rate map (Alex's screenshot), grouped by region, prices deliberately omitted; live at v=182"}
  - {id: g5-eyebrow-contrast, closed: 2026-09-24, evidence: "Commit 92f81c6: --sage-deep to #657160 (4.66 to 5.14), footer fine print to --sage-light (was 2.6:1 on all 23 pages, now 5.65), pink-band eyebrow to forest (7.91). Sweep of 2,025 text elements on every page: no failures"}
  - {id: g5-hope-review, closed: 2026-09-24, evidence: "Alex: good to go, on the voice-of-the-business statements in source-files/semrush/hope-review.md, including that pickup costs nothing beyond the adoption fee"}
  - {id: g2-desc-long, closed: 2026-09-24, evidence: "Commit bb9b792: puppies 176 to 154, privacy 158 to 144; no description on the site over 155"}
  - {id: g2-heading-skip, closed: 2026-09-24, evidence: "Commit bb9b792: 13 pages promoted H3 to h2.h3 with matching CSS; audit finds no page skipping a level; computed styles unchanged"}
  - {id: g5-cash-tax, closed: 2026-09-24, evidence: "Alex: 7% applies to the $2,000 cash price, on top. Commit bb9b792: process FAQ and puppy reserve blocks say plus sales tax, price page shows $2,140.00 cash total; live at v=183"}
  - {id: g5-lancaster-price, closed: 2026-09-24, evidence: "Alex: ignore, not meaningful. Won't fix"}
  - {id: breeder-breed-links, closed: 2026-09-24, evidence: "Breed guide inbound body links 4 to 17: hub sibling rows, and the breed name on every puppy page now links to it (commit bb9b792)"}
  - {id: g4-www-redirect, closed: 2026-09-24, evidence: "Zone Redirect Rule deployed in the dashboard with Alex signed in: (http.host eq www) or (not ssl) to concat(https apex, path), 301, query kept. curl: https://www, http://www and http:// apex all 301 to the https apex in one hop, apex serves 200"}
  - {id: g5-http-variant, closed: 2026-09-24, evidence: "Same rule: http:// apex now 301s to https; it had been serving 200"}
  - {id: g5-gbp-sameas, closed: 2026-09-23, evidence: "CID 4658031195710535829 read from the Business Profile Manager and verified by loading the Maps URL, which returns this business with this site as its website. Wired as GBP_URL into the LocalBusiness sameAs"}
  - {id: g5-gbp-complete, closed: 2026-09-23, evidence: "Read in Chrome against the live Maps listing: category Dog breeder, NO address published, 19 service areas led by Goshen and Warsaw, hours set, website and phone present, women-owned attribute set. Phone matches the site character for character at (574) 377-8023. Photos split out as g5-gbp-photos, the one thing still short"}
decisions:
  - {date: 2026-09-23, decision: "Site sits at G5 and carries its G2 gaps as open items, per the lifecycle rule that a live site still owes its earlier gates"}
  - {date: 2026-09-23, decision: "aggregateRating stays out of the schema until real reviews exist and are visible on the page"}
  - {date: 2026-09-23, decision: "No address in LocalBusiness. areaServed only, because this is a home-based business"}
  - {date: 2026-09-24, decision: "Alex: guide pages may use facts from reputable outside sources (breed standards and clubs, veterinary bodies, university labs, peer-reviewed studies, allergy associations, ASPCA), never other breeders or marketplaces. Health content is general and sourced only, with nothing about Troy, Finch or the litter beyond what the site already states. Sources are NOT shown on the page; a private ledger in source-files pairs each fact with its source. Pages publish first and Hope reviews after. Comparison page uses official parent-breed sizes, says Mini and Micro ranges vary by breeder, and never labels the puppies Mini"}
  - {date: 2026-09-23, decision: "SUPERSEDED the same day by Semrush research (source-files/semrush/). Search Console only showed what two indexed pages could see; the tool showed the breed term is open (top ten all without backlinks), found coat color as an unplanned spoke, and showed the size vocabulary is far larger than the breed name. The GSC-only reasoning follows for the record"}
  - {date: 2026-09-23, decision: "Keyword research is taken from Search Console rather than from a keyword tool, per the lifecycle rule that tool volumes for small markets are unreliable. Sixteen real queries have arrived on their own and every one of them is the breed term or a question about it, so the breed name is how demand reaches this business and the category and place terms are not worth chasing"}
  - {date: 2026-09-23, decision: "The munchkin dog and munchkin dog breed queries are deliberately declined rather than targeted. Ranking for them would mean writing short-leg and dwarfism language as marketing, which Troy's panel result makes a claim this business should not be making"}
  - {date: 2026-09-23, decision: "No town pages. A set of place-swapped copies is the doorway pattern the lifecycle warns about, and this business has no town-specific content to put on them"}
  - {date: 2026-09-23, decision: "One cluster, around the breed guide, built from the two questions that already rank badly for real queries. The breed guide is the only money page that outlives the litter, so it is the page authority should accumulate on"}
  - {date: 2026-09-23, decision: "Performance figures, query data and the cluster plan live in source-files, which is gitignored, because this repo is served publicly and they are a client's business numbers. Only the decisions and the open items are here"}
  - {date: 2026-09-23, decision: "sameAs carries the Google Business Profile only. The site has no social accounts of its own, and the Bless Your Paws accounts that surface in search belong to other businesses, so none of them may be claimed here"}
  - {date: 2026-09-23, decision: "Litter lifecycle (Alex): an adopted puppy stays on the site marked Adopted until every puppy in the litter is adopted, then the whole set of puppy pages comes down together to make room for the next litter. So retirement is one batched event per litter rather than a trickle, and the redirects are written once"}
---

# Bless Your Paws Puppies

**Objective.** Sell the current litter and build ranking value that survives it, for Hope
and Joy's Munchkin Bernedoodle business in northern Indiana.

**Status.** Live and complete as a build, sitting at G5. Structured data and the Google
Business Profile are both closed out and the profile reads correctly against the site, so
the constraint is no longer on-page at all. Google has discovered twenty of the twenty-two
pages and not indexed them, which means the money pages and the cluster plan are both
waiting on indexing rather than on content.

## Open questions

- Which supporting pages to build first, since the puppy pages expire together and the
  breed guide is the only page holding ranking value between litters. Blocked on Alex.
- Whether Hope wants the Lancaster Puppies listing brought into step with the site's
  pricing, since the two currently disagree in public. Blocked on Alex.

## Next

Get the pages indexed, because nothing else pays until that moves. Twenty of twenty-two
are discovered and not indexed, so the cluster work and the money-page work are both
waiting on a problem neither of them solves. Internal linking is the half this repo
controls and the breed guide is where it should point, since it already has the fewest
inbound links and the most impressions.

## Where things landed

- Live at https://blessyourpawspuppies.com on Cloudflare Workers
- Generated by `scripts/scaffold.py`, which is the only place to edit anything
- Pending build items live in `README.md`, and SEO state lives here
