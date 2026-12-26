import { CATALOG, TICKS } from '../sim/catalog'
import { cellsOf, inside, placeProblem, same } from '../sim/grid'
import { planOf } from '../sim/plan'
import type { Board, Cell, DockSpec, Level, PartKind, Piece, PieceType, SourceSpec, Stop } from '../sim/types'

/** What a player's own level may contain. The editor offers no more, and a link with more is refused. */
export const LIMITS = {
  name: 30,
  cols: [5, 9],
  rows: [3, 6],
  sources: 2,
  docks: 2,
  bins: 2,
  bolted: 8,
  aisles: 18,
  tray: 4,
  kinds: 5,
  stops: 2,
  /** Lines of the plan on show above the floor. */
  planRows: 5,
  every: [TICKS / 2, 10 * TICKS],
  perMinute: [1, 60],
  budget: [10, 5000],
  /** How long a pause, a visit of the truck or a stop may be. */
  span: [2 * TICKS, 60 * TICKS],
} as const

/** Everything about a level that is not a piece on the floor. */
export interface Blueprint {
  name: string
  hall: Level['hall']
  board: Board
  aisles: Cell[]
  tray: PieceType[]
  /** Always two of each. The second one waits until it stands on the floor. */
  sources: [SourceSpec, SourceSpec]
  docks: [DockSpec, DockSpec]
  sortBy: 'blue' | 'box'
  stops: Stop[]
  budget: number
}

/** A blueprint, what is bolted to its floor, and the line that solves it. */
export interface Design {
  plan: Blueprint
  building: Piece[]
  solution: Piece[]
}

export const BOLTABLE: PieceType[] = ['press', 'painter', 'arm', 'buffer', 'assembler', 'scanner', 'sorter']
export const CAN_STOP: PieceType[] = ['press', 'painter', 'arm', 'assembler', 'scanner', 'sorter']

const sheet: PartKind = { shape: 'sheet', paint: 'none' }
const box: PartKind = { shape: 'box', paint: 'none' }

export const FRESH: Blueprint = {
  name: 'My level',
  hall: 0,
  board: { cols: 7, rows: 4 },
  aisles: [],
  tray: ['belt', 'press'],
  sources: [
    { kinds: [sheet], every: 2 * TICKS },
    { kinds: [sheet], every: 2 * TICKS },
  ],
  docks: [
    { wants: box, perMinute: 20 },
    { wants: box, perMinute: 10 },
  ],
  sortBy: 'blue',
  stops: [],
  budget: 300,
}
export const FRESH_BUILDING: Piece[] = [
  { id: 1, type: 'source', x: 0, z: 1, rot: 0, slot: 0 },
  { id: 2, type: 'dock', x: 6, z: 1, rot: 0, slot: 0 },
]

/** A name as plain text: no control characters, nothing that turns the writing direction, 30 characters at most. */
export function cleanName(text: string): string {
  const plain = text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // A letter with many accents stacked on it could grow over the whole screen.
  const calm = plain.replace(/(\p{M}{2})\p{M}+/gu, '$1')
  return [...calm].slice(0, LIMITS.name).join('').trim()
}

const within = (n: number, [low, high]: readonly [number, number]) => Number.isInteger(n) && n >= low && n <= high

/**
 * Checks a whole design, field by field, and says what is wrong in one plain sentence. Null means it
 * is fine. The editor, the autosave and every link go through here. An unfinished design may still lack
 * a name, a source or a dock.
 */
