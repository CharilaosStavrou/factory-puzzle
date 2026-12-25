import { BUFFER_SIZE, CATALOG } from '../src/sim/catalog'
import { armCycle, cellsOf, linksOf, numbersOf } from '../src/sim/grid'
import { MINUTE, rowsOf, STUCK_AFTER } from '../src/sim/sim'
import type { Level, Piece } from '../src/sim/types'

/**
 * The same rules as `src/sim/sim.ts`, built for searching: numbers instead of objects, and it jumps
 * over the steps in which nothing changes. `fast.test.ts` compares the two on thousands of lines.
 */
export interface Outcome {
  met: boolean
  spoiled: boolean
  stuck: boolean
  delivered: number[]
  /** Stations that ever held a part, which tells a search how far a line reaches. */
  reached: number
  arrived: boolean
  tick: number
}

const enum T {
  Source,
  Belt,
  Press,
  Painter,
  Arm,
  Buffer,
  Assembler,
  Scanner,
  Sorter,
  Dock,
  Bin,
}
const TYPE = {
  source: T.Source,
  belt: T.Belt,
  press: T.Press,
  painter: T.Painter,
  arm: T.Arm,
  buffer: T.Buffer,
  assembler: T.Assembler,
  scanner: T.Scanner,
  sorter: T.Sorter,
  dock: T.Dock,
  bin: T.Bin,
}
const WAY = { any: 0, front: 1, side: 2 }

// A part is one number: shape in the lowest two bits, then paint, lid paint and crack.
const SHEET = 0
const BOX = 1
const CRATE = 2
const PAINT = 4
const LID = 8
const CRACK = 16
const NONE = -1
const codeOf = (k: { shape: string; paint: string; lid?: string; cracked?: boolean }) =>
  (k.shape === 'sheet' ? SHEET : k.shape === 'box' ? BOX : CRATE) |
  (k.paint === 'blue' ? PAINT : 0) |
  (k.shape === 'crate' && k.lid === 'blue' ? LID : 0) |
  (k.cracked ? CRACK : 0)

const NO_ARRIVAL = 60 * 20

