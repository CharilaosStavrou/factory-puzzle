import { useEffect, useMemo, useRef, useState } from 'react'
import { wakeSound } from '../audio/sound'
import { dateText, firstSeen, idOf, streakOf, weekdayOf, yearText } from '../daily/day'
import { openToday, useToday } from '../daily/today'
import { STARS } from '../sim/types'
import { NO_STARS, useGame } from '../store/game'
import { drawCard, type CardFacts } from './card'
import { CalendarIcon, CheckIcon, CopyIcon, CrossIcon, SaveIcon, ShareIcon, StarFull, StarIcon } from './icons'

const close = () => useGame.setState({ panel: null })

/** The first thing on the map: today's puzzle. */
export function DailyCard({ onOpen }: { onOpen: () => void }) {
  const today = useToday()
  const stars = useGame((s) => s.stars)
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>('ready')
  const won = stars[idOf(today)] ?? NO_STARS
  const n = STARS.filter((k) => won[k]).length
  const streak = streakOf(stars, today)
  const start = async () => {
    wakeSound()
    setState('loading')
    try {
      await openToday()
      onOpen()
    } catch {
      setState('failed')
    }
  }
  return (
    <section className="today" aria-label="Daily puzzle">
      <span className="leaf" aria-hidden="true">
        <small>{weekdayOf(today).slice(0, 3)}</small>
        <b>{dateText(today).split(' ')[0]}</b>
      </span>
      <div>
        <h3>Daily puzzle</h3>
        <p>
          {weekdayOf(today)}, {dateText(today)}
        </p>
        {state === 'failed' ? (
          <p className="soft">It did not load. Check your connection and try again.</p>
        ) : streak > 1 ? (
          <p className="soft">{streak} days in a row</p>
        ) : (
          <p className="soft">Easier on Monday, hardest on Sunday</p>
        )}
      </div>
      <button className="main" disabled={state === 'loading'} onClick={start} aria-label={`Play the daily puzzle, ${n} of 3 stars`}>
        {n ? 'Improve' : state === 'failed' ? 'Try again' : 'Play'}
        <span className="pips">{STARS.map((k) => (won[k] ? <StarFull key={k} /> : <StarIcon key={k} />))}</span>
      </button>
    </section>
  )
}

/** The link that opens today's puzzle on somebody else's phone. */
const link = () => `${location.origin}${location.pathname}#daily`

export function shareText(f: CardFacts) {
  const row = STARS.map((k) => (f.stars[k] ? '★' : '☆')).join('')
  return `Factory Puzzle, ${weekdayOf(f.day)} ${dateText(f.day)}\n${row}  Price ${f.cost}, floor ${f.area}`
}

type Done = 'copied' | 'saved' | 'blocked' | null

/** The share card: what the player reached today, and nothing about how. */
export function Share() {
  const daily = useGame((s) => s.daily)
  const stars = useGame((s) => (daily ? s.stars[daily.level.id] : null))
  const best = useGame((s) => (daily ? s.best[daily.level.id] : null))
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [done, setDone] = useState<Done>(null)
  const facts = useMemo<CardFacts | null>(
    () => (daily && stars && best ? { day: daily.day, stars, ...best, wants: daily.level.docks.map((d) => d.wants) } : null),
    [daily, stars, best],
  )

  useEffect(() => {
    const d = dialog.current
    if (!d || !facts) return
    d.showModal()
    let gone = false
    drawCard(canvas.current!, facts).then(() =>
      canvas.current?.toBlob((blob) => {
        if (blob && !gone) setFile(new File([blob], `factory-puzzle-${idOf(facts.day).slice(6)}.png`, { type: 'image/png' }))
      }, 'image/png'),
    )
    return () => {
      gone = true
      d.close()
    }
  }, [facts])

  if (!facts) return null
  const text = shareText(facts)
  const canShare = !!file && !!navigator.canShare?.({ files: [file] })
  const share = async () => {
    try {
      await navigator.share({ files: [file!], text: `${text}\n${link()}` })
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error).name !== 'AbortError') setDone('blocked')
    }
  }
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file!)
    a.download = file!.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    setDone('saved')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text}\n${link()}`)
      setDone('copied')
    } catch {
      setDone('blocked')
    }
  }
  const mark = (is: Done, icon: React.ReactNode) => (done === is ? <CheckIcon /> : icon)
  return (
    <dialog
      ref={dialog}
      className="dialog share"
      aria-label="Share today’s result"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <div className="inner">
        <header>
          <h2>Share the result</h2>
          <button className="round" aria-label="Close" onClick={close}>
            <CrossIcon />
          </button>
        </header>
        <canvas ref={canvas} width={1080} height={1920} role="img" aria-label={`Picture with this text: ${text}`} />
        <div className="acts">
          {canShare && (
            <button className="main" onClick={share}>
              <ShareIcon /> Share
            </button>
          )}
          <button className={canShare ? 'plain' : 'main'} disabled={!file} onClick={save}>
            {mark('saved', <SaveIcon />)} {done === 'saved' ? 'Saved' : 'Save picture'}
          </button>
          <button className="plain" onClick={copy}>
            {mark('copied', <CopyIcon />)} {done === 'copied' ? 'Copied' : 'Copy text and link'}
          </button>
          {done === 'blocked' && (
            <>
              <p className="note">The browser blocked this. Select the text instead.</p>
              <textarea readOnly value={`${text}\n${link()}`} rows={4} onFocus={(e) => e.target.select()} />
            </>
          )}
          <p className="note">The picture does not show how you built it.</p>
        </div>
      </div>
    </dialog>
  )
}

/** What the result sheet adds for a daily puzzle: days in a row, and when a puzzle comes round again. */
export function DailyNotes({ count }: { count: number }) {
  const today = useToday()
  const daily = useGame((s) => s.daily)
  const stars = useGame((s) => s.stars)
  if (!daily) return null
  const streak = streakOf(stars, Math.max(daily.day, Math.min(today, daily.day + 1)))
  const seen = firstSeen(daily.day, count)
  if (streak < 2 && seen === null) return null
  return (
    <p className="soft">
      <CalendarIcon /> {streak > 1 && `${streak} days in a row. `}
      {seen !== null && `This puzzle was new on ${dateText(seen)} ${yearText(seen)}.`}
    </p>
  )
}
