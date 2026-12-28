// Photographs: resized on the phone, checked, put in order, and sent when the panel is saved.
// Nothing is sent until Save, so closing a panel never leaves half a set behind.

import { $, $$, api, ask, asks, quiet, esc, plural, toast } from './ui.js?v=10';

const SMALL = 1000;   // short side, in pixels, under which a photo looks soft on a computer
const DARK = 70;      // mean brightness out of 255

let uploads = {}; let site = '';
export function setPhotoSource(state) { uploads = state.uploads; site = state.site; }

/** A photo's address: the uploaded copy until the site has built it. */
export function url(stem, w = 320) {
  const u = uploads[stem];
  return u && !u.committed ? u.pending : `${site}/img/r/${stem}-${w}.webp`;
}
/** A picture tag that falls back to the uploaded copy, then to the smallest size. */
export function pic(stem, { cls = '', w = 320, at = null, alt = '' } = {}) {
  const u = uploads[stem];
  return `<img class="${cls}" src="${esc(url(stem, w))}" data-fb="${esc(u ? u.pending : url(stem, 320))}" alt="${esc(alt)}" loading="lazy" decoding="async"${at ? ` style="object-position:${at[0]}% ${at[1]}%"` : ''}>`;
}
document.addEventListener('error', (e) => {
  const i = e.target;
  if (i.tagName === 'IMG' && i.dataset.fb) { const f = i.dataset.fb; delete i.dataset.fb; i.src = f; }
}, true);

/** Phone photos are 4 to 8 MB. Resize to a 2400px JPEG here; the site uses 2000 at most. */
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    throw new Error(`${file.name || 'That file'} is not a photo this browser can open.`);
  }
  try {
    for (const [max, q] of [[2400, 0.88], [2000, 0.82], [1600, 0.78]]) {
      const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // a clear background would turn black
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size < 11 * 1024 * 1024) return { blob, short: Math.min(bmp.width, bmp.height), light: light(c) };
    }
  } finally { bmp.close(); }
  throw new Error('That photo is too large to send. Try another one.');
}
function light(c) {
  const t = document.createElement('canvas'); t.width = 32; t.height = 32;
  const g = t.getContext('2d', { willReadFrequently: true });
  g.drawImage(c, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) n += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return n / 1024;
}

/**
 * The Photos box of a panel. `one` keeps a single photo (a parent, a litter, a breed).
 * Items are { stem } once the site knows them and { blob, src } until they are sent.
 */
