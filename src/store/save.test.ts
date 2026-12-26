import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LEVELS } from '../levels/levels'
import { placedOn } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { judge } from '../sim/report'
import { decode, EMPTY, encode, renew, restore, store } from './save'

/** A sample in the format of the first version that could save. Never edit it: real players have saves like it. */
const old = readFileSync(new URL('./saves/v1.json', import.meta.url), 'utf8')
const level = (id: string) => LEVELS.find((l) => l.id === id)!

describe('old saves', () => {
  it('load with stars, records, settings and unfinished layouts', () => {
    const p = decode(old)
    expect(p.stars['warm-up']).toEqual({ order: true, budget: true, area: true })
    expect(p.stars['wet-paint'].area).toBe(false)
    expect(p.best['wet-paint']).toEqual({ cost: 460, area: 11 })
    expect([p.last, p.muted, p.speed, p.quality]).toEqual(['wet-paint', true, 8, 'medium'])
    expect(restore(level('wet-paint'), p.layouts['wet-paint'], 1).map((x) => [x.type, x.x, x.z, x.rot])).toEqual(p.layouts['wet-paint'])
  })

  it('keep what belongs to a level this version does not know', () => {
    const again = decode(encode(decode(old)))
    expect(again.stars['retired-level'].order).toBe(true)
    expect(again.layouts['retired-level']).toHaveLength(2)
  })
})

/** Written by the finished Phase 2 of the game while levels 3, 6, 9 and 12 were played to three stars. */
const phase2 = decode(readFileSync(new URL('./saves/phase2.json', import.meta.url), 'utf8'))
const rebuilt = ['mind-the-gap', 'coffee-break', 'trucks-away', 'skip-the-queue']

describe('records of rebuilt levels', () => {
  const { progress, renewed } = renew(phase2, LEVELS)

  it('keep every star', () => {
    expect(progress.stars).toEqual(phase2.stars)
    for (const id of rebuilt) expect(progress.stars[id]).toEqual({ order: true, budget: true, area: true })
  })

  it('clear a line that no longer fits, keep one that does, and only trust records that still hold', () => {
    expect(progress.layouts['mind-the-gap']).toEqual([])
    expect(progress.layouts['coffee-break']).toEqual([])
    // Same floor, but the truck has another timetable: the line stays, its record does not.
    expect(progress.layouts['trucks-away']).toEqual(phase2.layouts['trucks-away'])
    expect(rebuilt.filter((id) => progress.best[id])).toEqual(['skip-the-queue'])
    expect(progress.best['skip-the-queue']).toEqual({ cost: 150, area: 8 })
    expect(renewed.sort()).toEqual(['coffee-break', 'mind-the-gap', 'trucks-away'])
  })

  it('leave every other level alone', () => {
    const others = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([id]) => !rebuilt.includes(id)))
    expect(others(progress.best)).toEqual(others(phase2.best))
    expect(others(progress.layouts)).toEqual(others(phase2.layouts))
  })

  it('are checked once, not on every visit', () => {
    const again = renew(decode(encode(progress)), LEVELS)
    expect(again.renewed).toEqual([])
    expect(again.progress).toEqual(progress)
  })
})

/** Written by the finished Phase 3 of the game: levels 1 to 3 and the daily puzzle of 26 December solved, level 4 begun. */
const phase3 = decode(readFileSync(new URL('./saves/phase3.json', import.meta.url), 'utf8'))

describe('a save of Phase 3', () => {
  it('loads without a loss, and nothing needs another check', () => {
    expect(Object.keys(phase3.stars)).toEqual(['warm-up', 'wet-paint', 'mind-the-gap', 'daily-2026-12-26'])
    expect(phase3.layouts['take-turns']).toEqual([
      ['belt', 1, 1, 0],
      ['belt', 2, 1, 0],
    ])
    expect(phase3.last).toBe('take-turns')
    const { progress, renewed } = renew(phase3, LEVELS)
    expect([progress, renewed]).toEqual([phase3, []])
  })

  it('has records that this version can still repeat', () => {
    for (const id of ['warm-up', 'wet-paint', 'mind-the-gap']) {
      const placed = restore(level(id), phase3.layouts[id], 1)
      const r = judge(level(id), placed)
      expect([r.stars.order, r.cost, r.area], id).toEqual([true, phase3.best[id].cost, phase3.best[id].area])
    }
  })
})

describe('damaged and foreign saves', () => {
  it.each([null, '', 'not json', '[]', '7', 'null', '{"stars":5,"best":[],"layouts":"x"}'])('%s starts fresh', (text) => {
    expect(decode(text)).toEqual(EMPTY)
  })

  it('drops only the broken entries', () => {
    const p = decode(
      JSON.stringify({
        stars: { a: { order: 'yes', budget: true }, b: null },
        best: { a: { cost: 5 }, b: { cost: 7, area: 2 } },
        layouts: { a: [['belt', 1, 0, 0], ['belt', 'x', 0, 0], 3, ['belt', 1.5, 0, 0]] },
        speed: '3',
      }),
    )
    expect(p.stars).toEqual({ a: { order: false, budget: true, area: false } })
    expect(p.best).toEqual({ b: { cost: 7, area: 2 } })
    expect(p.layouts.a).toEqual([['belt', 1, 0, 0]])
    expect(p.speed).toBeNull()
  })

  it('does not lose what a newer version wrote', () => {
    const again = JSON.parse(encode(decode('{"v":9,"stars":{},"streak":12}')))
    expect(again).toMatchObject({ v: 9, streak: 12 })
  })

  it('cannot smuggle pieces onto a level', () => {
    const bad = [
      ['press', 2, 1, 0],
      ['press', 2, 1, 0],
      ['painter', 1, 0, 0],
      ['belt', 0, 1, 0],
      ['belt', 99, 1, 0],
      ['belt', 3, 1, 7],
      ['catapult', 3, 1, 0],
    ]
    const pieces = restore(level('warm-up'), decode(JSON.stringify({ layouts: { x: bad } })).layouts.x, 1)
    expect(pieces.map((p) => [p.type, p.x, p.z])).toEqual([['press', 2, 1]])
  })
})

it('every stored solution survives a round trip', () => {
  for (const l of LEVELS) {
    for (const { map } of SOLUTIONS[l.id].layouts) {
      const pieces = placedOn(l, map)
      const back = restore(l, decode(encode({ ...EMPTY, layouts: { [l.id]: store(pieces) } })).layouts[l.id], 1)
      expect(back.map((p) => [p.type, p.x, p.z, p.rot]).sort()).toEqual(pieces.map((p) => [p.type, p.x, p.z, p.rot]).sort())
    }
  }
})
