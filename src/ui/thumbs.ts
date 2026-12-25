import { useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { kitMaterial, beltMaterial } from '../scene/kit'
import * as M from '../scene/models'

type Thumbs = Partial<Record<'belt' | 'press' | 'painter', string>>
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
        new Float32Array(n * 2).map((_, i) => (i % 2 ? 1 : 0)),
        2,
      ),
    )
    const mesh = new THREE.Mesh(g, belt)
    mesh.position.x = x
    return mesh
  }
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
