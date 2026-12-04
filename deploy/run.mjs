// Запуск кода worker/index.js на своём сервере (Node 22): HTTP на 127.0.0.1, хранилище на диске,
// расписание раз в 5 минут — как cron в Cloudflare. Перед ним стоит Caddy (HTTPS и сайт).
import http from 'node:http';
import { Readable } from 'node:stream';
import { openKV } from './kv.mjs';
import worker from './worker.mjs'; // собирается из worker/index.js командой из deploy/deploy.sh

const VARS = ['BOT_TOKEN', 'ADMIN_IDS', 'MANAGER_IDS', 'STAFF_IDS', 'CITY_MANAGERS', 'TG_WEBHOOK_SECRET', 'WEBAPP_URL',
  'GP_API_URL', 'GP_API_KEY', 'CORS_ORIGINS', 'TELEGRAM_API'];
const env = { CONFIG: openKV(process.env.KV_DIR || '/var/lib/gamephuket/kv') };
for (const k of VARS) if (process.env[k]) env[k] = process.env[k];

const ctx = { waitUntil: (p) => Promise.resolve(p).catch((e) => console.error('waitUntil:', e)), passThroughOnException() {} };
const PORT = Number(process.env.PORT || 8787);

http.createServer(async (req, res) => {
  try {
    // только для проверки на своём компьютере: запуск расписания по запросу (на сервере выключено)
    if (process.env.CRON_HTTP === '1' && req.url.startsWith('/__scheduled')) {
      await worker.scheduled({ cron: '*/5 * * * *', scheduledTime: Date.now() }, env, ctx);
      return res.end('ok');
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
    const r = await worker.fetch(new Request(`${proto}://${req.headers.host || 'localhost'}${req.url}`, { method: req.method, headers, body, duplex: 'half' }), env, ctx);
    const out = {};
    r.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(r.status, out);
    if (r.body && req.method !== 'HEAD') Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
    else res.end();
  } catch (e) {
    console.error(req.method, req.url, e);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`game-phuket: http://127.0.0.1:${PORT}`));

// Расписание: каждые 5 минут по часам (:00, :05, …), как "*/5 * * * *"
const tick = () => {
  Promise.resolve(worker.scheduled?.({ cron: '*/5 * * * *', scheduledTime: Date.now() }, env, ctx)).catch((e) => console.error('scheduled:', e));
  setTimeout(tick, 300e3 - (Date.now() % 300e3));
};
setTimeout(tick, 300e3 - (Date.now() % 300e3));
