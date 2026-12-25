import { Kit, type Finish } from './kit'
import { BELT_Y, black, bolts, brass, bulb, chrome, copper, BLUE, enamel, HALF, hazard, iron, once, plinth, steel, stripes } from './models'

export const PLUM = '#7d3a63'
export const YELLOW = '#f0ae1a'
export const OLIVE = '#75803a'
export const WHITE = '#e3e4dc'
export const SKY = '#86adc2'
const beam: Finish = { color: '#4fe3ff', rough: 0.3, metal: 0, glow: 2.4 }

/** A short steel lip where belts dock on, on the +x side and turned around for the others. */
function lips(k: Kit, sides: number[]) {
  for (const q of sides) {
    const a = (q * Math.PI) / 2
    const at = (x: number, z: number): [number, number, number] => [
      x * Math.cos(a) + z * Math.sin(a),
      BELT_Y - 0.03,
      -x * Math.sin(a) + z * Math.cos(a),
    ]
    k.box([0.16, 0.04, HALF * 2], steel, at(0.41, 0), 0.01, [0, a, 0])
    for (const x of [0.37, 0.44]) k.cyl(0.016, 0.016, HALF * 1.9, chrome, [at(x, 0)[0], BELT_Y - 0.01, at(x, 0)[2]], [Math.PI / 2, 0, a], 8)
  }
}

// ---------------------------------------------------------------- robot arm

export const SHOULDER = 0.5
const armPaint = enamel(YELLOW)

export const armBase = once(() => {
  const k = new Kit()
  k.box([0.86, 0.07, 0.86], iron, [0, 0.035, 0], 0.025)
  stripes(k, 0.7, [0, 0.074, 0.36], 0.012, 0.07)
  stripes(k, 0.7, [0, 0.074, -0.36], 0.012, 0.07)
  k.lathe(
    [
      [0, 0],
      [0.3, 0],
      [0.3, 0.05],
      [0.24, 0.12],
      [0.22, 0.2],
      [0, 0.2],
    ],
    armPaint,
    [0, 0.07, 0],
    [0, 0, 0],
    32,
  )
  bolts(k, [
    [0.33, 0.075, 0.2],
    [0.33, 0.075, -0.2],
    [-0.33, 0.075, 0.2],
    [-0.33, 0.075, -0.2],
  ])
  return k.build()
})

/** Turns with the arm. Faces +x. */
export const armTurret = once(() => {
  const k = new Kit()
  k.cyl(0.2, 0.22, 0.08, iron, [0, 0.31, 0], [0, 0, 0], 28)
  for (const z of [-0.12, 0.12]) k.box([0.24, 0.32, 0.06], armPaint, [0, 0.46, z], 0.03)
  k.cyl(0.075, 0.075, 0.34, black, [0, SHOULDER, 0], [Math.PI / 2, 0, 0], 20)
  k.cyl(0.05, 0.05, 0.36, brass, [0, SHOULDER, 0], [Math.PI / 2, 0, 0], 12)
  k.box([0.16, 0.14, 0.18], iron, [-0.16, 0.42, 0], 0.025)
  return k.build()
})

/** One link, from the origin to x = 1. The renderer stretches it to the length it needs. */
export const armLink = once(() => {
  const k = new Kit()
  k.box([0.98, 0.13, 0.13], armPaint, [0.5, 0, 0], 0.04)
  k.box([0.6, 0.02, 0.09], black, [0.5, 0.068, 0], 0.006)
  k.box([0.6, 0.02, 0.09], black, [0.5, -0.068, 0], 0.006)
  return k.build()
})

export const armJoint = once(() =>
  new Kit()
    .cyl(0.085, 0.085, 0.2, black, [0, 0, 0], [Math.PI / 2, 0, 0], 20)
    .cyl(0.055, 0.055, 0.215, brass, [0, 0, 0], [Math.PI / 2, 0, 0], 12)
    .build(),
)

/** A suction gripper. Origin at the face that touches the part. */
export const armGrip = once(() => {
  const k = new Kit()
  k.cyl(0.035, 0.035, 0.12, chrome, [0, 0.13, 0], [0, 0, 0], 12)
  k.box([0.26, 0.04, 0.26], iron, [0, 0.06, 0], 0.012)
  for (const x of [-0.08, 0.08]) for (const z of [-0.08, 0.08]) k.cyl(0.026, 0.042, 0.04, black, [x, 0.02, z], [0, 0, 0], 12)
  return k.build()
})

