import { appendFileSync } from 'node:fs'
import { CATALOG, TICKS } from '../src/sim/catalog'
import { accepts, ahead, cellsOf, indexCells, inside, linksOf, reach, same, turn } from '../src/sim/grid'
import type { Cell, Dir, Level, PartKind, Piece, PieceType, Rhythm, SourceSpec, Stop } from '../src/sim/types'
import { check, levelOf, type Plan } from './daily'
import { fastRun } from './fast'
import { int, pick, rng, type Rand } from './random'
import { most } from './search'
import { answerOf } from './shape'

/**
 * Builds daily puzzles from the answer: `node backwards.mjs <seed> <seconds> <file> [recipes...]`. It
 * takes a recipe (which machine feeds which), lays it on a floor, measures what it delivers, and orders
 * a little less than that. `check` from `daily.ts` then treats it like any other idea.
 */
const s = (n: number) => Math.round(n * TICKS)
const sheet: PartKind = { shape: 'sheet', paint: 'none' }
const box: PartKind = { shape: 'box', paint: 'none' }
const blue: PartKind = { shape: 'box', paint: 'blue' }
const blueSheet: PartKind = { shape: 'sheet', paint: 'blue' }
const crate: PartKind = { shape: 'crate', paint: 'none', lid: 'none' }
const bad = (k: PartKind): PartKind => ({ ...k, cracked: true })

interface Recipe {
  theme: Plan['theme']
  /** Which machine feeds which: `S>P P>X`. Numbers tell equal machines apart: `S>P1 S>P2`. */
  graph: string
  sources: (r: Rand) => SourceSpec[]
  /** What each dock wants. How many is measured. */
  wants: PartKind[]
  key: PieceType
  least?: number
  tray: PieceType[]
  sortBy?: 'box'
  truck?: (r: Rand) => Rhythm
  stops?: (r: Rand) => Omit<Stop, 'shift'>
  /** An aisle that every line has to cross. */
  aisle?: boolean
}

const from = (kinds: PartKind[], every: number[], rhythm?: (r: Rand) => Rhythm) => (r: Rand) => [
  { kinds, every: s(pick(r, every)), ...(rhythm && { rhythm: rhythm(r) }) },
]
const two =
  (a: PartKind[], b: PartKind[], every: number[], other = every) =>
  (r: Rand) => {
    const e = int(r, every.length)
    return [
      { kinds: a, every: s(every[e]) },
      { kinds: b, every: s(other[e]) },
    ]
  }
const pause = (r: Rand): Rhythm => ({ on: s(pick(r, [8, 10, 12, 15])), off: s(pick(r, [12, 15, 18, 20, 25])) })
const truck = (r: Rand): Rhythm => ({ on: s(pick(r, [6, 8, 10, 12])), off: s(pick(r, [8, 10, 12, 15])) })
const short = (type: PieceType) => (r: Rand) => {
  const every = pick(r, [30, 36, 40])
  return { type, first: s(pick(r, [10, 15, 20])), every: s(every), length: s(Math.round(every * (0.22 + 0.16 * r()))) }
}
const PCB: PieceType[] = ['belt', 'press', 'painter', 'buffer']

