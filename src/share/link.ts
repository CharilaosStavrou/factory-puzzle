import { KIND, letterOf } from '../daily/code'
import { judge } from '../sim/report'
import type { Dir, DockSpec, Level, Piece, PieceType, Rhythm, SourceSpec, Stop } from '../sim/types'
import { cleanName, FRESH, levelOfDesign, lineFits, problemOf, type Blueprint, type Design } from './blueprint'

/**
 * A level in a link: `#level=1.<text>.<check>`.
 *
 * The number is the version of the format. A new version gets a new reader, and the old readers stay,
 * so old links keep opening. The text is the level, one field per line, in letters that no chat app
 * breaks. The check at the end tells a link that was cut off from one that was tampered with.
 *
 * Nothing in a link is trusted. It has a size limit, every field has a strict pattern and a range, and
 * the line of the author is run before the level opens: only a level that its own line solves is shown,
 * and the target comes from that run, never from the link.
 */
export const VERSION = 1
/** The largest level takes about 700 characters. */
export const MAX_LINK = 1500

export type Trouble = 'long' | 'cut' | 'newer' | 'broken' | 'unsolved'
export const EXPLAIN: Record<Trouble, string> = {
  long: 'This link is much longer than any level. The game will not open it.',
  cut: 'A part of the link is missing. Some chat apps cut long links. Ask for the link again, and copy all of it.',
  newer: 'This level was made with a newer version of the game. Reload the page, then open the link again.',
  broken: 'This link does not hold a level that works. Perhaps something was changed on the way. Ask for the link again.',
  unsolved: 'The line inside this link does not meet its own order. Only solved levels can be shared.',
}
export type Opened = { ok: true; level: Level; plan: Blueprint; building: Piece[] } | { ok: false; trouble: Trouble }

const SPOTS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const LETTER: Record<string, PieceType> = {
  b: 'belt',
  p: 'press',
  c: 'painter',
  a: 'arm',
  q: 'buffer',
  j: 'assembler',
  k: 'scanner',
  z: 'sorter',
}
const letter = (type: PieceType) => Object.keys(LETTER).find((k) => LETTER[k] === type)!
/** Sources, docks and the bin have letters of their own, because the two sources differ. */
const HOUSE: Record<string, [PieceType, number?]> = { S: ['source', 0], T: ['source', 1], X: ['dock', 0], Y: ['dock', 1], B: ['bin'] }

const rhythmText = (r?: Rhythm) => (r ? `/${r.on}.${r.off}` : '')

/** The fields of a design as text. Also used for the autosave, where the line may still be missing. */
export function write({ plan, building, solution }: Design): string {
  const { cols } = plan.board
  const spot = (c: { x: number; z: number }) => SPOTS[c.z * cols + c.x]
  const house = (p: Piece) => Object.keys(HOUSE).find((k) => HOUSE[k][0] === p.type && (HOUSE[k][1] ?? 0) === (p.slot ?? 0))
  return [
    plan.name,
    `${cols}${plan.board.rows}${plan.hall}${plan.sortBy === 'box' ? 'b' : 'c'}`,
    plan.aisles.map(spot).join(''),
    building.map((p) => (house(p) ?? letter(p.type)) + spot(p) + p.rot).join(''),
    plan.tray.map(letter).join(''),
    plan.sources.map((s) => s.kinds.map((k) => letterOf(KIND, k)).join('') + s.every + rhythmText(s.rhythm)).join('+'),
    plan.docks.map((d) => letterOf(KIND, d.wants) + d.perMinute + rhythmText(d.rhythm)).join('+'),
    plan.stops.map((s) => `${letter(s.type)}${s.first}.${s.every}.${s.length}.${s.shift}`).join('+'),
    String(plan.budget),
    solution.map((p) => letter(p.type) + spot(p) + p.rot).join(''),
  ].join('\n')
}