export function problemOf({ plan, building }: Pick<Design, 'plan' | 'building'>, unfinished = false): string | null {
  const { board, aisles, tray, stops } = plan
  if (plan.name !== cleanName(plan.name) || (!plan.name && !unfinished)) return 'The level needs a name.'
  if (![0, 1, 2, 3].includes(plan.hall)) return 'This hall does not exist.'
  if (!within(board.cols, LIMITS.cols) || !within(board.rows, LIMITS.rows)) return 'The floor has the wrong size.'
  if (aisles.length > LIMITS.aisles) return 'There is too much aisle.'
  if (aisles.some((a, i) => !inside(board, a) || aisles.findIndex((b) => same(a, b)) !== i)) return 'The aisle leaves the floor.'

  for (const [i, p] of building.entries()) {
    if (!['source', 'dock', 'bin', ...BOLTABLE].includes(p.type)) return 'Something on the floor does not belong there.'
    if (![0, 1, 2, 3].includes(p.rot)) return 'Something on the floor stands at an odd angle.'
    if (placeProblem(plan, building.slice(0, i), p)) return 'Two things stand on the same tile.'
  }
  const count = (type: PieceType) => building.filter((p) => p.type === type)
  for (const [type, most, word] of [
    ['source', LIMITS.sources, 'source'],
    ['dock', LIMITS.docks, 'dock'],
  ] as const) {
    const all = count(type)
    if (!all.length && !unfinished) return `Put a ${word} on the floor.`
    if (all.length > most || all.some((p) => !all.some((q) => q.slot === all.indexOf(p)))) return `There are too many ${word}s.`
  }
  if (count('bin').length > LIMITS.bins) return 'There are too many scrap bins.'
  if (building.filter((p) => BOLTABLE.includes(p.type)).length > LIMITS.bolted) return 'Too many machines are bolted down.'

  if (!tray.length || tray.length > LIMITS.tray || new Set(tray).size !== tray.length) return `The tray holds up to ${LIMITS.tray} pieces.`
  if (tray[0] !== 'belt' || tray.slice(1).some((t) => !BOLTABLE.includes(t))) return 'The tray holds a piece that cannot be placed.'

  for (const s of plan.sources.slice(0, count('source').length)) {
    if (!s.kinds.length || s.kinds.length > LIMITS.kinds) return 'A source has nothing to give.'
    if (!within(s.every, LIMITS.every)) return 'A source has an odd pace.'
    if (s.rhythm && !(within(s.rhythm.on, LIMITS.span) && within(s.rhythm.off, LIMITS.span))) return 'A source has an odd timetable.'
  }
  for (const d of plan.docks.slice(0, count('dock').length)) {
    if (d.wants.cracked) return 'Nobody orders cracked parts.'
    if (!within(d.perMinute, LIMITS.perMinute)) return 'An order is too large or too small.'
    if (d.rhythm && !(within(d.rhythm.on, LIMITS.span) && within(d.rhythm.off, LIMITS.span))) return 'A truck has an odd timetable.'
  }
  if (!['blue', 'box'].includes(plan.sortBy)) return 'The sorter has an unknown rule.'
  if (stops.length > LIMITS.stops || new Set(stops.map((s) => s.type)).size !== stops.length) return 'There are too many stops.'
  for (const s of stops) {
    if (!CAN_STOP.includes(s.type)) return 'Something stops that never runs.'
    if (!within(s.every, [10 * TICKS, 60 * TICKS]) || !within(s.length, LIMITS.span) || s.length > s.every - TICKS)
      return 'A stop is longer than the time between two stops.'
    if (!within(s.first, [0, 60 * TICKS]) || (s.shift !== 0 && s.shift !== Math.round(s.every / 2))) return 'A stop has an odd timetable.'
  }
  if (!within(plan.budget, LIMITS.budget)) return 'The budget is too large or too small.'
  if (planOf(levelOfDesign(plan, building)).length > LIMITS.planRows) return `The plan has room for ${LIMITS.planRows} lines.`
  return null
}

/** Whether a stored line may stand on this floor, piece by piece. */
export function lineFits({ plan, building, solution }: Design): boolean {
  return solution.every(
    (p, i) =>
      plan.tray.includes(p.type) &&
      [0, 1, 2, 3].includes(p.rot) &&
      cellsOf(p).every((c) => inside(plan.board, c)) &&
      !placeProblem(plan, [...building.map((q) => ({ ...q, id: -1 })), ...solution.slice(0, i).map((q) => ({ ...q, id: -1 }))], p),
  )
}

/** The level a player sees. With a target, price and floor of the author's own line become the ones to beat. */
export function levelOfDesign(plan: Blueprint, building: Piece[], id = 'maker', target?: { cost: number; area: number }): Level {
  const n = (type: PieceType) => building.filter((p) => p.type === type).length
  return {
    id,
    name: plan.name,
    hall: plan.hall,
    board: plan.board,
    aisles: plan.aisles,
    fixed: building.map((p, i) => ({ ...p, id: -1 - i })),
    sources: plan.sources.slice(0, Math.max(1, n('source'))),
    docks: plan.docks.slice(0, Math.max(1, n('dock'))),
    sortBy: plan.sortBy,
    ...(plan.stops.length && { stops: plan.stops }),
    budget: plan.budget,
    area: target?.area ?? plan.board.cols * plan.board.rows,
    par: target ?? { cost: 0, area: 0 },
    tray: plan.tray,
    author: true,
    idea: { name: '', text: '' },
    ideaAfter: 'order',
    hints: { where: { text: '', cells: [] }, idea: '', piece: { text: '', type: 'belt' } },
  }
}

export const priceOf = (type: PieceType) => CATALOG[type].price
