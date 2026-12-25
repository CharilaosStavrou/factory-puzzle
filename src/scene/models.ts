import * as THREE from 'three'
import { Kit, sweep, type Finish } from './kit'

/** Height of the belt surface above the floor. Every machine hands parts over at this height. */
export const BELT_Y = 0.3
export const BOX = 0.42
export const BOX_H = 0.34
export const SHEET_H = 0.07

export const COPPER = '#f58a42'

export const steel: Finish = { color: '#aab2b8', rough: 0.34, metal: 0.95 }
export const chrome: Finish = { color: '#dfe5e8', rough: 0.14, metal: 1 }
export const iron: Finish = { color: '#33393f', rough: 0.55, metal: 0.75 }
export const black: Finish = { color: '#121417', rough: 0.75, metal: 0.1 }
export const brass: Finish = { color: '#d9a441', rough: 0.28, metal: 1 }
export const hazard: Finish = { color: '#f0b323', rough: 0.45, metal: 0.05, wear: 0.4 }
export const bulb: Finish = { color: '#ffc673', rough: 0.4, metal: 0, glow: 2.2 }
export const copper: Finish = { color: COPPER, rough: 0.34, metal: 0.55, wear: 0.4 }
export const seam: Finish = { color: '#8c4a22', rough: 0.5, metal: 0.8 }
export const enamel = (color: string): Finish => ({ color, rough: 0.32, metal: 0.08, wear: 0.65 })

export const RED = '#cf3d22'
export const GREEN = '#17806f'
export const CREAM = '#e6d6b4'
export const GRAPHITE = '#3c444d'
export const BLUE = '#1457ff'

export const HALF = 0.31
export const once = <T>(make: () => T) => {
  let value: T | undefined
  return () => (value ??= make())
}

// ---------------------------------------------------------------- belts

const rubberSection: [number, number][] = [
  [-HALF, 0.2],
  [-HALF, BELT_Y - 0.012],
  // Split across the width, so the printed arrows stay sharp in corners.
  ...[-0.29, -0.145, 0, 0.145, 0.29].map((s): [number, number] => [s, BELT_Y]),
  [HALF, BELT_Y - 0.012],
  [HALF, 0.2],
]
export const rubber = {
  straight: once(() => sweep(rubberSection, 'straight', 1)),
  left: once(() => sweep(rubberSection, 'left', 20)),
  right: once(() => sweep(rubberSection, 'right', 20)),
}

const railSection = (side: number): [number, number][] => [
  [side - 0.035, 0.12],
  [side - 0.035, BELT_Y + 0.02],
  [side - 0.02, BELT_Y + 0.045],
  [side + 0.02, BELT_Y + 0.045],
  [side + 0.035, BELT_Y + 0.02],
  [side + 0.035, 0.12],
]
const rail: Finish = { color: '#b7c2c9', rough: 0.36, metal: 0.55 }

function leg(k: Kit, x: number, z: number, out: number) {
  k.box([0.07, 0.14, 0.05], iron, [x, 0.07, z], 0.01)
  k.cyl(0.055, 0.06, 0.025, iron, [x, 0.012, z], [0, 0, 0], 12)
  k.cyl(0.018, 0.018, 0.02, brass, [x, 0.24, z + out * 0.042], [Math.PI / 2, 0, 0], 8)
}

/** One side rail, on the +z side. The other side is the same mesh turned around. */
export const railSide = once(() => {
  const k = new Kit().add(sweep(railSection(0.36), 'straight', 1), rail)
  leg(k, 0, 0.36, 1)
  for (const x of [-0.3, 0.3]) k.cyl(0.014, 0.014, 0.018, chrome, [x, 0.24, 0.4], [Math.PI / 2, 0, 0], 8)
  return k.build()
})

