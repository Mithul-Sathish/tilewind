# Writing for Tilewind

Most players are 10 to 16 years old and have never played Mahjong. Many play on a school Chromebook or a phone.
Every line of text should help them understand what is going on, what to do next, and why.

## Voice

- Friendly, clear and encouraging. Talk to the player as "you".
- Plain words. Don't be cute or cryptic. If a line only makes sense to someone who already knows Mahjong, rewrite it.
- Praise specific things: "Yes! That's the 5 of Dots." Don't just say "Correct."
- When something is wrong, say what it was and what to look for: "That one has 3 circles. Find the one with 5."
  Never scold.

## Sentence rules

1. Write full sentences, with a verb. "Tap the bird." Not "Bird."
2. One idea per sentence. Aim for 18 words or fewer.
3. Put the action first: "Tap the wall to draw a tile," not "To draw a tile, tap the wall."
4. Every instruction says exactly what to do and which thing to touch: "Tap the tile with 5 circles."
5. Use numbers as digits in game text (3 tiles, 10 points). Spell out "one" only in normal prose where it reads better.
6. A popup or lesson card holds at most about 2 short sentences plus one task.
7. Name tiles in full: "the 6 of Dots", "a Red Dragon", "an East Wind". Use `tName()` and `aName()`.
8. Scores are points you win or lose. Never say pay, paid, owe, bet or money: this is a game for kids.
9. No made-up shorthand ("grab thrown tiles", "own draw" without context, "one away", "faan").
10. Buttons say what they do: "Play a real game", "Skip lesson", "Play again". Avoid bare "OK" or "Again".
11. Check the text fits: 1366x768 and a 390x844 phone.

## Glossary: one term per idea

Use these words, and only these, for each idea. Explain a Mahjong word in plain words the first time a player
meets it (the lesson does this for the core words).

| Idea | Say | Plain explanation (first time) | Don't say |
|---|---|---|---|
| The goal | win, winning hand | 4 sets and 1 pair: 14 tiles | Mahjong (as a verb), complete, out |
| Tiles you hold | your hand, your tiles | the 13 tiles at the bottom of the screen | rack (except the wooden stand), door |
| Number tiles | the three suits: Dots, Bamboo, Characters | tiles numbered 1 to 9 | simples, coins, circles (as the suit name), cracks |
| Characters | Characters | a Chinese number on top; the red sign below is the same on every tile | wan, myriads |
| Winds and Dragons | Winds and Dragons | tiles with no numbers; each only matches itself | honors, honor tiles |
| Flowers and Seasons | bonus tiles (Flower, Season) | set aside; you draw another tile | flowers (for both) |
| Group of 3 or 4 | set | a Chow, a Pung or a Kong | meld, group |
| Chow | Chow | 3 numbers in a row, all one suit (a run) | sequence, straight, run (as the name) |
| Pung | Pung | 3 of the same tile | triplet, pong, three-of-a-kind (as the name) |
| Kong | Kong | 4 of the same tile; counts as one set, then you draw an extra tile | quad |
| Pair | pair | 2 of the same tile; a winning hand has exactly one | eyes |
| The face-down stack | the wall | the face-down tiles you draw from | deck, pile |
| Taking a tile from the wall | draw | | take, pick |
| Getting rid of a tile | throw away (later: throw) | | discard, dump |
| Using someone's thrown tile | take (a thrown tile) | buttons appear; Pass skips it | grab, call, claim, steal |
| Skip a thrown tile | Pass | | let it go |
| One tile from winning | 1 tile from winning | | ready, tenpai, one away, waiting |
| Score units | points | every win is 10 points | faan, fan, han |
| Scoring extras | bonus, doubles (×2, ×4 …) | each bonus doubles your points | faan, fan, special hands |
| Self-drawn win | own draw | you drew the winning tile yourself | self-drawn, tsumo |
| Concealed hand | Hidden hand | you took no thrown tiles | concealed, closed, menzen |
| Seat wind | your seat wind | the Wind on your name plate | prevailing, dealer wind |
| Round wind | the round wind | shown in the middle of the table | prevalent wind |
| Players | Bao, Kai and Mei (full names first time: Bao the Panda, Kai the Tiger, Mei the Crane). Add the direction when it matters: "Mei, on your left" | `charOf(seat)` in meta.js | Left, Right, Across as names; seats by wind |
| Score change | win points, lose points | | pay, owe, bet, money |
| Rank progress | XP | experience for your rank, not your score | points (for rank) |
| Help level | coach tips; button help | | call prompts, guided/standard/expert |

Scoring display: the rules engine counts faan. Players never see that word. The slip shows "Winning hand: 10 points",
every other scoring line as a doubling (`dblText(fan)` gives ×2, ×8 …), and the total as "Hand value: N points".
Collection cards use `worthText()`.

## Where the text lives

- `src/lesson.js`: the 10-step lesson (`runLesson`) and the first-launch question.
- `src/flow.js`: coach line (`coachForTurn`, `tipWhy`), button notes (`BTN_NOTE`, `firstButtons`), claim help
  (`callParts`, `callCost`), the guided first hand (`tutIntro`, `tutTurn`), the end-of-hand slip (`resultSlip`,
  `ITEM_TEXT`, `setLabel`).
- `src/more.js`: notes at the start of hands 2 to 4 (`introIdea`), player kinds, weekly challenge, records.
- `src/rules.js`: the How to play book.
- `src/app.js`: menus, settings, tile explanations on tap and hold, home screen.
- `src/meta.js`: tile explanations (`explainTile`), quests, Collection (`COLLECTION`), `aName`, `dblText`, `worthText`.
- `src/goals.js`, `src/netui.js`, `src/online.js`, `src/net.js`: goals, friends and online.
- `v2.html`: only the tile names (`tName`). The scorer's internal names (for example `Self-drawn`) are keys, not
  player text; `ITEM_TEXT` turns them into words.
