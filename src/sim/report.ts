import { CATALOG, MACHINES, TICKS } from './catalog'
import { ahead, areaOf, cellsOf, costOf, indexCells, inside, reach } from './grid'
import { busyShare, createSim, hasWayOut, isDone, step, STUCK_AFTER, type Sim, type Station } from './sim'
import type { Cell, Level, PartKind, Piece, Star } from './types'

export interface Report {
  status: 'met' | 'short' | 'stuck' | 'spoiled'
  /** Accepted parts for each dock. */
  delivered: number[]
  cost: number
  area: number
  stars: Record<Star, boolean>
  /** One plain sentence on what limited the line. */
  sentence: string
  /** Pieces the sentence is about, so the board can point at them. */
  focus: number[]
  /** The kind of trouble, shown as an icon above those pieces. */
  icon: 'slow' | 'stop' | 'wrong'
  /** Why the winning spot works: what waited where, for levels that ask for it. */
  why: { text: string; count: number; cells: (Cell & { n: number })[] } | null
}

/** The budget and floor stars only count on a run that meets the order. */
export function makeReport(sim: Sim, placed: Piece[]): Report {
  const { level } = sim
  const met = sim.status === 'met'
  const cost = costOf(placed)
  const area = areaOf(placed)
  const told = explain(sim)
  const { sentence, focus } = told
  const busyAll = !told.idle && focus.length > 0 && focus.every((id) => loadOf(sim.stations.find((s) => s.piece.id === id)!) >= 0.9)
  return {
    status: sim.status as Report['status'],
    delivered: [...sim.delivered],
    cost,
    area,
    stars: { order: met, budget: met && cost <= level.budget, area: met && area <= level.area },
    sentence,
    focus,
    icon: sim.rejected.length ? 'wrong' : busyAll ? 'slow' : 'stop',
    why: met && level.why && sim.waited.count > 0 ? { text: level.why.text.replace('{n}', String(sim.waited.count)), ...sim.waited } : null,
  }
}

export interface Forecast {
  report: Report
  /** The step at which a failing run has shown enough to be told, or null for a run that succeeds. */
  tellAt: number | null
}

/** Seconds after the first delivery that show the queue and the glow before the verdict comes. */
const SHOW = 5 * TICKS

/**
 * Runs the whole minute at once. The line is deterministic, so this is not a guess: a run that fails
 * here fails on the floor too, and the player does not have to wait for it.
 */
export function forecast(level: Level, placed: Piece[]): Forecast {
  const sim = createSim(level, placed)
  while (sim.status === 'running') step(sim)
  const report = makeReport(sim, placed)
  if (sim.status === 'met') return { report, tellAt: null }
  const seen = sim.status === 'short' ? sim.clockStart! + SHOW : sim.status === 'stuck' ? sim.tick - STUCK_AFTER + TICKS : sim.tick
  return { report, tellAt: Math.min(sim.tick, seen) }
}

export const judge = (level: Level, placed: Piece[]) => forecast(level, placed).report

const percent = (x: number) => `${Math.round(x * 100)}%`
const COUNT = ['no', 'one', 'both', 'all three', 'all four', 'all five', 'all six']
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const group = (list: Station[]) => {
  const { name, plural } = CATALOG[list[0].piece.type]
  return list.length === 1 ? `the ${name}` : `${COUNT[list.length] ?? `all ${list.length}`} ${plural}`
}
const was = (n: number) => (n === 1 ? 'was' : 'were')

/** For example "blue boxes" or "a plain crate". */
export function describe(p: PartKind, many = true) {
  const color =
    p.shape === 'crate' && p.paint !== p.lid ? (p.lid === 'blue' ? 'blue-lidded' : 'half blue') : p.paint === 'none' ? 'plain' : p.paint
  const word = many ? { sheet: 'sheets', box: 'boxes', crate: 'crates' }[p.shape] : p.shape
  return `${many ? '' : 'a '}${color} ${word}`
}

const idsOf = (list: Station[]) => list.map((s) => s.piece.id)

