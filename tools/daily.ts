import { appendFileSync } from 'node:fs'
import { decodeDaily, encodeDaily, type DailyLevel } from '../src/daily/code'
import { THEMES, type ThemeName } from '../src/daily/themes'
import { MACHINES, TICKS } from '../src/sim/catalog'
import type { Level, PartKind, Piece, PieceType, Stop } from '../src/sim/types'
import { int, pick, rng, type Rand } from './random'
import { fastRun } from './fast'
import { draw, flows, most, search, type Found } from './search'

/**
 * Invents daily puzzles and keeps the good ones: `node daily.mjs <seed> <seconds> <file> [fewest machines] [themes...]`. A puzzle is
 * kept if the search solves it from an empty floor, more than once, and if the piece it is about is
 * really needed for three stars. `tools/calendar.ts` then spreads the pool over the year.
 */
const sheet: PartKind = { shape: 'sheet', paint: 'none' }
const box: PartKind = { shape: 'box', paint: 'none' }
const blueBox: PartKind = { shape: 'box', paint: 'blue' }
const crate: PartKind = { shape: 'crate', paint: 'none', lid: 'none' }
const blueCrate: PartKind = { shape: 'crate', paint: 'blue', lid: 'blue' }
const crackedBox: PartKind = { ...box, cracked: true }
const s = (n: number) => Math.round(n * TICKS)

export interface Plan {
  theme: ThemeName
  rows: string[]
  rules: Pick<DailyLevel, 'sources' | 'docks' | 'tray' | 'sortBy' | 'stops'>
  /** The piece the puzzle is about, and how many of it a line with three stars must have. */
  key: PieceType
  least: number
}

/** An empty floor with the building on its edges. */
function floor(cols: number, rows: number, put: [number, number, string][]) {
  const g = Array.from({ length: rows }, () => Array<string>(cols).fill('.'))
  for (const [x, z, c] of put) g[z][x] = c
  return g
}

/** Puts a few closed tiles in the middle, so routes have to bend. */
function block(r: Rand, g: string[][], n: number) {
  for (let i = 0; i < n; i++) {
    const z = int(r, g.length)
    const x = 2 + int(r, g[0].length - 4)
    if (g[z][x] === '.' && g[z][x + 1] !== 'C') g[z][x] = '#'
  }
}

