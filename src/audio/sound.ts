import { useGame } from '../store/game'

/**
 * Every sound is made here from oscillators and noise, so there are no audio files and nothing to
 * license. The audio context starts on the first tap or key, as browsers require.
 */
let ctx: AudioContext | null = null
let out: GainNode
let noise: AudioBuffer
let motor: { gain: GainNode; tone: OscillatorNode } | null = null
const last = new Map<string, number>()

export function wakeSound() {
  if (!ctx) {
    const Ctor = window.AudioContext
    if (!Ctor) return
    ctx = new Ctor()
    const squash = ctx.createDynamicsCompressor()
    out = ctx.createGain()
    out.gain.value = useGame.getState().muted ? 0 : 0.8
    out.connect(squash).connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

useGame.subscribe((s, prev) => {
  if (ctx && s.muted !== prev.muted) out.gain.setTargetAtTime(s.muted ? 0 : 0.8, ctx.currentTime, 0.03)
})

/** Drops repeats that come too fast, so 8x speed does not turn into a buzz. */
function ready(name: string, gap: number) {
  if (!ctx || ctx.state !== 'running') return false
  if (ctx.currentTime - (last.get(name) ?? -1) < gap) return false
  last.set(name, ctx.currentTime)
  return true
}

function tone(from: number, to: number, time: number, gain: number, type: OscillatorType = 'sine', delay = 0, attack = 0.003) {
  const c = ctx!
  const t = c.currentTime + delay
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + time)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + time)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + time + 0.02)
}

function hiss(freq: number, q: number, time: number, gain: number, type: BiquadFilterType = 'bandpass', delay = 0, attack = 0.002) {
  const c = ctx!
  const t = c.currentTime + delay
  const n = c.createBufferSource()
  const f = c.createBiquadFilter()
  const g = c.createGain()
  n.buffer = noise
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + time)
  n.connect(f).connect(g).connect(out)
  n.start(t, Math.random() * 0.5, time + 0.05)
}

const SCALE = [0, 2, 4, 7, 9]
const note = (step: number, base = 392) => base * 2 ** ((SCALE[step % 5] + 12 * Math.floor(step / 5)) / 12)
const bell = (f: number, gain: number, time: number, delay = 0) => {
  tone(f, f, time, gain, 'sine', delay)
  tone(f * 2.76, f * 2.76, time * 0.4, gain * 0.25, 'sine', delay)
  tone(f * 5.4, f * 5.4, time * 0.15, gain * 0.12, 'sine', delay)
}

