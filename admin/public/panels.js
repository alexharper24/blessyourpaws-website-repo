// One function per panel. Each opens it, reads it back, and saves it.

import {
  $, $$, api, ask, box, cash, close, closeAll, day, dirty, drop, esc, fld, isOpen, onFail, onceId, open, opt, plural, post, saving, seg, tag, toast, todayHere, top, usd, values,
} from './ui.js?v=13';
import { photoBox, pic } from './photos.js?v=13';
import { videoBox } from './video.js?v=13';
import {
  adult, breedNames, breedOf, breedRec, docs, g, kids, litter, litters, load, next, pair, parents, puppy, review, nameOf, waitOf,
} from './state.js?v=13';
import { linkLines, andList, breedNeeds, breedOfPair, daysBetween, factOf, goHome, isDate, litterClash, longDate, parentWaits, plainStory, plusDays } from './rules.js?v=13';

let render = () => {};
export const onRender = (fn) => { render = fn; };

const SEX = [['Boy', 'Boy'], ['Girl', 'Girl']];
const STATUS = [['available', 'Available'], ['reserved', 'Reserved'], ['adopted', 'Adopted']];
const foot = (left, right) => `${left ? `<div class="row more">${left}</div>` : ''}<div class="row ends">${right}</div>`;
/** The right of a panel's header: the status, then the page on the site. Teapup's editor has the same. */
const view = (path) => (path ? `<a href="${esc(g.S.site)}/${esc(path)}" target="_blank" rel="noopener">View on the site</a>` : '');
// The sites she may post a puppy on. The tag names the site by its own address, so Google Analytics
// files the visit with that site's other visits. The same list as Teapup's editor.
const LISTING = [['PuppyFinder', 'puppyfinder.com'], ['Puppy Connection', 'puppy-connection.com'], ['Puppies.com', 'puppies.com'],
  ['Lancaster Puppies', 'lancasterpuppies.com'], ['AKC Marketplace', 'marketplace.akc.org'], ['Hoobly', 'hoobly.com'], ['Puppys R Us', 'puppysrus.com']];
const listingLinks = (key) => `<details class="dl"><summary>Listing links</summary><div class="dm"><p>Copy this puppy’s link for the site you are posting on.</p>${LISTING.map(([t, s]) => `<button type="button" class="btn" data-list="${esc(`${g.S.site}/puppy-${key}?utm_source=${s}&utm_medium=referral&utm_campaign=${encodeURIComponent(key)}`)}">${esc(t)}</button>`).join('')}</div></details>`;
const cancel = '<button type="button" class="btn" data-close>Cancel</button>';
const main = (t, a = 'save') => `<button type="button" class="btn p" data-do="${a}">${t}</button>`;
const on = (el, a, fn) => $$(`[data-do="${a}"]`, el).forEach((b) => b.addEventListener('click', fn));
/** Something she can put right on the form. Nothing was sent. */
const need = (cond, msg) => { if (!cond) throw Object.assign(new Error(msg), { local: true }); };
const got = (sent, what) => { if (sent.failed) throw new Error(`${what} did not send. ${sent.why} Press Save to try again.`); };
const num = (s) => Number(String(s).replace(/[^\d.]/g, ''));
const today = todayHere;

/** `rec` stands in for the fresh copy when the list cannot be read again just now. */
const put = (file, rec) => { const i = g.S[file].findIndex((r) => r.key === rec.key); if (i < 0) g.S[file].push(rec); else g.S[file][i] = rec; };
// A save that failed may have stored part of itself, or someone else got there first. Either way
// the lists are read again, so opening the record shows what is really there.
onFail(async (me) => {
  try { await load(); } catch { return; }
  render();
  if (me.rec) me.rec = g.S[me.file].find((r) => r.key === me.rec.key) || me.rec;
});
/** After a save: fresh data, the list redrawn behind, the panel gone, and one line to say so. */
export async function saved(say, { keep = false, act = null, rec = null } = {}) {
  let ok = true;
  try { await load(); } catch { ok = false; if (rec) put(...rec); }
  const msg = typeof say === 'function' ? say() : say;
  if (!keep) { drop(); if (!isOpen()) render(); } else render();
  toast(ok || rec ? msg : `${msg} Reload the page to see it.`, { act });
}
/** From one record to another: closes what is open, asking first if anything is unsaved. */
export async function go(fn, ...args) { if (await closeAll()) fn(...args); }

const link = (kind, key, text) => `<button type="button" class="lk" data-rec="${kind}" data-id="${esc(key)}">${esc(text)}</button>`;
export function openRecord(kind, key) {
  const fn = { puppy: editPuppy, litter: editLitter, parent: editParent, breed: editBreed, review: editReview }[kind];
  return go(fn, key);
}

