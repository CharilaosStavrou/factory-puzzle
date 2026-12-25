# Factory Puzzle

A 3D browser puzzle game. Build a small production line, press Play and see if it meets the order.

This is phase 2: all pieces, and 15 levels in 3 halls. Progress and unfinished lines are saved in the browser.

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
- `src/scene`: the 3D picture. It reads the simulation and never changes it.
- `src/audio`: all sounds, made from oscillators and noise.
- `src/ui`: the panels.

## Adding a level

1. Write its idea in one sentence in `docs/levels.md`. If another level already teaches it, stop.
2. Draw the floor in `src/levels/levels.ts`, with its hints and its best price and floor.
3. Draw the first thing most players would build, and every layout that solves it, in `src/levels/solutions.ts`.

The tests run all of them and fail if a star cannot be earned, if the first try already earns all three, or if two layouts are nearly the same.

## Saves

Saves are keyed by level id, never by number, and every entry is checked when it is read. `src/store/saves/v1.json` is a sample in the format of the first version that could save. Players have saves like it, so it must always load. Never edit it.
