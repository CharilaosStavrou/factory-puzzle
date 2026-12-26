import { BUFFER_SIZE, CATALOG, JOIN_AT, PAINT_AT, PRESS_HIT, TICKS } from './catalog'
import { armCycle, indexCells, linksOf, numbersOf, type Way } from './grid'
import type { Cell, Dir, Level, PartKind, Piece, Rhythm, Stop } from './types'

export interface Part extends PartKind {
  id: number
}

/** Rolled in from a neighbour, came straight out of the source, or was set down by an arm. */
export type Entry = 'roll' | 'source' | 'lift'

/** One piece on the floor while the line runs. */
export interface Station {
  piece: Piece
  /** The part being worked on. For an assembler this is the box. */
  part: Part | null
  /** Steps since the part came in, capped at the cycle time. */
  t: number
  cycle: number
  /** Steps since the part came in, also while the machine is not working on it yet. */
  age: number
  /** The sheet an assembler will use as a lid, and how it came. */
  lid: Part | null
  lidAge: number
  lidFrom: Dir
  lidEntry: Entry
  /** Parts waiting behind the first one in a buffer. */
  queue: { part: Part; t: number }[]
  /** Travel direction of the part when it came in, and how it came. */
  from: Dir
  entry: Entry
  /** Whether the part was already painted on arrival, so the picture knows what changed here. */
  arrivedPainted: boolean
  exits: { dir: Dir; to: number; way: Way; lift: boolean }[]
  lastExit: number
  givers: number[]
  lastGiver: number
  /** Parts finished here, which decides when a worn press misses. */
  made: number
  /** Parts that were finished before they came: a box under a press, a blue part in a painter. */
  repeats: number
  /** Parts it really changed. */
  changed: number
  /** Steps since the station became empty, and how long it had been empty when the part came. An arm uses the time to swing back. */
  empty: number
  rested: number
  /** The planned stops of this machine, and which row of the plan is its own. */
  stop: Stop | null
  nth: number
  /** Steps it stood still by plan since the first part, and whether it does right now. */
  down: number
  halted: boolean
  /** Steps spent working, waiting to hand over, and waiting for a part, since the first part. */
  busy: number
  blocked: number
  idle: number
  started: boolean
}

export type SimEvent =
  | { type: 'hit' | 'miss' | 'paint' | 'join' | 'pass' | 'crack' | 'lift' | 'scrap' | 'reject'; station: number }
  | { type: 'accept'; station: number; count: number }
  | { type: 'end'; status: Status }

export type Status = 'running' | 'met' | 'short' | 'stuck' | 'spoiled'

export interface Sim {
  level: Level
  stations: Station[]
  /** Downstream first, so a full belt moves as one instead of leaving gaps. */
  order: number[]
  tick: number
  nextPart: number
  /** Accepted parts for each dock of the level. */
  delivered: number[]
  scrapped: number
  rejected: { dock: number; part: Part; count: number }[]
  /** The order's minute starts when the first part reaches a dock. */
  clockStart: number | null
  lastChange: number
  status: Status
  /** The moment when most parts were waiting behind the machine that `level.why` is about. */
  waited: { count: number; cells: (Cell & { n: number })[] }
}

export const MINUTE = 60 * TICKS
/** Nothing moved for this long: the line is stuck. */
export const STUCK_AFTER = 2.5 * TICKS
/** Give up on lines that keep moving but never reach the dock, such as a loop. */
const NO_ARRIVAL_AFTER = 60 * TICKS

/** Whether a source or truck is at work in this step. */
export const isOn = (r: Rhythm | undefined, tick: number) => !r || tick % (r.on + r.off) < r.on

/** Machines with this many different times. The next one after them has the times of the first again. */
export const rowsOf = (stop: Stop) => (stop.shift ? Math.max(1, Math.round(stop.every / stop.shift)) : 1)

/** Whether the nth machine of its type stands still in this step. */
export const isStopped = (stop: Stop | null, nth: number, tick: number) => {
  if (!stop) return false
  const since = tick - stop.first - nth * stop.shift
  return since >= 0 && since % stop.every < stop.length
}

