import { beforeEach, describe, expect, it } from 'vitest'
import { decodeDaily } from '../daily/code'
import { LEVELS } from '../levels/levels'
import { placedOn } from '../levels/map'
import { SOLUTIONS } from '../levels/solutions'
import { judge } from '../sim/report'
import type { PieceType } from '../sim/types'
import { actions, isOpen, levelOf, nudgeOf, useGame } from './game'
import { newPieceOf, nextHint } from './guide'
import { PATIENCE, runner } from './runner'

const s = () => useGame.getState()
const indexOf = (id: string) => LEVELS.findIndex((l) => l.id === id)
const open = (id: string) => {
  actions.openLevel(indexOf(id))
  useGame.setState({ pieces: [] })
}
const line = () => s().pieces.map((p) => `${p.type} ${p.x},${p.z} ${'>v<^'[p.rot]}`)
const load = (map: string[]) => useGame.setState({ pieces: placedOn(levelOf(s()), map, 100) })
const place = (tool: PieceType, x: number, z: number) => {
  actions.chooseTool(tool)
  actions.aim({ x, z }, true)
  return actions.drop()
}
const finishWith = (map: string[]) => {
  load(map)
  actions.finish(judge(levelOf(s()), s().pieces))
}
/** Plays on in real time until the result appears. Returns the seconds it took. */
const watch = (frame = 1 / 60, most = 200) => {
  let t = 0
  for (; s().mode === 'run' && t < most; t += frame) runner.advance(frame)
  return t
}

beforeEach(() => {
  useGame.setState({ stars: {}, best: {}, speed: 3 })
  open('warm-up')
})

