import { CATALOG, MAX_REACH, WIDE } from './catalog'
import type { Board, Cell, Dir, Level, Piece, PieceType } from './types'

export const STEP: Record<Dir, Cell> = {
  0: { x: 1, z: 0 },
  1: { x: 0, z: 1 },
  2: { x: -1, z: 0 },
  3: { x: 0, z: -1 },
}

export const turn = (d: Dir, by = 1): Dir => ((((d + by) % 4) + 4) % 4) as Dir
export const opposite = (d: Dir): Dir => turn(d, 2)
export const ahead = (c: Cell, d: Dir, n = 1): Cell => ({ x: c.x + STEP[d].x * n, z: c.z + STEP[d].z * n })
export const same = (a: Cell, b: Cell) => a.x === b.x && a.z === b.z
export const inside = (b: Board, c: Cell) => c.x >= 0 && c.z >= 0 && c.x < b.cols && c.z < b.rows

/** Direction from one cell to a neighbouring cell, or null if they do not share an edge. */
export function dirBetween(a: Cell, b: Cell): Dir | null {
  for (const d of [0, 1, 2, 3] as Dir[]) if (same(ahead(a, d), b)) return d
  return null
}

export function cellsOf(p: Pick<Piece, 'type' | 'x' | 'z' | 'rot'>): Cell[] {
  return Array.from({ length: CATALOG[p.type].length }, (_, i) => ahead(p, p.rot, i))
}

export const pieceAt = (pieces: Piece[], c: Cell): Piece | undefined => pieces.find((p) => cellsOf(p).some((q) => same(q, c)))

export const isFixed = (p: Pick<Piece, 'id'>) => p.id < 0

export type Lookup = (c: Cell) => Piece | undefined

/** Index pieces by cell, so lookups do not scan the list. */
export function indexCells(pieces: Piece[]): Lookup {
  const map = new Map<string, Piece>()
  for (const p of pieces) for (const c of cellsOf(p)) map.set(`${c.x},${c.z}`, p)
  return (c) => map.get(`${c.x},${c.z}`)
}

/** Whether a belt or machine may push a part into `p`, crossing into `cell` in direction `d`. */
export function accepts(p: Piece, cell: Cell, d: Dir): boolean {
  switch (p.type) {
    case 'source':
    case 'arm':
      return false
    case 'dock':
    case 'bin':
      return true
    case 'belt':
    case 'assembler':
      return d !== opposite(p.rot)
    default:
      return d === p.rot && same(cell, p)
  }
}

/** `front` and `side` matter only for scanners and sorters, which choose by part. */
export type Way = 'any' | 'front' | 'side'

export interface Exit {
  dir: Dir
  to: Piece
  way: Way
  /** An arm carries the part, so it lands in the middle instead of rolling in. */
  lift: boolean
}

const choosy = (p: Piece) => p.type === 'scanner' || p.type === 'sorter'

/** The tile an arm works on in direction `d`. It reaches over up to two tiles of marked aisle. */
export const reach = (arm: Cell, d: Dir, aisles: Cell[]): Cell => ahead(arm, d, 1 + gap(arm, d, aisles))

/**
 * Which machine of its type each one is, counted row by row from the top left. The planned stops go by
 * this number. A placed machine that no part can reach is left out, so an idle one cannot shift the plan.
 */
export function numbersOf(links: Map<Piece, { to: Piece }[]>): Map<Piece, number> {
  const fed = new Set([...links.keys()].filter(isFixed))
  for (const p of fed) for (const { to } of links.get(p) ?? []) fed.add(to)
  const out = new Map<Piece, number>()
  const count: Partial<Record<Piece['type'], number>> = {}
  for (const p of [...fed].sort((a, b) => a.z - b.z || a.x - b.x)) {
    const n = count[p.type] ?? 0
    out.set(p, n)
    count[p.type] = n + 1
  }
  return out
}

/** Aisle tiles between an arm and the tile it works on. */
function gap(arm: Cell, d: Dir, aisles: Cell[]) {
  let n = 0
  while (n < MAX_REACH && aisles.some((a) => same(a, ahead(arm, d, n + 1)))) n++
  return n
}

/** Steps an arm needs for one part. A long way takes longer. */
export function armCycle(arm: Cell & { rot: Dir }, aisles: Cell[]) {
  const across = gap(arm, arm.rot, aisles) + gap(arm, opposite(arm.rot), aisles)
  return CATALOG.arm.cycle + Math.max(0, across - 1) * WIDE
}

