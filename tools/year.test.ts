import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { decodeDaily, encodeDaily } from '../src/daily/code'
import { DAYS, FIRST_DAY, puzzleOf } from '../src/daily/day'
import type { ThemeName } from '../src/daily/themes'
import year from '../src/daily/year.json'
import { placedOn } from '../src/levels/map'
import { costOf } from '../src/sim/grid'
import { judge } from '../src/sim/report'
import { planOf } from '../src/sim/plan'
import { PLAYED, SAME_ANSWER, usesKey } from './calendar'
import { flows } from './search'
import { answerOf, machinesOf } from './shape'
import solutions from './year-solutions.json'

const days = year.puzzles.map((line, i) => ({
  line,
  i,
  level: decodeDaily(line, `day ${i}`, `day ${i}`),
  theme: line.split(';')[0] as ThemeName,
  ...solutions[i],
}))

describe('the year of daily puzzles', () => {
  it('has whole weeks, and more than a year of them', () => {
    expect(days).toHaveLength(DAYS)
    expect(DAYS % 7).toBe(0)
    expect(DAYS).toBeGreaterThanOrEqual(366)
    expect(solutions).toHaveLength(DAYS)
  })

  it('stays a small file', () => {
    expect(JSON.stringify(year).length).toBeLessThan(45_000)
  })

  it('can be solved with all three stars in one run, every single day', () => {
    for (const { line, level, best } of days) {
      const placed = placedOn(level, best.split('|'))
      const r = judge(level, placed)
      expect(r.stars, `${level.id}: ${r.sentence}`).toEqual({ order: true, budget: true, area: true })
      for (const p of placed) expect(level.tray).toContain(p.type)
      expect(flows(level, placed), `${level.id} has a dead end`).toBe(true)
      expect(usesKey(line, best.split('|')), `${level.id} does not need its key piece`).toBe(true)
      expect(costOf(placed)).toBeGreaterThanOrEqual(level.par.cost)
    }
  })

  it('is never solved by the plainest line that delivers at all', () => {
    for (const { level, plain } of days) expect(judge(level, placedOn(level, plain.split('|'))).stars.order, level.id).toBe(false)
  })

  it('never repeats a puzzle, and never the theme of the day before, not even when the list starts again', () => {
    expect(new Set(days.map((d) => d.line)).size).toBe(DAYS)
    expect(new Set(days.map((d) => `${d.theme} ${d.best}`)).size).toBe(DAYS)
    days.forEach((d, i) => expect(d.theme, `day ${i}`).not.toBe(days[(i + 1) % DAYS].theme))
  })

  it('never changes a day that people may have played already', () => {
    // The days up to 27 December 2026, exactly as they were first published.
    const played = createHash('sha256').update(year.puzzles.slice(0, 7).join('\n')).digest('hex')
    expect(played).toBe('edc5c3117b27de2bea570c207a672def8b4c4cd290a8b858d354ab5816c6654e')
    expect(PLAYED).toBeGreaterThanOrEqual(7)
  })

  it('has nearly the same answer on 8 days at most', () => {
    const [answers, sets] = [new Map<string, number>(), new Map<string, number>()]
    for (const { level, best } of days) {
      const placed = placedOn(level, best.split('|'))
      for (const [map, key] of [
        [answers, answerOf(level, placed)],
        // Stricter: the same machines count as the same answer, however they are arranged.
        [sets, machinesOf(placed)],
      ] as const)
        map.set(key, (map.get(key) ?? 0) + 1)
    }
    expect(Math.max(...answers.values())).toBeLessThanOrEqual(SAME_ANSWER)
    expect(Math.max(...sets.values())).toBeLessThanOrEqual(SAME_ANSWER)
  })

  it('joins a lid to a box again and again, the whole year through', () => {
    const lids = days.filter((d) => d.level.docks.some((o) => o.wants.shape === 'crate')).map((d) => d.i)
    expect(lids.length).toBeGreaterThanOrEqual(24)
    for (const i of lids) expect(days[i].best).toContain('J')
    lids.forEach((day, k) => k && expect(day - lids[k - 1], `before day ${day}`).toBeLessThanOrEqual(35))
    expect(lids[0]).toBeLessThan(35)
  })

  it('gets harder from every Monday to every Sunday', () => {
    // The first entry belongs to a Monday.
    expect(new Date(FIRST_DAY * 86_400_000).getUTCDay()).toBe(1)
    for (let week = 0; week < DAYS / 7; week++) {
      const scores = days.slice(week * 7, week * 7 + 7).map((d) => d.score)
      scores.forEach((s, i) => i && expect(s, `week ${week}, day ${i}`).toBeGreaterThanOrEqual(scores[i - 1]))
    }
  })

  it('fits the tray and the plan', () => {
    for (const { level } of days) {
      expect(level.tray.length).toBeLessThanOrEqual(4)
      expect(planOf(level).length).toBeLessThanOrEqual(4)
      expect(level.board.cols).toBeLessThanOrEqual(8)
      expect(level.hints.where.cells.length).toBeGreaterThan(0)
      expect(level.tray).toContain(level.hints.piece.type)
      for (const s of level.stops ?? []) if (s.shift) expect(s.every % s.shift).toBe(0)
    }
  })

  it('survives being written and read', () => {
    for (const { line, level, theme } of days) expect(encodeDaily(theme, line.split(';')[1].split('|'), level)).toBe(line)
  })

  it('finds a puzzle for every day there is, on the right weekday', () => {
    for (const day of [-800_000, -1, 0, FIRST_DAY - 1, FIRST_DAY, FIRST_DAY + DAYS - 1, FIRST_DAY + DAYS, 60_000, 2_000_000]) {
      const i = puzzleOf(day, DAYS)
      expect(i).toBeGreaterThanOrEqual(0)
      expect(i).toBeLessThan(DAYS)
      expect(i % 7).toBe((new Date(day * 86_400_000).getUTCDay() + 6) % 7)
    }
    expect(puzzleOf(FIRST_DAY + DAYS, DAYS)).toBe(0)
  })
})
