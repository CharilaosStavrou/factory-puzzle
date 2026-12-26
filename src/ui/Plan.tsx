import { useEffect, useMemo, useRef, useState } from 'react'
import { TICKS } from '../sim/catalog'
import { PLAN_SPAN, planOf, restsOn, sayRow } from '../sim/plan'
import { levelOfDesign } from '../share/blueprint'
import { isEditing, levelOf, useGame } from '../store/game'
import { runner } from '../store/runner'
import { CupIcon, WrenchIcon } from './icons'

/** The plan of all stops and pauses, on show before the run. During the run a needle moves along it. */
export function Plan() {
  const level = useGame(levelOf)
  const editing = useGame(isEditing)
  const building = useGame((s) => (isEditing(s) ? s.pieces : null))
  const plan = useGame((s) => s.maker?.plan)
  // The editor knows two sources and two docks. Only those on the floor have a timetable.
  const rows = useMemo(() => planOf(editing && plan ? levelOfDesign(plan, building!) : level), [level, editing, plan, building])
  const running = useGame((s) => s.mode !== 'build')
  const [page, setPage] = useState(0)
  const needle = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!running) return setPage(0)
    let frame = 0
    const move = () => {
      frame = requestAnimationFrame(move)
      const seconds = (runner.sim ? runner.sim.tick + runner.alpha : 0) / TICKS
      setPage(Math.floor(seconds / PLAN_SPAN))
      if (needle.current) needle.current.style.left = `${((seconds % PLAN_SPAN) / PLAN_SPAN) * 100}%`
    }
    move()
    return () => cancelAnimationFrame(frame)
  }, [running, level])

  if (!rows.length) return null
  return (
    <section className="plan" data-edge="top" aria-label="Plan of stops">
      <ul className="sr">
        {rows.map((r) => (
          <li key={r.key}>{sayRow(r)}</li>
        ))}
      </ul>
      <div className="names" aria-hidden="true">
        {rows.map((r) => (
          <span key={r.key}>{r.name}</span>
        ))}
        <small>seconds</small>
      </div>
      <div className="chart" aria-hidden="true">
        {rows.map((r) => (
          <div key={r.key} className={r.what}>
            {restsOn(r, page).map(({ at, length }) => (
              <i key={at} style={{ left: `${(at / PLAN_SPAN) * 100}%`, width: `${(length / PLAN_SPAN) * 100}%` }}>
                {length >= 5 && (
                  <>
                    {r.what === 'stop' ? <WrenchIcon /> : <CupIcon />}
                    {Math.round(length)}
                  </>
                )}
              </i>
            ))}
          </div>
        ))}
        <div className="axis">
          {[20, 40, 60].map((t) => (
            <small key={t} style={{ left: `${(t / PLAN_SPAN) * 100}%` }}>
              {page * PLAN_SPAN + t}
            </small>
          ))}
        </div>
        {running && <span className="needle" ref={needle} />}
      </div>
    </section>
  )
}
