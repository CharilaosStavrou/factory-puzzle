import * as THREE from 'three'
import { wakeSound } from '../audio/sound'
import { cellsOf, inside, isFixed, pieceAt, same } from '../sim/grid'
import { leadsOut } from '../sim/draw'
import type { Cell, Dir, Piece, PieceType } from '../sim/types'
import { actions, isEditing, levelOf, useGame } from '../store/game'
import { maker } from '../store/maker'
import { camera } from './Rig'
import { cellAt, groundAt, hitBlock, view } from './space'

type Gesture =
  | { kind: 'idle' }
  /** Finger is down on a piece, and it is not clear yet whether this is a tap or a drag. */
  | { kind: 'touching'; piece: Piece; x: number; y: number }
  | { kind: 'belt'; piece?: Piece }
  | { kind: 'aim' }
  | { kind: 'move'; dx: number; dz: number }
  | { kind: 'erase' }
  /** Painting aisle in the editor, or wiping it off. */
  | { kind: 'aisle'; on: boolean }
  | { kind: 'pan'; x: number; y: number; moved: boolean }
  | { kind: 'pinch'; dist: number; x: number; y: number }

const HEIGHT: Record<PieceType, number> = {
  source: 0.9,
  dock: 0.5,
  bin: 0.5,
  belt: 0.36,
  press: 1.3,
  painter: 1.05,
  arm: 0.9,
  buffer: 1.25,
  assembler: 1.2,
  scanner: 1.05,
  sorter: 0.5,
}

/** The piece under a screen point, tallest things first, so tapping a machine's top works. */
function pieceUnder(x: number, y: number): Piece | null {
  const s = useGame.getState()
  let best: { p: Piece; d: number } | null = null
  for (const p of [...levelOf(s).fixed, ...s.pieces]) {
    const d = hitBlock(x, y, cellsOf(p), HEIGHT[p.type])
    if (d !== null && (!best || d < best.d)) best = { p, d }
  }
  return best?.p ?? null
}

const onBoard = (c: Cell | null): c is Cell => !!c && inside(view.board, c)

