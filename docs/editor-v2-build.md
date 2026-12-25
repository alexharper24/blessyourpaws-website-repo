---
project: Bless Your Paws editor, version 2
updated: 2026-12-25
scope: "Steps 1 (editor faults) and 2 (breeds as data), then stages A to D (steps 3 to 6), the new screens and publishing by itself"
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
stages:
  - {id: A, status: live, on: 2026-12-25, commit: 24e12d4, what: "New look, puppies and litters on one page, puppy, litter and parent panels, a warning before typed work is lost"}
  - {id: B, status: live, on: 2026-12-25, commit: 24e12d4, what: "Add a puppy with a new litter, mom or dad over the form, expected litters, record the birth, name the puppies"}
  - {id: C, status: live, on: 2026-12-25, commit: 24e12d4, what: "Breeds and Settings. Havapoo is still hidden"}
  - {id: D, status: live, on: 2026-12-25, what: "Today, photo tools, video, the live check and publishing by itself"}
  - {id: migration-003, status: done, on: 2026-12-25, what: "Five new empty tables on the live database. Backed up, rehearsed twice, applied, read back, live matches all five files"}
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

## Stages A to D

Stages A, B and C were ready together, so they went live as one deploy, in this order: the generator
and site Worker, migration 003 on the live database, then the editor. The old editor worked at every
point between.

**What changed on the public site.** One thing, on purpose. The photo of Bip Finch was described to screen
readers as "our Cavalier King Charles Spaniel" and now says "a Cavalier King Charles Spaniel", because
he is an outside stud. That is 13 image descriptions. No visible word, price or page changed.

**What an expected litter shows.** Nothing. The generator reads only current and past litters.

**Different from the mock-up**

- An expected litter has Not happening, because some do not.
- The litter panel keeps the litter photo, its description and the two sentences about the parents,
  because the site uses them.
- A coming breed needs a name, its plural, a few sentences and a photo before it can show.
- Health records are added by Alex. The panel says so.
- Reviews move with up and down. The breed photo has no face setting.
- Until publishing by itself is on, the line over Changes says to open Changes to send.

**Video.** The browser makes the small file, so nothing was bought: 1080 by 720, no sound, one minute at
most. A 23 second, 10.3 MB clip came out at 5.8 MB. It is stored in R2 and served by the site with byte
ranges, and never goes to GitHub. A browser that cannot do it says so in plain words. The server takes
at most 25 MB.

**First try at breaking it.** A tester with fresh eyes found 17 problems before anything was deployed, and
all are fixed. The causes were few: a retry after a lost answer kept the first version of the form, a
failed save left the lists stale, and a panel could be typed in while it saved. Fifteen tests in
`admin/saves.test.mjs` cover the server side.

**Second try at breaking it.** A second tester took publishing, the live check and video, and found 16 more.
All are fixed. The serious two could put a puppy a family had paid for back up for sale: a publish read
the data before the branch, and Undo wrote without checking that the puppy had not changed. The others
were wrong words on the status line, one database query per photo, a refusal that never counted as a
failure, and videos with a frozen ending. `admin/autopublish.test.mjs` has 50 checks now, and the photo
test counts database queries.

**Today, redrawn.** Alex chose the version made for one kennel over a copy of Teapup's (2026-12-25), because
with one litter most of Teapup's panels are empty on an ordinary day. `public/lately.js` turns the audit
into words and `today.test.mjs` checks it. On a computer the list of days stops where the screen does.

**The workers.dev name.** Cloudflare named the account `bless-your-paws-puppies` by itself, most likely when
its Workers pages were opened in the dashboard. Alex chose to keep it. Nothing is served there, because
`workers_dev` and `preview_urls` are off for both Workers.

**Wording, approved by Alex on 2026-12-25.** The price page and the colors page said every puppy in the
litter is the same price. Both now say "Each puppy's price is on its own page." No other page says it.