// ---- puppies -------------------------------------------------------------------------------
export function editPuppy(key) {
  let rec = puppy(key); const p = rec.doc;
  const l = litter(p.litter); const ld = l.doc; const wait = waitOf(p);
  let ph; let vid;
  const heading = (s) => `${wait ? '<span class="tag hidden">Not on the site</span>' : tag(s)}${wait ? '' : view(`puppy-${key}`)}${wait || s !== 'available' ? '' : listingLinks(key)}`;
  const hold = (s) => (s === 'adopted' ? '' : s === 'reserved' ? 'Clear reservation' : 'Mark reserved');
  open({
    small: `${breedOf(ld).name}, ${p.sex.toLowerCase()}`, title: p.name, extra: heading(p.status),
    body: `${wait ? `<p class="say w">${esc(wait)}.</p>` : ''}<div class="cols"><div>
      ${box('The puppy', `<div class="g2">${fld('name', 'Name', p.name, 'maxlength="40"')}<div class="f">Boy or girl${seg('sex', SEX, p.sex, 'Boy or girl')}</div></div>
        ${fld('color', 'Color', p.color, 'maxlength="60" list="colors"')}${colors()}${fld('note', 'Short note', p.note, 'maxlength="200" placeholder="Optional, in bold on the page"')}
        <label class="f">Description<textarea data-k="about" maxlength="1500" rows="3" placeholder="Optional. Shows under About ${esc(p.name)} on the page${g.S.pc ? ', and on Puppy Connection' : ''}.">${esc(p.about || '')}</textarea></label>`)}
      ${box('On the site', `<div class="f">Status${seg('status', STATUS, p.status, 'Status')}</div>
        <div class="g2">${fld('price', 'Price', p.price ?? '', `${cash} placeholder="${ld.price} from the litter"`)}${fld('cash_price', 'Cash price', p.cash_price ?? '', `${cash} placeholder="${ld.cash_price} from the litter"`)}</div>
        <p class="hint">Leave both empty to use the litter’s price. The deposit is ${usd(ld.deposit)}.</p>`)}
      ${box('Video', '<div data-vid></div>')}</div><div>${box('Photos', '<div data-ph></div>')}
      ${box('Family', `<p>One of ${plural(kids(p.litter).length, 'puppy', 'puppies')} in ${link('litter', l.key, `${pair(ld)}’s litter`)}, born ${day(ld.born)}.</p>
        <p class="kin"><span>Mom ${link('parent', ld.dam, nameOf(ld.dam))}</span><span>Dad ${link('parent', ld.sire, nameOf(ld.sire))}</span></p>`)}${pcBox(ld)}</div></div>`,
    foot: foot(`<button type="button" class="btn" data-do="hold" ${hold(p.status) ? '' : 'hidden'}>${hold(p.status)}</button><button type="button" class="btn" data-do="paylink">Payment link</button><button type="button" class="btn d" data-do="remove">Remove</button>`, cancel + main('Save')),
    read: (el) => ({ ...values(el), ph: ph.key(), vid: vid.key() }),
    bind(el, me) {
      vid = videoBox($('[data-vid]', el), { name: p.video, site: g.S.site, byHand: key === 'eden' && !p.video });
      ph = photoBox($('[data-ph]', el), { stems: p.photos, shown: p.page_photos, focus: p.focus || {}, name: p.name });
      me.end = () => { ph.end(); vid.end(); };
      me.hold = () => vid.working();
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el);
        need(v.name.trim(), 'Give the puppy a name first.');
        need(!ph.working(), 'The photos are still getting ready. One moment.');
        need(!vid.working(), 'The video is still getting ready. Wait for it, or press Stop.');
        need(!!v.price.trim() === !!v.cash_price.trim(), 'Fill in both prices, or leave both empty.');
        const sent = await ph.send('puppies', key, me.say);
        got(sent, plural(sent.failed, 'photo'));
        const video = await vid.send(key, me.say);
        me.say('Saving…');
        const r = await post(`/api/puppies/${encodeURIComponent(key)}`, { ...v, ...ph.fields(p.photos), video, version: rec.version });
        await saved(() => `${r.record.doc.name} saved. ${after(r.record.doc)}`, { rec: ['puppies', r.record] });
      }));
      on(el, 'paylink', () => payLinks(key));
      pcBind(el, me, key);
      // Saved at once, as on the puppy's card. Anything else typed in the panel stays typed.
      on(el, 'hold', () => saving(me, 'Saving…', async () => {
        const to = rec.doc.status === 'reserved' ? 'available' : 'reserved';
        rec = (await post(`/api/puppies/${encodeURIComponent(key)}`, { status: to, version: rec.version })).record;
        put('puppies', rec); render();
        $$('[data-seg=status] button', el).forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === to));
        me.snap = JSON.stringify({ ...JSON.parse(me.snap), status: to });
        $('.dx', el).innerHTML = heading(to); $('[data-do=hold]', el).textContent = hold(to);
        toast(`${p.name} is ${to}${to === 'available' ? ' again' : ''}. ${after(rec.doc)}`);
      }));
      $('.dh', el).addEventListener('click', async (e) => {
        const b = e.target.closest('[data-list]'); if (!b) return;
        try { await navigator.clipboard.writeText(b.dataset.list); $('.dl', el).open = false; toast(`${b.textContent} link copied.`); } catch { await ask(`The ${b.textContent} link`, `<textarea readonly rows="4" class="copy">${esc(b.dataset.list)}</textarea>`, { yes: 'Done', no: '', safe: 'yes' }); }
      });
      on(el, 'remove', async () => {
        const seen = p.photos.length > 0;
        if (!await ask(`Remove ${p.name}?`, seen ? `<p>${esc(p.name)} comes off the site and off your lists, and anyone who opens the old page sees your puppies instead. The photos are kept.</p><p>For a puppy who has gone to a family, choose Adopted instead, which keeps the page up. You can bring ${esc(p.name)} back from the litter.</p>`
          : `<p>${esc(p.name)} has no photos and was never on the site.</p>`, { yes: 'Remove', no: 'Keep', danger: true })) return;
        saving(me, 'Saving…', async () => { await post(`/api/puppies/${encodeURIComponent(key)}`, { remove: true, version: rec.version }); await saved(`${p.name} is off the list. ${seen ? next() : ''}`.trim(), { act: seen ? ['Undo', () => bringBack(key)] : null }); });
      });
    },
  });
}
/** A removed puppy goes back where it was. */
async function bringBack(key) {
  const r = g.S.removed.find((x) => x.key === key); if (!r) return;
  try {
    await post(`/api/puppies/${encodeURIComponent(key)}`, { restore: true, version: r.version });
    await load(); render(); toast(`${r.doc.name} is back. ${next()}`);
  } catch (err) { toast(err.message, { bad: true }); }
}
// ---- Puppy Connection -------------------------------------------------------------------------
const PC_TAG = { live: 'active', done: 'adopted', pay: 'reserved', busy: 'coming', bad: 'hidden', none: 'past' };
const pcTag = (r) => `<span class="tag ${PC_TAG[r.state]}">${esc(r.say)}</span>`;
const btn = (a, t, c = '') => `<button type="button" class="btn s ${c}" data-pc="${a}">${t}</button>`;
/** Shown only once the key is in, and never for a past litter, whose puppies are not listed from here. */
const pcBox = (l) => (g.S.pc && l.status === 'current' ? box('Puppy Connection', '<div data-pcbox aria-live="polite"><p>Looking…</p></div>') : '');
const pcAsk = (keys) => api(`/api/pc?keys=${encodeURIComponent(keys.join(','))}`);
const pcFee = (d) => (d.free ? 'Puppy Connection lists your puppies free.' : d.plan ? 'It uses one of your plan’s places there.' : d.fee ? `Puppy Connection charges ${usd(d.fee / 100)} to list a puppy, and you pay on their page.` : '');
async function pcPayNow() {
  const tab = window.open('', '_blank');
  try { const r = await post('/api/pc', { pay: true }); if (r.free) { if (tab) tab.close(); toast(`${plural(r.count, 'puppy is', 'puppies are')} going up on Puppy Connection, with nothing to pay.`); } else if (tab) { tab.opener = null; tab.location = r.url; } else location.href = r.url; } catch (err) { if (tab) tab.close(); toast(err.message, { bad: true }); }
}
function pcBind(el, me, key) {
  const at = $('[data-pcbox]', el); if (!at) return;
  let data;
  const show = (d) => {
    data = d; const r = d.rows[0];
    if (!at.isConnected) return;
    if (!r) { at.innerHTML = '<p class="hint">Not available for this puppy.</p>'; return; }
    at.innerHTML = `<div class="pcl">${pcTag(r)}${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">See it there</a>` : ''}
      ${r.can ? btn('list', r.hand ? 'Connect it' : 'List on Puppy Connection', 'p') : ''}${r.state === 'pay' ? btn('pay', d.free ? 'List it now' : 'Pay', 'p') : ''}${r.stop ? `${btn('stop', 'Stop following')}${btn('off', 'Take it off', 'd')}` : ''}</div>
      <p class="hint">${esc(r.note || r.why || d.note || (r.stop ? 'The price, deposit, description, status and new photos follow what you save here.' : r.hand ? 'Connecting it keeps that listing up to date from here. Nothing there is replaced.' : pcFee(d)))}</p>`;
    // On its way, so it is asked about again until it lands or the panel closes.
    if (r.say === 'Sending') setTimeout(() => { if (at.isConnected) look(); }, 20000);
  };
  const look = () => pcAsk([key]).then(show, (err) => { if (at.isConnected) at.innerHTML = `<p class="hint">${esc(err.message)}</p>`; });
  look();
  at.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pc]'); if (!b) return;
    const name = puppy(key).doc.name; const act = b.dataset.pc;
    if (act === 'pay') { pcPayNow(); return; }
    if (dirty(me)) { toast('Save your changes first.', { bad: true }); return; }
    const q = {
      list: data.rows[0].hand ? null : [`List ${name} on Puppy Connection?`, `<p>It goes with its ${puppy(key).doc.about ? 'description, ' : ''}photos, card price, deposit, dates and parents. Families there are sent to your application first.</p>${puppy(key).doc.about ? '' : '<p>There is no description yet. To add one, cancel, write it under The puppy and save.</p>'}<p>${esc(pcFee(data))}</p>`, { yes: 'List it', no: 'Cancel', safe: 'yes' }],
      stop: ['Stop following?', `<p>${esc(name)}’s listing stays up there as it is now, and changes you save here no longer reach it.</p>`, { yes: 'Stop following', no: 'Cancel' }],
      off: [`Take ${name} off Puppy Connection?`, `<p>The listing comes down and cannot be brought back. Listing again starts a new one${data.free ? '' : ', with a new payment'}.</p><p>For a puppy who has a home, choose Adopted here instead.</p>`, { yes: 'Take it off', no: 'Keep it', danger: true }],
    }[act];
    if (q && !await ask(...q)) return;
    b.disabled = true;
    try {
      await post('/api/pc', act === 'list' ? { list: [key] } : act === 'stop' ? { stop: key } : { remove: key });
      toast({ list: `${name} is on the way. It takes a minute or two.`, stop: `${name}’s listing is no longer followed.`, off: `${name} is off Puppy Connection.` }[act]);
    } catch (err) { toast(err.message, { bad: true }); }
    look();
  });
}
/** Every puppy in a litter at once: the ready ones ticked, and what the others still need. */
async function pcLitter(key) {
  const l = litter(key).doc; const mine = kids(key).filter((p) => p.doc.status !== 'adopted');
  if (!mine.length) { toast('Every puppy in this litter has a home.'); return; }
  let d;
  try { d = await pcAsk(mine.map((p) => p.key)); } catch (err) { toast(err.message, { bad: true }); return; }
  const can = d.rows.filter((r) => r.can);
  open({
    small: 'Puppy Connection', title: `${pair(l)}’s litter`, narrow: true,
    body: `${d.note ? `<p class="say w">${esc(d.note)}</p>` : ''}${box('Puppies', d.rows.map((r) => `<label class="ck pcr"><input type="checkbox" data-puppy="${esc(r.key)}" ${r.can ? 'checked' : 'disabled'}><span><b>${esc(r.name)}</b> ${pcTag(r)}${r.why || r.note ? `<small>${esc(r.note || r.why)}</small>` : ''}</span></label>`).join(''))}
      <p class="hint">${esc(can.length ? pcFee(d) : d.rows.every((r) => r.state === 'live') ? 'Every puppy here is already listed.' : 'None of these can be listed right now.')} Families there are sent to your application first.</p>`,
    foot: foot(d.rows.some((r) => r.state === 'pay') ? `<button type="button" class="btn" data-do="pay">${d.free ? 'List' : 'Pay for'} the ones waiting</button>` : '', cancel + (can.length ? main('List these') : '')),
    read: (el) => $$('[data-puppy]:checked', el).map((i) => i.dataset.puppy),
    bind(el, me) {
      on(el, 'pay', pcPayNow);
      on(el, 'save', () => saving(me, 'Sending…', async () => {
        const list = $$('[data-puppy]:checked', el).map((i) => i.dataset.puppy);
        need(list.length, 'Tick at least one puppy.');
        const r = await post('/api/pc', { list });
        drop();
        toast(`${plural(r.queued, 'puppy is', 'puppies are')} on the way. It takes a few minutes.${r.refused.length ? ` Not sent: ${r.refused.map((x) => x.name).join(', ')}.` : ''}`);
      }));
    },
  });
}
// ---- payment links ---------------------------------------------------------------------------
const cents = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KINDS = [['deposit', 'A deposit'], ['full', 'The full price'], ['balance', 'The rest, after a deposit'], ['other', 'Something else']];
const LINK_TAG = { open: ['active', 'Not paid yet'], paid: ['adopted', 'Paid'], cancelled: ['hidden', 'Off'], expired: ['hidden', 'Ran out'], taken: ['hidden', 'Off, already spoken for'] };
const linkTable = (lines, total) => `<table class="plt">${lines.map(([t, c]) => `<tr><td>${esc(t)}</td><td>${cents(c)}</td></tr>`).join('')}<tr><th scope="row">The family pays</th><td>${cents(total)}</td></tr></table>`;
/** Links for one puppy: make one for any amount, copy it, see whether it was paid, turn it off. */
export function payLinks(key) {
  const p = puppy(key).doc; const l = litter(p.litter).doc;
  const start = { available: 'deposit', reserved: 'balance', adopted: 'other' }[p.status];
  const does = {
    deposit: p.status === 'available' ? `When it is paid, ${p.name} is marked Reserved by itself.` : `${p.name} stays Reserved.`,
    full: `When it is paid, ${p.name} is marked Adopted by itself.`,
    balance: `Paying it does not change ${p.name}. Mark ${p.name} Adopted when you are ready.`, other: `Paying it does not change ${p.name}.`,
  };
  open({
    small: 'Payment link', title: p.name, extra: tag(p.status),
    body: `<div class="cols"><div>${box('Make a link', `<label class="f">What it is for<select data-k="kind">${KINDS.filter(([k]) => p.status !== 'adopted' || k === 'balance' || k === 'other').map(([v, t]) => opt(v, t, start)).join('')}</select></label>
        <div data-for="other">${fld('what', 'What the family sees', '', 'maxlength="80" placeholder="Delivery to Fort Wayne"')}</div>
        <div class="g2"><div data-for="full balance">${fld('price', 'Price you agreed', p.price ?? l.price, 'inputmode="decimal" maxlength="10"')}</div>
        <div data-for="balance">${fld('paid', 'Already paid', l.deposit, 'inputmode="decimal" maxlength="10"')}</div>
        <div data-for="deposit">${fld('dep', 'Deposit', l.deposit, 'inputmode="decimal" maxlength="10"')}</div>
        <div data-for="other">${fld('amount', 'Amount', '', 'inputmode="decimal" maxlength="10"')}</div></div>
        <div data-for="other"><label class="ck"><input type="checkbox" data-k="tax"><span>Add the 7% Indiana sales tax</span></label></div>
        <div data-sum aria-live="polite"></div><p class="hint" data-does></p>`)}
      </div><div><section class="panel" data-links><p class="empty">Looking for links…</p></section></div></div>`,
    foot: foot('', '<button type="button" class="btn" data-close>Close</button><button type="button" class="btn p" data-do="make">Make the link</button>'),
    read: () => 0,
    bind(el, me) {
      const sent = () => { const v = values(el); return { ...v, amount: v.kind === 'deposit' ? v.dep : v.amount }; };
      const show = () => {
        const v = sent();
        $$('[data-for]', el).forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(v.kind); });
        const r = linkLines(p.name, v);
        $('[data-sum]', el).innerHTML = r.error ? '' : linkTable(r.lines, r.total);
        $('[data-does]', el).textContent = `${does[v.kind]} The link works once, for 14 days.`;
      };
      const list = (links, fresh) => {
        const box_ = $('[data-links]', el);
        box_.innerHTML = `<div class="strip"><h3>Links for ${esc(p.name)}</h3></div>${links.map((k) => `<div class="li${k.id === fresh ? ' fresh' : ''}"><div class="txt"><b>${cents(k.total)}</b> ${esc(k.lines[0][0])} <span class="tag ${LINK_TAG[k.state][0]}">${LINK_TAG[k.state][1]}</span>
          <p>${k.state === 'paid' ? `Paid ${day(k.paid.slice(0, 10))}` : k.state === 'open' ? `Works until ${day(k.expires.slice(0, 10))}` : `Made ${day(k.created.slice(0, 10))}`}</p>
          ${k.state === 'open' ? `<input class="plu" readonly value="${esc(k.url)}" aria-label="Payment link for ${cents(k.total)}">` : ''}</div>
          ${k.state === 'open' ? `<div class="row"><button type="button" class="btn s p" data-copy="${esc(k.url)}">Copy</button><button type="button" class="btn s" data-off="${k.id}">Turn off</button></div>` : ''}</div>`).join('') || '<p class="empty">No links yet.</p>'}`;
      };
      el.addEventListener('input', show); el.addEventListener('change', show); show();
      const path = `/api/puppies/${encodeURIComponent(key)}/links`;
      api(path).then((r) => list(r.links)).catch((err) => { $('[data-links]', el).innerHTML = `<p class="empty">${esc(err.message)}</p>`; });
      on(el, 'make', () => {
        const v = sent(); const r = linkLines(p.name, v);
        saving(me, 'Making…', async () => {
          need(!r.error, r.error);
          const made = await post(path, { kind: v.kind, price: v.price, paid: v.paid, amount: v.amount, what: v.what, tax: v.tax });
          list(made.links, made.link.id);
          $('.fresh', el).scrollIntoView({ block: 'center' });
          toast('Link made. Copy it into a text or an email to the family.');
        });
      });
      el.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-copy]'); const off = e.target.closest('[data-off]');
        if (c) {
          try { await navigator.clipboard.writeText(c.dataset.copy); toast('Link copied.'); } catch { $('.plu', c.closest('.li')).select(); toast('Press and hold the link to copy it.', { bad: true }); }
        }
        if (off && !me.busy && await ask('Turn off this link?', '<p>The family will not be able to pay with it. You can make another one.</p>', { yes: 'Turn off', no: 'Keep it', danger: true })) {
          saving(me, 'Saving…', async () => { list((await post(path, { off: off.dataset.off })).links); toast('That link is off.'); });
        }
      });
    },
  });
}

const after = (p) => (waitOf(p) ? `${waitOf(p)}.` : next());
const colors = () => `<datalist id="colors">${[...new Set(docs('puppies').map((x) => x.color).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;

const parentPick = (k, role, cur) => `<div class="pick"><label class="f">${role}<select data-k="${k}">${parentOpts(role, cur)}</select></label><button type="button" class="btn" data-nest="${role}">Add a ${role.toLowerCase()}</button></div>`;
const parentOpts = (role, cur) => opt('', 'Choose', cur) + parents(role).filter((a) => a.doc.status === 'active' || a.key === cur).map((a) => opt(a.key, `${a.doc.name}, ${a.doc.breed}`, cur)).join('');
const breedOpts = (cur) => opt('', 'From the parents', cur) + docs('breeds').filter((b) => b.status !== 'hidden').map((b) => opt(b.slug, b.name, cur)).join('');

/** What the chosen mom, dad and day add up to. The Worker checks the same rules on Save. */
function sizeUp(v) {
  const dam = v.dam && adult(v.dam)?.doc; const sire = v.sire && adult(v.sire)?.doc;
  const made = breedOfPair(dam, sire, docs('breeds'), docs('litters'));
  const breed = v.breed ? breedRec(v.breed)?.doc : made;
  const born = isDate(v.born) ? v.born : '';
  const clash = litterClash(docs('litters'), { dam: v.dam, sire: v.sire, born });
  const past = breed && docs('litters').filter((l) => l.status !== 'off' && breedOf(l).slug === breed.slug).pop();
  return { dam, sire, made, breed, born, clash, from: clash?.kind === 'join' ? clash.litter : past || breed || {} };
}
function litterLine(v, u, one) {
  const say = (t, w) => `<p class="say${w ? ' w' : ''}">${esc(t)}</p>`;
  if (!u.dam || !u.sire) return '<p class="hint">Pick the mom and dad and the breed fills in.</p>';
  const c = u.clash; const names = `${u.dam.name} and ${u.sire.name}`;
  if (c?.kind === 'join') return say(`You already have this litter. ${one ? 'This puppy will join' : 'It is'} ${names}’s litter${one ? ' instead of starting a second one' : ', so there is nothing to start'}.`, true);
  if (c?.kind === 'expecting') return say(`${u.dam.name} has a litter expected ${longDate(c.litter.due)}. Close this and press Record the birth on it instead.`, true);
  if (c?.kind === 'past') return say('That litter is in past litters. Bring it back first.', true);
  if (c) return say(`${u.dam.name} already has a litter born ${longDate(c.litter.born)}. Check the date.`, true);
  if (u.born && u.born > plusDays(today(), 1)) return say('That birth date is in the future.', true);
  if (!v.breed && u.made?.status === 'hidden') return say(`These two make a ${u.made.name}, and that breed is hidden. Turn it on in Breeds first.`, true);
  if (!u.breed) return say('Choose which breed this litter is.', true);
  if (!u.born && !(!one && v.here === 'no')) return say(`These two make a ${u.breed.name}. Add the birth date.`);
  if (!u.born) return say(`This will be a ${u.breed.name} litter.`);
  return say(`This starts ${names}’s ${u.breed.name} litter. Ready to go home ${day(goHome(u.born, g.S.settings.go_home_weeks))}.`);
}
/** Keeps the breed menu, the line under it and the price hints in step with what is picked. */
function follow(el, me, one, extra = () => {}) {
  const now = () => {
    const v = values(el); const u = sizeUp(v);
    const b = $('[data-k=breed]', el);
    const known = u.made && u.made.status !== 'hidden';
    b.disabled = !!known;
    if (known && b.value !== '') b.value = '';
    b.options[0].textContent = known ? u.made.name : 'Choose';
    const line = litterLine(values(el), sizeUp(values(el)), one);
    const slot = $('[data-say]', el);
    if (slot.innerHTML !== line) slot.innerHTML = line;
    extra(values(el), sizeUp(values(el)));
  };
  el.addEventListener('change', now); el.addEventListener('input', (e) => { if (e.target.dataset.k === 'born') now(); });
  $$('[data-nest]', el).forEach((b) => b.addEventListener('click', () => {
    const role = b.dataset.nest; const k = role === 'Mom' ? 'dam' : 'sire';
    editParent(null, role, (rec) => {
      const s = $(`[data-k=${k}]`, el);
      s.innerHTML = parentOpts(role, rec.key);
      s.focus();
      now();
    });
  }));
  // A dog saved in the panel above is offered here, even when that panel was closed partway.
  me.back = () => { for (const [k, role] of [['dam', 'Mom'], ['sire', 'Dad']]) { const s = $(`[data-k=${k}]`, el); s.innerHTML = parentOpts(role, s.value); } now(); };
  now();
}
const hintPrices = (el, from, ks = ['price', 'cash_price', 'deposit']) => ks.forEach((k) => { const i = $(`[data-k=${k}]`, el); if (i) i.placeholder = from[k] ?? ''; });

export function addPuppy(key = '', keep = {}) {
  const cur = litters('current').slice().reverse();
  const first = cur.some((l) => l.key === key) ? key : cur[0]?.key;
  const once = onceId();
  let ph;
  open({
    small: 'New puppy', title: 'Add a puppy',
    body: `<div class="cols"><div>
      ${box('Litter', `${cur.length ? seg('mode', [['old', 'Existing litter'], ['new', 'New litter']], 'old', 'Which litter') : ''}
        <div data-old ${cur.length ? '' : 'hidden'}><label class="f">Which litter<select data-k="litter">${cur.map((l) => opt(l.key, `${pair(l.doc)}, born ${day(l.doc.born)}`, first)).join('')}</select></label><p class="hint" data-l></p></div>
        <div data-new ${cur.length ? 'hidden' : ''}><div class="pickrow">${parentPick('dam', 'Mom')}${parentPick('sire', 'Dad')}</div>
        <div class="g2">${fld('born', 'Born', '', `type="date" max="${today()}"`)}<label class="f">Breed<select data-k="breed">${breedOpts('')}</select></label></div><div data-say></div></div>`)}
      ${box('The puppy', `<div class="g2">${fld('name', 'Name', '', 'maxlength="40"')}<div class="f">Boy or girl${seg('sex', SEX, '', 'Boy or girl')}</div></div>${fld('color', 'Color', keep.color || '', 'maxlength="60" list="colors"')}${colors()}`)}
      ${box('On the site', `<div class="f">Status${seg('status', STATUS, 'available', 'Status')}</div><div class="g3">${fld('price', 'Price', '', cash)}${fld('cash_price', 'Cash price', '', cash)}<div data-dep hidden>${fld('deposit', 'Deposit', '', cash)}</div></div><p class="hint" data-ph-hint></p>`)}
      </div><div>${box('Photos', '<div data-ph></div>')}</div></div>`,
    foot: foot('', `${cancel}<button type="button" class="btn" data-do="more">Save and add another</button>${main('Add the puppy')}`),
    read: (el) => ({ ...values(el), ph: ph.key() }),
    bind(el, me) {
      ph = photoBox($('[data-ph]', el), { name: 'the puppy', hint: 'The puppy goes on the site once it has a photo. Choose several at once, and the first is the cover.' });
      me.end = ph.end;
      const isNew = (v) => !cur.length || v.mode === 'new';
      follow(el, me, true, (v, u) => {
        const n = isNew(v);
        $('[data-old]', el).hidden = n; $('[data-new]', el).hidden = !n;
        const joins = n && u.clash?.kind === 'join';
        $('[data-dep]', el).hidden = !n || joins;
        const l = !n && litter(v.litter)?.doc;
        hintPrices(el, l || u.from);
        $('[data-ph-hint]', el).textContent = n && !joins ? 'Left empty, the prices come from the breed. They are the whole litter’s prices.' : 'Left empty, the price comes from the litter.';
        if (l) $('[data-l]', el).textContent = `${breedOf(l).name}. ${plural(kids(v.litter).length, 'puppy', 'puppies')} so far. ${usd(l.price)}, ${usd(l.cash_price)} cash.`;
      });
      const save = (more) => saving(me, 'Saving…', async () => {
        const v = values(el); const u = sizeUp(v); const n = isNew(v);
        need(!n || (v.dam && v.sire), 'Choose the mom and the dad.');
        need(!n || u.born, 'Add the birth date.');
        need(v.name.trim(), 'Give the puppy a name first.');
        need(v.sex, 'Choose boy or girl.');
        need(v.color.trim(), 'Add the color.');
        need(!ph.working(), 'The photos are still getting ready. One moment.');
        const price = { price: v.price, cash_price: v.cash_price };
        const dog = { name: v.name, sex: v.sex, color: v.color, status: v.status, once };
        // The first save stands if a photo then fails or the answer is lost. Pressing Save again
        // brings that puppy into step with what is on the form now.
        let retry = !!me.rec;
        if (!retry) { const r = (await post('/api/puppies', n ? { ...dog, new_litter: { dam: v.dam, sire: v.sire, born: v.born, breed: v.breed, ...price, deposit: u.clash?.kind === 'join' ? '' : v.deposit } } : { ...dog, litter: v.litter, ...price })).record; me.file = 'puppies'; me.started = r.started; me.rec = r; retry = !!r.again; }
        let { rec } = me;
        let lost = 0;
        const patch = retry ? { name: v.name, sex: v.sex, color: v.color, status: v.status, ...(n ? {} : price) } : {};
        if (ph.any()) {
          lost = (await ph.send('puppies', rec.key, me.say)).failed;
          const f = ph.fields(rec.doc.photos);
          if (f.page_photos.length) Object.assign(patch, f);
        }
        if (Object.keys(patch).length) { rec = (await post(`/api/puppies/${encodeURIComponent(rec.key)}`, { ...patch, version: rec.version })).record; me.rec = rec; }
        const l = rec.doc.litter;
        // The litter itself is not moved or repriced from here once it is saved.
        const differs = () => {
          const d = litter(l)?.doc;
          if (!retry || !d) return false;
          if (!n) return l !== v.litter;
          const p = { price: rec.doc.price ?? d.price, cash_price: rec.doc.cash_price ?? d.cash_price, deposit: d.deposit };
          return d.dam !== v.dam || d.sire !== v.sire || d.born !== v.born || Object.keys(p).some((k) => v[k].trim() && num(v[k]) !== p[k]);
        };
        await saved(() => (differs() ? `${rec.doc.name} is saved, but the litter is still as you first had it. Open the litter to change it.` : lost ? `${rec.doc.name} is saved, but ${plural(lost, 'photo')} did not send. Open ${rec.doc.name} to add ${lost === 1 ? 'it' : 'them'} again.`
          : `${rec.doc.name} added. ${me.started ? `Started ${pair(litter(l)?.doc || v)}’s litter.` : after(rec.doc)}`), { rec: ['puppies', rec] });
        if (more) addPuppy(l, { color: v.color });
      });
      on(el, 'save', () => save(false)); on(el, 'more', () => save(true));
    },
  });
}

// ---- moms and dads -------------------------------------------------------------------------
export function editParent(key, role, picked) {
  const rec = key && adult(key); const a = rec ? rec.doc : { name: '', role, breed: '', facts: [], health: [], records: [], story: '', status: 'active', outside_stud: role === 'Dad' };
  const w = a.role.toLowerCase(); const mine = rec ? g.S.litters.filter((l) => (l.doc.dam === key || l.doc.sire === key) && l.doc.status !== 'off') : [];
  const other = a.facts.map(([k], i) => [k, i]).filter(([k]) => k !== 'Weight' && k !== 'Color');
  const lines = a.health.map(([k], i) => [k, i]).filter(([k]) => k !== 'Weight:');
  const waits = rec ? parentWaits(a) : [];
  const once = onceId(); let ph;
  open({
    small: rec ? `${a.breed}, ${w}` : `New ${w}`, title: rec ? a.name : `Add a ${w}`,
    extra: rec ? (waits.length ? '<span class="tag hidden">Not on the site</span>' : `${tag(a.status)}${a.status === 'active' ? view('parents') : ''}`) : '',
    body: `${picked ? `<p class="back">Saving takes you back with ${a.role === 'Mom' ? 'her' : 'him'} picked. Everything you typed is kept.</p>` : ''}
      ${waits.length ? `<p class="say w">Not on the parents page until there is ${esc(waits.join(' and '))}.</p>` : ''}<div class="cols"><div>
      ${box('The dog', `<div class="g2">${fld('name', 'Name', a.name, 'maxlength="40"')}${fld('registered_name', 'Registered name', a.registered_name || '', 'maxlength="80" placeholder="Optional"')}</div>
        ${fld('breed', 'Breed', a.breed, 'maxlength="60" list="dogbreeds"')}<datalist id="dogbreeds">${breedNames().map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
        <div class="g2">${fld('weight', 'Weight', factOf(a, 'Weight'), 'maxlength="60" placeholder="22 lbs"')}${fld('color', 'Color', factOf(a, 'Color'), 'maxlength="60"')}</div>
        <div class="f">Whose dog${seg('own', [['yes', 'Our own'], ['no', 'Outside stud']], a.outside_stud ? 'no' : 'yes', 'Whose dog')}</div><p class="hint">The site never says an outside stud lives with you.</p>`)}
      ${rec ? box('Litters', mine.map((l) => `<p>${link('litter', l.key, pair(l.doc))}, ${l.doc.born ? `born ${day(l.doc.born)}` : `due ${day(l.doc.due)}`}</p>`).join('') || '<p class="hint">None yet.</p>') : ''}
      ${box('About', `<label class="f">A few sentences<textarea data-k="story" maxlength="1200" rows="5">${esc(plainStory(a.story))}</textarea></label>`)}
      </div><div>${box('Photo', '<div data-ph></div>')}
      ${box('Health records', `${other.map(([k, i]) => fld(`fact${i}`, `${esc(k)}, on the card`, a.facts[i][1], 'maxlength="80"')).join('')}
        ${lines.map(([k, i]) => `<label class="f">${esc(k.replace(/:$/, ''))}<textarea data-k="health${i}" maxlength="400" rows="3">${esc(a.health[i][1])}</textarea></label>`).join('')}
        ${a.records.map(([t, u]) => `<p><a href="${esc(/^https?:/.test(u) ? u : `${g.S.site}/${u}`)}" target="_blank" rel="noopener">${esc(t)}</a></p>`).join('')}
        <p class="hint">${a.records.length ? 'Send a new record to Alex to add it.' : 'None yet. A test result shows on the site only with its record. Send it to Alex and he adds both.'}</p>`)}</div></div>`,
    foot: foot(rec ? `<button type="button" class="btn" data-do="retire">${a.status === 'retired' ? 'Bring back' : 'Retire'}</button>` : '', cancel + main(rec ? 'Save' : `Add ${w}${picked ? ' and go back' : ''}`)),
    read: (el) => ({ ...values(el), ph: ph.key() }),
    bind(el, me) {
      ph = photoBox($('[data-ph]', el), { stems: a.photo ? [a.photo] : [], focus: a.photo && a.focus ? { [a.photo]: a.focus } : {}, one: true, name: a.name || 'the dog' });
      me.end = ph.end;
      const path = (k) => `/api/adults/${encodeURIComponent(k)}`;
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el);
        need(v.name.trim() && v.breed.trim(), 'A name and a breed are needed.');
        need(!ph.working(), 'The photo is still getting ready. One moment.');
        const body = { name: v.name, registered_name: v.registered_name, breed: v.breed, outside_stud: v.own === 'no', story: v.story, weight: v.weight, color: v.color };
        let now = rec || me.rec; let retry = !rec && !!now;
        if (!now) { now = (await post('/api/adults', { ...body, role, once })).record; me.file = 'adults'; me.rec = now; retry = !!now.again; }
        const sent = await ph.send('adults', now.key, me.say);
        me.say('Saving…');
        const one = ph.single();
        // Once a dog is saved, a photo that failed must not hold up the puppy she was added for.
        if (rec) got(sent, 'The photo');
        if (rec) {
          if (other.length) body.facts = a.facts.map(([, was], i) => v[`fact${i}`] ?? was);
          if (lines.length) body.health = a.health.map(([, was], i) => v[`health${i}`] ?? was);
        }
        if (one) { body.photo = one.photo; body.focus = one.at; }
        if (rec || one || retry) now = (await post(path(now.key), { ...(rec || retry ? body : { photo: one.photo, focus: one.at }), version: (rec || now).version })).record;
        if (!rec) me.rec = now;
        await saved(`${now.doc.name} ${rec ? 'saved' : picked ? 'added and picked' : 'added'}.${sent.failed ? ' The photo did not send, so add it again later.' : ''}`, { rec: ['adults', now] });
        if (picked) picked(now);
      }));
      on(el, 'retire', async () => {
        if (dirty(me)) { toast('Save your changes first.', { bad: true }); return; }
        const out = a.status !== 'retired';
        if (out && !await ask(`Retire ${a.name}?`, `<p>${esc(a.name)} stays with past litters and comes off the parents page once no litter of ${a.role === 'Mom' ? 'hers' : 'his'} is on the site. You can bring ${a.role === 'Mom' ? 'her' : 'him'} back.</p>`, { yes: 'Retire', no: 'Cancel', safe: 'yes' })) return;
        saving(me, 'Saving…', async () => { await post(path(key), { status: out ? 'retired' : 'active', version: rec.version }); await saved(out ? `${a.name} is retired.` : `${a.name} is back.`); });
      });
    },
  });
}

// ---- litters -------------------------------------------------------------------------------
const prices3 = (d = {}) => `<div class="g3">${fld('price', 'Price', d.price ?? '', cash)}${fld('cash_price', 'Cash price', d.cash_price ?? '', cash)}${fld('deposit', 'Deposit', d.deposit ?? '', cash)}</div>`;

export function newLitter(pick = {}) {
  const once = onceId();
  open({
    small: 'New litter', title: 'Start a litter',
    body: `<div class="cols"><div>${box('Parents', `<div class="pickrow">${parentPick('dam', 'Mom', pick.dam)}${parentPick('sire', 'Dad', pick.sire)}</div><label class="f">Breed<select data-k="breed">${breedOpts('')}</select></label><div data-say></div>`)}</div><div>
      ${box('Have they been born?', `${seg('here', [['no', 'Not yet'], ['yes', 'Yes, they are here']], 'no', 'Have they been born?')}
        <div data-no><div class="g2">${fld('due', 'Due', '', 'type="date"')}</div><p class="hint">Only you see an expected litter. Nothing shows on the site until the puppies are here and have photos.</p></div>
        <div data-yes hidden><div class="g3">${fld('born', 'Born', '', `type="date" max="${today()}"`)}${fld('boys', 'Boys', '', 'inputmode="numeric" maxlength="2"')}${fld('girls', 'Girls', '', 'inputmode="numeric" maxlength="2"')}</div><p class="hint">Next you name the puppies.</p></div>`)}
      ${box('Prices for this litter', `${prices3()}<p class="hint">Left empty, they come from the breed.</p>`)}</div></div>`,
    foot: foot('', cancel + main('Start the litter')),
    bind(el, me) {
      follow(el, me, false, (v, u) => {
        const yes = v.here === 'yes';
        $('[data-no]', el).hidden = yes; $('[data-yes]', el).hidden = !yes;
        hintPrices(el, u.from);
        $('.df .p', el).textContent = yes ? 'Save and name the puppies' : 'Start the litter';
      });
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el); const yes = v.here === 'yes';
        need(v.dam && v.sire, 'Choose the mom and the dad.');
        need(yes ? v.born : v.due, yes ? 'Add the birth date.' : 'Add the due date.');
        const rows = yes ? counted(v) : [];
        const r = await post('/api/litters', { dam: v.dam, sire: v.sire, breed: v.breed, ...(yes ? { born: v.born } : { due: v.due }), price: v.price, cash_price: v.cash_price, deposit: v.deposit, once });
        const d = r.record.doc;
        // The first try was saved after all, and the form may have changed since: show what is there.
        if (r.record.again) { await saved('That litter was already saved. Check that it is right.', { rec: ['litters', r.record] }); editLitter(r.record.key); return; }
        await saved(r.record.joined ? 'You already have that litter, so nothing new was started.' : yes ? 'Litter started.' : `${nameOf(d.dam)} and ${nameOf(d.sire)}’s litter is expected ${day(d.due)}.`, { rec: ['litters', r.record] });
        if (yes) namePuppies(r.record.key, rows);
      }));
    },
  });
}
function counted(v) {
  const n = (k) => { const x = v[k].trim(); need(/^\d*$/.test(x) && +x <= 16, 'Boys and girls should be numbers.'); return +x; };
  const rows = [...Array(n('boys')).fill('Boy'), ...Array(n('girls')).fill('Girl')];
  need(rows.length <= 16, 'That is more than 16 puppies. Check the count.');
  return rows;
}

