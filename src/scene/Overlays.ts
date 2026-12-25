import * as THREE from 'three'
import { cellsOf } from '../sim/grid'
import { TICKS } from '../sim/catalog'
import { isOn } from '../sim/sim'
import type { Cell, PieceType } from '../sim/types'
import { levelOf, useGame, type GameState, type Ghost } from '../store/game'
import { nextHint } from '../store/guide'
import { runner } from '../store/runner'
import { worldX, worldZ } from './space'

const MAX = 48

const tileMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {},
    vertexShader: /* glsl */ `
      attribute vec4 iTint; attribute float iMark; varying vec2 vUv; varying vec4 vTint; varying float vMark;
      void main(){ vUv = uv - .5; vTint = iTint; vMark = iMark;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    // Marks: 0 frame, 1 frame with a cross. Shapes, so the meaning never rests on colour alone.
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec4 vTint; varying float vMark;
      float box(vec2 p, vec2 b, float r){ vec2 d = abs(p)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
      void main(){
        float d = box(vUv, vec2(.45), .09);
        float w = fwidth(d);
        float inside = 1.-smoothstep(-w, w, d);
        float ring = inside * smoothstep(-.055-w, -.055+w, d);
        float a = ring*.95 + inside*.20;
        if (vMark > .5) {
          vec2 p = abs(vUv);
          float cross = (1.-smoothstep(.03-w, .03+w, abs(p.x-p.y))) * step(max(p.x,p.y), .25);
          a = max(a, cross);
        }
        gl_FragColor = vec4(vTint.rgb, a*vTint.a);
        #include <colorspace_fragment>
      }`,
  })

const OK = new THREE.Color('#7df0c0')
const BAD = new THREE.Color('#ff6a4a')
const HINT = new THREE.Color('#ffd27a')
const HOT = new THREE.Color('#ff9a2e')
const PICK = new THREE.Color('#ffffff')

/** A gloved hand with an outstretched finger. */
function handTexture() {
  const el = document.createElement('canvas')
  el.width = el.height = 160
  const g = el.getContext('2d')!
  g.lineJoin = g.lineCap = 'round'
  const p = new Path2D(
    'M44 20c0-15 22-15 22 0v46c2-11 21-11 22 1 3-9 20-8 21 4 4-7 19-5 19 7v32c0 25-16 40-39 40-20 0-31-9-40-26L31 92c-7-13 9-23 18-12l-5 6z',
  )
  g.shadowColor = 'rgba(0,0,0,.55)'
  g.shadowBlur = 9
  g.shadowOffsetY = 5
  g.fillStyle = '#fff6e2'
  g.fill(p)
  g.shadowColor = 'transparent'
  g.lineWidth = 7
  g.strokeStyle = '#22180d'
  g.stroke(p)
  g.lineWidth = 5
  g.stroke(new Path2D('M66 66v22M88 68v20M109 72v17'))
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The tiles the first hint is about. */
function lookHere(s: GameState): Cell[] {
  const { cells, type } = levelOf(s).hints.where
  return [...cells, ...s.pieces.filter((p) => p.type === type).flatMap(cellsOf)]
}

/** Everything drawn flat on the floor: footprints, the selection, hints and the hand that shows a stroke. */
export class FloorMarks {
  mesh: THREE.InstancedMesh
  hand: THREE.Sprite
  private tint: THREE.InstancedBufferAttribute
  private mark: THREE.InstancedBufferAttribute
  private n = 0
  private time = 0
  private m = new THREE.Matrix4()

  constructor() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
    this.mark = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1)
    g.setAttribute('iTint', this.tint)
    g.setAttribute('iMark', this.mark)
    this.mesh = new THREE.InstancedMesh(g, tileMaterial(), MAX)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.hand = new THREE.Sprite(new THREE.SpriteMaterial({ map: handTexture(), depthTest: false, transparent: true, toneMapped: false }))
    // The fingertip, not the middle of the picture, sits on the path.
    this.hand.center.set(0.34, 0.93)
    this.hand.scale.setScalar(0.95)
    this.hand.renderOrder = 11
  }

  private put(c: Cell, color: THREE.Color, alpha: number, y: number, cross = false, scale = 1) {
    if (this.n >= MAX) return
    const { board } = levelOf(useGame.getState())
    this.m.makeScale(scale, 1, scale).setPosition(worldX(board, c.x), y, worldZ(board, c.z))
    this.mesh.setMatrixAt(this.n, this.m)
    this.tint.setXYZW(this.n, color.r, color.g, color.b, alpha)
    this.mark.setX(this.n, cross ? 1 : 0)
    this.n++
  }

  update(dt: number) {
    const s = useGame.getState()
    const { board } = levelOf(s)
    this.time += dt
    this.n = 0
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5)

    if (s.ghost) {
      for (const c of cellsOf(s.ghost)) {
        if (c.x < 0 || c.z < 0 || c.x >= board.cols || c.z >= board.rows) continue
        this.put(c, s.ghost.ok ? OK : BAD, 1, 0.012, !s.ghost.ok)
      }
    }
    const chosen = s.pieces.find((p) => p.id === s.selected)
    if (chosen && !s.ghost && s.mode === 'build') for (const c of cellsOf(chosen)) this.put(c, PICK, 0.75 + 0.2 * pulse, 0.012, false, 1.12)

    if (runner.sim && s.mode !== 'build') {
      for (const i of runner.hot)
        for (const c of cellsOf(runner.sim.stations[i].piece)) this.put(c, HOT, 0.55 + 0.45 * pulse, 0.012, false, 1.06 + 0.05 * pulse)
    }

    // The first hint step lights up where to look.
    if (s.hintsOpen && s.hints > 0 && s.mode === 'build')
      for (const c of lookHere(s)) this.put(c, HINT, 0.4 + 0.6 * pulse, 0.014, false, 1.12)

    const hint = s.ghost || s.draft ? null : nextHint(s)
    this.hand.visible = false
    if (hint?.kind === 'cells') for (const c of hint.cells) this.put(c, HINT, 0.45 + 0.5 * pulse, 0.36)
    if (hint?.kind === 'path' && hint.cells.length > 1) {
      // A hand runs along the stroke the player should draw, lighting the tiles it passes.
      const reach = (this.time * 0.55) % 1.35
      const at = Math.min(1, reach) * (hint.cells.length - 1)
      hint.cells.forEach((c, i) => {
        const lit = THREE.MathUtils.clamp(at - i + 1, 0, 1) * (reach > 1.15 ? (1.35 - reach) / 0.2 : 1)
        this.put(c, HINT, 0.22 + 0.75 * lit, 0.014)
      })
      const i = Math.min(Math.floor(at), hint.cells.length - 2)
      const [a, b] = [hint.cells[i], hint.cells[i + 1]]
      this.hand.visible = true
      this.hand.material.opacity = Math.min(1, reach * 12, Math.max(0, (1.3 - reach) / 0.15))
      const f = at - i
      this.hand.position.set(worldX(board, a.x + (b.x - a.x) * f), 0.1, worldZ(board, a.z + (b.z - a.z) * f))
    }

    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    this.mesh.instanceMatrix.needsUpdate = this.tint.needsUpdate = this.mark.needsUpdate = true
  }
}

