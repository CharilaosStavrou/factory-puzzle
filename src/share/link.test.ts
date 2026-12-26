import { describe, expect, it } from 'vitest'
import { TICKS } from '../sim/catalog'
import { judge } from '../sim/report'
import { readMap } from '../levels/map'
import type { Piece } from '../sim/types'
import { cleanName, FRESH, FRESH_BUILDING, levelOfDesign, LIMITS, lineFits, problemOf, type Design } from './blueprint'
import { codeIn, EXPLAIN, MAX_LINK, pack, read, unpack, write, type Trouble } from './link'

const line = (rows: string[]) => readMap(rows, 50).pieces.filter((p) => !['source', 'dock', 'bin'].includes(p.type))
/** Two presses side by side, on the floor every new design starts with. */
const simple: Design = {
  plan: { ...FRESH, name: 'Two by two', budget: 400, docks: [{ ...FRESH.docks[0], perMinute: 26 }, FRESH.docks[1]] },
  building: FRESH_BUILDING,
  solution: line(['> P> v . . . .', 'S P> > > > > X', '. . . . . . .', '. . . . . . .']),
}
/** Everything a level can hold at once: two of each, bolted machines, aisle, timetables and stops. */
const full: Design = {
  plan: {
    ...FRESH,
    name: 'Ο μύλος του Άρη, 大工場',
    hall: 3,
    sortBy: 'box',
    board: { cols: 9, rows: 6 },
    aisles: [
      { x: 4, z: 0 },
      { x: 4, z: 1 },
      { x: 4, z: 5 },
    ],
    tray: ['belt', 'arm', 'buffer', 'sorter'],
    sources: [
      { kinds: [FRESH.sources[0].kinds[0], { shape: 'box', paint: 'none', cracked: true }], every: 35, rhythm: { on: 240, off: 200 } },
      { kinds: [{ shape: 'box', paint: 'blue' }], every: 40 },
    ],
    docks: [
      { wants: { shape: 'crate', paint: 'blue', lid: 'blue' }, perMinute: 9, rhythm: { on: 200, off: 160 } },
      { wants: { shape: 'box', paint: 'blue' }, perMinute: 20 },
    ],
    stops: [{ type: 'press', first: 200, every: 800, length: 160, shift: 400 }],
    budget: 1240,
  },
  building: [
    { id: 1, type: 'source', x: 0, z: 0, rot: 0, slot: 0 },
    { id: 2, type: 'source', x: 0, z: 5, rot: 0, slot: 1 },
    { id: 3, type: 'dock', x: 8, z: 0, rot: 0, slot: 0 },
    { id: 4, type: 'dock', x: 8, z: 5, rot: 0, slot: 1 },
    { id: 5, type: 'bin', x: 2, z: 5, rot: 0 },
    { id: 6, type: 'press', x: 2, z: 0, rot: 1 },
    { id: 7, type: 'painter', x: 5, z: 3, rot: 2 },
  ],
  solution: [
    { id: 8, type: 'belt', x: 1, z: 0, rot: 0 },
    { id: 9, type: 'arm', x: 3, z: 2, rot: 3 },
  ],
}
const bare = (d: Design) => {
  const strip = (list: Piece[]) => list.map(({ id: _, ...p }) => p)
  return { ...d, building: strip(d.building), solution: strip(d.solution) }
}
const seal = (body: string) => {
  // The same seal as in link.ts, so that these tests can forge links the way an attacker would.
  let [a, b] = [0x811c9dc5, 0x1b873593]
  for (let i = 0; i < body.length; i++) {
    a = Math.imul(a ^ body.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ body.charCodeAt(i), 0x5bd1e995) ^ (b >>> 13)
  }
  return ((a ^ b) >>> 0).toString(36).padStart(6, '0').slice(-6)
}
const forge = (text: string, version = 1) => {
  let raw = ''
  for (const c of new TextEncoder().encode(text)) raw += String.fromCharCode(c)
  const body = `${version}.${btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`
  return `${body}.${seal(body)}`
}
const trouble = (code: string): Trouble | 'opened' => {
  const o = unpack(code)
  return o.ok ? 'opened' : o.trouble
}
/** The text of a design with one of its ten fields replaced. */
const FIELDS = ['name', 'floor', 'aisles', 'house', 'tray', 'sources', 'docks', 'stops', 'budget', 'line'] as const
const withField = (d: Design, field: (typeof FIELDS)[number], value: string) =>
  write(d)
    .split('\n')
    .map((v, i) => (FIELDS[i] === field ? value : v))
    .join('\n')

