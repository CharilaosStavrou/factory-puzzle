import type { Page } from '@playwright/test'
import './player'

/** Lists tiles whose corners are hidden by a panel or fall off the screen. */
export const covered = (page: Page, cols: number, rows: number) =>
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

/** Lists buttons and tickets that reach over the edge of the window. */
export const cutOff = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.hud button, .ticket .limits, .parts')]
      .filter((el) => {
        // The shelf of the editor scrolls sideways. There a card may be out of sight.
        if (el.closest('.parts')) return false
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
      })
      .map((el) => el.getAttribute('aria-label') ?? el.textContent),
  )
