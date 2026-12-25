import type { Star } from '../sim/types'

export interface Solution {
  map: string[]
  stars: Star[]
}

const all: Star[] = ['order', 'budget', 'area']

/**
 * `naive` is the first thing most players build. From level 3 on it never earns all three stars.
 * Every entry in `layouts` meets the order, and together they prove that each star can be earned.
 * From level 6 on there are at least two clearly different ones.
 */
export const SOLUTIONS: Record<string, { naive: Solution; layouts: Solution[] }> = {
  'warm-up': {
    naive: { map: ['. . . . . .', 'S > > P> > X', '. . . . . .'], stars: all },
    layouts: [{ map: ['. . . . . .', 'S P> > > > X', '. . . . . .'], stars: all }],
  },
  'wet-paint': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S > C> = > > X', '. . . . . . .', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', '> C> = v . . .', 'S C> = > > > X', '. . . . . . .', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '> C> = > > > v', 'S > C> = > > X', '. . . . . . .', '. . . . . . .'], stars: ['order', 'budget'] },
    ],
  },
  'mind-the-gap': {
    naive: { map: ['. . . # . . .', 'S > > # > > X', '. . . # . . .'], stars: [] },
    layouts: [{ map: ['. . . # . . .', 'S > A> # > > X', '. . . # . . .'], stars: all }],
  },
  'take-turns': {
    naive: { map: ['# . . .', 'S > P> v', '# . . X', '# . . .'], stars: [] },
    layouts: [
      { map: ['# . . .', 'S > P> v', '# Av . X', '# P> > ^'], stars: all },
      // Both presses touch the dock. Found by a search, not by hand.
      { map: ['# . . .', 'S v A> Pv', '# > P> X', '# . . .'], stars: all },
    ],
  },
  'next-in-line': {
    naive: { map: ['. . . # . . .', 'S P> A> # > > X', '. . . # . . .'], stars: [] },
    layouts: [
      { map: ['> P> A> # v . .', 'S P> A> # > > X', '. . . # . . .'], stars: all },
      { map: ['> P> A> # > > v', 'S P> A> # > > X', '. . . # . . .'], stars: ['order'] },
    ],
  },
  'coffee-break': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S > > P> > > X', '. . . . . . .', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', '. . . . . . .', 'S > Q> P> > > X', '. . . . . . .', '. . . . . . .'], stars: all },
      { map: ['> > v . . . .', '^ v < . . . .', 'S > > P> > > X', '. . . . . . .', '. . . . . . .'], stars: ['order', 'budget'] },
    ],
  },
  'put-a-lid-on-it': {
    naive: { map: ['. . . . . . .', 'S > P> J> > > X', '. . . . . . .', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', 'S > P> J> > > X', '> > > ^ . . .', '. . . . . . .'], stars: all },
      { map: ['> > > v . . .', 'S > P> > > J> X', '. . . . . . .', '. . . . . . .'], stars: all },
    ],
  },
  'tight-budget': {
    naive: { map: ['. . . . . . .', '. . . . . . X', '> P> C> = > > ^', 'S P> C> = ^ . .', '. . . . . . .'], stars: ['order'] },
    layouts: [
      { map: ['. . . . . . .', '. . . . . . X', '> C> = > P> > ^', 'S C> = ^ . . .', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '. . . . . . X', '> P> C> = > > ^', 'S P> C> = ^ . .', '. . . . . . .'], stars: ['order'] },
    ],
  },
  'trucks-away': {
    naive: { map: ['. . . . . . .', 'S > > P> > > X', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', 'S P> > > > > X', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', 'S > > > P> Q> X', '. . . . . . .'], stars: ['order', 'area'] },
    ],
  },
  'one-coat': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S P> C> = J> > X', '> > C> = ^ . .', '. . . . . . .'], stars: ['order'] },
    layouts: [
      { map: ['. . . . . . .', '. . . . . . .', 'S P> J> C> = > X', '> > ^ . . . .', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '. . . . . . .', 'S P> C> = J> > X', '> > C> = ^ . .', '. . . . . . .'], stars: ['order'] },
    ],
  },
  cracked: {
    naive: { map: ['S > > K> > > v', '. . . v . . v', '. . . v . . v', '. . B < . . v', '. . . . . . X'], stars: ['order'] },
    layouts: [
      { map: ['S . . . . . .', 'v . . . . . .', '> > K> > > > v', '. . B . . . v', '. . . . . . X'], stars: all },
      { map: ['S > > K> > > v', '. . . v . . v', '. . . v . . v', '. . B < . . v', '. . . . . . X'], stars: ['order'] },
    ],
  },
  'skip-the-queue': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S > > P> > > X', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', '> > Z> > v . .', 'S . > P> > > X', '. . . . . . .'], stars: all },
      { map: ['> > > > > > v', 'Z^ > v . . . v', 'S . > P> > > X', '. . . . . . .'], stars: ['order'] },
    ],
  },
  'look-before-you-paint': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S C> = > > K> X', '. . . . . B .', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', '. . . . . . .', 'S K> C> = > > X', '. > > > > B .', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '> C> = v . . .', 'S C> = > > K> X', '. . . . . B .', '. . . . . . .'], stars: ['order', 'area'] },
    ],
  },
  'round-again': {
    naive: { map: ['. . . . . . .', '. . . . . . .', 'S > P> > > > X', '. . . . . . .'], stars: [] },
    layouts: [
      { map: ['. . . . . . .', '. v < < . . .', 'S > P> Z> > > X', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '. . . . . . .', 'S P> > P> > > X', '. . . . . . .'], stars: ['order', 'area'] },
    ],
  },
  'two-for-one': {
    naive: { map: ['. . . . . . .', '> P> C> = > > X', 'S . . . . . .', '> P> > > > > Y', '. . . . . . .'], stars: ['order'] },
    layouts: [
      { map: ['. . . . . . .', '> C> = v . . X', 'S > > > P> Z> ^', '. . . . . > Y', '. . . . . . .'], stars: all },
      { map: ['. . . . . . .', '> P> C> = > > X', 'S . . . . . .', '> P> > > > > Y', '. . . . . . .'], stars: ['order'] },
    ],
  },
}
