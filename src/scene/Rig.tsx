import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { buildingOf, levelOf, useGame } from '../store/game'
import { MARGIN } from './props'
import { SIGN, view, worldX, worldZ } from './space'

/** What the player did to the camera, on top of the automatic framing. */
export const camera = {
  zoom: 1,
  panX: 0,
  panZ: 0,
  shake: 0,
  reset() {
    this.zoom = 1
    this.panX = this.panZ = 0
  },
  zoomBy(f: number) {
    this.zoom = THREE.MathUtils.clamp(this.zoom * f, 0.75, 2.6)
    this.clamp()
  },
  pan(dx: number, dz: number) {
    this.panX += dx
    this.panZ += dz
    this.clamp()
  },
  clamp() {
    // The further in, the further the view may travel. Zoomed out it always comes back to the board.
    const reach = Math.max(0.35, this.zoom - 0.6)
    const x = (view.board.cols / 2) * reach
    const z = (view.board.rows / 2) * reach
    this.panX = THREE.MathUtils.clamp(this.panX, -x, x)
    this.panZ = THREE.MathUtils.clamp(this.panZ, -z, z)
  },
}

const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const v = new THREE.Vector3()
const LOOK = new THREE.Vector3()

/** Frames the whole board inside the part of the screen that no panel covers. */
export function Rig() {
  const cam = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const canvas = useThree((s) => s.gl.domElement)
  const size = useThree((s) => s.size)
  const scene = useThree((s) => s.scene)
  const level = useGame(levelOf)
  const building = useGame(buildingOf)
  const now = useRef({ dist: 0, x: 0, z: 0, ox: 0, oy: 0, level: '', wide: 0 })
  const time = useRef(0)

  view.portrait = size.width < size.height * 0.92
  view.board = level.board

  useEffect(() => {
    view.camera = cam
    view.canvas = canvas
  }, [cam, canvas])
  const { cols, rows } = level.board
  useEffect(() => camera.reset(), [level.id, cols, rows])

  useFrame((_, delta) => {
    const dt = Math.max(0, delta)
    const { portrait, insets, board } = view
    const s = now.current
    time.current += dt
    const pitch = THREE.MathUtils.degToRad(portrait ? 53 : 50)
    const halfW = (portrait ? board.rows : board.cols) / 2 + MARGIN * 0.8
    const halfD = (portrait ? board.cols : board.rows) / 2 + MARGIN * 0.8
    const [cy, sy] = portrait ? [0, 1] : [1, 0]
    // Camera space to world: right and back, for a camera that stands at +z or, on tall screens, -x.
    const world = (right: number, y: number, back: number) => v.set(right * cy - back * sy, y, back * cy + right * sy)

    const safe = {
      w: Math.max(80, size.width - insets.left - insets.right),
      // Below this the board would shrink to a stamp. It then reaches under the panel a little.
      h: Math.max(150, size.height - insets.top - insets.bottom),
    }
    // A longer lens on tall screens keeps the far tiles large enough for a thumb.
    cam.fov = portrait ? 15 : 27
    cam.clearViewOffset()
    cam.aspect = size.width / size.height
    cam.updateProjectionMatrix()
    // The counters stand outside the floor and must stay readable.
    const points: [number, number, number][] = corners(halfW, halfD)
    for (const dock of building) {
      if (dock.type !== 'dock') continue
      const { out, up } = SIGN[portrait ? 'tall' : 'wide']
      const [wx, wz] = [worldX(board, dock.x) + out, worldZ(board, dock.z)]
      for (const side of [-0.5, 0.5]) points.push(portrait ? [wz + side, 1.46 + up, -wx] : [wx + side, 1.46 + up, wz])
    }
    // Machines with a plan carry a number or a countdown above them, also in the last row.
    if (level.stops && !portrait) points.push([0, 2.1, 0.8 - halfD])
    let dist = portrait ? 26 : 14
    const box = { l: 0, r: 0, t: 0, b: 0 }
    for (let i = 0; i < 7; i++) {
      cam.position.copy(world(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist))
      cam.lookAt(0, 0, 0)
      cam.updateMatrixWorld()
      Object.assign(box, { l: 1e9, r: -1e9, t: 1e9, b: -1e9 })
      for (const [x, y, z] of points) {
        const p = world(x, y, z).project(cam)
        const px = (p.x * size.width) / 2
        const py = (-p.y * size.height) / 2
        box.l = Math.min(box.l, px)
        box.r = Math.max(box.r, px)
        box.t = Math.min(box.t, py)
        box.b = Math.max(box.b, py)
      }
      dist *= Math.max((box.r - box.l) / (safe.w * 0.97), (box.b - box.t) / (safe.h * 0.97))
    }
    dist = Math.max(dist, 6)

    // Behind the start screen the camera breathes a little.
    const drift = level.endless && !calm ? time.current : 0
    const wantX = (box.l + box.r) / 2 - (insets.left - insets.right) / 2 + Math.sin(drift * 0.17) * safe.w * 0.025
    dist *= 1 - 0.03 * Math.sin(drift * 0.11)
    const wantY = (box.t + box.b) / 2 - (insets.top - insets.bottom) / 2
    if (s.level !== level.id || !s.dist) {
      // A short push-in when a level opens.
      Object.assign(s, { level: level.id, dist: dist * (calm ? 1 : 1.3), ox: wantX, oy: wantY, x: 0, z: 0 })
    }
    const k = 1 - Math.exp(-dt * 7)
    const kPan = 1 - Math.exp(-dt * 18)
    s.dist += (dist / camera.zoom - s.dist) * k
    s.ox += (wantX - s.ox) * k
    s.oy += (wantY - s.oy) * k
    s.x += (camera.panX - s.x) * kPan
    s.z += (camera.panZ - s.z) * kPan

    camera.shake *= Math.exp(-dt * 13)
    const jolt = calm ? 0 : camera.shake * Math.sin(time.current * 85)
    LOOK.set(s.x, 0, s.z)
    cam.position.copy(world(0, Math.sin(pitch) * s.dist, Math.cos(pitch) * s.dist)).add(LOOK)
    cam.position.y += jolt
    LOOK.y = jolt
    cam.lookAt(LOOK)
    // The haze starts behind the board, however far the camera has to stand.
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = s.dist * 1.25
      scene.fog.far = s.dist * 2.7
    }
    cam.far = s.dist * 3
    cam.setViewOffset(size.width, size.height, s.ox, s.oy, size.width, size.height)
    cam.updateMatrixWorld()
  }, -1)
  return null
}

const corners = (w: number, d: number): [number, number, number][] => [
  [-w, 0, d],
  [w, 0, d],
  [-w, 0, -d],
  [w, 0, -d],
  [-w + 0.6, 1.2, -d + 0.6],
  [w - 0.6, 1.2, -d + 0.6],
]
