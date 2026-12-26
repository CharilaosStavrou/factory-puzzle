import { create } from 'zustand'
import { LEVELS, SHOWROOM, STRESS, STRESS_PIECES } from '../levels/levels'
import { levelOfDesign, type Blueprint } from '../share/blueprint'
import { extendPath, layBelts } from '../sim/draw'
import { ahead, cellsOf, isFixed, opposite, pieceAt, placeProblem, suggestRot, turn } from '../sim/grid'
import type { Report } from '../sim/report'
import { STARS, type Cell, type Dir, type Level, type Piece, type PieceType } from '../sim/types'
import { load, renew, restore, store, write, type Best, type Stars, type Stored } from './save'

/** `aisle` paints marked floor. Only the editor has it. */
export type Tool = PieceType | 'erase' | 'aisle'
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

/** Not levels of the course: the packed test floor, the daily puzzle, the editor, a level from a link, the start screen. */
export const STRESS_FLOOR = -1
export const DAILY = -2
export const MAKER = -3
export const SHARED = -4
export const HOME = -5

/** One step to go back to. In the editor, the blueprint changes along with the pieces. */
export interface Snap {
  pieces: Piece[]
  plan?: Blueprint
}

export interface Maker {
  plan: Blueprint
  /** `edit` changes the building. `solve` plays the level with the building bolted down. */
  stage: 'edit' | 'solve'
  /** The blueprint as a level, kept so that it only changes when the design does. */
  level: Level
  /** The other half of the design: the building while solving, the line while editing. */
  building: Piece[]
  solution: Piece[]
  /** Set once the author's own line met the order within the budget. Any change to the building clears it. */
  proof: { cost: number; area: number; line: Piece[] } | null
  /** The undo steps of the other stage. */
  aside: { past: Snap[]; future: Snap[] }
}

export interface GameState {
  levelIndex: number
  /** Today's puzzle, while it is on the bench. It belongs to the day on which it was opened. */
  daily: { day: number; level: Level } | null
  maker: Maker | null
  /** A level that came with a link. */
  shared: { level: Level; code: string } | null
  /** Why something did not open, in plain words. */
  trouble: { title: string; text: string } | null
  /** The level of the course that Play leads to. */
  course: number
  /** Levels that were rebuilt since the player's last visit and cost them a record or a line. */
  renewed: string[]
  pieces: Piece[]
  past: Snap[]
  future: Snap[]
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
  panel: 'map' | 'settings' | 'credits' | 'perf' | 'share' | 'order' | 'floor' | 'tray' | 'stops' | 'publish' | 'trouble' | null
}

export type { Best, Stars } from './save'

export const NO_STARS: Stars = { order: false, budget: false, area: false }
export const SPEEDS = [1, 3, 8]

