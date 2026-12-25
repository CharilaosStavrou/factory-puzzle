import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { wakeSound } from '../audio/sound'
import { trayDrag } from '../scene/input'
import { CATALOG, TICKS } from '../sim/catalog'
import type { PieceType } from '../sim/types'
import { actions, levelOf, SPEEDS, useGame, type Tool } from '../store/game'
import { nextHint } from '../store/guide'
import { runner } from '../store/runner'
import { CoinIcon, PlayIcon, RedoIcon, RotateIcon, SkipIcon, StopIcon, TrashIcon, UndoIcon } from './icons'
import { useThumbs } from './thumbs'

type Piece = Exclude<Tool, 'erase'>

export function Tray() {
  const mode = useGame((s) => s.mode)
  if (mode === 'result') return null
  return (
    <section className="tray" aria-label={mode === 'run' ? 'Run controls' : 'Pieces and tools'}>
      <Display />
      {mode === 'run' ? <RunControls /> : <BuildControls />}
      <StartStop />
    </section>
  )
}

function StartStop() {
  const running = useGame((s) => s.mode === 'run')
  const hint = useGame((s) => nextHint(s)?.kind === 'play')
  return (
    <button
      className={`start ${running ? 'is-stop' : ''} ${hint ? 'hint' : ''}`}
      aria-label={running ? 'Stop' : 'Play'}
      onClick={() => {
        wakeSound()
        if (running) actions.stop()
        else actions.play()
      }}
    >
      <span>{running ? <StopIcon /> : <PlayIcon />}</span>
    </button>
  )
}

function BuildControls() {
  const tray = useGame((s) => levelOf(s).tray) as Piece[]
  return (
    <>
      <div className="pieces">
        {tray.map((type, i) => (
          <PieceCard key={type} type={type} index={i} />
        ))}
      </div>
      <Tools />
    </>
  )
}

function PieceCard({ type, index }: { type: Piece; index: number }) {
  const armed = useGame((s) => s.tool === type)
  const hint = useGame((s) => {
    const h = nextHint(s)
    return h?.kind === 'tray' && h.tool === type
  })
  const image = useThumbs()[type]
  const { name, price } = CATALOG[type]
  const drag = useRef<{ id: number; x: number; y: number; out: boolean; was: boolean } | null>(null)

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    wakeSound()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, out: false, was: armed }
    if (!armed) actions.chooseTool(type)
  }
  const move = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.out && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) return
    d.out = true
    trayDrag.move(e.nativeEvent)
  }
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    drag.current = null
    e.currentTarget.blur()
    if (!d) return
    if (d.out) {
      if (e.type === 'pointerup') trayDrag.drop()
      else actions.cancelGhost()
      // A dragged piece is finished once it is dropped, so the next touch does not add another.
      actions.chooseTool(null)
    } else if (d.was) actions.chooseTool(null)
  }

  return (
    <button
      className={`piece ${hint ? 'hint' : ''}`}
      aria-pressed={armed}
      aria-label={`${name}, ${price}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        actions.chooseTool(type)
      }}
    >
      <span className="shot">{image && <img src={image} alt="" draggable={false} />}</span>
      <span className="name">{name}</span>
      <span className="price">
        <CoinIcon />
        {price}
      </span>
      <kbd>{index + 1}</kbd>
    </button>
  )
}

function Tools() {
  const canUndo = useGame((s) => s.past.length > 0)
  const canRedo = useGame((s) => s.future.length > 0)
  const selected = useGame((s) => s.selected !== null)
  const erasing = useGame((s) => s.tool === 'erase')
  const canErase = useGame((s) => s.pieces.length > 0)
  return (
    <div className="tools">
      <button className="tool" disabled={!selected} onClick={actions.rotate} title="Rotate (R)">
        <RotateIcon />
        Rotate
      </button>
      <button className="tool" aria-pressed={erasing} disabled={!canErase && !erasing} onClick={actions.removeOrErase} title="Delete (Del)">
        <TrashIcon />
        Delete
      </button>
      <button className="tool" disabled={!canUndo} onClick={actions.undo} title="Undo (Ctrl+Z)">
        <UndoIcon />
        Undo
      </button>
      <button className="tool" disabled={!canRedo} onClick={actions.redo} title="Redo (Ctrl+Shift+Z)">
        <RedoIcon />
        Redo
      </button>
    </div>
  )
}

function RunControls() {
  const speed = useGame((s) => s.speed)
  return (
    <div className="run">
      <div className="speeds" role="group" aria-label="Speed">
        {SPEEDS.map((n) => (
          <button key={n} aria-pressed={n === speed} onClick={() => useGame.setState({ speed: n })}>
            {n}×
          </button>
        ))}
      </div>
      <button className="skip" onClick={() => runner.skip()}>
        <SkipIcon />
        Skip to result
      </button>
    </div>
  )
}

const HINTS = {
  path: 'Drag a belt from here to there',
  cells: 'Tap a glowing tile',
  tray: 'Pick the glowing machine',
  play: 'Press start',
}

const facts = (type: PieceType) => {
  const { name, cycle, length } = CATALOG[type]
  const seconds = cycle / TICKS
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  return `${name[0].toUpperCase()}${name.slice(1)}: ${plural(seconds, 'second')} per part, ${plural(length, 'tile')}`
}

/** One line of text in a fixed place: the next step, or the facts of the piece in hand. */
function Display() {
  const text = useGame((s) => {
    if (s.mode === 'run') return s.live.seconds === null ? 'The minute starts with the first part at the dock' : 'Watch where parts pile up'
    if (s.tool === 'erase') return 'Tap a piece to delete it'
    const hint = s.ghost || s.draft ? null : nextHint(s)
    if (hint) return HINTS[hint.kind]
    const chosen = s.ghost?.type ?? (s.tool || s.pieces.find((p) => p.id === s.selected)?.type)
    return chosen ? facts(chosen) : 'Drag from the source to draw belts'
  })
  return (
    <p className="display" role="status">
      <span key={text}>{text}</span>
    </p>
  )
}