export const play = {
  pick: () => ready('pick', 0.03) && tone(340, 520, 0.07, 0.12, 'triangle'),
  draw: (n: number) => {
    if (!ready('draw', 0.02)) return
    tone(note(n % 15, 300), note(n % 15, 300), 0.08, 0.13, 'triangle')
    hiss(2600, 2, 0.025, 0.16)
  },
  place: () => {
    if (!ready('place', 0.03)) return
    // Lands together with the bounce, a moment after the piece starts to fall.
    tone(170, 52, 0.16, 0.6, 'sine', 0.12)
    hiss(900, 0.8, 0.05, 0.4, 'lowpass', 0.12)
    tone(1240, 1190, 0.12, 0.035, 'square', 0.125)
  },
  rotate: () => {
    if (!ready('rotate', 0.05)) return
    for (const d of [0, 0.045, 0.09]) hiss(3200, 5, 0.02, 0.3, 'bandpass', d)
    tone(260, 300, 0.09, 0.1, 'triangle', 0.09)
  },
  remove: () => {
    if (!ready('remove', 0.03)) return
    tone(330, 110, 0.13, 0.18, 'triangle')
    hiss(1400, 1, 0.07, 0.14)
  },
  undo: () => ready('undo', 0.03) && (hiss(1800, 3, 0.03, 0.2), tone(420, 340, 0.07, 0.1, 'triangle')),
  deny: () => {
    if (!ready('deny', 0.1)) return
    tone(120, 95, 0.1, 0.35, 'triangle')
    tone(105, 80, 0.13, 0.35, 'triangle', 0.11)
  },
  hit: () => {
    if (!ready('hit', 0.07)) return
    tone(115, 36, 0.22, 0.75)
    hiss(1500, 0.7, 0.07, 0.5, 'lowpass')
    for (const [f, g] of [
      [437, 0.05],
      [1130, 0.035],
      [1790, 0.02],
    ])
      tone(f, f * 0.995, 0.28, g, 'sine')
    hiss(5200, 1.2, 0.16, 0.05, 'highpass', 0.09, 0.03)
  },
  lift: () => ready('lift', 0.12) && (tone(210, 340, 0.2, 0.045, 'sawtooth'), hiss(2400, 4, 0.05, 0.09)),
  join: () => {
    if (!ready('join', 0.08)) return
    tone(190, 90, 0.1, 0.4)
    hiss(2600, 1.2, 0.05, 0.28)
    bell(880, 0.06, 0.25, 0.04)
  },
  scan: (good: boolean) => {
    if (!ready('scan', 0.08)) return
    if (good) tone(1240, 1250, 0.08, 0.1, 'triangle')
    else for (const d of [0, 0.1]) tone(520, 500, 0.08, 0.1, 'square', d)
  },
  scrap: () => ready('scrap', 0.08) && (hiss(1100, 0.8, 0.14, 0.3, 'lowpass'), tone(150, 70, 0.12, 0.25, 'triangle')),
  miss: () => ready('miss', 0.1) && (tone(80, 45, 0.18, 0.35), hiss(700, 0.6, 0.3, 0.22, 'lowpass', 0.05, 0.05)),
  spray: () => ready('spray', 0.18) && hiss(4600, 0.9, 0.42, 0.1, 'bandpass', 0, 0.12),
  accept: (count: number, goal: number) => {
    // The scale climbs with the order, so the ear hears how close it is.
    if (ready('accept', 0.05)) bell(note(Math.floor((count / goal) * 9), 440), 0.17, 0.35)
  },
  reject: () => ready('reject', 0.12) && tone(150, 120, 0.16, 0.16, 'sawtooth'),
  star: (i: number, won: boolean) => {
    if (!ctx || ctx.state !== 'running') return
    if (won) bell(note(i * 2 + 2, 523), 0.22, 0.7)
    else tone(190, 160, 0.12, 0.12, 'triangle')
  },
  win: () => {
    if (!ready('win', 0.5)) return
    ;[0, 2, 4, 5, 7].forEach((n, i) => bell(note(n, 440), 0.2, 0.9, i * 0.085))
    tone(110, 110, 0.9, 0.2, 'triangle', 0.34)
  },
  lose: () => {
    if (!ready('lose', 0.5)) return
    tone(262, 259, 0.28, 0.16, 'triangle')
    tone(208, 196, 0.45, 0.16, 'triangle', 0.2)
  },
}

/** A quiet motor hum that spins up with the line and winds down when it stops. */
export function hum(on: boolean) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  if (on && !motor) {
    const g = ctx.createGain()
    const f = ctx.createBiquadFilter()
    const a = ctx.createOscillator()
    a.type = 'sawtooth'
    a.frequency.setValueAtTime(28, t)
    a.frequency.exponentialRampToValueAtTime(61, t + 0.7)
    f.type = 'lowpass'
    f.frequency.value = 210
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.5)
    a.connect(f).connect(g).connect(out)
    a.start()
    motor = { gain: g, tone: a }
  } else if (!on && motor) {
    motor.tone.frequency.exponentialRampToValueAtTime(24, t + 0.6)
    motor.gain.gain.cancelScheduledValues(t)
    motor.gain.gain.setTargetAtTime(0.0001, t, 0.16)
    motor.tone.stop(t + 0.9)
    motor = null
  }
}
