# Tilewind

A four-player Hong Kong Mahjong game for the browser. [Play Tilewind](https://mithul-sathish.github.io/tilewind/) or open the [Coolmath build](https://mithul-sathish.github.io/tilewind/coolmath.html).

Choose **Tile Challenge** on the title screen for 3 stages of 5 puzzles each. Match tiles with Bao, build sets with Kai, or finish a 14-tile hand with Mei. You can start anywhere and retry as often as you like. Each stage saves your best first-try score on this device.

Choose **Play a mix** to get 5 puzzles from all 3 players. Each mix ends with a full hand. The results show how many tries each tile took, and your best mix score is saved separately.

Solve all 5 puzzles in a stage to earn its stamp and a tile back. Choose Bamboo, Sunset or Orchid on the results screen or later in **Collection → Tables**. Practice leaves your match and XP alone. If you reload during a regular deal, **Continue** restores the same tiles. When you open a downloaded copy, Tilewind also keeps a one-use backup in the same tab in case a reload loses a save.

On your turn, open **Try a throw** to compare tiles before throwing one away. Tap any tile to see how close you would be to winning and which draws would help. If a draw would win, tap it to see the sets and pair it would make, or all 7 pairs. A gold border marks the winning tile. With the keyboard, press the down arrow to reach the winning draws, then press Enter to show an example.

With **Coach tips** set to **Lots**, you can also tap a winning tile above your rack to open its example directly. Press and hold the tile to see its name without opening the example.

Hidden copies include tiles in other players’ hands. The planner only uses what you can see. Choose **Back to my hand** to return with your tiles and your selection unchanged. The planner is available in solo matches when the only decision is which tile to throw.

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
| build-normal, build-coolmath, build-coolmath-test | the game, the Coolmath release and its test build all compile |
| autotest-normal, autotest-coolmath | 3 whole matches played by the computer, with no errors |
| lesson-1366x768, lesson-800x600-coolmath | the 10-step lesson and the guided hand, played by taps, on a laptop and in Coolmath's 800x600 frame |
| file-recovery | missing saves on local file reloads, newer progress, completed games and disabled storage |
| deal-timing | checks all 3 paces, delayed frames, the separate multiplayer clock, automatic quality during a capped deal and how the renderer handles a busy GPU |
| turn-updates | checks the rack updates for solo and guided draws and keeps Pung and Chow animations in order |
| throw-planner | checks 797 throws across 109 hands with 0 to 4 open sets against the rules engine and verifies 70 winning draws |
| challenge-puzzles | checks every possible completion of 10,000 generated Kai and Mei puzzles and verifies 1,000 mixed rounds of 5 puzzles |
| startup-collection | immediately opens Collection, decodes all 42 pictures, checks saved tile backs and exits a preview |
| tile-challenge | all 3 stages, mixes, inspecting tiles, retries, rewards and saved scores across 800×600 and 390×844, with no match events, ads or XP changes |
| finish-deal | reloading restores the opening deal, then finishing the deal keeps all 14 tiles in order and consumes the tap without throwing a tile |
| throw-preview | checks winning tiles above the rack, long coach messages on phones, keyboard focus, hidden counts and highlights at 3 sizes, the saved hand and the results card |
| daily-rematch | the same starting tiles on each try, alternate first throws and saved best scores at 800×600 and 390×844 |
| newplayer-hand | a new player's first real hand, played by taps |
| audio-controls | verifies recorded playback and looping, independent sound and music toggles, saved volume and pausing for an ad |
| coolmath-check | checks the production file for test hooks, addresses and networking, then opens Records, starts a match and selects a tile with the keyboard |
| chromebook-sample | measures startup, deal frame times and the time from tapping Deal to the first discard prompt and a settled rack on a simulated Chromebook (ChromeOS, Intel UHD 600, CPU 4× slower) |

During a deal on slow devices, the game can skip intermediate poses while the graphics chip is busy. The sample reports browser callback gaps separately from intervals between 3D draws. It uses software rendering, so timing on a physical Chromebook can differ.

Logs and screenshots go to `/tmp/tw-check` (set `CHECK_OUT` to change it). The exit code is the number of failed steps.
It needs Python 3, Node with Playwright, and Playwright's Chromium (`NODE_PATH` and `PLAYWRIGHT_BROWSERS_PATH` if they are not in the usual place).

For a separate Low graphics check, run `node source/tests/perf/rack.js index.html`. It compares rendered table pixels before and during rack focus at 1366×768 and 800×600. It checks that all 12 focus changes reuse the settled table. Add a previous normal build as a second argument to time the same sequence on both versions. The test waits for the GPU after each selection.

## The Coolmath Games version

Coolmath Games does not allow typed names, links to other sites or outside servers, and it asks for its own hooks.
The Coolmath version is the same game with these changes:

- **No playing with friends and no online play.** The build omits the multiplayer modules and PeerJS, even if the normal build has an online server configured.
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
