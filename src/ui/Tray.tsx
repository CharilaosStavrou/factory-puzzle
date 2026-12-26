import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { wakeSound } from '../audio/sound'
import { trayDrag } from '../scene/input'
import { BUFFER_SIZE, CATALOG, TICKS } from '../sim/catalog'
import { armCycle, indexCells, linksOf } from '../sim/grid'
import type { Level, Piece, PieceType } from '../sim/types'
import { actions, levelOf, SPEEDS, useGame } from '../store/game'
import { nextHint } from '../store/guide'
import { roomFor } from '../store/maker'
import { runner } from '../store/runner'
import { CoinIcon, PlayIcon, RedoIcon, RotateIcon, SkipIcon, StopIcon, TrashIcon, UndoIcon } from './icons'
import { useThumbs } from './thumbs'

export function Tray() {
  const mode = useGame((s) => s.mode)
  const hintsOpen = useGame((s) => s.hintsOpen)
  if (mode === 'result' || (hintsOpen && mode === 'build')) return null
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
  return (
    <button
      className={running ? 'start is-stop' : 'start'}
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
  const tray = useGame((s) => levelOf(s).tray)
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

/** One card of the tray. In the editor the same card bolts a piece to the floor, and there it costs nothing. */
export function PieceCard({ type, index, building = false }: { type: PieceType; index: number; building?: boolean }) {
  const armed = useGame((s) => s.tool === type)
  const hint = useGame((s) => {
    const h = nextHint(s)
    return h?.kind === 'tray' && h.tool === type
  })
  const full = useGame((s) => building && !roomFor(type, s.pieces))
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
      aria-label={building ? name : `${name}, ${price}`}
      disabled={full}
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
      <span className="name">{name.replace('robot ', '')}</span>
      {!building && (
        <>
          <span className="price">
            <CoinIcon />
            {price}
          </span>
          <kbd>{index + 1}</kbd>
        </>
      )}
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
  path: 'Drag a belt out of the source',
  cells: 'Tap a glowing tile',
  tray: 'New piece: try it out',
  sides: 'The source can feed more than one belt',
}

/** What the piece in hand does, and how long it takes. */
function facts(p: { type: PieceType } & Partial<Piece>, level: Level) {
  const { type } = p
  const { name, length } = CATALOG[type]
  // An arm that stands on the floor already knows how far it has to reach.
  const cycle = type === 'arm' && p.x !== undefined ? armCycle(p as Piece, level.aisles) : CATALOG[type].cycle
  const time = `${cycle / TICKS} ${cycle === TICKS ? 'second' : 'seconds'}`
  const text: Partial<Record<PieceType, string>> = {
    arm: cycle > CATALOG.arm.cycle ? `${time}, the aisle is wide here` : `${time} per part, reaches over an aisle`,
    buffer: `keeps ${BUFFER_SIZE} parts on one tile`,
    assembler: `${time}, joins a box and a sheet`,
    scanner: `${time}, cracked parts leave at the side`,
    sorter: `${level.sortBy === 'box' ? 'boxes go' : 'blue goes'} straight on, the rest turns`,
  }
  return `${name[0].toUpperCase()}${name.slice(1)}: ${text[type] ?? `${time} per part, ${length} ${length === 1 ? 'tile' : 'tiles'}`}`
}

/** Whether every dock can be reached. Asked on every change of the game, so the last answer is kept. */
let last: { pieces: Piece[]; level: Level; yes: boolean } | null = null
function connected(pieces: Piece[], level: Level) {
  if (last?.pieces === pieces && last.level === level) return last.yes
  const all = [...level.fixed, ...pieces]
  const links = linksOf(all, level.aisles, indexCells(all))
  const seen = new Set(all.filter((p) => p.type === 'source'))
  for (const p of seen) for (const e of links.get(p) ?? []) seen.add(e.to)
  last = { pieces, level, yes: level.fixed.every((p) => p.type !== 'dock' || seen.has(p)) }
  return last.yes
}

/** One line of text in a fixed place: the next step, or the facts of the piece in hand. */
function Display() {
  const text = useGame((s) => {
    if (s.mode === 'run') return s.live.seconds === null ? 'The minute starts with the first delivery' : 'Watch where parts pile up'
    if (s.tool === 'erase') return 'Tap a piece to delete it'
    const hint = s.ghost || s.draft ? null : nextHint(s)
    const chosen = s.ghost ?? (s.tool && s.tool !== 'aisle' ? { type: s.tool } : s.pieces.find((p) => p.id === s.selected))
    // Said before anything else, or a returning player would wonder where the old line went.
    if (!chosen && !s.pieces.length && s.renewed.includes(levelOf(s).id)) return 'This level is new. Your stars stay.'
    if (hint && !(chosen && hint.kind === 'tray')) return HINTS[hint.kind]
    if (chosen) return facts(chosen, levelOf(s))
    if (connected(s.pieces, levelOf(s))) return s.marks.length ? 'Change the line and try again' : 'Press Play'
    return levelOf(s).note ?? 'Connect the source to the dock'
  })
  return (
    <p className="display" role="status">
      <span key={text}>{text}</span>
    </p>
  )
}