export function recordBirth(key) {
  const rec = litter(key); const l = rec.doc;
  open({
    small: 'Record the birth', title: pair(l), narrow: true,
    body: box('The puppies are here', `<div class="g3">${fld('born', 'Born', today(), `type="date" max="${today()}"`)}${fld('boys', 'Boys', '', 'inputmode="numeric" maxlength="2"')}${fld('girls', 'Girls', '', 'inputmode="numeric" maxlength="2"')}</div><p class="hint" data-h></p>`),
    foot: foot('', cancel + main('Save and name the puppies')),
    bind(el, me) {
      const say = () => { const b = values(el).born; $('[data-h]', el).textContent = `${isDate(b) ? `Ready to go home ${day(goHome(b, g.S.settings.go_home_weeks))}. ` : ''}Next you name the puppies.`; };
      el.addEventListener('change', say); say();
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el); const rows = counted(v);
        need(v.born, 'Add the birth date.');
        const r = await post(`/api/litters/${encodeURIComponent(key)}`, { birth: true, born: v.born, version: rec.version });
        await saved('Birth recorded.', { rec: ['litters', r.record] });
        namePuppies(key, rows);
      }));
    },
  });
}

export function namePuppies(key, sexes = []) {
  const l = litter(key).doc; const once = onceId(); const had = kids(key).length;
  const row = (sex = '') => `<div class="nm"><input data-n="name" aria-label="Name" placeholder="Name" maxlength="40" autocomplete="off">
    <div class="seg" role="group" aria-label="Boy or girl" data-seg="sex">${SEX.map(([v]) => `<button type="button" data-v="${v}" aria-pressed="${v === sex}">${v}</button>`).join('')}</div>
    <input data-n="color" aria-label="Color" placeholder="Color" maxlength="60" list="colors" autocomplete="off"><button type="button" class="btn s" data-x aria-label="Take this row out">Remove</button></div>`;
  const me = open({
    small: `${breedOf(l).name}, born ${day(l.born)}`, title: 'Name the puppies',
    body: `<section class="panel"><div class="strip"><h3 data-c></h3><button type="button" class="btn s" data-do="one">One more</button></div><div data-rows>${(sexes.length ? sexes : ['']).map(row).join('')}</div></section>${colors()}
      <p class="hint">Leave a name empty and the puppy is saved as “Boy 1” or “Girl 1” until you choose one. Each puppy shows on the site once it has a color and a photo.</p>`,
    foot: foot('', '<button type="button" class="btn" data-close>Later</button>' + main('Save the puppies')),
    read: (el) => $$('.nm', el).map((r) => [...$$('[data-n]', r).map((i) => i.value), values(r).sex]),
    bind(el, me) {
      const count = () => { $('[data-c]', el).textContent = plural($$('.nm', el).length, 'puppy', 'puppies'); };
      count();
      on(el, 'one', () => { $('[data-rows]', el).insertAdjacentHTML('beforeend', row()); count(); $('.nm:last-child input', el).focus(); });
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (b && $$('.nm', el).length > 1) { b.closest('.nm').remove(); count(); } });
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const rows = me.read(el).map(([name, color, sex]) => ({ name, color, sex }));
        need(rows.every((r) => r.sex), 'Choose boy or girl for each puppy.');
        const r = await post(`/api/litters/${encodeURIComponent(key)}/puppies`, { rows, once, had });
        if (r.again) { await saved('Those puppies were already saved. Check the list, and add any that are missing.'); editLitter(key); return; }
        await saved(`${plural(rows.length, 'puppy', 'puppies')} added. Add a photo to each to put them on the site.`);
      }));
    },
  });
  if (sexes.length) me.snap = '';   // the counts she typed are not saved until this is
}

