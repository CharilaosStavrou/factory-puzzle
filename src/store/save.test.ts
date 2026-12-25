import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LEVELS } from '../levels/levels'
import { placedOn } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { decode, EMPTY, encode, restore, store } from './save'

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
