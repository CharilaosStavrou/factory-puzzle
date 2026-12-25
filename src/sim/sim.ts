import { CATALOG, PAINT_AT, PRESS_HIT, TICKS } from './catalog'
import { exitsOf, indexCells } from './grid'
import type { Dir, Level, Paint, Piece, Shape } from './types'

export interface Part {
  id: number
  shape: Shape
  paint: Paint
}

/** One piece on the floor while the line runs. It holds at most one part. */
export interface Station {
  piece: Piece
  part: Part | null
  /** Steps since the part came in, capped at the cycle time. */
  t: number
  cycle: number
  /** Travel direction of the part when it came in, and whether it came straight from the source. */
  from: Dir
  fromSource: boolean
  /** Whether the part was already painted on arrival, so the picture knows what changed here. */
  arrivedPainted: boolean
  exits: { dir: Dir; to: number }[]
  lastExit: number
  givers: number[]
  lastGiver: number
  /** Steps spent working, waiting to hand over, and waiting for a part, since the first part. */
  busy: number
  blocked: number
  idle: number
  started: boolean
}

export type SimEvent =
  | { type: 'hit'; station: number }
  | { type: 'paint'; station: number }
  | { type: 'accept'; station: number; count: number }
  | { type: 'reject'; station: number }
  | { type: 'end'; status: Status }

export type Status = 'running' | 'met' | 'short' | 'stuck'

export interface Sim {
  level: Level
  stations: Station[]
  /** Downstream first, so a full belt moves as one instead of leaving gaps. */
  order: number[]
  tick: number
  nextPart: number
  delivered: number
  rejected: { part: Part; count: number }[]
  /** The order's minute starts when the first part reaches the dock. */
  clockStart: number | null
  lastChange: number
  status: Status
}

export const MINUTE = 60 * TICKS
/** Nothing moved for this long: the line is stuck. */
const STUCK_AFTER = 2.5 * TICKS
/** Give up on lines that keep moving but never reach the dock, such as a loop. */
const NO_ARRIVAL_AFTER = 60 * TICKS

export function createSim(level: Level, placed: Piece[]): Sim {
  // Sorting by position makes the result independent of the order pieces were built in.
  const pieces = [...level.fixed, ...placed].sort((a, b) => a.z - b.z || a.x - b.x)
  const at = indexCells(pieces)
  const indexOf = new Map(pieces.map((p, i) => [p, i]))
  const stations = pieces.map((piece): Station => {
    const isSource = piece.type === 'source'
    const cycle = CATALOG[piece.type].cycle
    return {
      piece,
      part: null,
      t: 0,
      cycle,
      from: piece.rot,
      fromSource: false,
      arrivedPainted: false,
      exits: exitsOf(piece, at).map((e) => ({ dir: e.dir, to: indexOf.get(e.to)! })),
      lastExit: -1,
      givers: [],
      lastGiver: -1,
      busy: 0,
      blocked: 0,
      idle: 0,
      started: isSource,
    }
  })
  stations.forEach((s, i) => s.exits.forEach((e) => stations[e.to].givers.push(i)))

  const order: number[] = []
  const seen = new Set<number>()
  const visit = (i: number) => {
    if (seen.has(i)) return
    seen.add(i)
    for (const e of stations[i].exits) visit(e.to)
    order.push(i)
  }
  stations.forEach((_, i) => visit(i))

  const sim: Sim = {
    level,
    stations,
    order,
    tick: 0,
    nextPart: 1,
    delivered: 0,
    rejected: [],
    clockStart: null,
    lastChange: 0,
    status: 'running',
  }
  for (const s of stations) if (s.piece.type === 'source') refill(sim, s, s.cycle)
  return sim
}

function refill(sim: Sim, s: Station, t = 0) {
  s.part = { id: sim.nextPart++, ...sim.level.supply }
  s.t = t
}

/** Moves the factory forward by exactly one step. Returns what happened, for sound and effects. */
export function step(sim: Sim): SimEvent[] {
  if (sim.status !== 'running') return []
  const events: SimEvent[] = []
  sim.tick++

  sim.stations.forEach((s, i) => {
    if (!s.part) {
      if (s.started) s.idle++
      return
    }
    if (s.t >= s.cycle) {
      s.blocked++
      return
    }
    s.t++
    s.busy++
    sim.lastChange = sim.tick
    if (s.piece.type === 'press' && s.t === Math.round(s.cycle * PRESS_HIT)) {
      s.part.shape = 'box'
      events.push({ type: 'hit', station: i })
    } else if (s.piece.type === 'painter' && s.t === Math.round(s.cycle * PAINT_AT)) {
      s.part.paint = 'blue'
      events.push({ type: 'paint', station: i })
    } else if (s.piece.type === 'dock' && s.t === s.cycle) {
      events.push(receive(sim, s, i))
    }
  })

  for (const i of sim.order) pull(sim, i)

  if (sim.delivered >= sim.level.order.perMinute) sim.status = 'met'
  else if (sim.clockStart !== null && sim.tick - sim.clockStart >= MINUTE) sim.status = 'short'
  else if (sim.clockStart === null && sim.tick >= NO_ARRIVAL_AFTER) sim.status = 'stuck'
  else if (sim.tick - sim.lastChange >= STUCK_AFTER) sim.status = 'stuck'
  if (sim.status !== 'running') events.push({ type: 'end', status: sim.status })
  return events
}

function receive(sim: Sim, dock: Station, i: number): SimEvent {
  const part = dock.part!
  dock.part = null
  const { shape, paint } = sim.level.order
  if (part.shape === shape && part.paint === paint) {
    sim.delivered++
    return { type: 'accept', station: i, count: sim.delivered }
  }
  const seen = sim.rejected.find((r) => r.part.shape === part.shape && r.part.paint === part.paint)
  if (seen) seen.count++
  else sim.rejected.push({ part, count: 1 })
  return { type: 'reject', station: i }
}

/** An empty station takes a finished part from a neighbour. Neighbours take turns. */
function pull(sim: Sim, i: number) {
  const taker = sim.stations[i]
  if (taker.part || taker.givers.length === 0) return
  const n = taker.givers.length
  for (let k = 1; k <= n; k++) {
    const slot = (taker.lastGiver + k) % n
    const giver = sim.stations[taker.givers[slot]]
    if (!giver.part || giver.t < giver.cycle) continue
    const exit = nextExit(sim, giver)
    if (exit < 0 || giver.exits[exit].to !== i) continue

    taker.part = giver.part
    taker.t = 0
    taker.from = giver.exits[exit].dir
    taker.fromSource = giver.piece.type === 'source'
    taker.arrivedPainted = giver.part.paint !== 'none'
    taker.started = true
    taker.lastGiver = slot
    giver.lastExit = exit
    giver.part = null
    if (giver.piece.type === 'source') refill(sim, giver)
    if (taker.piece.type === 'dock' && sim.clockStart === null) sim.clockStart = sim.tick
    sim.lastChange = sim.tick
    return
  }
}

/** The source feeds its sides in turn and skips a side that is full. */
function nextExit(sim: Sim, s: Station): number {
  const n = s.exits.length
  for (let k = 1; k <= n; k++) {
    const e = (s.lastExit + k) % n
    if (!sim.stations[s.exits[e].to].part) return e
  }
  return -1
}

export const busyShare = (s: Station) => {
  const total = s.busy + s.blocked + s.idle
  return total === 0 ? 0 : s.busy / total
}

export function runToEnd(level: Level, placed: Piece[]): Sim {
  const sim = createSim(level, placed)
  while (sim.status === 'running') step(sim)
  return sim
}
