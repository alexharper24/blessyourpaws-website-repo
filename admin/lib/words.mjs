// Every change in plain words, for the Changes panel, History and Undo.

const LABEL = {
  name: 'name', sex: 'boy or girl', color: 'color', note: 'note', status: 'status',
  photos: 'photos', page_photos: 'photos on the page', born: 'born date', home: 'go-home date',
  size: 'expected size', parents_phrase: 'parents sentence', parents_short: 'parents line',
  story: 'story', facts: 'card facts', health: 'health details', photo: 'photo', title: 'title',
  quote: 'review wording', attribution: 'who it is from', hidden: 'shown or hidden',
  price: 'price', cash_price: 'cash price', deposit: 'deposit', photo_alt: 'photo description',
  litter: 'litter', dam: 'mom', sire: 'dad', role: 'mom or dad', registered_name: 'registered name',
  records: 'linked records', card_breed: 'breed on the card', breed: 'breed',
  outside_stud: 'own dog or outside stud', plural: 'plural name', mix: 'parent breeds',
  kit: 'go-home kit', intro: 'introduction', contact: 'who to call', page: 'page address', guides: 'guide pages',
  due: 'due date', focus: 'where the face is', video: 'video', slug: 'page address', former: 'old page address',
};
const MONEY = new Set(['price', 'cash_price', 'deposit']);
// Kept in step with another field, so saying them as well would only repeat it.
const QUIET = { slug: 1, former: 1 };

export const usd = (n) => `$${Number(n).toLocaleString('en-US')}`;

/** One changed field in words. Money and the photo description say what they were and are. */
export function describe(file, f, old, rec) {
  const label = LABEL[f] || f.replace(/_/g, ' ');
  if (f === 'status') return old.status ? `${old.status} to ${rec.status}` : `status ${rec.status}`;
  if (f === 'photos' && rec.photos.length > old.photos.length) {
    const n = rec.photos.length - old.photos.length;
    return `${n} new photo${n === 1 ? '' : 's'}`;
  }
  if (f === 'off') return rec.off ? 'taken off the list' : 'back on the list';
  if (f === 'video') return rec.video ? (old.video ? 'new video' : 'video added') : 'video taken off the page';
  if (f === 'name' && old.name) return `name ${old.name} to ${rec.name}`;
  if (f === 'outside_stud') return rec.outside_stud ? 'marked as an outside stud' : 'marked as your own dog';
  if (MONEY.has(f) && file === 'breeds') return `usual ${label} ${old[f] ? usd(old[f]) : 'not set'} to ${rec[f] ? usd(rec[f]) : 'not set'}`;
  if (MONEY.has(f)) {
    // Only a puppy can be without its own price, and then it takes the litter's.
    if (rec[f] === undefined) return `${label} back to the litter's, was ${usd(old[f])}`;
    if (old[f] === undefined) return `${label} set to ${usd(rec[f])}, was the litter's`;
    return `${label} ${usd(old[f])} to ${usd(rec[f])}`;
  }
  if (f === 'photo_alt') return `${label} ${old[f] ? `"${old[f]}" to ` : ''}"${rec[f] || ''}"`;
  return `${label} changed`;
}

/** Every field that differs, in words. Fields on either copy: one taken off is a change too. */
export function changeWords(file, old, rec) {
  const fields = [...new Set([...Object.keys(rec), ...Object.keys(old)])]
    .filter((f) => !QUIET[f] && JSON.stringify(rec[f]) !== JSON.stringify(old[f]));
  return [...new Set(fields.map((f) => describe(file, f, old, rec)))];
}

export function nameOf(file, rec) {
  if (file === 'reviews') return `Review from ${rec.attribution}`;
  if (file === 'litters') return rec.born ? `Litter born ${rec.born}` : `Litter due ${rec.due || 'soon'}`;
  return rec.name;
}