type Icon = 'slow' | 'stop' | 'wrong' | 'pause'

/** Round speech-bubble icons that float above a piece and always face the player. */
function iconTexture(kind: Exclude<Icon, 'pause'>) {
  const size = 128
  const el = document.createElement('canvas')
  el.width = el.height = size
  const g = el.getContext('2d')!
  const back = { slow: '#ffb02e', stop: '#f4efe2', wrong: '#ff6a4a' }[kind]
  g.translate(64, 56)
  g.beginPath()
  g.arc(0, 0, 46, Math.PI * 0.62, Math.PI * 2.38)
  g.lineTo(0, 66)
  g.closePath()
  g.fillStyle = back
  g.fill()
  g.lineWidth = 7
  g.lineJoin = g.lineCap = 'round'
  g.strokeStyle = '#1b1612'
  g.stroke()
  g.lineWidth = 9
  g.beginPath()
  if (kind === 'slow') {
    // An hourglass.
    ;(g.moveTo(-18, -24), g.lineTo(18, -24), g.lineTo(-18, 24), g.lineTo(18, 24), g.closePath())
    g.stroke()
    g.fillStyle = '#1b1612'
    g.beginPath()
    ;(g.moveTo(0, 6), g.lineTo(13, 22), g.lineTo(-13, 22), g.closePath())
    g.fill()
  } else if (kind === 'stop') {
    ;(g.moveTo(-11, -18), g.lineTo(-11, 18), g.moveTo(11, -18), g.lineTo(11, 18))
    g.stroke()
  } else {
    ;(g.moveTo(-16, -16), g.lineTo(16, 16), g.moveTo(16, -16), g.lineTo(-16, 16))
    g.stroke()
  }
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** How high above the floor an icon floats, per piece. */
const TOP: Record<PieceType, number> = {
  belt: 0.5,
  press: 1.5,
  painter: 1.5,
  source: 1.0,
  dock: 0.75,
  bin: 0.75,
  arm: 1.35,
  buffer: 1.4,
  assembler: 1.45,
  scanner: 1.3,
  sorter: 1.2,
}

/** A cup and the seconds left, above a source or truck that takes a break. */
class PauseBubble {
  el = document.createElement('canvas')
  texture = new THREE.CanvasTexture(this.el)
  private shown = -1

  constructor() {
    this.el.width = this.el.height = 128
    this.texture.colorSpace = THREE.SRGBColorSpace
  }

  show(seconds: number) {
    if (seconds === this.shown) return
    this.shown = seconds
    const g = this.el.getContext('2d')!
    g.clearRect(0, 0, 128, 128)
    g.save()
    g.translate(64, 56)
    g.beginPath()
    g.arc(0, 0, 46, Math.PI * 0.62, Math.PI * 2.38)
    g.lineTo(0, 66)
    g.closePath()
    g.fillStyle = '#dfeaf2'
    g.fill()
    g.lineWidth = 7
    g.lineJoin = g.lineCap = 'round'
    g.strokeStyle = '#1b1612'
    g.stroke()
    g.lineWidth = 6
    // The cup.
    g.stroke(new Path2D('M-19 -26h30v12c0 9-6 13-15 13s-15-4-15-13zM11 -22c11-2 11 13 0 12'))
    g.fillStyle = '#1b1612'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '800 38px "Sofia Sans Extra Condensed Variable", sans-serif'
    g.fillText(String(seconds), 0, 21)
    g.restore()
    this.texture.needsUpdate = true
  }
}

/** Icons for the slowest machine, a blocked spot, wrong parts, and pauses. */
export class Bubbles {
  group = new THREE.Group()
  private icons = new Map<Icon, THREE.Texture>()
  private pool: THREE.Sprite[] = []
  private shown = new Map<string, number>()
  private time = 0
  private pauses = new Map<number, PauseBubble>()
  /** What the last verdict was about. It stays on the board until the line is changed. */
  private icon: Icon = 'stop'

  constructor() {
    for (const k of ['slow', 'stop', 'wrong'] as const) this.icons.set(k, iconTexture(k))
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false }))
      s.center.set(0.5, 0)
      s.renderOrder = 10
      this.pool.push(s)
      this.group.add(s)
    }
  }

  update(dt: number) {
    this.time += dt
    const s = useGame.getState()
    const { board, fixed, sources, docks } = levelOf(s)
    const { sim, hot } = runner
    const want: { key: string; icon: Icon; id?: number; piece?: Ghost }[] = []
    if (s.ghost && !s.ghost.ok) want.push({ key: 'ghost', icon: 'wrong', piece: s.ghost })
    if (sim && s.mode !== 'build') {
      if (s.mode === 'result' && s.report && s.report.status !== 'met') {
        this.icon = s.report.icon
        for (const id of s.report.focus) want.push({ key: `f${id}`, icon: s.report.icon, id })
      } else for (const i of hot) want.push({ key: `f${sim.stations[i].piece.id}`, icon: 'slow', id: sim.stations[i].piece.id })
      if (sim.status === 'running') {
        for (const p of fixed) {
          const rhythm = p.type === 'source' ? sources[p.slot ?? 0].rhythm : p.type === 'dock' ? docks[p.slot ?? 0].rhythm : undefined
          if (!rhythm || isOn(rhythm, sim.tick)) continue
          const span = rhythm.on + rhythm.off
          let bubble = this.pauses.get(p.id)
          if (!bubble) this.pauses.set(p.id, (bubble = new PauseBubble()))
          bubble.show(Math.ceil((span - (sim.tick % span)) / TICKS))
          want.push({ key: `p${p.id}`, icon: 'pause', id: p.id })
        }
      }
    } else for (const id of s.marks) want.push({ key: `f${id}`, icon: this.icon, id })
    for (const k of this.shown.keys()) if (!want.some((w) => w.key === k)) this.shown.delete(k)
    this.pool.forEach((sprite, i) => {
      const w = want[i]
      const p = w && (w.piece ?? [...fixed, ...s.pieces].find((q) => q.id === w.id))
      sprite.visible = !!p
      if (!p) return
      const age = (this.shown.get(w.key) ?? 0) + dt
      this.shown.set(w.key, age)
      const cells = cellsOf(p)
      const mid = { x: (cells[0].x + cells.at(-1)!.x) / 2, z: (cells[0].z + cells.at(-1)!.z) / 2 }
      const top = TOP[p.type] + (w.icon !== 'pause' && want.some((o) => o !== w && o.id === w.id) ? 0.7 : 0)
      const size = 0.62 * (1 - Math.exp(-age * 9) * Math.cos(age * 14))
      sprite.material.map = w.icon === 'pause' ? this.pauses.get(w.id!)!.texture : this.icons.get(w.icon)!
      sprite.material.needsUpdate = age === dt
      sprite.scale.setScalar(size)
      sprite.position.set(worldX(board, mid.x), top + 0.05 * Math.sin(this.time * 4), worldZ(board, mid.z))
    })
  }
}
