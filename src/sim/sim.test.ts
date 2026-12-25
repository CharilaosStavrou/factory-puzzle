import { describe, expect, it } from 'vitest'
import { LEVELS } from '../levels/levels'
import { readMap } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { TICKS } from './catalog'
import { judge, makeReport, slowest } from './report'
import { createSim, runToEnd, step, type Sim } from './sim'
import type { Level, Piece } from './types'

const [warmUp, wetPaint, tight] = LEVELS
const build = (map: string[]) => readMap(map).filter((p) => p.type !== 'source' && p.type !== 'dock')
const said = (level: Level, map: string[]) => judge(level, build(map))

/** Everything that decides the outcome, without object identity. */
const fingerprint = (s: Sim) =>
  JSON.stringify([
    s.tick,
    s.delivered,
    s.status,
    s.rejected,
    s.stations.map((x) => [x.piece.x, x.piece.z, x.t, x.part?.id, x.busy, x.blocked, x.idle]),
  ])

describe('determinism', () => {
  const placed = build(SOLUTIONS['tight-budget'].best.map)

  it('gives the same result however the frames are cut up', () => {
    const reference = fingerprint(runToEnd(tight, placed))
    for (const [speed, frames] of [
      [1, [1 / 60]],
      [3, [1 / 144]],
      [8, [1 / 30]],
      [3, [0.004, 0.09, 0.017, 0.25]],
    ] as [number, number[]][]) {
      const sim = createSim(tight, placed)
      let owed = 0
      for (let f = 0; sim.status === 'running'; f++) {
        owed += frames[f % frames.length] * speed * TICKS
        for (; owed >= 1; owed--) step(sim)
      }
      expect(fingerprint(sim)).toBe(reference)
    }
  })

  it('does not depend on the order pieces were built in', () => {
    const reference = fingerprint(runToEnd(tight, placed))
    const mixed = [...placed].reverse().map((p, i) => ({ ...p, id: 500 - i }))
    expect(fingerprint(runToEnd(tight, mixed))).toBe(reference)
  })
})

describe('the line', () => {
  it('lets one press make 24 boxes a minute', () => {
    const level = { ...warmUp, order: { ...warmUp.order, perMinute: 999 } }
    const sim = runToEnd(level, build(['......', 'S>R>>X', '......']))
    expect(sim.status).toBe('short')
    expect(sim.delivered).toBeGreaterThanOrEqual(24)
    expect(sim.delivered).toBeLessThanOrEqual(25)
  })

  it('never lets a part vanish or appear', () => {
    const sim = createSim(tight, build(SOLUTIONS['tight-budget'].obvious.map))
    while (sim.status === 'running') {
      step(sim)
      const inside = sim.stations.filter((s) => s.part).length
      const wrong = sim.rejected.reduce((n, r) => n + r.count, 0)
      expect(inside + sim.delivered + wrong).toBe(sim.nextPart - 1)
    }
  })

  it('stops a machine when the next place is full', () => {
    const sim = runToEnd(warmUp, build(['......', 'S>R>..', '......']))
    expect(sim.status).toBe('stuck')
    expect(sim.stations.filter((s) => s.piece.type !== 'dock').every((s) => s.part && s.t === s.cycle)).toBe(true)
  })

  it('shares parts between two branches in turn', () => {
    const sim = createSim(wetPaint, build(['.......', '>>>....', 'S>>....', '.......', '.......']))
    for (let i = 0; i < 7 * TICKS; i++) step(sim)
    const count = (z: number) => sim.stations.filter((s) => s.piece.z === z && s.piece.type === 'belt' && s.part).length
    expect([count(1), count(2)]).toEqual([2, 2])
  })

  it('merges two belts fairly', () => {
    const level = { ...wetPaint, order: { ...wetPaint.order, perMinute: 999 } }
    const sim = runToEnd(level, build(SOLUTIONS['wet-paint'].best.map))
    const [a, b] = sim.stations.filter((s) => s.piece.type === 'painter')
    expect(Math.abs(a.busy - b.busy)).toBeLessThanOrEqual(3 * TICKS)
  })
})

describe('what limited the line', () => {
  it.each<[string, Level, string[], string]>([
    ['nothing connected', warmUp, ['......', 'S.R>>X', '......'], 'Nothing left the source, because no belt starts next to it.'],
    ['a gap', warmUp, ['......', 'S>R>.X', '......'], 'Parts stopped here, because this belt leads nowhere.'],
    [
      'a machine turned the wrong way',
      warmUp,
      ['......', 'S>D>>X', '......'],
      'Parts stopped at the press, because they can only enter it from behind.',
    ],
    ['two belts nose to nose', warmUp, ['......', 'S>><>X', '......'], 'Parts stopped where this belt meets a belt head-on.'],
    ['off the edge', warmUp, ['^.....', 'S....X', '......'], 'Parts stopped at the edge of the floor after this belt.'],
    [
      'no paint',
      tight,
      ['.......', '......X', '......^', 'S>R>>>^', '.......'],
      'The dock turned away 24 parts that were never painted blue.',
    ],
    [
      'one branch blocked',
      tight,
      ['.......', '......X', '>r=>v.^', 'Sr=>R>^', '.......'],
      'Parts stopped at the press, because they can only enter it from behind.',
    ],
    [
      'one painter',
      wetPaint,
      ['.......', '.......', 'S>r=>>X', '.......', '.......'],
      'The painter was busy 100% of the time, so parts piled up in front of it.',
    ],
  ])('%s', (_, level, map, sentence) => {
    const r = said(level, map)
    expect(r.sentence).toBe(sentence)
    expect(r.stars.order).toBe(false)
  })

  it('points out the machines that idle', () => {
    expect(said(tight, SOLUTIONS['tight-budget'].obvious.map).sentence).toMatch(
      /^Both painters were busy 100% of the time, while both presses worked only \d+% of it\.$/,
    )
  })

  it('lights up the painter that holds up the line, not the press', () => {
    const sim = createSim(tight, build(['.......', '......X', '......^', 'S>R>r=^', '.......']))
    for (let i = 0; i < 30 * TICKS; i++) step(sim)
    expect(slowest(sim).map((i) => sim.stations[i].piece.type)).toEqual(['painter'])
  })
})

describe('levels', () => {
  for (const level of LEVELS) {
    for (const kind of ['obvious', 'best'] as const) {
      it(`${level.name}: the ${kind} line earns what it should`, () => {
        const { map, stars } = SOLUTIONS[level.id][kind]
        const all: Piece[] = readMap(map)
        const ends = (l: Piece[]) => l.filter((p) => p.type === 'source' || p.type === 'dock').map((p) => [p.type, p.x, p.z])
        expect(ends(all)).toEqual(ends(level.fixed))
        const placed = build(map)
        const report = makeReport(runToEnd(level, placed), placed)
        const earned = (['order', 'budget', 'area'] as const).filter((s) => report.stars[s])
        expect(earned, `${report.sentence} cost ${report.cost}, area ${report.area}, made ${report.delivered}`).toEqual(stars)
      })
    }
    it(`${level.name}: all three stars are possible`, () => {
      const { obvious, best } = SOLUTIONS[level.id]
      expect(new Set([...obvious.stars, ...best.stars]).size).toBe(3)
    })
  }

  it('from level 3 on, the obvious line does not earn all three stars', () => {
    for (const level of LEVELS.slice(2)) expect(SOLUTIONS[level.id].obvious.stars.length).toBeLessThan(3)
  })
})
