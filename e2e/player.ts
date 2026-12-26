import { expect, test as base, type CDPSession, type Page } from '@playwright/test'
import { LEVELS } from '../src/levels/levels'
import { placedOn } from '../src/levels/map'
import { ahead, opposite, pieceAt } from '../src/sim/grid'
import type { Level, Piece } from '../src/sim/types'
import type { GameState } from '../src/store/game'
import type { maker } from '../src/store/maker'

export type Tile = [x: number, z: number]
interface Point {
  x: number
  y: number
}

declare global {
  interface Window {
    __factory: { toScreen(x: number, y: number, z: number): Point | null; state(): GameState; maker: typeof maker }
  }
}

export const cardOf = (type: string) => new RegExp(`^(robot )?${type}, \\d+`)
const show = (list: Piece[]) => [...list].sort((a, b) => a.z - b.z || a.x - b.x).map((p) => `${p.type} ${p.x},${p.z} ${'>v<^'[p.rot]}`)

/** A save in which every order has been met, so all levels are open. */
export const OPEN_ALL = JSON.stringify({
  v: 1,
  stars: Object.fromEntries(LEVELS.map((l) => [l.id, { order: true, budget: false, area: false }])),
  last: 'warm-up',
})

/** Plays the game the way a person does: real taps, drags and pinches at real screen positions. */
export class Player {
  private cdp: CDPSession | null = null
  constructor(
    readonly page: Page,
    readonly touch: boolean,
  ) {}

  async open(save?: string) {
    // Only on the first visit, so a reload finds what the game itself has written.
    if (save)
      await this.page.addInitScript((s) => localStorage.getItem('factory-puzzle') ?? localStorage.setItem('factory-puzzle', s), save)
    await this.page.goto('/')
    await this.ready()
    if (this.touch) this.cdp = await this.page.context().newCDPSession(this.page)
  }

  /** From the start screen to the level that comes next. */
  async start() {
    await this.press(/^Play/)
    await this.settle()
  }

  /** Closes the game and opens it again. */
  async reload() {
    await this.page.reload()
    await this.ready()
    await this.start()
  }

  async ready() {
    await this.page.waitForSelector('html[data-ready=true]', { state: 'attached' })
    await expect(this.page.locator('#splash')).toBeHidden()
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
  line = async () => show((await this.state()).pieces)

  async press(name: string | RegExp) {
    const button = this.page.getByRole('button', { name })
    if (this.touch) await button.tap()
    else await button.click()
  }

  async goTo(index: number) {
    if ((await this.state()).levelIndex === index) return
    await this.press(/^Level map/)
    await this.press(new RegExp(`^Level ${index + 1},`))
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
    await this.settle()
  }

  async tapTile(tile: Tile) {
    const p = await this.at(tile)
    if (this.touch) await this.page.touchscreen.tap(p.x, p.y)
    else await this.page.mouse.click(p.x, p.y)
  }

  async place(type: string, tile: Tile) {
    await this.press(cardOf(type))
    await this.tapTile(tile)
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
    const card = this.page.getByRole('button', { name })
    await card.scrollIntoViewIfNeeded()
    const box = (await card.boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const to = await this.at(tile)
    if (this.touch) to.y += 64
    await this.stroke([from, { x: from.x, y: from.y - 40 }, to, { x: to.x + 1, y: to.y }])
  }

  /** Builds a stored layout by hand: machines from the tray, belts in strokes. */
  async build(level: Level, map: string[]) {
    const want = placedOn(level, map)
    for (const p of want.filter((q) => q.type !== 'belt')) {
      await this.place(p.type, [p.x, p.z])
      for (let turns = 0; turns < 4; turns++) {
        const mine = (await this.state()).pieces.find((q) => q.type === p.type && q.x === p.x && q.z === p.z)
        if (mine?.rot === p.rot) break
        if (this.touch) await this.press('Rotate')
        else await this.page.keyboard.press('r')
      }
    }
    await this.press(cardOf('belt'))
    const all = [...level.fixed, ...want]
    const belts = want.filter((p) => p.type === 'belt')
    const onto = (p: Piece) => pieceAt(all, ahead(p, p.rot))
    const flowsOn = (p: Piece) => onto(p)?.type === 'belt' && onto(p)!.rot !== opposite(p.rot)
    const done = new Set<Piece>()
    const starts = belts.filter((p) => !belts.some((q) => onto(q) === p))
    // A closed loop has no start, so whatever is left over begins anywhere.
    for (const first of [...starts, ...belts]) {
      if (done.has(first)) continue
      const tiles: Tile[] = []
      let p: Piece = first
      for (;;) {
        done.add(p)
        tiles.push([p.x, p.z])
        const next = ahead(p, p.rot)
        if (!flowsOn(p) || done.has(onto(p)!)) {
          tiles.push([next.x, next.z])
          break
        }
        p = onto(p)!
      }
      await this.drag(...tiles)
    }
    await this.press(cardOf('belt'))
    expect(await this.line()).toEqual(show(want))
  }

  async zoom() {
    if (!this.touch) {
      await this.page.mouse.move(500, 360)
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

/** Any error in the console fails the test. `save` is what the browser remembers from earlier visits. */
export const test = base.extend<{ player: Player; save: string | undefined; allowed: RegExp | undefined; stayHome: boolean }>({
  save: [undefined, { option: true }],
  /** Errors that a test causes on purpose. */
  allowed: [undefined, { option: true }],
  /** Leaves the start screen open instead of pressing Play. */
  stayHome: [false, { option: true }],
  player: async ({ page, hasTouch, save, allowed, stayHome }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && !allowed?.test(m.text()) && errors.push(m.text()))
    const player = new Player(page, !!hasTouch)
    await player.open(save)
    if (!stayHome) await player.start()
    await use(player)
    expect(errors).toEqual([])
  },
})
export { expect }