/** Every recipe is a different answer. */
const RECIPES: Record<string, Recipe> = {
  // Joining a lid to a box.
  'lid from two sources': {
    theme: 'crate',
    graph: 'S>J T>J J>X',
    sources: two([sheet], [box], [3, 3.5, 4, 5]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'buffer'],
    truck,
  },
  'lid, one press': {
    theme: 'crate',
    graph: 'S>P P>J S>J J>X',
    sources: from([sheet], [1.25, 1.5, 2]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler'],
  },
  'lid, press on one side': {
    theme: 'crate',
    graph: 'S>P P>J T>J J>X',
    sources: two([sheet], [sheet], [2.5, 3, 4]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler'],
  },
  'lid, then the truck': {
    theme: 'crate',
    graph: 'S>J T>J J>Q Q>X',
    sources: two([sheet], [box], [3, 4]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'buffer'],
    truck,
  },
  'lid, press that stops': {
    theme: 'crate',
    graph: 'S>P P>Q Q>J T>J J>X',
    sources: two([sheet], [sheet], [2, 2.5, 3]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler', 'buffer'],
    stops: short('press'),
  },
  'lid over the aisle': {
    theme: 'crate',
    graph: 'S>J T>J J>A A>X',
    sources: two([sheet], [box], [3, 4]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'arm'],
    aisle: true,
  },
  'lid, two presses': {
    theme: 'crate',
    graph: 'S>P1 S>P2 P1>J P2>J T>J J>X',
    sources: two([sheet], [sheet], [1, 1.25], [2.5, 3]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler'],
  },
  'lid with cracked boxes': {
    theme: 'crate',
    graph: 'S>J T>K K>J K>B J>X',
    sources: two([sheet], [box, bad(box), box, box, box], [3, 4], [2.5, 3]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'scanner'],
  },
  'lid, supply with pauses': {
    theme: 'crate',
    graph: 'S>J T>Q Q>J J>X',
    sources: (r) => [
      { kinds: [sheet], every: s(4) },
      { kinds: [box], every: s(pick(r, [1, 1.5])), rhythm: pause(r) },
    ],
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'buffer'],
  },
  // Press and painter.
  'press, then paint': {
    theme: 'balance',
    graph: 'S>P P>C C>X',
    sources: from([sheet], [3, 4, 5]),
    wants: [blue],
    key: 'painter',
    tray: ['belt', 'press', 'painter'],
    truck: (r) => ({ on: s(pick(r, [12, 15])), off: s(pick(r, [6, 8])) }),
  },
  'paint twice as wide': {
    theme: 'balance',
    graph: 'S>C1 S>C2 C1>P1 C2>P2 P1>X P2>X',
    sources: from([sheet], [1.5, 2]),
    wants: [blue],
    key: 'painter',
    least: 2,
    tray: ['belt', 'press', 'painter'],
  },
  'an arm shares the work': {
    theme: 'balance',
    graph: 'S>P P>C1 P>A A>C2 C1>X C2>X',
    sources: from([sheet], [2, 2.5]),
    wants: [blue],
    key: 'painter',
    least: 2,
    tray: ['belt', 'press', 'painter', 'arm'],
  },
  'three painters, one press': {
    theme: 'balance',
    graph: 'S>C1 S>C2 S>C3 C1>P C2>P C3>P P>X',
    sources: from([sheet], [1, 1.5]),
    wants: [blue],
    key: 'painter',
    least: 2,
    tray: ['belt', 'press', 'painter'],
  },
  'three painters': {
    theme: 'twin',
    graph: 'S>C1 S>C2 S>C3 C1>X C2>X C3>X',
    sources: from([box], [1, 1.5]),
    wants: [blue],
    key: 'painter',
    least: 2,
    tray: ['belt', 'painter'],
  },
  'three presses': {
    theme: 'twin',
    graph: 'S>P1 S>P2 S>P3 P1>X P2>X P3>X',
    sources: from([sheet], [0.75]),
    wants: [box],
    key: 'press',
    least: 2,
    tray: ['belt', 'press'],
  },
  'two sources, two presses': {
    theme: 'twin',
    graph: 'S>P1 T>P2 P1>X P2>X',
    sources: two([sheet], [sheet], [2.5, 3, 4]),
    wants: [box],
    key: 'press',
    least: 2,
    tray: ['belt', 'press', 'buffer'],
    truck,
  },
  'two sources, one press': {
    theme: 'twin',
    graph: 'S>P T>P P>X',
    sources: two([sheet], [sheet], [5, 6]),
    wants: [box],
    key: 'press',
    tray: ['belt', 'press', 'buffer'],
    stops: short('press'),
  },
  // Pauses, trucks and stops.
  'stock for the painter': {
    theme: 'pause',
    graph: 'S>Q Q>C C>X',
    sources: from([box], [1, 1.5], pause),
    wants: [blue],
    key: 'buffer',
    tray: ['belt', 'painter', 'buffer'],
  },
  'stock before the press': {
    theme: 'pause',
    graph: 'S>Q Q>P P>C C>X',
    sources: from([sheet], [1, 1.5], pause),
    wants: [blue],
    key: 'buffer',
    tray: PCB,
  },
  'stock between the machines': {
    theme: 'stops',
    graph: 'S>P P>Q Q>C C>X',
    sources: from([sheet], [2, 2.5]),
    wants: [blue],
    key: 'buffer',
    tray: PCB,
    stops: short('press'),
  },
  'stock after painting': {
    theme: 'truck',
    graph: 'S>P P>C C>Q Q>X',
    sources: from([sheet], [2, 3, 4]),
    wants: [blue],
    key: 'buffer',
    tray: PCB,
    truck,
  },
  'two full stores': {
    theme: 'pause',
    graph: 'S>Q1 Q1>Q2 Q2>P P>X',
    sources: from([sheet], [1], (r) => ({ on: s(pick(r, [15, 18])), off: s(pick(r, [25, 30])) })),
    wants: [box],
    key: 'buffer',
    least: 2,
    tray: ['belt', 'press', 'buffer'],
  },
  'a store on each side': {
    theme: 'pause',
    graph: 'S>Q1 S>Q2 Q1>P1 Q2>P2 P1>X P2>X',
    sources: from([sheet], [0.75, 1], pause),
    wants: [box],
    key: 'buffer',
    least: 2,
    tray: ['belt', 'press', 'buffer'],
  },
  'a store before and behind': {
    theme: 'truck',
    graph: 'S>Q1 Q1>P P>Q2 Q2>X',
    sources: from([sheet], [1, 1.5], pause),
    wants: [box],
    key: 'buffer',
    least: 2,
    tray: ['belt', 'press', 'buffer'],
    truck,
  },
  'a long queue at the dock': {
    theme: 'truck',
    graph: 'S>P P>Q1 Q1>Q2 Q2>X',
    sources: from([sheet], [2, 2.5]),
    wants: [box],
    key: 'buffer',
    least: 2,
    tray: ['belt', 'press', 'buffer'],
    truck: (r) => ({ on: s(pick(r, [6, 8])), off: s(pick(r, [22, 26, 30])) }),
  },
  'painter that stops': {
    theme: 'stops',
    graph: 'S>Q Q>C C>X',
    sources: from([box], [4, 5, 6]),
    wants: [blue],
    key: 'buffer',
    tray: ['belt', 'painter', 'buffer'],
    stops: short('painter'),
  },
  'two painters take turns': {
    theme: 'stops',
    graph: 'S>C1 S>C2 C1>X C2>X',
    sources: from([box], [3, 4]),
    wants: [blue],
    key: 'painter',
    least: 2,
    tray: ['belt', 'painter', 'buffer'],
    stops: (r) => ({ type: 'painter', first: s(pick(r, [8, 10])), every: s(40), length: s(pick(r, [16, 18])) }),
  },
  // Cracked parts.
  'check, press': {
    theme: 'scrap',
    graph: 'S>K K>P K>B P>X',
    sources: from([sheet, bad(sheet), sheet, sheet, bad(sheet)], [2, 1.5]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'press', 'scanner'],
  },
  'check, press, paint': {
    theme: 'scrap',
    graph: 'S>K K>P K>B P>C C>X',
    sources: from([sheet, sheet, bad(sheet), sheet, bad(sheet)], [3, 4]),
    wants: [blue],
    key: 'scanner',
    tray: ['belt', 'press', 'painter', 'scanner'],
  },
  'checked for the truck': {
    theme: 'scrap',
    graph: 'S>K K>Q K>B Q>X',
    sources: from([box, bad(box), box, box, box], [2, 2.5]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'scanner', 'buffer'],
    truck,
  },
  'checked, painted, stored': {
    theme: 'scrap',
    graph: 'S>K K>C K>B C>Q Q>X',
    sources: from([box, bad(box), box, box, bad(box)], [3]),
    wants: [blue],
    key: 'scanner',
    tray: ['belt', 'painter', 'scanner', 'buffer'],
    truck,
  },
  'checked, stored, painted': {
    theme: 'scrap',
    graph: 'S>K K>Q K>B Q>C C>X',
    sources: from([box, bad(box), box, box, bad(box)], [1, 1.5], pause),
    wants: [blue],
    key: 'scanner',
    tray: ['belt', 'painter', 'scanner', 'buffer'],
  },
  'check over the aisle': {
    theme: 'scrap',
    graph: 'S>K K>A K>B A>X',
    sources: from([box, bad(box), box, box, box], [2, 2.5]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'scanner', 'arm'],
    aisle: true,
  },
  // Sorting.
  'sorted by shape': {
    theme: 'sort',
    graph: 'S>Z Z>X Z>P P>C C>Y',
    sources: from([sheet, box, sheet, box, box], [2.5, 3]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'press', 'painter', 'sorter'],
    sortBy: 'box',
  },
  'two orders, two trucks': {
    theme: 'sort',
    graph: 'S>Z Z>Q1 Z>Q2 Q1>X Q2>Y',
    sources: from([box, blue, box, blue, blue], [1.5, 2]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'sorter', 'buffer'],
    truck,
  },
  'sort, then paint one': {
    theme: 'sort',
    graph: 'S>Z Z>X Z>C C>Y',
    sources: from([sheet, box, box, sheet, sheet], [3, 4]),
    wants: [box, blueSheet],
    key: 'sorter',
    tray: ['belt', 'painter', 'sorter'],
    sortBy: 'box',
  },
  // Going around.
  'around two painters': {
    theme: 'bypass',
    graph: 'S>Z Z>X Z>C1 Z>C2 C1>X C2>X',
    sources: from([box, blue, box, box, blue], [1.5, 2]),
    wants: [blue],
    key: 'sorter',
    tray: ['belt', 'painter', 'sorter'],
  },
  'around the press, for the truck': {
    theme: 'bypass',
    graph: 'S>Z Z>Q Z>P P>Q Q>X',
    sources: from([sheet, box, box, sheet, box], [1.5, 2]),
    wants: [box],
    key: 'sorter',
    tray: ['belt', 'press', 'sorter', 'buffer'],
    sortBy: 'box',
    truck,
  },
  'around press and painter': {
    theme: 'bypass',
    graph: 'S>Z Z>X Z>P P>C C>X',
    sources: from([sheet, blue, blue, sheet, blue], [2, 2.5]),
    wants: [blue],
    key: 'sorter',
    tray: ['belt', 'press', 'painter', 'sorter'],
  },
  'around, with a store': {
    theme: 'bypass',
    graph: 'S>Z Z>X Z>Q Q>C C>X',
    sources: from([box, blue, box, box, blue], [1.5, 2], pause),
    wants: [blue],
    key: 'sorter',
    tray: ['belt', 'painter', 'sorter', 'buffer'],
  },
  // Aisles.
  'press before the aisle': {
    theme: 'aisle',
    graph: 'S>P P>A A>X',
    sources: from([sheet], [2.5, 3]),
    wants: [box],
    key: 'arm',
    tray: ['belt', 'arm', 'press'],
    aisle: true,
  },
  'aisle and painter': {
    theme: 'aisle',
    graph: 'S>A A>C C>X',
    sources: from([box], [4, 5]),
    wants: [blue],
    key: 'arm',
    tray: ['belt', 'arm', 'painter'],
    aisle: true,
  },
  'store, then the aisle': {
    theme: 'aisle',
    graph: 'S>Q Q>A A>X',
    sources: from([box], [1, 1.25], pause),
    wants: [box],
    key: 'arm',
    tray: ['belt', 'arm', 'buffer'],
    aisle: true,
  },
  'aisle, then the store': {
    theme: 'aisle',
    graph: 'S>A A>Q Q>X',
    sources: from([box], [2, 2.5]),
    wants: [box],
    key: 'arm',
    tray: ['belt', 'arm', 'buffer'],
    aisle: true,
    truck,
  },
  'two crossings, two presses': {
    theme: 'aisle',
    graph: 'S>P1 S>P2 P1>A1 P2>A2 A1>X A2>X',
    sources: from([sheet], [1, 1.25]),
    wants: [box],
    key: 'arm',
    least: 2,
    tray: ['belt', 'arm', 'press'],
    aisle: true,
  },
  'three arms': {
    theme: 'aisle',
    graph: 'S>A1 S>A2 S>A3 A1>X A2>X A3>X',
    sources: from([box], [0.5, 0.75]),
    wants: [box],
    key: 'arm',
    least: 2,
    tray: ['belt', 'arm'],
    aisle: true,
  },
  // Combinations that no other recipe leads to.
  'painted lid, two painters': {
    theme: 'crate',
    graph: 'S>C1 S>C2 C1>J C2>J T>J J>X',
    sources: two([sheet], [box], [2.5, 3]),
    wants: [{ shape: 'crate', paint: 'none', lid: 'blue' }],
    key: 'assembler',
    tray: ['belt', 'painter', 'assembler'],
  },
  'press the box, paint the lid': {
    theme: 'crate',
    graph: 'S>P P>J T>C C>J J>X',
    sources: two([sheet], [sheet], [5, 6]),
    wants: [{ shape: 'crate', paint: 'none', lid: 'blue' }],
    key: 'assembler',
    tray: ['belt', 'press', 'painter', 'assembler'],
  },
  'press and check, then the lid': {
    theme: 'crate',
    graph: 'S>J T>K K>P K>B P>J J>X',
    sources: two([sheet], [sheet, sheet, bad(sheet), sheet], [3, 4], [2.5, 3]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler', 'scanner'],
  },
  'checked lid for the truck': {
    theme: 'crate',
    graph: 'S>J T>K K>J K>B J>Q Q>X',
    sources: two([sheet], [box, bad(box), box, box, box], [3, 4], [2.5, 3]),
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'assembler', 'scanner', 'buffer'],
    truck,
  },
  'press, store, join': {
    theme: 'crate',
    graph: 'S>P P>Q Q>J T>J J>X',
    sources: (r) => [
      { kinds: [sheet], every: s(pick(r, [1.25, 1.5])), rhythm: pause(r) },
      { kinds: [sheet], every: s(4) },
    ],
    wants: [crate],
    key: 'assembler',
    tray: ['belt', 'press', 'assembler', 'buffer'],
  },
  'press, store, cross': {
    theme: 'aisle',
    graph: 'S>P P>Q Q>A A>X',
    sources: from([sheet], [1.25, 1.5], pause),
    wants: [box],
    key: 'arm',
    tray: ['belt', 'press', 'arm', 'buffer'],
    aisle: true,
  },
  'cross, paint, store': {
    theme: 'aisle',
    graph: 'S>A A>C C>Q Q>X',
    sources: from([box], [4, 5]),
    wants: [blue],
    key: 'arm',
    tray: ['belt', 'painter', 'arm', 'buffer'],
    truck,
    aisle: true,
  },
  'check, press, cross': {
    theme: 'scrap',
    graph: 'S>K K>P K>B P>A A>X',
    sources: from([sheet, bad(sheet), sheet, sheet], [2, 2.5]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'press', 'scanner', 'arm'],
    aisle: true,
  },
  'check, two presses': {
    theme: 'scrap',
    graph: 'S>K K>P1 K>P2 K>B P1>X P2>X',
    sources: from([sheet, bad(sheet), sheet, sheet, sheet], [1, 1.25]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'press', 'scanner'],
  },
  'check, press, store': {
    theme: 'scrap',
    graph: 'S>K K>P K>B P>Q Q>X',
    sources: from([sheet, bad(sheet), sheet, sheet], [2, 2.5]),
    wants: [box],
    key: 'scanner',
    tray: ['belt', 'press', 'scanner', 'buffer'],
    truck,
  },
  'check, two painters': {
    theme: 'scrap',
    graph: 'S>K K>C1 K>C2 K>B C1>X C2>X',
    sources: from([box, bad(box), box, box, bad(box)], [1.5, 2]),
    wants: [blue],
    key: 'scanner',
    tray: ['belt', 'painter', 'scanner'],
  },
  'sort, then store': {
    theme: 'sort',
    graph: 'S>Z Z>X Z>Q Q>Y',
    sources: from([box, blue, box, blue, blue], [1.5, 2]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'sorter', 'buffer'],
    truck,
  },
  'press one, sort both': {
    theme: 'sort',
    graph: 'S>Z Z>P Z>X P>Y',
    sources: from([sheet, blue, sheet, sheet, blue], [2, 2.5]),
    wants: [blue, box],
    key: 'sorter',
    tray: ['belt', 'press', 'sorter'],
  },
  'two presses, then sort': {
    theme: 'sort',
    graph: 'S>P1 S>P2 P1>Z P2>Z Z>X Z>Y',
    sources: from([sheet, blueSheet, sheet, blueSheet, sheet], [1.25, 1.5]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'press', 'sorter'],
  },
  'press, two stores': {
    theme: 'truck',
    graph: 'S>P P>Q1 Q1>Q2 Q2>X',
    sources: from([sheet], [2, 2.5]),
    wants: [box],
    key: 'buffer',
    tray: ['belt', 'press', 'buffer'],
    truck,
  },
  'two presses and a store': {
    theme: 'truck',
    graph: 'S>P1 S>P2 P1>Q P2>Q Q>X',
    sources: from([sheet], [1, 1.25]),
    wants: [box],
    key: 'buffer',
    tray: ['belt', 'press', 'buffer'],
    truck,
  },
  'two painters and a store': {
    theme: 'truck',
    graph: 'S>C1 S>C2 C1>Q C2>Q Q>X',
    sources: from([box], [2, 2.5]),
    wants: [blue],
    key: 'buffer',
    tray: ['belt', 'painter', 'buffer'],
    truck,
  },
  'press, paint, store': {
    theme: 'truck',
    graph: 'S>P P>C C>Q Q>X',
    sources: from([sheet], [3, 4]),
    wants: [blue],
    key: 'buffer',
    tray: ['belt', 'press', 'painter', 'buffer'],
    truck,
  },
  'two presses that stop, a store': {
    theme: 'stops',
    graph: 'S>P1 S>P2 P1>Q P2>Q Q>X',
    sources: from([sheet], [1, 1.25, 1.5]),
    wants: [box],
    key: 'buffer',
    tray: ['belt', 'press', 'buffer'],
    stops: short('press'),
  },
  'check, then sort': {
    theme: 'sort',
    graph: 'S>K K>Z K>B Z>X Z>Y',
    sources: from([box, blue, bad(box), blue, box], [2, 2.5]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'scanner', 'sorter'],
  },
  'check, sort, store': {
    theme: 'sort',
    graph: 'S>K K>Z K>B Z>X Z>Q Q>Y',
    sources: from([box, blue, bad(box), blue, box], [2, 2.5]),
    wants: [box, blue],
    key: 'sorter',
    tray: ['belt', 'scanner', 'sorter', 'buffer'],
    truck,
  },
}

const TYPE: Record<string, PieceType> = { P: 'press', C: 'painter', A: 'arm', Q: 'buffer', J: 'assembler', K: 'scanner', Z: 'sorter' }
let nextId = 300_000

/** Lays a recipe on the floor: machines first, in the order of the flow, then belts. Null if it does not fit. */
function lay(level: Level, r: Rand, graph: string): Piece[] | null {
  const edges = graph.split(' ').map((e) => e.split('>') as [string, string])
  const depth = new Map<string, number>()
  const names = [...new Set(edges.flat())]
  for (const n of names) if (!edges.some(([, b]) => b === n)) depth.set(n, 0)
  for (let i = 0; i < names.length; i++)
    for (const [a, b] of edges) if (depth.has(a)) depth.set(b, Math.max(depth.get(b) ?? 0, depth.get(a)! + 1))
  const deepest = Math.max(...depth.values())
  const { cols, rows } = level.board
  const node = new Map<string, Piece>()
  for (const p of level.fixed) node.set({ source: p.slot ? 'T' : 'S', dock: p.slot ? 'Y' : 'X', bin: 'B' }[p.type as string] ?? '', p)
  const aisle = level.aisles.length ? level.aisles[0].x : null
  const placed: Piece[] = []
  const closed = (c: Cell) => !inside(level.board, c) || level.aisles.some((a) => same(a, c))
  for (const n of names) {
    const type = TYPE[n[0]]
    if (!type) continue
    let done = false
    for (let tries = 0; tries < 12 && !done; tries++) {
      let x = Math.round((depth.get(n)! / deepest) * (cols - 1) + (r() * 2.4 - 1.2))
      if (type === 'arm' && aisle !== null) x = aisle - 1
      const p: Piece = { id: nextId++, type, x, z: int(r, rows), rot: type === 'arm' || r() < 0.6 ? 0 : (int(r, 4) as Dir) }
      const taken = indexCells([...level.fixed, ...placed])
      if (cellsOf(p).some((c) => closed(c) || taken(c))) continue
      placed.push(p)
      node.set(n, p)
      done = true
    }
    if (!done) return null
  }
  // Short ways first, so that long ones go around them.
  const far = ([a, b]: [string, string]) => {
    const [p, q] = [node.get(a), node.get(b)]
    return p && q ? Math.abs(p.x - q.x) + Math.abs(p.z - q.z) + r() * 2 : 99
  }
  let line = placed
  for (const [a, b] of [...edges].sort((x, y) => far(x) - far(y))) {
    const [p, q] = [node.get(a), node.get(b)]
    if (!p || !q) return null
    const next = connect(level, r, line, p, q)
    if (!next) return null
    line = next
  }
  return line
}

/** The shortest belt from one machine to another. It may join a belt that already leads there. */
function connect(level: Level, r: Rand, line: Piece[], a: Piece, b: Piece): Piece[] | null {
  const all = [...level.fixed, ...line]
  const at = indexCells(all)
  const links = linksOf(all, level.aisles, at)
  const endsAt = (p: Piece): Piece | null => {
    for (let q: Piece | undefined = p, n = 0; q && n < 60; n++) {
      if (q === b) return b
      if (q.type !== 'belt') return null
      q = links.get(q)![0]?.to
    }
    return null
  }
  const choosy = a.type === 'scanner' || a.type === 'sorter'
  const last = cellsOf(a).at(-1)!
  const dirs: Dir[] = a.type === 'source' ? [0, 1, 2, 3] : choosy ? [a.rot, turn(a.rot, 1), turn(a.rot, 3)] : [a.rot]
  const drop = a.type === 'arm' ? reach(a, a.rot, level.aisles) : null
  const pickUp = b.type === 'arm' ? reach(b, turn(b.rot, 2), level.aisles) : null
  const free = (c: Cell) => inside(level.board, c) && !at(c) && !level.aisles.some((x) => same(x, c))
  const into = (c: Cell, d: Dir) => {
    const there = at(c)
    if (!there || there === a) return false
    if (there === b) return !pickUp && accepts(b, c, d)
    return there.type === 'belt' && accepts(there, c, d) && endsAt(there) === b
  }
  const key = (c: Cell) => c.z * 64 + c.x
  const prev = new Map<number, Cell | null>()
  const todo: Cell[] = []
  if (drop) {
    if (at(drop) === b) return line
    if (!free(drop)) return null
    prev.set(key(drop), null)
    todo.push(drop)
  } else
    for (const d of dirs.sort(() => r() - 0.5)) {
      const c = ahead(last, d)
      if (pickUp && same(last, pickUp)) return line
      if (into(c, d)) return line
      if (!free(c)) continue
      prev.set(key(c), null)
      todo.push(c)
    }
  while (todo.length) {
    const c = todo.shift()!
    const spin = int(r, 4)
    for (let k = 0; k < 4; k++) {
      const d = ((k + spin) % 4) as Dir
      const next = ahead(c, d)
      if (pickUp ? same(c, pickUp) : into(next, d)) {
        const path = [c]
        for (let q = prev.get(key(c)); q; q = prev.get(key(q))) path.unshift(q)
        return [
          ...line,
          ...path.map((p, i): Piece => {
            const to = path[i + 1] ?? (pickUp ? ahead(p, b.rot) : next)
            return { id: nextId++, type: 'belt', x: p.x, z: p.z, rot: ([0, 1, 2, 3] as Dir[]).find((e) => same(ahead(p, e), to))! }
          }),
        ]
      }
      if (!free(next) || prev.has(key(next))) continue
      prev.set(key(next), c)
      todo.push(next)
    }
  }
  return null
}

function plan(r: Rand, recipe: Recipe): Plan {
  const has = (n: string) => recipe.graph.includes(n)
  const cols = 6 + int(r, 3)
  const rows = Math.max(has('T') || has('Y') ? 4 : 3, 3 + int(r, 3))
  const g = Array.from({ length: rows }, () => Array<string>(cols).fill('.'))
  const put = (x: number, letter: string, avoid = -9) => {
    let z = int(r, rows)
    while (Math.abs(z - avoid) < 2) z = int(r, rows)
    g[z][x] = letter
    return z
  }
  const z = put(0, 'S')
  if (has('T')) put(0, 'T', z)
  const x = put(cols - 1, 'X')
  if (has('Y')) put(cols - 1, 'Y', x)
  if (has('B')) {
    const [bx, bz] = [2 + int(r, cols - 3), r() < 0.5 ? 0 : rows - 1]
    if (g[bz][bx] === '.') g[bz][bx] = 'B'
    else g[rows - 1 - bz][Math.max(2, bx - 1)] = 'B'
  }
  if (recipe.aisle) {
    const c = 3 + int(r, cols - 5)
    const gap = int(r, rows)
    const wide = r() < 0.5
    for (let i = 0; i < rows; i++) {
      g[i][c] = '#'
      if (wide && Math.abs(i - gap) > 1 && c + 1 < cols - 1 && g[i][c + 1] === '.') g[i][c + 1] = '#'
    }
  }
  const stop = recipe.stops?.(r)
  const rhythm = recipe.truck?.(r)
  return {
    theme: recipe.theme,
    rows: g.map((row) => row.join('')),
    key: recipe.key,
    least: recipe.least ?? 1,
    rules: {
      sources: recipe.sources(r),
      docks: recipe.wants.map((wants) => ({ wants, perMinute: 60, ...(rhythm && { rhythm }) })),
      tray: recipe.tray,
      ...(recipe.sortBy && { sortBy: recipe.sortBy }),
      ...(stop && { stops: [{ ...stop, shift: stop.every / 2 }] }),
    },
  }
}

if (/backwards[^/]*\.mjs$/.test(process.argv[1] ?? '')) {
  const [seed, seconds, file] = [+process.argv[2], +process.argv[3], process.argv[4]]
  const names = process.argv.slice(5).length ? process.argv.slice(5) : Object.keys(RECIPES)
  const r = rng(seed)
  const end = Date.now() + seconds * 1000
  const log: Record<string, Record<string, number>> = {}
  for (let asked = 1; Date.now() < end; asked++) {
    const name = pick(r, names)
    const recipe = RECIPES[name]
    const note = (what: string) => ((log[name] ??= {})[what] = (log[name][what] ?? 0) + 1)
    const p = plan(r, recipe)
    const open = levelOf(p)
    // Many ways to lay it. The one that delivers most, for the least money, sets the order.
    let top: { line: Piece[]; delivered: number[]; value: number } | null = null
    for (let i = 0; i < 1500; i++) {
      const line = lay(open, r, recipe.graph)
      if (!line) continue
      const o = fastRun(open, line)
      const least = Math.min(...o.delivered)
      if (o.spoiled || least < 4) continue
      const value = least * 10 + o.delivered.reduce((a, b) => a + b) - line.reduce((n, q) => n + CATALOG[q.type].price, 0) / 60
      if (!top || value > top.value) top = { line, delivered: o.delivered, value }
    }
    if (!top) {
      note('does not fit')
      continue
    }
    // A search may improve on it. Whatever is best then sets the order.
    p.rules.docks = p.rules.docks.map((d, i) => ({ ...d, perMinute: top.delivered[i] }))
    const better = most(levelOf(p), 9000, seed * 1000 + asked, [top.line])
    const best = better.share >= 1 ? better : { delivered: top.delivered, pieces: top.line }
    p.rules.docks = p.rules.docks.map((d, i) => ({ ...d, perMinute: Math.max(4, Math.floor(best.delivered[i] * (0.86 + 0.11 * r()))) }))
    const good = check(p, seed * 1000 + asked, note, 1, [top.line, best.pieces])
    if (!good) continue
    note('KEPT')
    appendFileSync(file, `${JSON.stringify({ ...good, recipe: name, wanted: answerOf(open, top.line) })}\n`)
  }
  for (const [name, l] of Object.entries(log)) console.log(name.padEnd(34), JSON.stringify(l))
}
