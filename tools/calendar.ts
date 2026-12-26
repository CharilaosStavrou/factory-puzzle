import { readFileSync, writeFileSync } from 'node:fs'
import { decodeDaily } from '../src/daily/code'
import { DAYS } from '../src/daily/day'
import { placedOn } from '../src/levels/map'
import { indexCells, linksOf } from '../src/sim/grid'
import { judge } from '../src/sim/report'
import type { ThemeName } from '../src/daily/themes'
import type { Level, Piece, PieceType } from '../src/sim/types'
import { scoreOf, type Kept } from './daily'
import { fastRun } from './fast'
import { pick, rng } from './random'
import { draw, flows, search } from './search'
import { machinesOf } from './shape'

/**
 * Keeps the year of daily puzzles varied. `node calendar.mjs renew <out> <seed> <pool files...>` leaves the days
 * that have been played and as many others as it can, and fills the rest from a pool of new puzzles.
 * `node calendar.mjs check <in> <out> <part> <parts> <seconds>` searches the new ones again with fresh
 * seeds. A better line can turn a puzzle into one that is there too often, so both take turns until
 * nothing changes. `node calendar.mjs ship <file>` then writes the two files of the game.
 */
export interface Day extends Kept {
  day: number
}
const [mode, ...args] = process.argv.slice(2)
const read = (file: string) =>
  readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
const write = (file: string, list: unknown[]) => writeFileSync(file, `${list.map((x) => JSON.stringify(x)).join('\n')}\n`)

/** The same machines in the same shape are the same puzzle, wherever they stand on the floor. */
function shapeOf(k: Kept) {
  const rows = k.best.map((r) => r.replaceAll('#', '.')).filter((r) => /[^. ]/.test(r))
  return `${k.theme} ${rows.join('|')}`
}

/** Nothing but belts to rethink, or a long walk to lay by hand. */
function dull(level: Level, k: Kept) {
  const at = (p: Piece) => `${p.type} ${p.x} ${p.z}`
  const plain = new Set(placedOn(level, k.plain).map(at))
  const best = placedOn(level, k.best, 500)
  return best.filter((p) => p.type === 'belt').length > 12 || best.every((p) => p.type === 'belt' || plain.has(at(p)))
}

/** Days that somebody may have played already, somewhere in the world, when the year was last changed. */
export const PLAYED = 7
/** Nearly the same answer means the same machines, however they stand on the floor. */
export const SAME_ANSWER = 8
/** Too much alike or too tedious, found by playing them: 31 May, 18 July and 28 November 2027. */
const WEAK = [161, 209, 342]

interface Slot extends Kept {
  machinery: string
  /** The day it is on now, if it is not new. */
  home: number
}

