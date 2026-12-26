import { useMemo, useRef, useState, type ReactNode } from 'react'
import { wakeSound } from '../audio/sound'
import { KIND } from '../daily/code'
import { HALLS } from '../levels/levels'
import { BOLTABLE, CAN_STOP, cleanName, LIMITS, problemOf, type Blueprint } from '../share/blueprint'
import { CATALOG, TICKS } from '../sim/catalog'
import type { DockSpec, PartKind, PieceType, Rhythm, SourceSpec, Stop } from '../sim/types'
import { actions, useGame, type GameState, type Tool } from '../store/game'
import { maker } from '../store/maker'
import { Goods } from './Hud'
import {
  AisleIcon,
  CheckIcon,
  FloorIcon,
  MinusIcon,
  PlusIcon,
  RedoIcon,
  RotateIcon,
  TicketIcon,
  TrashIcon,
  TrayIcon,
  UndoIcon,
  WrenchIcon,
} from './icons'
import { Dialog } from './Panels'
import { PieceCard } from './Tray'
import { useThumbs } from './thumbs'

const usePlan = () => useGame((s) => s.maker!.plan)
const openPanel = (panel: GameState['panel']) => () => (wakeSound(), useGame.setState({ panel, ghost: null }))

const PARTS: Tool[] = ['source', 'dock', 'aisle', 'bin', ...BOLTABLE]

/** What stands in place of the tray while the building is being changed. */
export function MakerTray() {
  const [missing, setMissing] = useState<string | null>(null)
  const pieces = useGame((s) => s.pieces)
  const plan = usePlan()
  // Whatever was missing may be there by now.
  const problem = missing && problemOf({ plan, building: pieces })
  return (
    <section className="tray maker" aria-label="Level editor">
      <EditDisplay problem={problem} />
      <div className="parts">
        {PARTS.map((t, i) => (t === 'aisle' ? <AisleCard key={t} /> : <PieceCard key={t} type={t as PieceType} index={i} building />))}
      </div>
      <div className="setup">
        {(
          [
            ['floor', 'Floor', <FloorIcon />],
            ['order', 'Order', <TicketIcon />],
            ['tray', 'Tray', <TrayIcon />],
            ['stops', 'Stops', <WrenchIcon />],
          ] as const
        ).map(([panel, label, icon]) => (
          <button key={panel} className="tool" onClick={openPanel(panel)}>
            {icon}
            {label}
          </button>
        ))}
      </div>
      <EditTools />
      <button
        className="start try"
        onClick={() => {
          wakeSound()
          setMissing(maker.solve())
        }}
      >
        <span>
          <CheckIcon />
          Solve it
        </span>
      </button>
    </section>
  )
}

const ABOUT: Partial<Record<PieceType, string>> = {
  source: 'Source: what it gives is set under Order',
  dock: 'Dock: what it wants is set under Order',
  bin: 'Scrap bin: takes everything, counts nothing',
}

function EditDisplay({ problem }: { problem: string | null }) {
  const text = useGame((s) => {
    if (s.tool === 'erase') return 'Tap a piece to take it away'
    if (s.tool === 'aisle') return 'Draw the aisle. Draw over it again to clear it'
    const type = s.ghost?.type ?? s.tool ?? s.pieces.find((p) => p.id === s.selected)?.type
    if (type)
      return ABOUT[type] ?? `${CATALOG[type].name[0].toUpperCase()}${CATALOG[type].name.slice(1)}: bolted down, players cannot move it`
    return 'Build the floor, then solve it yourself'
  })
  return (
    <p className={problem ? 'display alert' : 'display'} role="status">
      <span key={problem ?? text}>{problem ?? text}</span>
    </p>
  )
}

function AisleCard() {
  const armed = useGame((s) => s.tool === 'aisle')
  return (
    <button
      className="piece"
      aria-pressed={armed}
      aria-label="aisle"
      onClick={() => {
        wakeSound()
        actions.chooseTool('aisle')
      }}
    >
      <span className="shot">
        <AisleIcon />
      </span>
      <span className="name">aisle</span>
    </button>
  )
}

function EditTools() {
  const canUndo = useGame((s) => s.past.length > 0)
  const canRedo = useGame((s) => s.future.length > 0)
  const turns = useGame((s) => BOLTABLE.includes(s.pieces.find((p) => p.id === s.selected)?.type ?? 'belt'))
  const erasing = useGame((s) => s.tool === 'erase')
  return (
    <div className="tools">
      <button className="tool" disabled={!turns} onClick={actions.rotate}>
        <RotateIcon />
        Rotate
      </button>
      <button className="tool" aria-pressed={erasing} onClick={actions.removeOrErase}>
        <TrashIcon />
        Delete
      </button>
      <button className="tool" disabled={!canUndo} onClick={actions.undo}>
        <UndoIcon />
        Undo
      </button>
      <button className="tool" disabled={!canRedo} onClick={actions.redo}>
        <RedoIcon />
        Redo
      </button>
    </div>
  )
}

