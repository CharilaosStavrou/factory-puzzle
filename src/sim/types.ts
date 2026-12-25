/** Travel directions on the grid: 0 = +x, 1 = +z, 2 = -x, 3 = -z. */
export type Dir = 0 | 1 | 2 | 3
export type PieceType = 'source' | 'belt' | 'press' | 'painter' | 'dock'

export interface Cell {
  x: number
  z: number
}

/** `x, z` is the cell where parts enter. Longer machines extend from there along `rot`. */
export interface Piece {
  id: number
  type: PieceType
  x: number
  z: number
  rot: Dir
}

export type Shape = 'sheet' | 'box'
export type Paint = 'none' | 'blue'

export interface PartKind {
  shape: Shape
  paint: Paint
}

export interface Order extends PartKind {
  perMinute: number
}

export interface Board {
  cols: number
  rows: number
}

export interface Level {
  id: string
  name: string
  board: Board
  /** The fixed pieces: source and dock. The player cannot move or delete them. */
  fixed: Piece[]
  /** What the source hands out. */
  supply: PartKind
  order: Order
  budget: number
  area: number
  tray: PieceType[]
  /** The real-world idea, named only once the star in `ideaAfter` is earned. */
  idea: { name: string; text: string }
  ideaAfter: Star
}

export type Star = 'order' | 'budget' | 'area'
export const STARS: Star[] = ['order', 'budget', 'area']
