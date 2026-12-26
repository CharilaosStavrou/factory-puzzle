import { FRESH, FRESH_BUILDING } from '../src/share/blueprint'
import { codeIn, MAX_LINK, pack, unpack } from '../src/share/link'
import { readMap } from '../src/levels/map'
import { covered, cutOff } from './look'
import { expect, test, type Player, type Tile } from './player'

test.use({ stayHome: true })

/** Holds a piece of the shelf and lets go over a tile. */
async function bolt(player: Player, name: string, tile: Tile) {
  await player.press(new RegExp(`^(robot )?${name}$`))
  await player.tapTile(tile)
}
const build = async (player: Player) => {
  await player.press(/^Build/)
  await player.settle()
}
const solved = readMap(['. . . . . . .', 'S P> > > > > X', '. . . . . . .', '. . . . . . .'], 50).pieces.filter(
  (p) => !['source', 'dock'].includes(p.type),
)
const code = (name = 'From a friend') => pack({ plan: { ...FRESH, name }, building: FRESH_BUILDING, solution: solved })
const visit = async (player: Player, hash: string) => {
  await player.page.goto('about:blank')
  await player.page.goto(`/${hash}`)
  await player.ready()
}

test('a level is built, solved and shared', async ({ player, context }) => {
  const { page } = player
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await build(player)

  await player.press('Floor')
  await page.getByRole('textbox', { name: 'Name' }).fill('Grandma’s bakery')
  await player.press('Less tiles long')
  await player.press('Close')
  await player.settle()
  // The dock stood on the row that was cut off.
  await bolt(player, 'dock', [5, 1])
  await bolt(player, 'press', [3, 0])
  await player.press('Rotate')
  await player.press('aisle')
  await player.settle()
  await player.drag([1, 3], [2, 3], [3, 3])
  await player.press('Order')
  await player.press('Less parts per minute')
  await player.press('More budget')
  await player.press('Close')
  const { plan } = (await player.state()).maker!
  expect([plan.name, plan.board, plan.docks[0].perMinute, plan.budget, plan.aisles.length]).toEqual([
    'Grandma’s bakery',
    { cols: 6, rows: 4 },
    19,
    310,
    3,
  ])
  expect(await player.line()).toEqual(['press 3,0 v', 'source 0,1 >', 'dock 5,1 >'])

  await player.press('Solve it')
  await player.settle()
  await expect(page.getByRole('button', { name: 'Edit the level' })).toBeVisible()
  await player.drag([0, 1], [5, 1])
  await player.place('press', [1, 1])
  await player.press('Play')
  await player.press('Skip to result')
  await expect(page.getByRole('heading', { name: 'It can be solved' })).toBeVisible()
  await player.press('Share level')
  await player.press('Copy the link')
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url).toMatch(/^http:\/\/localhost:4173\/#level=1\.[\w-]+\.\w{6}$/)

  const opened = unpack(codeIn(new URL(url).hash)!)
  expect(opened.ok && [opened.level.name, opened.level.fixed.map((p) => p.type).sort()]).toEqual([
    'Grandma’s bakery',
    ['dock', 'press', 'source'],
  ])
})

