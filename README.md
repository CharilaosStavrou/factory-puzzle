# Factory Puzzle

A 3D browser puzzle game. Build a small production line, press Play and see if it meets the order.

This is phase 3: 20 levels in 4 halls, and a daily puzzle. Progress and unfinished lines are saved in the browser.

## Play it locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

The result in `dist` is a static site. Vercel detects the project as Vite and needs no settings.

## Tests

`npm test` checks the simulation, the levels and the building rules.

`npm run e2e` plays the production build in a real browser, with touch at phone size and with a mouse at laptop size. It also builds every level by hand from its stored layout.

## How it is put together

- `src/sim`: the rules. Fixed steps of 1/20 second, no drawing, no clock. The same line always gives the same result.
- `src/levels`: the levels, and stored solutions that prove every star can be earned.
- `src/store`: what the player builds, undo, stars, and the runner that turns real time into steps.
- `src/daily`: the daily puzzle. Which one belongs to which date, and the list for the year.
- `src/scene`: the 3D picture. It reads the simulation and never changes it.
- `src/audio`: all sounds, made from oscillators and noise.
- `src/ui`: the panels.
- `tools`: a fast copy of the simulation, the search for shortcuts, and the generator of the daily puzzles. The game never loads them.

## Adding a level

1. Write its idea in one sentence in `docs/levels.md`. If another level already teaches it, stop.
2. Draw the floor in `src/levels/levels.ts`, with its hints and its best price and floor.
3. Draw the first thing most players would build, and every layout that solves it, in `src/levels/solutions.ts`.

The tests run all of them and fail if a star cannot be earned, if the first try already earns all three, or if two layouts are nearly the same.

`npm run exploits -- 20 7` then searches every level for 20 seconds with random seed 7. It prints any line that is cheaper or smaller than the stored best. Such a line is either a record worth storing or a shortcut that spoils the idea.

If you rebuild a level that players may have solved, raise its `rev`. They keep their stars, and their old line and records are checked against the new floor.

## Planned stops

A level can list `stops`: which machine, the first stop, how often and how long. All of it is on show before the run. If there are several machines of one kind, they are numbered row by row from the top left, and each one stops `shift` later than the one before. Nothing in the game ever stops at random.

## The daily puzzle

`src/daily/year.json` holds 378 puzzles, one line of text each. That is 54 weeks from Monday 21 December 2026 to Sunday 2 January 2028. The date on the player's own clock picks the line, so no server is needed.

When the list has run out, it starts again from the first puzzle. It holds whole weeks, so Mondays stay easy and Sundays hard. A repeated puzzle says when it was new.

To make a new list:

```bash
npx rolldown tools/daily.ts --file daily.mjs --platform node
npx rolldown tools/calendar.ts --file calendar.mjs --platform node
node daily.mjs 1 3600 pool-1.jsonl
node daily.mjs 2 3600 pool-2.jsonl 3
node calendar.mjs plan plan.jsonl pool-1.jsonl pool-2.jsonl
node calendar.mjs check plan.jsonl checked.jsonl 0 1 5400
node calendar.mjs ship checked.jsonl
```

`daily.mjs` invents puzzles for an hour with the given random seed and keeps the ones that pass its checks. The 3 at the end asks for heavy puzzles with at least three machines, which Sundays need. Run both kinds with different seeds until there are more than 500 different puzzles.

`plan` picks 378 and puts them in order. `check` searches each of them again, three times with fresh seeds, and tightens price and floor if it finds a better line. `ship` writes the list. If a better line does without the piece the puzzle is about, `spares` finds replacements, which go through `check` as well.

`npm test` then proves that each puzzle can be solved with three stars in a single run, that the plainest line fails, that no theme follows itself, and that every week gets harder from Monday to Sunday. "Harder" is an estimate: mostly the number of machines to decide on, then how rarely the search solves it by blind trying. It was not measured with people.

## Saves

Saves are keyed by level id, never by number, and every entry is checked when it is read. `src/store/saves/v1.json` is a sample in the format of the first version that could save. Players have saves like it, so it must always load. Never edit it. `phase2.json` was written by the game itself at the end of phase 2, and must keep loading too.