/** Every place a finished part could go next, for all pieces at once. */
export function linksOf(pieces: Piece[], aisles: Cell[], at: Lookup = indexCells(pieces)): Map<Piece, Exit[]> {
  const out = new Map<Piece, Exit[]>(pieces.map((p) => [p, []]))
  for (const p of pieces) {
    if (p.type === 'dock' || p.type === 'bin' || p.type === 'arm') continue
    const last = cellsOf(p).at(-1)!
    const ports: [Dir, Way][] =
      p.type === 'source'
        ? ([0, 1, 2, 3] as Dir[]).map((d) => [turn(p.rot, d), 'any'])
        : choosy(p)
          ? [
              [p.rot, 'front'],
              [turn(p.rot, 1), 'side'],
              [turn(p.rot, 3), 'side'],
            ]
          : [[p.rot, 'any']]
    for (const [dir, way] of ports) {
      const cell = ahead(last, dir)
      const to = at(cell)
      if (to && to !== p && accepts(to, cell, dir)) out.get(p)!.push({ dir, to, way, lift: false })
    }
  }
  for (const arm of pieces) {
    if (arm.type !== 'arm') continue
    const from = at(reach(arm, opposite(arm.rot), aisles))
    if (from && !['dock', 'bin', 'arm'].includes(from.type)) {
      // Next to a scanner or sorter the arm stands at one of its outlets and gets what comes out there.
      const side = (arm.rot - from.rot + 4) % 4
      const way: Way | null = !choosy(from) ? 'any' : side === 0 ? 'front' : side === 2 ? null : 'side'
      if (way) out.get(from)!.push({ dir: arm.rot, to: arm, way, lift: true })
    }
    const to = at(reach(arm, arm.rot, aisles))
    if (to && to.type !== 'source' && to.type !== 'arm') out.get(arm)!.push({ dir: arm.rot, to, way: 'any', lift: true })
  }
  return out
}

export type PlaceProblem = 'outside' | 'aisle' | 'taken'

/** Machines may be dropped on belts, which they replace. They may not cover other machines. */
export function placeProblem(
  level: Pick<Level, 'board' | 'aisles'>,
  pieces: Piece[],
  p: Pick<Piece, 'type' | 'x' | 'z' | 'rot'>,
  ignoreId?: number,
): PlaceProblem | null {
  for (const c of cellsOf(p)) {
    if (!inside(level.board, c)) return 'outside'
    if (level.aisles.some((a) => same(a, c))) return 'aisle'
    const there = pieceAt(pieces, c)
    if (there && there.id !== ignoreId && (there.type !== 'belt' || isFixed(there))) return 'taken'
  }
  return null
}

const own = (pieces: Piece[]) => pieces.filter((p) => !isFixed(p))

/** What is bolted to the floor belongs to the building, so it costs nothing and takes no floor. */
export const costOf = (pieces: Piece[]) => own(pieces).reduce((n, p) => n + CATALOG[p.type].price, 0)
export const areaOf = (pieces: Piece[]) => own(pieces).reduce((n, p) => n + CATALOG[p.type].length, 0)

/** The direction a machine dropped here should face so that it joins the line around it. */
export function suggestRot(pieces: Piece[], type: PieceType, cell: Cell, fallback: Dir, aisles: Cell[] = []): Dir {
  const under = pieceAt(pieces, cell)
  if (under?.type === 'belt' && type !== 'arm') return under.rot
  const order = [fallback, turn(fallback, 1), turn(fallback, 3), turn(fallback, 2)]
  if (type === 'arm') {
    // Best is a direction with something to pick up and somewhere to put it, then either of the two.
    const score = (d: Dir) => {
      const from = pieceAt(pieces, reach(cell, opposite(d), aisles))
      const to = pieceAt(pieces, reach(cell, d, aisles))
      const gives = from && !['dock', 'bin', 'arm'].includes(from.type) ? (from.type !== 'belt' || from.rot !== opposite(d) ? 2 : 1) : 0
      return gives + (to && !['source', 'arm'].includes(to.type) ? 1.5 : 0)
    }
    return order.reduce((best, d) => (score(d) > score(best) ? d : best))
  }
  for (const d of order) {
    const from = pieceAt(pieces, ahead(cell, opposite(d)))
    if (!from) continue
    if (from.type === 'source') return d
    if (!['dock', 'bin', 'arm'].includes(from.type) && from.rot === d && same(cellsOf(from).at(-1)!, ahead(cell, opposite(d)))) return d
  }
  if (type !== 'belt') return fallback
  for (const d of [0, 1, 2, 3] as Dir[]) {
    const to = pieceAt(pieces, ahead(cell, d))
    if (to && accepts(to, ahead(cell, d), d)) return d
  }
  return fallback
}