// ---------------------------------------------------------------- buffer

/** Heights of the three shelves. Two parts stand on each. */
export const SHELF = 0.31

export const bufferBody = once(() => {
  const olive = enamel(OLIVE)
  const k = new Kit()
  plinth(k, 1, olive)
  k.box([0.94, 0.07, 0.86], iron, [0, BELT_Y - 0.045, 0], 0.012)
  for (const x of [-0.43, 0.43]) for (const z of [-0.41, 0.41]) k.box([0.07, 1.12, 0.07], olive, [x, 0.72, z], 0.02)
  for (let i = 1; i < 3; i++) {
    const y = BELT_Y + i * SHELF
    for (const z of [-0.41, 0.41]) k.box([0.86, 0.022, 0.022], steel, [0, y - 0.024, z], 0.006)
    for (const x of [-0.33, -0.07, 0.07, 0.33]) k.cyl(0.008, 0.008, 0.8, chrome, [x, y - 0.014, 0], [Math.PI / 2, 0, 0], 8)
  }
  for (const z of [-0.41, 0.41]) k.box([0.94, 0.09, 0.08], olive, [0, 1.27, z], 0.025)
  for (const x of [-0.43, 0.43]) k.box([0.08, 0.09, 0.86], olive, [x, 1.27, 0], 0.025)
  // Six pegs, one for each place.
  for (let i = 0; i < 6; i++) k.cyl(0.026, 0.026, 0.02, i % 2 ? brass : hazard, [-0.3 + i * 0.12, 1.27, 0.455], [Math.PI / 2, 0, 0], 12)
  k.lathe(
    [
      [0.03, 0],
      [0.036, 0.03],
      [0.03, 0.055],
      [0, 0.068],
    ],
    bulb,
    [0.43, 1.31, 0.41],
  )
  return k.build()
})

// ---------------------------------------------------------------- assembler

export const assemblerBody = once(() => {
  const plum = enamel(PLUM)
  const k = new Kit()
  plinth(k, 1, plum)
  lips(k, [0, 1, 2, 3])
  k.cyl(0.33, 0.34, 0.05, iron, [0, BELT_Y - 0.03, 0], [0, 0, 0], 36)
  k.cyl(0.29, 0.29, 0.012, steel, [0, BELT_Y - 0.004, 0], [0, 0, 0], 36)
  for (const x of [-0.41, 0.41]) {
    for (const z of [-0.41, 0.41]) {
      k.box([0.12, 0.2, 0.12], plum, [x, 0.27, z], 0.03)
      k.cyl(0.036, 0.036, 0.75, chrome, [x, 0.72, z], [0, 0, 0], 14)
    }
  }
  // An open ring, so the joining can be watched from above.
  for (const s of [-1, 1]) {
    k.box([0.98, 0.15, 0.16], plum, [0, 1.13, s * 0.41], 0.05)
    k.box([0.16, 0.15, 0.7], plum, [s * 0.41, 1.13, 0], 0.05)
    k.box([0.1, 0.05, 0.72], iron, [0, 1.17, 0], 0.012, [0, (s * Math.PI) / 4, 0])
  }
  k.lathe(
    [
      [0, 0],
      [0.13, 0],
      [0.13, 0.12],
      [0.1, 0.16],
      [0, 0.17],
    ],
    steel,
    [0, 1.18, 0],
  )
  k.lathe(
    [
      [0.03, 0],
      [0.036, 0.03],
      [0.03, 0.055],
      [0, 0.068],
    ],
    bulb,
    [0.41, 1.2, 0.41],
  )
  // Box plus lid: what this machine does, as a small badge on two sides.
  for (const s of [1, -1]) {
    k.box([0.34, 0.1, 0.012], black, [0, 1.13, s * 0.494], 0.004)
    k.box([0.07, 0.05, 0.014], copper, [-0.1 * s, 1.122, s * 0.498], 0.004)
    k.box([0.08, 0.014, 0.014], copper, [-0.1 * s, 1.165, s * 0.498], 0.003)
    k.box([0.05, 0.012, 0.014], brass, [0.03 * s, 1.13, s * 0.498], 0.002)
    k.box([0.012, 0.05, 0.014], brass, [0.03 * s, 1.13, s * 0.498], 0.002)
  }
  return k.build()
})

