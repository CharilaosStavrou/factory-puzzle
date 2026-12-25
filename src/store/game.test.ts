import { beforeEach, describe, expect, it } from 'vitest'
import { readMap } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { judge } from '../sim/report'
import { actions, levelOf, useGame } from './game'
import { nextHint } from './guide'
import { runner } from './runner'

const s = () => useGame.getState()
const line = () => s().pieces.map((p) => `${p.type} ${p.x},${p.z} ${'>v<^'[p.rot]}`)
const load = (map: string[]) => useGame.setState({ pieces: readMap(map, 100).filter((p) => p.type !== 'source' && p.type !== 'dock') })
const place = (tool: 'press' | 'painter' | 'belt', x: number, z: number) => {
  actions.chooseTool(tool)
  actions.aim({ x, z })
  return actions.drop()
}

beforeEach(() => {
  useGame.setState({ stars: {} })
  actions.openLevel(0)
})

describe('building', () => {
  it('replaces belts under a machine and turns it along the line', () => {
    load(['......', 'S>>>>X', '......'])
    expect(place('press', 2, 1)).toBe(true)
    expect(line()).toEqual(['belt 1,1 >', 'belt 3,1 >', 'belt 4,1 >', 'press 2,1 >'])
  })

  it('slides a long machine back if it would hang over the edge', () => {
    actions.openLevel(1)
    actions.chooseTool('painter')
    actions.aim({ x: 6, z: 0 })
    expect(s().ghost).toMatchObject({ x: 5, z: 0, ok: true })
  })

  it('refuses a taken tile and keeps the tool in hand', () => {
    place('press', 2, 0)
    expect(place('press', 2, 0)).toBe(false)
    expect(s().pieces).toHaveLength(1)
    expect(s().tool).toBe('press')
  })

  it('rotates a long machine inside the walls', () => {
    actions.openLevel(1)
    place('painter', 0, 0)
    actions.rotate()
    expect(line()).toEqual(['painter 0,0 v'])
  })

  it('counts a whole stroke as one step to undo', () => {
    actions.startBelt({ x: 0, z: 1 })
    for (const x of [1, 2, 3, 4, 5]) actions.extendBelt({ x, z: 1 })
    expect(actions.endBelt()).toBe(true)
    expect(s().pieces).toHaveLength(4)
    actions.undo()
    expect(s().pieces).toHaveLength(0)
    actions.redo()
    expect(s().pieces).toHaveLength(4)
  })

  it('gives every piece its own id, also after undo', () => {
    for (let round = 0; round < 3; round++) {
      actions.startBelt({ x: 1, z: 0 })
      actions.extendBelt({ x: 4, z: 0 })
      actions.endBelt()
      if (round < 2) actions.undo()
    }
    place('press', 2, 2)
    const ids = s().pieces.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('running', () => {
  it('collects stars over several runs', () => {
    actions.openLevel(2)
    const { id } = levelOf(s())
    load(SOLUTIONS[id].obvious.map)
    actions.finish(judge(levelOf(s()), s().pieces))
    expect(s().stars[id]).toEqual({ order: true, budget: false, area: false })
    // Paint first, but with a longer way round: within budget, too much floor.
    load(['.......', '.....>X', '>r=>R^.', 'Sr=>^..', '.......'])
    actions.finish(judge(levelOf(s()), s().pieces))
    expect(s().stars[id]).toMatchObject({ order: true })
    load(SOLUTIONS[id].best.map)
    actions.finish(judge(levelOf(s()), s().pieces))
    load(SOLUTIONS[id].obvious.map)
    actions.finish(judge(levelOf(s()), s().pieces))
    expect(s().stars[id]).toEqual({ order: true, budget: true, area: true })
  })

  it('gives the same result when skipped as when watched, at any frame rate', () => {
    actions.openLevel(1)
    load(SOLUTIONS['wet-paint'].best.map)
    const results = [0.004, 1 / 60, 0.13, 'skip' as const].map((frame) => {
      actions.stop()
      actions.play()
      if (frame === 'skip') runner.skip()
      for (let i = 0; i < 60_000 && s().mode === 'run'; i++) runner.advance(frame === 'skip' ? 0.1 : frame)
      return s().report
    })
    expect(results[0]!.status).toBe('met')
    for (const r of results) expect(r).toEqual(results[0])
  })
})

describe('the guide', () => {
  it('leads through level 1 one action at a time', () => {
    expect(nextHint(s())).toMatchObject({ kind: 'path' })
    load(['......', 'S>>>>X', '......'])
    expect(nextHint(s())).toEqual({ kind: 'tray', tool: 'press' })
    actions.chooseTool('press')
    expect(nextHint(s())).toMatchObject({ kind: 'cells' })
    actions.aim({ x: 2, z: 1 })
    actions.drop()
    expect(nextHint(s())).toEqual({ kind: 'play' })
  })

  it('says nothing from level 3 on', () => {
    actions.openLevel(2)
    expect(nextHint(s())).toBeNull()
  })
})