export const railCurve = {
  left: once(() => curveRails('left')),
  right: once(() => curveRails('right')),
}
function curveRails(turn: 'left' | 'right') {
  const s = turn === 'left' ? 1 : -1
  const k = new Kit()
  k.add(sweep(railSection(0.36), turn, 10), rail).add(sweep(railSection(-0.36), turn, 10), rail)
  const r = 0.86
  k.box([0.07, 0.14, 0.07], iron, [0.5 - r * Math.SQRT1_2, 0.07, s * (-0.5 + r * Math.SQRT1_2)], 0.01, [0, (s * Math.PI) / 4, 0])
  return k.build()
}

/** Closes the end of a belt that nothing connects to. Sits at the back end. */
export const beltCap = once(() =>
  new Kit()
    .cyl(0.05, 0.05, HALF * 2, black, [-0.5, BELT_Y - 0.05, 0], [Math.PI / 2, 0, 0], 14)
    .cyl(0.022, 0.022, 0.76, chrome, [-0.5, BELT_Y - 0.05, 0], [Math.PI / 2, 0, 0], 10)
    .build(),
)

/** Bridges the gap where one belt feeds another from the +z side. */
export const beltSpur = once(() => {
  const k = new Kit().box([0.66, 0.03, 0.2], steel, [0, BELT_Y - 0.03, 0.41], 0.008)
  for (const z of [0.36, 0.42, 0.48]) k.cyl(0.018, 0.018, 0.6, chrome, [0, BELT_Y - 0.012, z], [0, 0, Math.PI / 2], 8)
  for (const x of [-0.355, 0.355]) k.box([0.05, 0.2, 0.2], rail, [x, 0.22, 0.42], 0.012)
  return k.build()
})

// ---------------------------------------------------------------- machines

export function plinth(k: Kit, length: number, color: Finish) {
  const mid = (length - 1) / 2
  k.box([length - 0.03, 0.1, 0.97], iron, [mid, 0.05, 0], 0.03)
  k.box([length - 0.07, 0.11, 0.91], color, [mid, 0.145, 0], 0.035)
}

export function bolts(k: Kit, spots: [number, number, number][]) {
  for (const p of spots) k.cyl(0.024, 0.028, 0.022, brass, p, [0, 0, 0], 6)
}

/** Yellow and black blocks along x. */
export function stripes(k: Kit, length: number, at: [number, number, number], h: number, d: number, light = hazard, deep = black) {
  const n = Math.round(length / 0.09)
  const w = length / n
  for (let i = 0; i < n; i++) {
    k.box([w * 1.01, h, d], i % 2 ? deep : light, [at[0] - length / 2 + w * (i + 0.5), at[1], at[2]], 0.004)
  }
}

export const pressBody = once(() => press(enamel(RED)))
/** The same press after thirty years: faded, rusty and patched. */
export const pressOld = once(() => press({ ...enamel('#8d5a44'), rough: 0.62, wear: 1 }, true))

