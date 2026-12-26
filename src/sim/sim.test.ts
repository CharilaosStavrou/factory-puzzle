import { describe, expect, it } from 'vitest'
import { LEVELS } from '../levels/levels'
import { placedOn, readMap } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { BUFFER_SIZE, TICKS } from './catalog'
import { forecast, judge, slowest } from './report'
import { createSim, isDown, runToEnd, step, type Sim } from './sim'
import type { Level, PartKind, Piece } from './types'

const level = (id: string) => LEVELS.find((l) => l.id === id)!
const [warmUp, wetPaint, tight] = ['warm-up', 'wet-paint', 'tight-budget'].map(level)

/** A bare floor around a drawing, for testing one rule at a time. */
function lab(rows: string[], over: Partial<Level> = {}): { level: Level; placed: Piece[] } {
  const { pieces, aisles, cols } = readMap(rows)
  const building = (p: Piece) => ['source', 'dock', 'bin'].includes(p.type)
  const fixed = pieces.filter(building).map((p) => ({ ...p, id: -p.id }))
  return {
    level: { ...warmUp, id: 'lab', board: { cols, rows: rows.length }, aisles, fixed, ...over },
    placed: pieces.filter((p) => !building(p)),
  }
}
const run = ({ level, placed }: { level: Level; placed: Piece[] }, seconds: number) => {
  const sim = createSim(level, placed)
  for (let i = 0; i < seconds * TICKS; i++) step(sim)
  return sim
}
const [sheet, box, blue]: PartKind[] = [
  { shape: 'sheet', paint: 'none' },
  { shape: 'box', paint: 'none' },
  { shape: 'box', paint: 'blue' },
]
const gives = (kinds: PartKind[], every = 2 * TICKS) => ({ sources: [{ kinds, every }] })
const wants = (kind: PartKind, perMinute = 999) => ({ docks: [{ wants: kind, perMinute }] })
const at = (sim: Sim, x: number, z: number) => sim.stations.find((s) => s.piece.x === x && s.piece.z === z)!

/** Everything that decides the outcome, without object identity. */
const fingerprint = (s: Sim) =>
  JSON.stringify([
    s.tick,
    s.delivered,
    s.status,
    s.scrapped,
    s.rejected,
    s.stations.map((x) => [x.piece.x, x.piece.z, x.t, x.part?.id, x.lid?.id, x.queue.map((q) => q.part.id), x.busy, x.blocked, x.idle]),
  ])

describe('determinism', () => {
  // The last layout of every level, so each piece and each special rule takes part.
  const cases = LEVELS.map((l) => [l.name, l, placedOn(l, SOLUTIONS[l.id].layouts.at(-1)!.map)] as const)

  it.each(cases)('%s gives the same result however the frames are cut up', (_, l, placed) => {
    const reference = fingerprint(runToEnd(l, placed))
    for (const [speed, frames] of [
      [1, [1 / 60]],
      [8, [1 / 30]],
      [3, [0.004, 0.09, 0.017, 0.25]],
    ] as [number, number[]][]) {
      const sim = createSim(l, placed)
      let owed = 0
      for (let f = 0; sim.status === 'running'; f++) {
        owed += frames[f % frames.length] * speed * TICKS
        for (; owed >= 1; owed--) step(sim)
      }
      expect(fingerprint(sim)).toBe(reference)
    }
  })

  it.each(cases)('%s does not depend on the order pieces were built in', (_, l, placed) => {
    const mixed = [...placed].reverse().map((p, i) => ({ ...p, id: 500 - i }))
    expect(fingerprint(runToEnd(l, mixed))).toBe(fingerprint(runToEnd(l, placed)))
  })

  it.each(cases)('%s never lets a part vanish or appear', (_, l, placed) => {
    const sim = createSim(l, placed)
    while (sim.status === 'running') {
      step(sim)
      // A crate is made of two parts.
      const worth = (p: PartKind | null) => (p ? (p.shape === 'crate' ? 2 : 1) : 0)
      const inside = sim.stations.reduce((n, s) => n + worth(s.part) + worth(s.lid) + s.queue.length, 0)
      const out = sim.delivered.reduce((n, d, i) => n + d * worth(l.docks[i].wants), 0)
      const wrong = sim.rejected.reduce((n, r) => n + r.count * worth(r.part), 0)
      expect(inside + out + wrong + sim.scrapped).toBe(sim.nextPart - 1)
    }
  })
})

