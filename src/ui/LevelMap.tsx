import { useEffect, useRef, useState } from 'react'
import { wakeSound } from '../audio/sound'
import { CATALOG } from '../sim/catalog'
import { HALLS, LEVELS } from '../levels/levels'
import { STARS } from '../sim/types'
import { actions, isOpen, NO_STARS, useGame } from '../store/game'
import { newPieceOf } from '../store/guide'
import { DailyCard } from './Daily'
import { CrossIcon, HomeIcon, LockIcon, StarFull, StarIcon } from './icons'
import { useThumbs } from './thumbs'

const close = () => useGame.setState({ panel: null })

/** The floor plan: four halls, and one belt that runs through all twenty levels. */
export function LevelMap() {
  const stars = useGame((s) => s.stars)
  const now = useGame((s) => s.levelIndex)
  const thumbs = useThumbs()
  const [denied, setDenied] = useState<number | null>(null)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    return () => d.close()
  }, [])
  const total = LEVELS.reduce((n, l) => n + STARS.filter((k) => stars[l.id]?.[k]).length, 0)

  return (
    <dialog
      ref={ref}
      className="map"
      aria-label="Level map"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <button className="round" aria-label="To the start screen" onClick={actions.goHome}>
          <HomeIcon />
        </button>
        <h2>Factory Puzzle</h2>
        <p className="total">
          <StarFull /> {total} of {LEVELS.length * 3}
        </p>
        <button className="round" aria-label="Close map" onClick={close}>
          <CrossIcon />
        </button>
      </header>
      <DailyCard onOpen={close} />
      {HALLS.map((hall, h) => (
        <section key={hall.name} className={`hall hall-${h}`}>
          <h3>{hall.name}</h3>
          <p>{hall.about}</p>
          <ol>
            {LEVELS.map((l, i) => {
              if (l.hall !== h) return null
              const won = stars[l.id] ?? NO_STARS
              const open = isOpen(stars, i)
              const n = STARS.filter((k) => won[k]).length
              const fresh = newPieceOf(i)
              return (
                <li key={l.id}>
                  <button
                    className={`station ${open ? '' : 'locked'} ${n === 3 ? 'full' : ''} ${denied === i ? 'denied' : ''}`}
                    aria-current={i === now ? 'page' : undefined}
                    aria-disabled={!open}
                    aria-label={`Level ${i + 1}, ${l.name}, ${open ? `${n} of 3 stars` : 'locked'}${fresh ? `, new: ${CATALOG[fresh].name}` : ''}`}
                    onAnimationEnd={() => setDenied(null)}
                    onClick={() => {
                      wakeSound()
                      if (!open) return setDenied(i)
                      if (i !== now) actions.openLevel(i)
                      close()
                    }}
                  >
                    {fresh && thumbs[fresh] && <img src={thumbs[fresh]} alt="" />}
                    <b>{open ? i + 1 : <LockIcon />}</b>
                    <span className="pips">{STARS.map((k) => (won[k] ? <StarFull key={k} /> : <StarIcon key={k} />))}</span>
                  </button>
                  <span className="label">{l.name}</span>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      <p className="note">Meet an order to open the next level. You can leave one for later.</p>
    </dialog>
  )
}
