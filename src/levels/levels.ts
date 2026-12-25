import { TICKS } from '../sim/catalog'
import type { Level, PartKind } from '../sim/types'
import { readMap } from './map'

const floor = (rows: string[]) => {
  const { pieces, aisles, cols } = readMap(rows, -90)
  return { board: { cols, rows: rows.length }, fixed: pieces, aisles }
}
const seconds = (n: number) => n * TICKS

const sheet: PartKind = { shape: 'sheet', paint: 'none' }
const box: PartKind = { shape: 'box', paint: 'none' }
const blueBox: PartKind = { shape: 'box', paint: 'blue' }
const crate: PartKind = { shape: 'crate', paint: 'none', lid: 'none' }
const blueCrate: PartKind = { shape: 'crate', paint: 'blue', lid: 'blue' }
const cracked = (p: PartKind): PartKind => ({ ...p, cracked: true })

export const HALLS = [
  { name: 'Machine hall', about: 'Bottlenecks and parallel machines' },
  { name: 'Assembly hall', about: 'Balance and buffers' },
  { name: 'Test hall', about: 'Quality and sorting' },
]

export const LEVELS: Level[] = [
  {
    id: 'warm-up',
    name: 'Warm-up',
    hall: 0,
    ...floor(['. . . . . .', 'S . . . . X', '. . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(2) }],
    docks: [{ wants: box, perMinute: 18 }],
    budget: 200,
    area: 5,
    par: { cost: 180, area: 4 },
    tray: ['belt', 'press'],
    idea: { name: 'Cycle time', text: 'The press needs 2.5 seconds for each box, so one press can never make more than 24 a minute.' },
    ideaAfter: 'order',
    hints: {
      where: {
        text: 'Compare what comes out of the source with what the dock wants.',
        cells: [
          { x: 0, z: 1 },
          { x: 5, z: 1 },
        ],
      },
      idea: 'Flat sheets come in, boxes should go out. Something has to change them.',
      piece: { text: 'A press turns a sheet into a box.', type: 'press' },
    },
  },
  {
    id: 'wet-paint',
    name: 'Wet paint',
    hall: 0,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . . . . X', '. . . . . . .', '. . . . . . .']),
    sources: [{ kinds: [box], every: seconds(2) }],
    docks: [{ wants: blueBox, perMinute: 20 }],
    budget: 480,
    area: 10,
    par: { cost: 450, area: 9 },
    tray: ['belt', 'painter'],
    idea: {
      name: 'Parallel machines',
      text: 'One painter was too slow. Two slow machines side by side work like one that is twice as fast.',
    },
    ideaAfter: 'order',
    hints: {
      where: {
        text: 'The source can hand out parts on more than one side.',
        cells: [
          { x: 0, z: 1 },
          { x: 0, z: 3 },
        ],
      },
      idea: 'A painter cannot go faster, but nobody said there may be only one.',
      piece: { text: 'Another painter.', type: 'painter' },
    },
  },
  {
    id: 'mind-the-gap',
    name: 'Mind the gap',
    hall: 0,
    ...floor(['. . . # . . .', 'S . . # . . X', '. . . # . . .']),
    sources: [{ kinds: [box], every: seconds(2) }],
    docks: [{ wants: box, perMinute: 24 }],
    budget: 90,
    area: 5,
    par: { cost: 80, area: 4 },
    tray: ['belt', 'arm'],
    idea: {
      name: 'Material handling',
      text: 'Moving a part is work too. The arm goes where a belt cannot, but each trip takes it 2 seconds.',
    },
    ideaAfter: 'order',
    note: 'Nothing may stand in the aisle',
    hints: {
      where: {
        text: 'Look at the two tiles on either side of the aisle.',
        cells: [
          { x: 2, z: 1 },
          { x: 4, z: 1 },
        ],
      },
      idea: 'Nothing may stand in the aisle, but something may reach over it.',
      piece: { text: 'The robot arm. It reaches over one tile.', type: 'arm' },
    },
  },
  {
    id: 'take-turns',
    name: 'Take turns',
    hall: 0,
    ...floor(['# . . .', 'S . . .', '# . . X', '# . . .']),
    sources: [{ kinds: [sheet], every: seconds(1.5) }],
    docks: [{ wants: box, perMinute: 34 }],
    budget: 400,
    area: 8,
    par: { cost: 370, area: 5 },
    tray: ['belt', 'press', 'arm'],
    idea: { name: 'Splitting the flow', text: 'The arm and the belt take turns, so one stream of parts feeds two machines.' },
    ideaAfter: 'order',
    note: 'The source has only one way out',
    hints: {
      where: { text: 'The source has one way out. Look at the belt that leaves it.', cells: [{ x: 1, z: 1 }] },
      idea: 'A belt has one end, but parts can also be picked up along the way.',
      piece: { text: 'The robot arm. It takes turns with the belt.', type: 'arm' },
    },
  },
  {
    id: 'next-in-line',
    name: 'Next in line',
    hall: 0,
    ...floor(['. . . # . . .', 'S . . # . . X', '. . . # . . .']),
    sources: [{ kinds: [sheet], every: seconds(1.5) }],
    docks: [{ wants: box, perMinute: 34 }],
    budget: 450,
    area: 9,
    par: { cost: 440, area: 8 },
    tray: ['belt', 'press', 'arm'],
    idea: {
      name: 'Moving bottleneck',
      text: 'Once the presses were fast enough, the arm became the slowest step. There is always a next one.',
    },
    ideaAfter: 'order',
    hints: {
      where: {
        text: 'Run the line and watch what glows. Fix it, then watch again.',
        cells: [
          { x: 2, z: 1 },
          { x: 4, z: 1 },
        ],
      },
      idea: 'An arm makes 30 trips a minute. The order needs 34.',
      piece: { text: 'Count your robot arms, not only your presses.', type: 'arm' },
    },
  },
  {
    id: 'coffee-break',
    name: 'Coffee break',
    hall: 1,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . P> . . X', '. . . . . . .', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(1), rhythm: { on: seconds(12), off: seconds(18) } }],
    docks: [{ wants: box, perMinute: 22 }],
    budget: 100,
    area: 5,
    par: { cost: 90, area: 4 },
    tray: ['belt', 'buffer'],
    idea: { name: 'Buffer', text: 'The buffer filled up while parts came and fed the press during the pause.' },
    ideaAfter: 'order',
    note: 'The source works 12 seconds, then rests 18',
    hints: {
      where: {
        text: 'Watch the press while the source has its pause.',
        cells: [
          { x: 1, z: 2 },
          { x: 2, z: 2 },
        ],
      },
      idea: 'The press must never run out of sheets. Something has to wait for it.',
      piece: { text: 'A buffer keeps 6 parts on one tile.', type: 'buffer' },
    },
  },
  {
    id: 'put-a-lid-on-it',
    name: 'Put a lid on it',
    hall: 1,
    ...floor(['. . . . . . .', 'S . P> . . . X', '. . . . . . .', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(1.5) }],
    docks: [{ wants: crate, perMinute: 15 }],
    budget: 260,
    area: 9,
    par: { cost: 250, area: 8 },
    tray: ['belt', 'assembler'],
    idea: { name: 'Common parts', text: 'One sheet became the box and the next one its lid. The same material did two jobs.' },
    ideaAfter: 'order',
    note: 'A crate is a box with a sheet as its lid',
    hints: {
      where: {
        text: 'Look at the source. It has more than one free side.',
        cells: [
          { x: 0, z: 0 },
          { x: 0, z: 2 },
        ],
      },
      idea: 'A lid is just a sheet that never saw the press.',
      piece: { text: 'The assembler joins a box and a sheet. They come in from different sides.', type: 'assembler' },
    },
  },
  {
    id: 'tight-budget',
    name: 'Tight budget',
    hall: 1,
    ...floor(['. . . . . . .', '. . . . . . X', '. . . . . . .', 'S . . . . . .', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(2) }],
    docks: [{ wants: blueBox, perMinute: 22 }],
    budget: 620,
    area: 10,
    par: { cost: 600, area: 10 },
    tray: ['belt', 'press', 'painter'],
    idea: {
      name: 'Line balancing',
      text: 'One press keeps up with exactly two painters. Give every step the same speed and nobody waits.',
    },
    ideaAfter: 'budget',
    hints: {
      where: { text: 'Look at the presses during a run. How long do they wait?', cells: [], type: 'press' },
      idea: 'Paint sticks to a flat sheet just as well.',
      piece: { text: 'The press. One of them is enough.', type: 'press' },
    },
    nudge: 'The order of the machines can change.',
  },
  {
    id: 'trucks-away',
    name: "Truck's away",
    hall: 1,
    ...floor(['. . . . . . .', 'S . . . . . X', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(2) }],
    docks: [{ wants: box, perMinute: 18, rhythm: { on: seconds(12), off: seconds(12) } }],
    budget: 200,
    area: 5,
    par: { cost: 190, area: 5 },
    tray: ['belt', 'press', 'buffer'],
    idea: {
      name: 'Room for finished parts',
      text: 'Every belt holds a part. With the press at the front, the belts behind it stored boxes while the truck was away.',
    },
    ideaAfter: 'budget',
    note: 'The truck stays 12 seconds, then leaves for 12',
    hints: {
      where: { text: 'Watch the press while the truck is away. Is it working?', cells: [{ x: 6, z: 1 }] },
      idea: 'The press can go on as long as finished boxes find a place to wait.',
      piece: { text: 'A plain belt. Each one holds a part.', type: 'belt' },
    },
  },
  {
    id: 'one-coat',
    name: 'One coat',
    hall: 1,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . . . . X', '. . . . . . .', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(2) }],
    docks: [{ wants: blueCrate, perMinute: 11 }],
    budget: 600,
    area: 9,
    par: { cost: 570, area: 8 },
    tray: ['belt', 'press', 'painter', 'assembler'],
    idea: {
      name: 'Combining steps',
      text: 'After joining, one coat of paint covers the box and its lid. Half the painting work was gone.',
    },
    ideaAfter: 'budget',
    note: 'The dock wants box and lid in blue',
    hints: {
      where: { text: 'Look at the painters. How often do they work for one crate?', cells: [], type: 'painter' },
      idea: 'A box and a lid are two coats of paint. A closed crate is one.',
      piece: { text: 'The assembler. Think about when it gets its turn.', type: 'assembler' },
    },
    nudge: 'It is allowed to paint something that is already joined.',
  },
  {
    id: 'cracked',
    name: 'Cracked',
    hall: 2,
    ...floor(['S . . . . . .', '. . . . . . .', '. . . . . . .', '. . B . . . .', '. . . . . . X']),
    sources: [{ kinds: [box, box, cracked(box), box, box], every: seconds(2) }],
    docks: [{ wants: box, perMinute: 20 }],
    budget: 210,
    area: 9,
    par: { cost: 200, area: 9 },
    tray: ['belt', 'scanner'],
    idea: { name: 'Quality check', text: 'The line made a small detour past the bin, and the scrap needed no belts of its own.' },
    ideaAfter: 'area',
    note: 'Every fifth box is cracked',
    hints: {
      where: {
        text: 'Look at the tiles around the scrap bin.',
        cells: [
          { x: 2, z: 2 },
          { x: 1, z: 3 },
          { x: 3, z: 3 },
          { x: 2, z: 4 },
        ],
      },
      idea: 'Scrap leaves the scanner at the side. What if the bin is already there?',
      piece: { text: 'The scanner. It can stand anywhere along the line.', type: 'scanner' },
    },
  },
  {
    id: 'skip-the-queue',
    name: 'Skip the queue',
    hall: 2,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . P> . . X', '. . . . . . .']),
    sources: [{ kinds: [sheet, box, box, sheet], every: seconds(2) }],
    docks: [{ wants: box, perMinute: 27 }],
    sortBy: 'box',
    budget: 160,
    area: 9,
    par: { cost: 150, area: 8 },
    tray: ['belt', 'sorter'],
    idea: { name: 'Bypass', text: 'Half of the parts were boxes already. They went around the press, and it had time for the rest.' },
    ideaAfter: 'order',
    note: 'The source mixes sheets and boxes',
    hints: {
      where: { text: 'Look at what the source hands out. Is it all the same?', cells: [{ x: 0, z: 2 }] },
      idea: 'A finished box gains nothing from waiting for the press.',
      piece: { text: 'The sorter lets boxes go straight on and turns sheets off to the side.', type: 'sorter' },
    },
  },
  {
    id: 'look-before-you-paint',
    name: 'Look before you paint',
    hall: 2,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . . . . X', '. . . . . B .', '. . . . . . .']),
    sources: [{ kinds: [box, cracked(box), box], every: seconds(3) }],
    docks: [{ wants: blueBox, perMinute: 11 }],
    budget: 400,
    area: 9,
    par: { cost: 380, area: 9 },
    tray: ['belt', 'painter', 'scanner'],
    idea: {
      name: 'Inspect before the bottleneck',
      text: 'The painter is the slowest step. Every cracked box it did not paint was time won for a good one.',
    },
    ideaAfter: 'budget',
    note: 'Every third box is cracked',
    hints: {
      where: { text: 'Look at what the painter works on. Is all of it worth painting?', cells: [], type: 'painter' },
      idea: 'One box in three ends up in the bin. Better before the slow step than after it.',
      piece: { text: 'The scanner. Its place matters more than its price.', type: 'scanner' },
    },
    nudge: 'The bin is far from the source, but scrap can ride a belt.',
  },
  {
    id: 'round-again',
    name: 'Round again',
    hall: 2,
    ...floor(['. . . . . . .', '. . . . . . .', 'S . . . . . X', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(4) }],
    docks: [{ wants: box, perMinute: 13 }],
    sortBy: 'box',
    wornPress: 3,
    budget: 300,
    area: 8,
    par: { cost: 290, area: 5 },
    tray: ['belt', 'press', 'sorter'],
    idea: {
      name: 'Rework',
      text: 'The sheets the old press missed went back to its door. Nothing was thrown away, and one press was enough.',
    },
    ideaAfter: 'budget',
    note: 'The old press leaves every third sheet flat',
    hints: {
      where: { text: 'Look at what comes out of the old press. Every third sheet is still flat.', cells: [], type: 'press' },
      idea: 'A flat sheet is not scrap. It only needs another try.',
      piece: { text: 'The sorter. It can tell a box from a flat sheet.', type: 'sorter' },
    },
    nudge: 'Belts can run backwards, too.',
  },
  {
    id: 'two-for-one',
    name: 'Two for one',
    hall: 2,
    ...floor(['. . . . . . .', '. . . . . . X', 'S . . . . . .', '. . . . . . Y', '. . . . . . .']),
    sources: [{ kinds: [sheet], every: seconds(2) }],
    docks: [
      { wants: blueBox, perMinute: 10 },
      { wants: box, perMinute: 10 },
    ],
    sortBy: 'blue',
    budget: 510,
    area: 11,
    par: { cost: 500, area: 11 },
    tray: ['belt', 'press', 'painter', 'sorter'],
    idea: { name: 'Mixed production', text: 'Both products shared one press, and the sorter pulled them apart again behind it.' },
    ideaAfter: 'budget',
    note: 'One dock wants blue boxes, the other plain ones',
    hints: {
      where: { text: 'Look at how busy each press is.', cells: [], type: 'press' },
      idea: 'A press does not care about colour.',
      piece: { text: 'The sorter. It still tells blue from plain after pressing.', type: 'sorter' },
    },
    nudge: 'Two products do not need two of everything.',
  },
]

/** A packed floor for the performance test. Not a puzzle: the order can never be met. */
const STRESS_MAP = [
  '> Z> > > C> = > > > v',
  '^ > P> > > A> > Q> > v',
  'S > > P> > C> = K> > X',
  'v > P> > > A> > Q> > ^',
  '> Z> > > C> = > > > ^',
]
const stress = readMap(STRESS_MAP, 1)
const isBuilding = (p: { type: string }) => p.type === 'source' || p.type === 'dock'

/** Every level, plus the performance floor that has no place on the map. */
export const STRESS: Level = {
  ...LEVELS[0],
  id: 'stress',
  name: 'Performance test',
  board: { cols: 10, rows: 5 },
  aisles: [],
  fixed: stress.pieces.filter(isBuilding).map((p) => ({ ...p, id: -p.id })),
  sources: [{ kinds: [sheet, sheet, box], every: seconds(0.35) }],
  docks: [{ wants: blueCrate, perMinute: 9999 }],
  sortBy: 'box',
}
export const STRESS_PIECES = stress.pieces.filter((p) => !isBuilding(p))