/** A number with a minus and a plus. Holding a button keeps counting, faster and faster. */
function Stepper(p: {
  label: string
  value: number
  set: (n: number) => void
  step?: number
  range: readonly [number, number]
  show?: string
}) {
  const { label, value, set, step = 1, range } = p
  const now = useRef(value)
  now.current = value
  const timer = useRef(0)
  const held = useRef(false)
  const by = (d: number) => set(Math.min(range[1], Math.max(range[0], now.current + d)))
  const stop = () => clearTimeout(timer.current)
  const button = (d: number, icon: ReactNode, word: string) => (
    <button
      className="step"
      aria-label={`${word} ${label.toLowerCase()}`}
      disabled={d < 0 ? value <= range[0] : value >= range[1]}
      onPointerDown={() => {
        held.current = false
        let wait = 420
        const again = () => {
          held.current = true
          by(d)
          wait = Math.max(45, wait * 0.72)
          timer.current = window.setTimeout(again, wait)
        }
        timer.current = window.setTimeout(again, wait)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        stop()
        if (!held.current) by(d)
        held.current = false
      }}
    >
      {icon}
    </button>
  )
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="what">{label}</span>
      {button(-step, <MinusIcon />, 'Less')}
      <output>{p.show ?? value}</output>
      {button(step, <PlusIcon />, 'More')}
    </div>
  )
}

const seconds = (ticks: number) => `${+(ticks / TICKS).toFixed(2)} s`

/** On and off, with a tick and not only a colour. */
function Switch({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: ReactNode }) {
  return (
    <button className="switch" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <i>{on && <CheckIcon />}</i>
      {children}
    </button>
  )
}

const KINDS: [string, string][] = [
  ['s', 'Sheet'],
  ['b', 'Box'],
  ['c', 'Crate'],
  ['S', 'Blue sheet'],
  ['B', 'Blue box'],
  ['C', 'Blue crate'],
  ['d', 'Blue lid'],
  ['D', 'Plain lid'],
  ['y', 'Cracked sheet'],
  ['x', 'Cracked box'],
]
const letterOf = (k: PartKind) => KINDS.find(([c]) => JSON.stringify(KIND[c]) === JSON.stringify(k))?.[0] ?? 's'

function KindPicker({ letters, value, set }: { letters: string; value: PartKind; set: (k: PartKind) => void }) {
  return (
    <div className="kinds">
      {KINDS.filter(([c]) => letters.includes(c)).map(([c, name]) => (
        <button key={c} aria-pressed={letterOf(value) === c} onClick={() => set(KIND[c])}>
          <Goods kind={KIND[c]} />
          {name}
        </button>
      ))}
    </div>
  )
}

function Timetable(p: { rhythm?: Rhythm; set: (r?: Rhythm) => void; ask: string; on: string; off: string; fresh: Rhythm }) {
  const { rhythm, set } = p
  return (
    <>
      <Switch on={!!rhythm} set={(on) => set(on ? p.fresh : undefined)}>
        {p.ask}
      </Switch>
      {rhythm && (
        <>
          <Stepper
            label={p.on}
            value={rhythm.on}
            step={TICKS}
            range={LIMITS.span}
            show={seconds(rhythm.on)}
            set={(on) => set({ ...rhythm, on })}
          />
          <Stepper
            label={p.off}
            value={rhythm.off}
            step={TICKS}
            range={LIMITS.span}
            show={seconds(rhythm.off)}
            set={(off) => set({ ...rhythm, off })}
          />
        </>
      )}
    </>
  )
}

const without = <T extends { rhythm?: Rhythm }>({ rhythm: _, ...rest }: T) => rest

