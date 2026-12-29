// Bless Your Paws owner editor: the menu, the screens and the one-tap jobs. The panels are in
// panels.js, photographs in photos.js, and how a panel opens, closes and asks in ui.js.

import {
  $, $$, api, ask, box, cash, closeAll, day, esc, fld, isOpen, onBack, open, plural, post, saving, tag, toast, todayHere, usd, values,
} from './ui.js?v=12';
import { pic } from './photos.js?v=12';
import {
  breedOf, breedRec, cashOf, cover, docs, g, kids, litter, litters, load, nameOf, next, pair, parents, priceOf, puppy, ready, review, waitOf,
} from './state.js?v=12';
import {
  addPuppy, changes, editBreed, editLitter, editParent, editPuppy, editReview, namePuppies, newLitter, onRender, openRecord, payLinks, recordBirth, saved, thumb,
} from './panels.js?v=12';
import { daysBetween, factOf, parentWaits, plusDays } from './rules.js?v=12';
import { few, lately, statusMove } from './lately.js?v=12';

let view = 'today'; let filter = 'all';
const openPast = new Set();

const btn = (t, a, id = '', cls = '', more = '') => `<button type="button" class="btn ${cls}" data-a="${a}" data-id="${esc(id)}" data-f="${a}:${esc(id)}" ${more}>${t}</button>`;
const head = (t, p, b = '') => `<div class="head"><div><h1>${t}</h1><p>${p}</p></div><div class="row">${b}</div></div>`;
const active = (p) => litter(p.doc.litter)?.doc.status === 'current';
const forSale = (s) => g.S.puppies.filter((p) => active(p) && p.doc.status === s);

// ---- Puppies and litters -------------------------------------------------------------------
function puppyCard(p) {
  const d = p.doc; const id = esc(p.key); const wait = waitOf(d); const c = cover(d);
  const st = (s, t) => `<button type="button" data-st="${s}" data-id="${id}" data-f="st:${s}:${id}">${t}</button>`;
  return `<article class="card pup"><button type="button" class="ph" data-a="puppy" data-id="${id}" data-f="ph:${id}" aria-label="Edit ${esc(d.name)}">${c ? pic(c, { w: 640, at: d.focus?.[c] }) : '<span class="none">Add photos</span>'}${tag(d.status)}</button>
    <div class="cb"><h3>${esc(d.name)}<span>${usd(priceOf(d))}</span></h3><p>${d.sex}, ${esc(d.color || 'color not set')}</p><p${wait ? ' class="wait"' : ''}>${wait || `${usd(cashOf(d))} cash, ${plural(d.page_photos.length, 'photo')}`}</p><button type="button" class="lk" data-a="paylink" data-id="${id}" data-f="paylink:${id}" aria-label="Payment link for ${esc(d.name)}">Payment link</button></div>
    <div class="ca"><button type="button" data-a="puppy" data-id="${id}" data-f="puppy:${id}">Edit</button>${d.status === 'reserved' ? st('available', 'Available') : st('reserved', 'Reserve')}${st('adopted', 'Adopted')}</div></article>`;
}
function litterBlock(rec) {
  const l = rec.doc; const k = rec.key; const all = kids(k);
  const still = all.filter((p) => p.doc.status !== 'adopted'); const gone = all.filter((p) => p.doc.status === 'adopted');
  const exp = l.status === 'expecting'; const past = l.status === 'past';
  const shut = exp || (past && !openPast.has(k));
  const show = still.filter((p) => filter === 'all' || p.doc.status === filter);
  const left = still.filter((p) => p.doc.status === 'available').length;
  const line = exp ? `${breedOf(l).name}. Due ${day(l.due)}. ${l.price ? `${usd(l.price)}, ${usd(l.deposit)} deposit. ` : ''}Only you see this until the puppies are here.`
    : `${breedOf(l).name}. Born ${day(l.born)}${past ? '' : `, ${ready(l)}`}. ${plural(all.length, 'puppy', 'puppies')}${all.length ? `, ${gone.length === all.length ? 'all adopted' : `${left} available`}` : ''}.`;
  const acts = exp ? btn('Edit litter', 'litter', k, 's') + btn('Record the birth', 'birth', k, 's p')
    : past ? btn('Edit litter', 'litter', k, 's') + (all.length ? btn(shut ? 'Show puppies' : 'Hide puppies', 'past', k, 's', `aria-expanded="${!shut}"`) : '')
      : btn('Edit litter', 'litter', k, 's') + (all.length ? btn('Add a puppy', 'add', k, 's') : btn('Name the puppies', 'name', k, 's p'));
  const none = !all.length ? 'No puppies here yet.' : still.length ? 'No puppy in this litter matches that.' : 'Every puppy in this litter is adopted.';
  return `<section class="panel${shut ? ' shut' : ''}${past ? ' is-past' : ''}"><div class="lh"><div class="txt"><h2>${esc(pair(l))} ${l.status === 'current' ? '' : tag(l.status)}</h2><p>${esc(line)}</p></div><div class="row">${acts}</div></div>
    ${shut ? '' : `${show.length ? `<div class="cards">${show.map(puppyCard).join('')}</div>` : past ? '' : `<p class="empty">${none}</p>`}
    ${gone.length ? `<div class="gone"><span>Adopted</span>${gone.map((p) => `<button type="button" class="mini" data-a="puppy" data-id="${esc(p.key)}" data-f="puppy:${esc(p.key)}">${cover(p.doc) ? pic(cover(p.doc), { at: p.doc.focus?.[cover(p.doc)] }) : '<i></i>'}${esc(p.doc.name)}</button>`).join('')}</div>` : ''}`}</section>`;
}
const ORDER = { expecting: 0, current: 1, past: 2 };
function puppiesView() {
  const a = forSale('available').length; const r = forSale('reserved').length;
  const list = g.S.litters.filter((l) => l.doc.status in ORDER)
    .sort((x, y) => ORDER[x.doc.status] - ORDER[y.doc.status] || String(y.doc.born || '').localeCompare(String(x.doc.born || '')));
  const many = litters('current').length > 1;
  if (!many) filter = 'all';
  return head('Puppies and litters', `${plural(a, 'puppy', 'puppies')} available${r ? `, ${r} reserved` : ''}.`, btn('Copy who is left', 'copy') + btn('Start a litter', 'newlitter') + btn('Add a puppy', 'add', '', 'p'))
    + (many ? `<div class="seg filter" role="group" aria-label="Show">${[['all', 'All for sale'], ['available', 'Available'], ['reserved', 'Reserved']].map(([v, t]) => `<button type="button" data-filter="${v}" data-f="filter:${v}" aria-pressed="${filter === v}">${t}</button>`).join('')}</div>` : '')
    + (list.map(litterBlock).join('') || '<section class="panel"><p class="empty">No litters yet. Start a litter to begin.</p></section>');
}

