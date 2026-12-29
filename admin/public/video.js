// One short, silent video for a puppy, made small enough for a phone before it is sent.
//
// The clip plays once, unheard, while each frame is drawn at the size the puppy's page shows
// (3:2, 1080 by 720) and handed to the browser's own H.264 encoder. The result is written as an
// MP4 with its index at the front, so it starts playing at once. Nothing is bought and nothing
// but the small copy leaves the phone. A clip takes about as long to get ready as it does to play.

import { $, api, esc } from './ui.js?v=12';

const W = 1080; const H = 720; const LONGEST = 60; const FPS = 30; const RATE = 2_000_000;

async function encoderConfig() {
  if (!('VideoEncoder' in window) || !('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return null;
  for (const codec of ['avc1.4d001f', 'avc1.42001f', 'avc1.42e01f']) {
    const c = { codec, width: W, height: H, bitrate: RATE, framerate: FPS, latencyMode: 'realtime', avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* try the next */ }
  }
  return null;
}

// ---- a plain MP4: one picture track, every frame in one block ----------------------------------
const u8 = (...n) => Uint8Array.from(n);
const u16 = (n) => u8(n >> 8 & 255, n & 255);
const u32 = (n) => u8(n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255);
const txt = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const zero = (n) => new Uint8Array(n);
function atom(name, ...parts) {
  const size = 8 + parts.reduce((t, p) => t + p.length, 0);
  const out = new Uint8Array(size); out.set(u32(size)); out.set(txt(name), 4);
  let at = 8; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const TICKS = 90000;
export function mp4(frames, avcC, seconds) {
  const at = frames.map((f) => Math.round(f.time * TICKS));
  const end = Math.max(at[at.length - 1] + TICKS / FPS, Math.round(seconds * TICKS));
  const last = at.map((t, i) => (i + 1 < at.length ? at[i + 1] : end) - t);
  const runs = [];
  last.forEach((d) => { const r = runs[runs.length - 1]; if (r && r[1] === d) r[0] += 1; else runs.push([1, d]); });
  const total = last.reduce((a, b) => a + b, 0);
  const keys = frames.map((f, i) => (f.key ? i + 1 : 0)).filter(Boolean);
  const matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32);
  const full = zero(4);
  const moov = (offset) => atom('moov',
    atom('mvhd', full, u32(0), u32(0), u32(TICKS), u32(total), u32(0x10000), u16(0x100), zero(10), ...matrix, zero(24), u32(2)),
    atom('trak',
      atom('tkhd', u32(3), u32(0), u32(0), u32(1), u32(0), u32(total), zero(8), u16(0), u16(0), u16(0), u16(0), ...matrix, u32(W * 65536), u32(H * 65536)),
      atom('mdia', atom('mdhd', full, u32(0), u32(0), u32(TICKS), u32(total), u16(0x55c4), u16(0)),
        atom('hdlr', full, u32(0), txt('vide'), zero(12), txt('Video\0')),
        atom('minf', atom('vmhd', u32(1), zero(8)), atom('dinf', atom('dref', full, u32(1), atom('url ', u32(1)))),
          atom('stbl',
            atom('stsd', full, u32(1), atom('avc1', zero(6), u16(1), zero(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), zero(32), u16(24), u16(0xffff), atom('avcC', avcC))),
            atom('stts', full, u32(runs.length), ...runs.flatMap(([n, d]) => [u32(n), u32(d)])),
            atom('stss', full, u32(keys.length), ...keys.map(u32)),
            atom('stsc', full, u32(1), u32(1), u32(frames.length), u32(1)),
            atom('stsz', full, u32(0), u32(frames.length), ...frames.map((f) => u32(f.data.length))),
            atom('stco', full, u32(1), u32(offset)))))));
  const ftyp = atom('ftyp', txt('isom'), u32(512), txt('isomiso2avc1mp41'));
  const head = moov(0).length + ftyp.length + 8;
  const size = frames.reduce((t, f) => t + f.data.length, 8);
  return new Blob([ftyp, moov(head), u32(size), txt('mdat'), ...frames.map((f) => f.data)], { type: 'video/mp4' });
}

/** Resolves { video, poster, seconds, tall }. `stop` is an AbortSignal, `say` gets 0 to 1. */
async function shrink(file, say, stop) {
  const config = await encoderConfig();
  if (!config) throw new Error('This browser cannot get a video ready. Update the phone, or try Chrome or Safari.');
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
  // An iPhone only hands over frames of a video that is in the page.
  v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
  document.body.append(v);
  let enc; const again = () => { if (!document.hidden) v.play().catch(() => {}); };
  try {
    await new Promise((ok, no) => {
      v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot open that video. Try another one.'));
      setTimeout(() => no(new Error('That video did not open. Try another one.')), 20000);
      stop.addEventListener('abort', () => no(new Error('stopped')));
    });
    const length = Number.isFinite(v.duration) ? Math.min(v.duration, LONGEST) : LONGEST;
    if (length < 1) throw new Error('That video is too short.');
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { alpha: false });
    const s = Math.max(W / v.videoWidth, H / v.videoHeight); const w = v.videoWidth * s; const h = v.videoHeight * s;
    const frames = []; let avcC = null; let failed = null; let poster = null; let shown = 0;
    enc = new VideoEncoder({
      output(chunk, meta) {
        if (meta?.decoderConfig?.description && !avcC) { const d = meta.decoderConfig.description; avcC = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); }
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
        frames.push({ time: chunk.timestamp / 1e6, key: chunk.type === 'key', data });
      },
      error(e) { failed = e; },
    });
    enc.configure(config);
    await new Promise((ok, no) => {
      let first = null; let prev = -1; let key = -9; let seen = Date.now();
      const watch = setInterval(() => {
        if (document.hidden) { seen = Date.now(); return; }
        if (stop.aborted) { clearInterval(watch); no(new Error('stopped')); } else if (Date.now() - seen > 12000) { clearInterval(watch); no(new Error('That video stopped partway. Keep this page open and try again.')); }
      }, 500);
      const finish = () => { clearInterval(watch); if (failed || !frames.length && !enc.encodeQueueSize) no(new Error('This browser could not get that video ready. Try a different one.')); else ok(); };
      const frame = (now, m) => {
        seen = Date.now();
        if (stop.aborted) return;
        if (first === null) first = m.mediaTime;
        const t = m.mediaTime - first;
        if (failed || t >= length) { finish(); return; }
        if (t - prev >= 0.9 / FPS && enc.encodeQueueSize < 12) {
          g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
          const f = new VideoFrame(c, { timestamp: Math.round(t * 1e6) });
          enc.encode(f, { keyFrame: t - key >= 2 }); f.close();
          if (t - key >= 2) key = t;
          prev = t; shown = t;
          if (!poster && t >= Math.min(1, length / 2)) poster = new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
          say(Math.min(1, t / length));
        }
        v.requestVideoFrameCallback(frame);
      };
      v.onended = finish;
      v.requestVideoFrameCallback(frame);
      document.addEventListener('visibilitychange', again);
      v.play().catch(() => no(new Error('That video would not play. Try another one.')));
    });
    await enc.flush();
    if (failed || !avcC || !frames.length) throw new Error('This browser could not get that video ready. Try a different one.');
    poster ||= new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    // It ends where the pictures end, whatever length the file claims.
    const seconds = shown + 1 / FPS;
    return { video: mp4(frames, avcC, seconds), poster: await poster, seconds, cut: Number.isFinite(v.duration) && seconds < length - 1.5, long: v.duration > LONGEST + 1, tall: v.videoHeight > v.videoWidth };
  } finally {
    document.removeEventListener('visibilitychange', again);
    if (enc && enc.state !== 'closed') enc.close();
    v.pause(); URL.revokeObjectURL(v.src); v.remove();
  }
}