/** A litter's puppies, two to a row, each one a button that opens it. Removed ones sit below. */
function litterPups(l, mine, key) {
  const off = g.S.removed.filter((p) => p.doc.litter === key);
  return `<section class="panel"><div class="strip"><h3>Puppies</h3>${l.status === 'current' ? `<span class="row">${g.S.pc && mine.length ? '<button type="button" class="btn s" data-do="pclist">List the litter</button>' : ''}<button type="button" class="btn s" data-do="add">Add a puppy</button></span>` : ''}</div><div class="pb">
    ${mine.length ? `<div class="lps">${mine.map((p) => `<button type="button" data-rec="puppy" data-id="${esc(p.key)}">${thumb(p.doc)}<span><b>${esc(p.doc.name)}</b>${tag(p.doc.status)}</span></button>`).join('')}</div>` : '<p>No puppies here yet.</p>'}
    ${off.length ? `<p class="hint gap">Removed: ${off.map((p) => `${esc(p.doc.name)} <button type="button" class="lk" data-back="${esc(p.key)}">Bring back</button>`).join(', ')}</p>` : ''}</div></section>`;
}
export function editLitter(key) {
  const rec = litter(key); const l = rec.doc; const exp = l.status === 'expecting'; const mine = kids(key);
  const own = mine.filter((p) => 'price' in p.doc && p.doc.status !== 'adopted');
  const folks = `<p class="kin"><span>Mom ${link('parent', l.dam, nameOf(l.dam))}</span><span>Dad ${link('parent', l.sire, nameOf(l.sire))}</span></p>`;
  let ph;
  open({
    small: `${breedOf(l).name} litter`, title: pair(l),
    extra: exp ? tag('expecting') : l.status === 'past' ? tag('past') : `<span class="tag available">Born</span>${breedOf(l).status === 'active' ? view(breedOf(l).page || `${breedOf(l).slug}-puppies`) : ''}`,
    body: `<div class="cols"><div>${exp ? box('Parents and due date', `${folks}<div class="g2">${fld('due', 'Due', l.due, 'type="date"')}</div>`)
    : box('Parents and dates', `${folks}<div class="g2">${fld('born', 'Born', l.born, `type="date" max="${today()}"`)}${fld('home', 'Goes home', l.home, 'type="date"')}</div><p class="hint">Goes home moves with Born unless you change it. From that day the site says Ready now.</p>`)}
      ${box('Prices for this litter', `${prices3(l)}${own.length ? `<label class="ck"><input type="checkbox" data-k="clear_prices"><span>Use these for ${esc(own.map((p) => p.doc.name).join(' and '))} too, who ${own.length === 1 ? 'has a separate price' : 'have separate prices'} now.</span></label>` : ''}`)}
      ${exp ? '</div><div>' : ''}${box('Grown-up size', `${fld('size', 'Expected size', l.size, 'maxlength="40" placeholder="15 to 24 lbs"')}<p class="hint">Shown with the parents’ own weights.</p>`)}
      ${box('How the site describes the parents', `<label class="f">In a sentence<textarea data-k="parents_phrase" rows="2" maxlength="200">${esc(l.parents_phrase)}</textarea></label><label class="f">In a few words<textarea data-k="parents_short" rows="2" maxlength="120">${esc(l.parents_short)}</textarea></label>`)}
      ${exp ? '' : `</div><div>${litterPups(l, mine, key)}`}${exp ? '' : box('Litter photo', `<div data-ph></div>${fld('photo_alt', 'What the photo shows', l.photo_alt || '', 'maxlength="140" placeholder="The litter asleep on a blanket"')}<p class="hint">Read aloud to people who cannot see it. Until there is a litter photo, the first puppy’s photo is used.</p>`)}
      </div></div>`,
    foot: foot({ current: '<button type="button" class="btn" data-do="past">Move to past litters</button>', past: '<button type="button" class="btn" data-do="current">Bring back</button>', expecting: '<button type="button" class="btn" data-do="off">Not happening</button>' }[l.status] || '', cancel + main('Save')),
    read: (el) => ({ ...values(el), ph: ph ? ph.key() : 0 }),
    bind(el, me) {
      const path = `/api/litters/${encodeURIComponent(key)}`;
      if (!exp) {
        ph = photoBox($('[data-ph]', el), { stems: l.photo ? [l.photo] : [], one: true, face: false });
        me.end = ph.end;
        const weeks = g.S.settings.go_home_weeks; const h = $('[data-k=home]', el); const b = $('[data-k=born]', el);
        const gap = daysBetween(l.born, l.home); let follows = true;
        h.addEventListener('change', () => { follows = !h.value; });
        b.addEventListener('change', () => { if (follows && isDate(b.value)) h.value = h.value ? plusDays(b.value, gap) : goHome(b.value, weeks); });
      }
      on(el, 'add', () => go(addPuppy, key));
      on(el, 'pclist', () => { if (dirty(me)) toast('Save your changes first.', { bad: true }); else pcLitter(key); });
      $$('[data-back]', el).forEach((b) => b.addEventListener('click', async () => { if (await closeAll()) { await bringBack(b.dataset.back); editLitter(key); } }));
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el);
        const fresh = ph && ph.waiting();
        need(['price', 'cash_price', 'deposit'].every((k) => v[k].trim()), 'A litter needs a price, a cash price and a deposit.');
        need(!ph || !ph.working(), 'The photo is still getting ready. One moment.');
        need(!fresh || v.photo_alt.trim(), 'Say what the new litter photo shows.');
        if (fresh) { const s = await ph.send('litters', key, me.say); got(s, 'The photo'); me.say('Saving…'); }
        const one = ph && ph.single();
        if (one && one.photo !== l.photo) v.photo = one.photo;
        await post(path, { ...v, version: rec.version });
        await saved(`Litter saved. ${exp ? '' : next()}`.trim());
      }));
      const status = (s, q, msg) => on(el, s, async () => {
        if (dirty(me)) { toast('Save your changes first.', { bad: true }); return; }
        if (q && !await ask(...q)) return;
        saving(me, 'Saving…', async () => { await post(path, { status: s, version: rec.version }); await saved(msg); });
      });
      status('past', ['Move to past litters?', '<p>The puppies’ own pages come off the site. Their photos stay in the gallery, and you can bring the litter back.</p>', { yes: 'Move it', no: 'Cancel', safe: 'yes' }], `Moved to past litters. ${next()}`);
      status('current', null, `The litter is back. ${next()}`);
      status('off', ['This litter is not happening?', '<p>It comes off your list. It was never on the site.</p>', { yes: 'Take it off', no: 'Keep it', danger: true }], 'Taken off the list.');
    },
  });
}
export const thumb = (p) => (cover0(p) ? pic(cover0(p), { cls: 'av', at: p.focus?.[cover0(p)] }) : '<span class="av">No photo</span>');
const cover0 = (p) => p.page_photos[0] || p.photos[0];

