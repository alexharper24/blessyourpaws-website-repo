#!/usr/bin/env python3
"""Phase 1 scaffold for blessyourpaws-website-repo.

Run scripts/prep_images.py FIRST (it splits the parents out of the puppy
galleries and writes img/photo-counts.json), then run this.

Re-running OVERWRITES every generated page, so fold hand edits back into this
script rather than editing the HTML.

DRAFT_MODE controls indexing: noindex on every page plus a closed robots.txt
when True. Live since 2026-08-27.
"""
import functools, glob, hashlib, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

V = 200
# The live host. GitHub Pages was disabled on 2026-08-26 and BASE was left pointing at it,
# which 404'd every canonical, the whole sitemap, the share links and og:image: a texted
# link showed no card at all and the messaging app scraped a transparent logo instead.
# Points at the Worker until the domain is attached, then it becomes
# https://blessyourpawspuppies.com. Whatever it says, it has to be somewhere that answers.
BASE = "https://blessyourpawspuppies.com"

# Draft mode. True keeps the site shareable but unindexable: noindex on every page and a
# closed robots.txt. Flipped False at go-live on 2026-08-27, AFTER the custom domain
# resolved and all 22 sitemap URLs plus every canonical were confirmed returning 200 on
# it. Flip back to True and re-run to close the site again.
DRAFT_MODE = False
ROBOTS_META = '<meta name="robots" content="noindex, nofollow">\n' if DRAFT_MODE else ""
BRAND = "Bless Your Paws"        # title-tag suffix; the full name is "Bless Your Paws Puppies"
PHONE_DISPLAY = "(574) 377-8023"          # Hope, Munchkin Bernedoodles
PHONE_HREF = "tel:5743778023"
JOY_PHONE_DISPLAY = "(574) 265-1060"      # Joy, Dobermans. Confirmed by Alex 2026-08-23
JOY_PHONE_HREF = "tel:5742651060"
SMS_HREF = "sms:5743778023"
EMAIL = "info@blessyourpawspuppies.com"
# Formspree endpoints (Alex, 2026-08-26). Notifications land on the address above, which
# Email Routing forwards to Hope. Free tier is 50 submissions a month, which is not a
# constraint for one litter, and Formspree keeps its own copy of every submission, so a
# lead survives an email being spam-filtered or deleted.
#
# The submit guard in main.js keys on the literal string REPLACE in a form action, so
# putting real ids here is what takes the forms live. Put REPLACE back to disable them.
FORM_INQUIRY  = "https://formspree.io/f/mnpaegkw"
FORM_WAITLIST = "https://formspree.io/f/xbgrnzvq"
FORM_APPLY    = "https://formspree.io/f/xppavger"

# Google Analytics 4. Added 2026-08-28 at Alex's request.
#
# The privacy policy was updated in the SAME commit: it previously said the site had no
# analytics and no cookies, and it promises to be updated before anything like this is
# switched on. If this ID is ever removed, that page has to change back with it.
GA_ID = "G-L2BK1N7Z9X"

# A PLAIN string, deliberately: it is full of literal JS braces, and the head template is
# an f-string, so writing this inline there would need every brace doubled. Same trap as
# the CSS constant, which cannot be an f-string for the same reason.
#
# Hostname-guarded. Without it every local preview on localhost:8199 lands in their
# reports as real traffic, and this project runs those constantly. Injected async so it
# cannot hold up first render. A browser that has opened /api/staff (worker/staff.js) is ours and is never counted.
GA_SNIPPET = """<script>
(function(){
  var h = location.hostname;
  if (h !== 'blessyourpawspuppies.com' && h !== 'www.blessyourpawspuppies.com') return;
  if (/(?:^|; )hs_staff=1/.test(document.cookie)) return;
  window.dataLayer = window.dataLayer || [];
  function gtag(){ window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', '__GA_ID__');
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=__GA_ID__';
  document.head.appendChild(s);
})();
</script>
""".replace("__GA_ID__", GA_ID)

# The .guard-msg paragraph is also what main.js writes the success and error message into
# after a submit, so it always ships. What is conditional is its FALLBACK text: the "the
# form is almost ready, call instead" copy is only true while an endpoint is still a
# REPLACE placeholder, and all three are live. Shipping it on a working form put a false
# statement in the page source, where it is invisible to a visitor and perfectly readable
# to a crawler.
def _fallback(endpoint, text):
    return text if "REPLACE" in endpoint else ""
# Dual pricing (Alex, 2026-08-26). The LIST price is the card price and paying cash earns
# a discount. No checks: card or cash only (Alex, 2026-08-26). The two numbers are the same either way; the framing is not.
#
# A cash DISCOUNT is permitted in every state, has no rate cap, needs no notice to the card
# networks, and draws no distinction between debit and credit. A card SURCHARGE brings all
# of that in, and the debit part is disqualifying on its own: surcharging a debit card is
# not allowed, and a Stripe Payment Link cannot tell debit from credit before the payment
# goes through. Same money, none of the regime. Do not invert this into "price plus a card
# fee" without reading that again.
#
# Do NOT enable ACH or bank debit on the Stripe link that charges M_PRICE. The reasoning
# above holds only while every payment through it is a card.
IN_TAX_RATE   = 0.07         # Indiana sales tax, as stated in Hope's own agreement
IN_TAX_PCT    = f"{IN_TAX_RATE:.0%}"   # derived, so the rate is stated once
AREA = "northern Indiana"   # visible copy. Precise towns stay in areaServed schema.
COUNTS = json.load(open("img/photo-counts.json"))
# a puppy whose best head-on shot is not the first file in the gallery
PRIMARY = {"malcolm": 2}
# Puppy videos, one-off (Alex, 2026-10-18). img/video/<stem>.mp4 is a 720p H.264 encode with
# no audio and its metadata stripped, and <stem>-poster.jpg / -640.webp / -1280.webp is the
# frame shown before the tap. Nothing of the video downloads until the visitor taps it, and
# the poster is lazy. The editor does not manage videos; add a slug here.
PUPPY_VIDEOS = {"eden": "eden"}

# ---------------------------------------------------------------------------
# Content the owner editor owns (2026-10-16). Puppies, litters, parents and reviews live
# in data/*.json, which the editor's database writes on every publish, so CHANGE THEM IN
# THE EDITOR, not here and not in the files: the next publish replaces each file whole.
# The Dobermans (DOBERMANS, D_*) stay in this script, untouched, per the editor spec.
def _data(name):
    with open(f"data/{name}.json", encoding="utf-8") as fh:
        return json.load(fh)

# An expected litter (or one that did not happen) has no birth date and nothing to show, so the
# site is built as if it were not there. Its puppies only exist once its birth is recorded.
LITTERS = [l for l in _data("litters") if l["status"] in ("current", "past")]
# A puppy taken off with Remove in the editor stays in the file, photos and all, and the site is
# built as if it were not there. Its page sends people on to the list (REMOVED, in _redirects).
REMOVED = [p for p in _data("puppies") if p.get("off")]
PUPPIES = [p for p in _data("puppies") if not p.get("off")]
ADULTS = {a["slug"]: a for a in _data("adults")}
REVIEWS = [r for r in _data("reviews") if not r.get("hidden")]
LITTER = {l["slug"]: l for l in LITTERS}

# Breeds (2026-12-25). A litter names its breed by slug, and everything a puppy's card, page,
# checkout line or structured data says about breed comes from there. Status is active, coming
# (a waitlist choice and nothing more) or hidden (nothing of it is published, puppies included).
BREEDS = _data("breeds")
BREED = {b["slug"]: b for b in BREEDS}
# The breed the hand-written guide pages are about. They list its puppies and no others.
GUIDE_BREED = "munchkin-bernedoodle"

def breed_of(litter):
    """The breed record of a litter. The breed's name is accepted as well as its slug, because
    litters carried the name until 2026-12-25."""
    for b in BREEDS:
        if litter["breed"] in (b["slug"], b["name"]):
            return b
    raise SystemExit(f"Litter {litter['slug']}: no breed {litter['breed']!r} in data/breeds.json")

def pup_breed(slug):
    return breed_of(LITTER[PUP[slug]["litter"]])

def of_guide_breed(litter):
    return breed_of(litter)["slug"] == GUIDE_BREED

ACTIVE_BREEDS = [b for b in BREEDS if b["status"] == "active"]
# Coming soon: a page with its words and photo, and a waitlist choice, before the first litter.
COMING_BREEDS = [b for b in BREEDS if b["status"] == "coming" and b["slug"] != "doberman-pinscher"
                 and b["intro"] and b["photo"]]
# A past litter's pages retire (301 to /puppies, out of the sitemap). Its photographs
# stay in the gallery. Nothing in the data is ever removed.
CURRENT_LITTERS = [l for l in LITTERS if l["status"] == "current" and breed_of(l)["status"] == "active"]
_current = {l["slug"] for l in CURRENT_LITTERS}
PAST_PUPPIES = [p for p in PUPPIES if p["litter"] not in _current]
PUP = {p["slug"]: p for p in PUPPIES}
RETIRED = {p["slug"] for p in PAST_PUPPIES}

def lead(slug):
    """Gallery stem to use as the card and hero image for a puppy."""
    if slug in PUP:
        return PUP[slug]["photos"][0]
    return "%s-%02d" % (slug, PRIMARY.get(slug, 1))

def page_lead(slug):
    """The photo a puppy's own page opens on, and the image it shares as.

    Distinct from lead() because the two can differ. lead() is the first photograph the
    puppy has, which the cards on hand-written pages keep, and page_lead() is the cover the
    owner picked for the current set on the puppy's own page.
    """
    if slug in PUP:
        return (PUP[slug]["page_photos"] or PUP[slug]["photos"])[0]
    return lead(slug)

def _fmt_date(iso):
    y, m, d = (int(x) for x in iso.split("-"))
    return ["January", "February", "March", "April", "May", "June", "July", "August",
            "September", "October", "November", "December"][m - 1] + f" {d}, {y}"

# Every puppy of every current litter, in data order, as the tuples the templates use.
# A puppy is published once it has a photograph and a color: one added in the editor waits.
# PUBLISHED is every breed, for the pages that serve the whole site (home, application, gallery,
# signing, checkout). MUNCHKINS is the guide breed alone, for /puppies and the guides.
PUBLISHED = [(p["slug"], p["name"], p["sex"], p["color"], p["note"])
             for p in PUPPIES if p["litter"] in _current and p["photos"] and p["color"]]
MUNCHKINS = [m for m in PUBLISHED if of_guide_breed(LITTER[PUP[m[0]]["litter"]])]
# Puppies that are spoken for. ADOPTED means adopted by a family, whether or not the puppy
# has gone home yet, so no copy may say either way (Shiloh went home 2026-09-28, Tirzah goes
# with her littermates). They stay on the site so the litter reads as a whole rather than
# looking like one went missing, and they are never offered for sale.
ADOPTED = {p["slug"] for p in PUPPIES if p["status"] == "adopted"}
# Reserved: a family has put a deposit down and the puppy has not gone home yet (Alex,
# 2026-09-24). Off the market like ADOPTED, but labeled Reserved, and the page keeps the
# "Pay your balance" link for the family who reserved it.
RESERVED = {p["slug"] for p in PUPPIES if p["status"] == "reserved"}
SPOKEN_FOR = ADOPTED | RESERVED

# The home page shows four puppies, and only available ones while any are left (Alex,
# 2026-10-12, after Jericho was adopted and stayed on the home page). HOME_ORDER is the
# preferred order, kept from the hand-picked four; the rest of the litter follows in its own
# order. Spoken-for puppies only fill the row once fewer than four are available.
HOME_ORDER = ["eden", "havilah", "jericho", "jordan"]

def by_turns(pups):
    """One of each breed in turn, so a long litter of one breed cannot crowd out another."""
    lines = {}
    for m in pups:
        lines.setdefault(pup_breed(m[0])["slug"], []).append(m)
    lines = list(lines.values())
    return [l[i] for i in range(max(map(len, lines), default=0)) for l in lines if i < len(l)]

def home_puppies(n):
    by_slug = {m[0]: m for m in PUBLISHED}
    order = HOME_ORDER + [m[0] for m in PUBLISHED if m[0] not in HOME_ORDER]
    avail = [by_slug[s] for s in order if s in by_slug and s not in SPOKEN_FOR]
    rest = [by_slug[s] for s in order if s in by_slug and s in SPOKEN_FOR]
    return (by_turns(avail) + by_turns(rest))[:n]

def n_word(n):
    return {1:"One",2:"Two",3:"Three",4:"Four",5:"Five",6:"Six",7:"Seven",8:"Eight",
            9:"Nine",10:"Ten",11:"Eleven",12:"Twelve"}.get(n, str(n))

M_TOTAL     = len(MUNCHKINS)
M_AVAILABLE = len([m for m in MUNCHKINS if m[0] not in SPOKEN_FOR])
# "Available now" is the first thing read on three pages and the one label that would be
# actively false the day the litter sells out. Conditional, so it cannot outlive the fact.
AVAIL_EYEBROW = "Available now" if M_AVAILABLE else "This litter"
# The same label for the home page, which shows every breed.
SITE_EYEBROW = "Available now" if any(m[0] not in SPOKEN_FOR for m in PUBLISHED) else "This litter"
DOBERMANS = [
    ("elowen",  "Elowen",  "Girl", "Black and rust", "Ready for any adventure, and working on crate and leash training."),
    ("malcolm", "Malcolm", "Boy",  "Black and rust", "Eager to please, and doing well learning to sit and stay."),
    ("griffin", "Griffin", "Boy",  "Black and rust", "An outgoing boy who makes friends with everyone."),
]
# ---------------------------------------------------------------------------
# Doberman line: OFF since 2026-08-23 (Alex, conflict of interest). Nothing is
# deleted. Set the breed's status to active in data/breeds.json (an owner-editor file, so in the
# database first) to restore the whole line: the breed page,
# the three puppy pages, the nav and footer links, the litter section on
# puppies.html, Mira and the sire on parents.html, the gallery filter, and the prose
# that names the breed. Photos and data stay in the repo either way.
SHOW_DOBERMANS = BREED["doberman-pinscher"]["status"] == "active"
D_LIST = list(DOBERMANS) if SHOW_DOBERMANS else []
def dob(html):
    """Emit this markup only while the Doberman line is on."""
    return html if SHOW_DOBERMANS else ""

D_PRICE = BREED["doberman-pinscher"]["price"]

# Active breeds that are neither the guide breed nor the hand-written Doberman line. Each gets
# its listing page, its waitlist choice and its links from data/breeds.json.
OTHER_BREEDS = [b for b in ACTIVE_BREEDS if b["slug"] not in (GUIDE_BREED, "doberman-pinscher")]

def listing(b):
    """The page a breed's puppies are listed on, without .html."""
    if b["slug"] == GUIDE_BREED and SHOW_DOBERMANS:
        return "munchkin-bernedoodles"
    return b["page"] or f"{b['slug']}-puppies"

def a_an(words):
    return ("an " if words[:1].lower() in "aeio" else "a ") + words

def _and(words):
    words = list(words)
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]

# ---- delivery partner. Hope and Joy already work with them (Alex, 2026-09-16).
# Verified from furryfreightdelivery.com. NOT furryfreight.com, which is an unrelated
# international pet relocation company in Los Angeles with a confusingly similar name.
# Email deliberately absent: two conflicting addresses circulate and neither is confirmed.
FF_NAME  = "Furry Freight"
FF_QUOTE_URL = "https://www.furryfreightdelivery.com/schedule-a-delivery"
FF_PHONE = "(260) 585-5209"
FF_TEL   = "tel:+12605855209"
FF_TOWN  = "Pierceton, Indiana"
# States on Furry Freight's delivery rate map (screenshot from Alex, 2026-09-24). Their map
# prices each state at a flat rate; the rates are theirs and deliberately NOT published here,
# because they would go stale the moment Furry Freight changed them. The quote link carries
# the current figure. Regions are for reading only. Update this list from their map.
FF_STATES = {
    "Midwest": ["Indiana", "Illinois", "Michigan", "Ohio", "Wisconsin"],
    "South": ["Kentucky", "West Virginia", "Virginia", "Tennessee", "North Carolina",
              "South Carolina", "Georgia", "Alabama", "Mississippi", "Florida"],
    "Mid-Atlantic and Northeast": ["Pennsylvania", "New York", "New Jersey", "Maryland",
              "Delaware", "Connecticut", "Rhode Island", "Massachusetts", "Vermont",
              "New Hampshire", "Maine"],
}
FF_STATE_COUNT = sum(len(v) for v in FF_STATES.values())
FF_EMAIL = "furryfreightpetdelivery@gmail.com"   # confirmed by Alex 2026-09-16;
# Puppy Connection lists furryfreightdelivery@gmail.com, which is a different address.
FF_LOGO  = "img/brand/furry-freight-logo.png"

# Verified Google Business Profile (category "Dog breeder", address hidden, 19 service
# areas). CID read from the Business Profile Manager 2026-09-23 and confirmed by loading
# this URL. Used in the homepage LocalBusiness sameAs.
GBP_CID = "4658031195710535829"
GBP_URL = f"https://www.google.com/maps?cid={GBP_CID}"   # the partner's own file, 420x331
# M_LITTER, the newest current litter of the guide breed, supplies the facts the guides quote
# while it is the only litter. Where more than one litter is shown they use tied(), below.
# A current litter is SHOWN once it has a published puppy, so a litter started in the editor
# before any puppy has a photo does not put "0 puppies" or an empty grid on the site.
SHOWN_LITTERS = [l for l in CURRENT_LITTERS
                 if any(PUP[m[0]]["litter"] == l["slug"] for m in PUBLISHED)]
M_SHOWN = [l for l in SHOWN_LITTERS if of_guide_breed(l)]
M_LITTER = (M_SHOWN or [l for l in CURRENT_LITTERS if of_guide_breed(l)]
            or [l for l in LITTERS if of_guide_breed(l)])[-1]

# The guides were written about one litter, from Troy and Bip Finch, which is
# their first, whose puppy went to a waitlist family. Each sentence about them
# says "our litter" while that litter is the only one on the site, and names the litter by its
# month once there is another or it has gone home, so it stays true either way.
T_LITTER = [l for l in LITTERS if (l["dam"], l["sire"]) == ("troy", "bip-finch")][0]
ONLY_TROYS = [l["slug"] for l in (SHOWN_LITTERS or [M_LITTER])] == [T_LITTER["slug"]]
def tied(only, several):
    return only if ONLY_TROYS else several
T_WHEN = f"{_fmt_date(T_LITTER['born']).split()[0]} {T_LITTER['born'][:4]}"   # "July 2026"
T_OUR = tied("our litter", f"our {T_WHEN} litter")

def litter_names(lt):
    return f"{ADULTS[lt['dam']]['name']} and {ADULTS[lt['sire']]['name']}"

# Prices belong to the litter and the owner sets them in the editor (2026-10-17). price is
# the card/list price, cash_price applies only when the whole amount is paid in cash, and
# deposit holds a puppy. A puppy page quotes its own litter; the hand-written pages quote
# the newest shown litter, M_LITTER.
def litter_money(lt):
    price, cash = lt["price"], lt["cash_price"]
    return {
        "price": price, "cash": cash, "deposit": lt["deposit"],
        # Sales tax applies to the cash price too, on top of it (Alex, 2026-09-24).
        "taxed": round(price * (1 + IN_TAX_RATE), 2),
        "cash_taxed": round(cash * (1 + IN_TAX_RATE), 2),
    }

# Online payment. False: the puppy pages use the three Stripe Payment Links, which charge
# fixed amounts. True: they go through /api/checkout on the site Worker, which charges each
# puppy's own litter prices and marks the puppy reserved or adopted when the payment clears
# (docs/checkout-build.md). Turn it on only after a full test-mode run has passed, and only
# turn the old Payment Links off after a live payment has gone through this way.
CHECKOUT_LIVE = True
PAYMENT_LINKS = {
    "deposit": "https://buy.stripe.com/4gM14meuRfQecvPfO2ew802",
    "full": "https://buy.stripe.com/8x2eVc86tfQegM5eJYew804",
    "balance": "https://buy.stripe.com/7sY3cudqNbzY67r59oew805",
}
def pay_href(slug, pay):
    return f"/api/checkout?puppy={slug}&amp;pay={pay}" if CHECKOUT_LIVE else PAYMENT_LINKS[pay]

# A puppy may carry its own price and cash_price (both or neither, set in the editor),
# which replace its litter's. The deposit is always the litter's.
def puppy_money(slug):
    p = PUP[slug]
    lt = dict(LITTER[p["litter"]])
    if "price" in p:
        lt["price"], lt["cash_price"] = p["price"], p["cash_price"]
    return litter_money(lt)

_M = litter_money(M_LITTER)
M_PRICE, M_PRICE_CASH, DEPOSIT = _M["price"], _M["cash"], _M["deposit"]
CASH_DISCOUNT = M_PRICE - M_PRICE_CASH
M_PRICE_CASH_TAXED = _M["cash_taxed"]
# What a full payment charges: the list price with tax.
M_PRICE_TAXED = _M["taxed"]

# What the pages say the price is (Alex, 2026-12-22). Hope can lower one puppy's price in the
# editor, and the pages used to go on quoting the litter's price beside it, the application
# and the agreement included. So every page that states a price reads the puppies still for
# sale: one figure when they agree, "$1,552 to $2,060" when they differ, and the litter's
# price once none is left. Use these strings in copy, never M_PRICE or M_PRICE_CASH.
#
# Two sets of the same strings: these are the guide breed's, for /puppies and the guides, and
# SITE holds every breed's, for the pages a family of any puppy reads (home, How It Works, the
# application, the agreement). The deposit is quoted the same way, because two litters can
# carry different ones and a family must never agree to one and be charged another.
SALE_MONEY = [puppy_money(m[0]) for m in MUNCHKINS if m[0] not in SPOKEN_FOR] or [_M]
def _span(values, cents=False):
    lo, hi = min(values), max(values)
    show = (lambda v: f"${v:,.2f}") if cents else (lambda v: f"${v:,}")
    return show(lo) if lo == hi else f"{show(lo)} to {show(hi)}"
import types
def quoted(sale):
    return types.SimpleNamespace(
        price=_span([m["price"] for m in sale]),
        cash=_span([m["cash"] for m in sale]),
        taxed=_span([m["taxed"] for m in sale], cents=True),
        cash_taxed=_span([m["cash_taxed"] for m in sale], cents=True),
        cash_off=_span([m["price"] - m["cash"] for m in sale]),
        deposit=_span([m["deposit"] for m in sale]),
        # Said only when they differ, so a range never leaves a family guessing which is theirs.
        which=(" Each puppy&rsquo;s price and deposit are on that puppy&rsquo;s own page."
               if len({m["deposit"] for m in sale}) > 1
               else " Each puppy&rsquo;s price is on that puppy&rsquo;s own page."
               if len({(m["price"], m["cash"]) for m in sale}) > 1 else ""))
_q = quoted(SALE_MONEY)
PRICE_TXT, CASH_TXT, PRICE_TAXED_TXT, CASH_TAXED_TXT = _q.price, _q.cash, _q.taxed, _q.cash_taxed
DEPOSIT_TXT, PRICE_WHICH = _q.deposit, _q.which
SITE = quoted([puppy_money(m[0]) for m in PUBLISHED if m[0] not in SPOKEN_FOR]
              or [litter_money(l) for l in SHOWN_LITTERS[-1:]] or [_M])
M_BORN, M_HOME = _fmt_date(M_LITTER["born"]), _fmt_date(M_LITTER["home"])

# Once a litter's go-home date has passed, a date in the past reads stale, so the
# "Can go home" rows say "Ready now" (Alex, 2026-11-23). Settled at build time, and the
# editor rebuilds the site on every publish, so the switch happens on the next publish.
import datetime
def home_ready(iso):
    return iso <= datetime.date.today().isoformat()
def home_value(iso):
    return "Ready now" if home_ready(iso) else _fmt_date(iso)
M_HOME_V = home_value(M_LITTER["home"])
D_BORN, D_HOME = "April 14, 2026", "Ready now"

CHIP_DRAFT  = '<span class="chip chip-draft">Draft, confirm before launch</span>'
CHIP_SAMPLE = '<span class="chip chip-sample">Sample copy, waiting on their words</span>'
CHIP_PHOTO  = '<span class="chip chip-draft">Photo coming</span>'
# 15 to 24, not 15 to 20. There is NO prior-litter data (Alex, 2026-08-28), so this
# is a projection from the parents: Troy 22 lbs, Bip Finch 19, parental mean ~20.5.
# The old ceiling sat below the dam's own weight. Multi-gen crosses vary more, not
# less. The ceiling is what carries the risk: a "munchkin" that matures at 24 lbs is
# the complaint, never one that matures small. Revisit once a litter has actually
# grown up, at which point observed weights beat this inference.
M_SIZE = M_LITTER["size"]

def litter_puppies(litter):
    return [m for m in PUBLISHED if PUP[m[0]]["litter"] == litter["slug"]]

def litter_intro(litter):
    """'Eight puppies from Troy, our ...' for one litter, with the dam's name linked."""
    dam = ADULTS[litter["dam"]]["name"]
    phrase = litter["parents_phrase"].replace(dam, f'<a href="parents.html">{dam}</a>', 1)
    n = len(litter_puppies(litter))
    return f"{n_word(n)} {'puppy' if n == 1 else 'puppies'} from {phrase}"
FALLBACK_INQUIRY = _fallback(FORM_INQUIRY,
    "The form is almost ready. For now, call or text Hope at "
    f'<a href="{PHONE_HREF}">{PHONE_DISPLAY}</a> and we will get right back to you.')
FALLBACK_APPLY = _fallback(FORM_APPLY,
    "The form is almost ready. For now, call or text Hope at "
    f'<a href="{PHONE_HREF}">{PHONE_DISPLAY}</a> and we will get right back to you.')
FALLBACK_WAITLIST = _fallback(FORM_WAITLIST,
    "The form is almost ready. For now, text Hope at "
    f'<a href="{SMS_HREF}">{PHONE_DISPLAY}</a> with the word WAITLIST and your name.')
# The basis for the estimate, shown beside it. Parent weights are the most reliable
# predictor there is, so this is more use to a buyer than the range on its own, and
# it stops the range reading as a specification.
# The parents and their weights come from the litter's dam and sire in data/adults.json
# (the Weight fact on each parent's card, edited in the owner editor), so a litter with
# other parents gets its own note. A parent with no Weight fact drops the figures rather
# than inventing them.
def _weight(slug):
    return dict(ADULTS[slug]["facts"]).get("Weight", "").strip() if slug in ADULTS else ""

def size_note(lt):
    dam, sire = ADULTS.get(lt["dam"]), ADULTS.get(lt["sire"])
    dw, sw = _weight(lt["dam"]), _weight(lt["sire"])
    basis = (f"the parents, {dam['name']} at {dw} and {sire['name']} at {sw}"
             if dam and sire and dw and sw else "the parents' weights")
    guide = breed_of(lt)["guides"].get("size")
    return (f"Expected adult size is our best estimate from {basis}. It is not a promise "
            "about an individual puppy."
            + (f" <a href=\"{guide}.html\">How we arrived at it</a>." if guide else ""))

SIZE_NOTE = size_note(M_LITTER)
# The expected size, for a sentence in a guide: "... full grown." or a full stop follows it.
_m_litters = M_SHOWN or [M_LITTER]
SIZES_BY_LITTER = _and([f"{l['size']} from {litter_names(l)}'s litter" for l in _m_litters if l["size"]]
                       or ["a small dog from every litter"])
SIZE_LINE = tied(f"Our current litter is expected at {M_SIZE}", f"We expect {SIZES_BY_LITTER}")
SIZE_FULL = tied(f"Our current litter is expected at {M_SIZE} full grown",
                 f"Full grown, we expect {SIZES_BY_LITTER}")
def size_fact(lt):
    """The size row on a puppy's page, or nothing until the litter has a size."""
    return ('        <li><span class="k">Expected adult size</span>'
            f'<span class="v">{lt["size"]}</span></li>') if lt["size"] else ""

# The price lines the puppies page lists, shared so the breed guide quotes them word for
# word rather than restating the prices in its own phrasing (2026-11-23 search review).
PRICE_FACTS = f"""<li><span class="k">Adoption fee</span><span class="v">{PRICE_TXT}</span></li>
        <li><span class="k">Deposit to reserve</span><span class="v">{DEPOSIT_TXT}</span></li>
        <li><span class="k">Cash adoption fee</span><span class="v">{CASH_TXT}</span></li>
        <li><span class="k">Sales tax</span><span class="v">{IN_TAX_PCT}, added to the total</span></li>"""

# Puppies still for sale, in data order. Derived, so the guide and the puppies page lose a
# card the moment a puppy is reserved in the editor.
M_OPEN = [m for m in MUNCHKINS if m[0] not in SPOKEN_FOR]
SITE_BREEDS = [b for b in ACTIVE_BREEDS if any(pup_breed(m[0]) is b for m in PUBLISHED)]
M_TAKEN = [m for m in MUNCHKINS if m[0] in SPOKEN_FOR]

def litter_photo(lt):
    """(stem, alt, own) for a litter. A litter started in the editor has no photo until one is
    added (2026-12-25), so until then its first published puppy stands in, and before it has
    one of those, the newest other litter that has a photo. `own` is False for a stand-in,
    which takes the usual 3:2 crop rather than the wide shape a whole-litter photo keeps."""
    breed = breed_of(lt)["name"]
    if lt.get("photo"):
        return lt["photo"], lt.get("photo_alt") or f"Our {breed} litter asleep side by side", True
    for slug, name, _sex, color, _note in litter_puppies(lt):
        return page_lead(slug), f"{name}, {a_an(color.lower())} {breed} puppy", False
    for other in reversed(LITTERS):
        if other.get("photo") and breed_of(other)["slug"] == breed_of(lt)["slug"]:
            return litter_photo(other)
    return None, "", False

LITTER_STEM, LITTER_ALT, _own = litter_photo(M_LITTER)
LITTER_WIDE = " keep-wide" if _own else ""

M_KIT, D_KIT = BREED[GUIDE_BREED]["kit"], BREED["doberman-pinscher"]["kit"]

# ---- the health guarantee, stated ONCE (2026-10-15).
# health-guarantee.html, the signing page (sign.html) and the PDF a family downloads all
# render from these blocks, so the copy a family signs can never drift from the copy the
# site shows. This is Hope's own guarantee (README, 2026-08-27). Wording is legal text:
# change it only on Hope's say-so, and never paraphrase it.
# Each block is (kind, runs), kind "p", "h" or "li", and each run is (bold, text).
GUARANTEE = [
    ("p", [(0, "We raise every puppy on a strict vaccination and deworming schedule, in a "
              "clean home, and we hand over a confident, well socialized puppy who has been "
              "loved since the day they were born.")]),
    ("h", [(0, "What is covered")]),
    ("li", [(1, "Viral disease, seven days."),
            (0, " Your puppy is guaranteed against viral disease for seven days after going home.")]),
    ("li", [(1, "Major genetic defects, one year."),
            (0, " For one year from the purchase date, your puppy is guaranteed against major "
                "genetic defects affecting the heart, lungs, liver, kidneys and the like.")]),
    ("h", [(0, "What you need to do")]),
    ("li", [(1, "A vet exam within 72 hours. This one is a condition."),
            (0, " Your puppy must be examined by a veterinarian within 72 hours of going home or "
                "the guarantee is not valid. If the vet finds something abnormal, and it is not "
                "something we told you about before the sale, contact us straight away and send "
                "us copies of the vet\u2019s report.")]),
    ("li", [(1, "Documentation before a claim."),
            (0, " If a vet concludes your puppy has a serious genetic illness, tell us and send "
                "the paperwork from the vet. We review it and then talk to you about the outcome.")]),
    ("li", [(1, "In the event of death within seven days"),
            (0, ", a necropsy is required, arranged and paid for by the owner, and the findings "
                "sent to us before any exchange or reimbursement.")]),
    ("h", [(0, "How a claim is settled")]),
    ("p", [(0, "Once we have the veterinarian\u2019s documentation and have reviewed it, you can "
               "bring the puppy back in exchange for another puppy of equal or lesser value, or "
               "we reimburse you in part or in whole at our discretion. "),
           (1, "Credit never exceeds the purchase price of your puppy.")]),
    ("h", [(0, "What is not covered")]),
    ("li", [(0, "Hypoglycemia, coccidia, giardia, colds and upper respiratory infections, and "
                "other minor illness.")]),
    ("li", [(1, "Veterinary bills are yours."),
            (0, " We care about these puppies long after they leave, but we cannot take on "
                "medical expenses, death, allergies, training difficulties or behavior problems "
                "once a puppy is in your home.")]),
    ("p", [(0, "Anything we already know about, including cosmetic issues or any surgery before "
               "go-home, is written on your copy and told to you before you commit. You sign to "
               "say you were made aware of it.")]),
]
# The buyer's statement above the signature on the signing page and on the PDF. New text
# written for remote signing on 2026-10-15, modeled on the purchase agreement's own
# acknowledgement. Hope confirms it with the rest before families sign.
GUARANTEE_AGREE = ("I have read this health guarantee and I agree to its terms, including the "
                   "veterinarian exam within 72 hours of going home.")

def _esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

def guarantee_html():
    out, in_list = [], False
    for kind, runs in GUARANTEE:
        inner = "".join(("<strong>%s</strong>" if b else "%s") % _esc(t) for b, t in runs)
        if kind == "li" and not in_list:
            out.append("  <ul>"); in_list = True
        if kind != "li" and in_list:
            out.append("  </ul>"); in_list = False
        out.append({"p": "  <p>%s</p>", "h": '  <h2 class="h3">%s</h2>',
                    "li": "    <li>%s</li>"}[kind] % inner)
    if in_list:
        out.append("  </ul>")
    return "\n".join(out)

def guarantee_plain():
    lines = []
    for kind, runs in GUARANTEE:
        t = "".join(t for _, t in runs)
        lines.append({"p": "%s", "h": "\n%s", "li": "- %s"}[kind] % t)
    return "\n".join(lines) + "\n\n" + GUARANTEE_AGREE

GUARANTEE_HTML = guarantee_html()

# Signed guarantees go to the inquiry form, so they land in the same inbox, under the
# subject "Signed health guarantee: <puppy>, <name>". A dedicated Formspree form can replace
# this later without touching anything else.
FORM_GUARANTEE = FORM_INQUIRY

CSS = """/* Bless Your Paws Puppies - v2
   Character: a pressed-flower garden album. Blush paper, forest ink, sage stems,
   seed-packet cards. Wide gallery-first layout: the puppies are the product, so
   photography gets the room. Deliberately NOT Kingdom Family Companions'
   cream/espresso ledger. */

@font-face{font-family:"Lora";font-style:normal;font-weight:400 700;
  font-display:swap;src:url("fonts/lora-variable.woff2") format("woff2")}
@font-face{font-family:"Lora";font-style:italic;font-weight:400 600;
  font-display:swap;src:url("fonts/lora-italic.woff2") format("woff2")}
@font-face{font-family:"Mulish";font-style:normal;font-weight:400 700;
  font-display:swap;src:url("fonts/mulish-variable.woff2") format("woff2")}

:root{
  /* Sticky header height, used by the anchor offset below. 82px row + 1px border. */
  --head-h:83px;
  --forest:#223d2c; --forest-soft:#34523f;
  /* --sage-deep darkened from #6d7a68 (Alex, 2026-09-24): it measured 4.34:1 on paper and
     4.11:1 on paper-raise, under 4.5 for the small text it carries. #657160 is the lightest
     shade of the same sage that clears it: 5.14 white, 4.92 paper, 4.66 paper-raise. */
  --sage:#7f8e79; --sage-deep:#657160; --sage-light:#a8b89e;
  --rose:#feb5bc; --pink-pale:#fbc4db;
  --paper:#fdf9f9; --paper-raise:#faf2f1; --rule:#e4d7d6;
  --draft:#8a5512; --draft-bg:#f8ecd9;
  --maxw:1560px;
  color-scheme: light only;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--forest);
  font-family:"Mulish",system-ui,sans-serif;font-size:17px;line-height:1.65}
/* light-mode lock: iOS Safari inverts unlocked pages into dark-on-dark */
@media (prefers-color-scheme: dark){
  :root{--paper:#fdf9f9;--forest:#223d2c}
  body{background:var(--paper);color:var(--forest)}
}
img{max-width:100%;height:auto;display:block}
/* img{display:block} above outranks the UA stylesheet's [hidden]{display:none},
   which silently un-hides carousel slides and stacks every photo. restore it. */
[hidden]{display:none !important}

/* Fraunces ships wonky f/g/y by default. WONK 0 turns the swashes off, which is
   the fix for the odd-looking f. SOFT rounds the terminals a little. */
/* Third display face. Fraunces draws a hooked descending f; Petrona has an
   unconventional J. Lora is a transitional serif with entirely normal f, g, j, y
   and J, which is what this client needs. Ligatures and swashes off as well. */
h1,h2,h3,.display,.packet-name,.price,.q-btn{font-family:"Lora",Georgia,serif;
  font-feature-settings:"liga" 0,"dlig" 0,"swsh" 0,"calt" 0}
h1,h2,h3{font-weight:600;line-height:1.14;margin:0 0 .5rem;text-wrap:balance;
  letter-spacing:-.01em}
h1{font-size:clamp(2rem,3.6vw,3.1rem)}
h2{font-size:clamp(1.55rem,2.3vw,2.2rem)}
h3,h2.h3{font-size:1.2rem}
p{margin:0 0 1rem}
a{color:var(--forest)}
.wrap{width:min(94%,var(--maxw));margin-inline:auto}
/* grid children default to min-width:auto, so a wide child can push a track past
   the viewport. this stops the sideways scroll. */
.pgrid>*,.grid-2>*,.grid-3>*,.foot-grid>*,.puppy-top>*{min-width:0}
.eyebrow{font-size:.74rem;letter-spacing:.17em;text-transform:uppercase;
  color:var(--sage-deep);margin:0 0 .5rem;font-weight:700}
.lede{font-size:clamp(1.05rem,1.25vw,1.22rem);color:var(--forest-soft)}
.fine{font-size:.88rem;color:var(--sage-deep)}
.center{text-align:center}
.prose{max-width:70ch}

.chip{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.05em;
  padding:.2rem .55rem;border-radius:3px;vertical-align:.12em;margin-left:.35rem}
.chip-draft{background:var(--draft-bg);color:var(--draft);border:1px dashed var(--draft)}
.chip-sample{background:var(--pink-pale);color:var(--forest);border:1px dashed var(--sage)}

/* ---------- header ---------- */
/* The header is sticky, so a fragment jump would otherwise scroll the target to y=0 and
   leave it underneath. Set on [id] rather than one section: it only affects fragment
   navigation and scrollIntoView, so it is inert elsewhere, and it covers every future
   anchor plus the form fields a browser scrolls to on a validation error. */
[id]{scroll-margin-top:calc(var(--head-h) + 1rem)}
.site-head{background:var(--paper);border-bottom:1px solid var(--rule);
  position:sticky;top:0;z-index:40}
.head-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;
  min-height:82px}
.brand{display:flex;align-items:center;text-decoration:none;flex:none}
/* the primary lockup is 1596x474, so ~3.4:1. At 76px it stood 6px shy of the 82px
   bar and read as though it were bursting out of it. 56px leaves 13px of air above
   and below, and the two smaller breakpoints hold that same 13px. */
.brand img{height:56px;width:auto;display:block}
.nav{display:flex;align-items:center;gap:.1rem;flex-wrap:wrap;justify-content:flex-end}
.nav a{text-decoration:none;padding:.5rem .6rem;border-radius:3px;font-size:.94rem;
  white-space:nowrap}
.nav a:hover{background:var(--paper-raise)}
.nav a.nav-cta{background:var(--forest);color:var(--paper);margin-left:.4rem;
  padding:.6rem 1rem}
.nav a.nav-cta:hover{background:var(--forest-soft)}
.nav-toggle{display:none;background:none;border:1.5px solid var(--forest);
  border-radius:3px;padding:.5rem .7rem;font:inherit;font-weight:700;
  color:var(--forest);cursor:pointer;min-height:44px}

/* ---------- hero: photo drifts behind the copy ----------
   The image is oversized and anchored right, then its left edge is dissolved with
   a mask so it fades into the paper underneath the headline instead of stopping at
   a hard edge. Copy sits above it, over plain paper, so contrast is never at risk. */
.hero{padding:0;position:relative;overflow:hidden;isolation:isolate}
/* the source is 3:2. at 1026x634 the frame was wider than that, so cover was
   trimming the puppy top and bottom. a taller frame lands nearer 3:2 and keeps him
   whole. */
.hero-drift{position:relative;display:grid;align-items:center;
  min-height:clamp(24rem,34vw,32rem)}
/* every direct child shares the one cell. the grid child here is the .wrap, NOT
   .hero-copy, so targeting .hero-copy left the .wrap auto-placed into row 2 and
   stacked the copy underneath the photo. */
.hero-drift>*{grid-area:1/1}
/* width stays proportional so the photo always reaches back behind the copy. a
   fixed rem cap broke the drift at wide viewports: the photo pinned right while the
   copy stayed in the centred wrap, and the two separated. 160vh at 3:2 keeps the
   height near a viewport so it cannot run away vertically either. */
/* 16:9 rather than the source 3:2, which buys a hero roughly a sixth shorter at the
   same width with the fade intact. The height it loses is blanket and background, not
   the puppy.
   object-position is pinned to 0% deliberately, and it is the only value that should
   be used here. havilah-01 is 1731x1154 and the top of his head is 5.4% down the
   frame, so the source itself carries very little headroom. Cover shows 84.4% of the
   source height, so every percent of object-position eats 0.19% of that headroom:
   at 22% the crown sat 2.3% below the top edge and read as though he were about to
   hit his head, and by 34% it was clipped outright. At 0% the crown sits 6.4% down,
   which is the most this photograph can give. More air than that needs a different
   photograph, not a different crop. */
.hero-photo{justify-self:end;align-self:center;
  width:min(74%,178vh);aspect-ratio:16/9;z-index:0;pointer-events:none}
.hero-photo img{width:100%;height:100%;object-fit:cover;object-position:50% 0%;
  -webkit-mask-image:linear-gradient(to right,transparent 0%,rgba(0,0,0,.25) 14%,
    #000 42%,#000 100%);
  mask-image:linear-gradient(to right,transparent 0%,rgba(0,0,0,.25) 14%,
    #000 42%,#000 100%)}
/* a narrower measure: the headline was setting two very long lines */
.hero-drift>.wrap{z-index:1;align-self:center}
.hero-copy{position:relative;width:min(33rem,46%);
  padding:clamp(2.25rem,4vw,3.5rem) 0}
.hero-copy .lede{max-width:30rem}
.hero-copy h1{text-shadow:0 1px 0 var(--paper)}
/* older engines without mask-image get a plain right-hand photo rather than a
   full-bleed image with copy on top of it */
@supports not ((mask-image:linear-gradient(#000,#000)) or (-webkit-mask-image:linear-gradient(#000,#000))){
  .hero-photo{width:54%}
}

.hero-split{display:grid;grid-template-columns:.68fr 1.32fr;gap:clamp(2rem,4vw,4rem);
  align-items:center}
/* desktop_only_img wraps its <img> in a <picture> so a phone never downloads a photo it
   hides. The PICTURE therefore has to BE the layout box and carry the layout classes,
   because every placement rule here is a child combinator: .hic>.hic-photo, .grid-2>*,
   .pgrid>*. display:contents was tried first and is wrong for exactly that reason. It
   makes the <img> the grid ITEM while those selectors still see it as a grandchild, so
   .hic>.hic-photo matched nothing, the photo was auto-placed into the heading's row, and
   that row grew to the height of the picture: the heading pinned to the top and the copy
   pushed 650px below it. The layout looked broken in a way that measuring widths did not
   catch, because the widths were all correct.
   overflow:hidden so .framed's border-radius clips the photo, and the <img> simply fills
   whatever box the classes on the picture produce. */
picture{display:block;overflow:hidden}
picture>img{display:block;width:100%;height:100%;object-fit:cover}
.video-tap .play,.vthumb .play{position:absolute;left:50%;top:50%;width:72px;height:72px;
  margin:-36px 0 0 -36px;border-radius:50%;background:rgba(34,61,44,.82);box-shadow:0 2px 12px rgba(0,0,0,.3)}
.video-tap .play::after,.vthumb .play::after{content:"";position:absolute;left:29px;top:22px;
  border-style:solid;border-width:14px 0 14px 22px;border-color:transparent transparent transparent #fff}
.vthumb{position:relative}
.vthumb .play{transform:scale(.4)}
.video-tap:hover .play,.video-tap:focus-visible .play{background:var(--forest)}
.video-tap:focus-visible{outline:3px solid var(--paper);outline-offset:-6px}
.framed{width:100%;max-width:100%;border-radius:6px;border:1.5px solid var(--forest);
  box-shadow:0 2px 0 var(--sage-light)}
.hero-split .framed{aspect-ratio:3/2;object-fit:cover}
/* section imagery: give photos real presence, they are the product */
.grid-2 .framed{aspect-ratio:3/2;object-fit:cover}
/* A photo whose subject runs the full width of the frame cannot be cropped to 3/2. This
   keeps the litter photo's own 2.16:1 so no puppy is cropped out of the litter. Declared
   after the .grid-2 rule above because both are (0,2,0) and the later one wins. */
.grid-2 .framed.keep-wide{aspect-ratio:__KEEP_WIDE_AR__}
/* a portrait original keeps a portrait frame. cropping a 3:4 photo of people to
   3:2 cuts off either their heads or their torsos. */
/* a 16:9 original keeps a 16:9 frame, so none of the subject is cropped away */
.framed.wide16{aspect-ratio:1672/941;object-fit:cover}
/* .78/1.22 puts a feature photo near 780px in a 1339 wrap. .62/1.38 gave 894px,
   which overwhelmed the paragraph beside it. */
/* 1.30fr rather than 1.22fr: the photographs sit in this column and were asked to be
   larger. Both variants move together so the About photo and the one below it stay the
   same size as each other. */
/* minmax, not a plain fraction, and not a second breakpoint either.
   The .70fr was measured at 1440, where it gives the text 454px. It was never checked just
   above the mobile breakpoint: at 901px it gave the text 282px, about 4.7 words a line,
   while the photo took 524px. One pixel narrower the mobile rule hands that same text the
   full 846px, so there was a 3x cliff across a 1px change of viewport.
   Stepping the ratio at a new breakpoint only moves the cliff somewhere else. A floor on
   the text column removes it: below roughly 1200px the floor wins and the photo yields,
   above it the fraction wins and the 1440 design is untouched. Fluid, no step. */
.grid-2.narrow-left{grid-template-columns:minmax(26rem,.70fr) 1.30fr}
/* a softer lean than narrow-left/right, for a photo that should lead without dominating */
/* Same floor, same reason. `hic-flip` is what makes this bite: the modifier names the
   PHOTO side, so lean-left + flip puts the body copy in the .85fr column, which was 342px
   at 901px with the photo on 463px. Any modifier added later needs the floor on whichever
   column can end up holding text, which with flip in play is both of them. */
.grid-2.lean-left{grid-template-columns:1.15fr minmax(26rem,.85fr)}
.grid-2.lean-right{grid-template-columns:minmax(26rem,.85fr) 1.15fr}
/* narrow-RIGHT means the right column is the narrow one, so the photo-left rows
   get the wide half. It had been left identical to narrow-left, which is why the
   inverted rows put their photo in the small column. */
.grid-2.narrow-right{grid-template-columns:1.30fr minmax(26rem,.70fr)}
.btn{display:inline-flex;align-items:center;text-decoration:none;border-radius:3px;
  font-weight:700;padding:.75rem 1.35rem;border:1.5px solid var(--forest);
  font-size:1rem;min-height:48px}
.btn-primary{background:var(--forest);color:var(--paper)}
.btn-primary:hover{background:var(--forest-soft)}
/* forest on rose measures 7.08:1. White on rose is 1.67:1 and is forbidden here, so a
   pink button keeps a forest label. */
.btn-pink{background:var(--rose);color:var(--forest);border-color:var(--rose)}
.btn-pink:hover{background:var(--pink-pale);border-color:var(--pink-pale)}
.btn-ghost{background:transparent;color:var(--forest)}
.btn-ghost:hover{background:var(--paper-raise)}
.btn-row{display:flex;gap:.8rem;flex-wrap:wrap;margin-top:1.4rem}
.btn-row>.btn{text-align:center}
/* a page title living inside the left column of a feature row, so the headline sits
   beside the photo rather than stacked above the whole row */
.col-title{margin-bottom:1.25rem}
.col-title h1,.col-title h2{margin-bottom:.35rem}
/* A heading inside a floored column must not be sized by the viewport.
   The page-level h1 is clamp(2rem,3.6vw,3.1rem), which is right for a full-width hero and
   wrong here: now that the text column has a 26rem floor, 3.6vw kept growing the type while
   the column stayed 416px, so the same heading took 2 lines at 1120, 3 at 1280, 3 at 1440
   and 2 again at 1600. Non-monotonic, which is the tell that type and container are keyed
   to different things. A gentler curve keeps it to two lines across the whole band.
   balance evens those two lines out rather than leaving one orphaned word. */
.col-title h1{font-size:clamp(1.85rem,2.6vw,2.5rem)}
/* A single word or two alone on the last line. `pretty` exists for exactly this: it
   pulls the stub back by re-breaking the lines above it. `balance` evens out short
   headings. Browsers without support ignore both and break as they do now.
   Applies at EVERY width: this lived in the mobile block until 2026-08-28, so the desktop
   layout, where columns are widest and a stub reads worst, never received it. */
p,li,figcaption,blockquote,.v,.k{text-wrap:pretty}
/* Short structured blocks, two to six lines, where `pretty` still leaves a three or four
   word tail. `balance` evens the lines instead of filling the first and stranding the
   rest. Not for long prose: browsers cap balance by line count and it is the wrong shape
   for a full paragraph. */
.fine,.terms,.lede,.contact-line,.ans p,.health-copy p,li{text-wrap:balance}
h1,h2,h3,.eyebrow,.dog-kicker{text-wrap:balance}
.col-title h1,.col-title h2{text-wrap:balance}
/* The label is 31 characters and will not fit one line in a 416px column at the base
   button size. It was already nowrap on mobile; there is no reason that stops at 901px. */
.breed-link{white-space:nowrap;font-size:.92rem;padding-left:1rem;padding-right:1rem}
.col-title .eyebrow{margin-bottom:.4rem}

/* heading on the left, action on the right, on one baseline. for sections where a
   closing button under the grid read as parked rather than placed. */
.section-head{display:flex;align-items:flex-end;justify-content:space-between;
  gap:1.5rem;flex-wrap:wrap;margin-bottom:1.75rem}
.section-head>div{min-width:0}
.section-head h2{margin-bottom:.25rem}
.section-head .btn{flex:none}

/* a section-closing action, tied to the block above it by a rule rather than
   floating loose underneath */
.section-cta{display:flex;justify-content:center;align-items:center;gap:1rem;
  margin-top:clamp(1.75rem,3vw,2.75rem);padding-top:clamp(1.5rem,2.5vw,2rem);
  border-top:1px solid var(--rule);flex-wrap:wrap}
.section-cta p{margin:0;color:var(--forest-soft);font-size:.95rem}
.band-forest .section-cta{border-top-color:rgba(253,249,249,.28)}
.band-pink .section-cta,.band-raise .section-cta{border-top-color:var(--sage-light)}

.sprig{display:block;margin:0 auto;color:var(--sage)}

section{padding:clamp(2.5rem,4vw,4rem) 0}
.band-forest{background:var(--forest);color:var(--paper)}
.band-forest h2,.band-forest h3{color:var(--paper)}
.band-forest .eyebrow{color:var(--rose)}
.band-forest p,.band-forest li{color:#e9ded9}
.band-forest a{color:var(--pink-pale)}
/* Anything other than plain text on this band needs its own treatment. A btn-primary is
   forest on forest, 1.00:1, which passes every geometric check while being invisible. */
.band-forest .btn-primary{background:var(--paper);color:var(--forest)}
.band-forest .btn-primary:hover{background:var(--pink-pale);color:var(--forest)}
.band-forest .section-cta p{color:#e9ded9}
.band-forest .checklist li::before{border-color:var(--sage-light)}
/* .tri>div paints itself background:var(--card,#fff). On a dark band that fill punches a
   bright block through the middle of the thing the band exists to create, so it goes, and
   the band's own light treatment takes back over. The border goes with it: --rule is a
   pale pink-grey at 8.55:1 on forest and would leave a stark outline around nothing.
   border-color:transparent, not border:0, so the box metrics do not shift. */
.band-forest .tri>div{background:none;border-color:transparent}
.band-pink{background:var(--pink-pale)}
/* No shade of sage reaches 4.5:1 on pale pink without turning gray; forest is 7.91. */
.band-pink .eyebrow{color:var(--forest)}
/* sage-deep is 3.43:1 on the pale pink, under the 4.5 floor; forest is 7.91 (2026-12-22) */
.band-pink .fine,.band-pink .facts .k{color:var(--forest)}
/* a coloured band whose height is set by a tall photo reads as a big slab. this
   trims the vertical padding so the colour hugs the content. */
section.band-tight{padding-top:clamp(1.5rem,2.5vw,2.25rem);
  padding-bottom:clamp(1.5rem,2.5vw,2.25rem)}
.band-tight .grid-2{align-items:center}
.band-raise{background:var(--paper-raise)}
/* Delivery partner card. The logo column is capped rather than fluid so a wordmark does
   not balloon on a wide screen, and the whole thing stacks and centres under 700px. */
.partner{display:grid;grid-template-columns:minmax(0,210px) minmax(0,1fr);gap:1.7rem;
  align-items:center;max-width:58rem;margin:0 auto;padding:1.5rem 1.6rem;
  background:var(--paper);border:1.5px solid var(--rule);border-radius:6px}
.partner>*{min-width:0}
.partner-logo{display:block;width:100%;height:auto;border-radius:4px}
.partner-copy>:last-child{margin-bottom:0}
.partner .btn-row{margin-top:1.1rem}
.partner .btn-row+.fine{margin-top:.85rem}
@media (max-width:700px){
  .partner{grid-template-columns:minmax(0,1fr);text-align:center;padding:1.3rem}
  .partner-logo{max-width:210px;margin:0 auto}
  .partner .btn-row{justify-content:center}
}

/* ---------- cards ---------- */
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));
  gap:clamp(1.25rem,2vw,2rem)}
/* an exact column count so a small litter spans the full width instead of
   clustering at the left with dead space beside it. these MUST be unwound on
   narrow screens: pinned at 4 columns on a phone they force a horizontal scroll. */
@media (min-width:1100px){
  .pgrid.cols-3{grid-template-columns:repeat(3,1fr)}
  .pgrid.cols-4,.pgrid.cols-7{grid-template-columns:repeat(4,1fr)}
}
@media (min-width:700px) and (max-width:1099px){
  .pgrid.cols-3,.pgrid.cols-4,.pgrid.cols-7{grid-template-columns:repeat(2,1fr)}
}
@media (max-width:699px){
  .pgrid,.pgrid.cols-3,.pgrid.cols-4,.pgrid.cols-7{grid-template-columns:1fr}
}
.grid-2>*{min-width:0}
/* ---- heading, photo, copy -------------------------------------------------
   A section stacked on a phone should read heading, then the photo, then the copy.
   Left to auto-placement it reads either heading-copy-photo or photo-heading-copy
   depending on which column comes first in the source, and both are wrong: the first
   buries the photo under a wall of text, the second opens with a photo of nothing in
   particular before you know what you are looking at.

   So the source order IS heading, photo, copy, and mobile needs no rules at all. The
   two-column desktop arrangement is scoped with min-width rather than set
   unconditionally and undone below 900px. That is deliberate and it is the third time
   this bit: an undo rule like `.hic>*` loses on specificity to `.hic>.hic-head`, and a
   surviving `grid-column:2` then creates an implicit second track that eats the whole
   row. Scope desktop-only placement to desktop and there is nothing to override.

   Add `hic-flip` when the photo belongs in the first column instead of the second. */
/* `.grid-2` sets align-items:center and is declared after this block, so a bare
   `.hic` at (0,1,0) loses and every item was vertically centred in its row, which is
   what pushed a heading away from its own paragraph. Compound selector to win. */
.grid-2.hic{align-items:start}
/* the copy blocks sit at the top of their own content-sized rows; the photo centres
   itself across the full span, which is what matters when the TEXT is the taller side
   and the spacer rows have collapsed to zero */
.hic>.hic-head,.hic>.hic-copy{align-self:start}
/* the heading and the copy are separate rows here, so the grid's row-gap lands between
   them and stacks with the heading's bottom margin and the paragraph's top margin. Zero
   the row-gap and let the margins alone set the distance. */
.grid-2.hic{row-gap:0}
.hic>.hic-head{margin-bottom:.9rem}
.hic>.hic-head.col-title{margin-bottom:.9rem}
.hic>.hic-copy>:first-child{margin-top:0}
.hic>.hic-photo{align-self:center}
@media (min-width:901px){
  /* Four rows: a flexible spacer, the heading, the copy, another flexible spacer. The
     two 1fr rows split the leftover height of the spanning photo evenly, which centres
     the heading and copy as a GROUP while leaving them adjacent to each other.
     `auto 1fr` was wrong in the other direction: it put all the slack in the copy's row
     and pinned the text to the top of the picture. Plain `auto auto` is wrong too, since
     the slack then lands between the heading and its own paragraph. */
  .hic{grid-template-rows:1fr auto auto 1fr}
  .hic>.hic-head{grid-column:1;grid-row:2}
  .hic>.hic-copy{grid-column:1;grid-row:3}
  .hic>.hic-photo{grid-column:2;grid-row:1 / -1}
  .hic-flip>.hic-head{grid-column:2;grid-row:2}
  .hic-flip>.hic-copy{grid-column:2;grid-row:3}
  .hic-flip>.hic-photo{grid-column:1;grid-row:1 / -1}
}
.grid-2{display:grid;grid-template-columns:1fr 1fr;gap:clamp(1.5rem,3vw,3rem);
  align-items:center}
.grid-3{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));
  gap:clamp(1.25rem,2vw,2rem)}
/* The breed-guide hub. Five cards under auto-fit landed four and one at 1440 and five
   across at 1920. Three to a row with the last row centered, two on a tablet, one on a
   phone. */
.hub-cards{display:flex;flex-wrap:wrap;justify-content:center;gap:clamp(1.25rem,2vw,2rem)}
.hub-cards>*{flex:0 1 calc((100% - 2 * clamp(1.25rem,2vw,2rem)) / 3);min-width:0}
@media (max-width:900px){.hub-cards>*{flex-basis:calc((100% - clamp(1.25rem,2vw,2rem)) / 2)}}
@media (max-width:600px){.hub-cards>*{flex-basis:100%}}
.packet{position:relative;background:#fff;border:1.5px solid var(--forest);
  border-radius:4px;padding:11px;display:flex;flex-direction:column;height:100%}
.packet::before{content:"";position:absolute;inset:5px;border:1px dashed var(--sage);
  border-radius:2px;pointer-events:none}
.packet img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:2px}
/* parent originals run from 0.75 to 1.42 aspect. a square frame crops both
   orientations gently, where a 4/5 frame gutted the landscape ones. */
.packet.parent img{aspect-ratio:1/1;object-position:50% 30%}
/* The facts block under a parent photo is reference, not a tap target: denser rows and
   less padding, so the card is a summary rather than a half-empty panel. .facts li gets
   min-height:44px under 900px for touch, which is right for the interactive lists and
   wrong here, so it is released for these rows only. */
.packet.parent .packet-body{padding:.85rem .8rem .8rem;gap:.1rem}
.packet.parent .facts{margin-top:.5rem!important;border-top:1px solid var(--rule)}
.packet.parent .facts li{padding:.34rem 0;min-height:0;font-size:.9rem}
.packet.parent .facts li:last-child{border-bottom:0;padding-bottom:0}
.parent-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));
  gap:clamp(1.25rem,2vw,2rem);align-items:stretch}
.parent-grid.row-4{grid-template-columns:repeat(4,1fr)}
.parent-grid .packet-body{gap:.2rem;flex:1;display:flex;flex-direction:column;
  padding:.9rem .7rem .55rem}
/* the facts table fills, the note sits on the floor of the card, so a card with
   three rows and a card with five still line their notes up */
.parent-grid .facts{margin:.5rem 0 0}
.parent-grid .facts li{padding:.3rem 0;font-size:.9rem}
.parent-grid .facts li:last-child{border-bottom:none}
.parent-grid .packet-name{margin-bottom:.1rem}
.parent-grid .packet-meta{margin-bottom:.15rem}
.parent-grid .dogmeta{margin-bottom:.2rem}
.parent-grid .pnote{margin-top:auto;padding-top:.6rem;font-size:.83rem;
  line-height:1.45;color:var(--sage-deep);border-top:1px solid var(--rule)}
.parent-grid .pnote:empty{display:none}
.dogmeta{font-size:.86rem;letter-spacing:.09em;text-transform:uppercase;
  color:var(--sage-deep);font-weight:700;margin:0 0 .35rem}
.packet-body{padding:1rem .6rem .5rem;display:flex;flex-direction:column;gap:.2rem;
  flex:1}
.packet-name{font-size:1.35rem;font-weight:700;margin:0}
.packet-meta{font-size:.9rem;color:var(--sage-deep);margin:0}
.packet-row{display:flex;justify-content:space-between;align-items:baseline;
  gap:.5rem;margin-top:auto;padding-top:.6rem}
.price{font-size:1.2rem;font-weight:700}
.status{font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;
  color:var(--forest);background:var(--sage-light);padding:.2rem .55rem;border-radius:3px}
/* forest on rose is 7.08:1. An adopted card has no price, so the badge sits alone and
   carries the row on its own. */
.status-adopted{background:var(--rose)}
/* Reserved: outlined, forest on white (11.85:1). Available already uses the sage fill and
   Adopted the rose, so the outline is what keeps three states apart at a glance. */
.status-reserved{background:#fff;box-shadow:inset 0 0 0 1.5px var(--forest)}
/* A badge with no price beside it still sits on the right, where Available sits (Alex,
   2026-09-24), so the status reads in the same place on every card. */
.packet-row:has(> .status:only-child){justify-content:flex-end}
.packet-link.is-adopted .packet,.packet-link.is-reserved .packet{border-style:solid}
.packet-link.is-adopted img,.packet-link.is-reserved img{filter:saturate(.92)}
a.packet-link{text-decoration:none}
a.packet-link:hover .packet{border-color:var(--sage-deep)}

/* flex column so the body fills the card and the two cards close on the same line even
   if one caption wraps at a width the other does not */
.door{display:flex;flex-direction:column;text-decoration:none;
  border:1.5px solid var(--forest);border-radius:6px;overflow:hidden;background:#fff}
.door-body{flex:1}
.door img{width:100%;aspect-ratio:3/2;object-fit:cover}
/* The dead band under the last line was the paragraph's own bottom margin sitting on
   top of the padding, not the padding alone. Padding on the parent stops the margin
   collapsing out, so it has to be removed explicitly. */
.door-body{padding:1.15rem 1.4rem 1.25rem}
.door-body>:last-child{margin-bottom:0}
.door:hover{border-color:var(--sage-deep)}

/* ---------- facts ---------- */
.facts{list-style:none;margin:0 0 1.25rem;padding:0;border-top:1px solid var(--rule)}
.facts li{display:flex;justify-content:space-between;gap:1rem;padding:.6rem 0;
  border-bottom:1px solid var(--rule);font-size:.97rem}
/* The price lines with the breed guide's available puppies. They are the last item in the
   card grid, so they take the empty tracks to the right of the cards (Alex, 2026-12-25)
   and drop to a row of their own only when the last row of cards is full. `beside` is the
   four-column row and `beside-2` the two-column one, set from the number of open puppies. */
.guide-price{grid-column:1/-1;max-width:34rem;width:100%}
.guide-price .facts{margin:0 0 .75rem}
@media (min-width:1100px){.guide-price.beside{grid-column:auto}
  .guide-price.beside.wide{grid-column:span 2;max-width:none}}
@media (min-width:700px) and (max-width:1099px){.guide-price.beside-2{grid-column:auto}}
a[href^="mailto:"]{overflow-wrap:anywhere}
.foot-grid>*,.foot-top>*{min-width:0}

/* flex and grid children default to min-width:auto, so an unbreakable value with no
   break opportunity in it sets the min-content width of whatever column it sits in.
   The email address did exactly that and pushed the contact page 48px wider than a
   320px screen, dragging the photo beside it out with the column. */
.facts li{min-width:0}
.facts .k{color:var(--sage-deep)}
.facts .v{text-align:right;font-weight:700;min-width:0;overflow-wrap:anywhere}
/* In a .hic the copy column is competing with a photo's height, and these rows are
   reference data rather than tap targets. 6px a side instead of 9.6 gives 39px rows and
   returns 50px to the column. */
.hic-copy .facts li{padding:.375rem 0}
/* A lone button in a .hic copy column spans it, so it lines up with the facts list and
   the lede above rather than floating at its label width. .btn sets no justify-content,
   so the label needs centring once the box is wider than the text. */
.hic-copy .btn-row>.btn{width:100%;justify-content:center}
.checklist{list-style:none;margin:0;padding:0}
.checklist li{padding:.4rem 0 .4rem 1.7rem;position:relative;font-size:.97rem}
.checklist li::before{content:"";position:absolute;left:0;top:.8em;width:11px;
  height:6px;border-left:2px solid var(--sage);border-bottom:2px solid var(--sage);
  transform:rotate(-45deg)}

/* ---------- puppy page carousel ---------- */
.puppy-top{display:grid;grid-template-columns:1.45fr 1fr;
  gap:clamp(1.5rem,3vw,3rem);align-items:stretch}
.puppy-info{display:flex;flex-direction:column}
/* A third child of the .puppy-top grid auto-places into row 2, column 1, which is under
   the carousel. That is exactly the narrow-desktop layout wanted, so no placement rule is
   needed for it. The measure is capped because the left column runs to ~750px on a wide
   screen. */
.puppy-about{max-width:62ch}
@media (min-width:901px){
  /* `auto 1fr`, not `auto auto`: a row-spanning item spreads its extra height across the
     auto rows it spans, which re-inflates row 1 and reopens the gap this is fixing. All
     the slack goes to row 2 instead, so row 1 is exactly its own content's height. */
  .puppy-top{grid-template-rows:auto 1fr;align-items:start}
  .carousel{grid-column:1;grid-row:1}
  .puppy-about{grid-column:1;grid-row:2}
  .puppy-info{grid-column:2;grid-row:1 / span 2}
}
@media (min-width:1200px){
  /* Wide: the original arrangement, About tucked under the buy panel on the right, with
     the carousel spanning instead. The left column here is ~750px, which would give About
     lines of roughly 95 characters. */
  .carousel{grid-row:1 / span 2}
  .puppy-info{grid-column:2;grid-row:1}
  .puppy-about{grid-column:2;grid-row:2;max-width:none}
}
/* One row, scrolling sideways, rather than wrapping to a second and third row. The active
   thumb is scrolled into view by main.js whenever the photo changes, so prev/next drives
   the strip. */
.carousel .cthumbs{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;
  scrollbar-width:thin;padding-bottom:.3rem}
.carousel .cthumbs>button{flex:0 0 auto}
.carousel .cthumbs::-webkit-scrollbar{height:8px}
.carousel .cthumbs::-webkit-scrollbar-thumb{background:var(--rule);border-radius:4px}
.carousel .cthumbs::-webkit-scrollbar-thumb:hover{background:var(--sage-deep)}
.name-row{display:flex;align-items:baseline;justify-content:space-between;
  gap:1rem;flex-wrap:wrap}
.name-row h1{margin:0}
.name-row .price{font-size:clamp(1.6rem,2.4vw,2.1rem);white-space:nowrap}
.puppy-info .facts{margin-bottom:1rem}
.puppy-info .facts li{padding:.42rem 0;font-size:.94rem}
.puppy-info .reserve{margin:1rem 0}
.puppy-about .share-row{padding-top:1.25rem}
/* Keyboard users otherwise tab the whole eight-link nav on every page before reaching
   the content. Moves vertically rather than off-screen left, which cannot widen the
   document at narrow widths. */
.skip{position:absolute;top:-4rem;left:.75rem;z-index:100;background:var(--forest);
  color:var(--paper);padding:.65rem 1rem;border-radius:0 0 4px 4px;font-weight:700;
  text-decoration:none;transition:top .12s ease}
.skip:focus{top:0}
@media (prefers-reduced-motion:reduce){.skip{transition:none}}
.carousel{position:relative}
.frame{position:relative;border:1.5px solid var(--forest);border-radius:6px;
  overflow:hidden;background:#fff}
.frame{aspect-ratio:3/2}   /* 3:2 matches the photo files, so the carousel crops nothing */
/* stacked slides, crossfaded: photos, the video's poster link, and the video once tapped.
   The frame holds the 3:2 box, so no slide has to stay in flow to give it a height. A 16:9
   video is cropped to fill it, the same as its poster. */
.frame>img,.frame>.video-tap,.frame>video{position:absolute;inset:0;width:100%;height:100%;
  object-fit:cover;display:block;opacity:0;transition:opacity .7s ease-in-out}
.frame>.video-tap img{width:100%;height:100%;object-fit:cover;display:block}
.frame>.is-on{opacity:1;z-index:1}
.frame>video{background:#000}
.on-video .count{display:none}   /* it sat on the video's own controls */
.video-playing .cnav{display:none}   /* back when the video is paused or ends */
@media (prefers-reduced-motion: reduce){
  .frame>img,.frame>.video-tap,.frame>video{transition:none}
}
.carousel{display:flex;flex-direction:column}
.cnav{position:absolute;top:50%;transform:translateY(-50%);width:48px;height:48px;
  border-radius:50%;border:1.5px solid var(--forest);background:rgba(253,249,249,.92);
  cursor:pointer;font-size:1.3rem;line-height:1;color:var(--forest);z-index:2}
.cprev{left:12px} .cnext{right:12px}
.cnav:hover{background:var(--forest);color:var(--paper)}
.count{position:absolute;bottom:12px;right:12px;background:rgba(34,61,44,.85);
  color:var(--paper);font-size:.8rem;padding:.25rem .6rem;border-radius:3px;z-index:2}
.cthumbs{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.7rem}
.cthumbs button{padding:0;border:1.5px solid var(--rule);border-radius:3px;
  background:none;cursor:pointer;width:84px;height:84px;overflow:hidden}
.cthumbs button[aria-current="true"]{border-color:var(--forest);border-width:2.5px}
.cthumbs img{width:100%;height:100%;object-fit:cover}

/* ---------- gallery ---------- */
.gal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));
  gap:1.25rem}
.gal-grid a{display:block;border:1.5px solid var(--rule);border-radius:4px;
  overflow:hidden}
.gal-grid a:hover{border-color:var(--forest)}
.gal-grid img{aspect-ratio:1/1;object-fit:cover}
/* Placeholder tint under the lazy-loaded photos. 237 of the 277 images on this site are
   loading="lazy" on purpose, and CSS aspect-ratio already reserves their space, so there
   is no layout shift: measured CLS 0. What a visitor sees instead is a correctly sized
   WHITE box that fills in a moment later, which reads as something failing rather than
   something arriving. A tint makes the unloaded state look deliberate. Purely perceptual;
   it changes no bytes and no timing. Scoped to photo boxes, never to a transparent PNG
   like the logo, where a ground would show through. */
.gal-grid img,.packet img{background:var(--paper-raise)}
.filter-row{display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:.25rem;
  align-items:stretch}
/* the select is styled to match the buttons beside it exactly, so the row reads as
   one control group rather than a dropdown bolted on */
.filter-select{position:relative;display:inline-flex}
.filter-select select{font:inherit;font-size:.94rem;padding:.5rem 2.4rem .5rem 1.1rem;
  border:1.5px solid var(--forest);background:none;border-radius:3px;
  color:var(--forest);min-height:44px;cursor:pointer;appearance:none;
  -webkit-appearance:none}
.filter-select::after{content:"";position:absolute;right:1rem;top:50%;
  width:8px;height:8px;margin-top:-6px;pointer-events:none;
  border-right:2px solid var(--forest);border-bottom:2px solid var(--forest);
  transform:rotate(45deg)}
.filter-select select:focus-visible{outline:3px solid var(--sage);outline-offset:2px}
.filter-select.on select{background:var(--forest);color:var(--paper)}
.filter-select.on::after{border-color:var(--paper)}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;
  clip-path:inset(50%);white-space:nowrap}
.filter-row button{font:inherit;font-size:.94rem;padding:.5rem 1.1rem;cursor:pointer;
  border:1.5px solid var(--forest);background:none;border-radius:3px;
  color:var(--forest);min-height:44px}
.filter-row button.cur{background:var(--forest);color:var(--paper)}

/* ---------- reserve ---------- */
/* Solid, not dashed. A dashed outline is the visual language of a placeholder, which is
   the wrong signal on the one box that asks for $500. */
.reserve{background:var(--paper-raise);border:1px solid var(--sage-light);
  border-radius:6px;padding:1.25rem 1.3rem;margin:1.5rem 0}
.reserve h3,.reserve h2.h3{margin-bottom:.35rem}
/* The reserve box sits in the narrow puppy-info column, about 353px of usable width, so
   there is no room to put the button beside the text. Filling the column is the next best
   use of the space: it removed a ragged 127px gap to the right of a 227px button. */
.apply-gate{display:grid}
/* Back inside the box, under the action. A hairline rather than a margin alone, so the
   softer alternative reads as a footnote to the button and not as more of the same. */
.reserve .talk-first{margin:1rem 0 0;padding-top:.9rem;border-top:1px solid var(--rule)}
.apply-gate .btn{width:100%;justify-content:center}
/* The block was a heading and then nothing but small grey text, so it had two extremes
   and no middle. The terms line is the commercial fact and reads at body size. */
.reserve .terms{font-size:1rem;color:var(--forest);margin:0 0 .2rem}
.pay-row{display:flex;gap:.6rem;flex-wrap:wrap;margin:.85rem 0 .5rem}
.balance-note{margin:.4rem 0 .2rem}
.guard-msg{display:none;background:var(--pink-pale);border-radius:3px;
  padding:.8rem 1rem;font-size:.92rem;margin-top:.6rem}
.guard-msg.show{display:flex;flex-direction:column;align-items:flex-start;gap:.9rem}
/* the same box carries the reply after a real submission. Forest on pale pink is 7.91:1;
   the error state keeps forest type and only changes the ground, because white on either
   pink is under 2:1 and is forbidden in this palette. */
.guard-msg.is-error{background:var(--rose)}
/* the follow-on action after a successful application */
.guard-msg .btn{display:inline-flex;margin:0}
/* Acknowledgements. Each one is a real sentence a person can read, not a wall with one
   checkbox at the bottom, because the whole point is that they saw the terms. */
/* Acknowledgements. Reverted 2026-08-26 to this, the version that worked.
   Do NOT float the legend to make it full width: float:left leaves an active float that
   the first .ack must flow around, which squeezes that row into a narrow column on the
   right and looks catastrophic. If this box ever needs restyling, change the border and
   the spacing and leave the legend alone. */
.acks{border:1.5px solid var(--forest);border-radius:4px;padding:1.1rem 1.2rem;
  margin:1.5rem 0 1.25rem;background:var(--paper-raise)}
.acks legend{font-weight:700;padding:0 .45rem}
.ack{display:flex;gap:.7rem;align-items:flex-start;padding:.5rem 0;font-size:.95rem}
.ack + .ack{border-top:1px solid var(--rule)}
.ack input{margin-top:.28rem;width:1.15rem;height:1.15rem;flex:none;
  accent-color:var(--forest)}
/* .35rem/.25rem left the button cramped between two paragraphs that both use a 1rem
   rhythm. Match the rhythm instead of inventing a tighter one. */
.apply-gate{margin:1.1rem 0 1.15rem}

/* ---------- share row ---------- */
.share-row{display:flex;gap:.8rem;margin-top:1.75rem;align-items:center;flex-wrap:wrap}
.share-lbl{font-size:.76rem;font-weight:700;letter-spacing:.17em;
  text-transform:uppercase;color:var(--sage-deep)}
.share-row a,.share-row button{color:var(--sage-deep);display:inline-flex;
  width:44px;height:44px;align-items:center;justify-content:center;
  border:1.5px solid var(--rule);border-radius:3px;background:none;
  font:inherit;cursor:pointer;padding:0;position:relative}
.share-row a:hover,.share-row button:hover{color:var(--paper);
  background:var(--forest);border-color:var(--forest)}

/* ---------- contact launcher ---------- */
.chat-fab{position:fixed;right:18px;bottom:18px;z-index:60;display:inline-flex;
  align-items:center;gap:.5rem;background:var(--forest);color:var(--paper);
  border:none;border-radius:999px;padding:.8rem 1.25rem;font:inherit;font-weight:700;
  cursor:pointer;box-shadow:0 6px 18px rgba(34,61,44,.28);min-height:48px}
.chat-fab:hover{background:var(--forest-soft)}
.chat-fab svg{width:18px;height:18px}
.chat-panel{position:fixed;right:18px;bottom:82px;z-index:60;display:none;
  width:min(92vw,26rem);background:#fff;border:1.5px solid var(--forest);
  border-radius:6px;padding:1.35rem;box-shadow:0 12px 32px rgba(34,61,44,.22)}
.chat-panel.open{display:block}
.chat-panel h3{font-size:1.25rem;margin-bottom:.3em}
.chat-panel p{font-size:.92rem;color:var(--forest-soft);margin-bottom:1rem}
.chat-panel .row{display:flex;gap:.8rem;align-items:baseline;padding:.55rem 0;
  border-top:1px solid var(--rule)}
.chat-panel .row .lbl{font-size:.72rem;font-weight:700;letter-spacing:.14em;
  text-transform:uppercase;color:var(--sage-deep);min-width:4.6rem}
.chat-panel .row a{font-weight:700;overflow-wrap:anywhere}

/* ---------- forms ---------- */
form{display:flex;flex-direction:column;gap:1rem;max-width:36rem}
/* A submit button is a flex item of that column, and a flex item BLOCKIFIES: the .btn
   rule's inline-flex becomes flex, and the default align-items:stretch then runs it the
   full width of the form. At 576px that reads as a banner rather than a button, and no
   width rule exists to find, which is what made it puzzling. align-self is the fix.
   Full width is right on a phone, where a stacked CTA should fill its container, so the
   stretch comes back below the breakpoint. */
form button[type=submit]{align-self:flex-start}
@media (max-width:900px){form button[type=submit]{align-self:stretch}}
/* the form is a flex container, so its gap does not reach a sibling paragraph after it */
form + .fine,form + p{margin-top:1.35rem}
/* .prose is 70ch and the form is 36rem, so anything after the form ran wider than every
   field above it. Match the form, not the prose column. */
form ~ .fine,form ~ p{max-width:36rem}
/* a bordered card keeps the form visually anchored beside a facts column instead
   of floating as loose fields */
.formcard{background:var(--card,#fff);border:1.5px solid var(--rule);border-radius:5px;
  padding:clamp(1.25rem,2vw,1.75rem)}
.formcard form{max-width:none;gap:.9rem}
.formcard .field{display:flex;flex-direction:column;gap:.3rem}
/* city, state and ZIP share a row on the application (address added 2026-10-12), and stack on a phone */
.field-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr);gap:.75rem}
.field-row>.field{min-width:0}
@media (max-width:520px){.field-row{grid-template-columns:minmax(0,1fr)}}
.formcard .facts{margin-bottom:.75rem}
/* a column that stacks a card above a photo needs its own rhythm */
.grid-2>div>.formcard+.framed,.grid-2>div>.formcard+picture,
.contact-grid>div>.formcard+.framed,.contact-grid>div>.formcard+picture{margin-top:1.25rem}

/* contact: two explicit rows so the right column starts level with the lede rather
   than with the page title above it */
.contact-grid{display:grid;grid-template-columns:1fr 1fr;
  gap:0 clamp(1.5rem,3vw,3rem);align-items:start}
.cg-head{grid-column:1;grid-row:1;margin-bottom:1.25rem}
.cg-gap{grid-column:2;grid-row:1}
.contact-grid>div:nth-of-type(3){grid-column:1;grid-row:2}
.contact-grid>div:nth-of-type(4){grid-column:2;grid-row:2}
@media (max-width:900px){
  .contact-grid{grid-template-columns:1fr;gap:0}
  .cg-gap{display:none}
  .contact-grid>div:nth-of-type(3),.contact-grid>div:nth-of-type(4){
    grid-column:1;grid-row:auto}
  .contact-grid>div:nth-of-type(4){margin-top:1.5rem}
}
.formcard .facts li:last-child{border-bottom:none}
.formcard button{margin-top:.4rem;justify-content:center}
label{font-size:.9rem;font-weight:700}
input,select,textarea{font:inherit;padding:.7rem .8rem;
  border:1.5px solid var(--sage-deep);border-radius:3px;background:#fff;width:100%;
  color:var(--forest);min-height:48px}
textarea{min-height:8rem}

/* ---------- process steps: five across, photo over caption ---------- */
.steps-row{display:grid;grid-template-columns:repeat(3,1fr);
  gap:clamp(1rem,1.6vw,1.75rem);align-items:start}
.step{display:flex;flex-direction:column;gap:.75rem}
.step-media img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;
  border:1.5px solid var(--forest);box-shadow:0 2px 0 var(--sage-light)}
.step-num{display:inline-flex;align-items:center;justify-content:center;
  width:2.1rem;height:2.1rem;border-radius:50%;background:var(--forest);
  color:var(--paper);font-family:"Lora",Georgia,serif;font-size:1rem;
  font-weight:600;flex:none}
.step-head{display:flex;align-items:center;gap:.6rem}
.step h3,.step h2.h3{font-size:1.02rem;margin:0;line-height:1.25}
.step p{margin:0 0 .45rem;font-size:.9rem}
.step .fine{font-size:.82rem}
@media (max-width:760px){.steps-row{grid-template-columns:repeat(2,1fr)}}
@media (max-width:460px){.steps-row{grid-template-columns:1fr}}

/* ---------- dog cards: two per row, photo over the detail ---------- */
.dogpair{display:grid;grid-template-columns:1fr 1fr;gap:clamp(1.5rem,3vw,2.75rem);
  align-items:start;margin-bottom:clamp(2rem,3.5vw,3rem)}
.dogpair:last-of-type{margin-bottom:0}
.dogrow{display:flex;flex-direction:column;gap:1rem}
.dogrow .dog-photo{width:100%;border-radius:6px;border:1.5px solid var(--forest);
  box-shadow:0 2px 0 var(--sage-light);aspect-ratio:4/3;object-fit:cover;
  object-position:50% 30%}
@media (max-width:860px){.dogpair{grid-template-columns:1fr}}
.dog-kicker{font-size:.76rem;font-weight:700;letter-spacing:.19em;
  text-transform:uppercase;color:var(--sage-deep);margin:0 0 .35rem}
.dogrow h3,.dogrow h2.h3{font-size:clamp(1.5rem,2.2vw,2rem);margin-bottom:.15rem}
/* set apart from the body copy without shouting: a rule down the side, the display face,
   and the same sage the rest of the page uses for secondary text */
/* forest, not sage-deep. sage-deep measures 4.34:1 against --paper, which is under the
   4.5 floor for normal text: it is fine for the fine print it was chosen for, and not for
   a paragraph meant to be read. The rule and the display face set this apart, not colour. */
.faith-note{border-left:3px solid var(--sage-light);padding:.15rem 0 .15rem 1.1rem;
  margin-top:1.5rem;font-family:var(--display);font-size:1.02rem;line-height:1.6;
  color:var(--forest)}
.faith-note a{color:var(--forest)}

.reg-name{font-family:"Lora",Georgia,serif;font-style:italic;color:var(--sage-deep);
  margin:0 0 1rem}
.health{border-left:3px solid var(--sage);padding:.2rem 0 .2rem 1.15rem;
  margin:1.25rem 0 0;display:grid;grid-template-columns:1fr auto;
  gap:1.5rem;align-items:start}
.health p{margin:0 0 .45rem;font-size:.95rem}
.health .btn{margin-top:.55rem;padding:.55rem 1.1rem;font-size:.88rem;min-height:44px}
/* stretch rather than flex-start so both record links take the width of the wider one.
   Two links of different widths stacked on top of each other read as an accident. */
.health-btns{display:flex;flex-wrap:wrap;gap:.6rem}
.health-btns .btn{flex:1 1 auto;justify-content:center}
.health-qr{margin:0;text-align:center;flex:none;width:132px}
.health-qr img{width:132px;height:132px;border:1px solid var(--rule);
  border-radius:4px;background:#fff}
.health-qr figcaption{font-size:.68rem;font-weight:700;letter-spacing:.12em;
  text-transform:uppercase;color:var(--sage-deep);margin-top:.4rem;line-height:1.35}
.health.no-qr{grid-template-columns:1fr}

/* ---------- three-column centred list ---------- */
/* A centred wrapping row rather than three fixed columns. It was named for a count and
   then held two, which left a hole on the right. Flex centres whatever is actually there.
   */
.tri{display:flex;flex-wrap:wrap;justify-content:center;
  gap:clamp(1.25rem,2.5vw,2.5rem);max-width:64rem;margin:0 auto}
.tri>div{background:var(--card,#fff);border:1px solid var(--rule);border-radius:5px;
  padding:1.35rem 1.5rem;flex:1 1 16rem;max-width:22rem}
/* When there is only one card it sits alone in a wide band and reads as an afterthought.
   Given the room, it takes it: wider panel, list in two columns, heading across the top. */
.tri.one>div{flex:1 1 auto;max-width:44rem;padding:1.75rem 2rem;width:100%}
.tri.one h3{text-align:center;margin-bottom:1.1rem}
.tri.one .checklist{columns:2;column-gap:2.5rem}
.tri.one .checklist li{break-inside:avoid}
@media (max-width:620px){.tri.one .checklist{columns:1}}
.tri h3{margin:0 0 .75rem;font-size:1.05rem}
.tri .checklist li{font-size:.93rem}
@media (max-width:900px){.tri{max-width:34rem}.tri>div{flex:1 1 100%;max-width:none}}

/* ---------- closing call to action ---------- */
.closing{background:var(--paper-raise);border-top:1px solid var(--rule);
  border-bottom:1px solid var(--rule)}
/* the file is 1731x1154, a native 3:2. 4/3 here cropped 11% off the sides while
   the mobile rule below already used 3/2. */
.closing-photo{aspect-ratio:3/2;object-fit:cover}
@media (max-width:900px){.closing-photo{aspect-ratio:3/2;margin-top:1.5rem}}
.closing .inner{max-width:44rem;margin:0 auto;text-align:center;
  display:flex;flex-direction:column;align-items:center;gap:.85rem}
/* Two columns from 901px: the copy left, a puppy right. Left-aligned, because a centred
   column with left-aligned rows of tiles under it reads as neither one thing nor the other.
   The copy column has a floor for the same reason narrow-left does: below it the photo
   yields rather than the text being squeezed. */
@media (min-width:901px){
  .closing .inner{display:grid;grid-template-columns:minmax(26rem,1fr) minmax(0,1.25fr);
    gap:clamp(1.75rem,3vw,2.5rem);align-items:center;max-width:none;text-align:left}
  .closing-copy{max-width:34rem}
  .closing-photo{margin:0}
}
.closing h2{margin:0 0 .55rem}
/* no 44ch cap: the copy box is capped instead, so the lede fills the same width as the
   tiles and buttons below it rather than stopping 245px short of them. */
.closing .contact-line{font-size:1.02rem;color:var(--forest-soft);margin:0}
/* label and value centred inside each tile. .ct-label already carries a -.14em right
   margin to cancel the trailing letter-spacing gap, which is what keeps the centring
   optically true rather than a fraction of an em left of centre. */
.closing .contact-tile{text-align:center;align-items:center}
/* Not `anywhere` in here: the address's min-content width has to stay the whole address
   so the flex row refuses to squeeze a tile below it. Global rule is unchanged. */
.closing .ct-value{overflow-wrap:normal}
/* A wrapping centred row, not a grid. It held two tiles when it was written and now
   holds three, and `repeat(2,auto)` stranded the third on its own row against the left
   edge of an otherwise centred block. Flex-wrap centres whatever ends up on each line,
   however many tiles there are. */
.contact-pair{display:flex;flex-wrap:wrap;justify-content:center;gap:.85rem;
  margin:.35rem 0 .25rem}
.contact-pair>.contact-tile{flex:0 1 auto;min-width:0}
.contact-tile{display:flex;flex-direction:column;gap:.2rem;text-decoration:none;
  background:var(--paper);border:1.5px solid var(--rule);border-radius:5px;
  padding:.9rem 1.1rem;text-align:left;min-height:44px}
.contact-tile:hover{border-color:var(--forest)}
/* letter-spacing adds a trailing gap after the final character. the negative
   margin removes it so the label sits flush with the value below it. */
.ct-label{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;
  color:var(--sage-deep);font-weight:700;margin-right:-.14em}
.ct-value{font-family:"Lora",Georgia,serif;font-size:1.02rem;font-weight:600;
  overflow-wrap:anywhere}
@media (max-width:620px){
  .contact-pair{flex-direction:column;align-items:stretch}
}
/* info@blessyourpawspuppies.com is 29 characters and was breaking after the dot in a
   250px tile. A little smaller in this band only; the tiles still match the buttons. */
.closing .ct-value{font-size:.88rem}
/* Between 901 and 1100 the copy column is 443-541px, so two side-by-side tiles leave the
   email about 215px and it breaks after the dot. Shrinking the type further would make it
   unreadable, so the tiles stack in that band and each gets the full column width. Both
   rows still fill the column, so they still line up with the buttons. */
@media (min-width:901px) and (max-width:1100px){
  .closing .contact-pair{flex-direction:column;align-items:stretch}
}
.closing .btn-row{margin:.9rem 0 0;justify-content:center}
/* Both rows fill the copy column and their children share it equally, which is what makes
   the two buttons the same width as the contact tiles directly above them. flex-basis 0
   rather than auto: with auto, the email tile's longer text would take more room than the
   phone tile and the two rows would stop lining up. */
@media (min-width:901px){
  /* The two buttons stay stacked, one per row, filling the copy box. */
  .closing .btn-row{flex-direction:column;align-items:stretch;justify-content:flex-start}
  .closing .btn-row>.btn{flex:0 0 auto;min-width:0;justify-content:center}
  /* The two info tiles share one line and grow to fill the copy box between them.
     min-width:auto overrides the base rule's min-width:0, which together with the
     ct-value rule below means a tile can never be squeezed narrower than the address it
     contains: the pair wraps to two rows rather than breaking a word. */
  .closing .contact-pair{flex-direction:row;flex-wrap:wrap;justify-content:flex-start;
    align-items:stretch}
  .closing .contact-pair>.contact-tile{flex:1 1 auto;min-width:auto}
}
/* Below the two-column breakpoint the equal-split rule does not apply, which left the two
   buttons at 243px and 197px side by side: the row was the right width and the buttons
   were not. Stack them full width instead, which is this project's standing CTA rule and
   is what happens at 390 already. */
@media (max-width:900px){
  .closing .btn-row{flex-direction:column;align-items:stretch}
  .closing .btn-row>.btn{justify-content:center}
}

/* ---------- comparison tables (Munchkin vs Mini page) ---------- */
.cmp-wrap{max-width:60rem;margin:2rem auto 0;overflow-x:auto}
.cmp{width:100%;border-collapse:collapse;font-size:.97rem;text-align:left}
.cmp th,.cmp td{padding:.7rem .75rem .7rem 0;vertical-align:top;
  border-bottom:1px solid rgba(127,142,121,.45)}
.cmp thead th{font-size:.8rem;letter-spacing:.06em;text-transform:uppercase}
.cmp tbody th{font-weight:700}

/* ---------- FAQ accordion ---------- */
.faq{max-width:60rem;margin:0 auto;border-top:1px solid var(--rule)}
.faq details{border-bottom:1px solid var(--rule)}
.faq summary{list-style:none;cursor:pointer;padding:1.1rem 3rem 1.1rem 0;
  position:relative;font-family:"Lora",Georgia,serif;font-size:1.08rem;
  font-weight:600;min-height:48px;display:flex;align-items:center}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"";position:absolute;right:.9rem;top:1.5rem;width:11px;
  height:11px;border-right:2px solid var(--sage-deep);
  border-bottom:2px solid var(--sage-deep);transform:rotate(45deg);
  transition:transform .18s ease}
.faq details[open] summary::after{transform:rotate(-135deg)}
.faq summary:hover{color:var(--forest-soft)}
.faq .ans{padding:0 3rem 1.2rem 0;color:var(--forest-soft)}
.faq .ans p{margin:0 0 .7rem}
.faq .ans p:last-child{margin:0}
@media (prefers-reduced-motion: reduce){.faq summary::after{transition:none}}

.draft-banner{background:var(--draft-bg);border:1.5px dashed var(--draft);
  color:var(--draft);border-radius:4px;padding:1.1rem 1.35rem;font-weight:700;
  margin:0 0 1.75rem}

/* ---------- footer ---------- */
/* no margin: a coloured final section must butt straight against the footer,
   otherwise a strip of page background shows through between them */
.site-foot{background:var(--forest);color:#e9ded9}
.site-foot a{color:var(--pink-pale)}
/* The footer's fine print inherited --sage-deep, 2.6:1 on forest on every page. */
.site-foot .fine{color:var(--sage-light)}
.foot-top{display:grid;grid-template-columns:auto 1fr;gap:2.5rem;align-items:start;
  padding:3rem 0 1rem}
/* a cream panel around a colour logo reads as a sticker on the footer. instead:
   the pink paw mark, which already sits well on green, with the name typeset. */
.foot-brand{display:flex;align-items:center;gap:.9rem}
.foot-brand img{height:56px;width:auto}
.foot-brand .fb-name{font-family:"Lora",Georgia,serif;font-size:1.35rem;
  font-weight:600;color:var(--paper);line-height:1.15;display:block}
.foot-brand .fb-sub{font-size:.68rem;letter-spacing:.24em;text-transform:uppercase;
  color:var(--rose);display:block;margin-top:.15rem}
.foot-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2rem}
.foot-grid h3{color:var(--paper);font-size:1rem}
.foot-grid ul{list-style:none;margin:0;padding:0}
.foot-grid li{margin-bottom:.5rem;font-size:.93rem}
.foot-legal{border-top:1px solid rgba(253,249,249,.25);padding:1.35rem 0;
  font-size:.85rem;display:flex;justify-content:flex-start;gap:1.6rem;flex-wrap:wrap}

@media print{
  .site-head,.site-foot,.btn,.nav,.cthumbs,.filter-row,.chat-fab,.chat-panel,
  .cnav,.share-row{display:none}
  body{background:#fff;color:#000}
}

/* ---------- mobile ---------- */
@media (max-width:1180px){
  .nav a{font-size:.86rem;padding:.5rem .42rem}
  .brand img{height:48px}
}
@media (max-width:900px){
  .dogpair{grid-template-columns:1fr}
  /* stack the hero: the drift only works when there is width to fade across.
     The photo was sitting flush against the sticky header with a zero gap, which read
     as the puppy bumping the top edge of the page. */
  .hero-drift>*{grid-area:auto}
  /* Option B, but only the caption goes on the photograph.
     The mock this was chosen from had a one-line lede. Production has six lines plus a
     chip, so overlaying the whole copy block put text over 72% of the picture starting
     28% down: structurally correct, and a wall of green over the puppy. The eyebrow,
     headline and buttons stay on the image as a compact block at its foot; the lede
     moves below the photograph onto paper, where it is easier to read anyway.

     Mechanically: .wrap and .hero-copy become display:contents so their children are
     grid items of .hero-drift directly, which is what lets one of them sit outside the
     photo's rows. Row 1 is the breathing space above the caption, rows 2 to 4 are the
     caption over the foot of the photo, row 5 is below it. */
  .hero-drift{position:relative;padding-top:0;display:grid;
    grid-template-columns:minmax(0,1fr);
    grid-template-rows:1fr auto auto auto auto}
  .hero-drift>.wrap,.hero-copy{display:contents}
  .hero-photo{width:auto;justify-self:auto;margin:0;position:relative;
    aspect-ratio:auto;min-height:min(158vw,39rem);
    grid-column:1;grid-row:1 / 5;align-self:stretch}
  .hero-photo img{position:absolute;inset:0;width:100%;height:100%;
    object-fit:cover;object-position:50% 50%;border:0;border-radius:0;background:none}
  .hero-photo::after{content:"";position:absolute;inset:0;pointer-events:none;
    background:linear-gradient(to top,rgba(34,61,44,.92) 0%,rgba(34,61,44,.72) 30%,
      rgba(34,61,44,.22) 58%,transparent 78%)}
  /* display:contents drops the wrap, so each item carries the gutter itself */
  .hero-copy>*{grid-column:1;padding-inline:1.25rem}
  /* "Family-raised in Warsaw and Winona Lake" is 39 characters, and at the site's
     .16em tracking it wrapped to two lines, spending caption height on nothing. Tighter
     tracking and a hair smaller holds it to one line at 320px and up. */
  .hero-copy>.eyebrow{grid-row:2;z-index:2;color:var(--rose);margin:0 0 .25rem;
    font-size:.68rem;letter-spacing:.1em}
  .hero-copy>h1{grid-row:3;z-index:2;color:#fff;
    text-shadow:0 1px 14px rgba(0,0,0,.45);
    font-size:clamp(1.5rem,7vw,1.9rem);margin:0 0 .1rem}
  .hero-copy>.btn-row{grid-row:4;z-index:2;margin:.85rem 0 0;
    padding-bottom:1.5rem}
  /* Inverted for the scrim. The site's buttons are forest on paper; over a forest scrim
     that is 1.05:1 for the filled one's background and 1.05:1 for the ghost one's text
     and border, so the ghost button was simply not there. Paper on forest is 11.85:1. */
  .hero-copy .btn-primary{background:var(--paper);color:var(--forest);
    border-color:var(--paper)}
  .hero-copy .btn-ghost{background:transparent;color:var(--paper);
    border-color:rgba(253,249,249,.8)}
  /* on paper now, so it goes back to body colour and needs its own breathing room */
  .hero-copy>.lede{grid-row:5;color:var(--sage-deep);font-size:1rem;
    margin:1.5rem 0 0}
  .hero-photo img{-webkit-mask-image:none;mask-image:none}
  .dogrow{grid-template-columns:1fr;gap:1.25rem}
  .health{grid-template-columns:1fr}
  .health-qr{width:110px}
  .health-qr img{width:110px;height:110px}
  .hero-split,.grid-2,.puppy-top,.foot-grid,.foot-top{grid-template-columns:1fr}
  .foot-top{gap:1.5rem;padding-bottom:0}
  .foot-brand img{height:48px}
  .nav-toggle{display:block}
  .nav{position:fixed;inset:0;background:var(--paper);flex-direction:column;
    justify-content:center;gap:.3rem;display:none;z-index:50;overflow-y:auto}
  .nav.open{display:flex}
  .nav a{font-size:1.25rem;padding:.7rem 1.2rem}
  .nav a.nav-cta{margin-left:0}
  .nav-close{position:absolute;top:1rem;right:1.25rem}
  /* stretch, not flex-start: a lone .btn child here is a flex item, and flex-start
     sizes it to its label. It was the one container on the site not following the
     full-width-on-mobile CTA rule. */
  .section-head{flex-direction:column;align-items:stretch;gap:1rem}
  .section-head .btn{justify-content:center}
  .cthumbs button{width:64px;height:64px}
  .facts li{min-height:44px}

  /* ---- the compound-selector trap. `.grid-2` above is specificity (0,1,0) while
     `.grid-2.narrow-left` is (0,2,0), so the two narrow variants kept their desktop
     columns on a phone and squeezed the copy into a third of the screen on eight
     pages. Any new .grid-2 modifier has to be named here too. */
  .grid-2.narrow-left,.grid-2.narrow-right,
  .grid-2.lean-left,.grid-2.lean-right{grid-template-columns:1fr}
  /* a photo that earns its place beside a fact list on desktop, but which the grid
     directly below repeats once everything is stacked */
  .hide-mobile{display:none}
  /* .grid-2.hic sets row-gap:0 to keep a heading next to its own paragraph on desktop.
     On mobile the photo is a row between the heading and the copy, so that same rule
     left the copy flush against the bottom of the picture. Margins here rather than a
     row-gap, which would re-open the desktop gap. */
  .hic-photo{margin:.375rem 0 1.25rem}
  .parent-grid.row-4{grid-template-columns:1fr}

  /* ---- call to action rows. flex-grow on a wrapping row does both halves of the
     rule: buttons that fit sit side by side, a button that wraps fills its line. */
  .btn-row,.pay-row{gap:.6rem}
  .btn-row>.btn,.pay-row>.btn{flex:1 1 auto;justify-content:center}
  /* section-cta turns to a column, so growth would go vertical. stretch instead. */
  .section-cta{flex-direction:column;align-items:stretch;text-align:center;gap:.85rem}
  .section-cta>.btn{justify-content:center}

  /* ---- share row: five icons plus a label wrapped to two lines and left the last
     icon orphaned. Label on its own row, icons in five equal columns, fits at 390. */
  .share-row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
  .share-lbl{flex:1 0 100%;margin-bottom:.1rem}
  .share-row a,.share-row button{flex:1 1 0;width:auto;min-width:0}

  /* ---- the chat launcher measured 147px, 38% of the screen, and sat on top of
     real content including a form field on the waitlist page. Icon only here. */
  .chat-fab{right:12px;bottom:12px;padding:0;width:54px;height:54px;
    border-radius:50%;justify-content:center;gap:0}
  .chat-fab .fab-label{display:none}
  /* z-index 60 put it above the z-index 50 nav overlay, so it floated over the
     open menu */
  body.nav-open .chat-fab{display:none}
  /* and it must not come to rest on the last line of a page */
  main{padding-bottom:4.5rem}

  /* ---- a trailing link reads as a stranded fragment when it wraps onto the tail of
     a sentence, so on a phone it takes its own line */
  .own-line{display:block;margin-top:.3rem}



  /* ---- these two labels are long enough to wrap to two lines in a ghost button,
     which looks broken next to a single-line heading */
  .breed-link{white-space:nowrap;font-size:.92rem;padding-left:1rem;padding-right:1rem}

  /* ---- a slimmer bar gives a phone back some screen */
  .head-row{min-height:68px}
  :root{--head-h:69px}   /* keep in step with the line above */
  .brand img{height:42px}
}
/* No stacking breakpoint here on purpose. Stacking the key above its value doubles the
   height of every fact list, which on a puppy page is six rows of pure scrolling. The
   pair stays side by side at every width; `min-width:0` plus `overflow-wrap` on the
   value is what stops a long one forcing the row wider than the screen. */
@media (max-width:900px){
  .hero{overflow:visible}
}

/* --------------------------------------------------------------------------
   Footer columns fold on a phone (2026-09-14).
   Measured at 390px wide, the footer ran 905px: more than a screen of links
   under the brand mark. Our puppies and Before you visit fold behind their own
   headings as one list, bringing it to about 560px.

   The breakpoint is 900px because that is where .foot-grid already collapses to
   one column, so the fold is scoped to the widths where the footer is a single
   stack.

   Get in touch never folds: it carries the phone, the email and the service
   area. Neither does the brand block.

   This stylesheet is GENERATED. The source is the CSS constant in
   scripts/scaffold.py.
   Scoped to .footer-accordion-ready, a class main.js adds at run time rather
   than one written into the pages, so a footer whose script never loaded
   renders exactly as it did before: every link visible, every toggle hidden.

   Closed panels set visibility:hidden as well as a zero grid row. The zero row
   collapses the height; visibility is what takes the links out of the tab order
   and out of the way of taps, the way display:none used to.
   -------------------------------------------------------------------------- */
.footer-col-toggle{display:none}

@media (max-width:900px){
  .footer-accordion-ready .footer-col h3,
  .footer-accordion-ready .footer-col h4{margin-bottom:0}
  .footer-accordion-ready .footer-col-label{display:none}
  .footer-accordion-ready .foot-grid{gap:0}\n  .footer-accordion-ready .footer-col-toggle{
    display:flex;align-items:center;justify-content:space-between;gap:1rem;
    width:100%;min-height:48px;padding:.7rem 0;
    background:none;border:0;border-top:1px solid rgba(255,255,255,.16);border-bottom:1px solid rgba(255,255,255,.16);
    text-align:left;cursor:pointer;font-family:inherit;font-size:1rem;font-weight:700;color:var(--paper)}
  .footer-accordion-ready .footer-col-toggle svg{
    flex:0 0 auto;transition:transform .24s cubic-bezier(.4,0,.6,1)}
  .footer-accordion-ready .footer-col.open .footer-col-toggle svg{transform:rotate(180deg)}
  .footer-accordion-ready .footer-col.open .footer-col-toggle{border-bottom-color:transparent}
  .footer-accordion-ready .footer-col-panel{
    display:grid;grid-template-rows:0fr;
    transition:grid-template-rows .32s cubic-bezier(.4,0,.6,1)}
  .footer-accordion-ready .footer-col-panel>div{
    overflow:hidden;min-height:0;visibility:hidden;transition:visibility .32s step-end}
  .footer-accordion-ready .footer-col.open .footer-col-panel{grid-template-rows:1fr}
  .footer-accordion-ready .footer-col.open .footer-col-panel>div{
    visibility:visible;transition:visibility 0s}
  /* The breathing room goes on the first child INSIDE the clipped div, not on
     the div itself. Padding on the clipped element is not collapsed by a 0fr
     track, so it left a 12.8px sliver under every closed row. */
  .footer-accordion-ready .footer-col-panel>div>:first-child{margin-top:.8rem}
}

@media (max-width:900px) and (prefers-reduced-motion:reduce){
  .footer-accordion-ready .footer-col-panel,
  .footer-accordion-ready .footer-col-panel>div,
  .footer-accordion-ready .footer-col-toggle svg{transition:none}
}
"""

JS = """// Bless Your Paws Puppies - v2
(function(){
  // ---- mobile nav overlay: fixed at every width so it never becomes a flex item
  var nav = document.querySelector('.nav');
  var toggle = document.querySelector('.nav-toggle');
  if (toggle && nav){
    var close = document.createElement('button');
    close.className = 'nav-toggle nav-close';
    close.textContent = 'Close';
    close.setAttribute('aria-label','Close menu');
    nav.appendChild(close);
    function setOpen(open){
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
      document.body.classList.toggle('nav-open', open);
    }
    toggle.addEventListener('click', function(){ setOpen(!nav.classList.contains('open')); });
    close.addEventListener('click', function(){ setOpen(false); });
    nav.addEventListener('click', function(e){ if (e.target.tagName === 'A') setOpen(false); });
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape') setOpen(false); });
  }

  // ---- puppy photo carousel: prev/next, thumbs, arrow keys
  document.querySelectorAll('.carousel').forEach(function(car){
    // a slide is a photo, the video's poster link, or the video once tapped
    var SLIDE = '.frame>img,.frame>.video-tap,.frame>video';
    var slides = [].slice.call(car.querySelectorAll(SLIDE));
    var thumbs = [].slice.call(car.querySelectorAll('.cthumbs button'));
    var counter = car.querySelector('.count');
    if (slides.length < 2){
      car.querySelectorAll('.cnav').forEach(function(b){ b.remove(); });
      if (counter) counter.remove();
      return;
    }
    var i = 0;
    // photos after the first arrive with data-srcset only; this is what fetches one
    function load(s){
      if (!s || !s.hasAttribute('data-src')) return;
      s.srcset = s.getAttribute('data-srcset') || '';
      s.src = s.getAttribute('data-src');
      s.removeAttribute('data-srcset'); s.removeAttribute('data-src');
    }
    // the next photo is ready before the crossfade, but never competes with the page itself
    function ahead(){ if (document.readyState === 'complete') load(slides[(i + 1) % slides.length]); }
    window.addEventListener('load', ahead);
    function show(n){
      slides = [].slice.call(car.querySelectorAll(SLIDE));
      var was = slides[i];
      i = (n + slides.length) % slides.length;
      load(slides[i]); ahead();
      if (was && was !== slides[i] && was.tagName === 'VIDEO') was.pause();
      car.classList.toggle('on-video', slides[i].tagName === 'VIDEO');
      slides.forEach(function(s,k){
        s.hidden = false;                       // stacked, so fade rather than pop
        s.classList.toggle('is-on', k === i);
        s.setAttribute('aria-hidden', k === i ? 'false' : 'true');
      });
      thumbs.forEach(function(t,k){ t.setAttribute('aria-current', k === i ? 'true' : 'false'); });
      // The strip is one scrolling row now, so keep the active thumb visible. scrollLeft
      // rather than scrollIntoView, which would also scroll the PAGE vertically.
      var strip = car.querySelector('.cthumbs'), act = thumbs[i];
      if (strip && act){
        // Bounding rects, not offsetLeft: .carousel is position:relative, so offsetLeft
        // is measured from the carousel rather than from the scrolling strip.
        var ar = act.getBoundingClientRect(), sr = strip.getBoundingClientRect();
        if (ar.left < sr.left) strip.scrollLeft -= (sr.left - ar.left) + 8;
        else if (ar.right > sr.right) strip.scrollLeft += (ar.right - sr.right) + 8;
      }
      if (counter) counter.textContent = (i+1) + ' / ' + slides.length;
    }
    // ---- autoplay with a crossfade, so a visitor sees the whole set without
    // clicking. Pauses on hover, focus, and when the tab or page is out of view,
    // and does not run at all for anyone who asked for reduced motion.
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    var DWELL = 4000;
    var timer = null, paused = false, inView = true;
    function stop(){ if (timer){ clearInterval(timer); timer = null; } }
    var playing = false;   // a playing video holds the carousel on its slide
    function canPlay(){
      return !reduce.matches && !paused && !playing && inView && !document.hidden;
    }
    // the arrows come off while the video plays, because on a phone they cover a good part
    // of it and the video's own controls; they come back when it is paused or ends
    car.addEventListener('play', function(){ playing = true; car.classList.add('video-playing'); sync(); }, true);
    ['pause', 'ended'].forEach(function(ev){
      car.addEventListener(ev, function(){ playing = false; car.classList.remove('video-playing'); sync(); }, true); });
    function start(){
      if (timer || !canPlay()) return;
      timer = setInterval(function(){ show(i+1); }, DWELL);
    }
    // one place decides, so every signal (hover, focus, tab switch, scrolling the
    // carousel out of view) is re-evaluated the same way instead of racing
    function sync(){ canPlay() ? start() : stop(); }
    function restart(){ stop(); start(); }

    car.querySelector('.cprev').addEventListener('click', function(){ show(i-1); restart(); });
    car.querySelector('.cnext').addEventListener('click', function(){ show(i+1); restart(); });
    thumbs.forEach(function(t,k){
      t.addEventListener('click', function(){ show(k); restart(); }); });
    car.addEventListener('keydown', function(e){
      if (e.key === 'ArrowLeft'){ show(i-1); restart(); }
      if (e.key === 'ArrowRight'){ show(i+1); restart(); }
    });
    // Hover pauses it for a mouse, and focus pauses it for a keyboard. A tap on a phone did
    // both (a phone sends a mouse hover with the tap and the tapped button takes focus), and
    // neither ended until the visitor tapped somewhere else on the page, so the rotation
    // stopped after the first tap on an arrow or thumbnail.
    car.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse'){ paused = true; sync(); } });
    car.addEventListener('pointerleave', function(e){ if (e.pointerType === 'mouse'){ paused = false; sync(); } });
    car.addEventListener('focusin', function(e){
      var kb = false;
      try { kb = e.target.matches(':focus-visible'); } catch (err) {}
      if (kb){ paused = true; sync(); }
    });
    car.addEventListener('focusout', function(e){
      if (!car.contains(e.relatedTarget)){ paused = false; sync(); } });
    document.addEventListener('visibilitychange', sync);
    reduce.addEventListener('change', sync);

    show(0);
    // only cycle while the carousel is actually on screen
    if ('IntersectionObserver' in window){
      new IntersectionObserver(function(entries){
        inView = entries[0].isIntersecting;
        sync();
      }, { threshold: 0.35 }).observe(car);
    }
    sync();
  });

  // ---- guard: payment links stay friendly until the real Stripe links exist
  // ---- the application gate. Friction and a scam filter, NOT enforcement: the Stripe
  // links are reachable directly and this flag is trivially set by anyone who cares. It
  // exists so that a deposit is not the first thing a stranger does.
  // arriving from "Apply to reserve Joshua" should not make them find Joshua in a list
  var applySel = document.getElementById('apup');
  if (applySel){
    var want = new URLSearchParams(location.search).get('puppy');
    if (want){
      var hit = Array.prototype.filter.call(applySel.options, function(o){
        return o.value === want;
      })[0];
      if (hit) applySel.value = hit.value;
    }
  }
  // A family who came from Puppy Connection finds that answer already chosen under "How did you
  // hear about us?", even when they looked at a puppy's page first. They can change it.
  var heardSel = document.getElementById('aheard'), fromPC = false;
  try {
    var cameFrom = document.referrer ? new URL(document.referrer).hostname : '';
    if (/(^|[.])puppy-connection[.]com$/.test(cameFrom) || /[?&]utm_source=puppy-connection/.test(location.search)) sessionStorage.setItem('byp-from', 'pc');
    fromPC = sessionStorage.getItem('byp-from') === 'pc';
  } catch (e) {}
  if (heardSel && !heardSel.value && fromPC) heardSel.value = 'Puppy Connection';

  var APPLIED = 'byp-applied';
  function applied(){
    // localStorage, not session: a family who applies, pays a deposit and comes back
    // weeks later must not be asked to apply again to pay their balance.
    try { return localStorage.getItem(APPLIED) === '1'; } catch (e) { return false; }
  }
  if (applied()){
    document.querySelectorAll('.reserve .pay-row[hidden]').forEach(function(r){
      r.removeAttribute('hidden');
    });
    document.querySelectorAll('.reserve .apply-gate').forEach(function(g){
      g.setAttribute('hidden', '');
    });
  }

  // ---- share: the phone's own share sheet, which is the only route to Instagram.
  // Instagram publishes no web share URL, unlike Facebook and WhatsApp, so a link that
  // claims to post there cannot exist. navigator.share hands off to the OS instead, which
  // lists whatever the person actually has installed. Desktop mostly lacks it, so there
  // the button copies the link and says so rather than doing nothing.
  if (navigator.share){
    document.querySelectorAll('.share-native').forEach(function(b){
      b.removeAttribute('hidden');
      b.addEventListener('click', function(){
        navigator.share({
          title: b.getAttribute('data-share-title'),
          text: b.getAttribute('data-share-title'),
          url: b.getAttribute('data-share-url')
        }).catch(function(){});   // the person cancelled the sheet, which is not an error
      });
    });
  }

  document.querySelectorAll('a.pay-link').forEach(function(a){
    if (a.href.indexOf('REPLACE') !== -1){
      a.addEventListener('click', function(e){
        e.preventDefault();
        var msg = a.closest('.reserve').querySelector('.guard-msg');
        if (msg) msg.classList.add('show');
      });
    }
  });

  // ---- analytics events. window.gtag exists only on the live hostname (GA_SNIPPET), so
  // previews and local builds send nothing. generate_lead and contact are marked as key
  // events in GA4, which is how a form sent or a tap to call or text Hope is counted.
  function track(name, params){
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[href]');
    // Hope's own link page texts and emails families; those taps are not visitor contacts
    if (!a || a.closest('[data-notrack]')) return;
    var h = a.getAttribute('href');
    var method = h.indexOf('tel:') === 0 ? 'call' : h.indexOf('sms:') === 0 ? 'text'
      : h.indexOf('mailto:') === 0 ? 'email' : null;
    // where the tap happened, so the report can tell the chat panel from the footer
    var where = a.closest('.chat-panel') ? 'chat' : a.closest('.site-foot') ? 'footer'
      : a.closest('.site-head, .nav') ? 'header' : 'page';
    if (method) track('contact', { method: method, link_location: where });
    else if (h.indexOf('buy.stripe.com') !== -1 || h.indexOf('/api/checkout') !== -1) {
      var pm = /[?&]pay=([a-z]+)/.exec(h);
      track('deposit_click', { link_text: a.textContent.trim().slice(0, 60), method: pm ? pm[1] : 'link' });
    }
    else if (where === 'chat') track('chat_link', { destination: h });
  });

  // a puppy video: the poster link becomes the player only when tapped, so nothing of the
  // video is downloaded before then
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a.video-tap');
    if (!a) return;
    e.preventDefault();
    var v = document.createElement('video');
    v.className = 'puppy-video' + (a.classList.contains('is-on') ? ' is-on' : '');
    v.controls = true; v.playsInline = true; v.muted = true; v.autoplay = true;
    v.setAttribute('playsinline', '');
    var im = a.querySelector('img');
    if (im && im.currentSrc) v.poster = im.currentSrc;
    v.src = a.getAttribute('href');
    v.setAttribute('aria-label', a.getAttribute('aria-label').replace('Play a video', 'Video'));
    a.replaceWith(v);
    var car = v.closest('.carousel');
    if (car) car.classList.add('on-video');
    var pr = v.play && v.play();
    if (pr && pr.catch) pr.catch(function(){});
    track('video_play', { destination: a.getAttribute('data-puppy') || '' });
  });

  // the page Stripe Checkout returns to after a payment clears
  if (/^[/]thanks([.]html)?$/.test(location.pathname)) {
    var pq = /[?&]pay=([a-z]+)/.exec(location.search);
    track('payment_complete', { method: pq ? pq[1] : '' });
  }

  // ---- forms: a friendly guard while there is no endpoint, otherwise submit in place
  document.querySelectorAll('form[data-guard]').forEach(function(f){
    var msg = f.querySelector('.guard-msg');

    // No endpoint yet. Never let a real inquiry vanish into a placeholder: stop the
    // submit and point them at the phone instead.
    if (f.action.indexOf('REPLACE') !== -1){
      f.addEventListener('submit', function(e){
        e.preventDefault();
        if (msg) msg.classList.add('show');
      });
      return;
    }

    // A native POST to Formspree navigates away to formspree.io. Asking Formspree for
    // JSON instead keeps the visitor on the page they were reading. The form keeps its
    // real action and method, so with JavaScript off the native POST still works: this
    // is an upgrade, not the only path.
    f.addEventListener('submit', function(e){
      e.preventDefault();
      var btn = f.querySelector('button[type=submit]');
      var said = btn ? btn.textContent : '';
      // read the puppy now: done() runs after f.reset() has cleared the select
      var chosenSel = f.querySelector('#apup');
      var chosenOpt = chosenSel ? chosenSel.options[chosenSel.selectedIndex] : null;
      var chosenSlug = chosenOpt ? chosenOpt.getAttribute('data-slug') : null;
      var chosenName = chosenOpt ? chosenOpt.value : '';
      if (btn){ btn.disabled = true; btn.textContent = 'Sending...'; }
      function done(text, ok){
        if (msg){
          msg.textContent = text;
          msg.classList.add('show');
          msg.classList.toggle('is-error', !ok);
          // An application unlocks the deposit, so say so and give them the way there.
          // Without this they are left on a finished form with nothing to do next.
          if (ok && f.hasAttribute('data-applied')){
            var go = document.createElement('a');
            go.className = 'btn btn-primary';
            go.href = chosenSlug || 'puppies';
            go.textContent = chosenSlug
              ? 'Reserve ' + chosenName + ' with a deposit'
              : 'See the available puppies';
            msg.appendChild(go);
          }
        }
        if (ok){
          f.reset();
          if (btn) btn.remove();
          // an application unlocks the deposit buttons for the rest of this session
          if (f.hasAttribute('data-applied')){
            try { localStorage.setItem(APPLIED, '1'); } catch (e) {}
          }
        }
        else if (btn){ btn.disabled = false; btn.textContent = said; }
      }
      // Formspree stamps submissions in UTC, so the email and dashboard carry Indiana time
      // too (Alex, 2026-10-12). Read from the visitor's clock, converted to Eastern.
      var data = new FormData(f);
      var heard = data.get('heard_about') || '';
      try {
        data.append('Submitted (Indiana time)', new Date().toLocaleString('en-US', {
          timeZone: 'America/Indiana/Indianapolis', month: 'long', day: 'numeric',
          year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }));
      } catch (err) {}
      fetch(f.action, {
        method: 'POST',
        body: data,
        headers: { Accept: 'application/json' }
      }).then(function(r){
        // Counted only once Formspree accepts it, so a failed send is never a lead.
        if (r.ok){
          var lead = { form_name: f.getAttribute('data-form') || 'form' };
          if (heard) lead.heard_about = heard;
          track('generate_lead', lead);
        }
        if (r.ok) done(f.hasAttribute('data-applied')
          ? 'Thank you. That came through, and Hope will be in touch soon. You can put a deposit down now if you are ready.'
          : 'Thank you. That came through, and Hope will be in touch soon.', true);
        else done('That did not go through. Please call or text Hope at __PHONE__ and she will get right back to you.', false);
      }).catch(function(){
        done('That did not go through. Please call or text Hope at __PHONE__ and she will get right back to you.', false);
      });
    });
  });

  // ---- gallery: two independent filters, by litter and by puppy
  var galGrid = document.querySelector('.gal-grid');
  if (galGrid){
    var fstate = { line: 'all', pup: 'all' };
    var countEl = document.getElementById('gal-count');
    function applyFilters(){
      var shown = 0;
      galGrid.querySelectorAll('a').forEach(function(it){
        var okLine = fstate.line === 'all' || it.getAttribute('data-line') === fstate.line;
        var okPup  = fstate.pup  === 'all' || it.getAttribute('data-pup')  === fstate.pup;
        var vis = okLine && okPup;
        it.style.display = vis ? '' : 'none';
        if (vis) shown++;
      });
      if (countEl) countEl.textContent =
        shown === 1 ? 'Showing 1 photo' : 'Showing ' + shown + ' photos';
    }
    function reset(sel, attr){
      document.querySelectorAll(sel).forEach(function(x){
        x.classList.toggle('cur', x.getAttribute(attr) === 'all');
      });
    }
    var pupSel = document.getElementById('pup-select');
    document.querySelectorAll('.filter-row button').forEach(function(b){
      b.addEventListener('click', function(){
        document.querySelectorAll('.filter-row button').forEach(function(x){
          x.classList.remove('cur'); });
        b.classList.add('cur');
        fstate.line = b.getAttribute('data-line');
        // a litter choice clears the puppy dropdown, so the two never fight
        if (pupSel){ pupSel.value = 'all'; pupSel.parentElement.classList.remove('on'); }
        fstate.pup = 'all';
        applyFilters();
      });
    });
    if (pupSel){
      pupSel.addEventListener('change', function(){
        fstate.pup = pupSel.value;
        pupSel.parentElement.classList.toggle('on', pupSel.value !== 'all');
        // and a puppy choice clears the litter buttons back to All
        if (pupSel.value !== 'all'){
          fstate.line = 'all';
          reset('.filter-row button', 'data-line');
        }
        applyFilters();
      });
    }
    applyFilters();
  }

  // ---- contact launcher, on every page
  /* a page that already carries the inquiry form does not need a launcher for it,
     and on a phone the fixed button lands squarely on top of a form field. */
  if (!document.querySelector('form[data-guard], form[data-sign]')) {
  var fab = document.createElement('button');
  fab.className = 'chat-fab';
  fab.setAttribute('aria-expanded','false');
  fab.setAttribute('aria-label', 'Contact us');
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span class="fab-label">Contact Us</span>';
  var panel = document.createElement('div');
  panel.className = 'chat-panel';
  panel.innerHTML = '<h3>Talk puppies with us</h3>'
    + '<p>Call or text is the fastest way to reach us. __WHO__</p>'
    + '<div class="row"><span class="lbl">Hope</span><a href="__PHONE_HREF__">__PHONE__</a></div>'
    + '<div class="row"><span class="lbl">Email</span><a href="mailto:__EMAIL__">__EMAIL__</a></div>'
    + '<div class="row"><span class="lbl">Inquiry</span><a href="contact.html">Start an inquiry</a></div>'
    + '<div class="row"><span class="lbl">Waitlist</span><a href="waitlist.html">Join the waitlist</a></div>';
  document.body.appendChild(panel);
  document.body.appendChild(fab);
  fab.addEventListener('click', function(){
    var open = !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (open) track('chat_open', {});
    fab.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape'){ panel.classList.remove('open'); fab.setAttribute('aria-expanded','false'); }
  });
  }
})();

// ---- warming the next page, after this one is completely finished
// Nearly everyone who lands on the home page opens the puppies page next, and that page's
// photographs are the slowest thing on it. Fetching them while the visitor is still
// reading makes the click feel instant instead of costing another few hundred KB in front
// of them. Two rules keep this honest. It only ever requests URLs the next page would
// request anyway, so a visit that continues does not pay any extra: the bytes move
// earlier, they do not multiply. And it never competes with the page in front of the
// visitor: nothing starts before the load event, everything waits for an idle main
// thread, and every request goes out at low priority.
(function(){
  var c = navigator.connection || {};
  // do not spend somebody else's data plan on a guess
  if (c.saveData === true) return;
  if (/(^|-)2g$/.test(c.effectiveType || '')) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-data: reduce)').matches) return;

  var seen = {}, held = [], budget = 0;
  // a phone shows one card per row, so its card images are near full width and cost real
  // money. A desktop's are about 289px. Same photographs, very different bet.
  var CAP = (window.innerWidth || 1024) < 700 ? 4 : 10;

  // anything this page has already loaded is already in the cache, so it must not eat
  // into the cap. Keyed on srcset AND sizes: the same srcset with a different hint
  // resolves to a different file, which is the whole point of the hint.
  document.querySelectorAll('img[srcset],source[srcset]').forEach(function(n){
    seen[n.getAttribute('srcset') + '|' + (n.getAttribute('sizes') || '')] = 1;
  });

  function doc(href){
    if (!href || seen['d:' + href]) return;
    seen['d:' + href] = 1;
    var l = document.createElement('link');
    l.rel = 'prefetch';
    l.as = 'document';
    l.href = href;
    document.head.appendChild(l);
  }

  function pic(srcset, sizes, media){
    if (!srcset) return;
    if (media && window.matchMedia && !matchMedia(media).matches) return;
    var k = srcset + '|' + (sizes || '');
    if (seen[k] || budget >= CAP) return;
    seen[k] = 1;
    budget++;
    var i = new Image();
    i.fetchPriority = 'low';   // ignored where unsupported, which is harmless
    i.decoding = 'async';
    if (sizes) i.sizes = sizes;   // sizes BEFORE srcset: the candidate is chosen the
    i.srcset = srcset;            // moment srcset is set, and it chooses using sizes
    held.push(i);   // a detached Image can be collected mid-flight. Hold the reference.
  }

  function idle(fn){
    if (window.requestIdleCallback) requestIdleCallback(fn, {timeout: 3000});
    else setTimeout(fn, 1500);
  }

  function manifest(){
    var el = document.getElementById('warm');
    if (!el) return;
    var m;
    try { m = JSON.parse(el.textContent); } catch (e) { return; }
    (m.doc || []).forEach(doc);
    (m.img || []).forEach(function(a){ pic(a[0], a[1], a[2]); });
  }

  // whatever link the pointer, finger or keyboard is actually on beats any guess baked in
  // at build time, and costs one document. On a card it also warms the large version of
  // the photograph already showing in the card: same srcset, the puppy page's own hint.
  function intent(e){
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || a.origin !== location.origin) return;
    if (a.pathname === location.pathname) return;
    if (/[.](pdf|zip|mp4)$/i.test(a.pathname)) return;   // a download or a video, not a navigation
    if (a.pathname.indexOf('/api/') === 0) return;   // an action (checkout), never warmed
    // A character class, not a backslash-escaped dot: this JS lives inside a plain
    // Python string, where that escape is invalid and warns on every build.
    doc(a.href);
    var hint = a.getAttribute('data-warm-sizes');
    if (hint){
      var im = a.querySelector('img[srcset]');
      if (im) pic(im.getAttribute('srcset'), hint);
    }
  }

  function start(){
    idle(manifest);
    ['pointerover', 'touchstart', 'focusin'].forEach(function(t){
      document.addEventListener(t, intent, {passive: true});
    });
  }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();


/* ---------- footer columns fold on a phone ----------
   At 390px wide the footer ran 905px. Our puppies and Before you visit fold
   behind their own headings below 900px, which is where .foot-grid already
   collapses to one column.

   Get in touch never folds: it carries the phone number, the email address and
   the service area, and contact details do not belong behind a tap. Neither does
   the brand block.

   Note for whoever edits this next: this file is GENERATED. The source is the JS
   constant in scripts/scaffold.py. Editing main.js directly is overwritten on
   the next build.
   The toggle and the panel are BUILT HERE rather than written into the pages,
   which carry only class="footer-col" to say which columns fold. The heading
   text is then written once, so renaming a column cannot leave the phone and the
   desktop disagreeing, and a footer whose script never loaded keeps plain
   headings with every link visible, because the elements that do the folding
   never come into being. Hiding links behind a control that cannot open them is
   the one failure this pattern must not have.

   Everything after the heading is moved into the panel, not cloned, so this
   block is identical on every site whether the links sit in a <ul> or as bare
   <a>, and any listener already bound to a footer link survives. */
(function () {
  var cols = document.querySelectorAll('.footer-col');
  var foot = document.querySelector('.site-foot');
  if (!cols.length || !foot) return;

  var CHEVRON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"' +
    ' focusable="false"><path d="M2 4.5L6 8.5L10 4.5" fill="none" stroke="currentColor"' +
    ' stroke-width="1.8" stroke-linecap="square"></path></svg>';

  Array.prototype.forEach.call(cols, function (col) {
    var heading = col.querySelector('h3, h4');
    if (!heading) return;

    var label = heading.textContent.trim();
    if (!label) return;
    var id = 'footer-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    var panel = document.createElement('div');
    panel.className = 'footer-col-panel';
    panel.id = id;
    var clip = document.createElement('div');
    var node = heading.nextSibling;
    while (node) { var next = node.nextSibling; clip.appendChild(node); node = next; }
    panel.appendChild(clip);
    col.appendChild(panel);

    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'footer-col-toggle';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', id);
    button.appendChild(document.createTextNode(label));
    button.insertAdjacentHTML('beforeend', CHEVRON);

    var text = document.createElement('span');
    text.className = 'footer-col-label';
    text.textContent = label;
    heading.textContent = '';
    heading.appendChild(text);
    heading.appendChild(button);

    button.addEventListener('click', function () {
      var open = !col.classList.contains('open');
      col.classList.toggle('open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  foot.classList.add('footer-accordion-ready');
})();
"""
JS = (JS.replace("__WHO__", "Hope raises the Munchkin Bernedoodles and Joy raises the Dobermans."
                 if SHOW_DOBERMANS else "Hope and Joy raise the puppies between them.")
        .replace("__PHONE_HREF__", PHONE_HREF)
        .replace("__PHONE__", PHONE_DISPLAY)
        .replace("__JOY_HREF__", JOY_PHONE_HREF)
        .replace("__JOY_PHONE__", JOY_PHONE_DISPLAY)
        .replace("__EMAIL__", EMAIL))

# sign.js: the signing page, Hope's link page and the PDF. A plain string for the same
# reason as JS and CSS, and kept out of main.js so ordinary pages never load it. The PDF
# library (vendor/jspdf.umd.min.js, jsPDF 2.5.1, MIT) is self-hosted and fetched only when
# someone asks for a PDF.
SIGN_JS = r"""// Bless Your Paws Puppies - health guarantee signing and PDF
(function(){
  var dataEl = document.getElementById('gdata');
  if (!dataEl) return;
  var G = JSON.parse(dataEl.textContent);
  function track(name, params){
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }
  function nowIndiana(){
    try {
      return new Date().toLocaleString('en-US', { timeZone: 'America/Indiana/Indianapolis',
        month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
        timeZoneName: 'short' });
    } catch (e) { return new Date().toString(); }
  }

  // ---- the PDF, built in the browser so nothing is stored anywhere but the family's device
  var libPromise = null;
  function loadLib(){
    if (libPromise) return libPromise;
    libPromise = new Promise(function(res, rej){
      var sc = document.createElement('script');
      sc.src = G.jspdf;
      sc.onload = function(){ res(window.jspdf.jsPDF); };
      sc.onerror = function(){ libPromise = null; rej(new Error('pdf library')); };
      document.head.appendChild(sc);
    });
    return libPromise;
  }
  function loadLogo(){
    return new Promise(function(res){
      var im = new Image();
      im.onload = function(){
        var w = 700, h = Math.round(im.naturalHeight * w / im.naturalWidth);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
        x.drawImage(im, 0, 0, w, h);
        res({ src: c.toDataURL('image/jpeg', 0.9), w: w, h: h });
      };
      im.onerror = function(){ res(null); };
      im.src = G.logo;
    });
  }
  // the PDF's built-in fonts are Latin-1, so curly quotes go straight
  function latin(t){ return String(t || '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"'); }

  function makePdf(info){
    return Promise.all([loadLib(), loadLogo()]).then(function(r){
      var JsPDF = r[0], logo = r[1];
      var doc = new JsPDF({ unit: 'pt', format: 'letter' });
      var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
      var M = 56, y = M;
      doc.setTextColor(34, 61, 44); doc.setDrawColor(34, 61, 44);
      function room(h){ if (y + h > H - M){ doc.addPage(); y = M + 10; } }
      function rich(runs, x0, width, size, lh){
        doc.setFontSize(size);
        var words = [];
        runs.forEach(function(run){
          latin(run[1]).split(/(\s+)/).forEach(function(w){ if (w) words.push([run[0], w]); });
        });
        // Lay the words out into lines first, then draw each line as whole strings of one
        // weight. Drawing word by word dropped spaces ("Yourpuppy") in the text layer.
        function measure(bold, t){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); return doc.getTextWidth(t); }
        var lines = [[]], used = 0;
        words.forEach(function(w){
          var line = lines[lines.length - 1];
          if (/^\s+$/.test(w[1])){ if (line.length) { line.push([w[0], ' ']); used += measure(w[0], ' '); } return; }
          var tw = measure(w[0], w[1]);
          if (used + tw > width && line.length){
            while (line.length && line[line.length - 1][1] === ' ') line.pop();
            line = []; lines.push(line); used = 0;
          }
          line.push(w); used += tw;
        });
        lines.forEach(function(line){
          room(lh);
          var x = x0, seg = '', bold = null;
          function flush(){
            if (!seg) return;
            doc.setFont('helvetica', bold ? 'bold' : 'normal');
            doc.text(seg, x, y); x += doc.getTextWidth(seg); seg = '';
          }
          line.forEach(function(w){
            if (w[0] !== bold){ flush(); bold = w[0]; }
            seg += w[1];
          });
          flush();
          y += lh;
        });
      }
      if (logo){
        var lw = 190, lh = lw * logo.h / logo.w;
        doc.addImage(logo.src, 'JPEG', (W - lw) / 2, y, lw, lh); y += lh + 18;
      }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
      var pup = info && info.puppy;
      doc.text(pup ? 'Health guarantee for ' + pup.name : 'Health guarantee', W / 2, y, { align: 'center' });
      y += 16;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(latin(G.contact), W / 2, y, { align: 'center' });
      y += 26;

      G.blocks.forEach(function(b){
        if (b[0] === 'h'){
          y += 6; room(40);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
          doc.text(latin(b[1][0][1]), M, y); y += 16;
        } else if (b[0] === 'li'){
          room(14); doc.circle(M + 4, y - 3.2, 1.6, 'F');
          rich(b[1], M + 14, W - 2 * M - 14, 10, 13.5); y += 3;
        } else {
          rich(b[1], M, W - 2 * M, 10, 13.5); y += 6;
        }
      });

      // ---- the signature block. Blank lines on a print copy, the family's entries on theirs.
      y += 8; room(250);
      doc.setLineWidth(0.6); doc.line(M, y, W - M, y); y += 22;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
      doc.text('Signed', M, y); y += 18;
      rich([[0, G.agree]], M, W - 2 * M, 10, 13.5); y += 8;
      function row(label, value){
        room(24);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
        doc.text(label, M, y);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5);
        if (value){
          var lines = doc.splitTextToSize(latin(value), W - 2 * M - 150);
          doc.text(lines, M + 150, y); y += 15 * lines.length + 5;
        } else {
          doc.setLineWidth(0.4); doc.line(M + 150, y + 2, W - M, y + 2); y += 24;
        }
      }
      var addr = info ? [info.street, [info.city, info.state].filter(Boolean).join(', ') + ' ' + (info.zip || '')].join('\n') : '';
      row('Puppy', pup ? pup.name + ' (' + pup.sex.toLowerCase() + ', ' + pup.color.toLowerCase() + ')' : '');
      row('Buyer name', info ? info.name : '');
      row('Address', addr);
      if (!info) row('', '');
      row('Phone', info ? info.phone : '');
      row('Email', info ? info.email : '');
      row('Told to me before purchase', info ? (info.disclosed || 'Nothing entered') : '');
      if (!info) row('', '');
      y += 10; room(60);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
      doc.text('Buyer signature', M, y);
      if (info){
        doc.setFont('times', 'italic'); doc.setFontSize(20);
        doc.text(latin(info.signature), M + 150, y);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
        y += 14;
        doc.text('Signed electronically on ' + latin(info.when), M + 150, y);
        y += 26;
      } else {
        doc.setLineWidth(0.4); doc.line(M + 150, y + 2, W - M - 140, y + 2);
        doc.text('Date', W - M - 128, y); doc.line(W - M - 100, y + 2, W - M, y + 2);
        y += 34;
      }
      room(30);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
      doc.text('Breeder signature', M, y);
      doc.setLineWidth(0.4); doc.line(M + 150, y + 2, W - M - 140, y + 2);
      doc.text('Date', W - M - 128, y); doc.line(W - M - 100, y + 2, W - M, y + 2);

      // a footer on every page, so the signature page is plainly part of the same document
      var total = doc.getNumberOfPages();
      for (var pg = 1; pg <= total; pg++){
        doc.setPage(pg);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
        doc.text('Bless Your Paws Puppies health guarantee' + (pup ? ' for ' + pup.name : '')
          + ', page ' + pg + ' of ' + total, W / 2, H - 30, { align: 'center' });
      }

      var name = 'Bless Your Paws health guarantee'
        + (pup ? ' - ' + pup.name : ' - blank')
        + (info && info.name ? ' - ' + info.name : '') + '.pdf';
      doc.save(name.replace(/[\\/:*?"<>|]/g, ''));
    });
  }
  function pdfButton(btn, getInfo){
    btn.addEventListener('click', function(){
      var said = btn.textContent;
      btn.disabled = true; btn.textContent = 'Preparing the PDF...';
      makePdf(getInfo()).then(function(){
        btn.disabled = false; btn.textContent = said;
      }).catch(function(){
        btn.disabled = false;
        btn.textContent = 'That did not work. Please try again.';
        setTimeout(function(){ btn.textContent = said; }, 3000);
      });
    });
  }
  document.querySelectorAll('[data-blank-pdf]').forEach(function(b){
    pdfButton(b, function(){ return null; });
  });

  // ---- the signing page
  var form = document.querySelector('form[data-sign]');
  if (form){
    var sel = form.querySelector('#gpup');
    var want = '';
    try { want = (new URLSearchParams(location.search).get('puppy') || '').toLowerCase(); } catch (e) {}
    if (want && G.puppies[want]) sel.value = want;
    var title = document.getElementById('gtitle');
    function showPup(){
      var slug = sel.value;
      document.querySelectorAll('[data-pupcard]').forEach(function(c){
        c.hidden = c.getAttribute('data-pupcard') !== slug;
        // the cards start hidden and lazy, so only the one shown downloads, and it eagerly
        var im = c.querySelector('img');
        if (!c.hidden && im) im.loading = 'eager';
      });
      title.textContent = G.puppies[slug] ? 'Health guarantee for ' + G.puppies[slug].name
        : 'Sign your health guarantee';
    }
    sel.addEventListener('change', showPup);
    showPup();

    var msg = form.querySelector('.guard-msg');
    var signed = null;
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]');
      var said = btn.textContent;
      var fd = new FormData(form);
      var slug = sel.value, pup = G.puppies[slug];
      var when = nowIndiana();
      fd.set('puppy', pup ? pup.name : slug);
      fd.append('Signed (Indiana time)', when);
      fd.append('_subject', 'Signed health guarantee: ' + (pup ? pup.name : '') + ', ' + fd.get('name'));
      fd.append('guarantee_text', G.plain);
      btn.disabled = true; btn.textContent = 'Signing...';
      msg.classList.remove('show', 'is-error');
      fetch(form.action, { method: 'POST', body: fd, headers: { Accept: 'application/json' } })
        .then(function(r){
          if (!r.ok) throw new Error('send');
          track('guarantee_signed', { puppy: slug });
          signed = { puppy: pup, name: fd.get('name'), email: fd.get('email'),
            phone: fd.get('phone'), street: fd.get('address_street'),
            city: fd.get('address_city'), state: fd.get('address_state'),
            zip: fd.get('address_zip'), disclosed: (fd.get('disclosed') || '').trim(),
            signature: fd.get('signature'), when: when };
          form.hidden = true;
          var done = document.getElementById('gdone');
          done.hidden = false;
          done.focus();
          done.scrollIntoView({ block: 'start' });
        })
        .catch(function(){
          btn.disabled = false; btn.textContent = said;
          msg.textContent = 'That did not go through. Please try again, or call or text Hope at '
            + G.phone + '.';
          msg.classList.add('show', 'is-error');
        });
    });
    pdfButton(document.getElementById('gdownload'), function(){ return signed; });
  }

  // ---- Hope's link page: copy a family's link
  document.querySelectorAll('[data-copy]').forEach(function(b){
    b.addEventListener('click', function(){
      var text = b.getAttribute('data-copy'), said = b.textContent;
      function ok(){ b.textContent = 'Copied'; setTimeout(function(){ b.textContent = said; }, 1800); }
      function fallback(){
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'absolute';
        ta.style.left = '-9999px'; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); ok(); } catch (e) {}
        ta.remove();
      }
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(text).then(ok, fallback);
      else fallback();
    });
  });
})();
"""

CSS += """
/* ---------- health guarantee: signing page and Hope's link page (2026-10-15) ---------- */
.gterms{border:1px solid var(--sage-light);border-radius:4px;background:var(--paper-raise);
  padding:1.1rem 1.3rem;margin:1.25rem 0 1.75rem}
.gterms>:first-child{margin-top:0}
.gterms>:last-child{margin-bottom:0}
.sign-pup{display:flex;gap:1rem;align-items:center;margin:0 0 1.1rem}
.sign-pup[hidden]{display:none}
.sign-pup img{width:96px;height:96px;object-fit:cover;border-radius:4px;flex:none}
.sig-input{font-family:var(--serif);font-style:italic;font-size:1.35rem}
.sign-done{background:var(--pink-pale);border-radius:4px;padding:1.2rem 1.3rem;margin:1.5rem 0}
.sign-done[hidden]{display:none}
.sign-done>:first-child{margin-top:0}
.linklike{background:none;border:0;padding:0;font:inherit;color:var(--forest);
  text-decoration:underline;cursor:pointer}
.glinks{display:grid;gap:.8rem;margin:1.5rem 0}
.glink{display:grid;grid-template-columns:72px minmax(0,1fr) auto;gap:.6rem 1rem;
  align-items:center;border:1px solid var(--sage-light);border-radius:4px;padding:.75rem;
  background:var(--paper-raise)}
.glink img{width:72px;height:72px;object-fit:cover;border-radius:4px}
.glink-body{min-width:0;display:flex;flex-direction:column;gap:.1rem}
.glink-url{font-size:.82rem;color:var(--sage-deep);overflow-wrap:anywhere}
.glink-actions{display:flex;gap:.5rem;flex-wrap:wrap;justify-content:flex-end}
.glink-actions .btn{flex:1 1 auto;justify-content:center}
@media (max-width:700px){
  .glink{grid-template-columns:72px minmax(0,1fr)}
  .glink-actions{grid-column:1/-1;justify-content:stretch;flex-wrap:nowrap}
  .glink-actions .btn{flex:1 1 0;padding-inline:.4rem;font-size:.92rem;min-width:0}
}
"""

SPRIG = ('<svg class="sprig" width="72" height="25" viewBox="0 0 40 14" aria-hidden="true">'
 '<g fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round">'
 '<path d="M2 7h36"/>'
 '<path d="M14 7c0-3 2.5-4.5 5-4.5C19 5.5 16.5 7 14 7z" fill="currentColor" stroke="none" opacity=".55"/>'
 '<path d="M14 7c0 3 2.5 4.5 5 4.5C19 8.5 16.5 7 14 7z" fill="currentColor" stroke="none" opacity=".35"/>'
 '<path d="M23 7c0-2.4 2-3.6 4-3.6C27 5.8 25 7 23 7z" fill="currentColor" stroke="none" opacity=".45"/>'
 '<circle cx="34" cy="7" r="1.6" fill="currentColor" stroke="none" opacity=".6"/></g></svg>')

NAV = f"""<nav class="nav" aria-label="Main">
  <a href="puppies.html">Puppies</a>
  <a href="{'munchkin-bernedoodles.html' if SHOW_DOBERMANS else 'what-is-a-munchkin-bernedoodle.html'}">{'Bernedoodles' if SHOW_DOBERMANS else 'Breed Guide'}</a>
{dob('  <a href="dobermans.html">Dobermans</a>')}
  <a href="parents.html">Parents</a>
  <a href="gallery.html">Gallery</a>
  <a href="about.html">About</a>
  <a href="process.html">How It Works</a>
  <a href="contact.html">Contact</a>
  <a class="nav-cta" href="waitlist.html">Join the Waitlist</a>
</nav>"""

def header():
    return f"""<header class="site-head"><div class="wrap head-row">
  <a class="brand" href="index.html" aria-label="Bless Your Paws Puppies, home">
    <img src="img/brand/logo-primary-168.png{asset_v('img/brand/logo-primary-168.png')}"
      srcset="img/brand/logo-primary-60.png{asset_v('img/brand/logo-primary-60.png')} 202w, img/brand/logo-primary-84.png{asset_v('img/brand/logo-primary-84.png')} 283w, img/brand/logo-primary-120.png{asset_v('img/brand/logo-primary-120.png')} 404w, img/brand/logo-primary-168.png{asset_v('img/brand/logo-primary-168.png')} 566w"
      sizes="(max-width:900px) 145px, 190px"
      alt="Bless Your Paws Puppies" width="1596" height="474" decoding="async">
  </a>
  <button class="nav-toggle" aria-expanded="false" aria-label="Open menu">Menu</button>
  {NAV}
</div></header>"""

def footer():
    return f"""<footer class="site-foot"><div class="wrap">
  <div class="foot-top">
    <div class="foot-brand">
      <img src="img/brand/mark-paw-heart-168.png{asset_v('img/brand/mark-paw-heart-168.png')}" alt="" width="168" height="168" loading="lazy" decoding="async">
      <span><span class="fb-name">Bless Your Paws</span>
        <span class="fb-sub">Puppies</span></span>
    </div>
    <div class="foot-grid">
      <div class="footer-col"><h3>Our puppies</h3><ul>
        <li><a href="puppies.html">All available puppies</a></li>
        <li><a href="{'munchkin-bernedoodles.html' if SHOW_DOBERMANS else 'puppies.html'}">Munchkin Bernedoodles</a></li>{"".join(f"""
        <li><a href="{listing(b)}.html">{b['plural']}{'' if b in OTHER_BREEDS else ', coming soon'}</a></li>""" for b in OTHER_BREEDS + COMING_BREEDS)}
{dob('        <li><a href="dobermans.html">Doberman Pinschers</a></li>')}
        <li><a href="what-is-a-munchkin-bernedoodle.html">What is a Munchkin Bernedoodle?</a></li>
        <li><a href="gallery.html">Photo gallery</a></li>
        <li><a href="reviews.html">Reviews</a></li>
      </ul></div>
      <div class="footer-col"><h3>Before you visit</h3><ul>
        <li><a href="process.html">How it works</a></li>
        <li><a href="parents.html">The parents and their health</a></li>
        <li><a href="about.html">About Hope and Joy</a></li>
        <li><a href="waitlist.html">Join the waitlist</a></li>
        <li><a href="health-guarantee.html">Health guarantee</a></li>
        <li><a href="purchase-agreement.html">Purchase agreement</a></li>
      </ul></div>
      <div><h3>Get in touch</h3><ul>
        <li>{'Hope, Munchkin Bernedoodles' if SHOW_DOBERMANS else 'Hope'}<br><a href="{PHONE_HREF}">{PHONE_DISPLAY}</a></li>
{dob('        <li>Joy, Dobermans<br><a href=' + chr(34) + JOY_PHONE_HREF + chr(34) + '>' + JOY_PHONE_DISPLAY + '</a></li>')}
        <li><a href="mailto:{EMAIL}">{EMAIL}</a></li>
        <li>{AREA}</li>
        <li class="fine">Visits by appointment. Our location is shared once your
          visit is scheduled.</li>
      </ul></div>
    </div>
  </div>
  <div class="foot-legal">
    <span>&copy; 2026 Bless Your Paws Puppies. Site by <a href="https://harperstudio.co/">Harper Studio</a>.</span>
    <span><a href="privacy-policy.html">Privacy</a></span>
  </div>
</div></footer>"""

# Every path page() writes, in the order it wrote them. The sitemap is built from this
# rather than from a directory listing, because a glob picks up hand-written files too.
GENERATED = []

def pretty_path(path):
    """"puppies.html" -> "puppies", and "index.html" -> "" (the site root)."""
    return "" if path == "index.html" else path[:-5] if path.endswith(".html") else path

def prettify_links(text):
    """Rewrite bare .html hrefs to the extensionless form Cloudflare Pages serves.

    Applied to finished output rather than threaded through every template, because the
    links are spread across dozens of f-strings, the nav, the footer, the Doberman-flag
    blocks and main.js. One pass over the result cannot miss one.

    Only BARE filenames match, so `records/troy-...pdf`, `img/...`, `fonts/...` and any
    absolute URL are untouched: the pattern allows no slash and no dot inside the name.
    """
    text = text.replace('href="index.html"', 'href="/"')
    # the optional group carries a query string through: apply.html?puppy=x -> apply?puppy=x
    text = re.sub(r'href="([a-z0-9-]+)\.html(\?[^"]*)?"',
                  lambda m: 'href="%s%s"' % (m.group(1), m.group(2) or ""), text)
    # And the same links with ESCAPED quotes, which is how they appear inside JSON-LD
    # strings. The FAQPage answers carry markup, so href=\"parents.html\" never matched
    # the pattern above and shipped a .html link inside structured data.
    return re.sub(r'href=\\"([a-z0-9-]+)\.html(\?[^"\\]*)?\\"',
                  lambda m: 'href=\\"%s%s\\"' % (m.group(1), m.group(2) or ""), text)

def breadcrumb_ld(path, title):
    """Home -> this page, as a BreadcrumbList.

    Emitted from page() for every page that does not already supply one, so a page added
    later cannot quietly ship without it. The puppy pages build their own deeper trail
    from their visible crumb and are left alone by the guard in page().

    The label is the title with the brand suffix removed, which keeps the crumb and the
    title from drifting apart. index.html is the root of the trail rather than a step in
    it, and 404.html is not a place in the hierarchy at all, so neither gets one.
    """
    if path in ("index.html", "404.html"):
        return ""
    label = title.split(" | ")[0].strip()
    items = [("Bless Your Paws Puppies", ""), (label, path)]
    return json.dumps({"@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name,
             "item": f"{BASE}/" + (href[:-5] if href.endswith(".html") else href)}
            for i, (name, href) in enumerate(items)]})

def page(path, title, desc, body, extra_head="", og_image="img/og-card.png"):
    # og_image defaults to the site card. A page with its own photograph should pass
    # it: this was hardcoded to the card everywhere, so every shared puppy showed the
    # same generic picture.
    _ogw, _ogh = img_wh(og_image)
    # a JSON island rather than inline script, so there is nothing to escape and no
    # execution here at all: main.js reads it if it is present and does nothing if not
    warm = warm_for(path)
    warm_tag = ("" if not warm else '<script type="application/json" id="warm">'
                + json.dumps(warm, separators=(",", ":")) + "</script>\n")
    # Breadcrumbs for every page that does not bring its own. The puppy pages pass a
    # three-level trail built from their visible crumb, so the guard checks rather than
    # overwrites.
    if "BreadcrumbList" not in extra_head:
        _crumb = breadcrumb_ld(path, title)
        if _crumb:
            extra_head += f'<script type="application/ld+json">{_crumb}</script>\n'

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
{ROBOTS_META}<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{BASE}/{pretty_path(path)}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{BASE}/{og_image}">
<meta property="og:image:width" content="{_ogw}">
<meta property="og:image:height" content="{_ogh}">
<meta property="og:image:alt" content="{title}">
<meta property="og:url" content="{BASE}/{pretty_path(path)}">
<meta property="og:site_name" content="Bless Your Paws Puppies">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.ico?v={V}" sizes="any">
<link rel="icon" href="img/favicon.png?v={V}" type="image/png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png?v={V}">
<link rel="preload" href="fonts/lora-variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/mulish-variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css?v={V}">
{GA_SNIPPET}{extra_head}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
{header()}
<main id="main">
{body}
</main>
{footer()}
{warm_tag}<script src="main.js?v={V}" defer></script>
</body>
</html>
"""
    assert "—" not in html, f"em dash slipped into {path}"
    open(path, "w", encoding="utf-8").write(prettify_links(html))
    GENERATED.append(path)

def video_slide(slug, name):
    """The video as the carousel's first slide: a poster link that main.js swaps for a
    <video> on the tap, and its thumbnail. ("", "") when the puppy has no video. Without
    JavaScript the link opens the file itself. The poster is the page's first image, so it
    loads at once; the video loads only on the tap."""
    own = PUP.get(slug, {}).get("video")   # added in the editor, served from R2 (worker/video.js)
    stem = PUPPY_VIDEOS.get(slug)
    if own:
        mp4, poster, small = f"/video/{own}.mp4", f"/video/{own}.jpg", f"/video/{own}.jpg"
        sets, dims = "", 'width="1080" height="720"'
    elif stem:
        d = f"img/video/{stem}"
        mp4 = f"{d}.mp4{asset_v(d + '.mp4')}"
        poster = f"{d}-poster.jpg{asset_v(d + '-poster.jpg')}"
        small = f"{d}-poster-640.webp{asset_v(d + '-poster-640.webp')}"
        sets = (f'srcset="{small} 640w, {d}-poster-1280.webp{asset_v(d + "-poster-1280.webp")} 1280w" '
                f'sizes="{PUPPY_HERO_SIZES}" ')
        dims = 'width="1280" height="720"'
    else:
        return "", ""
    slide = (f'        <a class="video-tap is-on" href="{mp4}" data-puppy="{slug}" '
             f'aria-label="Play a video of {name}, no sound">'
             f'<img src="{poster}" {sets}{dims} alt="" fetchpriority="high" decoding="sync">'
             f'<span class="play" aria-hidden="true"></span></a>')
    thumb = (f'        <button aria-current="true" aria-label="Video" class="vthumb">'
             f'<img src="{small}" alt="" loading="lazy">'
             f'<span class="play" aria-hidden="true"></span></button>')
    return slide, thumb

@functools.lru_cache(maxsize=None)
def asset_v(path):
    """?v= for one asset, from its own bytes. Empty string if the file is missing."""
    try:
        with open(path, "rb") as fh:
            return "?v=" + hashlib.md5(fh.read()).hexdigest()[:8]
    except OSError:
        return ""

@functools.lru_cache(maxsize=None)
def img_wh(path, fallback=(1200, 630)):
    """(width, height) for one image, read from the file.

    og:image:width and height must be TRUE or they are worse than absent: a scraper that
    trusts wrong numbers lays the card out wrong. Reading them from the file means they
    cannot drift when a photograph is replaced, the same reasoning as img_ar below.
    """
    try:
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    except Exception:
        return fallback

def img_ar(path, fallback="1024/474"):
    """`aspect-ratio` for one image, read from the image itself.

    This was hardcoded as 1024/474, the pixel dimensions of whichever litter photo
    happened to be in the repo when the rule was written. Swapping in a photograph of a
    different shape left the CSS cropping 23% off the new one's height, which is exactly
    what `.keep-wide` exists to prevent: its whole job is keeping the litter photo's own
    ratio so no puppy is cropped out of the row. A ratio hardcoded from a file is a second
    copy of that file's dimensions, and this repo's recurring bug is a fact fixed in one
    place surviving in a quieter one. Read it from the file and it cannot drift again.
    """
    try:
        from PIL import Image
        with Image.open(path) as im:
            return "%d/%d" % im.size
    except Exception:
        return fallback

KEEP_WIDE_AR = img_ar(f"img/puppies/{LITTER_STEM}.jpg")

def srcset_for(stem):
    """The srcset string for one stem, or "" if it has no derivatives.

    Split out of img_tag because the cache-warming manifest has to name exactly the same
    candidate URLs the next page will ask for. Two spellings of the same srcset would
    warm one URL and then request another, which looks like it works and does nothing.
    """
    # only reference widths that were actually generated: a narrow original has no
    # 1600px derivative, and a srcset entry pointing at a missing file is a 404.
    have = sorted(int(m.group(1)) for m in
                  (re.match(rf"{re.escape(stem)}-(\d+)\.webp$", os.path.basename(f))
                   for f in glob.glob(f"img/r/{stem}-*.webp")) if m)
    return ", ".join(f"img/r/{stem}-{w}.webp{asset_v(f'img/r/{stem}-{w}.webp')} {w}w"
                     for w in have)

# Where the face is in a photo, set by the owner (2026-12-25): {stem: [x, y]} on a puppy and
# [x, y] on a parent, in whole percents. A photo nobody set keeps the stylesheet's own crop.
FOCUS = {stem: at for p in PUPPIES for stem, at in p.get("focus", {}).items()}
FOCUS.update({a["photo"]: a["focus"] for a in ADULTS.values() if a.get("focus") and a["photo"]})

def img_tag(stem, folder="puppies", cls="", alt="", lazy=True, hidden=False,
            sizes="(max-width:900px) 94vw, 58vw", priority=False):
    q = chr(34)
    parts = ["<img"]
    if hidden: parts.append("hidden")
    if cls: parts.append(f"class={q}{cls}{q}")
    ss = srcset_for(stem)
    if ss:
        parts.append("srcset=" + q + ss + q)
    parts.append(f'sizes={q}{sizes}{q}')
    parts.append(f'src={q}img/{folder}/{stem}.jpg'
                 f'{asset_v(f"img/{folder}/{stem}.jpg")}{q}')
    parts.append(f'alt={q}{alt}{q}')
    if stem in FOCUS:
        parts.append("style=%sobject-position:%d%% %d%%%s" % (q, *FOCUS[stem], q))
    if priority:
        # the largest-contentful candidate: eager, and flagged so the browser fetches it
        # ahead of the other images competing for the same connection
        parts.append(f'fetchpriority={q}high{q}')
        parts.append(f'decoding={q}sync{q}')
    if lazy and not priority: parts.append(f'loading={q}lazy{q}')
    return " ".join(parts) + ">"

def desktop_only_img(stem, folder="puppies", cls="", alt="",
                     sizes="(max-width:900px) 94vw, 58vw", priority=True):
    """A photo that CSS hides below 901px, emitted so a phone never downloads it.

    `display:none` does NOT prevent a fetch. The browser runs image selection whatever
    the element's rendering, so puppies.html was pulling a 52KB hero at
    fetchpriority=high on a 390px screen and then hiding it. Measured, not assumed.

    Inside a <picture> the rules are different. The two <source>s hold every candidate
    and are gated on the same 901px the CSS uses, and the <img> deliberately carries no
    src and no srcset, so below that width there is nothing to select and nothing is
    requested. Above it a source matches and the image loads eagerly, which it must,
    because on a desktop this is the largest-contentful element.

    The jpg keeps its own source rather than being dropped, so a desktop browser with no
    webp support still gets the picture, exactly as it did from img_tag.

    The media query and the `.hide-mobile` breakpoint have to stay in step. If one moves,
    move the other, or the photo becomes either invisible or un-downloadable.
    """
    q = chr(34)
    ss = srcset_for(stem)
    jpg = f"img/{folder}/{stem}.jpg{asset_v(f'img/{folder}/{stem}.jpg')}"
    # The EXACT complement of the .hide-mobile query, not "(min-width:901px)". Those
    # two leave a sliver between 900px and 901px, reachable by zoom or display scaling,
    # where the CSS shows the image and no source matches it: visible and unloadable at
    # the same time. "not all and (max-width:900px)" is true precisely when the CSS rule
    # is false, so the two cannot disagree. If the breakpoint moves, move both.
    mq = "not all and (max-width:900px)"
    out = [f"<picture class={q}{cls}{q}>"]
    if ss:
        out.append(f'<source media={q}{mq}{q} srcset={q}{ss}{q} '
                   f'sizes={q}{sizes}{q} type={q}image/webp{q}>')
    out.append(f'<source media={q}{mq}{q} srcset={q}{jpg}{q}>')
    # priority=False for a photo below the fold. The helper's first caller was a page's
    # LCP hero, so high was right there and wrong for anything further down.
    out.append(f'<img alt={q}{alt}{q} '
               + (f'fetchpriority={q}high{q} decoding={q}sync{q}'
                  if priority else f'loading={q}lazy{q} decoding={q}async{q}')
               + '>')
    out.append("</picture>")
    return "".join(out)

def dob_carrier_section_html():
    """Reading-a-genetic-panel section. Entirely about Mira's panel and illustrated with
    a Doberman puppy, so it goes when the Doberman line goes. This is where Troy's
    Wisdom Panel belongs once Hope has decided how she wants it presented."""
    return dob('<section class="band-pink band-tight"><div class="wrap">'
      '<div class="grid-2 narrow-right hic hic-flip">'
      '<div class="col-title hic-head"><p class="eyebrow">Reading a genetic panel</p>'
      '<h2>What a carrier result actually means</h2></div>'
      + img_tag('griffin-01', cls='framed hic-photo',
                alt='Griffin, a black and rust Doberman Pinscher puppy')
      + '<div class="hic-copy">'
        "<p>Mira's panel comes back clear on everything tested except one condition, "
        'where she is a carrier. A carrier has one copy of a variant and is not affected '
        'by it herself. Carriers are bred to clear partners so that no puppy can be '
        'affected, which is exactly how she is paired.</p>'
        '<p>An OFA heart exam is a cardiac screening performed by a veterinarian and '
        'registered with the Orthopedic Foundation for Animals. Mira has been screened '
        'by EKG and holter, and her eyes are tested too.</p>'
        '<p class="fine">Do not take our word for any of it. Scan the QR beside her, or '
        'follow the links, and read the records yourself.</p>'
        '</div></div></div></section>')

def dob_meet_card_html():
    return dob('<div>'
      + img_tag('malcolm-02', cls='framed',
                alt='Malcolm, a black and rust Doberman Pinscher puppy')
      + '<h3 style="margin-top:1rem">Doberman Pinschers</h3>'
        '<p class="fine">AKC registered, loyal, and ready to go home now.'
        '<span class="own-line"><a href="dobermans.html">See the litter</a>.</span></p>'
        '</div>')

def dog_row(stem, name, breed, reg, story, health, links, qr=None, qr_num=None, ours=True,
            first=False):
    """Full-width dog row: big photo, story, a testing block with the real records
    linked, and a QR to the OFA page. Mirrors the Kingdom Family Companions pattern."""
    hp = "".join("<p><strong>%s</strong> %s</p>" % (k, v) for k, v in health)
    btns = "".join(
      '<a class="btn btn-ghost" href="%s%s" target="_blank" rel="noopener">%s</a>'
      % (u, asset_v(u) if not u.startswith("http") else "", t)
      for t, u in links)
    if qr:
        qrfig = ('<figure class="health-qr">'
                 '<img src="img/%s" alt="QR code linking to %s\u2019s OFA record %s" '
                 'width="132" height="132" loading="lazy">'
                 '<figcaption>Scan for OFA<br>%s</figcaption></figure>' % (qr, name, qr_num, qr_num))
        hcls = "health"
    else:
        qrfig, hcls = "", "health no-qr"
    # Reserve the registered-name line even when a dog has no registered name. Measured:
    # Troy has one and Bip Finch does not, which put the two facts blocks 44px out of step
    # in the side-by-side pair (28px line plus its 16px margin). Everything above it was
    # already aligned to the pixel. The spacer is aria-hidden so it is not announced.
    reg_html = ('<p class="reg-name">%s</p>' % reg if reg
                else '<p class="reg-name" aria-hidden="true">&nbsp;</p>')
    return ('<article class="dogrow">'
      + (img_tag(stem, folder="dogs", cls="dog-photo",
                lazy=not first, priority=first,
                alt="%s, %s" % (name, f"our {breed}" if ours else a_an(breed)),
                sizes="(max-width:900px) 94vw, 56vw") if stem else "")
      + '<div>'
        '<p class="dog-kicker">' + breed + '</p>'
        '<h2 class="h3">' + name + '</h2>' + reg_html
      + '<p>' + story + '</p>'
      # A dog added in the editor has no health lines until a record is in.
      + ('<div class="' + hcls + '"><div class="health-copy">' + hp
         + '<div class="health-btns">' + btns + '</div></div>' + qrfig + '</div>' if hp or btns else '')
      + '</div></article>')

def parent_card(stem, name, role, breed, facts, note="", ours=True):
    """Parent card with a labelled role, breed line, and facts table. Replaces the
    run-on sentence that read badly under the photos."""
    rows = "".join('<li><span class="k">%s</span><span class="v">%s</span></li>' % (k, v)
                   for k, v in facts)
    if not stem:
        img = ""   # a parent added before there is a photo
    elif stem.endswith(".svg"):
        img = '<img src="img/placeholder/%s" alt="Photo of %s coming soon">' % (stem, name)
    else:
        # Measured 2026-09-24: two cards in .parent-grid render ~631px at 1440 and ~414px at
        # 1100. The img_tag default (58vw) fetched a file a third larger than needed.
        img = img_tag(stem, folder="dogs", alt="%s, %s" % (name, f"our {breed}" if ours else a_an(breed)),
                      sizes="(max-width:900px) 94vw, 44vw")
    note_html = '<p class="fine" style="margin:.6rem 0 0">%s</p>' % note if note else ""
    return ('<article class="packet parent">' + img +
      '<div class="packet-body">'
      '<p class="dogmeta">' + role + '</p>'
      '<p class="packet-name">' + name + '</p>'
      '<p class="packet-meta">' + breed + '</p>'
      '<ul class="facts" style="margin-top:.6rem;margin-bottom:0">' + rows + '</ul>'
      + note_html + '</div></article>')

def ent(t):
    """Curly quotes as the entities the hand-written pages use, so text typed in the editor
    renders the same bytes as text written here."""
    return (t.replace("\u2019", "&rsquo;").replace("\u2018", "&lsquo;")
             .replace("\u201c", "&ldquo;").replace("\u201d", "&rdquo;"))

def adult_card(slug):
    a = ADULTS[slug]
    if a.get("status") == "hidden":
        return ""
    return parent_card(a["photo"], a["name"], a["role"], a["card_breed"],
                       [(k, ent(v)) for k, v in a["facts"]], ours=not a.get("outside_stud"))

def litter_parents(litter):
    """The two parent cards for one litter, dam first."""
    return adult_card(litter["dam"]) + adult_card(litter["sire"])

def parents_of(litters):
    """The parent cards for several litters, newest first, each dog once."""
    seen = []
    for lt in reversed(litters):
        seen += [a for a in (lt["dam"], lt["sire"]) if a not in seen]
    return "".join(adult_card(a) for a in seen)

def fits_a_breed(a):
    """Whether this dog's breed is one side of a breed on the site. "Bernedoodle" and "Mini Multi
    Gen Bernedoodle" are the same side, as in the editor (admin/public/rules.js, sameBreed)."""
    w = lambda t: " ".join(re.sub(r"[^a-z0-9]+", " ", t.lower()).split())
    same = lambda x, y: x == y or x.endswith(" " + y) or y.endswith(" " + x)
    return any(same(w(a["breed"]), w(m)) for b in ACTIVE_BREEDS for m in (b["mix"] or [b["name"]]))

def listed_adults():
    """Who parents.html shows, in data order. Active dogs, except one whose litters are all of
    a hidden breed. A retired dog stays while a litter of theirs is on the site. One added in
    the editor waits for a photo and a few sentences, and until its first litter it also waits
    for a breed on the site that it could be a parent of."""
    out = []
    for a in ADULTS.values():
        if not (a["photo"] and a["story"]):
            continue
        theirs = [l for l in LITTERS if a["slug"] in (l["dam"], l["sire"])]
        status = a.get("status", "active")
        if status == "active" and (
                any(breed_of(l)["status"] != "hidden" for l in theirs) if theirs else fits_a_breed(a)):
            out.append(a)
        elif status == "retired" and any(l in SHOWN_LITTERS for l in theirs):
            out.append(a)
    return out

def adult_rows():
    """The full parent rows on parents.html."""
    out = []
    for k, a in enumerate(listed_adults()):
        out.append(dog_row(a["photo"], a["name"], a["breed"],
                           ent(a["registered_name"]) if a["registered_name"] else None,
                           ent(a["story"]),
                           [(h, ent(v)) for h, v in a["health"]],
                           [(t, u) for t, u in a["records"]], first=(k == 0),
                           ours=not a.get("outside_stud")))
    return "".join(out)

# measured against the real .pgrid tracks rather than guessed: 289px at 1440, 321 in the
# gallery, so the old "45vw" was more than double the truth
# measured, per column ratio, at 1440
PHOTO_WIDE   = "(max-width:900px) 94vw, 58vw"   # narrow-left: photo in the 1.30fr column
PHOTO_LEAN   = "(max-width:900px) 94vw, 46vw"   # lean-left
PHOTO_NARROW = "(max-width:900px) 94vw, 29vw"   # UNUSED since 2026-09-23. Measured: a hic photo
# renders ~842px at 1440 whether narrow-left or narrow-right + hic-flip, because the flip
# moves the photo into the wide column. Use PHOTO_WIDE for every .hic-photo.

CARD_SIZES = ("(max-width:460px) 92vw, (max-width:760px) 46vw, "
              "(max-width:1100px) 30vw, 22vw")
# the first carousel slide on a puppy page. Named because the cache warmer has to request
# the candidate that page will pick, and a different hint picks a different file.
PUPPY_HERO_SIZES = "(max-width:900px) 94vw, 52vw"

def warm_for(path):
    """URLs worth fetching quietly once `path` has finished loading, or None.

    Read this as a bet on where the visitor goes next, and keep the bet small. Documents
    are nearly free, a few KB of HTML each. Photographs are not, so only two pages warm
    any: the home page, because almost everyone opens the puppies page from it, and it is
    the one page where we know the next step. Everywhere else the pointer tells us more
    than a guess can, and main.js warms whatever link it is actually on.

    Entries are [srcset, sizes] or [srcset, sizes, media]. The media condition exists
    because puppies.html only downloads its hero above 901px now, and warming it on a
    phone would put back exactly the wasted 52KB that desktop_only_img just removed.

    The sizes hint must be the one the DESTINATION page uses, not this one's. A different
    hint picks a different file off the same srcset, and then the warm request and the
    real request are two different URLs: the visit pays twice and feels no faster.
    """
    if path == "index.html":
        cards = [[srcset_for(page_lead(sl)), CARD_SIZES] for sl, *_ in list(PUBLISHED) + D_LIST]
        return {"doc": [pretty_path("puppies.html") or "/"],
                # The puppies page's largest-contentful element, desktop only. Keep
                # this stem in step with the hero in PUPPIES_INTRO: it was jericho-01
                # until the litter photo took that slot, and warming the stale stem cost
                # 52KB on every home-page visit while never warming the real hero.
                "img": [[srcset_for(LITTER_STEM), PHOTO_WIDE, "(min-width:901px)"]]
                       + [c for c in cards if c[0]]}
    if path == "puppies.html":
        return {"doc": ["what-is-a-munchkin-bernedoodle", "contact"]}
    if path.startswith("puppy-"):
        # whoever reads a whole puppy page is deciding, and both next steps are forms
        return {"doc": ["contact", "waitlist"]}
    if path == "what-is-a-munchkin-bernedoodle.html":
        return {"doc": ["puppies"]}
    return None

def card(slug, name, sex, colour, price, breed, first=False):
    if slug in PUP:
        price, breed = puppy_money(slug)["price"], pup_breed(slug)["name"]
    # an adopted puppy shows no price: she is not for sale, and a price beside "Adopted!"
    # invites the question of whether she still is
    adopted = slug in ADOPTED
    reserved = slug in RESERVED
    left = "" if (adopted or reserved) else f'<span class="price">${price:,}</span>'
    badge = ('<span class="status status-adopted">Adopted!</span>' if adopted
             else '<span class="status status-reserved">Reserved</span>' if reserved
             else '<span class="status">Available</span>')
    return f"""<a class="packet-link{' is-adopted' if adopted else ' is-reserved' if reserved else ''}" href="puppy-{slug}.html" data-warm-sizes="{PUPPY_HERO_SIZES}"><article class="packet">
  {img_tag(page_lead(slug), alt=f'{name}, {a_an(colour.lower())} {breed} puppy', sizes=CARD_SIZES,
           lazy=not first, priority=first)}
  <div class="packet-body">
    <p class="packet-name">{name}</p>
    <p class="packet-meta">{sex} &middot; {colour}</p>
    <div class="packet-row">{left}{badge}</div>
  </div>
</article></a>"""

def share_row(name, path, img):
    # pretty_path first: these URLs land inside query strings (?u=..., ?text=...), where
    # prettify_links has no href= to match, so they would keep the .html the rest of the
    # site dropped. A shared link then 307s and disagrees with the target's own canonical.
    u = f"{BASE}/{pretty_path(path)}"
    t = f"{name}%20at%20Bless%20Your%20Paws%20Puppies"
    ic = lambda d: (f'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" '
                    f'stroke="currentColor" stroke-width="2" stroke-linecap="round" '
                    f'stroke-linejoin="round" aria-hidden="true">{d}</svg>')
    return f"""<div class="share-row"><span class="share-lbl">Share {name}</span>
  <a href="https://www.facebook.com/sharer/sharer.php?u={u}" target="_blank" rel="noopener" aria-label="Share {name} on Facebook">{ic('<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>')}</a>
  <button type="button" class="share-native" hidden data-share-url="{u}" data-share-title="{name} at Bless Your Paws Puppies" aria-label="Share {name}">{ic('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}</button>
  <a href="https://wa.me/?text={t}%20{u}" target="_blank" rel="noopener" aria-label="Share {name} on WhatsApp">{ic('<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/><path d="M9 10a4 4 0 0 0 5 5"/>')}</a>
  <a href="sms:?body={t}%20{u}" aria-label="Share {name} by text">{ic('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>')}</a>
  <a href="mailto:?subject={t}&amp;body={u}" aria-label="Share {name} by email">{ic('<path d="M4 4h16v16H4z"/><path d="M22 6l-10 7L2 6"/>')}</a>
</div>"""

# One phrase for every title, description, OG tag and JSON-LD block, so the breed
# list is stated once instead of in nine places that can drift apart.
BREEDS_PHRASE = _and(b["name"] for b in ACTIVE_BREEDS)
BREEDS_SHORT  = _and({"doberman-pinscher": "Doberman"}.get(b["slug"], b["name"]) for b in ACTIVE_BREEDS)
PLURALS_TXT   = _and(b["plural"] for b in ACTIVE_BREEDS)

dob_reg_clause = dob('<li><strong>Registration.</strong> Doberman puppies are sold '
                     'with AKC registration. Breeding rights are available for an '
                     'additional $' + str(DEPOSIT) + '.</li>')

# The breed chooser that sat on the home page. It only means anything with two
# breeds to choose between, so it is emitted through dob(). Kept verbatim rather
# than deleted, so restoring the flag restores the section.
BREED_DOORS_HTML = '<section><div class="wrap">\n  {SPRIG}\n  <h2 class="center" style="margin-top:1rem">{\'Two breeds, one standard of raising\' if SHOW_DOBERMANS else \'One breed, one standard of raising\'}</h2>\n  <div class="grid-2" style="margin-top:2rem;align-items:stretch">\n    <a class="door" href="{\'munchkin-bernedoodles.html\' if SHOW_DOBERMANS else \'puppies.html\'}">\n      {img_tag(\'eden-01\', alt=\'Eden, a red and white Munchkin Bernedoodle puppy\')}\n      <div class="door-body"><h3>Munchkin Bernedoodles</h3>\n      <p class="fine">A small, sweet Bernedoodle and Cavalier cross. Going home in\n        September.</p></div>\n    </a>\n    {dob(\'\'\'<a class="door" href="dobermans.html">\n      IMGDOB\n      <div class="door-body"><h3>Doberman Pinschers</h3>\n      <p class="fine">Loyal Dobermans from our health-tested dam Mira. Ready to go\n        home now.</p></div>\n    </a>\'\'\').replace(\'IMGDOB\', img_tag(\'griffin-01\', alt=\'Griffin, a Doberman Pinscher puppy\'))}\n  </div>\n</div></section>'

M_PARENTS = None  # filled in build_pages
D_PARENTS = None

def build_pages():
    global M_PARENTS, D_PARENTS
    m_cards = "\n".join(card(s, n, x, c, M_PRICE, "Munchkin Bernedoodle", first=(k == 0))
                        for k, (s, n, x, c, _) in enumerate(MUNCHKINS))
    # One litter: the grid sits under the hero exactly as it always has. More than one:
    # each litter gets its own heading and grid, newest first, and the hero describes the
    # newest litter.
    # With one litter the page leads with the puppies still for sale and the waitlist, and
    # the spoken-for puppies follow as the record of the litter (2026-11-23 search review).
    # They keep their cards and pages per the repo rule that adopted puppies stay on the site.
    n_open = len(M_OPEN)
    avail_sentence = (f"{n_word(n_open)} {'is' if n_open == 1 else 'are'} still looking for a family."
                      if n_open else "Every puppy in this litter has found a family." if len(M_SHOWN) <= 1
                      else "Every one of them has found a family.")
    taken_block = ""
    if len(M_SHOWN) <= 1:
        open_cards = "\n".join(card(s, n, x, c, M_PRICE, "Munchkin Bernedoodle", first=(k == 0))
                               for k, (s, n, x, c, _) in enumerate(M_OPEN))
        taken_cards = "\n".join(card(s, n, x, c, M_PRICE, "Munchkin Bernedoodle")
                                for s, n, x, c, _ in M_TAKEN)
        litter_grids = (f'''  <div class="section-head" id="available" style="margin-top:clamp(2.75rem,4.5vw,4rem)">
    <div>
      <p class="eyebrow">{AVAIL_EYEBROW}</p>
      <h2 style="margin:0">Puppies still looking for a family</h2>
    </div>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{open_cards}</div>''' if M_OPEN else "")
        waitlist_band = f'''
<section class="band-pink"><div class="wrap center">
  <p class="eyebrow">The next litter</p>
  <h2>{'Not seeing the right puppy?' if M_OPEN else 'Hear about the next litter first'}</h2>
  <p class="lede" style="max-width:60ch;margin:0 auto">Waitlist families hear about the next
    litter first, in the order they joined. Joining costs nothing and commits you to nothing.</p>
  <div class="btn-row" style="justify-content:center;margin-top:1.25rem"><a class="btn btn-primary" href="waitlist.html">Join the waitlist</a></div>
</div></section>'''
        taken_block = waitlist_band + (f'''
<section><div class="wrap">
  <div class="section-head">
    <div>
      <p class="eyebrow">The rest of the litter</p>
      <h2 style="margin:0">Already with their families</h2>
      <p class="fine" style="margin:.35rem 0 0">{n_word(len(M_TAKEN))} of the {n_word(M_TOTAL).lower()} puppies
        {'has' if len(M_TAKEN) == 1 else 'have'} been adopted or reserved. They stay here so you can see the whole litter.</p>
    </div>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{taken_cards}</div>
</div></section>''' if M_TAKEN else "")
    else:
        blocks, k0 = [], 0
        for lt in reversed(M_SHOWN):
            pups = litter_puppies(lt)
            cards_html = "\n".join(card(s, n, x, c, M_PRICE, "Munchkin Bernedoodle",
                                         first=(k0 == 0 and k == 0))
                                    for k, (s, n, x, c, _) in enumerate(pups))
            k0 += 1
            dam, sire = ADULTS[lt["dam"]]["name"], ADULTS[lt["sire"]]["name"]
            blocks.append(f'''  <div class="section-head" style="margin-top:clamp(2.75rem,4.5vw,4rem)">
    <div>
      <h2 style="margin:0">{dam} and {sire}</h2>
      <p class="fine" style="margin:.35rem 0 0">Born {_fmt_date(lt["born"])}. {'Ready to go home now.' if home_ready(lt["home"]) else 'Can go home as soon as ' + _fmt_date(lt["home"]) + '.'}
        {f'Expected adult size {lt["size"]}. ' if lt["size"] else ''}{size_note(lt)}</p>
    </div>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{cards_html}</div>''')
        litter_grids = "\n".join(blocks)
    # the parents block under the grid: this litter's two, or every parent of a current litter
    M_PARENTS = parents_of(M_SHOWN or [M_LITTER])
    d_cards = "\n".join(card(s, n, x, c, D_PRICE, "Doberman Pinscher") for s, n, x, c, _ in D_LIST)
    # built here rather than inline in the template: an f-string cannot hold a
    # conditional multi-line block without nesting quotes of the same kind
    dob_litter_block = dob(f'''<div class="section-head" style="margin-top:4rem">
    <div>
      <h2 style="margin:0">Doberman Pinschers &middot; ${D_PRICE:,}</h2>
      <p class="fine" style="margin:.35rem 0 0">Born {D_BORN}.
        <strong>Ready to go home now.</strong> AKC registered, tails docked, dew claws
        removed, microchipped.</p>
    </div>
    <a class="btn btn-ghost breed-link" href="dobermans.html">About Doberman Pinschers</a>
  </div>
  <div class="pgrid cols-3" style="margin-top:1.5rem">{d_cards}</div>''')

    D_PARENTS = (
      parent_card("mira-01", "Mira", "Mom", "Doberman Pinscher",
                  [("Registered", "Kingdom's Miraculous Grace"),
                   ("Weight", "70 lbs"), ("Color", "Black and rust"),
                   ("Genetic panel", "Clear, DCM3 carrier"),
                   ("OFA", "Heart and eyes")]) +
      parent_card("doberman-sire-01", "Our Doberman sire", "Dad", "Doberman Pinscher",
                  [("Weight", "100 lbs"), ("Color", "Red and rust"),
                   ("Genetic testing", "Clear")],
                  "His registered name is being added."))

    # With two litters this page is an index across both. With one it IS the litter
    # page, so it absorbs what the retired breed page carried: the parent lede, the
    # facts list, the hero photo and the parents block. Nothing is dropped, and the
    # keyword-bearing title moves onto the surviving URL.
    if SHOW_DOBERMANS:
        PUPPIES_TITLE = "Available Puppies | Bless Your Paws Puppies"
        PUPPIES_DESC  = (f"All available {BREEDS_PHRASE} puppies. A ${DEPOSIT} deposit "
                         f"reserves your puppy.")
        PUPPIES_INTRO = f'''  <p class="eyebrow">{AVAIL_EYEBROW}</p>
  <h1>Our puppies</h1>
  <p class="lede" style="max-width:70ch">{n_word(M_TOTAL + len(DOBERMANS))} puppies across two litters. Every price
    includes the vet exam, vaccinations, and the go-home kit. A ${DEPOSIT} deposit
    holds your puppy.</p>

  <div class="section-head" style="margin-top:2.5rem">
    <div>
      <h2 style="margin:0">Munchkin Bernedoodles &middot; {PRICE_TXT}</h2>
      <p class="fine" style="margin:.35rem 0 0">Born {M_BORN}. Can go home as soon as {M_HOME}.
        {SIZE_NOTE}</p>
    </div>
    <a class="btn btn-pink breed-link" href="what-is-a-munchkin-bernedoodle.html">What is a Munchkin Bernedoodle?</a>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{m_cards}</div>

{dob_litter_block}'''
        PUPPIES_TAIL = ""
    elif not MUNCHKINS:
        # Between litters. Nothing is for sale, so the page says what comes next rather
        # than describing a litter that has gone home.
        PUPPIES_TITLE = f"Munchkin Bernedoodles for Sale in Indiana | {BRAND}"
        PUPPIES_DESC  = ("Munchkin Bernedoodle puppies from a family breeder in northern "
                         "Indiana. Join the waitlist to hear about our next litter first.")
        PUPPIES_INTRO = f'''  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Between litters</p>
      <h1>Munchkin Bernedoodle puppies for sale</h1>
    </div>
    {desktop_only_img(LITTER_STEM, cls='framed hic-photo hide-mobile' + LITTER_WIDE, alt=LITTER_ALT, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">Every puppy from our last litter has found a family. Waitlist families
        hear about the next litter first, in the order they joined.</p>
      <div class="btn-row" style="margin-top:1rem">
        <a class="btn btn-primary" href="waitlist.html">Join the waitlist</a>
        <a class="btn btn-ghost" href="what-is-a-munchkin-bernedoodle.html">What is a Munchkin Bernedoodle?</a>
      </div>
    </div>
  </div>'''
        PUPPIES_TAIL = ""
    else:
        PUPPIES_TITLE = f"Munchkin Bernedoodles for Sale in Indiana | {BRAND}"
        several = len(M_SHOWN) > 1
        PUPPIES_DESC  = (f"Munchkin Bernedoodle puppies for sale in Indiana, from "
                         + (f"{n_word(len(M_SHOWN)).lower()} litters raised in our home. " if several else
                            f"{M_LITTER['parents_short']}. Born {M_BORN}. ")
                         + f"{PRICE_TXT}, {DEPOSIT_TXT} deposit.")
        # With one litter the hero gives its dates and size. With more, each litter's own
        # heading below does, because a date in the hero would be read as every puppy's.
        hero_lede = (f"""{litter_intro(M_LITTER)}. Born
        {M_BORN}. {avail_sentence}""" if not several else
          f"We have {n_word(len(M_SHOWN)).lower()} litters with us, "
          + ", and ".join(f"one from {litter_names(l)} born {_fmt_date(l['born'])}" for l in reversed(M_SHOWN))
          + f". {avail_sentence}")
        hero_dates = "" if several else f"""
        <li><span class="k">Can go home</span><span class="v">{M_HOME_V}</span></li>
        <li><span class="k">Expected adult size</span><span class="v">{M_SIZE}</span></li>"""
        hero_note = (f'<p class="fine">{PRICE_WHICH.strip()}</p>' if PRICE_WHICH else "") if several \
            else f'<p class="fine">{SIZE_NOTE}</p>'
        PUPPIES_INTRO = f'''  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">{'Hope&rsquo;s litter' if SHOW_DOBERMANS else AVAIL_EYEBROW}</p>
      <h1>Munchkin Bernedoodle puppies for sale</h1>
    </div>
    {desktop_only_img(LITTER_STEM, cls='framed hic-photo hide-mobile' + LITTER_WIDE, alt=LITTER_ALT, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">{hero_lede}</p>
      <ul class="facts">
        {PRICE_FACTS}{hero_dates}
      </ul>
      {hero_note}
      <div class="btn-row" style="margin-top:1rem">
        {'<a class="btn btn-primary" href="apply.html">Apply for a puppy</a>' if M_OPEN else ''}
        <a class="btn {'btn-ghost' if M_OPEN else 'btn-primary'}" href="waitlist.html">Join the waitlist</a>
      </div>
    </div>
  </div>
{litter_grids}'''
        PUPPIES_TAIL = f'''{taken_block}
<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div><h2 style="margin:0">Meet their parents</h2></div>
    <a class="btn btn-primary" href="parents.html">Full health details</a>
  </div>
  <div class="parent-grid">{M_PARENTS}</div>
</div></section>

<section id="delivery-states"><div class="wrap">
  <p class="eyebrow center">Delivery</p>
  <h2 class="center">Bernedoodle puppies delivered across the eastern US</h2>
  <p class="lede center" style="max-width:60ch;margin:.5rem auto 2rem">Collecting your
    puppy from us in northern Indiana is always an option. If you are farther away, our
    delivery partner, {FF_NAME}, brings puppies to families in {FF_STATE_COUNT} states at a
    flat rate set by your state. You book and pay them directly.</p>
  <div class="tri">
    {"".join(f'<div><h3>{r}</h3><p>{", ".join(v[:-1])} and {v[-1]}</p></div>' for r, v in FF_STATES.items())}
  </div>
  <div class="btn-row" style="justify-content:center;margin-top:2rem"><a class="btn btn-primary" href="{FF_QUOTE_URL}" target="_blank" rel="noopener">Get a delivery quote</a><a class="btn btn-ghost" href="process.html#delivery">How delivery works</a></div>
</div></section>'''
    # Each other active breed is listed on its own page, so /puppies points at it.
    PUPPIES_TAIL += "".join(f'''
<section class="band-pink" id="{b['slug']}"><div class="wrap center">
  <h2>Looking for {a_an(b['name'])}?</h2>
  <div class="btn-row" style="justify-content:center;margin-top:1.25rem"><a class="btn btn-primary" href="{listing(b)}.html">See our {b['plural']}</a></div>
</div></section>''' for b in OTHER_BREEDS)
    # a breed chooser needs at least two breeds to choose between
    breed_doors_section = dob(BREED_DOORS_HTML)

    PUPPIES_BODY = ('<section><div class="wrap">\n' + PUPPIES_INTRO
                    + '\n</div></section>' + PUPPIES_TAIL)


    hp = """<div style="position:absolute;left:-9999px" aria-hidden="true">
      <label for="{i}-hp">Leave this field empty</label>
      <input id="{i}-hp" name="_gotcha" tabindex="-1" autocomplete="off"></div>
    """

    # No "address" and no "geo", deliberately and permanently: this is a home-based
    # business and the standard advice to publish a street address does not apply. See the
    # departures section of .claude/guides/local-seo-aeo.md. areaServed carries the
    # geography instead, as structured Places rather than the sentence it used to be, so a
    # machine can read where they operate without anyone reading where they live.
    # "sameAs" carries the verified Google Business Profile (2026-09-23). Add their social
    # profiles to it if they ever hand them over; never the other businesses of this name.
    # @id so the puppy Product nodes can name this business as their seller instead of
    # redeclaring it or, as before, leaving the seller out entirely.
    org_ld = json.dumps({"@context": "https://schema.org", "@type": "LocalBusiness",
        "@id": f"{BASE}/#business",
        "name": "Bless Your Paws Puppies",
        "description": f"Family-raised {BREEDS_PHRASE} puppies in northern Indiana.",
        "telephone": "+1-574-377-8023", "email": EMAIL,
        "areaServed": [
            {"@type": "City",  "name": "Warsaw, Indiana"},
            {"@type": "City",  "name": "Winona Lake, Indiana"},
            {"@type": "State", "name": "Indiana"}],
        # The verified Google Business Profile, by its CID. Read from the Business Profile
        # Manager and verified by loading the Maps URL, which returns this business with
        # this site as its website. Several unrelated businesses share the name, so the
        # link is what tells Google which one this is.
        "sameAs": [GBP_URL],
        "priceRange": SITE.price,
        "logo": BASE + "/img/brand/logo-horizontal-forest.png",
        "url": BASE + "/", "image": BASE + "/img/og-card.png"})

    HOME_CARDS = "\n".join(
        [card(*m[:4], M_PRICE, "Munchkin Bernedoodle") for m in home_puppies(3 if SHOW_DOBERMANS else 4)]
        + ([card(*DOBERMANS[0][:4], D_PRICE, "Doberman Pinscher")] if SHOW_DOBERMANS else []))
    HOME_GRID = (f'<div class="pgrid" style="margin-top:2rem">\n{HOME_CARDS}\n  </div>' if HOME_CARDS
                 else '<p style="margin-top:1.5rem">Our last litter has all found families. '
                      '<a href="waitlist.html">Join the waitlist</a> to hear about the next one first.</p>')
    if SHOW_DOBERMANS:
        RAISING = "Munchkin Bernedoodles and Doberman Pinschers"
    else:
        RAISING = _and('<a href="%s.html">%s</a>' % (
            "what-is-a-munchkin-bernedoodle" if b["slug"] == GUIDE_BREED else listing(b), b["plural"])
            for b in ACTIVE_BREEDS)
    if OTHER_BREEDS:
        HOME_CTA = "<p>Each breed has its own page.</p>" + "".join(
            f'\n    <a class="btn btn-primary" href="{listing(b)}.html">See our {b["plural"]}</a>' for b in ACTIVE_BREEDS)
    else:
        HOME_CTA = f"""<p>{'Every available puppy, both litters, in one place.' if SHOW_DOBERMANS else 'Every available puppy in one place.'}</p>
    <a class="btn btn-primary" href="puppies.html">See all available puppies</a>"""
    page("index.html", f"{BREEDS_SHORT} Breeder in Indiana | {BRAND}",
      f"Family-raised {BREEDS_PHRASE} puppies from two sisters in northern Indiana. Raised in the home, around nieces and nephews, with early socialization.",
      f"""<section class="hero">
  <div class="hero-drift">
    <div class="hero-photo">
      {img_tag('havilah-01', alt='Havilah, a blue merle phantom Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes='(max-width:900px) 96vw, 74vw')}
    </div>
    <div class="wrap">
      <div class="hero-copy">
        <p class="eyebrow">Family-raised in northern Indiana</p>
        <h1>{BREEDS_SHORT} puppies raised in the middle of real family life</h1>
        <p class="lede">We are two sisters raising {RAISING} underfoot in our home, around our nieces and nephews, the doorbell,
          and everything else a family sounds like.</p>
        <div class="btn-row">
          <a class="btn btn-primary" href="puppies.html">See available puppies</a>
          <a class="btn btn-ghost" href="waitlist.html">Join the waitlist</a>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="band-raise"><div class="wrap">
  <p class="eyebrow">{SITE_EYEBROW}</p>
  <h2>Puppies looking for their families</h2>
  <p class="lede">{PLURALS_TXT}, raised underfoot in our home. A {SITE.deposit} deposit holds your puppy.</p>
  {HOME_GRID}
  <div class="section-cta">
    {HOME_CTA}
  </div>
</div></section>

{breed_doors_section}

<section class="band-forest"><div class="wrap grid-2 hic">
  <div class="hic-head">
    <p class="eyebrow">How they are raised</p>
    <h2>Socialized before they ever leave our arms</h2>
  </div>
  {img_tag('caleb-02', cls='framed hic-photo', alt='Caleb, a red and white parti Munchkin Bernedoodle puppy', sizes='(max-width:900px) 94vw, 50vw')}
  <div class="hic-copy">
    <p>Every puppy is raised in the home, not a kennel. They grow up with children,
      other dogs, and the everyday noise of family life: the doorbell, the TV, pots
      and pans, the vacuum. Early neurological stimulation starts in the first weeks,
      and grass potty training starts before go-home.</p>
    <p>Each puppy leaves with a vet exam, current vaccinations, a health record, a bag
      of the food they know, a microchip, a blanket, and toys that smell like home.
      <a href="process.html">See how reserving works</a>.</p>
  </div>
</div></section>

<section><div class="wrap">
  <div class="section-head">
    <div>
      <p class="eyebrow">The parents</p>
      <h2>Health and temperament start here</h2>
      <p class="lede" style="max-width:62ch;margin:0">Each dog's testing listed on
        their own card. Where a record exists, we link the record.</p>
    </div>
    <a class="btn btn-primary" href="parents.html">Meet the parents</a>
  </div>
  <div class="parent-grid">
{parents_of(SHOWN_LITTERS or [M_LITTER])}{D_PARENTS if SHOW_DOBERMANS else ''}
  </div>
</div></section>

<section class="band-pink" style="margin-bottom:0"><div class="wrap center">
  <h2>Litters reserve quickly</h2>
  <p class="lede">One puppy from {tied('this litter', T_OUR)} went home to a waitlist family before it
    was ever listed. Join the waitlist and you hear about the next litter first.</p>
  <div class="btn-row" style="justify-content:center">
    <a class="btn btn-primary" href="waitlist.html">Join the waitlist</a></div>
</div></section>""",
      extra_head=f'<script type="application/ld+json">{org_ld}</script>\n')

    # The breeder money page had no structured data at all. An ItemList names the
    # puppies the page visibly lists, in the order it lists them, each pointing at its own
    # page. Nothing here is asserted that a visitor cannot see.
    puppies_ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList",
        "name": "Available Munchkin Bernedoodle puppies",
        "itemListOrder": "https://schema.org/ItemListOrderAscending",
        "numberOfItems": len(MUNCHKINS),
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": n,
             "url": f"{BASE}/puppy-{sl}"}
            for i, (sl, n, *_rest) in enumerate(MUNCHKINS)]})
    page("puppies.html", PUPPIES_TITLE, PUPPIES_DESC, PUPPIES_BODY,
      extra_head=f'<script type="application/ld+json">{puppies_ld}</script>\n')

    # The page an active breed gets from data/breeds.json until it has a hand-made one.
    for b in OTHER_BREEDS + COMING_BREEDS:
        coming = b["status"] == "coming"
        lits = [l for l in SHOWN_LITTERS if breed_of(l) is b]
        mine = [m for l in reversed(lits) for m in litter_puppies(l)]
        still = [m for m in mine if m[0] not in SPOKEN_FOR]
        q = quoted([puppy_money(m[0]) for m in still] or [litter_money(l) for l in lits[-1:]] or [_M])
        stem, alt = (litter_photo(lits[-1])[:2] if lits else (b["photo"], f"{b['name']} puppy"))
        facts = "" if not still else f"""
      <ul class="facts">
        <li><span class="k">Adoption fee</span><span class="v">{q.price}</span></li>
        <li><span class="k">Deposit to reserve</span><span class="v">{q.deposit}</span></li>
        <li><span class="k">Cash adoption fee</span><span class="v">{q.cash}</span></li>
        <li><span class="k">Sales tax</span><span class="v">{IN_TAX_PCT}, added to the total</span></li>
      </ul>""" + (f'\n      <p class="fine">{q.which.strip()}</p>' if q.which else "")
        cross = f"{'An' if a_an(b['name'])[1] == 'n' else 'A'} {b['name']} is a cross of the {' and the '.join(b['mix'])}." if len(b["mix"]) > 1 else ""
        now = (f"{n_word(len(still))} {'is' if len(still) == 1 else 'are'} still looking for a family."
               if still else "Every puppy in our last litter has found a family." if mine
               else "Join the waitlist to hear about our first litter before it is listed." if coming
               else "Join the waitlist to hear about a litter before it is listed.")
        grids = "".join(f"""
  <div class="section-head" style="margin-top:clamp(2.75rem,4.5vw,4rem)">
    <div>
      <h2 style="margin:0">{litter_names(l)}</h2>
      <p class="fine" style="margin:.35rem 0 0">Born {_fmt_date(l["born"])}. {'Ready to go home now.' if home_ready(l["home"]) else 'Can go home as soon as ' + _fmt_date(l["home"]) + '.'}
        {f'Expected adult size {l["size"]}. ' if l["size"] else ''}{size_note(l)}</p>
    </div>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{"".join(card(*m[:4], 0, b["name"]) for m in litter_puppies(l))}</div>""" for l in reversed(lits))
        parents = f"""
<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div><h2 style="margin:0">Meet their parents</h2></div>
    <a class="btn btn-primary" href="parents.html">Full health details</a>
  </div>
  <div class="parent-grid">{parents_of(lits)}</div>
</div></section>""" if lits else ""
        item_ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList",
            "name": f"Available {b['name']} puppies",
            "itemListOrder": "https://schema.org/ItemListOrderAscending",
            "numberOfItems": len(mine),
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": m[1],
                                 "url": f"{BASE}/puppy-{m[0]}"} for i, m in enumerate(mine)]})
        page(f"{listing(b)}.html", f"{b['plural']} {'Coming Soon' if coming else 'for Sale in Indiana'} | {BRAND}",
          f"{b['name']} puppies from a family breeder in northern Indiana."
          + (f" {q.price}, {q.deposit} deposit." if still else " Join the waitlist to hear about a litter first."),
          f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">{'Available now' if still else 'Coming soon' if coming else 'Between litters'}</p>
      <h1>{b['name']} puppies{'' if coming else ' for sale'}</h1>
    </div>
    {img_tag(stem, cls='framed hic-photo', alt=alt, lazy=False, priority=True, sizes=PHOTO_WIDE) if stem else ''}
    <div class="hic-copy">
      <p class="lede">{' '.join(t for t in (b['intro'] or cross, now) if t)}</p>{facts}
      <div class="btn-row" style="margin-top:1rem">
        {'<a class="btn btn-primary" href="apply.html">Apply for a puppy</a>' if still else ''}
        <a class="btn {'btn-ghost' if still else 'btn-primary'}" href="waitlist.html">Join the waitlist</a>
      </div>
    </div>
  </div>{grids}
</div></section>{parents}""", extra_head=f'<script type="application/ld+json">{item_ld}</script>\n' if mine else "")

    if SHOW_DOBERMANS:
      page("munchkin-bernedoodles.html", "Munchkin Bernedoodle Puppies for Sale | Bless Your Paws Puppies",
      f"Munchkin Bernedoodle puppies from a Mini Multi Gen Bernedoodle dam and an AKC Cavalier sire. Born {M_BORN}, going home from {M_HOME}. {PRICE_TXT} with a ${DEPOSIT} deposit.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left">
    <div>
      <div class="col-title">
        <p class="eyebrow">Hope's litter</p>
        <h1>Munchkin Bernedoodle puppies</h1>
      </div>
      <p class="lede">{n_word(M_TOTAL)} puppies from Troy, our Mini Multi Gen
        Bernedoodle, and our AKC-registered Cavalier King Charles Spaniel sire. Born
        {M_BORN}. Each card below says whether that puppy is still available.</p>
      <ul class="facts">
        <li><span class="k">Adoption fee</span><span class="v">{PRICE_TXT}</span></li>
        <li><span class="k">Deposit to reserve</span><span class="v">${DEPOSIT}</span></li>
        <li><span class="k">Cash adoption fee</span><span class="v">{CASH_TXT}</span></li>
        <li><span class="k">Sales tax</span><span class="v">{IN_TAX_PCT}, added to the total</span></li>
        <li><span class="k">Born</span><span class="v">{M_BORN}</span></li>
        <li><span class="k">Can go home</span><span class="v">{M_HOME_V}</span></li>
        <li><span class="k">Expected adult size</span><span class="v">{M_SIZE}</span></li>
      </ul>
      <p class="fine">{SIZE_NOTE}</p>
      <p>New to the cross? <a href="what-is-a-munchkin-bernedoodle.html">Read our
        plain-language guide</a> to what a Munchkin Bernedoodle is and what to expect.</p>
    </div>
    {desktop_only_img('jericho-01', cls='framed hide-mobile', alt='Jericho, a blue merle parti Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE)}
  </div>
  <div class="pgrid cols-4" style="margin-top:2.5rem">{m_cards}</div>
</div></section>

<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div><h2 style="margin:0">Meet their parents</h2></div>
    <a class="btn btn-primary" href="parents.html">Full health details</a>
  </div>
  <div class="parent-grid">{M_PARENTS}</div>
</div></section>

<section class="band-pink"><div class="wrap center">
  <p class="lede">Hoping for a puppy from a future litter instead?</p>
  <div class="btn-row" style="justify-content:center"><a class="btn btn-primary" href="waitlist.html">Join the waitlist</a></div>
</div></section>""")

    if SHOW_DOBERMANS:
      page("dobermans.html", "Doberman Pinscher Puppies for Sale | Bless Your Paws Puppies",
      f"AKC Doberman Pinscher puppies, ready to go home now. From our health-tested dam Mira. ${D_PRICE:,} with a ${DEPOSIT} deposit.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left">
    <div>
      <div class="col-title">
        <p class="eyebrow">Joy's litter</p>
        <h1>Doberman Pinscher puppies</h1>
      </div>
      <p class="lede">Three AKC-registered puppies from Mira, our health-tested
        Doberman dam. Born {D_BORN}, and <strong>ready to go home now</strong>.</p>
      <ul class="facts">
        <li><span class="k">Adoption fee</span><span class="v">${D_PRICE:,}</span></li>
        <li><span class="k">Deposit to reserve</span><span class="v">${DEPOSIT}</span></li>
        <li><span class="k">Cash adoption fee</span><span class="v">${M_PRICE_CASH:,}</span></li>
        <li><span class="k">Sales tax</span><span class="v">{IN_TAX_PCT}, added to the total</span></li>
        <li><span class="k">Born</span><span class="v">{D_BORN}</span></li>
        <li><span class="k">Status</span><span class="v">Ready now</span></li>
        <li><span class="k">Registration</span><span class="v">AKC</span></li>
        <li><span class="k">Breeding rights</span><span class="v">${DEPOSIT} extra</span></li>
      </ul>
      <p>Mira's genetic and heart testing is real and linked:
        <a href="parents.html">see the records</a>.</p>
    </div>
    {desktop_only_img('elowen-01', cls='framed hide-mobile', alt='Elowen, a black and rust Doberman Pinscher puppy', sizes=PHOTO_WIDE)}
  </div>
  <div class="pgrid cols-3" style="margin-top:2.5rem">{d_cards}</div>
</div></section>

<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div><h2 style="margin:0">Meet their parents</h2></div>
    <a class="btn btn-primary" href="parents.html">Full health details</a>
  </div>
  {dob('<div class="parent-grid">' + str(D_PARENTS) + '</div>')}
</div></section>""")

    SIZE_FAQ = tied(SIZE_FULL.replace("Our current litter", '<a href="puppies.html">Our current litter</a>'),
                    SIZE_FULL)
    faq = [
      ("How big does a Munchkin Bernedoodle get?",
       f"Most mature between 10 and 25 lbs and stand roughly 12 to 15 inches at the shoulder. {SIZE_FAQ}. Size varies puppy to puppy, so ask us about the one you love."),
      ("How much does a Munchkin Bernedoodle cost?",
       f"Ours are {PRICE_TXT}, or {CASH_TXT} when the deposit and the balance are both paid in cash, with {IN_TAX_PCT} Indiana sales tax added. A {DEPOSIT_TXT} deposit reserves your puppy.{PRICE_WHICH} <a href=\"munchkin-bernedoodle-price.html\">What the price covers</a> is on our price page."),
      ("Is a Munchkin Bernedoodle a real breed?",
       "It is a cross rather than a registered breed. The American Kennel Club does not register Bernedoodles of any size, and in the Bernedoodle world Munchkin describes small overall size. " + tied("Ours are", f"The puppies in {T_OUR} are") + " a Mini Multi Gen Bernedoodle crossed with a Cavalier King Charles Spaniel."),
      ("When is a Munchkin Bernedoodle full grown?",
       "<a href=\"munchkin-bernedoodle-size.html#growth\">Small-breed dogs usually reach their adult size between 6 and 12 months of age</a>, and the fastest growth is over by about 6 to 8 months."),
      ("Where can I find Munchkin Bernedoodle puppies for sale in Indiana?",
       f"We raise ours in our home in northern Indiana, and <a href=\"puppies.html\">the puppies still available</a> are listed with their prices. You can collect your puppy from us, or our delivery partner, {FF_NAME}, brings puppies to families in {FF_STATE_COUNT} states."),
      ("How does a Munchkin Bernedoodle end up so small?",
       "By breeding down through generations and crossing in a naturally smaller parent breed. " + tied("Ours come", f"The puppies in {T_OUR} come") + " from a 22 lb Mini Multi Gen Bernedoodle mother and a 19 lb Cavalier father."),
      ("How is this different from a Mini or Micro Bernedoodle?",
       "A Mini or Micro Bernedoodle usually gets small by crossing to a smaller Poodle. A Munchkin adds Cavalier King Charles Spaniel, which brings the size down and brings the Cavalier's calm, affectionate temperament with it."),
      ("Do they shed? Are they hypoallergenic?",
       "No dog is truly hypoallergenic, and we will never tell you otherwise. Coats vary by puppy even inside one litter. Many are wavy to curly and shed lightly, and curlier coats generally shed least. Ask us what we see in the coat of the puppy you are considering."),
      ("How much grooming do they need?",
       "Plan on brushing a few times a week and a professional groom every six to eight weeks. Ask your groomer whether they are comfortable with doodle coats, because it is a different clip. Puppy coats often change texture between six and twelve months, so grooming needs go up for a while during that change."),
      ("How long do they live?",
       "<a href=\"bernedoodle-lifespan-temperament.html\">Small doodles commonly live twelve to fifteen years</a>, and smaller dogs generally live longer than large ones. Good care, healthy weight and regular vet visits matter more than size."),
      ("What is their temperament like?",
       "The Cavalier side tends to bring a <a href=\"bernedoodle-lifespan-temperament.html\">calm, affectionate, lap-loving nature</a>. The Bernedoodle side brings playfulness and clever, trainable energy. Every puppy is an individual, which is why we socialize them early and match carefully rather than first come first served."),
      ("Are they good with children and other dogs?",
       "Ours are raised around both from day one, with our nieces and nephews and our own dogs. We still ask families with very young children to supervise, mostly to protect the puppy."),
      ("Will one be happy in an apartment?",
       "Usually yes. At this size they fit most weight limits, and thirty to sixty minutes of activity a day plus company is enough. What they do not do well is long stretches alone; this is a breed that wants to be with people."),
      ("How much exercise do they need?",
       "Thirty to sixty minutes a day of walks, play, or training games. They are smart, so mental work tires them out as much as running does."),
      ("Are they easy to train?",
       "Both sides of the cross are bright and eager to please, which makes training genuinely enjoyable. Keep sessions short and positive. Ours start on crate and potty training before they leave us."),
      ("Do they bark a lot?",
       "Not usually. They are social rather than guardy, so they tend to greet rather than warn. Any dog will bark if it is bored or left alone too long."),
      ("Are they good for a first-time owner?",
       "Yes, if you can give them company and a routine. They are affectionate, moderate energy, and highly trainable, which is a forgiving combination for a first dog."),
      ("What health testing do the parents have?",
       tied("", f"For {T_OUR}, ") + "<a href=\"parents.html\">Troy</a> has a full Wisdom Panel and we publish it in full, including the one variant she has a copy of. Bip Finch, our AKC-registered sire, is clear of Cavalier-specific conditions, and we are gathering his full results to publish the same way."
       + (" On the Doberman side, Mira has a full genetic panel plus OFA heart and eye screening, and we link her actual records." if SHOW_DOBERMANS else "")),
      ("What comes home with the puppy?",
       "A vaccination and health record, our vet's exam, a microchip, a small bag of the food they are already eating, a collar and leash, a blanket, and toys."
       + (" Doberman puppies also come with AKC registration, a one year genetic health guarantee, microchipping, tail docked and dew claws removed." if SHOW_DOBERMANS else "")),
      ("How do I reserve one, and is the deposit refundable?",
       f"<a href=\"process.html\">A {DEPOSIT_TXT} deposit reserves your puppy</a> and applies to your balance. The deposit is non-refundable. If you change your mind about which puppy, you can move it to another available puppy."),
    ]
    faq_ld = json.dumps({"@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": [{"@type": "Question", "name": q,
        "acceptedAnswer": {"@type": "Answer", "text": re.sub(r"<[^>]+>", "", a)}} for q, a in faq]})
    faq_html = "\n".join(
      f'  <details><summary>{q}</summary><div class="ans"><p>{a}</p></div></details>'
      for q, a in faq)
    # ---- guide-page helpers ---------------------------------------------------------------
    # The closing pink band the hand-built pages end on, and the alternating photo-and-text
    # pair (hic) they are made of. flip=True puts a smaller photo on the left.
    def closing_band(lede, primary, secondary=None):
        btns = f'<a class="btn btn-primary" href="{primary[0]}">{primary[1]}</a>'
        if secondary:
            btns += f'<a class="btn btn-ghost" href="{secondary[0]}">{secondary[1]}</a>'
        return ('<section class="band-pink" style="margin-bottom:0"><div class="wrap center">\n'
                f'  <p class="lede">{lede}</p>\n'
                f'  <div class="btn-row" style="justify-content:center">{btns}</div>\n'
                '</div></section>')
    def hic_pair(h2, photo, copy, band="", flip=False, sid=""):
        grid = "grid-2 narrow-right hic hic-flip" if flip else "grid-2 narrow-left hic"
        cls = f' class="{band}"' if band else ""
        idattr = f' id="{sid}"' if sid else ""
        return (f'<section{cls}{idattr}><div class="wrap {grid}">\n'
                f'  <div class="hic-head"><h2>{h2}</h2></div>\n'
                f'  {photo}\n'
                f'  <div class="hic-copy">{copy}</div>\n'
                '</div></section>')

    # The breed-guide cluster. The hub links every spoke with cards, and every spoke links
    # its siblings, per the lifecycle's rule that each piece links to its money page and to
    # the rest of its cluster. Add a new guide page here and both follow.
    GUIDE_SPOKES = [
      ("munchkin-bernedoodle-size.html", "Full grown size", page_lead("jordan"),
       "Jordan, a blue merle parti Munchkin Bernedoodle puppy",
       "How big they get, the parent breeds' sizes, and when they stop growing."),
      ("munchkin-vs-mini-bernedoodle.html", "Munchkin vs Mini vs Micro", page_lead("shiloh"),
       "Shiloh, a blue merle phantom Munchkin Bernedoodle puppy",
       "How the three small Bernedoodles differ, and why the names overlap."),
      ("bernedoodle-colors.html", "Colors and patterns", page_lead("havilah"),
       "Havilah, a blue merle phantom Munchkin Bernedoodle puppy",
       "Merle, phantom, parti, red and tri color, and the genetics behind them."),
      ("bernedoodle-shedding.html", "Shedding and allergies", page_lead("eden"),
       "Eden, a red with white Munchkin Bernedoodle puppy",
       "What the research says about shedding, allergies and grooming."),
      ("bernedoodle-lifespan-temperament.html", "Lifespan and temperament", page_lead("joshua"),
       "Joshua, a red and white parti Munchkin Bernedoodle puppy",
       "How long they live and what they are like to share a home with."),
      ("munchkin-bernedoodle-price.html", "Price and cost", page_lead("jericho"),
       "Jericho, a blue merle parti Munchkin Bernedoodle puppy",
       "The adoption fee, the deposit, and what comes home with your puppy."),
    ]
    def sibling_links(current):
        links = [('what-is-a-munchkin-bernedoodle.html', 'What is a Munchkin Bernedoodle?')] + \
                [(h, t) for h, t, *_ in GUIDE_SPOKES]
        items = " &middot; ".join(f'<a href="{h}">{t}</a>' for h, t in links if h != current)
        return ('<section><div class="wrap center">\n'
                '  <p class="eyebrow center">More from the breed guide</p>\n'
                f'  <p class="center" style="max-width:70ch;margin:.5rem auto 0">{items}</p>\n'
                '</div></section>')
    def guide_cards():
        return "".join(
          f'<a class="packet-link" href="{h}"><article class="packet">'
          + img_tag(stem, alt=alt, sizes="(max-width:600px) 94vw, (max-width:900px) 46vw, 30vw")
          + f'<div class="packet-body"><p class="packet-name">{t}</p><p class="fine">{blurb}</p></div>'
          '</article></a>'
          for h, t, stem, alt, blurb in GUIDE_SPOKES)

    # ---- Munchkin vs Mini vs Micro -------------------------------------------------------
    # Never labels these puppies Mini. Parent-breed sizes are the AKC's; Mini and Micro are
    # breeder terms with no registry standard. No dwarfism or genetics discussion.
    # Mini size searches (2026-11-23 search review). No Mini weight range is stated,
    # because no registry sets one and none was supplied. The sizes shown are the AKC
    # parent-breed figures already on the site, the Munchkin range the site already uses,
    # and our own dam's breed and weight from data/adults.json.
    _dam = ADULTS.get(T_LITTER["dam"], {})
    _dam_w = _weight(T_LITTER["dam"])
    DAM_MINI = (f"{_dam['name']}, the mom of {T_OUR}, is a {_dam['breed']} who weighs {_dam_w}"
                if _dam and _dam_w and "Mini" in _dam.get("breed", "") else "")
    mini_copy = ('<p>There is no single answer, because no registry sets a size for a Mini. '
      'A Mini Bernedoodle gets its size from the smaller Poodle in its background. A Miniature '
      'Poodle is 10 to 15 lbs and a Bernese Mountain Dog is 70 to 115 lbs, so the size a Mini '
      'finishes at depends on which parents and which generation it comes from.</p>'
      + (f'<p>{DAM_MINI}. One dog is not a standard, but it shows the kind of size the word '
         'can mean.</p>' if DAM_MINI else '')
      + '<p>The way to compare a Mini with a Munchkin is to ask each breeder for the parents\' '
      'weights. Ours are on the <a href="parents.html">parents</a> page, and our '
      '<a href="munchkin-bernedoodle-size.html">size guide</a> shows how we estimate '
      + tied('the ', 'a ') + 'litter\'s adult weight from them.</p>')
    VS_SIZES = f"""<section><div class="wrap">
  <p class="eyebrow center">Sizes side by side</p>
  <h2 class="center">How big each one gets</h2>
  <p class="lede center" style="max-width:62ch;margin:.5rem auto 0">Only the Munchkin
    comes with a range we can give you, because it is the one we breed. Mini and Micro
    have no set size, so the honest answer for them is where the size comes from.</p>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th scope="col">Bernedoodle</th><th scope="col">Where the size comes from</th><th scope="col">How big</th></tr></thead>
    <tbody>
      <tr><th scope="row">Standard</th><td>A Bernese Mountain Dog and a Standard Poodle.</td><td>Can reach 70 lbs or more.</td></tr>
      <tr><th scope="row">Mini</th><td>A smaller Poodle in place of the Standard.</td><td>No set size. It depends on the Poodle parent and the generation.</td></tr>
      <tr><th scope="row">Micro</th><td>Bred smaller than a typical Mini.</td><td>No set size. The name describes small rather than a recipe.</td></tr>
      <tr><th scope="row">Munchkin</th><td>A Bernedoodle crossed with a Cavalier King Charles Spaniel.</td><td>Usually 10 to 25 lbs full grown. {SIZE_LINE}.</td></tr>
    </tbody>
  </table></div>
</div></section>

""" + hic_pair('How big does a Mini Bernedoodle get?',
        img_tag('troy-01', folder='dogs', cls='framed hic-photo',
                alt=f'Troy, the Mini Multi Gen Bernedoodle who is the mother of {T_OUR}',
                sizes=PHOTO_WIDE),
        mini_copy, band='band-raise', sid='mini-size')
    vs_faq = [
      ("How big does a Mini Bernedoodle get?",
       "No registry sets a size for a Mini Bernedoodle, so it depends on the Poodle parent and the generation. Ask the breeder for both parents' weights, because those predict adult size better than the name does."),
      ("Is a Munchkin Bernedoodle the same as a Mini Bernedoodle?",
       "No. A Mini Bernedoodle is a Bernese Mountain Dog and Poodle cross made small with a smaller Poodle. A Munchkin adds a third breed, the Cavalier King Charles Spaniel, which brings the size down and adds the Cavalier's temperament."),
      ("How big does a Munchkin Bernedoodle get?",
       f"Most mature between 10 and 25 lbs and stand roughly 12 to 15 inches at the shoulder. {SIZE_FULL}."),
    ]
    VS_FAQ_LD = json.dumps({"@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": [{"@type": "Question", "name": q,
        "acceptedAnswer": {"@type": "Answer", "text": re.sub(r"<[^>]+>", "", a)}} for q, a in vs_faq]})
    VS_FAQ_HTML = "\n".join(
      f'  <details><summary>{q}</summary><div class="ans"><p>{a}</p></div></details>'
      for q, a in vs_faq)
    page("munchkin-vs-mini-bernedoodle.html",
      f"Munchkin vs Mini vs Micro Bernedoodle Size | {BRAND}",
      "How big a Mini Bernedoodle gets next to a Munchkin or Micro Bernedoodle: how each "
      "is bred to be small, the parent breeds' sizes, and why the names overlap.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>Munchkin vs Mini vs Micro Bernedoodle</h1>
    </div>
    {img_tag('troy-01', folder='dogs', cls='framed hic-photo', alt=f'Troy, the Mini Multi Gen Bernedoodle who is the mother of {T_OUR}', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">All three are small Bernedoodles, and the names get used loosely.
        The real difference is how each one is bred to be small, and only one of them
        brings in a third breed.</p>
      <p>{tied("Our litter's mom, Troy,", f"Troy, the mom of {T_OUR},")} is a Mini Multi Gen Bernedoodle. The puppies' dad is a Cavalier
        King Charles Spaniel. That Cavalier is what makes the puppies Munchkins rather than
        Minis.</p>
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <p class="eyebrow center">Side by side</p>
  <h2 class="center">How each one gets small</h2>
  <div class="tri" style="margin-top:2rem">
    <div><h3>Mini Bernedoodle</h3><p>A Bernese Mountain Dog and Poodle cross that gets its
      smaller size from a smaller Poodle. It stays a two-breed dog.</p></div>
    <div><h3>Micro Bernedoodle</h3><p>A name for Bernedoodles bred smaller than a typical
      Mini. Like Mini, it describes size rather than a fixed recipe.</p></div>
    <div><h3>Munchkin Bernedoodle</h3><p>A Bernedoodle crossed with a Cavalier King Charles
      Spaniel. The Cavalier brings the size down and adds a third breed's temperament.</p></div>
  </div>
</div></section>

{VS_SIZES}

{hic_pair('Why the names overlap',
  img_tag(page_lead('jericho'), cls='framed hic-photo', alt='Jericho, a blue merle parti Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>None of these names has an official standard. The American Kennel Club registers purebred breeds, and the Bernedoodle is not one of them, so there is no registry that defines how big a Mini or a Micro has to be. Each breeder uses the words in their own way.</p><p>What is standardized is the breeds behind them. When you compare small Bernedoodles, the parent dogs\' own sizes tell you far more than the label does, which is why it is worth asking any breeder for the parents\' weights.</p>',
  flip=True, sid='names')}

<section class="band-forest"><div class="wrap">
  <p class="eyebrow center">The parent breeds</p>
  <h2 class="center">The sizes that are standardized</h2>
  <p class="lede center" style="max-width:58ch;margin:.5rem auto 0">The American Kennel
    Club's figures for the breeds that small Bernedoodles are made from.</p>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th scope="col">Breed</th><th scope="col">Height at the shoulder</th><th scope="col">Weight</th></tr></thead>
    <tbody>
      <tr><th scope="row">Toy Poodle</th><td>10 inches or under</td><td>4 to 6 lbs</td></tr>
      <tr><th scope="row">Miniature Poodle</th><td>Over 10 and up to 15 inches</td><td>10 to 15 lbs</td></tr>
      <tr><th scope="row">Cavalier King Charles Spaniel</th><td>12 to 13 inches</td><td>13 to 18 lbs</td></tr>
      <tr><th scope="row">Bernese Mountain Dog</th><td>23 to 27.5 inches</td><td>70 to 115 lbs</td></tr>
    </tbody>
  </table></div>
  <p class="center" style="max-width:62ch;margin:2rem auto 0">The Bernese is why every
    small Bernedoodle needs a much smaller breed in the mix.</p>
</div></section>

{hic_pair('Choosing between them',
  img_tag(page_lead('havilah'), cls='framed hic-photo', alt='Havilah, a blue merle phantom Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  f'<p>If size matters most, look at the parents rather than the name. Our <a href="munchkin-bernedoodle-size.html">size guide</a> shows how we estimate {tied("this", "a")} litter\'s adult weight from theirs.</p><p>If temperament matters most, the Cavalier is the difference a Munchkin brings. Its breed standard describes a friendly, non-aggressive dog with no tendency toward nervousness or shyness. More on that is in our page on <a href="bernedoodle-lifespan-temperament.html#temperament">temperament</a>.</p><p>In the Bernedoodle world, Munchkin describes small overall size, not a separate breed.</p>',
  band='band-raise')}

<section><div class="wrap">
  <p class="eyebrow center">Common questions</p>
  <h2 class="center">Mini and Munchkin size questions</h2>
  <div class="faq" style="margin-top:2rem">
{VS_FAQ_HTML}
  </div>
</div></section>

{sibling_links('munchkin-vs-mini-bernedoodle.html')}

{closing_band(tied('Meet the Munchkins in our current litter.', 'Meet the Munchkins with us now.'), ('puppies.html', 'See available puppies'), ('waitlist.html', 'Join the waitlist'))}""",
      og_image="img/dogs/troy-01.jpg",
      extra_head=f'<script type="application/ld+json">{VS_FAQ_LD}</script>\n')

    # ---- Munchkin Bernedoodle price ------------------------------------------------------
    # Every figure from the constants, every term in the site's published wording, shown as
    # a table. Whether tax applies to the cash price is NOT stated, because the site does
    # not say. No ownership cost estimates and no competitor prices.
    kit_items = "\n".join(
        ('        <li><a href="health-guarantee.html">%s</a></li>' % k) if "health guarantee" in k.lower()
        else '        <li>%s</li>' % k for k in M_KIT)
    page("munchkin-bernedoodle-price.html",
      f"Munchkin Bernedoodle Price and Cost | {BRAND}",
      f"What a Munchkin Bernedoodle from us costs: the {PRICE_TXT} adoption fee, the "
      f"{CASH_TXT} cash price, the {DEPOSIT_TXT} deposit, and what comes home with it.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>How much is a Munchkin Bernedoodle?</h1>
    </div>
    {img_tag(page_lead('jericho'), cls='framed hic-photo', alt='Jericho, a blue merle parti Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">A Munchkin Bernedoodle from {tied('our litter', 'us')} has an adoption fee of
        {PRICE_TXT}. Here is exactly what that covers, how the deposit and the cash price
        work, and what else to plan for once your puppy is home.</p>
      <ul class="facts">
        <li><span class="k">Adoption fee</span><span class="v">{PRICE_TXT}</span></li>
        <li><span class="k">Indiana sales tax</span><span class="v">{IN_TAX_PCT}, added to the total</span></li>
        <li><span class="k">Paid in full by card</span><span class="v">{PRICE_TAXED_TXT} with tax</span></li>
        <li><span class="k">Cash adoption fee</span><span class="v">{CASH_TXT}</span></li>
        <li><span class="k">Paid in full in cash</span><span class="v">{CASH_TAXED_TXT} with tax</span></li>
        <li><span class="k">Deposit to reserve</span><span class="v">{DEPOSIT_TXT}</span></li>
        <li><span class="k">Balance due</span><span class="v">Before or at pickup</span></li>
        <li><span class="k">We accept</span><span class="v">Card or cash, not checks</span></li>
      </ul>
      <p class="fine">The {CASH_TXT} cash fee applies only when the deposit and the
        balance are both paid in cash.{PRICE_WHICH}</p>
    </div>
  </div>
</div></section>

{hic_pair('How the deposit works',
  img_tag(page_lead('shiloh'), cls='framed hic-photo', alt='Shiloh, a blue merle phantom Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  f'<p>A short <a href="apply.html">application</a> comes before the deposit. The {DEPOSIT_TXT} deposit then holds your puppy while they finish growing up with us, and it comes off what you owe at pickup. The deposit is non-refundable. If your plans change, it can move to another available puppy.</p><p>The whole sequence, from first visit to going home, is on our <a href="process.html">how it works</a> page.</p>',
  band='band-raise', flip=True, sid='deposit')}

<section class="band-forest" id="included"><div class="wrap">
  <p class="eyebrow center">Included in the fee</p>
  <h2 class="center">What comes home with your puppy</h2>
  <p class="lede center" style="max-width:56ch;margin:.5rem auto 2rem">The adoption fee
    covers the puppy and everything below. Each puppy's price is on its own page.</p>
  <div class="tri one"><div><h3>Every puppy goes home with</h3><ul class="checklist">
{kit_items}
  </ul></div></div>
</div></section>

<section class="band-raise" id="delivery-cost"><div class="wrap">
  <p class="eyebrow center">If you are not local</p>
  <h2 class="center">Getting your puppy home</h2>
  <p class="center" style="max-width:62ch;margin:.5rem auto 0">Collecting your puppy from us
    costs nothing beyond the adoption fee. If you are too far away, {FF_NAME}, a pet transportation company in {FF_TOWN}, can bring your puppy to
    you. You book and pay them directly, and they will quote you for your address on
    <a href="{FF_QUOTE_URL}" target="_blank" rel="noopener">their scheduling page</a>.
    More about how it works is on our <a href="process.html#delivery">delivery
    section</a>.</p>
</div></section>

{hic_pair('What to budget for afterward',
  img_tag(page_lead('caleb'), cls='framed hic-photo', alt='Caleb, a red and white parti Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>The adoption fee is the largest single cost, but it is not the last one. Plan for food, vaccinations and routine vet care, and professional grooming every six to eight weeks, since a doodle coat needs it. Our page on <a href="bernedoodle-shedding.html#grooming">shedding and grooming</a> explains why.</p><p>Vaccinations come as a series. The American Animal Hospital Association recommends starting puppy core vaccines at 6 to 8 weeks, repeating them every 2 to 4 weeks until a puppy is older than 16 weeks, and giving a booster within a year. A puppy going home at eight weeks still has several of those visits ahead of it.</p><p>Costs vary by area, so ask a local vet and groomer for their prices before your puppy comes home.</p>')}

{sibling_links('munchkin-bernedoodle-price.html')}

{closing_band('Every puppy is listed with their current status.', ('puppies.html', 'See available puppies'), ('apply.html', 'Start an application'))}""",
      og_image=f"img/puppies/{page_lead('jericho')}.jpg")

    # ---- Bernedoodle lifespan and temperament --------------------------------------------
    # Only facts the breed guide already publishes, reworded. No health conditions of any
    # kind. Raised around nieces and nephews (Alex, 2026-09-24), never "our own kids".
    page("bernedoodle-lifespan-temperament.html",
      f"Bernedoodle Lifespan and Temperament | {BRAND}",
      "How long Munchkin Bernedoodles live and what they are like at home: the Cavalier "
      "and Bernedoodle sides, children, other dogs, exercise and time alone.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>Bernedoodle lifespan and temperament</h1>
    </div>
    {img_tag(page_lead('joshua'), cls='framed hic-photo', alt='Joshua, a red and white parti Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">A healthy Munchkin Bernedoodle can be part of your family for well
        over a decade, and it will spend that time wanting to be wherever you are. Here is
        how long they tend to live and what they are like to share a home with.</p>
      <ul class="facts">
        <li><span class="k">Typical lifespan</span><span class="v">12 to 15 years</span></li>
        <li><span class="k">Daily activity</span><span class="v">30 to 60 minutes</span></li>
        <li><span class="k">Time alone</span><span class="v">Short stretches, not long days</span></li>
      </ul>
    </div>
  </div>
</div></section>

{hic_pair('How long they live',
  img_tag('troy-01', folder='dogs', cls='framed hic-photo', alt=f'Troy, the Mini Multi Gen Bernedoodle who is the mother of {T_OUR}', sizes=PHOTO_WIDE),
  '<p>There is little research on Munchkin Bernedoodles as a group, so the best guides are the parent breeds and the dog\'s size. Small doodles like the Munchkin often reach twelve to fifteen years. A UK study of more than 580,000 dogs put the median lifespan across all dogs at 12.5 years, and found that small breeds with longer noses lived longest, at a median of about 13.3 years.</p><p>How a dog is looked after matters as much as its breed. A North American study of more than 50,000 middle-aged dogs across 12 breeds found that overweight dogs had a shorter median lifespan than dogs at a healthy weight in every breed it looked at. Feeding well, keeping your dog lean and keeping up with vet checkups are the parts most in your control.</p>',
  band='band-raise', flip=True, sid='lifespan')}

<section><div class="wrap">
  <p class="eyebrow center">The parent breeds</p>
  <h2 class="center">How long each side of the cross lives</h2>
  <p class="lede center" style="max-width:56ch;margin:.5rem auto 2rem">The American Kennel
    Club's life expectancy for the three breeds behind a Munchkin Bernedoodle.</p>
  <div class="tri">
    <div><h3>Cavalier King Charles Spaniel</h3><p>12 to 15 years.</p></div>
    <div><h3>Poodle</h3><p>10 to 18 years, the same range for all three Poodle sizes.</p></div>
    <div><h3>Bernese Mountain Dog</h3><p>7 to 10 years. The largest of the three breeds,
      and the shortest lived.</p></div>
  </div>
</div></section>

{hic_pair('Where the personality comes from',
  img_tag('cavalier-sire-01', folder='dogs', cls='framed hic-photo', alt=f'Bip Finch, the ruby Cavalier King Charles Spaniel who is the father of {T_OUR}', sizes=PHOTO_WIDE),
  '<p>The Cavalier King Charles Spaniel half is where the gentleness comes from: a calm, cuddly dog that is happiest in a lap. The Bernedoodle half adds a playful streak and a quick mind that takes well to training.</p><p>The official breed standards describe the three parent breeds in much the same terms. The Cavalier is friendly and non-aggressive, with no tendency toward nervousness or shyness. The Poodle is very active and intelligent. The Bernese is self-confident, alert and good-natured.</p><p>Most Munchkins land somewhere between them, and each puppy is its own mix, which is why we get to know every puppy before we suggest one to a family.</p>',
  band='band-raise', sid='temperament')}

{hic_pair('With children and other dogs',
  img_tag(page_lead('havilah'), cls='framed hic-photo', alt='Havilah, a blue merle phantom Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>Our puppies grow up around our nieces and nephews and other dogs from their first days, so a busy house is ordinary to them by the time they leave. We still ask families with very young children to keep an eye on things, mostly for the puppy\'s sake, because a small dog is easy for a toddler to hurt by accident. You can read more about <a href="about.html">how we raise them</a>.</p>',
  flip=True)}

<section class="band-forest"><div class="wrap">
  <p class="eyebrow center">Day to day</p>
  <h2 class="center">What they need day to day</h2>
  <div class="tri" style="margin-top:2rem">
    <div><h3>Activity</h3><p>Half an hour to an hour a day covers most of what they
      need, and it does not all have to be walking. Training games and puzzle toys wear
      out a clever dog as well as a run does.</p></div>
    <div><h3>Company</h3><p>What they handle badly is long hours on their own, because
      this is a companion dog through and through. They would rather greet a visitor than
      guard against one, so do not count on a watchdog.</p></div>
    <div><h3>A first dog</h3><p>Give them company and a steady routine, and their
      affection and willingness to learn make them a forgiving choice for a first
      dog.</p></div>
  </div>
</div></section>

{sibling_links('bernedoodle-lifespan-temperament.html')}

{closing_band('Ask us about the personality of the puppy you are considering.', ('puppies.html', 'See available puppies'), ('about.html', 'How we raise them'))}""",
      og_image=f"img/puppies/{page_lead('joshua')}.jpg")

    # ---- Bernedoodle shedding ------------------------------------------------------------
    # Never a promise of a non-shedding or hypoallergenic coat. Nothing about these puppies'
    # coats beyond what the site already says. The general facts (Bernese and Cavalier
    # shed, allergens in skin and saliva, low-shed coats need brushing) are about breeds and
    # dogs in general, not about this litter.
    page("bernedoodle-shedding.html",
      f"Do Bernedoodles Shed? Are They Hypoallergenic? | {BRAND}",
      "An honest answer on Bernedoodle shedding and allergies: why Munchkin Bernedoodle "
      "coats vary, what hypoallergenic means, and how much grooming to plan.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>Do Munchkin Bernedoodles shed?</h1>
    </div>
    {img_tag(page_lead('eden'), cls='framed hic-photo', alt='Eden, a red with white Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">Most Munchkin Bernedoodles shed lightly, some shed more, and no
        Bernedoodle is truly hypoallergenic. Where a dog falls depends on the coat that
        individual puppy grows, which is why we describe each puppy's coat to you instead
        of promising one.</p>
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <p class="eyebrow center">Three breeds, three coats</p>
  <h2 class="center">Why one litter can grow different coats</h2>
  <p class="lede center" style="max-width:56ch;margin:.5rem auto 2rem">A Munchkin
    Bernedoodle draws on three breeds, and each brings its own coat.</p>
  <div class="tri">
    <div><h3>Poodle</h3><p>The wavy to curly coat that tends to hold on to its hair.</p></div>
    <div><h3>Bernese Mountain Dog</h3><p>A coat that sheds, and sheds heavily.</p></div>
    <div><h3>Cavalier King Charles Spaniel</h3><p>A coat that sheds as well.</p></div>
  </div>
  <p class="center" style="max-width:62ch;margin:2rem auto 0">Every puppy inherits its own
    blend of the three, so two littermates can finish with noticeably different coats. As
    a rule of thumb, the curlier the coat, the less of it ends up on your floor.</p>
</div></section>

<section id="genetics"><div class="wrap">
  <p class="eyebrow center">The genetics</p>
  <h2 class="center">What decides a doodle coat</h2>
  <p class="lede center" style="max-width:60ch;margin:.5rem auto 2rem">Researchers have
    found that a few genes explain most of the coat types seen in dogs, and each puppy
    inherits its own copies of them from both parents.</p>
  <div class="tri">
    <div><h3>Length</h3><p>One gene, FGF5, largely decides whether a coat grows long or
      stays short.</p></div>
    <div><h3>Curl</h3><p>A second, KRT71, is behind the curl of the Poodle coat.</p></div>
    <div><h3>Furnishings</h3><p>A third, RSPO2, produces furnishings, the longer eyebrows
      and beard that give a doodle its teddy bear face.</p></div>
  </div>
  <p class="center" style="max-width:64ch;margin:2rem auto 0">Furnishings matter for
    shedding too. A study of more than 4,200 dogs found that furnished dogs tend to shed
    less, that a separate gene, MC5R, also reduces shedding, and that dogs carrying both
    shed the least. A doodle that does not inherit furnishings grows what geneticists call
    an improper coat, with short hair on the head, face and legs.</p>
</div></section>

{hic_pair('What hypoallergenic actually means',
  img_tag(page_lead('shiloh'), cls='framed hic-photo', alt='Shiloh, a blue merle phantom Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>There is no such thing as an allergy-free dog. The American College of Allergy, Asthma and Immunology is plain about it: no breed is non-allergenic, the proteins people react to are found in a dog\'s saliva and dander, and the length of its fur makes no difference.</p><p>Researchers have tested the idea directly. A 2012 study measured the main dog allergen in coat samples and in homes. Dogs sold as hypoallergenic, Poodles and Labradoodles among them, carried more of it in their coats than the comparison breeds, while the levels in their homes were no lower. The authors found no evidence for calling any breed hypoallergenic.</p><p>So if anyone in your home has allergies, the only reliable test is real time with a dog before you commit. Ask to meet ours on <a href="contact.html">a visit</a>.</p>',
  band='band-forest', sid='hypoallergenic')}

{hic_pair('Reading a puppy\'s coat',
  img_tag(page_lead('caleb'), cls='framed hic-photo', alt='Caleb, a red and white parti Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>The coat you see at eight weeks is a preview rather than the final coat. The adult coat comes in over the first year, and its texture often changes partway through. We can tell you whether a puppy\'s coat is looking wavy, curly or straighter, and we will, but nobody can promise how it finishes.</p>',
  flip=True)}

<section class="band-raise" id="grooming"><div class="wrap">
  <p class="eyebrow center">Grooming</p>
  <h2 class="center">Less shedding means more grooming</h2>
  <p class="lede center" style="max-width:60ch;margin:.5rem auto 2rem">A coat that holds
    its hair needs brushing, because the loose hair stays in the coat instead of landing
    on the couch, and it mats if it is left.</p>
  <div class="tri one"><div><h3>What to plan for</h3><ul class="checklist">
    <li>Brushing it through several times a week</li>
    <li>A groomer roughly every six to eight weeks</li>
    <li>Ideally, a groomer who knows doodle coats</li>
    <li>Extra brushing while the puppy coat changes over to the adult one</li>
  </ul></div></div>
</div></section>

{sibling_links('bernedoodle-shedding.html')}

{closing_band('Ask us about the coat on the puppy you are considering.', ('puppies.html', 'See available puppies'), ('contact.html', 'Arrange a visit'))}""",
      og_image=f"img/puppies/{page_lead('eden')}.jpg")

    # ---- Munchkin Bernedoodle size --------------------------------------------------------
    # Only published size facts. M_SIZE is a projection from the parents, not an observed
    # figure (no grown-litter data, Alex 2026-08-28), and the page says so. No growth-by-age
    # chart: none was supplied and inventing one is exactly what this repo forbids.
    # One litter keeps its own parents' weights beside its range. More than one, and the range
    # is given litter by litter, with the weights on the parent cards below.
    SIZE_FACTS = tied(f"""<li><span class="k">Expected adult weight</span><span class="v">{M_SIZE}</span></li>
        <li><span class="k">Mom, Troy</span><span class="v">22 lbs</span></li>
        <li><span class="k">Dad, Bip Finch</span><span class="v">19 lbs</span></li>""",
        "\n        ".join(f'<li><span class="k">{litter_names(l)}\'s litter</span><span class="v">{l["size"]}</span></li>'
                          for l in _m_litters if l["size"]))
    page("munchkin-bernedoodle-size.html",
      f"Munchkin Bernedoodle Full Grown Size | {BRAND}",
      "How big a Munchkin Bernedoodle gets full grown: "
      + tied(f"our litter's expected {M_SIZE} adult size", "the adult size we expect from each litter")
      + ", the parents' weights, and why littermates vary.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>Munchkin Bernedoodle full grown size</h1>
    </div>
    {img_tag(page_lead('jordan'), cls='framed hic-photo', alt='Jordan, a blue merle parti Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">{tied(f"Our current litter is expected to be {M_SIZE} full grown", SIZE_FULL)}. That is
        an estimate from the parents' weights rather than a measurement of grown puppies,
        and the rest of this page shows where it comes from.</p>
      <ul class="facts">
        {SIZE_FACTS}
        <li><span class="k">Typical for the cross</span><span class="v">10 to 25 lbs</span></li>
        <li><span class="k">Typical height</span><span class="v">About 12 to 15 inches at the shoulder</span></li>
      </ul>
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div>
      <p class="eyebrow">The parents</p>
      <h2>Start with the parents</h2>
      <p class="lede" style="max-width:62ch;margin:0">The best guide to how big a puppy will
        grow is the size of the dogs it came from. {tied("", f"In {T_OUR}, ")}Troy weighs 22 lbs and Bip Finch weighs
        19 lbs, so we expect most of {tied("the", "that")} litter to mature somewhere near them. We set the
        top of {tied("our", "that")} range above Troy's own weight on purpose. A puppy can outgrow both
        parents, and we would rather you plan for a slightly bigger dog than be surprised
        by one.</p>
    </div>
    <a class="btn btn-primary" href="parents.html">Meet the parents</a>
  </div>
  <div class="parent-grid">{M_PARENTS}</div>
</div></section>

<section><div class="wrap">
  <p class="eyebrow center">The parent breeds</p>
  <h2 class="center">Three breeds of very different sizes</h2>
  <p class="lede center" style="max-width:58ch;margin:.5rem auto 2rem">A Munchkin
    Bernedoodle's size draws on the Cavalier, the Poodle and the Bernese Mountain Dog.
    These are the American Kennel Club's figures for each.</p>
  <div class="tri">
    <div><h3>Cavalier King Charles Spaniel</h3><p>12 to 13 inches at the shoulder and 13
      to 18 lbs.</p></div>
    <div><h3>Poodle</h3><p>Three sizes: Toy at 10 inches or under, Miniature over 10 and
      up to 15 inches, and Standard over 15 inches.</p></div>
    <div><h3>Bernese Mountain Dog</h3><p>23 to 27.5 inches at the shoulder, and 70 to 115
      lbs.</p></div>
  </div>
</div></section>

{hic_pair('Why littermates grow to different sizes',
  img_tag(LITTER_STEM, cls='framed hic-photo' + LITTER_WIDE, alt=LITTER_ALT, sizes=PHOTO_WIDE),
  '<p>Puppies from the same litter do not all finish at one weight. Each one inherits its own mix from both sides of the cross, so a sister can mature near the bottom of the range while her brother lands near the top. That is why we give a range for the litter instead of a number for each puppy, and why we will tell you what we are seeing in the one you have your eye on.</p>',
  band='band-raise', flip=True)}

{hic_pair('When they stop growing',
  img_tag(lead('tirzah'), cls='framed hic-photo', alt='Tirzah, a black phantom Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>Small-breed dogs usually reach their adult size between 6 and 12 months of age, and the fastest growth is over by about 6 to 8 months, according to VCA Animal Hospitals. A Munchkin Bernedoodle falls in that small-breed group.</p><p>Weigh your puppy every few weeks and ask your vet whether it is on track. A steady curve matters more than hitting a particular number on a particular day.</p><p>If you want to track height too, measure the way the breed standards do: at the withers, the highest point of the shoulders, with your dog standing square on a level floor.</p>',
  sid='growth')}

{hic_pair('How small a Munchkin really is',
  img_tag(page_lead('eden'), cls='framed hic-photo', alt='Eden, a red with white Munchkin Bernedoodle puppy', sizes=PHOTO_WIDE),
  '<p>In practice, "Munchkin" means a dog you can pick up and carry. Across the cross, most adults weigh between 10 and 25 lbs and stand about 12 to 15 inches at the shoulder. A standard Bernedoodle can weigh three times that, at 70 lbs or more, which is the difference between a lap dog and a dog that fills the back seat.</p>',
  band='band-forest')}

{sibling_links('munchkin-bernedoodle-size.html')}

{closing_band('Ask us what we are seeing in the puppy you are interested in.', ('puppies.html', 'See available puppies'), ('contact.html', 'Ask us a question'))}""",
      og_image=f"img/puppies/{page_lead('jordan')}.jpg")

    # ---- Bernedoodle colors -------------------------------------------------------------
    # Every example comes from a puppy's RECORDED colour in MUNCHKINS, matched by word, so
    # nothing here is read off a photograph and the examples vanish when the litter
    # retires. A puppy can appear under more than one heading: a blue merle phantom is
    # both merle and phantom. No health or genetics claims on this page.
    COLOR_SECTIONS = [
      ("merle", "Merle and blue merle",
       "Merle is a pattern rather than a color. Patches of full color sit over a lighter, "
       "diluted version of the same color, so the coat looks marbled. On a blue merle the "
       "patches are black and the diluted areas read as gray or silver-blue, and no two "
       "merle coats are marked the same way. Merle is incompletely dominant, so one copy "
       "is usually enough for the pattern to show. Puppies that inherit merle from both "
       "parents, called double merles, may have hearing, eye and skeletal defects, which "
       "is why careful breeders do not pair two merle dogs."),
      ("phantom", "Phantom",
       "A phantom coat is one main color with lighter markings in set places: above the "
       "eyes, on the muzzle, the chest and the legs, and under the tail. The markings are "
       "usually tan. A phantom can also be merle, which gives the marbled coat the same "
       "points. They fall where the rust sits on a Bernese Mountain Dog or the tan on a "
       "black and tan Cavalier. Two genes work together to place them: MC1R, which "
       "switches between black and red pigment, and ASIP, which controls where each "
       "appears."),
      ("parti", "Parti",
       "A parti coat is mostly white with large patches of color. The patches can be any "
       "color the dog carries, including merle, so a blue merle parti is a white coat with "
       "marbled blue patches. Geneticists call this piebald or random white spotting. How "
       "much white a dog shows varies a great deal, and the markings are often uneven from "
       "one side to the other."),
      ("red", "Red",
       "Red runs from a light, warm red to a deep mahogany, and it can be solid or paired "
       "with white. " + tied("Our sire", f"Bip Finch, the sire of {T_OUR},") + " is a ruby Cavalier, which is the Cavalier name for solid red. "
       "Whether a dog makes red or black pigment is controlled largely by the MC1R gene."),
      ("tri", "Tri color",
       "Tri color is the classic Bernese look: a dark base with white on the face, chest "
       "and paws and tan or rust points on the eyebrows, cheeks and legs. The Bernese breed "
       "standard asks for a jet black base with rust over each eye, on the cheeks, the "
       "chest, all four legs and under the tail, and a white blaze and muzzle band."),
    ]
    def color_cards(word):
        hits = [m for m in MUNCHKINS if word in m[3].lower().split()]
        if not hits:
            return ""
        cards = "".join(card(sl, nm, sx, co, M_PRICE, "Munchkin Bernedoodle")
                        for sl, nm, sx, co, *_ in hits)
        return (f'\n  <p class="eyebrow" style="margin-top:1.5rem">{tied("In this litter", "With us now")}</p>'
                f'\n  <div class="pgrid cols-4">{cards}</div>')
    color_blocks = "\n".join(
        ('<section' + (' class="band-raise"' if i % 2 else '') + f' id="{w}"><div class="wrap">\n'
         f'  <h2>{h}</h2>\n  <p style="max-width:68ch">{t}</p>{color_cards(w)}\n</div></section>')
        for i, (w, h, t) in enumerate(COLOR_SECTIONS))
    page("bernedoodle-colors.html",
      f"Merle, Phantom and Parti Bernedoodle Colors | {BRAND}",
      "What merle, blue merle, phantom, parti, red and tri color mean on a Bernedoodle, "
      "shown on " + tied("the puppies in our Munchkin Bernedoodle litter.", "our own Munchkin Bernedoodle puppies."),
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>Munchkin Bernedoodle colors and patterns</h1>
    </div>
    {img_tag(LITTER_STEM, cls='framed hic-photo' + LITTER_WIDE, alt=LITTER_ALT, lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">A Bernedoodle's coat is described by two things: its colors, and
        the pattern they are laid out in. Merle, phantom and parti are patterns. Red,
        black and blue are colors. Most coats are a mix of the two.</p>
      <p>Each section below explains one of them and, where {tied("our current litter has it", "a puppy with us now has it")},
        shows you the puppies who wear it. Each puppy's price is on its own page.</p>
    </div>
  </div>
</div></section>

{color_blocks}

<section><div class="wrap">
  <div class="section-head">
    <div>
      <p class="eyebrow">The parents</p>
      <h2>Where our colors come from</h2>
      <p class="lede" style="max-width:62ch;margin:0">{tied("The litter's mom, Troy,", f"Troy, the mom of {T_OUR},")} is a blue
        merle parti Mini Multi Gen Bernedoodle, and {tied("their", "that litter's")} dad is a ruby Cavalier King
        Charles Spaniel. A puppy's coat can lighten or shift as the adult coat comes in, so
        if color matters to you, ask us what we are seeing as your puppy grows.</p>
    </div>
    <a class="btn btn-primary" href="parents.html">Meet the parents</a>
  </div>
  <div class="parent-grid">{M_PARENTS}</div>
</div></section>

{sibling_links('bernedoodle-colors.html')}

{closing_band(tied('See every puppy in the litter, with their colors.', 'See every Munchkin with us now, with their colors.'), ('puppies.html', 'See available puppies'), ('waitlist.html', 'Join the waitlist'))}""",
      og_image=f"img/puppies/{LITTER_STEM}.jpg")

    # The buying step near the top of the breed guide (2026-11-23 search review). The guide
    # carries most of the site's search impressions, and the page-one results for the breed
    # name show puppies and prices up front. Cards and prices are derived, never written.
    # The dates belong to the litters that still have puppies, not to the newest litter.
    _going = lambda l: ("ready to go home now" if home_ready(l["home"])
                        else f"can go home as soon as {_fmt_date(l['home'])}")
    _sell = [l for l in M_SHOWN if any(PUP[m[0]]["litter"] == l["slug"] for m in M_OPEN)] or [M_LITTER]
    if len(_sell) == 1:
        GUIDE_DATES = f"Born {_fmt_date(_sell[0]['born'])}, and {_going(_sell[0])}."
    else:
        GUIDE_DATES = " ".join(
            f"{litter_names(l)}'s litter was born {_fmt_date(l['born'])} and "
            f"{'is ' if home_ready(l['home']) else ''}{_going(l)}." for l in reversed(_sell))
    guide_open_cards = "\n".join(card(s_, n_, x_, c_, M_PRICE, "Munchkin Bernedoodle")
                                  for s_, n_, x_, c_, _ in M_OPEN)
    GUIDE_BUY = (f"""<section class="band-pink" id="available"><div class="wrap">
  <div class="section-head">
    <div>
      <p class="eyebrow">{AVAIL_EYEBROW}</p>
      <h2 style="margin:0">Munchkin Bernedoodle puppies you can bring home</h2>
      <p class="fine" style="margin:.35rem 0 0">{n_word(len(M_OPEN))} {'puppy is' if len(M_OPEN) == 1 else 'puppies are'} still looking for a family. {GUIDE_DATES}</p>
    </div>
    <div class="btn-row">
      <a class="btn btn-primary" href="apply.html">Apply for a puppy</a>
      <a class="btn btn-ghost" href="waitlist.html">Join the waitlist</a>
    </div>
  </div>
  <div class="pgrid cols-4" style="margin-top:1.5rem">{guide_open_cards}
  <div class="guide-price{' beside' if len(M_OPEN) % 4 else ''}{' beside-2' if len(M_OPEN) % 2 else ''}{' wide' if len(M_OPEN) % 4 in (1, 2) else ''}">
  <ul class="facts">
        {PRICE_FACTS}
  </ul>
  <p class="fine"><a href="munchkin-bernedoodle-price.html">What the price covers</a> and <a href="puppies.html">{'the whole litter' if len(M_SHOWN) <= 1 else 'every puppy with us'}</a>.</p>
  </div></div>
</div></section>""" if M_OPEN else f"""<section class="band-pink" id="available"><div class="wrap center">
  <p class="eyebrow">The next litter</p>
  <h2>Every puppy in our current {'litter' if len(M_SHOWN) <= 1 else 'litters'} has found a family</h2>
  <p class="lede" style="max-width:60ch;margin:0 auto">Waitlist families hear about the next litter first, in the order they joined.</p>
  <div class="btn-row" style="justify-content:center;margin-top:1.25rem"><a class="btn btn-primary" href="waitlist.html">Join the waitlist</a></div>
</div></section>""")
    page("what-is-a-munchkin-bernedoodle.html", f"What Is a Munchkin Bernedoodle? | {BRAND}",
      "A plain-language guide to the Munchkin Bernedoodle: the cross, the size, the coat, and the temperament, from a family that breeds them.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Breed guide</p>
      <h1>What is a Munchkin Bernedoodle?</h1>
    </div>
    {img_tag('shiloh-01', cls='framed hic-photo', alt='Shiloh, a blue merle phantom Munchkin Bernedoodle puppy', lazy=False, priority=True, sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p class="lede">A Munchkin Bernedoodle is an intentionally small Bernedoodle cross.
      {tied("Ours come", f"The puppies in {T_OUR} come")} from a Mini Multi Gen Bernedoodle mom and an AKC Cavalier King Charles
      Spaniel dad, which brings the size down naturally and adds the Cavalier's
      famously gentle temperament.</p>
    </div>
  </div>
</div></section>

{GUIDE_BUY}

<section><div class="wrap">
  <div class="grid-2 narrow-right hic hic-flip">
    <div class="col-title hic-head"><h2>Where the small size comes from</h2></div>
    {img_tag('troy-01', folder='dogs', cls='framed hic-photo', alt='Troy, our 22 lb Mini Multi Gen Bernedoodle dam', sizes=PHOTO_WIDE)}
    <div class="hic-copy">
      <p>The name confuses people, so here is the honest version. "Munchkin"
        describes small overall size. A Munchkin Bernedoodle is a little dog that keeps
        the Bernedoodle look, usually somewhere between 10 and 25 lbs full grown, where
        a standard Bernedoodle can reach 70 lbs or more.</p>
      <p>{tied("Ours come", f"The puppies in {T_OUR} come")} from a small mom at 22 lbs bred to a small dad at 19 lbs. Troy's full
        panel is on the <a href="parents.html">parents</a> page so you can read it for
        yourself rather than take our word for it, and Bip Finch's will go up the same way
        once we have a legible copy of it.</p>
      <p>For what that means for {tied("this", "each")} litter, see
        <a href="munchkin-bernedoodle-size.html">how big a Munchkin Bernedoodle gets full
        grown</a>.</p>
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <h2 class="center">The three breeds behind the cross</h2>
  <div class="grid-3" style="margin-top:2rem">
    <article class="packet">{img_tag('troy-01', folder='dogs', alt='A Mini Multi Gen Bernedoodle', sizes='(max-width:600px) 94vw, (max-width:960px) 46vw, 31vw')}
      <div class="packet-body"><p class="packet-name">Bernese and Poodle</p>
        <p class="fine">The Bernedoodle side. From the Bernese come the merle and
          parti coats and an easygoing sweetness. From the Poodle come brains and
          the wavy, often lower-shedding coat.</p></div></article>
    <article class="packet">{img_tag('cavalier-sire-01', folder='dogs', alt='A ruby Cavalier King Charles Spaniel', sizes='(max-width:600px) 94vw, (max-width:960px) 46vw, 31vw')}
      <div class="packet-body"><p class="packet-name">Cavalier King Charles</p>
        <p class="fine">The small frame, and the calm, cuddly, devoted nature the
          breed is famous for. This is the side that makes them lap dogs.</p></div></article>
    <article class="packet">{img_tag('jordan-01', alt='Jordan, a Munchkin Bernedoodle puppy', sizes='(max-width:600px) 94vw, (max-width:960px) 46vw, 31vw')}
      <div class="packet-body"><p class="packet-name">The result</p>
        <p class="fine">A small, sturdy, affectionate companion with doodle looks and
          a Cavalier heart. Usually 10 to 25 lbs full grown.</p></div></article>
  </div>
</div></section>

<section class="band-forest"><div class="wrap grid-2 narrow-left hic">
  <div class="hic-head"><h2>Honest words about the coat</h2></div>
  {img_tag('havilah-03', cls='framed hic-photo', alt='Close view of a Munchkin Bernedoodle puppy coat', sizes=PHOTO_WIDE)}
  <div class="hic-copy">
    <p>Doodle coats vary by individual puppy, even within one litter. Many are wavy
      to curly and shed lightly. Some shed more. We will not promise you a
      non-shedding or hypoallergenic dog, because no honest breeder can.</p>
    <p>What we will do is tell you exactly what we see in the coat of the puppy you
      ask about, and let you feel it yourself when you visit.</p>
    <p>Color is a separate question from coat type, and our
      <a href="bernedoodle-colors.html">guide to Bernedoodle colors</a> covers merle,
      phantom, parti, red and tri color.</p>
    <p>For shedding, allergies and grooming in more depth, read our
      <a href="bernedoodle-shedding.html">honest answer to whether Bernedoodles shed</a>.</p>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <p class="eyebrow center">Explore the breed</p>
  <h2 class="center">Everything else to know before you choose</h2>
  <div class="hub-cards" style="margin-top:2rem">{guide_cards()}</div>
</div></section>

<section style="margin-bottom:0"><div class="wrap">
  <p class="eyebrow center">Common questions</p>
  <h2 class="center">Everything families ask us</h2>
  <p class="lede center" style="max-width:62ch;margin:0 auto 2rem">Tap any question.
    If yours is not here, call or text and ask; we would rather answer twice than
    have you guess.</p>
  <div class="faq">
{faq_html}
  </div>
  <div class="section-cta">
    <p>Still deciding? Meet them on <a href="contact.html">a visit or a video call</a> first.</p>
    <a class="btn btn-primary" href="{'munchkin-bernedoodles.html' if SHOW_DOBERMANS else 'puppies.html'}">See available puppies</a>
    <a class="btn btn-ghost" href="waitlist.html">Join the waitlist</a>
  </div>
</div></section>""",
      extra_head=f'<script type="application/ld+json">{faq_ld}</script>\n')

    M_DOGS = adult_rows()
    D_DOGS = (
      dog_row("mira-01", "Mira", "Doberman Pinscher", "Kingdom&rsquo;s Miraculous Grace",
        "Mira is an amazing girl. We love her sweet disposition, her love of guarding "
        "the property, her desire to be a lapdog, and her inquisitive, intelligent "
        "expression. She gets along beautifully with other dogs and with children, and "
        "she makes us feel safe.",
        [("AKC number:", "WS85545303. 70 lbs, black and rust."),
         ("Genetic testing:", "tested through GenSol. Clear, carrier only for DCM3. "
          + '<span class="chip chip-draft">Confirm DCM3 vs DM3</span>'),
         ("OFA:", "certified for heart, by EKG and holter, and for eyes.")],
        [("View Mira\u2019s GenSol Results (PDF)",
          "https://gensol2storageaccount.blob.core.windows.net/certificates/eb11a34d-fa1e-4a4b-ac2f-b5b5bcc6d48e/gensolresult534262.pdf"),
         ("View Mira\u2019s OFA Record", "https://ofa.org/advanced-search?appnum=2720473")],
        ) +
      dog_row("doberman-sire-01", "Our Doberman sire", "Doberman Pinscher", None,
        "Our sire is a big, striking red and rust boy at 100 lbs, and an easy dog to "
        "live with. He is where the Doberman puppies get their size and their steady "
        "confidence. " + CHIP_SAMPLE,
        [("Weight:", "100 lbs, red and rust."),
         ("Genetic testing:", "tested clear."),
         ("Registration:", "name and AKC number being added. " + CHIP_DRAFT)],
        []))

    page("parents.html", f"The Parents and Their Health | {BRAND}",
      ("Meet the parents: Troy the Mini Multi Gen Bernedoodle, our AKC Cavalier sire, "
       "Mira the health-tested Doberman dam, and our Doberman sire, with testing and "
       "records for each." if SHOW_DOBERMANS else
       "Meet the parents: Troy the Mini Multi Gen Bernedoodle and our AKC Cavalier "
       "sire, with testing and records for each."
       if ONLY_TROYS and [a["slug"] for a in listed_adults()] == ["troy", "bip-finch"] else
       f"Meet the parents of our puppies, {_and(a['name'] for a in listed_adults())}, with testing "
       "and records for each."),
      f"""<section style="padding-bottom:0"><div class="wrap">
  <p class="eyebrow">The parents</p>
  <h1>The parents, and what they are tested for</h1>
  <p class="lede" style="max-width:74ch">Health claims are easy to make and hard to
    check. So each dog gets their own testing listed here, and where a record exists we
    link the record itself and put a QR beside it. Scan it with your phone and read the
    original.</p>
</div></section>

<section><div class="wrap">
  <div class="dogpair">{M_DOGS}</div>
  {dob('<div class="dogpair">' + D_DOGS + '</div>')}
</div></section>

{dob_carrier_section_html()}


<section class="band-raise" style="margin-bottom:0"><div class="wrap grid-2 narrow-left">
  <div>
    <p class="eyebrow">Every puppy, before go-home</p>
    <h2>What happens before a puppy leaves us</h2>
    <ul class="checklist">
      <li>Examination by a licensed veterinarian</li>
      <li>Age-appropriate vaccinations and deworming, records in the go-home folder</li>
      <li>Microchipped</li>
      <li>Early neurological stimulation from the first weeks</li>
      <li>A written health guarantee</li>
    </ul>
    <div class="btn-row">
      <a class="btn btn-primary" href="health-guarantee.html">Read the health guarantee</a>
    </div>
  </div>
  {img_tag('eden-02', cls='framed', alt='A Munchkin Bernedoodle puppy being held')}
</div></section>""")

    _dams = list(dict.fromkeys(l["dam"] for l in reversed(SHOWN_LITTERS or [M_LITTER])))
    MOMS = ("their mom" if len(_dams) == 1 else "their moms") + ",\n      " + _and(
        f'<a href="parents.html">{ADULTS[d]["name"]}</a>' for d in _dams)
    page("about.html", "About Hope and Joy | Bless Your Paws Puppies",
      f"Two sisters raising {BREEDS_PHRASE + 's' if SHOW_DOBERMANS else PLURALS_TXT} in their northern Indiana home. Meet Hope and Joy and see how we raise our puppies.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">About us</p>
      <h1>Two sisters, one standard</h1>
    </div>
    <div class="hic-photo">
      <img class="framed wide16" fetchpriority="high" decoding="sync"
        src="img/hope-and-joy.jpg?v={V}"
        srcset="img/r/hope-and-joy-640.webp?v={V} 640w, img/r/hope-and-joy-1000.webp?v={V} 1000w, img/r/hope-and-joy-1400.webp?v={V} 1400w, img/r/hope-and-joy-1672.webp?v={V} 1672w"
        sizes="(max-width:900px) 94vw, 56vw"
        alt="Hope and Joy, the twin sisters behind Bless Your Paws Puppies"
        width="1672" height="941" decoding="async">
    </div>
    <div class="hic-copy">
      <p class="lede">We are Hope and Joy, twin sisters raising puppies in our
        northern Indiana home. {'Hope raises the Munchkin Bernedoodles and Joy raises the Doberman Pinschers, and every litter' if SHOW_DOBERMANS else 'Every litter'} is raised the same way: in the house,
        around our nieces and nephews, in the middle of everything.</p>
      <p>We grew up in a big family with dogs always underfoot, and that is where the
        love for them started. Our puppies grow up the same way. By the time a puppy
        leaves us it has heard the doorbell and a houseful of nieces, nephews and
        cousins, and it has been held every single day.</p>
      <p class="faith-note">We are Christians, and everything we do here we hope brings
        glory to God. If you have never heard the good news about Jesus, we would love
        for you to <a href="https://www.youtube.com/watch?v=mIeRU12STNw&amp;t=200s"
        target="_blank" rel="noopener">watch this short film</a>.</p>
      <div class="btn-row">
        <a class="btn btn-primary" href="contact.html">Say hello</a>
        <a class="btn btn-ghost" href="process.html">How reserving works</a>
      </div>
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap grid-2 lean-left hic hic-flip">
  <div class="hic-head"><h2>Why we do it this way</h2></div>
  {img_tag('joshua-02', cls='framed hic-photo', alt='A Munchkin Bernedoodle puppy in the grass', sizes='(max-width:900px) 94vw, 56vw')}
  <div class="hic-copy">
    <p>A puppy's first eight weeks decide a lot about the dog they become. That is
      why ours are never raised apart from the household. The first weeks include early
      neurological stimulation, and after that it is steady desensitizing: new sounds,
      new textures, new smells. The point is to build confidence, not to startle it out
      of them.</p>
    <p>They grow up in the room where we groom, so the blow dryer is an ordinary noise to
      them. The vacuum runs. There is usually music on. They have hard floors under their
      feet and time out on the deck, and grass comes a little later.</p>
    <p>Before you decide, we would love for you to meet the puppies and {MOMS}{', who lives here with us' if _dams == ['troy'] else ''}. Visits are by appointment,
      and video calls work well for families further away.</p>
  </div>
</div></section>

<section class="closing" style="margin-bottom:0"><div class="wrap">
  <div class="inner">
   <div class="closing-copy">
    <h2>Come and meet them</h2>
    <p class="contact-line">Visits are by appointment, and video calls work well if
      you are further away.</p>
    <div class="contact-pair">
      <a class="contact-tile" href="{PHONE_HREF}">
        <span class="ct-label">{'Hope, Munchkins' if SHOW_DOBERMANS else 'Hope'}</span>
        <span class="ct-value">{PHONE_DISPLAY}</span>
      </a>
{dob('      <a class=' + chr(34) + 'contact-tile' + chr(34) + ' href=' + chr(34) + JOY_PHONE_HREF + chr(34) + '>' + chr(10) + '        <span class=' + chr(34) + 'ct-label' + chr(34) + '>Joy, Dobermans</span>' + chr(10) + '        <span class=' + chr(34) + 'ct-value' + chr(34) + '>' + JOY_PHONE_DISPLAY + '</span>' + chr(10) + '      </a>')}
      <a class="contact-tile" href="mailto:{EMAIL}">
        <span class="ct-label">Email us</span>
        <span class="ct-value">{EMAIL}</span>
      </a>
    </div>
    <div class="btn-row">
      <a class="btn btn-primary" href="puppies.html">See available puppies</a>
      <a class="btn btn-ghost" href="contact.html">Send an inquiry</a>
    </div>
   </div>
   {desktop_only_img('shiloh-04', cls='framed closing-photo hide-mobile', alt='Shiloh, a blue merle phantom Munchkin Bernedoodle puppy', sizes='50vw', priority=False)}
  </div>
</div></section>""")

    SHARED_KIT = [k for k in M_KIT if k in D_KIT]
    M_ONLY_KIT = [k for k in M_KIT if k not in D_KIT]
    D_ONLY_KIT = [k for k in D_KIT if k not in M_KIT]
    dob_kit_col = dob('<div><h3>Doberman Pinschers</h3><ul class="checklist">'
                      + ''.join(f'<li>{i}</li>' for i in D_ONLY_KIT) + '</ul></div>')
    # With two litters the useful split is shared versus breed-specific. With one there is
    # nothing to contrast, so it is a single list rather than two cards saying the same
    # thing in two halves.
    if SHOW_DOBERMANS:
        kit_cards = ('<div><h3>Every puppy</h3><ul class="checklist">'
                     + ''.join(f'<li>{i}</li>' for i in SHARED_KIT) + '</ul></div>'
                     '<div><h3>Munchkin Bernedoodles</h3><ul class="checklist">'
                     + (''.join(f'<li>{i}</li>' for i in M_ONLY_KIT)
                        or '<li>The shared list above</li>') + '</ul></div>'
                     + dob_kit_col)
    elif OTHER_BREEDS:
        # Shared by every breed first, then what each adds. A breed whose list is still empty
        # shows nothing, and nothing is then called shared.
        kits = [b for b in ACTIVE_BREEDS if b["kit"]]
        shared = [k for k in M_KIT if all(k in b["kit"] for b in ACTIVE_BREEDS)]
        kit_cards = "".join(
            f'<div><h3>{h}</h3><ul class="checklist">' + "".join(f"<li>{i}</li>" for i in items) + "</ul></div>"
            for h, items in [("Every puppy", shared)]
                + [(b["plural"], [k for k in b["kit"] if k not in shared]) for b in kits] if items)
    else:
        kit_cards = ('<div><h3>Every puppy goes home with</h3><ul class="checklist">'
                     + ''.join(f'<li>{i}</li>' for i in M_KIT) + '</ul></div>')

    steps = [
      ("Say hello", "havilah-02",
       "Browse the <a href=\"puppies.html\">available puppies</a>, then call, text, or "
       "send the inquiry form. Tell us "
       "a little about your family and who caught your eye. There is no application fee "
       "and no pressure.",
       'Most families text a photo of the puppy they like. '
       '<a href="puppies.html">See who is available</a>.'),
      ("Meet the puppy", "malcolm-02" if SHOW_DOBERMANS else "jordan-02",
       f"We set up a visit or a video call so you can meet the puppy, their mom{' Troy' if _dams == ['troy'] else ''}, "
       "and us. Ten minutes is usually enough to know. We would rather talk you out "
       "of the wrong puppy than sell you one.",
       "Visits are by appointment. Our exact location is shared once your visit is booked."),
      ("Apply", "eden-02",
       "A short <a href=\"apply.html\">application</a> comes before a deposit. It tells us "
       "who the puppy would be going home to, and it puts the terms in front of you so "
       "none of them is a surprise later.",
       "It takes a couple of minutes."),
      ("Reserve with a deposit", "caleb-01",
       f"A {SITE.deposit} deposit holds your puppy while they finish growing up with us. It "
       "applies to your balance, and it is transferable to another available puppy if "
       "your plans change.",
       'The deposit is non-refundable. You can move it to another available puppy.'),
      ("Watch them grow", "jericho-02",
       "We send photos and updates right up to go-home day, and you can ask for more "
       "any time. Plenty of families end up on a first-name basis with us before they "
       "ever pick the puppy up.",
       "Ask us anything in between. We would rather over-communicate."),
      ("Go-home day", "shiloh-02",
       "Puppies go home at eight weeks or after, once they have had their vet check. You "
       "leave with the "
       "health records, the paperwork, and a puppy who already knows what a family sounds "
       "like.",
       'Pickup is by appointment.'),
    ]
    steps_html = "\n".join(
      f'''    <article class="step">
      <div class="step-media">{img_tag(stem, alt=title, sizes="(max-width:460px) 92vw, (max-width:760px) 46vw, (max-width:1100px) 30vw, 19vw", lazy=(i > 1), priority=(i == 1))}</div>
      <div class="step-head"><span class="step-num">{i}</span><h2 class="h3">{title}</h2></div>
      <p>{body}</p>
      <p class="fine">{note}</p>
    </article>'''
      for i, (title, stem, body, note) in enumerate(steps, 1))

    page("process.html", "How It Works | Bless Your Paws Puppies",
      f"From first hello to go-home day: inquire, meet the puppy, reserve with a {SITE.deposit} deposit, watch them grow, and take your puppy home.",
      f"""<section style="padding-bottom:0"><div class="wrap">
  <p class="eyebrow">How it works</p>
  <h1>From first hello to go-home day</h1>
  <p class="lede" style="max-width:68ch">{n_word(len(steps))} steps, no pressure, and a real
    conversation somewhere in the middle. Here is exactly what happens, so nothing
    about buying a puppy from us is a surprise.</p>
</div></section>

<section style="padding-top:.5rem"><div class="wrap">
  <div class="steps-row">
{steps_html}
  </div>
</div></section>

<section class="band-forest"><div class="wrap">
  <p class="eyebrow center">In the go-home bag</p>
  <h2 class="center">What comes home with your puppy</h2>
  <p class="lede center" style="max-width:56ch;margin:.5rem auto 2rem">{'Both litters leave' if SHOW_DOBERMANS else 'Every puppy leaves'}
    with their paperwork, their food, and something that smells like home.</p>
  <div class="tri{' one' if kit_cards.count('<h3>') == 1 else ''}">
    {kit_cards}
  </div>
  <div class="section-cta">
    <p>{'Both litters come with a' if SHOW_DOBERMANS else 'Every puppy comes with a'} <a href="health-guarantee.html">written health guarantee</a>.</p>
    <a class="btn btn-primary" href="health-guarantee.html">Read the guarantee</a>
  </div>
</div></section>

<section id="delivery"><div class="wrap">
  <p class="eyebrow center">If you are not local</p>
  <h2 class="center">Too far to visit? We can still get her to you</h2>
  <p class="lede center" style="max-width:56ch;margin:.5rem auto 2rem">We would rather you
    came and met her, and a video call is the next best thing. Distance does not have to
    end the conversation.</p>
  <div class="partner">
    <img class="partner-logo" src="{FF_LOGO}{asset_v(FF_LOGO)}"
      alt="{FF_NAME} Pet Transportation" width="420" height="331" loading="lazy" decoding="async">
    <div class="partner-copy">
      <p>We work with <strong>{FF_NAME}</strong>, a pet transportation company in {FF_TOWN},
        about ten miles from us. They have been moving puppies since 2019 and run regular
        ground routes to the East Coast, the West Coast and the South. When the timing calls
        for it they can fly a puppy with a chaperone, or meet you at an airport.</p>
      <p class="fine">You arrange delivery and pay for it with {FF_NAME} directly, not
        through us. Ask them for a quote before you reserve, so the whole cost is in front
        of you when you decide.</p>
      <div class="btn-row">
        <a class="btn btn-primary" href="{FF_QUOTE_URL}" target="_blank" rel="noopener">Get a delivery quote</a>
        <a class="btn btn-ghost" href="{FF_TEL}">{FF_PHONE}</a>
      </div>
      <p class="fine">Or email <a href="mailto:{FF_EMAIL}">{FF_EMAIL}</a>.</p>
    </div>
  </div>
</div></section>

<section class="band-pink" style="margin-bottom:0"><div class="wrap grid-2 narrow-left hic">
  <div class="hic-head">
    <p class="eyebrow">Before you ask</p>
    <h2>The questions we get most</h2>
  </div>
  {img_tag('eden-03', cls='framed hic-photo', alt='A Munchkin Bernedoodle puppy')}
  <div class="hic-copy">
    <p><strong>How do payments work?</strong> The {SITE.deposit} deposit reserves your puppy
      online and comes off the balance. The balance is due before or at pickup. The price
      is {SITE.price} plus sales tax, or {SITE.cash} plus sales tax if you pay the whole
      amount in cash, deposit included, which takes {SITE.cash_off} off the fee.{SITE.which} We take card or cash, not
      checks. <a href="munchkin-bernedoodle-price.html">See the {'full' if len(SITE_BREEDS) <= 1 else 'Munchkin Bernedoodle'} price breakdown</a>.</p>
    <p><strong>Can we visit first?</strong> Yes, and we encourage it. Video calls work
      well for families further away.</p>
    <p><strong>Do you deliver?</strong> Yes, through {FF_NAME}, a transport company near
      us. They run regular routes to the coasts and can fly a puppy with a chaperone. You
      book and pay them directly. <a href="#delivery">See delivery options</a>.</p>
    <p><strong>Will my puppy shed?</strong> It varies by puppy, even in one litter. We
      never promise a non-shedding coat.
      <a href="bernedoodle-shedding.html">More on shedding and allergies</a>.</p>
  </div>
</div></section>""")

    page("contact.html", "Contact | Bless Your Paws Puppies",
      "Ask about an available puppy or plan a visit. Call or text Hope, email us, or send the inquiry form. We are in Warsaw and Winona Lake, Indiana.",
      f"""<section><div class="wrap">
  <div class="contact-grid">
    <div class="cg-head">
      <p class="eyebrow">Contact</p>
      <h1 style="margin-bottom:0">Say hello</h1>
    </div>
    <div class="cg-gap" aria-hidden="true"></div>
    <div>
      <p class="lede" style="margin:0 0 1.25rem">The fastest way to reach us is a call
        or a text. Tell us which puppy caught your eye and a little about your family,
        and we will get right back to you.</p>
      <div class="formcard">
        <h2 style="margin-top:0">Send an inquiry</h2>
        <form data-guard data-form="inquiry" action="{FORM_INQUIRY}" method="POST">
        <input type="hidden" name="_subject" value="New puppy inquiry from your website">
        {hp.format(i="c")}<div class="field"><label for="name">Your name</label><input id="name" name="name" required></div>
        <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required></div>
        <div class="field"><label for="phone">Phone (optional)</label><input id="phone" name="phone"></div>
        <div class="field"><label for="message">Which puppy caught your eye, and a little about your family</label>
          <textarea id="message" name="message" required></textarea></div>
        <button class="btn btn-primary" type="submit">Send inquiry</button>
        <p class="guard-msg">{FALLBACK_INQUIRY}</p>
        </form>
      </div>
    </div>
    <div>
      <div class="formcard">
        <h2 style="margin-top:0">How to reach us</h2>
        <ul class="facts">
          <li><span class="k">{'Hope, Munchkin Bernedoodles' if SHOW_DOBERMANS else 'Hope'}</span>
            <span class="v"><a href="{PHONE_HREF}">{PHONE_DISPLAY}</a></span></li>
{dob('          <li><span class=' + chr(34) + 'k' + chr(34) + '>Joy, Dobermans</span>' + chr(10) + '            <span class=' + chr(34) + 'v' + chr(34) + '><a href=' + chr(34) + JOY_PHONE_HREF + chr(34) + '>' + JOY_PHONE_DISPLAY + '</a></span></li>')}
          <li><span class="k">Email</span>
            <span class="v"><a href="mailto:{EMAIL}">{EMAIL}</a></span></li>
          <li><span class="k">Where</span><span class="v">{AREA}</span></li>
          <li><span class="k">Visits</span><span class="v">By appointment</span></li>
        </ul>
        <p class="fine" style="margin-bottom:0">Our exact location is shared once your
          visit is scheduled. Video calls work well for families further away.</p>
      </div>
      {img_tag('jordan-01', cls='framed', alt='Jordan, a blue merle parti Munchkin Bernedoodle puppy', sizes='(max-width:900px) 94vw, 44vw', lazy=False, priority=True)}
    </div>
  </div>
</div></section>

""")

    # Only available puppies. An adopted one is not on offer, so she is not selectable;
    # the colour is there because buyers remember "the blue merle girl" long before a name.
    APPLY_PUPPY_OPTIONS = "\n".join(
        f'      <option value="{nm}" data-slug="puppy-{sl}">{nm} &middot; '
        f'{sx.lower()}, {cl.lower()}{", " + pup_breed(sl)["name"] if len(SITE_BREEDS) > 1 and sl in PUP else ""}</option>'
        for sl, nm, sx, cl, _ in list(PUBLISHED) + D_LIST if sl not in SPOKEN_FOR)

    # How the family found us (2026-11-23 search review): every application so far arrived
    # as a direct visit, so no channel could be credited. Required, sent to Hope with the
    # rest of the application, and passed to GA4 as heard_about on generate_lead.
    HEARD_OPTIONS = "\n".join(f"      <option>{o}</option>" for o in (
        "Google search", "Google Maps or our Google listing", "Facebook or Instagram",
        "ChatGPT or another AI assistant", "Puppy Connection", "Lancaster Puppies",
        FF_NAME, "A friend or family member", "Other"))
    page("apply.html", f"Puppy Application | {BRAND}",
      f"A short application comes before a deposit. Tell us about your home and "
      f"acknowledge the terms, and we will be in touch.",
      f"""<section><div class="wrap prose">
  <p class="eyebrow">Before a deposit</p>
  <h1>Puppy application</h1>
  <p class="lede">This comes before a deposit, and it is short on purpose. It tells us
    who a puppy would be going home to, and it puts the terms in front of you so nothing
    about them is a surprise later.</p>

  <form data-guard data-applied data-form="application" action="{FORM_APPLY}" method="POST">
  <input type="hidden" name="_subject" value="New puppy application from your website">
  {hp.format(i="a")}
  <div class="field"><label for="aname">Your name</label>
    <input id="aname" name="name" required></div>
  <div class="field"><label for="aemail">Email</label>
    <input id="aemail" name="email" type="email" required></div>
  <div class="field"><label for="aphone">Phone</label>
    <input id="aphone" name="phone" required></div>
  <div class="field"><label for="astreet">Street address</label>
    <input id="astreet" name="address_street" autocomplete="street-address" required></div>
  <div class="field-row">
    <div class="field"><label for="acity">City</label>
      <input id="acity" name="address_city" autocomplete="address-level2" required></div>
    <div class="field"><label for="astate">State</label>
      <input id="astate" name="address_state" autocomplete="address-level1" required></div>
    <div class="field"><label for="azip">ZIP</label>
      <input id="azip" name="address_zip" autocomplete="postal-code" inputmode="numeric" required></div>
  </div>
  <div class="field"><label for="apup">Which puppy are you interested in?</label>
    <select id="apup" name="puppy">
      <option value="">Still deciding</option>
{APPLY_PUPPY_OPTIONS}
      <option>A future litter</option>
    </select></div>
  <div class="field"><label for="awhen">This litter, or a future one?</label>
    <select id="awhen" name="timing">
      <option>This litter</option>
      <option>A future litter</option>
      <option>Either, whichever fits</option>
    </select></div>
  <div class="field"><label for="ahome">Who is at home?</label>
    <input id="ahome" name="household"
      placeholder="Adults, and the ages of any children"></div>
  <div class="field"><label for="apets">Any other pets?</label>
    <input id="apets" name="pets" placeholder="Dogs, cats, or none"></div>
  <div class="field"><label for="aplace">Where will the puppy live?</label>
    <select id="aplace" name="home_type">
      <option>House with a yard</option>
      <option>House without a yard</option>
      <option>Apartment or condo</option>
      <option>Farm or acreage</option>
    </select></div>
  <div class="field"><label for="aexp">Have you raised a puppy before?</label>
    <select id="aexp" name="experience">
      <option>Yes</option>
      <option>No, this is our first</option>
      <option>Not for a long time</option>
    </select></div>
  <div class="field"><label for="apickup">Picking up in person?</label>
    <select id="apickup" name="pickup">
      <option>Yes, we will come to you</option>
      <option>We would need help with travel</option>
    </select></div>
  <div class="field"><label for="aheard">How did you hear about us?</label>
    <select id="aheard" name="heard_about" required>
      <option value="">Choose one</option>
{HEARD_OPTIONS}
    </select></div>
  <div class="field"><label for="anote">Anything you would like us to know?</label>
    <textarea id="anote" name="message" rows="3"></textarea></div>

  <fieldset class="acks">
    <legend>Please read and check each one</legend>
    <label class="ack"><input type="checkbox" name="ack_deposit" value="yes" required>
      <span>I understand the {SITE.deposit} deposit is <strong>non-refundable</strong>. If I
      change my mind about which puppy, it can be moved to another available puppy.</span></label>
    <label class="ack"><input type="checkbox" name="ack_price" value="yes" required>
      <span>I understand the adoption fee is {SITE.price}, that <strong>{IN_TAX_PCT} Indiana
      sales tax is added</strong>, and that the {SITE.cash} cash fee applies only when
      the deposit and the balance are both paid in cash.{SITE.which}</span></label>
    <label class="ack"><input type="checkbox" name="ack_home" value="yes" required>
      <span>I understand puppies go home at <strong>eight weeks or after</strong>, and that
      if a puppy is returned to us the purchase price is not refunded except where our
      <a href="health-guarantee.html">written health guarantee</a> provides otherwise.</span></label>
    <label class="ack"><input type="checkbox" name="ack_companion" value="yes" required>
      <span>I understand this puppy is sold as a <strong>family companion</strong> and
      will not be used for breeding.</span></label>
    <label class="ack"><input type="checkbox" name="ack_adult" value="yes" required>
      <span>I am 18 or older, and the answers above are my own.</span></label>
  </fieldset>

  <button class="btn btn-primary" type="submit">Send application</button>
  <p class="guard-msg">{FALLBACK_APPLY}</p>
  </form>

  <p class="fine">The <a href="purchase-agreement.html">purchase agreement</a> and the
    <a href="health-guarantee.html">health guarantee</a> are the documents that govern a
    sale. Read them before you send a deposit, and ask us about anything in them.</p>
</div></section>""")

    # A breed that is coming is a waitlist choice before it is anything else on the site.
    _wait = [b for b in BREEDS if b["status"] in ("active", "coming") and b["slug"] != "doberman-pinscher"]
    WAIT_OPTIONS = "".join(f"\n        <option>{b['plural']}</option>" for b in _wait if b["slug"] != GUIDE_BREED)
    page("waitlist.html", "Join the Waitlist | Bless Your Paws Puppies",
      f"Join the waitlist to hear about new {_and(b['name'] for b in _wait)} litters before they are listed. Waitlist families get first pick.",
      f"""<section><div class="wrap">
  <p class="eyebrow">The waitlist</p>
  <h1>Hear about litters first</h1>
  <div class="grid-2" style="align-items:start;margin-top:1.25rem">
  <div>
    <p class="lede">Our litters tend to reserve quickly. One puppy from {tied('''the current
      litter''', T_OUR)} went home to a waitlist family before it was ever listed publicly.</p>
    <p>Joining costs nothing and commits you to nothing. When a new litter arrives,
      waitlist families hear first, in the order they joined, and get first chance to
      reserve.</p>
    {img_tag('jordan-02', cls='framed', alt='Jordan, a blue merle parti Munchkin Bernedoodle puppy', lazy=False, priority=True)}
  </div>
  <div class="formcard">
    <h2 style="margin-top:0">Add your name</h2>
    <form data-guard data-form="waitlist" action="{FORM_WAITLIST}" method="POST">
    <input type="hidden" name="_subject" value="New waitlist signup from your website">
    {hp.format(i="w")}<div class="field"><label for="wname">Your name</label><input id="wname" name="name" required></div>
    <div class="field"><label for="wemail">Email</label><input id="wemail" name="email" type="email" required></div>
    <div class="field"><label for="wphone">Phone (optional)</label><input id="wphone" name="phone"></div>
    <div class="field"><label for="wstreet">Street address</label>
      <input id="wstreet" name="address_street" autocomplete="street-address" required></div>
    <div class="field-row">
      <div class="field"><label for="wcity">City</label>
        <input id="wcity" name="address_city" autocomplete="address-level2" required></div>
      <div class="field"><label for="wstate">State</label>
        <input id="wstate" name="address_state" autocomplete="address-level1" required></div>
      <div class="field"><label for="wzip">ZIP</label>
        <input id="wzip" name="address_zip" autocomplete="postal-code" inputmode="numeric" required></div>
    </div>
    <div class="field"><label for="wline">Which puppies are you hoping for?</label>
      <select id="wline" name="line">
        <option>Munchkin Bernedoodles</option>
{dob('        <option>Doberman Pinschers</option>')}{WAIT_OPTIONS}
        <option>{'Either, tell me about both' if len(_wait) + SHOW_DOBERMANS <= 2 else 'Any of them, tell me about each'}</option>
      </select></div>
    <div class="field"><label for="wwhen">When are you hoping to bring a puppy home?</label>
      <input id="wwhen" name="timing" placeholder="This year, next spring, whenever the right one comes"></div>
    <button class="btn btn-primary" type="submit">Join the waitlist</button>
    <p class="guard-msg">{FALLBACK_WAITLIST}</p>
    </form>
  </div>
  </div>
</div></section>""")

    items = []
    for p in PUPPIES:
        b = pup_breed(p["slug"])
        if b["status"] != "active" or (p["litter"] in _current and not p["color"]):
            continue
        for stem in p["photos"]:
            items.append((stem, p["name"], "munchkin" if b["slug"] == GUIDE_BREED else b["slug"], p["slug"]))
    for s, n, _, c, _ in D_LIST:
        for i in range(1, COUNTS[s] + 1):
            items.append((f"{s}-{i:02d}", n, "doberman", s))
    # tiles sit in their own grid, not the section column, so they need their own hint
    # breakpoints derived from the grid itself: 2 columns need 260*2+20 = 540px of wrap,
    # so 574px of viewport; 3 need 820 -> 873; 4 need 1100 -> 1171; 5 need 1380 -> 1469.
    # Above 1660 the wrap caps at 1560 and the tile is a fixed 296px.
    GAL_SIZES = ("(max-width:573px) 94vw, (max-width:872px) 46vw, "
                 "(max-width:1170px) 30vw, (max-width:1468px) 23vw, "
                 "(max-width:1659px) 18vw, 296px")
    gal = "\n".join(f'<a data-line="{line}" data-pup="{slug}" href="{"puppies.html" if slug not in PUP else listing(pup_breed(slug)) + ".html" if slug in RETIRED else f"puppy-{slug}.html"}">'
                    f'{img_tag(stem, alt=name, sizes=GAL_SIZES, lazy=(k>0), priority=(k==0))}</a>'
                    for k, (stem, name, line, slug) in enumerate(items))
    pup_opts = "\n".join(f'        <option value="{sl}">{nm}</option>'
                         for sl, nm, *_ in list(PUBLISHED) + D_LIST)
    _lines = {line for _, _, line, _ in items}
    _more = [b for b in OTHER_BREEDS if b["slug"] in _lines]
    page("gallery.html", "Photo Gallery | Bless Your Paws Puppies",
      (f"Photos of every {BREEDS_PHRASE} puppy with us right now. Click any photo "
       "to go straight to that puppy and see what is still available."
       if not SHOW_DOBERMANS else
       "Photos of every Munchkin Bernedoodle and Doberman Pinscher puppy with us right "
       "now. Click any photo to go straight to that puppy."),
      f"""<section><div class="wrap">
  <p class="eyebrow">Gallery</p>
  <h1>The photo album</h1>
  <p class="lede">Every photo of the puppies who are with us right now. Click any
    photo to meet that puppy.</p>
  <div class="filter-row" style="margin-top:1.5rem">
    <button class="cur" data-line="all">All photos</button>
{'    <button data-line="munchkin">Munchkin Bernedoodles</button>' if SHOW_DOBERMANS or (_more and "munchkin" in _lines) else ''}
{dob('    <button data-line="doberman">Dobermans</button>')}{"".join(f'''
    <button data-line="{b['slug']}">{b['plural']}</button>''' for b in _more)}
    <label class="filter-select">
      <span class="visually-hidden">Filter by puppy</span>
      <select id="pup-select">
        <option value="all">By puppy</option>
{pup_opts}
      </select>
    </label>
  </div>
  <p class="fine" id="gal-count" aria-live="polite" style="margin:.25rem 0 1.25rem"></p>
  <div class="gal-grid">{gal}</div>
</div></section>""")

    # Reviews come from data/reviews.json, word for word as families send them.
    REVIEW_HTML = "\n".join(
      '      <blockquote class="lede" style="border-left:3px solid var(--sage);padding-left:1.25rem;margin:0 0 1.5rem">\n'
      + (f'        <strong style="display:block;margin-bottom:.35rem">{ent(r["title"])}</strong>\n' if r["title"] else "")
      + f'        &ldquo;{ent(r["quote"])}&rdquo;\n'
      + f'        <span class="fine">{ent(r["attribution"])}</span></blockquote>'
      for r in REVIEWS)
    page("reviews.html", "Reviews | Bless Your Paws Puppies",
      "What our puppy families say about Hope and Joy, posted word for word as they send "
      "them in. If you have one of our puppies, we would love to hear from you.",
      f"""<section><div class="wrap">
  <div class="grid-2 narrow-left hic">
    <div class="col-title hic-head">
      <p class="eyebrow">Reviews</p>
      <h1>From our families</h1>
      <p class="fine" style="margin:0">Every review here is from a real family, in their
        own words.</p>
    </div>
    {img_tag(lead('tirzah'), cls='framed hic-photo', alt='Tirzah, a black phantom Munchkin Bernedoodle puppy', lazy=False, priority=True)}
    <div class="hic-copy">
{REVIEW_HTML}
      <p>We are collecting reviews from our puppy families as they come, and we post
        them here word for word. If you have one of our puppies, we would love to hear
        from you.</p>
      <div class="btn-row"><a class="btn btn-primary" href="contact.html">Share your story</a></div>
    </div>
  </div>
</div></section>""")

    # ---- remote signing (2026-10-15). Both pages are noindex and left out of the sitemap
    # and the nav: families reach sign.html only from the link Hope sends them, and only
    # Hope uses guarantee-links.html. Neither stores anything; the signed copy is the
    # Formspree email in Hope's inbox and the PDF the family downloads.
    _noindex = '<meta name="robots" content="noindex, nofollow">\n'
    _sign_js = f'<script src="sign.js?v={V}" defer></script>\n'
    _pups = list(PUBLISHED) + list(D_LIST)
    def _status(slug):
        return ("Adopted" if slug in ADOPTED else "Reserved" if slug in RESERVED
                else "Available")
    _gdata = json.dumps({
        "blocks": GUARANTEE, "agree": GUARANTEE_AGREE, "plain": guarantee_plain(),
        "puppies": {p[0]: {"name": p[1], "sex": p[2], "color": p[3]} for p in _pups},
        "jspdf": f"vendor/jspdf.umd.min.js?v={V}",
        "logo": "img/brand/logo-horizontal-forest.png" + asset_v("img/brand/logo-horizontal-forest.png"),
        "contact": f"{EMAIL}   |   {PHONE_DISPLAY}   |   blessyourpawspuppies.com",
        "phone": PHONE_DISPLAY,
    }, ensure_ascii=False).replace("</", "<\\/")
    _gdata_tag = f'<script type="application/json" id="gdata">{_gdata}</script>'
    _pup_cards = "\n".join(
        f'  <figure class="sign-pup" data-pupcard="{p[0]}" hidden>'
        f'{img_tag(lead(p[0]), alt=p[1] + ", " + p[3].lower() + " puppy", sizes="96px")}'
        f'<figcaption><strong>{p[1]}</strong><br><span class="fine">{p[2]}, {p[3].lower()}</span>'
        f'</figcaption></figure>' for p in _pups)
    _pup_opts = "\n".join(f'      <option value="{p[0]}">{p[1]}</option>' for p in _pups)

    page("sign.html", "Sign Your Health Guarantee | Bless Your Paws Puppies",
      "Read and sign the Bless Your Paws health guarantee for your puppy, then download a "
      "signed copy for your records.",
      f"""<section><div class="wrap prose">
  <p class="eyebrow">Health guarantee</p>
  <h1 id="gtitle">Sign your health guarantee</h1>
{_pup_cards}
  <p class="lede">Please read the guarantee below, then fill in your details and sign at the
    bottom. Once you sign, you can download a copy for your records, and Hope receives one
    at the same time.</p>
  <div class="gterms">
{GUARANTEE_HTML}
  </div>

  <form data-sign action="{FORM_GUARANTEE}" method="POST">
  {hp.format(i="g")}
  <h2 class="h3">Your details</h2>
  <div class="field"><label for="gpup">Your puppy</label>
    <select id="gpup" name="puppy" required>
      <option value="">Choose your puppy</option>
{_pup_opts}
    </select></div>
  <div class="field"><label for="gname">Your full name</label>
    <input id="gname" name="name" autocomplete="name" required></div>
  <div class="field"><label for="gemail">Email</label>
    <input id="gemail" name="email" type="email" autocomplete="email" required></div>
  <div class="field"><label for="gphone">Phone</label>
    <input id="gphone" name="phone" type="tel" autocomplete="tel" required></div>
  <div class="field"><label for="gstreet">Street address</label>
    <input id="gstreet" name="address_street" autocomplete="street-address" required></div>
  <div class="field-row">
    <div class="field"><label for="gcity">City</label>
      <input id="gcity" name="address_city" autocomplete="address-level2" required></div>
    <div class="field"><label for="gstate">State</label>
      <input id="gstate" name="address_state" autocomplete="address-level1" required></div>
    <div class="field"><label for="gzip">ZIP</label>
      <input id="gzip" name="address_zip" autocomplete="postal-code" inputmode="numeric" required></div>
  </div>
  <div class="field"><label for="gknown">Anything we told you about your puppy before you
    committed</label>
    <textarea id="gknown" name="disclosed" rows="2"
      placeholder="For example a cosmetic issue or a surgery before go-home. Leave blank if there was nothing."></textarea></div>

  <fieldset class="acks">
    <legend>Sign the guarantee</legend>
    <label class="ack"><input type="checkbox" name="agree" value="yes" required>
      <span>{_esc(GUARANTEE_AGREE)}</span></label>
    <div class="field" style="margin:.8rem 0 0"><label for="gsig">Type your full name as your signature</label>
      <input id="gsig" class="sig-input" name="signature" autocomplete="name" required></div>
    <p class="fine" style="margin:.5rem 0 0">Typing your name here signs the guarantee, the same
      as signing it on paper.</p>
  </fieldset>

  <button class="btn btn-primary" type="submit">Sign the guarantee</button>
  <p class="guard-msg" role="status"></p>
  </form>

  <div id="gdone" class="sign-done" hidden tabindex="-1">
    <h2 class="h3">Thank you, your guarantee is signed</h2>
    <p>Hope has your signed copy. Download one for your own records and keep it with your
      puppy&rsquo;s vet papers.</p>
    <button class="btn btn-primary" id="gdownload" type="button">Download your signed copy (PDF)</button>
  </div>

  <p class="fine">Would you rather sign on paper?
    <button type="button" class="linklike" data-blank-pdf>Download a blank copy to print</button>,
    sign it, and text Hope a photo at {PHONE_DISPLAY}.</p>
</div></section>
{_gdata_tag}""", extra_head=_noindex + _sign_js)

    import urllib.parse as _up
    def _glink(p):
        url = f"{BASE}/sign?puppy={p[0]}"
        msg = (f"Here is the health guarantee for {p[1]}. Please read it and sign it on this "
               f"page, and you can download a signed copy for your records: {url}")
        sms = "sms:?&amp;body=" + _up.quote(msg)
        mail = ("mailto:?subject=" + _up.quote(f"Health guarantee for {p[1]}")
                + "&amp;body=" + _up.quote(msg))
        return f"""  <div class="glink">
    {img_tag(lead(p[0]), alt="", sizes="72px")}
    <div class="glink-body"><strong>{p[1]}</strong>
      <span class="fine">{p[2]}, {p[3].lower()}, {_status(p[0]).lower()}</span>
      <span class="glink-url">{url.split("//", 1)[1]}</span></div>
    <div class="glink-actions">
      <button class="btn btn-primary" type="button" data-copy="{url}">Copy link</button>
      <a class="btn btn-ghost" href="{sms}">Text it</a>
      <a class="btn btn-ghost" href="{mail}">Email it</a>
    </div>
  </div>"""

    page("guarantee-links.html", "Send a Health Guarantee | Bless Your Paws Puppies",
      "Signing links for the Bless Your Paws health guarantee, one for each puppy.",
      f"""<section><div class="wrap">
  <p class="eyebrow">For Hope and Joy</p>
  <h1>Send a health guarantee</h1>
  <p class="lede" style="max-width:70ch">Find the puppy, then text or email the link to the
    family. They read the guarantee, sign it on their phone, and you get an email with
    everything they entered. Bookmark this page, because nothing on the site links to it.</p>
  <div class="glinks" data-notrack>
{chr(10).join(_glink(p) for p in _pups)}
  </div>
  <p style="max-width:70ch">For a family who would rather sign on paper, print a blank copy
    and have them text you a photo of it signed.</p>
  <div class="btn-row"><button class="btn btn-ghost" type="button" data-blank-pdf>Download a blank copy</button></div>
</div></section>
{_gdata_tag}""", extra_head=_noindex + _sign_js)

    page("health-guarantee.html", "Health Guarantee | Bless Your Paws Puppies",
      "Our written health guarantee: seven days on viral disease, one year on major "
      "genetic defects, and the 72-hour vet exam that keeps it valid.",
      f"""<section><div class="wrap prose">
  <p class="eyebrow">Health guarantee</p>
  <h1>Our health guarantee</h1>
  <p>Every puppy goes home with this guarantee in writing, signed by both of us. What
    follows is the whole of it in plain order. The signed copy is the guarantee; this page
    is a summary&nbsp;of&nbsp;it.</p>
{GUARANTEE_HTML}

  <p class="fine">Ask us anything about this before you reserve. We would rather explain it
    twice than surprise anyone once.</p>
</div></section>""")

    page("purchase-agreement.html", "Purchase Agreement | Bless Your Paws Puppies",
      f"A plain summary of the agreement every family signs: the price, the {SITE.deposit} "
      f"deposit, when puppies go home, our written health guarantee, and the return terms.",
      f"""<section><div class="wrap prose">
  <p class="eyebrow">Purchase agreement</p>
  <h1>Purchase agreement</h1>
  <p>Every puppy is sold with a written agreement, signed by both the buyer and the
    breeder. This page is a summary so nothing in it is a surprise on the day. The signed
    document is the agreement; this page is not.</p>

  <h2 class="h3">What the signed agreement records</h2>
  <ul>
    <li><strong>You.</strong> Your name, address, phone number and email.</li>
    <li><strong>Your puppy.</strong> Name, sex, color, date of birth, microchip number,
      and both parents&rsquo; names.</li>
    <li><strong>The money.</strong> The adoption fee, {IN_TAX_PCT} Indiana sales tax, and
      the full amount. The fee is {SITE.price}, or {SITE.cash} where the balance is
      paid in cash. The {SITE.deposit} deposit and the date it was paid, then the balance and
      the date it was paid.</li>
    <li><strong>Signatures.</strong> Yours and ours, each dated.</li>
  </ul>
  <p class="fine">Bring photo identification for the address, and please tell us in
    advance if the puppy is going home to a different name or address than the one on the
    application.</p>

  <h2 class="h3">Terms</h2>
  <ul>
    <li><strong>Price and deposit.</strong> The purchase price is {SITE.price}, or
      {SITE.cash} where the entire amount is paid in cash. The cash price needs both
      the deposit and the balance in cash: if any part of it is paid by card, the price is
      {SITE.price}. Sales tax is added.{SITE.which}
      A {SITE.deposit} deposit reserves the puppy and is applied to the balance. The balance
      is due before or at pickup. We accept card or cash, not checks.</li>
    <li><strong>Deposit terms.</strong> The deposit is transferable to another
      available puppy if plans change. The deposit is non-refundable.</li>
    <li><strong>Go-home.</strong> Puppies go home at eight weeks of age or after, once
      they have had their vet check.</li>
    {dob_reg_clause}
    <li><strong>Health.</strong> The puppy is sold with our
      <a href="health-guarantee.html">written health guarantee</a>, which is part of
      this agreement. Please note that the guarantee requires your puppy to be examined
      by a veterinarian within 72 hours of going home in order to be valid.</li>
    <li><strong>Care.</strong> The buyer agrees to provide routine veterinary care and
      a safe home.</li>
    <li><strong>Family companion.</strong> The puppy is sold as a family companion and is
      not to be used for breeding.</li>
    <li><strong>Return first.</strong> If at any point the buyer can no longer keep
      the dog, we are contacted first and given the option to take the dog back before
      it is rehomed or surrendered.</li>
    <li><strong>Returns.</strong> If a puppy is returned, the purchase price is not
      refunded except where the written health guarantee provides otherwise.</li>
  </ul>
  <p class="fine">A signed copy goes home in the go-home folder with the health
    records.</p>
</div></section>""")

    page("privacy-policy.html", "Privacy Policy | Bless Your Paws Puppies",
      "What we collect through our forms, who else handles it, and how to have it "
      "removed. We use Google Analytics to count visits, and no ad trackers.",
      f"""<section><div class="wrap prose">
  <p class="eyebrow">Privacy</p>
  <h1>Privacy policy</h1>
  <p class="lede">We are Hope and Joy, and we raise puppies at home in northern Indiana.
    This is a small family website. We collect only what you send us, we use it only to
    talk to you about a puppy, and we do not sell it to anyone.</p>

  <h2 class="h3">What we collect</h2>
  <p>Only what you type into a form, or tell us when you call, text or email.</p>
  <ul>
    <li><strong>Inquiry form:</strong> your name, email, phone number and your message.</li>
    <li><strong>Waitlist form:</strong> your name, email, phone number, mailing address, which puppies you
      are hoping for, and roughly when.</li>
    <li><strong>Application:</strong> the above, plus which puppy you are interested in,
      who is at home including whether there are children and their ages, any other pets,
      the kind of home the puppy would live in, whether you have raised a puppy before,
      and whether you can collect in person.</li>
  </ul>
  <p>The application asks more than the other two because it comes before a deposit and we
    want to answer you properly. None of it is required to talk to us: if you would rather
    not put any of it in a form, call or text {PHONE_DISPLAY} instead.</p>

  <h2 class="h3">What we do not do</h2>
  <ul>
    <li>No advertising. This site carries no ad trackers and no advertising pixels,
      and we do not run ads that follow you around the internet.</li>
    <li>We do not sell, rent or trade your information, and we do not send marketing you
      did not ask for.</li>
    <li>We do not run credit or background checks on you.</li>
  </ul>

  <h2 class="h3">Counting visits</h2>
  <p>We use Google Analytics to see how many people visit and which pages they read, so we
    know whether the site is doing its job. It tells us things like which puppy pages are
    most looked at, roughly what part of the country a visit came from, and whether someone
    arrived from a search or a link. It does not tell us who you are, and we never try to
    work that out.</p>
  <p>Google Analytics sets its own cookies in your browser to recognize a repeat visit. If
    you would rather not be counted, your browser&rsquo;s settings can block cookies for
    this site, or Google publishes a browser add-on that turns Analytics off everywhere.
    Nothing on this site stops working either way.</p>

  <h2 class="h3">One thing your browser stores by itself</h2>
  <p>When you send an application, your browser remembers it for the rest of that visit so
    the deposit buttons appear without you filling the form in again. It is not a cookie,
    it holds nothing about you, and it disappears when you close the tab.</p>

  <h2 class="h3">Who else handles it</h2>
  <ul>
    <li><strong>Our form provider</strong> receives each submission and keeps a copy, which
      is how a message reaches us even if an email goes astray.</li>
    <li><strong>Our website host</strong> serves the pages and, like any web host, records
      technical details such as IP addresses in its own logs.</li>
    <li><strong>Google</strong> receives the visit counts described above, through Google
      Analytics. It is listed here too so this section is the whole list.</li>
    <li><strong>Email:</strong> messages to {EMAIL} are forwarded to a personal inbox that
      only we read.</li>
    <li><strong>Payments:</strong> when online deposits go live, card details are handled
      by Stripe on Stripe&rsquo;s own pages. Card numbers never touch this website and we
      never see them.</li>
  </ul>

  <h2 class="h3">Children</h2>
  <p>This site is meant for adults buying a puppy, and the application asks you to confirm
    you are 18 or older. We ask whether there are children in your home, and their ages,
    because it tells us which puppy suits you. That is information a parent gives us about
    their own family. We do not knowingly collect anything directly from children.</p>

  <h2 class="h3">How long we keep it</h2>
  <p>Inquiries and waitlist entries we keep while they are useful, and we clear them out
    once a litter is placed and you have told us you are no longer looking. If you buy a
    puppy, we keep the paperwork for that sale, including the signed agreement and health
    guarantee, because it is a record of a real transaction and we may need it years later.</p>

  <h2 class="h3">Your choices</h2>
  <p>Ask us what we hold about you, ask us to correct it, or ask us to delete it. Call or
    text {PHONE_DISPLAY}, or email <a href="mailto:{EMAIL}">{EMAIL}</a>, and we will do it.
    We will keep only what a completed sale requires us to keep.</p>

  <p class="fine">If we ever add anything that changes this, such as online payments or
    advertising, we will update this page and the date below before we turn it on. That is
    how the paragraph about counting visits got here.</p>
  <p class="fine">Last updated 28 August 2026.</p>
</div></section>""")

    page("404.html", "Page Not Found | Bless Your Paws Puppies",
      "That page wandered off.",
      f"""<section><div class="wrap center">
  <p class="eyebrow">404</p>
  <h1>This page wandered off</h1>
  <p class="lede">Probably chasing something. Try the puppies instead.</p>
  <div class="btn-row" style="justify-content:center">
    <a class="btn btn-primary" href="puppies.html">Available puppies</a>
    <a class="btn btn-ghost" href="index.html">Home</a>
  </div>
</div></section>""")

    # Where Stripe Checkout returns after a payment clears (success_url in worker/pricing.js).
    # Not indexed and not in the sitemap. It says only what is true for every payment.
    page("thanks.html", "Thank You | Bless Your Paws Puppies",
      "Your payment to Bless Your Paws Puppies went through.",
      f"""<section><div class="wrap center">
  <p class="eyebrow">Payment received</p>
  <h1>Thank you</h1>
  <p class="lede">Your payment went through and Hope has been told. The puppy's page will
    show the change within a few minutes.</p>
  <p>Questions in the meantime? Call or text Hope at <a href="{PHONE_HREF}">{PHONE_DISPLAY}</a>.</p>
  <div class="btn-row" style="justify-content:center">
    <a class="btn btn-primary" href="process.html">What happens next</a>
    <a class="btn btn-ghost" href="puppies.html">{'See the litter' if len(SITE_BREEDS) <= 1 else 'See our puppies'}</a>
  </div>
</div></section>""", extra_head='<meta name="robots" content="noindex, nofollow">\n')

    # ---- per-puppy pages
    def puppy_page(slug, name, sex, colour, note, price, breed, born, home, kit,
                   parents_html, extra_facts):
        him = "him" if sex == "Boy" else "her"
        # The description typed in the editor, ahead of the paragraph every puppy has. The same words go to
        # its listing on Puppy Connection (admin/worker/pc.js).
        about = "".join("      <p>%s</p>\n" % ent(re.sub(r"&(?!#?\w+;)", "&amp;", t.strip())).replace("\n", "<br>")
                        for t in PUP.get(slug, {}).get("about", "").split("\n\n") if t.strip())
        mon = puppy_money(slug) if slug in PUP else _M
        if slug in PUP:
            price = mon["price"]
        p_deposit, p_cash, p_taxed = mon["deposit"], mon["cash"], mon["taxed"]
        # The breed says which sister to call. A buyer asking about one of Joy's puppies
        # was being told to call Hope. Hope answers for a breed that names nobody.
        b = pup_breed(slug) if slug in PUP else BREED["doberman-pinscher"]
        guides = b["guides"]
        joys = b["contact"] == "joy"
        owner = "Joy" if joys else "Hope"
        owner_href = JOY_PHONE_HREF if joys else PHONE_HREF
        owner_phone = JOY_PHONE_DISPLAY if joys else PHONE_DISPLAY
        # Where "see all puppies" goes: /puppies, or the page of a breed listed on its own.
        listed = listing(b) if b in OTHER_BREEDS else "puppies"
        # Spoken for, but still here: she goes home with her littermates. Nothing on the
        # page invites a deposit, and nothing claims she has already left.
        if slug in ADOPTED:
            # All three forms derived. The old block took only the possessive from sex
            # and hardcoded the rest, so a boy read "He has found his family" and then
            # "She is on the site" and "one like her" on his own page.
            poss = "her" if sex == "Girl" else "his"
            subj = "She" if sex == "Girl" else "He"
            obj = "her" if sex == "Girl" else "him"
            reserve_block = (
              '<div class="reserve is-adopted">'
              f'<h2 class="h3">{name} is adopted</h2>'
              f'<p class="fine">{name} has found {poss} forever family. {subj} is on the '
              'site so you can see the whole litter, not because '
              f'{subj.lower()} is available.</p>'
              f'<p class="fine">Hoping for one like {obj}? '
              f'<a href="{listed}.html">See who is available</a> or '
              '<a href="waitlist.html">join the waitlist</a> for a future litter.</p>'
              '</div>')
        elif slug in RESERVED:
            poss = "her" if sex == "Girl" else "his"
            subj = "She" if sex == "Girl" else "He"
            obj = "her" if sex == "Girl" else "him"
            reserve_block = (
              '<div class="reserve is-adopted">'
              f'<h2 class="h3">{name} is reserved</h2>'
              f'<p class="fine">A family has placed a deposit on {name}. {subj} is on the '
              'site so you can see the whole litter, not because '
              f'{subj.lower()} is available.</p>'
              f'<p class="fine balance-note">Reserved {name}? '
              f'<a class="pay-link" rel="nofollow" href="{pay_href(slug, "balance")}">Pay your balance</a>.</p>'
              f'<p class="fine">Hoping for one like {obj}? '
              f'<a href="{listed}.html">See who is available</a> or '
              '<a href="waitlist.html">join the waitlist</a> for a future litter.</p>'
              '</div>')
        else:
            reserve_block = f'''<div class="reserve">
        <h2 class="h3">Reserve {name}</h2>
        <p class="terms">A ${p_deposit} deposit holds {him}. ${price:,} plus sales tax,
          or ${p_cash:,} plus sales tax paid entirely in cash.{f'''
          <a href="{guides.get("price", "munchkin-bernedoodle-price")}.html">What the price covers</a>.''' if "price" in guides or slug not in PUP else ""}</p>
        <div class="apply-gate">
          <a class="btn btn-primary" href="apply.html?puppy={name}">Apply to reserve {name}</a>
        </div>
        <div class="pay-row" hidden>
          <a class="btn btn-primary pay-link" rel="nofollow" href="{pay_href(slug, 'deposit')}">Deposit &middot; ${p_deposit}</a>
          <a class="btn btn-ghost pay-link" rel="nofollow" href="{pay_href(slug, 'full')}">Full payment &middot; ${p_taxed:,.2f}</a>
        </div>
        <p class="fine balance-note">Already reserved {name}?
          <a class="pay-link" rel="nofollow" href="{pay_href(slug, 'balance')}">Pay your balance</a>.</p>
        <p class="guard-msg">Online payments are almost ready. To reserve {name}
          today, call or text {owner} at <a href="{owner_href}">{owner_phone}</a>.</p>
        <p class="fine talk-first">Prefer to talk first? <a href="contact.html">Start an
          inquiry</a>, or call or text <a href="{owner_href}">{owner_phone}</a>.
          Visits and video calls are always welcome before you decide.</p>
        <p class="fine">Not local? <a href="process.html#delivery">We can arrange
          delivery</a> through {FF_NAME}, our transport partner.</p>
      </div>'''
        # The page shows the CURRENT photographs only. They were appended after the
        # younger set rather than replacing it, so the gallery still carries both while
        # this range starts at PAGE_FROM. cover.jpg was imported as the first file of that
        # run, so the natural order already opens on it and needs no separate map.
        if slug in PUP:
            order = list(PUP[slug]["page_photos"] or PUP[slug]["photos"])
        else:
            first = PRIMARY.get(slug, 1)
            order = [f"{slug}-{i:02d}" for i in
                     [first] + [i for i in range(1, COUNTS[slug] + 1) if i != first]]
        # the counter reads "1 / N" over the carousel, so N is how many photos the
        # carousel actually holds, not how many the puppy has in total now that the
        # gallery carries the younger ones as well
        vslide, vthumb = video_slide(slug, name)
        v0 = 1 if vslide else 0          # a video takes the first slot, ahead of the photos
        cnt = len(order) + v0
        # Every slide sits stacked in the frame, so loading="lazy" never held one back: a phone
        # fetched six 1000px photos at high priority before the first had painted. The rest
        # carry data-srcset, and main.js loads each just before it is shown (2026-12-22).
        def held(tag, wait):
            return re.sub(r' (srcset|src)="', r' data-\1="', tag) if wait else tag
        slides = "\n".join(([vslide] if vslide else []) + [
            # is-on in the markup: without it the first photo stayed at opacity 0 until main.js
            # ran, and a phone waited seconds to see a photo it already had (2026-12-22)
            "        " + held(img_tag(i, alt=f"{name}, photo {k+1}", cls="is-on" if k + v0 == 0 else "",
                                 lazy=(k + v0 > 0), hidden=(k + v0 > 0), priority=(k + v0 == 0),
                                 sizes=PUPPY_HERO_SIZES), k + v0 > 0)
            for k, i in enumerate(order)])
        thumbs = "\n".join(([vthumb] if vthumb else []) + [
            f'        <button aria-current="{"true" if k + v0 == 0 else "false"}" '
            f'aria-label="Photo {k+1}"><img src="img/r/{i}-320.webp'
            f'{asset_v(f"img/r/{i}-320.webp")}" alt="" '
            f'loading="lazy"></button>' for k, i in enumerate(order)])
        sibs = litter_puppies(LITTER[PUP[slug]["litter"]]) if slug in PUP else DOBERMANS
        sib = " &middot; ".join(f'<a href="puppy-{s}.html">{n}</a>'
                               for s, n, *_ in sibs if s != slug)
        # with one breed the litter page is puppies.html, so the crumb points there
        breed_page = listing(b)
        # The structured data is the machine-readable copy of the same claim, and it was
        # still saying InStock, "available now" and $2,000 for an adopted puppy long after
        # the visible page stopped. Google reads this for rich results, so it is the one
        # that would have kept offering her for sale in search.
        adopted = slug in ADOPTED
        reserved = slug in RESERVED
        # One source of truth for the crumb: the visible trail and the BreadcrumbList are
        # both built from this. While the breed page and the puppies page are the same URL
        # there is only one crumb, because two links to one destination is not a level.
        crumbs = [("Available puppies", "puppies.html")]
        if b in OTHER_BREEDS:
            crumbs = [(b["plural"], f"{breed_page}.html")]   # /puppies does not list this breed
        elif breed_page != "puppies":
            crumbs.append((b["plural"], f"{breed_page}.html"))
        crumb_html = " /\n    ".join(f'<a href="{href}">{label}</a>'
                                     for label, href in crumbs)
        # Home is included though it is not in the visible trail, which is both standard
        # and what makes the list a complete path from the site root.
        crumb_items = [("Bless Your Paws Puppies", "")] + crumbs + [(name, f"puppy-{slug}.html")]
        crumb_ld = json.dumps({"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "name": label,
                 "item": f"{BASE}/" + (href[:-5] if href.endswith(".html") else href)}
                for i, (label, href) in enumerate(crumb_items)]})
        ld = json.dumps({"@context": "https://schema.org", "@type": "Product",
            "name": f"{name}, {breed} puppy", "image": f"{BASE}/img/puppies/{page_lead(slug)}.jpg",
            "description": (f"{name} is {a_an(colour.lower())} {breed} puppy from our litter, "
                            f"already adopted." if adopted else
                            f"{name} is {a_an(colour.lower())} {breed} puppy from our litter, "
                            f"reserved by a family." if reserved else
                            f"{name} is {a_an(colour.lower())} {breed} puppy, available now."),
            "offers": {"@type": "Offer", "priceCurrency": "USD", "price": str(price),
                       "seller": {"@id": f"{BASE}/#business"},
                       "availability": ("https://schema.org/SoldOut" if adopted
                                        else "https://schema.org/Reserved" if reserved
                                        else "https://schema.org/InStock")}})
        page(f"puppy-{slug}.html", f"{name}, {breed} Puppy | {BRAND}",
          # an adopted puppy's description must not advertise a price or a deposit: that
          # is the line search engines and link previews show, so it is the one place a
          # sold puppy most easily looks available
          (f"{name} is {a_an(colour.lower())} {breed} puppy from our litter, already adopted, "
           f"and here so you can see the whole litter."
           if slug in ADOPTED else
           f"{name} is {a_an(colour.lower())} {breed} puppy from our litter, reserved by a family, "
           f"and here so you can see the whole litter."
           if slug in RESERVED else
           f"{name} is {a_an(colour.lower())} {breed} puppy. ${price:,} with a ${p_deposit} deposit to reserve. Family-raised in northern Indiana."),
          f"""<section><div class="wrap">
  <p class="eyebrow">{crumb_html}</p>
  <div class="puppy-top">
    <div class="carousel" tabindex="0">
      <div class="frame">
        <button class="cnav cprev" aria-label="Previous photo">&#8249;</button>
        <button class="cnav cnext" aria-label="Next photo">&#8250;</button>
        <span class="count">1 / {cnt}</span>
{slides}
      </div>
      <div class="cthumbs">
{thumbs}
      </div>
    </div>
    <div class="puppy-info">
      <div class="name-row"><h1>{name}</h1>{'<span class="status status-adopted">Adopted!</span>' if slug in ADOPTED else '<span class="status status-reserved">Reserved</span>' if slug in RESERVED else f'<span class="price">${price:,}</span>'}</div>
      <p class="lede">{sex} &middot; {colour} &middot; {f'<a href="{guides["about"]}.html">{breed}</a>' if "about" in guides else breed}</p>
      <ul class="facts">
        <li><span class="k">Status</span><span class="v">{'Adopted!' if slug in ADOPTED else 'Reserved' if slug in RESERVED else 'Available'}</span></li>
        <li><span class="k">Sex</span><span class="v">{sex}</span></li>
        <li><span class="k">Color</span><span class="v">{colour}</span></li>
        <li><span class="k">Born</span><span class="v">{born}</span></li>
        <li><span class="k">Can go home</span><span class="v">{home}</span></li>
{extra_facts}
      </ul>
      {f'<p class="fine">{size_note(LITTER[PUP[slug]["litter"]])}</p>' if slug in PUP else ''}
      {f'<p><strong>{note}</strong></p>' if note else ''}
      {reserve_block}
    </div>
    <div class="puppy-about">
      <h3>About {name}</h3>
{about}      <p>{name} is {a_an(colour.lower())} {sex.lower()} growing up in the house, handled
        every day, around nieces and nephews and other dogs, with early neurological
        stimulation
        from the first weeks. Ask us anything about {him}; we are happy to send more
        photos or hop on a video call.</p>
      {share_row(name, f'puppy-{slug}.html', f'img/puppies/{page_lead(slug)}.jpg')}
    </div>
  </div>
</div></section>

<section class="band-raise"><div class="wrap">
  <div class="section-head">
    <div><h2 style="margin:0">{name}'s parents</h2></div>
    <a class="btn btn-ghost" href="parents.html">Full health details</a>
  </div>
  <div class="parent-grid">{parents_html}</div>
</div></section>

<section><div class="wrap">
  <div class="grid-2" style="align-items:start">
{f'''    <div>
      <h2>What comes home with {name}</h2>
      <ul class="checklist">{''.join(f'<li>{i}</li>' for i in kit)}</ul>
    </div>
''' if kit else ''}\
    <div>
      <h2>{name}'s littermates</h2>
      <p>{sib}</p>
      <div class="btn-row"><a class="btn btn-ghost" href="{listed}.html">See all puppies</a></div>
    </div>
  </div>
</div></section>""",
          extra_head=(f'<script type="application/ld+json">{ld}</script>\n'
                      f'<script type="application/ld+json">{crumb_ld}</script>\n'),
          og_image=f"img/puppies/{page_lead(slug)}.jpg")

    d_facts = ('        <li><span class="k">Registration</span><span class="v">AKC</span></li>\n'
               '        <li><span class="k">Breeding rights</span><span class="v">$500 extra</span></li>')
    for s, n, x, c, note in PUBLISHED:
        lt = LITTER[PUP[s]["litter"]]
        puppy_page(s, n, x, c, note, lt["price"], breed_of(lt)["name"], _fmt_date(lt["born"]),
                   # an adopted or reserved puppy keeps the date: "Ready now" reads as an
                   # offer, and the repo rule is that copy never says whether she is home
                   _fmt_date(lt["home"]) if s in SPOKEN_FOR else home_value(lt["home"]),
                   breed_of(lt)["kit"], litter_parents(lt), size_fact(lt))
    for s, n, x, c, note in D_LIST:
        puppy_page(s, n, x, c, note, D_PRICE, "Doberman Pinscher", D_BORN, D_HOME,
                   D_KIT, D_PARENTS, d_facts)

def build_assets():
    open("style.css", "w", encoding="utf-8").write(
        CSS.replace("__KEEP_WIDE_AR__", KEEP_WIDE_AR))
    open("main.js", "w", encoding="utf-8").write(prettify_links(JS))
    open("sign.js", "w", encoding="utf-8").write(SIGN_JS)
    os.makedirs("img/placeholder", exist_ok=True)

    def ph(fname, label, sub="Photo coming soon"):
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 750">
<rect width="1000" height="750" fill="#a8b89e"/>
<rect x="26" y="26" width="948" height="698" fill="none" stroke="#fdf9f9" stroke-width="3" stroke-dasharray="12 9"/>
<g transform="translate(500 300)" fill="#fdf9f9">
 <ellipse cx="0" cy="42" rx="62" ry="55"/>
 <ellipse cx="-66" cy="-30" rx="28" ry="36"/>
 <ellipse cx="-22" cy="-56" rx="26" ry="34"/>
 <ellipse cx="22" cy="-56" rx="26" ry="34"/>
 <ellipse cx="66" cy="-30" rx="28" ry="36"/>
</g>
<text x="500" y="512" text-anchor="middle" font-family="Georgia,serif" font-size="52" fill="#223d2c">{label}</text>
<text x="500" y="570" text-anchor="middle" font-family="Georgia,serif" font-size="32" fill="#34523f">{sub}</text>
</svg>"""
        open(f"img/placeholder/{fname}", "w", encoding="utf-8").write(svg)

    ph("doberman-sire.svg", "The Doberman sire")
    ph("hope-and-joy.svg", "Hope and Joy", "A photo of the sisters goes here")

    from PIL import Image
    mark = Image.open("img/brand/mark-paw-heart.png").convert("RGBA")
    mark = mark.crop(mark.getbbox())
    side = max(mark.size); pad = int(side * 0.10)
    sq = Image.new("RGBA", (side + 2*pad, side + 2*pad), (0, 0, 0, 0))
    sq.paste(mark, ((sq.width - mark.width)//2, (sq.height - mark.height)//2), mark)
    sq.resize((48, 48), Image.LANCZOS).save("img/favicon.png")
    apple = Image.new("RGBA", sq.size, (253, 249, 249, 255))
    apple.paste(sq, (0, 0), sq)
    apple.convert("RGB").resize((180, 180), Image.LANCZOS).save("img/apple-touch-icon.png")
    sq.save("favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

    logo = Image.open("img/brand/logo-horizontal-forest.png").convert("RGBA")
    og = Image.new("RGB", (1200, 630), (253, 249, 249))
    lw = 1000; lh = round(logo.height * lw / logo.width)
    lr = logo.resize((lw, lh), Image.LANCZOS)
    og.paste(lr, ((1200 - lw)//2, (630 - lh)//2), lr)
    og.save("img/og-card.png", "PNG")

REDIRECTS_MARK = "# ---- written by scaffold.py: retired puppy pages and old .html addresses (do not edit below)"

def build_retired():
    """A past litter's puppy pages 301 to /puppies, and their files leave the site.

    The only thing scaffold.py deletes, and only these: a puppy-<slug>.html whose puppy
    belongs to a past litter. The URL outlives the page through _redirects, the photographs
    stay in the gallery, and nothing in data/ is removed.
    """
    head = open("_redirects", encoding="utf-8").read().split(REDIRECTS_MARK)[0].rstrip("\n") + "\n"
    lines = []
    for slug in sorted(RETIRED):
        b = pup_breed(slug)
        to = listing(b) if b["status"] == "active" else "puppies"
        lines += [f"/puppy-{slug}      /{to}  301", f"/puppy-{slug}.html /{to}  301"]
        if os.path.exists(f"puppy-{slug}.html"):
            os.remove(f"puppy-{slug}.html")
    for p in REMOVED:
        lt = LITTER.get(p["litter"])
        to = listing(breed_of(lt)) if lt and breed_of(lt)["status"] == "active" else "puppies"
        for old in [p["slug"], *p.get("former", [])]:
            if old in PUP:
                continue
            lines += [f"/puppy-{old}      /{to}  301", f"/puppy-{old}.html /{to}  301"]
            if os.path.exists(f"puppy-{old}.html"):
                os.remove(f"puppy-{old}.html")
    # A puppy named after its page was public ("Boy 1") moved to an address with its name.
    live = {p["slug"]: f"puppy-{p['slug']}" for p in PUPPIES if f"puppy-{p['slug']}.html" in GENERATED}
    for p in PUPPIES:
        for old in p.get("former", []):
            if old in PUP:
                continue
            b = pup_breed(p["slug"])
            to = live.get(p["slug"]) or (listing(b) if b["status"] == "active" else "puppies")
            lines += [f"/puppy-{old}      /{to}  301", f"/puppy-{old}.html /{to}  301"]
            if os.path.exists(f"puppy-{old}.html"):
                os.remove(f"puppy-{old}.html")
    # Every generated page answers at its clean path, and its old .html address 301s there
    # (2026-11-23). Without these lines the assets layer's html_handling answers /page.html
    # with a temporary 307, which tells search engines the old address may come back.
    lines.append("# old .html addresses of the live pages")
    for p in sorted(GENERATED):
        if p == "404.html":
            continue
        lines.append(f"/{p} /{pretty_path(p)}  301")
    body = head + ("\n" + REDIRECTS_MARK + "\n" + "\n".join(lines) + "\n" if lines else "")
    with open("_redirects", "w", encoding="utf-8", newline="\n") as fh:
        fh.write(body)

def build_prices():
    """worker/prices.json: what the checkout route may charge, bundled into the site Worker.

    Written on every build. Checkout asks the editor for the price as saved now and falls back
    to these when it cannot (worker/checkout.js). Amounts are in cents, taxed at IN_TAX_RATE. Only puppies the site
    publishes are listed; anything else is refused at checkout. No buyer data, ever.
    """
    pups = {}
    for slug, name, _sex, _color, _note in PUBLISHED:
        mon = puppy_money(slug)
        price_c, dep_c = mon["price"] * 100, mon["deposit"] * 100
        tax_c = round(price_c * IN_TAX_RATE)
        assert price_c + tax_c == round(mon["taxed"] * 100), slug
        pups[slug] = {"name": name, "status": PUP[slug]["status"], "breed": pup_breed(slug)["name"],
                      "page": f"/puppy-{slug}", "price": price_c, "tax": tax_c, "deposit": dep_c}
    # The editor's payment links do this sum in JavaScript, so the two rates must be one rate.
    with open("admin/public/rules.js", encoding="utf-8") as fh:
        assert f"export const TAX_PCT = {round(IN_TAX_RATE * 100)};" in fh.read(), "TAX_PCT in admin/public/rules.js is not IN_TAX_RATE"
    doc = {"note": "Generated by scripts/scaffold.py. Do not edit.", "tax_label": f"Indiana sales tax ({IN_TAX_PCT})",
           "tax_pct": round(IN_TAX_RATE * 100), "phone": PHONE_DISPLAY, "phone_href": PHONE_HREF,
           "puppies": pups}
    # A pay link made before a puppy was named still finds it.
    moved = {old: p["slug"] for p in PUPPIES if p["slug"] in pups for old in p.get("former", []) if old not in pups}
    if moved:
        doc["moved"] = moved
    with open("worker/prices.json", "w", encoding="utf-8", newline=chr(10)) as fh:
        fh.write(json.dumps(doc, indent=2) + chr(10))

def build_meta():
    open("robots.txt", "w", encoding="utf-8").write(
        ("# Draft mode: closed until launch. Flip DRAFT_MODE in this script; it\n"
         "# also controls the noindex meta on every page.\n"
         "User-agent: *\nDisallow: /\n") if DRAFT_MODE else
        ("User-agent: *\nAllow: /\n\nSitemap: " + BASE + "/sitemap.xml\n"))
    # Built from what page() actually generated, NOT from a directory glob. A glob picks
    # up every hand-written file in the root too, and this project creates throwaway
    # comparison pages by convention (hero-options.html, floral-preview.html,
    # floral-applied.html). Excluding them by filename suffix was tried and leaked:
    # the list covered "-preview.html" and "-options.html", so floral-applied.html was
    # submitted for indexing for as long as it existed. A page that was never generated
    # cannot be in the list, which is a rule that does not need maintaining.
    skip = ("404.html", "sign.html", "guarantee-links.html", "thanks.html")
    pages = [p for p in sorted(GENERATED) if p not in skip]
    urls = "\n".join(
        f"  <url><loc>{BASE}/{pretty_path(p)}</loc>"
        + "".join(f"\n    <image:image><image:loc>{BASE}/{u}</image:loc></image:image>"
                  for u in page_images(p))
        + ("\n  " if page_images(p) else "") + "</url>"
        for p in pages)
    open("sitemap.xml", "w", encoding="utf-8").write(
        f'<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n'
        f'        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n{urls}\n</urlset>\n')

_PAGE_IMAGES = {}
def page_images(path):
    """The photographs a generated page shows, as the largest candidate of each srcset.

    Read from the page as written, so the sitemap lists exactly what the page carries, in
    the order it appears. A <source> counts too, because desktop_only_img() puts its only
    srcset there. Brand marks and video posters are left out, the ?v= cache key is dropped
    so the entry stays stable across rebuilds, and each photograph is listed once per page.
    """
    if path in _PAGE_IMAGES:
        return _PAGE_IMAGES[path]
    html_text = open(path, encoding="utf-8").read()
    out = []
    for srcset in re.findall(r'<(?:img|source)\b[^>]*\bsrcset="([^"]+)"', html_text):
        best, best_w = None, -1
        for cand in srcset.split(","):
            bits = cand.strip().split()
            if len(bits) == 2 and bits[1].endswith("w") and bits[1][:-1].isdigit():
                if int(bits[1][:-1]) > best_w:
                    best, best_w = bits[0], int(bits[1][:-1])
        if not best:
            continue
        url = best.split("?")[0]
        if url.startswith(("img/brand/", "img/video/")):
            continue
        stem = re.sub(r"-\d+\.(webp|jpg|png)$", "", url.rsplit("/", 1)[-1])
        if stem not in {re.sub(r"-\d+\.(webp|jpg|png)$", "", u.rsplit("/", 1)[-1]) for u in out}:
            out.append(url)
    _PAGE_IMAGES[path] = out
    return out

if __name__ == "__main__":
    build_assets()
    build_pages()
    build_retired()
    build_prices()
    build_meta()
    print(f"scaffold v{V}: {len([p for p in os.listdir('.') if p.endswith('.html')])} pages")