describe('belts and machines', () => {
  it('lets one press make 24 boxes a minute', () => {
    const sim = runToEnd({ ...warmUp, ...wants(box) }, placedOn(warmUp, ['. . . . . .', 'S > P> > > X', '. . . . . .']))
    expect(sim.delivered[0]).toBeGreaterThanOrEqual(24)
    expect(sim.delivered[0]).toBeLessThanOrEqual(25)
  })

  it('stops a machine when the next place is full', () => {
    const sim = run(lab(['S > P> >']), 30)
    expect(sim.status).toBe('stuck')
    expect(sim.stations.every((s) => s.part && s.t === s.cycle)).toBe(true)
  })

  it('shares parts between two branches in turn, and merges them fairly', () => {
    const sim = run(lab(['> > >', 'S > >'], gives([box])), 7)
    const count = (z: number) => sim.stations.filter((s) => s.piece.z === z && s.piece.type === 'belt' && s.part).length
    expect([count(0), count(1)]).toEqual([2, 2])
    const both = runToEnd({ ...wetPaint, ...wants(blue) }, placedOn(wetPaint, SOLUTIONS['wet-paint'].layouts[0].map))
    const [a, b] = both.stations.filter((s) => s.piece.type === 'painter')
    expect(Math.abs(a.busy - b.busy)).toBeLessThanOrEqual(3 * TICKS)
  })
})

describe('robot arm', () => {
  it('reaches over two aisle tiles at half the pace, but never over three', () => {
    const made = (row: string) => runToEnd(...pair(lab([row], { ...gives([box], TICKS), ...wants(box) }))).delivered[0]
    expect(made('S A> # > X')).toBeGreaterThanOrEqual(30)
    expect(Math.abs(made('S A> # # > X') - 15)).toBeLessThanOrEqual(1)
    // From an island it may reach over one tile on each side. That is just as far.
    expect(Math.abs(made('S > # A> # > X') - 15)).toBeLessThanOrEqual(1)
    const r = judge(...pair(lab(['S A> # # # > X'], { ...gives([box]), ...wants(box, 5) })))
    expect(r.sentence).toBe('The robot arm cannot reach across an aisle this wide.')
  })

  it('takes every other part off a passing belt', () => {
    const sim = run(
      lab(['S > > > X', '. Av . . .', '. > > > Y'], { ...gives([box]), docks: [wants(box).docks[0], wants(box).docks[0]] }),
      60,
    )
    // The second way is longer, so a part or two is still on it.
    expect(Math.abs(sim.delivered[0] - sim.delivered[1])).toBeLessThanOrEqual(2)
    expect(sim.delivered[0]).toBeGreaterThan(10)
  })

  it('can load a machine from the side and empty one', () => {
    const sim = run(lab(['S A> P^ A> X'], { ...gives([sheet]), ...wants(box) }), 30)
    expect(sim.delivered[0]).toBeGreaterThan(5)
  })

  it('makes 30 trips a minute', () => {
    const sim = runToEnd(...pair(lab(['S A> > X'], { ...gives([box], TICKS), ...wants(box) })))
    expect(sim.delivered[0]).toBeGreaterThanOrEqual(30)
    expect(sim.delivered[0]).toBeLessThanOrEqual(31)
  })
})

