import { useEffect } from 'react'
import { play as sound } from '../audio/sound'
import { LEVELS } from '../levels/levels'
import { STARS, type Star } from '../sim/types'
import { actions, levelOf, NO_STARS, useGame } from '../store/game'
import { CheckIcon, CrossIcon, StarFull, StarIcon } from './icons'

const LABEL: Record<Star, string> = { order: 'Order', budget: 'Budget', area: 'Floor' }

export function Result() {
  const report = useGame((s) => s.report)
  const mode = useGame((s) => s.mode)
  return mode === 'result' && report ? <Sheet /> : null
}

function Sheet() {
  const report = useGame((s) => s.report)!
  const level = useGame(levelOf)
  const index = useGame((s) => s.levelIndex)
  const earned = useGame((s) => s.stars[level.id]) ?? NO_STARS
  const met = report.status === 'met'
  const all = STARS.every((k) => earned[k])
  const next = index + 1 < LEVELS.length
  const goal = level.order.perMinute

  useEffect(() => {
    if (!met) return
    const timers = STARS.map((k, i) => window.setTimeout(() => sound.star(i, report.stars[k]), 260 + i * 220))
    return () => timers.forEach(clearTimeout)
  }, [met, report])

  const value: Record<Star, string> = {
    order: `${report.delivered} of ${goal}`,
    budget: `${report.cost} of ${level.budget}`,
    area: `${report.area} of ${level.area}`,
  }
  return (
    <section className="result" aria-label="Result">
      <h2>{!met ? 'Not enough yet' : STARS.every((k) => report.stars[k]) ? 'Perfect line' : all ? 'All three stars' : 'Order met'}</h2>
      <ul className="stars">
        {STARS.map((k, i) => {
          const won = report.stars[k]
          const before = !won && earned[k]
          return (
            <li key={k} className={won ? 'won' : before ? 'before' : 'missed'} style={{ animationDelay: `${0.18 + i * 0.22}s` }}>
              {won || before ? <StarFull className="star" /> : <StarIcon className="star" />}
              <b>{LABEL[k]}</b>
              <span>
                {won || before ? <CheckIcon /> : k === 'order' || met ? <CrossIcon /> : null}
                {before ? 'Earned before' : value[k]}
              </span>
            </li>
          )
        })}
      </ul>
      {!met && <p className="rule">Stars count once the order is met.</p>}
      <p className="why">{report.sentence}</p>
      {earned[level.ideaAfter] && met && (
        <p className="idea">
          <b>{level.idea.name}</b> {level.idea.text}
        </p>
      )}
      <div className="buttons">
        <button className={met ? 'plain' : 'main'} onClick={actions.stop} autoFocus={!met}>
          {!met ? 'Fix the line' : all ? 'Back to the line' : 'Improve this line'}
        </button>
        {met && next && (
          <button className="main" onClick={() => actions.openLevel(index + 1)} autoFocus>
            Next level
          </button>
        )}
      </div>
    </section>
  )
}
