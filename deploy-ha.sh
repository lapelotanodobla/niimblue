#!/usr/bin/env bash
# Build the Home Assistant panel and copy it to HA (house-only, homelab branch).
# Never touches HA config and never restarts HA.
# Old hashed assets are kept (no --delete) so open tabs and clients that read the
# previous version.json mid-deploy can still load their files; version.json is
# swapped in last, in one rename.
set -euo pipefail

HA_HOST="root@192.168.10.100"
DEST="/config/www/niimblue"

cd "$(dirname "$0")"
npm ci --no-audit --no-fund
npm run build-ha

ssh "$HA_HOST" "mkdir -p '$DEST'"
# HA's SSH app has no rsync: stream a tar instead (extracting never deletes old files).
COPYFILE_DISABLE=1 tar --no-mac-metadata -C dist-ha --exclude ./version.json --exclude ./.vite -cf - . | ssh "$HA_HOST" "tar -C '$DEST' -xf -"
scp -q dist-ha/version.json "$HA_HOST:$DEST/version.json.tmp"
ssh "$HA_HOST" "mv '$DEST/version.json.tmp' '$DEST/version.json' && cat '$DEST/version.json'"
