import { cellsOf, inside, same } from '../src/sim/grid'
import type { Dir, Level, Piece } from '../src/sim/types'

/** Repeatable random numbers from 0 to 1. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export type Rand = ReturnType<typeof rng>
export const int = (r: Rand, n: number) => Math.floor(r() * n)
export const pick = <T>(r: Rand, list: readonly T[]) => list[int(r, list.length)]

/** Whether all pieces stand on free floor. */
export function legal(level: Level, pieces: Piece[]) {
  const used = new Set<number>()
  const key = (c: { x: number; z: number }) => c.z * 64 + c.x
  for (const p of level.fixed) for (const c of cellsOf(p)) used.add(key(c))
  for (const a of level.aisles) used.add(key(a))
  for (const p of pieces) {
    if (p.type !== 'painter') {
      if (!inside(level.board, p) || used.has(key(p))) return false
      used.add(key(p))
      continue
    }
    for (const c of cellsOf(p)) {
      if (!inside(level.board, c) || used.has(key(c))) return false
      used.add(key(c))
    }
  }
  return true
}

/** The line without whatever `p` would cover. */
export function clearFor(pieces: Piece[], p: Piece) {
  const mine = cellsOf(p)
  return pieces.filter((q) => q !== p && !mine.some((c) => (q.type === 'painter' ? cellsOf(q).some((d) => same(c, d)) : same(c, q))))
}

export const anyDir = (r: Rand) => int(r, 4) as Dir
