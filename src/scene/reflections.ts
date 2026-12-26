import * as THREE from 'three'

type Vec = [x: number, y: number, z: number]

/** Soft boxes around the bench: colour, brightness, place, size, and whether it is round. */
const BOXES: [color: string, power: number, at: Vec, size: [number, number], round?: true][] = [
  ['#ffd6a0', 7, [-5, 6, 3], [5, 2.2]],
  ['#9fc4e6', 2.4, [6, 4, -5], [7, 2]],
  ['#ffe9cc', 1.6, [0, 7, -2], [8, 0.7]],
  ['#ffb765', 9, [4, 3, 6], [1.1, 1.1], true],
  ['#6a4a33', 0.5, [0, -3, 0], [14, 14]],
]

/** What shiny things reflect. Painted once from a few soft boxes, so no image has to be downloaded. */
export function paintReflections(gl: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene()
  room.background = new THREE.Color('#0b0908')
  const square = new THREE.PlaneGeometry()
  const disc = new THREE.CircleGeometry(0.5, 48)
  for (const [color, power, at, size, round] of BOXES) {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(round ? disc : square, glow)
    mesh.position.set(...at)
    mesh.scale.set(...size, 1)
    mesh.lookAt(0, 0, 0)
    room.add(mesh)
  }
  const painter = new THREE.PMREMGenerator(gl)
  const { texture } = painter.fromScene(room, 0, 0.1, 100)
  painter.dispose()
  room.traverse((o) => o instanceof THREE.Mesh && (o.material as THREE.Material).dispose())
  square.dispose()
  disc.dispose()
  return texture
}
