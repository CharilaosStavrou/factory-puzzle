import { JOIN_AT, PRESS_HIT } from '../sim/catalog'
import { opposite, reach, STEP } from '../sim/grid'
import { wayOutOf, type Entry, type Sim, type Station } from '../sim/sim'
import type { Cell, Dir, Level, Piece, PieceType } from '../sim/types'
import { SHELF } from './machines'
import { BELT_Y, BOX_H, SHEET_H } from './models'
import { worldX, worldZ, yawOf } from './space'

export interface PartPose {
  x: number
  y: number
  z: number
  yaw: number
  /** Stretch in height; width shrinks or grows to match. */
  squash: number
  scale: number
  /** Where the paint line crosses the part, from +0.3 (bare) to -0.3 (painted). */
  paint: number
}

export const newPose = (): PartPose => ({ x: 0, y: 0, z: 0, yaw: 0, squash: 1, scale: 1, paint: 0.3 })

const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Height of the press's striking face through its cycle. It creeps, then slams, then lifts. */
export function ramHeight(p: number | null): number {
  const up = 0.86
  const down = BELT_Y + SHEET_H
  if (p === null) return up
  if (p < PRESS_HIT) return up - (up - down) * (0.12 * smooth(0.22, 0.38, p) + 0.88 * Math.pow(smooth(0.38, PRESS_HIT, p), 3))
  return down + (up - down) * smooth(PRESS_HIT + 0.05, PRESS_HIT + 0.24, p)
}

/** Share of the cycle that is done, smoothly between two steps. */
export const phaseOf = (s: Station, alpha: number) => Math.min(s.t + (s.t < s.cycle && !s.halted ? alpha : 0), s.cycle) / s.cycle

/** Pieces an arm can set a part down on from straight above. Into all others it slides the part from the edge. */
const OPEN: PieceType[] = ['belt', 'dock', 'bin', 'painter', 'sorter']

/** Where a part starts on its way through a tile, measured from the centre along its direction. */
const startOf = (entry: Entry, type: PieceType) => (entry === 'source' ? -1 : entry === 'lift' && OPEN.includes(type) ? 0 : -0.5)

/** Height of the lid inside the assembler: carried in high, pressed down onto the box. */
const LID_UP = 0.8
export const lidHeight = (p: number) => mix(LID_UP, BELT_Y + BOX_H, smooth(0.2, JOIN_AT, p))

/** Seconds do not matter here: how far a waiting half has slid into the assembler, by its age in steps. */
const slideIn = (age: number) => smooth(0, 11, age)

