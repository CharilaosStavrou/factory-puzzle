import { accepts, ahead, dirBetween, indexCells, inside, opposite, same, suggestRot, turn } from './grid'
import type { Board, Cell, Dir, Piece } from './types'

/** Extends a drawn path to `to`, one tile at a time. Going back over the path shortens it. */
export function extendPath(path: Cell[], to: Cell, board: Board): Cell[] {
  if (!inside(board, to)) return path
  const out = [...path]
  for (let guard = 0; guard < 200; guard++) {
    const cur = out.at(-1)!
    if (same(cur, to)) break
    const dx = to.x - cur.x
    const dz = to.z - cur.z
    const next = Math.abs(dx) >= Math.abs(dz) ? { x: cur.x + Math.sign(dx), z: cur.z } : { x: cur.x, z: cur.z + Math.sign(dz) }
    const seen = out.findIndex((c) => same(c, next))
    if (seen >= 0) out.length = seen + 1
    else out.push(next)
  }
  return out
}

/** Lays belts along a path. Machines on the way are left alone; belts are turned to follow it. */
export function layBelts(pieces: Piece[], path: Cell[], firstId: number, fallback: Dir): Piece[] {
  let out = pieces
  let id = firstId
  const at = indexCells(pieces)
  path.forEach((cell, i) => {
    const there = at(cell)
    if (there && there.type !== 'belt') return
    const next = path[i + 1]
    const prev = path[i - 1]
    let rot: Dir
    if (next) rot = dirBetween(cell, next)!
    else if (prev) {
      rot = dirBetween(prev, cell)!
      // Ending on a belt means joining it, unless it runs straight at us.
      if (there && there.rot !== opposite(rot)) return
      rot = settleEnd(at, cell, rot)
    } else rot = there ? there.rot : suggestRot(pieces, 'belt', cell, fallback)
    if (there) {
      if (there.rot !== rot) out = out.map((p) => (p.id === there.id ? { ...p, rot } : p))
    } else out = [...out, { id: id++, type: 'belt', x: cell.x, z: cell.z, rot }]
  })
  return out
}

/** If the last belt would point past a dock right beside it, turn it to face the dock. */
function settleEnd(at: (c: Cell) => Piece | undefined, cell: Cell, rot: Dir): Dir {
  const front = at(ahead(cell, rot))
  if (front && accepts(front, ahead(cell, rot), rot)) return rot
  for (const d of [turn(rot, 1), turn(rot, 3)]) if (at(ahead(cell, d))?.type === 'dock') return d
  return rot
}
