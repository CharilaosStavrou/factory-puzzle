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

const spec = (name: string, price: number, seconds: number, length = 1, plural = `${name}s`): Spec => ({
  name,
  plural,
  price,
  length,
  cycle: seconds * TICKS,
})

export const CATALOG: Record<PieceType, Spec> = {
  source: spec('source', 0, 2),
  dock: spec('dock', 0, 0.5),
  bin: spec('scrap bin', 0, 0.5),
  belt: spec('belt', 10, 1),
  press: spec('press', 150, 2.5, 1, 'presses'),
  painter: spec('painter', 200, 5, 2),
  arm: spec('robot arm', 50, 2),
  buffer: spec('buffer', 60, 1),
  assembler: spec('assembler', 180, 3),
  scanner: spec('scanner', 120, 2),
  sorter: spec('sorter', 80, 1),
}

/** Extra steps an arm needs for every aisle tile it reaches across, after the first one. */
export const WIDE = 2 * TICKS
/** An arm reaches across at most this many aisle tiles. */
export const MAX_REACH = 2

/** Parts a buffer holds. Everything else holds one. */
export const BUFFER_SIZE = 6

/** Fraction of the press cycle at which the ram lands. */
export const PRESS_HIT = 0.5
/** Fraction of the painter cycle at which the middle of the part passes the spray. */
export const PAINT_AT = 0.5
/** Fraction of the assembler cycle at which the lid meets the box. */
export const JOIN_AT = 0.55

/** Machines that work on parts and can be the slowest step. */
export const MACHINES: PieceType[] = ['press', 'painter', 'arm', 'assembler', 'scanner', 'sorter']