/** Works out where the part of a station is drawn. Pure: the same step always looks the same. */
export function partPose(sim: Sim, s: Station, alpha: number, out: PartPose): PartPose {
  const { piece } = s
  const { board } = sim.level
  const part = s.part!
  const p = phaseOf(s, alpha)
  const cx = worldX(board, piece.x)
  const cz = worldZ(board, piece.z)
  out.y = BELT_Y
  out.squash = 1
  out.scale = 1
  out.paint = part.paint === 'none' ? 0.3 : -0.3
  // Whatever an arm sets down from above is lined up with the machine.
  const heading = s.entry === 'lift' && OPEN.includes(piece.type) ? piece.rot : s.from
  out.yaw = yawOf(heading)
  const start = startOf(s.entry, piece.type)
  const along = (d: Dir, by: number) => {
    out.x = cx + STEP[d].x * by
    out.z = cz + STEP[d].z * by
  }

  switch (piece.type) {
    case 'source':
      // The next part rises out of the magazine.
      along(piece.rot, 0)
      out.y = BELT_Y - 0.3 * (1 - smooth(0.3, 1, p))
      if (p < 0.3) out.squash = 0.001
      out.yaw = yawOf(piece.rot)
      break
    case 'belt': {
      if (heading === piece.rot) {
        along(piece.rot, start + (0.5 - start) * p)
        break
      }
      // Coming from the side: slide in, then follow a quarter circle to the front.
      const lead = s.entry === 'source' ? 0.38 : 0
      if (p < lead) {
        along(s.from, -1 + (0.5 * p) / lead)
        break
      }
      const a = (((p - lead) / (1 - lead)) * Math.PI) / 2
      const f = STEP[s.from]
      const r = STEP[piece.rot]
      out.x = cx + r.x * (0.5 - 0.5 * Math.cos(a)) + f.x * (-0.5 + 0.5 * Math.sin(a))
      out.z = cz + r.z * (0.5 - 0.5 * Math.cos(a)) + f.z * (-0.5 + 0.5 * Math.sin(a))
      const turnSign = (piece.rot - s.from + 4) % 4 === 1 ? -1 : 1
      out.yaw = yawOf(s.from) + turnSign * a
      break
    }
    case 'press': {
      const enter = smooth(0, 0.26, p)
      const leave = smooth(0.74, 1, p)
      if (leave > 0) along(piece.rot, 0.5 * leave)
      else along(heading, start * (1 - enter))
      const box = part.shape !== 'sheet'
      if (box && p < PRESS_HIT) out.squash = Math.min(1, (ramHeight(p) - BELT_Y) / BOX_H)
      else if (box && p < 0.95) {
        // The box springs up behind the lifting ram, overshoots and settles.
        const room = (ramHeight(p) - BELT_Y) / BOX_H
        const q = (p - PRESS_HIT) / 0.4
        const spring = 1 + 0.22 * Math.exp(-q * 4.5) * Math.sin(q * 16) * (q > 0.25 ? 1 : 0)
        out.squash = Math.max(0.2, Math.min(room, spring))
      }
      break
    }
    case 'painter': {
      const by = start + (1.5 - start) * p
      along(piece.rot, by)
      // The spray sits half a tile past the first tile's centre.
      out.paint = s.arrivedPainted ? -0.3 : Math.min(0.3, Math.max(-0.3, 0.5 - by))
      break
    }
    case 'assembler':
      along(heading, start * (1 - slideIn(s.age + alpha)))
      if (part.shape === 'crate' || p > 0.78) along(piece.rot, 0.5 * smooth(0.78, 1, p))
      if (p > 0.78) out.yaw = yawOf(piece.rot)
      break
    case 'scanner':
    case 'sorter': {
      // In to the middle, then out of the side the machine decided on.
      const turned = piece.type === 'scanner' ? 0.62 : 0.5
      const way = wayOutOf(sim, s)
      if (p < turned) along(heading, start * (1 - smooth(0, turned * 0.62, p)))
      else {
        along(way, 0.5 * smooth(turned, 1, p))
        const from = yawOf(heading)
        const by = Math.atan2(Math.sin(yawOf(way) - from), Math.cos(yawOf(way) - from))
        out.yaw = from + (piece.type === 'sorter' ? by * smooth(turned, 0.8, p) : 0)
      }
      break
    }
    case 'buffer':
      shelfPose(s, 0, out, board)
      break
    case 'dock':
    case 'bin': {
      const slide = smooth(0, 0.55, p)
      along(s.from, start * (1 - slide))
      out.y = BELT_Y - (piece.type === 'bin' ? 0.2 : 0.62) * smooth(0.5, 1, p)
      if (piece.type === 'bin') out.yaw += smooth(0.5, 1, p) * 0.9
      break
    }
  }
  return out
}

/** The place of a part in a buffer: two on each of three shelves, first in line at the bottom front. */
export function shelfPose(s: Station, index: number, out: PartPose, board: Level['board']) {
  const side = index % 2 ? -0.2 : 0.2
  out.scale = 0.72
  out.x = worldX(board, s.piece.x) + STEP[s.piece.rot].x * side
  out.z = worldZ(board, s.piece.z) + STEP[s.piece.rot].z * side
  out.y = BELT_Y + Math.floor(index / 2) * SHELF
  out.yaw = yawOf(s.piece.rot)
  out.squash = 1
  return out
}

/** The lid of an assembler while it is still a loose sheet. */
export function lidPose(sim: Sim, s: Station, alpha: number, out: PartPose): PartPose {
  const { board } = sim.level
  const age = s.lidAge + alpha
  const back = startOf(s.lidEntry, 'assembler') * (1 - smooth(3, 14, age))
  out.x = worldX(board, s.piece.x) + STEP[s.lidFrom].x * back
  out.z = worldZ(board, s.piece.z) + STEP[s.lidFrom].z * back
  const p = s.part?.shape === 'box' ? phaseOf(s, alpha) : 0
  out.y = p > 0 ? lidHeight(p) : mix(BELT_Y, LID_UP, smooth(0, 10, age))
  const leave = smooth(0.78, 1, p) * 0.5
  out.x += STEP[s.piece.rot].x * leave
  out.z += STEP[s.piece.rot].z * leave
  out.yaw = yawOf(p > 0.5 ? s.piece.rot : s.lidFrom)
  out.squash = out.scale = 1
  out.paint = s.lid!.paint === 'none' ? 0.3 : -0.3
  return out
}