/** For Sundays: the same themes with so much work that they take three machines or more. */
function heavy(r: Rand): Plan {
  const theme = pick(r, ['twin', 'truck', 'bypass', 'sort', 'crate', 'scrap', 'stops'] as const)
  const cols = 7 + int(r, 2)
  const rows = 4 + int(r, 2)
  const g = floor(cols, rows, [
    [0, int(r, rows), 'S'],
    [cols - 1, int(r, rows), 'X'],
  ])
  const share = 0.8 + 0.14 * r()
  const wall = () => (block(r, g, int(r, 3)), g.map((row) => row.join('')))
  const count = (perMinute: number) => Math.floor(perMinute * share)
  const plan = (key: PieceType, least: number, rules: Plan['rules']): Plan => ({ theme, rows: wall(), key, least, rules })
  switch (theme) {
    case 'twin':
      return plan('painter', 3, {
        sources: [{ kinds: [box], every: s(pick(r, [1, 1.5])) }],
        docks: [{ wants: blueBox, perMinute: count(36) }],
        tray: ['belt', 'painter'],
      })
    case 'truck': {
      const [on, off] = pick(r, [
        [8, 12],
        [10, 15],
        [6, 12],
        [10, 10],
      ])
      return plan('buffer', 1, {
        sources: [{ kinds: [sheet], every: s(pick(r, [1, 1.25])) }],
        docks: [{ wants: box, perMinute: count(44), rhythm: { on: s(on), off: s(off) } }],
        tray: ['belt', 'press', 'buffer'],
      })
    }
    case 'bypass': {
      const painter = r() < 0.6
      const [raw, done] = painter ? [box, blueBox] : [sheet, box]
      const kinds = pick(r, [
        [raw, raw, done],
        [raw, done, raw],
        [raw, done],
      ])
      const every = painter ? pick(r, [2, 2.5]) : 1
      return plan('sorter', 1, {
        sources: [{ kinds, every: s(every) }],
        docks: [{ wants: done, perMinute: count(60 / every) }],
        tray: ['belt', painter ? 'painter' : 'press', 'sorter'],
        ...(!painter && { sortBy: 'box' as const }),
      })
    }
    case 'sort': {
      for (const row of g) row[cols - 1] = '.'
      g[0][cols - 1] = 'X'
      g[rows - 1][cols - 1] = 'Y'
      const every = pick(r, [1, 1.25, 1.5])
      const kinds = pick(r, [
        [sheet, sheet, blueBox],
        [sheet, blueBox, sheet, sheet],
        [sheet, blueBox],
      ])
      const blue = kinds.filter((k) => k === blueBox).length / kinds.length
      return plan('sorter', 1, {
        sources: [{ kinds, every: s(every) }],
        docks: [
          { wants: box, perMinute: count((60 * (1 - blue)) / every) },
          { wants: blueBox, perMinute: count((60 * blue) / every) },
        ],
        tray: ['belt', 'press', 'sorter'],
      })
    }
    case 'crate': {
      const blue = r() < 0.5
      return plan('assembler', 1, {
        sources: [{ kinds: [sheet], every: s(blue ? 1.5 : 1) }],
        docks: [{ wants: blue ? blueCrate : crate, perMinute: Math.floor((blue ? 12 : 20) * (0.7 + 0.2 * r())) }],
        tray: blue ? ['belt', 'press', 'painter', 'assembler'] : ['belt', 'press', 'assembler'],
      })
    }
    case 'scrap': {
      const z = r() < 0.5 ? 0 : rows - 1
      const x = 2 + int(r, cols - 3)
      if (g[z][x] === '.') g[z][x] = 'B'
      const kinds = pick(r, [
        [box, box, crackedBox],
        [box, box, box, crackedBox],
      ])
      return plan('scanner', 1, {
        sources: [{ kinds, every: s(2) }],
        docks: [{ wants: blueBox, perMinute: count(kinds.length === 3 ? 20 : 22.5) }],
        tray: ['belt', 'painter', 'scanner'],
      })
    }
    case 'stops': {
      const every = pick(r, [30, 36, 40])
      const stop: Stop = {
        type: 'press',
        first: s(pick(r, [8, 10, 15])),
        every: s(every),
        length: s(Math.round(every * (0.25 + 0.15 * r()))),
        shift: s(every) / 2,
      }
      return plan('press', 2, {
        sources: [{ kinds: [sheet], every: s(pick(r, [1, 1.25])) }],
        docks: [{ wants: box, perMinute: count(36) }],
        tray: ['belt', 'press', 'buffer'],
        stops: [stop],
      })
    }
  }
}

/** Some ideas get a second one on top: a truck with a timetable, or a machine that stops now and then. */
function invent(r: Rand): Plan {
  const p = simple(r)
  const { rules } = p
  const free = !rules.stops && rules.tray.length < 4 && ![...rules.sources, ...rules.docks].some((x) => x.rhythm)
  if (!free || p.theme === 'sort' || r() < 0.6) return p
  const slower = (share: number) => rules.docks.map((d) => ({ ...d, perMinute: Math.max(5, Math.floor(d.perMinute * share)) }))
  const machine = rules.tray.find((t) => t === 'press' || t === 'painter')
  if (machine && r() < 0.5) {
    const every = pick(r, [30, 36, 40])
    const length = Math.round(every * (0.2 + 0.12 * r()))
    const stop: Stop = { type: machine, first: s(pick(r, [8, 10, 15])), every: s(every), length: s(length), shift: s(every) / 2 }
    return { ...p, rules: { ...rules, stops: [stop], docks: slower(0.88), tray: [...rules.tray, 'buffer'] } }
  }
  const [on, off] = [pick(r, [10, 12, 15]), pick(r, [6, 8, 10])]
  return {
    ...p,
    rules: { ...rules, docks: slower(0.9).map((d) => ({ ...d, rhythm: { on: s(on), off: s(off) } })), tray: [...rules.tray, 'buffer'] },
  }
}

