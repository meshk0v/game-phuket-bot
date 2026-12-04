# Свой сервер: бот и мини-приложение

С 05.12.2026 бот @Game_PlaceBot и сайт работают на сервере **147.45.249.22** (Ubuntu 22.04):
https://147-45-249-22.sslip.io

| Что | Где на сервере |
|---|---|
| Сайт (папка `site/`) | `/opt/gamephuket/site`, отдаёт Caddy |
| Бот и API (`worker/index.js`, собранный в `worker.mjs`, + `run.mjs`, `kv.mjs`) | `/opt/gamephuket/app`, служба `gamephuket` (Node 22 в `/opt/node`) |
| Данные (бывший Cloudflare KV: настройки, реквизиты, QR, лента, журнал, напоминания) | `/var/lib/gamephuket/kv` |
| Ключи и настройки | `/etc/gamephuket.env` (только root) |
| HTTPS | Caddy, `/etc/caddy/Caddyfile`, сертификат Let's Encrypt продлевается сам |
| Копии данных | каждый день в 03:30 UTC → `/var/backups/gamephuket`, хранятся 14 |

**Сообщения из Telegram бот забирает сам (getUpdates, `TG_POLLING=1` в `/etc/gamephuket.env`)**: входящие соединения
от Telegram до этого сервера не доходят («Connection timed out»), поэтому вебхук выключен. Исходящие запросы к Telegram работают напрямую.

Выкладка изменений: `bash deploy/deploy.sh` (всё) или `bash deploy/deploy.sh site` (только сайт).
Журнал бота: `journalctl -u gamephuket -f`. Перезапуск: `systemctl restart gamephuket`.

Cloudflare Worker `game-phuket-api` больше не основной: вебхук и кнопка бота указывают на этот сервер,
а GitHub Pages (папка `docs/`) только перенаправляет на этот сервер — для старых кнопок бота. Не выкладывайте `worker/` в Cloudflare командой `wrangler deploy`.