export interface ArmPose {
  yaw: number
  /** Distance and height of the gripper face from the middle of the tile. */
  r: number
  h: number
}

export interface Spot {
  x: number
  z: number
  y: number
}

const angleTo = (from: Spot, to: Spot) => Math.atan2(-(to.z - from.z), to.x - from.x)

/**
 * The arm between the spot where it picks up and the spot where it sets down. It swings back empty,
 * grips, lifts, turns and lowers. `p` is the share of the cycle, or null while it has no part.
 */
export function armPose(at: Spot, pick: Spot, drop: Spot, top: number, p: number | null, rested: number): ArmPose {
  const a0 = angleTo(at, pick)
  // Always swings the same way round, over the side and never through its own base.
  let turn = angleTo(at, drop) - a0
  while (turn <= 0) turn += Math.PI * 2
  const r0 = Math.hypot(pick.x - at.x, pick.z - at.z)
  const r1 = Math.hypot(drop.x - at.x, drop.z - at.z)
  const pose = (u: number, h: number): ArmPose => ({ yaw: a0 + turn * u, r: mix(r0, r1, u) - 0.22 * Math.sin(u * Math.PI), h })
  const high = BELT_Y + top + 0.34
  const home = smooth(0, 9, rested)
  if (p === null) return pose(1 - home, high)
  if (p < 0.2) return pose((1 - home) * (1 - smooth(0, 0.18, p)), mix(high, BELT_Y + top, smooth(0.06, 0.2, p)))
  if (p < 0.3) return pose(0, BELT_Y + top)
  return pose(smooth(0.34, 0.88, p), mix(BELT_Y + top + 0.36 * smooth(0.3, 0.46, p), BELT_Y + top, smooth(0.84, 1, p)))
}

/** Where a finished part lies when an arm standing at `arm` picks it up. */
export function pickSpot(from: Piece, cell: Cell, arm: Cell, board: Level['board']): Spot {
  const x = worldX(board, cell.x)
  const z = worldZ(board, cell.z)
  const toArm = { x: Math.sign(arm.x - cell.x), z: Math.sign(arm.z - cell.z) }
  if (from.type === 'source') return { x: x + toArm.x * 0.5, z: z + toArm.z * 0.5, y: BELT_Y }
  if (from.type === 'buffer') return { x: x + STEP[from.rot].x * 0.2, z: z + STEP[from.rot].z * 0.2, y: BELT_Y }
  const d = from.type === 'scanner' || from.type === 'sorter' ? toArm : STEP[from.rot]
  return { x: x + d.x * 0.5, z: z + d.z * 0.5, y: BELT_Y }
}

export function dropSpot(to: Piece, cell: Cell, arm: Piece, board: Level['board']): Spot {
  const back = OPEN.includes(to.type) ? 0 : 0.5
  return { x: worldX(board, cell.x) - STEP[arm.rot].x * back, z: worldZ(board, cell.z) - STEP[arm.rot].z * back, y: BELT_Y }
}

/** The tile an arm works on when nothing is running, so it already points the right way. */
export const armTiles = (arm: Pick<Piece, 'x' | 'z' | 'rot'>, aisles: Cell[]) => [
  reach(arm, opposite(arm.rot), aisles),
  reach(arm, arm.rot, aisles),
]

/** The way a belt is shaped: straight, or a corner fed from one side only. */
export function beltShape(rot: Dir, inputs: Dir[]): 'straight' | 'left' | 'right' {
  if (inputs.length !== 1 || inputs[0] === rot || inputs[0] === opposite(rot)) return 'straight'
  // Model space faces +x: `left` enters from -z, which is travel direction rot + 1.
  return (inputs[0] - rot + 4) % 4 === 1 ? 'left' : 'right'
}
