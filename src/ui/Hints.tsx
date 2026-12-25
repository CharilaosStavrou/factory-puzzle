import { CATALOG } from '../sim/catalog'
import { actions, levelOf, useGame } from '../store/game'
import { BulbIcon, CrossIcon } from './icons'
import { useThumbs } from './thumbs'

const NEXT = ['', 'Which idea?', 'Which piece?']

/** Three steps toward the thought behind a level: where to look, which idea, which piece. Never the layout. */
export function Hints() {
  const open = useGame((s) => s.hintsOpen && s.mode === 'build')
  const step = useGame((s) => s.hints)
  const { hints } = useGame(levelOf)
  const thumbs = useThumbs()
  if (!open) return null
  const { type, text } = hints.piece
  return (
    <section className="hints" aria-label="Hints">
      <header>
        <BulbIcon />
        <h2>Hint {step} of 3</h2>
        <button className="round" aria-label="Close hints" onClick={() => useGame.setState({ hintsOpen: false })}>
          <CrossIcon />
        </button>
      </header>
      <ol>
        <li>{hints.where.text}</li>
        {step > 1 && <li>{hints.idea}</li>}
        {step > 2 && (
          <li>
            {thumbs[type] && <img src={thumbs[type]} alt={CATALOG[type].name} />}
            {text}
          </li>
        )}
      </ol>
      <div className="buttons">
        {step < 3 && (
          <button className="plain" onClick={() => actions.hint(true)}>
            {NEXT[step]}
          </button>
        )}
        <button className="main" onClick={() => useGame.setState({ hintsOpen: false })}>
          Try it
        </button>
      </div>
    </section>
  )
}
