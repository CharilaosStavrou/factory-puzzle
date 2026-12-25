import * as THREE from 'three'

/** Repeatable noise, so the table looks the same on every visit. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(w: number, h: number) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return [el, el.getContext('2d')!] as const
}

const finish = (el: HTMLCanvasElement, color = true) => {
  const t = new THREE.CanvasTexture(el)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Dark, oiled workbench planks with grain, knots and a few scratches. */
export function woodTexture() {
  const S = 1024
  const [el, g] = canvas(S, S)
  const r = rng(7)
  const planks = 5
  const h = S / planks
  for (let p = 0; p < planks; p++) {
    const y0 = p * h
    const tone = 0.82 + r() * 0.36
    g.fillStyle = `rgb(${74 * tone},${47 * tone},${30 * tone})`
    g.fillRect(0, y0, S, h)
    g.save()
    g.beginPath()
    g.rect(0, y0, S, h)
    g.clip()
    const phase = r() * 9
    const knotX = r() * S
    const knotY = y0 + h * (0.25 + r() * 0.5)
    for (let i = 0; i < 95; i++) {
      const y = y0 + (i / 95) * h + r() * 3
      const dark = r() < 0.65
      g.strokeStyle = dark ? `rgba(24,12,6,${0.08 + r() * 0.26})` : `rgba(168,112,70,${0.04 + r() * 0.12})`
      g.lineWidth = 0.6 + r() * 2
      g.beginPath()
      for (let x = 0; x <= S; x += 16) {
        // Two full waves keep the left and right edges matching.
        const a = (x / S) * Math.PI * 4
        const near = Math.exp(-((x - knotX) ** 2) / 5200)
        const push = near * 26 * Math.sign(y - knotY) * Math.exp(-Math.abs(y - knotY) / 34)
        const yy = y + Math.sin(a + phase) * 3.5 + Math.sin(a * 2 + i * 0.05) * 1.3 + push
        if (x) g.lineTo(x, yy)
        else g.moveTo(x, yy)
      }
      g.stroke()
    }
    const knot = g.createRadialGradient(knotX, knotY, 1, knotX, knotY, 20)
    knot.addColorStop(0, 'rgba(18,8,4,.9)')
    knot.addColorStop(0.55, 'rgba(34,17,9,.6)')
    knot.addColorStop(1, 'rgba(34,17,9,0)')
    g.fillStyle = knot
    g.fillRect(knotX - 24, knotY - 24, 48, 48)
    g.restore()
    g.fillStyle = 'rgba(8,4,2,.85)'
    g.fillRect(0, y0, S, 3)
    g.fillStyle = 'rgba(190,130,84,.14)'
    g.fillRect(0, y0 + 3, S, 2)
  }
  for (let i = 0; i < 26; i++) {
    const x = r() * S
    const y = r() * S
    g.strokeStyle = `rgba(205,160,118,${0.05 + r() * 0.12})`
    g.lineWidth = 0.7 + r()
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (r() - 0.5) * 190, y + (r() - 0.5) * 60)
    g.stroke()
  }
  const t = finish(el)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** A worn blueprint of the line, lying under the baseplate. */
export function blueprintTexture() {
  const W = 1024
  const H = 720
  const [el, g] = canvas(W, H)
  const r = rng(21)
  g.fillStyle = '#17344f'
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},.025)`
    g.beginPath()
    g.ellipse(r() * W, r() * H, 60 + r() * 160, 30 + r() * 90, r() * 3, 0, 7)
    g.fill()
  }
  g.strokeStyle = 'rgba(190,220,240,.13)'
  g.lineWidth = 1
  for (let x = 0; x <= W; x += 32) g.strokeRect(x, -2, 0.01, H + 4)
  for (let y = 0; y <= H; y += 32) g.strokeRect(-2, y, W + 4, 0.01)
  g.strokeStyle = g.fillStyle = 'rgba(214,234,246,.78)'
  g.lineWidth = 2.5
  g.strokeRect(20, 20, W - 40, H - 40)
  const gear = (x: number, y: number, rad: number, teeth: number) => {
    g.beginPath()
    for (let i = 0; i <= teeth * 4; i++) {
      const a = (i / (teeth * 4)) * Math.PI * 2
      const q = i % 4 < 2 ? rad : rad * 0.86
      g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
    }
    g.stroke()
    for (const k of [0.62, 0.24]) {
      g.beginPath()
      g.arc(x, y, rad * k, 0, 7)
      g.stroke()
    }
    g.setLineDash([14, 6, 3, 6])
    g.lineWidth = 1.2
    g.beginPath()
    ;(g.moveTo(x - rad * 1.25, y), g.lineTo(x + rad * 1.25, y), g.moveTo(x, y - rad * 1.25), g.lineTo(x, y + rad * 1.25))
    g.stroke()
    g.setLineDash([])
    g.lineWidth = 2.5
  }
  gear(116, 120, 66, 14)
  gear(W - 122, H - 128, 74, 16)
  gear(W - 110, 116, 46, 10)
  g.strokeRect(50, H - 150, 210, 96)
  g.strokeRect(50, H - 118, 210, 0.01)
  g.strokeRect(150, H - 118, 0.01, 64)
  g.font = '600 20px "Sofia Sans Semi Condensed Variable", sans-serif'
  g.fillText('Line layout', 62, H - 127)
  g.font = '400 15px "Sofia Sans Semi Condensed Variable", sans-serif'
  g.fillText('Scale 1:48', 62, H - 92)
  g.fillText('Sheet 3', 162, H - 92)
  return finish(el)
}

export interface TextPlate {
  texture: THREE.CanvasTexture
  draw: (paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) => void
}

export function textPlate(w: number, h: number): TextPlate {
  const [el, g] = canvas(w, h)
  const texture = finish(el)
  return {
    texture,
    draw(paint) {
      g.clearRect(0, 0, w, h)
      paint(g, w, h)
      texture.needsUpdate = true
    },
  }
}

export function glowTexture() {
  const [el, g] = canvas(128, 128)
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.18, 'rgba(255,255,255,.5)')
  grad.addColorStop(0.5, 'rgba(255,255,255,.12)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return finish(el)
}