export function explain(sim: Sim): { sentence: string; focus: number[]; idle?: true } {
  if (sim.status === 'spoiled') {
    const bad = sim.rejected.find((r) => r.part.cracked)!
    return {
      sentence: `A cracked ${bad.part.shape} reached the dock, and the customer sent everything back.`,
      focus: docksOf(sim, bad.dock),
    }
  }
  if (sim.status === 'stuck') return explainStuck(sim)
  if (sim.status !== 'met' && sim.rejected.length) return explainRejects(sim)

  const stuck = sim.status === 'short' && deadEnd(sim)
  if (stuck && feedsFromMachine(sim, stuck)) return explainDeadEnd(sim, stuck)

  // A twin behind its brother looks busy, but it only does finished work again.
  const twin = sim.status !== 'met' && sim.stations.find((s) => s.repeats > 2 && s.changed === 0)
  if (twin && sim.stations.some((s) => s.piece.type === twin.piece.type && s.changed > 0)) {
    const { type } = twin.piece
    return {
      sentence: `The second ${CATALOG[type].name} got parts that were ${type === 'painter' ? 'blue' : 'pressed'} already. Put it beside the first one, not behind it.`,
      focus: [twin.piece.id],
      idle: true,
    }
  }

  const machines = groupMachines(sim)
  if (machines.length === 0) return { sentence: 'The source set the pace of the whole line.', focus: [] }
  const [top, ...rest] = machines
  const focus = idsOf(top.list)
  const n = top.list.length
  const start = `${cap(group(top.list))} ${was(n)} busy ${percent(top.share)} of the time`
  if (top.load >= 0.9 && top.load - top.share > 0.05) {
    // Time lost to planned stops is not idleness: the machine had nothing left to give.
    return { sentence: `${start}, and planned stops took ${top.load > 0.97 ? 'the rest' : 'most of the rest'}.`, focus }
  }
  if (sim.status !== 'met' && top.share >= 0.9 && top.list.some((s) => s.piece.type === 'arm' && s.cycle > CATALOG.arm.cycle)) {
    return { sentence: `${start}, because reaching across the wide aisle takes it twice as long.`, focus }
  }
  if (top.share < 0.9) {
    const idle = top.list.reduce((sum, s) => sum + s.idle - s.blocked, 0) >= 0
    return { sentence: `${start} and ${idle ? 'waited for parts' : 'could not hand parts on'} the rest.`, focus }
  }
  // Only machines that cost real money are worth pointing at for being idle.
  const lazy = rest.filter((g) => CATALOG[g.list[0].piece.type].price >= 150).at(-1)
  if (lazy && lazy.share < 0.75) {
    return { sentence: `${start}, while ${group(lazy.list)} worked only ${percent(lazy.share)} of it.`, focus }
  }
  if (sim.status === 'met') {
    return { sentence: rest.length ? `${start}, and no machine stood around waiting.` : `${start}, and that was just fast enough.`, focus }
  }
  return { sentence: `${start}, so parts piled up in front of ${n === 1 ? 'it' : 'them'}.`, focus }
}

const docksOf = (sim: Sim, slot: number) => idsOf(sim.stations.filter((s) => s.piece.type === 'dock' && (s.piece.slot ?? 0) === slot))

function explainRejects(sim: Sim) {
  const worst = [...sim.rejected].sort((a, b) => b.count - a.count)[0]
  const { wants } = sim.level.docks[worst.dock]
  const n = sim.rejected.filter((r) => r.dock === worst.dock).reduce((sum, r) => sum + r.count, 0)
  const focus = docksOf(sim, worst.dock)
  const { part } = worst
  // Name the missing step if there is one. Otherwise the part simply went to the wrong place.
  const missing: string[] = []
  if (wants.shape !== 'sheet' && part.shape === 'sheet') missing.push('pressed')
  if (wants.shape === 'crate' && part.shape !== 'crate') missing.push('given a lid')
  if (wants.paint === 'blue' && part.paint === 'none') missing.push('painted blue')
  const misplaced = (wants.paint === 'none' && part.paint === 'blue') || (part.shape === 'crate' && wants.shape !== 'crate')
  if (!missing.length || misplaced || sim.level.docks.length > 1) {
    return { sentence: `The dock for ${describe(wants)} turned away ${n} ${n === 1 ? 'part' : 'parts'}, mostly ${describe(part)}.`, focus }
  }
  return { sentence: `The dock turned away ${n} ${n === 1 ? 'part' : 'parts'} that ${was(n)} never ${missing.join(' or ')}.`, focus }
}

/** Share of the time a machine worked or was not allowed to. At 1 it has nothing left to give. */
const loadOf = (s: Station) => {
  const total = s.busy + s.blocked + s.idle + s.down
  return total === 0 ? 0 : (s.busy + s.down) / total
}

/** Machine types that saw parts, busiest first. */
function groupMachines(sim: Sim) {
  const groups = new Map<string, Station[]>()
  for (const s of sim.stations) {
    if (!s.started || !MACHINES.includes(s.piece.type)) continue
    groups.set(s.piece.type, [...(groups.get(s.piece.type) ?? []), s])
  }
  return [...groups.values()]
    .map((list) => {
      const mean = (f: (s: Station) => number) => list.reduce((n, s) => n + f(s), 0) / list.length
      return { list, share: mean(busyShare), load: mean(loadOf) }
    })
    .sort((a, b) => b.load - a.load)
}

