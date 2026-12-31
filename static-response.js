// Only public files go through this path. Room lists and account responses stay uncached.
import { createHash } from 'node:crypto';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const compress = promisify(gzip);
const packed = new Map();
const budget = 4 * 1024 * 1024;
let bytes = 0;
const pending = new Map();

// Coalesce simultaneous lobby arrivals. Keep only compressed bytes between
// requests. Content keys allow edits during development and rolling releases.
async function encoded(key, body) {
  if (packed.has(key)) return packed.get(key);
  if (pending.has(key)) return pending.get(key);
  const job = compress(body, { level: 5 }).then(buf => {
    if (buf.length >= body.length || buf.length > budget) return null;
    while (bytes + buf.length > budget) {
      const oldest = packed.keys().next().value;
      bytes -= packed.get(oldest).length;
      packed.delete(oldest);
    }
    bytes += buf.length;
    packed.set(key, buf);
    return buf;
  }).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

function acceptsGzip(header = '') {
  let wildcard = false;
  for (const item of header.toLowerCase().split(',')) {
    const [name, q] = item.trim().split(/\s*;\s*q\s*=\s*/);
    const allowed = q === undefined || Number(q) > 0;
    if (name === 'gzip') return allowed;
    if (name === '*') wildcard = allowed;
  }
  return wildcard;
}

export async function sendStatic(req, res, body, type, cache) {
  const headers = { 'content-type': type, 'cache-control': cache };
  const code = /^(text\/|application\/(json|wasm|gltf\+json)$)/.test(type) && body.length >= 1024;
  if (code) headers.vary = 'Accept-Encoding';
  if (code || cache === 'no-cache') {
    // A weak validator covers equivalent compressed and identity representations.
    const tag = '"' + createHash('sha256').update(body).digest('base64url') + '"';
    headers.etag = 'W/' + tag;
    const match = req.headers['if-none-match'];
    if (match && (req.method === 'GET' || req.method === 'HEAD') &&
        match.split(',').some(t => t.trim() === '*' || t.trim().replace(/^W\//, '') === tag)) {
      return res.writeHead(304, headers).end();
    }
    if (code && acceptsGzip(req.headers['accept-encoding'])) {
      const buf = await encoded(tag, body).catch(() => null);
      if (buf) {
        headers['content-encoding'] = 'gzip';
        body = buf;
      }
    }
  }
  headers['content-length'] = body.length;
  res.writeHead(200, headers).end(body);
}
