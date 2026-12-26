import { accepts, ahead, areaOf, cellsOf, costOf, indexCells, inside, linksOf, reach, same, turn } from '../src/sim/grid'
import type { Cell, Dir, Level, Piece } from '../src/sim/types'
import { fastRun } from './fast'
import { anyDir, clearFor, int, legal, pick, rng, type Rand } from './random'

export type Goal = 'cost' | 'area' | 'order'
export interface Found {
  pieces: Piece[]
  cost: number
  area: number
}

let nextId = 100_000

/** Lays the shortest belt from a random outlet to a random other piece. */
function route(level: Level, r: Rand, placed: Piece[]): Piece[] {
  const all = [...level.fixed, ...placed]
  const from = pick(
    r,
    all.filter((p) => !['dock', 'bin'].includes(p.type)),
  )
  const target = pick(
    r,
    all.filter((p) => p !== from && p.type !== 'source'),
  )
  if (!from || !target) return placed
  const at = indexCells(all)
  const last = cellsOf(from).at(-1)!
  const choosy = from.type === 'scanner' || from.type === 'sorter'
  const dirs: Dir[] = from.type === 'source' ? [0, 1, 2, 3] : choosy ? [from.rot, turn(from.rot, 1), turn(from.rot, 3)] : [from.rot]
  // An arm drops at the far end of its reach, and picks up at the other.
  const start = from.type === 'arm' ? reach(from, from.rot, level.aisles) : ahead(last, pick(r, dirs))
  const pickUp = target.type === 'arm' ? reach(target, turn(target.rot, 2), level.aisles) : null
  if (pickUp && !inside(level.board, pickUp)) return placed
  const free = (c: Cell) => inside(level.board, c) && !at(c) && !level.aisles.some((a) => same(a, c))
  if (!free(start)) return placed
  const key = (c: Cell) => c.z * 64 + c.x
  const prev = new Map<number, Cell | null>([[key(start), null]])
  const todo = [start]
  while (todo.length) {
    const c = todo.shift()!
    const spin = anyDir(r)
    for (let k = 0; k < 4; k++) {
      const d = ((k + spin) % 4) as Dir
      const next = ahead(c, d)
      const there = at(next)
      if (pickUp ? same(c, pickUp) : there === target && accepts(target, next, d)) {
        const path = [c]
        for (let q = prev.get(key(c)); q; q = prev.get(key(q))) path.unshift(q)
        return [
          ...placed,
          ...path.map((p, i): Piece => {
            const to = path[i + 1] ?? (pickUp ? ahead(p, target.rot) : next)
            const rot = ([0, 1, 2, 3] as Dir[]).find((e) => same(ahead(p, e), to))!
            return { id: nextId++, type: 'belt', x: p.x, z: p.z, rot }
          }),
        ]
      }
      if (!free(next) || prev.has(key(next))) continue
      prev.set(key(next), c)
      todo.push(next)
    }
  }
  return placed
}

function mutate(level: Level, r: Rand, placed: Piece[]): Piece[] {
  let out = placed
  for (let i = 1 + int(r, 3); i > 0; i--) {
    const x = r()
    if (x < 0.22 && out.length) {
      const gone = pick(r, out)
      out = out.filter((p) => p !== gone)
    } else if (x < 0.34 && out.length) {
      const p = pick(r, out)
      out = out.map((q) => (q === p ? { ...q, rot: anyDir(r) } : q))
    } else if (x < 0.48 && out.length) {
      const p = pick(r, out)
      const moved = { ...p, x: p.x + int(r, 3) - 1, z: p.z + int(r, 3) - 1 }
      out = [
        ...clearFor(
          out.filter((q) => q !== p),
          moved,
        ),
        moved,
      ]
    } else if (x < 0.72) {
      const type = pick(
        r,
        level.tray.filter((t) => t !== 'belt' || r() < 0.6),
      )
      if (!type) continue
      const near = pick(r, [...out, ...level.fixed])
      const p: Piece = { id: nextId++, type, x: near.x + int(r, 5) - 2, z: near.z + int(r, 3) - 1, rot: anyDir(r) }
      out = [...clearFor(out, p), p]
    } else if (x < 0.95) out = route(level, r, out)
    else if (out.length) {
      // Tear out a corner and connect it again.
      const a = pick(r, out)
      out = out.filter((q) => Math.abs(q.x - a.x) + Math.abs(q.z - a.z) > 1)
      out = route(level, r, route(level, r, out))
    }
  }
  return out
}

function rate(level: Level, goal: Goal, placed: Piece[], thrift = 0.35) {
  const o = fastRun(level, placed, true)
  const want = level.docks.reduce((n, d) => n + d.perMinute, 0)
  const got = level.docks.reduce((n, d, i) => n + Math.min(o.delivered[i], d.perMinute), 0) / want
  const cost = costOf(placed)
  const area = areaOf(placed)
  const spent = goal === 'area' ? area * 3 + cost / 1000 : cost / 10 + area * 0.01
  const { delivered } = o
  if (o.met) return { met: true, cost, area, delivered, value: 1000 - spent }
  return {
    met: false,
    cost,
    area,
    delivered: o.spoiled ? null : delivered,
    value: got * 100 + (o.arrived ? 10 : 0) - (o.spoiled ? 15 : 0) + Math.min(o.reached, 12) - spent * thrift,
  }
}