function explainStuck(sim: Sim) {
  const cutOff = sim.stations.filter((s) => s.piece.type === 'source' && s.exits.length === 0)
  if (cutOff.length) return { sentence: 'Nothing left the source, because no belt starts next to it.', focus: idsOf(cutOff) }
  const end = deadEnd(sim)
  if (end) return explainDeadEnd(sim, end)
  const waiting = sim.stations.find((s) => s.piece.type === 'assembler' && s.part?.shape !== 'crate' && !!s.part !== !!s.lid)
  if (waiting) {
    const [has, needs] = waiting.part ? ['box', 'sheet'] : ['sheet', 'box']
    const jam = waiting.givers.some((g) => isDone(sim.stations[g]) && sim.stations[g].part!.shape !== needs)
    return {
      sentence: jam
        ? `The assembler needs a ${needs}, but the next part in line is another ${has}.`
        : `The assembler has a ${has} and waits for a ${needs} that never comes.`,
      focus: [waiting.piece.id],
    }
  }
  return { sentence: 'Parts went round in a circle and never reached the dock.', focus: [] }
}

/** A station that holds a finished part and has nowhere to put it. */
const deadEnd = (sim: Sim) => sim.stations.find((s) => isDone(s) && !hasWayOut(sim, s) && !['dock', 'bin'].includes(s.piece.type))

/** Whether a machine sits on this branch. A stray belt beside the source does not slow anything. */
function feedsFromMachine(sim: Sim, s: Station, seen = new Set<Station>()): boolean {
  if (seen.has(s)) return false
  seen.add(s)
  return MACHINES.includes(s.piece.type) || s.givers.some((g) => feedsFromMachine(sim, sim.stations[g], seen))
}

function explainDeadEnd(sim: Sim, end: Station) {
  const at = indexCells(sim.stations.map((s) => s.piece))
  const { piece } = end
  const focus = [piece.id]
  const { name } = CATALOG[piece.type]
  if (piece.type === 'scanner' && end.part!.cracked)
    return { sentence: 'The scanner found a cracked part, but nothing at its side takes it away.', focus }
  if (piece.type === 'sorter' && end.exits.some((e) => e.way === 'front'))
    return { sentence: 'The sorter wants to turn a part off, but its side leads nowhere.', focus }
  if (piece.type === 'arm') {
    const beyond = reach(piece, piece.rot, sim.level.aisles)
    const tooWide = sim.level.aisles.some((a) => a.x === beyond.x && a.z === beyond.z)
    return {
      sentence: tooWide ? 'The robot arm cannot reach across an aisle this wide.' : 'The robot arm holds a part and has nowhere to put it.',
      focus,
    }
  }
  const cell = ahead(cellsOf(piece).at(-1)!, piece.rot)
  const front = at(cell)
  if (front?.type === 'belt') return { sentence: `Parts stopped where this ${name} meets a belt head-on.`, focus }
  if (front?.type === 'arm')
    return { sentence: `Parts stopped at the robot arm, because it does not reach this ${name}.`, focus: [front.id] }
  if (front && front.type !== 'source') {
    const way = front.type === 'assembler' ? 'they cannot enter it from the front' : 'they can only enter it from behind'
    return { sentence: `Parts stopped at the ${CATALOG[front.type].name}, because ${way}.`, focus: [front.id] }
  }
  if (!inside(sim.level.board, cell)) return { sentence: `Parts stopped at the edge of the floor after this ${name}.`, focus }
  if (sim.level.aisles.some((a) => a.x === cell.x && a.z === cell.z))
    return { sentence: `Parts stopped at the aisle after this ${name}.`, focus }
  return { sentence: `Parts stopped here, because this ${name} leads nowhere.`, focus }
}

/**
 * The machines to light up while the line runs: always busy, with parts regularly stuck at the door.
 * Shares since the first part are used instead of the current step, so the light does not flicker.
 */
export function slowest(sim: Sim): number[] {
  return sim.stations.flatMap((s, i) => {
    if (!MACHINES.includes(s.piece.type)) return []
    if (s.busy + s.idle + s.blocked + s.down < s.cycle * 1.5 || loadOf(s) < 0.9) return []
    const queue = s.givers.some((g) => {
      const { busy, blocked, idle } = sim.stations[g]
      return blocked > 0.25 * (busy + blocked + idle)
    })
    return queue ? [i] : []
  })
}
