// The rules the screens and the Worker share, so the line Hope reads before she saves and the
// save itself can never disagree. No imports, no DOM: worker/store.js bundles this same file.

export function plusDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const goHome = (born, weeks) => plusDays(born, Math.round(weeks * 7));
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
export const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(v)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

export function longDate(iso) {
  return isDate(iso) ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** "Bernedoodle" and "Mini Multi Gen Bernedoodle" are the same side of a cross. */
export function sameBreed(a, b) {
  const x = norm(a); const y = norm(b);
  return !!x && !!y && (x === y || x.endsWith(` ${y}`) || y.endsWith(` ${x}`));
}

/** The one breed these two parents make, or null when none or more than one fits. */
export function crossBreed(dam, sire, breeds) {
  if (!dam || !sire) return null;
  const hit = breeds.filter((b) => {
    const [m, n] = b.mix || [];
    if (m && n) return (sameBreed(dam.breed, m) && sameBreed(sire.breed, n)) || (sameBreed(dam.breed, n) && sameBreed(sire.breed, m));
    return norm(dam.breed) === norm(b.name) && norm(sire.breed) === norm(b.name);
  });
  return hit.length === 1 ? hit[0] : null;
}

/** The breed of a litter from this pair: what they had last time, else what their breeds make. */
export function breedOfPair(dam, sire, breeds, litters) {
  if (!dam || !sire) return null;
  const before = litters.filter((l) => l.dam === dam.slug && l.sire === sire.slug).pop();
  const known = before && breeds.find((b) => b.slug === before.breed || b.name === before.breed);
  return known || crossBreed(dam, sire, breeds);
}

const SAME_DAM_DAYS = 45;
/**
 * What a new litter from this pair on this day runs into, if anything.
 *   join       the same parents and birth date, so it is that litter
 *   expecting  the litter they were expecting, whose birth should be recorded instead
 *   close      the same mom had a litter too near this date for both to be right
 *   past       it is that litter, and it is in past litters
 */
export function litterClash(litters, { dam, sire, born }) {
  if (!dam || !sire || !born) return null;
  const same = litters.find((l) => l.dam === dam && l.sire === sire && l.born === born && ['current', 'past'].includes(l.status));
  if (same) return { kind: same.status === 'past' ? 'past' : 'join', litter: same };
  const due = litters.find((l) => l.status === 'expecting' && l.dam === dam);
  if (due) return { kind: 'expecting', litter: due };
  const close = litters.find((l) => l.dam === dam && l.born && l.status !== 'off' && Math.abs(daysBetween(l.born, born)) <= SAME_DAM_DAYS);
  return close ? { kind: 'close', litter: close } : null;
}

/** What the site still needs before a breed can be shown this way. Plain words, one per gap. */
export function breedNeeds(b, status = b.status) {
  const out = [];
  if (status === 'hidden') return out;
  if (!b.name) out.push('a name');
  if (!b.plural) out.push('the word for more than one');
  if (!b.intro) out.push('what the breed page says');
  if (!b.photo) out.push('a photo');
  if (status === 'active') {
    if (!b.price) out.push('a price');
    if (!b.cash_price) out.push('a cash price');
    if (!b.deposit) out.push('a deposit');
    if (!(b.kit || []).length) out.push('what every puppy goes home with');
    if (!b.contact) out.push('who families call');
  }
  return out;
}
export const andList = (w) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`);

/** What keeps a puppy off the site, in plain words, or '' when it can show. */
export function puppyWaits(p, breed) {
  const need = [];
  if (!p.photos.length) need.push('a photo');
  if (!p.color) need.push('a color');
  const until = [];
  if (need.length) until.push(`it has ${andList(need)}`);
  if (breed && ['coming', 'hidden'].includes(breed.status)) until.push(`${breed.plural || breed.name} are turned on in Breeds`);
  return until.length ? `Not on the site until ${andList(until)}` : '';
}

/** What keeps a parent off the parents page. */
export function parentWaits(a) {
  const need = [];
  if (!a.photo) need.push('a photo');
  if (!a.story) need.push('a few sentences');
  return need;
}

export const factOf = (a, label) => ((a.facts || []).find(([k]) => k === label) || [])[1] || '';
/** A story holds a link or two in the site's data. Hope edits it as plain words. */
export const plainStory = (s) => String(s || '').replace(/<[^>]+>/g, '');

// ---- payment links ---------------------------------------------------------------------------
// The same sums on the screen, in the Worker and in the checkout. scripts/scaffold.py stops the
// build if this is not the rate it uses for the pages.
export const TAX_PCT = 7;
export const TAX_LABEL = `Indiana sales tax (${TAX_PCT}%)`;
export const taxOn = (cents) => Math.round((cents * TAX_PCT) / 100);

/** "$1,449.50" as cents, or null. */
export function toCents(v) {
  const s = String(v ?? '').replace(/[$,\s]/g, '');
  return /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}

/**
 * What a payment link charges, as the lines the family sees.
 *   deposit   { amount }            no tax, like the site's own deposit
 *   full      { price }             the agreed price and the tax on it
 *   balance   { price, paid }       the agreed price less what was paid, and the tax on the whole price,
 *                                   because a deposit carries none
 *   other     { amount, what, tax } anything else, with tax only when asked for
 * Answers { lines, total } or { error }.
 */
export function linkLines(name, b) {
  const MAX = 2000000;
  const amt = (v, label, max = MAX) => {
    const c = toCents(v);
    if (c === null || c < 100) throw new Error(`${label} should be an amount like 1449 or 1449.50.`);
    if (c > max) throw new Error(`${label} is more than $${(max / 100).toLocaleString('en-US')}.`);
    return c;
  };
  try {
    let lines;
    if (b.kind === 'deposit') lines = [[`Deposit for ${name}`, amt(b.amount, 'The deposit', 500000)]];
    else if (b.kind === 'full') { const p = amt(b.price, 'The price'); lines = [[`${name}, full price`, p], [TAX_LABEL, taxOn(p)]]; }
    else if (b.kind === 'balance') {
      const p = amt(b.price, 'The price'); const paid = amt(b.paid, 'What they already paid');
      if (paid >= p) throw new Error('What they already paid should be less than the price.');
      lines = [[`Balance for ${name}, after the $${(paid / 100).toLocaleString('en-US', { minimumFractionDigits: paid % 100 ? 2 : 0 })} already paid`, p - paid], [TAX_LABEL, taxOn(p)]];
    } else if (b.kind === 'other') {
      const what = typeof b.what === 'string' ? b.what.replace(/\s+/g, ' ').trim() : '';
      if (!what) throw new Error('Say what the payment is for. The family sees it.');
      if (what.length > 80 || /[<>]/.test(what)) throw new Error('Keep what it is for under 80 letters, without < or >.');
      const a = amt(b.amount, 'The amount');
      lines = [[`${what} (${name})`, a], ...(b.tax === true ? [[TAX_LABEL, taxOn(a)]] : [])];
    } else throw new Error('Choose what the payment is for.');
    return { lines, total: lines.reduce((t, l) => t + l[1], 0) };
  } catch (err) { return { error: err.message }; }
}
