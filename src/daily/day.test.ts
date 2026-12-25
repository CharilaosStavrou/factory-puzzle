import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Stars } from '../store/save'
import { dateText, dayOf, DAYS, firstSeen, FIRST_DAY, idOf, streakOf, weekdayOf } from './day'

const { process } = globalThis as unknown as { process: { env: Record<string, string | undefined> } }
const zone = process.env.TZ
afterEach(() => {
  process.env.TZ = zone
  vi.useRealTimers()
})

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000

describe('the number of a day', () => {
  it('goes by the date on the player’s own clock, in every time zone', () => {
    // One moment, three dates on the wall.
    const moment = new Date('2027-01-01T10:30:00Z')
    for (const [tz, date] of [
      ['Pacific/Kiritimati', '2027-01-02'],
      ['Europe/Athens', '2027-01-01'],
      ['Pacific/Pago_Pago', '2026-12-31'],
      ['Asia/Kathmandu', '2027-01-01'],
    ]) {
      process.env.TZ = tz
      expect(idOf(dayOf(moment)), tz).toBe(`daily-${date}`)
    }
  })

  it('changes exactly at midnight, one by one, also when the clocks change', () => {
    for (const tz of ['Europe/Athens', 'America/New_York', 'Australia/Lord_Howe', 'America/Sao_Paulo']) {
      process.env.TZ = tz
      let last = dayOf(new Date(2026, 11, 31))
      for (let i = 1; i <= 366; i++) {
        const start = new Date(2027, 0, i)
        expect(dayOf(start), `${tz} ${start}`).toBe(last + 1)
        expect(dayOf(new Date(2027, 0, i, 23, 59, 59, 999))).toBe(last + 1)
        last++
      }
    }
  })

  it('knows names and weekdays', () => {
    expect(weekdayOf(day(2026, 12, 25))).toBe('Friday')
    expect(dateText(day(2027, 3, 1))).toBe('1 March')
    expect(weekdayOf(FIRST_DAY)).toBe('Monday')
  })

  it('says when a puzzle comes round again, and only then', () => {
    expect(firstSeen(FIRST_DAY + DAYS - 1, DAYS)).toBeNull()
    expect(firstSeen(FIRST_DAY + DAYS, DAYS)).toBe(FIRST_DAY)
    expect(firstSeen(FIRST_DAY - 5, DAYS)).toBeNull()
  })
})

describe('days in a row', () => {
  const won: Stars = { order: true, budget: false, area: false }
  const lost: Stars = { order: false, budget: false, area: false }
  const today = day(2027, 3, 1)
  const solved = (...days: number[]) => Object.fromEntries(days.map((d) => [idOf(d), won]))

  it('counts back from today', () => {
    expect(streakOf({}, today)).toBe(0)
    expect(streakOf(solved(today), today)).toBe(1)
    expect(streakOf(solved(today, today - 1, today - 2, today - 4), today)).toBe(3)
  })

  it('keeps yesterday’s count while today is still open', () => {
    expect(streakOf(solved(today - 1, today - 2), today)).toBe(2)
    expect(streakOf({ ...solved(today - 1, today - 2), [idOf(today)]: lost }, today)).toBe(2)
    expect(streakOf(solved(today - 2, today - 3), today)).toBe(0)
  })

  it('is not fooled by a clock that ran ahead, and needs no repair when it is set right', () => {
    // The clock said 9 March, the player solved that puzzle, then the clock was corrected.
    expect(streakOf(solved(today - 1, day(2027, 3, 9)), today)).toBe(1)
    // The date is back in the past: nothing breaks, the count of that day is shown.
    expect(streakOf(solved(today, today - 1), today - 1)).toBe(1)
  })
})
