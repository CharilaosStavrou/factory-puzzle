import { expect, test as base, type CDPSession, type Page } from '@playwright/test'
import type { GameState } from '../src/store/game'

type Tile = [x: number, z: number]
interface Point {
  x: number
  y: number
}

declare global {
  interface Window {
    __factory: { toScreen(x: number, y: number, z: number): Point | null; state(): GameState }
  }
}

/** Plays the game the way a person does: real taps, drags and pinches at real screen positions. */
export class Player {
  private cdp: CDPSession | null = null
  constructor(
    readonly page: Page,
    readonly touch: boolean,
  ) {}

  async open() {
    await this.page.goto('/')
    await this.page.waitForSelector('html[data-ready=true]', { state: 'attached' })
    await expect(this.page.locator('#splash')).toBeHidden()
    if (this.touch) this.cdp = await this.page.context().newCDPSession(this.page)
    await this.settle()
  }

  /** Waits until the camera has stopped moving. */
  async settle() {
    let last = await this.at([0, 0])
    await expect
      .poll(
        async () => {
          const now = await this.at([0, 0])
          const moved = Math.hypot(now.x - last.x, now.y - last.y)
          last = now
          return moved
        },
        { intervals: [120], timeout: 15_000 },
      )
      .toBeLessThan(0.3)
  }

  async at([x, z]: Tile, y = 0.15): Promise<Point> {
    return (await this.page.evaluate(([x, y, z]) => window.__factory.toScreen(x, y, z), [x, y, z]))!
  }

  state = () => this.page.evaluate(() => window.__factory.state())
  /** The line as short text, sorted by position: `press 2,1 >`. */
  async line() {
    const { pieces } = await this.state()
    return [...pieces].sort((a, b) => a.z - b.z || a.x - b.x).map((p) => `${p.type} ${p.x},${p.z} ${'>v<^'[p.rot]}`)
  }

  async press(name: string | RegExp) {
    const button = this.page.getByRole('button', { name })
    if (this.touch) await button.tap()
    else await button.click()
  }

  async tapTile(tile: Tile) {
    const p = await this.at(tile)
    if (this.touch) await this.page.touchscreen.tap(p.x, p.y)
    else await this.page.mouse.click(p.x, p.y)
  }

  async stroke(points: Point[]) {
    if (!this.touch) {
      await this.page.mouse.move(points[0].x, points[0].y)
      await this.page.mouse.down()
      for (const p of points.slice(1)) await this.page.mouse.move(p.x, p.y, { steps: 2 })
      await this.page.mouse.up()
      return
    }
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Point[]) =>
      this.cdp!.send('Input.dispatchTouchEvent', { type, touchPoints: at })
    await send('touchStart', [points[0]])
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]]
      await send('touchMove', [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }])
      await send('touchMove', [b])
    }
    await send('touchEnd', [])
  }

  async drag(...tiles: Tile[]) {
    await this.stroke(await Promise.all(tiles.map((t) => this.at(t))))
  }

  /** Drags a piece out of the tray. On touch it floats above the finger, so aim lower. */
  async dragFromTray(name: RegExp, tile: Tile) {
    const box = (await this.page.getByRole('button', { name }).boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const to = await this.at(tile)
    if (this.touch) to.y += 64
    await this.stroke([from, { x: from.x, y: from.y - 40 }, to, { x: to.x + 1, y: to.y }])
  }

  async zoom() {
    if (!this.touch) {
      await this.page.mouse.move(640, 360)
      await this.page.mouse.wheel(0, -400)
      return
    }
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap: number) =>
      this.cdp!.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: gap
          ? [
              { x: 195 - gap, y: 300, id: 0 },
              { x: 195 + gap, y: 300, id: 1 },
            ]
          : [],
      })
    await send('touchStart', 40)
    for (const g of [55, 70, 85]) await send('touchMove', g)
    await send('touchEnd', 0)
  }
}

/** Any error in the console fails the test. */
export const test = base.extend<{ player: Player }>({
  player: async ({ page, hasTouch }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    const player = new Player(page, !!hasTouch)
    await player.open()
    await use(player)
    expect(errors).toEqual([])
  },
})
export { expect }