function press(red: Finish, old = false) {
  const k = new Kit()
  if (old) {
    const rust: Finish = { color: '#7a3a17', rough: 0.95, metal: 0.1 }
    for (const [x, z, w, a] of [
      [0.2, 0.504, 0.2, 0.3],
      [-0.28, 0.504, 0.13, -0.5],
      [-0.1, -0.504, 0.24, 0.2],
    ]) {
      k.box([w, 0.1, 0.012], rust, [x, 1.15, z], 0.004, [0, 0, a])
    }
    // A plate that was meant to be a quick fix.
    k.box([0.3, 0.012, 0.22], steel, [0.26, 1.258, -0.24], 0.004, [0, 0.35, 0])
    for (const [x, z] of [
      [0.16, -0.28],
      [0.36, -0.2],
    ]) {
      k.cyl(0.02, 0.02, 0.02, brass, [x, 1.27, z], [0, 0, 0], 6)
    }
  }
  plinth(k, 1, red)
  for (const z of [-0.41, 0.41]) {
    k.box([0.96, 0.16, 0.1], red, [0, 0.27, z], 0.03)
    stripes(k, 0.42, [0, 0.355, z], 0.014, 0.075)
    for (const x of [-0.34, 0.34]) {
      k.cyl(0.044, 0.044, 0.72, chrome, [x, 0.7, z], [0, 0, 0], 16)
      k.cyl(0.072, 0.078, 0.07, iron, [x, 0.375, z], [0, 0, 0], 16)
      k.cyl(0.066, 0.066, 0.05, iron, [x, 1.0, z], [0, 0, 0], 16)
    }
  }
  k.box([0.9, 0.24, 1.0], red, [0, 1.13, 0], 0.07)
  k.box([0.62, 0.03, 0.72], iron, [0, 1.255, 0], 0.012)
  for (const z of [-0.502, 0.502]) stripes(k, 0.66, [0, 1.055, z], 0.05, 0.012)
  // Hydraulic cylinder with a cooling collar.
  k.lathe(
    [
      [0, 0],
      [0.17, 0],
      [0.17, 0.05],
      [0.145, 0.06],
      [0.145, 0.1],
      [0.165, 0.11],
      [0.165, 0.14],
      [0.145, 0.15],
      [0.145, 0.19],
      [0.12, 0.225],
      [0, 0.235],
    ],
    steel,
    [0, 1.265, 0],
  )
  k.tube(
    [
      [0.12, 1.42, 0.05],
      [0.26, 1.46, 0.16],
      [0.3, 1.34, 0.3],
      [0.3, 1.24, 0.34],
    ],
    0.02,
    black,
  )
  k.tube(
    [
      [-0.12, 1.42, -0.05],
      [-0.26, 1.46, -0.16],
      [-0.3, 1.34, -0.3],
      [-0.3, 1.24, -0.34],
    ],
    0.02,
    black,
  )
  // Pressure gauges, one on each open side.
  for (const s of [1, -1]) {
    k.cyl(0.075, 0.075, 0.03, brass, [0.24 * s, 1.17, 0.505 * s], [Math.PI / 2, 0, 0], 20)
    k.cyl(0.058, 0.058, 0.034, { color: '#f4efe2', rough: 0.4, metal: 0 }, [0.24 * s, 1.17, 0.507 * s], [Math.PI / 2, 0, 0], 20)
    k.box([0.008, 0.05, 0.004], enamel(RED), [0.24 * s + 0.01, 1.18, 0.526 * s], 0, [0, 0, -0.7])
  }
  k.lathe(
    [
      [0.03, 0],
      [0.036, 0.03],
      [0.03, 0.055],
      [0, 0.068],
    ],
    bulb,
    [-0.3, 1.265, 0.34],
  )
  bolts(k, [
    [0.38, 1.26, 0.42],
    [-0.38, 1.26, 0.42],
    [0.38, 1.26, -0.42],
    [-0.38, 1.26, -0.42],
  ])
  return k.build()
}

/** Origin at the striking face, so its height is the height of the part under it. */
export const pressRam = once(() => {
  const k = new Kit()
  k.box([0.5, 0.05, 0.54], { ...steel, rough: 0.25 }, [0, 0.025, 0], 0.012)
  k.box([0.58, 0.09, 0.62], iron, [0, 0.095, 0], 0.025)
  for (const z of [-0.313, 0.313]) stripes(k, 0.5, [0, 0.095, z], 0.05, 0.01)
  k.cyl(0.085, 0.085, 0.62, chrome, [0, 0.45, 0], [0, 0, 0], 20)
  return k.build()
})

