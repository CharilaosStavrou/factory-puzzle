import { cutOff } from './look'
import { expect, OPEN_ALL, test } from './player'

test.use({ stayHome: true })

test('the start screen: one tap leads a new player into level 1', async ({ player }) => {
  const { page } = player
  const home = page.locator('#home')
  await expect(home.getByRole('button')).toHaveText([/^Play/, /^Daily/, /^Build/])
  await expect(home.getByRole('button', { name: /^Play/ })).toHaveText(/Level 1$/)
  await expect(page).toHaveTitle('Factory Puzzle')
  // The factory behind it is running, not a picture.
  const before = await page.locator('canvas').screenshot()
  await page.waitForTimeout(700)
  expect((await page.locator('canvas').screenshot()).equals(before)).toBe(false)
  await player.press(/^Play/)
  await expect(home).toBeHidden()
  expect((await player.state()).levelIndex).toBe(0)
  await expect(page).toHaveTitle('1 Warm-up – Factory Puzzle')
  await player.settle()
  // And it can be played at once.
  await player.drag([0, 1], [5, 1])
  expect(await player.line()).toHaveLength(4)
})

test('the start screen: every choice opens, and there is a way back', async ({ player }) => {
  const { page } = player
  const home = page.locator('#home')
  await player.press(/^Daily/)
  await expect.poll(async () => !!(await player.state()).daily).toBe(true)
  await expect(home).toBeHidden()
  await player.press(/^Level map/)
  await player.press('To the start screen')
  await expect(home).toBeVisible()
  await player.press(/^Build/)
  await expect(page.getByRole('region', { name: 'Level editor' })).toBeVisible()
  await expect(page).toHaveTitle('Level editor – Factory Puzzle')
  await player.press(/^To the start screen/)
  await expect(home).toBeVisible()
  expect((await player.state()).mode).toBe('run')
})

test('the start screen: a tap before the game has arrived is not lost', async ({ player }) => {
  const { page } = player
  let open = () => {}
  const gate = new Promise<void>((done) => (open = done))
  await page.route(/assets\/.*\.js$/, async (route) => {
    await gate
    await route.continue()
  })
  await page.reload({ waitUntil: 'commit' })
  await player.press(/^Build/)
  await expect(page.locator('#home .wait')).toHaveCount(1)
  open()
  await expect(page.getByRole('region', { name: 'Level editor' })).toBeVisible({ timeout: 30_000 })
})

test('the start screen: buttons can be used with the keyboard', async ({ player }) => {
  test.skip(player.touch, 'A phone has no keyboard.')
  const { page } = player
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^Play/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#home')).toBeHidden()
})

test.describe('for somebody who has played before', () => {
  test.use({ save: OPEN_ALL.replace('"last":"warm-up"', '"last":"one-for-two"') })
  test('the start screen: Play goes on where they stopped', async ({ player }) => {
    const { page } = player
    await expect(page.getByRole('button', { name: /^Play/ })).toHaveText(/Level 20, One for two/)
    await player.press(/^Play/)
    expect((await player.state()).levelIndex).toBe(19)
  })
})

test('the start screen panels never reach over the edge', async ({ player }) => {
  const { page } = player
  expect(await cutOff(page)).toEqual([])
  const off = await page.evaluate(() =>
    [...document.querySelectorAll('#home h1, #home p, #home button')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight
      })
      .map((el) => el.textContent),
  )
  expect(off).toEqual([])
})
