import { Fragment, type ReactNode } from 'react'
import { wakeSound } from '../audio/sound'
import { areaOf, costOf } from '../sim/grid'
import { STARS, type PartKind } from '../sim/types'
import { actions, levelOf, NO_STARS, shownPieces, useGame, type Stars } from '../store/game'
import { maker } from '../store/maker'
import {
  BoxIcon,
  BulbIcon,
  CheckIcon,
  ClockIcon,
  CoinIcon,
  CrateIcon,
  FloorIcon,
  GearIcon,
  HomeIcon,
  MapIcon,
  MuteIcon,
  PencilIcon,
  SheetIcon,
  SoundIcon,
  StarFull,
  StarIcon,
  WarnIcon,
} from './icons'

export function TopBar() {
  const place = useGame((s) => (s.maker ? s.maker.stage : s.shared ? 'shared' : 'game'))
  const muted = useGame((s) => s.muted)
  const hintsOpen = useGame((s) => s.hintsOpen)
  // After two tries without the point of the level, the bulb asks for attention.
  const offer = useGame((s) => s.tries >= 2 && s.hints === 0)
  return (
    <header className="topbar" data-edge="top">
      {place === 'game' ? <MapButton /> : place === 'solve' ? <EditButton /> : <HomeButton />}
      <div className="corner">
        {place === 'game' && (
          <button
            className={offer ? 'round offer' : 'round'}
            aria-label="Hint"
            aria-expanded={hintsOpen}
            onClick={() => (wakeSound(), hintsOpen ? useGame.setState({ hintsOpen: false }) : actions.hint())}
          >
            <BulbIcon />
          </button>
        )}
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

const Pips = ({ won }: { won: Stars }) => (
  <span className="pips">
    {STARS.map((k) => (
      <Fragment key={k}>{won[k] ? <StarFull /> : <StarIcon />}</Fragment>
    ))}
  </span>
)

function MapButton() {
  const index = useGame((s) => s.levelIndex)
  const level = useGame(levelOf)
  const daily = useGame((s) => s.daily)
  const won = useGame((s) => s.stars[level.id]) ?? NO_STARS
  const n = STARS.filter((k) => won[k]).length
  return (
    <button
      className="level"
      aria-label={`Level map. Now on ${daily ? 'the daily puzzle' : `level ${index + 1}`}, ${level.name}, ${n} of 3 stars`}
      onClick={() => {
        wakeSound()
        useGame.setState({ panel: 'map' })
      }}
    >
      <MapIcon />
      <b className={daily ? 'day' : ''}>
        {/* On a phone on its side only the part before the span fits. */}
        {daily ? level.name.split(' ', 2).join(' ') : index + 1} <span>{daily ? level.name.split(' ')[2] : level.name}</span>
      </b>
      <Pips won={won} />
    </button>
  )
}

/** Out of the editor, or out of a level that somebody sent. */
function HomeButton() {
  const name = useGame((s) => (s.maker ? 'Level editor' : levelOf(s).name))
  const shared = useGame((s) => s.shared)
  const won = useGame((s) => s.stars[levelOf(s).id]) ?? NO_STARS
  return (
    <button className="level" aria-label={`To the start screen. Now in ${name}`} onClick={() => (wakeSound(), actions.goHome())}>
      <HomeIcon />
      <b className="whole">{name}</b>
      {shared && <Pips won={won} />}
    </button>
  )
}

function EditButton() {
  return (
    <button className="level" onClick={() => (wakeSound(), maker.edit())}>
      <PencilIcon />
      <b className="whole">Edit the level</b>
    </button>
  )
}

const clock = (seconds: number | null) => `0:${String(Math.max(0, 60 - (seconds ?? 0)) % 60).padStart(2, '0')}`

const NAMES = { sheet: 'sheets', box: 'boxes', crate: 'crates' }
const lidDiffers = (p: PartKind) => p.shape === 'crate' && (p.lid ?? 'none') !== p.paint
export const goodsName = (p: PartKind) =>
  lidDiffers(p)
    ? p.lid === 'blue'
      ? 'crates, blue lid'
      : 'blue, plain lid'
    : `${p.paint === 'none' ? '' : `${p.paint} `}${NAMES[p.shape]}`

export function Goods({ kind }: { kind: PartKind }) {
  const Icon = { sheet: SheetIcon, box: BoxIcon, crate: CrateIcon }[kind.shape]
  return (
    <span className={`goods ${kind.paint} ${kind.cracked ? 'cracked' : ''} ${lidDiffers(kind) ? 'two' : ''}`}>
      <Icon />
    </span>
  )
}

/** The job ticket: what to make, and what it may cost. During a run it becomes the scoreboard. */
export function Ticket() {
  const level = useGame(levelOf)
  const cost = useGame((s) => costOf(shownPieces(s)))
  const area = useGame((s) => areaOf(shownPieces(s)))
  const running = useGame((s) => s.mode !== 'build')
  const live = useGame((s) => s.live)
  const solving = useGame((s) => !!s.maker)
  const { docks } = level
  const many = docks.length > 1
  const made = (i: number) => live.delivered[i] ?? 0
  const share = docks.reduce((n, d, i) => n + Math.min(made(i), d.perMinute), 0) / docks.reduce((n, d) => n + d.perMinute, 0)
  const lost = useGame((s) => s.report !== null && s.report.status !== 'met')
  const time = live.seconds === null ? 'Warming up' : `${live.seconds === 0 ? '1:00' : clock(live.seconds)} left`
  const left = (
    <small>
      {running && !lost ? (
        <>
          <ClockIcon /> {time}
        </>
      ) : lost ? (
        'in one minute'
      ) : many ? (
        'each, every minute'
      ) : (
        'every minute'
      )}
    </small>
  )
  return (
    <section className={`ticket ${running ? 'running' : ''} ${many ? 'many' : ''}`} data-edge="top" aria-label="Order">
      <span className="eyelet" />
      {docks.map((d, i) => (
        <Fragment key={i}>
          <Goods kind={d.wants} />
          <p className="what">
            <strong key={running ? made(i) : 'goal'}>
              {running ? made(i) : d.perMinute}
              {running && <i>/{d.perMinute}</i>}
            </strong>
            {!many && (
              <span>
                {goodsName(d.wants)}
                {left}
              </span>
            )}
          </p>
        </Fragment>
      ))}
      <span className="rest">{many && <span className="what">{left}</span>}</span>
      <dl className="limits">
        <Limit label="Budget" icon={<CoinIcon />} value={cost} max={level.budget} />
        {/* An author sets the floor to beat with the line itself, so there is no limit yet. */}
        <Limit label="Floor" icon={<FloorIcon />} value={area} max={solving ? null : level.area} />
      </dl>
      <span className="progress" style={{ transform: `scaleX(${running ? share : 0})` }} />
    </section>
  )
}

function Limit({ label, icon, value, max }: { label: string; icon: ReactNode; value: number; max: number | null }) {
  const over = max !== null && value > max
  return (
    <div className={over ? 'limit over' : 'limit'}>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>
        <b>{value}</b> {max === null ? (value === 1 ? 'tile' : 'tiles') : `/ ${max}`}
        {max === null ? null : over ? (
          <WarnIcon aria-label="over the limit" aria-hidden={false} role="img" />
        ) : value > 0 ? (
          <CheckIcon />
        ) : null}
      </dd>
    </div>
  )
}
