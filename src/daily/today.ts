import { useSyncExternalStore } from 'react'
import type { Level } from '../sim/types'
import { actions, useGame } from '../store/game'
import { decodeDaily } from './code'
import { dateText, dayOf, idOf, puzzleOf, weekdayOf } from './day'
import yearUrl from './year.json?url'

/** The list is only fetched when somebody wants to play, and only once. */
let list: Promise<string[]> | null = null
const year = () =>
  (list ??= fetch(yearUrl).then(async (r) => {
    if (!r.ok) throw new Error(`The list of puzzles did not load: ${r.status}`)
    return ((await r.json()) as { puzzles: string[] }).puzzles
  }))

export async function puzzleFor(day: number): Promise<Level> {
  try {
    const puzzles = await year()
    return decodeDaily(puzzles[puzzleOf(day, puzzles.length)], idOf(day), `${weekdayOf(day).slice(0, 3)} ${dateText(day)}`)
  } catch (e) {
    // A lost connection must not spoil the next try.
    list = null
    throw e
  }
}

/** Opens the puzzle of the day that the player's clock shows right now. */
export async function openToday() {
  const day = dayOf()
  const { daily } = useGame.getState()
  if (daily?.day !== day) actions.openDaily(day, await puzzleFor(day))
}

/**
 * The number of the current day. It is looked up again every few seconds and whenever the player comes
 * back to the tab, because timers sleep in the background and clocks can be set.
 */
let today = dayOf()
const watch = (fn: () => void) => {
  const look = () => {
    const now = dayOf()
    if (now === today) return
    today = now
    fn()
  }
  look()
  const timer = setInterval(look, 5000)
  for (const e of ['focus', 'pageshow']) addEventListener(e, look)
  document.addEventListener('visibilitychange', look)
  return () => {
    clearInterval(timer)
    for (const e of ['focus', 'pageshow']) removeEventListener(e, look)
    document.removeEventListener('visibilitychange', look)
  }
}
export const useToday = () => useSyncExternalStore(watch, () => today)
