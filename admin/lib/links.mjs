// What has to be true between the files before the site can be built from them.
//
// scripts/scaffold.py looks up every puppy's litter and every litter's parents and breed, and
// stops on one that is not there, so a publish that names a missing record takes the site's next build
// down with it. publish.js runs this before every commit and refuses with these sentences.

import { FILES } from './files.mjs';
import { andList, breedNeeds, longDate } from '../public/rules.js';

const listFrom = (files, name) => (FILES[name] && files[FILES[name]] ? JSON.parse(files[FILES[name]]) : []);

/** A litter's breed record. Litters carried the breed's name until 2026-12-25, so both work. */
export const breedOf = (litter, breeds) => breeds.find((b) => b.slug === litter.breed || b.name === litter.breed);

const whose = (l, adults) => {
  const names = [l.dam, l.sire].map((s) => adults.get(s)).filter(Boolean).map((a) => a.name);
  return names.length === 2 ? `${names.join(' and ')}'s litter` : l.born ? `The litter born ${longDate(l.born)}` : 'A litter';
};

/** Plain sentences, one per broken link. Empty when everything lines up. */
export function brokenLinks(files) {
  const litters = new Map(listFrom(files, 'litters').map((l) => [l.slug, l]));
  const adults = new Map(listFrom(files, 'adults').map((a) => [a.slug, a]));
  const breeds = listFrom(files, 'breeds');
  const out = [];
  if (!breeds.some((b) => b.status === 'active')) out.push('No breed is active, so the site would be empty.');
  for (const b of breeds) {
    const needs = b.slug === 'doberman-pinscher' ? [] : breedNeeds(b);
    if (needs.length) out.push(`${b.name} still needs ${andList(needs)}.`);
  }
  for (const p of listFrom(files, 'puppies')) {
    if (!litters.has(p.litter)) out.push(`${p.name}'s litter is missing.`);
    else if (!['current', 'past'].includes(litters.get(p.litter).status)) out.push(`${p.name} is in a litter that has not been born yet.`);
  }
  for (const l of litters.values()) {
    const it = whose(l, adults);
    if (!adults.has(l.dam)) out.push(`${it} names a mom who is missing.`);
    if (!adults.has(l.sire)) out.push(`${it} names a dad who is missing.`);
    if (!breedOf(l, breeds)) out.push(`${it} names a breed that is missing.`);
    if (['current', 'past'].includes(l.status) && !(l.born && l.home)) out.push(`${it} has no birth date or go-home date.`);
    for (const slug of [l.dam, l.sire]) {
      const a = adults.get(slug);
      if (a && a.status === 'hidden' && l.status === 'current') out.push(`${a.name} is hidden but is a parent of a current litter.`);
    }
  }
  return out;
}

/** The names of the records that need this one, so it cannot be taken away first. */
export function dependents(files, file, key) {
  if (file === 'litters') return listFrom(files, 'puppies').filter((p) => p.litter === key).map((p) => p.name);
  const adults = new Map(listFrom(files, 'adults').map((a) => [a.slug, a]));
  if (file === 'adults') return listFrom(files, 'litters').filter((l) => l.dam === key || l.sire === key).map((l) => whose(l, adults));
  if (file === 'breeds') {
    const b = listFrom(files, 'breeds').filter((x) => x.slug === key);
    return listFrom(files, 'litters').filter((l) => breedOf(l, b)).map((l) => whose(l, adults));
  }
  return [];
}
