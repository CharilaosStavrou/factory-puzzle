import { inside, placeProblem } from '../sim/grid'
import { judge } from '../sim/report'
import { STARS, type Dir, type Level, type Piece, type PieceType, type Star } from '../sim/types'

export type Stars = Record<Star, boolean>
export interface Best {
  cost: number
  area: number
}
/** A piece as it is written to the save: type, x, z, direction. */
export type Stored = [PieceType, number, number, Dir]

export interface Progress {
  /** All records are keyed by level id, never by number, so levels can move around later. */
  stars: Record<string, Stars>
  best: Record<string, Best>
  layouts: Record<string, Stored[]>
  /** The level that was open last. */
  last: string | null
  /** The daily puzzle that was open on top of it, by its level id. */
  daily: string | null
  /** For levels that were rebuilt: the version these records were made on. */
  revs: Record<string, number>
  muted: boolean
  speed: number | null
  quality: string | null
}

export const KEY = 'factory-puzzle'
const VERSION = 1
export const EMPTY: Progress = {
  stars: {},
  best: {},
  layouts: {},
  last: null,
  daily: null,
  revs: {},
  muted: false,
  speed: null,
  quality: null,
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/** Keeps the entries that make sense and drops the rest, one by one. */
function entries<T>(raw: unknown, read: (x: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObject(raw)) return out
  for (const [id, value] of Object.entries(raw)) {
    const good = id === '__proto__' ? null : read(value)
    if (good !== null) out[id] = good
  }
  return out
}

/** Fields written by a newer version of the game. They are kept, so going back loses nothing. */
let unknown: Record<string, unknown> = {}

/**
 * Reads a save of any age. Nothing in it is trusted: a broken part is dropped and the rest still
 * loads. New versions may add fields, but must keep reading the ones that are here.
 */
export function decode(text: string | null): Progress {
  unknown = {}
  if (!text) return EMPTY
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return EMPTY
  }
  if (!isObject(raw)) return EMPTY
  const { v, stars, best, layouts, last, daily, revs, muted, speed, quality, ...rest } = raw
  unknown = isNumber(v) && v > VERSION ? { ...rest, v } : rest
  return {
    stars: entries(stars, (x) => (isObject(x) ? (Object.fromEntries(STARS.map((k) => [k, x[k] === true])) as Stars) : null)),
    best: entries(best, (x) => (isObject(x) && isNumber(x.cost) && isNumber(x.area) ? { cost: x.cost, area: x.area } : null)),
    layouts: entries(layouts, (x) => (Array.isArray(x) ? (x.filter(isStored) as Stored[]) : null)),
    last: typeof last === 'string' ? last : null,
    daily: typeof daily === 'string' ? daily : null,
    revs: entries(revs, (x) => (isNumber(x) ? x : null)),
    muted: muted === true,
    speed: isNumber(speed) ? speed : null,
    quality: typeof quality === 'string' ? quality : null,
  }
}

const isStored = (x: unknown) =>
  Array.isArray(x) && x.length >= 4 && typeof x[0] === 'string' && x.slice(1, 4).every((n) => Number.isInteger(n))

export const encode = (p: Progress) => JSON.stringify({ v: VERSION, ...p, ...unknown })

export const store = (pieces: Piece[]): Stored[] => pieces.map((p) => [p.type, p.x, p.z, p.rot])

/** Puts a stored layout back on a level that may have changed since. Pieces that no longer fit are left out. */
export function restore(level: Level, stored: Stored[] | undefined, firstId: number): Piece[] {
  const out: Piece[] = []
  let id = firstId
  for (const [type, x, z, rot] of stored ?? []) {
    if (!level.tray.includes(type) || !inside(level.board, { x, z }) || ![0, 1, 2, 3].includes(rot)) continue
    const piece = { id: id++, type, x, z, rot }
    if (out.some((p) => p.x === x && p.z === z) || placeProblem(level, [...level.fixed, ...out], piece)) continue
    out.push(piece)
  }
  return out
}

/**
 * Brings the records of rebuilt levels up to date. Stars are never taken away. A line that worked and
 * no longer delivers anything is cleared. Price and floor records only stay if the stored line still meets the order.
 * Returns the ids of the levels whose floor or records changed.
 */
export function renew(p: Progress, levels: Level[]): { progress: Progress; renewed: string[] } {
  const [best, layouts, revs] = [{ ...p.best }, { ...p.layouts }, { ...p.revs }]
  const renewed: string[] = []
  for (const l of levels) {
    if (!l.rev || p.revs[l.id] === l.rev) continue
    revs[l.id] = l.rev
    const old = p.layouts[l.id] ?? []
    const line = restore(l, old, 1)
    const r = line.length && line.length === old.length ? judge(l, line) : null
    // Pieces may still fit the floor and yet lead nowhere, because the source has moved.
    // A line the player had only begun is left as it is.
    const broken = !!p.best[l.id] && old.length > 0 && !r?.delivered.some((n) => n > 0)
    if (broken) layouts[l.id] = []
    const record = r?.stars.order ? { cost: r.cost, area: r.area } : null
    const changed = !!p.best[l.id] && (record?.cost !== p.best[l.id].cost || record.area !== p.best[l.id].area)
    if (record && p.best[l.id]) best[l.id] = record
    else delete best[l.id]
    if (broken || changed) renewed.push(l.id)
  }
  return { progress: { ...p, best, layouts, revs }, renewed }
}

/** Storage can be missing or full, for example in a private window. The game then simply does not remember. */
export function load(): Progress {
  try {
    return decode(localStorage.getItem(KEY))
  } catch {
    return EMPTY
  }
}

export function write(p: Progress) {
  try {
    localStorage.setItem(KEY, encode(p))
  } catch {
    // Nothing to do: playing goes on without saving.
  }
}
