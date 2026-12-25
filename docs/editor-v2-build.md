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
  - {id: deploy-1, status: done, what: "Site build live first, then the editor Worker, version 1116e0cd"}
step_2:
  - {id: generator, status: done, commit: 57eca97, what: "scaffold.py reads data/breeds.json and takes breed, price, deposit, size, dates, kit and parents from the right litter"}
  - {id: editor-data, status: done, editor_version: ebc8dd86, what: "The editor holds breeds as its fifth file"}
  - {id: migration, status: done, what: "Live database: records CHECK, breed rows, litter breed by slug, parent status and outside stud. Backed up, rehearsed twice, applied 2026-12-25, and the live export matches all five files"}
  - {id: prove, status: done, what: "Second Munchkin litter and a Havapoo litter built in a scratch copy, never committed"}
  - {id: live-check, status: done, what: "Live pages, checkout prices, site checks, editor sign-in. Every live page is identical to the build, Joshua and Caleb at $1,552 with a $500 deposit"}
---

# Editor version 2, build log

## Step 1

Tests are in `admin/faults.test.mjs`, on the stand-ins in `admin/test-support.mjs`. Before the fixes
15 of the 19 checks failed, each fault among them. `admin/test-fields.mjs` had also gone stale: it
took the first available puppy to be one on the litter's price, which stopped being true when
two puppies were given their own. It now looks for one without a price.

## Step 2

The order was the generator with `data/breeds.json`, then the live database, then the data files and
the editor. The generator reads a breed by name or slug and treats the new parent fields as optional,
and the old editor exported only its four files, so a publish at any point was safe.

A build with every photo encoded gives the same 49 files from the old code and data and from the new.
With the Doberman line switched on, the old and new code also give the same pages.

The scratch builds covered a second Munchkin litter with other parents, a Havapoo litter with the
breed active, both at once, a breed that is coming, a retired litter and a hidden breed. No link was
dead and no puppy took another litter's price, deposit, size, dates or parents.

### Wording left for Alex

These sentences were not changed, because they are legal, guarantee, health or price wording.

- Price page: "every puppy in the litter carries the same fee". Colors page: "Every puppy in the litter
  is the same price whatever its color". Two puppies already have their own price.
- Application and purchase agreement: with two prices or deposits they show a range, which is unclear
  in a legal term.
- Health guarantee and signing page: one guarantee would cover both breeds.
- Home, puppies and parents pages: what each puppy goes home with is stated for every puppy.
- Process page: the shedding answer, and moving a deposit to another available puppy, assume one breed.