describe('building', () => {
  it('replaces belts under a machine and turns it along the line', () => {
    load(['. . . . . .', 'S > > > > X', '. . . . . .'])
    expect(place('press', 2, 1)).toBe(true)
    expect(line()).toEqual(['belt 1,1 >', 'belt 3,1 >', 'belt 4,1 >', 'press 2,1 >'])
  })

  it('places a belt that is dragged out of the tray', () => {
    expect(place('belt', 1, 1)).toBe(true)
    expect(line()).toEqual(['belt 1,1 >'])
  })

  it('slides a long machine back if it would hang over the edge', () => {
    open('wet-paint')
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
    open('wet-paint')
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

  it('gives every piece its own id, also after undo and after coming back to a level', () => {
    for (let round = 0; round < 3; round++) {
      actions.startBelt({ x: 1, z: 0 })
      actions.extendBelt({ x: 4, z: 0 })
      actions.endBelt()
      if (round < 2) actions.undo()
    }
    actions.openLevel(1)
    actions.openLevel(0)
    expect(s().pieces).toHaveLength(4)
    place('press', 2, 2)
    const ids = s().pieces.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('running', () => {
  it('collects stars and personal records over several runs', () => {
    open('tight-budget')
    const { naive, layouts } = SOLUTIONS['tight-budget']
    finishWith(naive.map)
    expect(s().stars['tight-budget']).toEqual({ order: true, budget: false, area: false })
    expect(s().best['tight-budget']).toEqual({ cost: 750, area: 11 })
    finishWith(layouts[0].map)
    finishWith(naive.map)
    expect(s().stars['tight-budget']).toEqual({ order: true, budget: true, area: true })
    expect(s().best['tight-budget']).toEqual({ cost: 600, area: 10 })
  })

  it('does not count a failed line as a record', () => {
    open('take-turns')
    finishWith(SOLUTIONS['take-turns'].naive.map)
    expect(s().best['take-turns']).toBeUndefined()
  })

  it('gives the same result when skipped as when watched, at any frame rate', () => {
    for (const map of [SOLUTIONS['wet-paint'].naive.map, SOLUTIONS['wet-paint'].layouts[0].map]) {
      open('wet-paint')
      load(map)
      const results = [0.004, 1 / 60, 0.13, 0].map((frame) => {
        actions.stop()
        actions.play()
        if (!frame) runner.skip()
        watch(frame || 0.1)
        return s().report
      })
      for (const r of results) expect(r).toEqual(results[0])
    }
  })

  it('never lets the player wait for a run that is already lost', () => {
    for (const l of LEVELS) {
      const { naive } = SOLUTIONS[l.id]
      if (naive.stars.includes('order')) continue
      for (const speed of [1, 3, 8]) {
        open(l.id)
        useGame.setState({ speed })
        load(naive.map)
        actions.play()
        expect(watch(), `${l.name} at ${speed}x`).toBeLessThanOrEqual(PATIENCE + 0.1)
        expect(s().report!.stars.order).toBe(false)
      }
    }
  })

  it('also stops early when parts only run in circles', () => {
    useGame.setState({ pieces: placedOn(levelOf(s()), ['. > v . . .', 'S ^ < . . X', '. . . . . .'], 100) })
    actions.play()
    expect(watch()).toBeLessThanOrEqual(PATIENCE + 0.1)
    expect(s().report!.status).toBe('stuck')
  })

  it('keeps the performance floor busy for the whole test', () => {
    const back = actions.openStress()
    watch(1 / 30, 12)
    expect(s().mode).toBe('run')
    expect(runner.sim!.stations.reduce((n, x) => n + (x.part ? 1 : 0) + x.queue.length, 0)).toBeGreaterThan(30)
    back()
    expect([s().levelIndex, s().mode]).toEqual([0, 'build'])
  })

  it('keeps the trouble spot marked until the line is changed', () => {
    load(SOLUTIONS['warm-up'].naive.map.map((r) => r.replace('P>', '>')))
    actions.play()
    watch()
    actions.stop()
    expect(s().marks.length).toBeGreaterThan(0)
    place('press', 2, 1)
    expect(s().marks).toEqual([])
  })
})

describe('help', () => {
  it('guides only the first belt and the first machine of level 1', () => {
    expect(nextHint(s())).toEqual({ kind: 'path', cells: [expect.objectContaining({ x: 0, z: 1 }), { x: 1, z: 1 }] })
    load(['. . . . . .', 'S > . . . X', '. . . . . .'])
    expect(nextHint(s())).toEqual({ kind: 'tray', tool: 'press' })
    actions.chooseTool('press')
    expect(nextHint(s())).toEqual({ kind: 'cells', cells: [{ x: 2, z: 1 }] })
    actions.aim({ x: 2, z: 1 })
    actions.drop()
    expect(nextHint(s())).toBeNull()
  })

  it('lights up the free sides of the source after a failed run in level 2, until one is used', () => {
    open('wet-paint')
    load(SOLUTIONS['wet-paint'].naive.map)
    expect(nextHint(s())).toBeNull()
    finishWith(SOLUTIONS['wet-paint'].naive.map)
    actions.stop()
    expect(nextHint(s())).toEqual({
      kind: 'sides',
      cells: [
        { x: 0, z: 3 },
        { x: 0, z: 1 },
      ],
    })
    place('belt', 0, 1)
    expect(nextHint(s())).toBeNull()
  })

  it('lets a new piece glow in the tray, and is silent where nothing is new', () => {
    expect(LEVELS.map((_, i) => newPieceOf(i)).filter(Boolean)).toEqual([
      'press',
      'painter',
      'arm',
      'buffer',
      'assembler',
      'scanner',
      'sorter',
    ])
    open('cracked')
    expect(nextHint(s())).toEqual({ kind: 'tray', tool: 'scanner' })
    open('tight-budget')
    expect(nextHint(s())).toBeNull()
  })

  it('offers the thought behind Tight budget after two tries that miss it', () => {
    open('tight-budget')
    const { naive, layouts } = SOLUTIONS['tight-budget']
    finishWith(naive.map)
    expect(nudgeOf(s())).toBeNull()
    finishWith(naive.map)
    expect(nudgeOf(s())).toBe('The order of the machines can change.')
    finishWith(layouts[0].map)
    expect(nudgeOf(s())).toBeNull()
  })

  it('opens the hints one step at a time', () => {
    actions.hint()
    expect([s().hints, s().hintsOpen]).toEqual([1, true])
    actions.hint(true)
    actions.hint(true)
    actions.hint(true)
    expect(s().hints).toBe(3)
    actions.openLevel(1)
    expect([s().hints, s().hintsOpen]).toEqual([0, false])
  })
})

describe('the map', () => {
  const won = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { order: true, budget: false, area: false }]))
  it('lets one level wait, but not two', () => {
    expect([0, 1, 2].map((i) => isOpen({}, i))).toEqual([true, true, false])
    expect([1, 2, 3].map((i) => isOpen(won('warm-up'), i))).toEqual([true, true, false])
    expect(isOpen(won('two-for-one'), 14)).toBe(true)
  })
})

describe('the daily puzzle', () => {
  const daily = (id: string) => ({ ...decodeDaily('twin;.......|S.....X|.......;bp;s20;b42;;390,9,370,9', id, id), id })
  const all = ['. . . . . . .', 'S P> > > > > X', '> > P> ^ . . .']

  it('sits next to the course and leaves it as it was', () => {
    open('wet-paint')
    place('painter', 2, 2)
    actions.openDaily(20_000, daily('daily-2024-10-04'))
    expect([levelOf(s()).id, s().pieces]).toEqual(['daily-2024-10-04', []])
    finishWith(all)
    expect(s().stars['daily-2024-10-04']).toEqual({ order: true, budget: true, area: true })
    // Its stars open no levels.
    expect(isOpen(s().stars, 2)).toBe(false)
    actions.openLevel(indexOf('wet-paint'))
    expect(s().daily).toBeNull()
    expect(line()).toEqual(['painter 2,2 >'])
  })

  it('starts the next day with an empty floor and keeps every result', () => {
    actions.openDaily(20_000, daily('daily-2024-10-04'))
    finishWith(all)
    actions.openDaily(20_001, daily('daily-2024-10-05'))
    expect(s().pieces).toEqual([])
    expect(s().mode).toBe('build')
    expect(Object.keys(s().stars)).toEqual(['daily-2024-10-04'])
  })

  it('never glows or points like the first level does', () => {
    actions.openDaily(20_000, daily('daily-2024-10-04'))
    expect(nextHint(s())).toBeNull()
  })
})
