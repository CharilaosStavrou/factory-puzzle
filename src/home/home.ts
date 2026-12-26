import { wakeSound } from '../audio/sound'
import { dayOf } from '../daily/day'
import { openToday, puzzleFor } from '../daily/today'
import { LEVELS } from '../levels/levels'
import { codeIn, EXPLAIN, unpack } from '../share/link'
import { actions, HOME, useGame } from '../store/game'
import { maker } from '../store/maker'

/**
 * The start screen itself is plain HTML in `index.html`, so it stands long before this code arrives.
 * Here its three buttons get connected, and links find their way.
 */
type Choice = 'play' | 'daily' | 'build'
declare global {
  interface Window {
    __go?: (to: Choice) => void
    __wish?: Choice
  }
}

const label = (id: string) => document.getElementById(id)!

/** Whatever does not open leads back to the start screen, with a word about the reason. */
function explain(title: string, text: string) {
  actions.goHome()
  useGame.setState({ panel: 'trouble', trouble: { title, text } })
  show()
}
const daily = () => openToday().catch(() => explain('Today’s puzzle did not load', 'Check your connection, then tap Daily again.'))

async function go(to: Choice) {
  wakeSound()
  if (to === 'play') actions.openLevel(useGame.getState().course)
  else if (to === 'build') maker.open()
  else await daily()
}

const forgetLink = () => {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
}

/** Shows the start screen or the game, and says where Play leads. */
function show() {
  const { levelIndex, course, stars, panel } = useGame.getState()
  const home = levelIndex === HOME
  document.documentElement.dataset.screen = home ? 'home' : 'game'
  if (!home) return
  // A level's link has done its work once the player has left the level.
  if (panel !== 'trouble') forgetLink()
  const fresh = !Object.values(stars).some((s) => s.order)
  label('go-play').textContent = fresh && !course ? 'Level 1' : `Level ${course + 1}, ${LEVELS[course].name}`
}

/** `#daily` opens today's puzzle, and `#level=` a level that somebody built. */
function follow() {
  if (location.hash === '#daily') {
    forgetLink()
    void daily()
    return true
  }
  const code = codeIn(location.hash)
  if (code === null) return false
  const opened = unpack(code)
  if (opened.ok) actions.openShared(opened.level, code)
  else explain('This level did not open', EXPLAIN[opened.trouble])
  return true
}

export function connectHome() {
  useGame.subscribe((s, prev) => {
    if (s.levelIndex !== prev.levelIndex || s.course !== prev.course || (prev.panel === 'trouble' && !s.panel)) show()
  })
  addEventListener('hashchange', follow)
  const wish = window.__wish
  window.__go = (to) => void go(to)
  document.querySelector('#home .wait')?.classList.remove('wait')
  if (wish) void go(wish)
  else if (!follow()) {
    show()
    // The list of the year comes along quietly, so that Daily opens at once.
    setTimeout(() => puzzleFor(dayOf()).catch(() => {}), 2500)
  }
}
