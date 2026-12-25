import { describe, expect, it } from 'vitest'
import { readMap } from '../levels/map'
import { extendPath, layBelts } from './draw'
import { areaOf, costOf, placeProblem, suggestRot } from './grid'
import type { Cell, Piece } from './types'

const board = { cols: 6, rows: 3 }
const c = (x: number, z: number): Cell => ({ x, z })
const row = (z: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => c(from + i, z))
const show = (pieces: Piece[]) => {
  const grid = Array.from({ length: board.rows }, () => Array(board.cols).fill('.'))
  for (const p of pieces)
    grid[p.z][p.x] = { source: 'S', dock: 'X', belt: '>v<^'[p.rot], press: 'RDLU'[p.rot], painter: 'rdlu'[p.rot] }[p.type]
  return grid.map((r) => r.join(''))
}

describe('drawing belts', () => {
  it('fills the tiles a fast pointer skipped, and shortens when dragged back', () => {
    const path = extendPath([c(0, 1)], c(4, 1), board)
    expect(path).toEqual(row(1, 0, 4))
    expect(extendPath(path, c(2, 1), board)).toEqual(row(1, 0, 2))
    expect(extendPath(path, c(9, 1), board)).toBe(path)
  })

  it('connects source, machines and dock in one stroke', () => {
    const start = readMap(['......', 'S.R..X', '......'])
    expect(show(layBelts(start, row(1, 0, 5), 90, 0))).toEqual(['......', 'S>R>>X', '......'])
  })

  it('goes round corners and joins an existing belt without turning it', () => {
    const start = readMap(['......', 'S>>>>X', '......'])
    const path = [c(0, 1), c(0, 0), c(1, 0), c(2, 0), c(2, 1)]
    expect(show(layBelts(start, path, 90, 0))).toEqual(['>>v...', 'S>>>>X', '......'])
  })

  it('turns the last belt to a dock beside it', () => {
    const start = readMap(['......', 'S....X', '......'])
    expect(show(layBelts(start, row(0, 3, 5), 90, 0))).toEqual(['...>>v', 'S....X', '......'])
  })
})

describe('placing machines', () => {
  const line = readMap(['......', 'S>>>>X', '......'])

  it('may replace belts but not machines, and must stay on the floor', () => {
    expect(placeProblem(board, line, { type: 'press', x: 2, z: 1, rot: 0 })).toBeNull()
    expect(placeProblem(board, line, { type: 'painter', x: 4, z: 1, rot: 0 })).toBe('taken')
    expect(placeProblem(board, line, { type: 'painter', x: 5, z: 0, rot: 0 })).toBe('outside')
  })

  it('faces the way the line runs', () => {
    expect(suggestRot(line, 'press', c(2, 1), 1)).toBe(0)
    expect(suggestRot(line, 'press', c(0, 0), 0)).toBe(3)
  })

  it('counts price and floor without the source and dock', () => {
    const pieces = readMap(['......', 'S>r=>X', '......'])
    expect([costOf(pieces), areaOf(pieces)]).toEqual([220, 4])
  })
})
