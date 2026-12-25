/**
 * /img/video/* with byte ranges.
 *
 * The static assets binding answers a Range request with the whole file and a 200. Chrome
 * copes, but Safari on an iPhone asks for "bytes=0-1" first and will not play an MP4 whose
 * server does not answer with a 206, so every video request comes through here (listed in
 * run_worker_first) and is cut to the range asked for. The files are small (about 10 MB),
 * so reading one whole and slicing it is fine.
 */
export async function video(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const res = await env.ASSETS.fetch(new Request(request.url, { method: "GET" }));
  if (!res.ok) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const headers = new Headers({
    "Content-Type": res.headers.get("Content-Type") || "video/mp4",
    "Accept-Ranges": "bytes",
    // Every URL carries ?v=<hash of the file>, so a cached copy can never go stale.
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  if (!m || (m[1] === "" && m[2] === "")) {
    headers.set("Content-Length", String(size));
    return new Response(request.method === "HEAD" ? null : buf, { status: 200, headers });
  }
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }   // the last N bytes
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(request.method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers });
}

/**
 * /video/<name>.mp4 and its .jpg poster, straight from the bucket. The bucket also holds photos
 * that are not on the site yet, so only this one shape of name under video/ is ever read.
 */
export async function ownerVideo(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const m = /^\/video\/([a-z0-9-]+\.(mp4|jpg))$/.exec(new URL(request.url).pathname);
  const key = m && `video/${m[1]}`;
  const head = key && await env.FILES.head(key);
  if (!head) return new Response("Not found", { status: 404 });
  const size = head.size;
  const headers = new Headers({
    "Content-Type": m[2] === "mp4" ? "video/mp4" : "image/jpeg",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    // A new video gets a new name, so a cached copy can never go stale.
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  let start = 0, end = size - 1, status = 200;
  if (r && (r[1] !== "" || r[2] !== "")) {
    status = 206;
    if (r[1] === "") start = Math.max(0, size - Number(r[2]));
    else { start = Number(r[1]); if (r[2] !== "") end = Math.min(Number(r[2]), size - 1); }
    if (start >= size || start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const obj = await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
  return obj ? new Response(obj.body, { status, headers }) : new Response("Not found", { status: 404 });
}