function simple(r: Rand): Plan {
  const theme = pick(r, Object.keys(THEMES) as ThemeName[])
  const cols = 6 + int(r, 3)
  const rows = 3 + int(r, 3)
  const mid = int(r, rows)
  const end = r() < 0.5 ? mid : int(r, rows)
  const plain = () =>
    floor(cols, rows, [
      [0, mid, 'S'],
      [cols - 1, end, 'X'],
    ])
  const text = (g: string[][]) => g.map((row) => row.join(''))
  const rate = (perSecond: number, share: number) => Math.max(5, Math.floor(60 * perSecond * share))
  switch (theme) {
    case 'twin': {
      const painter = r() < 0.4
      const each = painter ? 1 / 5 : 1 / 2.5
      const k = painter ? 2 + int(r, 2) : 2
      const every = pick(r, painter ? [1.5, 2, 2.5] : [1, 1.25, 1.5])
      const g = plain()
      block(r, g, int(r, 4))
      return {
        theme,
        rows: text(g),
        key: painter ? 'painter' : 'press',
        least: 2,
        rules: {
          sources: [{ kinds: [painter ? box : sheet], every: s(every) }],
          docks: [{ wants: painter ? blueBox : box, perMinute: rate(Math.min(1 / every, k * each), 0.82 + 0.14 * r()) }],
          tray: ['belt', painter ? 'painter' : 'press'],
        },
      }
    }
    case 'balance': {
      const every = pick(r, [2, 2.5, 3])
      const g = floor(Math.max(7, cols), Math.max(4, rows), [])
      const z = int(r, g.length)
      g[z][0] = 'S'
      g[int(r, g.length)][g[0].length - 1] = 'X'
      block(r, g, int(r, 3))
      return {
        theme,
        rows: text(g),
        key: 'painter',
        least: 2,
        rules: {
          sources: [{ kinds: [sheet], every: s(every) }],
          docks: [{ wants: blueBox, perMinute: rate(Math.min(1 / every, 2 / 5), 0.7 + 0.18 * r()) }],
          tray: ['belt', 'press', 'painter'],
        },
      }
    }
    case 'aisle': {
      const g = plain()
      const c = 2 + int(r, cols - 4)
      const wide = r() < 0.7
      const gap = int(r, rows)
      for (let z = 0; z < rows; z++) {
        g[z][c] = '#'
        if (wide && Math.abs(z - gap) > 0 && c + 1 < cols - 1) g[z][c + 1] = '#'
      }
      const press = r() < 0.5
      const every = pick(r, press ? [1.5, 2, 2.5] : [1, 1.5, 2])
      return {
        theme,
        rows: text(g),
        key: 'arm',
        least: 1,
        rules: {
          sources: [{ kinds: [press ? sheet : box], every: s(every) }],
          docks: [{ wants: box, perMinute: rate(Math.min(1 / every, press ? 0.8 : 1), 0.78 + 0.16 * r()) }],
          tray: press ? ['belt', 'arm', 'press'] : ['belt', 'arm'],
        },
      }
    }
    case 'pause': {
      const painter = r() < 0.5
      const g = plain()
      block(r, g, int(r, 3))
      const on = pick(r, [8, 10, 12, 15])
      const off = pick(r, [12, 15, 18, 20, 25])
      const cycle = painter ? 5 : 2.5
      return {
        theme,
        rows: text(g),
        key: 'buffer',
        least: 1,
        rules: {
          sources: [{ kinds: [painter ? box : sheet], every: s(1), rhythm: { on: s(on), off: s(off) } }],
          docks: [{ wants: painter ? blueBox : box, perMinute: rate(1 / cycle, 0.7 + 0.25 * r()) }],
          tray: ['belt', painter ? 'painter' : 'press', 'buffer'],
        },
      }
    }
    case 'truck': {
      const painter = r() < 0.4
      const g = plain()
      block(r, g, int(r, 3))
      const on = pick(r, [5, 6, 8, 10])
      const off = pick(r, [12, 15, 18, 20])
      return {
        theme,
        rows: text(g),
        key: 'buffer',
        least: 1,
        rules: {
          sources: [{ kinds: [painter ? box : sheet], every: s(2) }],
          docks: [
            { wants: painter ? blueBox : box, perMinute: rate(painter ? 0.2 : 0.4, 0.75 + 0.35 * r()), rhythm: { on: s(on), off: s(off) } },
          ],
          tray: ['belt', painter ? 'painter' : 'press', 'buffer'],
        },
      }
    }
    case 'crate': {
      const two = r() < 0.4
      const blue = r() < 0.4
      const R = Math.max(4, rows)
      const g = floor(Math.max(7, cols), R, [])
      g[two ? 0 : int(r, R)][0] = 'S'
      if (two) g[R - 1][0] = 'T'
      g[int(r, R)][g[0].length - 1] = 'X'
      block(r, g, int(r, 3))
      const every = pick(r, two ? [2.5, 3, 4] : [1.25, 1.5, 2])
      return {
        theme,
        rows: text(g),
        key: 'assembler',
        least: 1,
        rules: {
          sources: two
            ? [
                { kinds: [sheet], every: s(every) },
                { kinds: [r() < 0.4 ? box : sheet], every: s(every) },
              ]
            : [{ kinds: [sheet], every: s(every) }],
          docks: [
            {
              wants: blue ? blueCrate : crate,
              perMinute: rate(Math.min(two ? 1 / every : 0.5 / every, blue ? 1 / 5 : 1 / 3), 0.62 + 0.22 * r()),
            },
          ],
          tray: blue ? ['belt', 'press', 'painter', 'assembler'] : ['belt', 'press', 'assembler'],
        },
      }
    }
    case 'bypass': {
      const painter = r() < 0.5
      const [raw, done] = painter ? [box, blueBox] : [sheet, box]
      const kinds = pick(r, [
        [raw, done],
        [raw, done, done],
        [raw, done, done, raw],
        [done, raw, raw],
      ])
      const every = pick(r, painter ? [2, 2.5, 3] : [1, 1.5, 2])
      const g = plain()
      block(r, g, int(r, 3))
      return {
        theme,
        rows: text(g),
        key: 'sorter',
        least: 1,
        rules: {
          sources: [{ kinds, every: s(every) }],
          docks: [{ wants: done, perMinute: rate(1 / every, 0.76 + 0.18 * r()) }],
          tray: ['belt', painter ? 'painter' : 'press', 'sorter'],
          ...(!painter && { sortBy: 'box' as const }),
        },
      }
    }
    case 'sort': {
      const R = Math.max(4, rows)
      const g = floor(cols, R, [])
      g[int(r, R)][0] = 'S'
      g[0][cols - 1] = 'X'
      g[R - 1][cols - 1] = 'Y'
      block(r, g, int(r, 3))
      const work = r() < 0.6
      const every = pick(r, work ? [1.5, 2, 2.5] : [1, 1.5, 2])
      const kinds = pick(r, [
        [box, blueBox],
        [box, box, blueBox],
        [blueBox, box, box, blueBox],
      ])
      const blues = kinds.filter((k) => k === blueBox).length / kinds.length
      // With work to do, everything arrives as a sheet or a blue box, and one press serves one order.
      const real = work ? kinds.map((k) => (k === box ? sheet : k)) : kinds
      return {
        theme,
        rows: text(g),
        key: 'sorter',
        least: 1,
        rules: {
          sources: [{ kinds: real, every: s(every) }],
          docks: [
            { wants: box, perMinute: rate((1 - blues) / every, 0.7 + 0.2 * r()) },
            { wants: blueBox, perMinute: rate(blues / every, 0.7 + 0.2 * r()) },
          ],
          tray: work ? ['belt', 'press', 'sorter'] : ['belt', 'sorter'],
        },
      }
    }
    case 'scrap': {
      const painter = r() < 0.6
      const g = plain()
      const z = r() < 0.5 ? 0 : rows - 1
      const x = 2 + int(r, cols - 3)
      if (g[z][x] === '.') g[z][x] = 'B'
      block(r, g, int(r, 3))
      const every = pick(r, painter ? [2.5, 3, 4] : [1.5, 2])
      const kinds = pick(r, [
        [box, box, crackedBox],
        [box, crackedBox],
        [box, box, box, crackedBox],
        [box, crackedBox, box, box, crackedBox],
      ])
      const good = kinds.filter((k) => !k.cracked).length / kinds.length
      return {
        theme,
        rows: text(g),
        key: 'scanner',
        least: 1,
        rules: {
          sources: [{ kinds, every: s(every) }],
          docks: [
            { wants: painter ? blueBox : box, perMinute: rate(painter ? Math.min(good / every, 0.2) : good / every, 0.76 + 0.18 * r()) },
          ],
          tray: painter ? ['belt', 'painter', 'scanner'] : ['belt', 'scanner'],
        },
      }
    }
    case 'stops': {
      const g = plain()
      block(r, g, int(r, 3))
      const long = r() < 0.5
      const every = pick(r, [30, 36, 40, 45])
      const length = Math.round(every * (long ? 0.4 + 0.1 * r() : 0.2 + 0.15 * r()))
      const stop: Stop = { type: 'press', first: s(pick(r, [8, 10, 15])), every: s(every), length: s(length), shift: s(every) / 2 }
      const paint = !long && r() < 0.6
      const at = Math.max(1, cols - 4)
      if (paint) {
        for (const row of g) if (row[at] === '#' || row[at + 1] === '#') row[at] = row[at + 1] = '.'
        g[end][at] = 'C'
        g[end][at + 1] = '='
      }
      const supply = pick(r, long ? [2, 2.5] : [2, 3, 4])
      return {
        theme,
        rows: text(g),
        key: long ? 'press' : 'buffer',
        least: long ? 2 : 1,
        rules: {
          sources: [{ kinds: [sheet], every: s(supply) }],
          docks: [
            {
              wants: paint ? blueBox : box,
              perMinute: rate(paint ? Math.min(0.2, 1 / supply) : Math.min(0.4, 1 / supply), (long ? 0.8 : 0.72) + 0.18 * r()),
            },
          ],
          tray: ['belt', 'press', 'buffer'],
          stops: [stop],
        },
      }
    }
  }
}

