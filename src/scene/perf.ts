import type { WebGLRenderer } from 'three'
import { actions, useGame, type Quality } from '../store/game'
import { DPR, gpuName, LEVELS_OF_QUALITY, targetFps } from './quality'

export interface PerfRow {
  quality: Quality
  fps: number
  low: number
  worst: number
  calls: number
  triangles: number
}

export interface PerfState {
  running: boolean
  progress: number
  rows: PerfRow[]
  gpu: string
}

const WARMUP = 1
const SAMPLE = 3

/** Runs a packed floor at each quality level and measures real frames. */
class Perf {
  state: PerfState = { running: false, progress: 0, rows: [], gpu: '' }
  private listeners = new Set<() => void>()
  private times: number[] = []
  private clock = 0
  private index = 0
  private before: Pick<ReturnType<typeof useGame.getState>, 'quality' | 'qualitySetting' | 'coarse'> | null = null
  private restore: (() => void) | null = null
  private calls = 0
  private triangles = 0
  private hooked: WebGLRenderer | null = null

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  snapshot = () => this.state
  private set(next: Partial<PerfState>) {
    this.state = { ...this.state, ...next }
    this.listeners.forEach((fn) => fn())
  }

  start() {
    const { quality, qualitySetting, coarse } = useGame.getState()
    this.before = { quality, qualitySetting, coarse }
    this.index = 0
    this.restore ??= actions.openStress()
    this.begin()
    this.set({ running: true, progress: 0, rows: [] })
  }

  private begin() {
    this.clock = 0
    this.times = []
    useGame.setState({ quality: LEVELS_OF_QUALITY[this.index], coarse: false })
  }

  stop() {
    if (!this.before) return
    this.restore?.()
    this.restore = null
    useGame.setState(this.before)
    this.before = null
    this.set({ running: false })
  }

  frame(dt: number, gl: WebGLRenderer) {
    if (this.hooked !== gl) {
      // With post-processing there are several passes per frame, so count them all.
      this.hooked = gl
      gl.info.autoReset = false
    }
    this.calls = gl.info.render.calls
    this.triangles = gl.info.render.triangles
    gl.info.reset()
    if (!this.state.running) return
    this.clock += dt
    if (this.clock < WARMUP) return
    this.times.push(dt * 1000)
    const total = LEVELS_OF_QUALITY.length
    const progress = (this.index + Math.min(1, (this.clock - WARMUP) / SAMPLE)) / total
    if (progress - this.state.progress > 0.02) this.set({ progress })
    if (this.clock < WARMUP + SAMPLE) return

    const sorted = [...this.times].sort((a, b) => b - a)
    const mean = (list: number[]) => list.reduce((n, t) => n + t, 0) / list.length
    const rows = [
      ...this.state.rows,
      {
        quality: LEVELS_OF_QUALITY[this.index],
        fps: 1000 / mean(sorted),
        low: 1000 / mean(sorted.slice(0, Math.max(1, Math.round(sorted.length / 100)))),
        worst: sorted[0],
        calls: this.calls,
        triangles: this.triangles,
      },
    ]
    this.set({ rows, gpu: gpuName(gl.getContext()) })
    this.index++
    if (this.index < total) this.begin()
    else {
      this.set({ progress: 1 })
      this.stop()
    }
  }
}

export const perf = new Perf()

export function perfText({ rows, gpu }: PerfState) {
  const head = [
    'Factory Puzzle performance',
    `GPU: ${gpu}`,
    `Screen: ${innerWidth} x ${innerHeight} at ${devicePixelRatio}x`,
    `Browser: ${navigator.userAgent}`,
    `Target: ${targetFps()} FPS`,
  ]
  const lines = rows.map(
    (r) =>
      `${r.quality} (up to ${DPR[r.quality]}x): ${r.fps.toFixed(1)} FPS, slowest 1% ${r.low.toFixed(1)} FPS, worst frame ${r.worst.toFixed(0)} ms, ${r.calls} draw calls, ${Math.round(r.triangles / 1000)}k triangles`,
  )
  return [...head, ...lines].join('\n')
}
