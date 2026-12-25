import { create } from 'zustand'
import { LEVELS, STRESS, STRESS_PIECES } from '../levels/levels'
import { extendPath, layBelts } from '../sim/draw'
import { ahead, cellsOf, isFixed, opposite, pieceAt, placeProblem, suggestRot, turn } from '../sim/grid'
import type { Report } from '../sim/report'
import { STARS, type Cell, type Dir, type Level, type Piece, type PieceType } from '../sim/types'
import { load, restore, store, write, type Best, type Stars, type Stored } from './save'

export type Tool = PieceType | 'erase'
export type Mode = 'build' | 'run' | 'result'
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
  /** Set when the player tapped the selected piece. From then on, dragging it always moves it. */
  tapped: boolean
  ghost: Ghost | null
  /** The belts being drawn right now, already merged into the line. */
  draft: { path: Cell[]; pieces: Piece[] } | null
  lastRot: Dir
  /** Set once the player turned the ghost by hand, so it stops following the line. */
  rotLocked: boolean
  speed: number
  report: Report | null
  /** Runs on this level that missed the star its idea is about. After two, the game offers help. */
  tries: number
  /** Pieces the last verdict was about. They stay marked until the line is changed. */
  marks: number[]
  /** How many of the three hint steps are open. */
  hints: number
  hintsOpen: boolean
  stars: Record<string, Stars>
  /** The player's lowest price and smallest floor per level, on runs that met the order. */
  best: Record<string, Best>
  cue: Cue | null
  live: { delivered: number[]; seconds: number | null }
  muted: boolean
  qualitySetting: 'auto' | Quality
  quality: Quality
  /** Last resort on very slow devices: low quality at a reduced resolution. */
  coarse: boolean
  panel: 'map' | 'settings' | 'credits' | 'perf' | null
}

export type { Best, Stars } from './save'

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
  tapped: false,
  ghost: null,
  draft: null,
  lastRot: 0,
  rotLocked: false,
  speed: 3,
  report: null,
  tries: 0,
  marks: [],
  hints: 0,
  hintsOpen: false,
  stars: {},
  best: {},
  cue: null,
  live: { delivered: [], seconds: null },
  muted: false,
  qualitySetting: 'auto',
  quality: 'high',
  coarse: false,
  panel: null,
}

let nextId = 1
/** Unfinished layouts of all levels, also of levels this version does not know. */
const layouts: Record<string, Stored[]> = {}

/** The line the player left on a level. */
function kept(levelIndex: number): Piece[] {
  const level = LEVELS[levelIndex]
  const pieces = level ? restore(level, layouts[level.id], nextId) : []
  nextId += pieces.length
  return pieces
}

function fromSave(): GameState {
  const saved = load()
  Object.assign(layouts, saved.layouts)
  const levelIndex = Math.max(
    0,
    LEVELS.findIndex((l) => l.id === saved.last),
  )
  const setting = (['high', 'medium', 'low'] as const).find((q) => q === saved.quality)
  return {
    ...initial,
    levelIndex,
    pieces: kept(levelIndex),
    stars: saved.stars,
    best: saved.best,
    muted: saved.muted,
    speed: SPEEDS.includes(saved.speed ?? 0) ? saved.speed! : initial.speed,
    ...(setting && { qualitySetting: setting, quality: setting }),
  }
}

export const useGame = create<GameState>(fromSave)
const { getState: get, setState: set } = useGame

useGame.subscribe((s, prev) => {
  if (s.levelIndex < 0) return
  if (
    ['pieces', 'stars', 'best', 'levelIndex', 'muted', 'speed', 'qualitySetting'].every(
      (k) => s[k as keyof GameState] === prev[k as keyof GameState],
    )
  )
    return
  const { id } = levelOf(s)
  layouts[id] = store(s.pieces)
  write({ stars: s.stars, best: s.best, layouts, last: id, muted: s.muted, speed: s.speed, quality: s.qualitySetting })
})

/** One level may be left for later: the next one opens as long as no more than one before it is unsolved. */
export const isOpen = (stars: Record<string, Stars>, index: number) =>
  index <= LEVELS.filter((l) => stars[l.id]?.order).length + 1 || !!stars[LEVELS[index]?.id]?.order

/** Index -1 is the packed floor of the performance test. */
export const levelOf = (s: Pick<GameState, 'levelIndex'>): Level => LEVELS[s.levelIndex] ?? STRESS
/** What stands on the floor right now, including belts being drawn, without the fixed pieces. */
export const shownPieces = (s: GameState) => s.draft?.pieces ?? s.pieces

let cueCount = 0
type CueBody = Cue extends infer C ? (C extends Cue ? Omit<C, 'n'> : never) : never
const cue = (c: CueBody) => set({ cue: { ...c, n: ++cueCount } as Cue })

const fixedAnd = (pieces: Piece[]) => [...levelOf(get()).fixed, ...pieces]

