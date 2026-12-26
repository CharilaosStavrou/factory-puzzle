import { TICKS } from '../sim/catalog'
import type { Level, PartKind, PieceType, Rhythm, SourceSpec, Stop } from '../sim/types'
import { readMap } from '../levels/map'
import { THEMES, type ThemeName } from './themes'

/**
 * A daily puzzle as one short line of text:
 *
 *   theme ; floor ; tray ; sources ; orders ; stops ; budget,area,price,floor of the best known line
 *   twin  ; ....|S..X ; bp ; s40 ; b22 ; P200.800.360.400 ; 380,9,370,9
 *
 * Times are counted in steps. `tools/daily.ts` writes these lines and `decodeDaily` reads them.
 */
export const KIND: Record<string, PartKind> = {
  s: { shape: 'sheet', paint: 'none' },
  b: { shape: 'box', paint: 'none' },
  c: { shape: 'crate', paint: 'none', lid: 'none' },
  S: { shape: 'sheet', paint: 'blue' },
  B: { shape: 'box', paint: 'blue' },
  C: { shape: 'crate', paint: 'blue', lid: 'blue' },
  // Crates in two colours: only the lid is blue, or only the box.
  d: { shape: 'crate', paint: 'none', lid: 'blue' },
  D: { shape: 'crate', paint: 'blue', lid: 'none' },
  x: { shape: 'box', paint: 'none', cracked: true },
  y: { shape: 'sheet', paint: 'none', cracked: true },
}
const PIECE: Record<string, PieceType> = {
  b: 'belt',
  p: 'press',
  c: 'painter',
  a: 'arm',
  q: 'buffer',
  j: 'assembler',
  k: 'scanner',
  z: 'sorter',
}
export const letterOf = <T>(table: Record<string, T>, value: T) =>
  Object.keys(table).find((k) => JSON.stringify(table[k]) === JSON.stringify(value)) ?? '?'

const rhythmText = (r?: Rhythm) => (r ? `/${r.on}.${r.off}` : '')
const readRhythm = (text?: string): Rhythm | undefined => {
  if (!text) return undefined
  const [on, off] = text.split('.').map(Number)
  return { on, off }
}

/** The floor in one letter per tile. All fixed machines point to the right. */
const openRow = (row: string) => [...row].map((c) => (/[PCAQJKZ]/.test(c) ? `${c}>` : c)).join(' ')

export type DailyLevel = Omit<Level, 'id' | 'name' | 'hints' | 'idea' | 'ideaAfter' | 'hall'>

export function encodeDaily(theme: ThemeName, rows: string[], l: DailyLevel): string {
  return [
    theme,
    rows.join('|'),
    l.tray.map((t) => letterOf(PIECE, t)).join('') + (l.sortBy === 'box' ? '!' : ''),
    l.sources.map((s) => s.kinds.map((k) => letterOf(KIND, k)).join('') + s.every + rhythmText(s.rhythm)).join('+'),
    l.docks.map((d) => letterOf(KIND, d.wants) + d.perMinute + rhythmText(d.rhythm)).join('+'),
    (l.stops ?? []).map((s) => `${letterOf(PIECE, s.type).toUpperCase()}${s.first}.${s.every}.${s.length}.${s.shift}`).join('+'),
    [l.budget, l.area, l.par.cost, l.par.area].join(','),
  ].join(';')
}

export function decodeDaily(line: string, id: string, name: string): Level {
  const [theme, floor, tray, sources, docks, stops, limits] = line.split(';')
  const { pieces, aisles, cols } = readMap(floor.split('|').map(openRow), -90)
  const [budget, area, cost, tiles] = limits.split(',').map(Number)
  const t = THEMES[theme as ThemeName]
  const level: Level = {
    id,
    name,
    hall: t.hall,
    board: { cols, rows: floor.split('|').length },
    fixed: pieces,
    aisles,
    tray: [...tray.replace('!', '')].map((c) => PIECE[c]),
    sources: sources.split('+').map((text): SourceSpec => {
      const [, kinds, every, rhythm] = /^([a-zA-Z]+)(\d+)(?:\/(.+))?$/.exec(text)!
      const r = readRhythm(rhythm)
      return { kinds: [...kinds].map((k) => KIND[k]), every: +every, ...(r && { rhythm: r }) }
    }),
    docks: docks.split('+').map((text) => {
      const [, kind, perMinute, rhythm] = /^([a-zA-Z])(\d+)(?:\/(.+))?$/.exec(text)!
      const r = readRhythm(rhythm)
      return { wants: KIND[kind], perMinute: +perMinute, ...(r && { rhythm: r }) }
    }),
    budget,
    area,
    par: { cost, area: tiles },
    ...(tray.endsWith('!') && { sortBy: 'box' as const }),
    ...(stops && {
      stops: stops.split('+').map((text): Stop => {
        const [first, every, length, shift] = text.slice(1).split('.').map(Number)
        return { type: PIECE[text[0].toLowerCase()], first, every, length, shift }
      }),
    }),
    idea: { name: t.name, text: t.after },
    ideaAfter: 'order',
    hints: { where: { text: t.where, cells: [] }, idea: t.hint, piece: { text: t.pieceText, type: t.piece } },
  }
  // "The same machine again" is a painter on some days.
  if (!level.tray.includes(t.piece)) level.hints.piece.type = level.tray[1]
  const look = t.look === 'dock' ? 'dock' : 'source'
  level.hints.where.cells = pieces.filter((p) => p.type === look).map(({ x, z }) => ({ x, z }))
  level.note = noteOf(level)
  return level
}

/** One plain line about what is special today. The plan and the floor show the rest. */
function noteOf({ stops, sources, docks }: Level): string {
  const sec = (steps: number) => `${steps / TICKS} s`
  if (stops) return `The ${stops[0].type} stops for ${sec(stops[0].length)} every ${sec(stops[0].every)}`
  const truck = docks[0].rhythm
  if (truck) return `The truck stays ${sec(truck.on)}, then leaves for ${sec(truck.off)}`
  const pause = sources[0].rhythm
  if (pause) return `The source works ${sec(pause.on)}, then rests ${sec(pause.off)}`
  const kinds = sources[0].kinds
  if (kinds.some((k) => k.cracked)) return 'Some parts come cracked'
  if (new Set(kinds).size > 1) return 'The source mixes two kinds of parts'
  return sources.length > 1 ? 'Two sources, one order' : 'Connect the source to the dock'
}