describe('a level as text', () => {
  it('comes back exactly as it was, with everything a level can hold', () => {
    for (const d of [simple, full]) {
      expect(problemOf(d)).toBeNull()
      expect(lineFits(d)).toBe(true)
      expect(bare(read(write(d))!)).toEqual(bare(d))
    }
  })

  it('stays far below the size limit, even for the largest level', () => {
    const cells = Array.from({ length: 54 }, (_, i) => ({ x: i % 9, z: Math.floor(i / 9) }))
    const crowded: Design = {
      ...full,
      plan: { ...full.plan, name: '工'.repeat(30), aisles: cells.slice(0, 18) },
      solution: cells.map((c, i) => ({ id: 100 + i, type: 'belt', ...c, rot: 0 })),
    }
    expect(pack(crowded).length).toBeLessThan(MAX_LINK / 2)
  })
})

describe('a link', () => {
  const code = pack(simple)

  it('opens a level whose target is what the author’s line really does', () => {
    const o = unpack(code)
    if (!o.ok) throw new Error(o.trouble)
    const { level } = o
    const trial = judge(levelOfDesign(simple.plan, simple.building), simple.solution)
    expect(level.par).toEqual({ cost: trial.cost, area: trial.area })
    expect([level.name, level.area, level.budget, level.author]).toEqual(['Two by two', trial.area, 400, true])
    // The author's own line earns all three stars on it, so nobody is asked for the impossible.
    expect(judge(level, simple.solution).stars).toEqual({ order: true, budget: true, area: true })
  })

  it('uses only characters that chat apps leave alone', () => {
    expect(code).toMatch(/^[\w.-]+$/)
    expect(code).toMatch(/\w$/)
    expect(codeIn(`#level=${code}`)).toBe(code)
    expect(codeIn('#daily')).toBeNull()
  })

  it('from the first version of the format still opens', () => {
    // Written by version 1. Never edit it: there are links like it in people's chats.
    const first = '1.VHdvIGJ5IHR3bwo3NDBjCgpTSDBYTjAKYnAKczQwK3M0MApiMjYrYjEwCgo0MDAKYkEwcEIwYkMxcEkwYkowYkswYkwwYk0w.uzsz5g'
    const o = unpack(first)
    expect(o.ok && [o.level.name, o.level.budget, o.level.docks[0].perMinute, o.level.par.cost]).toEqual([
      'Two by two',
      400,
      26,
      judge(levelOfDesign(simple.plan, simple.building), simple.solution).cost,
    ])
  })

  it('that was cut off, changed or made up is explained', () => {
    for (let n = 0; n < code.length; n++) {
      const t = trouble(code.slice(0, n))
      expect(['cut', 'broken'], `after ${n} letters`).toContain(t)
      if (n < code.length - 6) expect(t).toBe('cut')
    }
    expect(trouble(code.replace(/.(?=.{20}$)/, (c) => (c === 'A' ? 'B' : 'A')))).toBe('broken')
    expect(trouble(code.replace(/^1/, '7'))).toBe('newer')
    expect(trouble('x'.repeat(MAX_LINK + 1))).toBe('long')
    expect(trouble(`1.${'A'.repeat(100_000)}.aaaaaa`)).toBe('long')
    for (const junk of ['', '1', '1.', '0.AAAA.aaaaaa', '..', '<script>', '%00', '1.AAAA', '1.💥.aaaaaa', '-1.A.aaaaaa'])
      expect(trouble(junk)).not.toBe('opened')
    for (const text of Object.values(EXPLAIN)) expect(text).toMatch(/^[A-Z].{30,150}\.$/)
  })

  it('without a line that solves the level is refused, even with a perfect seal', () => {
    expect(trouble(pack({ ...simple, solution: [] }))).toBe('unsolved')
    expect(trouble(pack({ ...simple, solution: line(['. . . . . . .', 'S P> > > > > X', '. . . . . . .', '. . . . . . .']) }))).toBe(
      'unsolved',
    )
    expect(trouble(pack({ ...simple, plan: { ...simple.plan, budget: 100 } }))).toBe('unsolved')
  })
})

