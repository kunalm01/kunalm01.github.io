#!/bin/sh
# Rebuild the resume PDF and the social preview image from the HTML sources in tools/.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
profile=$(mktemp -d)
trap 'rm -rf "$profile"' EXIT

"$chrome" --headless --disable-gpu --user-data-dir="$profile" --no-pdf-header-footer \
  --print-to-pdf="$root/site/assets/Kunal-Madan-Resume.pdf" "file://$(printf '%s' "$root" | sed 's/ /%20/g')/tools/resume.html"

"$chrome" --headless --disable-gpu --user-data-dir="$profile" --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --screenshot="$root/site/assets/og.png" "file://$(printf '%s' "$root" | sed 's/ /%20/g')/tools/og.html"