export const painterBody = once(() => {
  const green = enamel(GREEN)
  const k = new Kit()
  plinth(k, 2, green)
  for (const z of [-0.41, 0.41]) k.box([1.96, 0.16, 0.1], green, [0.5, 0.27, z], 0.03)
  // The arch the parts pass under.
  const w = 0.49
  const shape = new THREE.Shape()
  shape.moveTo(-w, 0.2).lineTo(-w, 0.82)
  shape.absarc(-w + 0.22, 0.82, 0.22, Math.PI, Math.PI / 2, true)
  shape.lineTo(w - 0.22, 1.04)
  shape.absarc(w - 0.22, 0.82, 0.22, Math.PI / 2, 0, true)
  shape.lineTo(w, 0.2).lineTo(-w, 0.2)
  const hole = new THREE.Path()
  hole.moveTo(-0.36, 0.22).lineTo(0.36, 0.22).lineTo(0.36, 0.74)
  hole.absarc(0.24, 0.74, 0.12, 0, Math.PI / 2, false)
  hole.lineTo(-0.24, 0.86)
  hole.absarc(-0.24, 0.74, 0.12, Math.PI / 2, Math.PI, false)
  shape.holes.push(hole)
  const arch = (depth: number, f: Finish, x: number, s = 1) =>
    k.add(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelSize: 0.018,
        bevelThickness: 0.018,
        bevelSegments: 2,
        curveSegments: 8,
      }),
      f,
      [x - depth / 2, 0, 0],
      [0, Math.PI / 2, 0],
      [s, s === 1 ? 1 : 1.015, 1],
    )
  arch(0.44, green, 0.5)
  arch(0.05, { color: CREAM, rough: 0.4, metal: 0.05, wear: 0.3 }, 0.29, 1.012)
  arch(0.05, { color: CREAM, rough: 0.4, metal: 0.05, wear: 0.3 }, 0.71, 1.012)
  // Paint tank: the colour it sprays is the first thing you see.
  const paint: Finish = { color: BLUE, rough: 0.12, metal: 0, glow: 0.12 }
  k.cyl(0.19, 0.19, 0.04, steel, [0.5, 1.08, -0.14], [0, 0, 0], 28)
  k.cyl(0.165, 0.165, 0.26, paint, [0.5, 1.22, -0.14], [0, 0, 0], 28)
  k.lathe(
    [
      [0.19, 0],
      [0.19, 0.03],
      [0.15, 0.07],
      [0.05, 0.09],
      [0.05, 0.12],
      [0, 0.12],
    ],
    steel,
    [0.5, 1.35, -0.14],
    [0, 0, 0],
    28,
  )
  for (const a of [0.4, 2.5, 4.6])
    k.cyl(0.013, 0.013, 0.28, chrome, [0.5 + Math.cos(a) * 0.18, 1.22, -0.14 + Math.sin(a) * 0.18], [0, 0, 0], 8)
  k.tube(
    [
      [0.6, 1.12, -0.05],
      [0.78, 1.2, 0.05],
      [0.8, 1.1, 0.2],
      [0.68, 0.98, 0.3],
    ],
    0.026,
    black,
  )
  // Extractor fan housing.
  k.cyl(0.13, 0.14, 0.07, iron, [0.5, 1.075, 0.24], [0, 0, 0], 24)
  k.cyl(0.135, 0.135, 0.015, steel, [0.5, 1.112, 0.24], [0, 0, 0], 24)
  // Spray bars inside the arch.
  for (const z of [-0.33, 0.33]) k.cyl(0.02, 0.02, 0.5, steel, [0.5, 0.58, z], [0, 0, 0], 8)
  k.cyl(0.022, 0.022, 0.62, steel, [0.5, 0.835, 0], [Math.PI / 2, 0, 0], 8)
  for (const z of [-0.2, 0, 0.2]) k.cyl(0.018, 0.036, 0.05, brass, [0.5, 0.8, z], [0, 0, 0], 10)
  k.lathe(
    [
      [0.03, 0],
      [0.036, 0.03],
      [0.03, 0.055],
      [0, 0.068],
    ],
    bulb,
    [0.5, 1.05, 0.42],
  )
  bolts(k, [
    [-0.42, 0.352, 0.41],
    [1.42, 0.352, 0.41],
    [-0.42, 0.352, -0.41],
    [1.42, 0.352, -0.41],
  ])
  // Drips that say "paint shop".
  k.box([0.05, 0.13, 0.012], paint, [0.44, 0.93, 0.503], 0.005)
  k.box([0.035, 0.08, 0.012], paint, [0.54, 0.95, 0.503], 0.005)
  return k.build()
})

