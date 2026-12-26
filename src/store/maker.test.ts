import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SHOWROOM, STRESS_PIECES } from '../levels/levels'
import { readMap } from '../levels/map'
import { FRESH, LIMITS } from '../share/blueprint'
import { unpack } from '../share/link'
import { MINUTE, createSim, step } from '../sim/sim'
import { judge } from '../sim/report'
import type { PieceType } from '../sim/types'
import { actions, HOME, isEditing, levelOf, MAKER, SHARED, useGame } from './game'
import { maker, MAKER_KEY, roomFor } from './maker'
import { runner } from './runner'

const shelf = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem: (k: string, v: string) => void shelf.set(k, v),
  removeItem: (k: string) => void shelf.delete(k),
})

const s = () => useGame.getState()
const plan = () => s().maker!.plan
const place = (tool: PieceType, x: number, z: number) => {
  actions.chooseTool(tool)
  actions.aim({ x, z }, true)
  return actions.drop()
}
const floor = () => s().pieces.map((p) => `${p.type}${p.slot ?? ''} ${p.x},${p.z}`)
const line = (rows: string[]) => readMap(rows, 500).pieces.filter((p) => !['source', 'dock', 'bin'].includes(p.type))
const run = () => {
  actions.play()
  actions.finish(judge(levelOf(s()), s().pieces))
}
/** One press on the way, 20 boxes in a minute: what a new design asks for. */
const SOLVED = line(['. . . . . . .', 'S P> > > > > X', '. . . . . . .', '. . . . . . .'])

beforeEach(() => {
  shelf.clear()
  vi.useRealTimers()
  useGame.setState({ stars: {}, best: {} })
  maker.open()
})

describe('the level editor', () => {
  it('starts with a floor that can be built on at once', () => {
    expect([s().levelIndex, isEditing(s()), floor()]).toEqual([MAKER, true, ['source0 0,1', 'dock0 6,1']])
    expect(place('press', 3, 1)).toBe(true)
    expect(floor()).toContain('press 3,1')
  })

  it('allows two sources and two docks, and closes the gap when the first one goes', () => {
    expect(place('source', 0, 3)).toBe(true)
    expect(floor()).toContain('source1 0,3')
    expect(roomFor('source', s().pieces)).toBe(false)
    maker.plan({ sources: [FRESH.sources[0], { kinds: [{ shape: 'box', paint: 'blue' }], every: 30 }] })
    actions.remove(s().pieces.find((p) => p.slot === 0 && p.type === 'source')!.id)
    expect(floor()).toContain('source0 0,3')
  })

  it('undoes pieces and settings alike, one step for one gesture', () => {
    place('press', 3, 1)
    maker.plan({ budget: 310 }, 'budget')
    maker.plan({ budget: 320 }, 'budget')
    maker.plan({ budget: 330 }, 'budget')
    maker.size(5, 3)
    expect([plan().board.cols, floor()]).toEqual([5, ['source0 0,1', 'press 3,1']])
    actions.undo()
    expect([plan().board.cols, floor().length]).toEqual([7, 3])
    actions.undo()
    expect(plan().budget).toBe(300)
    actions.undo()
    expect(floor()).toHaveLength(2)
    actions.redo()
    actions.redo()
    expect([plan().budget, floor().length]).toEqual([330, 3])
  })

  it('paints and wipes aisle, but never under a piece', () => {
    maker.aisle({ x: 3, z: 0 }, true, true)
    maker.aisle({ x: 4, z: 0 }, true, false)
    maker.aisle({ x: 0, z: 1 }, true, false)
    expect(plan().aisles).toEqual([
      { x: 3, z: 0 },
      { x: 4, z: 0 },
    ])
    expect(place('press', 3, 0)).toBe(false)
    maker.aisle({ x: 3, z: 0 }, false, true)
    expect(plan().aisles).toHaveLength(1)
    actions.undo()
    actions.undo()
    expect(plan().aisles).toHaveLength(0)
  })

  it('is still there after the game was closed, whatever stage it was in', () => {
    place('press', 3, 1)
    maker.plan({ name: 'Half done', budget: 410 })
    actions.goHome()
    expect(s().levelIndex).toBe(HOME)
    maker.open()
    expect([plan().name, plan().budget, floor()]).toEqual(['Half done', 410, ['source0 0,1', 'dock0 6,1', 'press 3,1']])
    expect(maker.solve()).toBeNull()
    place('belt', 1, 1)
    maker.open()
    expect([isEditing(s()), floor().length]).toEqual([true, 3])
    maker.solve()
    expect(floor()).toEqual(['belt 1,1'])
  })

  it.each([
    '',
    'rubbish',
    '\u0000',
    'My level\n740c\n\nSH0XN0\nbp\ns40+s40\nb20+b10\n\n300',
    `x\n${'9'.repeat(1e5)}`,
    'My level\n740c\n\nSH0SH0\nbp\ns40+s40\nb20+b10\n\n300\n',
  ])('starts over when the shelf holds %j', (text) => {
    shelf.set(MAKER_KEY, text)
    maker.open()
    expect(floor()).toEqual(['source0 0,1', 'dock0 6,1'])
  })

  it('does not touch the records of the game', () => {
    maker.solve()
    useGame.setState({ pieces: SOLVED })
    run()
    expect([s().stars, s().best]).toEqual([{}, {}])
  })
})

