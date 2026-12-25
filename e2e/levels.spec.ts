import { LEVELS } from '../src/levels/levels'
import { SOLUTIONS } from '../src/levels/solutions'
import { expect, OPEN_ALL, test } from './player'

test.use({ save: OPEN_ALL })

/** Every level, built by hand from its stored layout and run in the production build. */
for (const [i, level] of LEVELS.entries()) {
  test(`level ${i + 1}, ${level.name}, can be built by hand and earns its stars`, async ({ player }) => {
    const { map, stars } = SOLUTIONS[level.id].layouts[0]
    await player.goTo(i)
    await player.build(level, map)
    await player.press('Play')
    await player.press('Skip to result')
    await expect(player.page.getByRole('heading', { name: 'Perfect line' })).toBeVisible()
    expect(stars).toHaveLength(3)
    expect((await player.state()).stars[level.id]).toEqual({ order: true, budget: true, area: true })
    await expect(player.page.getByText(level.idea.name, { exact: true })).toBeVisible()
  })
}