/** Holds the lid and pushes it down. Origin at the suction face. */
export const assemblerHead = once(() => {
  const k = new Kit()
  k.box([0.34, 0.035, 0.34], iron, [0, 0.04, 0], 0.01)
  for (const x of [-0.1, 0.1]) for (const z of [-0.1, 0.1]) k.cyl(0.03, 0.05, 0.03, black, [x, 0.012, z], [0, 0, 0], 12)
  k.cyl(0.05, 0.05, 0.62, chrome, [0, 0.36, 0], [0, 0, 0], 16)
  return k.build()
})

// ---------------------------------------------------------------- scanner

export const scannerBody = once(() => {
  const white = enamel(WHITE)
  const k = new Kit()
  plinth(k, 1, white)
  lips(k, [1, 3])
  k.box([0.98, 0.05, HALF * 2 + 0.04], iron, [0, BELT_Y - 0.05, 0], 0.01)
  // A gate the parts pass under, with a camera on top.
  for (const z of [-0.42, 0.42]) {
    k.box([0.15, 0.72, 0.12], white, [0.26, 0.56, z], 0.035)
    k.box([0.15, 0.72, 0.12], white, [-0.26, 0.56, z], 0.035)
  }
  k.box([0.72, 0.14, 0.98], white, [0, 0.96, 0], 0.05)
  k.box([0.34, 0.16, 0.3], black, [0, 1.09, -0.04], 0.03)
  k.cyl(0.09, 0.1, 0.05, steel, [0, 1.19, -0.04], [0, 0, 0], 24)
  k.cyl(0.055, 0.055, 0.056, beam, [0, 1.19, -0.04], [0, 0, 0], 20)
  for (const x of [-0.361, 0.361]) k.box([0.012, 0.03, 0.62], beam, [x, 0.93, 0], 0.004)
  for (const z of [-0.36, 0.36]) k.box([0.42, 0.02, 0.02], beam, [0, 0.885, z], 0.004)
  k.tube(
    [
      [0.1, 1.1, 0.1],
      [0.16, 1.18, 0.26],
      [0.14, 1.06, 0.4],
      [0.14, 0.9, 0.47],
    ],
    0.018,
    black,
  )
  bolts(k, [
    [0.3, 1.032, 0.42],
    [-0.3, 1.032, 0.42],
    [0.3, 1.032, -0.42],
    [-0.3, 1.032, -0.42],
  ])
  return k.build()
})

/** A sheet of light that sweeps across the part. */
export const scannerBeam = once(() => new Kit().box([0.012, 0.5, 0.6], beam, [0, 0.25, 0], 0).build())

// ---------------------------------------------------------------- sorter

export const sorterBody = once(() => {
  const sky = enamel(SKY)
  const k = new Kit()
  plinth(k, 1, sky)
  lips(k, [0, 1, 2, 3])
  for (const x of [-0.41, 0.41]) {
    for (const z of [-0.41, 0.41]) {
      k.box([0.13, 0.2, 0.13], sky, [x, 0.3, z], 0.035)
      k.cyl(0.05, 0.05, 0.03, brass, [x, 0.41, z], [0, 0, 0], 16)
    }
  }
  k.cyl(0.35, 0.36, 0.06, iron, [0, BELT_Y - 0.045, 0], [0, 0, 0], 40)
  // A mast with a mirror that looks down on the parts.
  k.tube(
    [
      [-0.41, 0.4, -0.41],
      [-0.41, 0.95, -0.41],
      [-0.34, 1.12, -0.34],
      [-0.2, 1.14, -0.2],
    ],
    0.024,
    black,
  )
  k.box([0.17, 0.1, 0.17], black, [-0.16, 1.11, -0.16], 0.025, [0, Math.PI / 4, 0])
  k.cyl(0.045, 0.05, 0.03, beam, [-0.14, 1.05, -0.14], [0, 0, 0], 16)
  return k.build()
})

/** Turns toward the outlet. Faces +x. */
export const sorterTable = once(() => {
  const k = new Kit()
  k.cyl(0.32, 0.32, 0.03, steel, [0, BELT_Y - 0.016, 0], [0, 0, 0], 40)
  for (let i = -2; i <= 2; i++) k.cyl(0.016, 0.016, 0.5 - Math.abs(i) * 0.06, chrome, [i * 0.11, BELT_Y - 0.004, 0], [Math.PI / 2, 0, 0], 8)
  k.box([0.22, 0.008, 0.05], hazard, [0.13, BELT_Y + 0.012, 0.07], 0.002, [0, 0.72, 0])
  k.box([0.22, 0.008, 0.05], hazard, [0.13, BELT_Y + 0.012, -0.07], 0.002, [0, -0.72, 0])
  return k.build()
})

