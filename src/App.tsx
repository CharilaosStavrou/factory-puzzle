import { useEffect, useRef } from 'react'
import { Stage } from './scene/Stage'
import { toScreen } from './scene/space'
import { openAtStart, useGame } from './store/game'
import { Tray } from './ui/Tray'
import { Ticket, TopBar } from './ui/Hud'
import { Plan } from './ui/Plan'
import { Panels } from './ui/Panels'
import { Hints } from './ui/Hints'
import { LevelMap } from './ui/LevelMap'
import { Result } from './ui/Result'
import { useInsets } from './ui/insets'
import { useKeys } from './ui/useKeys'
import { dayOf, idOf } from './daily/day'
import { openToday } from './daily/today'
import { Share } from './ui/Daily'

/** The map says what went wrong when a puzzle does not load. */
const openMap = () => useGame.setState({ panel: 'map' })

export function App() {
  useKeys()
  useInsets()
  const mapOpen = useGame((s) => s.panel === 'map')
  const sharing = useGame((s) => s.panel === 'share')
  const splash = useRef(document.getElementById('splash'))
  useEffect(() => {
    // The splash leaves once the first real frames are on screen.
    const watch = new MutationObserver(() => splash.current?.classList.add('gone'))
    watch.observe(document.documentElement, { attributeFilter: ['data-ready'] })
    // Lets the browser tests find a tile on the screen. It only reads, it changes nothing.
    Object.assign(window, { __factory: { toScreen, state: () => useGame.getState() } })
    // A shared link leads to the daily puzzle, and so does coming back to one that is not over yet.
    const visit = () => location.hash === '#daily'
    const follow = () => {
      if (visit()) openToday().then(() => history.replaceState(null, '', location.pathname + location.search), openMap)
    }
    if (!visit() && openAtStart === idOf(dayOf())) openToday().catch(() => {})
    follow()
    addEventListener('hashchange', follow)
    return () => {
      watch.disconnect()
      removeEventListener('hashchange', follow)
    }
  }, [])
  return (
    <>
      <Stage />
      <div className="hud">
        <TopBar />
        <Ticket />
        <Plan />
        <div className="foot" data-edge="foot">
          <Tray />
          <Hints />
          <Result />
        </div>
      </div>
      <Panels />
      {mapOpen && <LevelMap />}
      {sharing && <Share />}
    </>
  )
}
