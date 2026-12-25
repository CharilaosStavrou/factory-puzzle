import { CATALOG } from './catalog'
import type { Board, Cell, Dir, Piece, PieceType } from './types'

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

export const isFixed = (p: Pick<Piece, 'type'>) => p.type === 'source' || p.type === 'dock'

/** Whether `p` lets in a part that crosses into `cell` while travelling in direction `d`. */
export function accepts(p: Piece, cell: Cell, d: Dir): boolean {
  switch (p.type) {
    case 'source':
      return false
    case 'dock':
      return true
    case 'belt':
      return d !== opposite(p.rot)
    default:
      return d === p.rot && same(cell, p)
  }
}

export interface Exit {
  dir: Dir
  to: Piece
}

/** Every place a finished part could go next. Only the source has more than one side. */
export function exitsOf(p: Piece, at: (c: Cell) => Piece | undefined): Exit[] {
  if (p.type === 'dock') return []
  const dirs: Dir[] = p.type === 'source' ? [p.rot, turn(p.rot, 1), turn(p.rot, 2), turn(p.rot, 3)] : [p.rot]
  const last = cellsOf(p).at(-1)!
  const out: Exit[] = []
  for (const dir of dirs) {
    const cell = ahead(last, dir)
    const to = at(cell)
    if (to && to !== p && accepts(to, cell, dir)) out.push({ dir, to })
  }
  return out
}

/** Index pieces by cell, so lookups do not scan the list. */
export function indexCells(pieces: Piece[]): (c: Cell) => Piece | undefined {
  const map = new Map<string, Piece>()
  for (const p of pieces) for (const c of cellsOf(p)) map.set(`${c.x},${c.z}`, p)
  return (c) => map.get(`${c.x},${c.z}`)
}

export type PlaceProblem = 'outside' | 'taken'

/** Machines may be dropped on belts, which they replace. They may not cover other machines. */
export function placeProblem(
  board: Board,
  pieces: Piece[],
  p: Pick<Piece, 'type' | 'x' | 'z' | 'rot'>,
  ignoreId?: number,
): PlaceProblem | null {
  for (const c of cellsOf(p)) {
    if (!inside(board, c)) return 'outside'
    const there = pieceAt(pieces, c)
    if (there && there.id !== ignoreId && there.type !== 'belt') return 'taken'
  }
  return null
}

export const costOf = (pieces: Piece[]) => pieces.reduce((n, p) => n + CATALOG[p.type].price, 0)

/** Floor area in tiles. The source and the dock belong to the building, so they are free. */
export const areaOf = (pieces: Piece[]) => pieces.reduce((n, p) => n + (isFixed(p) ? 0 : CATALOG[p.type].length), 0)

/** The direction a machine dropped here should face so that it joins the line around it. */
export function suggestRot(pieces: Piece[], type: PieceType, cell: Cell, fallback: Dir): Dir {
  const under = pieceAt(pieces, cell)
  if (under?.type === 'belt') return under.rot
  for (const d of [fallback, turn(fallback, 1), turn(fallback, 3), turn(fallback, 2)]) {
    const from = pieceAt(pieces, ahead(cell, opposite(d)))
    if (!from) continue
    if (from.type === 'source') return d
    if (from.type !== 'dock' && from.rot === d && same(cellsOf(from).at(-1)!, ahead(cell, opposite(d)))) return d
  }
  if (type !== 'belt') return fallback
  for (const d of [0, 1, 2, 3] as Dir[]) {
    const to = pieceAt(pieces, ahead(cell, d))
    if (to && to.type !== 'source' && accepts(to, ahead(cell, d), d)) return d
  }
  return fallback
}