function OrderPanel() {
  const plan = usePlan()
  const pieces = useGame((s) => s.pieces)
  const n = (type: PieceType) => pieces.filter((p) => p.type === type).length
  const source = (i: number, part: Partial<SourceSpec>, key: string) =>
    maker.plan({ sources: plan.sources.map((s, k) => (k === i ? { ...s, ...part } : s)) as Blueprint['sources'] }, `source${i}${key}`)
  const dock = (i: number, part: Partial<DockSpec>, key: string) =>
    maker.plan({ docks: plan.docks.map((d, k) => (k === i ? { ...d, ...part } : d)) as Blueprint['docks'] }, `dock${i}${key}`)
  const sources = plan.sources.slice(0, Math.max(1, n('source')))
  const docks = plan.docks.slice(0, Math.max(1, n('dock')))
  return (
    <Dialog title="Order">
      {docks.map((d, i) => (
        <fieldset key={i}>
          <legend>{docks.length > 1 ? `Dock ${i + 1} wants` : 'The dock wants'}</legend>
          <KindPicker letters="sbcSBCdD" value={d.wants} set={(wants) => dock(i, { wants }, '')} />
          <Stepper label="Parts per minute" value={d.perMinute} range={LIMITS.perMinute} set={(perMinute) => dock(i, { perMinute }, 'n')} />
          <Timetable
            rhythm={d.rhythm}
            ask="The truck comes and goes"
            on="Truck is there for"
            off="Truck is away for"
            fresh={{ on: 10 * TICKS, off: 10 * TICKS }}
            set={(rhythm) =>
              maker.plan(
                { docks: plan.docks.map((x, k) => (k !== i ? x : rhythm ? { ...x, rhythm } : without(x))) as Blueprint['docks'] },
                `dock${i}t`,
              )
            }
          />
        </fieldset>
      ))}
      <fieldset>
        <legend>Money</legend>
        <Stepper label="Budget" value={plan.budget} step={10} range={LIMITS.budget} set={(budget) => maker.plan({ budget }, 'budget')} />
      </fieldset>
      {sources.map((s, i) => (
        <SourceFields
          key={i}
          title={sources.length > 1 ? `Source ${i + 1} gives` : 'The source gives'}
          spec={s}
          set={(part, key) => source(i, part, key)}
          setRhythm={(rhythm) =>
            maker.plan(
              { sources: plan.sources.map((x, k) => (k !== i ? x : rhythm ? { ...x, rhythm } : without(x))) as Blueprint['sources'] },
              `source${i}t`,
            )
          }
        />
      ))}
    </Dialog>
  )
}

function SourceFields(p: {
  title: string
  spec: SourceSpec
  set: (part: Partial<SourceSpec>, key: string) => void
  setRhythm: (r?: Rhythm) => void
}) {
  const { spec, set } = p
  const [at, setAt] = useState(0)
  const chosen = Math.min(at, spec.kinds.length - 1)
  const put = (kinds: PartKind[]) => set({ kinds }, '')
  return (
    <fieldset>
      <legend>{p.title}</legend>
      <div className="belt-of-kinds" role="group" aria-label="Parts, in turn">
        {spec.kinds.map((k, i) => (
          <button
            key={i}
            aria-pressed={i === chosen}
            aria-label={`Part ${i + 1}: ${KINDS.find(([c]) => c === letterOf(k))![1]}`}
            onClick={() => setAt(i)}
          >
            <Goods kind={k} />
          </button>
        ))}
        <button
          className="step"
          aria-label="One part less"
          disabled={spec.kinds.length < 2}
          onClick={() => put(spec.kinds.filter((_, i) => i !== chosen))}
        >
          <MinusIcon />
        </button>
        <button
          className="step"
          aria-label="One part more"
          disabled={spec.kinds.length >= LIMITS.kinds}
          onClick={() => {
            put([...spec.kinds, spec.kinds[chosen]])
            setAt(spec.kinds.length)
          }}
        >
          <PlusIcon />
        </button>
      </div>
      <KindPicker letters="sbSByx" value={spec.kinds[chosen]} set={(k) => put(spec.kinds.map((x, i) => (i === chosen ? k : x)))} />
      <Stepper
        label="One part every"
        value={spec.every}
        step={TICKS / 4}
        range={LIMITS.every}
        show={seconds(spec.every)}
        set={(every) => set({ every }, 'e')}
      />
      <Timetable
        rhythm={spec.rhythm}
        ask="The source takes breaks"
        on="Works for"
        off="Rests for"
        fresh={{ on: 12 * TICKS, off: 12 * TICKS }}
        set={p.setRhythm}
      />
    </fieldset>
  )
}

