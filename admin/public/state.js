// What the screens show, and the lookups they share.

import { api, day, todayHere } from './ui.js?v=12';
import { setPhotoSource } from './photos.js?v=12';
import { puppyWaits, sameBreed } from './rules.js?v=12';

export const g = { S: null, pend: null, auto: false };

export async function load() {
  g.S = await api('/api/state');
  // One taken off with Remove is kept apart, so no list, count or link shows it. Its litter does.
  g.S.removed = g.S.puppies.filter((p) => p.doc.off);
  g.S.puppies = g.S.puppies.filter((p) => !p.doc.off);
  g.auto = !!g.S.auto;
  setPhotoSource(g.S);
}

const by = (file) => (key) => g.S[file].find((r) => r.key === key);
export const puppy = by('puppies');
export const litter = by('litters');
export const adult = by('adults');
export const breedRec = by('breeds');
export const review = by('reviews');

export const docs = (file) => g.S[file].map((r) => r.doc);
export const breedOf = (l) => docs('breeds').find((b) => b.slug === l.breed || b.name === l.breed) || { name: 'Puppy', plural: 'Puppies', mix: [] };
export const nameOf = (slug) => (adult(slug) ? adult(slug).doc.name : 'Unknown');
export const pair = (l) => `${nameOf(l.dam)} and ${nameOf(l.sire)}`;
export const kids = (slug) => g.S.puppies.filter((p) => p.doc.litter === slug);
export const priceOf = (p) => p.price ?? litter(p.litter).doc.price;
export const cashOf = (p) => p.cash_price ?? litter(p.litter).doc.cash_price;
/** What keeps this puppy off the site, its breed included. */
export const waitOf = (p) => puppyWaits(p, breedOf(litter(p.litter)?.doc || {}));
export const cover = (p) => p.page_photos[0] || p.photos[0];
export const ready = (l) => (l.home <= todayHere() ? 'ready to go home' : `ready ${day(l.home)}`);
export const litters = (status) => g.S.litters.filter((l) => l.doc.status === status);
export const parents = (role) => g.S.adults.filter((a) => a.doc.role === role && a.doc.status !== 'hidden');

/** Every breed name in use, for the suggestions under a dog's breed. */
export function breedNames() {
  const out = [];
  const add = (n) => { if (n && !out.some((x) => sameBreed(x, n))) out.push(n); };
  docs('adults').filter((a) => a.status !== 'hidden').forEach((a) => add(a.breed));
  docs('breeds').filter((b) => b.slug !== 'doberman-pinscher').forEach((b) => b.mix.forEach(add));
  return out.sort();
}
/** What a save says next, in one short sentence. */
export const next = () => (g.auto ? 'It goes to the site by itself in a few minutes.' : 'Send it to the site from Changes.');
