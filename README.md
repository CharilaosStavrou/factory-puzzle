# Factory Puzzle

![A small line is built on a workbench, runs, and meets the order](docs/factory-puzzle.gif)

**Play it: [factory-puzzle.vercel.app](https://factory-puzzle.vercel.app)**. It runs in the browser on a phone or a laptop, free and without an account.

Build a small production line from belts, presses, painters and robot arms. Press Play and see if it meets the order. There are 20 levels in 4 halls, a new puzzle every day, and an editor for your own levels, which you share as a link.

## What it teaches

Every level is about one idea from real factory planning. The game never explains it first. You run into the problem, solve it, and only then learn what the solution is called.

| Hall | You find out | People in factories call it |
|---|---|---|
| Machine hall | One slow machine sets the pace of the whole line. | Bottleneck, parallel machines |
| Assembly hall | Parts have to wait somewhere, and the place matters. | Buffer, line balancing |
| Test hall | A bad part costs less the earlier you find it. | Quality control, sorting |
| Repair hall | Machines stop. A good line is ready for it. | Maintenance, reserve capacity |

Each level has three separate stars: the order is met, the budget is kept, and the line is small. The most obvious line never earns all three from level 3 on.

[`docs/levels.md`](docs/levels.md) lists the idea behind every level.

## How the simulation works

- Time moves in fixed steps of 1/20 of a second. In every step each machine works on its part, and finished parts move on if the next place is free. That is all there is.
- There is no chance in it. The same line always gives the same result, at any playback speed and on any device. Stops and pauses follow a timetable that the player can read before the run.
- The simulation knows nothing about the picture. The 3D scene reads it and draws the moments between two steps. So the game can run the whole minute at once when you press Play, and it knows straight away whether the line will make it.
- After a run it compares how long every machine worked, waited or was blocked, and says in one sentence what held the line back.

## How levels are proven solvable

Nothing is taken on trust. For every level and every daily puzzle a complete line is stored next to it, and `npm test` runs all of them:

- The stored line has to earn all three stars in a single run.
- The most obvious line has to fail to earn them, from level 3 on.
- From level 6 on there are at least two clearly different lines that work.
- A search program then attacks every level. It changes a line at random millions of times and looks for something cheaper or smaller. What it finds is either a new record or a shortcut that spoils the idea, and then the level is rebuilt.

The daily puzzles are made by programs, not by hand. One invents floors and searches for a line. The other works backwards: it lays a line first and builds the order around it. Both keep only puzzles in which the plain line fails and the special piece is really needed. No set of machines solves more than 8 days of the year.

Levels made in the editor prove themselves. A level can only be shared after its author has solved it, and the author's line travels inside the link. Whoever opens the link lets their own browser run that line first. If it does not meet the order, the level does not open.

## Limits

- "Harder" is a calculated guess: how many machines there are to decide on, and how rarely blind trying succeeds. It was not measured with players.
- The best known lines come from long searches. They are not proven to be the best possible, so beating them can happen.
- The factory is simplified. There is no staff and no energy bill, and nothing ever breaks by surprise.
- Progress lives in the browser. There is no account and no server, so it does not move to another device.
- A shared level contains its author's solution. The game does not show it, but someone who takes the link apart can read it.
- A shared level shows the general preview picture in a chat, not a picture of its own floor. That would need a server.

## Credits

All 3D models, textures, icons, sounds, levels and code were made for this game. There are no outside assets apart from the typeface, [Sofia Sans](https://github.com/lettersoup/Sofia-Sans) by Lettersoup, under the SIL Open Font License 1.1.

It is built with React, three.js, React Three Fiber, React Postprocessing, postprocessing, N8AO and Zustand. The full list with licences is on the credits page in the game.

## Licence

Factory Puzzle is released under the [MIT licence](LICENSE), © 2026 Charilaos Stavrou.

Third-party assets and libraries are not covered by it. They keep their own licences: the font files in `src/fonts` stay under the [SIL Open Font License 1.1](src/fonts/LICENSE.txt), and every library stays under the licence it comes with.

---

# For developers

```bash
npm install
npm run dev
```

`npm run build` writes a static site to `dist`. Vercel detects the project as Vite. `vercel.json` only lets browsers keep files whose names contain a checksum.

`npm test` checks the simulation, the levels, the daily puzzles, the saves and the links.

`npm run e2e` plays the production build in a real browser, with touch at phone size and with a mouse at laptop size. It also builds every level by hand from its stored line.

## Where things are

- `src/sim`: the rules. Fixed steps, no drawing, no clock.
- `src/levels`: the levels, and the stored lines that prove them.
- `src/store`: what the player builds, undo, stars, the editor, and the runner that turns real time into steps.
- `src/share`: a player's own level, its limits, and the link format.
- `src/daily`: the daily puzzle. Which one belongs to which date, and the list for the year.
- `src/scene`: the 3D picture. It reads the simulation and never changes it.
- `src/audio`: all sounds, made from oscillators and noise.
- `src/home`: the start screen's pictures, and its connection to the game. The screen itself is plain HTML in `index.html`, so it is there before the game has loaded.
- `src/ui`: the panels.
- `tools`: a fast copy of the simulation, the search for shortcuts, and the makers of the daily puzzles. The game never loads them.

## First load

Measured on the production build with a simulated slow phone connection (1.6 Mbit/s, 150 ms delay, nothing cached), as the median of five visits:

| | Before | Now |
|---|---|---|
| Something to look at | 0.5 s, a loading sign | 0.3 s, the start screen |
| Play can be tapped | – | 0.3 s |
| Level 1 can be played | 7.2 s | 4.2 s |
| Data until then | 721 KB | 374 KB |

Chromium drew the 3D scene without a graphics card here, so a real phone will show other times. The amount of data is the same everywhere.

What made the difference: the start screen is part of the page itself, the scene registers only the parts of three.js it uses, the fonts hold only the letters of the game, and the heavy picture effects load after the game can be played, and only where they are used.

## Links to shared levels

A link looks like `#level=1.<text>.<check>`. The number is the version of the format, the text is the level, and the check tells a link that was cut off from one that was changed.

A link can come from anybody, so nothing in it is trusted. It may have 1500 characters at most, every field has a strict pattern and a range, names are plain text of up to 30 characters, and the author's line has to solve the level before it opens. `src/share/link.test.ts` attacks the reader with thousands of damaged and forged links.

To change the format, write a new reader with the next number. Never touch an old one: there are links in people's chats.

## Adding a level

1. Write its idea in one sentence in `docs/levels.md`. If another level already teaches it, stop.
2. Draw the floor in `src/levels/levels.ts`, with its hints and its best price and floor.
3. Draw the first thing most players would build, and every line that solves it, in `src/levels/solutions.ts`.

The tests run all of them and fail if a star cannot be earned, if the first try already earns all three, or if two lines are nearly the same.

`npm run exploits -- 20 7` then searches every level for 20 seconds with random seed 7 and prints any line that is cheaper or smaller than the stored best.

If you rebuild a level that players may have solved, raise its `rev`. They keep their stars, and their old line and records are checked against the new floor.

A level can list `stops`: which machine, the first stop, how often and how long. If there are several machines of one kind, they are numbered row by row from the top left, and each one stops `shift` later than the one before.

## The daily puzzle

`src/daily/year.json` holds 378 puzzles, one line of text each. That is 54 weeks from Monday 21 December 2026 to Sunday 2 January 2028. The date on the player's own clock picks the line. When the list has run out, it starts again from the first puzzle. It holds whole weeks, so Mondays stay easy and Sundays hard.

To replace puzzles, make a pool of new ones, then renew the list:

```bash
npx rolldown tools/daily.ts --file daily.mjs --platform node
npx rolldown tools/backwards.ts --file backwards.mjs --platform node
npx rolldown tools/calendar.ts --file calendar.mjs --platform node
node daily.mjs 1 3600 pool-1.jsonl
node backwards.mjs 2 3600 pool-2.jsonl
node calendar.mjs renew year.jsonl 1 pool-1.jsonl pool-2.jsonl
node calendar.mjs check year.jsonl checked.jsonl 0 1 3600
node calendar.mjs renew year.jsonl 1 pool-1.jsonl pool-2.jsonl checked.jsonl
node calendar.mjs ship year.jsonl
```

Before you do, raise `PLAYED` in `tools/calendar.ts` to the number of days that people may have played already. Those never change, and a test makes sure of it.

`renew` keeps the days that are good, and fills the others so that no set of machines comes more than 8 times, a lid has to be joined at least twice in three weeks, no kind of puzzle follows itself, and every week gets harder from Monday to Sunday. `check` searches each new puzzle again, three times with fresh seeds, and tightens price and floor if it finds a better line. A better line can turn a puzzle into one that is there too often, so run `renew` and `check` until nothing is left to check.

## Saves

Saves are keyed by level id, never by number, and every entry is checked when it is read. The files in `src/store/saves` were written by older versions of the game. Players have saves like them, so they must always load. Never edit them.