const initial: GameState = {
  levelIndex: HOME,
  daily: null,
  maker: null,
  shared: null,
  trouble: null,
  course: 0,
  renewed: [],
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
function kept(level: Level | undefined): Piece[] {
  const pieces = level ? restore(level, layouts[level.id], nextId) : []
  nextId += pieces.length
  return pieces
}

/** The factory behind the start screen: it is always running. */
const atHome = { levelIndex: HOME, pieces: STRESS_PIECES, mode: 'run' as const }

function fromSave(): GameState {
  const { progress: saved, renewed } = renew(load(), LEVELS)
  Object.assign(layouts, saved.layouts)
  const course = Math.max(
    0,
    LEVELS.findIndex((l) => l.id === saved.last),
  )
  const setting = (['high', 'medium', 'low'] as const).find((q) => q === saved.quality)
  return {
    ...initial,
    course,
    renewed,
    ...atHome,
    stars: saved.stars,
    best: saved.best,
    muted: saved.muted,
    speed: SPEEDS.includes(saved.speed ?? 0) ? saved.speed! : initial.speed,
    ...(setting && { qualitySetting: setting, quality: setting }),
  }
}

export const useGame = create<GameState>(fromSave)
const { getState: get, setState: set } = useGame

const revs = Object.fromEntries(LEVELS.flatMap((l) => (l.rev ? [[l.id, l.rev]] : [])))

useGame.subscribe((s, prev) => {
  if (s.levelIndex === STRESS_FLOOR || s.levelIndex === MAKER) return
  if (
    ['pieces', 'stars', 'best', 'levelIndex', 'muted', 'speed', 'qualitySetting'].every(
      (k) => s[k as keyof GameState] === prev[k as keyof GameState],
    )
  )
    return
  if (s.levelIndex !== HOME) {
    const { id } = levelOf(s)
    // Yesterday's puzzle never comes back, so its unfinished line need not be kept.
    if (s.daily) forget('daily-', id, 0)
    if (s.shared) forget('link-', id, 9)
    layouts[id] = store(s.pieces)
  }
  write({
    stars: s.stars,
    best: s.best,
    layouts,
    last: LEVELS[s.course].id,
    revs,
    muted: s.muted,
    speed: s.speed,
    quality: s.qualitySetting,
  })
})

/** Drops the oldest unfinished lines of one kind, apart from the open one. */
function forget(kind: string, open: string, keep: number) {
  const old = Object.keys(layouts).filter((id) => id.startsWith(kind) && id !== open)
  for (const id of old.slice(0, Math.max(0, old.length - keep))) delete layouts[id]
}

/** One level may be left for later: the next one opens as long as no more than one before it is unsolved. */
export const isOpen = (stars: Record<string, Stars>, index: number) =>
  index <= LEVELS.filter((l) => stars[l.id]?.order).length + 1 || !!stars[LEVELS[index]?.id]?.order

export function levelOf(s: Pick<GameState, 'levelIndex' | 'daily' | 'maker' | 'shared'>): Level {
  if (s.levelIndex === DAILY && s.daily) return s.daily.level
  if (s.levelIndex === MAKER && s.maker) return s.maker.level
  if (s.levelIndex === SHARED && s.shared) return s.shared.level
  if (s.levelIndex === HOME) return SHOWROOM
  return LEVELS[s.levelIndex] ?? STRESS
}
/** Whether the building itself is being changed. Then it is made of ordinary pieces that can be moved. */
export const isEditing = (s: GameState) => s.levelIndex === MAKER && s.maker?.stage === 'edit'
/** Sources, docks and everything else that belongs to the building. */
export const buildingOf = (s: GameState): Piece[] => (isEditing(s) ? s.pieces : levelOf(s).fixed)
/** What stands on the floor right now, including belts being drawn, without the fixed pieces. */
export const shownPieces = (s: GameState) => s.draft?.pieces ?? s.pieces

let cueCount = 0
type CueBody = Cue extends infer C ? (C extends Cue ? Omit<C, 'n'> : never) : never
const cue = (c: CueBody) => set({ cue: { ...c, n: ++cueCount } as Cue })

const fixedAnd = (pieces: Piece[]) => [...levelOf(get()).fixed, ...pieces]

/** A number no piece has had before. */
export const mint = () => nextId++

/** Every change goes through here, so undo always works. In the editor the blueprint may change as well. */
export function commit(pieces: Piece[], plan = get().maker?.plan) {
  const s = get()
  const { maker } = s
  if (pieces === s.pieces && plan === maker?.plan) return
  set({
    ...show({ pieces, plan }),
    past: [...s.past, { pieces: s.pieces, ...(maker && { plan: maker.plan }) }],
    future: [],
    draft: null,
    ghost: null,
    marks: [],
  })
}

/** What changes on the bench when a snapshot is put there. */
function show({ pieces, plan }: Snap): Partial<GameState> {
  const { maker, levelIndex } = get()
  if (!maker || levelIndex !== MAKER || maker.stage === 'solve' || !plan) return { pieces }
  return { pieces, maker: { ...maker, plan, proof: null, level: editable(plan) } }
}
/** The blueprint as a level while its building is still made of loose pieces. Both sources and docks are ready. */
const NOTHING: Piece[] = []
export const editable = (plan: Blueprint): Level => ({
  ...levelOfDesign(plan, [], 'maker-edit'),
  fixed: NOTHING,
  sources: plan.sources,
  docks: plan.docks,
})

export const actions = {
  openLevel(levelIndex: number) {
    set({ course: levelIndex })
    open({ levelIndex })
  },

  /** Puts the puzzle of a day on the bench. */
  openDaily(day: number, level: Level) {
    open({ levelIndex: DAILY, daily: { day, level } })
  },

  /** Back to the start screen, with its factory running. */
  goHome() {
    open({ levelIndex: HOME })
    set(atHome)
  },

  /** Puts a level from a link on the bench. */
  openShared(level: Level, code: string) {
    open({ levelIndex: SHARED, shared: { level, code } })
  },

  /** Opens the packed floor and runs it. Returns a function that puts everything back. */
  openStress(): () => void {
    const before = get()
    set({
      ...before,
      levelIndex: STRESS_FLOOR,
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
    if (!cell || !tool || tool === 'erase' || tool === 'aisle' || (tool === 'belt' && !fromTray)) {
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
    const before = pieces.find((p) => p.id === movingId)
    const slot = before ? before.slot : freeSlot(pieces, type)
    const piece: Piece = { id: movingId ?? nextId++, type, x, z, rot, ...(slot !== undefined && { slot }) }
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
    set({ ghost: { type: p.type, x: p.x, z: p.z, rot: p.rot, movingId: id, ok: true }, selected: id })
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
      if (tool && tool !== 'erase' && tool !== 'aisle') set({ lastRot: turn(lastRot), rotLocked: true })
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
    commit(closeGap(pieces.filter((p) => p.id !== id)))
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
    const now: Snap = { pieces, plan: get().maker?.plan }
    set({ ...show(past.at(-1)!), past: past.slice(0, -1), future: [now, ...future], ghost: null, draft: null, selected: null })
    cue({ kind: 'undo' })
  },

  redo() {
    const { past, pieces, future } = get()
    if (!future.length) return
    if (get().mode !== 'build') actions.stop()
    const now: Snap = { pieces, plan: get().maker?.plan }
    set({ ...show(future[0]), past: [...past, now], future: future.slice(1), ghost: null, draft: null, selected: null })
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
    if (s.maker) return finishOwn(report)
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

/** A run in the editor earns no stars. Meeting the order within the budget is the proof that the level works. */
function finishOwn(report: Report) {
  const { maker, live, pieces } = get()
  const solved = report.stars.order && report.stars.budget
  set({
    mode: 'result',
    report,
    live: { ...live, delivered: report.delivered },
    maker: solved ? { ...maker!, proof: { cost: report.cost, area: report.area, line: pieces } } : maker,
  })
}

/** The first free place for a source or a dock. Both exist at most twice. */
function freeSlot(pieces: Piece[], type: PieceType) {
  if (type !== 'source' && type !== 'dock') return undefined
  return pieces.some((p) => p.type === type && p.slot === 0) ? 1 : 0
}
/** With the first source or dock gone, the second one takes its place. */
const closeGap = (pieces: Piece[]) =>
  pieces.map((p) => (p.slot === 1 && !pieces.some((q) => q.type === p.type && q.slot === 0) ? { ...p, slot: 0 } : p))

/** Clears the bench for another level. Records and settings stay. */
export function open(at: Pick<GameState, 'levelIndex'> & Partial<Pick<GameState, 'daily' | 'maker' | 'shared'>>) {
  const { stars, best, muted, quality, qualitySetting, coarse, speed, renewed, course } = get()
  const place = { daily: null, maker: null, shared: null, ...at }
  const own = at.levelIndex === MAKER || at.levelIndex === HOME
  set({
    ...initial,
    ...place,
    pieces: own ? [] : kept(levelOf(place)),
    ...{ stars, best, muted, quality, qualitySetting, coarse, speed, renewed, course },
  })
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