export function createSim(level: Level, placed: Piece[]): Sim {
  // Sorting by position makes the result independent of the order pieces were built in.
  const pieces = [...level.fixed, ...placed].sort((a, b) => a.z - b.z || a.x - b.x)
  const links = linksOf(pieces, level.aisles, indexCells(pieces))
  const indexOf = new Map(pieces.map((p, i) => [p, i]))
  const numbers = level.stops ? numbersOf(links) : null
  const stations = pieces.map((piece): Station => {
    const isSource = piece.type === 'source'
    const stop = level.stops?.find((x) => x.type === piece.type) ?? null
    return {
      piece,
      part: null,
      t: 0,
      cycle: isSource
        ? level.sources[piece.slot ?? 0].every
        : piece.type === 'arm'
          ? armCycle(piece, level.aisles)
          : CATALOG[piece.type].cycle,
      stop,
      nth: stop ? (numbers?.get(piece) ?? 0) % rowsOf(stop) : 0,
      down: 0,
      halted: false,
      age: 0,
      lid: null,
      lidAge: 0,
      lidFrom: piece.rot,
      lidEntry: 'roll',
      queue: [],
      from: piece.rot,
      entry: 'roll',
      arrivedPainted: false,
      exits: links.get(piece)!.map((e) => ({ dir: e.dir, to: indexOf.get(e.to)!, way: e.way, lift: e.lift })),
      lastExit: -1,
      givers: [],
      lastGiver: -1,
      made: 0,
      repeats: 0,
      changed: 0,
      empty: 0,
      rested: 0,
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
    delivered: level.docks.map(() => 0),
    scrapped: 0,
    rejected: [],
    clockStart: null,
    lastChange: 0,
    status: 'running',
    waited: { count: 0, cells: [] },
  }
  for (const s of stations) if (s.piece.type === 'source') refill(sim, s, s.cycle)
  return sim
}

function refill(sim: Sim, s: Station, t = 0) {
  const { kinds } = sim.level.sources[s.piece.slot ?? 0]
  s.part = { id: sim.nextPart++, ...kinds[s.made++ % kinds.length] }
  s.t = t
}

/** Whether the part in a station is finished and may move on. */
export const isDone = (s: Station) => !!s.part && s.t >= s.cycle && (s.piece.type !== 'assembler' || s.part.shape === 'crate')

/** The outlet a finished part has to take. */
const wayOf = (sim: Sim, s: Station): Way => {
  const part = s.part!
  if (s.piece.type === 'scanner') return part.cracked ? 'side' : 'front'
  if (s.piece.type === 'sorter') return (sim.level.sortBy === 'box' ? part.shape === 'box' : part.paint === 'blue') ? 'front' : 'side'
  return 'any'
}

const fits = (way: Way, exit: Way) => way === 'any' || exit === 'any' || way === exit

/** Whether a station stands still by plan right now. It then neither works nor takes nor gives. */
export const isDown = (sim: Sim, s: Station) => isStopped(s.stop, s.nth, sim.tick)

/** Whether a station could take this very part now. */
function hasRoom(sim: Sim, s: Station, part: Part): boolean {
  if (isDown(sim, s)) return false
  switch (s.piece.type) {
    case 'assembler':
      return part.shape === 'box' ? !s.part : part.shape === 'sheet' && !s.lid
    case 'buffer':
      return (s.part ? 1 : 0) + s.queue.length < BUFFER_SIZE
    case 'dock':
      return !s.part && isOn(sim.level.docks[s.piece.slot ?? 0].rhythm, sim.tick)
    default:
      return !s.part
  }
}

/** Moves the factory forward by exactly one step. Returns what happened, for sound and effects. */
export function step(sim: Sim): SimEvent[] {
  if (sim.status !== 'running') return []
  const events: SimEvent[] = []
  sim.tick++

  sim.stations.forEach((s, i) => advance(sim, s, i, events))
  for (const i of sim.order) pull(sim, i, events)

  const { docks } = sim.level
  const pause = sim.level.sources.some((s) => !isOn(s.rhythm, sim.tick)) || docks.some((d) => !isOn(d.rhythm, sim.tick))
  if (pause || sim.stations.some((s) => isDown(sim, s))) {
    // Standing still during a planned pause is not being stuck.
    sim.lastChange = sim.tick
  }
  if (sim.level.why) watchQueue(sim)
  if (sim.status === 'running' && !sim.level.endless) {
    if (docks.every((d, i) => sim.delivered[i] >= d.perMinute)) sim.status = 'met'
    else if (sim.clockStart !== null && sim.tick - sim.clockStart >= MINUTE) sim.status = 'short'
    else if (sim.clockStart === null && sim.tick >= NO_ARRIVAL_AFTER) sim.status = 'stuck'
    else if (sim.tick - sim.lastChange >= STUCK_AFTER) sim.status = 'stuck'
  }
  if (sim.status !== 'running') events.push({ type: 'end', status: sim.status })
  return events
}

/** Keeps the fullest picture of what waited between the machine and the dock while no truck was there. */
function watchQueue(sim: Sim) {
  if (sim.level.docks.every((d) => isOn(d.rhythm, sim.tick))) return
  const behind = new Set<number>()
  const todo = sim.stations.flatMap((s) => (s.piece.type === sim.level.why!.type ? s.exits.map((e) => e.to) : []))
  while (todo.length) {
    const i = todo.pop()!
    if (behind.has(i) || sim.stations[i].piece.type === 'dock') continue
    behind.add(i)
    todo.push(...sim.stations[i].exits.map((e) => e.to))
  }
  const full = [...behind].map((i) => sim.stations[i]).filter((s) => s.part)
  const count = full.reduce((n, s) => n + 1 + s.queue.length, 0)
  if (count > sim.waited.count) sim.waited = { count, cells: full.map((s) => ({ x: s.piece.x, z: s.piece.z, n: 1 + s.queue.length })) }
}

function advance(sim: Sim, s: Station, i: number, events: SimEvent[]) {
  const { type } = s.piece
  for (const q of s.queue) if (q.t < s.cycle) q.t++
  const waits = !s.part || (type === 'assembler' && !s.lid && s.part.shape !== 'crate')
  s.empty = s.part ? 0 : s.empty + 1
  s.age++
  s.lidAge++
  s.halted = isDown(sim, s)
  if (s.halted) {
    if (s.started) s.down++
    return
  }
  if (waits) {
    if (s.started) s.idle++
    return
  }
  if (s.t >= s.cycle) {
    s.blocked++
    return
  }
  if (type === 'source' && !isOn(sim.level.sources[s.piece.slot ?? 0].rhythm, sim.tick)) {
    s.idle++
    return
  }
  s.t++
  s.busy++
  sim.lastChange = sim.tick
  const part = s.part!
  const at = (share: number) => s.t === Math.round(s.cycle * share)
  if (type === 'press' && at(PRESS_HIT)) {
    const flat = part.shape === 'sheet'
    s[flat ? 'changed' : 'repeats']++
    const worn = sim.level.wornPress
    if (flat) s.made++
    if (flat && worn && s.made % worn === 0) events.push({ type: 'miss', station: i })
    else {
      if (flat) part.shape = 'box'
      events.push({ type: 'hit', station: i })
    }
  } else if (type === 'painter' && at(PAINT_AT)) {
    s[part.paint === 'blue' && part.lid !== 'none' ? 'repeats' : 'changed']++
    part.paint = 'blue'
    if (part.lid) part.lid = 'blue'
    events.push({ type: 'paint', station: i })
  } else if (type === 'assembler' && at(JOIN_AT)) events.push({ type: 'join', station: i })
  else if (type === 'assembler' && at(1)) {
    s.part = {
      id: part.id,
      shape: 'crate',
      paint: part.paint,
      lid: s.lid!.paint,
      ...((part.cracked || s.lid!.cracked) && { cracked: true }),
    }
    s.lid = null
  } else if (type === 'scanner' && at(0.5)) events.push({ type: part.cracked ? 'crack' : 'pass', station: i })
  else if (type === 'bin' && at(1)) {
    s.part = null
    sim.scrapped++
    events.push({ type: 'scrap', station: i })
  } else if (type === 'dock' && at(1)) events.push(receive(sim, s, i))
}

const matches = (a: PartKind, b: PartKind) => a.shape === b.shape && a.paint === b.paint && (a.shape !== 'crate' || a.lid === b.lid)

function receive(sim: Sim, dock: Station, i: number): SimEvent {
  const part = dock.part!
  const slot = dock.piece.slot ?? 0
  dock.part = null
  if (!part.cracked && matches(part, sim.level.docks[slot].wants)) {
    return { type: 'accept', station: i, count: ++sim.delivered[slot] }
  }
  const seen = sim.rejected.find((r) => r.dock === slot && matches(r.part, part) && !!r.part.cracked === !!part.cracked)
  if (seen) seen.count++
  else sim.rejected.push({ dock: slot, part, count: 1 })
  // The customer must never get a cracked part. That ends the run.
  if (part.cracked) sim.status = 'spoiled'
  return { type: 'reject', station: i }
}

/** A station with room takes a finished part from a neighbour. Neighbours take turns. */
function pull(sim: Sim, i: number, events: SimEvent[]) {
  const taker = sim.stations[i]
  const n = taker.givers.length
  // An assembler may take a box and a lid in the same step.
  for (let round = taker.piece.type === 'assembler' ? 2 : 1; round > 0; round--) {
    let took = false
    for (let k = 1; k <= n && !took; k++) {
      const slot = (taker.lastGiver + k) % n
      const giver = sim.stations[taker.givers[slot]]
      if (!isDone(giver) || isDown(sim, giver) || !hasRoom(sim, taker, giver.part!)) continue
      const exit = nextExit(sim, giver)
      if (exit < 0 || giver.exits[exit].to !== i) continue
      hand(sim, giver, taker, exit)
      taker.lastGiver = slot
      if (taker.piece.type === 'arm') events.push({ type: 'lift', station: i })
      took = true
    }
    if (!took) return
  }
}

function hand(sim: Sim, giver: Station, taker: Station, exit: number) {
  const part = giver.part!
  const { dir, lift } = giver.exits[exit]
  const entry: Entry = lift && taker.piece.type !== 'arm' ? 'lift' : giver.piece.type === 'source' ? 'source' : 'roll'
  if (taker.piece.type === 'buffer' && taker.part) taker.queue.push({ part, t: 0 })
  else if (taker.piece.type === 'assembler' && part.shape === 'sheet') {
    taker.lid = part
    taker.lidAge = 0
    taker.lidFrom = dir
    taker.lidEntry = entry
  } else {
    taker.part = part
    taker.t = 0
    taker.age = 0
    taker.rested = taker.empty
    taker.from = dir
    taker.entry = entry
    taker.arrivedPainted = part.paint !== 'none'
  }
  taker.started = true

  giver.lastExit = exit
  giver.part = null
  if (giver.piece.type === 'source') refill(sim, giver)
  const next = giver.queue.shift()
  if (next) {
    giver.part = next.part
    giver.t = next.t
    giver.age = 0
  }
  if (taker.piece.type === 'dock' && sim.clockStart === null) sim.clockStart = sim.tick
  sim.lastChange = sim.tick
}

/** A piece with several outlets uses them in turn and skips one that is full. */
function nextExit(sim: Sim, s: Station): number {
  const n = s.exits.length
  const way = wayOf(sim, s)
  for (let k = 1; k <= n; k++) {
    const e = (s.lastExit + k) % n
    if (fits(way, s.exits[e].way) && hasRoom(sim, sim.stations[s.exits[e].to], s.part!)) return e
  }
  return -1
}

/** The direction the part in this station will leave in, for turning it the right way beforehand. */
export function wayOutOf(sim: Sim, s: Station): Dir {
  const n = s.exits.length
  const way = s.part ? wayOf(sim, s) : 'front'
  for (let k = 1; k <= n; k++) {
    const e = s.exits[(s.lastExit + k + n) % n]
    if (fits(way, e.way)) return e.dir
  }
  return s.piece.rot
}

/** Whether the finished part in this station has an outlet at all. */
export const hasWayOut = (sim: Sim, s: Station) => s.exits.some((e) => fits(wayOf(sim, s), e.way))

export const busyShare = (s: Station) => {
  const total = s.busy + s.blocked + s.idle + s.down
  return total === 0 ? 0 : s.busy / total
}

export function runToEnd(level: Level, placed: Piece[]): Sim {
  const sim = createSim(level, placed)
  while (sim.status === 'running') step(sim)
  return sim
}
