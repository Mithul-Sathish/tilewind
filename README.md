# Tilewind

A four-player Hong Kong Mahjong game for the browser. Play it at https://mithul-sathish.github.io/tilewind/

`index.html` is the whole game in one file. `coolmath.html` is the same game built for Coolmath Games (see below).
`source/` holds the parts both are built from.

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
  - `cmgGameEvent('start', n)` when a match or a lesson begins, and `cmgGameEvent('replay', n)` when the same match is
    played again from its result card. `n` counts the matches played since the page opened.
  - `cmgAdBreak()` before each new hand of a match and when going back to the title screen. The game waits for the ad
    to finish. If no ad starts within 2.5 seconds it carries on, and it never waits more than 2 minutes.
  - During an ad (`adBreakStart` to `adBreakComplete` on the document) all sound is paused.

The hooks follow two unofficial integrations of Coolmath's SDK. Check them against the SDK Coolmath sends after licensing.

## Play online (v9)

`source/server/` is the online service: a waiting room that seats four people (computer players fill empty seats after 20 seconds) and tables where the server holds the tiles, so no browser can see another player's hand. It is not running anywhere yet. Run it locally with `node source/server/node-server.js 8799` and build the game with `TW_ONLINE=ws://localhost:8799 python3 build.py`; without `TW_ONLINE` the Online button stays hidden. See `source/server/README.md`.