export const levelOf = (p: Plan, over: Partial<DailyLevel> = {}): Level => {
  const draft = {
    ...p.rules,
    board: { cols: 0, rows: 0 },
    fixed: [],
    aisles: [],
    budget: 99999,
    area: 99,
    par: { cost: 0, area: 0 },
    ...over,
  }
  return decodeDaily(encodeDaily(p.theme, p.rows, draft), 'daily', '')
}

const count = (pieces: Piece[], type: PieceType) => pieces.filter((q) => q.type === type).length
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** Tries for a first line. Themes with more machines need more of them. */
const FIRST: Partial<Record<ThemeName, number>> = { balance: 30_000, crate: 40_000, scrap: 25_000, sort: 25_000, stops: 20_000 }
const QUICK = 14_000
/** Only a first polish. `calendar.ts check` gives every chosen puzzle much more. */
const POLISH = 12_000

export interface Kept {
  line: string
  theme: ThemeName
  score: number
  tries: number
  pieces: number
  machines: number
  /** How often it has been searched again since. */
  rounds?: number
  plain: string[]
  best: string[]
}

/**
 * How hard a puzzle probably feels. Mostly how many machines the player has to decide on, then how many
 * of them stand elsewhere than in the plainest line, how many kinds there are, and how rarely blind
 * trying works. Belts count little, because a long way is not a hard thought.
 */
