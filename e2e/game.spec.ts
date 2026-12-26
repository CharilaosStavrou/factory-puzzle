import { readFileSync } from 'node:fs'
import { HALLS, LEVELS } from '../src/levels/levels'
import { placedOn } from '../src/levels/map'
import { SOLUTIONS } from '../src/levels/solutions'
import { store } from '../src/store/save'
import { covered, cutOff } from './look'
import { cardOf, expect, OPEN_ALL, test } from './player'

const indexOf = (id: string) => LEVELS.findIndex((l) => l.id === id)

test('level 1 shows the first belt and the first machine, then lets the player finish', async ({ player }) => {
  const { page } = player
  await expect(page.getByRole('status').filter({ hasText: 'Drag a belt out of the source' })).toBeVisible()
  await player.drag([0, 1], [1, 1])
  expect(await player.line()).toEqual(['belt 1,1 >'])
  await expect(page.getByRole('button', { name: cardOf('press') })).toHaveClass(/hint/)
  await player.place('press', [2, 1])
  // From here on nothing glows any more.
  await expect(page.locator('.hint')).toHaveCount(0)

  await player.drag([2, 1], [5, 1])
  expect(await player.line()).toEqual(['belt 1,1 >', 'press 2,1 >', 'belt 3,1 >', 'belt 4,1 >'])
  await player.press('Play')
  await player.press('8×')
  // Watched all the way, not skipped: the count has to climb by itself.
  await expect.poll(async () => (await player.state()).live.delivered[0], { timeout: 25_000 }).toBeGreaterThan(3)
  await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Cycle time')).toBeVisible()
  await expect(page.getByText('As good as our best layout.')).toBeVisible()
})

test('a lost run says so within seconds, and Fix it leads straight back', async ({ player }) => {
  const { page } = player
  await player.goTo(1)
  await player.drag([0, 2], [6, 2])
  await player.place('painter', [1, 2])
  const started = Date.now()
  await player.press('Play')
  await expect(page.getByRole('heading', { name: 'Too slow' })).toBeVisible({ timeout: 15_000 })
  // The game itself allows 6 seconds. The rest is the slow test machine.
  expect(Date.now() - started).toBeLessThan(12_000)
  await expect(page.getByText('12 of 20')).toBeVisible()
  await expect(page.getByText('The painter was busy 100% of the time, so parts piled up in front of it.')).toBeVisible()
  await expect(page.getByText('Parallel machines')).toHaveCount(0)

  await player.press('Fix it')
  expect((await player.state()).marks).toHaveLength(1)
  await player.settle()
  await player.drag([0, 2], [0, 1], [3, 1], [3, 2])
  await player.place('painter', [1, 1])
  expect((await player.state()).marks).toEqual([])
  await player.press('Play')
  await player.press('Skip to result')
  await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
  await expect(page.getByText('Parallel machines')).toBeVisible()
  await player.press('Next level')
  await expect.poll(async () => (await player.state()).levelIndex).toBe(2)
})

test('pieces can be dragged in, moved, rotated, deleted, undone and redone', async ({ player }) => {
  const { page, touch } = player
  const key = (k: string, button: string) => (touch ? player.press(button) : page.keyboard.press(k))
  await player.dragFromTray(cardOf('press'), [2, 0])
  expect(await player.line()).toEqual(['press 2,0 >'])
  expect((await player.state()).tool).toBeNull()

  await player.drag([2, 0], [3, 2])
  expect(await player.line()).toEqual(['press 3,2 >'])
  await key('r', 'Rotate')
  expect(await player.line()).toEqual(['press 3,2 v'])
  await key('Delete', 'Delete')
  expect(await player.line()).toEqual([])
  await key('Control+z', 'Undo')
  await key('Control+z', 'Undo')
  expect(await player.line()).toEqual(['press 3,2 >'])
  await key('Control+Shift+z', 'Redo')
  expect(await player.line()).toEqual(['press 3,2 v'])
  await player.dragFromTray(cardOf('belt'), [1, 0])
  expect(await player.line()).toContain('belt 1,0 v')
})

