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

/**
 * Spreads a pool of puzzles over the year: `node calendar.mjs plan <out> <pool files...>` picks and
 * orders them, `node calendar.mjs check <in> <out> <part> <parts> <seconds>` searches every one of them
 * again with fresh seeds,
 * `node calendar.mjs spares <out> <plan> <checked files...> -- <pool files...>` finds replacements for
 * puzzles whose best line turned out to do without their key piece, and `node calendar.mjs ship
 * <checked files...>` puts it all together and writes the two files.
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

function plan(out: string, files: string[]) {
  const seen = new Set<string>()
  // A later file replaces the same puzzle in an earlier one, so checked versions win over raw ones.
  const latest = new Map<string, Kept>()
  for (const k of files.flatMap(read) as Kept[]) latest.set(k.line.slice(0, k.line.lastIndexOf(';')), k)
  const pool = [...latest.values()]
    .filter((k: Kept) => {
      const level = decodeDaily(k.line, 'x', '')
      if (!flows(level, placedOn(level, k.best))) return false
      if (dull(level, k)) return false
      const key = shapeOf(k)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((k: Kept) => {
      const level = decodeDaily(k.line, 'x', '')
      return { ...k, score: scoreOf(level, placedOn(level, k.plain), placedOn(level, k.best, 500), k.tries) }
    })
    .sort((a: Kept, b: Kept) => a.score - b.score) as Kept[]
  console.log(`${pool.length} different puzzles in the pool, ${DAYS} needed`)
  const weeks = DAYS / 7
  if (pool.length < DAYS) throw new Error('The pool is too small.')
  const bands = Array.from({ length: 7 }, (_, d) => pool.slice(Math.floor((d * pool.length) / 7), Math.floor(((d + 1) * pool.length) / 7)))
  const r = rng(20261221)
  // Go through the year and take, from the band of each weekday, a theme that has not been on lately.
  for (let attempt = 0; attempt < 4000; attempt++) {
    const rest = bands.map((b) => [...b])
    const year: Kept[] = []
    for (let day = 0; day < DAYS; day++) {
      const band = rest[day % 7]
      const spare = band.length - (weeks - Math.floor(day / 7) - 1)
      const lately = (k: Kept, n: number) => year.slice(-n).some((y) => y.theme === k.theme)
      const first = (k: Kept) => day === DAYS - 1 && k.theme === year[0].theme
      const fits = band.filter((k) => !lately(k, 1) && !first(k))
      // Best is a theme that was on neither in the last days nor on this weekday lately.
      const weekly = (k: Kept, weeks: number) =>
        Array.from({ length: weeks }, (_, w) => year[day - 7 * (w + 1)]).some((y) => y?.theme === k.theme)
      const options =
        [
          fits.filter((k) => !lately(k, 3) && !weekly(k, 2)),
          fits.filter((k) => !lately(k, 2) && !weekly(k, 1)),
          fits.filter((k) => !weekly(k, 1)),
          fits,
        ].find((list) => list.length) ?? []
      if (spare < 1 || !options.length) break
      // A theme that is still left often has to come soon, or the last weeks would be all alike.
      const left = (k: Kept) => band.filter((x) => x.theme === k.theme).length
      const most = Math.max(...options.map(left))
      const taken = pick(
        r,
        options.filter((k) => left(k) >= most * 0.7),
      )
      band.splice(band.indexOf(taken), 1)
      year.push(taken)
    }
    if (year.length < DAYS) continue
    write(
      out,
      year.map((k, day) => ({ ...k, day })),
    )
    console.log(`planned after ${attempt + 1} attempts`)
    return
  }
  throw new Error('No order found.')
}

/** Rounds of fresh searching that every shipped puzzle has been through. */
const ROUNDS = 3

/** Tightens the limits if a fresh search finds a better line, so that "our best" is worth the name. */
function check(input: string, out: string, part: number, parts: number, seconds: number) {
  const days = (read(input) as Day[]).filter((d) => d.day % parts === part)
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

/** All orders of a week. */
function orders<T>(list: T[]): T[][] {
  return list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((o) => [x, ...o]))
}

/** By how much a week gets easier where it should get harder. */
const slips = (week: Day[]) => week.reduce((n, d, i) => n + (i ? Math.max(0, week[i - 1].score - d.score) : 0), 0)
/** Whether no theme follows itself anywhere, also from the last day to the first. */
const mixed = (year: Day[]) => year.every((d, i) => d.theme !== year[(i + 1) % year.length].theme)

