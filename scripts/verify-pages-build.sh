#!/usr/bin/env bash
# Verifies that the Pages rebuild only changes the three entry-point CSP lines.
set -euo pipefail

tested_dist="${1:?Pass the tested dist folder}"
built_dist="${2:?Pass the built dist folder}"
pages_url="${3:?Pass the Pages URL}"

diff -r --exclude=index.html --exclude=openrouter-callback.html --exclude=opendata-callback.html "$tested_dist" "$built_dist"
for entry in index.html openrouter-callback.html opendata-callback.html; do
  diff <(sed '/Content-Security-Policy/d' "$tested_dist/$entry") \
       <(sed '/Content-Security-Policy/d' "$built_dist/$entry")
  grep -F "script-src $pages_url/; worker-src $pages_url/ blob:; object-src" "$built_dist/$entry"
done
