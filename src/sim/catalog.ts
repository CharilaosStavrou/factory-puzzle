import type { PieceType } from './types'

/** Simulation steps per factory second. Every duration below is a whole number of steps. */
export const TICKS = 20

export interface Spec {
  name: string
  plural: string
  price: number
  /** Footprint along the travel direction, in tiles. */
  length: number
  /** Steps a part spends inside, which is also the shortest gap between two parts. */
  cycle: number
}

export const CATALOG: Record<PieceType, Spec> = {
  source: { name: 'source', plural: 'sources', price: 0, length: 1, cycle: 2 * TICKS },
  belt: { name: 'belt', plural: 'belts', price: 10, length: 1, cycle: TICKS },
  press: { name: 'press', plural: 'presses', price: 150, length: 1, cycle: 2.5 * TICKS },
  painter: { name: 'painter', plural: 'painters', price: 200, length: 2, cycle: 5 * TICKS },
  dock: { name: 'dock', plural: 'docks', price: 0, length: 1, cycle: TICKS / 2 },
}

/** Fraction of the press cycle at which the ram lands. */
export const PRESS_HIT = 0.5
/** Fraction of the painter cycle at which the middle of the part passes the spray. */
export const PAINT_AT = 0.5
