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
export function woodTexture([red, green, blue]: [number, number, number] = [74, 47, 30]) {
  const S = 1024
  const [el, g] = canvas(S, S)
  const r = rng(7)
  const planks = 5
  const h = S / planks
  for (let p = 0; p < planks; p++) {
    const y0 = p * h
    const tone = 0.82 + r() * 0.36
    g.fillStyle = `rgb(${red * tone},${green * tone},${blue * tone})`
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
  g.font = '600 20px Body, "Sofia Sans Semi Condensed Variable", sans-serif'
  g.fillText('Line layout', 62, H - 127)
  g.font = '400 15px Body, "Sofia Sans Semi Condensed Variable", sans-serif'
  g.fillText('Scale 1:48', 62, H - 92)
  g.fillText('Sheet 3', 162, H - 92)
  return finish(el)
}

/** A green cutting mat with a printed grid, rulers and angle lines. */
export function cuttingMatTexture() {
  const [W, H] = [1024, 720]
  const [el, g] = canvas(W, H)
  const r = rng(5)
  g.fillStyle = '#1d4a3c'
  g.fillRect(0, 0, W, H)
  const line = (x0: number, y0: number, x1: number, y1: number, alpha: number, width = 1) => {
    g.strokeStyle = `rgba(214,226,170,${alpha})`
    g.lineWidth = width
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
  }
  for (let x = 32; x <= W - 32; x += 16) line(x, 32, x, H - 32, (x - 32) % 64 ? 0.1 : 0.34, (x - 32) % 64 ? 1 : 2)
  for (let y = 32; y <= H - 32; y += 16) line(32, y, W - 32, y, (y - 32) % 64 ? 0.1 : 0.34, (y - 32) % 64 ? 1 : 2)
  g.strokeStyle = 'rgba(222,232,180,.85)'
  g.lineWidth = 3
  g.strokeRect(32, 32, W - 64, H - 64)
  line(32, H - 32, 32 + (H - 64), 32, 0.5, 2)
  line(W - 32, H - 32, W - 32 - (H - 64) / 1.732, 32, 0.5, 2)
  g.fillStyle = 'rgba(222,232,180,.85)'
  g.font = '600 17px Body, "Sofia Sans Semi Condensed Variable", sans-serif'
  g.textAlign = 'center'
  for (let i = 0; i <= 15; i++) g.fillText(String(i), 32 + i * 64, 24)
  for (let i = 1; i <= 10; i++) g.fillText(String(i), 17, 38 + i * 64)
  // Years of knife marks.
  for (let i = 0; i < 90; i++) {
    const [x, y, a, l] = [r() * W, r() * H, r() * 7, 20 + r() * 130]
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.16)'
    g.lineWidth = 1 + r()
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  return finish(el)
}

/** A control chart from quality testing: measurements between two red limits. */
export function chartTexture() {
  const [W, H] = [1024, 720]
  const [el, g] = canvas(W, H)
  const r = rng(33)
  g.fillStyle = '#a9a595'
  g.fillRect(0, 0, W, H)
  g.lineWidth = 1
  for (let x = 0; x <= W; x += 16) {
    g.fillStyle = x % 80 ? 'rgba(70,90,150,.16)' : 'rgba(70,90,150,.4)'
    g.fillRect(x, 0, x % 80 ? 1 : 2, H)
  }
  for (let y = 0; y <= H; y += 16) {
    g.fillStyle = y % 80 ? 'rgba(70,90,150,.16)' : 'rgba(70,90,150,.4)'
    g.fillRect(0, y, W, y % 80 ? 1 : 2)
  }
  // Two charts, along the edges that stay visible around the plate.
  for (const base of [66, H - 66]) {
    g.lineWidth = 4
    g.strokeStyle = '#b3271c'
    g.setLineDash([22, 10])
    for (const d of [-38, 38]) {
      g.beginPath()
      g.moveTo(0, base + d)
      g.lineTo(W, base + d)
      g.stroke()
    }
    g.setLineDash([])
    g.strokeStyle = g.fillStyle = '#1d2c54'
    g.beginPath()
    const points = Array.from({ length: 33 }, (_, i) => [i * 32, base + (r() + r() - 1) * 40] as const)
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.stroke()
    for (const [x, y] of points) {
      g.beginPath()
      g.arc(x, y, 7, 0, 7)
      g.fill()
    }
  }
  for (const x of [66, W - 66]) {
    for (let i = 0; i < 9; i++) {
      const w = 20 + 50 * Math.exp(-((i - 4) ** 2) / 5)
      g.fillStyle = 'rgba(29,44,84,.75)'
      g.fillRect(x - w / 2, 190 + i * 38, w, 28)
    }
  }
  g.fillStyle = 'rgba(40,34,24,.09)'
  g.beginPath()
  g.arc(W * 0.8, H * 0.3, 84, 0, 7)
  g.arc(W * 0.8, H * 0.3, 74, 0, 7, true)
  g.fill()
  return finish(el)
}

/** A maintenance plan on brown paper: weeks across, machines down, and a hatched bar for every stop. */
export function planTexture() {
  const [W, H] = [1024, 720]
  const [el, g] = canvas(W, H)
  const r = rng(71)
  g.fillStyle = '#a58c68'
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(58,34,18,.12)'
  for (let i = 0; i < 900; i++) g.fillRect(r() * W, r() * H, 1 + r() * 14, 1)
  for (let x = 0; x <= W; x += 64) {
    g.fillStyle = 'rgba(50,28,14,.4)'
    g.fillRect(x, 0, x % 256 ? 1 : 3, H)
  }
  const row = 40
  for (let y = 0; y * row < H; y++) {
    g.fillStyle = 'rgba(50,28,14,.32)'
    g.fillRect(0, y * row, W, 1)
    for (let x = r() * 160; x < W; x += 170 + r() * 190) {
      const w = 40 + r() * 80
      const stop = r() < 0.62
      g.save()
      g.beginPath()
      g.rect(x, y * row + 8, w, row - 16)
      g.fillStyle = stop ? 'rgba(150,42,22,.72)' : 'rgba(34,66,78,.6)'
      g.fill()
      g.clip()
      if (stop) {
        g.strokeStyle = 'rgba(240,215,170,.45)'
        g.lineWidth = 5
        for (let d = -row; d < w + row; d += 14) {
          g.beginPath()
          g.moveTo(x + d, (y + 1) * row)
          g.lineTo(x + d + row, y * row)
          g.stroke()
        }
      }
      g.restore()
    }
  }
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
