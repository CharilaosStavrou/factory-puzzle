import type { Dir, Piece, PieceType } from '../sim/types'

const BELTS = '>v<^'
const PRESSES = 'RDLU'
const PAINTERS = 'rdlu'

/**
 * Reads a line drawn as text, one character per tile. Belts are arrows. Presses are R D L U and
 * painters r d l u, named by the side they face (right, down, left, up). `=` is the far half of a
 * painter, `S` the source, `X` the dock and `.` an empty tile.
 */
export function readMap(rows: string[], firstId = 1): Piece[] {
  const out: Piece[] = []
  let id = firstId
  const add = (type: PieceType, x: number, z: number, rot: number) => out.push({ id: id++, type, x, z, rot: rot as Dir })
  rows.forEach((row, z) =>
    [...row].forEach((ch, x) => {
      if (ch === 'S') add('source', x, z, 0)
      else if (ch === 'X') add('dock', x, z, 0)
      else if (BELTS.includes(ch)) add('belt', x, z, BELTS.indexOf(ch))
      else if (PRESSES.includes(ch)) add('press', x, z, PRESSES.indexOf(ch))
      else if (PAINTERS.includes(ch)) add('painter', x, z, PAINTERS.indexOf(ch))
      else if (ch !== '.' && ch !== '=') throw new Error(`Unknown tile "${ch}" at ${x},${z}`)
    }),
  )
  return out
}
