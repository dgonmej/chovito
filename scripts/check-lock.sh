#!/usr/bin/env bash
# Checks that package-lock.json can install on Linux (as in GitHub Actions and on the server).
# npm on macOS sometimes leaves Linux optional dependencies out of the lock when adding or updating
# packages, and then «npm ci» fails on Linux. If that happens: rm -rf node_modules package-lock.json && npm install
#   npm run check-lock         (needs Docker; only the .githooks/pre-push hook runs it)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if ! docker info >/dev/null 2>&1; then
  echo "check-lock: Docker no está en marcha; no se ha podido comprobar el package-lock.json en Linux." >&2
  exit 0
fi
# Only the package.json files and the lock as they are in the last commit
archivos=$(git ls-files | grep -E '(^|/)package(-lock)?\.json$')
if git archive HEAD -- $archivos | docker run --rm -i node:24-alpine sh -c 'mkdir /w && cd /w && tar -x && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error >/dev/null'; then
  echo "check-lock: el package-lock.json instala bien en Linux."
else
  echo "check-lock: el package-lock.json NO instala en Linux. Regenéralo: rm -rf node_modules package-lock.json && npm install" >&2
  exit 1
fi
