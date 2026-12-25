import { useEffect } from 'react'
import { play as sound } from '../audio/sound'
import { LEVELS } from '../levels/levels'
import type { Report } from '../sim/report'
import { STARS, type Star } from '../sim/types'
import { actions, levelOf, NO_STARS, nudgeOf, useGame } from '../store/game'
import { DAYS } from '../daily/day'
import { DailyNotes } from './Daily'
import { BulbIcon, CheckIcon, CoinIcon, CrossIcon, FloorIcon, ShareIcon, StarFull, StarIcon } from './icons'

const LABEL: Record<Star, string> = { order: 'Order', budget: 'Budget', area: 'Floor' }

export function Result() {
  const report = useGame((s) => s.report)
  const mode = useGame((s) => s.mode)
  return mode === 'result' && report ? <Sheet report={report} /> : null
}

function verdict(r: Report, all: boolean) {
  if (r.status === 'spoiled') return 'Sent back'
  if (r.status === 'stuck') return 'The line is stuck'
  if (r.status === 'short') return r.icon === 'wrong' ? 'Wrong parts' : 'Too slow'
  return STARS.every((k) => r.stars[k]) ? 'Perfect line' : all ? 'All three stars' : 'Order met'
}

function Sheet({ report }: { report: Report }) {
  const level = useGame(levelOf)
  const index = useGame((s) => s.levelIndex)
  const earned = useGame((s) => s.stars[level.id]) ?? NO_STARS
  const nudge = useGame(nudgeOf)
  const met = report.status === 'met'
  const all = STARS.every((k) => earned[k])
  const daily = useGame((s) => s.daily)
  const next = !daily && index + 1 < LEVELS.length

  useEffect(() => {
    if (!met) return
    const timers = STARS.map((k, i) => window.setTimeout(() => sound.star(i, report.stars[k]), 260 + i * 220))
    return () => timers.forEach(clearTimeout)
  }, [met, report])

  const value: Record<Star, string> = {
    order: `${level.docks.reduce((n, d, i) => n + Math.min(report.delivered[i], d.perMinute), 0)} of ${level.docks.reduce((n, d) => n + d.perMinute, 0)}`,
    budget: `${report.cost} of ${level.budget}`,
    area: `${report.area} of ${level.area}`,
  }
  return (
    <section className="result" aria-label="Result">
      <h2>{verdict(report, all)}</h2>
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
      {!met && !all && <p className="rule">Stars count once the order is met.</p>}
      <p className="why">{report.sentence}</p>
      {report.why && (
        <p className="spot">
          <CheckIcon /> {report.why.text}
        </p>
      )}
      {nudge && (
        <p className="nudge">
          <BulbIcon /> {nudge}
        </p>
      )}
      {earned[level.ideaAfter] && met && (
        <p className="idea">
          <b>{level.idea.name}</b> {level.idea.text}
        </p>
      )}
      {all && met && <Compare />}
      {met && daily && <DailyNotes count={DAYS} />}
      <div className="buttons">
        <button className={met ? 'plain' : 'main'} onClick={actions.stop} autoFocus={!met}>
          {!met ? 'Fix it' : all ? 'Back to the line' : 'Improve this line'}
        </button>
        {met && next && (
          <button className="main" onClick={() => actions.openLevel(index + 1)} autoFocus>
            Next level
          </button>
        )}
        {met && daily && (
          <button className="main" onClick={() => useGame.setState({ panel: 'share' })} autoFocus>
            <ShareIcon /> Share
          </button>
        )}
        {met && !next && !daily && (
          <button className="main" onClick={() => useGame.setState({ panel: 'map' })} autoFocus>
            Level map
          </button>
        )}
      </div>
    </section>
  )
}

/** After three stars: the player's own records next to the best layouts we know. */
function Compare() {
  const level = useGame(levelOf)
  const best = useGame((s) => s.best[level.id])
  if (!best) return null
  const { par } = level
  const beaten = best.cost < par.cost || best.area < par.area
  const equal = best.cost === par.cost && best.area === par.area
  return (
    <table className="compare">
      <caption>
        {beaten ? 'You beat our best layout.' : equal ? 'As good as our best layout.' : 'There is still something to save.'}
      </caption>
      <thead>
        <tr>
          <td />
          <th>
            <CoinIcon /> Price
          </th>
          <th>
            <FloorIcon /> Floor
          </th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th>Your best</th>
          <td className={best.cost <= par.cost ? 'good' : ''}>{best.cost}</td>
          <td className={best.area <= par.area ? 'good' : ''}>{best.area}</td>
        </tr>
        <tr>
          <th>Our best</th>
          <td>{par.cost}</td>
          <td>{par.area}</td>
        </tr>
      </tbody>
    </table>
  )
}