/** Reads the fields again. Null as soon as one of them does not have exactly the shape it should have. */
export function read(text: string): Design | null {
  const lines = text.split('\n')
  if (lines.length !== 10) return null
  const [name, floor, aisles, house, tray, sources, docks, stops, budget, line] = lines
  const size = /^(\d)(\d)([0-3])([bc])$/.exec(floor)
  if (!size) return null
  const [cols, rows] = [+size[1], +size[2]]
  if (!cols || !rows) return null
  const spot = (c: string) => {
    const i = SPOTS.indexOf(c)
    return i < 0 || i >= cols * rows ? null : { x: i % cols, z: Math.floor(i / cols) }
  }
  let id = 1
  const pieces = (part: string, types: (c: string) => [PieceType, number?] | undefined): Piece[] | null => {
    if (part.length % 3) return null
    const out: Piece[] = []
    for (let i = 0; i < part.length; i += 3) {
      const [type, at, rot] = [types(part[i]), spot(part[i + 1]), part[i + 2]]
      if (!type || !at || !/^[0-3]$/.test(rot)) return null
      out.push({ id: id++, type: type[0], ...at, rot: +rot as Dir, ...(type[1] !== undefined && { slot: type[1] }) })
    }
    return out
  }
  const own = (table: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(table, key)
  const machine = (c: string): [PieceType] | undefined => (own(LETTER, c) ? [LETTER[c]] : undefined)
  const building = pieces(house, (c) => (own(HOUSE, c) ? HOUSE[c] : machine(c)))
  const solution = pieces(line, machine)
  const paths = [...aisles].map(spot)
  if (!building || !solution || paths.some((p) => !p)) return null
  if (!/^b[pcaqjkz]{0,7}$/.test(tray) || !/^\d{1,5}$/.test(budget)) return null

  const rhythm = (on?: string, off?: string) => (on && off ? { rhythm: { on: +on, off: +off } } : {})
  const giving = sources.split('+').map((t): SourceSpec | null => {
    const m = /^([sbSBxy]{1,5})(\d{1,3})(?:\/(\d{1,4})\.(\d{1,4}))?$/.exec(t)
    return m && { kinds: [...m[1]].map((k) => KIND[k]), every: +m[2], ...rhythm(m[3], m[4]) }
  })
  const taking = docks.split('+').map((t): DockSpec | null => {
    const m = /^([sbcdSBCD])(\d{1,2})(?:\/(\d{1,4})\.(\d{1,4}))?$/.exec(t)
    return m && { wants: KIND[m[1]], perMinute: +m[2], ...rhythm(m[3], m[4]) }
  })
  const resting = (stops ? stops.split('+') : []).map((t): Stop | null => {
    const m = /^([pcajkz])(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(t)
    return m && { type: LETTER[m[1]], first: +m[2], every: +m[3], length: +m[4], shift: +m[5] }
  })
  if (giving.length !== 2 || taking.length !== 2 || [...giving, ...taking, ...resting].some((x) => !x)) return null
  return {
    plan: {
      ...FRESH,
      name: cleanName(name),
      hall: +size[3] as Blueprint['hall'],
      sortBy: size[4] === 'b' ? 'box' : 'blue',
      board: { cols, rows },
      aisles: paths as { x: number; z: number }[],
      tray: [...tray].map((c) => LETTER[c]),
      sources: giving as Blueprint['sources'],
      docks: taking as Blueprint['docks'],
      stops: resting as Stop[],
      budget: +budget,
    },
    building,
    solution,
  }
}

/** Six letters that change if anything else does. Not a lock, only a seal against accidents. */
function seal(text: string) {
  let [a, b] = [0x811c9dc5, 0x1b873593]
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995) ^ (b >>> 13)
  }
  return ((a ^ b) >>> 0).toString(36).padStart(6, '0').slice(-6)
}

function toBase64(text: string) {
  let raw = ''
  for (const b of new TextEncoder().encode(text)) raw += String.fromCharCode(b)
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
function fromBase64(text: string): string | null {
  try {
    const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

/** The code of a solved level. */
export function pack(design: Design): string {
  const text = toBase64(write(design))
  return `${VERSION}.${text}.${seal(`${VERSION}.${text}`)}`
}

/** One reader per version of the format. Never change or remove an old one. */
const READERS: Record<number, (text: string) => Design | null> = {
  1: (text) => {
    const plain = fromBase64(text)
    return plain === null ? null : read(plain)
  },
}

/** Opens a code from a link. It never throws, whatever it is given. */
export function unpack(code: string): Opened {
  const no = (trouble: Trouble): Opened => ({ ok: false, trouble })
  if (code.length > MAX_LINK) return no('long')
  const parts = /^(\d{1,4})\.([\w-]*)(?:\.([\w-]*))?$/.exec(code)
  if (!parts) return no(/^\d{1,4}\.?$/.test(code) || !code ? 'cut' : 'broken')
  const [, version, text, check] = parts
  if (+version > VERSION) return no('newer')
  if (!READERS[+version]) return no('broken')
  if (check === undefined || check.length < 6) return no('cut')
  if (check !== seal(`${version}.${text}`)) return no('broken')
  const design = READERS[+version](text)
  if (!design || problemOf(design) || !lineFits(design)) return no('broken')
  const { plan, building, solution } = design
  // The proof: the author's own line, run here and now.
  const trial = judge(levelOfDesign(plan, building), solution)
  if (!trial.stars.order || !trial.stars.budget) return no('unsolved')
  const level = levelOfDesign(plan, building, `link-${check}`, { cost: trial.cost, area: trial.area })
  return { ok: true, level, plan, building }
}

/** The code in an address, or null if it does not lead to a level at all. */
export const codeIn = (hash: string) => /^#level=(.*)$/s.exec(hash)?.[1].trim() ?? null