/** With `lazy`, lines without any hope are given up early. Only a search may use that. */
export function fastRun(level: Level, placed: Piece[], lazy = false): Outcome {
  const pieces = [...level.fixed, ...placed].sort((a, b) => a.z - b.z || a.x - b.x)
  const n = pieces.length
  const { cols } = level.board
  const grid = new Map<number, Piece>()
  for (const p of pieces) {
    grid.set(p.z * cols + p.x, p)
    if (p.type === 'painter') for (const c of cellsOf(p)) grid.set(c.z * cols + c.x, p)
  }
  const at = (c: { x: number; z: number }) => (c.x < 0 || c.x >= cols ? undefined : grid.get(c.z * cols + c.x))
  const links = linksOf(pieces, level.aisles, at)
  const index = new Map<Piece, number>()
  pieces.forEach((p, i) => index.set(p, i))

  if (lazy) {
    const seen = new Set(pieces.filter((p) => p.type === 'source'))
    let arrives = false
    for (const p of seen) {
      if (p.type === 'dock') arrives = true
      for (const { to } of links.get(p)!) seen.add(to)
    }
    if (!arrives)
      return { met: false, spoiled: false, stuck: true, delivered: level.docks.map(() => 0), reached: seen.size, arrived: false, tick: 0 }
  }

  const type = new Int8Array(n)
  const cycle = new Int32Array(n)
  const t = new Int32Array(n)
  const part = new Int32Array(n).fill(NONE)
  const lid = new Int32Array(n).fill(NONE)
  const made = new Int32Array(n)
  const lastExit = new Int32Array(n).fill(-1)
  const lastGiver = new Int32Array(n).fill(-1)
  const started = new Uint8Array(n)
  const queue: { part: number; t: number }[][] = []
  const exits: { to: number; way: number }[][] = []
  const givers: number[][] = pieces.map(() => [])
  const stop: ({ first: number; every: number; length: number } | null)[] = []
  const numbers = level.stops ? numbersOf(links) : new Map<Piece, number>()
  const sources = level.sources.map((s) => ({ ...s, codes: s.kinds.map(codeOf) }))
  const wants = level.docks.map((d) => codeOf(d.wants))
  const goal = level.docks.map((d) => d.perMinute)
  const paused = level.sources.some((x) => x.rhythm) || level.docks.some((x) => x.rhythm) || !!level.stops
  const byBox = level.sortBy === 'box'

  pieces.forEach((p, i) => {
    type[i] = TYPE[p.type]
    cycle[i] = p.type === 'source' ? sources[p.slot ?? 0].every : p.type === 'arm' ? armCycle(p, level.aisles) : CATALOG[p.type].cycle
    queue.push([])
    exits.push(links.get(p)!.map((e) => ({ to: index.get(e.to)!, way: WAY[e.way] })))
    const plan = level.stops?.find((x) => x.type === p.type)
    stop.push(
      plan ? { first: plan.first + ((numbers.get(p) ?? 0) % rowsOf(plan)) * plan.shift, every: plan.every, length: plan.length } : null,
    )
  })
  exits.forEach((list, i) => list.forEach((e) => givers[e.to].push(i)))
  // Flat lists: the main loop walks them millions of times.
  const exitAt = new Int32Array(n + 1)
  const giverAt = new Int32Array(n + 1)
  for (let i = 0; i < n; i++) {
    exitAt[i + 1] = exitAt[i] + exits[i].length
    giverAt[i + 1] = giverAt[i] + givers[i].length
  }
  const exitTo = Int32Array.from(exits.flatMap((l) => l.map((e) => e.to)))
  const exitWay = Int32Array.from(exits.flatMap((l) => l.map((e) => e.way)))
  const giver = Int32Array.from(givers.flat())
  const buffers = pieces.flatMap((p, i) => (p.type === 'buffer' ? [i] : []))
  const stopping = stop.flatMap((s, i) => (s ? [i] : []))
  const turns: number[] = []
  const seen = new Uint8Array(n)
  const visit = (i: number) => {
    if (seen[i]) return
    seen[i] = 1
    for (const e of exits[i]) visit(e.to)
    turns.push(i)
  }
  for (let i = 0; i < n; i++) visit(i)
  // Pieces that nothing can ever reach need no attention.
  const order = Int32Array.from(turns.filter((i) => givers[i].length > 0))

  const delivered = level.docks.map(() => 0)
  let tick = 0
  let clockStart = -1
  let lastChange = 0
  let spoiled = false
  const slot = pieces.map((p) => p.slot ?? 0)
  const refill = (i: number, from: number) => {
    const { codes } = sources[slot[i]]
    part[i] = codes[made[i]++ % codes.length]
    t[i] = from
  }
  for (let i = 0; i < n; i++) if (type[i] === T.Source) refill(i, cycle[i])

  const isOn = (r: { on: number; off: number } | undefined) => !r || tick % (r.on + r.off) < r.on
  const down = (i: number) => {
    const s = stop[i]
    return s !== null && tick >= s.first && (tick - s.first) % s.every < s.length
  }
  const done = (i: number) => t[i] >= cycle[i] && part[i] !== NONE && (type[i] !== T.Assembler || (part[i] & 3) === CRATE)
  const room = (i: number, p: number) => {
    if (down(i)) return false
    switch (type[i]) {
      case T.Assembler:
        return (p & 3) === BOX ? part[i] === NONE : (p & 3) === SHEET && lid[i] === NONE
      case T.Buffer:
        return (part[i] === NONE ? 0 : 1) + queue[i].length < BUFFER_SIZE
      case T.Dock:
        return part[i] === NONE && isOn(level.docks[slot[i]].rhythm)
      default:
        return part[i] === NONE
    }
  }
  const wayOf = (i: number) => {
    const p = part[i]
    if (type[i] === T.Scanner) return p & CRACK ? 2 : 1
    if (type[i] === T.Sorter) return (byBox ? (p & 3) === BOX : (p & PAINT) !== 0) ? 1 : 2
    return 0
  }
  const nextExit = (i: number) => {
    const from = exitAt[i]
    const m = exitAt[i + 1] - from
    const way = wayOf(i)
    for (let k = 1; k <= m; k++) {
      const e = (lastExit[i] + k) % m
      const w = exitWay[from + e]
      if ((way === 0 || w === 0 || way === w) && room(exitTo[from + e], part[i])) return e
    }
    return -1
  }
  const waits = (i: number) => part[i] === NONE || (type[i] === T.Assembler && lid[i] === NONE && (part[i] & 3) !== CRATE)
  const finish = (i: number) => {
    // Everything that happens at the end of a cycle. Halfway effects cannot be seen from outside.
    const p = part[i]
    switch (type[i]) {
      case T.Press:
        if ((p & 3) === SHEET) {
          made[i]++
          if (!(level.wornPress && made[i] % level.wornPress === 0)) part[i] = p | BOX
        }
        break
      case T.Painter:
        part[i] = p | PAINT | ((p & 3) === CRATE ? LID : 0)
        break
      case T.Assembler:
        part[i] = CRATE | (p & PAINT) | (lid[i] & PAINT ? LID : 0) | ((p | lid[i]) & CRACK)
        lid[i] = NONE
        break
      case T.Bin:
        part[i] = NONE
        break
      case T.Dock:
        part[i] = NONE
        if (p & CRACK) spoiled = true
        else if (p === wants[slot[i]]) delivered[slot[i]]++
    }
  }

  let met = false
  let stuck = false
  let moved = true
  for (;;) {
    // How many steps nothing can happen in. After a hand-over the next step has to be looked at.
    let skip = 0
    if (!moved) {
      skip = 1e9
      const until = (at: number) => {
        if (at > tick && at - tick < skip) skip = at - tick
      }
      const phase = (first: number, on: number, every: number) => {
        // The next moment a repeating plan changes.
        if (tick < first) return until(first)
        const since = (tick - first) % every
        until(tick - since + (since < on ? on : every))
      }
      for (let i = 0; i < n; i++) {
        const s = stop[i]
        if (s) phase(s.first, s.length, s.every)
        if (!waits(i) && t[i] < cycle[i]) until(tick + cycle[i] - t[i])
        const r = type[i] === T.Source ? sources[slot[i]].rhythm : type[i] === T.Dock ? level.docks[slot[i]].rhythm : undefined
        if (r) phase(0, r.on, r.on + r.off)
      }
      for (const i of buffers) for (const q of queue[i]) if (q.t < cycle[i]) until(tick + cycle[i] - q.t)
      until(clockStart < 0 ? NO_ARRIVAL : clockStart + MINUTE)
      until(lastChange + STUCK_AFTER)
      skip = Math.max(0, skip - 1)
    }
    if (skip > 0) {
      let worked = false
      for (const i of buffers) for (const q of queue[i]) q.t = Math.min(cycle[i], q.t + skip)
      for (let i = 0; i < n; i++) {
        // Plans do not change inside a jump, so the state after its first step holds for all of it.
        tick++
        const halted = down(i) || waits(i) || t[i] >= cycle[i] || (type[i] === T.Source && !isOn(sources[slot[i]].rhythm))
        tick--
        if (halted) continue
        t[i] += skip
        worked = true
      }
      tick += skip
      if (worked || pausedNow()) lastChange = tick
    }

    tick++
    for (const i of buffers) for (const q of queue[i]) if (q.t < cycle[i]) q.t++
    for (let i = 0; i < n; i++) {
      if (part[i] === NONE || t[i] >= cycle[i]) continue
      if (down(i) || waits(i)) continue
      if (type[i] === T.Source && !isOn(sources[slot[i]].rhythm)) continue
      lastChange = tick
      if (++t[i] === cycle[i]) finish(i)
    }
    moved = false
    for (let o = 0; o < order.length; o++) {
      const i = order[o]
      const from = giverAt[i]
      const m = giverAt[i + 1] - from
      for (let round = type[i] === T.Assembler ? 2 : 1; round > 0; round--) {
        let took = false
        for (let k = 1; k <= m && !took; k++) {
          const g = giver[from + ((lastGiver[i] + k) % m)]
          if (!done(g) || down(g) || !room(i, part[g])) continue
          const e = nextExit(g)
          if (e < 0 || exitTo[exitAt[g] + e] !== i) continue
          const p = part[g]
          if (type[i] === T.Buffer && part[i] !== NONE) queue[i].push({ part: p, t: 0 })
          else if (type[i] === T.Assembler && (p & 3) === SHEET) lid[i] = p
          else {
            part[i] = p
            t[i] = 0
          }
          started[i] = 1
          lastExit[g] = e
          part[g] = NONE
          if (type[g] === T.Source) refill(g, 0)
          const next = type[g] === T.Buffer ? queue[g].shift() : undefined
          if (next) {
            part[g] = next.part
            t[g] = next.t
          }
          if (type[i] === T.Dock && clockStart < 0) clockStart = tick
          lastChange = tick
          lastGiver[i] = (lastGiver[i] + k) % m
          took = moved = true
        }
        if (!took) break
      }
    }
    if (pausedNow()) lastChange = tick
    if (spoiled) break
    met = true
    for (let i = 0; i < goal.length; i++) if (delivered[i] < goal[i]) met = false
    if (met || (clockStart >= 0 && tick - clockStart >= MINUTE)) break
    // Twenty seconds of nothing but wrong parts: a search has seen enough.
    if (lazy && clockStart >= 0 && tick - clockStart > 400 && delivered.every((d) => d === 0)) break
    if ((clockStart < 0 && tick >= NO_ARRIVAL) || tick - lastChange >= STUCK_AFTER) {
      stuck = true
      break
    }
  }
  let reached = 0
  for (let i = 0; i < n; i++) reached += started[i]
  return { met, spoiled, stuck, delivered, reached, arrived: clockStart >= 0, tick }

  function pausedNow() {
    if (!paused) return false
    for (const s of sources) if (!isOn(s.rhythm)) return true
    for (const d of level.docks) if (!isOn(d.rhythm)) return true
    for (const i of stopping) if (down(i)) return true
    return false
  }
}
