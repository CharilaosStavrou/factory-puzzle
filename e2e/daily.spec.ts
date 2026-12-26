import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { decodeDaily } from '../src/daily/code'
import { DAYS, FIRST_DAY, idOf, puzzleOf } from '../src/daily/day'
import { covered, cutOff } from './look'
import { expect, OPEN_ALL, Player, test } from './player'

const { puzzles } = JSON.parse(readFileSync('src/daily/year.json', 'utf8')) as { puzzles: string[] }
const solutions = JSON.parse(readFileSync('tools/year-solutions.json', 'utf8')) as { best: string }[]
const levelOf = (index: number) => decodeDaily(puzzles[index], 'x', '')

/** Sets the wall clock of the page. Animations keep running, only the date changes. */
const clock = (page: Page, local: string) => page.clock.setFixedTime(new Date(local))
/** Noon of a puzzle's day in UTC, which is the same date in every zone used here. */
const noon = (index: number) => new Date((FIRST_DAY + index) * 86_400_000 + 12 * 3_600_000).toISOString()

async function openDaily(player: Player) {
  await player.press(/^Level map/)
  await player.press(/^Play the daily puzzle/)
  await expect(player.page.getByRole('dialog')).toHaveCount(0)
  await player.settle()
}

async function solve(player: Player, index: number) {
  await player.build(levelOf(index), solutions[index].best.split('|'))
  await player.press('Play')
  await player.press('Skip to result')
  await expect(player.page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
}

test.use({ timezoneId: 'UTC' })

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
for (const [d, name] of weekdays.entries()) {
  // Another week for every weekday, so the seven puzzles are spread over the year.
  const index = (d * 7 + 3) * 7 + d
  test(`the daily puzzle of a ${name} can be built by hand and earns its stars`, async ({ player }) => {
    await clock(player.page, noon(index))
    await openDaily(player)
    expect((await player.state()).daily?.day).toBe(FIRST_DAY + index)
    await solve(player, index)
    expect((await player.state()).stars[idOf(FIRST_DAY + index)]).toEqual({ order: true, budget: true, area: true })
  })
}

test('midnight brings a new puzzle, and never takes the open one away', async ({ player }) => {
  const { page } = player
  await clock(page, '2027-03-10T23:58:00Z')
  await openDaily(player)
  const tonight = (await player.state()).daily!.day
  expect(idOf(tonight)).toBe('daily-2027-03-10')

  await clock(page, '2027-03-11T00:03:00Z')
  // Still the same puzzle on the bench. Solving it counts for the day it was opened on.
  await solve(player, puzzleOf(tonight, DAYS))
  expect(Object.keys((await player.state()).stars)).toEqual(['daily-2027-03-10'])
  await player.press('Back to the line')

  await player.press(/^Level map/)
  await expect(page.getByText('Thursday, 11 March')).toBeVisible()
  await player.press(/^Play the daily puzzle, 0 of 3/)
  await expect.poll(async () => (await player.state()).daily!.day).toBe(tonight + 1)
  expect(await player.line()).toEqual([])
})

test('the date changes by itself while the map is open', async ({ player }) => {
  const { page } = player
  await clock(page, '2027-03-10T23:59:50Z')
  await player.press(/^Level map/)
  await expect(page.getByText('Wednesday, 10 March')).toBeVisible()
  await clock(page, '2027-03-11T00:00:05Z')
  await expect(page.getByText('Thursday, 11 March')).toBeVisible({ timeout: 9000 })
})

// Three moments, two days apart. On each wall calendar it is 10 March, so everyone gets the same puzzle.
for (const [timezoneId, moment] of [
  ['Pacific/Kiritimati', '2027-03-09T10:30:00Z'],
  ['America/Los_Angeles', '2027-03-11T07:30:00Z'],
  ['Pacific/Pago_Pago', '2027-03-11T10:30:00Z'],
]) {
  test.describe(`in ${timezoneId}`, () => {
    test.use({ timezoneId })
    test(`the date on the wall decides, here in ${timezoneId}`, async ({ player }) => {
      await clock(player.page, moment)
      await openDaily(player)
      const { day, level } = (await player.state()).daily!
      expect(level.id).toBe('daily-2027-03-10')
      expect(level).toEqual(decodeDaily(puzzles[puzzleOf(day, DAYS)], level.id, 'Wed 10 March'))
      await player.press(/^Level map/)
      await expect(player.page.getByText('Wednesday, 10 March')).toBeVisible()
    })
  })
}

test('a wrong clock breaks nothing', async ({ player }) => {
  const { page } = player
  for (const [moment, id, index] of [
    ['1970-01-01T00:00:00Z', 'daily-1970-01-01', null],
    ['2061-07-04T12:00:00Z', 'daily-2061-07-04', null],
  ] as const) {
    await clock(page, moment)
    await openDaily(player)
    expect((await player.state()).daily!.level.id, `${index}`).toBe(id)
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  }
  // Solved while the clock ran a month ahead. Once it is right again, the day in the future does not count.
  await clock(page, '2027-04-10T12:00:00Z')
  await openDaily(player)
  await solve(player, puzzleOf((await player.state()).daily!.day, DAYS))
  await player.press('Back to the line')
  await clock(page, '2027-03-10T12:00:00Z')
  await player.press(/^Level map/)
  await expect(page.getByText('Wednesday, 10 March')).toBeVisible()
  await expect(page.getByText('days in a row')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Play the daily puzzle, 0 of 3 stars' })).toBeVisible()
})

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Share today’s result' })

const won = { order: true, budget: true, area: false }
test.describe('with three days behind', () => {
  test.use({ save: JSON.stringify({ v: 1, stars: { 'daily-2027-03-07': won, 'daily-2027-03-08': won, 'daily-2027-03-09': won } }) })
  test('days in a row are counted, and a missed day is not mentioned', async ({ player }) => {
    const { page } = player
    await clock(page, '2027-03-10T09:00:00Z')
    await player.press(/^Level map/)
    await expect(page.getByText('3 days in a row')).toBeVisible()
    await player.press('Close map')
    await openDaily(player)
    await solve(player, puzzleOf((await player.state()).daily!.day, DAYS))
    await expect(page.getByText('4 days in a row.')).toBeVisible()
    await player.press('Back to the line')
    await clock(page, '2027-03-14T09:00:00Z')
    await player.press(/^Level map/)
    await expect(page.getByText('Sunday, 14 March')).toBeVisible()
    await expect(page.getByText(/in a row|lost|missed/i)).toHaveCount(0)
  })
})

test('an unfinished daily puzzle is still there after a reload, until the next day', async ({ player }) => {
  const { page } = player
  await clock(page, '2027-03-10T12:00:00Z')
  await openDaily(player)
  const source = (await player.state()).daily!.level.fixed.find((p) => p.type === 'source')!
  await player.drag([source.x, source.z], [source.x + 1, source.z])
  const line = await player.line()
  expect(line).toHaveLength(1)
  await page.reload()
  await player.ready()
  await player.press(/^Daily/)
  await expect.poll(async () => (await player.state()).daily?.level.id).toBe('daily-2027-03-10')
  expect(await player.line()).toEqual(line)
  await clock(page, '2027-03-11T12:00:00Z')
  await page.reload()
  await player.ready()
  await player.press(/^Daily/)
  await expect.poll(async () => (await player.state()).daily?.level.id).toBe('daily-2027-03-11')
  expect(await player.line()).toEqual([])
})

test.describe('from the last level', () => {
  test.use({ save: OPEN_ALL.replace('"last":"warm-up"', '"last":"one-for-two"') })
  test('the daily puzzle is in view as soon as the map opens', async ({ player }) => {
    const { page } = player
    expect((await player.state()).levelIndex).toBe(19)
    await player.press(/^Level map/)
    await expect(page.getByRole('button', { name: 'Level 20, One for two, 1 of 3 stars', exact: true })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: /^Play the daily puzzle/ })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Close map' })).toBeInViewport({ ratio: 1 })
  })
})

test('a shared link opens the daily puzzle', async ({ player }) => {
  const { page } = player
  await clock(page, '2027-03-10T12:00:00Z')
  await page.goto('/#daily')
  await player.ready()
  await expect.poll(async () => (await player.state()).daily?.level.id).toBe('daily-2027-03-10')
  expect(page.url()).not.toContain('#')
})

test.describe('without a connection', () => {
  test.use({ allowed: /ERR_FAILED/, stayHome: true })
  // The list comes along quietly a moment after the start, so it has to be cut off before that.
  const cutOffList = async (player: Player) => {
    await player.page.route(/year.*\.json/, (route) => route.abort())
    await player.page.reload()
    await player.ready()
  }

  test('the map says so when the puzzle cannot be loaded, and tries again', async ({ player }) => {
    const { page } = player
    await cutOffList(player)
    await player.start()
    await player.press(/^Level map/)
    await player.press(/^Play the daily puzzle/)
    await expect(page.getByText('It did not load.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Play the daily puzzle/ })).toHaveText(/Try again/)
    await page.unroute(/year.*\.json/)
    await player.press(/^Play the daily puzzle/)
    await expect.poll(async () => !!(await player.state()).daily).toBe(true)
  })

  test('the start screen says so too, and Daily works as soon as the connection is back', async ({ player }) => {
    const { page } = player
    await cutOffList(player)
    await player.press(/^Daily/)
    await expect(page.getByRole('dialog', { name: 'Today’s puzzle did not load' })).toContainText('Check your connection')
    await player.press(/^To the start$/)
    await page.unroute(/year.*\.json/)
    await player.press(/^Daily/)
    await expect.poll(async () => !!(await player.state()).daily).toBe(true)
  })
})

test.describe('sharing', () => {
  const day = '2027-03-10'
  const index = Date.parse(day) / 86_400_000 - FIRST_DAY
  const finish = async (player: Player) => {
    await clock(player.page, `${day}T12:00:00Z`)
    await openDaily(player)
    await solve(player, index)
    await player.press('Share')
    await expect(player.page.getByRole('dialog', { name: 'Share today’s result' })).toBeVisible()
  }
  const text = /^Factory Puzzle, Wednesday 10 March\n★★★ {2}Price \d+, floor \d+\nhttp:\/\/localhost:4173\/#daily$/

  test('without a share sheet, the picture can be saved and the text copied', async ({ player, context }) => {
    const { page } = player
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
    await player.reload()
    await finish(player)
    const [download] = await Promise.all([page.waitForEvent('download'), player.press('Save picture')])
    expect(download.suggestedFilename()).toBe(`factory-puzzle-${day}.png`)
    const png = readFileSync(await download.path())
    // Portrait, in the size of a story.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920])
    await player.press('Copy text and link')
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(text)
    await expect(sheet(page).getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)
  })

  test('with a share sheet, picture and text go to it together', async ({ player }) => {
    const { page } = player
    await page.addInitScript(() => {
      const shared: unknown[] = []
      Object.assign(window, { shared })
      Object.defineProperty(navigator, 'canShare', { value: (d: { files?: File[] }) => !!d.files?.length })
      Object.defineProperty(navigator, 'share', {
        value: async (d: { files: File[]; text: string }) => void shared.push([d.text, d.files[0].type, d.files[0].size > 100_000]),
      })
    })
    await player.reload()
    await finish(player)
    const share = sheet(page).getByRole('button', { name: 'Share', exact: true })
    await (player.touch ? share.tap() : share.click())
    const [[said, type, big]] = await page.evaluate(() => (window as unknown as { shared: [string, string, boolean][] }).shared)
    expect(said).toMatch(text)
    expect([type, big]).toEqual(['image/png', true])
    await player.press('Close')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('a browser that blocks copying still shows the text', async ({ player }) => {
    const { page } = player
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } }),
    )
    await player.reload()
    await finish(player)
    await player.press('Copy text and link')
    await expect(page.getByRole('textbox')).toHaveValue(text)
  })
})

test.describe('on every kind of screen', () => {
  test.use({ save: OPEN_ALL })
  // The widest and deepest floors, the fullest trays and the longest plans of the year.
  const size = (i: number) => {
    const l = levelOf(i)
    return [
      l.board.cols * 10 + l.board.rows,
      l.board.rows * 10 + l.board.cols,
      l.tray.length * 100 + l.board.cols,
      (l.stops?.length ?? 0) * 100 + l.docks.length * 10 + l.board.rows,
    ]
  }
  const all = puzzles.map((_, i) => i)
  const picks = [...new Set([0, 1, 2, 3].map((k) => all.reduce((a, b) => (size(b)[k] > size(a)[k] ? b : a))))]
  test('panels never cover a tile of a daily puzzle', async ({ player }) => {
    test.setTimeout(150_000)
    const { page } = player
    for (const i of picks) {
      const { board } = levelOf(i)
      await clock(page, noon(i))
      await openDaily(player)
      expect(await covered(page, board.cols, board.rows), `day ${i} while building`).toEqual([])
      expect(await cutOff(page), `day ${i}: buttons outside the window`).toEqual([])
      await player.press('Play')
      await player.settle()
      expect(await covered(page, board.cols, board.rows), `day ${i} while running`).toEqual([])
      // An empty floor is judged within seconds.
      await expect(page.getByRole('region', { name: 'Result' })).toBeVisible()
      await player.settle()
      expect(await covered(page, board.cols, board.rows), `day ${i} with the verdict`).toEqual([])
      await player.press('Fix it')
    }
  })
})
