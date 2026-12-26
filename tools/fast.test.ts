import { expect, it } from 'vitest'
import { LEVELS } from '../src/levels/levels'
import { placedOn } from '../src/levels/map'
import { SOLUTIONS } from '../src/levels/solutions'
import { TICKS } from '../src/sim/catalog'
import { runToEnd } from '../src/sim/sim'
import type { Level, Piece, PieceType } from '../src/sim/types'
import { fastRun } from './fast'
import { anyDir, clearFor, int, legal, pick, rng } from './random'

const same = (level: Level, placed: Piece[]) => {
  const slow = runToEnd(level, placed)
  const fast = fastRun(level, placed)
  expect(
    [fast.met, fast.spoiled, fast.stuck, fast.delivered, fast.tick],
    `${level.name}: ${placed.map((p) => `${p.type} ${p.x},${p.z} ${p.rot}`).join('; ')}`,
  ).toEqual([slow.status === 'met', slow.status === 'spoiled', slow.status === 'stuck', slow.delivered, slow.tick])
}

it('agrees with the real simulation on every stored layout', () => {
  for (const l of LEVELS) for (const { map } of [SOLUTIONS[l.id].naive, ...SOLUTIONS[l.id].layouts]) same(l, placedOn(l, map))
})

it('agrees with it on thousands of damaged and random lines, with every special rule', () => {
  const r = rng(2027)
  const kinds: PieceType[] = ['belt', 'belt', 'belt', 'press', 'painter', 'arm', 'buffer', 'assembler', 'scanner', 'sorter']
  let checked = 0
  while (checked < 4000) {
    const base = pick(r, LEVELS)
    const known = [SOLUTIONS[base.id].naive, ...SOLUTIONS[base.id].layouts]
    // Change the rules at random, so that combinations no level uses are covered too.
    const stops =
      r() < 0.5
        ? [{ type: pick(r, kinds), first: int(r, 300), every: 300 + int(r, 500), length: 40 + int(r, 200), shift: int(r, 200) }]
        : undefined
    const rhythm = () => (r() < 0.25 ? { on: 60 + int(r, 200), off: 40 + int(r, 300) } : undefined)
    const level: Level = {
      ...base,
      stops,
      wornPress: r() < 0.2 ? 2 + int(r, 3) : base.wornPress,
      sources: base.sources.map((s) => ({ ...s, rhythm: rhythm() ?? s.rhythm, every: r() < 0.3 ? TICKS + int(r, 40) : s.every })),
      docks: base.docks.map((d) => ({ ...d, rhythm: rhythm() ?? d.rhythm })),
    }
    let placed = placedOn(base, pick(r, known).map)
    for (let i = int(r, 5); i > 0; i--) {
      if (r() < 0.35 && placed.length) placed = placed.filter((p) => p !== pick(r, placed))
      else {
        const p = { id: 900 + i, type: pick(r, kinds), x: int(r, level.board.cols), z: int(r, level.board.rows), rot: anyDir(r) }
        placed = [...clearFor(placed, p), p]
      }
    }
    if (!legal(level, placed)) continue
    same(level, placed)
    checked++
  }
}, 30_000)
