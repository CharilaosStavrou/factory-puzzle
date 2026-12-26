import { useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { beltMaterial, kitMaterial, partMaterial } from '../scene/kit'
import * as X from '../scene/machines'
import * as M from '../scene/models'
import type { PartKind, PieceType } from '../sim/types'

type Thumbs = Partial<Record<PieceType, string>>
let thumbs: Thumbs = {}
const listeners = new Set<() => void>()

export const useThumbs = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    () => thumbs,
  )

const PX = 224
/** Pictures of the goods for the share card, by kind. */
const goods: Record<string, HTMLCanvasElement> = {}

/** One picture of what was ordered. With two orders, the first one is shown. */
export const heroShot = (wants: PartKind[]) => goods[kindKey(wants[0])] ?? null
const kindKey = (k: PartKind) => `${k.shape} ${k.paint} ${k.lid ?? ''}`

/** Photographs the real machines for the tray, so the buttons always match the models. */
export function shootThumbs(gl: THREE.WebGLRenderer, environment: THREE.Texture | null) {
  const canvas = gl.domElement
  const ratio = gl.getPixelRatio()
  // On a small or coarse canvas the photo is taken smaller and scaled up.
  const px = Math.min(PX, canvas.width, canvas.height)
  const css = px / ratio
  const scene = new THREE.Scene()
  scene.environment = environment
  scene.environmentIntensity = 0.9
  const sun = new THREE.DirectionalLight('#ffe2bd', 3.4)
  sun.position.set(-3, 5, 4)
  scene.add(sun, new THREE.HemisphereLight('#c4d6ea', '#4a3324', 1.1))
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30)
  const kit = kitMaterial()
  const belt = beltMaterial()

  const solid = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, yaw = 0) => {
    const mesh = new THREE.Mesh(g, kit)
    mesh.position.set(x, y, z)
    mesh.rotation.y = yaw
    return mesh
  }
  const rubber = (x = 0) => {
    const g = M.rubber.straight().clone()
    const n = g.attributes.position.count
    g.setAttribute(
      'iScroll',
      new THREE.BufferAttribute(
        new Float32Array(n * 4).map((_, i) => (i % 4 === 1 ? 1 : 0)),
        4,
      ),
    )
    const mesh = new THREE.Mesh(g, belt)
    mesh.position.x = x
    return mesh
  }
  const link = (x: number, y: number, angle: number, length: number) => {
    const mesh = solid(X.armLink(), x, y)
    mesh.rotation.set(0, 0, angle)
    mesh.scale.x = length
    return mesh
  }
  const arm = () => [
    solid(X.armBase()),
    solid(X.armTurret()),
    link(0, X.SHOULDER, 1.25, 0.66),
    solid(X.armJoint(), 0.21, 1.13),
    link(0.21, 1.13, -0.62, 0.6),
    solid(X.armGrip(), 0.7, 0.6),
  ]
  const shelf = () =>
    [0, 1, 2, 3].map((i) => {
      const box = solid(M.box(), i % 2 ? -0.2 : 0.2, M.BELT_Y + Math.floor(i / 2) * X.SHELF)
      box.scale.setScalar(0.72)
      return box
    })
  const shots: [keyof Thumbs, THREE.Object3D[], number, number, number][] = [
    [
      'belt',
      [rubber(), solid(M.railSide()), solid(M.railSide(), 0, 0, 0, Math.PI), solid(M.beltCap()), solid(M.beltCap(), 0, 0, 0, Math.PI)],
      0,
      0.2,
      3.5,
    ],
    ['press', [rubber(), solid(M.pressBody()), solid(M.pressRam(), 0, 0.78)], 0, 0.72, 4.9],
    ['painter', [rubber(), rubber(1), solid(M.painterBody())], 0.5, 0.6, 6],
    ['arm', arm(), 0.12, 0.62, 5],
    ['buffer', [solid(X.bufferBody()), ...shelf()], 0, 0.7, 4.9],
    [
      'assembler',
      [solid(X.assemblerBody()), solid(X.assemblerHead(), 0, 0.88), solid(M.box(), 0, M.BELT_Y), solid(M.sheet(), 0, 0.81)],
      0,
      0.66,
      4.8,
    ],
    ['scanner', [rubber(), solid(X.scannerBody()), solid(X.scannerBeam(), 0.12, M.BELT_Y)], 0, 0.6, 4.7],
    ['sorter', [solid(X.sorterBody()), solid(X.sorterTable())], 0, 0.5, 4.3],
    ['source', [solid(M.sourceBody()), solid(M.sourceStock.sheet())], 0, 0.55, 4.7],
    ['dock', [solid(M.dockBody())], 0, 0.2, 4],
    ['bin', [solid(M.binBody())], 0, 0.25, 4],
  ]

  const viewport = gl.getViewport(new THREE.Vector4())
  const target = gl.getRenderTarget()
  const { autoClear } = gl
  const color = gl.getClearColor(new THREE.Color())
  const alpha = gl.getClearAlpha()
  gl.setRenderTarget(null)
  gl.autoClear = true
  gl.setClearColor(0, 0)
  gl.setViewport(0, 0, css, css)
  gl.setScissor(0, 0, css, css)
  gl.setScissorTest(true)

  const next: Thumbs = {}
  for (const [name, meshes, x, y, dist] of shots) {
    scene.add(...meshes)
    cam.position.set(x - dist * 0.42, y + dist * 0.52, dist * 0.74)
    cam.lookAt(x, y, 0)
    gl.render(scene, cam)
    const out = document.createElement('canvas')
    out.width = out.height = PX
    out.getContext('2d')!.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, PX, PX)
    next[name] = out.toDataURL('image/png')
    scene.remove(...meshes)
  }

  // The goods for the share card. A small still life of what the order asks for.
  const paint = partMaterial()
  const kinds: PartKind[] = [
    { shape: 'box', paint: 'none' },
    { shape: 'box', paint: 'blue' },
    { shape: 'crate', paint: 'none', lid: 'none' },
    { shape: 'crate', paint: 'blue', lid: 'blue' },
    { shape: 'crate', paint: 'none', lid: 'blue' },
    { shape: 'crate', paint: 'blue', lid: 'none' },
  ]
  const big = Math.min(560, canvas.width, canvas.height)
  gl.setViewport(0, 0, big / ratio, big / ratio)
  gl.setScissor(0, 0, big / ratio, big / ratio)
  for (const kind of kinds) {
    const color = new THREE.Color(M.BLUE)
    const piece = (geometry: THREE.BufferGeometry, y: number, coat = kind.paint) => {
      const g = geometry.clone()
      const n = g.attributes.position.count
      // Everything right of the paint line is wet, so far left means painted all over.
      const line = coat === 'blue' ? -9 : 9
      g.setAttribute(
        'iPaint',
        new THREE.BufferAttribute(
          new Float32Array(n * 4).map((_, i) => [color.r, color.g, color.b, line][i % 4]),
          4,
        ),
      )
      const mesh = new THREE.Mesh(g, paint)
      mesh.position.y = y
      return mesh
    }
    const one = (x: number, y: number, z: number, yaw: number) => {
      const group = new THREE.Group()
      group.add(piece(M.box(), 0))
      if (kind.shape === 'crate') group.add(piece(M.sheet(), M.BOX_H, kind.lid), solid(X.straps()))
      group.position.set(x, y, z)
      group.rotation.y = yaw
      return group
    }
    const height = M.BOX_H + (kind.shape === 'crate' ? M.SHEET_H : 0)
    const pile = [one(-0.27, 0, 0, 0.12), one(0.28, 0, 0.05, -0.2), one(0.02, height, 0, 0.5)]
    scene.add(...pile)
    cam.position.set(-0.9, 1.55, 2.6)
    cam.lookAt(0, 0.34, 0)
    gl.render(scene, cam)
    const out = document.createElement('canvas')
    out.width = out.height = big
    out.getContext('2d')!.drawImage(canvas, 0, canvas.height - big, big, big, 0, 0, big, big)
    goods[kindKey(kind)] = out
    scene.remove(...pile)
    pile.forEach((p) => p.traverse((m) => m instanceof THREE.Mesh && m.material === paint && m.geometry.dispose()))
  }
  paint.dispose()

  gl.setScissorTest(false)
  gl.setViewport(viewport)
  gl.setClearColor(color, alpha)
  gl.autoClear = autoClear
  gl.setRenderTarget(target)
  kit.dispose()
  belt.dispose()
  thumbs = next
  listeners.forEach((fn) => fn())
}
