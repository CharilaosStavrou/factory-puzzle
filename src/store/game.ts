import { create } from 'zustand'
import { LEVELS, STRESS, STRESS_PIECES } from '../levels/levels'
import { extendPath, layBelts } from '../sim/draw'
import { ahead, cellsOf, isFixed, opposite, pieceAt, placeProblem, suggestRot, turn } from '../sim/grid'
import type { Report } from '../sim/report'
import { STARS, type Cell, type Dir, type Level, type Piece, type PieceType, type Star } from '../sim/types'

export type Tool = Exclude<PieceType, 'source' | 'dock'> | 'erase'
export type Mode = 'build' | 'run' | 'result'
export type Stars = Record<Star, boolean>
export type Quality = 'high' | 'medium' | 'low'

/** A piece that follows the pointer and is not on the floor yet. */
export interface Ghost {
  type: PieceType
  x: number
  z: number
  rot: Dir
  ok: boolean
  /** Set while an existing machine is being moved. */
  movingId?: number
}

/** Things the scene and the speakers react to. `n` makes every message distinct. */
export type Cue =
  | { kind: 'pick' | 'place' | 'rotate' | 'remove' | 'deny' | 'undo' | 'start' | 'stop'; ids?: number[]; n: number }
  | { kind: 'draw'; length: number; n: number }

export interface GameState {
  levelIndex: number
  pieces: Piece[]
  past: Piece[][]
  future: Piece[][]
  mode: Mode
  tool: Tool | null
  selected: number | null
  ghost: Ghost | null
  /** The belts being drawn right now, already merged into the line. */
  draft: { path: Cell[]; pieces: Piece[] } | null
  lastRot: Dir
  /** Set once the player turned the ghost by hand, so it stops following the line. */
  rotLocked: boolean
  speed: number
  report: Report | null
  /** Runs finished on this level, so the guide knows what the player has seen. */
  runs: number
  stars: Record<string, Stars>
  cue: Cue | null
  live: { delivered: number; seconds: number | null }
  muted: boolean
  qualitySetting: 'auto' | Quality
  quality: Quality
  /** Last resort on very slow devices: low quality at a reduced resolution. */
  coarse: boolean
  panel: 'settings' | 'credits' | 'perf' | null
}

export const NO_STARS: Stars = { order: false, budget: false, area: false }
export const SPEEDS = [1, 3, 8]

const initial: GameState = {
  levelIndex: 0,
  pieces: [],
  past: [],
  future: [],
  mode: 'build',
  tool: null,
  selected: null,
  ghost: null,
  draft: null,
  lastRot: 0,
  rotLocked: false,
  speed: 3,
  report: null,
  runs: 0,
  stars: {},
  cue: null,
  live: { delivered: 0, seconds: null },
  muted: false,
  qualitySetting: 'auto',
  quality: 'high',
  coarse: false,
  panel: null,
}

export const useGame = create<GameState>(() => initial)
const { getState: get, setState: set } = useGame

/** Index -1 is the packed floor of the performance test. */
export const levelOf = (s: Pick<GameState, 'levelIndex'>): Level => LEVELS[s.levelIndex] ?? STRESS
/** What stands on the floor right now, including belts being drawn, without the fixed pieces. */
export const shownPieces = (s: GameState) => s.draft?.pieces ?? s.pieces

let cueCount = 0
type CueBody = Cue extends infer C ? (C extends Cue ? Omit<C, 'n'> : never) : never
const cue = (c: CueBody) => set({ cue: { ...c, n: ++cueCount } as Cue })

let nextId = 1
const fixedAnd = (pieces: Piece[]) => [...levelOf(get()).fixed, ...pieces]

/** Every change to the line goes through here, so undo always works. */
function commit(pieces: Piece[]) {
  const s = get()
  if (pieces === s.pieces) return
  set({ pieces, past: [...s.past, s.pieces], future: [], draft: null, ghost: null })
}

