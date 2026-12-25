import type { Level } from '../sim/types'
import { readMap } from './map'

const floor = (rows: string[]) => ({
  board: { cols: rows[0].length, rows: rows.length },
  fixed: readMap(rows, -9).filter((p) => p.type === 'source' || p.type === 'dock'),
})

export const LEVELS: Level[] = [
  {
    id: 'warm-up',
    name: 'Warm-up',
    ...floor(['......', 'S....X', '......']),
    supply: { shape: 'sheet', paint: 'none' },
    order: { shape: 'box', paint: 'none', perMinute: 18 },
    budget: 200,
    area: 5,
    tray: ['belt', 'press'],
    idea: {
      name: 'Cycle time',
      text: 'The press needs 2.5 seconds for each box, so one press can never make more than 24 a minute.',
    },
    ideaAfter: 'order',
  },
  {
    id: 'wet-paint',
    name: 'Wet paint',
    ...floor(['.......', '.......', 'S.....X', '.......', '.......']),
    supply: { shape: 'box', paint: 'none' },
    order: { shape: 'box', paint: 'blue', perMinute: 20 },
    budget: 480,
    area: 10,
    tray: ['belt', 'painter'],
    idea: {
      name: 'Parallel machines',
      text: 'One painter was the bottleneck. Two slow machines side by side work like one that is twice as fast.',
    },
    ideaAfter: 'order',
  },
  {
    id: 'tight-budget',
    name: 'Tight budget',
    ...floor(['.......', '......X', '.......', 'S......', '.......']),
    supply: { shape: 'sheet', paint: 'none' },
    order: { shape: 'box', paint: 'blue', perMinute: 22 },
    budget: 620,
    area: 10,
    tray: ['belt', 'press', 'painter'],
    idea: {
      name: 'Line balancing',
      text: 'One press keeps up with exactly two painters. Give every step the same speed and nobody waits.',
    },
    ideaAfter: 'budget',
  },
]

/** A packed floor for the performance test. Not a puzzle: the order can never be met. */
const STRESS_MAP = ['>>>>>r=>>v', '^>>R>>>>>v', 'S>>R>r=>>X', 'v>>R>>>>>^', '>>>>>r=>>^']
export const STRESS: Level = {
  ...LEVELS[2],
  id: 'stress',
  name: 'Performance test',
  ...floor(STRESS_MAP),
  order: { shape: 'box', paint: 'blue', perMinute: 9999 },
}
export const STRESS_PIECES = readMap(STRESS_MAP).filter((p) => p.type !== 'source' && p.type !== 'dock')