export const painterFan = once(() => {
  const k = new Kit()
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    k.box([0.1, 0.008, 0.045], black, [Math.cos(a) * 0.065, 0, Math.sin(a) * 0.065], 0, [0.5, -a, 0])
  }
  return k.cyl(0.026, 0.026, 0.02, brass, [0, 0.004, 0], [0, 0, 0], 12).build()
})

export const sourceBody = once(() => {
  const cream = enamel(CREAM)
  const k = new Kit()
  plinth(k, 1, cream)
  k.box([0.93, 0.09, 0.93], iron, [0, 0.245, 0], 0.02)
  // An arrow on every side: parts can leave in any direction.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    const put = (x: number, z: number): [number, number, number] => [x * c + z * s, 0.293, -x * s + z * c]
    k.box([0.13, 0.01, 0.035], hazard, put(0.4, 0.035), 0, [0, a + 0.75, 0])
    k.box([0.13, 0.01, 0.035], hazard, put(0.4, -0.035), 0, [0, a - 0.75, 0])
  }
  for (const x of [-0.39, 0.39]) {
    for (const z of [-0.39, 0.39]) {
      k.box([0.13, 0.46, 0.13], cream, [x, 0.46, z], 0.035)
      k.box([0.15, 0.05, 0.15], iron, [x, 0.32, z], 0.012)
    }
  }
  k.box([0.94, 0.05, 0.94], iron, [0, 0.685, 0], 0.015)
  // An open magazine with a thick, worn rim.
  for (const s of [-1, 1]) {
    k.box([0.98, 0.24, 0.07], cream, [0, 0.8, s * 0.455], 0.028)
    k.box([0.07, 0.24, 0.98], cream, [s * 0.455, 0.8, 0], 0.028)
    stripes(k, 0.6, [0, 0.735, s * 0.4925], 0.045, 0.01)
  }
  k.lathe(
    [
      [0.03, 0],
      [0.036, 0.03],
      [0.03, 0.055],
      [0, 0.068],
    ],
    bulb,
    [0.455, 0.915, 0.455],
  )
  return k.build()
})

/** What waits in the source's magazine, so the player sees what the line starts from. */
export const sourceStock = {
  sheet: once(() => {
    const k = new Kit()
    const tilt = [0.05, -0.12, 0.2, -0.04, 0.14, -0.22]
    tilt.forEach((a, i) =>
      k.box(
        [0.5, 0.045, 0.5],
        i % 2 ? { ...copper, color: '#e07a38' } : copper,
        [Math.sin(i * 2.3) * 0.07, 0.735 + i * 0.042, Math.cos(i * 1.7) * 0.07],
        0.014,
        [0, a * 2, 0],
      ),
    )
    return k.build()
  }),
  box: once(() => {
    const k = new Kit()
    for (const [x, z, a] of [
      [-0.2, -0.19, 0.1],
      [0.2, -0.2, -0.08],
      [-0.19, 0.2, -0.05],
      [0.2, 0.19, 0.12],
    ]) {
      k.box([0.36, 0.26, 0.36], copper, [x, 0.84, z], 0.035, [0, a, 0])
      k.box([0.375, 0.05, 0.375], copper, [x, 0.94, z], 0.02, [0, a, 0])
      k.box([0.14, 0.02, 0.04], seam, [x, 0.975, z], 0.006, [0, a, 0])
    }
    return k.build()
  }),
}

export const dockBody = once(() => hatch(enamel(GRAPHITE), hazard, black))

const chalk: Finish = { color: '#e9e4d8', rough: 0.5, metal: 0.05, wear: 0.3 }
/** The scrap bin: the same hatch, but striped red and white and half full of broken parts. */
export const binBody = once(() => {
  const k = new Kit()
  const bits: [number, number, number, number][] = [
    [-0.12, -0.1, 0.3, 0.4],
    [0.14, 0.08, 0.24, 1.1],
    [-0.05, 0.16, 0.2, 2],
    [0.12, -0.14, 0.22, 0.1],
    [-0.17, 0.05, 0.18, 1.6],
    [0.02, -0.02, 0.26, 0.8],
  ]
  bits.forEach(([x, z, w, a], i) =>
    k.box([w, 0.05, w * 0.7], i % 3 === 1 ? { ...copper, color: '#8a5a3c' } : copper, [x, 0.14 + i * 0.012, z], 0.01, [
      0.3 * Math.sin(i * 2),
      a,
      0.35 * Math.cos(i * 3),
    ]),
  )
  return hatch(enamel('#6b2f22'), chalk, enamel(RED), k)
})

