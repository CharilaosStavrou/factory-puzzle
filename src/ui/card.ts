import { dateText, weekdayOf, yearText } from '../daily/day'
import { rng, woodTexture } from '../scene/textures'
import { STARS, type PartKind, type Star } from '../sim/types'
import type { Stars } from '../store/save'
import { heroShot } from './thumbs'

export interface CardFacts {
  day: number
  stars: Stars
  cost: number
  area: number
  wants: PartKind[]
}

const W = 1080
const H = 1920
const TALL = 'Tall, "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif'
const BODY = 'Body, "Sofia Sans Semi Condensed Variable", "Arial Narrow", sans-serif'
const INK = '#22180d'
const LABEL: Record<Star, string> = { order: 'Order', budget: 'Budget', area: 'Floor' }

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const d = i % 2 ? r * 0.46 : r
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  g.closePath()
}

/**
 * Paints the share card: a job ticket pinned to the workbench, stamped with today's stars. It shows
 * the ordered goods, never a machine or a route, so it gives nothing away.
 */
export async function drawCard(el: HTMLCanvasElement, f: CardFacts) {
  await Promise.all([document.fonts.load(`850 100px ${TALL}`), document.fonts.load(`700 40px ${BODY}`)])
  const g = el.getContext('2d')!
  const r = rng(f.day)
  const wood = woodTexture()
  g.drawImage(wood.image as HTMLCanvasElement, 0, 0, H, H)
  wood.dispose()
  // Lamp light from the top left.
  const light = g.createRadialGradient(330, 420, 60, 480, 800, 1300)
  light.addColorStop(0, 'rgba(255,196,120,.34)')
  light.addColorStop(0.45, 'rgba(60,30,12,.12)')
  light.addColorStop(1, 'rgba(6,3,1,.86)')
  g.fillStyle = light
  g.fillRect(0, 0, W, H)

  // The ticket, slightly turned, with a torn lower edge.
  g.save()
  g.translate(W / 2, 980)
  g.rotate(-0.022)
  const [w, h] = [860, 1330]
  const paper = new Path2D()
  paper.moveTo(-w / 2 + 70, -h / 2)
  paper.lineTo(w / 2 - 70, -h / 2)
  paper.lineTo(w / 2, -h / 2 + 70)
  paper.lineTo(w / 2, h / 2)
  for (let x = w / 2; x > -w / 2; x -= 24) paper.lineTo(x - 12, h / 2 - (Math.round((w / 2 - x) / 24) % 2 ? 0 : 13) - r() * 5)
  paper.lineTo(-w / 2, h / 2)
  paper.lineTo(-w / 2, -h / 2 + 70)
  paper.closePath()
  g.shadowColor = 'rgba(0,0,0,.72)'
  g.shadowBlur = 60
  g.shadowOffsetY = 34
  const fill = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2)
  fill.addColorStop(0, '#f6e9c8')
  fill.addColorStop(0.7, '#e8d5a6')
  fill.addColorStop(1, '#d8bf85')
  g.fillStyle = fill
  g.fill(paper)
  g.shadowColor = 'transparent'
  g.save()
  g.clip(paper)
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,84,36,.05)' : 'rgba(255,250,230,.1)'
    g.fillRect((r() - 0.5) * w, (r() - 0.5) * h, 2 + r() * 34, 1 + r() * 2)
  }
  g.restore()

  // Brass eyelet and the pin.
  const eye = -h / 2 + 78
  g.beginPath()
  g.arc(0, eye, 38, 0, 7)
  g.fillStyle = '#b98d3c'
  g.fill()
  const pin = g.createRadialGradient(-9, eye - 11, 2, 0, eye, 27)
  pin.addColorStop(0, '#ff9a78')
  pin.addColorStop(0.5, '#cf3d22')
  pin.addColorStop(1, '#6b190b')
  g.beginPath()
  g.arc(0, eye, 26, 0, 7)
  g.fillStyle = pin
  g.fill()

  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.fillStyle = INK
  g.font = `780 60px ${BODY}`
  g.fillText('Factory Puzzle', 0, -h / 2 + 196)
  g.font = `850 152px ${TALL}`
  g.fillText(dateText(f.day), 0, -h / 2 + 338, w - 90)
  g.font = `600 48px ${BODY}`
  g.fillStyle = '#6f5c3f'
  g.fillText(`${weekdayOf(f.day)}’s order, ${yearText(f.day)}`, 0, -h / 2 + 402)

  // The goods of the day.
  const hero = heroShot(f.wants)
  if (hero) {
    const shade = g.createRadialGradient(0, 0, 20, 0, 0, 230)
    shade.addColorStop(0, 'rgba(60,34,10,.5)')
    shade.addColorStop(1, 'rgba(60,34,10,0)')
    g.save()
    g.translate(14, -h / 2 + 776)
    g.scale(1, 0.24)
    g.fillStyle = shade
    g.fillRect(-240, -240, 480, 480)
    g.restore()
    g.drawImage(hero, -235, -h / 2 + 390, 470, 470)
  }

  // Three stamps. A missed one stays an empty outline, so the difference does not depend on colour.
  STARS.forEach((k, i) => {
    const x = (i - 1) * 256
    const y = 262 + (i === 1 ? -14 : 0)
    g.save()
    g.translate(x, y)
    g.rotate((i - 1) * 0.09)
    star(g, 0, 0, 112)
    g.lineJoin = 'round'
    if (f.stars[k]) {
      const gold = g.createLinearGradient(0, -110, 0, 110)
      gold.addColorStop(0, '#ffcf4d')
      gold.addColorStop(1, '#dd9410')
      g.fillStyle = gold
      g.strokeStyle = '#7a4d05'
      g.lineWidth = 9
      g.shadowColor = 'rgba(90,50,0,.45)'
      g.shadowBlur = 16
      g.shadowOffsetY = 9
      g.fill()
      g.shadowColor = 'transparent'
      g.stroke()
    } else {
      g.setLineDash([17, 14])
      g.strokeStyle = '#a58d5f'
      g.lineWidth = 7
      g.stroke()
    }
    g.restore()
    g.font = `740 40px ${BODY}`
    g.fillStyle = f.stars[k] ? INK : '#8a744b'
    g.fillText(LABEL[k], x, 412)
  })

  // Price and floor.
  g.strokeStyle = 'rgba(80,54,22,.42)'
  g.lineWidth = 3
  g.setLineDash([3, 13])
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(-w / 2 + 70, 458)
  g.lineTo(w / 2 - 70, 458)
  g.stroke()
  g.setLineDash([])
  for (const [x, label, value] of [
    [-200, 'Price', f.cost],
    [200, 'Floor', f.area],
  ] as const) {
    g.fillStyle = INK
    g.font = `850 136px ${TALL}`
    g.fillText(String(value), x, 578)
    g.font = `620 40px ${BODY}`
    g.fillStyle = '#6f5c3f'
    g.fillText(label, x, 622)
  }
  g.restore()

  g.textAlign = 'center'
  g.fillStyle = '#f3ead8'
  g.font = `700 46px ${BODY}`
  g.shadowColor = '#000'
  g.shadowBlur = 14
  g.fillText('One order a day, the same for everyone', W / 2, 1762)
  // A picture often travels without its text. The address goes along, unless it only works at home.
  if (location.hostname !== 'localhost') {
    g.font = `600 40px ${BODY}`
    g.fillStyle = '#c9b48c'
    g.fillText(location.host + location.pathname.replace(/\/$/, ''), W / 2, 1822, W - 120)
  }
  g.shadowBlur = 0
}