function renew(out: string, seed: number, files: string[]) {
  const lines = (JSON.parse(readFileSync('src/daily/year.json', 'utf8')) as { puzzles: string[] }).puzzles
  const known = JSON.parse(readFileSync('tools/year-solutions.json', 'utf8')) as {
    best: string
    plain: string
    score: number
    tries: number
  }[]
  const slot = (k: Kept, home: number): Slot => {
    const level = decodeDaily(k.line, 'x', '')
    return { ...(home < 0 ? rescore(k) : k), home, machinery: machinesOf(placedOn(level, k.best)) }
  }
  const now = lines.map((line, i) => {
    const { best, plain, score, tries } = known[i]
    const theme = line.split(';')[0] as ThemeName
    return slot({ line, theme, score, tries, pieces: 0, machines: 0, rounds: ROUNDS, best: best.split('|'), plain: plain.split('|') }, i)
  })
  // A later file replaces the same puzzle in an earlier one, so checked versions win over raw ones.
  const latest = new Map<string, Kept>()
  for (const k of files.flatMap(read) as Kept[]) latest.set(headOf(k), k)
  const seen = new Set(now.flatMap((d) => [headOf(d), shapeOf(d)]))
  const fresh = [...latest.values()].filter((k) => {
    const level = decodeDaily(k.line, 'x', '')
    if (seen.has(headOf(k)) || seen.has(shapeOf(k)) || dull(level, k) || !usesKey(k.line, k.best)) return false
    if (!flows(level, placedOn(level, k.best)) || meets(level, k.plain)) return false
    seen.add(shapeOf(k))
    return true
  })
  const weak = WEAK.map((d) => lines[d])
  const all = [...now.filter((d) => !weak.includes(d.line)), ...fresh.map((k) => slot(k, -1))]

  const r = rng(seed)
  const weekday = Array.from({ length: 7 }, (_, d) => now.filter((_, i) => i % 7 === d).reduce((n, x) => n + x.score, 0) / (DAYS / 7))
  // Start from the year as it is. The weak days and the surplus are pushed out by the costs below.
  const year = now.map((d) => (weak.includes(d.line) ? all.find((k) => k.home < 0)! : d))
  const inUse = new Map<Slot, number>()
  year.forEach((d) => inUse.set(d, (inUse.get(d) ?? 0) + 1))
  const often = new Map<string, number>()
  year.forEach((d) => often.set(d.machinery, (often.get(d.machinery) ?? 0) + 1))
  const BLOCK = 21
  const lids = Array<number>(DAYS / BLOCK).fill(0)
  year.forEach((d, i) => d.theme === 'crate' && lids[Math.floor(i / BLOCK)]++)

  const at = (i: number) => year[(i + DAYS) % DAYS]
  /** What is wrong with one day and its neighbourhood. */
  const local = (i: number) => {
    const d = at(i)
    const home = (i + DAYS) % DAYS
    const day = home % 7
    let cost = 0.25 * (d.score - weekday[day]) ** 2 - (d.home === home ? 20 : 0) + (d.home >= 0 && d.home !== home ? 5 : 0)
    if (day > 0) cost += 60 * Math.max(0, at(i - 1).score - d.score)
    for (let k = 1; k <= 10; k++) {
      const o = at(i - k)
      if (k === 1 && o.theme === d.theme) cost += 60
      if (o.machinery === d.machinery) cost += k < 5 ? 28 : 10
    }
    return cost
  }
  const surplus = (n: number) => 60 * Math.max(0, n - SAME_ANSWER)
  // Between two and four lids in every three weeks.
  const lidCost = (n: number) => 30 * Math.max(0, 2 - n) + 20 * Math.max(0, n - 4)
  const total = () => {
    let sum = [...often.values()].reduce((n, x) => n + surplus(x), 0) + lids.reduce((n, x) => n + lidCost(x), 0)
    for (let i = 0; i < DAYS; i++) sum += local(i)
    return sum
  }
  /** Everything a week touches: itself, and the ten days after it that look back on it. */
  const around = (week: number) => {
    let sum = 0
    for (let i = week * 7; i < week * 7 + 17; i++) sum += local(i)
    return sum
  }
  const take = (i: number, by: 1 | -1) => {
    const d = year[i]
    const n = often.get(d.machinery) ?? 0
    often.set(d.machinery, n + by)
    inUse.set(d, (inUse.get(d) ?? 0) + by)
    let delta = surplus(n + by) - surplus(n)
    if (d.theme === 'crate') {
      const block = Math.floor(i / BLOCK)
      delta += lidCost(lids[block] + by) - lidCost(lids[block])
      lids[block] += by
    }
    return delta
  }
  /** Puts another puzzle into a week. The week is then in order of difficulty again, apart from played days. */
  const put = (i: number, d: Slot) => {
    let delta = take(i, -1)
    year[i] = d
    delta += take(i, 1)
    const from = Math.max(PLAYED, i - (i % 7))
    const free = year.slice(from, i - (i % 7) + 7).sort((a, b) => a.score - b.score)
    year.splice(from, free.length, ...free)
    return delta
  }
  const STEPS = 6_000_000
  for (let step = 0; step < STEPS; step++) {
    const heat = 20 * (1 - step / STEPS) ** 2 + 0.02
    const i = PLAYED + Math.floor(r() * (DAYS - PLAYED))
    const week = Math.floor(i / 7)
    const j = PLAYED + Math.floor(r() * (DAYS - PLAYED))
    const other = Math.floor(j / 7)
    // Weeks close to each other share their neighbourhood, which would be counted twice.
    const apart = Math.abs(week - other)
    const swap = r() < 0.35 && apart > 3 && apart < DAYS / 7 - 3
    const [a, b] = [year[i], year[j]]
    const next = swap ? b : r() < 0.3 && !inUse.get(now[i]) ? now[i] : pick(r, all)
    if (!swap && (inUse.get(next) || weak.includes(next.line))) continue
    // Time is better spent on puzzles that there is still room for.
    if (!swap && next.machinery !== a.machinery && (often.get(next.machinery) ?? 0) >= SAME_ANSWER && r() < 0.95) continue
    const before = around(week) + (swap ? around(other) : 0)
    let delta = put(i, next) + (swap ? put(j, a) : 0)
    delta += around(week) + (swap ? around(other) : 0) - before
    if (delta <= 0 || r() < Math.exp(-delta / heat)) continue
    put(year.indexOf(next), a)
    if (swap) put(year.indexOf(a, other * 7), b)
  }
  const counts = [...often.values()].sort((a, b) => b - a)
  const slipping = year.filter((d, i) => i % 7 > 0 && year[i - 1].score > d.score).length
  const beside = year.filter((d, i) => d.theme === at(i + 1).theme).length
  console.log(
    `cost ${total().toFixed(0)}; ${all.length} candidates; ${year.filter((d, i) => d.home === i).length} days unchanged, ${year.filter((d) => d.home < 0).length} new;`,
    `machines ${counts.filter(Boolean).length} sets, at most ${counts[0]} days; lids ${lids.reduce((a, b) => a + b)} (${lids.join(' ')}); ${slipping} slips, ${beside} themes repeated`,
  )
  const stock = new Map<string, number>()
  for (const k of all) stock.set(k.machinery, (stock.get(k.machinery) ?? 0) + 1)
  const room = [...stock.values()].reduce((n, x) => n + Math.min(SAME_ANSWER, x), 0)
  console.log(`the pool could fill ${room} of ${DAYS} days`)
  const over = [...often].filter(([, n]) => n > SAME_ANSWER)
  if (over.length) console.log(`too often: ${over.map(([m, n]) => `${m} ${n}`).join('; ')}`)
  write(
    out,
    year.map(({ home, machinery, ...d }, day) => ({ ...d, day, was: home, machinery })),
  )
}