describe('forged fields', () => {
  it.each([
    ['floor', ['', '99', '9900', '7900c', '00000', '740z', '74', '7401c', '-10c', '1e3c', '740c\u0000']],
    ['aisles', ['?', '€', 'AAAA', 'HHH', 'I', '9'.repeat(400), 'é']],
    [
      'house',
      [
        'S',
        'SH',
        'SH4',
        'SH0',
        'XN0',
        'SH0XH0',
        'SH0XN0SA0',
        'SH0XN0TA0TB0',
        'SH0XN0bA0',
        'QH0XN0',
        '__proto__',
        'constructor',
        'SH0XN0' + 'pA0'.repeat(9),
      ],
    ],
    ['tray', ['', 'p', 'bb', 'bpcaq', 'bx', 'bp ', 'b'.repeat(500), 'toString']],
    [
      'sources',
      ['', 's40', 's0+s0', 's999+s40', 'ssssss40+s40', 'z40+s40', 's40/1.1+s40', 's40/9999.9999+s40', 's-4+s40', 's4e1+s40', 's40+s40+s40'],
    ],
    ['docks', ['', 'b26', 'b0+b10', 'b99+b10', 'x5+b10', 'y5+b10', 'b26/0.0+b10', 'bb26+b10', 'b2.6+b10']],
    [
      'stops',
      ['p', 'b1.2.3.4', 'p200.800.900.400', 'p200.800.160.5', 'p200.800.160.400+p200.800.160.400', 'p9999.800.160.400', 'p0.0.0.0'],
    ],
    ['budget', ['', '-5', '0', '5', '99999', 'NaN', '1e9', '4 00', 'Infinity']],
    ['line', ['b', 'bA', 'bA9', 'bz0', 'SA0', 'kA0', 'bH0', 'bA0bA0', 'cG0', '<img src=x>', 'b_0', 'bA0'.repeat(200)]],
  ] as const)('in %s are refused without a crash', (field, values) => {
    for (const v of values) {
      const t = trouble(forge(withField(simple, field, v)))
      expect(['broken', 'unsolved', 'long'], `${field} = ${JSON.stringify(v.slice(0, 40))}`).toContain(t)
    }
  })

  it('with too few or too many of them are refused', () => {
    expect(trouble(forge(''))).toBe('broken')
    expect(trouble(forge(`${write(simple)}\nmore`))).toBe('broken')
    expect(trouble(forge(write(simple).replace('\n', '')))).toBe('broken')
    // Bytes that are no text at all.
    const body = `1.${btoa('\xff\xfe\xfd').replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`
    expect(trouble(`${body}.${seal(body)}`)).toBe('broken')
  })

  it('never crash the reader, whatever is changed at random', () => {
    let n = 1
    const next = (max: number) => (n = (n * 48271) % 2147483647) % max
    const alphabet = 'ABCpqxSTXYBbcz0123456789./+\n-_ é'
    let opened = 0
    for (let i = 0; i < 6000; i++) {
      const text = [...write(i % 2 ? simple : full)]
      for (let k = 1 + next(4); k > 0; k--) text.splice(next(text.length), next(3), alphabet[next(alphabet.length)])
      const o = unpack(forge(text.join('')))
      if (!o.ok) continue
      opened++
      // What does open is a sound level, and its author's line still solves it.
      expect(problemOf(o)).toBeNull()
      expect(o.level.par.cost).toBeLessThanOrEqual(o.level.budget)
    }
    expect(opened).toBeGreaterThan(0)
  })
})

describe('names', () => {
  it.each([
    ['  Two   by two ', 'Two by two'],
    ['<b>Bold</b> & <script>alert(1)</script>', '<b>Bold</b> & <script>alert(1)'],
    ['a\u0000b\u001bc\nd\te', 'a b c d e'],
    ['\u202egnp.exe', 'gnp.exe'],
    ['zero\u200bwidth\ufeff', 'zero width'],
    ['Z\u0351\u0352\u0350\u0357\u035ba', 'Z\u0351\u0352a'],
    ['Φούρνος του Άρη', 'Φούρνος του Άρη'],
    ['工'.repeat(50), '工'.repeat(30)],
    ['🏭'.repeat(40), '🏭'.repeat(30)],
    ['\ud800broken', 'broken'],
    ['\u2028\u2029', ''],
  ])('%j becomes plain text', (raw, clean) => {
    expect(cleanName(raw)).toBe(clean)
    expect(cleanName(clean)).toBe(clean)
    expect([...cleanName(raw)].length).toBeLessThanOrEqual(LIMITS.name)
  })

  it('of a link are cleaned as well', () => {
    const o = unpack(forge(withField(simple, 'name', `\u202e<img src=x onerror=alert(1)>${'x'.repeat(60)}`)))
    expect(o.ok && o.level.name).toBe('<img src=x onerror=alert(1)>xx')
    expect(trouble(forge(withField(simple, 'name', '\u200b')))).toBe('broken')
  })
})

describe('what the editor refuses', () => {
  it.each([
    ['a floor without a source', { building: FRESH_BUILDING.slice(1) }, 'Put a source on the floor.'],
    ['a floor without a dock', { building: FRESH_BUILDING.slice(0, 1) }, 'Put a dock on the floor.'],
    [
      'more timetables than the plan has room for',
      {
        building: full.building,
        plan: {
          ...full.plan,
          stops: ['press', 'painter'].map((type) => ({
            type,
            first: 0,
            every: 40 * TICKS,
            length: 8 * TICKS,
            shift: 20 * TICKS,
          })) as Design['plan']['stops'],
        },
      },
      'The plan has room for 5 lines.',
    ],
  ])('%s', (_, part, says) => {
    expect(problemOf({ plan: FRESH, ...part })).toBe(says)
  })

  it('may stay unfinished while it is being built', () => {
    expect(problemOf({ plan: { ...FRESH, name: '' }, building: [] }, true)).toBeNull()
  })
})
