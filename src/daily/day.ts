import type { Stars } from '../store/save'

const MS = 86_400_000
/** Length of the list: 54 whole weeks, more than a year. */
export const DAYS = 378
/** The first puzzle belongs to Monday 21 December 2026. */
export const FIRST_DAY = Date.UTC(2026, 11, 21) / MS

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = 'January February March April May June July August September October November December'.split(' ')

/**
 * The number of a calendar day. Only year, month and day of the player's own clock count, so everyone
 * who writes the same date plays the same puzzle, and a clock change in spring or autumn cannot skip one.
 */
export const dayOf = (now = new Date()) => Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS)

const utc = (day: number) => new Date(day * MS)

export const idOf = (day: number) => `daily-${utc(day).toISOString().slice(0, 10)}`
export const weekdayOf = (day: number) => WEEKDAYS[utc(day).getUTCDay()]
/** "25 December" */
export const dateText = (day: number) => `${utc(day).getUTCDate()} ${MONTHS[utc(day).getUTCMonth()]}`
export const yearText = (day: number) => String(utc(day).getUTCFullYear())

/**
 * Which puzzle of the list belongs to a day. The list holds whole weeks, so when it has run out it
 * starts again and Mondays stay easy. Days before the first one, from a wrong clock, work the same way.
 */
export const puzzleOf = (day: number, count: number) => (((day - FIRST_DAY) % count) + count) % count

/** The day on which this puzzle was new, if the list has started again since. */
export const firstSeen = (day: number, count: number) => (day >= FIRST_DAY + count ? FIRST_DAY + puzzleOf(day, count) : null)

/**
 * Days in a row with a solved daily puzzle, up to today or, if today is still open, up to yesterday.
 * Results with a date in the future, from a clock that ran ahead, wait until their day has come.
 */
export function streakOf(stars: Record<string, Stars>, today: number) {
  const solved = (day: number) => !!stars[idOf(day)]?.order
  let day = solved(today) ? today : today - 1
  let n = 0
  while (solved(day--)) n++
  return n
}