function hatch(gray: Finish, light: Finish, deep: Finish, k = new Kit()) {
  k.box([0.97, 0.1, 0.97], iron, [0, 0.05, 0], 0.03)
  // A frame around the hatch, so parts visibly drop below the floor.
  for (const s of [-1, 1]) {
    k.box([0.94, 0.19, 0.17], gray, [0, 0.195, s * 0.385], 0.03)
    k.box([0.17, 0.19, 0.62], gray, [s * 0.385, 0.195, 0], 0.03)
    stripes(k, 0.6, [0, 0.292, s * 0.335], 0.012, 0.06, light, deep)
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) k.box([0.06, 0.012, 0.087], i % 2 ? deep : light, [s * 0.335, 0.292, -0.26 + i * 0.0867], 0.004)
  }
  k.box([0.6, 0.02, 0.6], { ...black, rough: 1 }, [0, 0.105, 0], 0.002)
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.42, 0.42]) {
      k.cyl(0.075, 0.085, 0.03, iron, [x, 0.3, z], [0, 0, 0], 18)
      k.lathe(
        [
          [0, 0],
          [0.06, 0],
          [0.06, 0.12],
          [0.045, 0.155],
          [0, 0.165],
        ],
        light,
        [x, 0.3, z],
        [0, 0, 0],
        18,
      )
      k.cyl(0.0615, 0.0615, 0.035, deep, [x, 0.375, z], [0, 0, 0], 18)
    }
  }
  return k.build()
}

/** The counter board behind the dock. Turned toward the camera. */
export const dockSign = once(() => {
  const k = new Kit()
  for (const x of [-0.3, 0.3]) k.cyl(0.024, 0.024, 0.9, chrome, [x, 0.72, 0], [0, 0, 0], 10)
  k.box([0.98, 0.44, 0.09], enamel(GRAPHITE), [0, 1.24, 0], 0.045)
  k.box([0.88, 0.34, 0.02], { ...black, rough: 0.5 }, [0, 1.24, 0.045], 0.01)
  for (const x of [-0.44, 0.44]) k.cyl(0.016, 0.016, 0.012, brass, [x, 1.42, 0.047], [Math.PI / 2, 0, 0], 8)
  return k.build()
})

// ---------------------------------------------------------------- parts

// For parts, `glow` is not light: it marks how much of the paint colour a face keeps.
const partCopper: Finish = { ...copper, glow: 1 }
const partSeam: Finish = { ...seam, glow: 0.1 }

export const sheet = once(() =>
  new Kit()
    .box([0.47, SHEET_H, 0.47], partCopper, [0, SHEET_H / 2, 0], 0.03)
    .box([0.33, 0.012, 0.33], { ...partCopper, color: '#e27c39' }, [0, SHEET_H + 0.002, 0], 0.004)
    .build(),
)

export const box = once(() => {
  const k = new Kit()
  const h = BOX_H
  k.box([BOX, h, BOX], partCopper, [0, h / 2, 0], 0.05)
  k.box([BOX + 0.022, 0.07, BOX + 0.022], partCopper, [0, h - 0.045, 0], 0.028)
  k.box([BOX + 0.006, 0.02, BOX + 0.006], partSeam, [0, h - 0.09, 0], 0.006)
  k.box([0.17, 0.028, 0.05], partCopper, [0, h + 0.012, 0], 0.012)
  for (const s of [-1, 1]) {
    k.box([0.24, 0.11, 0.012], partSeam, [0, 0.12, s * (BOX / 2)], 0.004)
    k.box([0.012, 0.11, 0.24], partSeam, [s * (BOX / 2), 0.12, 0], 0.004)
  }
  return k.build()
})
