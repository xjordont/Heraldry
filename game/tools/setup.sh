#!/usr/bin/env bash
# Prepare a new or restarted container for the game build. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/../.."
echo "== art from Git LFS"
git lfs pull --include="assets/art/ink/*,assets/art/cover/*"
head -c 4 assets/art/ink/ART-MON-DIRE-WOLF.png 2>/dev/null | grep -q PNG || echo "WARNING: art files are still LFS pointers"
cd game
echo "== npm"
npm ci --no-audit --no-fund
echo "== browsers"
if [ -d /opt/pw-browsers/chromium-1243 ] || ls /opt/pw-browsers/chromium* >/dev/null 2>&1; then
  npx playwright install firefox webkit || true
else
  npx playwright install chromium firefox webkit || true
fi
npx playwright install-deps firefox webkit || true
echo "== generated index"
node tools/genindex.ts
echo "setup complete"
