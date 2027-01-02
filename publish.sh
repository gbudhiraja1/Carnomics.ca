#!/usr/bin/env bash
# Publishes this site to https://carnomics.ca. Run it in Google Cloud Shell: bash publish.sh
# To try changes at a test address first: bash publish.sh preview
set -euo pipefail
cd "$(dirname "$0")"
# Cloud Shell may have an older Node than Astro needs, so use a matching one for the build.
npx -y -p node@22 -c 'node --version && npm ci && npm test && npm run build'
command -v firebase >/dev/null || npm install -g firebase-tools
if [ "${1:-}" = preview ]; then
  # A separate test address that stops working after 7 days. https://carnomics.ca does not change.
  firebase hosting:channel:deploy preview --expires 7d --project carnomics-canada
  echo "Done. Open the Channel URL shown above."
  exit
fi
firebase deploy --only hosting --project carnomics-canada
echo "Done. Open https://carnomics.ca"