test('a machine cannot be dropped on another machine', async ({ player }) => {
  await player.place('press', [2, 0])
  // Tapped first, so the drag moves it even toward its outlet.
  await player.tapTile([4, 2])
  await player.tapTile([2, 0])
  await player.drag([2, 0], [5, 1])
  expect(await player.line()).toEqual(['press 2,0 >'])
  await player.drag([2, 0], [4, 0])
  expect(await player.line()).toEqual(['press 4,0 >'])
})

test('stopping is instant and keeps the line', async ({ player }) => {
  const { page, touch } = player
  await player.drag([0, 1], [5, 1])
  // A click on the tray must not steal Space from Play.
  await player.press(cardOf('press'))
  if (touch) await player.press('Play')
  else await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  if (touch) await player.press('Stop')
  else await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  expect(await player.line()).toHaveLength(4)
})

test('unfinished lines and stars are still there after a reload', async ({ player }) => {
  const { page } = player
  await player.drag([0, 1], [5, 1])
  await player.place('press', [2, 1])
  await player.press('Play')
  await player.press('Skip to result')
  await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
  await player.press('Next level')
  await player.settle()
  await player.drag([0, 2], [3, 2])
  const line = await player.line()
  await player.reload()
  expect((await player.state()).levelIndex).toBe(1)
  expect(await player.line()).toEqual(line)
  await player.goTo(0)
  expect(await player.line()).toHaveLength(4)
  await expect(page.getByRole('button', { name: /Now on level 1, Warm-up, 3 of 3 stars/ })).toBeVisible()
})

test.describe('with a save from the first version that could save', () => {
  test.use({ save: readFileSync('src/store/saves/v1.json', 'utf8') })
  test('stars, settings and the unfinished line all load', async ({ player }) => {
    const s = await player.state()
    expect([s.levelIndex, s.muted, s.speed]).toEqual([1, true, 8])
    expect(await player.line()).toEqual(['belt 0,1 >', 'painter 1,1 >', 'belt 3,1 v', 'painter 1,2 >'])
    await player.press(/^Level map/)
    await expect(player.page.getByRole('button', { name: 'Level 1, Warm-up, 3 of 3 stars, new: press' })).toBeVisible()
  })
})

