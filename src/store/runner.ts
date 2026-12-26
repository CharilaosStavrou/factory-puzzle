import { TICKS } from '../sim/catalog'
import { forecast, slowest, type Forecast } from '../sim/report'
import { createSim, step, type Sim, type SimEvent } from '../sim/sim'
import { actions, levelOf, STRESS_FLOOR, useGame } from './game'

/** Seconds to enjoy the last box before the result appears. */
const CHEER = 1.5
/** The factory behind the start screen keeps its own steady pace. */
const STROLL = 2
/** The longest a player has to watch a line that cannot make it, in real seconds. */
export const PATIENCE = 6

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
  /** The outcome, known from the first step because the line is deterministic. */
  private known: Forecast | null = null
  private watched = 0
  private owed = 0
  private rest = 0
  private listeners = new Set<Listener>()

  listen(fn: Listener) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  start() {
    const s = useGame.getState()
    const level = levelOf(s)
    this.sim = createSim(level, s.pieces)
    // The factory behind the start screen has no end to look ahead to.
    this.known = level.endless ? null : forecast(level, s.pieces)
    this.watched = this.owed = this.alpha = 0
    this.hot = []
  }

  clear() {
    this.sim = null
    this.known = null
    this.hot = []
  }

  advance(dt: number) {
    const { mode, speed, report } = useGame.getState()
    const { sim, known } = this
    if (!sim || (!known && !sim.level.endless)) return
    // A failed line keeps moving behind the verdict, so the player can still see where it jams.
    if (mode !== 'run' && !(mode === 'result' && report?.status !== 'met')) return
    if (sim.status === 'running') {
      // After a long pause, such as a hidden tab, carry on instead of racing to catch up.
      const real = Math.min(dt, 0.25)
      this.watched += real
      this.owed += real * (sim.level.endless ? STROLL : speed) * TICKS
      const events: SimEvent[] = []
      for (; this.owed >= 1 && sim.status === 'running'; this.owed--) events.push(...step(sim))
      this.alpha = sim.status === 'running' ? this.owed : 0
      this.after(sim, events)
    } else if (known?.report.status === 'met') this.rest -= dt
    if (!known) return
    // The performance test only needs a busy floor. Its order can never be met.
    if (mode !== 'run' || useGame.getState().levelIndex === STRESS_FLOOR) return
    // Nobody waits for the end of a minute that is already lost.
    if (known.tellAt !== null) {
      if (sim.tick >= known.tellAt || this.watched >= PATIENCE) actions.finish(known.report)
    } else if (sim.status !== 'running' && this.rest <= 0) actions.finish(known.report)
  }

  /** Jumps to the end of the run. The result is the same as watching it. */
  skip() {
    const { sim, known } = this
    if (!sim || !known || useGame.getState().mode !== 'run') return
    if (known.tellAt !== null) return actions.finish(known.report)
    if (sim.status !== 'running') return
    while (sim.status === 'running') step(sim)
    this.alpha = 0
    this.after(sim, [{ type: 'end', status: sim.status }])
  }

  private after(sim: Sim, events: SimEvent[]) {
    // A finished order has nothing left to warn about.
    this.hot = sim.status === 'met' || sim.level.endless ? [] : slowest(sim)
    if (sim.status === 'met') this.rest = CHEER
    // Nobody counts what the start screen makes.
    if (sim.level.endless) return
    const { live, mode } = useGame.getState()
    if (mode !== 'run') return
    const seconds = sim.clockStart === null ? null : Math.floor((sim.tick - sim.clockStart) / TICKS)
    if (live.seconds !== seconds || live.delivered.some((n, i) => n !== sim.delivered[i])) {
      useGame.setState({ live: { delivered: [...sim.delivered], seconds } })
    }
    if (events.length) for (const fn of this.listeners) fn(events, sim)
  }
}

export const runner = new Runner()

useGame.subscribe((s, prev) => {
  if (s.mode === 'run' && prev.mode !== 'run') runner.start()
  else if (s.mode === 'build' && prev.mode !== 'build') runner.clear()
  else if (levelOf(s) !== levelOf(prev)) runner.clear()
})

// The game opens on the start screen, where the factory is already running.
if (useGame.getState().mode === 'run') runner.start()
