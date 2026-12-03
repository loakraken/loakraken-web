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
# - Before the retry, whatever the cut-off try left running is stopped and the dpkg lock is free (see release_apt).
# - What apt downloaded this time goes back to ~/apt-archives for the cache step to save.
#
# Worst case inside the step's 7-minute cap (420 s): 2 x (150 + 10) s tries + 15 s lock wait + 2 s after a kill
# + 25 s dpkg --configure + 30 s reinstall + 5 s pause = 397 s.
set -uo pipefail
mode=$1
browser=$2
TRY_SECONDS=${TRY_SECONDS:-150}
LOCK_WAIT=${LOCK_WAIT:-15}
CACHE=$HOME/apt-archives
ARCHIVES=/var/cache/apt/archives

case "$mode" in
  with-browser) install=(npx playwright install --with-deps "$browser") ;;
  deps-only) install=(npx playwright install-deps "$browser") ;;
  *) echo "usage: browser-deps.sh <with-browser|deps-only> <chromium|webkit>" >&2; exit 2 ;;
esac

# The apt and dpkg processes still running, as "pid name" (read from /proc, so nothing extra has to be installed).
apt_left() {
  local dir name
  for dir in /proc/[0-9]*; do
    name=$(cat "$dir/comm" 2>/dev/null) || continue
    case "$name" in apt-get | apt | dpkg | dpkg-deb) echo "${dir#/proc/} $name" ;; esac
  done
}

# A try cut off by timeout can leave apt-get running: sudo starts it outside the try's process group, so the
# timeout's signal never reaches it, and it keeps the dpkg lock. #2315 run 47213290245, shard 4: try 2 then failed
# at once on "dpkg frontend lock was locked by /usr/bin/apt-get process with pid 2466" and the job ended with no
# real retry. So: ask what is left to stop, wait for it (bounded), kill it if it won't, then repair what it left so
# the retry starts from a free lock and a sound dpkg state: dpkg --configure -a finishes unpacked packages, and a
# package a killed dpkg left half-unpacked (reinstreq) is reinstalled by name, which --configure -a can't do (and
# plain 'apt-get -f install' exits 0 leaving it broken; checked on apt 2.7 / ubuntu 24.04).
release_apt() {
  local left waited=0
  left=$(apt_left)
  [ -z "$left" ] && return 0
  echo "apt left running after the try: $(echo "$left" | tr '\n' ' ')"
  # shellcheck disable=SC2046
  sudo kill -TERM $(echo "$left" | awk '$2 == "apt-get" || $2 == "apt" { print $1 }') 2>/dev/null || true
  while [ -n "$(apt_left)" ] && [ "$waited" -lt "$LOCK_WAIT" ]; do
    sleep 1
    waited=$((waited + 1))
  done
  left=$(apt_left)
  if [ -n "$left" ]; then
    echo "::warning::apt still running after ${LOCK_WAIT} s, killing it: $(echo "$left" | tr '\n' ' ')"
    # shellcheck disable=SC2046
    sudo kill -KILL $(echo "$left" | awk '{ print $1 }') 2>/dev/null || true
    sleep 2
  fi
  echo "apt stopped after ${waited} s"
  sudo timeout 25 dpkg --configure -a || true
  local broken
  broken=$(dpkg-query -W -f='${db:Status-Abbrev} ${binary:Package}\n' 2>/dev/null | awk '$1 ~ /[HR]/ { print $2 }' | tr '\n' ' ')
  if [ -n "${broken// /}" ]; then
    echo "reinstalling what the cut-off try left half-unpacked: $broken"
    # shellcheck disable=SC2086
    sudo timeout 30 apt-get install -f -y --reinstall $broken || true
  fi
}

# Keep what apt downloads (some images clean the archive folder after each install), and let apt wait briefly for
# the dpkg lock instead of failing at once if something still holds it.
echo 'Binary::apt::APT::Keep-Downloaded-Packages "true";' | sudo tee /etc/apt/apt.conf.d/90keep-downloaded >/dev/null
echo 'DPkg::Lock::Timeout "20";' | sudo tee /etc/apt/apt.conf.d/90lock-timeout >/dev/null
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
    release_apt
    # A mirror mid-sync answers 'Unable to locate package'; give it a moment. The retry's own apt-get update
    # (run by 'playwright install-deps') fetches a fresh index.
    sleep 5
  fi
done

mkdir -p "$CACHE"
saved=$(find "$ARCHIVES" -maxdepth 1 -name '*.deb' | wc -l)
if [ "$saved" -gt 0 ]; then
  cp "$ARCHIVES"/*.deb "$CACHE"/ 2>/dev/null || true
fi
echo "apt archives kept for the cache: $saved"
exit $ok