/** Rounds of fresh searching that every shipped puzzle has been through. */
const ROUNDS = 3

/** Tightens the limits if a fresh search finds a better line, so that "our best" is worth the name. */
function check(input: string, out: string, part: number, parts: number, seconds: number) {
  const days = (read(input) as Day[]).filter((d) => (d.rounds ?? 0) < ROUNDS).filter((_, i) => i % parts === part)
  const due = days.reduce((n, d) => n + ROUNDS - (d.rounds ?? 0), 0)
  const ms = (seconds * 1000) / Math.max(1, due) / 2
  const improved = Array<number>(ROUNDS).fill(0)
  for (const d of days) {
    const level = decodeDaily(d.line, 'x', '')
    const head = d.line.slice(0, d.line.lastIndexOf(';'))
    for (let round = (d.rounds ?? 0) + 1; round <= ROUNDS; round++) {
      const known = placedOn(level, d.best, 200_000)
      const cheap = search(level, { goal: 'cost', tries: Infinity, ms, seed: round * 7000 + d.day, from: [known] }).best!
      const small = search(level, { goal: 'area', tries: Infinity, ms, seed: round * 9000 + d.day, from: [known, cheap.pieces] }).best!
      const found = [cheap, small].filter((f) => flows(level, f.pieces))
      d.rounds = round
      if (!found.some((f) => f.cost < level.par.cost || f.area < level.par.area)) continue
      improved[round - 1]++
      const [a, b] = [found[0], found.at(-1)!]
      const next = b.cost <= a.cost + 30 ? b : a
      level.par = {
        cost: Math.min(level.par.cost, ...found.map((f) => f.cost)),
        area: Math.min(level.par.area, ...found.map((f) => f.area)),
      }
      d.line = `${head};${next.cost + (next.cost > 300 ? 20 : 10)},${next.area},${level.par.cost},${level.par.area}`
      d.best = draw(level, next.pieces)
    }
  }
  write(out, days)
  console.log(`part ${part}: ${days.length} puzzles, ${due} searches, improved per round: ${improved}`)
}