export const actions = {
  openLevel(levelIndex: number) {
    const { stars, muted, quality, qualitySetting, coarse, speed } = get()
    set({ ...initial, levelIndex, stars, muted, quality, qualitySetting, coarse, speed })
  },

  /** Opens the packed floor and runs it. Returns a function that puts everything back. */
  openStress(): () => void {
    const before = get()
    set({
      ...before,
      levelIndex: -1,
      pieces: STRESS_PIECES,
      mode: 'build',
      tool: null,
      selected: null,
      ghost: null,
      draft: null,
      report: null,
    })
    actions.play()
    return () => {
      const { quality, qualitySetting, panel, muted } = get()
      set({ ...before, mode: 'build', report: null, ghost: null, draft: null, quality, qualitySetting, panel, muted })
    }
  },

  chooseTool(tool: Tool | null) {
    if (get().mode !== 'build') actions.stop()
    const same = get().tool === tool
    set({ tool: same ? null : tool, selected: null, ghost: null, draft: null, rotLocked: false })
    if (tool && !same) cue({ kind: 'pick' })
  },

  select(id: number | null) {
    if (get().selected === id) return
    set({ selected: id })
    if (id !== null) cue({ kind: 'pick', ids: [id] })
  },

  /** Shows the piece that would be placed if the pointer were released over `cell`. */
  aim(cell: Cell | null) {
    const s = get()
    const tool = s.tool
    if (!cell || !tool || tool === 'erase' || tool === 'belt') {
      if (s.ghost && s.ghost.movingId === undefined) set({ ghost: null })
      return
    }
    const rot = s.rotLocked ? s.lastRot : suggestRot(fixedAnd(s.pieces), tool, cell, s.lastRot)
    showGhost({ type: tool, ...cell, rot })
  },

  /** Puts the ghost on the floor. Returns whether that worked. */
  drop(): boolean {
    const { ghost, pieces } = get()
    if (!ghost) return false
    if (!ghost.ok) {
      set({ ghost: null, tool: ghost.movingId === undefined ? get().tool : null })
      cue({ kind: 'deny' })
      return false
    }
    const { type, x, z, rot, movingId } = ghost
    const piece: Piece = { id: movingId ?? nextId++, type, x, z, rot }
    const before = pieces.find((p) => p.id === movingId)
    if (before && before.x === x && before.z === z && before.rot === rot) {
      set({ ghost: null })
      return true
    }
    commit([...withoutUnder(pieces, piece), piece])
    set({ tool: null, selected: piece.id, lastRot: rot, rotLocked: false })
    cue({ kind: 'place', ids: [piece.id] })
    return true
  },

  liftPiece(id: number) {
    const p = get().pieces.find((q) => q.id === id)
    if (!p) return
    set({ ghost: { ...p, movingId: id, ok: true }, selected: id })
    cue({ kind: 'pick', ids: [id] })
  },

  moveGhost(cell: Cell) {
    const { ghost } = get()
    if (ghost?.movingId !== undefined) showGhost({ ...ghost, ...cell })
  },

  cancelGhost() {
    set({ ghost: null })
  },

  startBelt(cell: Cell) {
    const s = get()
    const path = [cell]
    const pieces = layBelts(fixedAnd(s.pieces), path, nextId, s.lastRot).filter((p) => !isFixed(p))
    set({ draft: { path, pieces: pieces.length === s.pieces.length ? s.pieces : pieces }, selected: null })
    if (pieces.length !== s.pieces.length) cue({ kind: 'draw', length: 1 })
  },

  extendBelt(cell: Cell) {
    const s = get()
    if (!s.draft) return
    const path = extendPath(s.draft.path, cell, levelOf(s).board)
    if (path === s.draft.path || (path.length === s.draft.path.length && path.every((c, i) => c === s.draft!.path[i]))) return
    const pieces = layBelts(fixedAnd(s.pieces), path, nextId, s.lastRot).filter((p) => !isFixed(p))
    set({ draft: { path, pieces } })
    cue({ kind: 'draw', length: path.length })
  },

  /** Returns false when the stroke changed nothing, so the caller can treat it as a tap. */
  endBelt(): boolean {
    const { draft, pieces } = get()
    if (!draft) return false
    const changed = draft.pieces.length !== pieces.length || draft.pieces.some((p, i) => p.rot !== pieces[i].rot)
    if (changed) {
      const last = draft.path.at(-1)!
      const end = draft.pieces.find((p) => p.x === last.x && p.z === last.z)
      nextId = Math.max(nextId, ...draft.pieces.map((p) => p.id + 1))
      commit(draft.pieces)
      if (end) set({ lastRot: end.rot })
    }
    set({ draft: null })
    return changed
  },

  cancelBelt() {
    set({ draft: null })
  },

  rotate() {
    const { ghost, selected, pieces, tool, lastRot } = get()
    if (ghost) {
      const rot = turn(ghost.rot)
      set({ lastRot: rot, rotLocked: true })
      showGhost({ ...ghost, rot })
      cue({ kind: 'rotate' })
      return
    }
    const p = pieces.find((q) => q.id === selected)
    if (!p) {
      if (tool && tool !== 'erase') set({ lastRot: turn(lastRot), rotLocked: true })
      return
    }
    // A long machine keeps a tile it already stands on. Skip the sides where it does not fit.
    for (const by of [1, 2, 3]) {
      const rot = turn(p.rot, by)
      for (const anchor of cellsOf(p)) {
        const next = { ...p, ...anchor, rot }
        if (placeProblem(levelOf(get()).board, fixedAnd(pieces), next, p.id)) continue
        commit([...withoutUnder(pieces, next), next])
        set({ lastRot: rot, selected: p.id })
        cue({ kind: 'rotate', ids: [p.id] })
        return
      }
    }
    cue({ kind: 'deny', ids: [p.id] })
  },

  remove(id: number) {
    const { pieces } = get()
    if (!pieces.some((p) => p.id === id)) return
    commit(pieces.filter((p) => p.id !== id))
    set({ selected: null })
    cue({ kind: 'remove', ids: [id] })
  },

  /** Deletes the selected piece. With nothing selected it picks up the eraser. */
  removeOrErase() {
    const { selected } = get()
    if (selected !== null) actions.remove(selected)
    else actions.chooseTool('erase')
  },

  undo() {
    const { past, pieces, future } = get()
    if (!past.length) return
    if (get().mode !== 'build') actions.stop()
    set({ pieces: past.at(-1)!, past: past.slice(0, -1), future: [pieces, ...future], ghost: null, draft: null, selected: null })
    cue({ kind: 'undo' })
  },

  redo() {
    const { past, pieces, future } = get()
    if (!future.length) return
    if (get().mode !== 'build') actions.stop()
    set({ pieces: future[0], past: [...past, pieces], future: future.slice(1), ghost: null, draft: null, selected: null })
    cue({ kind: 'undo' })
  },

  play() {
    set({ mode: 'run', tool: null, selected: null, ghost: null, draft: null, report: null, live: { delivered: 0, seconds: null } })
    cue({ kind: 'start' })
  },

  stop() {
    if (get().mode === 'build') return
    set({ mode: 'build', report: null })
    cue({ kind: 'stop' })
  },

  finish(report: Report) {
    const s = get()
    const id = levelOf(s).id
    const had = s.stars[id] ?? NO_STARS
    const stars = Object.fromEntries(STARS.map((k) => [k, had[k] || report.stars[k]])) as Stars
    set({ mode: 'result', report, runs: s.runs + 1, stars: { ...s.stars, [id]: stars } })
  },
}

/** Moves the ghost, sliding long machines back one tile if that makes them fit. */
function showGhost(g: Omit<Ghost, 'ok'>) {
  const s = get()
  const { board } = levelOf(s)
  const all = fixedAnd(s.pieces)
  const back = { ...g, ...ahead(g, opposite(g.rot)) }
  let next: Ghost = { ...g, ok: !placeProblem(board, all, g, g.movingId) }
  if (
    !next.ok &&
    cellsOf(g).length > 1 &&
    !pieceAt(
      all.filter((p) => p.type !== 'belt' && p.id !== g.movingId),
      g,
    )
  ) {
    if (!placeProblem(board, all, back, g.movingId)) next = { ...back, ok: true }
  }
  const old = s.ghost
  if (old && old.x === next.x && old.z === next.z && old.rot === next.rot && old.type === next.type && old.ok === next.ok) return
  set({ ghost: next })
}

/** The line without the belts that `piece` would cover, and without its own old position. */
function withoutUnder(pieces: Piece[], piece: Piece) {
  const cells = cellsOf(piece)
  return pieces.filter((p) => p.id !== piece.id && !cells.some((c) => p.type === 'belt' && p.x === c.x && p.z === c.z))
}
