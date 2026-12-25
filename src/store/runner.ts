import { TICKS } from '../sim/catalog'
import { makeReport, slowest } from '../sim/report'
import { createSim, step, type Sim, type SimEvent } from '../sim/sim'
import { actions, levelOf, useGame } from './game'

/** Seconds to enjoy the last box, or to look at the queue, before the result appears. */
const PAUSE = { met: 1.5, short: 0.7, stuck: 0.7 }

type Listener = (events: SimEvent[], sim: Sim) => void

/**
 * Ties the simulation to real time. Frames only decide how many fixed steps are due, never how big
 * a step is, so the outcome is the same at any speed and frame rate.
 */
class Runner {
  sim: Sim | null = null
  /** How far the picture is between two steps, 0 to 1. */
  alpha = 0
  hot: number[] = []
  private owed = 0
  private rest = 0
  private listeners = new Set<Listener>()

  listen(fn: Listener) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  start() {
    const s = useGame.getState()
    this.sim = createSim(levelOf(s), s.pieces)
    this.owed = this.alpha = 0
    this.hot = []
  }

  clear() {
    this.sim = null
    this.hot = []
  }

  advance(dt: number) {
    const { mode, speed } = useGame.getState()
    const sim = this.sim
    if (!sim || mode !== 'run') return
    if (sim.status === 'running') {
      // After a long pause, such as a hidden tab, carry on instead of racing to catch up.
      this.owed += Math.min(dt, 0.25) * speed * TICKS
      const events: SimEvent[] = []
      for (; this.owed >= 1 && sim.status === 'running'; this.owed--) events.push(...step(sim))
      this.alpha = sim.status === 'running' ? this.owed : 0
      this.after(sim, events)
    } else {
      this.rest -= dt
      if (this.rest <= 0) actions.finish(makeReport(sim, useGame.getState().pieces))
    }
  }

  /** Jumps to the end of the run. The result is the same as watching it. */
  skip() {
    const sim = this.sim
    if (!sim || sim.status !== 'running') return
    while (sim.status === 'running') step(sim)
    this.alpha = 0
    this.after(sim, [{ type: 'end', status: sim.status }])
  }

  private after(sim: Sim, events: SimEvent[]) {
    // A finished order has nothing left to warn about.
    this.hot = sim.status === 'met' ? [] : slowest(sim)
    if (sim.status !== 'running') this.rest = PAUSE[sim.status]
    const seconds = sim.clockStart === null ? null : Math.floor((sim.tick - sim.clockStart) / TICKS)
    const { live } = useGame.getState()
    if (live.delivered !== sim.delivered || live.seconds !== seconds) {
      useGame.setState({ live: { delivered: sim.delivered, seconds } })
    }
    if (events.length) for (const fn of this.listeners) fn(events, sim)
  }
}

export const runner = new Runner()

useGame.subscribe((s, prev) => {
  if (s.mode === 'run' && prev.mode !== 'run') runner.start()
  else if (s.mode === 'build' && prev.mode !== 'build') runner.clear()
  else if (s.levelIndex !== prev.levelIndex) runner.clear()
})