// ---- breeds --------------------------------------------------------------------------------
export function editBreed(key) {
  const rec = key && breedRec(key);
  const b = rec ? rec.doc : { name: '', plural: '', mix: [], kit: [], status: 'hidden', guides: {}, intro: '', contact: '' };
  const guides = Object.keys(b.guides || {}).length;
  const locked = key === 'doberman-pinscher';
  const kits = [...new Set([...b.kit, ...docs('breeds').filter((x) => x.slug !== 'doberman-pinscher').flatMap((x) => x.kit)])];
  const chip = (k, c) => `<label><input type="checkbox" data-kit="${esc(k)}" ${c ? 'checked' : ''}>${esc(k)}</label>`;
  const once = onceId(); let ph;
  const kitOf = (el) => $$('[data-kit]', el).filter((i) => i.checked).map((i) => i.dataset.kit);
  const WHAT = { active: 'Its page, links and waitlist choice are on.', coming: 'Its page and waitlist choice are on, with no puppies yet.', hidden: 'Nothing about this breed shows.' };
  open({
    small: rec ? 'Breed' : 'New breed', title: rec ? b.name : 'Add a breed',
    extra: rec ? `${tag(b.status)}${b.status === 'hidden' ? '' : view(b.page || `${b.slug}-puppies`)}` : '',
    body: `<div class="cols"><div>
      ${box('The breed', `<div class="g2">${fld('name', 'Name', b.name, `maxlength="50" ${guides ? 'readonly' : ''}`)}${fld('plural', 'More than one', b.plural, 'maxlength="60"')}</div><div class="g2 wide">${fld('m1', 'First parent breed', b.mix[0] || '', 'maxlength="60" list="dogbreeds"')}${fld('m2', 'Second parent breed', b.mix[1] || '', 'maxlength="60" list="dogbreeds"')}</div>
        <datalist id="dogbreeds">${breedNames().map((x) => `<option value="${esc(x)}">`).join('')}</datalist><p class="hint">Pick a mom and dad of these breeds and the litter is named for you.${guides ? ' The guide pages use this name, so Alex changes it.' : ''}</p>`)}
      ${box('On the site', `${locked ? `<p>${tag(b.status)}</p><p class="hint">Ask Alex to turn this breed on. Its pages are set up by hand.</p>` : `${seg('status', [['active', 'On the site'], ['coming', 'Coming soon'], ['hidden', 'Hidden']], b.status, 'On the site')}<p class="hint" data-w></p><div data-need></div>`}
        <label class="f">What the breed page says<textarea data-k="intro" rows="4" maxlength="600" placeholder="Two or three sentences in your own words">${esc(b.intro)}</textarea></label>
        <label class="f">Who families call<select data-k="contact">${opt('', 'Choose', b.contact || '')}${opt('hope', 'Hope', b.contact)}${opt('joy', 'Joy', b.contact)}</select></label>`)}
      ${box('Usual prices', `${prices3(b)}<p class="hint">New litters of this breed start here. Litters you already have keep their own prices.</p>`)}</div><div>
      ${box('Photo', '<div data-ph></div>')}
      ${box('Every puppy goes home with', `<div class="chips" data-chips>${kits.map((k) => chip(k, b.kit.includes(k))).join('')}</div><div class="addrow"><input data-new aria-label="Something else that goes home" placeholder="Something else" maxlength="80" autocomplete="off"><button type="button" class="btn" data-do="kit">Add</button></div>`)}
      ${box('Guide pages', guides ? `<p>${plural(guides, 'guide')} written, covering size, price, colors, shedding and more.</p>` : '<p>None written yet. Alex writes and checks these, because families and Google rely on them being right.</p>')}</div></div>`,
    foot: foot('', cancel + main(rec ? 'Save' : 'Add the breed')),
    read: (el) => ({ ...values(el), kit: kitOf(el), extra: $('[data-new]', el).value, ph: ph.key() }),
    bind(el, me) {
      ph = photoBox($('[data-ph]', el), { stems: b.photo ? [b.photo] : [], one: true, face: false });
      me.end = ph.end;
      const body = (v) => ({ name: v.name, plural: v.plural, mix: [v.m1, v.m2], price: v.price, cash_price: v.cash_price, deposit: v.deposit, kit: kitOf(el), intro: v.intro, contact: v.contact });
      const now = () => {
        if (locked) return;
        const v = values(el); const f = body(v);
        $('[data-w]', el).textContent = WHAT[v.status];
        const n = breedNeeds({ ...f, intro: v.intro.trim(), photo: ph.any() }, v.status);
        const html = n.length ? `<div class="say w">Still needed first:<ul>${n.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
        const slot = $('[data-need]', el); if (slot.innerHTML !== html) slot.innerHTML = html;
      };
      el.addEventListener('input', now); el.addEventListener('change', now); now();
      const addKit = () => {
        const i = $('[data-new]', el); const t = i.value.trim(); if (!t) return;
        const have = $$('[data-kit]', el).find((x) => x.dataset.kit.toLowerCase() === t.toLowerCase());
        if (have) have.checked = true; else $('[data-chips]', el).insertAdjacentHTML('beforeend', chip(t, true));
        i.value = ''; now();
      };
      on(el, 'kit', addKit);
      $('[data-new]', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addKit(); } });
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        addKit();
        const v = values(el); const f = body(v);
        need(v.name.trim(), 'Give the breed a name.');
        need(!ph.working(), 'The photo is still getting ready. One moment.');
        const lacks = locked ? [] : breedNeeds({ ...f, intro: v.intro.trim(), photo: ph.any() }, v.status);
        need(!lacks.length, `${v.status === 'active' ? 'To be on the site' : 'To be coming soon'}, ${v.name.trim()} still needs ${andList(lacks)}.`);
        let cur = rec || me.rec;
        // A new breed is saved hidden first, because its photo needs somewhere to go.
        if (!cur) { cur = (await post('/api/breeds', { ...f, once })).record; me.file = 'breeds'; me.rec = cur; }
        const s = await ph.send('breeds', cur.key, me.say); got(s, 'The photo');
        me.say('Saving…');
        const one = ph.single(); const more = { ...f, ...(locked ? {} : { status: v.status }) };
        if (one && one.photo !== cur.doc.photo) more.photo = one.photo;
        await post(`/api/breeds/${encodeURIComponent(cur.key)}`, { ...more, version: cur.version });
        await saved(`${v.name.trim()} saved. ${v.status === 'hidden' || locked ? '' : next()}`.trim());
      }));
    },
  });
}

// ---- reviews -------------------------------------------------------------------------------
export function editReview(key) {
  const rec = key && review(key); const r = rec ? rec.doc : { title: '', quote: '', attribution: '' }; const once = onceId();
  open({
    small: rec ? 'Review' : 'New review', title: rec ? r.title || r.attribution : 'Add a review', narrow: true,
    extra: rec ? `${tag(r.hidden ? 'hidden' : 'active')}${r.hidden ? '' : view('reviews')}` : '',
    body: box('The review', `<label class="f">Word for word, as the family wrote it<textarea data-k="quote" rows="6" maxlength="1500">${esc(r.quote)}</textarea></label>
      ${fld('attribution', 'Who it is from', r.attribution, 'maxlength="120" placeholder="Brenda, who reserved Tirzah"')}${fld('title', 'Title', r.title, 'maxlength="80" placeholder="Optional"')}
      ${rec ? `<label class="ck"><input type="checkbox" data-k="hidden" ${r.hidden ? 'checked' : ''}><span>Hide this review from the site</span></label>` : ''}`),
    foot: foot('', cancel + main(rec ? 'Save' : 'Add the review')),
    bind(el, me) {
      on(el, 'save', () => saving(me, 'Saving…', async () => {
        const v = values(el);
        need(v.quote.trim() && v.attribution.trim(), 'The review and who it is from are both needed.');
        const r2 = (await post(rec ? `/api/reviews/${encodeURIComponent(key)}` : '/api/reviews', rec ? { ...v, version: rec.version } : { ...v, once })).record;
        if (r2.again) await post(`/api/reviews/${encodeURIComponent(r2.key)}`, { ...v, version: r2.version });
        await saved(`Review ${rec ? 'saved' : 'added'}. ${next()}`);
      }));
    },
  });
}

// ---- changes -------------------------------------------------------------------------------
export async function sendNow(say) {
  let r = await post('/api/publish', {});
  while (r.partial) { say(`Sending photos, ${r.staged} of ${r.total}`); r = await post('/api/publish', {}); }
  return r;
}
export function changes(refresh) {
  const me = open({
    small: 'Saved here, going to the site', title: 'Changes', narrow: true,
    body: '<section class="panel" data-list><p class="empty">Checking…</p></section><p class="hint" data-h></p>',
    foot: foot('', '<button type="button" class="btn" data-close>Close</button><button type="button" class="btn p" data-do="send" disabled>Send now</button>'),
    read: () => 0,
    bind(el, p) {
      on(el, 'send', () => saving(p, 'Sending…', async () => {
        const r = await sendNow(p.say);
        await refresh();
        drop();
        toast(r.nothing ? r.message : 'Sent. The site updates in about two minutes.');
      }));
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-undo]'); if (!b || p.busy) return;
        const [file, k] = JSON.parse(b.dataset.undo);
        if (!await ask('Undo this change?', '<p>It goes back to how it is on the site now.</p>', { yes: 'Undo', no: 'Keep it', safe: 'yes' })) return;
        saving(p, 'Undoing…', async () => { await post('/api/undo', { file, key: k }); await load(); render(); await refresh(); draw(); toast('Undone.'); });
      });
    },
  });
  const draw = () => {
    if (me.gone) return;
    const r = g.pend; const list = $('[data-list]', me.el);
    if (!r || r.error) { list.innerHTML = `<p class="empty">${esc(r ? r.error : 'Checking…')}</p>`; return; }
    const stop = [...(r.missing.length ? ['Some photos could not be found.'] : []), ...r.broken];
    list.innerHTML = `${stop.length ? `<p class="say w">Nothing can go to the site yet. ${esc(stop.join(' '))}</p>` : ''}${r.changes.map((c) => `<div class="li"><div class="txt">${esc(c.what)}</div>${c.key ? `<button type="button" class="btn s" data-undo="${esc(JSON.stringify([c.file, c.key]))}" aria-label="Undo ${esc(c.what)}">Undo</button>` : ''}</div>`).join('') || '<p class="empty">Nothing is waiting. The site matches what is here.</p>'}`;
    $('[data-h]', me.el).textContent = r.changes.length ? (g.auto ? 'These go to the site by themselves about two minutes after your last change.' : 'These stay here until you press Send now.') : '';
    if (!me.busy) $('[data-do=send]', me.el).disabled = !(r.changes.length || r.photos) || stop.length > 0;
  };
  g.redraw = draw;   // the timer can send these while this is open
  refresh().then(draw);
}
