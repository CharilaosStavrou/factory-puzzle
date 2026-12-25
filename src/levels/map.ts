import { same } from '../sim/grid'
import type { Cell, Dir, Level, Piece, PieceType } from '../sim/types'

const ARROWS = '>v<^'
const LETTERS: Record<string, PieceType> = { P: 'press', C: 'painter', A: 'arm', Q: 'buffer', J: 'assembler', K: 'scanner', Z: 'sorter' }

/**
 * Reads a floor drawn as text, one word per tile. A belt is an arrow. A machine is a letter and an
 * arrow: Press, Coat (painter, whose far half is `=`), Arm, Queue (buffer), Join (assembler),
 * checK (scanner) and Z for the sorter. `S` and `T` are sources, `X` and `Y` docks, `B` the scrap
 * bin, `#` marked aisle and `.` an empty tile.
 */
export function readMap(rows: string[], firstId = 1): { pieces: Piece[]; aisles: Cell[]; cols: number } {
  const pieces: Piece[] = []
  const aisles: Cell[] = []
  let id = firstId
  const grid = rows.map((r) => r.trim().split(/\s+/))
  grid.forEach((row, z) => {
    if (row.length !== grid[0].length) throw new Error(`Row ${z} has ${row.length} tiles instead of ${grid[0].length}`)
    row.forEach((word, x) => {
      const add = (type: PieceType, rot: number, slot?: number) =>
        pieces.push({ id: id++, type, x, z, rot: rot as Dir, ...(slot !== undefined && { slot }) })
      if (word === '.' || word === '=') return
      if (word === '#') aisles.push({ x, z })
      else if (word === 'S' || word === 'T') add('source', 0, word === 'S' ? 0 : 1)
      else if (word === 'X' || word === 'Y') add('dock', 0, word === 'X' ? 0 : 1)
      else if (word === 'B') add('bin', 0)
      else if (word.length === 1 && ARROWS.includes(word)) add('belt', ARROWS.indexOf(word))
      else if (word.length === 2 && LETTERS[word[0]] && ARROWS.includes(word[1])) add(LETTERS[word[0]], ARROWS.indexOf(word[1]))
      else throw new Error(`Unknown tile "${word}" at ${x},${z}`)
    })
  })
  return { pieces, aisles, cols: grid[0].length }
}

/** The pieces of a drawn solution that the player has to place. The building must match the level. */
export function placedOn(level: Level, rows: string[], firstId = 1): Piece[] {
  const { pieces, aisles } = readMap(rows, firstId)
  const isBuilding = (p: Piece) => level.fixed.some((f) => f.type === p.type && same(f, p) && f.rot === p.rot && f.slot === p.slot)
  const building = pieces.filter(isBuilding)
  if (building.length !== level.fixed.length) throw new Error(`${level.name}: the building does not match the level`)
  if (aisles.length !== level.aisles.length || !aisles.every((a) => level.aisles.some((b) => same(a, b))))
    throw new Error(`${level.name}: the aisles do not match`)
  return pieces.filter((p) => !isBuilding(p))
}