async function setStatus(key, status, quiet) {
  const p = puppy(key);
  if (!p || p.doc.status === status || p.busy) return;
  p.busy = true;
  const was = p.doc.status;
  try {
    await post(`/api/puppies/${encodeURIComponent(key)}`, { status, version: p.version });
    await load(); render();
    toast(quiet ? `${p.doc.name} is ${status} again.` : `${p.doc.name} is ${status}. ${next()}`, { act: quiet ? null : ['Undo', () => setStatus(key, was, true)] });
  } catch (err) {
    p.busy = false;
    toast(err.message, { bad: true });
    try { await load(); render(); } catch { /* the message above already says it */ }
  }
}

/** A list to paste into a text: only puppies a family can open on the site. */
async function copyLeft() {
  const list = forSale('available').filter((p) => !waitOf(p.doc));
  if (!list.length) { toast('No puppies are available on the site right now.'); return; }
  const text = list.map((p) => `${p.doc.name}, ${p.doc.sex.toLowerCase()}, ${p.doc.color}. ${usd(priceOf(p.doc))}, or ${usd(cashOf(p.doc))} cash.\n${g.S.site}/puppy-${p.key}`).join('\n\n');
  try {
    await navigator.clipboard.writeText(text);
    toast(`${plural(list.length, 'puppy', 'puppies')} copied. Paste into a text.`);
  } catch {
    await ask('Copy this list', `<textarea readonly rows="8" class="copy">${esc(text)}</textarea>`, { yes: 'Done', no: '', safe: 'yes' });
  }
}