/** The piece each kind of puzzle is about. Its hints name it, so the best line has to use it. */
const KEY: Record<ThemeName, PieceType[]> = {
  twin: [],
  balance: ['press', 'painter'],
  aisle: ['arm'],
  pause: ['buffer'],
  truck: ['buffer'],
  crate: ['assembler'],
  bypass: ['sorter'],
  sort: ['sorter'],
  scrap: ['scanner'],
  stops: [],
}
export function usesKey(line: string, map: string[]) {
  const theme = line.split(';')[0] as ThemeName
  const level = decodeDaily(line, 'x', '')
  const placed = placedOn(level, map)
  const used = placed.map((p) => p.type)
  // Two of the same machine in a row do nothing but park a part. That is a trick with the clock, not an idea.
  const all = [...level.fixed, ...placed]
  for (const [p, exits] of linksOf(all, level.aisles, indexCells(all)))
    if (['press', 'painter'].includes(p.type) && exits.length === 1 && exits[0].to.type === p.type) return false
  if (theme === 'twin') return used.filter((t) => t === 'press' || t === 'painter').length > 1
  if (theme === 'stops') return used.includes('buffer') || used.filter((t) => t === 'press').length > 1
  return KEY[theme].every((t) => used.includes(t))
}
const headOf = (k: Kept) => k.line.slice(0, k.line.lastIndexOf(';'))
const rescore = <T extends Kept>(k: T): T => {
  const level = decodeDaily(k.line, 'x', '')
  return { ...k, score: scoreOf(level, placedOn(level, k.plain), placedOn(level, k.best, 500), k.tries) }
}

function ship(file: string) {
  const days = read(file) as Day[]
  const bad = days.filter((d) => {
    const level = decodeDaily(d.line, 'x', '')
    return !earnsAll(level, d.best) || meets(level, d.plain) || !usesKey(d.line, d.best) || (d.rounds ?? 0) < ROUNDS
  })
  if (days.length !== DAYS || bad.length) throw new Error(`${days.length} days, not good: ${bad.map((d) => d.day)}`)
  writeFileSync('src/daily/year.json', `${JSON.stringify({ puzzles: days.map((d) => d.line) }, null, 0)}\n`)
  // Only for the tests and the report. The game never loads it.
  writeFileSync(
    'tools/year-solutions.json',
    `[\n${days.map((d) => JSON.stringify({ best: d.best.join('|'), plain: d.plain.join('|'), score: +d.score.toFixed(2), tries: d.tries })).join(',\n')}\n]\n`,
  )
  console.log('shipped')
}

function earnsAll(level: Level, map: string[]) {
  const r = judge(level, placedOn(level, map))
  return r.stars.order && r.stars.budget && r.stars.area
}
const meets = (level: Level, map: string[]) => fastRun(level, placedOn(level, map)).met

if (mode === 'renew') renew(args[0], +args[1], args.slice(2))
if (mode === 'check') check(args[0], args[1], +args[2], +args[3], +args[4])
if (mode === 'ship') ship(args[0])
