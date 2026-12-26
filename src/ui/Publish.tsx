import { useState } from 'react'
import { useGame } from '../store/game'
import { maker } from '../store/maker'
import { CheckIcon, CoinIcon, CopyIcon, FloorIcon, ShareIcon } from './icons'
import { Dialog } from './Panels'

/** The last step of the editor. It only opens with a proof that the level can be solved. */
export function Publish() {
  const plan = useGame((s) => s.maker?.plan)
  const proof = useGame((s) => s.maker?.proof)
  const [done, setDone] = useState<'copied' | 'blocked' | null>(null)
  const code = proof ? maker.code() : null
  // Not every browser has a share sheet.
  const canSend = typeof (navigator as Partial<Navigator>).share === 'function'
  if (!plan || !proof || !code) return null
  const url = `${location.origin}${location.pathname}#level=${code}`
  const text = `Can you beat my line? “${plan.name}” in Factory Puzzle`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setDone('copied')
    } catch {
      setDone('blocked')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: 'Factory Puzzle', text, url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setDone('blocked')
    }
  }
  return (
    <Dialog title="Share your level">
      <p className="mine">{plan.name}</p>
      <p>Your line is the one to beat.</p>
      <dl className="target">
        <div>
          <dt>
            <CoinIcon /> Price
          </dt>
          <dd>{proof.cost}</dd>
        </div>
        <div>
          <dt>
            <FloorIcon /> Floor
          </dt>
          <dd>{proof.area}</dd>
        </div>
      </dl>
      <div className="acts">
        {canSend && (
          <button className="main" onClick={share}>
            <ShareIcon /> Send the link
          </button>
        )}
        <button className={canSend ? 'plain' : 'main'} onClick={copy}>
          {done === 'copied' ? <CheckIcon /> : <CopyIcon />} {done === 'copied' ? 'Copied' : 'Copy the link'}
        </button>
      </div>
      {done === 'blocked' && <p className="note">The browser blocked this. Select the link instead.</p>}
      <textarea readOnly aria-label="Link" value={url} rows={3} onFocus={(e) => e.target.select()} />
      <p className="note">
        The whole level is in the link, nothing is stored on a server. Your solution is in it too, as proof. The game does not show it.
      </p>
    </Dialog>
  )
}

/** What cannot be opened is explained, never just refused. */
export function TroublePanel() {
  const trouble = useGame((s) => s.trouble)
  const close = () => useGame.setState({ panel: null, trouble: null })
  if (!trouble) return null
  return (
    <Dialog title={trouble.title} onClose={close}>
      <p>{trouble.text}</p>
      <div className="acts">
        <button className="main" onClick={close}>
          To the start
        </button>
      </div>
    </Dialog>
  )
}