/** What goes straight on, shown as a small model on the front edge. */
export const sorterBadge = {
  blue: once(() => badge({ color: BLUE, rough: 0.2, metal: 0, glow: 0.1 })),
  box: once(() => badge(copper)),
}
function badge(f: Finish) {
  const k = new Kit()
  k.cyl(0.018, 0.018, 0.3, chrome, [0.41, 0.52, 0.41], [0, 0, 0], 10)
  k.box([0.15, 0.12, 0.15], f, [0.41, 0.72, 0.41], 0.02)
  k.box([0.16, 0.03, 0.16], f, [0.41, 0.775, 0.41], 0.01)
  k.cyl(0.085, 0.085, 0.02, black, [0.41, 0.655, 0.41], [0, 0, 0], 20)
  return k.build()
}

// ---------------------------------------------------------------- parts

/** Two brass straps that mark a closed crate. */
export const straps = once(() => {
  const k = new Kit()
  for (const x of [-0.12, 0.12]) {
    k.box([0.04, 0.012, 0.485], brass, [x, 0.42, 0], 0.003)
    for (const s of [-1, 1]) k.box([0.04, 0.4, 0.012], brass, [x, 0.215, s * 0.24], 0.003)
  }
  return k.build()
})

/** A jagged crack across the top and down one side. Origin on the top face. */
export const crack = once(() => {
  const k = new Kit()
  const ink: Finish = { color: '#0c0705', rough: 1, metal: 0 }
  const path: [number, number][] = [
    [-0.2, -0.06],
    [-0.1, 0.05],
    [-0.03, -0.05],
    [0.05, 0.07],
    [0.12, -0.02],
    [0.2, 0.08],
  ]
  for (let i = 0; i < path.length - 1; i++) {
    const [[x0, z0], [x1, z1]] = [path[i], path[i + 1]]
    k.box([Math.hypot(x1 - x0, z1 - z0) + 0.02, 0.008, 0.034], ink, [(x0 + x1) / 2, 0.012, (z0 + z1) / 2], 0, [
      0,
      -Math.atan2(z1 - z0, x1 - x0),
      0,
    ])
  }
  k.box([0.1, 0.008, 0.024], ink, [0.02, 0.012, 0.12], 0, [0, -1.1, 0])
  k.box([0.09, 0.008, 0.022], ink, [-0.09, 0.012, -0.03], 0, [0, 0.9, 0])
  return k.build()
})

/** Closes the hatch of a dock while the truck is away. */
export const shutter = once(() => {
  const k = new Kit()
  k.box([0.6, 0.02, 0.3], steel, [0, BELT_Y - 0.02, 0.15], 0.004)
  for (let i = 0; i < 4; i++) k.box([0.6, 0.012, 0.02], iron, [0, BELT_Y - 0.006, 0.05 + i * 0.07], 0.004)
  return k.build()
})

/** One tile of aisle: hatched floor that must stay clear. */
export function aislePad(k: Kit, x: number, z: number, open: [boolean, boolean, boolean, boolean]) {
  const floor: Finish = { color: '#4a4a42', rough: 0.85, metal: 0.05 }
  const line: Finish = { color: '#d9a21f', rough: 0.7, metal: 0.05 }
  k.box([1, 0.05, 1], floor, [x, -0.028, z], 0.004)
  for (const d of [-0.5, 0, 0.5]) {
    // Diagonal stripes, cut to the tile.
    const mid = -d / 2
    k.box([(1 - Math.abs(d)) * Math.SQRT2, 0.004, 0.08], { ...line, color: '#8f7429' }, [x + d + mid, 0, z - mid], 0, [0, Math.PI / 4, 0])
  }
  // Lines only where the aisle ends, so several tiles read as one walkway.
  const at: [number, number, number, number][] = [
    [0.45, 0, 0.08, 1],
    [0, 0.45, 1, 0.08],
    [-0.45, 0, 0.08, 1],
    [0, -0.45, 1, 0.08],
  ]
  at.forEach(([dx, dz, w, d], i) => {
    if (open[i]) k.box([w, 0.008, d], line, [x + dx, 0.002, z + dz], 0)
  })
}