/** The Video box of the puppy panel. */
export function videoBox(host, { name = null, site, byHand = false }) {
  let cur = name ? { name, src: `${site}/video/${name}.mp4`, pic: `${site}/video/${name}.jpg` } : null;
  let job = null; let note = '';
  function draw() {
    if (job) {
      host.innerHTML = `<p class="hint" role="status">Getting the video ready, <span data-pc>0</span>%. Keep this page open.</p><progress max="1" value="0"></progress><button type="button" class="btn s" data-v="stop">Stop</button>`;
    } else {
      host.innerHTML = `<div class="${cur ? 'vd' : ''}">${cur ? `<video controls muted playsinline preload="none" poster="${esc(cur.pic)}" src="${esc(cur.src)}"></video>` : byHand ? '<p>This puppy already has a video on the site. One you add here takes its place.</p>' : ''}
        <div>${note ? `<p class="say w">${esc(note)}</p>` : ''}<div class="row"><label class="btn">${cur ? 'Choose a different video' : 'Add a video'}<input type="file" accept="video/*"></label>${cur ? '<button type="button" class="btn" data-v="off">Take it off</button>' : ''}</div>
        <p class="hint">Up to a minute, with the phone held sideways. It plays without sound.</p></div></div>`;
    }
  }
  host.addEventListener('click', (e) => {
    const a = e.target.closest('[data-v]')?.dataset.v;
    if (a === 'stop') job.abort();
    if (a === 'off') { cur = null; note = ''; draw(); }
  });
  host.addEventListener('change', async (e) => {
    if (e.target.type !== 'file' || !e.target.files[0]) return;
    e.stopPropagation();
    const file = e.target.files[0]; const mine = new AbortController();
    job = mine; note = ''; draw();
    try {
      const r = await shrink(file, (x) => { const p = $('progress', host); if (p) { p.value = x; $('[data-pc]', host).textContent = Math.round(x * 100); } }, mine.signal);
      if (cur?.video) { URL.revokeObjectURL(cur.src); URL.revokeObjectURL(cur.pic); }
      cur = { ...r, src: URL.createObjectURL(r.video), pic: URL.createObjectURL(r.poster) };
      note = [r.tall && 'This was filmed upright, so the top and bottom are cut off. Play it to check.', r.long && 'Only the first minute is used.', r.cut && 'That video stops partway, so only the first part is used.'].filter(Boolean).join(' ');
    } catch (err) { note = mine.signal.aborted ? '' : err.message; }
    job = null; draw();
  });
  draw();
  return {
    key: () => (cur ? cur.name || cur.src : ''),
    working: () => !!job,
    /** Send a new one. Answers the name to save on the puppy, or null for none. */
    async send(key, say) {
      if (cur?.video) {
        say('Sending the video');
        const f = new FormData(); f.append('video', cur.video, 'v.mp4'); f.append('poster', cur.poster, 'p.jpg');
        const r = await api(`/api/video?key=${encodeURIComponent(key)}`, { method: 'POST', body: f });
        cur.name = r.name; delete cur.video;
      }
      return cur ? cur.name : null;
    },
    end() { if (job) job.abort(); },
  };
}
