import * as THREE from 'three'
import { cellsOf, indexCells, isFixed, linksOf, opposite, pieceAt, turn } from '../sim/grid'
import { isOn, wayOutOf, type Sim, type Station } from '../sim/sim'
import type { Cell, Dir, Level, PartKind, Piece } from '../sim/types'
import { levelOf, shownPieces, useGame, type GameState } from '../store/game'
import { runner } from '../store/runner'
import { beltMaterial, kitMaterial, partMaterial } from './kit'
import * as X from './machines'
import * as M from './models'
import {
  armPose,
  armTiles,
  beltShape,
  dropSpot,
  lidHeight,
  lidPose,
  newPose,
  partPose,
  phaseOf,
  pickSpot,
  ramHeight,
  shelfPose,
  smooth,
  type PartPose,
  type Spot,
} from './pose'
import { worldX, worldZ, yawOf } from './space'

const MAX = 160
const m4 = new THREE.Matrix4()
const q = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)
const pos = new THREE.Vector3()
const scl = new THREE.Vector3()
const FORWARD = new THREE.Vector3(0, 0, 1)
const [m4b, m4c, m4d] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]
const [v3, v3b] = [new THREE.Vector3(), new THREE.Vector3()]
const qz = new THREE.Quaternion()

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

  /** For joints and links, which turn in more than one direction. */
  putMatrix(m: THREE.Matrix4, extra: number) {
    if (this.n >= MAX) return
    this.mesh.setMatrixAt(this.n, m)
    this.extra.array[this.n++] = extra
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
  /** Turn of a sorter's table or a dock's shutter, easing toward where it should be. */
  aim: number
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
  private pose = newPose()
  /** Where parts in buffers are drawn, so they glide to their next place instead of jumping. */
  private shelved = new Map<number, THREE.Vector3>()

  private add(b: Batch) {
    this.batches.push(b)
    this.group.add(b.mesh)
    return b
  }
  private solid = (g: THREE.BufferGeometry, shadow = true) => this.add(new Batch(g, this.kit, 'iHeat', 1, shadow))
  private moving = (g: THREE.BufferGeometry) => this.add(new Batch(g, this.belt, 'iScroll', 4, false))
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
    bin: this.solid(M.binBody()),
    pressOld: this.solid(M.pressOld()),
    armBase: this.solid(X.armBase()),
    armTurret: this.solid(X.armTurret()),
    armLink: this.solid(X.armLink()),
    armJoint: this.solid(X.armJoint()),
    armGrip: this.solid(X.armGrip()),
    buffer: this.solid(X.bufferBody()),
    assembler: this.solid(X.assemblerBody()),
    assemblerHead: this.solid(X.assemblerHead()),
    scanner: this.solid(X.scannerBody()),
    beam: this.solid(X.scannerBeam(), false),
    sorter: this.solid(X.sorterBody()),
    table: this.solid(X.sorterTable(), false),
    badgeBlue: this.solid(X.sorterBadge.blue()),
    badgeBox: this.solid(X.sorterBadge.box()),
    shutter: this.solid(X.shutter(), false),
    straps: this.solid(X.straps(), false),
    crack: this.solid(X.crack(), false),
    sheet: this.parts(M.sheet()),
    box: this.parts(M.box()),
  }

  setShadows(on: boolean) {
    for (const b of this.batches) b.mesh.receiveShadow = on
  }

  private track(s: GameState) {
    const level = levelOf(s)
    const pieces = shownPieces(s)
    // In the editor the blueprint changes all the time. The pieces on the floor are still the same ones.
    const old = this.lastLevel
    this.lastLevel = level
    if (level.id !== old?.id || level.fixed !== old.fixed) {
      this.actors.clear()
      this.shelved.clear()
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
    return { piece, born: this.time + delay, goneAt: null, spin: 0, drop, heat: 0, scroll: 0, aim: 0 }
  }

  update(dt: number) {
    const s = useGame.getState()
    this.time += dt
    this.track(s)
    const level = levelOf(s)
    const { fixed } = level
    const { sim, alpha } = runner
    // A failed line keeps moving behind the verdict.
    const running = s.mode !== 'build' && sim?.status === 'running'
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
    const links = joints(layout, level.aisles)

    for (const [id, a] of this.actors) {
      if (a.goneAt !== null && this.time - a.goneAt > VANISH) {
        this.actors.delete(id)
        continue
      }
      if (a.goneAt === null && !standing.some((p) => p.id === id)) continue
      const st = stations.get(id)
      // Above zero the piece glows as the slowest machine, below zero it is selected.
      const chosen = s.selected === id && s.mode === 'build'
      const pointedAt =
        s.hintsOpen &&
        s.mode === 'build' &&
        (level.hints.where.type === a.piece.type || level.hints.where.cells.some((c) => c.x === a.piece.x && c.z === a.piece.z))
      const heat = chosen ? -1 : pointedAt ? -0.55 - 0.35 * Math.sin(this.time * 4.5) : hot.has(id) && s.mode !== 'build' ? 1 : 0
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
      if (chosen && a.piece.type === 'belt') y = 0.03
      this.draw(a.piece, links.get(id) ?? LOOSE, y, sxz, sy, a, st, dt, layout, level)
    }

    if (ghost) {
      const y = s.ghost!.ok ? 0.2 + 0.03 * Math.sin(this.time * 5) : 0.34
      const actor = this.actors.get(ghost.id) ?? this.actor(ghost, 0, false)
      this.draw(ghost, links.get(ghost.id) ?? LOOSE, y, 1, 1, { ...actor, heat: 0 }, undefined, dt, layout, level)
    }

    if (sim) for (const st of sim.stations) this.drawParts(sim, st, alpha, dt)
    this.stock(live, level, !sim)
    for (const b of this.batches) b.flush()
  }

  private drawParts(sim: Sim, st: Station, alpha: number, dt: number) {
    const { type } = st.piece
    if (type === 'arm') return
    if (st.lid) this.part(st.lid, lidPose(sim, st, alpha, this.pose))
    if (!st.part) return
    if (type !== 'buffer') return this.part(st.part, partPose(sim, st, alpha, this.pose))
    ;[st.part, ...st.queue.map((x) => x.part)].forEach((part, i) => {
      const pose = shelfPose(st, i, this.pose, sim.level.board)
      const back = 0.7 * (st.piece.rot % 2 ? 1 : -1)
      let at = this.shelved.get(part.id)
      if (!at) {
        at = new THREE.Vector3(pose.x, M.BELT_Y, pose.z)
        if (st.piece.rot % 2 === 0) at.x += st.piece.rot === 0 ? back : -back
        else at.z += st.piece.rot === 1 ? -back : back
        this.shelved.set(part.id, at)
      }
      at.lerp(v3.set(pose.x, pose.y, pose.z), Math.min(1, dt * 9))
      pose.x = at.x
      pose.y = at.y
      pose.z = at.z
      this.part(part, pose)
    })
    if (this.shelved.size > 200) this.shelved.clear()
  }

  /** Draws one part. A crate is a box with a sheet on top and two straps around it. */
  private part(kind: PartKind, { x, y, z, yaw, squash, scale, paint }: PartPose) {
    const { b } = this
    const wide = scale * (squash < 1 ? 1 + (1 - squash) * 0.28 : 1 / Math.sqrt(squash))
    const tall = scale * squash
    const color = [BLUE.r, BLUE.g, BLUE.b]
    if (kind.shape === 'sheet') b.sheet.put(x, y, z, yaw, wide, tall, wide, [...color, paint])
    else b.box.put(x, y, z, yaw, wide, tall, wide, [...color, paint])
    let top = kind.shape === 'sheet' ? M.SHEET_H : M.BOX_H + 0.012
    if (kind.shape === 'crate') {
      // In the painter the paint line crosses box and lid together.
      b.sheet.put(x, y + M.BOX_H * tall, z, yaw, wide, tall, wide, [
        ...color,
        Math.abs(paint) < 0.3 ? paint : kind.lid === 'blue' ? -0.3 : 0.3,
      ])
      b.straps.put(x, y, z, yaw, wide, tall, wide, [0])
      top = M.BOX_H + M.SHEET_H + 0.012
    }
    if (kind.cracked) b.crack.put(x, y + top * tall, z, yaw, wide, 1, wide, [0])
  }

  /** What lies in the source's magazine, and before a run also the part that comes first. */
  private stock(live: Piece[], level: Level, waiting: boolean) {
    for (const src of live) {
      const a = src.type === 'source' && this.actors.get(src.id)
      if (!a || this.time - a.born < APPEAR * 0.4) continue
      const { kinds } = level.sources[src.slot ?? 0]
      const x = worldX(level.board, src.x)
      const z = worldZ(level.board, src.z)
      const at = (kind: PartKind, dx: number, y: number, dz: number, scale: number, yaw = 0) => {
        const paint = kind.paint === 'none' ? 0.3 : -0.3
        this.part(kind, { x: x + dx, y, z: z + dz, yaw, squash: 1, scale, paint })
      }
      if (waiting) at(kinds[0], 0, M.BELT_Y, 0, 1)
      if (!isMixed(kinds)) continue
      for (let i = 0; i < 4; i++) {
        const kind = kinds[i % kinds.length]
        at(kind, i % 2 ? 0.2 : -0.2, kind.shape === 'sheet' ? 0.83 : 0.72, i > 1 ? 0.2 : -0.2, 0.82, [0.1, -0.08, -0.05, 0.12][i])
      }
    }
  }

  private draw(
    p: Piece,
    link: Link,
    y: number,
    sxz: number,
    sy: number,
    a: Actor,
    st: Station | undefined,
    dt: number,
    layout: Piece[],
    level: Level,
  ) {
    const { board } = level
    const { sim, alpha } = runner
    const x = worldX(board, p.x)
    const z = worldZ(board, p.z)
    const yaw = yawOf(p.rot) + a.spin
    const heat = [a.heat]
    const { b } = this
    const put = (batch: Batch, extra: number[], turnBy = 0) => batch.put(x, y, z, yaw + turnBy, sxz, sy, sxz, extra)
    const phase = st?.part ? phaseOf(st, alpha) : null
    const wayOut = sim && st ? wayOutOf(sim, st) : p.rot

    switch (p.type) {
      case 'belt': {
        const shape = beltShape(p.rot, link.from)
        put(b[shape], [a.scroll, 1, link.slowIn ? 1 : this.outOfStep(a, link.prev), link.slowOut ? 1 : this.outOfStep(a, link.next)])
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
        put(b.straight, [a.scroll, 0.35, 1, 1])
        put(level.wornPress ? b.pressOld : b.press, heat)
        b.ram.put(x, y + ramHeight(phase) * sy, z, yaw, sxz, sy, sxz, heat)
        break
      case 'painter': {
        const cos = Math.cos(yaw)
        const sin = Math.sin(yaw)
        put(b.straight, [a.scroll, 0.35, 1, 0])
        b.straight.put(x + cos * sxz, y, z - sin * sxz, yaw, sxz, sy, sxz, [a.scroll, 0.35, 0, 1])
        put(b.painter, heat)
        b.fan.put(x + (0.5 * cos + 0.24 * sin) * sxz, y + 1.13 * sy, z + (-0.5 * sin + 0.24 * cos) * sxz, this.fanTurn, sxz, sy, sxz, heat)
        break
      }
      case 'source': {
        put(b.source, heat)
        const { kinds } = level.sources[p.slot ?? 0]
        if (!isMixed(kinds)) put(kinds[0].shape === 'box' ? b.stockBox : b.stockSheet, heat)
        break
      }
      case 'dock': {
        put(b.dock, heat)
        const { rhythm } = level.docks[p.slot ?? 0]
        if (!rhythm) break
        const open = isOn(rhythm, sim?.tick ?? 0) ? 1 : 0
        a.aim += (open - a.aim) * Math.min(1, dt * 7)
        // Two plates slide together over the hatch.
        for (const side of [0, Math.PI]) {
          const shift = 0.3 * a.aim * (side ? -1 : 1)
          b.shutter.put(x, y - 0.01 * a.aim, z + shift, side, sxz, sy, sxz, [0])
        }
        break
      }
      case 'bin':
        put(b.bin, heat)
        break
      case 'buffer':
        put(b.straight, [a.scroll, 0, 1, 1])
        put(b.buffer, heat)
        break
      case 'assembler': {
        put(b.assembler, heat)
        const joined = st?.part && phase !== null && st.t > 0 ? lidHeight(phase) : 0.8
        const lift = phase !== null ? smooth(0.55, 0.75, phase) : 0
        b.assemblerHead.put(x, y + (joined + (0.8 - joined) * lift + M.SHEET_H) * sy, z, yaw, sxz, sy, sxz, heat)
        break
      }
      case 'scanner': {
        put(b.straight, [a.scroll, 0.35, 1, 1])
        put(b.scanner, heat)
        if (phase !== null && phase > 0.3 && phase < 0.64) {
          const sweep = -0.24 + 0.48 * Math.abs((((phase - 0.3) / 0.17) % 2) - 1)
          b.beam.put(x + Math.cos(yaw) * sweep, y + M.BELT_Y, z - Math.sin(yaw) * sweep, yaw, 1, 1, 1, [0])
        }
        break
      }
      case 'sorter': {
        put(b.sorter, heat)
        put(level.sortBy === 'box' ? b.badgeBox : b.badgeBlue, heat)
        const to = yawOf(phase !== null && phase > 0.45 ? wayOut : p.rot) - yawOf(p.rot)
        a.aim += Math.atan2(Math.sin(to - a.aim), Math.cos(to - a.aim)) * Math.min(1, dt * 16)
        put(b.table, heat, a.aim)
        break
      }
      case 'arm':
        this.drawArm(p, st, y, sxz, sy, heat[0], layout, level)
    }
  }

  /** How far the printed arrows of two neighbouring belts are apart, from 0 to 1. One may have stopped. */
  private outOfStep(a: Actor, other: number | undefined) {
    const b = other === undefined ? undefined : this.actors.get(other)
    if (!b) return 0
    const off = (a.scroll - b.scroll) / ARROW_GAP
    return Math.min(1, Math.abs(off - Math.round(off)) / 0.08)
  }

  private drawArm(p: Piece, st: Station | undefined, y: number, sxz: number, sy: number, heat: number, layout: Piece[], level: Level) {
    const { sim, alpha } = runner
    const { board, aisles } = level
    const { b } = this
    const at: Spot = { x: worldX(board, p.x), z: worldZ(board, p.z), y: 0 }
    const [back, front] = armTiles(p, aisles)
    const middle = (c: Cell): Spot => ({ x: worldX(board, c.x), z: worldZ(board, c.z), y: M.BELT_Y })
    const giver = st && sim ? sim.stations[st.givers[Math.max(0, st.lastGiver)]]?.piece : pieceAt(layout, back)
    const taker = pieceAt(layout, front)
    const pick = giver && giver.type !== 'arm' ? pickSpot(giver, back, p, board) : middle(back)
    const drop = taker && taker.type !== 'arm' ? dropSpot(taker, front, p, board) : middle(front)
    const part = st?.part
    const top = part ? { sheet: M.SHEET_H, box: M.BOX_H + 0.026, crate: M.BOX_H + M.SHEET_H + 0.02 }[part.shape] : M.BOX_H
    const phase = part ? phaseOf(st, alpha) : null
    const pose = armPose(at, pick, drop, top, phase, part ? st.rested : st ? st.empty + alpha : 99)

    b.armBase.put(at.x, y, at.z, yawOf(p.rot), sxz, sy, sxz, [heat])
    b.armTurret.put(at.x, y, at.z, pose.yaw, sxz, sy, sxz, [heat])
    // Two equal links. They stretch a little when the arm has to reach across an aisle.
    const rise = pose.h + 0.19 - X.SHOULDER
    const dist = Math.hypot(pose.r, rise)
    const link = Math.max(0.62, dist * 0.56)
    const base = Math.atan2(rise, pose.r)
    const bend = Math.acos(Math.min(1, dist / (2 * link)))
    const frame = m4b.makeRotationY(pose.yaw).setPosition(at.x, y, at.z)
    const place = (batch: Batch, px: number, py: number, angle: number, length: number) =>
      batch.putMatrix(
        m4c.multiplyMatrices(
          frame,
          m4d.compose(v3.set(px * sxz, py * sy, 0), qz.setFromAxisAngle(FORWARD, angle), v3b.set(length, sy, sxz)),
        ),
        heat,
      )
    const ex = Math.cos(base + bend) * link
    const ey = X.SHOULDER + Math.sin(base + bend) * link
    place(b.armLink, 0, X.SHOULDER, base + bend, link)
    place(b.armLink, ex, ey, Math.atan2(pose.h + 0.19 - ey, pose.r - ex), Math.hypot(pose.r - ex, pose.h + 0.19 - ey))
    place(b.armJoint, ex, ey, 0, 1)
    place(b.armJoint, pose.r, pose.h + 0.19, 0, 0.7)
    place(b.armGrip, pose.r, pose.h, 0, 1)

    if (!part || phase === null) return
    const out = this.pose
    const held = phase >= 0.2
    out.x = held ? at.x + Math.cos(pose.yaw) * pose.r : pick.x
    out.z = held ? at.z - Math.sin(pose.yaw) * pose.r : pick.z
    if (!held && giver?.type === 'source') {
      // Out of the magazine to where the arm can reach it.
      const slide = smooth(0, 0.16, phase)
      out.x = middle(back).x + (pick.x - middle(back).x) * slide
      out.z = middle(back).z + (pick.z - middle(back).z) * slide
    }
    out.y = held ? pose.h - top : M.BELT_Y
    // Turned back by the swing, so it lies straight at both ends.
    out.yaw = held ? pose.yaw : Math.atan2(-(pick.z - at.z), pick.x - at.x)
    out.squash = out.scale = 1
    out.paint = part.paint === 'none' ? 0.3 : -0.3
    this.part(part, out)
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

/** Whether a source hands out more than one kind of part. */
const isMixed = (kinds: PartKind[]) =>
  kinds.some((k) => k.shape !== kinds[0].shape || k.paint !== kinds[0].paint || k.cracked !== kinds[0].cracked)

/** Tiles per factory second the belt under a station moves right now. */
function scrollSpeed(st: Station): number {
  const waiting = st.part && st.t >= st.cycle
  if (waiting) return 0
  if (st.piece.type === 'belt') return 1
  if (st.piece.type === 'painter') return 0.4
  const p = st.t / st.cycle
  if (st.piece.type === 'press') return st.part && p > 0.26 && p < 0.74 ? 0 : 1
  if (st.piece.type === 'scanner') return st.part && p > 0.38 && p < 0.62 ? 0 : 0.6
  return 0
}

interface Link {
  /** Directions parts roll in from. */
  from: Dir[]
  /** Whether the front leads anywhere. */
  open: boolean
  /** Whether the neighbour before or behind is something other than a belt. */
  slowIn: boolean
  slowOut: boolean
  /** The belts before and behind, if they are belts. */
  prev?: number
  next?: number
}
const LOOSE: Link = { from: [], open: false, slowIn: false, slowOut: false }

/** How each piece joins its neighbours. Decides corner belts, rail openings, end caps and where the print fades. */
function joints(pieces: Piece[], aisles: Cell[]): Map<number, Link> {
  const at = indexCells(pieces)
  const out = new Map<number, Link>(pieces.map((p) => [p.id, { ...LOOSE, from: [], slowIn: true, slowOut: true }]))
  const links = linksOf(pieces, aisles, at)
  for (const [p, exits] of links) {
    const mine = out.get(p.id)!
    for (const e of exits) {
      if (e.lift) continue
      mine.open = true
      if (e.to.type === 'belt') {
        mine.slowOut = false
        if (p.type === 'belt') mine.next = e.to.id
      }
      const theirs = out.get(e.to.id)!
      if (e.dir !== opposite(e.to.rot)) theirs.from.push(e.dir)
      if (p.type === 'belt') {
        theirs.slowIn = false
        // A belt from behind counts more than one that joins from the side.
        if (theirs.prev === undefined || e.dir === e.to.rot) theirs.prev = p.id
      }
    }
    if (!exits.length && p.type === 'belt') mine.slowOut = false
  }
  // A machine that feeds a belt from behind sets another pace, whatever belts join from the side.
  for (const p of pieces) {
    if (p.type !== 'belt') continue
    const behind = at({ x: p.x - [1, 0, -1, 0][p.rot], z: p.z - [0, 1, 0, -1][p.rot] })
    if (behind && behind.type !== 'belt' && links.get(behind)!.some((e) => e.to === p && !e.lift)) out.get(p.id)!.slowIn = true
  }
  return out
}