export function scoreOf(level: Level, plain: Piece[], best: Piece[], effort: number) {
  const at = (q: Piece) => `${q.type} ${q.x} ${q.z} ${q.rot}`
  const known = new Set(plain.map(at))
  const machines = best.filter((q) => q.type !== 'belt')
  const plans = (level.stops?.length ?? 0) + [...level.sources, ...level.docks].filter((x) => x.rhythm).length
  return (
    machines.length * 2.2 +
    machines.filter((q) => !known.has(at(q))).length * 0.9 +
    new Set(machines.map((q) => q.type)).size * 0.9 +
    Math.log2(effort) * 0.35 +
    plans * 0.5 +
    (level.docks.length + level.sources.length - 2) * 0.5 +
    (best.length - machines.length) * 0.06
  )
}

/** Half of the order first, then three quarters, then all of it. Each step starts from the one before. */
function climb(level: Level, seed: number, start: Piece[][], tries: number): Found | null {
  let from = start
  let best: Found | null = null
  for (const share of [0.5, 0.75, 1]) {
    const step = { ...level, docks: level.docks.map((d) => ({ ...d, perMinute: Math.ceil(d.perMinute * share) })) }
    best = search(step, { goal: 'cost', tries, seed: seed + share * 100, from, until: () => true }).best
    if (!best) return null
    from = [best.pieces, ...start]
  }
  return best
}

