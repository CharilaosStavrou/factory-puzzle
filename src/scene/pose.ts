import { PRESS_HIT } from '../sim/catalog'
import { opposite, STEP } from '../sim/grid'
import type { Station } from '../sim/sim'
import type { Board, Dir } from '../sim/types'
import { BELT_Y, BOX_H, SHEET_H } from './models'
import { worldX, worldZ, yawOf } from './space'

export interface PartPose {
  x: number
  y: number
  z: number
  yaw: number
  /** Stretch in height; width shrinks or grows to match. */
  squash: number
  box: boolean
  /** Where the paint line crosses the part, from +0.3 (bare) to -0.3 (painted). */
  paint: number
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Height of the press's striking face through its cycle. It creeps, then slams, then lifts. */
export function ramHeight(p: number | null): number {
  const up = 0.86
  const down = BELT_Y + SHEET_H
  if (p === null) return up
  if (p < PRESS_HIT) return up - (up - down) * (0.12 * smooth(0.22, 0.38, p) + 0.88 * Math.pow(smooth(0.38, PRESS_HIT, p), 3))
  return down + (up - down) * smooth(PRESS_HIT + 0.05, PRESS_HIT + 0.24, p)
}

/** Works out where the part of a station is drawn. Pure: the same step always looks the same. */
export function partPose(s: Station, alpha: number, board: Board, out: PartPose): PartPose {
  const { piece } = s
  const part = s.part!
  const p = Math.min(s.t + (s.t < s.cycle ? alpha : 0), s.cycle) / s.cycle
  const cx = worldX(board, piece.x)
  const cz = worldZ(board, piece.z)
  out.y = BELT_Y
  out.squash = 1
  out.box = part.shape === 'box'
  out.paint = part.paint === 'none' ? 0.3 : -0.3
  out.yaw = yawOf(s.from)
  const start = s.fromSource ? -1 : -0.5
  const along = (d: Dir, by: number) => {
    out.x = cx + STEP[d].x * by
    out.z = cz + STEP[d].z * by
  }

  switch (piece.type) {
    case 'source':
      // The next part rises out of the magazine.
      along(piece.rot, 0)
      out.y = BELT_Y - 0.3 * (1 - smooth(0.3, 1, p))
      out.squash = p < 0.3 ? 0.001 : 1
      out.yaw = yawOf(piece.rot)
      break
    case 'belt': {
      if (s.from === piece.rot) {
        along(piece.rot, start + (0.5 - start) * p)
        break
      }
      // Coming from the side: slide in, then follow a quarter circle to the front.
      const lead = s.fromSource ? 0.38 : 0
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
      along(piece.rot, start * (1 - enter) + 0.5 * leave)
      if (out.box && p < PRESS_HIT) out.squash = Math.min(1, (ramHeight(p) - BELT_Y) / BOX_H)
      else if (out.box && p < 0.95) {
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
    case 'dock': {
      const slide = smooth(0, 0.55, p)
      along(s.from, start * (1 - slide))
      out.y = BELT_Y - 0.62 * smooth(0.5, 1, p)
      break
    }
  }
  return out
}

/** The way a belt is shaped: straight, or a corner fed from one side only. */
export function beltShape(rot: Dir, inputs: Dir[]): 'straight' | 'left' | 'right' {
  if (inputs.length !== 1 || inputs[0] === rot || inputs[0] === opposite(rot)) return 'straight'
  // Model space faces +x: `left` enters from -z, which is travel direction rot + 1.
  return (inputs[0] - rot + 4) % 4 === 1 ? 'left' : 'right'
}