describe('sharing', () => {
  it('says what is missing before the level can be solved', () => {
    actions.remove(s().pieces.find((p) => p.type === 'dock')!.id)
    expect(maker.solve()).toBe('Put a dock on the floor.')
    expect(isEditing(s())).toBe(true)
  })

  it('needs a run that meets the order within the budget', () => {
    expect(maker.code()).toBeNull()
    maker.solve()
    run()
    expect([s().report?.stars.order, maker.code()]).toEqual([false, null])
    actions.stop()
    useGame.setState({ pieces: SOLVED })
    expect(maker.code()).toBeNull()
    run()
    expect(s().maker!.proof).not.toBeNull()
    expect(maker.code()).not.toBeNull()
  })

  it('is refused for a line that costs more than the budget', () => {
    maker.plan({ budget: 100 })
    maker.solve()
    useGame.setState({ pieces: SOLVED })
    run()
    expect([s().report?.stars.order, s().maker!.proof]).toEqual([true, null])
  })

  it('has to be earned again after any change to the level', () => {
    maker.solve()
    useGame.setState({ pieces: SOLVED })
    run()
    actions.stop()
    maker.edit()
    expect(maker.code()).not.toBeNull()
    maker.plan({ budget: 290 })
    expect(maker.code()).toBeNull()
    // The line is still there for the next try.
    maker.solve()
    expect(floor()).toHaveLength(SOLVED.length)
  })

  it('makes the result of the author the target, and keeps the player’s stars', () => {
    maker.plan({ name: 'From a friend' })
    maker.solve()
    useGame.setState({ pieces: SOLVED })
    run()
    const code = maker.code()!
    const { cost, area } = s().report!
    const opened = unpack(code)
    if (!opened.ok) throw new Error(opened.trouble)
    actions.openShared(opened.level, code)
    expect([s().levelIndex, levelOf(s()).name, floor()]).toEqual([SHARED, 'From a friend', []])
    expect(levelOf(s()).par).toEqual({ cost, area })
    useGame.setState({ pieces: SOLVED })
    run()
    expect(s().stars[opened.level.id]).toEqual({ order: true, budget: true, area: true })
    actions.goHome()
    actions.openShared(opened.level, code)
    expect(floor()).toHaveLength(SOLVED.length)
  })
})

describe('settings of the editor', () => {
  it('never lead out of what a link can carry', () => {
    for (const cols of [5, 6, 7, 8, 9])
      for (const rows of [3, 4, 5, 6]) {
        maker.size(cols, rows)
        for (let x = 0; x < cols; x++) maker.aisle({ x, z: rows - 1 }, true, x === 0)
        expect(plan().aisles.length).toBeLessThanOrEqual(LIMITS.aisles)
        const kept = [plan(), floor()]
        maker.open()
        expect([plan(), floor()]).toEqual(kept)
      }
  })
})

describe('the factory behind the start screen', () => {
  it('is still running smoothly after half an hour', () => {
    const sim = createSim(SHOWROOM, STRESS_PIECES)
    let late = 0
    for (let t = 0; t < 30 * MINUTE; t++) for (const e of step(sim)) if (t > 29 * MINUTE && ['accept', 'reject'].includes(e.type)) late++
    expect(sim.status).toBe('running')
    expect(late).toBeGreaterThan(60)
  })

  it('runs as soon as the player comes home, and stops when a level opens', () => {
    actions.goHome()
    expect([s().mode, runner.sim?.level.id]).toEqual(['run', 'showroom'])
    actions.openLevel(0)
    expect([s().mode, runner.sim]).toEqual(['build', null])
    actions.goHome()
    for (let i = 0; i < 600; i++) runner.advance(0.1)
    expect(s().mode).toBe('run')
  })
})