export function photoBox(host, { stems = [], shown = stems, focus = {}, one = false, face = true, name = 'the dog', hint = '' }) {
  let items = [...shown.map((stem) => ({ stem, on: true })), ...stems.filter((s) => !shown.includes(s)).map((stem) => ({ stem, on: false }))];
  items.forEach((i) => { if (focus[i.stem]) i.at = focus[i.stem]; });
  let menu = null; let working = 0; let all = false;   // `all`: she asked to see the hidden ones
  const srcOf = (i, w) => i.src || url(i.stem, w);
  const img = (i) => (i.src ? `<img src="${esc(i.src)}" alt=""${i.at ? ` style="object-position:${i.at[0]}% ${i.at[1]}%"` : ''}>` : pic(i.stem, { at: i.at }));
  const on = () => items.filter((i) => i.on);

  function draw() {
    const list = one ? items.slice(0, 1) : items;
    const fig = (i, n) => `<figure class="${i.on ? '' : 'off'}">${img(i)}
      ${!one && n === 0 && i.on ? '<span class="cv">Cover</span>' : ''}${i.on ? '' : '<span class="cv h">Hidden</span>'}${one && !face ? '' : `<button type="button" class="m" data-m="${n}" aria-haspopup="menu" aria-expanded="${menu === n}" aria-label="Options for photo ${n + 1}">&bull;&bull;&bull;</button>`}</figure>`;
    // the hidden ones always come last in `items`, so each keeps its number in its own row
    const live = one ? list.length : on().length; const off = list.length - live;
    const open = all || (off > 0 && !live);
    host.innerHTML = `${live ? `<div class="phs${one ? ' one' : ''}">${list.slice(0, live).map(fig).join('')}</div>` : ''}
      <div class="drop"><label class="btn">${one ? (items.length ? 'Choose a different photo' : 'Add a photo') : 'Add photos'}<input type="file" accept="image/*" ${one ? '' : 'multiple'}></label>${off ? `<button type="button" class="btn" data-all aria-expanded="${open}">${open ? `Put away ${plural(off, 'hidden photo')}` : `Show ${plural(off, 'hidden photo')}`}</button>` : ''}
      <p>${working ? `Getting ${plural(working, 'photo')} ready…` : hint || (one ? 'A photo turned sideways looks best.' : 'Choose several at once. New photos go first, and the first is the cover.')}</p></div>
      ${off && open ? `<div class="phs off">${list.slice(live).map((i, n) => fig(i, live + n)).join('')}</div>` : ''}`;
    host.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function openMenu(n, btn) {
    shutMenu();
    menu = n;
    const i = items[n];
    const last = on().length - 1;
    const acts = [
      !one && i.on && n > 0 && ['cover', 'Make it the cover'],
      face && ['face', 'Set the face'],
      !one && i.on && n > 0 && ['left', 'Move earlier'],
      !one && i.on && n < last && ['right', 'Move later'],
      !one && (i.on ? ['hide', 'Hide from the page'] : ['show', 'Show on the page']),
      i.blob && ['drop', 'Take it out'],
    ].filter(Boolean);
    const m = document.createElement('div');
    m.className = 'pmenu'; m.setAttribute('role', 'menu');
    m.innerHTML = acts.map(([a, t]) => `<button type="button" role="menuitem" data-pa="${a}">${t}</button>`).join('');
    host.append(m);
    btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(); const h = host.getBoundingClientRect();
    m.style.top = `${r.bottom - h.top + 4}px`;
    m.style.left = `${Math.max(0, Math.min(r.right - h.left - m.offsetWidth, h.width - m.offsetWidth))}px`;
    $('button', m).focus();
    m.scrollIntoView({ block: 'nearest' });
  }
  function shutMenu(back) {
    const m = $('.pmenu', host);
    if (m) m.remove();
    const n = menu; menu = null;
    $$('[data-m]', host).forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (back && n !== null) $(`[data-m="${n}"]`, host)?.focus();
  }
  const refocus = (i) => ($(`[data-m="${items.indexOf(i)}"]`, host) || $('[data-all]', host))?.focus();

  async function act(a, n) {
    const i = items[n];
    shutMenu(true);
    if (a === 'face') {
      const at = await pickFace({ src: srcOf(i, 1000), fallback: srcOf(i, 320), name, at: i.at });
      if (at) { i.at = at; draw(); }
      refocus(i);
      return;
    }
    if (a === 'hide' && on().length === 1) { toast('Keep at least one photo on the page.', { bad: true }); return; }
    items.splice(n, 1);
    if (a === 'cover') items.unshift(i);
    else if (a === 'left') items.splice(n - 1, 0, i);
    else if (a === 'right') items.splice(n + 1, 0, i);
    else if (a === 'hide') { i.on = false; items.push(i); } else if (a === 'show') { i.on = true; items.splice(on().length, 0, i); }
    draw();
    refocus(i);
  }

  host.addEventListener('click', (e) => {
    if (e.target.closest('[data-all]')) { all = !all; menu = null; draw(); $('[data-all]', host)?.focus(); return; }
    const m = e.target.closest('[data-m]');
    if (m) { e.stopPropagation(); if (menu === +m.dataset.m) shutMenu(true); else openMenu(+m.dataset.m, m); return; }
    const a = e.target.closest('[data-pa]');
    if (a) { e.stopPropagation(); act(a.dataset.pa, menu); }
  });
  host.addEventListener('keydown', (e) => {
    if (menu === null) return;
    const b = $$('.pmenu button', host); const at = b.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); shutMenu(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(at + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length].focus(); }
    else if (e.key === 'Tab') shutMenu(true);
  });
  const outside = () => shutMenu();
  document.addEventListener('click', outside);

  let gone = false;
  host.addEventListener('change', async (e) => {
    if (e.target.type !== 'file') return;
    e.stopPropagation();
    const files = [...e.target.files];
    if (!files.length) return;
    working = files.length; draw();
    const ready = []; const bad = [];
    for (const f of files) {
      try { ready.push({ ...(await shrink(f)), file: f.name }); } catch (err) { bad.push(err.message); }
    }
    await quiet();
    if (gone) return;   // she closed the panel while they were getting ready
    working = 0;
    const small = ready.filter((r) => r.short < SMALL);
    const dark = ready.filter((r) => r.short >= SMALL && r.light < DARK);
    let keep = ready;
    draw();
    if (small.length) {
      const yes = await ask(small.length === 1 ? 'That photo is small' : `${small.length} of those photos are small`,
        `<p>${small.length === 1 ? 'It may' : 'They may'} look blurry on the site. If it came from a text or a screenshot, the original on the phone that took it is bigger.</p>`, { yes: 'Use anyway', no: 'Leave out' });
      if (!yes) keep = keep.filter((r) => !small.includes(r));
    }
    if (dark.length && await ask(dark.length === 1 ? 'That photo is dark' : `${dark.length} of those photos are dark`,
      '<p>One taken near a window or outside shows a coat better.</p>', { yes: 'Leave out', no: 'Use anyway' })) keep = keep.filter((r) => !dark.includes(r));
    const fresh = keep.map((r) => ({ blob: r.blob, src: URL.createObjectURL(r.blob), on: true }));
    if (one) { if (fresh.length) items = [fresh[0]]; } else items.unshift(...fresh);
    draw();
    if (bad.length) toast(bad[0], { bad: true });
  });
  draw();

  return {
    /** What a panel compares to know something changed. */
    key: () => [working, ...items.map((i) => [i.stem || i.src, i.on, i.at || null])],
    working: () => working > 0,
    waiting: () => items.filter((i) => i.blob).length,
    any: () => items.length > 0,
    /** Send what has not been sent. Each photo that gets there keeps its place, so trying again
     *  sends only the rest. */
    async send(file, key, say) {
      const todo = items.filter((i) => i.blob).reverse();   // oldest number for the last in the row
      let failed = 0; let why = '';
      for (const [n, i] of todo.entries()) {
        if (say) say(todo.length > 1 ? `Sending photo ${n + 1} of ${todo.length}` : 'Sending the photo');
        try {
          const r = await api(`/api/uploads?file=${file}&key=${encodeURIComponent(key)}`, { method: 'POST', body: i.blob, headers: { 'Content-Type': 'image/jpeg' } });
          i.stem = r.stem; delete i.blob;
        } catch (err) { failed += 1; why = err.message; }
      }
      return { failed, why };
    },
    /** The photo fields of a puppy. `had` is its stored list, which only ever grows. */
    fields(had = []) {
      const sent = items.filter((i) => i.stem);
      const page = sent.filter((i) => i.on).map((i) => i.stem);
      return {
        photos: [...had, ...sent.map((i) => i.stem).filter((s) => !had.includes(s)).sort()],
        page_photos: page,
        focus: Object.fromEntries(sent.filter((i) => i.at).map((i) => [i.stem, i.at])),
      };
    },
    single: () => { const i = items[0]; return i && i.stem ? { photo: i.stem, at: i.at || null } : null; },
    end() { gone = true; document.removeEventListener('click', outside); items.forEach((i) => i.src && URL.revokeObjectURL(i.src)); },
  };
}

