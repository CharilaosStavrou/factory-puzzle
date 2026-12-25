import { expect, it } from 'vitest'
import { LEVELS } from '../levels/levels'
import { placedOn } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { TICKS } from './catalog'
import { PLAN_SPAN, planOf, restsOn, sayRow } from './plan'
import { createSim, isOn, step } from './sim'

const level = (id: string) => LEVELS.find((l) => l.id === id)!

it('lists every machine with its own times, and says them in words', () => {
  expect(planOf(level('one-for-two')).map(sayRow)).toEqual([
    'Press 1 stops for 14 seconds every 42 seconds, first after 10 seconds.',
    'Press 2 stops for 14 seconds every 42 seconds, first after 24 seconds.',
    'Press 3 stops for 14 seconds every 42 seconds, first after 38 seconds.',
  ])
  expect(planOf(level('trucks-away')).map(sayRow)).toEqual(['Truck is away for 20 seconds every 25 seconds, first after 5 seconds.'])
  expect(planOf(level('warm-up'))).toEqual([])
})

it('cuts stops at the edge of the page and carries them on to the next one', () => {
  const row = { key: '', name: '', type: 'press', what: 'stop', first: 70 * TICKS, every: 40 * TICKS, length: 20 * TICKS } as const
  expect(restsOn(row)).toEqual([{ at: 70, length: 10 }])
  expect(restsOn(row, 1)).toEqual([
    { at: 0, length: 10 },
    { at: 30, length: 20 },
    { at: 70, length: 10 },
  ])
})

it('shows exactly what the simulation then does, second by second', () => {
  for (const l of LEVELS.filter((x) => planOf(x).length)) {
    const rows = planOf(l)
    const sim = createSim(l, placedOn(l, SOLUTIONS[l.id].layouts[0].map))
    for (let tick = 1; tick < PLAN_SPAN * TICKS; tick++) {
      if (sim.status === 'running') step(sim)
      else break
      const resting = (key: string) =>
        restsOn(rows.find((r) => r.key === key)!).some((r) => tick >= r.at * TICKS && tick < (r.at + r.length) * TICKS)
      for (const s of sim.stations) {
        if (s.stop) expect(s.halted, `${l.name}, ${s.piece.type} ${s.nth + 1}, step ${tick}`).toBe(resting(s.piece.type + s.nth))
        const slot = s.piece.slot ?? 0
        const rhythm = s.piece.type === 'source' ? l.sources[slot].rhythm : s.piece.type === 'dock' ? l.docks[slot].rhythm : undefined
        if (rhythm) expect(!isOn(rhythm, tick), `${l.name}, ${s.piece.type}, step ${tick}`).toBe(resting(s.piece.type + slot))
      }
    }
  }
})