/** Every change to the line goes through here, so undo always works. */
function commit(pieces: Piece[]) {
  const s = get()
  if (pieces === s.pieces) return
  set({ pieces, past: [...s.past, s.pieces], future: [], draft: null, ghost: null, marks: [] })
}

export const actions = {
  openLevel(levelIndex: number) {
    const { stars, best, muted, quality, qualitySetting, coarse, speed } = get()
    set({ ...initial, levelIndex, pieces: kept(levelIndex), stars, best, muted, quality, qualitySetting, coarse, speed })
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
    set({ selected: id, tapped: id !== null })
    if (id !== null) cue({ kind: 'pick', ids: [id] })
  },

  /**
   * Shows the piece that would be placed if the pointer were released over `cell`. On the floor, belts
   * are drawn instead, so only a belt pulled out of the tray gets a ghost.
   */
  aim(cell: Cell | null, fromTray = false) {
    const s = get()
    const tool = s.tool
    if (!cell || !tool || tool === 'erase' || (tool === 'belt' && !fromTray)) {
      if (s.ghost && s.ghost.movingId === undefined) set({ ghost: null })
      return
    }
    const rot = s.rotLocked ? s.lastRot : suggestRot(fixedAnd(s.pieces), tool, cell, s.lastRot, levelOf(s).aisles)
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
    set({ tool: null, selected: piece.id, tapped: false, lastRot: rot, rotLocked: false })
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
    const pieces = layBelts(fixedAnd(s.pieces), path, nextId, s.lastRot, levelOf(s).aisles).filter((p) => !isFixed(p))
    set({ draft: { path, pieces: pieces.length === s.pieces.length ? s.pieces : pieces }, selected: null })
    if (pieces.length !== s.pieces.length) cue({ kind: 'draw', length: 1 })
  },

  extendBelt(cell: Cell) {
    const s = get()
    if (!s.draft) return
    const path = extendPath(s.draft.path, cell, levelOf(s).board)
    if (path === s.draft.path || (path.length === s.draft.path.length && path.every((c, i) => c === s.draft!.path[i]))) return
    const pieces = layBelts(fixedAnd(s.pieces), path, nextId, s.lastRot, levelOf(s).aisles).filter((p) => !isFixed(p))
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
        if (placeProblem(levelOf(get()), fixedAnd(pieces), next, p.id)) continue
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
    set({
      mode: 'run',
      tool: null,
      selected: null,
      ghost: null,
      draft: null,
      report: null,
      marks: [],
      hintsOpen: false,
      live: { delivered: levelOf(get()).docks.map(() => 0), seconds: null },
    })
    cue({ kind: 'start' })
  },

  stop() {
    const { mode, report } = get()
    if (mode === 'build') return
    set({ mode: 'build', report: null, marks: report && report.status !== 'met' ? report.focus : [] })
    cue({ kind: 'stop' })
  },

  finish(report: Report) {
    const s = get()
    const { id, ideaAfter } = levelOf(s)
    const had = s.stars[id] ?? NO_STARS
    const stars = Object.fromEntries(STARS.map((k) => [k, had[k] || report.stars[k]])) as Stars
    const old = s.best[id] ?? { cost: Infinity, area: Infinity }
    const best = { cost: Math.min(old.cost, report.cost), area: Math.min(old.area, report.area) }
    set({
      mode: 'result',
      report,
      live: { ...s.live, delivered: report.delivered },
      tries: stars[ideaAfter] ? 0 : s.tries + 1,
      stars: { ...s.stars, [id]: stars },
      best: report.stars.order ? { ...s.best, [id]: best } : s.best,
    })
  },

  /** Opens the hints, or shows one step more. */
  hint(more = false) {
    const { hints, mode } = get()
    if (mode !== 'build') actions.stop()
    set({ hintsOpen: true, hints: Math.min(3, more ? hints + 1 : Math.max(1, hints)) })
    cue({ kind: 'pick' })
  },
}

/** The level's idea, offered by itself once two tries have missed it. */
export const nudgeOf = (s: GameState) => (s.tries >= 2 ? (levelOf(s).nudge ?? null) : null)

/** Moves the ghost, sliding long machines back one tile if that makes them fit. */
function showGhost(g: Omit<Ghost, 'ok'>) {
  const s = get()
  const level = levelOf(s)
  const all = fixedAnd(s.pieces)
  const back = { ...g, ...ahead(g, opposite(g.rot)) }
  let next: Ghost = { ...g, ok: !placeProblem(level, all, g, g.movingId) }
  if (
    !next.ok &&
    cellsOf(g).length > 1 &&
    !pieceAt(
      all.filter((p) => p.type !== 'belt' && p.id !== g.movingId),
      g,
    )
  ) {
    if (!placeProblem(level, all, back, g.movingId)) next = { ...back, ok: true }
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
