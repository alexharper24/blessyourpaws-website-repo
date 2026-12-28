// What a publish would undo that somebody else changed. From Teapup's lib/changes.mjs.
//
// Every publish writes the whole of data/*.json from the database. A change made to a file by hand,
// and never put into the database, used to be reversed by the next save without a word.
//
// `last` is a file as the editor's last commit left it, `head` as the site has it now and `next` as
// this publish would write it. Only a field that somebody else changed AND this publish would put
// back counts, so a change made in both places passes, and so does an owner's edit to another field.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NAME = { 'data/puppies.json': 'puppies', 'data/litters.json': 'litters', 'data/adults.json': 'moms and dads', 'data/reviews.json': 'reviews', 'data/breeds.json': 'breeds' };

export function undoneOutside(path, last, head, next) {
  const id = (r) => r.slug || r.attribution;
  const map = (l) => new Map(l.map((r) => [id(r), r]));
  const A = map(last); const H = map(head); const N = map(next);
  // A puppy renamed in the editor is the same puppy, found by the address it had.
  const by = (M, r, k) => M.get(k) || (r && (r.former || []).map((f) => M.get(f)).find(Boolean))
    || [...M.values()].find((x) => (x.former || []).includes(k));
  const out = [];
  for (const k of new Set([...A.keys(), ...H.keys()])) {
    const h = by(H, A.get(k), k); const a = by(A, h, k);
    if (same(a, h)) continue;
    const n = by(N, h || a, k);
    const name = (h || a).name || k;
    if (!h) { if (n) out.push(name); continue; }                      // taken out: must stay out
    if (!n || (!a && !same(h, n))) { out.push(name); continue; }      // changed or added: must be kept
    if (a && Object.keys({ ...a, ...h }).some((f) => !same(a[f], h[f]) && !same(h[f], n[f]))) out.push(name);
  }
  const all = (k) => A.has(k) && H.has(k) && N.has(k);
  const order = (l) => l.map(id).filter(all);
  if (!same(order(last), order(head)) && !same(order(head), order(next))) out.push(`the order of the ${NAME[path] || path}`);
  return [...new Set(out)];
}
