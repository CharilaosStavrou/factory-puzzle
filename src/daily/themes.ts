import type { PieceType } from '../sim/types'

/**
 * What a daily puzzle is about. The name and the last line are only shown once the order is met, the
 * hints one by one when the player asks. They describe the kind of puzzle, not today's layout.
 */
export const THEMES = {
  twin: {
    hall: 0,
    name: 'Parallel machines',
    look: 'source',
    where: 'Compare how fast parts come with how fast one machine works.',
    hint: 'One machine cannot keep up. The work has to be shared.',
    piece: 'press',
    pieceText: 'The same machine again, fed by another side of the source.',
    after: 'One machine was too slow for the order, so several shared the work.',
  },
  balance: {
    hall: 0,
    name: 'Line balance',
    look: 'source',
    where: 'Press and painter need different times. Which one is slower?',
    hint: 'Buy speed only for the step that needs it.',
    piece: 'painter',
    pieceText: 'The painter takes 5 seconds, twice as long as the press.',
    after: 'Every step got just enough machines to keep up with the others.',
  },
  aisle: {
    hall: 0,
    name: 'Crossing the aisle',
    look: 'source',
    where: 'Look for the narrow places in the aisle.',
    hint: 'A long reach takes twice as long as a short one.',
    piece: 'arm',
    pieceText: 'The robot arm. More than one can work at the same time.',
    after: 'The crossing set the pace, and you found a way to make it quick enough.',
  },
  pause: {
    hall: 1,
    name: 'Supply with pauses',
    look: 'source',
    where: 'Look at the plan of the source. How long is its pause?',
    hint: 'What comes before the pause has to last until it is over.',
    piece: 'buffer',
    pieceText: 'A buffer keeps 6 parts on one tile.',
    after: 'Parts saved while the source worked carried the line through its pause.',
  },
  truck: {
    hall: 1,
    name: 'Truck times',
    look: 'dock',
    where: 'Look at the plan of the truck. How long does it stay?',
    hint: 'Finished parts need a place to wait, close to the dock.',
    piece: 'buffer',
    pieceText: 'A buffer hands over a part every half second.',
    after: 'Finished parts were waiting whenever the truck came back.',
  },
  crate: {
    hall: 1,
    name: 'Joining',
    look: 'source',
    where: 'Every crate needs a box and a sheet. Where does each come from?',
    hint: 'The assembler is only as fast as the slower half.',
    piece: 'assembler',
    pieceText: 'The assembler joins a box and a sheet.',
    after: 'Both halves arrived at the same pace, so the assembler never waited long.',
  },
  bypass: {
    hall: 2,
    name: 'Bypass',
    look: 'source',
    where: 'Look at what the source hands out. Does all of it need work?',
    hint: 'Finished parts only take time away from the others.',
    piece: 'sorter',
    pieceText: 'The sorter sends one kind straight on and the other to the side.',
    after: 'Parts that needed no work went around, and the machine had time for the rest.',
  },
  sort: {
    hall: 2,
    name: 'Two orders',
    look: 'dock',
    where: 'Two docks want two different things.',
    hint: 'Every part must know its way before the roads split.',
    piece: 'sorter',
    pieceText: 'The sorter splits a line by kind.',
    after: 'One stream was split into two orders, and neither ran dry.',
  },
  scrap: {
    hall: 2,
    name: 'Quality check',
    look: 'source',
    where: 'Some parts are cracked. One of them at the dock ends the run.',
    hint: 'Find the bad parts before they cost you machine time.',
    piece: 'scanner',
    pieceText: 'The scanner sends cracked parts out at its side.',
    after: 'Bad parts left early and cost almost nothing.',
  },
  stops: {
    hall: 3,
    name: 'Planned stops',
    look: 'source',
    where: 'Look at the plan. When does a machine stop, and who has to wait?',
    hint: 'A short stop can be bridged. A long one needs somebody to take over.',
    piece: 'buffer',
    pieceText: 'A buffer bridges a stop, a second machine replaces it.',
    after: 'The line kept going while a machine stood still.',
  },
} as const satisfies Record<
  string,
  {
    hall: 0 | 1 | 2 | 3
    name: string
    look: 'source' | 'dock'
    where: string
    hint: string
    piece: PieceType
    pieceText: string
    after: string
  }
>
export type ThemeName = keyof typeof THEMES
