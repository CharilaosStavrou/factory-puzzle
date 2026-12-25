import { CATALOG, TICKS } from './catalog'
import { rowsOf } from './sim'
import type { Level, PieceType } from './types'

/** Seconds that one page of the plan shows. */
export const PLAN_SPAN = 80

/** One line of the plan: who stands still, and when. All times are in steps from the press on Play. */
export interface PlanRow {
  key: string
  name: string
  type: PieceType
  /** `stop` is a machine at rest, `pause` a source or truck that is away. */
  what: 'stop' | 'pause'
  first: number
  every: number
  length: number
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Everything on a level that ever stands still by plan. Nothing else ever does. */
export function planOf(level: Level): PlanRow[] {
  const pause = (type: 'source' | 'dock', list: { rhythm?: { on: number; off: number } }[]) =>
    list.flatMap(({ rhythm }, i): PlanRow[] => {
      if (!rhythm) return []
      const name = `${type === 'source' ? 'Source' : 'Truck'}${list.length > 1 ? ` ${i + 1}` : ''}`
      return [{ key: type + i, name, type, what: 'pause', first: rhythm.on, every: rhythm.on + rhythm.off, length: rhythm.off }]
    })
  const stops = (level.stops ?? []).flatMap((s) => {
    const n = rowsOf(s)
    return Array.from({ length: n }, (_, i): PlanRow => {
      const name = `${cap(CATALOG[s.type].name)}${n > 1 ? ` ${i + 1}` : ''}`
      return { key: s.type + i, name, type: s.type, what: 'stop', first: s.first + i * s.shift, every: s.every, length: s.length }
    })
  })
  return [...pause('source', level.sources), ...stops, ...pause('dock', level.docks)]
}

/** The stretches in which a row rests, cut to one page. In seconds. */
export function restsOn(row: PlanRow, page = 0) {
  const [from, to] = [page * PLAN_SPAN, (page + 1) * PLAN_SPAN]
  const out: { at: number; length: number }[] = []
  for (let t = row.first / TICKS; t < to; t += row.every / TICKS) {
    const [a, b] = [Math.max(t, from), Math.min(t + row.length / TICKS, to)]
    if (b > a) out.push({ at: a - from, length: b - a })
  }
  return out
}

/** The same in words, for the ones who cannot see the strip. */
export const sayRow = (r: PlanRow) =>
  `${r.name} ${r.what === 'stop' ? 'stops' : 'is away'} for ${r.length / TICKS} seconds every ${r.every / TICKS} seconds, first after ${r.first / TICKS} seconds.`
