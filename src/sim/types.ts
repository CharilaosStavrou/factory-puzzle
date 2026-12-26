/** Travel directions on the grid: 0 = +x, 1 = +z, 2 = -x, 3 = -z. */
export type Dir = 0 | 1 | 2 | 3
export type PieceType = 'source' | 'dock' | 'bin' | 'belt' | 'press' | 'painter' | 'arm' | 'buffer' | 'assembler' | 'scanner' | 'sorter'

export interface Cell {
  x: number
  z: number
}

/** `x, z` is the cell where parts enter. Longer machines extend from there along `rot`. */
export interface Piece {
  /** Pieces that belong to the building have negative ids. The player cannot move or delete them. */
  id: number
  type: PieceType
  x: number
  z: number
  rot: Dir
  /** Which source or dock of the level this is. */
  slot?: number
}

/** A sheet can be pressed into a box, or serve as the lid that turns a box into a crate. */
export type Shape = 'sheet' | 'box' | 'crate'
export type Paint = 'none' | 'blue'

export interface PartKind {
  shape: Shape
  paint: Paint
  /** Paint on the lid of a crate. */
  lid?: Paint
  cracked?: boolean
}

export interface Board {
  cols: number
  rows: number
}

/** Work and pause, in steps, starting with work. */
export interface Rhythm {
  on: number
  off: number
}

/** A machine that stands still by plan. Every time is counted in steps from the press on Play. */
export interface Stop {
  type: PieceType
  /** Start of the first stop, time between two starts, and how long each one lasts. */
  first: number
  every: number
  length: number
  /** The second machine of this type stops this much later, the third later again. Rows of the plan repeat after `every / shift`. */
  shift: number
}

export interface SourceSpec {
  /** What it hands out, over and over in this order. */
  kinds: PartKind[]
  /** Steps between two parts. */
  every: number
  rhythm?: Rhythm
}

export interface DockSpec {
  wants: PartKind
  perMinute: number
  /** When the truck is there. */
  rhythm?: Rhythm
}

export interface HintText {
  /** Where to look. These tiles light up, and all machines of this type that the player has built. */
  where: { text: string; cells: Cell[]; type?: PieceType }
  /** Which idea to think about. */
  idea: string
  /** Which piece helps. */
  piece: { text: string; type: PieceType }
}

export interface Level {
  id: string
  name: string
  hall: 0 | 1 | 2 | 3
  /** Raised when a level is rebuilt. Old layouts and records are then checked again. */
  rev?: number
  board: Board
  /** Marked floor where nothing may stand. Robot arms reach across it. */
  aisles: Cell[]
  fixed: Piece[]
  sources: SourceSpec[]
  docks: DockSpec[]
  /** What the sorter lets straight through. Everything else turns off. */
  sortBy?: 'blue' | 'box'
  /** An old press in this level leaves every nth sheet flat. */
  wornPress?: number
  /** Planned stops, always shown before the run. */
  stops?: Stop[]
  /** After a win, show the parts that could wait behind this machine. `{n}` is their number. */
  why?: { type: PieceType; text: string }
  /** Set on levels that a player built. The one to beat is then the author. */
  author?: true
  /** The factory behind the start screen never stops. */
  endless?: true
  budget: number
  area: number
  /** The lowest price and the smallest floor among the stored solutions. */
  par: { cost: number; area: number }
  tray: PieceType[]
  /** The real-world idea, named only once the star in `ideaAfter` is earned. */
  idea: { name: string; text: string }
  ideaAfter: Star
  /** What is special here, in a few words. Shown on the display while nothing is picked. */
  note?: string
  hints: HintText
  /** Shown by itself after two tries without the star in `ideaAfter`. */
  nudge?: string
}

export type Star = 'order' | 'budget' | 'area'
export const STARS: Star[] = ['order', 'budget', 'area']