function FloorPanel() {
  const plan = usePlan()
  const { cols, rows } = plan.board
  const [sure, setSure] = useState(false)
  return (
    <Dialog title="Floor">
      <label className="field">
        Name
        <input
          type="text"
          value={plan.name}
          maxLength={LIMITS.name}
          placeholder="My level"
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => maker.plan({ name: cleanName(e.target.value) + (/\S\s$/.test(e.target.value) ? ' ' : '') }, 'name')}
          onBlur={() => maker.plan({ name: cleanName(plan.name) || 'My level' }, 'name')}
        />
      </label>
      <Stepper label="Tiles long" value={cols} range={LIMITS.cols} set={(n) => maker.size(n, rows)} />
      <Stepper label="Tiles wide" value={rows} range={LIMITS.rows} set={(n) => maker.size(cols, n)} />
      <h3>Hall</h3>
      <div className="choices halls" role="group" aria-label="Hall">
        {HALLS.map((h, i) => (
          <button key={h.name} aria-pressed={plan.hall === i} onClick={() => maker.plan({ hall: i as Blueprint['hall'] })}>
            {h.name.replace(' hall', '')}
          </button>
        ))}
      </div>
      {sure ? (
        <div className="rows">
          <button onClick={() => setSure(false)}>Keep this level</button>
          <button
            className="hot"
            onClick={() => {
              maker.startOver()
              useGame.setState({ panel: null })
            }}
          >
            Clear the floor
          </button>
        </div>
      ) : (
        <button className="quiet" onClick={() => setSure(true)}>
          Start a new level
        </button>
      )}
    </Dialog>
  )
}

function TrayPanel() {
  const { tray, sortBy } = usePlan()
  const thumbs = useThumbs()
  const full = tray.length >= LIMITS.tray
  return (
    <Dialog title="Tray">
      <p className="note">Belts are always there. Choose up to three more pieces for your players.</p>
      <div className="offer">
        {BOLTABLE.map((t) => {
          const on = tray.includes(t)
          return (
            <button
              key={t}
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => maker.plan({ tray: on ? tray.filter((x) => x !== t) : [...tray, t] })}
            >
              {thumbs[t] && <img src={thumbs[t]} alt="" />}
              {CATALOG[t].name.replace('robot ', '')}
              <i>{on && <CheckIcon />}</i>
            </button>
          )
        })}
      </div>
      <h3>Sorters let straight through</h3>
      <div className="choices" role="group" aria-label="Sorters let straight through">
        {(
          [
            ['blue', 'Blue parts'],
            ['box', 'Boxes'],
          ] as const
        ).map(([value, label]) => (
          <button key={value} aria-pressed={sortBy === value} onClick={() => maker.plan({ sortBy: value })}>
            {label}
          </button>
        ))}
      </div>
    </Dialog>
  )
}

const FRESH_STOP = { first: 10 * TICKS, every: 40 * TICKS, length: 8 * TICKS, shift: 20 * TICKS }

function StopsPanel() {
  const { stops } = usePlan()
  const full = stops.length >= LIMITS.stops
  const put = (type: PieceType, part: Partial<Stop>, key: string) =>
    maker.plan({ stops: stops.map((s) => (s.type === type ? { ...s, ...part } : s)) }, `stop${type}${key}`)
  return (
    <Dialog title="Stops">
      <p className="note">Your players see every stop on the plan before they press Play.</p>
      <div className="choices stops" role="group" aria-label="Machines that stop">
        {CAN_STOP.map((t) => {
          const on = stops.some((s) => s.type === t)
          return (
            <button
              key={t}
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => maker.plan({ stops: on ? stops.filter((s) => s.type !== t) : [...stops, { type: t, ...FRESH_STOP }] })}
            >
              {CATALOG[t].name.replace('robot ', '')}
            </button>
          )
        })}
      </div>
      {stops.map((s) => (
        <fieldset key={s.type}>
          <legend>The {CATALOG[s.type].name}</legend>
          <Stepper
            label="Stops for"
            value={s.length}
            step={TICKS}
            range={[LIMITS.span[0], s.every - 2 * TICKS]}
            show={seconds(s.length)}
            set={(length) => put(s.type, { length }, 'l')}
          />
          <Stepper
            label="Every"
            value={s.every}
            step={2 * TICKS}
            range={[Math.max(10 * TICKS, s.length + 2 * TICKS), 60 * TICKS]}
            show={seconds(s.every)}
            set={(every) => put(s.type, { every, shift: s.shift && every / 2 }, 'e')}
          />
          <Stepper
            label="First after"
            value={s.first}
            step={TICKS}
            range={[0, 60 * TICKS]}
            show={seconds(s.first)}
            set={(first) => put(s.type, { first }, 'f')}
          />
          <Switch on={s.shift > 0} set={(on) => put(s.type, { shift: on ? s.every / 2 : 0 }, '')}>
            A second one stops at another time
          </Switch>
        </fieldset>
      ))}
    </Dialog>
  )
}

export function MakerPanels() {
  const panel = useGame((s) => s.panel)
  const editing = useGame((s) => s.maker?.stage === 'edit')
  const Panel = useMemo(() => ({ order: OrderPanel, floor: FloorPanel, tray: TrayPanel, stops: StopsPanel })[panel as string], [panel])
  return editing && Panel ? <Panel /> : null
}
