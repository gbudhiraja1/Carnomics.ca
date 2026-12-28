#!/usr/bin/env bash
# Publishes this site to https://carnomics.ca. Run it in Google Cloud Shell: bash publish.sh
set -euo pipefail
cd "$(dirname "$0")"
# Cloud Shell may have an older Node than Astro needs, so use a matching one for the build.
npx -y -p node@22 -c 'node --version && npm ci && npm test && npm run build'
command -v firebase >/dev/null || npm install -g firebase-tools
firebase deploy --only hosting --project carnomics-canada
echo "Done. Open https://carnomics.ca"
