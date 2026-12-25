import * as THREE from 'three'
import { Kit, type Finish } from './kit'
import type { Board } from '../sim/types'

const PLATE: Finish = { color: '#1c2835', rough: 0.42, metal: 0.35, wear: 0.8 }
const PAD: Finish = { color: '#33475a', rough: 0.5, metal: 0.25, wear: 0.22 }
const steel: Finish = { color: '#b4bcc1', rough: 0.26, metal: 1 }
const brass: Finish = { color: '#d9a441', rough: 0.27, metal: 1 }
const dark: Finish = { color: '#17191c', rough: 0.5, metal: 0.4 }

export const MARGIN = 0.42

/** The enamelled baseplate with one pad per tile. */
export function basePlate({ cols, rows }: Board) {
  const k = new Kit()
  const w = cols + MARGIN * 2
  const d = rows + MARGIN * 2
  k.box([w, 0.2, d], PLATE, [0, -0.125, 0], 0.09)
  k.box([w - 0.3, 0.06, d - 0.3], dark, [0, -0.25, 0], 0.02)
  for (let x = 0; x < cols; x++) {
    for (let z = 0; z < rows; z++) {
      const px = x - (cols - 1) / 2
      const pz = z - (rows - 1) / 2
      const f = (x + z) % 2 ? PAD : { ...PAD, color: '#394f63' }
      k.box([0.955, 0.05, 0.955], f, [px, -0.025, pz], 0.018)
      for (const [a, b] of [
        [-0.4, -0.4],
        [0.4, 0.4],
        [-0.4, 0.4],
        [0.4, -0.4],
      ]) {
        k.cyl(0.022, 0.022, 0.004, { ...dark, color: '#0e1417' }, [px + a, 0.0005, pz + b], [0, 0, 0], 8)
      }
    }
  }
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) {
    for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) {
      k.lathe(
        [
          [0.085, 0],
          [0.085, 0.015],
          [0.07, 0.034],
          [0, 0.038],
        ],
        brass,
        [x, -0.026, z],
        [0, 0, 0],
        20,
      )
      k.box([0.11, 0.012, 0.018], dark, [x, 0.012, z], 0, [0, x + z, 0])
    }
  }
  return k.build()
}

function wrench(k: Kit, at: [number, number, number], turn: number) {
  const s = new THREE.Shape()
  s.moveTo(-0.9, -0.085).lineTo(0.72, -0.075)
  s.absarc(0.95, 0, 0.235, -2.75, -0.62, false)
  s.lineTo(1.0, -0.11).lineTo(0.9, 0).lineTo(1.0, 0.11).lineTo(1.14, 0.137)
  s.absarc(0.95, 0, 0.235, 0.62, 2.75, false)
  s.lineTo(-0.9, 0.085)
  s.absarc(-1.02, 0, 0.19, 0.5, Math.PI * 2 - 0.5, false)
  const hole = new THREE.Path().absarc(-1.02, 0, 0.1, 0, Math.PI * 2, true)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    bevelSegments: 2,
    curveSegments: 14,
  })
  g.rotateX(-Math.PI / 2)
  k.add(g, { ...steel, color: '#a9aeb0', rough: 0.46, metal: 0.7, wear: 0.5 }, at, [0, turn, 0])
}

function screw(k: Kit, x: number, y: number, z: number, turn: number, size = 1) {
  k.cyl(0.075 * size, 0.075 * size, 0.055 * size, brass, [x, y + 0.075 * size, z], [Math.PI / 2, 0, turn], 6)
  const [dx, dz] = [Math.sin(turn), Math.cos(turn)]
  for (let i = 0; i < 9; i++) {
    const d = (0.05 + i * 0.028) * size
    k.cyl(
      i % 2 ? 0.038 * size : 0.03 * size,
      i % 2 ? 0.03 * size : 0.038 * size,
      0.028 * size,
      steel,
      [x - dx * d, y + 0.04 * size, z + dz * d],
      [Math.PI / 2, 0, turn],
      8,
    )
  }
}

function gear(k: Kit, at: [number, number, number], r: number, teeth: number, f: Finish, turn = 0) {
  k.cyl(r * 0.86, r * 0.86, 0.09, f, at, [0, 0, 0], 32)
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2 + turn
    k.box([r * 0.24, 0.088, (r * 2.6) / teeth], f, [at[0] + Math.cos(a) * r * 0.92, at[1], at[2] - Math.sin(a) * r * 0.92], 0.012, [
      0,
      a,
      0,
    ])
  }
  k.cyl(r * 0.6, r * 0.6, 0.1, dark, at, [0, 0, 0], 28)
  k.cyl(r * 0.26, r * 0.26, 0.13, f, at, [0, 0, 0], 20)
}

/**
 * Tools left around the plate. Placed relative to the plate as the camera sees it, so tall and wide
 * screens both get a framed picture.
 */
