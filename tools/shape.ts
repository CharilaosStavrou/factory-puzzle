import { indexCells, linksOf } from '../src/sim/grid'
import type { Level, Piece } from '../src/sim/types'

const LETTER: Record<Piece['type'], string> = {
  source: 'S',
  dock: 'X',
  bin: 'B',
  belt: '',
  press: 'P',
  painter: 'C',
  arm: 'A',
  buffer: 'Q',
  assembler: 'J',
  scanner: 'K',
  sorter: 'Z',
}

/**
 * What a line does, without where it stands: which machine feeds which, with all belts taken out.
 * Two lines with the same answer look alike to a player, whatever the floor, the theme or the length
 * of the belts. "S>P,S>P,P>X,P>X" is two presses side by side.
 */
export function answerOf(level: Level, placed: Piece[]): string {
  const all = [...level.fixed, ...placed]
  const links = linksOf(all, level.aisles, indexCells(all))
  const next = new Map<Piece, Set<Piece>>()
  for (const p of all) {
    if (p.type === 'belt') continue
    const out = new Set<Piece>()
    const seen = new Set<Piece>()
    const todo = links.get(p)!.map((e) => e.to)
    while (todo.length) {
      const q = todo.pop()!
      if (seen.has(q)) continue
      seen.add(q)
      if (q.type === 'belt') todo.push(...links.get(q)!.map((e) => e.to))
      else out.add(q)
    }
    next.set(p, out)
  }
  // Only what a part can reach counts.
  const live = new Set(all.filter((p) => p.type === 'source'))
  for (const p of live) for (const q of next.get(p)!) live.add(q)
  // Name every machine by what lies before and behind it, a few steps far. Equal machines get equal names.
  let name = new Map([...live].map((p) => [p, LETTER[p.type]]))
  for (let round = 0; round < 6; round++) {
    const deeper = new Map<Piece, string>()
    for (const p of live) {
      const after = [...next.get(p)!].map((q) => name.get(q)!).sort()
      const before = [...live]
        .filter((q) => next.get(q)!.has(p))
        .map((q) => name.get(q)!)
        .sort()
      deeper.set(p, hash(`${LETTER[p.type]}(${before})(${after})`, LETTER[p.type]))
    }
    name = deeper
  }
  const edges = [...live].flatMap((p) =>
    [...next.get(p)!].map((q) => [`${name.get(p)}>${name.get(q)}`, `${LETTER[p.type]}>${LETTER[q.type]}`]),
  )
  edges.sort((a, b) => (a[1] + a[0] < b[1] + b[0] ? -1 : 1))
  return `${edges.map((e) => e[1]).join(' ')} #${hash(edges.map((e) => e[0]).join(' '), '')}`
}

function hash(text: string, letter: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0
  return letter + h.toString(36)
}

/** The machines of a line, however they are arranged. Two lines with the same answer always have the same ones. */
export const machinesOf = (placed: Piece[]) =>
  placed
    .map((p) => p.type)
    .filter((t) => t !== 'belt')
    .sort()
    .join(' ')
