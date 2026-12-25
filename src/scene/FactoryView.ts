import * as THREE from 'three'
import { cellsOf, exitsOf, indexCells, isFixed, opposite, turn } from '../sim/grid'
import type { Station } from '../sim/sim'
import type { Dir, Level, Piece } from '../sim/types'
import { levelOf, shownPieces, useGame, type GameState } from '../store/game'
import { runner } from '../store/runner'
import { beltMaterial, kitMaterial, partMaterial } from './kit'
import * as M from './models'
import { beltShape, partPose, ramHeight, type PartPose } from './pose'
import { worldX, worldZ, yawOf } from './space'

const MAX = 160
const m4 = new THREE.Matrix4()
const q = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)
const pos = new THREE.Vector3()
const scl = new THREE.Vector3()

/** One instanced mesh that is refilled every frame. */
class Batch {
  mesh: THREE.InstancedMesh
  extra: THREE.InstancedBufferAttribute
  n = 0

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, attribute: string, size: number, shadow = true) {
    const g = geometry.clone()
    this.extra = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size)
    this.extra.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(attribute, this.extra)
    this.mesh = new THREE.InstancedMesh(g, material, MAX)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = shadow
    this.mesh.receiveShadow = true
  }

  put(x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, extra: number[]) {
    if (this.n >= MAX) return
    q.setFromAxisAngle(UP, yaw)
    this.mesh.setMatrixAt(this.n, m4.compose(pos.set(x, y, z), q, scl.set(sx, sy, sz)))
    this.extra.array.set(extra, this.n * this.extra.itemSize)
    this.n++
  }

  flush() {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    this.mesh.instanceMatrix.needsUpdate = true
    this.extra.needsUpdate = true
    this.n = 0
  }
}

/** How a piece on the floor is currently animated. */
interface Actor {
  piece: Piece
  born: number
  goneAt: number | null
  /** Yaw still to be turned, easing to zero after a rotation. */
  spin: number
  drop: boolean
  heat: number
  scroll: number
}

const APPEAR = 0.38
/** Distance between two printed arrows, in tiles. */
const ARROW_GAP = 0.5
const VANISH = 0.16

/** Falls, squashes on landing, settles. Returns height above the floor and vertical stretch. */
function bounce(t: number): { y: number; sy: number; sxz: number } {
  if (t >= 1) return { y: 0, sy: 1, sxz: 1 }
  if (t < 0.36) {
    const u = t / 0.36
    return { y: 0.55 * (1 - u * u), sy: 1.06, sxz: 0.97 }
  }
  const u = (t - 0.36) / 0.64
  const wave = Math.exp(-u * 4) * Math.cos(u * 11)
  return { y: 0, sy: 1 - 0.17 * wave, sxz: 1 + 0.07 * wave }
}

/** Belts pop up instead of falling, so a fast stroke stays readable. */
function pop(t: number) {
  if (t >= 1) return 1
  return 1 - Math.exp(-t * 7) * Math.cos(t * 9)
}

/** Draws every piece and part. All geometry is instanced, so the cost hardly grows with the line. */
export class FactoryView {
  group = new THREE.Group()
  private kit = kitMaterial()
  private paint = partMaterial()
  private belt = beltMaterial()
  private batches: Batch[] = []
  private actors = new Map<number, Actor>()
  private lastPieces: Piece[] | null = null
  private lastLevel: Level | null = null
  private time = 0
  private fanTurn = 0
  /** How far a belt that never stopped has run, in tiles. */
  private travel = 0
  private pose: PartPose = { x: 0, y: 0, z: 0, yaw: 0, squash: 1, box: false, paint: 0 }

  private add(b: Batch) {
    this.batches.push(b)
    this.group.add(b.mesh)
    return b
  }
  private solid = (g: THREE.BufferGeometry, shadow = true) => this.add(new Batch(g, this.kit, 'iHeat', 1, shadow))
  private moving = (g: THREE.BufferGeometry) => this.add(new Batch(g, this.belt, 'iScroll', 2, false))
  private parts = (g: THREE.BufferGeometry) => this.add(new Batch(g, this.paint, 'iPaint', 4))

  private b = {
    straight: this.moving(M.rubber.straight()),
    left: this.moving(M.rubber.left()),
    right: this.moving(M.rubber.right()),
    rail: this.solid(M.railSide()),
    railLeft: this.solid(M.railCurve.left()),
    railRight: this.solid(M.railCurve.right()),
    cap: this.solid(M.beltCap(), false),
    spur: this.solid(M.beltSpur(), false),
    press: this.solid(M.pressBody()),
    ram: this.solid(M.pressRam()),
    painter: this.solid(M.painterBody()),
    fan: this.solid(M.painterFan(), false),
    source: this.solid(M.sourceBody()),
    stockSheet: this.solid(M.sourceStock.sheet()),
    stockBox: this.solid(M.sourceStock.box()),
    dock: this.solid(M.dockBody()),
    sheet: this.parts(M.sheet()),
    box: this.parts(M.box()),
  }

