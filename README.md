# Tilewind

A four-player Hong Kong Mahjong game for the browser. Play it at https://mithul-sathish.github.io/tilewind/

Choose **Tile Challenge** on the title screen for 3 stages of 5 puzzles each. Match tiles with Bao, build sets with Kai, or finish a 14-tile hand with Mei. You can start anywhere and retry as often as you like. Each stage saves your best first-try score on this device.

Solve all 5 puzzles in a stage to earn its stamp and a tile back. Choose Bamboo, Sunset or Orchid on the results screen or later in **Collection → Tables**. Practice leaves your match and XP alone. If you reload during a regular deal, **Continue** restores the same tiles.

`index.html` is the whole game in one file. `coolmath.html` is the same game built for Coolmath Games (see below).
`source/` holds the parts both are built from.

## Music

Kimiko Ishizaka plays Variation 1 from Bach’s *Goldberg Variations*. Both builds include the [public-domain recording](source/audio/README.md). It starts on a player gesture. The music and sound effects have separate controls. Hiding the tab or starting a Coolmath ad pauses playback.

## Building

Run these inside `source/`. They need Python 3; minifying needs `esbuild` (found on the `PATH` or in `node_modules`).
Without esbuild the build still works, and the game code is left readable.

| Command | Writes | What it is |
|---|---|---|
| `python3 build.py` | `source/index.html` and `source/build/test.html` | the normal game. Copy `build/test.html` to the root `index.html` to publish it. |
| `TW_CMG=1 python3 build.py` | `source/build/coolmath.html` only | the Coolmath Games version. Copy it to the root `coolmath.html`. |

Options:
- `TW_MIN=0` keeps the game code readable (no minifying), for debugging.
- `TW_OUT=path` writes the result somewhere else.
- `TW_CMG_DEBUG=1` (with `TW_CMG=1`) keeps the test hooks in the Coolmath version, so the tests can run against it.
- `TW_ONLINE=ws://host:port` turns on online play in the normal game (see below).

The fonts live in `source/build/fonts*.css`, already cut down to the characters the game shows.
`python3 subset_fonts.py` cuts them again after you change them (it needs `fonttools` and `brotli`).

## Checking a release

`bash source/tests/check.sh` builds both versions and checks them, one browser at a time (timing depends on graphics hardware). It prints PASS or FAIL for each step:

| Step | What it checks |
|---|---|
| build-normal, build-coolmath | both versions build |
| autotest-normal, autotest-coolmath | 3 whole matches played by the computer, with no errors |
| lesson-1366x768, lesson-800x600-coolmath | the 10-step lesson and the guided hand, played by taps, on a laptop and in Coolmath's 800x600 frame |
| challenge-puzzles | checks every possible completion of 10,000 generated Kai and Mei puzzles |
| tile-challenge | all 3 stages, retries, rewards and saved scores across 800×600 and 390×844, with no match events, ads or XP changes |
| finish-deal | reloading restores the opening deal, then finishing the deal keeps all 14 tiles in order and consumes the tap without throwing a tile |
| throw-preview | previewing different throws updates winning tiles and hidden counts without changing the hand, then checks a completed set on the results card |
| daily-rematch | the same starting tiles on each try, alternate first throws and saved best scores at 800×600 and 390×844 |
| newplayer-hand | a new player's first real hand, played by taps |
| audio-controls | verifies recorded playback and looping, independent sound and music toggles, saved volume and pausing for an ad |
| coolmath-check | the Coolmath version has no test hooks, no addresses or links, no Friends or Online, and sends Coolmath's start events |
| chromebook-sample | time to the title, long browser tasks after loading, and frame times on a school-Chromebook profile (ChromeOS, Intel UHD 600, CPU 4x slower). The numbers are for reading: a machine with no graphics chip draws far slower than a real Chromebook |

Logs and screenshots go to `/tmp/tw-check` (set `CHECK_OUT` to change it). The exit code is the number of failed steps.
It needs Python 3, Node with Playwright, and Playwright's Chromium (`NODE_PATH` and `PLAYWRIGHT_BROWSERS_PATH` if they are not in the usual place).

For a separate Low graphics check, run `node source/tests/perf/rack.js index.html`. It compares rendered table pixels before and during rack focus at 1366×768 and 800×600. It checks that all 12 focus changes reuse the settled table. Add a previous normal build as a second argument to time the same sequence on both versions. The test waits for the GPU after each selection.

## The Coolmath Games version

Coolmath Games does not allow typed names, links to other sites or outside servers, and it asks for its own hooks.
The Coolmath version is the same game with these changes:

- **No playing with friends and no online play.** The Friends and Online buttons are gone, and so is the PeerJS
  library. Links that invite someone to a table, and rejoining an online table, are removed.
- **No sharing.** The Share card button on the daily hand is hidden.
- **No addresses.** There is no URL anywhere a player can see, and the game ignores every address option
  (`?room=`, `?online=` and the test switches).
- **No test hooks.** `TW_api`, `TW_state`, `TW_test`, `TW_net`, `TW_autotest`, `TW_V` and the others are not on the page.
- **Credits** (Settings, then Credits) name the people and libraries with their licences, with no links. PeerJS is not listed.
- **Coolmath's hooks** (`source/src/cmg.js`, only in this version). Each one does nothing if Coolmath's functions are missing.
  - `cmgGameEvent('start')` when the game has loaded.
  - `cmgGameEvent('start', n)` when a real match starts or resumes. The lesson and guided hand do not count as matches.
  - `cmgGameEvent('replay', n)` when the same match is played again from its result card. `n` counts the matches played since the page opened.
  - `cmgAdBreak()` between hands of a real match and when leaving a real match for the title screen. The lesson and guided hand never request an ad. The game waits for the ad
    to finish. If no ad starts within 2.5 seconds it carries on, and it never waits more than 2 minutes.
  - During an ad (`adBreakStart` to `adBreakComplete` on the document) all sound is paused.

The hooks follow two unofficial integrations of Coolmath's SDK. Check them against the SDK Coolmath sends after licensing.

## Play online (v9)

`source/server/` is the online service: a waiting room that seats four people (computer players fill empty seats after 20 seconds) and tables where the server holds the tiles, so no browser can see another player's hand. It is not running anywhere yet. Run it locally with `node source/server/node-server.js 8799` and build the game with `TW_ONLINE=ws://localhost:8799 python3 build.py`; without `TW_ONLINE` the Online button stays hidden. See `source/server/README.md`.
