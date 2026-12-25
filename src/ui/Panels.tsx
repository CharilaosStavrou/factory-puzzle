import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { perf, perfText } from '../scene/perf'
import { targetFps } from '../scene/quality'
import { useGame, type GameState } from '../store/game'
import { CheckIcon, CopyIcon, CrossIcon, WarnIcon } from './icons'

const close = () => useGame.setState({ panel: null })

export function Panels() {
  const panel = useGame((s) => s.panel)
  if (panel === 'settings') return <Settings />
  if (panel === 'credits') return <Credits />
  if (panel === 'perf') return <PerfPanel />
  return null
}

function Dialog({ title, children, onClose = close, slim }: { title: string; children: ReactNode; onClose?: () => void; slim?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={slim ? 'dialog slim' : 'dialog'}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="inner">
        <header>
          <h2>{title}</h2>
          <button className="round" aria-label="Close" onClick={onClose}>
            <CrossIcon />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

const CHOICES: [GameState['qualitySetting'], string][] = [
  ['auto', 'Auto'],
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
]

function Settings() {
  const setting = useGame((s) => s.qualitySetting)
  const quality = useGame((s) => s.quality)
  return (
    <Dialog title="Settings">
      <h3>Picture quality</h3>
      <div className="choices" role="group" aria-label="Picture quality">
        {CHOICES.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={setting === value}
            onClick={() =>
              useGame.setState(value === 'auto' ? { qualitySetting: value } : { qualitySetting: value, quality: value, coarse: false })
            }
          >
            {label}
          </button>
        ))}
      </div>
      <p className="note">
        {setting === 'auto'
          ? `Auto lowers the quality if the picture stutters. Now: ${quality}.`
          : 'Auto is off, so the quality stays as you set it.'}
      </p>
      <div className="rows">
        <button onClick={() => useGame.setState({ panel: 'perf' })}>Test performance</button>
        <button onClick={() => useGame.setState({ panel: 'credits' })}>Credits</button>
      </div>
      <h3 className="keys-title">Keys</h3>
      <dl className="keys">
        {[
          ['Space', 'Play or stop'],
          ['R', 'Rotate'],
          ['Del', 'Delete'],
          ['Ctrl+Z', 'Undo'],
          ['Ctrl+Shift+Z', 'Redo'],
          ['1 2 3', 'Pick a piece'],
          ['Esc', 'Put it back'],
        ].map(([k, what]) => (
          <div key={k}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}

function PerfPanel() {
  const state = useSyncExternalStore(perf.subscribe, perf.snapshot)
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const target = targetFps()
  const text = perfText(state)
  useEffect(() => () => perf.stop(), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('yes')
    } catch {
      setCopied('failed')
    }
  }
  return (
    <Dialog title="Test performance" slim>
      {state.running ? (
        <>
          <p>Running a full line at each quality level. Keep this tab in front.</p>
          <div className="bar" role="progressbar" aria-valuenow={Math.round(state.progress * 100)} aria-label="Test progress">
            <span style={{ transform: `scaleX(${state.progress})` }} />
          </div>
        </>
      ) : state.rows.length === 0 ? (
        <p>Runs a full line for 12 seconds and measures how smooth it is. The goal here is {target} FPS.</p>
      ) : null}
      {state.rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Quality</th>
              <th>FPS</th>
              <th>Slowest 1%</th>
              <th>Goal</th>
            </tr>
          </thead>
          <tbody>
            {state.rows.map((r) => (
              <tr key={r.quality}>
                <td>{r.quality}</td>
                <td>{r.fps.toFixed(0)}</td>
                <td>{r.low.toFixed(0)}</td>
                <td>
                  {/* Screens refresh at a whisker under 60, so allow a little slack. */}
                  {r.fps >= target * 0.97 ? (
                    <>
                      <CheckIcon /> Met
                    </>
                  ) : (
                    <>
                      <WarnIcon /> Missed
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!state.running && (
        <div className="buttons">
          <button className={state.rows.length ? 'plain' : 'main'} onClick={() => (setCopied('no'), perf.start())}>
            {state.rows.length ? 'Test again' : 'Start the test'}
          </button>
          {state.rows.length > 0 && (
            <button className="main" onClick={copy}>
              <CopyIcon /> {copied === 'yes' ? 'Copied' : 'Copy results'}
            </button>
          )}
        </div>
      )}
      {copied === 'failed' && (
        <>
          <p className="note">The browser blocked copying. Select the text instead.</p>
          <textarea readOnly value={text} rows={6} onFocus={(e) => e.target.select()} />
        </>
      )}
    </Dialog>
  )
}

function Credits() {
  return (
    <Dialog title="Credits">
      <p>All 3D models, textures, icons and level designs were made for this game, in code. No outside assets are used.</p>
      <p>All sounds are generated in your browser while you play. There are no audio files.</p>
      <h3>Typeface</h3>
      <p>
        <a href="https://github.com/lettersoup/Sofia-Sans" target="_blank" rel="noreferrer">
          Sofia Sans
        </a>{' '}
        by Lettersoup, SIL Open Font License 1.1.
      </p>
      <h3>Software</h3>
      <p>
        React, three.js, React Three Fiber, drei, React Postprocessing and Zustand (MIT License), postprocessing (Zlib License), N8AO (CC0).
      </p>
    </Dialog>
  )
}
