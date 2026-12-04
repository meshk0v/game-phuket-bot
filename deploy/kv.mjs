// Хранилище «ключ → значение» на диске вместо Cloudflare KV — с теми же методами, что использует worker/index.js:
// get, getWithMetadata, put (metadata, expiration, expirationTtl), delete, list (prefix, limit, cursor).
// Каждый ключ — два файла: <sha256>.bin (значение) и <sha256>.json (имя ключа, metadata, срок).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function openKV(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const idx = new Map(); // ключ → { f, metadata, expiration }
  for (const n of fs.readdirSync(dir)) {
    if (!n.endsWith('.json')) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      idx.set(m.key, { f: n.slice(0, -5), metadata: m.metadata ?? null, expiration: m.expiration ?? null });
    } catch { /* повреждённый файл пропускаем */ }
  }
  const file = (key) => crypto.createHash('sha256').update(key).digest('hex');
  const alive = (e) => !!e && (!e.expiration || e.expiration * 1000 > Date.now());
  const write = (p, data) => { const t = `${p}.tmp${process.pid}`; fs.writeFileSync(t, data); fs.renameSync(t, p); };
  const drop = (key) => {
    const e = idx.get(key);
    if (!e) return;
    idx.delete(key);
    for (const ext of ['.json', '.bin']) fs.rmSync(path.join(dir, e.f + ext), { force: true });
  };
  const read = (key, type) => {
    const e = idx.get(key);
    if (!alive(e)) { if (e) drop(key); return null; }
    let buf;
    try { buf = fs.readFileSync(path.join(dir, e.f + '.bin')); } catch { return null; }
    if (type === 'arrayBuffer') return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    if (type === 'json') return JSON.parse(buf.toString('utf8'));
    return buf.toString('utf8');
  };
  const typeOf = (o) => (typeof o === 'string' ? o : o?.type || 'text');
  const toBuf = (v) => {
    if (typeof v === 'string') return Buffer.from(v);
    if (v instanceof ArrayBuffer) return Buffer.from(v);
    if (ArrayBuffer.isView(v)) return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    return Buffer.from(String(v ?? ''));
  };
  // просроченные ключи убираем раз в час
  setInterval(() => { for (const [k, e] of idx) if (!alive(e)) drop(k); }, 3600e3).unref();

  return {
    async get(key, opts) { return read(key, typeOf(opts)); },
    async getWithMetadata(key, opts) {
      const value = read(key, typeOf(opts));
      return { value, metadata: value === null ? null : idx.get(key)?.metadata ?? null };
    },
    async put(key, value, opts = {}) {
      if (value instanceof ReadableStream) value = await new Response(value).arrayBuffer();
      const expiration = opts.expiration ? Math.floor(Number(opts.expiration))
        : opts.expirationTtl ? Math.floor(Date.now() / 1000) + Math.floor(Number(opts.expirationTtl)) : null;
      const f = file(key), metadata = opts.metadata ?? null;
      write(path.join(dir, f + '.bin'), toBuf(value));
      write(path.join(dir, f + '.json'), JSON.stringify({ key, metadata, expiration }));
      idx.set(key, { f, metadata, expiration });
    },
    async delete(key) { drop(key); },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const keys = [...idx.keys()].filter((k) => k.startsWith(prefix) && alive(idx.get(k))).sort();
      let start = 0;
      if (cursor) {
        const after = Buffer.from(cursor, 'base64url').toString('utf8');
        start = keys.findIndex((k) => k > after);
        if (start < 0) start = keys.length;
      }
      const page = keys.slice(start, start + Math.min(Number(limit) || 1000, 1000));
      const done = start + page.length >= keys.length;
      return {
        keys: page.map((name) => {
          const e = idx.get(name);
          return { name, ...(e.expiration ? { expiration: e.expiration } : {}), ...(e.metadata !== null ? { metadata: e.metadata } : {}) };
        }),
        list_complete: done,
        ...(done ? {} : { cursor: Buffer.from(page[page.length - 1]).toString('base64url') }),
      };
    },
  };
}
