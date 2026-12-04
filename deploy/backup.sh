#!/usr/bin/env bash
# Ежедневная копия данных бота (хранилище /var/lib/gamephuket/kv), хранятся последние 14.
set -euo pipefail
DIR=/var/backups/gamephuket
mkdir -p "$DIR"
tar -czf "$DIR/kv-$(date +%Y%m%d-%H%M).tar.gz" -C /var/lib/gamephuket kv
ls -1t "$DIR"/kv-*.tar.gz | tail -n +15 | xargs -r rm -f
