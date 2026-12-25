import * as THREE from 'three'

interface Bit {
  p: THREE.Vector3
  v: THREE.Vector3
  life: number
  max: number
  size: number
  spin: number
  color: THREE.Color
  gravity: number
  floor: boolean
}

const MAX = 220
const UPS = new THREE.Vector3(0.3, 1, 0.2).normalize()

/** Two pools: solid chips that fly and fall, and soft puffs that swell and fade. */
export class Particles {
  group = new THREE.Group()
  private chips: Bit[] = []
  private puffs: Bit[] = []
  private chipMesh: THREE.InstancedMesh
  private puffMesh: THREE.InstancedMesh
  private alpha: THREE.InstancedBufferAttribute
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private s = new THREE.Vector3()

  constructor() {
    this.chipMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.22, 0.6),
      new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4 }),
      MAX,
    )
    const quad = new THREE.PlaneGeometry(1, 1)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1)
    quad.setAttribute('iAlpha', this.alpha)
    const soft = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
    soft.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float iAlpha; varying float vA; varying vec2 vQ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = iAlpha; vQ = position.xy*2.;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vA; varying vec2 vQ;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nfloat r = 1.-smoothstep(0., 1., length(vQ)); diffuseColor.a *= vA*r*r;',
        )
    }
    this.puffMesh = new THREE.InstancedMesh(quad, soft, MAX)
    const white = new THREE.Color('#fff')
    for (const mesh of [this.chipMesh, this.puffMesh]) {
      mesh.frustumCulled = false
      for (let i = 0; i < MAX; i++) mesh.setColorAt(i, white)
      this.group.add(mesh)
    }
    this.puffMesh.renderOrder = 5
  }

  chip(x: number, y: number, z: number, speed: number, up: number, color: string, size = 0.05, life = 0.7) {
    if (this.chips.length >= MAX) return
    const a = Math.random() * Math.PI * 2
    const r = speed * (0.4 + Math.random() * 0.6)
    this.chips.push({
      p: new THREE.Vector3(x, y, z),
      v: new THREE.Vector3(Math.cos(a) * r, up * (0.6 + Math.random() * 0.7), Math.sin(a) * r),
      life: 0,
      max: life * (0.7 + Math.random() * 0.6),
      size,
      spin: Math.random() * 20 - 10,
      color: new THREE.Color(color),
      gravity: 9,
      floor: true,
    })
  }

  puff(x: number, y: number, z: number, speed: number, color: string, size = 0.3, life = 0.5, up = 0.3) {
    if (this.puffs.length >= MAX) return
    const a = Math.random() * Math.PI * 2
    this.puffs.push({
      p: new THREE.Vector3(x, y, z),
      v: new THREE.Vector3(Math.cos(a) * speed, up * Math.random(), Math.sin(a) * speed),
      life: 0,
      max: life * (0.7 + Math.random() * 0.6),
      size,
      spin: 0,
      color: new THREE.Color(color),
      gravity: 0,
      floor: false,
    })
  }

  update(dt: number, camera: THREE.Camera) {
    const step = (list: Bit[]) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i]
        b.life += dt
        if (b.life >= b.max) {
          list.splice(i, 1)
          continue
        }
        b.v.y -= b.gravity * dt
        b.p.addScaledVector(b.v, dt)
        if (!b.gravity) b.v.multiplyScalar(Math.exp(-dt * 5))
        if (b.floor && b.p.y < 0.02) {
          b.p.y = 0.02
          b.v.y *= -0.35
          b.v.x *= 0.6
          b.v.z *= 0.6
          b.spin *= 0.4
        }
      }
    }
    step(this.chips)
    step(this.puffs)

    this.chips.forEach((b, i) => {
      const left = 1 - b.life / b.max
      this.q.setFromAxisAngle(UPS, b.spin * b.life)
      this.chipMesh.setMatrixAt(i, this.m.compose(b.p, this.q, this.s.setScalar(b.size * Math.min(1, left * 3))))
      this.chipMesh.setColorAt(i, b.color)
    })
    this.puffs.forEach((b, i) => {
      const t = b.life / b.max
      this.puffMesh.setMatrixAt(i, this.m.compose(b.p, camera.quaternion, this.s.setScalar(b.size * (0.5 + 1.2 * t))))
      this.puffMesh.setColorAt(i, b.color)
      this.alpha.setX(i, (1 - t) * 0.55)
    })
    this.chipMesh.count = this.chips.length
    this.puffMesh.count = this.puffs.length
    this.chipMesh.instanceMatrix.needsUpdate = this.puffMesh.instanceMatrix.needsUpdate = this.alpha.needsUpdate = true
    if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true
  }
}