test('somebody else opens the link, and measures up to the author', async ({ player }) => {
  const { page } = player
  await visit(player, `#level=${code('Grandma’s bakery')}`)
  await player.settle()
  await expect(page).toHaveTitle('Grandma’s bakery – Factory Puzzle')
  expect(await player.line()).toEqual([])
  await player.drag([0, 1], [6, 1])
  await player.place('press', [1, 1])
  await player.press('Play')
  await player.press('Skip to result')
  await expect(page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
  await expect(page.getByText('As good as the author.')).toBeVisible()
  await player.press(/^To the start$/)
  await expect(page.locator('#home')).toBeVisible()
  expect(page.url()).not.toContain('#')
})

test('the design survives a reload, and undo reaches settings too', async ({ player }) => {
  const { page } = player
  await build(player)
  await bolt(player, 'arm', [3, 2])
  await player.press('Floor')
  await player.press('More tiles wide')
  await player.press('Close')
  await expect.poll(async () => (await player.state()).maker!.plan.board.rows).toBe(5)
  await player.press('Undo')
  expect((await player.state()).maker!.plan.board.rows).toBe(4)
  await player.press('Redo')
  await page.reload()
  await player.ready()
  await build(player)
  expect((await player.state()).maker!.plan.board.rows).toBe(5)
  expect(await player.line()).toContain('arm 3,2 >')
})

test('pieces of the building are dragged, turned and deleted', async ({ player }) => {
  await build(player)
  await player.drag([0, 1], [0, 3])
  expect(await player.line()).toEqual(['dock 6,1 >', 'source 0,3 >'])
  await bolt(player, 'sorter', [3, 1])
  await player.press('Rotate')
  expect(await player.line()).toContain('sorter 3,1 v')
  await player.press('Delete')
  expect(await player.line()).toHaveLength(2)
  await player.dragFromTray(/^dock$/, [6, 3])
  expect(await player.line()).toHaveLength(3)
  await expect(player.page.getByRole('button', { name: 'dock', exact: true })).toBeDisabled()
})

test('the shelf scrolls sideways under a finger, down to its last piece', async ({ player }) => {
  test.skip(!player.touch, 'On a laptop the whole shelf fits.')
  const { page } = player
  await build(player)
  const card = page.getByRole('button', { name: 'sorter', exact: true })
  await expect(card).not.toBeInViewport({ ratio: 0.9 })
  const box = (await page.locator('.maker .parts').boundingBox())!
  const y = box.y + box.height / 2
  for (let i = 0; i < 4; i++) await player.stroke([300, 240, 180, 120, 60].map((x) => ({ x: box.x + Math.min(x, box.width - 20), y })))
  await expect(card).toBeInViewport({ ratio: 0.9 })
  // Scrolling must not have put anything on the floor.
  expect(await player.line()).toHaveLength(2)
})

test('a level without a dock cannot be solved yet, and the display says why', async ({ player }) => {
  await build(player)
  await player.tapTile([6, 1])
  await player.press('Delete')
  await player.press('Solve it')
  await expect(player.page.getByRole('status')).toHaveText('Put a dock on the floor.')
  await bolt(player, 'dock', [6, 0])
  await expect(player.page.getByRole('status')).not.toHaveText('Put a dock on the floor.')
})

for (const [what, hash, says] of [
  ['cut off', () => `#level=${code().slice(0, -30)}`, /A part of the link is missing/],
  ['from a newer game', () => `#level=${code().replace(/^1/, '2')}`, /newer version/],
  ['far too long', () => `#level=1.${'A'.repeat(MAX_LINK)}.aaaaaa`, /much longer than any level/],
  [
    'changed on the way',
    () => `#level=${code().replace(/.(?=.{30}$)/, (c) => (c === 'A' ? 'B' : 'A'))}`,
    /does not hold a level that works/,
  ],
  ['empty', () => '#level=', /A part of the link is missing/],
] as const) {
  test(`a link that is ${what} is explained in plain words`, async ({ player }) => {
    const { page } = player
    await visit(player, hash())
    const dialog = page.getByRole('dialog', { name: 'This level did not open' })
    await expect(dialog).toContainText(says)
    await player.press(/^To the start$/)
    await expect(dialog).toHaveCount(0)
    await player.press(/^Play/)
    expect((await player.state()).levelIndex).toBe(0)
  })
}

test('a name from a link is shown as text, never as part of the page', async ({ player }) => {
  const { page } = player
  await visit(player, `#level=${code('<img src=x onerror=alert(1)>')}`)
  await expect(page.locator('.level .whole')).toHaveText('<img src=x onerror=alert(1)>')
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
})

test('a link opened while the game is running replaces the level', async ({ player }) => {
  const { page } = player
  await player.press(/^Play/)
  await page.evaluate((h) => (location.hash = h), `#level=${code('Another one')}`)
  await expect(page.locator('.level .whole')).toHaveText('Another one')
})

test('panels never cover the floor of the editor, in any size', async ({ player }) => {
  const { page } = player
  await build(player)
  for (const [cols, rows] of [
    [9, 6],
    [5, 3],
    [9, 3],
    [5, 6],
  ]) {
    await page.evaluate(([cols, rows]) => window.__factory.maker.size(cols, rows), [cols, rows])
    await player.settle()
    expect(await covered(page, cols, rows), `${cols} by ${rows}`).toEqual([])
    expect(await cutOff(page)).toEqual([])
  }
})