/** Checks one idea. Returns nothing if it is broken, trivial or too hard to be fun. */
export function check(p: Plan, seed: number, why: (reason: string) => void, fewest: number, known: Piece[][] = []): Kept | null {
  const no = (reason: string) => (why(reason), null)
  const open = levelOf(p)
  const tries = FIRST[p.theme] ?? QUICK

  // First any line that delivers at all, then the cheapest of that kind: the plainest thing to build.
  // It must not be enough.
  const easy = { ...open, docks: open.docks.map((d) => ({ ...d, perMinute: Math.max(2, Math.ceil(d.perMinute * 0.25)) })) }
  const { best: any } = search(easy, { goal: 'cost', tries, seed: seed + 2, from: known, until: () => true })
  if (!any) return no('unsolved')
  const plain = search(easy, { goal: 'cost', tries: 8000, seed: seed + 3, from: [any.pieces] }).best!
  if (fastRun(open, plain.pieces).met) return no('plain')

  // Then lines that meet the order, twice, so it was not luck. Then polished, for price and for floor.
  const start = [...known, any.pieces, plain.pieces]
  const one = climb(open, seed, start, tries)
  const two = one && climb(open, seed + 1, start, tries)
  if (!one || !two) return no('too hard')
  const from = [one.pieces, two.pieces]
  const cheap = search(open, { goal: 'cost', tries: POLISH, seed: seed + 5, from }).best!
  const small = search(open, { goal: 'area', tries: POLISH, seed: seed + 6, from: [...from, cheap.pieces] }).best!
  // One and the same line has to earn all three stars.
  const best = small.cost <= cheap.cost + 30 ? small : cheap
  if (!flows(open, best.pieces)) return no('dead end')
  if (best.pieces.filter((q) => q.type !== 'belt').length < fewest) return no('too small')
  const machines = best.pieces.filter((q) => MACHINES.includes(q.type)).length
  if (best.pieces.length < 5 || machines < 1 || count(best.pieces, p.key) < p.least) return no('key not needed')
  const over = {
    budget: best.cost + (best.cost > 300 ? 20 : 10),
    area: best.area,
    par: { cost: Math.min(best.cost, cheap.cost), area: Math.min(best.area, small.area) },
  }
  const real = levelOf(p, over)
  const wins = (f: Found) => f.cost <= over.budget && f.area <= over.area
  // Without the piece it is about, three stars must be out of reach.
  if (p.least === 1) {
    const without = { ...real, tray: real.tray.filter((t) => t !== p.key) }
    const { best: other } = search(without, { goal: 'cost', tries: QUICK, seed: seed + 7, until: wins })
    if (other && wins(other)) return no('works without key')
  }
  const needed: number[] = []
  for (let i = 0; i < 2; i++) {
    const { best: b, tries: n } = search(real, { goal: 'cost', tries: 15_000, seed: seed + 11 + i, until: wins })
    needed.push(b && wins(b) ? n : 60_000)
  }
  const effort = median(needed)
  // Found at once by blind trying: not a puzzle.
  if (effort < 150) return no('trivial')

  const score = scoreOf(real, plain.pieces, best.pieces, effort)
  return {
    line: encodeDaily(p.theme, p.rows, { ...p.rules, board: real.board, fixed: [], aisles: [], ...over }),
    theme: p.theme,
    score,
    tries: effort,
    pieces: best.pieces.length,
    machines,
    plain: draw(real, plain.pieces),
    best: draw(real, best.pieces),
  }
}

// Other tools import this file. It only starts by itself under its own name.
if (/daily[^/]*\.mjs$/.test(process.argv[1] ?? '')) {
  const [seed, seconds, file] = [+process.argv[2], +process.argv[3], process.argv[4]]
  // Themes that rarely pass the check can be asked for by name, and then get more tries.
  const only = process.argv.slice(6)
  const fewest = +(process.argv[5] ?? 1)
  if (only.length) for (const t of only) FIRST[t as ThemeName] = (FIRST[t as ThemeName] ?? QUICK) * 2
  const r = rng(seed)
  const end = Date.now() + seconds * 1000
  let [asked, kept] = [0, 0]
  const log: Record<string, number> = {}
  while (Date.now() < end) {
    const plan = fewest >= 3 ? heavy(r) : invent(r)
    if (only.length && !only.includes(plan.theme)) continue
    asked++
    const note = (what: string) => (log[`${plan.theme} ${what}`] = (log[`${plan.theme} ${what}`] ?? 0) + 1)
    let start: Piece[][] = []
    if (fewest >= 3) {
      // For heavy ones the order is set by what the floor can give at best.
      const top = most(levelOf(plan), 45_000, seed * 1000 + asked + 500)
      plan.rules.docks = plan.rules.docks.map((d, i) => ({ ...d, perMinute: Math.floor(top.delivered[i] * (0.88 + 0.08 * r())) }))
      if (plan.rules.docks.some((d) => d.perMinute < 4)) {
        note('gives nothing')
        continue
      }
      start = [top.pieces]
    }
    const good = check(plan, seed * 1000 + asked, note, fewest, start)
    if (!good) continue
    kept++
    note('KEPT')
    appendFileSync(file, `${JSON.stringify(good)}\n`)
  }
  console.log(`seed ${seed}: kept ${kept} of ${asked}`, JSON.stringify(log))
}