describe('buffer', () => {
  it('holds six parts and hands them on in order', () => {
    const { level: l, placed } = lab(['S > Q> P> >'], gives([sheet], TICKS))
    const sim = run({ level: l, placed }, 40)
    const buffer = at(sim, 2, 0)
    expect(1 + buffer.queue.length).toBe(BUFFER_SIZE)
    const ids = [buffer.part!.id, ...buffer.queue.map((q) => q.part.id)]
    expect(ids).toEqual([...ids].sort((a, b) => a - b))
  })

  it('does not slow a belt down', () => {
    const rate = (row: string) => runToEnd(...pair(lab([row], { ...gives([box], TICKS), ...wants(box) }))).delivered[0]
    expect(rate('S > Q> > X')).toBe(rate('S > > > X'))
  })
})

describe('assembler', () => {
  const crate: PartKind = { shape: 'crate', paint: 'none', lid: 'none' }
  it('joins one box and one sheet, from any side but the front', () => {
    const l = lab(['. S . .', '. v . .', 'T J> > X'], {
      sources: [gives([box]).sources[0], gives([sheet]).sources[0]],
      ...wants(crate, 10),
    })
    expect(judge(l.level, l.placed).status).toBe('met')
  })

  it('keeps the paint of box and lid apart, and one coat covers both', () => {
    const two = { sources: [gives([box]).sources[0], gives([{ ...sheet, paint: 'blue' as const }]).sources[0]] }
    const plain = run(lab(['. S . .', '. v . .', 'T J> > X'], { ...two, ...wants({ shape: 'crate', paint: 'none', lid: 'blue' }) }), 30)
    expect(plain.rejected).toEqual([])
    const painted = run(
      lab(['. S . . .', '. v . . .', 'T J> C> = X'], { ...two, ...wants({ shape: 'crate', paint: 'blue', lid: 'blue' }) }),
      40,
    )
    expect(painted.delivered[0]).toBeGreaterThan(3)
  })

  it('waits for the missing half and says so', () => {
    const r = judge(...pair(lab(['S J> > X'], { ...gives([box]), ...wants(crate) })))
    expect(r.sentence).toBe('The assembler needs a sheet, but the next part in line is another box.')
    const only = judge(...pair(lab(['S J> > X'], { ...gives([sheet]), ...wants(crate) })))
    expect(only.sentence).toBe('The assembler needs a box, but the next part in line is another sheet.')
  })
})

describe('scanner, sorter and scrap bin', () => {
  const mixed = gives([box, { ...box, cracked: true }])
  it('pushes cracked parts out at the side', () => {
    const sim = run(lab(['S K> > X', '. B . .'], { ...mixed, ...wants(box) }), 40)
    expect(sim.rejected).toEqual([])
    expect(Math.abs(sim.scrapped - sim.delivered[0])).toBeLessThanOrEqual(2)
  })

  it('ends the run when a cracked part reaches the dock', () => {
    const r = judge(...pair(lab(['S > > X'], { ...mixed, ...wants(box) })))
    expect(r.status).toBe('spoiled')
    expect(r.sentence).toBe('A cracked box reached the dock, and the customer sent everything back.')
  })

  it('says when the scrap has nowhere to go', () => {
    const r = judge(...pair(lab(['S K> > X'], { ...mixed, ...wants(box) })))
    expect(r.sentence).toBe('The scanner found a cracked part, but nothing at its side takes it away.')
  })

  it('sorts by colour or by shape', () => {
    const colour = run(
      lab(['S Z> > X', '. v . .', '. Y . .'], {
        ...gives([box, blue]),
        sortBy: 'blue',
        docks: [wants(blue).docks[0], wants(box).docks[0]],
      }),
      40,
    )
    expect(colour.rejected).toEqual([])
    expect(Math.min(...colour.delivered)).toBeGreaterThan(5)
    const shape = run(
      lab(['S Z> > X', '. v . .', '. Y . .'], {
        ...gives([box, sheet]),
        sortBy: 'box',
        docks: [wants(box).docks[0], wants(sheet).docks[0]],
      }),
      40,
    )
    expect(shape.rejected).toEqual([])
  })
})

