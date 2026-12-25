import { LEVELS } from '../levels/levels'
import { wakeSound } from '../audio/sound'
import { areaOf, costOf } from '../sim/grid'
import { STARS } from '../sim/types'
import { actions, levelOf, NO_STARS, shownPieces, useGame } from '../store/game'
import { BoxIcon, CheckIcon, ClockIcon, CoinIcon, FloorIcon, GearIcon, MuteIcon, SoundIcon, StarFull, StarIcon, WarnIcon } from './icons'

export function TopBar() {
  const levelIndex = useGame((s) => s.levelIndex)
  const stars = useGame((s) => s.stars)
  const muted = useGame((s) => s.muted)
  return (
    <header className="topbar" data-edge="top">
      <nav className="levels" aria-label="Levels">
        {LEVELS.map((l, i) => {
          const won = stars[l.id] ?? NO_STARS
          const n = STARS.filter((k) => won[k]).length
          return (
            <button
              key={l.id}
              className="level"
              aria-current={i === levelIndex ? 'page' : undefined}
              aria-label={`Level ${i + 1}, ${l.name}, ${n} of 3 stars`}
              onClick={() => {
                wakeSound()
                actions.openLevel(i)
              }}
            >
              <b>{i + 1}</b>
              <span className="pips">{STARS.map((k) => (won[k] ? <StarFull key={k} /> : <StarIcon key={k} />))}</span>
            </button>
          )
        })}
      </nav>
      <div className="corner">
        <button
          className="round"
          aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
          onClick={() => (wakeSound(), useGame.setState({ muted: !muted }))}
        >
          {muted ? <MuteIcon /> : <SoundIcon />}
        </button>
        <button className="round" aria-label="Settings" onClick={() => useGame.setState({ panel: 'settings' })}>
          <GearIcon />
        </button>
      </div>
    </header>
  )
}

const clock = (seconds: number | null) => `0:${String(Math.max(0, 60 - (seconds ?? 0)) % 60).padStart(2, '0')}`

/** The job ticket: what to make, and what it may cost. During a run it becomes the scoreboard. */
export function Ticket() {
  const level = useGame(levelOf)
  const cost = useGame((s) => costOf(shownPieces(s)))
  const area = useGame((s) => areaOf(shownPieces(s)))
  const mode = useGame((s) => s.mode)
  const live = useGame((s) => s.live)
  const { order } = level
  const what = `${order.paint === 'none' ? '' : `${order.paint} `}boxes`
  const running = mode !== 'build'
  return (
    <section className={running ? 'ticket running' : 'ticket'} data-edge="top" aria-label="Order">
      <span className="eyelet" />
      <span className={`goods ${order.paint}`}>
        <BoxIcon />
      </span>
      <div className="order">
        <p className="what">
          <strong key={running ? live.delivered : 'goal'}>
            {running ? live.delivered : order.perMinute}
            {running && <i>/{order.perMinute}</i>}
          </strong>
          <span>
            {what}
            <small>
              {running ? (
                <>
                  <ClockIcon /> {live.seconds === null ? 'Warming up' : `${live.seconds === 0 ? '1:00' : clock(live.seconds)} left`}
                </>
              ) : (
                'every minute'
              )}
            </small>
          </span>
        </p>
      </div>
      <dl className="limits">
        <Limit label="Budget" icon={<CoinIcon />} value={cost} max={level.budget} />
        <Limit label="Floor" icon={<FloorIcon />} value={area} max={level.area} />
      </dl>
      <span className="progress" style={{ transform: `scaleX(${running ? live.delivered / order.perMinute : 0})` }} />
    </section>
  )
}

function Limit({ label, icon, value, max }: { label: string; icon: React.ReactNode; value: number; max: number }) {
  const over = value > max
  return (
    <div className={over ? 'limit over' : 'limit'}>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>
        <b>{value}</b> / {max}
        {over ? <WarnIcon aria-label="over the limit" aria-hidden={false} role="img" /> : value > 0 ? <CheckIcon /> : null}
      </dd>
    </div>
  )
}