  setShadows(on: boolean) {
    for (const b of this.batches) b.mesh.receiveShadow = on
  }

  private track(s: GameState) {
    const level = levelOf(s)
    const pieces = shownPieces(s)
    if (level !== this.lastLevel) {
      this.actors.clear()
      this.lastLevel = level
      this.lastPieces = null
      level.fixed.forEach((p, i) => this.actors.set(p.id, this.actor(p, 0.12 + i * 0.14, true)))
    }
    if (pieces === this.lastPieces) return
    this.lastPieces = pieces
    const ids = new Set(pieces.map((p) => p.id))
    for (const a of this.actors.values()) {
      if (!isFixed(a.piece) && !ids.has(a.piece.id) && a.goneAt === null) a.goneAt = this.time
    }
    for (const p of pieces) {
      const a = this.actors.get(p.id)
      if (!a || a.goneAt !== null) this.actors.set(p.id, this.actor(p, 0, p.type !== 'belt'))
      else if (a.piece !== p) {
        if (a.piece.rot !== p.rot) {
          let by = yawOf(a.piece.rot) - yawOf(p.rot)
          by = Math.atan2(Math.sin(by), Math.cos(by))
          a.spin = p.type === 'belt' ? 0 : by
        }
        if (a.piece.x !== p.x || a.piece.z !== p.z) a.born = this.time
        a.piece = p
      }
    }
  }

  private actor(piece: Piece, delay: number, drop: boolean): Actor {
    return { piece, born: this.time + delay, goneAt: null, spin: 0, drop, heat: 0, scroll: 0 }
  }

  update(dt: number) {
    const s = useGame.getState()
    this.time += dt
    this.track(s)
    const { board, fixed } = levelOf(s)
    const { sim, alpha } = runner
    const running = s.mode === 'run' && sim?.status === 'running'
    this.travel = sim ? this.travel + (running ? dt * s.speed : 0) : 0
    if (running) this.fanTurn += dt * 9 * Math.sqrt(s.speed)

    const stations = new Map<number, Station>()
    const hot = new Set<number>()
    if (sim) {
      sim.stations.forEach((st) => stations.set(st.piece.id, st))
      runner.hot.forEach((i) => hot.add(sim.stations[i].piece.id))
    }

    const live = [...fixed, ...shownPieces(s)]
    const lifted = s.ghost?.movingId
    const ghost: Piece | null = s.ghost && { id: lifted ?? 0, type: s.ghost.type, x: s.ghost.x, z: s.ghost.z, rot: s.ghost.rot }
    const under = ghost && s.ghost!.ok ? cellsOf(ghost) : []
    const standing = live.filter((p) => p.id !== lifted && !(p.type === 'belt' && under.some((c) => c.x === p.x && c.z === p.z)))
    const layout = ghost && s.ghost!.ok ? [...standing, ghost] : standing
    const links = linksOf(layout)

    for (const [id, a] of this.actors) {
      if (a.goneAt !== null && this.time - a.goneAt > VANISH) {
        this.actors.delete(id)
        continue
      }
      if (a.goneAt === null && !standing.some((p) => p.id === id)) continue
      const st = stations.get(id)
      // Above zero the piece glows as the slowest machine, below zero it is selected.
      const chosen = s.selected === id && s.mode === 'build'
      const heat = chosen ? -1 : hot.has(id) && s.mode !== 'build' ? 1 : 0
      a.heat += (heat - a.heat) * Math.min(1, dt * (chosen || a.heat < 0 ? 16 : 5))
      a.spin *= Math.exp(-dt * 16)
      const pace = running && st ? scrollSpeed(st) : 0
      a.scroll += dt * s.speed * pace
      if (a.piece.type === 'belt' && (!sim || pace)) {
        // Belts that stopped for a while fall out of step. Ease back, so arrows line up across tiles.
        const off = (this.travel - a.scroll) % ARROW_GAP
        a.scroll += (off - Math.round(off / ARROW_GAP) * ARROW_GAP) * Math.min(1, dt * 5)
      }

      const age = (this.time - a.born) / APPEAR
      let y = 0
      let sy = 1
      let sxz = 1
      if (a.goneAt !== null) sxz = sy = 1 - (this.time - a.goneAt) / VANISH
      else if (age < 0) continue
      else if (a.drop) ({ y, sy, sxz } = bounce(age))
      else sy = pop(age * 1.3)
      if (chosen) y += 0.05 + 0.015 * Math.sin(this.time * 5)
      this.draw(a.piece, links.get(id) ?? LOOSE, y, sxz, sy, a, st, alpha, board)
    }

    if (ghost) {
      const y = s.ghost!.ok ? 0.2 + 0.03 * Math.sin(this.time * 5) : 0.34
      const actor = this.actors.get(ghost.id) ?? this.actor(ghost, 0, false)
      this.draw(ghost, links.get(ghost.id) ?? LOOSE, y, 1, 1, { ...actor, heat: 0 }, undefined, 0, board)
    }

    if (sim) {
      for (const st of sim.stations) {
        if (!st.part) continue
        partPose(st, alpha, board, this.pose)
        const { x, y, z, yaw, squash, box, paint } = this.pose
        const wide = squash < 1 ? 1 + (1 - squash) * 0.28 : 1 / Math.sqrt(squash)
        ;(box ? this.b.box : this.b.sheet).put(x, y, z, yaw, wide, squash, wide, [BLUE.r, BLUE.g, BLUE.b, paint])
      }
    } else this.stock(live, board, levelOf(s))

    for (const b of this.batches) b.flush()
  }

