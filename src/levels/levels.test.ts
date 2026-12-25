import { describe, expect, it } from 'vitest'
import { areaOf, costOf } from '../sim/grid'
import { judge } from '../sim/report'
import { STARS, type Piece } from '../sim/types'
import { HALLS, LEVELS } from './levels'
import { placedOn } from './map'
import { SOLUTIONS } from './solutions'

const tilesOf = (pieces: Piece[], flip = 0) =>
  new Set(pieces.map((p) => `${p.type} ${p.x},${flip ? flip - 1 - p.z : p.z} ${flip && p.rot % 2 ? 4 - p.rot : p.rot}`))

/** Share of the larger layout that the other one also has, even if one is turned upside down. */
function overlap(a: Piece[], b: Piece[], rows: number) {
  const mine = tilesOf(a)
  const shared = (other: Set<string>) => [...mine].filter((t) => other.has(t)).length / Math.max(mine.size, other.size)
  return Math.max(shared(tilesOf(b)), shared(tilesOf(b, rows)))
}

describe('the course', () => {
  it('has 20 levels in 4 halls of 5', () => {
    expect(LEVELS).toHaveLength(20)
    expect(LEVELS.map((l) => l.hall)).toEqual([0, 1, 2, 3].flatMap((h) => Array(5).fill(h)))
    expect(HALLS).toHaveLength(4)
  })

  it('introduces every piece alone', () => {
    const known = new Set(['belt'])
    for (const l of LEVELS) {
      const fresh = l.tray.filter((t) => !known.has(t))
      expect(fresh.length, l.name).toBeLessThanOrEqual(1)
      if (fresh.length) expect(l.tray, l.name).toEqual(['belt', fresh[0]])
      fresh.forEach((t) => known.add(t))
    }
    expect([...known].sort()).toEqual(['arm', 'assembler', 'belt', 'buffer', 'painter', 'press', 'scanner', 'sorter'])
  })

  it('never repeats an idea or a hint', () => {
    for (const pick of [
      (l: (typeof LEVELS)[0]) => l.idea.name,
      (l: (typeof LEVELS)[0]) => l.idea.text,
      (l: (typeof LEVELS)[0]) => l.hints.idea,
    ]) {
      expect(new Set(LEVELS.map(pick)).size).toBe(LEVELS.length)
    }
  })
})

describe.each(LEVELS.map((l, i) => [i + 1, l.name, l] as const))('level %i, %s', (n, _, level) => {
  const { naive, layouts } = SOLUTIONS[level.id]
  const built = layouts.map((s) => placedOn(level, s.map))

  it('earns exactly the stars that are written down', () => {
    for (const s of [naive, ...layouts]) {
      const r = judge(level, placedOn(level, s.map))
      expect(
        STARS.filter((k) => r.stars[k]),
        `${r.sentence} cost ${r.cost}, floor ${r.area}, made ${r.delivered}`,
      ).toEqual(s.stars)
    }
  })

  it('uses only pieces from the tray', () => {
    for (const p of built.flat()) expect(level.tray).toContain(p.type)
  })

  it('has a layout for every star, and all of them meet the order', () => {
    for (const s of layouts) expect(s.stars).toContain('order')
    expect(new Set(layouts.flatMap((s) => s.stars)).size).toBe(3)
  })

  it('compares the player with the real best layouts', () => {
    expect(level.par).toEqual({ cost: Math.min(...built.map(costOf)), area: Math.min(...built.map(areaOf)) })
    expect(level.par.cost).toBeLessThanOrEqual(level.budget)
    expect(level.par.area).toBeLessThanOrEqual(level.area)
  })

  it('shows every stop on the plan', () => {
    for (const s of level.stops ?? []) {
      expect(s.length).toBeLessThan(s.every)
      // Machines past the last row of the plan keep the times of the first one again.
      if (s.shift) expect(s.every % s.shift).toBe(0)
      expect(level.fixed.some((p) => p.type === s.type) || level.tray.includes(s.type)).toBe(true)
    }
  })

  it('gives hints that fit the level', () => {
    expect(level.tray).toContain(level.hints.piece.type)
    const { cells, type } = level.hints.where
    expect(cells.length > 0 || !!type).toBe(true)
    // The machine the hint points at is one that a first try really contains.
    if (type) expect(placedOn(level, naive.map).some((p) => p.type === type)).toBe(true)
    for (const c of cells) expect(c.x < level.board.cols && c.z < level.board.rows).toBe(true)
  })

  if (n >= 3) {
    it('does not give all stars to the first thing most players build', () => {
      expect(naive.stars.length).toBeLessThan(3)
    })
  }
  if (n >= 6) {
    it('can be solved in two clearly different ways', () => {
      const least = Math.min(...built.flatMap((a, i) => built.slice(i + 1).map((b) => overlap(a, b, level.board.rows))))
      expect(least).toBeLessThanOrEqual(0.5)
    })
  }
})
