#!/usr/bin/env bash
# One command to check both builds before a release:   bash source/tests/check.sh
# Builds the normal game and the Coolmath version, then runs, one browser at a time:
#   autotest (3 matches, both builds), the lesson played by taps at 1366x768 and at 800x600 (Coolmath's frame size),
#   a new player's first real hand, the Coolmath check, and a frame-time sample on a school-Chromebook profile.
# Prints PASS or FAIL for each step; logs and screenshots go to /tmp/tw-check (or $CHECK_OUT). Exit code = number of failures.
# Needs Python 3, Node with Playwright, and Chromium for Playwright.
cd "$(dirname "$0")/.." || exit 99   # source/
export NODE_PATH=${NODE_PATH:-/opt/npm-tools/node_modules} PLAYWRIGHT_BROWSERS_PATH=${PLAYWRIGHT_BROWSERS_PATH:-/opt/pw-browsers}
OUT=${CHECK_OUT:-/tmp/tw-check}; rm -rf "$OUT"; mkdir -p "$OUT"
NORMAL=$PWD/build/test.html CMG=$PWD/build/coolmath.html CMGDBG=$OUT/coolmath-debug.html
fails=0
step(){ local name=$1; shift; local t0=$SECONDS; printf '%-40s' "$name"
  if "$@" > "$OUT/$name.log" 2>&1; then echo "PASS  ($((SECONDS - t0)) s)"; else echo "FAIL  ($((SECONDS - t0)) s, see $OUT/$name.log)"; fails=$((fails + 1)); fi; }
autotest(){ timeout 900 node tests/v13/autotest.js "$1" | tee /dev/stderr | grep -q '{"errors":0} pageErrors: 0'; }
lesson(){ timeout 900 node tests/v13/lesson.js "$1" "$OUT/$2" "$3" "$4" | tee /dev/stderr | grep -q 'errors: none'; }
newplayer(){ timeout 900 node tests/newplayer.js "$1" "$OUT/newplayer" 1366 768 | tee /dev/stderr | grep -q 'errors: none'; }

step build-normal               python3 build.py
step build-coolmath             env TW_CMG=1 python3 build.py
step build-coolmath-test        env TW_CMG=1 TW_CMG_DEBUG=1 TW_OUT="$CMGDBG" python3 build.py
step file-recovery              node tests/check/recovery.js
step deal-timing                node tests/check/timing.js
step turn-updates               node tests/check/turn.js
step throw-planner              node tests/check/planner.js
step challenge-puzzles          node tests/check/puzzles.js
step autotest-normal            autotest "$NORMAL"
step autotest-coolmath          autotest "$CMGDBG"
step lesson-1366x768            lesson "$NORMAL" lesson-1366 1366 768
CHECK_CMG=1 step lesson-800x600-coolmath    lesson "$CMGDBG" lesson-800 800 600
step startup-collection         timeout 240 node tests/check/startup.js "$NORMAL" "$OUT/table-preview.png"
step tile-challenge             timeout 300 node tests/check/challenge.js "$CMG" "$OUT"
step finish-deal                timeout 300 node tests/check/deal.js "$NORMAL" "$OUT/dealt-rack.png"
step throw-preview              timeout 300 node tests/check/preview.js "$NORMAL" "$OUT"
step daily-rematch              timeout 600 node tests/check/daily.js "$CMGDBG" "$OUT"
step newplayer-hand             newplayer "$NORMAL"
step audio-controls             timeout 240 node tests/check/audio.js "$CMG"
step coolmath-check             timeout 600 node tests/check/cmgcheck.js "$CMG"
step chromebook-sample          timeout 900 node tests/check/chromebook.js "$NORMAL"
echo; sed -n '1,3p' "$OUT/chromebook-sample.log"
if [ $fails -eq 0 ]; then echo "ALL PASSED"; else echo "$fails FAILED"; fi
exit $fails