export function benchProps(halfW: number, halfD: number) {
  const k = new Kit()
  const y = -0.27
  wrench(k, [halfW + 0.95, y + 0.03, 0.35], 1.32)
  screw(k, halfW * 0.55, y, halfD + 0.62, 0.7)
  screw(k, halfW * 0.55 + 0.42, y, halfD + 0.44, 2.4, 0.85)
  screw(k, -halfW - 0.52, y, 0.5, -0.5, 0.9)
  gear(k, [-halfW - 0.95, y + 0.055, -halfD * 0.35], 0.42, 16, brass)
  gear(k, [-halfW - 0.62, y + 0.15, -halfD * 0.35 + 0.42], 0.25, 11, steel, 0.2)

  // A hexagonal pencil, resting on the blueprint.
  const px = -halfW * 0.45
  const pz = halfD + 0.62
  const yellow: Finish = { color: '#e0a024', rough: 0.4, metal: 0 }
  k.add(new THREE.CylinderGeometry(0.047, 0.047, 1.35, 6).rotateZ(Math.PI / 2), yellow, [px, y + 0.05, pz], [0, 0.16, 0])
  k.add(
    new THREE.ConeGeometry(0.047, 0.17, 6).rotateZ(-Math.PI / 2).translate(0.76, 0, 0),
    { color: '#dbb383', rough: 0.7, metal: 0 },
    [px, y + 0.05, pz],
    [0, 0.16, 0],
  )
  k.add(new THREE.ConeGeometry(0.018, 0.065, 6).rotateZ(-Math.PI / 2).translate(0.815, 0, 0), dark, [px, y + 0.05, pz], [0, 0.16, 0])
  k.add(
    new THREE.CylinderGeometry(0.05, 0.05, 0.1, 14).rotateZ(Math.PI / 2).translate(-0.72, 0, 0),
    brass,
    [px, y + 0.05, pz],
    [0, 0.16, 0],
  )
  k.add(
    new THREE.CylinderGeometry(0.046, 0.046, 0.1, 14).rotateZ(Math.PI / 2).translate(-0.81, 0, 0),
    { color: '#c9655a', rough: 0.8, metal: 0 },
    [px, y + 0.05, pz],
    [0, 0.16, 0],
  )

  // Oil can.
  const ox = halfW * 0.62
  const oz = -halfD - 0.85
  const red: Finish = { color: '#b5341d', rough: 0.3, metal: 0.1 }
  k.lathe(
    [
      [0, 0],
      [0.36, 0],
      [0.37, 0.03],
      [0.37, 0.24],
      [0.34, 0.3],
      [0.12, 0.46],
      [0.07, 0.52],
      [0.07, 0.6],
      [0, 0.6],
    ],
    red,
    [ox, y, oz],
    [0, 0, 0],
    32,
  )
  k.lathe(
    [
      [0.375, 0],
      [0.385, 0.02],
      [0.375, 0.04],
    ],
    steel,
    [ox, y + 0.03, oz],
    [0, 0, 0],
    32,
  )
  k.tube(
    [
      [ox, y + 0.55, oz],
      [ox - 0.12, y + 0.82, oz + 0.02],
      [ox - 0.42, y + 1.05, oz + 0.06],
      [ox - 0.72, y + 1.1, oz + 0.1],
    ],
    0.024,
    steel,
  )
  return k.build()
}

/** Small gooseneck lamps along the far edge of the plate. */
export function lampPosts(xs: number[], z: number) {
  const k = new Kit()
  const shade: Finish = { color: '#17695c', rough: 0.3, metal: 0.1, wear: 0.5 }
  for (const x of xs) {
    k.lathe(
      [
        [0, 0],
        [0.09, 0],
        [0.09, 0.025],
        [0.04, 0.06],
        [0, 0.06],
      ],
      dark,
      [x, -0.025, z],
      [0, 0, 0],
      18,
    )
    k.tube(
      [
        [x, 0, z],
        [x, 0.5, z],
        [x, 0.76, z + 0.03],
        [x, 0.93, z + 0.2],
        [x, 0.86, z + 0.38],
      ],
      0.021,
      dark,
    )
    k.lathe(
      [
        [0.035, 0.16],
        [0.05, 0.12],
        [0.06, 0.08],
        [0.17, 0],
        [0.18, -0.012],
        [0.165, -0.01],
        [0.05, 0.06],
        [0, 0.08],
      ],
      shade,
      [x, LAMP.y, z + LAMP.reach],
      [0.12, 0, 0],
      28,
    )
    k.lathe(
      [
        [0, -0.035],
        [0.045, -0.02],
        [0.062, 0.02],
        [0.04, 0.06],
        [0, 0.07],
      ],
      { color: '#ffd08a', rough: 0.5, metal: 0, glow: 4 },
      [x, LAMP.y - 0.012, z + LAMP.reach],
      [0, 0, 0],
      16,
    )
  }
  return k.build()
}
export const LAMP = { y: 0.73, reach: 0.4 }