/** All mouse, pen and touch input on the 3D board. */
export function listenToBoard(canvas: HTMLCanvasElement) {
  const down = new Map<number, { x: number; y: number }>()
  let g: Gesture = { kind: 'idle' }
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()

  const pan = (x0: number, y0: number, x1: number, y1: number) => {
    if (groundAt(x0, y0, from) && groundAt(x1, y1, to)) camera.pan(from.x - to.x, from.z - to.z)
  }
  /** Direction on the floor of a drag that has just begun. */
  const headingOf = (x0: number, y0: number, x1: number, y1: number): Dir => {
    if (!groundAt(x0, y0, from) || !groundAt(x1, y1, to)) return 0
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 0 : 2) : dz > 0 ? 1 : 3
  }
  const cancel = () => {
    actions.cancelBelt()
    actions.cancelGhost()
    g = { kind: 'idle' }
  }

  const onDown = (e: PointerEvent) => {
    if (levelOf(useGame.getState()).endless) return
    wakeSound()
    canvas.setPointerCapture(e.pointerId)
    down.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (down.size === 2) {
      cancel()
      const [a, b] = [...down.values()]
      g = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      return
    }
    if (down.size > 2) return
    const { mode, tool } = useGame.getState()
    const start: Gesture = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false }
    if (mode === 'run' || e.button !== 0) {
      g = start
      return
    }
    if (mode === 'result') actions.stop()

    const cell = cellAt(e.clientX, e.clientY)
    if (tool === 'erase') {
      const p = pieceUnder(e.clientX, e.clientY)
      if (p && !isFixed(p)) actions.remove(p.id)
      g = p || onBoard(cell) ? { kind: 'erase' } : start
    } else if (tool === 'aisle') {
      if (!onBoard(cell)) g = start
      else {
        const on = !levelOf(useGame.getState()).aisles.some((a) => same(a, cell))
        maker.aisle(cell, on, true)
        g = { kind: 'aisle', on }
      }
    } else if (tool === 'belt' && onBoard(cell)) {
      const { pieces } = useGame.getState()
      actions.cancelGhost()
      actions.startBelt(cell)
      g = { kind: 'belt', piece: pieceAt([...levelOf(useGame.getState()).fixed, ...pieces], cell) }
    } else if (tool && onBoard(cell)) {
      actions.aim(cell)
      g = { kind: 'aim' }
    } else {
      const piece = pieceUnder(e.clientX, e.clientY)
      g = piece ? { kind: 'touching', piece, x: e.clientX, y: e.clientY } : start
    }
  }

  const onMove = (e: PointerEvent) => {
    const old = down.get(e.pointerId)
    if (!old) {
      // Mouse hover: show where the chosen piece would go.
      const { tool, mode } = useGame.getState()
      if (e.pointerType !== 'mouse') return
      if (tool && mode === 'build') {
        const cell = cellAt(e.clientX, e.clientY)
        actions.aim(onBoard(cell) ? cell : null)
        canvas.style.cursor = tool === 'erase' ? 'crosshair' : 'none'
        if (!onBoard(cell)) canvas.style.cursor = 'default'
      } else canvas.style.cursor = mode === 'build' && pieceUnder(e.clientX, e.clientY) ? 'grab' : 'default'
      return
    }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (g.kind === 'pinch') {
      const [a, b] = [...down.values()]
      if (!b) return
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const x = (a.x + b.x) / 2
      const y = (a.y + b.y) / 2
      camera.zoomBy(dist / Math.max(1, g.dist))
      pan(g.x, g.y, x, y)
      g = { kind: 'pinch', dist, x, y }
      return
    }
    if (g.kind === 'pan') {
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return
      pan(g.moved ? old.x : g.x, g.moved ? old.y : g.y, e.clientX, e.clientY)
      g.moved = true
      return
    }

    const cell = cellAt(e.clientX, e.clientY)
    if (g.kind === 'touching') {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < (e.pointerType === 'mouse' ? 5 : 9)) return
      const { piece } = g
      const grabbed = cellAt(g.x, g.y) ?? piece
      const { pieces, selected, tapped } = useGame.getState()
      const all = [...levelOf(useGame.getState()).fixed, ...pieces]
      const heading = headingOf(g.x, g.y, e.clientX, e.clientY)
      if (!isEditing(useGame.getState()) && !(tapped && selected === piece.id) && leadsOut(piece, heading, all)) {
        actions.startBelt(cellsOf(piece).at(-1)!)
        g = { kind: 'belt' }
      } else if (isFixed(piece)) {
        g = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false }
        return
      } else {
        actions.liftPiece(piece.id)
        // Keep the piece under the finger where it was grabbed, even on the far half.
        const onIt = cellsOf(piece).some((c) => same(c, grabbed))
        g = { kind: 'move', dx: onIt ? piece.x - grabbed.x : 0, dz: onIt ? piece.z - grabbed.z : 0 }
      }
    }
    if (g.kind === 'belt' && cell) actions.extendBelt(cell)
    else if (g.kind === 'aim') actions.aim(cell)
    else if (g.kind === 'move' && cell) actions.moveGhost({ x: cell.x + g.dx, z: cell.z + g.dz })
    else if (g.kind === 'aisle' && onBoard(cell)) maker.aisle(cell, g.on, false)
    else if (g.kind === 'erase') {
      const p = pieceUnder(e.clientX, e.clientY)
      if (p && !isFixed(p)) actions.remove(p.id)
    }
  }

  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return
    const was = g
    g = { kind: 'idle' }
    if (was.kind === 'pinch') {
      const left = [...down.values()][0]
      if (left) g = { kind: 'pan', ...left, moved: true }
    } else if (e.type === 'pointercancel') cancel()
    else if (was.kind === 'belt') {
      const changed = actions.endBelt()
      if (!changed && was.piece && !isFixed(was.piece)) {
        actions.chooseTool(null)
        actions.select(was.piece.id)
      }
    } else if (was.kind === 'aim' || was.kind === 'move') actions.drop()
    else if (was.kind === 'touching') {
      const { piece } = was
      if (piece.type === 'source' && !isEditing(useGame.getState())) actions.chooseTool('belt')
      else if (!isFixed(piece)) actions.select(useGame.getState().selected === piece.id ? null : piece.id)
    } else if (was.kind === 'pan' && !was.moved) actions.select(null)
    if (e.pointerType !== 'mouse') actions.aim(null)
  }

  const onLeave = () => actions.aim(null)
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) camera.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0013)))
  }
  const onMenu = (e: Event) => e.preventDefault()

  canvas.style.touchAction = 'none'
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onMenu)
  return () => {
    canvas.removeEventListener('pointerdown', onDown)
    canvas.removeEventListener('pointermove', onMove)
    canvas.removeEventListener('pointerup', onUp)
    canvas.removeEventListener('pointercancel', onUp)
    canvas.removeEventListener('pointerleave', onLeave)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('contextmenu', onMenu)
  }
}

/** Height of the piece above a finger while it is dragged out of the tray, in CSS pixels. */
const LIFT = 64

/** Dragging a piece out of the tray. The tray calls these while the pointer is still its own. */
export const trayDrag = {
  move(e: PointerEvent) {
    const cell = cellAt(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : LIFT))
    actions.aim(onBoard(cell) ? cell : null, true)
  },
  drop() {
    if (useGame.getState().ghost) actions.drop()
  },
}