describe('pauses and worn machines', () => {
  it('does not mistake a planned pause for a stuck line', () => {
    const l = lab(['S > X'], { sources: [{ kinds: [box], every: TICKS, rhythm: { on: 5 * TICKS, off: 9 * TICKS } }], ...wants(box) })
    expect(runToEnd(l.level, l.placed).status).toBe('short')
  })

  it('takes nothing while the truck is away', () => {
    const l = lab(['S > X'], {
      ...gives([box], TICKS),
      docks: [{ wants: box, perMinute: 999, rhythm: { on: 5 * TICKS, off: 10 * TICKS } }],
    })
    const sim = createSim(l.level, l.placed)
    const seen: number[] = []
    for (let i = 1; i <= 15 * TICKS; i++) {
      step(sim)
      if (i % (5 * TICKS) === 0) seen.push(sim.delivered[0])
    }
    expect(seen[1] - seen[0]).toBeLessThanOrEqual(1)
    expect(seen[2]).toBe(seen[1])
  })

  it('leaves every third sheet flat, and a second try works', () => {
    const once = run(lab(['S P> > X'], { ...gives([sheet], 4 * TICKS), ...wants(box), wornPress: 3 }), 60)
    expect(once.rejected[0].count).toBeGreaterThanOrEqual(4)
    const twice = run(lab(['S P> P> X'], { ...gives([sheet], 4 * TICKS), ...wants(box), wornPress: 3 }), 60)
    expect(twice.delivered[0]).toBeGreaterThan(once.delivered[0])
  })
})

function pair({ level, placed }: { level: Level; placed: Piece[] }): [Level, Piece[]] {
  return [level, placed]
}

describe('planned stops', () => {
  const stops = [{ type: 'press' as const, first: 10 * TICKS, every: 30 * TICKS, length: 10 * TICKS, shift: 15 * TICKS }]
  const made = (rows: string[], over = {}) => runToEnd(...pair(lab(rows, { ...gives([sheet]), ...wants(box), ...over }))).delivered[0]

  it('take exactly the time on the plan', () => {
    const l = lab(['S P> > X'], { ...gives([sheet], TICKS), ...wants(box), stops })
    const sim = createSim(l.level, l.placed)
    const press = at(sim, 1, 0)
    for (let i = 0; i < 39 * TICKS; i++) step(sim)
    // Steps 200 to 399.
    expect(press.down).toBe(10 * TICKS)
    expect(made(['S P> > X'])).toBeGreaterThan(made(['S P> > X'], { stops }) + 5)
  })

  it('never stop two machines at once, so a spare one carries on', () => {
    const l = lab(['> P> v .', 'S P> > X'], { ...gives([sheet], TICKS), ...wants(box), stops })
    const sim = createSim(l.level, l.placed)
    for (let i = 0; i < 90 * TICKS; i++) {
      step(sim)
      expect(isDown(sim, at(sim, 1, 0)) && isDown(sim, at(sim, 1, 1))).toBe(false)
    }
  })

  it('cannot be shifted by a machine that no part reaches', () => {
    const l = lab(['P> . . P> .', 'S P> > > X'], { ...gives([sheet], TICKS), ...wants(box), stops })
    const alone = lab(['. . . . .', 'S P> > > X'], { ...gives([sheet], TICKS), ...wants(box), stops })
    expect(runToEnd(l.level, l.placed).delivered).toEqual(runToEnd(alone.level, alone.placed).delivered)
  })

  it('are not mistaken for a stuck line, and are named in the verdict', () => {
    const l = lab(['S P> > X'], { ...gives([sheet], TICKS), ...wants(box, 20), stops })
    const r = judge(l.level, l.placed)
    expect(r.status).toBe('short')
    expect(r.sentence).toMatch(/^The press was busy \d+% of the time, and planned stops took (most of )?the rest\.$/)
  })
})

