import { LEVELS } from '../levels/levels'
import { ahead, inside, pieceAt } from '../sim/grid'
import type { Cell, Piece, PieceType } from '../sim/types'
import { levelOf, shownPieces, type GameState } from './game'

/** The next thing to do, shown as a highlight instead of text. */
export type Hint = { kind: 'path'; cells: Cell[] } | { kind: 'cells' | 'sides'; cells: Cell[] } | { kind: 'tray'; tool: PieceType }

/** The piece a level brings in, if it is new there. */
export const newPieceOf = (index: number): PieceType | null =>
  LEVELS[index]?.tray.find((t) => t !== 'belt' && !LEVELS.slice(0, index).some((l) => l.tray.includes(t))) ?? null

/**
 * Level 1 shows the first belt and the first machine, and then leaves the player alone. Later levels
 * only let a new piece glow in the tray until it has been used once.
 *
 * Level 2 asks for something nobody can guess: that the source hands out parts on every side. After a
 * failed run its free sides glow until one of them is used.
 */
export function nextHint(s: GameState): Hint | null {
  const fresh = newPieceOf(s.levelIndex)
  if (s.mode !== 'build' || !fresh) return null
  const placed = shownPieces(s)
  if (s.tries > 0 && levelOf(s).id === 'wet-paint') return freeSides(s, placed)
  if (placed.some((p) => p.type === fresh)) return null
  if (s.levelIndex > 0) return s.tool === fresh || s.tries > 0 ? null : { kind: 'tray', tool: fresh }

  const source = levelOf(s).fixed.find((p) => p.type === 'source')!
  const belts = placed.filter((p) => p.type === 'belt')
  if (belts.length === 0) return { kind: 'path', cells: [source, ahead(source, 0)] }
  if (s.tool !== fresh) return { kind: 'tray', tool: fresh }
  const last = belts.at(-1)!
  return { kind: 'cells', cells: belts.length > 1 ? belts.slice(1) : [ahead(last, last.rot)] }
}

function freeSides(s: GameState, placed: Piece[]): Hint | null {
  const { board, fixed } = levelOf(s)
  const source = fixed.find((p) => p.type === 'source')!
  const sides = ([0, 1, 2, 3] as const).map((dir) => ahead(source, dir)).filter((c) => inside(board, c))
  const free = sides.filter((c) => !pieceAt(placed, c))
  return sides.length - free.length > 1 || s.tool === 'erase' ? null : { kind: 'sides', cells: free }
}