// ---- Today ---------------------------------------------------------------------------------
// Made for one kennel with quiet stretches (Alex, 2026-12-25): the puppies still here first, then
// the whole litter, what is coming up, and the last things that happened, however long ago.
const FIRST_PHOTOS = 35;   // days old when a litter is ready for its first photos
const dayHere = (iso) => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const longDay = (iso, more = {}) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...more });
const agoWords = (iso) => { const n = daysBetween(iso, todayHere()); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.floor(n / 7)} weeks ago` : longDay(iso, { year: 'numeric' }); };
const ageWords = (born) => { const n = Math.max(0, daysBetween(born, todayHere())); return `${n < 14 ? plural(n, 'day') : plural(Math.floor(n / 7), 'week')} old`; };
const face = (p, cls = '') => { const c = cover(p.doc); return c ? pic(c, { cls, at: p.doc.focus?.[c] }) : `<i class="${cls}"></i>`; };
const block = (t, more, body, cls = '') => `<section class="panel ${cls}"><div class="strip"><h3>${t}</h3>${more}</div>${body}</section>`;

/** The puppies still here, large, with the one-tap jobs. */
function homeCard(p, seen) {
  const d = p.doc; const id = esc(p.key); const c = cover(d); const wait = waitOf(d); const l = litter(d.litter).doc;
  const st = (s, t, cls = '') => `<button type="button" class="btn s ${cls}" data-st="${s}" data-id="${id}" data-f="st:${s}:${id}">${t}</button>`;
  const taken = d.status === 'reserved' && seen.rows.find((r) => r.file === 'puppies' && r.key === p.key && statusMove(r.detail)?.[1] === 'reserved');
  const lines = wait ? `<span class="wait">${wait}</span>`
    : d.status === 'reserved' ? `<b>Reserved${taken ? ` ${agoWords(dayHere(taken.at))}` : ''}</b>${taken?.paid ? ', paid online' : ''}<br>${l.home <= todayHere() ? 'Can go home now' : `Can go home ${longDay(l.home)}`}`
      : `<b>${ageWords(l.born)}</b>, ${usd(priceOf(d))} or ${usd(cashOf(d))} cash${seen.photos[p.key] ? `<br>New photos ${agoWords(dayHere(seen.photos[p.key]))}` : ''}`;
  return `<article class="hm"><button type="button" class="ph" data-a="puppy" data-id="${id}" data-f="ph:${id}" aria-label="Edit ${esc(d.name)}">${c ? pic(c, { w: 640, at: d.focus?.[c] }) : '<span class="none">Add photos</span>'}${d.status === 'reserved' ? tag('reserved') : ''}</button>
    <div class="hb"><h3>${esc(d.name)}</h3><p>${lines}</p><div class="row">${d.status === 'reserved' ? st('adopted', 'Adopted', 'p') : st('reserved', 'Reserve') + st('adopted', 'Adopted')}${btn('Edit', 'puppy', p.key, 's')}</div></div></article>`;
}
/** Every date and job ahead, the ones for now first. */
function comingUp() {
  const now = []; const later = []; const t = todayHere();
  const li = (when, text, b = '') => `<li><b>${when}</b><span>${esc(text)}</span>${b}</li>`;
  const short = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  litters('expecting').forEach((l) => {
    const b = btn('Record the birth', 'birth', l.key, 's p'); const who = `${pair(l.doc)}\u2019s litter`;
    if (l.doc.due < t) now.push(li('Now', `${who} was due ${short(l.doc.due)}`, b)); else later.push([l.doc.due, li(short(l.doc.due), `${who} is due`, b)]);
  });
  litters('current').forEach((l) => {
    const all = kids(l.key); const who = `${pair(l.doc)}\u2019s litter`;
    if (!all.length) now.push(li('Now', `Name the puppies in ${who}`, btn('Name them', 'name', l.key, 's p')));
    else if (all.every((p) => p.doc.status === 'adopted')) now.push(li('Now', `Every puppy in ${who} is adopted. You can move it to past litters.`, btn('Open the litter', 'litter', l.key, 's')));
    const first = plusDays(l.doc.born, FIRST_PHOTOS);
    if (first > t && (!all.length || all.some((p) => !cover(p.doc)))) later.push([first, li(short(first), `First photos, ${who} turns 5 weeks old`)]);
    const bare = all.filter((p) => !cover(p.doc) && p.doc.status !== 'adopted');
    if (first <= t && bare.length) now.push(li('Now', `${few(bare.map((p) => p.doc.name))} ${bare.length > 1 ? 'need photos' : 'needs a photo'} to be on the site`, bare.length > 1 ? btn('Open the litter', 'litter', l.key, 's') : btn('Add photos', 'puppy', bare[0].key, 's p')));
    if (l.doc.home > t && !all.every((p) => all.length && p.doc.status === 'adopted')) later.push([l.doc.home, li(short(l.doc.home), `${who} can go home`)]);
  });
  g.S.adults.filter((a) => a.doc.status === 'active' && parentWaits(a.doc).length).forEach((a) => now.push(li('Now', `${a.doc.name} is not on the parents page until there is ${parentWaits(a.doc).join(' and ')}`, btn('Open', 'parent', a.key, 's'))));
  const rows = [...now, ...later.sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1])];
  return rows.length ? `<ul class="dates">${rows.join('')}</ul>` : '<p class="empty">No litters on the way. When a mom is expecting, start her litter and the dates show here.</p>';
}
function litterFaces(l) {
  const all = kids(l.key); const gone = all.filter((p) => p.doc.status === 'adopted').length;
  return block(`${esc(pair(l.doc))}\u2019s litter`, `<span class="note">${gone} of ${all.length} adopted</span>`,
    `<div class="faces">${[...all].sort((a, b) => (a.doc.status === 'adopted') - (b.doc.status === 'adopted')).map((p) => `<button type="button" class="${p.doc.status === 'adopted' ? '' : 'here'}" data-a="puppy" data-id="${esc(p.key)}" data-f="face:${esc(p.key)}">${face(p)}<b>${esc(p.doc.name)}</b><small>${p.doc.status[0].toUpperCase()}${p.doc.status.slice(1)}</small></button>`).join('')}</div>`);
}
/** A record by its key or by an address it used to have. */
function findRec(file, key) {
  const r = g.S[file]?.find((x) => x.key === key) || g.S[file]?.find((x) => x.doc.former?.includes(key));
  if (!r || r.doc.hidden === true || ['hidden', 'off'].includes(r.doc.status)) return null;
  return { key: r.key, name: file === 'litters' ? pair(r.doc) : file === 'reviews' ? r.doc.attribution : r.doc.name };
}
async function todayView() {
  let seen = { rows: [], photos: {} }; let trouble = '';
  try { seen = await api('/api/today'); } catch (err) { trouble = err.message; }
  // A puppy with no photo yet is in its litter below and under Coming up, not a blank box here.
  const here = [...forSale('reserved'), ...forSale('available')].filter((p) => cover(p.doc));
  const held = forSale('reserved').length; const left = forSale('available').length;
  const feed = lately(seen.rows, findRec, dayHere).slice(0, 8).map((d) => {
    const n = daysBetween(d.day, todayHere());
    return `<li><div class="ev"><h4>${n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : longDay(d.day, d.day.slice(0, 4) === todayHere().slice(0, 4) ? {} : { year: 'numeric' })}</h4>${d.events.map((e) => `<p><span class="k">${e.kind}</span><span>${esc(e.text)}</span></p>`).join('')}</div>${d.faces.some((k) => cover(puppy(k).doc)) ? `<div class="fs">${d.faces.filter((k) => cover(puppy(k).doc)).map((k) => face(puppy(k))).join('')}</div>` : ''}</li>`;
  }).join('');
  const figs = [[left, 'For sale'], [held, 'Reserved'], [forSale('adopted').length, 'Adopted'], [litters('expecting').length, 'Litters coming']];
  return `<div class="t-top"><div><h1>${longDay(todayHere(), { weekday: 'long' })}</h1><p>Your puppies and litters at a glance</p></div>
    <a class="figs" href="#puppies" data-go="puppies" data-f="figs">${figs.map(([n, t]) => `<span><b>${n}</b>${t}</span>`).join('')}</a><div class="row">${btn('Start a litter', 'newlitter')}${btn('Add a puppy', 'add', '', 'p')}</div></div>
    <div class="t-body"><div>${block(held && left ? 'Looking for a home and going home' : held ? 'Going home' : 'Looking for a home', left ? btn('Copy who is left', 'copy', '', 's') : '',
    here.length ? `<div class="homes${here.length > 2 ? ' many' : ''}">${here.map((p) => homeCard(p, seen)).join('')}</div>` : `<p class="empty">${left + held ? 'Your puppies show here once they have a photo.' : 'No puppies are for sale right now.'}</p>`)}
    ${litters('current').filter((l) => kids(l.key).length).map(litterFaces).join('')}</div>
    <div>${block('Coming up', '', comingUp())}${block('Lately', '<button type="button" class="lk" data-go="history" data-f="allhist">See all history</button>', feed ? `<ul class="feed">${feed}</ul>` : `<p class="empty">${trouble ? esc(trouble) : 'Nothing has happened yet.'}</p>`, 'wk')}</div></div>`;
}
/** On a computer the list of days stops where the screen does. See all history has the rest. */
function fitToday() {
  const w = $('#work'); const items = $$('.feed li', w);
  items.forEach((i) => { i.hidden = false; });
  if (innerWidth <= 1100) { items.slice(4).forEach((i) => { i.hidden = true; }); return; }
  const wk = $('.wk', w); if (!wk || !items.length) return;
  // The page keeps 60px free at its foot. A long left side makes the page scroll anyway, so match it.
  const room = Math.max(w.getBoundingClientRect().bottom - w.scrollTop - 62, $('.t-body>div>:last-child', w).getBoundingClientRect().bottom);
  for (let i = items.length - 1; i > 0 && items[i].getBoundingClientRect().bottom > room + 1; i -= 1) items[i].hidden = true;
}
addEventListener('resize', () => { if (view === 'today' && g.S) fitToday(); });

// ---- Moms and dads -------------------------------------------------------------------------
function parentsView() {
  const card = (a) => {
    const d = a.doc; const id = esc(a.key); const n = g.S.litters.filter((l) => (l.doc.dam === a.key || l.doc.sire === a.key) && l.doc.status !== 'off').length;
    const w = factOf(d, 'Weight');
    return `<article class="card pup"><button type="button" class="ph" data-a="parent" data-id="${id}" data-f="ph:${id}" aria-label="Edit ${esc(d.name)}">${d.photo ? pic(d.photo, { w: 640, at: d.focus }) : '<span class="none">Add a photo</span>'}<span class="tag ${d.status === 'retired' ? 'retired' : 'active'}">${d.status === 'retired' ? 'Retired' : d.role}</span></button>
      <div class="cb"><h3>${esc(d.name)}</h3><p>${esc(d.breed)}${w ? `, ${esc(w)}` : ''}</p><p>${d.outside_stud ? 'Outside stud' : 'Our own dog'}, ${plural(n, 'litter')}${d.records.length ? `, ${plural(d.records.length, 'health record')}` : ''}</p></div>
      <div class="ca c2"><button type="button" data-a="parent" data-id="${id}" data-f="parent:${id}">Edit</button>${d.status === 'active' ? `<button type="button" data-a="newlitter" data-${d.role === 'Mom' ? 'dam' : 'sire'}="${id}" data-f="nl:${id}">Start a litter</button>` : '<span></span>'}</div></article>`;
  };
  const list = [...parents('Mom'), ...parents('Dad')].sort((a, b) => (a.doc.status === 'retired') - (b.doc.status === 'retired'));
  return head('Moms and dads', 'Each dog is added once, then picked for any litter.', btn('Add a dad', 'newparent', 'Dad') + btn('Add a mom', 'newparent', 'Mom', 'p'))
    + `<section class="panel">${list.length ? `<div class="cards">${list.map(card).join('')}</div>` : '<p class="empty">No dogs yet.</p>'}</section>`;
}

// ---- Breeds, Reviews, History, Settings ----------------------------------------------------
function breedsView() {
  return head('Breeds', 'Each breed gets its own page, waitlist choice and list of what goes home.', btn('Add a breed', 'newbreed', '', 'p'))
    + `<section class="panel">${g.S.breeds.map(({ key, doc: b }) => {
      const n = forSale('available').filter((p) => breedOf(litter(p.doc.litter).doc) === b).length;
      return `<div class="li">${b.photo ? pic(b.photo, { cls: 'av' }) : '<span class="av">No photo</span>'}<div class="txt"><b>${esc(b.name)}</b> ${tag(b.status)}<p>${b.mix.filter(Boolean).length ? `${esc(b.mix.join(' and '))}. ` : ''}${b.price ? `${[usd(b.price), b.cash_price && `${usd(b.cash_price)} cash`, b.deposit && `${usd(b.deposit)} deposit`].filter(Boolean).join(', ')}. ` : ''}${b.status === 'hidden' ? 'Not shown anywhere on the site.' : `${plural(n, 'puppy', 'puppies')} available.`}</p></div>${btn('Open', 'breed', key, 's', `aria-label="Open ${esc(b.name)}"`)}</div>`;
    }).join('')}</section>`;
}
function reviewsView() {
  const R = g.S.reviews;
  return head('Reviews', 'Word for word, as each family wrote it.', btn('Add a review', 'newreview', '', 'p'))
    + `<section class="panel">${R.map(({ key, doc: r }, i) => `<div class="li"><div class="txt"><b>${esc(r.attribution)}</b> ${r.hidden ? tag('hidden') : ''}<p>“${esc(r.quote.length > 220 ? `${r.quote.slice(0, 220).trim()}…` : r.quote)}”</p></div><div class="row">${R.length > 1 ? `${btn('&uarr;', 'up', key, 's sq', `aria-label="Move up" ${i ? '' : 'disabled'}`)}${btn('&darr;', 'down', key, 's sq', `aria-label="Move down" ${i < R.length - 1 ? '' : 'disabled'}`)}` : ''}${btn('Edit', 'review', key, 's')}</div></div>`).join('') || '<p class="empty">No reviews yet.</p>'}</section>`;
}

const DID = {
  save: 'changed', status: 'changed', upload: 'sent a photo for', 'add-puppy': 'added', 'add-litter': 'started', 'add-review': 'added a review from', 'add-parent': 'added',
  'add-breed': 'added the breed', birth: 'recorded the birth of', 'remove-puppy': 'took off the list', retire: 'moved to past', unretire: 'brought back', off: 'took off the list',
  hide: 'hid the review from', show: 'showed the review from', move: 'reordered', undo: 'undid a change to', 'people-add': 'invited', 'people-remove': 'removed',
  'pay-link': 'made a payment link for', 'pay-link-off': 'turned off a payment link for',
  'pc-list': 'listed on Puppy Connection', 'pc-unlist': 'stopped the Puppy Connection listing for',
};
function about(a) {
  const rec = a.file && g.S[a.file] && [...g.S[a.file], ...(a.file === 'puppies' ? g.S.removed : [])].find((r) => r.key === a.key);
  if (a.file === 'litters') return rec ? `${pair(rec.doc)}’s litter` : 'a litter';
  if (a.file === 'reviews') return rec ? rec.doc.attribution : 'a family';
  if (a.action.startsWith('people')) return a.detail;
  return rec ? rec.doc.name : a.key || '';
}
async function historyView() {
  const h = await api('/api/history');
  const ok = h.publishes.filter((p) => p.outcome === 'ok').map((p) => p.started_at).sort().pop() || '';
  const who = (e) => (e === 'stripe' ? 'A payment' : h.people?.[e.toLowerCase()] || (e.toLowerCase() === g.S.me.email.toLowerCase() ? g.S.me.name : e.split('@')[0]));
  const when = (t) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const rows = h.recent.filter((a) => a.action !== 'publish').map((a) => {
    const people = a.action.startsWith('people');
    const what = a.action === 'settings' ? esc(a.detail) : a.action.startsWith('stripe') ? `${{ 'stripe-test': 'was a test for', 'stripe-clash': 'came in for a puppy already spoken for,', 'stripe-repeat': 'came in twice for' }[a.action] || 'came in for'} ${esc(about(a))}`
      : `${DID[a.action] || 'changed'} ${esc(about(a))}${a.detail && !people && a.action !== 'upload' && a.action !== 'add-review' ? `, ${esc(a.detail)}` : ''}`;
    const site = people || !a.file || a.action === 'upload' || a.action.startsWith('pay-link') || ['stripe-paid', 'stripe-clash', 'stripe-repeat', 'stripe-test'].includes(a.action) ? '' : a.created_at < ok ? '<span class="tag active">On the site</span>' : '<span class="tag reserved">Waiting</span>';
    return `<div class="li"><div class="txt"><b>${esc(who(a.actor))}</b> ${what}<p>${when(a.created_at)}</p></div>${site}</div>`;
  });
  return head('History', 'Who changed what, newest first.') + `<section class="panel">${rows.join('') || '<p class="empty">Nothing yet.</p>'}</section>`;
}

async function settingsView() {
  const people = g.S.me.admin ? (await api('/api/people')).people : null;
  return head('Settings', 'Things that apply to every litter.') + `<div class="two even">
    <section class="panel"><div class="strip"><h3>Going home</h3>${btn('Change', 'weeks', '', 's')}</div><div class="pb"><p>Puppies go home at <b>${g.S.settings.go_home_weeks} weeks</b>.</p><p class="hint">A new litter’s go-home date is worked out from its birth date. Prices and the go-home list live with each breed.</p></div></section>
    <section class="panel"><div class="strip"><h3>Who can edit</h3>${people ? btn('Invite', 'invite', '', 's') : ''}</div>${people ? people.map((p) => `<div class="li"><div class="txt"><b>${esc(p.display_name)}</b><p class="brk">${esc(p.email)}</p></div>${p.email.toLowerCase() === g.S.me.email.toLowerCase() ? '' : btn('Remove', 'uninvite', p.email, 's', `aria-label="Remove ${esc(p.display_name)}"`)}</div>`).join('')
    + '<p class="empty">An invite here is half of it. The same email also has to be added to the Cloudflare Access policy before that person can sign in.</p>' : `<div class="pb"><p>You are signed in as ${esc(g.S.me.name)}.</p><p class="hint">Ask Alex to add someone or take someone off.</p></div>`}</section></div>`;
}
const foot = (t) => `<div class="row ends"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn p" data-do="save">${t}</button></div>`;
function smallPanel(small, title, body, save, run) {
  open({ small, title, narrow: true, body, foot: foot(save), bind(el, me) { $('[data-do=save]', el).onclick = () => saving(me, 'Saving…', () => run(values(el))); } });
}
const weeks = () => smallPanel('Settings', 'Going home', box('Weeks before going home', `<div class="g2">${fld('go_home_weeks', 'Weeks', g.S.settings.go_home_weeks, cash)}</div><p class="hint">Used for new litters. Litters you already have keep their dates.</p>`), 'Save', async (v) => {
  const r = await post('/api/settings', v); await saved(`New litters go home at ${r.settings.go_home_weeks} weeks.`);
});
const invite = () => smallPanel('Settings', 'Invite someone', box('Who', `${fld('name', 'Name', '', 'maxlength="60"')}${fld('email', 'Email', '', 'type="email" inputmode="email"')}<p class="hint">Then add the same email to the Cloudflare Access policy, or they cannot sign in.</p>`), 'Invite', async (v) => {
  await post('/api/people', v); await saved('Invited. Now add that email to the Access policy.');
});
async function uninvite(email) {
  if (!await ask('Take this person off?', `<p>${esc(email)} will not be able to open the editor.</p>`, { yes: 'Take off', no: 'Cancel', danger: true })) return;
  try { await post('/api/people', { email, remove: true }); render(); toast('Taken off.'); } catch (err) { toast(err.message, { bad: true }); }
}