/** Tap the face, and see the photo as the site will crop it. Resolves [x, y] or null. */
function pickFace({ src, fallback, name, at }) {
  return new Promise((done) => {
    let p = at || null; let ready = false;
    const box = document.createElement('div');
    box.className = 'dlg';
    box.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="fT" class="face"><h2 id="fT">Tap ${esc(name)}’s face</h2>
      <div class="fstage" tabindex="0" role="application" aria-label="Where the face is. Tap it, or use the arrow keys."><img alt=""><i hidden></i></div>
      <div class="fprev"><figure><div style="aspect-ratio:3/2"><img alt=""></div><figcaption>On a card</figcaption></figure><figure><div style="aspect-ratio:1"><img alt=""></div><figcaption>In a square</figcaption></figure></div>
      <div class="row"><button type="button" class="btn" data-r="no">Cancel</button><button type="button" class="btn p" data-r="yes" disabled>Use this</button></div></div>`;
    const stage = $('.fstage', box); const dot = $('i', box); const big = $('img', stage);
    const show = () => {
      dot.hidden = !p;
      if (p) { dot.style.left = `${p[0]}%`; dot.style.top = `${p[1]}%`; $$('.fprev img', box).forEach((i) => { i.style.objectPosition = `${p[0]}% ${p[1]}%`; }); }
      $('[data-r=yes]', box).disabled = !p || !ready;
    };
    const set = (x, y) => { p = [x, y].map((n) => Math.round(Math.max(0, Math.min(100, n)))); show(); };
    const end = (v) => { asks(null); box.remove(); done(v || null); };
    asks(end);
    big.onload = () => { ready = true; show(); };
    big.onerror = () => { if (big.src !== new URL(fallback, location).href) $$('img', box).forEach((i) => { i.src = fallback; }); };
    $$('img', box).forEach((i) => { i.src = src; });
    stage.addEventListener('click', (e) => { const r = big.getBoundingClientRect(); if (r.width) set(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100); });
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { end(null); return; }
      const k = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (k && document.activeElement === stage) { e.preventDefault(); const c = p || [50, 50]; set(c[0] + k[0], c[1] + k[1]); }
      if (e.key === 'Tab') {
        const f = [stage, ...$$('button', box)].filter((x) => !x.disabled); const n = f.indexOf(document.activeElement);
        e.preventDefault(); f[(n + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    });
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) end(b.dataset.r === 'yes' ? p : null); });
    document.body.append(box);
    show();
    stage.focus();
  });
}
