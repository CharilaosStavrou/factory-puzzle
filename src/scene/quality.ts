import type { Quality } from '../store/game'
import { useGame } from '../store/game'

export const LEVELS_OF_QUALITY: Quality[] = ['high', 'medium', 'low']

export const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820

/** 60 on a laptop, 30 on a phone. Auto quality steps down when the picture stays below this. */
export const targetFps = () => (isPhone() ? 30 : 60)

export const DPR: Record<Quality, number> = { high: 2, medium: 1.5, low: 1 }
const COARSE = 0.6
export const dprOf = (q: Quality, coarse: boolean) => Math.min(devicePixelRatio, q === 'low' && coarse ? COARSE : DPR[q])

export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
}

const isSoftware = (name: string) => /swiftshader|llvmpipe|software|basic render/i.test(name)

export function firstQuality(gpu: string): { quality: Quality; coarse: boolean } {
  if (isSoftware(gpu)) return { quality: 'low', coarse: true }
  return { quality: isPhone() ? 'medium' : 'high', coarse: false }
}

/** Seconds of steady slowness before stepping down, long enough to ignore a hiccup. */
const PATIENCE = 2.5

type Setting = { quality: Quality; coarse: boolean }

/** The next cheaper setting, or null at the bottom. */
export function stepDown({ quality, coarse }: Setting): Setting | null {
  const next = LEVELS_OF_QUALITY[LEVELS_OF_QUALITY.indexOf(quality) + 1]
  if (next) return { quality: next, coarse: false }
  return coarse ? null : { quality, coarse: true }
}

/**
 * Lowers the quality while the frame rate stays under the target. If a step does not help, something
 * else is the limit, such as a battery saver that caps the browser at 30, so it is taken back.
 */
export class AutoQuality {
  private frames = 0
  private time = 0
  private warmup = 2
  private tried: { from: Setting; fps: number } | null = null
  private settled = false

  frame(dt: number) {
    const s = useGame.getState()
    if (s.qualitySetting !== 'auto' || s.panel === 'perf' || document.hidden || dt > 1) return
    if (this.warmup > 0) {
      this.warmup -= dt
      return
    }
    this.frames++
    this.time += dt
    if (this.time < PATIENCE) return
    const change = this.judge(this.frames / this.time, targetFps(), s)
    this.frames = this.time = 0
    if (!change) return
    useGame.setState(change)
    this.warmup = 2
  }

  /** Decides what to change after measuring `fps` at `now`. */
  judge(fps: number, target: number, now: Setting): Setting | null {
    if (this.settled) return null
    if (this.tried && fps < this.tried.fps * 1.08) {
      this.settled = true
      return this.tried.from
    }
    if (fps >= target * 0.8) return null
    const next = stepDown(now)
    this.tried = next && { from: { quality: now.quality, coarse: now.coarse }, fps }
    return next
  }
}
