import { describe, expect, it } from 'vitest'
import { readMap } from '../levels/map'
import { extendPath, layBelts, leadsOut } from './draw'
import { areaOf, costOf, placeProblem, suggestRot } from './grid'
import type { Cell, Piece } from './types'

const board = { cols: 6, rows: 3 }
const c = (x: number, z: number): Cell => ({ x, z })
const row = (z: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => c(from + i, z))
const read = (rows: string[]) => readMap(rows).pieces.map((p) => (p.type === 'source' || p.type === 'dock' ? { ...p, id: -p.id } : p))
const show = (pieces: Piece[]) => {
  const grid = Array.from({ length: board.rows }, () => Array(board.cols).fill('.'))
  const letter: Partial<Record<Piece['type'], string>> = { source: 'S', dock: 'X', belt: '', press: 'P', arm: 'A' }
  for (const p of pieces) grid[p.z][p.x] = letter[p.type] + (['source', 'dock'].includes(p.type) ? '' : '>v<^'[p.rot])
  return grid.map((r) => r.join(' '))
}

describe('drawing belts', () => {
  it('fills the tiles a fast pointer skipped, and shortens when dragged back', () => {
    const path = extendPath([c(0, 1)], c(4, 1), board)
    expect(path).toEqual(row(1, 0, 4))
    expect(extendPath(path, c(2, 1), board)).toEqual(row(1, 0, 2))
    expect(extendPath(path, c(9, 1), board)).toBe(path)
  })

  it('connects source, machines and dock in one stroke', () => {
    const start = read(['. . . . . .', 'S . P> . . X', '. . . . . .'])
    expect(show(layBelts(start, row(1, 0, 5), 90, 0))).toEqual(['. . . . . .', 'S > P> > > X', '. . . . . .'])
  })

  it('goes round corners and joins an existing belt without turning it', () => {
    const start = read(['. . . . . .', 'S > > > > X', '. . . . . .'])
    const path = [c(0, 1), c(0, 0), c(1, 0), c(2, 0), c(2, 1)]
    expect(show(layBelts(start, path, 90, 0))).toEqual(['> > v . . .', 'S > > > > X', '. . . . . .'])
  })

  it('turns the last belt to a dock beside it', () => {
    const start = read(['. . . . . .', 'S . . . . X', '. . . . . .'])
    expect(show(layBelts(start, row(0, 3, 5), 90, 0))).toEqual(['. . . > > v', 'S . . . . X', '. . . . . .'])
  })

  it('leaves the aisle free when a stroke crosses it', () => {
    const start = read(['. . . . . .', 'S . . . . X', '. . . . . .'])
    expect(show(layBelts(start, row(1, 0, 5), 90, 0, [c(3, 1)]))).toEqual(['. . . . . .', 'S > > . > X', '. . . . . .'])
  })
})

describe('dragging out of a machine', () => {
  const line = read(['. . . . . .', 'S P> . . . X', '. K> P> . . .'])
  const at = (x: number, z: number) => line.find((p) => p.x === x && p.z === z)!
  it('carries on the line at an outlet, and moves the machine anywhere else', () => {
    expect([0, 1, 2, 3].map((d) => leadsOut(at(1, 1), d as 0, line))).toEqual([true, false, false, false])
    // A scanner also has outlets at its sides, unless something already stands there.
    expect([0, 1, 2, 3].map((d) => leadsOut(at(1, 2), d as 0, line))).toEqual([false, true, false, false])
    expect(leadsOut(at(0, 1), 3, line)).toBe(true)
  })
})

describe('placing machines', () => {
  const line = read(['. . . . . .', 'S > > > > X', '. . . . . .'])
  const level = { board, aisles: [c(3, 0)] }

  it('may replace belts but not machines, and must stay on the floor and off the aisle', () => {
    expect(placeProblem(level, line, { type: 'press', x: 2, z: 1, rot: 0 })).toBeNull()
    expect(placeProblem(level, line, { type: 'painter', x: 4, z: 1, rot: 0 })).toBe('taken')
    expect(placeProblem(level, line, { type: 'painter', x: 5, z: 0, rot: 0 })).toBe('outside')
    expect(placeProblem(level, line, { type: 'press', x: 3, z: 0, rot: 0 })).toBe('aisle')
  })

  it('faces the way the line runs', () => {
    expect(suggestRot(line, 'press', c(2, 1), 1)).toBe(0)
    expect(suggestRot(line, 'press', c(0, 0), 0)).toBe(3)
  })

  it('turns an arm from something to pick up toward somewhere to put it', () => {
    const gap = read(['. . . . . .', 'S > . . > X', '. . . . . .'])
    expect(suggestRot(gap, 'arm', c(2, 1), 1, [c(3, 1)])).toBe(0)
    expect(suggestRot(line, 'arm', c(2, 2), 0)).toBe(1)
  })

  it('counts price and floor without the building', () => {
    const pieces = read(['. . . . . .', 'S > C> = > X', '. . . . . .'])
    expect([costOf(pieces), areaOf(pieces)]).toEqual([220, 4])
  })
})