describe('what limited the line', () => {
  it.each<[string, Level, string[], string]>([
    [
      'nothing connected',
      warmUp,
      ['. . . . . .', 'S . P> > > X', '. . . . . .'],
      'Nothing left the source, because no belt starts next to it.',
    ],
    ['a gap', warmUp, ['. . . . . .', 'S > P> > . X', '. . . . . .'], 'Parts stopped here, because this belt leads nowhere.'],
    [
      'a machine turned the wrong way',
      warmUp,
      ['. . . . . .', 'S > Pv > > X', '. . . . . .'],
      'Parts stopped at the press, because they can only enter it from behind.',
    ],
    [
      'two belts nose to nose',
      warmUp,
      ['. . . . . .', 'S > > < > X', '. . . . . .'],
      'Parts stopped where this belt meets a belt head-on.',
    ],
    ['off the edge', warmUp, ['^ . . . . .', 'S . . . . X', '. . . . . .'], 'Parts stopped at the edge of the floor after this belt.'],
    ['no press', warmUp, ['. . . . . .', 'S > > > > X', '. . . . . .'], 'The dock turned away 30 parts that were never pressed.'],
    ['one painter', wetPaint, SOLUTIONS['wet-paint'].naive.map, 'The painter was busy 100% of the time, so parts piled up in front of it.'],
    [
      'a second painter behind the first',
      wetPaint,
      ['. . . . . . .', '. . . . . . .', 'S C> = C> = > X', '. . . . . . .', '. . . . . . .'],
      'The second painter got parts that were blue already. Put it beside the first one, not behind it.',
    ],
    [
      'an aisle',
      level('mind-the-gap'),
      ['. . . # . . .', '. . . # . . .', 'S > # # > > X', '. . # # . . .'],
      'Parts stopped at the aisle after this belt.',
    ],
    [
      'a long reach',
      level('mind-the-gap'),
      SOLUTIONS['mind-the-gap'].naive.map,
      'The robot arm was busy 100% of the time, because reaching across the wide aisle takes it twice as long.',
    ],
    [
      'a starved painter',
      level('coffee-break'),
      SOLUTIONS['coffee-break'].naive.map,
      'The painter was busy 68% of the time and waited for parts the rest.',
    ],
    [
      'a blocked press',
      level('trucks-away'),
      SOLUTIONS['trucks-away'].naive.map,
      'The press was busy 45% of the time and could not hand parts on the rest.',
    ],
  ])('%s', (_, l, map, sentence) => {
    const r = judge(l, placedOn(l, map))
    expect(r.sentence).toBe(sentence)
    expect(r.stars.order).toBe(false)
  })

  it('points out the machines that idle', () => {
    expect(judge(tight, placedOn(tight, SOLUTIONS['tight-budget'].naive.map)).sentence).toMatch(
      /^Both painters were busy 100% of the time, while both presses worked only \d+% of it\.$/,
    )
  })

  it('lights up the painter that holds up the line, not the press', () => {
    const sim = createSim(tight, placedOn(tight, ['. . . . . . .', '. . . . . . X', '. . . . . . ^', 'S > P> > C> = ^', '. . . . . . .']))
    for (let i = 0; i < 30 * TICKS; i++) step(sim)
    expect(slowest(sim).map((i) => sim.stations[i].piece.type)).toEqual(['painter'])
  })
})

describe('forecast', () => {
  it('knows a failing run early, and is never wrong about it', () => {
    for (const l of LEVELS) {
      for (const { map } of [SOLUTIONS[l.id].naive, ...SOLUTIONS[l.id].layouts]) {
        const placed = placedOn(l, map)
        const { report, tellAt } = forecast(l, placed)
        const watched = runToEnd(l, placed)
        expect(report.status).toBe(watched.status)
        expect(report.delivered).toEqual(watched.delivered)
        if (report.status === 'met') expect(tellAt).toBeNull()
        // Three factory seconds pass in one real second. The runner waits no longer than PATIENCE anyway.
        else expect(tellAt! / TICKS / 3, l.name).toBeLessThan(12)
      }
    }
  })
})