// ---- the frame -----------------------------------------------------------------------------
const VIEWS = { today: todayView, puppies: puppiesView, parents: parentsView, breeds: breedsView, reviews: reviewsView, history: historyView, settings: settingsView };
function nav() {
  const count = { puppies: forSale('available').length, parents: g.S.adults.filter((a) => a.doc.status === 'active').length, breeds: docs('breeds').filter((b) => b.status !== 'hidden').length, reviews: docs('reviews').filter((r) => !r.hidden).length };
  $('#nav').innerHTML = [['Every day', [['today', 'Today'], ['puppies', 'Puppies and litters']]], ['The dogs', [['parents', 'Moms and dads'], ['breeds', 'Breeds']]], ['The site', [['reviews', 'Reviews'], ['history', 'History'], ['settings', 'Settings']]]]
    .map(([h, ls]) => `<h2>${h}</h2>${ls.map(([v, t]) => `<a class="n" href="#${v}" data-go="${v}" data-f="nav:${v}"${v === view ? ' aria-current="page"' : ''}>${t}${count[v] ? `<span class="c">${count[v]}</span>` : ''}</a>`).join('')}`).join('');
  $('#who').textContent = g.S.me.name || g.S.me.email;
  $('#siteLink').href = g.S.site;
}
function status() {
  const r = g.pend; const l = g.live; const n = r ? r.changes?.length || (r.photos ? 1 : 0) : 0;
  let dot = ''; let say = 'Checking the site…';
  if (r?.notSetUp) [dot, say] = ['b', 'Sending to the site is not set up.'];
  else if (r && !r.error && (r.missing.length || r.broken.length)) [dot, say] = ['b', 'Something needs fixing before the site can update. Open Changes.'];
  else if (l?.failed) [dot, say] = ['b', 'The last try did not reach the site. Your work is saved, and it tries again every ten minutes.'];
  else if (l?.sending) [dot, say] = ['w', 'Sending your changes to the site…'];
  else if (l?.waiting && (n || !r)) [dot, say] = ['w', `${n ? plural(n, 'change') : 'Your work is'} saved. It goes to the site by itself in about two minutes.`];
  else if (r?.error) [dot, say] = ['b', 'Could not check the site. Your work is saved here.'];
  else if (n) [dot, say] = ['w', `${plural(n, 'change')} saved. Open Changes to send.`];
  else if (l?.site === 'missing') [dot, say] = ['b', 'The site did not take the last update. Tell Alex.'];
  else if (l?.site === 'unknown') [dot, say] = ['w', 'Sent. The editor could not check that the site has updated.'];
  else if (l?.site === 'building') [dot, say] = ['w', 'Sent. The site is updating now, usually in a minute or two.'];
  else if (r) say = 'The site is up to date.';
  const html = `<span class="dot ${dot}"></span><span>${esc(say)}</span>`;
  if ($('#status').innerHTML !== html) $('#status').innerHTML = html;
  // On a phone the menu is shut, so anything in motion or wrong also shows under the bar.
  $('#status2').innerHTML = dot ? html : ''; $('#status2').hidden = !dot;
}
let asked = 0; let timer;
/** What is waiting, then where it has got to. Asks again on its own while something is on its way. */
async function refresh(full = true) {
  const n = ++asked; const was = g.live;
  clearTimeout(timer);
  try { g.live = await api('/api/status'); } catch { /* the next look will do */ }
  const moved = was && g.live && (was.waiting !== g.live.waiting || was.sending !== g.live.sending);
  if (n === asked) status();
  if (full || moved || !g.pend || g.pend.error) {
    let r;
    try { r = await api('/api/publish'); } catch (err) { r = { error: err.message }; }
    if (n !== asked) return;
    g.pend = r; status(); if (g.redraw) g.redraw();
  }
  const l = g.live;
  if (n === asked && ((g.pend?.error && !g.pend.notSetUp) || (l && (l.waiting || l.sending || l.failed || l.site === 'building')))) timer = setTimeout(() => (document.hidden ? null : refresh(false)), 15000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && g.S) refresh(); });