  /** Before the run, one part waits in the source so the player sees what comes in. */
  private stock(live: Piece[], board: Level['board'], level: Level) {
    const src = live.find((p) => p.type === 'source')
    const a = src && this.actors.get(src.id)
    if (!src || !a || this.time - a.born < APPEAR * 0.4) return
    const batch = level.supply.shape === 'box' ? this.b.box : this.b.sheet
    batch.put(worldX(board, src.x), M.BELT_Y, worldZ(board, src.z), 0, 1, 1, 1, [0, 0, 0, 0.3])
  }

  private draw(
    p: Piece,
    link: Link,
    y: number,
    sxz: number,
    sy: number,
    a: Actor,
    st: Station | undefined,
    alpha: number,
    board: Level['board'],
  ) {
    const x = worldX(board, p.x)
    const z = worldZ(board, p.z)
    const yaw = yawOf(p.rot) + a.spin
    const heat = [a.heat]
    const { b } = this
    const put = (batch: Batch, extra: number[], turnBy = 0) => batch.put(x, y, z, yaw + turnBy, sxz, sy, sxz, extra)
    const phase = st?.part ? Math.min(st.t + (st.t < st.cycle ? alpha : 0), st.cycle) / st.cycle : null

    switch (p.type) {
      case 'belt': {
        const shape = beltShape(p.rot, link.from)
        put(b[shape], [a.scroll, 1])
        if (shape === 'straight') {
          for (const side of [1, -1]) {
            // A belt joining from this side needs an opening in the rail.
            const joins = link.from.includes(turn(p.rot, side === 1 ? 3 : 1))
            put(joins ? b.spur : b.rail, heat, side === 1 ? 0 : Math.PI)
          }
        } else put(shape === 'left' ? b.railLeft : b.railRight, heat)
        if (shape === 'straight' && !link.from.includes(p.rot)) put(b.cap, heat)
        if (!link.open) put(b.cap, heat, Math.PI)
        break
      }
      case 'press':
        put(b.straight, [a.scroll, 0.35])
        put(b.press, heat)
        b.ram.put(x, y + ramHeight(phase) * sy, z, yaw, sxz, sy, sxz, heat)
        break
      case 'painter': {
        const cos = Math.cos(yaw)
        const sin = Math.sin(yaw)
        put(b.straight, [a.scroll, 0.35])
        b.straight.put(x + cos * sxz, y, z - sin * sxz, yaw, sxz, sy, sxz, [a.scroll, 0.35])
        put(b.painter, heat)
        b.fan.put(x + (0.5 * cos + 0.24 * sin) * sxz, y + 1.13 * sy, z + (-0.5 * sin + 0.24 * cos) * sxz, this.fanTurn, sxz, sy, sxz, heat)
        break
      }
      case 'source':
        put(b.source, heat)
        put(levelOf(useGame.getState()).supply.shape === 'box' ? b.stockBox : b.stockSheet, heat)
        break
      case 'dock':
        put(b.dock, heat)
    }
  }

  dispose() {
    for (const b of this.batches) {
      b.mesh.geometry.dispose()
      b.mesh.dispose()
    }
    this.kit.dispose()
    this.belt.dispose()
    this.paint.dispose()
  }
}

const BLUE = new THREE.Color(M.BLUE)

/** Tiles per factory second the belt under a station moves right now. */
function scrollSpeed(st: Station): number {
  const waiting = st.part && st.t >= st.cycle
  if (waiting) return 0
  if (st.piece.type === 'belt') return 1
  if (st.piece.type === 'painter') return 0.4
  if (st.piece.type === 'press') {
    const p = st.t / st.cycle
    return st.part && p > 0.26 && p < 0.74 ? 0 : 1
  }
  return 0
}

interface Link {
  /** Directions parts arrive from. */
  from: Dir[]
  /** Whether the front leads anywhere. */
  open: boolean
}
const LOOSE: Link = { from: [], open: false }

/** How each piece joins its neighbours. Decides corner belts, rail openings and end caps. */
function linksOf(pieces: Piece[]): Map<number, Link> {
  const at = indexCells(pieces)
  const out = new Map<number, Link>(pieces.map((p) => [p.id, { from: [], open: false }]))
  for (const p of pieces) {
    for (const e of exitsOf(p, at)) {
      out.get(p.id)!.open = true
      if (e.dir !== opposite(e.to.rot)) out.get(e.to.id)!.from.push(e.dir)
    }
  }
  return out
}
