// The last things that happened, day by day, for Today. No page and no network in here, so
// today.test.mjs can read the same answers.

const ST = '(available|reserved|adopted)';
const words = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** "Joshua", "Joshua and Caleb", "Joshua, Caleb and 3 more". */
export const few = (names) => words(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names);

/** The move a save made, such as ['available', 'adopted'], or null. */
export function statusMove(detail) {
  const m = new RegExp(`${ST} to ${ST}`).exec(detail || '');
  return m ? [m[1], m[2]] : null;
}
/** The new price a save set, null when it went back to the litter's, undefined when it set none. */
export function priceSet(detail) {
  if (/(^|; )price back to the litter/.test(detail || '')) return null;
  const m = /(?:^|; )price (?:set to |\$[\d,]+ to )?\$?(\d[\d,]*)/.exec(detail || '');
  return m ? `$${Number(m[1].replace(/,/g, '')).toLocaleString('en-US')}` : undefined;
}

/**
 * `rows` are saves, newest first. `find(file, key)` answers { key, name } for a record still in
 * the editor, or null, and those are left out. `dayOf(iso)` says which day a moment falls on.
 * Answers [{ day, events: [{ kind, text }], faces: [puppy keys] }], newest day first.
 */
export function lately(rows, find, dayOf) {
  // Undo puts a record back to the site's copy, so what it undid since the last send never happened.
  const kept = [];
  for (const r of [...rows].reverse()) {
    if (r.action === 'undo' || r.action === 'remove-puppy') {
      for (let i = kept.length - 1; i >= 0 && !(r.action === 'undo' && kept[i].action === 'publish'); i -= 1) {
        if (kept[i].file === r.file && kept[i].key === r.key && kept[i].action !== 'upload') kept.splice(i, 1);
      }
    } else kept.push(r);
  }
  const days = new Map();
  for (const r of kept) {
    if (r.action === 'publish' || !r.file) continue;
    const who = find(r.file, r.key);
    if (!who) continue;
    const day = dayOf(r.at);
    if (!days.has(day)) days.set(day, { status: new Map(), price: new Map(), photos: new Map(), video: new Set(), fresh: new Set(), other: [] });
    const d = days.get(day);
    if (r.action === 'upload') {
      if (r.file !== 'puppies') continue;
      if (/^video/.test(r.detail)) d.video.add(who.key); else d.photos.set(who.key, (d.photos.get(who.key) || 0) + 1);
    } else if (r.action === 'add-puppy') d.fresh.add(who.key);
    else if (r.action === 'add-litter' && /^expected/.test(r.detail)) d.other.push({ kind: 'Expected', text: `${who.name}\u2019s litter` });
    else if (r.action === 'birth' || r.action === 'add-litter') d.other.push({ kind: 'Born', text: `${who.name}\u2019s litter` });
    else if (r.action === 'add-parent') d.other.push({ kind: 'New', text: `${who.name}, in moms and dads` });
    else if (r.action === 'add-review') d.other.push({ kind: 'Review', text: `From ${who.name}` });
    if (['status', 'save'].includes(r.action) && (r.file === 'puppies' || r.file === 'litters')) {
      const move = r.file === 'puppies' && statusMove(r.detail);
      if (move) d.status.set(who.key, { from: d.status.get(who.key)?.from ?? move[0], to: move[1], paid: !!r.paid });
      const price = priceSet(r.detail);
      if (price !== undefined) d.price.set(`${r.file}:${who.key}`, { price, name: r.file === 'litters' ? `${who.name}\u2019s litter` : who.name, key: r.file === 'puppies' ? who.key : null });
    }
  }
  const out = [];
  for (const [day, d] of days) {
    const name = (k) => find('puppies', k).name;
    const events = []; const faces = [];
    const see = (keys) => keys.forEach((k) => k && !faces.includes(k) && faces.push(k));
    for (const [to, kind] of [['adopted', 'Adopted'], ['reserved', 'Reserved'], ['available', 'Available']]) {
      const on = [...d.status].filter(([, s]) => s.to === to && s.from !== to);
      if (!on.length) continue;
      events.push({ kind, text: few(on.map(([k, s]) => (s.paid ? `${name(k)} (paid online)` : name(k)))) + (to === 'available' ? ' again' : '') });
      see(on.map(([k]) => k));
    }
    events.push(...d.other);
    if (d.fresh.size) { events.push({ kind: 'New', text: few([...d.fresh].map(name)) }); see([...d.fresh]); }
    const by = new Map();
    for (const p of d.price.values()) by.set(p.price, [...(by.get(p.price) || []), p]);
    for (const [price, list] of by) {
      events.push({ kind: 'Price', text: `${few(list.map((p) => p.name))} ${list.length > 1 ? 'are' : 'is'} ${price ? `now ${price}` : 'back to the litter\u2019s price'}` });
      see(list.map((p) => p.key));
    }
    if (d.photos.size) {
      const list = [...d.photos];
      const all = list.reduce((n, [, c]) => n + c, 0);
      events.push({ kind: 'Photos', text: list.length > 3 ? `${all} of ${few(list.map(([k]) => name(k)))}` : words(list.map(([k, c]) => `${c} of ${name(k)}`)) });
      see(list.map(([k]) => k));
    }
    if (d.video.size) { events.push({ kind: 'Video', text: few([...d.video].map(name)) }); see([...d.video]); }
    if (events.length) out.push({ day, events, faces: faces.slice(0, 4) });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}
