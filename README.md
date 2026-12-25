# Factory Puzzle

A 3D browser puzzle game. Build a small production line, press Play and see if it meets the order.

This is phase 1: source, belt, press, painter and dock, with 3 levels.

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

`npm run e2e` plays the production build in a real browser, with touch at phone size and with a mouse at laptop size.

## How it is put together

- `src/sim`: the rules. Fixed steps of 1/20 second, no drawing, no clock. The same line always gives the same result.
- `src/levels`: the levels, and stored solutions that prove every star can be earned.
- `src/store`: what the player builds, undo, stars, and the runner that turns real time into steps.
- `src/scene`: the 3D picture. It reads the simulation and never changes it.
- `src/audio`: all sounds, made from oscillators and noise.
- `src/ui`: the panels.

## Adding a level

Add it to `src/levels/levels.ts` and its solutions to `src/levels/solutions.ts`. The tests then run both solutions and fail if a star cannot be earned.
