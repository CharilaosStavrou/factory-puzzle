import * as THREE from 'three'
import type { Board, Cell, Dir } from '../sim/types'

/** Centre of a tile in the scene. The board is always centred on the origin. */
export const worldX = (b: Board, x: number) => x - (b.cols - 1) / 2
export const worldZ = (b: Board, z: number) => z - (b.rows - 1) / 2
/** Turns a model that points along +x to face `d`. */
export const yawOf = (d: Dir) => (-d * Math.PI) / 2

/** Where a dock's counter stands: how far past the dock, and how high. */
export const SIGN = { wide: { out: 1.08, up: -0.5 }, tall: { out: 0.66, up: -0.15 } }

/** Set by the camera rig, used by everything that has to turn screen points into tiles. */
export const view = {
  camera: null as THREE.PerspectiveCamera | null,
  canvas: null as HTMLCanvasElement | null,
  board: { cols: 1, rows: 1 } as Board,
  /** Screen edges covered by panels, in CSS pixels. */
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  /** Camera yaw in quarter turns: 1 on tall screens, so the long side of the board runs up. */
  portrait: false,
}

const ray = new THREE.Raycaster()
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const hit = new THREE.Vector3()
const ndc = new THREE.Vector2()

function castFrom(clientX: number, clientY: number) {
  if (!view.camera || !view.canvas) return false
  const r = view.canvas.getBoundingClientRect()
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ndc, view.camera)
  return true
}

/** The tile under a screen point at height `y`, which may lie outside the board. */
export function cellAt(clientX: number, clientY: number, y = 0.15): Cell | null {
  if (!castFrom(clientX, clientY)) return null
  ground.constant = -y
  if (!ray.ray.intersectPlane(ground, hit)) return null
  return { x: Math.round(hit.x + (view.board.cols - 1) / 2), z: Math.round(hit.z + (view.board.rows - 1) / 2) }
}

export function groundAt(clientX: number, clientY: number, out: THREE.Vector3) {
  if (!castFrom(clientX, clientY)) return null
  ground.constant = 0
  return ray.ray.intersectPlane(ground, out)
}

const bounds = new THREE.Box3()
/** Distance along the pointer ray to a solid block standing on these tiles, or null. */
export function hitBlock(clientX: number, clientY: number, cells: Cell[], height: number): number | null {
  if (!castFrom(clientX, clientY)) return null
  bounds.makeEmpty()
  for (const c of cells) {
    const x = worldX(view.board, c.x)
    const z = worldZ(view.board, c.z)
    bounds.expandByPoint(hit.set(x - 0.45, 0, z - 0.45)).expandByPoint(hit.set(x + 0.45, height, z + 0.45))
  }
  return ray.ray.intersectBox(bounds, hit) ? hit.distanceTo(ray.ray.origin) : null
}

/** Screen position of a point above a tile, in CSS pixels, or null if the camera cannot see that far. */
export function toScreen(x: number, y: number, z: number) {
  if (!view.camera || !view.canvas) return null
  const r = view.canvas.getBoundingClientRect()
  const v = new THREE.Vector3(worldX(view.board, x), y, worldZ(view.board, z)).project(view.camera)
  // Nearer or farther than the camera can see.
  if (Math.abs(v.z) > 1) return null
  return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
}