/**
 * A better line can change how hard a puzzle is. Every week is put in order again. Where that would put
 * a theme next to itself, a day changes places with the same weekday of another week.
 */
function sortWeeks(days: Day[]): Day[] {
  const year = [...days]
  const weekOf = (w: number) => year.slice(w * 7, w * 7 + 7)
  const put = (w: number, week: Day[]) => year.splice(w * 7, 7, ...week)
  const settle = (w: number) => {
    const before = weekOf(w)
    for (const o of orders(before)) {
      if (slips(o) > 0) continue
      put(w, o)
      if (mixed(year)) return true
    }
    put(w, before)
    return false
  }
  const weeks = year.length / 7
  for (let w = 0; w < weeks; w++) {
    if (slips(weekOf(w)) === 0 || settle(w)) continue
    search: for (let d = 0; d < 7; d++) {
      for (let v = 0; v < weeks; v++) {
        const [a, b] = [w * 7 + d, v * 7 + d]
        if (v === w || slips(weekOf(v)) > 0) continue
        const swap = () => ([year[a], year[b]] = [year[b], year[a]])
        swap()
        if (slips(weekOf(v)) === 0 && settle(w) && mixed(year)) break search
        swap()
      }
    }
    if (slips(weekOf(w)) > 0) throw new Error(`week ${w} cannot be put in order`)
  }
  return year.map((d, day) => ({ ...d, day }))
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

/** For every day whose best line lost its key piece: a few unused puzzles of about the same difficulty. */
function spares(out: string, planned: string, checked: string[], pool: string[]) {
  const was = new Map((read(planned) as Day[]).map((d) => [d.day, d.score]))
  const days = checked.flatMap(read) as Day[]
  const used = new Set(days.map(headOf))
  const shapes = new Set(days.map(shapeOf))
  const free = (pool.flatMap(read) as Kept[])
    .filter((k) => {
      const level = decodeDaily(k.line, 'x', '')
      return (
        !used.has(headOf(k)) &&
        !shapes.has(shapeOf(k)) &&
        flows(level, placedOn(level, k.best)) &&
        !dull(level, k) &&
        usesKey(k.line, k.best)
      )
    })
    .map(rescore)
  const chosen: Kept[] = []
  for (const d of days.filter((x) => !usesKey(x.line, x.best))) {
    const near = free.sort((a, b) => Math.abs(a.score - was.get(d.day)!) - Math.abs(b.score - was.get(d.day)!))
    chosen.push(...near.splice(0, 3))
  }
  write(
    out,
    chosen.map((k, i) => ({ ...k, rounds: 0, day: 1000 + i })),
  )
  console.log(`${chosen.length} spares`)
}

function ship(files: string[]) {
  const all = (files.flatMap(read) as Day[]).map(rescore).sort((a, b) => a.day - b.day)
  const extra = all.filter((d) => d.day >= 1000 && usesKey(d.line, d.best))
  const year = all.filter((d) => d.day < 1000)
  for (const d of year.filter((x) => !usesKey(x.line, x.best))) {
    const [before, after] = [year[(d.day + DAYS - 1) % DAYS], year[(d.day + 1) % DAYS]]
    const middle = d.day % 7 === 0 ? after.score - 0.5 : d.day % 7 === 6 ? before.score + 0.5 : (before.score + after.score) / 2
    const fits = extra.filter((e) => e.theme !== before.theme && e.theme !== after.theme)
    const taken = fits.reduce((a, b) => (Math.abs(b.score - middle) < Math.abs(a.score - middle) ? b : a))
    extra.splice(extra.indexOf(taken), 1)
    console.log(
      `day ${d.day}: ${d.theme} ${d.score.toFixed(1)} replaced by ${taken.theme} ${taken.score.toFixed(1)}, between ${before.score.toFixed(1)} and ${after.score.toFixed(1)}`,
    )
    year[d.day] = { ...taken, day: d.day }
  }
  const days = sortWeeks(year)
  const bad = days.filter((d) => !earnsAll(decodeDaily(d.line, 'x', ''), d.best) || meets(decodeDaily(d.line, 'x', ''), d.plain))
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

if (mode === 'plan') plan(args[0], args.slice(1))
if (mode === 'check') check(args[0], args[1], +args[2], +args[3], +args[4])
if (mode === 'spares') {
  const cut = args.indexOf('--')
  spares(args[0], args[1], args.slice(2, cut), args.slice(cut + 1))
}
if (mode === 'ship') ship(args)
