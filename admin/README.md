# Bless Your Paws owner editor

Hope and Joy keep the puppies, litters, parents, breeds and reviews current here, and sending changes
updates blessyourpawspuppies.com about two minutes later. It runs at `https://admin.blessyourpawspuppies.com`
in the Bless Your Paws Puppies Cloudflare account, behind Cloudflare Access.

## How it fits together

| Piece | Where |
|---|---|
| Sign-in | Access application "Bless Your Paws editor", team `blessyourpaws`: Sign in with Google (Google Cloud project `bless-your-paws-editor`, client "Cloudflare Access sign-in", in production) or an emailed code |
| Who may edit | Access policy "Bless Your Paws editors" AND the `people` table. Both are needed |
| Content | D1 `blessyourpaws` (`c5b7075d-e7ef-4c75-8cc6-60769532f38a`), table `records`, one row per record |
| Photos | Resized in the browser to 2400px, held in R2 `blessyourpaws-photos` until published |
| Publish | One commit to `main` with `data/*.json` and any new `uploads/` photos |
| Video | Made small in the browser (`public/video.js`), kept in R2 under `video/` and never in GitHub. The site Worker serves `/video/<name>.mp4` with byte ranges (`worker/video.js`) |
| Timer | A cron each minute (`worker/autopublish.js`), only while `AUTO_PUBLISH` is `on` in `wrangler.jsonc` |
| Live check | `/build.json` names the commit the site was built from. `worker/livecheck.js` compares it with the last publish and starts one rebuild after 15 minutes |
| Site build | Workers Builds on the `blessyourpaws` Worker runs `bash scripts/ci-build.sh` |

## Rules

- **The database owns `data/puppies.json`, `litters.json`, `adults.json`, `reviews.json` and, since
  2026-12-25, `breeds.json`.** Every publish writes each file whole. Change content in the editor. Where there is no screen, change
  the live D1 with a SQL file and confirm it with a `SELECT`, then bring the file into step.
- **No buyer data.** A puppy is available, reserved or adopted, and nothing records who.
- **No deletes.** Photos can be hidden from a puppy's page, reviews can be hidden, litters move to
  past litters. Undo on the Publish screen puts one record back to the site's version.
- **Identity fails closed.** With no Access audience configured, every request is refused.
- **A litter names its breed by slug.** A new litter takes the breed chosen, or the one its parents had
  last time, or the only active one, and it starts at that breed's newest prices. `lib/links.mjs` stops a
  publish that names a missing breed, litter or parent, or that hides a parent of a current litter.
- **Every save goes through `commit()` in `worker/core.js`.** The changes of one save run as one
  transaction, each checks the version it was made from, and a form's `once` id is stored with them, so
  a double tap or a lost answer finds the first save. The answer then carries `again: true`, and the
  screen brings that record into step with the form.
- **The rules a screen shows and the rules a save checks are one file,** `public/rules.js`.
- **An expected litter is never on the site.** `scripts/scaffold.py` reads only current and past litters.
- **A breed goes on, or to coming soon, only when nothing the site needs is missing** (`breedNeeds`). The
  Doberman Pinschers are not switched on in the editor, because their pages are written by hand.
- **Each litter carries its own `price`, `cash_price` and `deposit` (since 2026-10-17).** The sales tax
  rate, the Dobermans and legal pages stay in `scripts/scaffold.py`.
- **Before and after any SQL file against the live database, run `node live-check.mjs`** (or
  `--disk`). It exports the live D1 and compares it with the files. SQL files go in `migrations/`.

## Commands

Run from this folder. Prepend the working Node first in Git Bash:
`export PATH="/c/Program Files/nodejs:$PATH"`.

| Task | Command |
|---|---|
| Round-trip gate | `node roundtrip.mjs` |
| Tests | `node faults.test.mjs`, `node breeds.test.mjs`, `node test-fields.mjs`, `node publish-rounds.test.mjs`, `node saves.test.mjs`, `node autopublish.test.mjs` |
| Local editor | `preview_start byp-editor` (root launch.json), after `node setup-db.mjs --local` |
| Simulate a publish | `node local-export.mjs <scratch copy of the repo>`, then run the build there |
| Deploy the editor | Raise `?v=` in `public/index.html` and every import in `public/*.js` together, then `npx -y wrangler deploy` |
| Add the publish token | `npx -y wrangler secret put GITHUB_TOKEN` (Alex only) |

WARNING: `node setup-db.mjs --remote` seeds the live database from the files. It refuses when the
live database already has records, and must never be forced once an owner has saved anything.

## Payments, alerts and backups (2026-12-27)

- **Checkout asks the editor for the price** (`EDITOR.puppyNow`), so a saved price or status counts at
  once. `worker/prices.json` is the fallback. A Stripe page closes after an hour.
- **Payment links** are rows in `pay_links`, opened at `/pay/<id>` by `worker/paylink.js`. The amount is
  fixed when the link is made. The tax rate is in `admin/public/rules.js`, and the site build stops if it
  differs from `IN_TAX_RATE`.
- **Failure emails** go to `ALERT_TO`, a secret on both Workers. Set it with `admin/setup-alerts.mjs`.
- **Backups** go to R2 at `backups/<date>.json.gz` each night and are kept 90 days.
- **Overwrite protection:** a publish stops when it would undo a data file change made outside the editor.
  Make the same change in the database, and the next publish goes through.
- **Backup deploy** (`.github/workflows/backup-deploy.yml`) needs the `CLOUDFLARE_API_TOKEN` repository
  secret. Without it, it can only report a missed build.

## Automated listing on Puppy Connection (2026-12-29)

`worker/pc.js`, adapted from Teapup's. A puppy's panel has a Puppy Connection box and a litter's panel has
List the litter. The minute timer sends what is queued and carries later changes, on a minute with no
publish, site rebuild or backup, because the 50 outside requests a run gets are shared.

- **Off until the key is in.** The key is made on this kennel's page in Puppy Connection's admin and shown
  once. Alex stores it with `wrangler secret put PC_KEY`. Without it nothing shows and nothing is sent.
- **Families apply here first.** Each listing carries `apply_url` and the litter's flat deposit. Puppy
  Connection makes the application its main button and takes no payment. Do not connect this kennel to
  Stripe there.
- **Listed once.** `pc_listings.source_id` is the puppy's page address at its first send and never changes.
  A listing typed in there by hand, with the same name and birth date, is joined, and its photos stay.
- **Breeds.** `PC_BREEDS` maps a breed here to Puppy Connection's. Havapoo waits for a page there.
- **One description.** A puppy's `about` shows on its page here and is the listing's description there. It
  follows while the words there are the ones sent last (`pc_state_json.about`), so words changed there stay.
- **New parents** go with breed, weight, registration (read from the Registration health line), photo and the
  PDFs in `records`. A parent Puppy Connection already has is left alone.
- **Free listing** is a switch in Puppy Connection's admin. When it is on, `pcLook` answers `free` and the
  listing goes up with no payment.
- **When it fails**, the box says why, it is sent again every minute, and Alex gets one email.
- `node admin/pc.test.mjs` runs it against a stand-in.

## Pending

- [ ] Invite Joy when Alex supplies her address, in Settings and in the Access policy.
- [ ] Add a video on a real iPhone. It is proven in Chrome on a computer only.
