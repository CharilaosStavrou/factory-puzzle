import { cellsOf, inside, same } from '../sim/grid'
import type { Cell, Piece, PieceType } from '../sim/types'
import {
  BOLTABLE,
  cleanName,
  FRESH,
  FRESH_BUILDING,
  levelOfDesign,
  LIMITS,
  lineFits,
  problemOf,
  type Blueprint,
  type Design,
} from '../share/blueprint'
import { pack, read, write } from '../share/link'
import { commit, editable, MAKER, mint, open, useGame, type GameState, type Maker } from './game'

/** The editor's own shelf in the browser. It holds one design, finished or not. */
export const MAKER_KEY = 'factory-puzzle-maker'
const { getState: get, setState: set } = useGame

const fresh = (): Design => ({ plan: FRESH, building: FRESH_BUILDING, solution: [] })
const renumber = (pieces: Piece[]) => pieces.map((p) => ({ ...p, id: mint() }))

/** What the player was building last time. Storage is not trusted either: a damaged design starts over. */
function restore(): Design {
  try {
    const design = read(localStorage.getItem(MAKER_KEY) ?? '')
    if (!design || problemOf(design, true)) return fresh()
    return lineFits(design) ? design : { ...design, solution: [] }
  } catch {
    return fresh()
  }
}

/** Both halves of the design, whichever of them is on the bench. */
export function designOf(s: Pick<GameState, 'maker' | 'pieces'>): Design | null {
  const { maker, pieces } = s
  if (!maker) return null
  return maker.stage === 'edit'
    ? { plan: maker.plan, building: pieces, solution: maker.solution }
    : { plan: maker.plan, building: maker.building, solution: pieces }
}

useGame.subscribe((s, prev) => {
  if (s.levelIndex !== MAKER || (s.pieces === prev.pieces && s.maker === prev.maker)) return
  try {
    localStorage.setItem(MAKER_KEY, write(designOf(s)!))
  } catch {
    // A full or closed storage only means that the design is not remembered.
  }
})

const change = (part: Partial<Maker>) => set({ maker: { ...get().maker!, ...part } })
let lastKey = ''
let lastTime = 0

export const maker = {
  open() {
    const { plan, building, solution } = restore()
    const pieces = renumber(building)
    open({
      levelIndex: MAKER,
      maker: {
        plan,
        stage: 'edit',
        level: editable(plan),
        building: [],
        solution: renumber(solution),
        proof: null,
        aside: { past: [], future: [] },
      },
    })
    set({ pieces })
  },

  /**
   * Changes the blueprint. Steps with the same key in quick succession, such as a held button or typed
   * letters, count as one step to undo.
   */
  plan(part: Partial<Blueprint>, key = '') {
    const { past, pieces, maker: m } = get()
    if (!m || m.stage !== 'edit') return
    const now = Date.now()
    const same = key !== '' && key === lastKey && now - lastTime < 1200 && past.length > 0
    ;[lastKey, lastTime] = [key, now]
    commit(pieces, { ...m.plan, ...part })
    if (same) set({ past })
  },

  /** Cuts or adds rows and columns on the far side. What no longer fits is taken off the floor. */
  size(cols: number, rows: number) {
    const { pieces, maker: m } = get()
    const board = { cols, rows }
    const stays = (c: Cell) => inside(board, c)
    const left = pieces.filter((p) => cellsOf(p).every(stays))
    commit(left, { ...m!.plan, board, aisles: m!.plan.aisles.filter(stays) })
  },

  /** Marks a tile as aisle, or clears it. One stroke of the finger is one step to undo. */
  aisle(cell: Cell, on: boolean, first: boolean) {
    const { pieces, past, maker: m } = get()
    const { aisles } = m!.plan
    const has = aisles.some((a) => same(a, cell))
    if (has === on || (on && (aisles.length >= LIMITS.aisles || pieces.some((p) => cellsOf(p).some((c) => same(c, cell)))))) return
    commit(pieces, { ...m!.plan, aisles: on ? [...aisles, cell] : aisles.filter((a) => !same(a, cell)) })
    if (!first && past.length) set({ past })
  },

  /** Bolts the building down and lets the author solve the level. Returns what is still missing. */
  solve(): string | null {
    const { pieces, maker: m, past, future } = get()
    const named = m!.plan.name ? m!.plan : { ...m!.plan, name: cleanName('My level') }
    const problem = problemOf({ plan: named, building: pieces })
    if (problem) return problem
    // A line that was already there is kept as far as it still fits.
    const design: Design = { plan: named, building: pieces, solution: [] }
    for (const p of m!.solution) if (lineFits({ ...design, solution: [...design.solution, p] })) design.solution.push(p)
    change({ plan: named, stage: 'solve', building: pieces, level: levelOfDesign(named, pieces), aside: { past, future }, solution: [] })
    set({ pieces: design.solution, past: m!.aside.past, future: m!.aside.future, selected: null, tool: null, ghost: null, marks: [] })
    return null
  },

  /** Unbolts the building again. The line is kept for the next try. */
  edit() {
    const { pieces, maker: m, past, future } = get()
    if (!m || m.stage === 'edit') return
    set({ mode: 'build', report: null, selected: null, tool: null, ghost: null, draft: null, marks: [] })
    change({ stage: 'edit', building: [], level: editable(m.plan), solution: pieces, aside: { past, future } })
    set({ pieces: m.building, past: m.aside.past, future: m.aside.future })
  },

  /** An empty floor. The old one can be brought back with undo. */
  startOver() {
    commit(renumber(FRESH_BUILDING), FRESH)
    change({ solution: [], aside: { past: [], future: [] } })
  },

  /** The code to share, once the author has solved the level. */
  code(): string | null {
    const { maker: m } = get()
    if (!m?.proof) return null
    const building = m.stage === 'edit' ? get().pieces : m.building
    return pack({ plan: m.plan, building, solution: m.proof.line })
  },
}

/** Whether another piece of this kind may be put on the floor. */
export function roomFor(type: PieceType, pieces: Piece[]): boolean {
  const n = pieces.filter((p) => p.type === type).length
  if (type === 'source') return n < LIMITS.sources
  if (type === 'dock') return n < LIMITS.docks
  if (type === 'bin') return n < LIMITS.bins
  return pieces.filter((p) => BOLTABLE.includes(p.type)).length < LIMITS.bolted
}
