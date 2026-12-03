#!/usr/bin/env bash
# Installs a Playwright browser's system packages (and the browser when asked) for the e2e jobs, fast and bounded.
#
#   bash .github/scripts/browser-deps.sh <with-browser|deps-only> <chromium|webkit>   (run from e2e/)
#
# Why: a slow Azure apt mirror once kept 'playwright install-deps' busy 12 minutes on two shards (#2308, run
# 47180822244: 738 s and 675 s for ~35 MB; normally 11-34 s), and the 25-minute job cap cut the tests off.
#
# How (PM 총괄 12-04):
# - The .deb archives apt downloaded last time come back from the job cache (~/apt-archives, keyed on the runner
#   image and the Playwright version) into apt's own archive folder. apt-get still runs with a fresh, signed index
#   ('playwright install-deps' runs apt-get update, then apt-get install): it uses a cached archive only when its
#   checksum matches that index, and downloads anything missing or different. Nothing is ever installed with
#   dpkg -i from the cache.
# - Each try is time-boxed (TRY_SECONDS) with one retry, so a stalled mirror fails fast instead of eating the job.
# - What apt downloaded this time goes back to ~/apt-archives for the cache step to save.
set -uo pipefail
mode=$1
browser=$2
TRY_SECONDS=${TRY_SECONDS:-150}
CACHE=$HOME/apt-archives
ARCHIVES=/var/cache/apt/archives

case "$mode" in
  with-browser) install=(npx playwright install --with-deps "$browser") ;;
  deps-only) install=(npx playwright install-deps "$browser") ;;
  *) echo "usage: browser-deps.sh <with-browser|deps-only> <chromium|webkit>" >&2; exit 2 ;;
esac

# Keep what apt downloads (some images clean the archive folder after each install).
echo 'Binary::apt::APT::Keep-Downloaded-Packages "true";' | sudo tee /etc/apt/apt.conf.d/90keep-downloaded >/dev/null
cached=$(find "$CACHE" -maxdepth 1 -name '*.deb' 2>/dev/null | wc -l)
if [ "$cached" -gt 0 ]; then
  sudo cp "$CACHE"/*.deb "$ARCHIVES"/
  echo "apt archives from the cache: $cached"
fi

ok=1
for attempt in 1 2; do
  start=$SECONDS
  if timeout --kill-after=10 "$TRY_SECONDS" "${install[@]}"; then
    ok=0
    echo "browser dependencies installed in $((SECONDS - start)) s (try $attempt)"
    break
  fi
  echo "::warning::browser dependencies install failed or took over ${TRY_SECONDS} s (try $attempt of 2)"
  if [ "$attempt" -lt 2 ]; then
    # A try cut off mid-install leaves dpkg half done; finish it, refresh the index, and try once more.
    sudo dpkg --configure -a || true
    sleep 15
    sudo apt-get update || true
  fi
done

mkdir -p "$CACHE"
saved=$(find "$ARCHIVES" -maxdepth 1 -name '*.deb' | wc -l)
if [ "$saved" -gt 0 ]; then
  cp "$ARCHIVES"/*.deb "$CACHE"/ 2>/dev/null || true
fi
echo "apt archives kept for the cache: $saved"
exit $ok