let drawn = 0;
async function render() {
  const n = ++drawn; const w = $('#work');
  nav(); status(); refresh();
  let html;
  try { html = await VIEWS[view](); } catch (err) { html = `<section class="panel"><p class="empty">${esc(err.message)}</p></section>`; }
  if (n !== drawn) return;
  // Redrawing the list must not lose her place in it.
  const at = document.activeElement?.dataset?.f; const y = w.scrollTop;
  w.innerHTML = `<div class="wrap">${html}</div>`;
  if (view === 'today') fitToday();
  w.scrollTop = y;
  if (at && !isOpen()) $(`[data-f="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
}
onRender(render);

function menu(openIt) {
  const r = $('#rail'); r.classList.toggle('open', openIt);
  $('#menu').setAttribute('aria-expanded', String(openIt));
  $('#work').inert = openIt; (openIt ? $('#menuClose') : $('#menu')).focus();
}
async function show(v, push = true) {
  if (!(v in VIEWS) || !(await closeAll())) return;
  view = v;
  if (push && location.hash !== `#${v}`) history.pushState(null, '', `#${v}`);
  if ($('#rail').classList.contains('open')) menu(false);
  $('#work').scrollTop = 0;
  await render();
}

const ACTS = {
  puppy: (id) => editPuppy(id), litter: (id) => editLitter(id), parent: (id) => editParent(id), breed: (id) => editBreed(id), review: (id) => editReview(id),
  add: (id) => addPuppy(id), paylink: (id) => payLinks(id), newlitter: (id, b) => newLitter({ dam: b.dataset.dam, sire: b.dataset.sire }), birth: (id) => recordBirth(id), name: (id) => namePuppies(id),
  newparent: (id) => editParent(null, id), newbreed: () => editBreed(null), newreview: () => editReview(null),
  past: (id) => { if (!openPast.delete(id)) openPast.add(id); render(); },
  copy: copyLeft, weeks, invite, uninvite,
  up: (id) => move(id, 'up'), down: (id) => move(id, 'down'),
  changes: () => changes(async () => { await load(); render(); await refresh(); }),
};
async function move(key, dir) {
  try { await post('/api/move', { file: 'reviews', key, dir }); await load(); render(); } catch (err) { toast(err.message, { bad: true }); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go],[data-a],[data-st],[data-rec],[data-filter]');
  if (!b || !g.S) return;
  if (b.dataset.go) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); show(b.dataset.go); }
  else if (b.dataset.st) setStatus(b.dataset.id, b.dataset.st);
  else if (b.dataset.rec) openRecord(b.dataset.rec, b.dataset.id);
  else if (b.dataset.filter) { filter = b.dataset.filter; render(); }
  else ACTS[b.dataset.a](b.dataset.id, b);
});
$('#menu').addEventListener('click', () => menu(!$('#rail').classList.contains('open')));
$('#menuClose').addEventListener('click', () => menu(false));
window.addEventListener('popstate', () => onBack(() => { const v = location.hash.slice(1); view = v in VIEWS ? v : 'today'; if ($('#rail').classList.contains('open')) menu(false); render(); }));

load().then(() => { const v = location.hash.slice(1); view = v in VIEWS ? v : 'today'; return render(); })
  .catch((err) => { $('#work').innerHTML = `<div class="wrap"><section class="panel"><p class="empty">${esc(err.message)}</p></section></div>`; });