test.describe('with a save that Phase 2 of the game really wrote', () => {
  test.use({ save: readFileSync('src/store/saves/phase2.json', 'utf8') })
  test('stars of rebuilt levels stay, and lines that no longer fit are cleared', async ({ player }) => {
    const all = { order: true, budget: true, area: true }
    const s = await player.state()
    for (const id of ['mind-the-gap', 'coffee-break', 'trucks-away', 'skip-the-queue']) expect(s.stars[id], id).toEqual(all)
    // The old line for this one still works on the new floor, so its record stays.
    expect(Object.keys(s.best).filter((id) => LEVELS.find((l) => l.id === id)!.rev)).toEqual(['skip-the-queue'])
    await player.goTo(indexOf('mind-the-gap'))
    expect(await player.line()).toEqual([])
    await expect(player.page.getByText('This level is new. Your stars stay.')).toBeVisible()
    await player.goTo(indexOf('skip-the-queue'))
    expect((await player.line()).length).toBeGreaterThan(5)
    await player.press('Play')
    await player.press('Skip to result')
    await expect(player.page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
  })
})

test.describe('with a save that Phase 3 of the game really wrote', () => {
  test.use({ save: readFileSync('src/store/saves/phase3.json', 'utf8'), timezoneId: 'UTC' })
  test('Play goes on with level 4, and the solved daily puzzle is still solved', async ({ player }) => {
    const { page } = player
    expect((await player.state()).levelIndex).toBe(3)
    expect(await player.line()).toEqual(['belt 1,1 >', 'belt 2,1 >'])
    await page.clock.setFixedTime(new Date('2026-12-26T18:00:00Z'))
    await player.press(/^Level map/)
    await player.press(/^Play the daily puzzle, 3 of 3/)
    await expect.poll(async () => (await player.state()).daily?.level.id).toBe('daily-2026-12-26')
    expect((await player.line()).length).toBe(8)
    await player.press('Play')
    await player.press('Skip to result')
    await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
  })
})

test.describe('with a damaged save', () => {
  test.use({ save: '{"v":1,"stars":[],"layouts":{"warm-up":[["press",2,1,0],"?",["press",99,1,0]]},"last":7' })
  test('the game starts fresh instead of breaking', async ({ player }) => {
    expect((await player.state()).levelIndex).toBe(0)
    await expect(player.page.getByRole('button', { name: 'Play' })).toBeVisible()
  })
})

test('the map keeps later levels closed until orders are met', async ({ player }) => {
  const { page } = player
  await player.press(/^Level map/)
  await expect(page.getByRole('heading', { name: HALLS[2].name })).toBeAttached()
  await page.getByRole('button', { name: 'Level 3, Mind the gap, locked, new: robot arm' }).click({ force: true })
  await expect(page.getByRole('dialog', { name: 'Level map' })).toBeVisible()
  await player.press(/^Level 2,/)
  await expect(page.getByRole('dialog', { name: 'Level map' })).toHaveCount(0)
  expect((await player.state()).levelIndex).toBe(1)
})

test.describe('with every level open', () => {
  test.use({ save: OPEN_ALL })

  test('hints come one at a time and never cover the floor', async ({ player }) => {
    const { page } = player
    const level = LEVELS[indexOf('cracked')]
    await player.goTo(indexOf('cracked'))
    await player.press('Hint')
    await expect(page.getByText(level.hints.where.text)).toBeVisible()
    await expect(page.getByText(level.hints.idea)).toHaveCount(0)
    await player.press('Which idea?')
    await player.press('Which piece?')
    await expect(page.getByText(level.hints.piece.text)).toBeVisible()
    await player.settle()
    expect(await covered(page, level.board.cols, level.board.rows)).toEqual([])
    await player.press('Try it')
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  })

  test('the plan of all stops is on show before the run, and moves along with it', async ({ player }) => {
    const { page } = player
    await player.goTo(indexOf('rest-together'))
    const plan = page.getByRole('region', { name: 'Plan of stops' })
    await expect(plan.getByRole('listitem')).toHaveText([
      'Press stops for 15 seconds every 36 seconds, first after 8 seconds.',
      'Painter 1 stops for 10 seconds every 36 seconds, first after 8 seconds.',
      'Painter 2 stops for 10 seconds every 36 seconds, first after 20 seconds.',
      'Painter 3 stops for 10 seconds every 36 seconds, first after 32 seconds.',
    ])
    await expect(plan.locator('.needle')).toHaveCount(0)
    await player.drag([0, 2], [4, 2])
    await player.press('Play')
    await expect(plan.locator('.needle')).toBeVisible()
    await player.goTo(0)
    await expect(plan).toHaveCount(0)
  })

  test('Truck’s away shows why the winning spot works', async ({ player }) => {
    const { page } = player
    await player.goTo(indexOf('trucks-away'))
    await player.build(LEVELS[indexOf('trucks-away')], SOLUTIONS['trucks-away'].layouts[0].map)
    await player.press('Play')
    await player.press('Skip to result')
    await expect(page.getByText('9 finished boxes were waiting for the truck.')).toBeVisible()
  })

  test('after two tries, Tight budget says that the order can change', async ({ player }) => {
    const { page } = player
    const level = LEVELS[indexOf('tight-budget')]
    await player.goTo(indexOf('tight-budget'))
    await player.drag([0, 3], [6, 3], [6, 1])
    const thought = page.getByText('The order of the machines can change.')
    for (const shown of [0, 1]) {
      await player.press('Play')
      await player.press('Skip to result')
      await expect(page.getByRole('region', { name: 'Result' })).toBeVisible()
      await expect(thought).toHaveCount(shown)
      await player.press('Fix it')
    }
    expect(level.nudge).toBe('The order of the machines can change.')
  })
})

for (const [h, hall] of HALLS.entries()) {
  test.describe(hall.name, () => {
    test.use({ save: OPEN_ALL })
    test(`panels never cover a tile in the ${hall.name}`, async ({ player }) => {
      const { page } = player
      for (const [i, { name, board, hall: of }] of LEVELS.entries()) {
        if (of !== h) continue
        await player.goTo(i)
        expect(await covered(page, board.cols, board.rows), `${name} while building`).toEqual([])
        expect(await cutOff(page), `${name}: buttons outside the window`).toEqual([])
        await player.press('Play')
        await player.settle()
        expect(await covered(page, board.cols, board.rows), `${name} while running`).toEqual([])
        await expect(page.getByRole('region', { name: 'Result' })).toBeVisible()
        await player.settle()
        expect(await covered(page, board.cols, board.rows), `${name} with the verdict`).toEqual([])
      }
    })
  })
}

/** The level with the most to say, and the last one. */
for (const level of [LEVELS[indexOf('trucks-away')], LEVELS.at(-1)!]) {
  const finished = JSON.stringify({
    v: 1,
    stars: { [level.id]: { order: true, budget: true, area: true } },
    layouts: { [level.id]: store(placedOn(level, SOLUTIONS[level.id].layouts[0].map)) },
    last: level.id,
  })
  test.describe(`the longest verdict of ${level.name}`, () => {
    test.use({ save: finished })
    test('fits the screen, also in a low window', async ({ player }) => {
      const { page, touch } = player
      for (const size of touch
        ? [null]
        : [
            { width: 1280, height: 720 },
            { width: 960, height: 600 },
          ]) {
        if (size) await page.setViewportSize(size)
        await player.settle()
        await player.press('Play')
        await player.press('Skip to result')
        await expect(page.getByRole('table')).toBeVisible()
        await player.settle()
        // The floor is still in view, and most of it above the sheet.
        const [near, far] = [await player.at([0, level.board.rows - 1]), await player.at([6, level.board.rows - 1])]
        expect(near && far).toBeTruthy()
        expect(
          await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [(near.x + far.x) / 2, (near.y + far.y) / 2]),
        ).toBe('CANVAS')
        // Everything must be on top and inside the window: title, comparison and both buttons.
        const hidden = await page.evaluate(() =>
          [...document.querySelectorAll('.result h2, .result .stars, .result .compare tbody, .result button')]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return [r.top + 3, r.bottom - 3].some(
                (y) => !el.closest('.result')!.contains(document.elementFromPoint(r.left + r.width / 2, y)),
              )
            })
            .map((el) => el.textContent),
        )
        expect(hidden).toEqual([])
        await player.press('Back to the line')
      }
    })
  })
}

test('zooms in, and a two-finger pinch never leaves a stray piece', async ({ player }) => {
  const width = async () => {
    const [a, b] = [await player.at([0, 1]), await player.at([1, 1])]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const before = await width()
  await player.press(cardOf('belt'))
  await player.zoom()
  await player.settle()
  expect(await width()).toBeGreaterThan(before * 1.2)
  expect(await player.line()).toEqual([])
})

test('the performance test measures every quality level and offers a copy', async ({ player, context }) => {
  const { page } = player
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await player.press('Settings')
  await player.press('Test performance')
  await player.press('Start the test')
  await expect(page.getByRole('button', { name: 'Copy results' })).toBeVisible({ timeout: 50_000 })
  await expect(page.getByRole('row')).toHaveCount(4)
  await player.press('Copy results')
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/GPU: .+[\s\S]+high .+ FPS[\s\S]+low .+ FPS/)
  await player.press('Close')
  const s = await player.state()
  expect([s.levelIndex, s.mode, s.qualitySetting]).toEqual([0, 'build', 'auto'])
})

test('credits name every source', async ({ player }) => {
  await player.press('Settings')
  await player.press('Credits')
  await expect(player.page.getByRole('dialog', { name: 'Credits' })).toContainText('SIL Open Font License')
})
