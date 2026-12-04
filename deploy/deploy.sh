#!/usr/bin/env bash
# Выкладка на сервер: собирает worker/index.js в один файл и копирует сайт и сервер.
#   bash deploy/deploy.sh            — всё (сайт + бот)
#   bash deploy/deploy.sh site       — только сайт (docs/)
# Вход на сервер — обычный ssh (спросит пароль root, если не настроен ключ). SERVER можно переопределить.
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER="${SERVER:-root@147.45.249.22}"
SSH="ssh"

rsync -az --delete -e "$SSH" --chown=root:root docs/ "$SERVER:/opt/gamephuket/site/"
echo "Сайт выложен"
[ "${1:-}" = site ] && exit 0

BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
npx --yes esbuild@0.24.0 worker/index.js --bundle --format=esm --platform=neutral --main-fields=module,main --log-level=warning --outfile="$BUILD/worker.mjs"
cp deploy/run.mjs deploy/kv.mjs "$BUILD/"
rsync -az --delete -e "$SSH" --chown=root:root "$BUILD/" "$SERVER:/opt/gamephuket/app/"
$SSH "$SERVER" 'systemctl restart gamephuket && sleep 2 && systemctl is-active gamephuket'
echo "Бот перезапущен"
