import { useEffect } from 'react'
import { Stage } from './scene/Stage'
import { toScreen } from './scene/space'
import { DAILY, HOME, isEditing, levelOf, MAKER, SHARED, useGame } from './store/game'
import { Tray } from './ui/Tray'
import { Ticket, TopBar } from './ui/Hud'
import { Plan } from './ui/Plan'
import { Panels } from './ui/Panels'
import { Hints } from './ui/Hints'
import { LevelMap } from './ui/LevelMap'
import { MakerPanels, MakerTray } from './ui/Maker'
import { Publish, TroublePanel } from './ui/Publish'
import { Result } from './ui/Result'
import { useInsets } from './ui/insets'
import { useKeys } from './ui/useKeys'
import { Share } from './ui/Daily'
import { connectHome } from './home/home'
import { maker } from './store/maker'

/** What the browser tab says. */
function useTitle() {
  const title = useGame((s) => {
    const { name } = levelOf(s)
    if (s.levelIndex === HOME) return ''
    if (s.levelIndex === DAILY) return `Daily puzzle, ${name}`
    if (s.levelIndex === MAKER) return 'Level editor'
    return s.levelIndex === SHARED ? name : `${s.levelIndex + 1} ${name}`
  })
  useEffect(() => {
    document.title = title ? `${title} – Factory Puzzle` : 'Factory Puzzle'
  }, [title])
}

export function App() {
  useKeys()
  useInsets()
  useTitle()
  const panel = useGame((s) => s.panel)
  const home = useGame((s) => s.levelIndex === HOME)
  const editing = useGame(isEditing)
  useEffect(() => {
    connectHome()
    // Lets the browser tests find a tile on the screen, and set up a floor in the editor.
    Object.assign(window, { __factory: { toScreen, state: () => useGame.getState(), maker } })
  }, [])
  return (
    <>
      <Stage />
      {!home && (
        <div className="hud">
          <TopBar />
          {!editing && <Ticket />}
          <Plan />
          <div className="foot" data-edge="foot">
            {editing ? <MakerTray /> : <Tray />}
            <Hints />
            <Result />
          </div>
        </div>
      )}
      <Panels />
      <MakerPanels />
      {panel === 'map' && <LevelMap />}
      {panel === 'share' && <Share />}
      {panel === 'publish' && <Publish />}
      {panel === 'trouble' && <TroublePanel />}
    </>
  )
}
