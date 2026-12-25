import type { Page } from '@playwright/test'
import { LEVELS } from '../src/levels/levels'
import { expect, test, type Player } from './player'

const cardOf = (type: string) => new RegExp(`^${type}, \\d+`)

async function place(player: Player, type: string, tile: [number, number]) {
  await player.press(cardOf(type))
  await player.tapTile(tile)
}

test('level 1 can be solved by following the highlights, and Play really runs', async ({ player }) => {
  const { page } = player
  await expect(page.getByRole('status').filter({ hasText: 'Drag a belt' })).toBeVisible()
  await player.drag([0, 1], [5, 1])
  expect(await player.line()).toEqual(['belt 1,1 >', 'belt 2,1 >', 'belt 3,1 >', 'belt 4,1 >'])

  await expect(page.getByRole('button', { name: cardOf('press') })).toHaveClass(/hint/)
  await place(player, 'press', [2, 1])
  expect(await player.line()).toEqual(['belt 1,1 >', 'press 2,1 >', 'belt 3,1 >', 'belt 4,1 >'])

  await expect(page.getByRole('button', { name: 'Play' })).toHaveClass(/hint/)
  await player.press('Play')
  await player.press('8×')
  // Watched all the way, not skipped: the count has to climb by itself.
  await expect.poll(async () => (await player.state()).live.delivered, { timeout: 25_000 }).toBeGreaterThan(3)
  await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Cycle time')).toBeVisible()
  expect((await player.state()).stars['warm-up']).toEqual({ order: true, budget: true, area: true })
})

test('level 2: one painter fails and says why, a second one fixes it', async ({ player }) => {
  const { page } = player
  await player.press(/^Level 2/)
  await player.settle()
  await player.drag([0, 2], [6, 2])
  await place(player, 'painter', [1, 2])
  await player.press('Play')
  await expect.poll(async () => (await player.state()).live.delivered, { timeout: 30_000 }).toBeGreaterThan(0)
  await player.press('Skip to result')
  await expect(page.getByRole('heading', { name: 'Not enough yet' })).toBeVisible()
  await expect(page.getByText('The painter was busy 100% of the time, so parts piled up in front of it.')).toBeVisible()
  await expect(page.getByText('Parallel machines')).toHaveCount(0)

  await player.press('Fix the line')
  await player.settle()
  await player.drag([0, 2], [0, 1], [3, 1], [3, 2])
  await place(player, 'painter', [1, 1])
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
})

test('a machine cannot be dropped on another machine', async ({ player }) => {
  await place(player, 'press', [2, 0])
  await player.drag([2, 0], [5, 1])
  expect(await player.line()).toEqual(['press 2,0 >'])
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

/** Lists tiles whose corners are hidden by a panel or fall off the screen. */
const covered = (page: Page, cols: number, rows: number) =>
  page.evaluate(
    ([cols, rows]) => {
      const bad: string[] = []
      for (let x = 0; x < cols; x++) {
        for (let z = 0; z < rows; z++) {
          for (const [dx, dz] of [
            [-0.45, -0.45],
            [0.45, -0.45],
            [-0.45, 0.45],
            [0.45, 0.45],
          ]) {
            const p = window.__factory.toScreen(x + dx, 0, z + dz)!
            const top = document.elementFromPoint(p.x, p.y)
            if (top?.tagName !== 'CANVAS') bad.push(`${x},${z} under ${top?.className ?? 'the screen edge'}`)
          }
        }
      }
      return bad
    },
    [cols, rows],
  )

for (const [i, { name, board }] of LEVELS.entries()) {
  test(`panels never cover a tile of ${name}, before, during and after a run`, async ({ player }) => {
    const { page } = player
    if (i) await player.press(new RegExp(`^Level ${i + 1}`))
    await player.settle()
    expect(await covered(page, board.cols, board.rows), 'while building').toEqual([])
    await player.press('Play')
    await player.settle()
    expect(await covered(page, board.cols, board.rows), 'while running').toEqual([])
    // An empty floor ends by itself after a moment, with a reason.
    await expect(page.getByText('Nothing left the source, because no belt starts next to it.')).toBeVisible()
    await player.settle()
    expect(await covered(page, board.cols, board.rows), 'with the result').toEqual([])
  })
}

test('zooms in, and a two-finger pinch never leaves a stray piece', async ({ player }) => {
  const width = async () =>
    (await player.at([1, 1])).x - (await player.at([0, 1])).x + (await player.at([0, 1])).y - (await player.at([1, 1])).y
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
