import type { Star } from '../sim/types'

export interface Solution {
  map: string[]
  stars: Star[]
}

/** Proof that every star can be earned. `obvious` is what most players build first. */
export const SOLUTIONS: Record<string, { obvious: Solution; best: Solution }> = {
  'warm-up': {
    obvious: { map: ['......', 'S>>R>X', '......'], stars: ['order', 'budget', 'area'] },
    best: { map: ['......', 'SR>>>X', '......'], stars: ['order', 'budget', 'area'] },
  },
  'wet-paint': {
    obvious: {
      map: ['.......', '>r=>>>v', 'S>r=>>X', '.......', '.......'],
      stars: ['order', 'budget'],
    },
    best: {
      map: ['.......', '>r=v...', 'Sr=>>>X', '.......', '.......'],
      stars: ['order', 'budget', 'area'],
    },
  },
  'tight-budget': {
    obvious: {
      map: ['.......', '......X', '>Rr=>>^', 'SRr=^..', '.......'],
      stars: ['order'],
    },
    best: {
      map: ['.......', '......X', '>r=>R>^', 'Sr=^...', '.......'],
      stars: ['order', 'budget', 'area'],
    },
  },
}
