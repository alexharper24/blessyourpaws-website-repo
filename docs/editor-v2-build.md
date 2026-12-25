---
project: Bless Your Paws editor, version 2
updated: 2026-12-25
scope: "Build steps 1 (four faults in the live editor) and 2 (the site follows a litter's breed and parents). The new screens are a later session"
approved: {by: Alex, on: 2026-12-25}
gate: "With today's data every page, worker/prices.json and sitemap.xml are the same bytes as before (scripts/compare_build.py)"
step_1:
  - {id: clear-price, status: done, what: "A puppy put back to the litter's price, and a new review order, are listed and can be published and undone"}
  - {id: cut-off, status: done, what: "A publish cut off partway stops blocking after five minutes and shows as cut off in History"}
  - {id: undo-litter, status: done, what: "Undo of a litter that still has puppies is refused by name, and publish refuses a missing litter or parent (admin/lib/links.mjs)"}
  - {id: labels, status: done, what: "Prices, deposit and photo description say what they were and what they are"}
  - {id: message-box, status: done, what: "The empty message box is invisible"}
  - {id: no-photo, status: done, what: "A new litter starts with no photo, and the site shows its first puppy until one is added"}
  - {id: deploy-1, status: open, what: "Site build live first, then the editor Worker"}
step_2:
  - {id: generator, status: open, what: "scaffold.py reads data/breeds.json and takes breed, price, deposit, size, dates, kit and parents from the right litter"}
  - {id: editor-data, status: open, what: "The editor holds breeds as its fifth file"}
  - {id: migration, status: open, what: "Live database: records CHECK, breed rows, litter breed by slug, parent status and outside stud"}
  - {id: prove, status: open, what: "Second Munchkin litter and a Havapoo litter built in a scratch copy, never committed"}
  - {id: live-check, status: open, what: "Live pages, checkout prices, site checks, editor sign-in"}
---

# Editor version 2, build log

## Step 1

Tests are in `admin/faults.test.mjs`, on the stand-ins in `admin/test-support.mjs`. Before the fixes
15 of the 19 checks failed, each fault among them. `admin/test-fields.mjs` had also gone stale: it
took the first available puppy to be one on the litter's price, which stopped being true when
two puppies were given their own. It now looks for one without a price.
