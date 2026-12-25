import { ahead, exitsOf, indexCells, inside, pieceAt, turn } from '../sim/grid'
import type { Cell, Level, Piece } from '../sim/types'
import { levelOf, shownPieces, type GameState, type Tool } from './game'

/** The next thing to do, shown as a highlight instead of text. */
export type Hint = { kind: 'path'; cells: Cell[] } | { kind: 'cells'; cells: Cell[] } | { kind: 'tray'; tool: Tool } | { kind: 'play' }

/** Whether a part leaving the source can reach the dock. */
export function connected(level: Level, placed: Piece[]): boolean {
  const all = [...level.fixed, ...placed]
  const at = indexCells(all)
  const seen = new Set<Piece>()
  const todo = all.filter((p) => p.type === 'source')
  while (todo.length) {
    const p = todo.pop()!
    if (p.type === 'dock') return true
    if (seen.has(p)) continue
    seen.add(p)
    todo.push(...exitsOf(p, at).map((e) => e.to))
  }
  return false
}

/** Level 1 is guided all the way, level 2 only introduces its new idea, later levels stay silent. */
export function nextHint(s: GameState): Hint | null {
  if (s.mode !== 'build' || s.levelIndex > 1 || s.levelIndex < 0) return null
  const level = levelOf(s)
  const placed = shownPieces(s)
  const source = level.fixed.find((p) => p.type === 'source')!
  const dock = level.fixed.find((p) => p.type === 'dock')!
  const row: Cell[] = Array.from({ length: dock.x - source.x + 1 }, (_, i) => ({ x: source.x + i, z: source.z }))
  const machine: Tool = s.levelIndex === 0 ? 'press' : 'painter'
  const count = placed.filter((p) => p.type === machine).length
  const joined = connected(level, placed)
  const place = (cells: Cell[]): Hint => (s.tool === machine ? { kind: 'cells', cells } : { kind: 'tray', tool: machine })

  if (s.levelIndex === 0) {
    if (!joined) return { kind: 'path', cells: row }
    if (count === 0) return place(placed.filter((p) => p.type === 'belt').slice(1, -1))
    return { kind: 'play' }
  }

  if (count === 0) return place(row.slice(1, 5))
  if (!joined) return { kind: 'path', cells: row }
  if (s.runs === 0) return { kind: 'play' }
  // The first run showed one painter glowing. Point at a second one, then at the source's free side.
  if (s.runs > 1) return null
  const at = indexCells([...level.fixed, ...placed])
  const free = exitsOf(source, at).length > 1 ? null : freeSide(level, placed, source)
  if (count === 1) return place(free ? [1, 2, 3].map((i) => ({ x: free.x + i, z: free.z })) : [])
  return free ? { kind: 'path', cells: [source, free, { x: free.x + 1, z: free.z }] } : null
}

function freeSide(level: Level, placed: Piece[], source: Piece): Cell | null {
  for (const by of [3, 1]) {
    const c = ahead(source, turn(source.rot, by))
    if (inside(level.board, c) && !pieceAt(placed, c)) return c
  }
  return null
}
