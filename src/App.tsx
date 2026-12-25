import { useEffect, useRef } from 'react'
import { Stage } from './scene/Stage'
import { toScreen } from './scene/space'
import { useGame } from './store/game'
import { Tray } from './ui/Tray'
import { Ticket, TopBar } from './ui/Hud'
import { Panels } from './ui/Panels'
import { Hints } from './ui/Hints'
import { LevelMap } from './ui/LevelMap'
import { Result } from './ui/Result'
import { useInsets } from './ui/insets'
import { useKeys } from './ui/useKeys'

export function App() {
  useKeys()
  useInsets()
  const mapOpen = useGame((s) => s.panel === 'map')
  const splash = useRef(document.getElementById('splash'))
  useEffect(() => {
    // The splash leaves once the first real frames are on screen.
    const watch = new MutationObserver(() => splash.current?.classList.add('gone'))
    watch.observe(document.documentElement, { attributeFilter: ['data-ready'] })
    // Lets the browser tests find a tile on the screen. It only reads, it changes nothing.
    Object.assign(window, { __factory: { toScreen, state: () => useGame.getState() } })
    return () => watch.disconnect()
  }, [])
  return (
    <>
      <Stage />
      <div className="hud">
        <TopBar />
        <Ticket />
        <div className="foot" data-edge="foot">
          <Tray />
          <Hints />
          <Result />
        </div>
      </div>
      <Panels />
      {mapOpen && <LevelMap />}
    </>
  )
}