export interface SearchOptions {
  goal: Goal
  /** Lines to try, and when to give up in any case. */
  tries: number
  ms?: number
  seed: number
  /** Known lines to start from. Without any, the search starts on an empty floor. */
  from?: Piece[][]
  /** How much a line that misses the order is held back by its price. */
  thrift?: number
  /** Called for every line that was run and spoiled nothing. */
  seen?: (pieces: Piece[], delivered: number[]) => void
  /** Stop at the first line for which this is true. */
  until?: (f: Found) => boolean
}

/** Simulated annealing over whole layouts. Returns the best line that meets the order, and the tries it took. */
export function search(level: Level, o: SearchOptions): { best: Found | null; tries: number } {
  const r = rng(o.seed)
  const from = (o.from ?? []).filter((p) => legal(level, p))
  const end = Date.now() + (o.ms ?? Infinity)
  let best: (Found & { value: number }) | null = null
  let tries = 0
  // What is already known counts too. The search can only do better.
  for (const pieces of from) {
    const known = rate(level, o.goal, pieces, o.thrift)
    if (known.met && (!best || known.value > best.value)) best = { pieces, cost: known.cost, area: known.area, value: known.value }
  }
  if (best && o.until?.(best)) return { best, tries }
  const LAP = 2500
  while (tries < o.tries && Date.now() < end) {
    let now: Piece[] = from.length && r() > 0.35 ? pick(r, from) : best && r() < 0.4 ? best.pieces : []
    let value = rate(level, o.goal, now, o.thrift).value
    for (let i = 0; i < LAP && tries < o.tries; i++) {
      if (i % 64 === 0 && Date.now() >= end) break
      const next = mutate(level, r, now)
      if (next === now || !legal(level, next)) continue
      const n = rate(level, o.goal, next, o.thrift)
      tries++
      if (o.seen && n.delivered) o.seen(next, n.delivered)
      if (n.met) {
        if (!best || n.value > best.value) best = { pieces: next, cost: n.cost, area: n.area, value: n.value }
        if (o.until?.({ pieces: next, cost: n.cost, area: n.area })) return { best, tries }
      }
      const heat = 6 * (1 - i / LAP) + 0.05
      if (n.value >= value || r() < Math.exp((n.value - value) / heat)) {
        now = next
        value = n.value
      }
    }
  }
  return { best, tries }
}

/** Whether every piece hands on to another one. Scrap parked on a dead end is legal, but no model to show. */
export function flows(level: Level, placed: Piece[]) {
  const all = [...level.fixed, ...placed]
  const links = linksOf(all, level.aisles, indexCells(all))
  return placed.every((p) => links.get(p)!.length > 0)
}

const LETTER: Partial<Record<Piece['type'], string>> = {
  press: 'P',
  painter: 'C',
  arm: 'A',
  buffer: 'Q',
  assembler: 'J',
  scanner: 'K',
  sorter: 'Z',
}

/** How much a floor can give: the best any line delivered to each dock while the search asked for far too much. */
export function most(
  level: Level,
  tries: number,
  seed: number,
  from: Piece[][] = [],
): { delivered: number[]; pieces: Piece[]; share: number } {
  const greedy = { ...level, docks: level.docks.map((d) => ({ ...d, perMinute: Math.ceil(d.perMinute * 1.6) })) }
  let top = { delivered: level.docks.map(() => 0), pieces: [] as Piece[], share: 0 }
  search(greedy, {
    goal: 'cost',
    tries,
    seed,
    thrift: 0.08,
    from,
    seen(pieces, delivered) {
      // With two orders, the weaker one decides.
      const share = Math.min(...delivered.map((n, i) => n / level.docks[i].perMinute))
      if (share > top.share) top = { delivered, pieces, share }
    },
  })
  return top
}

/** Draws a line in the notation of `src/levels/map.ts`. */
export function draw(level: Level, placed: Piece[]): string[] {
  const grid = Array.from({ length: level.board.rows }, () => Array<string>(level.board.cols).fill('.'))
  for (const a of level.aisles) grid[a.z][a.x] = '#'
  for (const p of [...level.fixed, ...placed]) {
    const arrow = '>v<^'[p.rot]
    grid[p.z][p.x] =
      p.type === 'source'
        ? p.slot
          ? 'T'
          : 'S'
        : p.type === 'dock'
          ? p.slot
            ? 'Y'
            : 'X'
          : p.type === 'bin'
            ? 'B'
            : p.type === 'belt'
              ? arrow
              : LETTER[p.type] + arrow
    for (const c of cellsOf(p).slice(1)) grid[c.z][c.x] = '='
  }
  return grid.map((row) => row.join(' '))
}
