import { CATALOG } from './catalog'
import { ahead, areaOf, cellsOf, costOf, indexCells, inside } from './grid'
import { busyShare, runToEnd, type Sim, type Station } from './sim'
import type { Level, Piece, Star } from './types'

export interface Report {
  status: 'met' | 'short' | 'stuck'
  delivered: number
  cost: number
  area: number
  stars: Record<Star, boolean>
  /** One plain sentence on what limited the line. */
  sentence: string
  /** Pieces the sentence is about, so the board can point at them. */
  focus: number[]
}

/** The budget and floor stars only count on a run that meets the order. */
export function makeReport(sim: Sim, placed: Piece[]): Report {
  const { level } = sim
  const met = sim.status === 'met'
  const cost = costOf(placed)
  const area = areaOf(placed)
  return {
    status: sim.status as Report['status'],
    delivered: sim.delivered,
    cost,
    area,
    stars: { order: met, budget: met && cost <= level.budget, area: met && area <= level.area },
    ...explain(sim),
  }
}

export const judge = (level: Level, placed: Piece[]) => makeReport(runToEnd(level, placed), placed)

const percent = (x: number) => `${Math.round(x * 100)}%`
const COUNT = ['no', 'one', 'both', 'all three', 'all four', 'all five', 'all six']
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const group = (list: Station[]) => {
  const { name, plural } = CATALOG[list[0].piece.type]
  return list.length === 1 ? `the ${name}` : `${COUNT[list.length] ?? `all ${list.length}`} ${plural}`
}
const was = (list: Station[]) => (list.length === 1 ? 'was' : 'were')

export function explain(sim: Sim): { sentence: string; focus: number[] } {
  if (sim.status === 'stuck') return explainStuck(sim)

  const wrong = sim.rejected.reduce((n, r) => n + r.count, 0)
  if (sim.status !== 'met' && wrong > 0) {
    const worst = [...sim.rejected].sort((a, b) => b.count - a.count)[0]
    const need = sim.level.order
    const missing = [worst.part.shape !== need.shape && 'pressed', worst.part.paint !== need.paint && `painted ${need.paint}`].filter(
      Boolean,
    )
    return {
      sentence: `The dock turned away ${wrong} ${wrong === 1 ? 'part' : 'parts'} that ${wrong === 1 ? 'was' : 'were'} never ${missing.join(' or ')}.`,
      focus: sim.stations.filter((s) => s.piece.type === 'dock').map((s) => s.piece.id),
    }
  }

  const stuck = sim.status === 'short' && deadEnd(sim)
  if (stuck && feedsFromMachine(sim, stuck)) return explainDeadEnd(sim, stuck)

  const machines = groupMachines(sim)
  if (machines.length === 0) return { sentence: 'The source set the pace of the whole line.', focus: [] }
  const [top, ...rest] = machines
  const focus = top.list.map((s) => s.piece.id)
  const start = `${cap(group(top.list))} ${was(top.list)} busy ${percent(top.share)} of the time`
  if (top.share < 0.9) {
    const idle = top.list.reduce((n, s) => n + s.idle - s.blocked, 0) >= 0
    return { sentence: `${start} and ${idle ? 'waited for parts' : 'could not hand parts on'} the rest.`, focus }
  }
  const lazy = rest.at(-1)
  if (lazy && lazy.share < 0.75) {
    return { sentence: `${start}, while ${group(lazy.list)} worked only ${percent(lazy.share)} of it.`, focus }
  }
  if (sim.status === 'met') {
    return {
      sentence: rest.length ? `${start}, and no machine stood around waiting.` : `${start}, and that was just fast enough.`,
      focus,
    }
  }
  return { sentence: `${start}, so parts piled up in front of ${top.list.length === 1 ? 'it' : 'them'}.`, focus }
}

/** Machine types that saw parts, busiest first. */
function groupMachines(sim: Sim) {
  const groups = new Map<string, Station[]>()
  for (const s of sim.stations) {
    if (!s.started || !['press', 'painter'].includes(s.piece.type)) continue
    groups.set(s.piece.type, [...(groups.get(s.piece.type) ?? []), s])
  }
  return [...groups.values()]
    .map((list) => ({ list, share: list.reduce((n, s) => n + busyShare(s), 0) / list.length }))
    .sort((a, b) => b.share - a.share)
}

function explainStuck(sim: Sim) {
  const source = sim.stations.find((s) => s.piece.type === 'source')!
  if (source.exits.length === 0) {
    return { sentence: 'Nothing left the source, because no belt starts next to it.', focus: [source.piece.id] }
  }
  const end = deadEnd(sim)
  if (!end) return { sentence: 'Parts went round in a circle and never reached the dock.', focus: [] }
  return explainDeadEnd(sim, end)
}

/** A station that holds a finished part and has nowhere to put it. */
const deadEnd = (sim: Sim) => sim.stations.find((s) => s.part && s.t >= s.cycle && s.exits.length === 0 && s.piece.type !== 'dock')

/** Whether a machine sits on this branch. A stray belt beside the source does not slow anything. */
function feedsFromMachine(sim: Sim, s: Station, seen = new Set<Station>()): boolean {
  if (seen.has(s)) return false
  seen.add(s)
  if (s.piece.type === 'press' || s.piece.type === 'painter') return true
  return s.givers.some((g) => feedsFromMachine(sim, sim.stations[g], seen))
}

function explainDeadEnd(sim: Sim, end: Station) {
  const at = indexCells(sim.stations.map((s) => s.piece))
  const { piece } = end
  const cell = ahead(cellsOf(piece).at(-1)!, piece.rot)
  const front = at(cell)
  const name = CATALOG[piece.type].name
  const focus = [piece.id]
  if (front?.type === 'belt') return { sentence: `Parts stopped where this ${name} meets a belt head-on.`, focus }
  if (front && front.type !== 'source') {
    const next = CATALOG[front.type].name
    return { sentence: `Parts stopped at the ${next}, because they can only enter it from behind.`, focus: [front.id] }
  }
  if (!inside(sim.level.board, cell)) return { sentence: `Parts stopped at the edge of the floor after this ${name}.`, focus }
  return { sentence: `Parts stopped here, because this ${name} leads nowhere.`, focus }
}

/**
 * The machines to light up while the line runs: always busy, with parts regularly stuck at the door.
 * Shares since the first part are used instead of the current step, so the light does not flicker.
 */
export function slowest(sim: Sim): number[] {
  return sim.stations.flatMap((s, i) => {
    if (s.piece.type !== 'press' && s.piece.type !== 'painter') return []
    if (s.busy + s.idle + s.blocked < s.cycle * 1.5 || busyShare(s) < 0.9) return []
    const queue = s.givers.some((g) => {
      const { busy, blocked, idle } = sim.stations[g]
      return blocked > 0.25 * (busy + blocked + idle)
    })
    return queue ? [i] : []
  })
}
